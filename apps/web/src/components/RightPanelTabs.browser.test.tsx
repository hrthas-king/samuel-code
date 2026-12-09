import "~/index.css";

import type { CSSProperties } from "react";
import { EnvironmentId } from "@samuel/contracts";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@samuel/shared/keybindings";
import { describe, expect, it, vi } from "vite-plus/test";
import { commands, page, userEvent } from "vite-plus/test/browser";

import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { dismissContextMenu, showContextMenuFallback } from "~/contextMenuFallback";
import type { RightPanelSurface } from "~/rightPanelStore";
import { act, render, stubGlobal } from "../../test/render";
import { HistorySwipeNavigation } from "./HistorySwipeNavigation";
import { RightPanelTabs, type RightPanelTabsProps } from "./RightPanelTabs";
import { subscribePreviewAction } from "./preview/previewActionBus";
import { Sidebar, SidebarInset, SidebarProvider } from "./ui/sidebar";

const navigateHistory = vi.hoisted(() => vi.fn());
vi.mock("../navigationHistory", () => ({ canNavigateHistory: () => true, navigateHistory }));

// Chromium starts a gesture scroll, and Electron reports its begin, only for a
// wheel event the page did not preventDefault; it then scrolls the latched scroller.
function trackpad() {
  const begin = new Set<() => void>();
  const end = new Set<() => void>();
  const subscribe = (listeners: Set<() => void>) => (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  let scrolling = false;
  return {
    bridge: {
      onTrackpadScrollBegin: subscribe(begin),
      onTrackpadScrollEnd: subscribe(end),
      onMenuAction: () => () => {},
    },
    scroll(target: Element, deltas: readonly number[]) {
      let scroller: Element | null = target;
      while (
        scroller &&
        (scroller.scrollWidth <= scroller.clientWidth ||
          !/auto|scroll/.test(getComputedStyle(scroller).overflowX))
      ) {
        scroller = scroller.parentElement;
      }
      for (const deltaX of deltas) {
        const event = new WheelEvent("wheel", {
          deltaX,
          bubbles: true,
          cancelable: true,
          composed: true,
        });
        target.dispatchEvent(event);
        if (event.defaultPrevented) continue;
        if (scroller) scroller.scrollLeft += deltaX;
        if (scrolling) continue;
        scrolling = true;
        for (const listener of begin) listener();
      }
      if (scrolling) for (const listener of end) listener();
      scrolling = false;
    },
  };
}

const surfaces: RightPanelSurface[] = Array.from({ length: 16 }, (_, index) => ({
  id: `terminal:${index}`,
  kind: "terminal",
  resourceId: `${index}`,
  terminalIds: [`${index}`],
  activeTerminalId: `${index}`,
}));

describe("RightPanelTabs", () => {
  it("a flick that scrolls the tab strip to its left edge keeps the thread, and so does a swipe from the edge", async () => {
    navigateHistory.mockReset();
    const { bridge, scroll } = trackpad();
    using _bridge = stubGlobal("desktopBridge", bridge);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    const panel = document.createElement("div");
    panel.style.cssText = "width: 320px; height: 200px; display: flex";
    const noop = () => {};
    await using screen = await render(
      <>
        <HistorySwipeNavigation />
        <RightPanelTabs
          mode="embedded"
          keybindings={[]}
          getShortcutContext={() => ({
            terminalFocus: false,
            terminalOpen: false,
            previewFocus: false,
            previewOpen: false,
            isWeb: true,
            isDesktop: false,
          })}
          surfaces={surfaces}
          environmentId={null}
          activeSurfaceId={null}
          pendingSurfaceIds={new Set()}
          previewSessions={{}}
          desktopByTabId={{}}
          terminalLabelsById={new Map(surfaces.map((surface) => [surface.id, "Terminal"]))}
          onActivate={noop}
          onCloseSurface={noop}
          onCloseSelectedSurfaces={noop}
          onCloseOtherSurfaces={noop}
          onCloseSurfacesToRight={noop}
          onCloseAllSurfaces={noop}
          onCopyFilePath={noop}
          onAddBrowser={noop}
          onAddBrowserInProfile={noop}
          onAddTerminal={noop}
          onAddDiff={noop}
          onAddFiles={noop}
          onAddPullRequest={noop}
          onAddPullRequests={noop}
          onAddDevice={noop}
          browserAvailable={false}
          terminalAvailable
          diffAvailable={false}
          filesAvailable={false}
          pullRequestAvailable={false}
          pullRequestsAvailable={false}
          deviceAvailable={false}
        >
          {null}
        </RightPanelTabs>
      </>,
      { container: panel },
    );
    const viewport = screen.container.querySelector<HTMLElement>(
      '[data-right-panel-tab-list] [data-slot="scroll-area-viewport"]',
    )!;
    expect(viewport.scrollWidth - viewport.clientWidth).toBeGreaterThan(120);
    viewport.scrollLeft = 120;

    const momentum = Array.from({ length: 24 }, (_, index) => -60 * 0.85 ** index);
    scroll(viewport.querySelector("[data-active-tab]")!, [-10, -20, -30, ...momentum]);

    expect(viewport.scrollLeft).toBe(0);
    expect(navigateHistory).not.toHaveBeenCalled();

    viewport.scrollLeft = 0;
    scroll(viewport.querySelector("[data-active-tab]")!, [-40, -40, -40, -40, -40]);

    expect(navigateHistory).not.toHaveBeenCalled();
  });
});

const BROWSER_SURFACE: RightPanelSurface = {
  id: "browser:tab-1",
  kind: "preview",
  resourceId: "tab-1",
};
const DIFF_SURFACE: RightPanelSurface = { id: "diff", kind: "diff" };

function panel(activeSurface: RightPanelSurface) {
  const noop = () => {};
  const props: RightPanelTabsProps = {
    mode: "inline",
    keybindings: [],
    getShortcutContext: () => ({
      terminalFocus: false,
      terminalOpen: false,
      previewFocus: false,
      previewOpen: true,
      isWeb: true,
      isDesktop: false,
    }),
    surfaces: [BROWSER_SURFACE, DIFF_SURFACE],
    environmentId: EnvironmentId.make("environment-local"),
    activeSurfaceId: activeSurface.id,
    pendingSurfaceIds: new Set(),
    previewSessions: {},
    desktopByTabId: {},
    terminalLabelsById: new Map(),
    onActivate: noop,
    onCloseSurface: noop,
    onCloseSelectedSurfaces: noop,
    onCloseOtherSurfaces: noop,
    onCloseSurfacesToRight: noop,
    onCloseAllSurfaces: noop,
    onCopyFilePath: noop,
    onAddBrowser: noop,
    onAddBrowserInProfile: noop,
    onAddTerminal: noop,
    onAddDiff: noop,
    onAddFiles: noop,
    onAddPullRequest: noop,
    onAddPullRequests: noop,
    onAddDevice: noop,
    browserAvailable: true,
    terminalAvailable: true,
    diffAvailable: true,
    filesAvailable: true,
    pullRequestAvailable: true,
    pullRequestsAvailable: true,
    deviceAvailable: true,
    children: (
      <div data-testid="surface-content">
        {/* Stands in for ServerBrowserSurface, whose page canvas handles thumb buttons itself. */}
        <canvas data-testid="page-canvas" onMouseUp={(event) => event.preventDefault()} />
        <InputGroup>
          <InputGroupInput aria-label="Address" />
          <InputGroupAddon data-testid="address-addon" align="inline-end" />
        </InputGroup>
      </div>
    ),
  };
  return <RightPanelTabs {...props} />;
}

it("shows scroll arrows only when the panel tabs and add button cannot fit", async () => {
  const files: RightPanelSurface[] = ["architecture", "configuration", "implementation"].map(
    (section) => ({
      id: `file:${section}`,
      kind: "file",
      relativePath: `workspace-${section}-notes.txt`,
      revealLine: null,
      revealRequestId: 0,
    }),
  );
  const container = document.createElement("div");
  container.style.cssText = "width: 320px; height: 200px; display: flex";
  await using screen = await render(
    <RightPanelTabs
      {...(panel(DIFF_SURFACE).props as RightPanelTabsProps)}
      mode="embedded"
      surfaces={[DIFF_SURFACE, ...files]}
    >
      {null}
    </RightPanelTabs>,
    { container },
  );
  const arrows = screen.getByRole("group", { name: "Scroll panel tabs" });
  const addButton = screen.getByRole("button", { name: "Add panel surface" }).element();
  const viewport = screen.container.querySelector<HTMLElement>(
    '[data-slot="scroll-area-viewport"]',
  )!;
  await expect.element(arrows).toBeVisible();

  const stripWidth =
    arrows.element().getBoundingClientRect().right - viewport.getBoundingClientRect().left;
  const fitWidth = container.clientWidth + viewport.scrollWidth - stripWidth;
  container.style.width = `${fitWidth + 3}px`;
  await expect.element(arrows).not.toBeInTheDocument();

  const visibleBounds = viewport.getBoundingClientRect();
  for (const element of [...viewport.querySelectorAll("[data-active-tab]"), addButton]) {
    const bounds = element.getBoundingClientRect();
    expect(bounds.left).toBeGreaterThanOrEqual(visibleBounds.left);
    expect(bounds.right).toBeLessThanOrEqual(visibleBounds.right);
  }

  container.style.width = `${fitWidth - 3}px`;
  await expect.element(arrows).toBeVisible();
  container.style.width = `${fitWidth + 3}px`;
  await expect.element(arrows).not.toBeInTheDocument();
});

it("drags a Shift-clicked range and closes it from a selected tab's menu", async () => {
  const files: RightPanelSurface = { id: "files", kind: "files" };
  const linkedItems: RightPanelSurface = { id: "pull-requests", kind: "pull-requests" };
  const onMoveSurfaces = vi.fn();
  const onCloseSelectedSurfaces = vi.fn();
  await using screen = await render(
    <RightPanelTabs
      {...(panel(DIFF_SURFACE).props as RightPanelTabsProps)}
      surfaces={[DIFF_SURFACE, files, linkedItems]}
      onMoveSurfaces={onMoveSurfaces}
      onCloseSelectedSurfaces={onCloseSelectedSurfaces}
    >
      {null}
    </RightPanelTabs>,
  );
  const diffTab = screen.getByRole("button", { name: "Diff", exact: true });
  const filesTab = screen.getByRole("button", { name: "Files", exact: true });
  const linkedItemsTab = screen.getByRole("button", { name: "Linked items", exact: true });

  await userEvent.click(linkedItemsTab, { modifiers: ["Shift"] });
  await expect.element(filesTab).toHaveAttribute("aria-pressed", "true");
  await userEvent.keyboard("{Escape}");
  await expect.element(filesTab).toHaveAttribute("aria-pressed", "false");

  await userEvent.click(filesTab, { modifiers: ["Shift"] });
  await expect.element(diffTab).toHaveAttribute("aria-pressed", "true");
  await expect.element(filesTab).toHaveAttribute("aria-pressed", "true");
  await expect.element(linkedItemsTab).toHaveAttribute("aria-pressed", "false");

  await userEvent.hover(filesTab);
  await commands.pointerDown();
  try {
    await userEvent.hover(filesTab, { position: { x: 1, y: 5 } });
    await userEvent.hover(linkedItemsTab, { force: true });
    await vi.waitFor(() => {
      const dragged = getComputedStyle(filesTab.element().closest("[data-selected-tab]")!);
      const peer = getComputedStyle(diffTab.element().closest("[data-selected-tab]")!);
      expect(dragged.transform).not.toBe("none");
      expect(peer.transform).toBe(dragged.transform);
    });
  } finally {
    await commands.pointerUp();
  }
  expect(onMoveSurfaces).toHaveBeenCalledExactlyOnceWith(["diff", "files"], "pull-requests");

  await userEvent.click(diffTab, { button: "right" });
  await userEvent.click(page.getByRole("menuitem", { name: "Close selected tabs" }));
  expect(onCloseSelectedSurfaces).toHaveBeenCalledExactlyOnceWith([DIFF_SURFACE, files]);
});

it("keeps primary range-selection fill visible on both active and inactive tabs in dark mode", async () => {
  const files: RightPanelSurface = { id: "files", kind: "files" };
  const linkedItems: RightPanelSurface = { id: "pull-requests", kind: "pull-requests" };
  await using screen = await render(
    <div className="dark">
      <RightPanelTabs
        {...(panel(DIFF_SURFACE).props as RightPanelTabsProps)}
        surfaces={[DIFF_SURFACE, files, linkedItems]}
      >
        {null}
      </RightPanelTabs>
    </div>,
  );

  const diffTabEl = screen
    .getByRole("button", { name: "Diff", exact: true })
    .element()
    .closest<HTMLElement>("[data-active-tab]")!;
  const filesTab = screen.getByRole("button", { name: "Files", exact: true });
  const filesTabEl = filesTab.element().closest<HTMLElement>("[data-active-tab]")!;
  const linkedTabEl = screen
    .getByRole("button", { name: "Linked items", exact: true })
    .element()
    .closest<HTMLElement>("[data-active-tab]")!;
  const unselectedActiveBg = getComputedStyle(diffTabEl).backgroundColor;
  const unselectedInactiveBg = getComputedStyle(filesTabEl).backgroundColor;

  await userEvent.click(filesTab, { modifiers: ["Shift"] });
  await expect.element(filesTab).toHaveAttribute("aria-pressed", "true");

  const hoveredSelectedBg = getComputedStyle(filesTabEl).backgroundColor;
  await userEvent.hover(linkedTabEl);
  expect(diffTabEl.dataset.selectedTab).toBe("true");
  expect(filesTabEl.dataset.selectedTab).toBe("true");
  expect(linkedTabEl.dataset.selectedTab).toBeUndefined();
  const selectedActiveBg = getComputedStyle(diffTabEl).backgroundColor;
  const selectedInactiveBg = getComputedStyle(filesTabEl).backgroundColor;
  expect(selectedActiveBg).not.toBe(unselectedActiveBg);
  expect(selectedInactiveBg).not.toBe(unselectedInactiveBg);
  expect(hoveredSelectedBg).not.toBe(unselectedInactiveBg);
  expect(hoveredSelectedBg).not.toBe(selectedInactiveBg);
  expect(selectedActiveBg).toBe(selectedInactiveBg);
});

it("renders an independent floating rounded right pane with an 8px gap and supports maximize and collapse inside SidebarInset", async () => {
  await page.viewport(1280, 800);
  const splitLayout = (options: { open: boolean; maximized: boolean }) => (
    <SidebarProvider
      className="h-dvh! min-h-0!"
      style={{ "--sidebar-width": "240px" } as CSSProperties}
    >
      <Sidebar variant="inset" collapsible="offcanvas">
        <span>Navigation</span>
      </Sidebar>
      <SidebarInset className="h-dvh min-h-0 overflow-hidden">
        <div data-workspace-split-layout="" className="relative flex min-h-0 flex-1">
          <div
            data-workspace-primary-pane=""
            data-workspace-primary-pane-hidden={options.maximized ? "true" : undefined}
            className={
              options.maximized
                ? "flex min-h-0 min-w-0 w-0 flex-none flex-col overflow-x-hidden"
                : "flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden"
            }
          >
            <div>Primary column</div>
          </div>
          <RightPanelTabs
            {...(panel(DIFF_SURFACE).props as RightPanelTabsProps)}
            open={options.open}
            maximized={options.maximized}
            defaultWidth={400}
            widthStorageKey="test:floating-right-pane-width"
          >
            <div data-testid="floating-panel-body">Right pane body</div>
          </RightPanelTabs>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );

  try {
    await using screen = await render(splitLayout({ open: true, maximized: false }), {
      router: false /* layout check only */,
    });
    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
    const primary = screen.container.querySelector<HTMLElement>("[data-workspace-primary-pane]")!;
    const rightHost = screen.container.querySelector<HTMLElement>(
      '[data-preview-panel-mode="inline"]',
    )!;
    const clip = rightHost.querySelector<HTMLElement>("[data-browser-surface-clip]")!;

    expect(getComputedStyle(inset).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(inset).backgroundImage).toBe("none");
    expect(getComputedStyle(inset).borderTopWidth).toBe("0px");
    expect(getComputedStyle(inset).overflow).toBe("visible");

    expect(getComputedStyle(primary).borderTopLeftRadius).toBe("16px");
    expect(getComputedStyle(primary).borderTopWidth).toBe("1px");
    expect(getComputedStyle(rightHost).borderTopLeftRadius).toBe("16px");
    expect(getComputedStyle(rightHost).borderTopWidth).toBe("1px");
    expect(getComputedStyle(clip).borderBottomLeftRadius).toBe("15px");

    const primaryRect = primary.getBoundingClientRect();
    const rightRect = rightHost.getBoundingClientRect();
    const surfaceContent = rightHost.querySelector<HTMLElement>(
      "[data-right-panel-surface-content]",
    )!;
    const resizeHandle = rightHost.querySelector<HTMLElement>('[role="separator"]')!;
    expect(Math.round(rightRect.left - primaryRect.right)).toBe(8);
    expect(Math.round(rightRect.width)).toBe(400);
    expect(Math.round(surfaceContent.getBoundingClientRect().width)).toBe(398);

    // Dragging the separator centered inside the 8px gap resizes host and clipped inner width (width - 2px).
    const pointer = { bubbles: true, pointerId: 1, button: 0 };
    using _capture = vi.spyOn(resizeHandle, "setPointerCapture").mockImplementation(() => {});
    await act(() => {
      resizeHandle.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 600 }));
      resizeHandle.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX: 560 }));
    });
    await vi.waitFor(() => {
      expect(Math.round(rightHost.getBoundingClientRect().width)).toBe(440);
      expect(Math.round(surfaceContent.getBoundingClientRect().width)).toBe(438);
    });
    await act(() => {
      resizeHandle.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 560 }));
    });

    await screen.rerender(splitLayout({ open: true, maximized: true }));
    expect(primary.getBoundingClientRect().width).toBe(0);
    expect(getComputedStyle(primary).borderTopWidth).toBe("0px");
    expect(rightHost.getBoundingClientRect().left).toBe(inset.getBoundingClientRect().left);
    expect(Math.round(rightHost.getBoundingClientRect().width)).toBe(
      Math.round(inset.getBoundingClientRect().width),
    );

    await screen.rerender(splitLayout({ open: false, maximized: false }));
    expect(rightHost.getBoundingClientRect().width).toBe(0);
    expect(getComputedStyle(rightHost).borderTopWidth).toBe("0px");
    expect(getComputedStyle(rightHost).marginInlineStart).toBe("0px");
  } finally {
    localStorage.removeItem("test:floating-right-pane-width");
  }
});

