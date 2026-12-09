import type { CSSProperties } from "react";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { SidebarChromeHeader } from "~/components/sidebar/SidebarChrome";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { cn } from "~/lib/utils";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";
import { render } from "../../../test/render";
import {
  Sidebar,
  SidebarInset,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "./sidebar";

function CollapseFromInside() {
  const { setOpen } = useSidebar();
  return (
    <button type="button" onClick={() => setOpen(false)}>
      Collapse
    </button>
  );
}

function Harness(props: {
  readonly onResize?: (width: number) => void;
  readonly collapsible?: "offcanvas" | "icon";
  readonly iconWidth?: string;
}) {
  return (
    <SidebarProvider
      defaultOpen
      style={
        props.iconWidth
          ? ({ "--sidebar-width-icon": props.iconWidth } as React.CSSProperties)
          : undefined
      }
    >
      <Sidebar
        collapsible={props.collapsible ?? "offcanvas"}
        resizable={{
          collapseOnResize: true,
          minWidth: 200,
          maxWidth: 600,
          ...(props.onResize ? { onResize: props.onResize } : {}),
        }}
      >
        <CollapseFromInside />
        <SidebarRail />
      </Sidebar>
      <SidebarTrigger />
    </SidebarProvider>
  );
}

describe("Sidebar", () => {
  it("hands focus to the outside trigger when it collapses around the focused control", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(<Harness />, { router: false /* no routes involved */ });

    await userEvent.click(screen.getByRole("button", { name: "Collapse" }));

    const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
    await vi.waitFor(() => expect(sidebar.inert).toBe(true));
    const trigger = screen.container.querySelector('[data-slot="sidebar-trigger"]');
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("abandons a rail drag when the sidebar collapses mid-drag", async () => {
    await page.viewport(1280, 800);
    const onResize = vi.fn();
    await using screen = await render(<Harness onResize={onResize} />, {
      router: false /* no routes involved */,
    });
    const rail = screen.container.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
    const { left, top } = rail.getBoundingClientRect();
    const pointer = { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientY: top + 10 };
    const dragTo = (clientX: number) => {
      rail.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: left }));
      rail.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX }));
    };
    // A completed drag commits, so the abandoned one below is a real drag too.
    dragTo(left + 40);
    rail.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: left + 40 }));
    expect(onResize).toHaveBeenCalledTimes(1);

    dragTo(left + 80);
    await userEvent.click(
      screen.container.querySelector<HTMLElement>('[data-slot="sidebar-trigger"]')!,
    );
    rail.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: left + 80 }));

    expect(onResize).toHaveBeenCalledTimes(1);
  });
  it("commits drag hiding and edge restoration only on release, with reversal before release", async () => {
    await page.viewport(1280, 800);
    const onResize = vi.fn();
    await using screen = await render(<Harness onResize={onResize} />, {
      router: false /* no routes involved */,
    });
    const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
    const wrapper = sidebar.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
    wrapper.dataset.panelAnimations = "true";
    wrapper.style.setProperty("--panel-animation-duration", "1s");
    const container = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-container"]')!;
    const rail = sidebar.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
    const pointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      pointerType: "mouse",
    };
    const dispatch = (target: HTMLElement, type: string, clientX: number) =>
      target.dispatchEvent(new PointerEvent(type, { ...pointer, clientX }));
    dispatch(rail, "pointerdown", 255);
    dispatch(rail, "pointermove", 50);
    await vi.waitFor(() =>
      expect(
        sidebar.querySelector('[data-slot="sidebar-container"]')!.getBoundingClientRect().width,
      ).toBe(200),
    );
    expect(
      sidebar.querySelector('[data-slot="sidebar-container"]')!.getBoundingClientRect().left,
    ).toBe(0);
    dispatch(rail, "pointermove", 48);
    await vi.waitFor(() =>
      expect(
        sidebar.querySelector('[data-slot="sidebar-container"]')!.getBoundingClientRect().right,
      ).toBe(0),
    );
    expect(sidebar.dataset.state).toBe("expanded");
    expect(onResize).not.toHaveBeenCalled();
    dispatch(rail, "pointermove", 280);
    await vi.waitFor(() =>
      expect(
        sidebar.querySelector('[data-slot="sidebar-container"]')!.getBoundingClientRect().left,
      ).toBe(0),
    );
    dispatch(rail, "pointerup", 280);
    expect(onResize).toHaveBeenLastCalledWith(281);
    expect(sidebar.dataset.state).toBe("expanded");
    dispatch(rail, "pointerdown", 280);
    dispatch(rail, "pointermove", 0);
    await vi.waitFor(() => expect(container.getBoundingClientRect().right).toBe(0));
    dispatch(rail, "pointerup", 0);
    await vi.waitFor(() => expect(sidebar.dataset.state).toBe("collapsed"));
    expect(container.getBoundingClientRect().right).toBe(0);
    expect(onResize).toHaveBeenLastCalledWith(200);
    expect(sidebar.inert).toBe(true);
    const handle = screen.container.querySelector<HTMLElement>(
      '[data-slot="sidebar-restore-handle"]',
    )!;
    const edge = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-restore-edge"]')!;
    await userEvent.hover(edge);
    const bounds = edge.getBoundingClientRect();
    const startX = bounds.right - 1;
    const endX = startX + 258;
    const y = bounds.top + bounds.height / 2;
    expect(handle.contains(document.elementFromPoint(startX, y))).toBe(true);
    expect(edge.contains(document.elementFromPoint(2, y))).toBe(false);
    dispatch(handle, "pointerdown", startX);
    dispatch(handle, "pointermove", endX);
    await vi.waitFor(() =>
      expect(
        sidebar.querySelector('[data-slot="sidebar-gap"]')!.getBoundingClientRect().width,
      ).toBe(258),
    );
    expect(sidebar.dataset.state).toBe("collapsed");
    expect(
      sidebar.querySelector('[data-slot="sidebar-container"]')!.getBoundingClientRect().left,
    ).toBe(0);
    dispatch(handle, "pointermove", startX);
    await vi.waitFor(() =>
      expect(
        sidebar.querySelector('[data-slot="sidebar-container"]')!.getBoundingClientRect().right,
      ).toBe(0),
    );
    expect(sidebar.querySelector('[data-slot="sidebar-gap"]')!.getBoundingClientRect().width).toBe(
      0,
    );
    dispatch(handle, "pointerup", startX);
    expect(sidebar.dataset.state).toBe("collapsed");
    expect(onResize).toHaveBeenCalledTimes(2);
    dispatch(handle, "pointerdown", startX);
    dispatch(handle, "pointermove", endX);
    await vi.waitFor(() =>
      expect(
        sidebar.querySelector('[data-slot="sidebar-container"]')!.getBoundingClientRect().left,
      ).toBe(0),
    );
    dispatch(handle, "pointerup", endX);
    await vi.waitFor(() => expect(sidebar.dataset.state).toBe("expanded"));
    expect(container.getBoundingClientRect().left).toBe(0);
    expect(onResize).toHaveBeenLastCalledWith(258);
    expect(sidebar.inert).toBe(false);
  });

  it.each(["pointercancel", "lostpointercapture", "blur"])(
    "abandons hide intent on %s",
    async (eventType) => {
      await page.viewport(1280, 800);
      const onResize = vi.fn();
      await using screen = await render(<Harness onResize={onResize} />, {
        router: false /* no routes involved */,
      });
      const rail = screen.container.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
      const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
      const pointer = {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        button: 0,
        pointerType: "mouse",
        clientX: 255,
      };
      rail.dispatchEvent(new PointerEvent("pointerdown", pointer));
      rail.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX: 0 }));
      await vi.waitFor(() =>
        expect(
          sidebar.querySelector('[data-slot="sidebar-container"]')!.getBoundingClientRect().right,
        ).toBe(0),
      );
      if (eventType === "blur") window.dispatchEvent(new Event("blur"));
      else rail.dispatchEvent(new PointerEvent(eventType, { ...pointer, clientX: 0 }));
      rail.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 0 }));
      expect(sidebar.dataset.state).toBe("expanded");
      expect(onResize).not.toHaveBeenCalled();
      expect(
        sidebar.querySelector('[data-slot="sidebar-container"]')!.getBoundingClientRect().left,
      ).toBe(0);
    },
  );

  it("collapses to a visible icon rail and expands back when dragging collapsible='icon'", async () => {
    await page.viewport(1280, 800);
    const onResize = vi.fn();
    await using screen = await render(
      <Harness collapsible="icon" iconWidth="5rem" onResize={onResize} />,
      { router: false /* no routes involved */ },
    );
    const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
    const container = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-container"]')!;
    const gap = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-gap"]')!;
    const rail = sidebar.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
    const pointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      pointerType: "mouse",
    };
    const dispatch = (target: HTMLElement, type: string, clientX: number) =>
      target.dispatchEvent(new PointerEvent(type, { ...pointer, clientX }));

    // Resize expanded width to 280px first.
    dispatch(rail, "pointerdown", 256);
    dispatch(rail, "pointermove", 280);
    await vi.waitFor(() => expect(container.getBoundingClientRect().width).toBe(280));
    dispatch(rail, "pointerup", 280);
    expect(onResize).toHaveBeenLastCalledWith(280);

    // Dragging left past collapse threshold snaps to the 80px icon rail at left=0, without overwriting saved width.
    dispatch(rail, "pointerdown", 280);
    dispatch(rail, "pointermove", 60);
    await vi.waitFor(() => {
      expect(container.getBoundingClientRect().width).toBe(80);
      expect(gap.getBoundingClientRect().width).toBe(80);
      expect(container.getBoundingClientRect().left).toBe(0);
    });
    dispatch(rail, "pointerup", 60);

    await vi.waitFor(() => expect(sidebar.dataset.state).toBe("collapsed"));
    expect(sidebar.inert).toBe(false);
    expect(container.getBoundingClientRect().left).toBe(0);
    expect(container.getBoundingClientRect().width).toBe(80);
    expect(onResize).toHaveBeenCalledTimes(1);

    // Small drag right below threshold (< 80 + 40) stays snapped to 80px and remains collapsed on release.
    dispatch(rail, "pointerdown", 80);
    dispatch(rail, "pointermove", 105);
    await vi.waitFor(() => {
      expect(gap.getBoundingClientRect().width).toBe(80);
      expect(container.getBoundingClientRect().width).toBe(80);
      expect(
        sidebar.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')?.dataset.sidebarDragState,
      ).toBe("collapsed");
    });
    dispatch(rail, "pointerup", 105);
    await vi.waitFor(() => expect(container.getBoundingClientRect().width).toBe(80));
    expect(sidebar.dataset.state).toBe("collapsed");
    expect(onResize).toHaveBeenCalledTimes(1);

    // Dragging right past threshold (80 + 40) expands smoothly and commits the new width.
    dispatch(rail, "pointerdown", 80);
    dispatch(rail, "pointermove", 250);
    await vi.waitFor(() => {
      expect(gap.getBoundingClientRect().width).toBe(250);
      expect(container.getBoundingClientRect().width).toBe(250);
    });
    dispatch(rail, "pointerup", 250);
    await vi.waitFor(() => expect(sidebar.dataset.state).toBe("expanded"));
    expect(onResize).toHaveBeenLastCalledWith(250);

    // Collapse via trigger, then clicking the collapsed rail expands back cleanly.
    await userEvent.click(
      screen.container.querySelector<HTMLElement>('[data-slot="sidebar-trigger"]')!,
    );
    await vi.waitFor(() => expect(sidebar.dataset.state).toBe("collapsed"));
    await userEvent.click(rail);
    await vi.waitFor(() => expect(sidebar.dataset.state).toBe("expanded"));
  });

  it("snaps collapsed icon drag from iconWidth to >= minWidth without titlebar backwards jump or zoom-out overlap", async () => {
    await page.viewport(1280, 800);
    const onResize = vi.fn();
    await using screen = await render(
      <SidebarProvider
        defaultOpen={false}
        style={
          {
            "--sidebar-width-icon": "5rem",
            "--desktop-window-controls-inset": "180px",
            "--workspace-controls-left": "var(--desktop-window-controls-inset)",
            "--workspace-titlebar-control-size": "28px",
            "--workspace-titlebar-control-gap": "8px",
            "--workspace-gutter-start": "16px",
          } as React.CSSProperties
        }
      >
        <Sidebar
          collapsible="icon"
          resizable={{
            collapseOnResize: true,
            minWidth: 260,
            maxWidth: 600,
            onResize,
          }}
        >
          <SidebarRail />
        </Sidebar>
        <SidebarInset>
          <header
            className={cn(
              "flex h-12 items-center pl-(--workspace-gutter-start)",
              COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
            )}
          >
            <span data-testid="header-title">Bots</span>
          </header>
        </SidebarInset>
      </SidebarProvider>,
      { router: false /* no routes involved */ },
    );

    const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
    const wrapper = sidebar.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
    const container = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-container"]')!;
    const gap = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-gap"]')!;
    const rail = sidebar.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
    const title = screen.container.querySelector<HTMLElement>('[data-testid="header-title"]')!;
    const controlsRightEdge = 180 + 28 + 8;

    const collapsedTitleLeft = title.getBoundingClientRect().left;
    expect(gap.getBoundingClientRect().width).toBe(80);
    expect(collapsedTitleLeft).toBeGreaterThanOrEqual(controlsRightEdge);

    const pointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      pointerType: "mouse",
    };
    const dispatch = (type: string, clientX: number) =>
      rail.dispatchEvent(new PointerEvent(type, { ...pointer, clientX }));

    // Dragging across 80 -> 119 keeps gap snapped at 80px and titlebar steady with zero jump.
    dispatch("pointerdown", 80);
    dispatch("pointermove", 119);
    await vi.waitFor(() => expect(wrapper.dataset.sidebarDragState).toBe("collapsed"));
    expect(gap.getBoundingClientRect().width).toBe(80);
    expect(container.getBoundingClientRect().width).toBe(80);
    expect(title.getBoundingClientRect().left).toBe(collapsedTitleLeft);

    // Crossing threshold (120px) snaps directly to minWidth (260px), clearing zoomed controls with no backwards jump.
    dispatch("pointermove", 120);
    await vi.waitFor(() => expect(wrapper.dataset.sidebarDragState).toBe("expanded"));
    expect(gap.getBoundingClientRect().width).toBe(260);
    expect(container.getBoundingClientRect().width).toBe(260);
    const expandedSnapTitleLeft = title.getBoundingClientRect().left;
    expect(expandedSnapTitleLeft).toBeGreaterThanOrEqual(controlsRightEdge);
    expect(expandedSnapTitleLeft).toBeGreaterThanOrEqual(collapsedTitleLeft);

    // Dragging further right tracks width smoothly above minWidth.
    dispatch("pointermove", 300);
    await vi.waitFor(() => expect(gap.getBoundingClientRect().width).toBe(300));
    expect(container.getBoundingClientRect().width).toBe(300);
    expect(title.getBoundingClientRect().left).toBeGreaterThanOrEqual(expandedSnapTitleLeft);

    // Dragging back below threshold before release snaps back to 80px and stays collapsed on pointerup.
    dispatch("pointermove", 115);
    await vi.waitFor(() => expect(wrapper.dataset.sidebarDragState).toBe("collapsed"));
    expect(gap.getBoundingClientRect().width).toBe(80);
    expect(title.getBoundingClientRect().left).toBe(collapsedTitleLeft);
    dispatch("pointerup", 115);
    expect(sidebar.dataset.state).toBe("collapsed");
    expect(onResize).not.toHaveBeenCalled();

    // Dragging past threshold and releasing commits expanded minWidth.
    dispatch("pointerdown", 80);
    dispatch("pointermove", 120);
    await vi.waitFor(() => expect(gap.getBoundingClientRect().width).toBe(260));
    dispatch("pointerup", 120);
    await vi.waitFor(() => expect(sidebar.dataset.state).toBe("expanded"));
    expect(onResize).toHaveBeenLastCalledWith(260);
  });

  it("cancels an active collapsed icon rail drag when toggled open mid-drag", async () => {
    await page.viewport(1280, 800);
    const onResize = vi.fn();
    await using screen = await render(
      <Harness collapsible="icon" iconWidth="5rem" onResize={onResize} />,
      { router: false /* no routes involved */ },
    );
    const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
    const wrapper = sidebar.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
    const rail = sidebar.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
    const trigger = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-trigger"]')!;

    await userEvent.click(trigger);
    await vi.waitFor(() => expect(sidebar.dataset.state).toBe("collapsed"));

    const pointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      pointerType: "mouse",
    };
    rail.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 80 }));
    rail.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX: 300 }));
    await vi.waitFor(() => expect(wrapper.dataset.sidebarDragState).toBe("expanded"));

    // Toggling open mid-drag cancels the active drag before pointerup.
    await userEvent.click(trigger);
    await vi.waitFor(() => expect(sidebar.dataset.state).toBe("expanded"));
    expect(wrapper.dataset.sidebarDragState).toBeUndefined();

    rail.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX: 340 }));
    rail.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 340 }));
    expect(onResize).not.toHaveBeenCalled();
    expect(wrapper.style.getPropertyValue("--sidebar-width")).toBe("16rem");
  });

  it("cancels an active rail drag when collapsible mode changes mid-drag", async () => {
    await page.viewport(1280, 800);
    const onResize = vi.fn();
    await using screen = await render(
      <Harness collapsible="icon" iconWidth="5rem" onResize={onResize} />,
      { router: false /* no routes involved */ },
    );
    const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
    const wrapper = sidebar.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
    const oldRail = sidebar.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
    const pointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      pointerType: "mouse",
    };

    oldRail.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 256 }));
    oldRail.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX: 80 }));
    await vi.waitFor(() => expect(wrapper.dataset.sidebarDragState).toBe("collapsed"));

    await screen.rerender(<Harness collapsible="offcanvas" onResize={onResize} />);
    await vi.waitFor(() => expect(sidebar.dataset.collapsibleMode).toBe("offcanvas"));
    expect(wrapper.dataset.sidebarDragState).toBeUndefined();

    oldRail.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX: 20 }));
    oldRail.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 20 }));
    expect(sidebar.dataset.state).toBe("expanded");
    expect(onResize).not.toHaveBeenCalled();
  });

  it("hides SidebarChromeHeader brand and history buttons without WorkspacePageHeader overlap during drag-to-collapse", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(
      <SidebarProvider
        defaultOpen
        style={
          {
            "--sidebar-width": "280px",
            "--sidebar-width-icon": "5rem",
            "--workspace-controls-left": "90px",
            "--workspace-titlebar-control-size": "28px",
            "--workspace-titlebar-control-gap": "8px",
            "--workspace-gutter-start": "16px",
          } as React.CSSProperties
        }
      >
        <Sidebar
          collapsible="icon"
          resizable={{
            collapseOnResize: true,
            minWidth: 280,
            maxWidth: 600,
          }}
        >
          <SidebarChromeHeader isElectron />
          <SidebarRail />
        </Sidebar>
        <SidebarInset>
          <WorkspacePageHeader electron>
            <span data-testid="workspace-title">Bots</span>
          </WorkspacePageHeader>
        </SidebarInset>
      </SidebarProvider>,
    );

    const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
    const wrapper = sidebar.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
    const container = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-container"]')!;
    const rail = sidebar.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
    const brandLink = screen.getByRole("link", { name: "Samuel Code" }).element() as HTMLElement;
    const brandRow = brandLink.closest<HTMLElement>(".relative.z-10")!;
    const forwardButton = screen
      .getByRole("button", { name: "Go forward" })
      .element() as HTMLElement;
    const workspaceTitle = screen.container.querySelector<HTMLElement>(
      '[data-testid="workspace-title"]',
    )!;

    expect(getComputedStyle(brandRow).display).not.toBe("none");
    expect(brandRow.getBoundingClientRect().width).toBeGreaterThan(0);
    expect(forwardButton.getBoundingClientRect().right).toBeLessThanOrEqual(
      container.getBoundingClientRect().right,
    );
    expect(workspaceTitle.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      container.getBoundingClientRect().right,
    );

    const pointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      pointerType: "mouse",
    };
    const dispatch = (type: string, clientX: number) =>
      rail.dispatchEvent(new PointerEvent(type, { ...pointer, clientX }));

    // Drag past collapseThreshold (130px) without releasing: sidebar snaps to 80px and brand/history row hides immediately.
    dispatch("pointerdown", 280);
    dispatch("pointermove", 125);
    await vi.waitFor(() => expect(wrapper.dataset.sidebarDragState).toBe("collapsed"));
    expect(sidebar.dataset.state).toBe("expanded");
    expect(container.getBoundingClientRect().width).toBe(80);
    expect(getComputedStyle(brandRow).display).toBe("none");
    expect(brandRow.getBoundingClientRect().width).toBe(0);
    expect(brandLink.getBoundingClientRect().width).toBe(0);
    expect(forwardButton.getBoundingClientRect().width).toBe(0);
    expect(workspaceTitle.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      container.getBoundingClientRect().right,
    );

    // Dragging back right above collapseThreshold before pointer-up restores the brand/history chrome cleanly.
    dispatch("pointermove", 135);
    await vi.waitFor(() => expect(wrapper.dataset.sidebarDragState).toBe("expanded"));
    expect(container.getBoundingClientRect().width).toBe(280);
    expect(getComputedStyle(brandRow).display).not.toBe("none");
    expect(brandRow.getBoundingClientRect().width).toBeGreaterThan(0);
    expect(brandLink.getBoundingClientRect().width).toBeGreaterThan(0);
    expect(forwardButton.getBoundingClientRect().width).toBeGreaterThan(0);
    expect(forwardButton.getBoundingClientRect().right).toBeLessThanOrEqual(
      container.getBoundingClientRect().right,
    );
    expect(workspaceTitle.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      container.getBoundingClientRect().right,
    );

    dispatch("pointerup", 135);
    expect(sidebar.dataset.state).toBe("expanded");
    expect(getComputedStyle(brandRow).display).not.toBe("none");
  });

  it("keeps SidebarChromeHeader brand and history buttons visible and focused on offcanvas drag-to-collapse", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(
      <SidebarProvider
        defaultOpen
        style={
          {
            "--sidebar-width": "280px",
          } as React.CSSProperties
        }
      >
        <Sidebar
          collapsible="offcanvas"
          resizable={{
            collapseOnResize: true,
            minWidth: 200,
            maxWidth: 600,
          }}
        >
          <SidebarChromeHeader isElectron />
          <SidebarRail />
        </Sidebar>
      </SidebarProvider>,
    );

    const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
    const wrapper = sidebar.closest<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
    const rail = sidebar.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
    const brandLink = screen.getByRole("link", { name: "Samuel Code" }).element() as HTMLElement;
    const brandRow = brandLink.closest<HTMLElement>(".relative.z-10")!;

    brandLink.focus();
    expect(document.activeElement).toBe(brandLink);

    const pointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      pointerType: "mouse",
    };
    const dispatch = (type: string, clientX: number) =>
      rail.dispatchEvent(new PointerEvent(type, { ...pointer, clientX }));

    dispatch("pointerdown", 280);
    dispatch("pointermove", 20);
    await vi.waitFor(() => expect(wrapper.dataset.sidebarDragState).toBe("collapsed"));
    expect(getComputedStyle(brandRow).display).not.toBe("none");
    expect(document.activeElement).toBe(brandLink);

    dispatch("pointermove", 280);
    await vi.waitFor(() => expect(wrapper.dataset.sidebarDragState).toBe("expanded"));
    expect(getComputedStyle(brandRow).display).not.toBe("none");
    expect(document.activeElement).toBe(brandLink);

    dispatch("pointerup", 280);
    expect(sidebar.dataset.state).toBe("expanded");
    expect(document.activeElement).toBe(brandLink);
  });
});

