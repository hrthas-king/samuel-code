import { Link, useLocation } from "@tanstack/react-router";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { AppAtomRegistryProvider } from "../../rpc/atomRegistry";
import { startMainAppLocationTracking } from "../sidebar/mainAppLocation";
import { UsagePage } from "./UsagePage";
import { readUsagePagePreferences, saveUsagePagePreferences } from "./usagePagePreferences";

vi.mock("../chat/GlobalVoiceInputIndicator", () => ({ GlobalVoiceInputIndicator: () => null }));

function UsageRouteFixture() {
  const pathname = useLocation({ select: (location) => location.pathname });
  return pathname === "/usage" ? <UsagePage /> : <Link to="/usage">Open Usage</Link>;
}

it.each([
  { width: 1440, close: "Back" },
  { width: 390, close: "Escape" },
])("shows Usage controls and returns via $close at $width px", async ({ width, close }) => {
  await page.viewport(width, 900);
  const previous = readUsagePagePreferences();
  using _preferences = { [Symbol.dispose]: () => saveUsagePagePreferences(previous) };
  saveUsagePagePreferences({ metric: "limits", windowDays: 30 });

  await using screen = await render(
    <AppAtomRegistryProvider>
      <UsageRouteFixture />
    </AppAtomRegistryProvider>,
  );
  using _tracking = { [Symbol.dispose]: startMainAppLocationTracking(screen.router!) };

  const opener = screen.getByRole("link", { name: "Open Usage" });
  await userEvent.click(opener);

  const usage = page.getByRole("dialog", { name: "Usage", exact: true });
  await expect.element(usage).toHaveFocus();
  const pane = usage.element().querySelector<HTMLElement>('[data-slot="app-route-modal-pane"]')!;
  if (width === 1440) {
    expect(pane.getBoundingClientRect().left).toBeGreaterThan(0);
    expect(parseFloat(getComputedStyle(pane).borderRadius)).toBeGreaterThan(0);
  } else {
    expect(pane.getBoundingClientRect().width).toBe(width);
    expect(getComputedStyle(pane).borderRadius).toBe("0px");
  }
  await expect.element(usage.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
  await expect.element(usage.getByRole("button", { name: "All providers" })).toBeVisible();
  await userEvent.keyboard("t");
  await expect
    .element(usage.getByRole(width === 1440 ? "group" : "combobox", { name: "Usage period" }))
    .toBeVisible();
  await expect.element(usage.getByRole("button", { name: "Refresh usage" })).toBeVisible();

  if (close === "Back") {
    await userEvent.click(usage.getByRole("button", { name: "Back", exact: true }));
  } else {
    await userEvent.keyboard("{Escape}");
  }
  await expect.element(usage).not.toBeInTheDocument();
  await expect.element(opener).toBeVisible();
  expect(screen.router?.state.location.pathname).toBe("/");
});
