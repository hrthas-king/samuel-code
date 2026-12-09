import type { CSSProperties } from "react";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { render } from "../../test/render";

vi.mock(import("../state/server"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  const { compileResolvedKeybindingsConfig } = await import("@samuel/shared/keybindings");
  const keybindings = compileResolvedKeybindingsConfig([
    { key: "mod+b", command: "sidebar.toggle", when: "!terminalFocus" },
  ]);
  return { ...actual, primaryServerKeybindingsAtom: Atom.make(keybindings) };
});
// The thread list needs live environments; the shortcut lives in the shell around it.
vi.mock(import("./Sidebar"), () => ({ default: (() => null) as never }));

import { AppSidebarLayout } from "./AppSidebarLayout";
import { WorkspacePageHeader } from "./WorkspacePageHeader";
import { WorkspaceTitlebarControls } from "./chat/PanelLayoutControls";
import {
  THREAD_MAIN_CONTENT_MIN_WIDTH,
  THREAD_SIDEBAR_WIDTH_STORAGE_KEY,
} from "./threadSidebarWidth";
import { SidebarInset } from "./ui/sidebar";

function setup() {
  localStorage.removeItem("chat_thread_sidebar_open");
  localStorage.removeItem(THREAD_SIDEBAR_WIDTH_STORAGE_KEY);
}

describe("sidebar toggle shortcut", () => {
  it("leaves the key to a focused terminal when its rule excludes terminalFocus", async () => {
    setup();
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    await using screen = await render(
      <AppSidebarLayout>
        <div data-terminal-owner="drawer">
          <textarea aria-label="Terminal input" />
        </div>
        <button type="button">Outside</button>
      </AppSidebarLayout>,
    );
    const wrapper = screen.container.querySelector('[data-slot="sidebar-wrapper"]')!;

    await userEvent.click(screen.getByRole("textbox", { name: "Terminal input" }));
    await userEvent.keyboard("{Control>}b{/Control}");
    expect(wrapper.getAttribute("data-sidebar-state")).toBe("expanded");

    await userEvent.click(screen.getByRole("button", { name: "Outside" }));
    await userEvent.keyboard("{Control>}b{/Control}");
    await vi.waitFor(() => expect(wrapper.getAttribute("data-sidebar-state")).toBe("collapsed"));
  });
});

