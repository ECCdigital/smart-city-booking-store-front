/**
 * The contacts the empty key page offers to a person without a booking with
 * access: every public tenant that uses Mobile Keys, with its general contact
 * and the Provider Support Contact of each provider it runs (glossary). The
 * list comes from the public tenant projection (`GET /api/tenants`); nothing
 * here talks to the network, so `tests/mobileKeyTenantContacts.test.js` pins
 * the decisions.
 */

import { contactOf, tenantContactOf } from "~/utils/emergencyHelp.js";
import { includesText } from "~/utils/textSearch.js";

/**
 * The tree tenant → provider for the contacts dialog, filtered by a search
 * text. Only tenants with `usesDigitalKeys` stay, sorted by name. A tenant
 * matches when its name or the name of one of its providers holds the search
 * text, case and accents aside (`includesText`); a match brings the tenant
 * with all its providers. An empty search text keeps every tenant. A provider
 * is named by its title, without one by its id.
 *
 * @param {Object[]|null|undefined} tenants Tenants as `GET /api/tenants`
 *   sends them
 * @param {string} [query] The search text
 * @returns {Array<{ tenantId: string, tenantName: string,
 *   contact: { name: string, phone: string, email: string },
 *   providers: Array<{ id: string, name: string,
 *     contact: { name: string, phone: string, email: string } }> }>}
 */
export function mobileKeyTenantContacts(tenants, query = "") {
  return (tenants ?? [])
    .filter((tenant) => tenant?.usesDigitalKeys === true)
    .map((tenant) => ({
      tenantId: tenant.id,
      tenantName: tenant.name ?? "",
      contact: tenantContactOf(tenant),
      providers: (tenant.accessApps ?? []).map((app) => ({
        id: app.id,
        name: app.title || app.id || "",
        contact: contactOf(app.customerService),
      })),
    }))
    .filter(
      (entry) =>
        includesText(entry.tenantName, query) ||
        entry.providers.some((provider) => includesText(provider.name, query)),
    )
    .sort((a, b) =>
      a.tenantName.localeCompare(b.tenantName, undefined, {
        sensitivity: "base",
      }),
    );
}
