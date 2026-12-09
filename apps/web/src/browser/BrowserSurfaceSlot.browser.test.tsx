import "~/index.css";

import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { RightPanelSheet } from "../components/RightPanelSheet";
import { BrowserSurfaceSlot } from "./BrowserSurfaceSlot";
import { browserSurfaceElementId, useBrowserSurfaceStore } from "./browserSurfaceStore";

it("presents a webview in the right panel sheet above the sheet, and its overlays above the webview", async () => {
  const onFind = vi.fn();
  const onClose = vi.fn();
  await using _screen = await render(
    <RightPanelSheet open animationDurationMs={0} onClose={onClose}>
      <BrowserSurfaceSlot tabId="sheet-tab" visible className="h-40 w-40">
        <button type="button" className="pointer-events-auto" onClick={onFind}>
          Find in page
        </button>
      </BrowserSurfaceSlot>
    </RightPanelSheet>,
  );
  const sheet = document.querySelector('[data-slot="sheet-viewport"]');
  const sheetZIndex = Number(getComputedStyle(sheet!).zIndex);
  const webviewZIndex = useBrowserSurfaceStore.getState().byTabId["sheet-tab"]?.zIndex ?? 0;

  expect(sheetZIndex).toBe(46);
  expect(webviewZIndex).toBeGreaterThan(sheetZIndex);
  // The sheet aria-hides the webview's fixed layer, so the slot must own it for screen readers.
  expect(sheet!.querySelector("[data-browser-surface-slot]")?.getAttribute("aria-owns")).toBe(
    browserSurfaceElementId("sheet-tab"),
  );

  const find = page.getByRole("button", { name: "Find in page" });
  await expect.element(find).toBeVisible();
  const layer = find.element().closest<HTMLElement>("[data-browser-surface-overlay]");
  expect(Number(layer && getComputedStyle(layer).zIndex)).toBeGreaterThan(webviewZIndex);

  await find.click();
  expect(onFind).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
});

it("keeps overlays in place for an inline slot", async () => {
  await using _screen = await render(
    <div data-testid="panel">
      <BrowserSurfaceSlot tabId="inline-tab" visible className="h-40 w-40">
        <button type="button">Find in page</button>
      </BrowserSurfaceSlot>
    </div>,
  );
  const find = page.getByRole("button", { name: "Find in page" });
  await expect.element(find).toBeVisible();
  expect(find.element().closest('[data-testid="panel"]')).not.toBeNull();
  expect(useBrowserSurfaceStore.getState().byTabId["inline-tab"]?.zIndex).toBe(30);
  expect(document.querySelector("[data-browser-surface-slot]")?.hasAttribute("aria-owns")).toBe(
    false,
  );
});

it("inherits touching bottom rounded corners from [data-browser-surface-clip] when cornerRadius is omitted", async () => {
  await using _screen = await render(
    <div
      data-browser-surface-clip=""
      className="flex h-60 w-80 flex-col overflow-clip rounded-(--pane-inner-radius)"
    >
      <div className="h-10 shrink-0" />
      <div className="relative min-h-0 flex-1">
        <BrowserSurfaceSlot tabId="clipped-inline-tab" visible className="absolute inset-0" />
      </div>
    </div>,
  );
  expect(useBrowserSurfaceStore.getState().byTabId["clipped-inline-tab"]?.cornerRadius).toEqual({
    topLeft: 0,
    topRight: 0,
    bottomRight: 15,
    bottomLeft: 15,
  });
});

it("resolves 0 cornerRadius when not touching clip edges and preserves explicit numeric cornerRadius", async () => {
  await using _screen = await render(
    <div
      data-browser-surface-clip=""
      className="h-60 w-80 overflow-clip rounded-(--pane-inner-radius) p-3"
    >
      <BrowserSurfaceSlot tabId="padded-inline-tab" visible className="h-full w-full" />
      <BrowserSurfaceSlot
        tabId="explicit-radius-tab"
        visible
        cornerRadius={14}
        className="h-10 w-10"
      />
    </div>,
  );
  expect(useBrowserSurfaceStore.getState().byTabId["padded-inline-tab"]?.cornerRadius).toBe(0);
  expect(useBrowserSurfaceStore.getState().byTabId["explicit-radius-tab"]?.cornerRadius).toBe(14);
});
