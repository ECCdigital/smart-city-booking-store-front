/**
 * The page `/sso/confirm` with „Benutzer wechseln“ is gone: the SSO callback
 * signs a person with an account in at once (ECCdigital/tickets#1476). An old
 * link or bookmark lands on the sign-in.
 */
export default defineEventHandler((event) => sendRedirect(event, "/login"));
