import type { CSSProperties } from "react";
import { RegistryContext } from "@effect/atom-react";
import {
  BotGroupMessageId,
  BotGroupRoomId,
  BotId,
  EnvironmentId,
  IsoDateTime,
  MINIMALIST_BOT_AVATAR_PRESETS,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  SwarmRunId,
  type BotAvatarStyle,
  type BotContextSources,
  type BotDefinition,
  type BotGroupMessage,
  type BotGroupRoom,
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
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { fakeTimers, render } from "../../../test/render";
import { Route } from "../../routes/_chat.bots";
import type { useProjects } from "../../state/entities";
import { Sidebar, SidebarProvider, SidebarRail, SidebarTrigger } from "../ui/sidebar";
import { BotRosterSidebar } from "./BotRosterSidebar";
import { BotsPage } from "./BotsPage";

type EnvironmentProject = ReturnType<typeof useProjects>[number];
type CommandResult =
  | { readonly _tag: "Success"; readonly value: unknown }
  | { readonly _tag: "Failure"; readonly cause: unknown };
type CommandHandler = (arg: unknown) => Promise<CommandResult>;

const mockState = {
  providers: new Map<EnvironmentId, readonly ServerProvider[]>(),
  botsData: [] as readonly BotDefinition[],
  roomsData: [] as readonly BotGroupRoom[],
  messagesData: new Map<string, readonly BotGroupMessage[]>(),
  botsVersion: Atom.make(0),
  roomsVersion: Atom.make(0),
  messagesVersion: Atom.make(0),
  listRunsCalls: 0,
  getRunCalls: [] as string[],
  listBots: Atom.make(AsyncResult.success({ bots: [] as readonly BotDefinition[] })) as Atom.Atom<
    AsyncResult.AsyncResult<{ readonly bots: readonly BotDefinition[] }, never>
  >,
  rooms: Atom.make(AsyncResult.success({ rooms: [] as readonly BotGroupRoom[] })) as Atom.Atom<
    AsyncResult.AsyncResult<{ readonly rooms: readonly BotGroupRoom[] }, never>
  >,
  messagesByRoom: new Map<
    string,
    Atom.Atom<AsyncResult.AsyncResult<{ readonly messages: readonly BotGroupMessage[] }, never>>
  >(),
  context: Atom.make(
    AsyncResult.success<BotContextSources>({
      harnessSkills: [],
      projectSkills: [],
      globalSkills: [],
      projectMemories: [],
      globalMemories: [],
      botSkills: [],
      memoryScopes: [],
    }),
  ),
  commandHandlers: {} as Record<string, CommandHandler>,
};

vi.mock(import("../../state/environments"), async (original) => ({
  ...(await original()),
  usePrimaryEnvironmentId: () => environmentId,
  useEnvironmentProviders: () => mockState.providers,
}));

vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useProjects: () => [fixtureProject],
}));

vi.mock(import("../../state/use-atom-command"), () => ({
  useAtomCommand: ((command: { readonly label: string }) => (arg: unknown) =>
    mockState.commandHandlers[command.label]?.(arg) ??
    Promise.resolve({ _tag: "Failure", cause: new Error("Unhandled command") })) as never,
}));

vi.mock(import("../../state/swarm"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    botsListQuery: () => mockState.listBots,
    botContextSourcesQuery: () => mockState.context,
    botGroupListRoomsQuery: () => mockState.rooms,
    swarmListRunsQuery: () => {
      mockState.listRunsCalls += 1;
      return Atom.make(AsyncResult.initial());
    },
    swarmGetRunQuery: (arg: { readonly input: { readonly swarmRunId: SwarmRunId } }) => {
      mockState.getRunCalls.push(arg.input.swarmRunId);
      return Atom.make(AsyncResult.initial());
    },
    botGroupListMessagesQuery: (arg: { readonly input: { readonly roomId: BotGroupRoomId } }) => {
      let atom = mockState.messagesByRoom.get(arg.input.roomId);
      if (!atom) {
        const roomId = arg.input.roomId;
        atom = Atom.make((get) => {
          get(mockState.messagesVersion);
          return AsyncResult.success({ messages: mockState.messagesData.get(roomId) ?? [] });
        });
        mockState.messagesByRoom.set(roomId, atom);
      }
      return atom;
    },
    botsUpsertCommand: { ...actual.botsUpsertCommand, permissionAtom: () => canEdit },
    botGroupPostMessageCommand: {
      ...actual.botGroupPostMessageCommand,
      permissionAtom: () => canEdit,
    },
    botGroupCreateRoomCommand: {
      ...actual.botGroupCreateRoomCommand,
      permissionAtom: () => canEdit,
    },
    botGroupEscalateCommand: {
      ...actual.botGroupEscalateCommand,
      permissionAtom: () => canEdit,
    },
  };
});

