import { AsyncLocalStorage } from "node:async_hooks";
import pino from "pino";
import { version } from "../../../package.json";

/**
 * The storefront's logger, after the log standard (ECCdigital/tickets#1419):
 * one flat JSON line per entry on stdout, field names in snake_case,
 * `version` on every line and `request_id` on every line of a request. No
 * transport: in development `npm run dev` pipes the lines through
 * pino-pretty.
 *
 * Every line names its `log_event` (`<area>.<action>`) and a short `msg`
 * without personal data:
 *
 *     logger.info({ log_event: "auth.sso", step: "callback", result: "rejected" }, "SSO step rejected");
 *
 * `logger` always writes with the `request_id` of the request being served.
 * An error goes in as `{ err }` and comes out as `err_message` and, from
 * level 50 (error) on, `err_stack`, each on one line.
 */

const ERR_MESSAGE_MAX = 500;

function oneLine(value) {
  return String(value)
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" | ");
}

/** pino's number of `error`: from here on a line carries the stack. */
const ERROR_LEVEL = 50;

/**
 * The one serializer for `err`: `err_message` (at most 500 characters) and,
 * on a line of `level` 50 or above, `err_stack`.
 */
function errFields(err, level) {
  if (!err) return {};
  return {
    err_message: oneLine(err.message || String(err)).slice(0, ERR_MESSAGE_MAX),
    ...(err.stack && level >= ERROR_LEVEL ? { err_stack: oneLine(err.stack) } : {}),
  };
}

/** `info` in production. `LOG_LEVEL=debug` only for a while during an incident. */
function level() {
  const wanted = String(process.env.LOG_LEVEL || "").trim().toLowerCase();
  return Object.hasOwn(pino.levels.values, wanted) ? wanted : "info";
}

function build(destination) {
  return pino(
    {
      level: level(),
      base: { version },
      messageKey: "msg",
      // A net only: lines never carry these on purpose.
      redact: {
        paths: [
          "authorization",
          "cookie",
          "password",
          "token",
          "access_token",
          "refresh_token",
          "*.authorization",
          "*.cookie",
          "*.password",
          "*.token",
        ],
        censor: "[redacted]",
      },
      hooks: {
        logMethod(args, method, level) {
          const [object, ...rest] = args;
          if (!object?.err) return method.apply(this, args);
          const { err, ...fields } = object;
          return method.apply(this, [{ ...fields, ...errFields(err, level) }, ...rest]);
        },
      },
    },
    destination,
  );
}

let root = build(pino.destination({ dest: 1, sync: true }));

/** Points every later line at `destination`, e.g. a test's capture. */
export function useDestination(destination) {
  root = build(destination);
}

const requestContext = new AsyncLocalStorage();

/**
 * The request being served, or `undefined` outside one: its `requestId`, to
 * hand on as `x-request-id`, and `errCode`, which whoever knows the code of
 * the error behind the answer (the API's `code`) sets for the request line.
 */
export function currentRequest() {
  return requestContext.getStore();
}

/** Runs `fn` as part of `request` (see `currentRequest`). */
export function runInRequest(request, fn) {
  return requestContext.run(request, fn);
}

function current() {
  const request = currentRequest();
  return request ? root.child({ request_id: request.requestId }) : root;
}

/**
 * The logger, with the `request_id` of the request being served.
 * @type {import("pino").Logger}
 */
export const logger = new Proxy(
  {},
  {
    get(_target, key) {
      const log = current();
      const value = log[key];
      return typeof value === "function" ? value.bind(log) : value;
    },
  },
);
