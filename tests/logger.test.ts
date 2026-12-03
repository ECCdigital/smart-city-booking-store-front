import { beforeEach, describe, expect, it } from "vitest";
import { logger, useDestination } from "~~/server/api/utils/logger.js";
import { checkLines } from "./support/logLines.js";

/**
 * ECCdigital/tickets#1454: an error goes into the logger as `{ err }` and
 * comes out as `err_message`, and from level 50 on as `err_stack`, each on
 * one line.
 */

let written: string[];

const lines = () => checkLines(written.map((line) => JSON.parse(line)));

beforeEach(() => {
  written = [];
  useDestination({ write: (line: string) => written.push(line) });
});

describe("an error handed to the logger", () => {
  it("carries its stack on one line from level 50 on", () => {
    logger.error({ log_event: "test.case", err: new Error("Database gone") }, "Case failed");

    const [line] = lines();
    expect(line).toMatchObject({ level: 50, err_message: "Database gone" });
    expect(line.err_stack).toMatch(/^Error: Database gone \| at /);
  });

  it("carries no stack below level 50", () => {
    logger.warn({ log_event: "test.case", err: new Error("Font unreadable") }, "Case odd");

    const [line] = lines();
    expect(line).toMatchObject({ level: 40, err_message: "Font unreadable" });
    expect(line).not.toHaveProperty("err_stack");
  });

  it("keeps at most 500 characters of the message, on one line", () => {
    logger.error({ log_event: "test.case", err: new Error(`first\n${"x".repeat(600)}`) }, "Case failed");

    const [line] = lines();
    expect(line.err_message).toBe(`first | ${"x".repeat(492)}`);
  });
});
