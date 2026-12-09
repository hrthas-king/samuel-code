import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  RouterProvider,
} from "@tanstack/react-router";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { dismissContextMenu, showContextMenuFallback } from "../../contextMenuFallback";
import { Route as SettingsRoute } from "../../routes/_chat.settings";
import { act, render } from "../../../test/render";
import { AppRouteModal } from "../AppRouteModal";
import { startMainAppLocationTracking } from "../sidebar/mainAppLocation";
import { SidebarProvider } from "../ui/sidebar";
import { SettingsSidebarNav } from "./SettingsSidebarNav";
import { settingsNavGroups, SETTINGS_SECTION_LABELS } from "./settingsSearch";

vi.mock("./useAvailableSettingsSearchItems", () => ({
  useAvailableSettingsSearchItems: () => [
    { id: "theme", title: "Theme", to: "/settings/appearance" },
  ],
  useHasSecretProvidersEnvironment: () => false,
}));
vi.mock("../chat/GlobalVoiceInputIndicator", () => ({ GlobalVoiceInputIndicator: () => null }));

it("ignores composing keys in the search", async () => {
  await using screen = await renderNav();
  const search = page.getByRole("combobox", { name: "Search settings" });
  await search.fill("theme");
  await expect.element(page.getByRole("option", { name: /Theme/ })).toBeVisible();

  for (const composition of [
    { key: "Enter", isComposing: true, keyCode: 13 },
    { key: "Enter", isComposing: false, keyCode: 229 },
    { key: "Escape", isComposing: true, keyCode: 27 },
    { key: "Escape", isComposing: false, keyCode: 229 },
    { key: "ArrowDown", isComposing: true, keyCode: 40 },
    { key: "ArrowUp", isComposing: true, keyCode: 38 },
  ]) {
    const event = new KeyboardEvent("keydown", { ...composition, bubbles: true, cancelable: true });
    await act(() => search.element().dispatchEvent(event));
    expect(event.defaultPrevented, JSON.stringify(composition)).toBe(false);
    expect(screen.router?.state.location.pathname).toBe("/settings/general");
    await expect.element(search).toHaveValue("theme");
  }

  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() =>
    expect(screen.router?.state.location.pathname).toBe("/settings/appearance"),
  );
});

it("Esc clears a search of spaces and a held Esc keeps Settings open", async () => {
  await page.viewport(1280, 800);
  await using _screen = await render(
    <AppRouteModal label="Settings">
      <SidebarProvider defaultOpen>
        <SettingsSidebarNav pathname="/settings/general" />
      </SidebarProvider>
    </AppRouteModal>,
    { router: "/settings/general" },
  );
  const settings = page.getByRole("dialog", { name: "Settings" });
  const search = page.getByRole("combobox", { name: "Search settings" });
  await expect.element(settings).toHaveFocus();

  for (const text of ["theme", "   "]) {
    await search.fill(text);
    await userEvent.keyboard("{Escape}");
    await expect.element(search).toHaveValue("");
    await expect.element(search).toHaveFocus();
    await act(() =>
      search.element().dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          repeat: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    await expect.element(settings).toHaveAttribute("data-open");
  }

  await userEvent.keyboard("{Escape}");
  await expect.element(settings).not.toBeInTheDocument();
});

async function renderNav(width = 1280) {
  await page.viewport(width, 800);
  return render(
    <DialogPrimitive.Root modal={false} open>
      <SidebarProvider defaultOpen>
        <SettingsSidebarNav pathname="/settings/general" />
      </SidebarProvider>
    </DialogPrimitive.Root>,
    { router: "/settings/general" },
  );
}

it.each([1440, 390])(
  "navigates, searches, and leaves the Settings workspace at %ipx",
  async (width) => {
    const root = createRootRoute();
    const home = createRoute({
      getParentRoute: () => root,
      path: "/",
      component: () => <Link to="/settings/general">Open Settings</Link>,
    });
    const chat = createRoute({ getParentRoute: () => root, id: "_chat" });
    const settingsLocation = { path: "/settings", getParentRoute: () => chat };
    const settings = SettingsRoute.update({ ...SettingsRoute.options, ...settingsLocation });
    const general = createRoute({
      getParentRoute: () => settings,
      path: "general",
      component: () => <p>General content</p>,
    });
    const appearance = createRoute({
      getParentRoute: () => settings,
      path: "appearance",
      component: () => <p>Appearance content</p>,
    });
    const router = createRouter({
      routeTree: root.addChildren([
        home,
        chat.addChildren([settings.addChildren([general, appearance])]),
      ]),
      history: createMemoryHistory(),
    });

    try {
      await page.viewport(width, 900);
      // Mount the real Settings route beneath an isolated chat route.
      await using _screen = await render(
        <SidebarProvider defaultOpen>
          <RouterProvider router={router} />
        </SidebarProvider>,
        { router: false },
      );
      using _tracking = { [Symbol.dispose]: startMainAppLocationTracking(router) };

      const opener = page.getByRole("link", { name: "Open Settings" });
      await userEvent.click(opener);
      const dialog = page.getByRole("dialog", { name: "Settings" });
      await expect.element(dialog).toHaveFocus();
      const pane = dialog.getByRole("region", { name: "Settings content" }).element();
      const nav = dialog.getByRole("navigation", { name: "Settings sections" });
      if (width === 1440) {
        expect(parseFloat(getComputedStyle(pane).borderRadius)).toBeGreaterThan(0);
        expect(pane.getBoundingClientRect().right).toBeLessThan(window.innerWidth);
        expect(getComputedStyle(nav.element()).borderInlineEndWidth).toBe("0px");
      } else {
        expect(getComputedStyle(pane).borderRadius).toBe("0px");
        expect(pane.getBoundingClientRect().right).toBe(window.innerWidth);
      }
      await expect
        .element(dialog.getByRole("button", { name: "Restore device defaults" }))
        .toBeVisible();

      const appearanceTab = nav.getByRole("button", { name: "Appearance", exact: true });
      await userEvent.click(appearanceTab);
      await expect.element(appearanceTab).toHaveAttribute("aria-current", "page");
      await expect.element(dialog.getByText("Appearance content")).toBeVisible();

      if (width === 1440) await userEvent.keyboard("/");
      else await userEvent.click(nav.getByRole("button", { name: "Search settings" }));
      const search = nav.getByRole("combobox", { name: "Search settings" });
      await expect.element(search).toHaveFocus();
      await search.fill("theme");
      await userEvent.keyboard("{ArrowDown}{Enter}");
      await vi.waitFor(() => expect(router.state.location.hash).toBe("theme"));

      await userEvent.click(nav.getByRole("button", { name: "Back", exact: true }));
      await expect.element(dialog).not.toBeInTheDocument();
      await expect.element(opener).toBeVisible();
    } finally {
      await page.viewport(1280, 800);
    }
  },
);

it("opens search from the physical Slash and F keys on non-US layouts", async () => {
  await using _screen = await renderNav();
  const search = page.getByRole("combobox", { name: "Search settings" });

  for (const { init, opens } of [
    { init: { key: "/", code: "Digit7", shiftKey: true }, opens: true }, // German Shift+7
    { init: { key: ".", code: "Slash" }, opens: true }, // Russian Slash key
    { init: { key: "а", code: "KeyF", ctrlKey: true }, opens: true }, // Russian Ctrl+F
    { init: { key: "?", code: "Slash", shiftKey: true }, opens: false },
  ]) {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const event = new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true });
    await act(() => document.body.dispatchEvent(event));
    expect(event.defaultPrevented, JSON.stringify(init)).toBe(opens);
    if (opens) await expect.element(search).toHaveFocus();
  }
});