describe("floating inset layout controls", () => {
  it("aligns SidebarControl and WorkspaceTitlebarControls cleanly without overlap when collapsed", async () => {
    setup();
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    await using screen = await render(
      <AppSidebarLayout>
        <SidebarInset className="h-dvh min-h-0 overflow-hidden">
          <WorkspacePageHeader>
            <span data-testid="layout-header-title">Overview</span>
          </WorkspacePageHeader>
          <WorkspaceTitlebarControls
            showMaximizeControl={false}
            rightPanelOpen={false}
            animationsActive={false}
            maximized={false}
            onToggleMaximized={vi.fn()}
            maximizeShortcutLabel={null}
          >
            <button type="button">Inspect</button>
          </WorkspaceTitlebarControls>
        </SidebarInset>
      </AppSidebarLayout>,
    );

    const wrapper = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
    const sidebarControl = screen.container.querySelector<HTMLElement>("[data-sidebar-control]")!;
    const toggleButton = screen.getByRole("button", { name: "Toggle main sidebar" }).element();
    const header = inset.querySelector<HTMLElement>("header")!;
    const title = screen.getByTestId("layout-header-title").element();
    const titlebarControls = screen.container.querySelector<HTMLElement>(
      "[data-workspace-titlebar-controls]",
    )!;

    expect(wrapper.getAttribute("data-sidebar-state")).toBe("expanded");
    expect(sidebarControl.getBoundingClientRect().top).toBe(0);
    expect(sidebarControl.getBoundingClientRect().height).toBe(52);
    expect(titlebarControls.getBoundingClientRect().top).toBe(0);
    expect(titlebarControls.getBoundingClientRect().height).toBe(52);
    expect(Math.round(window.innerWidth - titlebarControls.getBoundingClientRect().right)).toBe(21);
    expect(screen.container.querySelector("[data-electron-top-drag-strip]")).toBeNull();

    await userEvent.click(toggleButton);
    await vi.waitFor(() => expect(wrapper.getAttribute("data-sidebar-state")).toBe("collapsed"));

    await vi.waitFor(() => {
      const controlRect = sidebarControl.getBoundingClientRect();
      const insetRect = inset.getBoundingClientRect();
      const headerRect = header.getBoundingClientRect();
      const titleRect = title.getBoundingClientRect();
      const toggleRect = toggleButton.getBoundingClientRect();
      const titlebarControlsRect = titlebarControls.getBoundingClientRect();
      expect(insetRect.left).toBe(8);
      expect(insetRect.top).toBe(4);
      expect(Math.round(window.innerHeight - insetRect.bottom)).toBe(8);
      expect(Math.round(window.innerWidth - insetRect.right)).toBe(8);
      expect(controlRect.top).toBe(0);
      expect(controlRect.height).toBe(52);
      expect(headerRect.top).toBe(5);
      expect(headerRect.height).toBe(42);
      expect(controlRect.top + controlRect.height / 2).toBe(26);
      expect(titlebarControlsRect.top + titlebarControlsRect.height / 2).toBe(26);
      expect(headerRect.top + headerRect.height / 2).toBe(26);
      expect(Math.round(toggleRect.left)).toBeGreaterThanOrEqual(20);
      expect(titleRect.left).toBeGreaterThanOrEqual(Math.round(toggleRect.right) + 12);
    });
  });

  it("renders the non-interactive Electron top drag strip above the floating pane without intercepting controls", async () => {
    setup();
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    await using screen = await render(
      <AppSidebarLayout electron>
        <SidebarInset className="h-dvh min-h-0 overflow-hidden">
          <WorkspacePageHeader electron>
            <span>Overview</span>
          </WorkspacePageHeader>
          <WorkspaceTitlebarControls
            showMaximizeControl={false}
            rightPanelOpen={false}
            animationsActive={false}
            maximized={false}
            onToggleMaximized={vi.fn()}
            maximizeShortcutLabel={null}
          >
            <button type="button">Inspect</button>
          </WorkspaceTitlebarControls>
        </SidebarInset>
      </AppSidebarLayout>,
    );

    const dragStrip = screen.container.querySelector<HTMLElement>(
      "[data-electron-top-drag-strip]",
    )!;
    const toggleButton = screen.getByRole("button", { name: "Toggle main sidebar" }).element();
    const inspectButton = screen.getByRole("button", { name: "Inspect" }).element();

    expect(dragStrip).not.toBeNull();
    expect(getComputedStyle(dragStrip).display).toBe("block");
    expect(dragStrip.classList.contains("drag-region")).toBe(true);
    expect(dragStrip.getBoundingClientRect().top).toBe(0);
    expect(dragStrip.getBoundingClientRect().height).toBe(5);
    expect(toggleButton.getBoundingClientRect().top).toBeGreaterThanOrEqual(12);
    expect(inspectButton.getBoundingClientRect().top).toBeGreaterThanOrEqual(12);

    // Verify .wco reduces the top drag strip to 1px and keeps 40px controls centered at 20px.
    await screen.rerender(
      <div className="wco" style={{ "--workspace-topbar-base-height": "40px" } as CSSProperties}>
        <AppSidebarLayout electron>
          <SidebarInset className="h-dvh min-h-0 overflow-hidden">
            <WorkspacePageHeader electron>
              <span>Overview</span>
            </WorkspacePageHeader>
            <WorkspaceTitlebarControls
              showMaximizeControl={false}
              rightPanelOpen={false}
              animationsActive={false}
              maximized={false}
              onToggleMaximized={vi.fn()}
              maximizeShortcutLabel={null}
            >
              <button type="button">Inspect</button>
            </WorkspaceTitlebarControls>
          </SidebarInset>
        </AppSidebarLayout>
      </div>,
    );
    const wcoDragStrip = screen.container.querySelector<HTMLElement>(
      "[data-electron-top-drag-strip]",
    )!;
    const wcoTitlebarControls = screen.container.querySelector<HTMLElement>(
      "[data-workspace-titlebar-controls]",
    )!;
    const wcoHeader = screen.container.querySelector<HTMLElement>(
      '[data-slot="sidebar-inset"] header',
    )!;
    expect(wcoDragStrip.getBoundingClientRect().height).toBe(1);
    expect(wcoTitlebarControls.getBoundingClientRect().height).toBe(40);
    expect(
      wcoTitlebarControls.getBoundingClientRect().top +
        wcoTitlebarControls.getBoundingClientRect().height / 2,
    ).toBe(20);
    expect(
      wcoHeader.getBoundingClientRect().top + wcoHeader.getBoundingClientRect().height / 2,
    ).toBe(20);

    try {
      await page.viewport(640, 800);
      expect(getComputedStyle(wcoDragStrip).display).toBe("none");
    } finally {
      await page.viewport(1280, 800);
    }
  });

  it("clamps sidebar resizing on a 1280px desktop inset viewport to preserve 640px inner workspace", async () => {
    setup();
    localStorage.setItem(THREAD_SIDEBAR_WIDTH_STORAGE_KEY, "680");
    await page.viewport(1280, 800);
    using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
    await using screen = await render(
      <AppSidebarLayout>
        <SidebarInset className="h-dvh min-h-0 overflow-hidden">
          <WorkspacePageHeader>
            <span>Workspace</span>
          </WorkspacePageHeader>
        </SidebarInset>
      </AppSidebarLayout>,
    );

    const sidebarGap = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-gap"]')!;
    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
    const rail = screen.getByRole("button", { name: "Resize Sidebar" }).element();

    expect(sidebarGap.getBoundingClientRect().width).toBeLessThanOrEqual(630);
    expect(inset.clientWidth).toBeGreaterThanOrEqual(THREAD_MAIN_CONTENT_MIN_WIDTH);

    const railRect = rail.getBoundingClientRect();
    const pointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      clientY: railRect.top + 10,
    };
    rail.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: railRect.left }));
    rail.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX: 720 }));
    await vi.waitFor(() => {
      expect(sidebarGap.getBoundingClientRect().width).toBe(630);
      expect(inset.clientWidth).toBeGreaterThanOrEqual(THREAD_MAIN_CONTENT_MIN_WIDTH);
    });
    rail.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 720 }));
  });
});
