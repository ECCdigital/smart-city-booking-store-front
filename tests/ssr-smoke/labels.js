// The withdrawal form after a full page load (ECCdigital/tickets#1694): the
// server renders it, the browser hydrates it, and the label, the hint and the
// field of „Nachricht an den Anbieter“ still belong together. Their ids come
// from Vue's `useId()`, which has to count alike on both sides. Only the built
// client shows whether it does, so a headless Chrome opens the page and hands
// back its DOM. `CHROME_PATH` names the browser where it is not found. Without
// one the check is skipped, in the CI it fails.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { JSDOM } from "jsdom";
import { TENANT } from "./backend-stub.js";

const BOOKING = "booking-withdrawal";
const LABEL = "Nachricht an den Anbieter";
const HINT = "Höchstens 2000 Zeichen";

const WITHDRAWAL_FORM = {
  booking: {
    id: BOOKING,
    tenantId: TENANT,
    title: "Smoke-Raum",
    bookableTitles: ["Smoke-Raum"],
    timeBegin: Date.UTC(2026, 11, 20, 17),
    timeEnd: Date.UTC(2026, 11, 20, 19),
  },
  tenantName: "Smoke-Mandant",
  group: null,
  paid: true,
  amountEur: 20,
  withdrawalOffered: true,
  openRequest: null,
};

/** The path of an installed Chrome or Chromium, or undefined. */
function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"];
  return [
    ...(process.env.PATH ?? "")
      .split(delimiter)
      .flatMap((dir) => names.map((name) => join(dir, name))),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find((path) => existsSync(path));
}

/** The document behind `url` once Chrome has run its scripts. */
async function hydratedDocument(chrome, url) {
  const profile = await mkdtemp(join(tmpdir(), "ssr-smoke-chrome-"));
  try {
    const { stdout } = await promisify(execFile)(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--accept-lang=de-DE",
        `--user-data-dir=${profile}`,
        "--virtual-time-budget=10000",
        "--dump-dom",
        url,
      ],
      { maxBuffer: 50 * 1024 * 1024, timeout: 60_000 },
    );
    return new JSDOM(stdout).window.document;
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** What is wrong with the field „Nachricht an den Anbieter“, or nothing. */
function messageFieldProblem(document) {
  // The navigation offers the sign-in only once it is mounted. Without it the
  // page is the server's alone, where the ids always agree.
  if (!document.querySelector('a[href^="/login"]')) return "the page was not hydrated";
  const field = document.querySelector("textarea");
  if (!field) return "no message field on the page";
  const label = [...document.querySelectorAll("label")].find((element) =>
    element.textContent.includes(LABEL),
  );
  if (!label) return "no label on the page";
  if (label.htmlFor !== field.id) {
    return `the label names "${label.htmlFor}", the field is "${field.id}"`;
  }
  const hints = field.getAttribute("aria-describedby")?.split(/\s+/) ?? [];
  if (!hints.length) return "the field names no hint";
  if (!hints.some((id) => document.getElementById(id)?.textContent.includes(HINT))) {
    return `the field names "${hints.join(" ")}", which is not its hint`;
  }
}

/**
 * What is wrong with the labels after a full page load, one line per problem.
 *
 * @param {string} base - The storefront's address.
 * @param {{ routes: Record<string, unknown> }} backend - The backend stand-in.
 * @returns {Promise<string[]>}
 */
export async function labelProblems(base, backend) {
  const name = "labels after hydration";
  const chrome = chromePath();
  if (!chrome) {
    const reason = "no Chrome found, set CHROME_PATH";
    console.log(`${process.env.CI ? "FAIL" : "skip"} ${name}: ${reason}`);
    return process.env.CI ? [`${name}: ${reason}`] : [];
  }
  backend.routes[`/api/${TENANT}/bookings/${BOOKING}/withdrawal-request`] = WITHDRAWAL_FORM;
  const url = `${base}/withdrawal/${TENANT}/${BOOKING}?token=smoke`;
  const problem = await hydratedDocument(chrome, url).then(
    messageFieldProblem,
    (error) => `Chrome failed: ${error.message}`,
  );
  console.log(`${problem ? "FAIL" : "ok  "} ${name}`);
  return problem ? [`${name}: ${problem}`] : [];
}