it("restores collapsed and expanded desktop state after remounting", async () => {
  await page.viewport(1280, 800);
  const storageKey = "sidebar_persistence_test";
  localStorage.removeItem(storageKey);
  const layout = () => (
    <SidebarProvider storageKey={storageKey}>
      <SidebarTrigger />
    </SidebarProvider>
  );
  {
    await using screen = await render(layout(), { router: false /* no routes involved */ });
    const trigger = screen.getByRole("button", { name: "Toggle Sidebar" });
    await expect.element(trigger).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(trigger);
    await expect.element(trigger).toHaveAttribute("aria-pressed", "false");
  }
  {
    await using screen = await render(layout(), { router: false /* no routes involved */ });
    const trigger = screen.getByRole("button", { name: "Toggle Sidebar" });
    await expect.element(trigger).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(trigger);
  }
  await using screen = await render(layout(), { router: false /* no routes involved */ });
  await expect
    .element(screen.getByRole("button", { name: "Toggle Sidebar" }))
    .toHaveAttribute("aria-pressed", "true");
  localStorage.removeItem(storageKey);
});

it("keeps the mobile sheet closed and leaves the saved desktop state alone", async () => {
  await page.viewport(390, 844);
  const storageKey = "sidebar_mobile_persistence_test";
  localStorage.setItem(storageKey, "false");
  {
    await using screen = await render(
      <SidebarProvider storageKey={storageKey}>
        <SidebarTrigger />
      </SidebarProvider>,
      { router: false /* no routes involved */ },
    );
    const trigger = screen.getByRole("button", { name: "Toggle Sidebar" });
    await expect.element(trigger).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(trigger);
    await expect.element(trigger).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem(storageKey)).toBe("false");
  }
  await using screen = await render(
    <SidebarProvider storageKey={storageKey}>
      <SidebarTrigger />
    </SidebarProvider>,
    { router: false /* no routes involved */ },
  );
  await expect
    .element(screen.getByRole("button", { name: "Toggle Sidebar" }))
    .toHaveAttribute("aria-pressed", "false");
  localStorage.removeItem(storageKey);
});

