import { serverFetch } from "~~/server/api/utils/serverFetch.ts";
import { proxyErrorOf } from "~~/server/utils/proxyError";
import { catalogListPath } from "~~/server/api/utils/listResolution";

export default defineEventHandler(async (event) => {
  const tenantID = getRouterParam(event, "tenantID");

  const { data, error } = await serverFetch(event, catalogListPath(tenantID, "events"), {
    method: "GET",
  });

  if (error) {
    throw createError(proxyErrorOf(error, "Failed to fetch events"));
  }

  return data;
});
