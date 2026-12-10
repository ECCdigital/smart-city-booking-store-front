import { describe, expect, it } from "vitest";
import { focusOnWithdrawalItem } from "~/utils/bookingWithdrawal.js";

/**
 * The withdrawal's hint opens on the keyboard focus of its own menu entry,
 * not of the menu around it, which also holds the label.
 */
describe("focusOnWithdrawalItem", () => {
  const item = { role: "menuitem" };
  const menu = { role: "menu" };
  const label = {
    closest: (selector) => (selector.includes("menuitem") ? item : null),
  };

  it("is the entry that holds the label", () => {
    expect(focusOnWithdrawalItem(item, label)).toBe(true);
  });

  it("is not the menu around it, nor another entry", () => {
    expect(focusOnWithdrawalItem(menu, label)).toBe(false);
    expect(focusOnWithdrawalItem({ role: "menuitem" }, label)).toBe(false);
  });

  it("is nothing without the label", () => {
    expect(focusOnWithdrawalItem(item, null)).toBe(false);
  });
});