const environmentId = EnvironmentId.make("fixture");
const fixtureProject: EnvironmentProject = {
  id: ProjectId.make("fixture-project"),
  environmentId,
  title: "Fixture Project",
  workspaceRoot: "/workspace/fixture",
  repositoryIdentity: null,
  defaultModelSelection: null,
  createdAt: "2026-12-05T00:00:00.000Z",
  updatedAt: "2026-12-05T00:00:00.000Z",
  scripts: [],
};
const firstProviderId = ProviderInstanceId.make("fixture-first");
const secondProviderId = ProviderInstanceId.make("fixture-second");
const offlineProviderId = ProviderInstanceId.make("fixture-offline");
const driver = ProviderDriverKind.make("codex");
const now = IsoDateTime.make("2026-12-05T00:00:00.000Z");
const provider = (
  instanceId: ProviderInstanceId,
  displayName: string,
  options: { readonly status?: "ready" | "error"; readonly models: readonly string[] },
): ServerProvider => ({
  instanceId,
  driver,
  displayName,
  enabled: true,
  installed: true,
  version: "1.2.3",
  status: options.status ?? "ready",
  auth: { status: "authenticated" },
  checkedAt: now,
  models: options.models.map((name) => ({ slug: name, name, capabilities: null, isCustom: false })),
  slashCommands: [],
  skills: [],
});
const bot = (
  name: string,
  groupName: string,
  options: {
    readonly status?: "active" | "disabled";
    readonly avatar?: BotAvatarStyle;
    readonly description?: string;
    readonly providerInstanceId?: ProviderInstanceId;
    readonly model?: string;
  } = {},
): BotDefinition => ({
  botId: BotId.make(name.toLowerCase()),
  name,
  groupName,
  role: "worker",
  status: options.status ?? "active",
  ...(options.avatar ? { avatar: options.avatar } : {}),
  description: options.description ?? "",
  instructions: "",
  instructionsVersion: 1,
  bindingVersion: 1,
  defaultBinding: {
    providerInstanceId: options.providerInstanceId ?? firstProviderId,
    driverKind: driver,
    model: options.model ?? "First model",
  },
  allowedProviderInstanceIds: [options.providerInstanceId ?? firstProviderId],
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

function setup(
  options: {
    readonly bots?: readonly BotDefinition[];
    readonly providers?: readonly ServerProvider[];
    readonly rooms?: readonly BotGroupRoom[];
    readonly messages?: Readonly<Record<string, readonly BotGroupMessage[]>>;
    readonly commandHandlers?: Record<string, CommandHandler>;
  } = {},
) {
  const registry = AtomRegistry.make();
  const bots = options.bots ?? [
    bot("Planner", "Planning", { avatar: { color: "orange", shape: "sphere" } }),
    bot("Writer", ""),
    bot("Sleeper", "", { status: "disabled", avatar: { color: "indigo", shape: "hexagon" } }),
  ];
  const providers = options.providers ?? [
    provider(firstProviderId, "First Harness", { models: ["First model"] }),
    provider(secondProviderId, "Second Harness", { models: ["Second model", "Another model"] }),
  ];
  mockState.providers = new Map([[environmentId, providers]]);
  mockState.botsData = bots;
  mockState.roomsData = options.rooms ?? [];
  mockState.messagesData = new Map(Object.entries(options.messages ?? {}));
  mockState.listRunsCalls = 0;
  mockState.getRunCalls = [];
  mockState.botsVersion = Atom.make(0);
  mockState.roomsVersion = Atom.make(0);
  mockState.messagesVersion = Atom.make(0);
  mockState.listBots = Atom.make((get) => {
    get(mockState.botsVersion);
    return AsyncResult.success({ bots: mockState.botsData });
  });
  mockState.rooms = Atom.make((get) => {
    get(mockState.roomsVersion);
    return AsyncResult.success({ rooms: mockState.roomsData });
  });
  mockState.messagesByRoom = new Map();
  for (const roomId of mockState.messagesData.keys()) {
    mockState.messagesByRoom.set(
      roomId,
      Atom.make((get) => {
        get(mockState.messagesVersion);
        return AsyncResult.success({ messages: mockState.messagesData.get(roomId) ?? [] });
      }),
    );
  }
  mockState.context = Atom.make(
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
  mockState.commandHandlers = options.commandHandlers ?? {};
  return { registry };
}

function createBotsTestApp(initialEntry: string, registry: AtomRegistry.AtomRegistry) {
  const root = createRootRoute();
  const shell = createRoute({
    getParentRoute: () => root,
    id: "_chat",
    component: () => (
      <RegistryContext.Provider value={registry}>
        <SidebarProvider style={{ "--sidebar-width-icon": "5rem" } as CSSProperties}>
          <Sidebar collapsible="icon">
            <BotRosterSidebar isElectron={false} />
            <SidebarRail />
          </Sidebar>
          <Outlet />
          <div className="fixed top-2 right-2 z-50">
            <SidebarTrigger aria-label="Toggle Bot sidebar" />
          </div>
        </SidebarProvider>
      </RegistryContext.Provider>
    ),
  });
  const botsRoute = createRoute({
    getParentRoute: () => shell,
    path: "bots",
    validateSearch: Route.options.validateSearch!,
    component: BotsPage,
  });
  const swarmRoute = createRoute({
    getParentRoute: () => shell,
    path: "swarm",
    component: () => <div data-testid="swarm-route">Swarm</div>,
  });
  const router = createRouter({
    routeTree: root.addChildren([shell.addChildren([botsRoute, swarmRoute])]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    disableGlobalCatchBoundary: true,
  });
  return { router, element: <RouterProvider router={router} /> };
}

it("switches grouped Bots and opens identity and context from the add button", async () => {
  await page.viewport(1440, 950);
  const { registry } = setup();
  const { element } = createBotsTestApp("/bots", registry);
  await using screen = await render(element, { router: false });
  const planner = screen.getByRole("region", { name: "Planning", exact: true }).getByRole("button");
  const writer = screen
    .getByRole("region", { name: "Ungrouped", exact: true })
    .getByRole("button", { name: /Writer/ });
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
  const { registry } = setup();
  const { element } = createBotsTestApp("/bots?create=true", registry);
  await using screen = await render(element, { router: false });

  const inspector = screen.getByRole("complementary", { name: "Bot inspector" });
  const main = screen.getByRole("main");
  await expect.element(main.getByRole("heading", { name: "Set up your Bot" })).toBeVisible();

  const heroAvatar = () => screen.container.querySelector("[data-bot-stage] [data-bot-avatar]");
  await vi.waitFor(() => {
    expect(heroAvatar()).toHaveAttribute("data-bot-detail", "hero");
    expect(heroAvatar()).toHaveAttribute("data-bot-color", MINIMALIST_BOT_AVATAR_PRESETS[0].color);
    expect(heroAvatar()).toHaveAttribute("data-bot-shape", MINIMALIST_BOT_AVATAR_PRESETS[0].shape);
    expect(heroAvatar()).toHaveAttribute("data-bot-state", "idle");
  });

  await inspector.getByRole("textbox", { name: "Name", exact: true }).fill("Neon Helper");
  await vi.waitFor(() => {
    expect(screen.container.querySelector("[data-bot-stage] h2")?.textContent).toBe("Neon Helper");
  });

  await inspector.getByRole("button", { name: "Change Bot avatar" }).click();
  const presetNames = [
    "Preset: Orange Sphere",
    "Preset: Blue Triangle",
    "Preset: Coral Oval",
    "Preset: Emerald Cube",
    "Preset: Violet Capsule",
    "Preset: Cyan Drop",
    "Preset: Gold Diamond",
  ];
  for (const label of presetNames) {
    await expect.element(page.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
  await expect
    .element(page.getByRole("button", { name: "Preset: Orange Sphere", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  for (const label of [
    "Sphere",
    "Triangle",
    "Oval",
    "Cube",
    "Capsule",
    "Drop",
    "Diamond",
    "Hexagon",
  ]) {
    await expect.element(page.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
  for (const label of [
    "Orange",
    "Blue",
    "Coral",
    "Emerald",
    "Violet",
    "Cyan",
    "Gold",
    "Slate",
    "Indigo",
    "Teal",
    "Amber",
    "Rose",
    "Plum",
  ]) {
    await expect.element(page.getByRole("button", { name: label, exact: true })).toBeVisible();
  }

  await page.getByRole("button", { name: "Preset: Violet Capsule", exact: true }).click();
  await vi.waitFor(() => {
    expect(heroAvatar()).toHaveAttribute("data-bot-color", "violet");
    expect(heroAvatar()).toHaveAttribute("data-bot-shape", "capsule");
  });
  await expect
    .element(page.getByRole("button", { name: "Preset: Violet Capsule", exact: true }))
    .toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Teal", exact: true }).click();
  await page.getByRole("button", { name: "Hexagon", exact: true }).click();
  await vi.waitFor(() => {
    expect(heroAvatar()).toHaveAttribute("data-bot-color", "teal");
    expect(heroAvatar()).toHaveAttribute("data-bot-shape", "hexagon");
  });
  await page.getByRole("button", { name: "Capsule", exact: true }).click();
  await vi.waitFor(() => {
    expect(heroAvatar()).toHaveAttribute("data-bot-color", "teal");
    expect(heroAvatar()).toHaveAttribute("data-bot-shape", "capsule");
  });
  await expect
    .element(page.getByRole("button", { name: "Preset: Violet Capsule", exact: true }))
    .toHaveAttribute("aria-pressed", "false");

  const stageStates = [
    ["Idle", "idle"],
    ["Bounce", "bounce"],
    ["Listen", "listen"],
    ["Thinking", "thinking"],
    ["Talk", "talk"],
    ["Happy", "happy"],
    ["Dash", "dash"],
    ["Error", "error"],
  ] as const;
  for (const [label, expectedState] of stageStates) {
    await main.getByRole("button", { name: label, exact: true }).click();
    await vi.waitFor(() => {
      expect(heroAvatar()).toHaveAttribute("data-bot-state", expectedState);
    });
  }

  await main.getByRole("button", { name: "Interact with Bot avatar" }).click();
  await vi.waitFor(() => {
    expect(heroAvatar()).toHaveAttribute("data-bot-state", "bounce");
  });
  await main.getByRole("button", { name: "Interact with Bot avatar" }).click();
  await vi.waitFor(() => {
    expect(heroAvatar()).toHaveAttribute("data-bot-state", "happy");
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

it("drives live composer listen state and disabled error state across chat, header, and roster", async () => {
  await page.viewport(1440, 950);
  const { registry } = setup();
  const { element } = createBotsTestApp("/bots", registry);
  await using screen = await render(element, { router: false });

  const main = screen.getByRole("main");
  const mascotAvatar = () =>
    main.element().querySelector('[data-bot-avatar][data-bot-detail="hero"]');
  const headerAvatar = () => main.element().querySelector("header [data-bot-avatar]");
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-detail", "hero");
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "idle");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "idle");
  });

  const composer = main.getByRole("textbox", { name: "Message" });
  await composer.click();
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "listen");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "listen");
  });

  await composer.fill("Check build logs");
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "listen");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "listen");
  });

  await main.getByRole("button", { name: "Interact with Bot avatar" }).click();
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "bounce");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "bounce");
  });
  await main.getByRole("button", { name: "Interact with Bot avatar" }).click();
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "happy");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "happy");
  });

  const sleeperRow = screen.getByRole("button", { name: /Sleeper/ });
  const sleeperRowAvatar = sleeperRow.element().querySelector("[data-bot-avatar]");
  expect(sleeperRowAvatar).toHaveAttribute("data-bot-detail", "hero");
  expect(sleeperRowAvatar).toHaveAttribute("data-bot-state", "error");
  expect(sleeperRowAvatar).toHaveClass("size-12");
  expect(sleeperRowAvatar?.getBoundingClientRect().width).toBe(48);

  // Sidebar avatar mirrors Direct Chat live state (listen -> bounce -> happy) and resets when switching Bots.
  const plannerRowAvatar = () =>
    screen
      .getByRole("button", { name: /Planner/ })
      .element()
      .querySelector("[data-bot-avatar]");
  expect(plannerRowAvatar()).toHaveAttribute("data-bot-detail", "hero");
  expect(plannerRowAvatar()).toHaveAttribute("data-bot-state", "happy");
  expect(plannerRowAvatar()).toHaveClass("size-12");
  expect(plannerRowAvatar()?.getBoundingClientRect().width).toBe(48);

  await sleeperRow.click();
  await vi.waitFor(() => {
    expect(plannerRowAvatar()).toHaveAttribute("data-bot-state", "idle");
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "error");
    expect(headerAvatar()).toHaveAttribute("data-bot-detail", "compact");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "error");
  });
});

