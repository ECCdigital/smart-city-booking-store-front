// The log of the built server (ECCdigital/tickets#1454): every line on stdout
// is one JSON line in the field schema of the log standard, a request gets a
// new `request_id` back in `x-request-id`, and only a failed or slow request
// writes its line `http.request`, never one for a file.
import { lineProblems } from "../support/logLines.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * What is wrong with the server's output as a whole, one line per problem:
 * a line that is not JSON or breaks the field schema, a request that failed
 * on the server, the old `[nitro] GET` lines.
 *
 * @param {string} output - Everything the server wrote on stdout.
 * @returns {string[]}
 */
export function outputProblems(output) {
  const problems = [];
  for (const text of output.split("\n").filter((l) => l.trim())) {
    let line;
    try {
      line = JSON.parse(text);
    } catch {
      problems.push(`not a JSON line: ${text.slice(0, 200)}`);
      continue;
    }
    const broken = lineProblems(line);
    if (broken.length) problems.push(`${broken.join("; ")}: ${text.slice(0, 300)}`);
    if (line.log_event === "http.request" && line.level >= 50) {
      problems.push(`a request error: ${text.slice(0, 300)}`);
    }
  }
  if (output.includes("[nitro] GET")) problems.push("a line [nitro] GET");
  return problems;
}

/** The JSON lines the server wrote so far. */
function lines(output) {
  return output()
    .split("\n")
    .filter((l) => l.startsWith("{"))
    .map((l) => JSON.parse(l));
}

/**
 * The lines of a page alone. The BFF routes it calls while it renders write
 * their own lines with its id, such as the 401 of the session check for a
 * visitor who is not signed in.
 */
function ownLines(page) {
  return page.lines.filter((l) => !l.http_route?.startsWith("/api/"));
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

/**
 * What is wrong with the request id and the request lines, one line per
 * problem.
 *
 * @param {string} base - The storefront's address.
 * @param {() => string} output - Everything the server wrote on stdout so far.
 * @returns {Promise<string[]>}
 */
export async function logProblems(base, output) {
  const problems = [];
  const report = (name, problem) => {
    console.log(`${problem ? "FAIL" : "ok  "} log: ${name}`);
    if (problem) problems.push(`log, ${name}: ${problem}`);
  };
  const ask = async (path, headers = {}) => {
    const res = await fetch(base + path, { headers: { accept: "text/html", ...headers }, redirect: "manual" });
    await res.text();
    await settle();
    const id = res.headers.get("x-request-id");
    return { status: res.status, id, lines: lines(output).filter((l) => l.request_id === id) };
  };

  const unknown = await ask("/gibt-es-nicht", { "x-request-id": "fremd" });
  report(
    "a new request id in place of one from outside",
    !UUID.test(unknown.id ?? "") && `x-request-id ${JSON.stringify(unknown.id)}`,
  );
  const [line, ...more] = ownLines(unknown);
  report(
    "one line http.request on info for an unknown page",
    unknown.status !== 404
      ? `answered ${unknown.status}`
      : more.length || line?.log_event !== "http.request" || line.level !== 30 || line.http_status !== 404
        ? `lines ${JSON.stringify(ownLines(unknown))}`
        : line.http_route.includes("gibt-es-nicht") && `route with the path: ${line.http_route}`,
  );

  const asset = await ask("/_nuxt/gibt-es-nicht.js");
  report(
    "no line for a missing file",
    asset.status !== 404 ? `answered ${asset.status}` : asset.lines.length > 0 && JSON.stringify(asset.lines),
  );

  const home = await ask("/");
  const pageLines = ownLines(home);
  report(
    "no line for a page that renders",
    home.status !== 200 ? `answered ${home.status}` : pageLines.length > 0 && JSON.stringify(pageLines),
  );

  return problems;
}
