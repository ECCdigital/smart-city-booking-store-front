import type { H3Event } from "h3";
import { apiFetch, keycloakFetch } from "~~/server/api/utils/serverFetch.ts";
import {
    getKeycloakConfig,
    getKeycloakEndpoints,
    getPublicOrigin,
    logSsoFailure,
    logSsoRejected,
} from "~~/server/utils/keycloak";
import type { KeycloakTokenResponse } from "~~/server/utils/keycloak";
import type { UpstreamError } from "~~/server/utils/upstreamError";
import { appendReturnTarget } from "~~/shared/utils/returnTarget";

export default defineEventHandler(async (event) => {
    const config = await getKeycloakConfig(event);
    const endpoints = getKeycloakEndpoints(config.serverUrl, config.realm);
    const query = getQuery(event);

    const code = query.code as string;
    const state = query.state as string;
    const error = query.error as string;

    const savedState = getCookie(event, "kc-state");
    const codeVerifier = getCookie(event, "kc-code-verifier");
    const redirectPath = safeReturnTarget(getCookie(event, "kc-redirect"));

    deleteCookie(event, "kc-state");
    deleteCookie(event, "kc-code-verifier");
    deleteCookie(event, "kc-redirect");

    const isSilentCheck = savedState?.startsWith("silent_");

    // A failed login keeps the return target, so a retry still leads back.
    const loginError = (code: string) =>
        appendReturnTarget(
            `/login?error=${code}`,
            redirectPath === "/" ? null : redirectPath
        );

    if (error) {
        if (
            isSilentCheck &&
            (error === "login_required" || error === "interaction_required")
        ) {
            return sendRedirect(event, redirectPath);
        }
        logSsoRejected("callback", error);
        return sendRedirect(event, loginError("sso_failed"));
    }

    if (!state || state !== savedState) {
        if (isSilentCheck) return sendRedirect(event, redirectPath);
        logSsoRejected("callback", "invalid_state");
        return sendRedirect(event, loginError("invalid_state"));
    }

    if (!code || !codeVerifier) {
        if (isSilentCheck) return sendRedirect(event, redirectPath);
        logSsoRejected("callback", "missing_params");
        return sendRedirect(event, loginError("missing_params"));
    }

    // Fixed path, known to the Admin UI and the backend: see login.get.ts.
    const redirectUri = `${getPublicOrigin(event)}/api/auth/sso/callback`;

    try {
        const tokenResponse = await keycloakFetch<KeycloakTokenResponse>(endpoints.token, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                grant_type: "authorization_code",
                client_id: config.publicClient,
                code,
                redirect_uri: redirectUri,
                code_verifier: codeVerifier,
            }).toString(),
        });

        const kcAccessToken = tokenResponse.access_token;
        const kcRefreshToken = tokenResponse.refresh_token;

        let userExists = false;
        try {
            await apiFetch("/auth/sso/signin", {
                method: "POST",
                body: { token: kcAccessToken },
            });
            userExists = true;
        } catch (err) {
            const backendError = err as UpstreamError;
            // An account has the token's e-mail, which the identity provider
            // did not confirm (ECCdigital/tickets#1479).
            if (backendError.data?.code === "EMAIL_NOT_VERIFIED") {
                if (isSilentCheck) return sendRedirect(event, redirectPath);
                logSsoRejected("callback", "email_not_verified");
                return sendRedirect(event, loginError("email_not_verified"));
            }
            if (backendError.response?.status !== 404) {
                throw backendError;
            }
        }

        // With an account, the sign-in by hand ends here as the silent
        // check does: no second click (ECCdigital/tickets#1476).
        if (userExists) {
            setAuthCookies(event, kcAccessToken, kcRefreshToken);
            return sendRedirect(event, redirectPath);
        }

        if (isSilentCheck) return sendRedirect(event, redirectPath);

        // Without one, the registration asks for consent first.
        const pendingCookieOptions = {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax" as const,
            path: "/",
            maxAge: 300,
        };

        setCookie(
            event,
            "kc-pending-token",
            kcAccessToken,
            pendingCookieOptions
        );

        if (kcRefreshToken) {
            setCookie(
                event,
                "kc-pending-refresh",
                kcRefreshToken,
                pendingCookieOptions
            );
        }

        setCookie(event, "kc-pending-redirect", redirectPath, {
            ...pendingCookieOptions,
            httpOnly: false,
        });

        return sendRedirect(event, "/sso/register");
    } catch (err) {
        logSsoFailure("callback", err);
        if (isSilentCheck) return sendRedirect(event, redirectPath);
        return sendRedirect(event, loginError("sso_failed"));
    }
});

function setAuthCookies(
    event: H3Event,
    accessToken: string,
    refreshToken?: string
) {
    const secure = process.env.NODE_ENV === "production";

    setCookie(event, "access-token", accessToken, {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24,
    });

    if (refreshToken) {
        setCookie(event, "refresh-token", refreshToken, {
            httpOnly: true,
            secure,
            sameSite: "lax",
            path: "/",
            maxAge: 60 * 60 * 24 * 7,
        });
    }

    setCookie(event, "auth-type", "keycloak", {
        httpOnly: false,
        secure,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
    });
}