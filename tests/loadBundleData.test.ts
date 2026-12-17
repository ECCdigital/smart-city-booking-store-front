import { beforeEach, describe, expect, it, vi } from "vitest";

// The backend's /json/:tenantId/... endpoints return bare objects and arrays,
// regardless of whether the catalog is a single-tenant or an instance catalog.
const responses = new Map<string, unknown>();
const failures = new Map<string, number>();
const asked: string[] = [];
vi.mock("~~/server/api/utils/serverFetch", () => ({
  serverFetch: vi.fn(async (_event: unknown, path: string) => {
    asked.push(path);
    return responses.has(path)
      ? { data: responses.get(path), error: null }
      : { data: null, error: { status: failures.get(path) ?? 404, message: "Not found" } };
  }),
}));
vi.stubGlobal("createError", (input: object) =>
  Object.assign(new Error("createError"), input),
);

const { loadBundleData } = await import("~~/server/api/utils/loadBundleData");

const tenantId = "tenant-1";
const bookable = { id: "bookable-1", tenantId, title: "Lab" };
const event = { id: "event-1", tenantId, name: "Workshop" };
const single = { catalog: { type: "single", tenantId }, tenants: [{ id: tenantId }] };
const h3Event = {} as never;

beforeEach(() => {
  failures.clear();
  asked.length = 0;
});

describe("loadBundleData for a single-tenant catalog", () => {
  beforeEach(() => {
    responses.clear();
    responses.set(`/json/${tenantId}/bookables/${bookable.id}?channel=catalog`, bookable);
    responses.set(`/json/${tenantId}/events/${event.id}?channel=catalog`, event);
    responses.set(`/api/${tenantId}/bookables/public/${bookable.id}?populate=true&channel=catalog`, {
      ...bookable,
      isListedInCatalog: true,
    });
    responses.set(`/api/${tenantId}/events/${event.id}`, { ...event, isListedInCatalog: true });
    responses.set(`/json/${tenantId}/bookables/?channel=catalog`, [bookable]);
    responses.set(`/json/${tenantId}/events/?channel=catalog`, [event]);
    // The websites' lists, which the catalog must not read.
    responses.set(`/json/${tenantId}/bookables/`, [{ id: "website-only" }]);
    responses.set(`/json/${tenantId}/events/`, [{ id: "website-only" }]);
  });

  it("loads a bookable of the tenant", async () => {
    const result = await loadBundleData(h3Event, { ...single, bookableId: bookable.id });
    expect(result.bookable).toEqual(bookable);
  });

  it("loads an event of the tenant", async () => {
    const result = await loadBundleData(h3Event, { ...single, eventId: event.id });
    expect(result.event).toEqual(event);
  });

  it("loads the tenant's bookables and events by the catalog channel", async () => {
    const result = await loadBundleData(h3Event, { ...single, include: "bookables,events" });
    expect(result.bookables).toEqual([bookable]);
    expect(result.events).toEqual([event]);
  });

  it("rejects an unknown bookable with 404", async () => {
    await expect(
      loadBundleData(h3Event, { ...single, bookableId: "missing" }),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: "Bookable not found" });
  });

  it("rejects an unlisted bookable with 404, as one that is not available", async () => {
    responses.set(`/api/${tenantId}/bookables/public/${bookable.id}?populate=true&channel=catalog`, {
      ...bookable,
      isPublic: true,
      isListedInCatalog: false,
    });

    await expect(
      loadBundleData(h3Event, { ...single, bookableId: bookable.id }),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: "Bookable not found" });
  });

  it("rejects an unlisted event with 404, as one that is not available", async () => {
    responses.set(`/api/${tenantId}/events/${event.id}`, {
      ...event,
      isPublic: true,
      isListedInCatalog: false,
    });

    await expect(
      loadBundleData(h3Event, { ...single, eventId: event.id }),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: "Event not found" });
  });
});

describe("loadBundleData for an instance catalog", () => {
  const other = "tenant-2";
  const instance = {
    catalog: { type: "instance" },
    tenants: [{ id: tenantId }, { id: other }],
  };

  beforeEach(() => {
    responses.clear();
    for (const id of [tenantId, other]) {
      responses.set(`/json/${id}/bookables/`, [{ id: `website-only-${id}` }]);
      responses.set(`/json/${id}/events/`, [{ id: `website-only-${id}` }]);
    }
    responses.set(`/json/${tenantId}/bookables/?channel=catalog`, [bookable]);
    responses.set(`/json/${other}/events/?channel=catalog`, [event]);
  });

  it("lists every tenant's bookables and events by the catalog channel", async () => {
    const result = await loadBundleData(h3Event, { ...instance, include: "bookables,events" });
    expect(result.bookables).toEqual([bookable]);
    expect(result.events).toEqual([event]);
  });

  describe("by a direct link to a bookable", () => {
    const third = "tenant-3";
    const threeTenants = { ...instance, tenants: [...instance.tenants, { id: third }] };
    const search = (id: string) =>
      `/api/bookables/public/${id}/tenants?tenantIds=${tenantId},${other},${third}`;

    it("answers 404 for an unknown bookable after one request to the backend", async () => {
      responses.set(search("missing"), { success: true, tenantIds: [] });

      await expect(
        loadBundleData(h3Event, { ...threeTenants, bookableId: "missing" }),
      ).rejects.toMatchObject({ statusCode: 404, statusMessage: "Bookable not found" });
      expect(asked).toEqual([search("missing")]);
    });

    it("loads the bookable of the third tenant without asking the other two", async () => {
      const held = { ...bookable, tenantId: third };
      const listed = `/json/${third}/bookables/${bookable.id}?channel=catalog`;
      const direct = `/api/${third}/bookables/public/${bookable.id}?populate=true&channel=catalog`;
      responses.set(search(bookable.id), { success: true, tenantIds: [third] });
      responses.set(listed, held);
      responses.set(direct, { ...held, isListedInCatalog: true });

      const result = await loadBundleData(h3Event, { ...threeTenants, bookableId: bookable.id });

      expect(result.bookable).toEqual(held);
      expect(asked).toEqual([search(bookable.id), listed, direct]);
    });

    it("answers the backend's 500, not a 404, when the search fails", async () => {
      failures.set(search(bookable.id), 500);

      await expect(
        loadBundleData(h3Event, { ...threeTenants, bookableId: bookable.id }),
      ).rejects.toMatchObject({ statusCode: 500, statusMessage: "Failed to fetch bookable" });
    });
  });
});
