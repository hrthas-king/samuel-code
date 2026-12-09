import type { AnyRouter } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { SidebarProvider, useSidebar } from "../ui/sidebar";
import { SidebarTopNav } from "./SidebarTopNav";

const supportState = {
  pullRequestsSupported: true,
  issuesSupported: true,
};

vi.mock("../../state/environments", () => ({
  usePullRequestsSupported: () => supportState.pullRequestsSupported,
  useIssuesSupported: () => supportState.issuesSupported,
}));

function MobileSheetProbe() {
  const { openMobile, setOpenMobile } = useSidebar();
  return (
    <button type="button" onClick={() => setOpenMobile(!openMobile)}>
      {openMobile ? "Sheet open" : "Sheet closed"}
    </button>
  );
}

async function settled(router: AnyRouter, navigation: Promise<void>) {
  await navigation;
  await vi.waitFor(() =>
    expect(router.state.resolvedLocation?.href).toBe(router.state.location.href),
  );
}

describe("sidebar top navigation", () => {
  it("renders supported top-nav entries and omits unsupported PR or Issues links", async () => {
    supportState.pullRequestsSupported = true;
    supportState.issuesSupported = true;
    await using screen = await render(
      <SidebarProvider>
        <SidebarTopNav />
      </SidebarProvider>,
      { router: "/" },
    );

    const nav = screen.getByRole("navigation", { name: "Workspace navigation" });
    await expect.element(nav).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Pull requests" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Issues" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Agents" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Usage" })).toBeVisible();

    supportState.pullRequestsSupported = false;
    supportState.issuesSupported = false;
    await using unsupportedScreen = await render(
      <SidebarProvider>
        <SidebarTopNav />
      </SidebarProvider>,
      { router: "/" },
    );

    await expect
      .element(unsupportedScreen.getByRole("button", { name: "Pull requests" }))
      .not.toBeInTheDocument();
    await expect
      .element(unsupportedScreen.getByRole("button", { name: "Issues" }))
      .not.toBeInTheDocument();
    await expect.element(unsupportedScreen.getByRole("button", { name: "Agents" })).toBeVisible();
    await expect.element(unsupportedScreen.getByRole("button", { name: "Usage" })).toBeVisible();
  });

  it("opens the unified Agents dropdown with Bots and Swarm descriptions and navigates to every destination", async () => {
    supportState.pullRequestsSupported = true;
    supportState.issuesSupported = true;
    await using screen = await render(
      <SidebarProvider>
        <SidebarTopNav />
      </SidebarProvider>,
      { router: "/" },
    );
    const router = screen.router!;

    await userEvent.click(screen.getByRole("button", { name: "Agents" }));
    const botsItem = page.getByRole("menuitem", { name: /Bots/ });
    const swarmItem = page.getByRole("menuitem", { name: /Swarm/ });
    await expect.element(botsItem.getByText("Autonomous workspace agents")).toBeVisible();
    await expect.element(swarmItem.getByText("Multi-agent collaboration")).toBeVisible();

    await userEvent.click(botsItem);
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/bots"));
    const agentsTrigger = screen.getByRole("button", { name: "Agents" });
    await expect.element(agentsTrigger).toHaveAttribute("data-active", "true");
    await expect.element(agentsTrigger).not.toHaveAttribute("aria-current");
    await userEvent.click(agentsTrigger);
    await expect
      .element(page.getByRole("menuitem", { name: /Bots/ }))
      .toHaveAttribute("aria-current", "page");
    await expect
      .element(page.getByRole("menuitem", { name: /Swarm/ }))
      .not.toHaveAttribute("aria-current");

    await userEvent.click(page.getByRole("menuitem", { name: /Swarm/ }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/swarm"));
    await expect.element(agentsTrigger).toHaveAttribute("data-active", "true");
    await expect.element(agentsTrigger).not.toHaveAttribute("aria-current");
    await userEvent.click(agentsTrigger);
    await expect
      .element(page.getByRole("menuitem", { name: /Swarm/ }))
      .toHaveAttribute("aria-current", "page");
    await expect
      .element(page.getByRole("menuitem", { name: /Bots/ }))
      .not.toHaveAttribute("aria-current");
    await userEvent.keyboard("{Escape}");

    await userEvent.click(screen.getByRole("button", { name: "Pull requests" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/pull-requests"));
    await expect
      .element(screen.getByRole("button", { name: "Pull requests" }))
      .toHaveAttribute("aria-current", "page");

    await userEvent.click(screen.getByRole("button", { name: "Issues" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/issues"));
    await expect
      .element(screen.getByRole("button", { name: "Issues" }))
      .toHaveAttribute("aria-current", "page");

    await userEvent.click(screen.getByRole("button", { name: "Usage" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/usage"));
    await expect
      .element(screen.getByRole("button", { name: "Usage" }))
      .toHaveAttribute("aria-current", "page");
  });

  it("closes the mobile sheet after navigating from a top-nav item or Agents menu item", async () => {
    supportState.pullRequestsSupported = true;
    supportState.issuesSupported = true;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(390, 844);
    try {
      await using screen = await render(
        <SidebarProvider>
          <MobileSheetProbe />
          <SidebarTopNav />
        </SidebarProvider>,
        { router: "/" },
      );
      const router = screen.router!;

      await userEvent.click(screen.getByRole("button", { name: "Sheet closed" }));
      await expect.element(screen.getByRole("button", { name: "Sheet open" })).toBeVisible();

      await userEvent.click(screen.getByRole("button", { name: "Usage" }));
      await settled(router, Promise.resolve());
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/usage"));
      await expect
        .element(screen.getByRole("button", { name: "Sheet closed" }))
        .toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Sheet closed" }));
      await expect.element(screen.getByRole("button", { name: "Sheet open" })).toBeVisible();
      await userEvent.click(screen.getByRole("button", { name: "Agents" }));
      await userEvent.click(page.getByRole("menuitem", { name: /Swarm/ }));
      await vi.waitFor(() => expect(router.state.location.pathname).toBe("/swarm"));
      await expect
        .element(screen.getByRole("button", { name: "Sheet closed" }))
        .toBeInTheDocument();
    } finally {
      await page.viewport(viewport.width, viewport.height);
    }
  });
});
