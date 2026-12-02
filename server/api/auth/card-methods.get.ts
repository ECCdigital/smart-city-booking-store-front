import type { UpstreamError } from "~~/server/utils/upstreamError";
import type { CardMethod } from "~~/shared/types/api";
import { apiFetch } from "~~/server/api/utils/serverFetch.ts";

export default defineEventHandler(async () => {
    try {
        const response = await apiFetch<{ methods: CardMethod[] }>(
            "/auth/card-methods",
        );
        return { success: true, data: response.methods };
    } catch (err) {
        const error = err as UpstreamError;
        throw createError({
            statusCode: error.response?.status || 500,
            statusMessage:
                error.response?.data?.message || "Failed to load card auth methods",
        });
    }
});