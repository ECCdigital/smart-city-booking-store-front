/**
 * The look of the refusals of the checkout for `UAlert`: a red box with a
 * border, a darker title and the text beneath it. Each text reaches AA
 * contrast on its background in light and dark mode.
 */
export const CHECKOUT_ERROR_UI = Object.freeze({
  root: "items-start gap-3 rounded-xl border-2 border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950",
  // Iconify sizes an icon to 1em ahead of `size-5`: 20px through the font.
  icon: "mt-0.5 text-xl text-red-600 dark:text-red-400",
  title: "text-base font-semibold text-red-800 dark:text-red-200",
  description: "mt-1 text-sm opacity-100 text-red-700 dark:text-red-300",
});