function MobileSheetMountedProbe() {
  const { mobileSheetMounted } = useSidebar();
  return <output aria-label="Sheet mounted">{String(mobileSheetMounted)}</output>;
}

it("keeps closed mobile sheet contents mounted and reports the sheet only while it shows", async () => {
  await page.viewport(390, 844);
  await using screen = await render(
    <SidebarProvider>
      <Sidebar>
        <span>Sheet contents</span>
      </Sidebar>
      <SidebarTrigger />
      <MobileSheetMountedProbe />
    </SidebarProvider>,
    { router: false /* no routes involved */ },
  );
  const sheetMounted = screen.getByLabelText("Sheet mounted");
  // Window shortcuts registered by sidebar children only work while they stay mounted.
  expect(document.querySelector('[data-mobile="true"]')?.textContent).toContain("Sheet contents");
  await expect.element(sheetMounted).toHaveTextContent("false");

  await userEvent.click(screen.getByRole("button", { name: "Toggle Sidebar" }));
  await expect.element(sheetMounted).toHaveTextContent("true");

  await userEvent.keyboard("{Escape}");
  await expect.element(sheetMounted).toHaveTextContent("false");
  expect(document.querySelector('[data-mobile="true"]')?.textContent).toContain("Sheet contents");
});

it("opens the mobile sheet without a transition while panel animations are off", async () => {
  await page.viewport(390, 844);
  await using screen = await render(
    <div data-panel-animations="false">
      <SidebarProvider>
        <Sidebar>
          <span>Sheet contents</span>
        </Sidebar>
        <SidebarTrigger />
      </SidebarProvider>
    </div>,
    { router: false /* no routes involved */ },
  );
  await userEvent.click(screen.getByRole("button", { name: "Toggle Sidebar" }));
  const popup = document.querySelector<HTMLElement>('[data-mobile="true"][data-sidebar="sidebar"]');
  expect(popup).not.toBeNull();
  expect(getComputedStyle(popup!).transitionDuration).toBe("0s");
});

