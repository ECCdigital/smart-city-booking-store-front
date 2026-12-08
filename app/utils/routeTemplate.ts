/**
 * The template of a route, such as `/bookables/:id()`, never the path with
 * its values: what the log names as `http_route` and `page_route`
 * (ECCdigital/tickets#1419). A path no page matches has none.
 */
export function routeTemplate(route: { matched: { path: string }[] }): string | undefined {
  return route.matched.at(-1)?.path;
}
