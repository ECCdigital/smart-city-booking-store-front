import { routeTemplate } from "~/utils/routeTemplate";

/**
 * Names the template of the page being rendered, such as `/bookables/:id()`,
 * for the request line `http.request` (`server/utils/requestLog.js`), which
 * never carries the path with its values. A path no page matches has none.
 */
export default defineNuxtPlugin(() => {
  const event = useRequestEvent();
  if (!event) return;
  const router = useRouter();
  event.context.pageRoute = routeTemplate(router.currentRoute.value);
  router.afterEach((to) => {
    event.context.pageRoute = routeTemplate(to);
  });
});
