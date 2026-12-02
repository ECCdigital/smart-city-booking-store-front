/**
 * Whether a browser error is a chunk the browser could not load, mostly
 * after a deploy replaced the files of the build (ECCdigital/tickets#1457):
 * a `ChunkLoadError`, or a dynamic import that failed, in the words of
 * Chrome, Firefox and Safari, or a stylesheet Vite could not preload. The
 * client reports it even without a frame of its own bundle, the BFF writes
 * it on warn as `chunk_load_failed`.
 */
const CHUNK_LOAD_FAILURE =
  /^Loading (?:CSS )?chunk \S+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

export function isChunkLoadFailure(
  name: string | undefined | null,
  message: string | undefined | null,
): boolean {
  return name === "ChunkLoadError" || CHUNK_LOAD_FAILURE.test(String(message ?? ""));
}