it("keeps an inline right pane flush inside a single-pane SidebarInset without data-workspace-split-layout", async () => {
  await page.viewport(1280, 800);
  const layout = (split: boolean) => (
    <SidebarProvider
      className="h-dvh! min-h-0!"
      style={{ "--sidebar-width": "240px" } as CSSProperties}
    >
      <Sidebar variant="inset" collapsible="offcanvas">
        <span>Navigation</span>
      </Sidebar>
      <SidebarInset className="h-dvh min-h-0 overflow-hidden">
        <div
          data-workspace-split-layout={split ? "" : undefined}
          className="relative flex min-h-0 flex-1"
        >
          <div
            data-testid="primary-column"
            data-workspace-primary-pane={split ? "" : undefined}
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden"
          >
            <div>Primary column</div>
          </div>
          <RightPanelTabs
            {...(panel(DIFF_SURFACE).props as RightPanelTabsProps)}
            open
            maximized={false}
            defaultWidth={400}
            widthStorageKey="test:single-pane-vs-split-right-pane-width"
          >
            <div data-testid="inline-panel-body">Right pane body</div>
          </RightPanelTabs>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );

  try {
    await using screen = await render(layout(false), {
      router: false /* layout check only */,
    });
    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
    const primary = screen.getByTestId("primary-column").element();
    const rightHost = screen.container.querySelector<HTMLElement>(
      '[data-preview-panel-mode="inline"]',
    )!;
    const clip = rightHost.querySelector<HTMLElement>("[data-browser-surface-clip]")!;
    const surfaceContent = rightHost.querySelector<HTMLElement>(
      "[data-right-panel-surface-content]",
    )!;

    expect(getComputedStyle(inset).borderTopLeftRadius).toBe("16px");
    expect(getComputedStyle(inset).borderTopWidth).toBe("1px");
    expect(getComputedStyle(rightHost).marginLeft).toBe("0px");
    expect(getComputedStyle(rightHost).borderTopLeftRadius).toBe("0px");
    expect(getComputedStyle(rightHost).borderLeftWidth).toBe("1px");
    expect(getComputedStyle(rightHost).borderRightWidth).toBe("0px");
    expect(getComputedStyle(rightHost).boxShadow).toBe("none");
    expect(getComputedStyle(clip).borderBottomLeftRadius).toBe("0px");
    expect(
      Math.round(rightHost.getBoundingClientRect().left - primary.getBoundingClientRect().right),
    ).toBe(0);
    expect(Math.round(surfaceContent.getBoundingClientRect().width)).toBe(399);

    await screen.rerender(layout(true));
    expect(getComputedStyle(rightHost).marginLeft).toBe("8px");
    expect(getComputedStyle(rightHost).borderTopLeftRadius).toBe("16px");
    expect(getComputedStyle(rightHost).borderLeftWidth).toBe("1px");
    expect(getComputedStyle(rightHost).borderRightWidth).toBe("1px");
    expect(getComputedStyle(clip).borderBottomLeftRadius).toBe("15px");
    expect(
      Math.round(rightHost.getBoundingClientRect().left - primary.getBoundingClientRect().right),
    ).toBe(8);
    expect(Math.round(surfaceContent.getBoundingClientRect().width)).toBe(398);
  } finally {
    localStorage.removeItem("test:single-pane-vs-split-right-pane-width");
  }
});