it("celebrates save/create with happy, mirrors live state on header, and keeps provider health on saved binding", async () => {
  await page.viewport(1440, 950);
  const offlineBot = bot("OfflineBot", "", {
    providerInstanceId: offlineProviderId,
    model: "Offline model",
  });
  let currentBots = [
    bot("Planner", "Planning", { avatar: { color: "orange", shape: "sphere" } }),
    offlineBot,
  ];
  const { registry } = setup({
    bots: currentBots,
    providers: [
      provider(firstProviderId, "First Harness", { models: ["First model"] }),
      provider(offlineProviderId, "Offline Harness", {
        status: "error",
        models: ["Offline model"],
      }),
    ],
    commandHandlers: {
      "environment-data:bots:upsert": async (arg) => {
        const call = arg as {
          readonly input: {
            readonly botId?: BotId;
            readonly name: string;
            readonly groupName?: string;
            readonly role: BotDefinition["role"];
            readonly avatar?: BotAvatarStyle;
            readonly defaultBinding: BotDefinition["defaultBinding"];
          };
        };
        const saved: BotDefinition = {
          ...(currentBots.find((entry) => entry.botId === call.input.botId) ??
            bot(call.input.name, call.input.groupName ?? "")),
          botId: call.input.botId ?? BotId.make("created-bot"),
          name: call.input.name,
          groupName: call.input.groupName ?? "",
          role: call.input.role,
          ...(call.input.avatar ? { avatar: call.input.avatar } : {}),
          defaultBinding: call.input.defaultBinding,
        };
        currentBots = currentBots.some((entry) => entry.botId === saved.botId)
          ? currentBots.map((entry) => (entry.botId === saved.botId ? saved : entry))
          : [...currentBots, saved];
        mockState.botsData = currentBots;
        registry.set(mockState.botsVersion, registry.get(mockState.botsVersion) + 1);
        return { _tag: "Success", value: saved };
      },
    },
  });
  const { element } = createBotsTestApp("/bots?create=true", registry);
  await using screen = await render(element, { router: false });
  using _restoreTimers = fakeTimers({ shouldAdvanceTime: true });

  const inspector = screen.getByRole("complementary", { name: "Bot inspector" });
  const main = screen.getByRole("main");
  const mascotAvatar = () =>
    main.element().querySelector('[data-bot-avatar][data-bot-detail="hero"]');
  const headerAvatar = () => main.element().querySelector("header [data-bot-avatar]");

  await inspector.getByRole("textbox", { name: "Name", exact: true }).fill("Created Bot");
  await inspector.getByRole("button", { name: "Create Bot", exact: true }).click();

  await vi.waitFor(() => {
    expect(screen.getByRole("heading", { name: "Created Bot", level: 1 }).element()).toBeVisible();
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "happy");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "happy");
  });

  await vi.advanceTimersByTimeAsync(1_250);
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "idle");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "idle");
  });

  await main.getByRole("textbox", { name: "Message" }).click();
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "listen");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "listen");
  });

  await inspector.getByRole("button", { name: "Save changes", exact: true }).click();
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "happy");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "happy");
  });

  await vi.advanceTimersByTimeAsync(1_250);
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "idle");
  });

  // Saved offline binding keeps error state even when an unsaved draft picks a healthy Harness.
  await screen.getByRole("button", { name: /OfflineBot/ }).click();
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "error");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "error");
  });

  await inspector.getByRole("combobox", { name: "Harness", exact: true }).click();
  await page.getByRole("option", { name: /First Harness/ }).click();
  await expect.element(main.getByText(/First Harness · First model/).first()).toBeVisible();
  expect(mascotAvatar()).toHaveAttribute("data-bot-state", "error");
  expect(headerAvatar()).toHaveAttribute("data-bot-state", "error");

  // Saving the healthy binding resolves the error state and celebrates happy, including in the sidebar roster.
  const offlineRowAvatar = () =>
    screen
      .getByRole("button", { name: /OfflineBot/ })
      .element()
      .querySelector("[data-bot-avatar]");
  expect(offlineRowAvatar()).toHaveAttribute("data-bot-state", "error");
  await inspector.getByRole("button", { name: "Save changes", exact: true }).click();
  await vi.waitFor(() => {
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "happy");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "happy");
    expect(offlineRowAvatar()).toHaveAttribute("data-bot-state", "happy");
  });
});

