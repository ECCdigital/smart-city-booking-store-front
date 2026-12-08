import { computed, unref } from "vue";
import { UModal, USlideover } from "#components";

/** The sheet's frame: most of the width, a rounded top, never the full height. */
const SHEET_CONTENT =
  "w-[90vw] mx-auto min-h-[50dvh] max-h-[90dvh] rounded-t-2xl shadow-lg";

/**
 * One dialog body in two frames: a modal on a wide window, a sheet sliding up
 * from the bottom edge on a narrow one. The caller binds `overlay` to
 * `<component :is>` and spreads `overlayProps` onto it; both frames take the
 * same title, description and slots. Closed, neither renders anything, so the
 * server's choice (no window width) never clashes with the client's.
 *
 * @param {import("vue").Ref<boolean>} isWide Whether the window is wide enough
 *   for the modal, from `useBreakpointCheck`
 * @param {Object} [ui] Slot classes both frames share, e.g. `{ title: "font-bold" }`
 */
export function useResponsiveOverlay(isWide, ui = {}) {
  const overlay = computed(() => (unref(isWide) ? UModal : USlideover));
  const overlayProps = computed(() =>
    unref(isWide)
      ? { ui }
      : { side: "bottom", ui: { ...ui, content: SHEET_CONTENT } },
  );
  return { overlay, overlayProps };
}
