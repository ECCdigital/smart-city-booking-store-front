// Copies the backend's checkout reason codes (`CHECKOUT_REASONS`) into
// `shared/checkoutReasons.json`. The storefront
// names every code with a cause and an action in `de.json` and `en.json`;
// `tests/checkoutReasons.test.js` fails as soon as a code of that file has no
// text, and `--check` fails as soon as the file differs from the backend.
//
// Why a generated copy and not a request at run time or a package: the codes
// are i18n keys, so they are needed when the texts are written and tested, not
// when a page runs. The copy keeps the tests offline and shows a new code as a
// diff in the pull request. The admin UI takes over this script and its file.
//
// Run by hand, with network, when the backend gets a new code or the
// storefront moves to a new backend line:
//
//   node scripts/checkout-reasons.mjs                       # write the file
//   node scripts/checkout-reasons.mjs --check               # fail on a drift
//   node scripts/checkout-reasons.mjs --ref version/4.7.x   # another branch or tag
//   node scripts/checkout-reasons.mjs --from ../smart-city-booking-backend
//                                                           # a local checkout
//
// Nothing of it runs at build or at run time.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const REPOSITORY = "ECCdigital/smart-city-booking-backend";
const DEFAULT_REF = "version/4.6.x";
const SOURCE_PATH = "src/commons/services/checkout/checkout-reasons.js";
const TARGET = new URL("../shared/checkoutReasons.json", import.meta.url);

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : process.argv[index + 1];
}

async function readSource({ from, ref }) {
  if (from) return readFileSync(join(from, SOURCE_PATH), "utf8");
  const url = `https://raw.githubusercontent.com/${REPOSITORY}/${ref}/${SOURCE_PATH}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}`);
  }
  return response.text();
}

/**
 * The entries of the object literal `CHECKOUT_REASONS` in the backend's
 * module, in its order. Only `NAME: "checkout.code"` lines count; comments
 * and the other objects of the module are skipped.
 */
function parseCheckoutReasons(source) {
  const block = /const CHECKOUT_REASONS = \{([\s\S]*?)\n\};/.exec(source);
  if (!block) throw new Error("CHECKOUT_REASONS not found");
  const reasons = {};
  for (const [, name, code] of block[1].matchAll(
    /^\s*([A-Z0-9_]+):\s*"([^"]+)",?\s*$/gm,
  )) {
    reasons[name] = code;
  }
  if (Object.keys(reasons).length === 0) {
    throw new Error("CHECKOUT_REASONS has no entries");
  }
  return reasons;
}

async function main() {
  const ref = argument("--ref") ?? DEFAULT_REF;
  const from = argument("--from");
  const reasons = parseCheckoutReasons(await readSource({ from, ref }));
  const next = `${JSON.stringify(
    { source: { repository: REPOSITORY, ref, path: SOURCE_PATH }, reasons },
    null,
    2,
  )}\n`;

  if (process.argv.includes("--check")) {
    const current = JSON.parse(readFileSync(TARGET, "utf8"));
    const want = JSON.stringify(Object.entries(reasons).sort());
    const have = JSON.stringify(Object.entries(current.reasons ?? {}).sort());
    if (want !== have) {
      console.error(
        `shared/checkoutReasons.json differs from ${from ?? `${REPOSITORY}@${ref}`}. Run node scripts/checkout-reasons.mjs and add the texts of the new codes.`,
      );
      process.exit(1);
    }
    console.log(
      `shared/checkoutReasons.json matches ${from ?? `${REPOSITORY}@${ref}`}.`,
    );
    return;
  }

  writeFileSync(TARGET, next);
  console.log(
    `Wrote ${Object.keys(reasons).length} codes to shared/checkoutReasons.json.`,
  );
}

await main();