describe("floating inset shell", () => {
  it("floats SidebarInset on desktop, survives h-dvh callers, and shifts synchronously during offcanvas drags", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(
      <div data-panel-animations="true">
        <SidebarProvider
          className="h-dvh! min-h-0!"
          style={
            {
              "--sidebar-width": "240px",
              "--panel-animation-duration": "200ms",
            } as CSSProperties
          }
        >
          <Sidebar
            variant="inset"
            collapsible="offcanvas"
            resizable={{
              collapseOnResize: true,
              minWidth: 200,
              maxWidth: 400,
            }}
          >
            <span>Navigation</span>
            <SidebarRail />
          </Sidebar>
          <SidebarInset className="h-dvh min-h-0 overflow-hidden">
            <WorkspacePageHeader>
              <span data-testid="floating-inset-title">Thread</span>
            </WorkspacePageHeader>
          </SidebarInset>
        </SidebarProvider>
      </div>,
      { router: false /* no routes involved */ },
    );

    const wrapper = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
    const rail = screen.getByRole("button", { name: "Resize Sidebar" }).element();

    expect(getComputedStyle(wrapper).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(inset).transitionDuration).toBe("0.2s");

    const expandedRect = inset.getBoundingClientRect();
    expect(expandedRect.top).toBe(4);
    expect(expandedRect.left).toBe(240);
    expect(Math.round(window.innerHeight - expandedRect.bottom)).toBe(8);
    expect(Math.round(window.innerWidth - expandedRect.right)).toBe(8);
    expect(getComputedStyle(inset).borderTopLeftRadius).toBe("16px");
    expect(getComputedStyle(inset).borderTopWidth).toBe("1px");

    const railRect = rail.getBoundingClientRect();
    const pointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      clientY: railRect.top + 10,
    };
    rail.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: railRect.left }));
    rail.dispatchEvent(new PointerEvent("pointermove", { ...pointer, clientX: 20 }));
    await vi.waitFor(() => {
      expect(wrapper.dataset.sidebarDragState).toBe("collapsed");
      expect(inset.getBoundingClientRect().left).toBe(8);
    });
    expect(getComputedStyle(inset).transitionDuration).toBe("0s");

    rail.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 20 }));
    await vi.waitFor(() => {
      expect(wrapper.getAttribute("data-sidebar-state")).toBe("collapsed");
    });

    const collapsedRect = inset.getBoundingClientRect();
    expect(collapsedRect.top).toBe(4);
    expect(collapsedRect.left).toBe(8);
    expect(Math.round(window.innerHeight - collapsedRect.bottom)).toBe(8);
    expect(Math.round(window.innerWidth - collapsedRect.right)).toBe(8);

    const restoreHandle = screen.container.querySelector<HTMLElement>(
      '[data-slot="sidebar-restore-handle"]',
    )!;
    const restoreRect = restoreHandle.getBoundingClientRect();
    const restorePointer = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      button: 0,
      pointerType: "mouse",
      clientY: restoreRect.top + 10,
    };
    restoreHandle.dispatchEvent(
      new PointerEvent("pointerdown", { ...restorePointer, clientX: restoreRect.left }),
    );
    restoreHandle.dispatchEvent(
      new PointerEvent("pointermove", { ...restorePointer, clientX: 220 }),
    );
    await vi.waitFor(() => {
      expect(wrapper.dataset.sidebarDragState).toBe("expanded");
      expect(inset.getBoundingClientRect().left).toBeGreaterThan(8);
    });
    restoreHandle.dispatchEvent(new PointerEvent("pointerup", { ...restorePointer, clientX: 220 }));
  });

  it("preserves the 80px collapsed icon rail without inset bloat and keeps zoomed titlebar clear", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(
      <SidebarProvider
        defaultOpen={false}
        className="h-dvh! min-h-0!"
        style={
          {
            "--sidebar-width-icon": "5rem",
            "--desktop-window-controls-inset": "180px",
            "--workspace-controls-left": "var(--desktop-window-controls-inset)",
          } as CSSProperties
        }
      >
        <Sidebar variant="inset" collapsible="icon">
          <span>Bot Rail</span>
        </Sidebar>
        <SidebarInset className="h-dvh min-h-0 overflow-hidden">
          <WorkspacePageHeader electron>
            <span data-testid="icon-inset-title">Bots</span>
          </WorkspacePageHeader>
        </SidebarInset>
      </SidebarProvider>,
      { router: false /* no routes involved */ },
    );

    const gap = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-gap"]')!;
    const container = screen.container.querySelector<HTMLElement>(
      '[data-slot="sidebar-container"]',
    )!;
    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
    const header = inset.querySelector<HTMLElement>("header")!;
    const title = screen.getByTestId("icon-inset-title").element();

    expect(gap.getBoundingClientRect().width).toBe(80);
    expect(container.getBoundingClientRect().width).toBe(80);
    expect(inset.getBoundingClientRect().left).toBe(80);
    expect(inset.getBoundingClientRect().top).toBe(4);
    expect(Math.round(window.innerWidth - inset.getBoundingClientRect().right)).toBe(8);
    const headerRect = header.getBoundingClientRect();
    expect(Math.round(headerRect.top)).toBe(5);
    expect(Math.round(headerRect.height)).toBe(42);
    expect(headerRect.top + headerRect.height / 2).toBe(26);
    expect(title.getBoundingClientRect().left).toBeGreaterThanOrEqual(220);
  });

  it("centers the inner header at 20px inside .wco with zero top pane inset", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(
      <div className="wco" style={{ "--workspace-topbar-base-height": "40px" } as CSSProperties}>
        <SidebarProvider className="h-dvh! min-h-0!">
          <Sidebar variant="inset" collapsible="offcanvas">
            <span>Navigation</span>
          </Sidebar>
          <SidebarInset className="h-dvh min-h-0 overflow-hidden">
            <WorkspacePageHeader electron>
              <span data-testid="wco-inset-title">Thread</span>
            </WorkspacePageHeader>
          </SidebarInset>
        </SidebarProvider>
      </div>,
      { router: false /* no routes involved */ },
    );

    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
    const headerRect = inset.querySelector<HTMLElement>("header")!.getBoundingClientRect();
    expect(inset.getBoundingClientRect().top).toBe(0);
    expect(Math.round(headerRect.top)).toBe(1);
    expect(Math.round(headerRect.height)).toBe(38);
    expect(headerRect.top + headerRect.height / 2).toBe(20);
  });

  it("stays edge-to-edge full height on mobile viewports", async () => {
    await page.viewport(390, 844);
    await using screen = await render(
      <SidebarProvider defaultOpen={false}>
        <Sidebar variant="inset" collapsible="offcanvas">
          <span>Mobile Drawer</span>
        </Sidebar>
        <SidebarInset className="h-svh min-h-0 overflow-hidden md:h-dvh">
          <div>Mobile Canvas</div>
        </SidebarInset>
      </SidebarProvider>,
      { router: false /* no routes involved */ },
    );

    const inset = screen.container.querySelector<HTMLElement>('[data-slot="sidebar-inset"]')!;
    const rect = inset.getBoundingClientRect();
    expect(rect.left).toBe(0);
    expect(rect.top).toBe(0);
    expect(rect.width).toBe(390);
    expect(rect.height).toBe(844);
    expect(getComputedStyle(inset).borderTopLeftRadius).toBe("0px");
  });
});