// Chromium focuses on an uncancelled mousedown and runs history back/forward on an
// uncancelled button 3/4 mouseup.
function releaseThumbButton(
  target: Element,
  button: 3 | 4,
): { focusMoved: boolean; routerMoved: boolean } {
  const focused = document.activeElement;
  const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button });
  const up = new MouseEvent("mouseup", { bubbles: true, cancelable: true, button });
  target.dispatchEvent(down);
  target.dispatchEvent(up);
  return {
    focusMoved: !down.defaultPrevented || document.activeElement !== focused,
    routerMoved: !up.defaultPrevented,
  };
}

const STAYS_PUT = { focusMoved: false, routerMoved: false };

describe("right panel thumb buttons", () => {
  it("keep the app router still over a surface that is not a browser", async () => {
    await using screen = await render(panel(DIFF_SURFACE));
    const tabStrip = screen.container.querySelector("[data-right-panel-tabbar]")!;
    const content = screen.getByTestId("surface-content").element();

    expect(releaseThumbButton(tabStrip, 3)).toEqual(STAYS_PUT);
    expect(releaseThumbButton(tabStrip, 4)).toEqual(STAYS_PUT);
    expect(releaseThumbButton(content, 3)).toEqual(STAYS_PUT);
    expect(releaseThumbButton(content, 4)).toEqual(STAYS_PUT);
  });

  it("go back and forward in the active browser tab instead of the app router", async () => {
    const actions: string[] = [];
    using _subscription = { [Symbol.dispose]: subscribePreviewAction((a) => actions.push(a)) };
    await using screen = await render(panel(BROWSER_SURFACE));
    const tabStrip = screen.container.querySelector("[data-right-panel-tabbar]")!;
    const content = screen.getByTestId("surface-content").element();

    expect(releaseThumbButton(tabStrip, 3)).toEqual(STAYS_PUT);
    expect(releaseThumbButton(content, 4)).toEqual(STAYS_PUT);
    // The address addon focuses its input on press; a thumb press must leave focus alone.
    expect(releaseThumbButton(screen.getByTestId("address-addon").element(), 3)).toEqual(STAYS_PUT);
    expect(actions).toEqual(["back", "forward", "back"]);

    // The page canvas already went back in the tab; the panel must not go back a second time.
    releaseThumbButton(screen.getByTestId("page-canvas").element(), 3);
    expect(actions).toEqual(["back", "forward", "back"]);
  });
});

