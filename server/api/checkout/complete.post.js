import { serverFetch } from "~~/server/api/utils/serverFetch.ts";
import { proxyErrorOf } from "~~/server/utils/proxyError";

export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const tenantID = body?.tenantID;

  if (!tenantID || typeof tenantID !== "string") {
    throw createError({
      statusCode: 400,
      statusMessage: "Missing tenantID",
    });
  }

  const simulate =
    body?.simulate === true || String(body?.simulate).toLowerCase() === "true";

  const { tenantID: _omitTenant, simulate: _omitSim, ...checkoutBody } = body;

  const { data, error } = await serverFetch(
    event,
    `/api/v2/${encodeURIComponent(tenantID)}/checkout?simulate=${simulate ? "true" : "false"}`,
    {
      method: "POST",
      body: checkoutBody,
    }
  );

  if (error) {
    // Status and message only: the body may carry the booking's contact data.
    console.error(`Checkout failed: ${error.status} ${error.message}`);
    throw createError(proxyErrorOf(error));
  }

  return data;
});
