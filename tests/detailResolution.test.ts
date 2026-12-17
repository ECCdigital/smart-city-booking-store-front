import { describe, expect, it } from "vitest";

import {
  detailCandidateTenants,
  resolveDetail,
  tenantMustBeListed,
  type DetailFetch,
} from "~~/server/api/utils/detailResolution";

/**
 * A direct link loads its offer independently of the catalog list: the BFF
 * asks the backend for the offer in the tenants that can hold it, for a
 * bookable in those of them the backend names (ECCdigital/tickets#1703). The
 * backend decides whether the public reaches it; the detail page shows only
 * what also asks to be listed in the catalog (`isListedInCatalog`), an
 * `unlisted` offer is reached by its checkout alone (ECCdigital/tickets#225).
 * „Auf Webseiten anzeigen“ (`isPublic`) does not decide it. Both routes are
 * asked in the catalog's channel, so the lists the offer embeds are the
 * catalog's. These tests drive the resolution through an injected fetcher,
 * so nothing here talks to a backend.
 */

/** A backend that answers the given paths and 404s everything else. */
function backend(answers: Record<string, unknown>) {
  const asked: string[] = [];
  const fetch: DetailFetch = async (path) => {
    asked.push(path);
    return path in answers
      ? { data: answers[path], error: null }
      : { data: null, error: { status: 404, message: "Not Found" } };
  };
  return { fetch, asked };
}

describe("the tenants a direct link is asked in", () => {
  it("is the tenant of a single-tenant catalog", () => {
    expect(
      detailCandidateTenants({
        catalogTenantId: "solo",
        listedTenantIds: ["a"],
      }),
    ).toEqual(["solo"]);
  });

  it("is every listed tenant of an instance catalog", () => {
    expect(detailCandidateTenants({ listedTenantIds: ["a", "b"] })).toEqual([
      "a",
      "b",
    ]);
  });

  it("adds the tenant a link names, once, without dropping the listed ones", () => {
    expect(
      detailCandidateTenants({ listedTenantIds: ["a", "b"], tenantHint: "c" }),
    ).toEqual(["a", "b", "c"]);
    expect(
      detailCandidateTenants({ listedTenantIds: ["a", "b"], tenantHint: "a" }),
    ).toEqual(["a", "b"]);
  });
});

describe("the tenant page of a tenant the catalog does not list", () => {
  it("is not found for a list request", () => {
    expect(tenantMustBeListed({})).toBe(true);
  });

  it("is left to the backend for a direct link to one bookable or event", () => {
    expect(tenantMustBeListed({ bookableId: "room" })).toBe(false);
    expect(tenantMustBeListed({ eventId: "fair" })).toBe(false);
  });
});

