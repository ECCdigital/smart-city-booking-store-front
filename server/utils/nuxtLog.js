import { formatWithOptions } from "node:util";
import { logger } from "~~/server/api/utils/logger.js";

const MSG_MAX = 500;

/** pino's level of a consola log, by its type and else its level. */
function pinoLevel({ type, level }) {
  if (type === "fatal") return "fatal";
  if (level <= 0) return "error";
  if (level === 1) return "warn";
  if (level <= 3) return "info";
  if (level === 4) return "debug";
  return "trace";
}

/**
 * Nitro's own line for a failed request (`[request error] …`). The request
 * line `http.request` tells that problem once.
 */
function isNitroRequestError(args) {
  return typeof args[0] === "string" && args[0].startsWith("[request error]");
}

/**
 * Nitro's line for a crash of the process: `[uncaughtException]` or
 * `[unhandledRejection]` and the error. Its type, or `null` for another line.
 */
function nitroCrash(args) {
  const match = typeof args[0] === "string" && /^\[(uncaughtException|unhandledRejection)\]$/.exec(args[0]);
  return match ? match[1] : null;
}

/**
 * A crash of the process is one line `process.crash` on fatal, as in the
 * REST API. The storefront keeps running, as Nitro does.
 */
function logCrash(type, reason) {
  logger.fatal(
    {
      log_event: "process.crash",
      ...(reason instanceof Error ? { err: reason } : { err_message: String(reason).slice(0, MSG_MAX) }),
    },
    type,
  );
}

const nuxtLogReporter = {
  log(logObj) {
    const args = logObj.message
      ? [logObj.message, ...(logObj.additional ?? []), ...(logObj.args ?? [])]
      : (logObj.args ?? []);
    if (isNitroRequestError(args)) return;
    const crash = nitroCrash(args);
    if (crash) return logCrash(crash, args[1]);

    const err = args.find((arg) => arg instanceof Error);
    const rest = args.filter((arg) => arg !== err);
    const text = formatWithOptions({ breakLength: Infinity, colors: false }, ...rest)
      .split(/\r?\n/)
      .map((part) => part.trim())
      .filter(Boolean)
      .join(" | ");
    const tagged = logObj.tag ? `[${logObj.tag}] ${text}` : text;
    const level = pinoLevel(logObj);

    logger[level](
      {
        log_event: "nuxt.log",
        ...(level === "error" || level === "fatal" ? { err_code: "internal_error" } : {}),
        ...(err ? { err } : {}),
      },
      (tagged || err?.message || "").slice(0, MSG_MAX),
    );
  },
};

/**
 * Routes `consola` into pino (ECCdigital/tickets#1454): every log of Nuxt
 * and its modules, and every `console.*` on the server, which consola takes
 * over, comes out as one JSON line `log_event: nuxt.log` on the level of
 * consola, with the `request_id` of the request being served. pino decides
 * by `LOG_LEVEL` what is written.
 */
export function logConsolaThroughPino(consola) {
  consola.setReporters([nuxtLogReporter]);
  consola.level = 5;
  consola.wrapConsole();
}
