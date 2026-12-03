import type { H3Event } from "h3";
import { logger } from "~~/server/api/utils/logger.js";
import { apiFetch, BackendUnavailableError } from "~~/server/api/utils/serverFetch.ts";
import { codeForStatus, statusOfError, type FailedCall } from "~~/server/utils/errorCode.ts";

interface KeycloakAppConfig {
    id: string;
    active: boolean;
    serverUrl: string;
    realm: string;
    publicClient: string;
    /**
     * Alias of an identity provider in the realm, sent as `kc_idp_hint` with
     * the silent check only (ECCdigital/tickets#1480). Empty or absent: none.
     */
    kcIdpHint?: string;
    [key: string]: unknown;
}

/** What Keycloak's token endpoint answers with. */
export interface KeycloakTokenResponse {
    access_token: string;
    refresh_token?: string;
}

let cachedConfig: KeycloakAppConfig | null = null;
let cacheTimestamp = 0;
const CACHE_TTL = 60_000;

export async function getKeycloakConfig(
    _event?: H3Event
): Promise<KeycloakAppConfig> {
    const now = Date.now();

    if (cachedConfig && now - cacheTimestamp < CACHE_TTL) {
        return cachedConfig;
    }

    const instance = await apiFetch<{ applications?: KeycloakAppConfig[] }>(
        "/api/instances/public"
    );

    const keycloakApp = instance?.applications?.find(
        (app) => app.id === "keycloak" && app.active
    );


    if (!keycloakApp) {
        throw createError({
            statusCode: 503,
            statusMessage: "Keycloak SSO is not configured or inactive",
        });
    }

    cachedConfig = keycloakApp;
    cacheTimestamp = now;

    return keycloakApp;
}

/**
 * Public origin for URLs we hand to Keycloak. Behind a TLS-terminating
 * proxy the request looks like http, so the configured userBaseUrl wins.
 */
export function getPublicOrigin(event: H3Event): string {
    const { userBaseUrl } = useRuntimeConfig();
    if (userBaseUrl) return new URL(userBaseUrl).origin;
    return getRequestURL(event).origin;
}

export function getKeycloakEndpoints(serverUrl: string, realm: string) {
    const base = `${serverUrl}/realms/${realm}/protocol/openid-connect`;
    return {
        authorization: `${base}/auth`,
        token: `${base}/token`,
        userinfo: `${base}/userinfo`,
        logout: `${base}/logout`,
    };
}

/** A step of the sign-in through Keycloak, as `auth.sso` names it. */
export type SsoStep = "callback" | "token" | "logout" | "change_user";

/** A code as Keycloak and the API name theirs; anything else is no code. */
const CODE = /^[a-z][a-z0-9_.]{0,63}$/;

function codeOf(value: unknown): string | null {
    return typeof value === "string" && CODE.test(value) ? value : null;
}

/**
 * Writes `auth.sso` for a step that Keycloak (or the API) refused: on info,
 * with the code it named in `reason`. Only a code goes in, never a
 * description or a token.
 */
export function logSsoRejected(step: SsoStep, reason: unknown) {
    logger.info(
        {
            log_event: "auth.sso",
            step,
            result: "rejected",
            reason: codeOf(reason) ?? "unknown",
        },
        "SSO step rejected"
    );
}

/**
 * Writes `auth.sso` for a step that failed with `error`: a refusal (status
 * below 500) is `rejected` on info with Keycloak's `error` or the API's
 * `code` as `reason`, anything else `failed` on error. When nobody answered,
 * the wrapper's `api.call` is the line of the problem and this writes none.
 */
export function logSsoFailure(step: SsoStep, error: unknown) {
    if (error instanceof BackendUnavailableError) return;
    const status = statusOfError(error);
    const data = (error as FailedCall | null)?.data as { error?: unknown; code?: unknown } | undefined;

    if (typeof status === "number" && status >= 400 && status < 500) {
        logSsoRejected(step, codeOf(data?.error) ?? codeOf(data?.code) ?? codeForStatus(status));
        return;
    }

    logger.error(
        {
            log_event: "auth.sso",
            step,
            result: "failed",
            err_code:
                codeOf(data?.code) ??
                (typeof status === "number" ? codeForStatus(status) : "internal_error"),
            ...(typeof status === "number" ? {} : { err: error }),
        },
        "SSO step failed"
    );
}
