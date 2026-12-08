import type { UpstreamError } from "~~/server/utils/upstreamError";
import { apiFetch } from "~~/server/api/utils/serverFetch.ts";

export default defineEventHandler(async (event) => {
    const { token, id } = await readBody(event);

    const sanitizedToken = String(token).trim();
    const sanitizedId = String(id).trim().toLowerCase();

    try {
        const response = await apiFetch<unknown>("/auth/card/link", {
            method: "POST",
            body: {
                token: sanitizedToken,
                id: sanitizedId,
            },
        });

        return {
            success: true,
            data: response,
        };
    } catch (err) {
        const error = err as UpstreamError;
        throw createError({
            success: false,
            statusCode: error.response?.status || 500,
            statusMessage: error.response?.data?.message || "Card link verification failed",
        });
    }
});