const DEVICE_SURFACE: RightPanelSurface = {
  id: "device:host:phone",
  kind: "device",
  target: { hostId: "host", deviceId: "phone", platform: "ios", name: "Phone" },
};

describe("device tab rename", () => {
  it("shows its tooltip and renames from the tab's padding, not only its label", async () => {
    const onCloseSurface = vi.fn();
    const props = panel(DEVICE_SURFACE).props as RightPanelTabsProps;
    await using screen = await render(
      <RightPanelTabs
        {...props}
        surfaces={[DEVICE_SURFACE]}
        onRenameDevice={() => {}}
        onCloseSurface={onCloseSurface}
      >
        {null}
      </RightPanelTabs>,
    );
    const tab = screen
      .getByRole("button", { name: "Phone", exact: true })
      .element()
      .closest("[data-active-tab]")!;
    const { width } = tab.getBoundingClientRect();

    await userEvent.hover(tab, { position: { x: 2, y: 12 } });
    await expect.element(page.getByText("Device host · iOS")).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Close Phone" }));
    expect(onCloseSurface).toHaveBeenCalledOnce();

    await userEvent.dblClick(tab, { position: { x: 2, y: 12 } });
    await expect.element(screen.getByRole("textbox", { name: "Device tab name" })).toBeVisible();
    await userEvent.keyboard("{Escape}");

    await userEvent.dblClick(tab, { position: { x: width - 2, y: 12 } });
    await expect.element(screen.getByRole("textbox", { name: "Device tab name" })).toBeVisible();
    await userEvent.keyboard("{Escape}");

    await userEvent.dblClick(tab, { position: { x: Math.round(width / 2), y: 1 } });
    await expect.element(screen.getByRole("textbox", { name: "Device tab name" })).toBeVisible();
  });

  it("keeps the editor open on an Enter that confirms an IME candidate", async () => {
    const onRenameDevice = vi.fn();
    const props = panel(DEVICE_SURFACE).props as RightPanelTabsProps;
    await using screen = await render(
      <RightPanelTabs {...props} surfaces={[DEVICE_SURFACE]} onRenameDevice={onRenameDevice}>
        {null}
      </RightPanelTabs>,
    );
    await userEvent.dblClick(screen.getByRole("button", { name: "Phone", exact: true }));
    const input = screen.getByRole("textbox", { name: "Device tab name" });
    await userEvent.fill(input, "にほん");

    for (const shape of [
      { isComposing: true, keyCode: 13 },
      { isComposing: false, keyCode: 229 },
    ]) {
      input
        .element()
        .dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...shape }),
        );
    }

    await expect.element(input).toHaveFocus();
    expect(onRenameDevice).not.toHaveBeenCalled();
    await userEvent.fill(input, "日本語");
    await userEvent.keyboard("{Enter}");
    expect(onRenameDevice).toHaveBeenCalledExactlyOnceWith(DEVICE_SURFACE.id, "日本語");
  });
});

