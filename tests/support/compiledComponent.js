import { readFileSync } from "node:fs";
import { join } from "node:path";

import { compileScript, parse } from "vue/compiler-sfc";

/**
 * A component of `app/` as an object, compiled with its script and without
 * Nuxt: its imports are taken from `modules`, by path, and Nuxt's
 * auto-imports from `autoImports`, by name. Stylesheets are left out, and the
 * component runs as in the browser.
 */
export function compiledComponent(path, { modules, autoImports }) {
  const file = join(import.meta.dirname, "../../app", path);
  const { descriptor } = parse(readFileSync(file, "utf8"), { filename: file });
  const { content } = compileScript(descriptor, {
    id: path,
    inlineTemplate: true,
  });
  const code = content
    .replace(
      /^import\s+\{([^}]*)\}\s+from\s+["']([^"']+)["'];?$/gm,
      (_, names, from) =>
        `const {${names.replace(/\s+as\s+/g, ": ")}} = modules[${JSON.stringify(from)}];`,
    )
    .replace(
      /^import\s+(\w+)\s+from\s+["']([^"']+)["'];?$/gm,
      (_, name, from) =>
        `const ${name} = modules[${JSON.stringify(from)}].default;`,
    )
    .replace(/^import\s+["'][^"']+["'];?$/gm, "")
    .replace(/\bimport\.meta\.client\b/g, "true")
    .replace(/^export default\s*/m, "return ");
  const names = Object.keys(autoImports);
  return new Function("modules", ...names, code)(
    modules,
    ...names.map((name) => autoImports[name]),
  );
}
