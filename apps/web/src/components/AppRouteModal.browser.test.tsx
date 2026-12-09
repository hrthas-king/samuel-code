import type { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { redirect, useLocation } from "@tanstack/react-router";
import { createRef } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { act, render } from "../../test/render";
import { useCommitOnBlur } from "../hooks/useCommitOnBlur";
import { AppRouteModal, AppRouteModalBackButton } from "./AppRouteModal";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "./ui/menu";

vi.mock("./chat/GlobalVoiceInputIndicator", () => ({ GlobalVoiceInputIndicator: () => null }));

function CommitOnBlurField({ onCommit }: { onCommit: (next: string) => void }) {
  return <input aria-label="Instructions" {...useCommitOnBlur("", onCommit)} />;
}

describe("AppRouteModal", () => {
  it("keeps a composing field focused until plain Esc closes the dialog", async () => {
    const onCommit = vi.fn();
    await using _screen = await render(
      <AppRouteModal label="Settings">
        <CommitOnBlurField onCommit={onCommit} />
      </AppRouteModal>,
      { router: "/settings/general" },
    );

    const settings = page.getByRole("dialog", { name: "Settings" });
    const field = page.getByRole("textbox", { name: "Instructions" });
    await expect.element(settings).toHaveFocus();
    await field.fill("Keep titles short");

    for (const composition of [
      { isComposing: true, keyCode: 27 },
      { isComposing: false, keyCode: 229 },
    ]) {
      const event = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
        ...composition,
      });
      await act(() => field.element().dispatchEvent(event));
      expect(event.defaultPrevented, JSON.stringify(composition)).toBe(false);
      await expect.element(settings).toHaveAttribute("data-open");
      await expect.element(field).toHaveFocus();
      expect(onCommit).not.toHaveBeenCalled();
    }

    await userEvent.keyboard("{Escape}");
    await expect.element(settings).not.toBeInTheDocument();
    expect(onCommit).toHaveBeenCalledWith("Keep titles short");
  });

  // regression: #42075. Navigation: Back (mod+[) leaves the Settings route without closing the dialog.
  it("commits a focused field when the route goes back", async () => {
    const onCommit = vi.fn();
    function SettingsRoute() {
      const pathname = useLocation({ select: (location) => location.pathname });
      return pathname.startsWith("/settings") ? (
        <AppRouteModal label="Settings">
          <CommitOnBlurField onCommit={onCommit} />
        </AppRouteModal>
      ) : null;
    }
    await using screen = await render(<SettingsRoute />, { router: "/" });
    // The app redirects /settings, and the router skips onBeforeNavigate after a redirect.
    screen.router!.routeTree.update({
      beforeLoad: ({ location }: { location: { pathname: string } }) => {
        if (location.pathname === "/settings") throw redirect({ to: "/settings/general" });
      },
    });
    await screen.router!.navigate({ to: "/settings" });

    await page.getByRole("textbox", { name: "Instructions" }).fill("Keep titles short");
    screen.router!.history.back();

    await expect.element(page.getByRole("dialog", { name: "Settings" })).not.toBeInTheDocument();
    expect(onCommit).toHaveBeenCalledWith("Keep titles short");
  });

  it.each<[string, (actions: DialogPrimitive.Root.Actions | null) => Promise<void>]>([
    ["Esc", () => userEvent.keyboard("{Escape}")],
    ["actionsRef.close()", (actions) => act(() => actions?.close())],
  ])("returns focus to the opener when %s closes it", async (_trigger, close) => {
    const opener = <button type="button">Open usage</button>;
    const actionsRef = createRef<DialogPrimitive.Root.Actions | null>();
    await using screen = await render(opener, { router: "/" });
    const openerButton = screen.getByRole("button", { name: "Open usage" });
    (openerButton.element() as HTMLElement).focus();

    await screen.rerender(
      <>
        {opener}
        <AppRouteModal label="Usage" actionsRef={actionsRef}>
          <p>Usage</p>
        </AppRouteModal>
      </>,
    );
    await expect.element(page.getByRole("dialog", { name: "Usage" })).toHaveFocus();
    await close(actionsRef.current);

    await expect.element(page.getByRole("dialog", { name: "Usage" })).not.toBeInTheDocument();
    await expect.element(openerButton).toHaveFocus();
  });

  it("closes a menu the page left open when a shortcut opens it", async () => {
    const pageMenu = (
      <Menu>
        <MenuTrigger>Branch</MenuTrigger>
        <MenuPopup>
          <MenuItem>main</MenuItem>
        </MenuPopup>
      </Menu>
    );
    await using screen = await render(pageMenu, { router: "/" });
    await userEvent.click(page.getByRole("button", { name: "Branch" }));
    await expect.element(page.getByRole("menu")).toBeVisible();

    await screen.rerender(
      <>
        {pageMenu}
        <AppRouteModal label="Usage">
          <p>Usage</p>
        </AppRouteModal>
      </>,
    );

    await expect.element(page.getByRole("dialog", { name: "Usage" })).toHaveFocus();
    // The modal hides the page from role queries, so look for the menu in the DOM.
    await expect.poll(() => document.querySelector('[data-slot="menu-popup"]')).toBeNull();
  });

  it("stays open when Esc belongs to a modal outside Base UI", async () => {
    await using _screen = await render(
      <AppRouteModal label="Settings">
        <CommitOnBlurField onCommit={() => undefined} />
      </AppRouteModal>,
      { router: "/settings/general" },
    );
    const settings = page.getByRole("dialog", { name: "Settings" });
    // Base UI takes initial focus a frame after opening; let it land before Clerk's modal takes focus.
    await expect.element(settings).toHaveFocus();
    // Clerk renders its account modal in its own root and dismisses on a document Esc listener.
    const foreignModal = document.body.appendChild(document.createElement("input"));
    using _foreignModal = { [Symbol.dispose]: () => foreignModal.remove() };

    foreignModal.focus();
    await userEvent.keyboard("{Escape}");

    await expect.element(settings).toHaveAttribute("data-open");
  });

  it("stays open when a held Esc repeats after closing a nested menu", async () => {
    await using _screen = await render(
      <AppRouteModal label="Usage">
        <Menu>
          <MenuTrigger>All providers</MenuTrigger>
          <MenuPopup>
            <MenuItem>Claude</MenuItem>
          </MenuPopup>
        </Menu>
      </AppRouteModal>,
      { router: "/usage" },
    );
    const usage = page.getByRole("dialog", { name: "Usage" });
    const trigger = page.getByRole("button", { name: "All providers" });
    await expect.element(usage).toHaveFocus();

    (trigger.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("menu")).toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
    await expect.element(usage).toHaveAttribute("data-open");

    await act(() =>
      trigger.element().dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          repeat: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    await expect.element(usage).toHaveAttribute("data-open");

    await userEvent.keyboard("{Escape}");
    await expect.element(usage).not.toBeInTheDocument();
  });

  it("covers the viewport with a backdrop-free canvas", async () => {
    await page.viewport(1440, 1080);
    await using _screen = await render(
      <AppRouteModal label="Settings">
        <CommitOnBlurField onCommit={() => undefined} />
      </AppRouteModal>,
      { router: "/settings/general" },
    );
    const settings = page.getByRole("dialog", { name: "Settings" });
    await expect.element(settings).toHaveFocus();
    const popup = settings.element().getBoundingClientRect();
    expect([popup.left, popup.top, popup.right, popup.bottom]).toEqual([
      0,
      0,
      window.innerWidth,
      window.innerHeight,
    ]);
    expect(document.querySelector('[data-slot="dialog-backdrop"]')).toBeNull();
    expect(getComputedStyle(settings.element()).transitionProperty).toBe("opacity");
    await userEvent.click(settings, { position: { x: 2, y: 2 } });

    await expect.element(settings).toHaveAttribute("data-open");
  });

  it("keeps actions below the window controls overlay when its height changes", async () => {
    const overlay = Object.assign(new EventTarget(), {
      visible: true,
      getTitlebarAreaRect: () => new DOMRect(0, 4, 650, 40),
    });
    const original = Object.getOwnPropertyDescriptor(navigator, "windowControlsOverlay");
    Object.defineProperty(navigator, "windowControlsOverlay", {
      configurable: true,
      value: overlay,
    });
    using _overlay = {
      [Symbol.dispose]: () => {
        if (original) Object.defineProperty(navigator, "windowControlsOverlay", original);
        else Reflect.deleteProperty(navigator, "windowControlsOverlay");
      },
    };
    await using _screen = await render(
      <AppRouteModal label="Settings">
        <div className="flex">
          <AppRouteModalBackButton />
        </div>
      </AppRouteModal>,
      { router: "/settings/general" },
    );

    const back = page.getByRole("button", { name: "Back", exact: true });
    await expect.element(back).toBeVisible();
    expect(back.element().getBoundingClientRect().top).toBe(44);

    overlay.getTitlebarAreaRect = () => new DOMRect(0, 4, 630, 52);
    await act(() => overlay.dispatchEvent(new Event("geometrychange")));
    expect(back.element().getBoundingClientRect().top).toBe(56);
  });
});