async function pressModT() {
  const event = new KeyboardEvent("keydown", {
    key: "t",
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  });
  await act(() => {
    document.body.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

describe("add surface launcher", () => {
  it("hides the button, closes the open menu and stops taking Mod+T and the desktop menu action once no surface can be added", async () => {
    const menuListeners = new Set<(action: string) => void>();
    using _bridge = stubGlobal("desktopBridge", {
      onMenuAction: (listener: (action: string) => void) => {
        menuListeners.add(listener);
        return () => menuListeners.delete(listener);
      },
    });
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    const tabs = (sideChatAvailable: boolean) => (
      <RightPanelTabs
        {...(panel(DIFF_SURFACE).props as RightPanelTabsProps)}
        open
        keybindings={DEFAULT_RESOLVED_KEYBINDINGS}
        browserAvailable={false}
        terminalAvailable={false}
        diffAvailable={false}
        filesAvailable={false}
        pullRequestAvailable={false}
        pullRequestsAvailable={false}
        deviceAvailable={false}
        onAddSideChat={() => {}}
        sideChatAvailable={sideChatAvailable}
      >
        {null}
      </RightPanelTabs>
    );
    await using screen = await render(tabs(true));
    const addButton = screen.getByRole("button", { name: "Add panel surface" });

    await expect.element(addButton).toBeInTheDocument();
    expect(menuListeners.size).toBe(1);
    expect(await pressModT()).toBe(true);
    await expect.element(page.getByRole("menu")).toBeVisible();

    await screen.rerender(tabs(false));
    expect(addButton.query()).toBeNull();
    expect(page.getByRole("menu").query()).toBeNull();
    expect(menuListeners.size).toBe(0);
    expect(await pressModT()).toBe(false);
    expect(page.getByRole("menu").query()).toBeNull();
  });

  it("ignores launcher shortcuts and Mod+T while a fallback context menu is open or the panel is closing", async () => {
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    const onAddFiles = vi.fn();
    const tabs = (open: boolean) => (
      <RightPanelTabs
        {...(panel(DIFF_SURFACE).props as RightPanelTabsProps)}
        open={open}
        surfaces={[]}
        activeSurfaceId={null}
        keybindings={DEFAULT_RESOLVED_KEYBINDINGS}
        onAddFiles={onAddFiles}
      >
        {null}
      </RightPanelTabs>
    );
    await using screen = await render(tabs(true));

    try {
      const menuPromise = showContextMenuFallback([{ id: "pin", label: "Pin thread" }]);
      await expect.element(page.getByRole("menuitem", { name: "Pin thread" })).toBeVisible();

      await userEvent.keyboard("f");
      expect(await pressModT()).toBe(false);
      expect(onAddFiles).not.toHaveBeenCalled();
      expect(page.getByRole("menuitem", { name: /Files/ }).query()).toBeNull();

      await userEvent.keyboard("{Escape}");
      await expect(menuPromise).resolves.toBeNull();
      await userEvent.keyboard("f");
      expect(onAddFiles).toHaveBeenCalledTimes(1);

      await screen.rerender(tabs(false));
      await userEvent.keyboard("f");
      expect(onAddFiles).toHaveBeenCalledTimes(1);
      expect(document.querySelector("[data-surface-launcher-keys]")).toBeNull();
    } finally {
      dismissContextMenu(false);
    }
  });

  it("keeps menu focus and surface shortcuts working when Mod+T is pressed again while the Add menu is open", async () => {
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    const onAddFiles = vi.fn();
    await using _screen = await render(
      <RightPanelTabs
        {...(panel(DIFF_SURFACE).props as RightPanelTabsProps)}
        open
        surfaces={[]}
        activeSurfaceId={null}
        keybindings={DEFAULT_RESOLVED_KEYBINDINGS}
        onAddFiles={onAddFiles}
      >
        {null}
      </RightPanelTabs>,
    );

    expect(await pressModT()).toBe(true);
    const menu = page.getByRole("menu");
    await expect.element(menu).toBeVisible();
    await vi.waitFor(() => {
      expect(menu.element().contains(document.activeElement)).toBe(true);
    });

    expect(await pressModT()).toBe(true);
    await expect.element(menu).toBeVisible();
    await vi.waitFor(() => {
      expect(menu.element().contains(document.activeElement)).toBe(true);
    });

    await userEvent.keyboard("f");
    await vi.waitFor(() => {
      expect(onAddFiles).toHaveBeenCalledTimes(1);
    });
    await expect.element(menu).not.toBeInTheDocument();
  });
});