it("ignores / and Mod+F while a fallback context menu is open", async () => {
  await using _screen = await renderNav();
  using _menuCleanup = { [Symbol.dispose]: () => dismissContextMenu() };
  const contextMenu = page.getByRole("menu", { name: "Context menu" });
  const search = page.getByRole("combobox", { name: "Search settings" });

  void showContextMenuFallback([{ id: "unarchive", label: "Unarchive" }]);
  await expect.element(contextMenu).toHaveFocus();

  await userEvent.keyboard("/");
  const modF = new KeyboardEvent("keydown", {
    key: "f",
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  });
  await act(() => contextMenu.element().dispatchEvent(modF));

  expect(modF.defaultPrevented).toBe(false);
  await expect.element(contextMenu).toHaveFocus();
  await expect.element(search).not.toHaveFocus();
});

it("moves Tab through every settings section", async () => {
  await using _screen = await renderNav();
  await userEvent.click(page.getByRole("combobox", { name: "Search settings" }));

  const sections = settingsNavGroups(false)
    .flatMap((group) => group.paths)
    .map((to) => SETTINGS_SECTION_LABELS[to]);
  const tabbed: string[] = [];
  for (let step = 0; step < sections.length; step += 1) {
    await userEvent.tab();
    const section = document.activeElement?.closest("[data-settings-section]");
    if (!section) break;
    tabbed.push(section.textContent ?? "");
  }
  expect(tabbed).toEqual(sections);
});

it.each([1280, 390])("names each group by a heading outside it at %ipx wide", async (width) => {
  try {
    await using _screen = await renderNav(width);

    for (const name of ["Agents", "Code", "Connections"]) {
      const heading = page.getByRole("heading", { name, level: 3 });
      await expect.element(heading).toBeInTheDocument();
      const group = page.getByRole("group", { name }).element();
      expect(group.getAttribute("aria-labelledby")).toBe(heading.element().id);
      expect(group.contains(heading.element()), `the ${name} heading is inside its group`).toBe(
        false,
      );
    }
    const groups = page.getByRole("group").elements();
    expect(groups).toHaveLength(settingsNavGroups(false).length);
    for (const group of groups) {
      const first = group.querySelector("[data-settings-section]")?.textContent;
      const heading = document.getElementById(group.getAttribute("aria-labelledby") ?? "");
      expect(heading?.tagName, `the group starting at ${first} has no heading`).toBe("H3");
    }
    expect(page.getByRole("tree").query()).toBeNull();
  } finally {
    await page.viewport(1280, 800);
  }
});