it("scopes async send/escalation to the initiating room and isolates group talk targeting and expiry", async () => {
  await page.viewport(1440, 950);
  const planner = bot("Planner", "Planning", { avatar: { color: "orange", shape: "sphere" } });
  const writer = bot("Writer", "");
  const roomOneId = BotGroupRoomId.make("room-one");
  const roomTwoId = BotGroupRoomId.make("room-two");
  const roomOne: BotGroupRoom = {
    roomId: roomOneId,
    projectId: fixtureProject.id,
    name: "Room One",
    memberBotIds: [planner.botId, writer.botId],
    maxWakesPerTurn: 3,
    createdAt: now,
    updatedAt: now,
  };
  const roomTwo: BotGroupRoom = {
    roomId: roomTwoId,
    projectId: fixtureProject.id,
    name: "Room Two",
    memberBotIds: [planner.botId, writer.botId],
    maxWakesPerTurn: 3,
    createdAt: now,
    updatedAt: now,
  };
  const roomOneUserMessage: BotGroupMessage = {
    messageId: BotGroupMessageId.make("msg-user-1"),
    roomId: roomOneId,
    senderType: "user",
    senderId: "user",
    recipientBotIds: [planner.botId],
    content: "@Planner initial task",
    wakeDepth: 0,
    escalatedSwarmRunId: null,
    escalationAuthorizedBy: null,
    createdAt: now,
  };
  let pendingPostResolve: ((result: CommandResult) => void) | null = null;
  let pendingEscalateResolve: ((result: CommandResult) => void) | null = null;
  let deferPost = false;
  let messageSeq = 0;

  const { registry } = setup({
    bots: [planner, writer],
    rooms: [roomOne, roomTwo],
    messages: {
      [roomOneId]: [roomOneUserMessage],
      [roomTwoId]: [],
    },
    commandHandlers: {
      "environment-data:bot-group:postMessage": async (arg) => {
        const call = arg as {
          readonly input: {
            readonly roomId: BotGroupRoomId;
            readonly recipientBotIds?: readonly BotId[];
            readonly content: string;
          };
        };
        if (deferPost) {
          return await new Promise<CommandResult>((resolve) => {
            pendingPostResolve = resolve;
          });
        }
        messageSeq += 1;
        const posted: BotGroupMessage = {
          messageId: BotGroupMessageId.make(`msg-${messageSeq}`),
          roomId: call.input.roomId,
          senderType: "user",
          senderId: "user",
          recipientBotIds: call.input.recipientBotIds ?? [],
          content: call.input.content,
          wakeDepth: 0,
          escalatedSwarmRunId: null,
          escalationAuthorizedBy: null,
          createdAt: now,
        };
        return { _tag: "Success", value: posted };
      },
      "environment-data:bot-group:escalateToSwarm": async () =>
        await new Promise<CommandResult>((resolve) => {
          pendingEscalateResolve = resolve;
        }),
    },
  });
  const { element, router } = createBotsTestApp("/bots?group=true", registry);
  await using screen = await render(element, { router: false });
  using _restoreTimers = fakeTimers({ shouldAdvanceTime: true });

  const main = screen.getByRole("main");
  const chipAvatar = (name: string) => {
    const chips = [...main.element().querySelectorAll("[data-group-bot-states] > span")];
    const chip = chips.find((el) => el.textContent?.includes(name));
    return chip?.querySelector("[data-bot-avatar]") ?? null;
  };

  const composer = main.getByRole("textbox", { name: "Message" });
  await composer.click();
  await composer.fill("@Planner check status");
  await vi.waitFor(() => {
    expect(chipAvatar("Planner")).toHaveAttribute("data-bot-state", "listen");
    expect(chipAvatar("Writer")).toHaveAttribute("data-bot-state", "idle");
  });

  await userEvent.type(composer, "{Enter}");
  await vi.waitFor(() => {
    expect(composer.element()).toHaveValue("");
    expect(chipAvatar("Planner")).toHaveAttribute("data-bot-state", "talk");
    expect(chipAvatar("Writer")).toHaveAttribute("data-bot-state", "listen");
  });

  await vi.advanceTimersByTimeAsync(1_250);
  await vi.waitFor(() => {
    expect(chipAvatar("Planner")).toHaveAttribute("data-bot-state", "listen");
    expect(chipAvatar("Writer")).toHaveAttribute("data-bot-state", "listen");
  });

  // Blur composer so Planner returns to idle, then incoming Bot reply triggers talk only for Writer.
  (composer.element() as HTMLElement).blur();
  await vi.waitFor(() => {
    expect(chipAvatar("Planner")).toHaveAttribute("data-bot-state", "idle");
  });

  const writerReply: BotGroupMessage = {
    messageId: BotGroupMessageId.make("msg-bot-writer"),
    roomId: roomOneId,
    senderType: "bot",
    senderId: writer.botId,
    recipientBotIds: [],
    content: "Status is green",
    wakeDepth: 1,
    escalatedSwarmRunId: null,
    escalationAuthorizedBy: null,
    createdAt: now,
  };
  mockState.messagesData.set(roomOneId, [roomOneUserMessage, writerReply]);
  registry.set(mockState.messagesVersion, registry.get(mockState.messagesVersion) + 1);
  await vi.waitFor(() => {
    expect(chipAvatar("Writer")).toHaveAttribute("data-bot-state", "talk");
    expect(chipAvatar("Planner")).toHaveAttribute("data-bot-state", "idle");
  });

  await vi.advanceTimersByTimeAsync(1_250);
  await vi.waitFor(() => {
    expect(chipAvatar("Writer")).toHaveAttribute("data-bot-state", "idle");
  });

  // Delayed send and escalation in Room One must not affect Room Two after switching rooms.
  deferPost = true;
  await composer.fill("@Planner pending send");
  await main.getByRole("button", { name: "Send", exact: true }).click();
  await main.getByRole("button", { name: "Authorize & Escalate to Swarm" }).click();

  await main.getByRole("combobox", { name: "Group Rooms", exact: true }).click();
  await page.getByRole("option", { name: "Room Two", exact: true }).click();
  await vi.waitFor(() => {
    expect(composer.element()).toHaveValue("");
  });
  await composer.fill("Draft in room two");

  pendingPostResolve!({
    _tag: "Success",
    value: {
      ...roomOneUserMessage,
      messageId: BotGroupMessageId.make("msg-user-2"),
      content: "@Planner pending send",
    },
  });
  pendingEscalateResolve!({
    _tag: "Success",
    value: { swarmRunId: SwarmRunId.make("run-stale") },
  });

  await vi.advanceTimersByTimeAsync(50);
  expect(composer.element()).toHaveValue("Draft in room two");
  expect(chipAvatar("Planner")).toHaveAttribute("data-bot-state", "listen");
  expect(chipAvatar("Writer")).toHaveAttribute("data-bot-state", "listen");
  expect(router.state.location.pathname).toBe("/bots");
});

