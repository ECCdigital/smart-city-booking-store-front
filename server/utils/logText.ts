/**
 * Text for a log line after the log standard (ECCdigital/tickets#1419):
 * every value stays on one line, a message keeps at most 500 characters.
 */

/** What `err_message` and `msg` keep of a longer text. */
export const MESSAGE_MAX = 500;

/**
 * `text` on one line: its lines trimmed, empty ones dropped, joined by
 * ` | `. `mapLine` may change each line first, such as a frame of a stack.
 */
export function oneLine(text: unknown, mapLine: (line: string) => string = (line) => line): string {
  return String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(mapLine)
    .join(" | ");
}

/** `text` on one line and cut to `MESSAGE_MAX` characters. */
export function shortMessage(text: unknown): string {
  return oneLine(text).slice(0, MESSAGE_MAX);
}
