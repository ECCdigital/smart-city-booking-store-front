import { consola } from "consola";
import { logConsolaThroughPino } from "~~/server/utils/nuxtLog.js";
import { logRequests } from "~~/server/utils/requestLog.js";

/**
 * The log standard on the server (ECCdigital/tickets#1454): every request
 * gets its `request_id` and, when it fails or is slow, its line
 * `http.request`; consola and `console` come out through pino as
 * `nuxt.log`. Every line is one JSON line on stdout.
 */
export default defineNitroPlugin((nitroApp) => {
  logConsolaThroughPino(consola);
  logRequests(nitroApp.h3App);
});
