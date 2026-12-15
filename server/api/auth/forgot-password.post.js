import { storefrontUrl } from "~~/shared/utils/storefrontUrl";
import { clientIpHeaders } from "~~/server/utils/rateLimit";
import { apiFetch } from "~~/server/api/utils/serverFetch.ts";

export default defineEventHandler(async (event) => {
  const { email, resetUrl } = await readBody(event);
  const { userBaseUrl: USER_BASE_URL } =
    useRuntimeConfig();

  const sanitizedEmail = String(email || "").trim().toLowerCase();

  if (!sanitizedEmail) {
    throw createError({
      statusCode: 400,
      statusMessage: "Email is required",
    });
  }

  try {
    const response = await apiFetch("/auth/forgot-password", {
      method: "POST",
      headers: clientIpHeaders(event),
      body: {
        id: sanitizedEmail,
        resetUrl: resetUrl || storefrontUrl(USER_BASE_URL, "/password/reset"),
      },
    });

    return {
      success: true,
      data: response,
    };
  } catch (error) {
    throw createError({
      success: false,
      statusCode: error.response?.status || 500,
      statusMessage:
        error.response?.data?.message || "Password reset request failed",
    });
  }
});
