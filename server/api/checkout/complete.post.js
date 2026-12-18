import { serverFetch } from "~~/server/api/utils/serverFetch.ts";
import { proxyErrorOf } from "~~/server/utils/proxyError";
import { clientIpHeaders } from "~~/server/utils/rateLimit";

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
      headers: clientIpHeaders(event),
      body: checkoutBody,
    }
  );

  if (error) {
    throw createError(proxyErrorOf(error));
  }

  return data;
});
