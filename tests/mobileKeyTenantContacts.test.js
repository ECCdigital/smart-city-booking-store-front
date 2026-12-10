import { describe, expect, it } from "vitest";

import { mobileKeyTenantContacts } from "~/utils/mobileKeyTenantContacts.js";

const salto = {
  id: "salto-ks",
  title: "SALTO KS",
  customerService: {
    name: "SALTO Hotline",
    phone: "+49 30 123",
    email: "help@salto.example",
  },
};

const tenant = (overrides = {}) => ({
  id: "muenchen",
  name: "Stadt München",
  contactName: "Bürgerbüro",
  phone: "+49 89 1",
  mail: "info@muenchen.example",
  usesDigitalKeys: true,
  accessApps: [salto],
  ...overrides,
});

const tenants = [
  tenant(),
  tenant({
    id: "bremen",
    name: "Bremen",
    accessApps: [{ id: "nuki", title: "Nuki", customerService: { phone: "0800" } }],
  }),
  tenant({ id: "aachen", name: "aachen", accessApps: [salto] }),
  tenant({ id: "berlin", name: "Berlin", usesDigitalKeys: false }),
  tenant({ id: "celle", name: "Celle", usesDigitalKeys: undefined }),
];

const names = (list) => list.map((entry) => entry.tenantName);

describe("the contacts of the tenants with Mobile Keys", () => {
  it("keeps only tenants with usesDigitalKeys", () => {
    const ids = mobileKeyTenantContacts(tenants).map((entry) => entry.tenantId);
    expect(ids).not.toContain("berlin");
    expect(ids).not.toContain("celle");
  });

  it("returns every tenant with Mobile Keys for an empty search, sorted by name", () => {
    expect(names(mobileKeyTenantContacts(tenants, ""))).toEqual([
      "aachen",
      "Bremen",
      "Stadt München",
    ]);
    expect(names(mobileKeyTenantContacts(tenants, "   "))).toHaveLength(3);
    expect(names(mobileKeyTenantContacts(tenants))).toHaveLength(3);
  });

  it("finds a tenant by part of its name, case and accents aside", () => {
    expect(names(mobileKeyTenantContacts(tenants, "MUNCHEN"))).toEqual([
      "Stadt München",
    ]);
  });

  it("finds every tenant with a provider by the provider's name, with its providers", () => {
    const result = mobileKeyTenantContacts(tenants, "salto");
    expect(names(result)).toEqual(["aachen", "Stadt München"]);
    expect(result[1].providers).toEqual([
      {
        id: "salto-ks",
        name: "SALTO KS",
        contact: {
          name: "SALTO Hotline",
          phone: "+49 30 123",
          email: "help@salto.example",
        },
      },
    ]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(mobileKeyTenantContacts(tenants, "hamburg")).toEqual([]);
  });

  it("keeps a tenant without accessApps with its general contact and no providers", () => {
    const [entry] = mobileKeyTenantContacts([
      tenant({ accessApps: undefined }),
    ]);
    expect(entry).toEqual({
      tenantId: "muenchen",
      tenantName: "Stadt München",
      contact: {
        name: "Bürgerbüro",
        phone: "+49 89 1",
        email: "info@muenchen.example",
      },
      providers: [],
    });
  });

  it("names a provider without a title by its id and finds it by the id", () => {
    const list = [
      tenant({ accessApps: [{ id: "ifbs", customerService: { phone: "1" } }] }),
    ];
    const result = mobileKeyTenantContacts(list, "IFBS");
    expect(names(result)).toEqual(["Stadt München"]);
    expect(result[0].providers[0].name).toBe("ifbs");
  });

  it("fills missing contact fields with empty strings", () => {
    const [entry] = mobileKeyTenantContacts(tenants, "bremen");
    expect(entry.providers[0].contact).toEqual({
      name: "",
      phone: "0800",
      email: "",
    });
  });

  it("copes with no list at all", () => {
    expect(mobileKeyTenantContacts(undefined, "x")).toEqual([]);
    expect(mobileKeyTenantContacts(null)).toEqual([]);
  });
});
