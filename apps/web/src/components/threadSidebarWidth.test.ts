import { describe, expect, it } from "vite-plus/test";

import {
  clampThreadSidebarWidth,
  resolveFloatingInsetHorizontalChromePx,
  resolveInitialThreadSidebarWidth,
  resolveThreadSidebarMaximumWidth,
  resolveThreadSidebarMinimumWidth,
  THREAD_MAIN_CONTENT_MIN_WIDTH,
} from "./threadSidebarWidth";

function renderedWidth(
  sidebarWidth: number,
  viewportWidth: number,
  horizontalChromePx = 0,
): number {
  const minimumWidth = resolveThreadSidebarMinimumWidth(0);
  return clampThreadSidebarWidth(
    sidebarWidth,
    minimumWidth,
    resolveThreadSidebarMaximumWidth(viewportWidth, minimumWidth, horizontalChromePx),
  );
}

describe("thread sidebar width", () => {
  it("restores the stored width when the viewport widens after a narrow startup", () => {
    const sidebarWidth = resolveInitialThreadSidebarWidth(350);
    expect(renderedWidth(sidebarWidth, 840)).toBe(208);
    expect(renderedWidth(sidebarWidth, 1638)).toBe(350);
  });

  it("restores the default width when the viewport widens after a narrow startup", () => {
    const sidebarWidth = resolveInitialThreadSidebarWidth(null);
    expect(renderedWidth(sidebarWidth, 840)).toBe(208);
    expect(renderedWidth(sidebarWidth, 1638)).toBe(256);
  });

  it("accounts for the desktop floating inset frame to preserve the 640px inner workspace", () => {
    expect(resolveFloatingInsetHorizontalChromePx(767, 16)).toBe(0);
    expect(resolveFloatingInsetHorizontalChromePx(1280, 16)).toBe(10);
    expect(resolveFloatingInsetHorizontalChromePx(1280, 20)).toBe(12);

    const minimumWidth = resolveThreadSidebarMinimumWidth(0);
    const chrome = resolveFloatingInsetHorizontalChromePx(1280, 16);
    const maxSidebarWidth = resolveThreadSidebarMaximumWidth(1280, minimumWidth, chrome);
    expect(maxSidebarWidth).toBe(630);
    expect(1280 - maxSidebarWidth - chrome).toBe(THREAD_MAIN_CONTENT_MIN_WIDTH);
    expect(renderedWidth(700, 1280, chrome)).toBe(630);
  });
});
