/**
 * Names the template of the page being rendered, such as `/bookables/:id()`,
 * for the request line `http.request` (`server/utils/requestLog.js`), which
 * never carries the path with its values. A path no page matches has none.
 */
export default defineNuxtPlugin(() => {
  const event = useRequestEvent();
  if (!event) return;
  const router = useRouter();
  const name = (route: typeof router.currentRoute.value) => route.matched.at(-1)?.path;
  event.context.pageRoute = name(router.currentRoute.value);
  router.afterEach((to) => {
    event.context.pageRoute = name(to);
  });
});
