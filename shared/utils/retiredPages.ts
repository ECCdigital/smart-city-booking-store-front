/**
 * Pages that are gone, as route rules that send an old link or bookmark on.
 * A rule with `redirect` answers the page call (Nitro) and the navigation
 * inside the app (Nuxt's route-rules middleware over the app manifest).
 *
 * `/sso/confirm` with „Benutzer wechseln“: the SSO callback signs a person
 * with an account in at once (ECCdigital/tickets#1476).
 */
export const RETIRED_PAGE_ROUTE_RULES = {
  "/sso/confirm": { redirect: { to: "/login", statusCode: 302 } },
} as const;
