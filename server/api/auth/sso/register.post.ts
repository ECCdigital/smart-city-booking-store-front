import type { UpstreamError } from "~~/server/utils/upstreamError";
import type { SsoSigninResponse } from "~~/shared/types/api";
import { apiFetch } from "~~/server/api/utils/serverFetch.ts";
import { setKeycloakSessionCookies } from "~~/server/utils/authCookies";

export default defineEventHandler(async (event) => {
    const pendingToken = getCookie(event, "kc-pending-token");
    const pendingRefresh = getCookie(event, "kc-pending-refresh");

    const body = await readBody(event).catch(() => ({}));
    const legalAcceptance = body?.legalAcceptance;

    if (!pendingToken) {
        throw createError({
            statusCode: 400,
            statusMessage: "No pending SSO token. Please start the SSO flow again.",
        });
    }

    try {
        // 1. Registrieren
        await apiFetch("/auth/sso/signup", {
            method: "POST",
            body: {
                token: pendingToken,
                ...(legalAcceptance ? { legalAcceptance } : {}),
            },
        });

        // 2. Direkt einloggen
        const loginResponse = await apiFetch<SsoSigninResponse>(
            "/auth/sso/signin",
            {
                method: "POST",
                body: { token: pendingToken },
            }
        );

        // 3. Pending Cookies löschen
        deleteCookie(event, "kc-pending-token");
        deleteCookie(event, "kc-pending-refresh");

        // 4. Auth Cookies setzen
        setKeycloakSessionCookies(event, pendingToken, pendingRefresh);

        return {
            success: true,
            data: {
                user: loginResponse.user,
                permissions: loginResponse.permissions,
            },
        };
    } catch (err) {
        const error = err as UpstreamError;
        throw createError({
            statusCode: error.response?.status || 500,
            statusMessage: error.response?.statusText || "SSO registration failed",
            // The backend's body, e.g. the refusal of an address on the
            // blacklist with the instance's mail address.
            data: error.data,
        });
    }
});