describe("resolving a bookable direct link", () => {
  it("takes a listed bookable as the catalog interface delivers it", async () => {
    const listed = { id: "room", tenantId: "a", checkoutUrl: "https://x" };
    const { fetch, asked } = backend({
      "/json/a/bookables/room?channel=catalog": listed,
      "/api/a/bookables/public/room?populate=true&channel=catalog": {
        id: "room",
        tenantId: "a",
        isListedInCatalog: true,
      },
    });

    const hit = await resolveDetail({
      kind: "bookable",
      id: "room",
      tenantIds: ["a"],
      fetch,
    });

    expect(hit).toEqual({ tenantId: "a", item: listed });
    expect(asked).toEqual([
      "/json/a/bookables/room?channel=catalog",
      "/api/a/bookables/public/room?populate=true&channel=catalog",
    ]);
  });

  it("shows a bookable listed in the catalog only, not on websites", async () => {
    const listed = { id: "room", tenantId: "a" };
    const { fetch } = backend({
      "/json/a/bookables/room?channel=catalog": listed,
      "/api/a/bookables/public/room?populate=true&channel=catalog": {
        id: "room",
        tenantId: "a",
        isPublic: false,
        isListedInCatalog: true,
      },
    });

    expect(
      await resolveDetail({ kind: "bookable", id: "room", tenantIds: ["a"], fetch }),
    ).toEqual({ tenantId: "a", item: listed });
  });

  it("does not show a bookable shown on websites only, though the backend delivers it", async () => {
    const { fetch } = backend({
      "/json/a/bookables/room?channel=catalog": { id: "room", tenantId: "a" },
      "/api/a/bookables/public/room?populate=true&channel=catalog": {
        id: "room",
        tenantId: "a",
        isPublic: true,
        isListedInCatalog: false,
      },
    });

    expect(
      await resolveDetail({ kind: "bookable", id: "room", tenantIds: ["a"], fetch }),
    ).toBeNull();
  });

  it("follows isPublic where the backend does not know the catalog switch yet", async () => {
    const listed = { id: "room", tenantId: "a" };
    const { fetch } = backend({
      "/json/a/bookables/room?channel=catalog": listed,
      "/api/a/bookables/public/room?populate=true&channel=catalog": {
        id: "room",
        tenantId: "a",
        isPublic: true,
      },
    });

    expect(
      await resolveDetail({ kind: "bookable", id: "room", tenantIds: ["a"], fetch }),
    ).toEqual({ tenantId: "a", item: listed });
  });

  it("does not show a bookable whose wish to be listed is unknown", async () => {
    const { fetch } = backend({
      "/json/a/bookables/room?channel=catalog": { id: "room", tenantId: "a" },
      "/api/a/bookables/public/room?populate=true&channel=catalog": { id: "room", tenantId: "a" },
    });

    expect(
      await resolveDetail({ kind: "bookable", id: "room", tenantIds: ["a"], fetch }),
    ).toBeNull();
  });

  it("finds a listed bookable the catalog interface refuses over the direct-link route", async () => {
    const related = { id: "beamer", tenantId: "a" };
    const { fetch } = backend({
      "/api/a/bookables/public/room?populate=true&channel=catalog": {
        id: "room",
        tenantId: "a",
        title: "Room",
        isListedInCatalog: true,
        _populated: { event: null, relatedBookables: [related] },
      },
    });

    const hit = await resolveDetail({
      kind: "bookable",
      id: "room",
      tenantIds: ["a"],
      fetch,
    });

    expect(hit).toEqual({
      tenantId: "a",
      item: {
        id: "room",
        tenantId: "a",
        title: "Room",
        isListedInCatalog: true,
        relatedBookables: [related],
      },
    });
  });

  describe("with several candidate tenants", () => {
    const search = (id: string, tenantIds: string[]) =>
      `/api/bookables/public/${id}/tenants?tenantIds=${tenantIds.join(",")}`;

    it("asks once for the tenant and loads the bookable there alone", async () => {
      const listed = { id: "room", tenantId: "c" };
      const { fetch, asked } = backend({
        [search("room", ["a", "b", "c"])]: { success: true, tenantIds: ["c"] },
        "/json/c/bookables/room?channel=catalog": listed,
        "/api/c/bookables/public/room?populate=true&channel=catalog": {
          id: "room",
          tenantId: "c",
          isListedInCatalog: true,
        },
      });

      const hit = await resolveDetail({
        kind: "bookable",
        id: "room",
        tenantIds: ["a", "b", "c"],
        fetch,
      });

      expect(hit).toEqual({ tenantId: "c", item: listed });
      expect(asked).toEqual([
        search("room", ["a", "b", "c"]),
        "/json/c/bookables/room?channel=catalog",
        "/api/c/bookables/public/room?populate=true&channel=catalog",
      ]);
    });

    it("answers null after the one question when no tenant delivers it", async () => {
      const { fetch, asked } = backend({
        [search("gone", ["a", "b", "c"])]: { success: true, tenantIds: [] },
      });

      expect(
        await resolveDetail({
          kind: "bookable",
          id: "gone",
          tenantIds: ["a", "b", "c"],
          fetch,
        }),
      ).toBeNull();
      expect(asked).toEqual([search("gone", ["a", "b", "c"])]);
    });

    it("does not show an unlisted bookable the search names", async () => {
      const { fetch } = backend({
        [search("room", ["a", "b"])]: { success: true, tenantIds: ["b"] },
        "/json/b/bookables/room?channel=catalog": { id: "room", tenantId: "b" },
        "/api/b/bookables/public/room?populate=true&channel=catalog": {
          id: "room",
          tenantId: "b",
          isPublic: true,
          isListedInCatalog: false,
        },
      });

      expect(
        await resolveDetail({ kind: "bookable", id: "room", tenantIds: ["a", "b"], fetch }),
      ).toBeNull();
    });

    it("surfaces a failing search instead of calling the bookable not available", async () => {
      const asked: string[] = [];
      const fetch: DetailFetch = async (path) => {
        asked.push(path);
        return { data: null, error: { status: 500, message: "Internal Server Error" } };
      };

      await expect(
        resolveDetail({ kind: "bookable", id: "room", tenantIds: ["a", "b"], fetch }),
      ).rejects.toMatchObject({ upstream: { status: 500 } });
      expect(asked).toEqual([search("room", ["a", "b"])]);
    });

    it("sends the id and the tenants encoded", async () => {
      const { fetch, asked } = backend({});

      await resolveDetail({ kind: "bookable", id: "a/b?c", tenantIds: ["t&1", "t2"], fetch });

      expect(asked[0]).toBe("/api/bookables/public/a%2Fb%3Fc/tenants?tenantIds=t%261,t2");
    });
  });

  it("asks every candidate tenant of a backend that does not know the search yet", async () => {
    const { fetch, asked } = backend({
      "/json/b/bookables/room?channel=catalog": { id: "room", tenantId: "b" },
      "/api/b/bookables/public/room?populate=true&channel=catalog": {
        id: "room",
        tenantId: "b",
        isListedInCatalog: true,
      },
    });

    const hit = await resolveDetail({
      kind: "bookable",
      id: "room",
      tenantIds: ["a", "b"],
      fetch,
    });

    expect(hit?.tenantId).toBe("b");
    expect(asked).toEqual([
      "/api/bookables/public/room/tenants?tenantIds=a,b",
      "/json/a/bookables/room?channel=catalog",
      "/api/a/bookables/public/room?populate=true&channel=catalog",
      "/json/b/bookables/room?channel=catalog",
      "/api/b/bookables/public/room?populate=true&channel=catalog",
    ]);
  });

  it("answers null when the backend delivers it for no tenant", async () => {
    const { fetch, asked } = backend({});

    const hit = await resolveDetail({
      kind: "bookable",
      id: "gone",
      tenantIds: ["a"],
      fetch,
    });

    expect(hit).toBeNull();
    expect(asked).toEqual([
      "/json/a/bookables/gone?channel=catalog",
      "/api/a/bookables/public/gone?populate=true&channel=catalog",
    ]);
  });

  it("surfaces an infrastructure error instead of calling the bookable not available", async () => {
    // Tenant `a` answers 404 on both routes, the backend fails for tenant `b`.
    const fetch: DetailFetch = async (path) => {
      if (path === "/api/bookables/public/court/tenants?tenantIds=a,b") {
        return { data: { success: true, tenantIds: ["a", "b"] }, error: null };
      }
      return path.includes("/b/")
        ? { data: null, error: { status: 502, message: "Backend unreachable" } }
        : { data: null, error: { status: 404, message: "Not Found" } };
    };

    await expect(
      resolveDetail({ kind: "bookable", id: "court", tenantIds: ["a", "b"], fetch }),
    ).rejects.toMatchObject({ upstream: { status: 502 } });
  });

  it("surfaces a failing direct-link route instead of guessing whether the bookable is listed", async () => {
    const fetch: DetailFetch = async (path) =>
      path === "/json/a/bookables/court?channel=catalog"
        ? { data: { id: "court", tenantId: "a" }, error: null }
        : { data: null, error: { status: 503, message: "Service Unavailable" } };

    await expect(
      resolveDetail({ kind: "bookable", id: "court", tenantIds: ["a"], fetch }),
    ).rejects.toMatchObject({ upstream: { status: 503 } });
  });

  it("still delivers a bookable one tenant holds while another tenant fails", async () => {
    const fetch: DetailFetch = async (path) => {
      if (path === "/api/bookables/public/court/tenants?tenantIds=a,b") {
        return { data: { success: true, tenantIds: ["a", "b"] }, error: null };
      }
      if (path === "/json/a/bookables/court?channel=catalog") {
        return { data: { id: "court", tenantId: "a" }, error: null };
      }
      if (path === "/api/a/bookables/public/court?populate=true&channel=catalog") {
        return { data: { id: "court", tenantId: "a", isListedInCatalog: true }, error: null };
      }
      return { data: null, error: { status: 500, message: "Internal Server Error" } };
    };

    const hit = await resolveDetail({
      kind: "bookable",
      id: "court",
      tenantIds: ["a", "b"],
      fetch,
    });

    expect(hit?.tenantId).toBe("a");
  });

  it("answers null without candidates", async () => {
    const { fetch, asked } = backend({});

    expect(
      await resolveDetail({ kind: "bookable", id: "x", tenantIds: [], fetch }),
    ).toBeNull();
    expect(asked).toEqual([]);
  });
});

