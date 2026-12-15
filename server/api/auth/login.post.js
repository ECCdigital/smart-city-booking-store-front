import { clientIpHeaders, throwIfRateLimited } from "~~/server/utils/rateLimit";
import { apiFetch } from "~~/server/api/utils/serverFetch.ts";

export default defineEventHandler(async (event) => {
  const { id, password } = await readBody(event);

  try {


    const response = await apiFetch("/auth/signin", {
      method: "POST",
      headers: clientIpHeaders(event),
      body: { id, password },
    });

    const { accessToken, refreshToken, user, permissions } = response;

    setCookie(event, "access-token", accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24,
    });

    setCookie(event, "refresh-token", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return {
      success: true,
      data: {
        user,
        permissions,
      },
    };
  } catch (error) {
    throwIfRateLimited(event, error);
    throw createError({
      success: false,
      statusCode: error.response?.status || 500,
      statusMessage: error.response?.data?.message || "Login failed",
    });
  }
});
