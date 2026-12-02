import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SourceMapConsumer } from "source-map-js";

/** Only the top frames are looked up in a map; the rest stay as they came. */
const MAX_RESOLVED_FRAMES = 10;

/** `err_stack` of a browser error carries at most 4 KB. */
const MAX_STACK_BYTES = 4096;

/**
 * A frame of the storefront's own bundle: `<origin>[/<base>]/_nuxt/<file>.js:<line>:<column>`,
 * in Chrome as `at fn (url:l:c)`, in Firefox and Safari as `fn@url:l:c`.
 */
const BUNDLE_FRAME =
  /^(?:at\s+)?(?:(.*?)\s*[@(]\s*)?(?:https?:\/\/[^\s/]+)?(?:\/[^\s:]*)?\/_nuxt\/([\w.-]+\.js):(\d+):(\d+)\)?$/;

/** Any frame, own or foreign: it ends in `:<line>:<column>`. */
const ANY_FRAME = /:\d+:\d+\)?$/;

/** `../../../../app/pages/index.vue` → `app/pages/index.vue`. */
function shortSource(source) {
  return source.replace(/^(?:\.\.?\/)+/, "");
}

/** Cuts `text` to at most `bytes` bytes of UTF-8, never inside a character. */
function cutToBytes(text, bytes) {
  if (Buffer.byteLength(text) <= bytes) return text;
  // A character cut in half decodes to U+FFFD at the end.
  return Buffer.from(text).subarray(0, bytes).toString().replace(/�$/, "");
}

/**
 * Translates the minified stack of a browser error through the `hidden`
 * source maps in `mapDir` (`_nuxt/<file>.js.map`, see
 * `modules/hidden-source-maps.ts`). Each map is read once and kept; a name
 * without a map is looked up again, so only files the build made are kept.
 */
export function createStackTranslator(mapDir) {
  const consumers = new Map();

  function consumerFor(file) {
    if (consumers.has(file)) return consumers.get(file);
    try {
      const raw = readFileSync(join(mapDir, "_nuxt", `${file}.map`), "utf8");
      const consumer = new SourceMapConsumer(JSON.parse(raw));
      consumers.set(file, consumer);
      return consumer;
    } catch {
      return null;
    }
  }

  function translateFrame(frame) {
    const match = BUNDLE_FRAME.exec(frame);
    if (!match) return null;
    const [, fn, file, line, column] = match;
    const consumer = consumerFor(file);
    if (!consumer) return null;
    const original = consumer.originalPositionFor({
      line: Number(line),
      column: Number(column) - 1,
    });
    if (!original.source) return null;
    const name = original.name || fn || "<anonymous>";
    return `at ${name} (${shortSource(original.source)}:${original.line}:${original.column + 1})`;
  }

  /**
   * `{ errStack, stackResolved }`: the stack on one line, at most 4 KB, its
   * top 10 frames translated where a map knows them. `stackResolved` is true
   * once one frame was translated.
   */
  return function translate(stack) {
    let frames = 0;
    let stackResolved = false;
    const lines = String(stack)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        if (!ANY_FRAME.test(line)) return line;
        frames += 1;
        if (frames > MAX_RESOLVED_FRAMES) return line;
        const translated = translateFrame(line);
        if (!translated) return line;
        stackResolved = true;
        return translated;
      });
    return { errStack: cutToBytes(lines.join(" | "), MAX_STACK_BYTES), stackResolved };
  };
}
