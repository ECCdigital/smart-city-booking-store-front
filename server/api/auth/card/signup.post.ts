import type { UpstreamError } from "~~/server/utils/upstreamError";
import { clientIpHeaders, throwIfRateLimited } from "~~/server/utils/rateLimit";
import { storefrontUrl } from "~~/shared/utils/storefrontUrl";
import { apiFetch } from "~~/server/api/utils/serverFetch.ts";

export default defineEventHandler(async (event) => {
    const body = await readBody(event);
    const { userBaseUrl: USER_BASE_URL } =
        useRuntimeConfig();

    const {
        appId,
        publicId,
        secret,
        email,
        firstName,
        lastName,
        company,
        legalAcceptance,
    } = body;

    if (!appId || !publicId || !secret || !email) {
        throw createError({
            statusCode: 400,
            statusMessage: "appId, publicId, secret, and email are required",
        });
    }

    const sanitizedEmail = String(email).trim().toLowerCase();

    try {
        const response = await apiFetch<{ status?: string }>("/auth/card/signup", {
            method: "POST",
            headers: clientIpHeaders(event),
            body: {
                appId,
                publicId,
                secret,
                email: sanitizedEmail,
                firstName: String(firstName || "").trim(),
                lastName: String(lastName || "").trim(),
                company: String(company || "").trim(),
                verifyUrl: storefrontUrl(USER_BASE_URL, "/register/email-verify"),
                linkUrl: storefrontUrl(USER_BASE_URL, "/card/link"),
                ...(legalAcceptance ? { legalAcceptance } : {}),
            },
        });

        return {
            success: true,
            data: response,
        };
    } catch (err) {
        throwIfRateLimited(event, err);
        const error = err as UpstreamError;
        throw createError({
            statusCode: error.status || 500,
            statusMessage:
                error.data?.message || "Card registration failed",
            // The backend's body: the `reason` the card login names, or the
            // refusal of an address on the blacklist.
            data: error.data,
        });
    }
});