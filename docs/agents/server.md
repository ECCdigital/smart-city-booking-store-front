# Server / BFF Layer

## Structure

```
server/
  api/
    auth/              # Authentication (login, signup, SSO, card, refresh)
    catalog/           # Catalog bundle, mode, slug lookup
    checkout/          # Checkout flow endpoints
    bookings/          # User bookings, invoices, receipts, mobile keys
    bookables/         # Bookable data, availability, pricing, occupancy
    events/            # Event listing, iCal export
    favorites/         # The user's favorites: references list, mark, remove
    tenants/           # Tenant info, payment providers, user roles
    theme/             # Tenant theming (bundle, CSS, logo, favicon)
    instance/          # Global instance config
    memberships/       # User memberships
    user/              # User profile updates
    utils/             # serverFetch, logger, loadBundleData, themeBundle
  service/
    AuthService.js     # Token refresh, cookie management
  utils/
    conditionalCache.ts  # SWR cache wrapper with auth-scoped keys
  plugins/
    log.js             # Request id, request lines, consola through pino
```

## Route pattern

Nitro file-based routing — filename determines method and path:

| File | Route | Method |
|------|-------|--------|
| `auth/login.post.js` | `/api/auth/login` | POST |
| `bookables/[tenantID].get.js` | `/api/bookables/:tenantID` | GET |
| `checkout/[bookableID]/validate.post.js` | `/api/checkout/:bookableID/validate` | POST |

## Handler pattern

