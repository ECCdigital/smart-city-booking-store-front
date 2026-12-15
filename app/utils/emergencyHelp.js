/**
 * The emergency help of the access flow: what a tenant tells its customers to
 * do when a compartment or door fails, and for which booking there is
 * something to tell.
 *
 * The contact is the tenant's `accessApps[].customerService`, one per access
 * provider - never per door or per booking. It comes with the booking: every
 * booking-bound customer route sends the booking's tenant snapshot
 * (`booking.tenant`, backend ticket 18), whatever the tenant's standing, and
 * `bookingTenantOf` (`~/utils/bookingTenant.js`) hands it here. Only an
 * answer without a snapshot falls back to the public tenant projection
 * (`GET /api/tenants/public`, backend 4.3) in the tenant store - a tenant
 * pending approval or declined is absent from it. This module reads that
 * tenant and the booking's `accessInfo`; nothing here talks to the network,
 * which is what lets `useEmergencyHelp` stay a thin reader and what lets
 * `tests/emergencyHelp.test.js` pin the decisions.
 */

/**
 * The customer-service contact the tenant names for a provider.
 *
 * @param {Object|null|undefined} tenant The tenant a booking speaks for
 *   (`bookingTenantOf`), or nothing when nobody knows it
 * @param {string} providerId The provider key an access point carries
 *   (`ifbs`, `nuki`, …)
 * @returns {{ name?: string, phone?: string, email?: string }|null}
 */
export function customerServiceOf(tenant, providerId) {
  const app = tenant?.accessApps?.find((entry) => entry.id === providerId);
  return app?.customerService ?? null;
}

const CONTACT_FIELDS = Object.freeze(["name", "phone", "email"]);

const isFilled = (value) => typeof value === "string" && value.trim() !== "";

/**
 * Whether a contact names anything: any of its three fields filled.
 *
 * @param {{ name?: string, phone?: string, email?: string }|null|undefined} contact
 * @returns {boolean}
 */
export function hasContact(contact) {
  return CONTACT_FIELDS.some((f) => isFilled(contact?.[f]));
}

/**
 * A contact in the one shape the storefront shows: the three fields, each a
 * string, empty where nothing is named.
 *
 * @param {{ name?: string, phone?: string, email?: string }|null|undefined} fields
 * @returns {{ name: string, phone: string, email: string }}
 */
export function contactOf(fields) {
  return {
    name: fields?.name ?? "",
    phone: fields?.phone ?? "",
    email: fields?.email ?? "",
  };
}

/**
 * The tenant's general contact, its `contactName`, `phone` and `mail` named
 * like the fields of a Provider Support Contact.
 *
 * @param {Object|null|undefined} tenant
 * @returns {{ name: string, phone: string, email: string }}
 */
export function tenantContactOf(tenant) {
  return contactOf({
    name: tenant?.contactName,
    phone: tenant?.phone,
    email: tenant?.mail,
  });
}

/**
 * The Provider Support Contact shown at the Control Button (glossary), with
 * the whole-or-fallback rule: the provider's `customerService` counts as
 * entered once any of its three fields is filled and is then handed out as
 * a whole - even with an empty field in it. Only a provider that names none
 * of the three (the admin saves `{ name: "", email: "", phone: "" }` for
 * IFBS) falls back to the tenant's general contact. The two are never mixed.
 *
 * @param {Object|null|undefined} tenant The tenant a booking speaks for
 *   (`bookingTenantOf`)
 * @param {string} providerId The provider key an access point carries
 * @returns {{ name: string, phone: string, email: string,
 *   source: "provider"|"tenant" }|null} `null` when nobody names anything
 */
export function supportContactOf(tenant, providerId) {
  const providerContact = customerServiceOf(tenant, providerId);
  if (hasContact(providerContact)) {
    return { ...contactOf(providerContact), source: "provider" };
  }

  const tenantContact = tenantContactOf(tenant);
  if (!hasContact(tenantContact)) {
    return null;
  }
  return { ...tenantContact, source: "tenant" };
}

/**
 * The compartments a booking holds, read from its `accessInfo` entries of
 * type `locker` (backend 4.3), in the entries' order. A compartment is
 * confirmed once the provider granted it and nobody revoked the grant - the
 * rule `deriveLockerInfo` used for `lockerInfo.isConfirmed`. The grant's
 * `authorizationId` is the "booking id" a person reads to the hotline; the
 * grant's secret is not read and never leaves this function.
 *
 * @param {Object|undefined} booking A booking as `/api/bookings/assigned`
 *   sends it
 * @returns {Array<{ accessPointId: string, provider: string|null,
 *   authorizationId: string|null, compartment: string|null,
 *   isConfirmed: boolean }>}
 */
export function compartmentsOf(booking) {
  return (booking?.accessInfo ?? [])
    .filter((entry) => entry.accessPointType === "locker")
    .map((entry) => {
      const authorizationId = entry.grant?.authorizationId ?? null;
      return {
        accessPointId: entry.accessPointId,
        provider: entry.provider ?? null,
        authorizationId:
          authorizationId === null ? null : String(authorizationId),
        compartment: entry.compartment ?? null,
        isConfirmed: authorizationId !== null && !entry.revokedAt,
      };
    });
}