it("still posts the original direct message when switching Bots while createRoom is pending", async () => {
  await page.viewport(1440, 950);
  const planner = bot("Planner", "Planning", { avatar: { color: "orange", shape: "sphere" } });
  const writer = bot("Writer", "", { avatar: { color: "violet", shape: "capsule" } });
  const createdDirectRoomId = BotGroupRoomId.make("direct-planner-room");
  let pendingCreateRoomResolve: ((result: CommandResult) => void) | null = null;
  const postedCalls: Array<{
    readonly roomId: BotGroupRoomId;
    readonly recipientBotIds?: readonly BotId[];
    readonly content: string;
  }> = [];

  const { registry } = setup({
    bots: [planner, writer],
    rooms: [],
    commandHandlers: {
      "environment-data:bot-group:createRoom": async () =>
        await new Promise<CommandResult>((resolve) => {
          pendingCreateRoomResolve = resolve;
        }),
      "environment-data:bot-group:postMessage": async (arg) => {
        const call = arg as {
          readonly input: {
            readonly roomId: BotGroupRoomId;
            readonly recipientBotIds?: readonly BotId[];
            readonly content: string;
          };
        };
        postedCalls.push(call.input);
        return {
          _tag: "Success",
          value: {
            messageId: BotGroupMessageId.make("msg-direct-1"),
            roomId: call.input.roomId,
            senderType: "user",
            senderId: "user",
            recipientBotIds: call.input.recipientBotIds ?? [],
            content: call.input.content,
            wakeDepth: 0,
            escalatedSwarmRunId: null,
            escalationAuthorizedBy: null,
            createdAt: now,
          } satisfies BotGroupMessage,
        };
      },
    },
  });
  const { element } = createBotsTestApp("/bots", registry);
  await using screen = await render(element, { router: false });

  const main = screen.getByRole("main");
  const composer = main.getByRole("textbox", { name: "Message" });
  await composer.fill("First direct task");
  await main.getByRole("button", { name: "Send", exact: true }).click();
  await vi.waitFor(() => {
    expect(pendingCreateRoomResolve).not.toBeNull();
  });

  await screen.getByRole("button", { name: /Writer/ }).click();
  await vi.waitFor(() => {
    expect(composer.element()).toHaveValue("");
  });
  await composer.fill("Writer draft");

  const createdRoom: BotGroupRoom = {
    roomId: createdDirectRoomId,
    projectId: fixtureProject.id,
    name: planner.name,
    memberBotIds: [planner.botId],
    directBotId: planner.botId,
    maxWakesPerTurn: 3,
    createdAt: now,
    updatedAt: now,
  };
  pendingCreateRoomResolve!({ _tag: "Success", value: createdRoom });

  await vi.waitFor(() => {
    expect(postedCalls).toEqual([
      expect.objectContaining({
        roomId: createdDirectRoomId,
        recipientBotIds: [planner.botId],
        content: "First direct task",
      }),
    ]);
  });

  expect(composer.element()).toHaveValue("Writer draft");
  const headerAvatar = main.element().querySelector("header [data-bot-avatar]");
  expect(headerAvatar).toHaveAttribute("data-bot-state", "listen");
});