Every call to the API, and to Keycloak, goes through the wrapper in `server/api/utils/serverFetch.ts` (ECCdigital/tickets#1455), never through `$fetch` or `fetch` directly: `apiFetch(path)` behaves like `$fetch` to the API, `apiFetchRaw` like `$fetch.raw`, `apiFetchNative` like `fetch` for a streamed body or a file at the API, `keycloakFetch(url)` like `$fetch` to Keycloak. The wrapper sends the request's id as `x-request-id` and gives up after 30 s. When nobody answers it writes the one line `api.call` on error and throws `BackendUnavailableError` (502 `backend_unreachable`, 504 `backend_timeout`), which a route passes on like any status. An error answer of the API hands its `code` to the request line, on info. A handler never logs an error of the API itself, and a fallback for one writes no line.

```javascript
import { apiFetch } from "~~/server/api/utils/serverFetch.ts";

export default defineEventHandler(async (event) => {
  const body = await readBody(event);

  try {
    const response = await apiFetch("/some/endpoint", {
      method: "POST",
      body,
      headers: { Authorization: `Bearer ${getCookie(event, "access-token")}` },
    });
    return { success: true, data: response };
  } catch (error) {
    throw createError({
      statusCode: error.response?.status || 500,
      statusMessage: error.response?.data?.message || "Request failed",
    });
  }
});
```

Prefer `serverFetch()` for standard proxy calls — it handles auth headers and error wrapping:

```typescript
import { serverFetch } from "../utils/serverFetch";

export default defineEventHandler(async (event) => {
  const { data, error } = await serverFetch(event, "/bookables");
  if (error) throw createError(proxyErrorOf(error, "Failed to fetch bookables"));
  return data;
});
```

`proxyErrorOf()` (`server/utils/proxyError.ts`) keeps the backend's status code and passes its error body on as `data`; a backend that did not answer is a 502. Never return a successful empty answer for a failed request. On the client the backend body is `error.data.data` (`backendErrorBodyOf()` in `app/utils/checkoutErrors.js`).

## Auth routes

Auth handlers manage HTTP-only cookies:

```javascript
setCookie(event, "access-token", accessToken, {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: 60 * 60 * 24,
});
```

- Login/signup set both `access-token` and `refresh-token` cookies
- Logout clears cookies
- SSO routes handle Keycloak redirect/callback flow (`server/api/auth/sso/`). A step that fails writes `auth.sso` with `step` (`callback`, `token`, `logout`) through `logSsoFailure()` or `logSsoRejected()` in `server/utils/keycloak.ts`: `rejected` on info with a code in `reason` (Keycloak's `error`, the backend's `code` such as `EMAIL_NOT_VERIFIED`, or the route's own such as `invalid_state` or `email_not_verified`), `failed` on error; a step that goes through writes nothing
- Token refresh in `AuthService.renewAccessToken()` (backend or Keycloak, by `auth-type`), used by `/api/auth/me`, `POST /api/auth/refresh` and `serverFetch()`. Calls with the same refresh token share one renewal and its tokens for 60 s, because the backend revokes a refresh token on use. A refused or missing refresh token clears the cookies; a renewal that cannot be reached leaves them
- `serverFetch()` answers a backend `401` to the token it sent by renewing the token and asking exactly once more. A cached handler sees no cookies (Nitro passes only the `varies` headers), so it never renews
- During server rendering, `useApiClient()` and `validateAuth()` pass the session cookies a BFF call set on to the page's answer and to the rest of the render (`app/utils/ssrAuthCookies.ts`). A new in-process call to `/api/*` that may renew the token needs the same hook

## Caching

Never cache an answer that carries a tenant or offer release (tenants,
bookables, events, catalog bundles, availability, prices, checkout reads): with
tenant supervision a tenant going non-public (pending approval or declined) or
a withdrawn approval has to show on the next request. Such a handler passes
`{ releaseSensitive: true }` (or is a plain `defineEventHandler`), and its path
belongs in
`server/utils/releaseFreshness.ts`, which makes `server/middleware/release-freshness.ts`
send `Cache-Control: no-store`.

Use `createConditionalCachedHandler` with a lifetime only for release-free public/semi-public routes (today: `catalog/mode`):

```typescript
import { createConditionalCachedHandler } from "../../utils/conditionalCache";

export default createConditionalCachedHandler(
  defineEventHandler(async (event) => { /* handler */ }),
  {
    maxAge: 300,
    swr: true,
    authScoped: true,  // separate cache for anon vs authenticated
    getKey: (event) => `custom-key-${event.context.params.slug}`,
  }
);
```

Cache is disabled when `NUXT_CACHE_ENABLED=false`. Always use `authScoped: true` when response content depends on login state.

Do not wrap the theme routes in it: they read the Theme Bundle from the store in
`server/utils/themeBundleStore.ts`, which owns their freshness (ADR 0001). A
cached handler would also overwrite the `Cache-Control` a versioned request has
earned.

## Adding a new BFF route

1. Create handler in `server/api/` following Nitro file naming conventions
2. Proxy to the corresponding backend endpoint at `apiBaseUrl`
3. Forward auth via cookie (`serverFetch` or manual `getCookie`)
4. Return a consistent shape: `{ success: true, data: … }` or throw `createError`
5. Add auth-scoped caching if the response varies by login state
6. Client composable in `app/composables/api/` if the endpoint is used from multiple places

## Runtime config

Server-side config from environment variables (see `.env.example`):

| Config key | Env var | Purpose |
|------------|---------|---------|
| `apiBaseUrl` | `NUXT_API_BASE_URL` | Backend API base URL |
| `userBaseUrl` | `NUXT_USER_BASE_URL` | Storefront public URL; its origin builds the Keycloak SSO redirect URIs (`getPublicOrigin` in `server/utils/keycloak.ts`) |
| `adminBaseUrl` | `NUXT_ADMIN_BASE_URL` | Admin portal URL |
| `public.adminBaseUrl` | `NUXT_PUBLIC_ADMIN_BASE_URL` | Admin portal link; its origin (`shared/utils/adminOrigin.ts`) is the only one allowed to frame the Hero's Live Preview (`/preview/hero`) — see `server/plugins/hero-preview-headers.ts` |
| `cacheEnabled` | `NUXT_CACHE_ENABLED` | Server-side SWR cache |

Access via `useRuntimeConfig()` in server handlers, `useRuntimeConfig().public` for client-safe values.
