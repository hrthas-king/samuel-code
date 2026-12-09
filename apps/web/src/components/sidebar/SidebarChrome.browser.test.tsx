import type { AnyRouter } from "@tanstack/react-router";
import { useState, type CSSProperties } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { resolveThreadSidebarMinimumWidth } from "../threadSidebarWidth";
import { SidebarProvider } from "../ui/sidebar";
import { startMainAppLocationTracking } from "./mainAppLocation";
import { SidebarBrandWidthProbe, SidebarChromeFooter, SidebarChromeHeader } from "./SidebarChrome";

function HeaderFixture({
  inset,
  isElectron,
}: {
  readonly inset: number;
  readonly isElectron: boolean;
}) {
  const [measuredWidth, setMeasuredWidth] = useState(0);
  return (
    <SidebarProvider style={{ "--workspace-controls-left": `${inset}px` } as CSSProperties}>
      <SidebarBrandWidthProbe isElectron={isElectron} onWidthChange={setMeasuredWidth} />
      <div
        data-testid="titlebar"
        data-measured={measuredWidth > 0}
        className="border-r"
        style={{ width: resolveThreadSidebarMinimumWidth(measuredWidth) }}
      >
        <SidebarChromeHeader isElectron={isElectron} />
      </div>
    </SidebarProvider>
  );
}

describe("sidebar titlebar", () => {
  it.each([
    ["macOS windowed", 90],
    ["macOS fullscreen or another desktop platform", 12],
  ] as const)("fits history buttons at minimum width in %s", async (_platform, inset) => {
    await page.viewport(1200, 800);
    await using screen = await render(<HeaderFixture inset={inset} isElectron />);
    const header = screen.getByTestId("titlebar");
    await expect.element(header).toHaveAttribute("data-measured", "true");
    const brand = screen.getByRole("link", { name: "Samuel Code" });
    await expect.element(brand).toHaveTextContent("Samuel");
    const brandBounds = brand.element().getBoundingClientRect();
    const back = screen.getByRole("button", { name: "Go back" }).element().getBoundingClientRect();
    const forward = screen
      .getByRole("button", { name: "Go forward" })
      .element()
      .getBoundingClientRect();
    expect(brandBounds.left - header.element().getBoundingClientRect().left).toBeGreaterThan(
      inset + 28,
    );
    expect(back.left - brandBounds.right).toBeGreaterThanOrEqual(7);
    expect(forward.left - back.right).toBeGreaterThanOrEqual(2);
    expect(header.element().getBoundingClientRect().right - forward.right).toBeCloseTo(13, 0);
  });

  it("shows the trimmed wordmark without desktop navigation on the web", async () => {
    await page.viewport(1200, 800);
    await using screen = await render(<HeaderFixture inset={12} isElectron={false} />);
    await expect
      .element(screen.getByRole("link", { name: "Samuel Code" }))
      .toHaveTextContent("Samuel");
    await expect
      .element(screen.getByRole("button", { name: "Go forward" }))
      .not.toBeInTheDocument();
  });
});

async function settled(router: AnyRouter, navigation: Promise<void>) {
  await navigation;
  await vi.waitFor(() =>
    expect(router.state.resolvedLocation?.href).toBe(router.state.location.href),
  );
}

describe("sidebar footer", () => {
  it("keeps only Settings in the footer on main routes without bottom utility icons", async () => {
    await using screen = await render(
      <SidebarProvider>
        <SidebarChromeFooter />
      </SidebarProvider>,
      { router: "/" },
    );
    const router = screen.router!;

    await expect.element(screen.getByRole("button", { name: "Settings" })).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Pull requests" }))
      .not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Issues" })).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Bots" })).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Swarm" })).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Usage" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
  });

  it("shows Back on utility routes and returns to the tracked main-app location", async () => {
    const mainThreadPath = "/environment-one/thread-one";
    await using screen = await render(
      <SidebarProvider>
        <SidebarChromeFooter />
      </SidebarProvider>,
      { router: mainThreadPath },
    );
    const router = screen.router!;
    using _tracking = { [Symbol.dispose]: startMainAppLocationTracking(router) };

    await settled(router, router.navigate({ href: "/pull-requests" }));
    await expect.element(screen.getByRole("button", { name: "Back" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Settings" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(mainThreadPath));
  });
});
