// Errors from the browser in the built server (ECCdigital/tickets#1457): the
// build's `hidden` source maps lie beside the server, are not served, and
// translate a frame of a real chunk in the line `browser.error`.
import { existsSync, readdirSync } from "node:fs";

const output = new URL("../../.output/", import.meta.url);

const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

/** Every file below `dir`, as paths relative to it. */
function filesBelow(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath ?? entry.path}/${entry.name}`);
}

/**
 * What is wrong with the browser errors, one line per problem.
 *
 * @param {string} base - The storefront's address, its own origin.
 * @param {() => string} stdout - Everything the server wrote on stdout so far.
 * @returns {Promise<string[]>}
 */
export async function browserErrorProblems(base, stdout) {
  const problems = [];
  const report = (name, problem) => {
    console.log(`${problem ? "FAIL" : "ok  "} browser errors: ${name}`);
    if (problem) problems.push(`browser errors, ${name}: ${problem}`);
  };
  const lines = (id) =>
    stdout()
      .split("\n")
      .filter((l) => l.startsWith("{"))
      .map((l) => JSON.parse(l))
      .filter((l) => l.log_event === "browser.error" && l.request_id === id);
  const send = async (body, origin = base) => {
    const res = await fetch(`${base}/api/browser-errors`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        "user-agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
      body: JSON.stringify(body),
    });
    await res.text();
    await settle();
    return { status: res.status, lines: lines(res.headers.get("x-request-id")) };
  };

  const html = await (await fetch(base + "/")).text();
  const chunk = html.match(/"(\/_nuxt\/[^"]+\.js)"/)?.[1];
  if (!chunk) {
    report("a chunk on /", "none found");
    return problems;
  }
  const file = chunk.slice("/_nuxt/".length);

  const publicMaps = filesBelow(new URL("public/", output)).filter((f) => f.endsWith(".map"));
  report("no source map among the public files", publicMaps.length > 0 && publicMaps.slice(0, 3).join(", "));
  report(
    "the chunk's source map beside the server",
    !existsSync(new URL(`sourcemaps/_nuxt/${file}.map`, output)) && `no .output/sourcemaps/_nuxt/${file}.map`,
  );
  const map = await fetch(`${base}${chunk}.map`);
  await map.text();
  report("the source map is not served", map.status !== 404 && `${chunk}.map answered ${map.status}`);
  const code = await (await fetch(base + chunk)).text();
  report("the chunk does not point at its map", code.includes("sourceMappingURL") && "sourceMappingURL in the chunk");

  // A frame in the middle of the chunk's longest line, as the browser names
  // it. The first line holds only what the bundler adds, without a mapping.
  const codeLines = code.split("\n");
  const longest = codeLines.reduce((best, l, i) => (l.length > codeLines[best].length ? i : best), 0);
  const column = Math.floor(codeLines[longest].length / 2);
  const own = await send({
    err_name: "TypeError",
    err_message: "smoke",
    err_stack: `TypeError: smoke\n    at a (${base}${chunk}:${longest + 1}:${column})`,
    page_route: "/",
    client_version: "smoke",
  });
  const [line] = own.lines;
  report(
    "a report writes browser.error with the translated stack",
    own.status !== 204
      ? `answered ${own.status}`
      : !line
        ? "no line"
        : (line.level !== 50 || !line.stack_resolved || line.err_stack.includes("/_nuxt/")) &&
          JSON.stringify(line),
  );
  // The stack names the storefront's own host where a frame stays raw; no
  // other field carries the address the report came from.
  const { err_stack: _stack, ...fields } = line ?? {};
  report("the line carries no address", JSON.stringify(fields).includes("127.0.0.1") && JSON.stringify(line));

  const foreign = await send({ err_message: "smoke" }, "https://evil.example");
  report(
    "a report from a foreign origin writes no line",
    foreign.status !== 204 ? `answered ${foreign.status}` : foreign.lines.length > 0 && JSON.stringify(foreign.lines),
  );

  const big = await send({ err_message: "m".repeat(1300), err_stack: `<anonymous> ${"x".repeat(8000)}` });
  report(
    "a body over 8 KB answers 204 without a line",
    big.status !== 204 ? `answered ${big.status}` : big.lines.length > 0 && "a line",
  );

  return problems;
}
