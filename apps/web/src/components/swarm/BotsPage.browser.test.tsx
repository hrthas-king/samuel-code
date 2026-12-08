import {
  BotId,
  EnvironmentId,
  IsoDateTime,
  ProviderDriverKind,
  ProviderInstanceId,
  type BotContextSources,
  type BotDefinition,
  type ServerProvider,
} from "@samuel/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { AsyncResult, Atom } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { Route } from "../../routes/_chat.bots";
import { SidebarProvider } from "../ui/sidebar";
import { BotRosterSidebar } from "./BotRosterSidebar";
import { BotsPage } from "./BotsPage";

vi.mock(import("../../state/environments"), async (original) => ({
  ...(await original()),
  usePrimaryEnvironmentId: () => environmentId,
  useEnvironmentProviders: () => providerMap,
}));

vi.mock(import("../../state/swarm"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    botsListQuery: () => listBots,
    botContextSourcesQuery: () => context,
    botGroupListRoomsQuery: () => rooms,
    botsUpsertCommand: { ...actual.botsUpsertCommand, permissionAtom: () => canEdit },
  };
});

const environmentId = EnvironmentId.make("fixture");
const firstProviderId = ProviderInstanceId.make("fixture-first");
const secondProviderId = ProviderInstanceId.make("fixture-second");
const driver = ProviderDriverKind.make("codex");
const now = IsoDateTime.make("2026-12-05T00:00:00.000Z");
const provider = (
  instanceId: ProviderInstanceId,
  displayName: string,
  ...modelNames: readonly string[]
): ServerProvider => ({
  instanceId,
  driver,
  displayName,
  enabled: true,
  installed: true,
  version: "1.2.3",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: now,
  models: modelNames.map((name) => ({ slug: name, name, capabilities: null, isCustom: false })),
  slashCommands: [],
  skills: [],
});
const providerMap = new Map([
  [
    environmentId,
    [
      provider(firstProviderId, "First Harness", "First model"),
      provider(secondProviderId, "Second Harness", "Second model", "Another model"),
    ],
  ],
]);
const bot = (name: string, groupName: string): BotDefinition => ({
  botId: BotId.make(name.toLowerCase()),
  name,
  groupName,
  role: "worker",
  status: "active",
  description: "",
  instructions: "",
  instructionsVersion: 1,
  bindingVersion: 1,
  defaultBinding: { providerInstanceId: firstProviderId, driverKind: driver, model: "First model" },
  allowedProviderInstanceIds: [firstProviderId],
  allowedProjectIds: [],
  writablePaths: [],
  memoryScopes: [],
  bindingHistory: [],
  createdAt: now,
  updatedAt: now,
});
const skill = (source: "harness" | "project" | "global", name: string) => ({
  source,
  ref: name,
  name,
  location: name + ".md",
  available: true,
  enabled: false,
});
const canEdit = Atom.make(true);
const listBots = Atom.make(
  AsyncResult.success({ bots: [bot("Planner", "Planning"), bot("Writer", "")] }),
);
const rooms = Atom.make(AsyncResult.success({ rooms: [] }));
const context = Atom.make(
  AsyncResult.success<BotContextSources>({
    harnessSkills: [skill("harness", "Native fixture")],
    projectSkills: [skill("project", "Project fixture")],
    globalSkills: [skill("global", "Global fixture")],
    projectMemories: [],
    globalMemories: [],
    botSkills: [],
    memoryScopes: [],
  }),
);

