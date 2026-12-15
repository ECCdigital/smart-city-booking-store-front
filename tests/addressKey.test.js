import { describe, expect, it } from "vitest";

import {
  carriesAddressKey,
  signInTargetOf,
  withoutAddressKey,
} from "~/utils/addressKey.js";

// The pages a guest opens with the link of a mail: the key in their address
// stays out of every link that leads away from them.

const FORMS = ["/withdrawal/tenant1/B-1", "/cancellation/tenant1/B-1"];
const CONFIRMATION = `${FORMS[1]}/confirm`;

describe("withoutAddressKey", () => {
  it.each(FORMS)("keeps the token of %s out of the links", (path) => {
    const query = { token: "abc", lang: "en" };

    expect(withoutAddressKey(path, query)).toEqual({ lang: "en" });
    expect(withoutAddressKey(`/t/tenant1${path}`, query)).toEqual({
      lang: "en",
    });
    expect(query).toEqual({ token: "abc", lang: "en" });
  });

  it("keeps the id of the cancellation request out of the links", () => {
    const query = { hookId: "h-1", lang: "en" };

    for (const path of [CONFIRMATION, `/t/tenant1${CONFIRMATION}`]) {
      expect(withoutAddressKey(path, query)).toEqual({ lang: "en" });
      expect(carriesAddressKey(path, query)).toBe(true);
    }
    expect(withoutAddressKey("/search", query)).toBe(query);
  });

  it("keeps a token named more than once out as well", () => {
    expect(withoutAddressKey(FORMS[1], { token: ["abc", "def"] })).toEqual({});
  });

  it.each([
    "/password/reset",
    "/t/tenant1/password/reset",
    "/search",
    "/cancellation-terms/tenant1",
    "/account/cancellation/B-1",
  ])("leaves the query of %s as it is", (path) => {
    const query = { token: "abc" };
    expect(withoutAddressKey(path, query)).toBe(query);
  });

  it("changes nothing where the page has no token", () => {
    expect(withoutAddressKey(FORMS[1], { a: "1" })).toEqual({ a: "1" });
    expect(withoutAddressKey(FORMS[1], undefined)).toBeUndefined();
  });
});

describe("carriesAddressKey", () => {
  it("tells the page opened with its key from every other", () => {
    expect(carriesAddressKey(FORMS[1], { token: "abc" })).toBe(true);
    expect(carriesAddressKey(`/t/t1${FORMS[0]}`, { token: "abc" })).toBe(true);
    expect(carriesAddressKey(FORMS[0], {})).toBe(false);
    expect(carriesAddressKey("/password/reset", { token: "abc" })).toBe(false);
  });
});

describe("signInTargetOf", () => {
  const routeOf = (path, query = {}) => ({
    path,
    query,
    fullPath: `${path}${query.token ? `?token=${query.token}` : ""}`,
  });

  it("returns to the withdrawal form with the token, which lets in who is not the owner", () => {
    expect(signInTargetOf(routeOf(FORMS[0], { token: "abc" }))).toBe(
      `${FORMS[0]}?token=abc`,
    );
  });

  it.each([{}, { token: "abc" }])(
    "leads from the cancellation page to the bookings (%o)",
    (query) => {
      expect(signInTargetOf(routeOf(FORMS[1], query))).toBe(
        "/account/bookings",
      );
      expect(signInTargetOf(routeOf(`/t/t1${FORMS[1]}`, query))).toBe(
        "/account/bookings",
      );
    },
  );

  it("leads from the confirmation of a cancellation to the bookings", () => {
    expect(
      signInTargetOf({
        path: CONFIRMATION,
        query: { hookId: "h-1" },
        fullPath: `${CONFIRMATION}?hookId=h-1`,
      }),
    ).toBe("/account/bookings");
  });

  it("returns to any other page as it is", () => {
    expect(signInTargetOf(routeOf("/password/reset", { token: "abc" }))).toBe(
      "/password/reset?token=abc",
    );
  });
});
