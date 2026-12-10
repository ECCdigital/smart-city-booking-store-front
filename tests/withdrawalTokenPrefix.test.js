import { describe, expect, it } from "vitest";
import { withoutWithdrawalToken } from "~/utils/bookingWithdrawal.js";

/** The form under a tenant's prefix keeps its token to itself as well. */
describe("withoutWithdrawalToken under a tenant's prefix", () => {
  it("keeps the token out of the links of /t/:tenantID/withdrawal/…", () => {
    expect(
      withoutWithdrawalToken("/t/tenant1/withdrawal/tenant1/B-1", {
        token: "abc",
        lang: "en",
      }),
    ).toEqual({ lang: "en" });
  });

  it("leaves another page under the prefix as it is", () => {
    const query = { token: "abc" };
    expect(withoutWithdrawalToken("/t/tenant1/password/reset", query)).toBe(
      query,
    );
  });
});
