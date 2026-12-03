import {
    getKeycloakConfig,
    getKeycloakEndpoints,
    getPublicOrigin,
} from "~~/server/utils/keycloak";
import crypto from "crypto";

function generateCodeVerifier(): string {
    return crypto.randomBytes(32).toString("base64url");
}

function generateCodeChallenge(verifier: string): string {
    return crypto.createHash("sha256").update(verifier).digest("base64url");
}

export default defineEventHandler(async (event) => {

    const query = getQuery(event);
    const redirect = safeReturnTarget(query.redirect);

    let config;
    try {
        config = await getKeycloakConfig(event);
    } catch {
        return sendRedirect(event, redirect);
    }

    const endpoints = getKeycloakEndpoints(config.serverUrl, config.realm);

    const codeVerifier = generateCodeVerifier();
    const codeChallenge = generateCodeChallenge(codeVerifier);

    const state = `silent_${crypto.randomBytes(16).toString("hex")}`;

    const cookieOptions = {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax" as const,
        path: "/",
        maxAge: 300,
    };

    setCookie(event, "kc-code-verifier", codeVerifier, cookieOptions);
    setCookie(event, "kc-state", state, cookieOptions);
    setCookie(event, "kc-redirect", redirect, cookieOptions);

    // Fixed path, known to the Admin UI and the backend: see login.get.ts.
    const redirectUri = `${getPublicOrigin(event)}/api/auth/sso/callback`;

    const authUrl = new URL(endpoints.authorization);
    authUrl.searchParams.set("client_id", config.publicClient);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
    authUrl.searchParams.set("prompt", "none");
    // Only the silent check sends the instance's hint: a session in the
    // identity provider's realm then signs in without a click. The login by
    // click never sends it, so it shows the sign-in page of the own realm.
    if (config.kcIdpHint) {
        authUrl.searchParams.set("kc_idp_hint", config.kcIdpHint);
    }

    return sendRedirect(event, authUrl.toString());
});