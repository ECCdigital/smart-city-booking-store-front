import { apiFetch } from "~~/server/api/utils/serverFetch.ts";
import { proxyErrorOf, upstreamErrorOf } from "~~/server/utils/proxyError";

export default defineEventHandler(async () => {
  try {
    return await apiFetch("/api/instances/public", {
      method: "GET",
      server: true,
    });
  } catch (error) {
    throw createError(
      proxyErrorOf(upstreamErrorOf(error), "Failed to fetch instance"),
    );
  }
});
