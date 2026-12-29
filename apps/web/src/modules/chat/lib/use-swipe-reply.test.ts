import { expect, it } from "vitest";
import { swipeIntent, swipeShift } from "./use-swipe-reply";

it("swipes only on a mostly sideways move to the left", () => {
  expect(swipeIntent(-6, 4)).toBe("wait");
  expect(swipeIntent(-20, 5)).toBe("swipe");
  expect(swipeIntent(-20, 18)).toBe("ignore");
  expect(swipeIntent(20, 0)).toBe("ignore");
  expect(swipeIntent(0, -30)).toBe("ignore");
});

it("follows the finger, then slows down and stops", () => {
  expect(swipeShift(30)).toBe(0);
  expect(swipeShift(-40)).toBe(40);
  expect(swipeShift(-400)).toBe(76);
});