it("keeps large live-state Bot avatars visible, keyboard-navigable, and tooltipped in the collapsed icon rail with zero Swarm RPCs", async () => {
  await page.viewport(1440, 950);
  const planner = bot("Planner", "Planning", {
    avatar: { color: "orange", shape: "sphere" },
    description: "Plans sprints and reviews PRs",
  });
  const writer = bot("Writer", "", { avatar: { color: "violet", shape: "capsule" } });
  const offlineBot = bot("OfflineBot", "", {
    providerInstanceId: offlineProviderId,
    model: "Offline model",
  });
  const { registry } = setup({
    bots: [planner, writer, offlineBot],
    providers: [
      provider(firstProviderId, "First Harness", { models: ["First model"] }),
      provider(offlineProviderId, "Offline Harness", {
        status: "error",
        models: ["Offline model"],
      }),
    ],
  });
  const { element } = createBotsTestApp("/bots", registry);
  await using screen = await render(element, { router: false });
  using _restoreTimers = fakeTimers({ shouldAdvanceTime: true });

  // Zero swarm.listRuns or swarm.getRun RPCs are fired from /bots.
  expect(mockState.listRunsCalls).toBe(0);
  expect(mockState.getRunCalls).toHaveLength(0);

  const plannerButton = () => screen.getByRole("button", { name: "Planner", exact: true });
  const writerButton = () => screen.getByRole("button", { name: "Writer", exact: true });
  const offlineButton = () => screen.getByRole("button", { name: "OfflineBot", exact: true });
  await vi.waitFor(() => {
    expect(offlineButton().element().querySelector("[data-bot-avatar]")).toHaveAttribute(
      "data-bot-state",
      "error",
    );
  });

  // Collapse the sidebar into icon-rail mode: sidebar stays non-inert at 80px and avatars remain visible & clickable.
  await screen.getByRole("button", { name: "Toggle Bot sidebar" }).click();
  const sidebar = screen.container.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
  const container = sidebar.querySelector<HTMLElement>('[data-slot="sidebar-container"]')!;
  await vi.waitFor(() => {
    expect(sidebar.dataset.state).toBe("collapsed");
    expect(sidebar.inert).toBe(false);
    expect(container.getBoundingClientRect().width).toBe(80);
  });

  await expect.element(plannerButton()).toBeVisible();
  await expect.element(writerButton()).toBeVisible();
  await expect.element(plannerButton()).toHaveAttribute("aria-current", "true");

  // Hovering an idle Bot with a non-empty description shows name, Harness · model, and Idle status.
  const tooltipPopup = () => document.querySelector<HTMLElement>('[data-slot="tooltip-popup"]');
  await userEvent.hover(plannerButton().element());
  await vi.advanceTimersByTimeAsync(650);
  await vi.waitFor(() => {
    const popup = tooltipPopup();
    expect(popup).not.toBeNull();
    expect(popup?.textContent).toContain("Planner");
    expect(popup?.textContent).toContain("First Harness · First model");
    expect(popup?.textContent).toContain("Idle");
  });
  await userEvent.unhover(plannerButton().element());
  await vi.advanceTimersByTimeAsync(200);

  // Composer focus drives Planner's sidebar avatar to listen and updates the collapsed tooltip live.
  await screen.getByRole("main").getByRole("textbox", { name: "Message" }).click();
  await vi.waitFor(() => {
    expect(plannerButton().element().querySelector("[data-bot-avatar]")).toHaveAttribute(
      "data-bot-state",
      "listen",
    );
  });
  await userEvent.hover(plannerButton().element());
  await vi.advanceTimersByTimeAsync(650);
  await vi.waitFor(() => {
    const popup = tooltipPopup();
    expect(popup).not.toBeNull();
    expect(popup?.textContent).toContain("Planner");
    expect(popup?.textContent).toContain("First Harness · First model");
    expect(popup?.textContent).toContain("Listen");
  });

  // ArrowDown and ArrowUp move focus cleanly across collapsed icon-rail Bot rows.
  (plannerButton().element() as HTMLElement).focus();
  expect(document.activeElement).toBe(plannerButton().element());
  await userEvent.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(writerButton().element());
  await userEvent.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(offlineButton().element());
  await userEvent.keyboard("{ArrowUp}");
  expect(document.activeElement).toBe(writerButton().element());

  await writerButton().click();
  await expect.element(writerButton()).toHaveAttribute("aria-current", "true");
  expect(mockState.listRunsCalls).toBe(0);
  expect(mockState.getRunCalls).toHaveLength(0);
});