/**
 * What the emergency help has to show for a booking: the first confirmed
 * compartment whose provider has a contact at the tenant, with the contact
 * and the compartment's booking id (glossary "bestätigtes Fach"); for a Fach
 * the platform assigned (Open Locker) the provisioned one among
 * `accessPoints`, with the booking number and the projected Fach. A
 * compartment on hold, a revoked one, or one of a provider the tenant names
 * no contact for (Pareva mails on its own) yields nothing - the accordion
 * then stays away rather than showing a contact with nothing to say.
 *
 * @param {Object|null|undefined} tenant The tenant the booking speaks for
 *   (`bookingTenantOf`)
 * @param {Object|undefined} booking A booking as `/api/bookings/assigned`
 *   sends it
 * @param {Object[]} [accessPoints] The booking's access points as the
 *   per-booking projection answers them
 * @returns {{ providerId: string, serviceInfo: Object, processId: string,
 *   compartment: string|null, accessPoint?: Object }|null}
 */
export function decideEmergencyHelp(tenant, booking, accessPoints = []) {
  for (const candidate of compartmentsOf(booking)) {
    if (!candidate.isConfirmed) continue;
    const serviceInfo = customerServiceOf(tenant, candidate.provider);
    if (!serviceInfo) continue;
    return {
      providerId: candidate.provider,
      serviceInfo,
      processId: candidate.authorizationId,
      compartment: candidate.compartment,
    };
  }

  // A Fach the platform assigned (Open Locker) has no grant and no process
  // number: it is confirmed once its access is provisioned, the hotline goes
  // by the platform's booking number, and its name - Anlage, Schrank,
  // number - is the projection's, which alone knows the Anlage.
  for (const accessPoint of accessPoints ?? []) {
    if (!accessPoint?.assignedCompartment || accessPoint.isProvisioned !== true)
      continue;
    const serviceInfo = customerServiceOf(tenant, accessPoint.provider);
    if (!serviceInfo || !booking?.id) continue;
    return {
      providerId: accessPoint.provider,
      serviceInfo,
      processId: String(booking.id),
      compartment: null,
      accessPoint,
    };
  }
  return null;
}

/**
 * Whether the booking holds a Fach the platform assigned at an Open Locker
 * Schließfachanlage (`assignedCompartment` on an `accessInfo` entry not
 * revoked) - the one case the emergency help needs the per-booking
 * projection for.
 *
 * @param {Object|undefined} booking A booking as `/api/bookings/assigned`
 *   sends it
 * @returns {boolean}
 */
export function holdsAssignedCompartment(booking) {
  return (booking?.accessInfo ?? []).some(
    (entry) =>
      entry.accessPointType === "locker" &&
      entry.assignedCompartment &&
      !entry.revokedAt,
  );
}

/**
 * Whether a tenant list carries the access apps at all - for the fallback
 * alone: a booking with its tenant snapshot brings its own `accessApps`, and
 * the store is read only for an answer without one. The catalog bundle
 * fills the tenant store with the catalog's own projection (id, name and the
 * general contact) and none of the access apps; of the public routes, only
 * the tenant route sends `accessApps`. A list without them cannot answer for
 * a Provider Support Contact, however many tenants it holds.
 *
 * @param {Object[]|undefined} tenants Tenants as the store holds them
 * @returns {boolean}
 */
export function hasAccessApps(tenants) {
  return (
    Array.isArray(tenants) &&
    tenants.length > 0 &&
    tenants.every((tenant) => Array.isArray(tenant?.accessApps))
  );
}

/**
 * Hands every tenant of the store its `accessApps` from the public tenant
 * list, by id - the fallback for an answer without a tenant snapshot, see
 * `hasAccessApps` - and changes nothing else: the list keeps its members and
 * their order, so what the catalog decided is visible stays decided. A tenant
 * the public list does not name gets an empty list, which is a fact ("no
 * access apps"), not a missing one. Nothing loaded before means the public
 * list is the store's list.
 *
 * @param {Object[]} tenants Tenants as the store holds them
 * @param {Object[]} publicTenants Tenants as `GET /api/tenants` sends them
 * @returns {Object[]}
 */
export function withAccessApps(tenants, publicTenants) {
  if (!tenants?.length) {
    return publicTenants;
  }
  const appsById = new Map(
    (publicTenants ?? []).map((tenant) => [tenant.id, tenant.accessApps ?? []]),
  );
  return tenants.map((tenant) => ({
    ...tenant,
    accessApps: appsById.get(tenant.id) ?? [],
  }));
}

/**
 * The number the hotline will ask for. A Provider that runs its own bookings
 * (iFBS: the Vorgangsnummer, the grant's `authorizationId`, which the
 * projection hands out as `externalBookingId`) knows nothing of the
 * platform's booking number, so that one is named instead; every other door
 * is looked up by the platform's booking number.
 *
 * @param {{ externalBookingId?: string|number|null }|null|undefined} accessPoint
 *   The door as the per-booking projection sends it
 * @param {string|null|undefined} bookingId The platform's booking number
 * @returns {{ kind: "process"|"booking", value: string }|null}
 */
export function supportReferenceOf(accessPoint, bookingId) {
  const processNumber = accessPoint?.externalBookingId;
  if (processNumber !== null && processNumber !== undefined && String(processNumber) !== "") {
    return { kind: "process", value: String(processNumber) };
  }
  if (bookingId) {
    return { kind: "booking", value: String(bookingId) };
  }
  return null;
}
