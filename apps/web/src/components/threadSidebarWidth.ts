export const THREAD_SIDEBAR_WIDTH_STORAGE_KEY = "chat_thread_sidebar_width";
const THREAD_SIDEBAR_DEFAULT_WIDTH = 16 * 16;
const THREAD_SIDEBAR_MIN_WIDTH = 13 * 16;
export const THREAD_MAIN_CONTENT_MIN_WIDTH = 40 * 16;
const FLOATING_INSET_DESKTOP_MIN_WIDTH = 768;
const FLOATING_INSET_TRAILING_REM = 0.5;
const FLOATING_INSET_HORIZONTAL_BORDER_PX = 2;

export function resolveFloatingInsetHorizontalChromePx(
  viewportWidth: number,
  rootFontSizePx = 16,
): number {
  if (viewportWidth < FLOATING_INSET_DESKTOP_MIN_WIDTH) return 0;
  const resolvedRootFontSize =
    Number.isFinite(rootFontSizePx) && rootFontSizePx > 0 ? rootFontSizePx : 16;
  return (
    Math.ceil(resolvedRootFontSize * FLOATING_INSET_TRAILING_REM) +
    FLOATING_INSET_HORIZONTAL_BORDER_PX
  );
}

export function resolveThreadSidebarMinimumWidth(headerWidth: number): number {
  return Math.max(THREAD_SIDEBAR_MIN_WIDTH, Math.ceil(headerWidth));
}

export function resolveThreadSidebarMaximumWidth(
  viewportWidth: number,
  minimumWidth = THREAD_SIDEBAR_MIN_WIDTH,
  horizontalChromePx = 0,
): number {
  const resolvedChrome =
    Number.isFinite(horizontalChromePx) && horizontalChromePx > 0
      ? Math.ceil(horizontalChromePx)
      : 0;
  return Math.max(
    minimumWidth,
    Math.floor(viewportWidth) - THREAD_MAIN_CONTENT_MIN_WIDTH - resolvedChrome,
  );
}

export function clampThreadSidebarWidth(
  width: number,
  minimumWidth: number,
  maximumWidth: number,
): number {
  return Math.min(maximumWidth, Math.max(minimumWidth, width));
}

export function resolveInitialThreadSidebarWidth(storedWidth: number | null): number {
  return storedWidth === null
    ? THREAD_SIDEBAR_DEFAULT_WIDTH
    : Math.max(THREAD_SIDEBAR_MIN_WIDTH, storedWidth);
}
