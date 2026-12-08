import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";
import { fileURLToPath } from "node:url";

/**
 * No `console.*` in server code and in app code that runs during the server
 * render (ECCdigital/tickets#1456): `npm run lint:check`, part of the CI,
 * fails on one. Files that only run in the browser keep it, `dropConsole`
 * strips it from the client bundle.
 */

const eslint = new ESLint({ cwd: fileURLToPath(new URL("../", import.meta.url)) });

/** The rules `npm run lint:check` breaks for `code` at `filePath`. */
async function brokenRules(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages
    .filter((message) => message.severity === 2)
    .map((message) => message.ruleId);
}

const script = (body: string) => `<script setup>\n${body}\n</script>\n`;

describe("console in the storefront's code", () => {
  it.each([
    ["server/api/probe.get.js", 'export default () => { console.log("probe"); };\n'],
    ["server/utils/probe.ts", 'export function probe() { console.error("probe"); }\n'],
    ["stores/probe.js", 'export function probe() { console.warn("probe"); }\n'],
    ["app/composables/api/useProbe.js", 'export function useProbe() { console.error("probe"); }\n'],
    ["app/pages/probe.vue", script('console.log("probe");')],
    ["app/components/home/Probe.vue", script('console.error("probe");')],
  ])("fails the lint in %s", async (filePath, code) => {
    expect(await brokenRules(filePath, code)).toContain("no-console");
  }, 30_000);

  it.each([
    ["app/components/mobileKey/Probe.vue", script('console.error("probe");')],
    ["app/components/hero/Probe.client.vue", script('console.warn("probe");')],
    ["app/plugins/probe.client.js", 'console.warn("probe");\n'],
  ])("is left to dropConsole in the browser-only %s", async (filePath, code) => {
    expect(await brokenRules(filePath, code)).not.toContain("no-console");
  }, 30_000);
});