it("switches grouped Bots and opens identity and context from the add button", async () => {
  await page.viewport(1440, 950);
  const root = createRootRoute();
  const shell = createRoute({
    getParentRoute: () => root,
    id: "_chat",
    component: () => (
      <SidebarProvider>
        <div className="w-64 shrink-0">
          <BotRosterSidebar isElectron={false} />
        </div>
        <Outlet />
      </SidebarProvider>
    ),
  });
  const botsRoute = createRoute({
    getParentRoute: () => shell,
    path: "bots",
    validateSearch: Route.options.validateSearch!,
    component: BotsPage,
  });
  const router = createRouter({
    routeTree: root.addChildren([shell.addChildren([botsRoute])]),
    history: createMemoryHistory({ initialEntries: ["/bots"] }),
    disableGlobalCatchBoundary: true,
  });
  await using screen = await render(<RouterProvider router={router} />, { router: false });
  const planner = screen.getByRole("region", { name: "Planning", exact: true }).getByRole("button");
  const writer = screen.getByRole("region", { name: "Ungrouped", exact: true }).getByRole("button");
  await expect.element(planner).toHaveAttribute("aria-current", "true");
  await writer.click();
  await expect.element(writer).toHaveAttribute("aria-current", "true");
  await screen.getByRole("textbox", { name: "Search Bots" }).fill("Planning");
  await expect.element(writer).not.toBeInTheDocument();
  await expect.element(planner).toBeVisible();

  await screen.getByRole("button", { name: "Add Bot", exact: true }).click();
  const inspector = screen.getByRole("complementary", { name: "Bot inspector" });
  await expect.element(inspector.getByRole("heading", { name: "New Bot" })).toBeVisible();
  const models = inspector.getByRole("combobox", { name: "Search models" });
  await expect.element(models).toHaveValue("First model");
  await inspector.getByRole("combobox", { name: "Harness", exact: true }).click();
  await page.getByRole("option", { name: /Second Harness/ }).click();
  await expect.element(models).toHaveValue("Second model");
  await models.fill("Another");
  await page.getByRole("option", { name: "Another model" }).click();
  await expect.element(models).toHaveValue("Another model");

  await inspector.getByRole("button", { name: "Memory & Skills" }).click();
  for (const name of ["Harness skills", "Project folder", "Global memory", "Global skills"]) {
    await expect.element(inspector.getByRole("heading", { name })).toBeInTheDocument();
  }
  for (const name of ["Native fixture", "Project fixture", "Global fixture"]) {
    await expect
      .element(inspector.getByRole("checkbox", { name: new RegExp(name) }))
      .toBeInTheDocument();
  }
});

it("syncs draft avatar, identity, and interactive expressions live to the Bot setup stage", async () => {
  await page.viewport(1440, 950);
  const root = createRootRoute();
  const shell = createRoute({
    getParentRoute: () => root,
    id: "_chat",
    component: () => (
      <SidebarProvider>
        <div className="w-64 shrink-0">
          <BotRosterSidebar isElectron={false} />
        </div>
        <Outlet />
      </SidebarProvider>
    ),
  });
  const botsRoute = createRoute({
    getParentRoute: () => shell,
    path: "bots",
    validateSearch: Route.options.validateSearch!,
    component: BotsPage,
  });
  const router = createRouter({
    routeTree: root.addChildren([shell.addChildren([botsRoute])]),
    history: createMemoryHistory({ initialEntries: ["/bots?create=true"] }),
    disableGlobalCatchBoundary: true,
  });
  await using screen = await render(<RouterProvider router={router} />, { router: false });

  const inspector = screen.getByRole("complementary", { name: "Bot inspector" });
  const main = screen.getByRole("main");
  await expect.element(main.getByRole("heading", { name: "Set up your Bot" })).toBeVisible();

  await inspector.getByRole("textbox", { name: "Name", exact: true }).fill("Neon Helper");
  await vi.waitFor(() => {
    expect(screen.container.querySelector("[data-bot-stage] h2")?.textContent).toBe("Neon Helper");
  });

  await inspector.getByRole("button", { name: "Change Bot avatar" }).click();
  await page.getByRole("button", { name: "Teal" }).click();
  await page.getByRole("button", { name: "Capsule" }).click();
  const heroAvatar = () => screen.container.querySelector("[data-bot-stage] [data-bot-avatar]");
  await vi.waitFor(() => {
    expect(heroAvatar()).toHaveAttribute("data-bot-color", "teal");
    expect(heroAvatar()).toHaveAttribute("data-bot-shape", "capsule");
  });

  await main.getByRole("button", { name: "Thinking" }).click();
  await vi.waitFor(() => {
    expect(heroAvatar()).toHaveAttribute("data-bot-mood", "thinking");
  });

  await main.getByRole("button", { name: "Interact with Bot avatar" }).click();
  await vi.waitFor(() => {
    expect(heroAvatar()).toHaveAttribute("data-bot-mood", "happy");
  });

  // Leaving create mode and switching to an existing Bot shows live draft bindings and resets cleanly on switch.
  await screen.getByRole("button", { name: /Planner/ }).click();
  await expect.element(screen.getByRole("heading", { name: "Planner", level: 1 })).toBeVisible();
  await inspector.getByRole("combobox", { name: "Harness", exact: true }).click();
  await page.getByRole("option", { name: /Second Harness/ }).click();
  await expect.element(main.getByText(/Second Harness · Second model/).first()).toBeVisible();

  // Switching from Planner to Writer and back to Planner resets unsaved edits cleanly.
  await screen.getByRole("button", { name: /Writer/ }).click();
  await screen.getByRole("button", { name: /Planner/ }).click();
  await expect.element(main.getByText(/First Harness · First model/).first()).toBeVisible();
});
