import { keycloakFetch } from "~~/server/api/utils/serverFetch.ts";
import {
  getKeycloakConfig,
  getKeycloakEndpoints,
  logSsoFailure,
} from "~~/server/utils/keycloak";
import { clearAuthCookies } from "~~/server/utils/authCookies";

export default defineEventHandler(async (event) => {
  const refreshToken = getCookie(event, "refresh-token");

  if (refreshToken) {
    try {
      const config = await getKeycloakConfig();
      const endpoints = getKeycloakEndpoints(config.serverUrl, config.realm);

      await keycloakFetch(endpoints.logout, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: config.publicClient,
          refresh_token: refreshToken,
        }).toString(),
      });
    } catch (err) {
      logSsoFailure("logout", err);
    }
  }

  clearAuthCookies(event);

  return { success: true };
});
