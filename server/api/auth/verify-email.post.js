import { throwIfRateLimited } from "~~/server/utils/rateLimit";
import { apiFetch } from "~~/server/api/utils/serverFetch.ts";

export default defineEventHandler(async (event) => {
    const { token, id } = await readBody(event);

    const sanitizedToken = String(token).trim();
    const sanitizedId = String(id).trim().toLowerCase();

    try {
        const response = await apiFetch("/auth/verify-email", {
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
    } catch (error) {
        throwIfRateLimited(event, error);
        throw createError({
            success: false,
            statusCode: error.response?.status || 500,
            statusMessage: error.response?.data?.message || "Email verification failed",
        });
    }
});