it("marks Bots with missing bindings as error when the environment loads an empty provider list", async () => {
  await page.viewport(1440, 950);
  const planner = bot("Planner", "Planning", { avatar: { color: "orange", shape: "sphere" } });
  const { registry } = setup({
    bots: [planner],
    providers: [],
  });
  const { element } = createBotsTestApp("/bots", registry);
  await using screen = await render(element, { router: false });

  const main = screen.getByRole("main");
  const plannerAvatar = () =>
    screen
      .getByRole("button", { name: /Planner/ })
      .element()
      .querySelector("[data-bot-avatar]");
  const mascotAvatar = () =>
    main.element().querySelector('[data-bot-avatar][data-bot-detail="hero"]');
  const headerAvatar = () => main.element().querySelector("header [data-bot-avatar]");

  await vi.waitFor(() => {
    expect(plannerAvatar()).toHaveAttribute("data-bot-state", "error");
    expect(mascotAvatar()).toHaveAttribute("data-bot-state", "error");
    expect(headerAvatar()).toHaveAttribute("data-bot-state", "error");
  });
});

it("does not remount or replay an offline/disabled group member's error avatar when another member reacts", async () => {
  await page.viewport(1440, 950);
  const planner = bot("Planner", "Planning", { avatar: { color: "orange", shape: "sphere" } });
  const sleeper = bot("Sleeper", "", {
    status: "disabled",
    avatar: { color: "indigo", shape: "hexagon" },
  });
  const roomOneId = BotGroupRoomId.make("room-error-isolation");
  const roomOne: BotGroupRoom = {
    roomId: roomOneId,
    projectId: fixtureProject.id,
    name: "Error Isolation Room",
    memberBotIds: [planner.botId, sleeper.botId],
    maxWakesPerTurn: 3,
    createdAt: now,
    updatedAt: now,
  };
  let messageSeq = 0;

  const { registry } = setup({
    bots: [planner, sleeper],
    rooms: [roomOne],
    messages: { [roomOneId]: [] },
    commandHandlers: {
      "environment-data:bot-group:postMessage": async (arg) => {
        const call = arg as {
          readonly input: {
            readonly roomId: BotGroupRoomId;
            readonly recipientBotIds?: readonly BotId[];
            readonly content: string;
          };
        };
        messageSeq += 1;
        return {
          _tag: "Success",
          value: {
            messageId: BotGroupMessageId.make(`msg-isolation-${messageSeq}`),
            roomId: call.input.roomId,
            senderType: "user",
            senderId: "user",
            recipientBotIds: call.input.recipientBotIds ?? [],
            content: call.input.content,
            wakeDepth: 0,
            escalatedSwarmRunId: null,
            escalationAuthorizedBy: null,
            createdAt: now,
          } satisfies BotGroupMessage,
        };
      },
    },
  });
  const { element } = createBotsTestApp("/bots?group=true", registry);
  await using screen = await render(element, { router: false });

  const plannerSidebarAvatar = () =>
    screen
      .getByRole("button", { name: /Planner/ })
      .element()
      .querySelector("[data-bot-avatar]");
  const sleeperSidebarAvatar = () =>
    screen
      .getByRole("button", { name: /Sleeper/ })
      .element()
      .querySelector("[data-bot-avatar]");

  await vi.waitFor(() => {
    expect(sleeperSidebarAvatar()).toHaveAttribute("data-bot-state", "error");
    expect(plannerSidebarAvatar()).toHaveAttribute("data-bot-state", "idle");
  });
  const initialSleeperAvatarNode = sleeperSidebarAvatar();
  expect(initialSleeperAvatarNode).not.toBeNull();

  const main = screen.getByRole("main");
  const composer = main.getByRole("textbox", { name: "Message" });
  await composer.click();
  await composer.fill("@Planner check status");
  await userEvent.type(composer, "{Enter}");

  await vi.waitFor(() => {
    expect(plannerSidebarAvatar()).toHaveAttribute("data-bot-state", "talk");
  });
  expect(sleeperSidebarAvatar()).toHaveAttribute("data-bot-state", "error");
  expect(sleeperSidebarAvatar()).toBe(initialSleeperAvatarNode);
});
