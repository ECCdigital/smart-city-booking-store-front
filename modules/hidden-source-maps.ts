import { mkdir, readdir, rename } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { defineNuxtModule } from "@nuxt/kit";

/** Every file below `dir` whose name ends in `.map`. */
async function sourceMaps(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".map"))
    .map((entry) => join(entry.parentPath, entry.name));
}

/**
 * The client's `hidden` source maps (`sourcemap.client` in `nuxt.config.js`)
 * go beside the server, never among the public files (ECCdigital/tickets#1457):
 * once Nitro has copied the client build to `.output/public`, and before it
 * lists the public files it serves, every `.map` moves to
 * `.output/sourcemaps` at the same path, e.g. `_nuxt/<file>.js.map`. There
 * the BFF translates the stacks of browser errors with them; a request for
 * `/_nuxt/<file>.js.map` finds nothing.
 */
export default defineNuxtModule({
  meta: { name: "hidden-source-maps" },
  setup(_options, nuxt) {
    nuxt.hook("nitro:build:public-assets", async (nitro) => {
      const publicDir = nitro.options.output.publicDir;
      const target = join(nitro.options.output.dir, "sourcemaps");
      for (const file of await sourceMaps(publicDir)) {
        const moved = join(target, relative(publicDir, file));
        await mkdir(dirname(moved), { recursive: true });
        await rename(file, moved);
      }
    });
  },
});
