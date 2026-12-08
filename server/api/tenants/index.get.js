import { proxyErrorOf, upstreamErrorOf } from "~~/server/utils/proxyError";
import { apiFetch } from "~~/server/api/utils/serverFetch.ts";

export default defineEventHandler(async () => {
  try {
    const response = await apiFetch("/api/tenants/public", {
      params: {
        publicInstance: true,
      },
      method: "GET",
      server: true,
    });
    return response;
  } catch (error) {
    throw createError(
      proxyErrorOf(upstreamErrorOf(error), "Failed to fetch tenants"),
    );
  }
});
