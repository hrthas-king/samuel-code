import { PrimaryConnectionTarget } from "@samuel/client-runtime/connection";
import { EnvironmentId, ProjectId, ServerConfig } from "@samuel/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@samuel/contracts/settings";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import "../../index.css";
import {
  __setClientSettingsForTests,
  ensureClientSettingsHydrated,
  getClientSettings,
  persistClientSettingsPatch,
} from "../../hooks/useSettings";
import { buildSidebarProjectSnapshots } from "../../sidebarProjectGrouping";
import type { EnvironmentPresentation } from "../../state/environments";
import type { Project } from "../../types";

const environmentId = EnvironmentId.make("threads-settings");
const config = Schema.decodeSync(ServerConfig)({
  environment: {
    environmentId,
    label: "Desk",
    platform: { os: "linux", arch: "x64" },
    serverVersion: "1.0.0",
    orchestrationProtocolVersion: 2,
    capabilities: {},
  },
  auth: {
    policy: "loopback-browser",
    bootstrapMethods: ["one-time-token"],
    sessionMethods: ["browser-session-cookie"],
    sessionCookieName: "samuel_session",
  },
  cwd: "/workspace/threads",
  keybindingsConfigPath: "/workspace/keybindings.json",
  keybindings: [],
  issues: [],
  providers: [],
  availableEditors: [],
  observability: {
    logsDirectoryPath: "/workspace/logs",
    localTracingEnabled: false,
    otlpTracesEnabled: false,
    otlpMetricsEnabled: false,
  },
  settings: {},
});
const environments: EnvironmentPresentation[] = [
  {
    environmentId,
    label: "Desk",
    displayUrl: "http://localhost:12345",
    relayManaged: false,
    entry: {
      target: new PrimaryConnectionTarget({
        environmentId,
        label: "Desk",
        httpBaseUrl: "http://localhost:12345",
        wsBaseUrl: "ws://localhost:12345/ws",
      }),
      profile: Option.none(),
      enabled: true,
    },
    connection: { phase: "connected", error: null, traceId: null },
    refusedRouteIds: [],
    serverConfig: config,
  },
];
const projects: Project[] = [
  {
    id: ProjectId.make("threads-project"),
    environmentId,
    title: "Threads project",
    workspaceRoot: "/workspace/threads",
    repositoryIdentity: null,
    defaultModelSelection: null,
    scripts: [],
    createdAt: "2026-11-14T00:00:00.000Z",
    updatedAt: "2026-11-14T00:00:00.000Z",
  },
];

vi.mock(import("../../state/environments"), async (original) => ({
  ...(await original()),
  useEnvironments: () => ({
    isReady: true,
    networkStatus: "online" as const,
    environments,
    presentationById: new Map(),
  }),
  usePrimaryEnvironmentId: () => environmentId,
  usePrimaryEnvironment: () => environments[0]!,
  readEnvironment: () => environments[0]!,
}));
vi.mock(import("../../state/session"), async (original) => ({
  ...(await original()),
  useEnvironmentScope: () => true,
  useEnvironmentsWithScope: () => new Set([environmentId]),
}));
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useProjects: () => projects,
  useServerConfigs: () => new Map([[environmentId, config]]),
}));

import { ThreadsSettingsPanel } from "./SettingsPanels";
import { SettingsScopeProvider } from "./SettingsScopeContext";

const [group] = buildSidebarProjectSnapshots({
  projects,
  settings: DEFAULT_CLIENT_SETTINGS,
  primaryEnvironmentId: environmentId,
  resolveEnvironmentLabel: () => "Desk",
});

it("toggles workspace grouping and two-line folder rows in Threads settings", async () => {
  using stack = new DisposableStack();
  const previousSettings = getClientSettings();
  stack.defer(() => __setClientSettingsForTests(previousSettings));
  await ensureClientSettingsHydrated();
  await persistClientSettingsPatch(
    { boringSidebarEnabled: true, boringSidebarMultilineRows: false },
    async () => {},
  );

  await using screen = await render(
    <SettingsScopeProvider search={{}} onChange={() => {}}>
      <ThreadsSettingsPanel />
    </SettingsScopeProvider>,
    { router: "/settings/threads" },
  );

  const workspaceToggle = screen.getByRole("switch", { name: "Group threads by workspace" });
  const multilineToggle = screen.getByRole("switch", { name: "Two-line folder rows" });
  await expect.element(workspaceToggle).toHaveAttribute("aria-checked", "true");
  await expect.element(multilineToggle).toHaveAttribute("aria-checked", "false");

  await userEvent.click(multilineToggle);
  await expect.element(multilineToggle).toHaveAttribute("aria-checked", "true");
  expect(getClientSettings().boringSidebarMultilineRows).toBe(true);

  await userEvent.click(workspaceToggle);
  await expect.element(workspaceToggle).toHaveAttribute("aria-checked", "false");
  await expect
    .element(screen.getByRole("switch", { name: "Two-line folder rows" }))
    .not.toBeInTheDocument();
  expect(getClientSettings().boringSidebarEnabled).toBe(false);

  await userEvent.click(workspaceToggle);
  await expect.element(workspaceToggle).toHaveAttribute("aria-checked", "true");
  await expect.element(screen.getByRole("switch", { name: "Two-line folder rows" })).toBeVisible();
  expect(getClientSettings().boringSidebarEnabled).toBe(true);
});

it("shows workspace sidebar device preferences read-only while a project is selected", async () => {
  using stack = new DisposableStack();
  const previousSettings = getClientSettings();
  stack.defer(() => __setClientSettingsForTests(previousSettings));
  await ensureClientSettingsHydrated();
  await persistClientSettingsPatch(
    { boringSidebarEnabled: true, boringSidebarMultilineRows: false },
    async () => {},
  );

  await using screen = await render(
    <SettingsScopeProvider search={{ project: group!.projectKey }} onChange={() => {}}>
      <ThreadsSettingsPanel />
    </SettingsScopeProvider>,
    { router: "/settings/threads" },
  );

  for (const name of ["Group threads by workspace", "Two-line folder rows"]) {
    expect(screen.getByRole("switch", { name }).element().closest("[inert]")).not.toBeNull();
  }
});
