import { createConsola } from "consola";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runInRequest, useDestination } from "~~/server/api/utils/logger.js";
import { logConsolaThroughPino } from "~~/server/utils/nuxtLog.js";
import { checkLines } from "./support/logLines.js";

/**
 * ECCdigital/tickets#1454: what Nuxt, Nitro and Vue write through consola or
 * `console` comes out as one JSON line `nuxt.log`, on the level of consola.
 */

let written: string[];
let consola: ReturnType<typeof createConsola>;

const lines = () => checkLines(written.map((line) => JSON.parse(line)));

beforeEach(() => {
  written = [];
  useDestination({ write: (line: string) => written.push(line) });
  consola = createConsola();
  logConsolaThroughPino(consola);
});

afterEach(() => {
  consola.restoreConsole();
});

describe("a warning of consola", () => {
  it("is one line nuxt.log on warn", () => {
    consola.warn("[nuxt] Unknown locale", { locale: "fr" });

    expect(lines()).toEqual([
      expect.objectContaining({
        level: 40,
        log_event: "nuxt.log",
        msg: "[nuxt] Unknown locale { locale: 'fr' }",
      }),
    ]);
  });

  it("carries the request_id of the request being served", () => {
    runInRequest({ requestId: "id-der-seite", errCode: null }, () => consola.warn("[Vue warn] x"));

    expect(lines()).toEqual([expect.objectContaining({ request_id: "id-der-seite" })]);
  });
});

describe("the levels of consola", () => {
  it.each([
    ["fatal", 60],
    ["error", 50],
    ["warn", 40],
    ["info", 30],
    ["log", 30],
    ["success", 30],
    ["debug", 20],
  ] as const)("%s is level %i", (type, level) => {
    process.env.LOG_LEVEL = "debug";
    useDestination({ write: (line: string) => written.push(line) });
    delete process.env.LOG_LEVEL;

    consola[type]("Something");

    expect(lines()).toEqual([expect.objectContaining({ level, log_event: "nuxt.log" })]);
  });
});

describe("an error through consola", () => {
  it("is one line with internal_error, err_message and the stack", () => {
    const error = new Error("Icon collection not found");

    consola.error(error);

    const [line] = lines();
    expect(line).toMatchObject({
      level: 50,
      log_event: "nuxt.log",
      err_code: "internal_error",
      err_message: "Icon collection not found",
    });
    expect(line.err_stack).toMatch(/^Error: Icon collection not found \| at /);
  });
});

describe("a crash of the process, as Nitro reports it", () => {
  it.each(["uncaughtException", "unhandledRejection"])("%s is one line process.crash on fatal", (type) => {
    console.error(`[${type}]`, new Error("Pool destroyed"));

    const [line, ...more] = lines();
    expect(more).toEqual([]);
    expect(line).toMatchObject({
      level: 60,
      log_event: "process.crash",
      msg: type,
      err_message: "Pool destroyed",
    });
    expect(line.err_stack).toMatch(/^Error: Pool destroyed \| at /);
  });
});

describe("console of the server", () => {
  it("goes through consola, a multi-line object as one line", () => {
    console.warn("[Vue warn]: Hydration", { nested: { deep: [1, 2, 3], text: "a\nb" } });

    expect(lines()).toEqual([
      expect.objectContaining({
        level: 40,
        log_event: "nuxt.log",
        msg: "[Vue warn]: Hydration { nested: { deep: [ 1, 2, 3 ], text: 'a\\nb' } }",
      }),
    ]);
  });

  it("drops Nitro's request error, which the request line writes once", () => {
    console.error("[request error] [unhandled] [GET] http://localhost/\n", new Error("boom"));

    expect(lines()).toEqual([]);
  });
});
