import { describe, expect, it } from "vitest";

import { classesOf, templateOf, type TemplateNode } from "./fixtures/templateAst";

/** Vue's `NodeTypes` for a directive such as `:class`. */
const DIRECTIVE = 7;

/** The part of a directive of Vue's template AST the test reads. */
interface Directive {
  type: number;
  name: string;
  arg?: { content: string };
  exp?: { content: string };
}

/** Every element of a template, depth first. */
function elementsOf(node: TemplateNode): TemplateNode[] {
  const children = (node.children ?? []).filter((child) => child.type === 1);
  return [node, ...children.flatMap(elementsOf)];
}

/** The class lists of an element: its static `class` and every string of `:class`. */
function classListsOf(node: TemplateNode): string[][] {
  const bound = (node.props as Directive[] | undefined)
    ?.filter(
      (prop) =>
        prop.type === DIRECTIVE &&
        prop.name === "bind" &&
        prop.arg?.content === "class",
    )
    .flatMap((prop) =>
      [...(prop.exp?.content ?? "").matchAll(/'([^']*)'|"([^"]*)"/g)].map(
        (match) => (match[1] ?? match[2] ?? "").split(/\s+/).filter(Boolean),
      ),
    );
  return [classesOf(node), ...(bound ?? [])];
}

/**
 * Below 640 px the result cards show their information closer together
 * (ECCdigital/tickets#1509): each information block outside `mapDetailMode`
 * has `my-2`, and `sm:my-5` keeps the old spacing from `sm` on.
 */
describe("the spacing of the result cards", () => {
  it.each([
    ["app/components/search/ResultCardBookableContent.vue", 2],
    ["app/components/search/ResultCardEventContent.vue", 3],
  ])("%s spaces its %i information blocks responsively", (file, blocks) => {
    const lists = elementsOf(templateOf(file)).flatMap(classListsOf);

    const responsive = lists.filter(
      (list) => list.includes("my-2") && list.includes("sm:my-5"),
    );
    const bare = lists.filter(
      (list) => list.includes("my-5") && !list.includes("sm:my-5"),
    );

    expect(responsive).toHaveLength(blocks);
    expect(bare).toEqual([]);
  });
});