describe("resolving an event direct link", () => {
  it("takes a listed event with its tickets", async () => {
    const listed = { id: "fair", tenantId: "a", tickets: [{ id: "t1" }] };
    const { fetch } = backend({
      "/json/a/events/fair?channel=catalog": listed,
      "/api/a/events/fair": { id: "fair", tenantId: "a", isListedInCatalog: true },
    });

    const hit = await resolveDetail({
      kind: "event",
      id: "fair",
      tenantIds: ["a"],
      fetch,
    });

    expect(hit).toEqual({ tenantId: "a", item: listed });
  });

  it("shows an event listed in the catalog only, not on websites", async () => {
    const listed = { id: "fair", tenantId: "a", tickets: [] };
    const { fetch } = backend({
      "/json/a/events/fair?channel=catalog": listed,
      "/api/a/events/fair": {
        id: "fair",
        tenantId: "a",
        isPublic: false,
        isListedInCatalog: true,
      },
    });

    expect(
      await resolveDetail({ kind: "event", id: "fair", tenantIds: ["a"], fetch }),
    ).toEqual({ tenantId: "a", item: listed });
  });

  it("does not show an event shown on websites only, though the backend delivers it", async () => {
    const { fetch } = backend({
      "/json/a/events/fair?channel=catalog": { id: "fair", tenantId: "a", tickets: [] },
      "/api/a/events/fair": {
        id: "fair",
        tenantId: "a",
        isPublic: true,
        isListedInCatalog: false,
      },
    });

    expect(
      await resolveDetail({ kind: "event", id: "fair", tenantIds: ["a"], fetch }),
    ).toBeNull();
  });

  it("finds a listed event the catalog interface refuses over the direct-link route, in the shape the detail page reads", async () => {
    const { fetch } = backend({
      "/api/a/events/fair": {
        id: "fair",
        tenantId: "a",
        isListedInCatalog: true,
        information: {
          name: "Fair",
          teaserImage: { source: "external", mediaId: null, url: "https://img/t.png" },
        },
        images: [
          "https://img/legacy.png",
          { source: "media", mediaId: "m1", url: null },
        ],
        eventOrganizer: {
          name: "Org",
          contactPersonImage: null,
          speakers: [{ name: "S", image: { source: "external", url: "https://img/s.png" } }],
        },
      },
    });

    const hit = await resolveDetail({
      kind: "event",
      id: "fair",
      tenantIds: ["a"],
      fetch,
    });

    expect(hit?.item).toEqual({
      id: "fair",
      tenantId: "a",
      isListedInCatalog: true,
      information: { name: "Fair", teaserImage: "https://img/t.png" },
      images: ["https://img/legacy.png", ""],
      eventOrganizer: {
        name: "Org",
        contactPersonImage: "",
        speakers: [{ name: "S", image: "https://img/s.png" }],
      },
      tickets: [],
    });
  });

  it("surfaces a backend that fails instead of calling the event not available", async () => {
    const fetch: DetailFetch = async () => ({
      data: null,
      error: { status: 503, message: "Service Unavailable" },
    });

    await expect(
      resolveDetail({ kind: "event", id: "fair", tenantIds: ["a"], fetch }),
    ).rejects.toMatchObject({ upstream: { status: 503 } });
  });

  it("treats the empty answer of the direct-link route as a miss", async () => {
    const { fetch } = backend({ "/api/a/events/gone": "" });

    expect(
      await resolveDetail({ kind: "event", id: "gone", tenantIds: ["a"], fetch }),
    ).toBeNull();
  });
});
