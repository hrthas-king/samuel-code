import {
  type BotDefinition,
  type BotGroupRoomId,
  type BotId,
  type BotMemoryScope,
  type BotRole,
  ProviderDriverKind,
  ProviderInstanceId,
} from "@samuel/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, Var, useGT } from "gt-react";
import {
  BotIcon,
  BrainIcon,
  MessageSquareIcon,
  NetworkIcon,
  PlusIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
} from "lucide-react";
import { useState } from "react";

import { useProjects } from "../../state/entities";
import {
  useEnvironmentProviders,
  useEnvironments,
  usePrimaryEnvironmentId,
} from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import {
  botGroupCreateRoomCommand,
  botGroupEscalateCommand,
  botGroupListMessagesQuery,
  botGroupListRoomsQuery,
  botGroupPostMessageCommand,
  botMemoryListQuery,
  botMemoryUpsertCommand,
  botSkillListQuery,
  botSkillUpsertCommand,
  botsListQuery,
  botsSetStatusCommand,
  botsUpsertCommand,
} from "../../state/swarm";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { SidebarInset } from "../ui/sidebar";
import { Textarea } from "../ui/textarea";
import { WorkspacePageHeader } from "../WorkspacePageHeader";

type BotsTab = "bots" | "memory" | "group";

const BOT_ROLES: ReadonlyArray<BotRole> = [
  "coordinator",
  "worker",
  "reviewer",
  "researcher",
  "specialist",
];

const MEMORY_SCOPES: ReadonlyArray<BotMemoryScope> = [
  "bot_private",
  "project_shared",
  "user_global",
];

export function BotsPage() {
  const gt = useGT();
  const roleLabel = (role: BotRole) => {
    switch (role) {
      case "coordinator":
        return gt`Coordinator`;
      case "worker":
        return gt`Worker`;
      case "reviewer":
        return gt`Reviewer`;
      case "researcher":
        return gt`Researcher`;
      case "specialist":
        return gt`Specialist`;
    }
  };
  const scopeLabel = (scope: BotMemoryScope) => {
    switch (scope) {
      case "bot_private":
        return gt`Bot private`;
      case "project_shared":
        return gt`Project shared`;
      case "user_global":
        return gt`User global`;
    }
  };
  const botStatusLabel = (status: BotDefinition["status"]) =>
    status === "active" ? gt`Active` : gt`Disabled`;
  const navigate = useNavigate();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const providersByEnvironment = useEnvironmentProviders();
  const environmentId = primaryEnvironmentId ?? environments[0]?.environmentId ?? null;
  const providers = environmentId !== null ? (providersByEnvironment.get(environmentId) ?? []) : [];
  const projects = useProjects().filter((project) => project.environmentId === environmentId);

  const [activeTab, setActiveTab] = useState<BotsTab>("bots");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Bot form state
  const [editingBotId, setEditingBotId] = useState<BotId | undefined>(undefined);
  const [botName, setBotName] = useState("");
  const [botRole, setBotRole] = useState<BotRole>("worker");
  const [botProviderId, setBotProviderId] = useState("opencode");
  const [botModel, setBotModel] = useState("opencode/big-pickle");
  const [botInstructions, setBotInstructions] = useState("");
  const [botWritablePaths, setBotWritablePaths] = useState("src");
  const [botNote, setBotNote] = useState("");

  // Memory & Skill form state (v0.3)
  const [memScope, setMemScope] = useState<BotMemoryScope>("project_shared");
  const [memTitle, setMemTitle] = useState("");
  const [memContent, setMemContent] = useState("");
  const [memSource, setMemSource] = useState("manual");
  const [memOwnerBotId, setMemOwnerBotId] = useState<string>("");
  const [memProjectId, setMemProjectId] = useState<string>("");
  const [skillBotId, setSkillBotId] = useState<string>("");
  const [skillName, setSkillName] = useState("");
  const [skillContent, setSkillContent] = useState("");

  // Group chat state (v0.3)
  const [roomName, setRoomName] = useState("");
  const [roomProjectId, setRoomProjectId] = useState<string>("");
  const [roomMaxWakes, setRoomMaxWakes] = useState("3");
  const [selectedRoomId, setSelectedRoomId] = useState<BotGroupRoomId | null>(null);
  const [groupDraft, setGroupDraft] = useState("");

  const botsQuery = useEnvironmentQuery(
    environmentId === null
      ? null
      : botsListQuery({ environmentId, input: { includeDisabled: true } }),
  );
  const memoryQuery = useEnvironmentQuery(
    environmentId === null ? null : botMemoryListQuery({ environmentId, input: {} }),
  );
  const skillsQuery = useEnvironmentQuery(
    environmentId === null ? null : botSkillListQuery({ environmentId, input: {} }),
  );
  const roomsQuery = useEnvironmentQuery(
    environmentId === null ? null : botGroupListRoomsQuery({ environmentId, input: {} }),
  );

  const effectiveRoomId = selectedRoomId ?? roomsQuery.data?.rooms[0]?.roomId ?? null;
  const messagesQuery = useEnvironmentQuery(
    environmentId === null || effectiveRoomId === null
      ? null
      : botGroupListMessagesQuery({ environmentId, input: { roomId: effectiveRoomId } }),
  );

  const upsertBot = useAtomCommand(botsUpsertCommand, { reportFailure: false });
  const setBotStatus = useAtomCommand(botsSetStatusCommand, { reportFailure: false });
  const upsertMemory = useAtomCommand(botMemoryUpsertCommand, { reportFailure: false });
  const upsertSkill = useAtomCommand(botSkillUpsertCommand, { reportFailure: false });
  const createRoom = useAtomCommand(botGroupCreateRoomCommand, { reportFailure: false });
  const postMessage = useAtomCommand(botGroupPostMessageCommand, { reportFailure: false });
  const escalateToSwarm = useAtomCommand(botGroupEscalateCommand, { reportFailure: false });

  const bots = botsQuery.data?.bots ?? [];
  const memories = memoryQuery.data?.entries ?? [];
  const skills = skillsQuery.data?.skills ?? [];
  const rooms = roomsQuery.data?.rooms ?? [];
  const messages = messagesQuery.data?.messages ?? [];

  const handleLoadBotForEdit = (bot: BotDefinition) => {
    setEditingBotId(bot.botId);
    setBotName(bot.name);
    setBotRole(bot.role);
    setBotProviderId(bot.defaultBinding.providerInstanceId);
    setBotModel(bot.defaultBinding.model);
    setBotInstructions(bot.instructions);
    setBotWritablePaths(bot.writablePaths.join(", "));
    setBotNote("");
  };

  const handleResetBotForm = () => {
    setEditingBotId(undefined);
    setBotName("");
    setBotRole("worker");
    setBotProviderId("opencode");
    setBotModel("opencode/big-pickle");
    setBotInstructions("");
    setBotWritablePaths("src");
    setBotNote("");
  };

  const handleSaveBot = async () => {
    if (environmentId === null || botName.trim() === "" || botModel.trim() === "") return;
    const matchedProvider = providers.find((p) => p.instanceId === botProviderId);
    const driverKind =
      matchedProvider?.driver ??
      (botProviderId.toLowerCase().includes("opencode")
        ? ProviderDriverKind.make("opencode")
        : ProviderDriverKind.make("codex"));
    const providerInstanceId = ProviderInstanceId.make(botProviderId.trim());
    const writablePaths = botWritablePaths
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await upsertBot({
      environmentId,
      input: {
        botId: editingBotId,
        name: botName.trim(),
        role: botRole,
        instructions: botInstructions,
        defaultBinding: {
          providerInstanceId,
          driverKind,
          model: botModel.trim(),
        },
        allowedProviderInstanceIds: [providerInstanceId],
        writablePaths,
        ...(botNote.trim() ? { note: botNote.trim() } : {}),
      },
    });
    if (res._tag === "Success") {
      setStatusMessage(
        editingBotId
          ? gt`Updated Bot ${{ name: res.value.name }} (binding v${{ version: res.value.bindingVersion }}).`
          : gt`Created Bot ${{ name: res.value.name }}.`,
      );
      handleResetBotForm();
      botsQuery.refresh();
    } else {
      setStatusMessage(gt`Failed to save Bot.`);
    }
  };

  const handleToggleBotStatus = async (bot: BotDefinition) => {
    if (environmentId === null) return;
    const nextStatus = bot.status === "active" ? "disabled" : "active";
    const res = await setBotStatus({
      environmentId,
      input: { botId: bot.botId, status: nextStatus },
    });
    if (res._tag === "Success") {
      setStatusMessage(
        nextStatus === "disabled"
          ? gt`Disabled Bot ${{ name: bot.name }}; historical task records preserved.`
          : gt`Reactivated Bot ${{ name: bot.name }}.`,
      );
      botsQuery.refresh();
    }
  };

  const handleSaveMemory = async () => {
    if (environmentId === null || memTitle.trim() === "" || memContent.trim() === "") return;
    const targetProjectId =
      memProjectId !== "" ? projects.find((p) => p.id === memProjectId)?.id : projects[0]?.id;
    const targetBotId =
      memOwnerBotId !== "" ? bots.find((b) => b.botId === memOwnerBotId)?.botId : bots[0]?.botId;
    const res = await upsertMemory({
      environmentId,
      input: {
        scope: memScope,
        ownerBotId: memScope === "bot_private" ? (targetBotId ?? null) : null,
        projectId: memScope === "project_shared" ? (targetProjectId ?? null) : null,
        title: memTitle.trim(),
        content: memContent.trim(),
        source: memSource.trim() || "manual",
      },
    });
    if (res._tag === "Success") {
      setMemTitle("");
      setMemContent("");
      setStatusMessage(
        gt`Saved memory "${{ title: res.value.title }}" (v${{ version: res.value.version }}).`,
      );
      memoryQuery.refresh();
    }
  };

  const handleSaveSkill = async () => {
    if (environmentId === null || skillName.trim() === "" || skillContent.trim() === "") return;
    const targetBot = bots.find((b) => b.botId === skillBotId) ?? bots[0];
    if (!targetBot) return;
    const res = await upsertSkill({
      environmentId,
      input: {
        botId: targetBot.botId,
        name: skillName.trim(),
        content: skillContent.trim(),
      },
    });
    if (res._tag === "Success") {
      setSkillName("");
      setSkillContent("");
      setStatusMessage(
        gt`Saved skill "${{ name: res.value.name }}" (v${{ version: res.value.version }}).`,
      );
      skillsQuery.refresh();
    }
  };

  const handleCreateRoom = async () => {
    if (environmentId === null || roomName.trim() === "") return;
    const targetProject = projects.find((p) => p.id === roomProjectId) ?? projects[0];
    if (!targetProject) return;
    const activeBotIds = bots.filter((b) => b.status === "active").map((b) => b.botId);
    const parsedMax = Math.max(1, Number.parseInt(roomMaxWakes, 10) || 3);
    const res = await createRoom({
      environmentId,
      input: {
        projectId: targetProject.id,
        name: roomName.trim(),
        memberBotIds: activeBotIds,
        maxWakesPerTurn: parsedMax,
      },
    });
    if (res._tag === "Success") {
      setRoomName("");
      setSelectedRoomId(res.value.roomId);
      roomsQuery.refresh();
    }
  };

  const handlePostGroupMessage = async () => {
    if (environmentId === null || effectiveRoomId === null || groupDraft.trim() === "") return;
    const activeRoom = rooms.find((r) => r.roomId === effectiveRoomId);
    const mentioned = bots
      .filter(
        (b) =>
          activeRoom?.memberBotIds.includes(b.botId) &&
          groupDraft.toLowerCase().includes(`@${b.name.toLowerCase()}`),
      )
      .map((b) => b.botId);
    const res = await postMessage({
      environmentId,
      input: {
        roomId: effectiveRoomId,
        senderType: "user",
        senderId: "user",
        recipientBotIds: mentioned,
        content: groupDraft.trim(),
      },
    });
    if (res._tag === "Success") {
      setGroupDraft("");
      messagesQuery.refresh();
    }
  };

  const handleEscalateMessage = async (
    messageId: (typeof messages)[number]["messageId"],
    content: string,
  ) => {
    if (environmentId === null || effectiveRoomId === null) return;
    const res = await escalateToSwarm({
      environmentId,
      input: {
        roomId: effectiveRoomId,
        messageId,
        authorizedBy: "user",
        goal: content,
        writablePaths: ["src"],
      },
    });
    if (res._tag === "Success") {
      messagesQuery.refresh();
      void navigate({ to: "/swarm", search: { runId: res.value.swarmRunId } });
    }
  };

  return (
    <SidebarInset className="flex h-dvh flex-col overflow-hidden">
      <WorkspacePageHeader className="justify-between border-b border-border">
        <div className="flex items-center gap-2">
          <BotIcon className="size-4 text-muted-foreground" />
          <span className="text-sm font-semibold">
            <T>Bots</T>
          </span>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void navigate({ to: "/swarm", search: {} })}
        >
          <NetworkIcon />
          <T>Open Swarm</T>
        </Button>
      </WorkspacePageHeader>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border px-6 py-2">
        <Button
          size="sm"
          variant={activeTab === "bots" ? "default" : "ghost"}
          onClick={() => setActiveTab("bots")}
        >
          <BotIcon />
          <T>Identities</T>
        </Button>
        <Button
          size="sm"
          variant={activeTab === "memory" ? "default" : "ghost"}
          onClick={() => setActiveTab("memory")}
        >
          <BrainIcon />
          <T>Memory &amp; Skills</T>
        </Button>
        <Button
          size="sm"
          variant={activeTab === "group" ? "default" : "ghost"}
          onClick={() => setActiveTab("group")}
        >
          <MessageSquareIcon />
          <T>Group Chat</T>
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-gutter-both p-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-6">
          {statusMessage !== null ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-4 py-2 text-sm">
              <span>{statusMessage}</span>
              <Button size="xs" variant="ghost" onClick={() => setStatusMessage(null)}>
                <T>Dismiss</T>
              </Button>
            </div>
          ) : null}

          {activeTab === "bots" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    {editingBotId ? <T>Edit or Rebind Bot</T> : <T>Create Persistent Bot</T>}
                  </h3>
                  {editingBotId ? (
                    <Button size="xs" variant="ghost" onClick={handleResetBotForm}>
                      <T>New</T>
                    </Button>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    <T>Name</T>
                  </label>
                  <Input
                    value={botName}
                    onChange={(event) => setBotName(event.target.value)}
                    placeholder={gt`e.g. Codex Planner or OpenCode Builder`}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    <T>Role</T>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {BOT_ROLES.map((role) => (
                      <Button
                        key={role}
                        size="xs"
                        variant={botRole === role ? "default" : "outline"}
                        onClick={() => setBotRole(role)}
                      >
                        {roleLabel(role)}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    <T>Provider Instance</T>
                  </label>
                  <Input
                    value={botProviderId}
                    onChange={(event) => setBotProviderId(event.target.value)}
                    // oxlint-disable-next-line samuel/no-untranslated-copy -- Provider instance IDs stay English.
                    placeholder="codex / opencode"
                  />
                  {providers.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {providers
                        .filter((p) => p.enabled)
                        .map((provider) => (
                          <Button
                            key={provider.instanceId}
                            size="xs"
                            variant="ghost"
                            onClick={() => {
                              setBotProviderId(provider.instanceId);
                              const firstModel = provider.models[0]?.slug;
                              if (firstModel) setBotModel(firstModel);
                            }}
                          >
                            {provider.instanceId} ({provider.version ?? gt`unknown`})
                          </Button>
                        ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    <T>Model</T>
                  </label>
                  <Input
                    value={botModel}
                    onChange={(event) => setBotModel(event.target.value)}
                    placeholder="gpt-6-luna / opencode/big-pickle"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    <T>Allowed Writable Paths (comma-separated, blank for read-only)</T>
                  </label>
                  <Input
                    value={botWritablePaths}
                    onChange={(event) => setBotWritablePaths(event.target.value)}
                    placeholder="src"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    <T>Instructions</T>
                  </label>
                  <Textarea
                    rows={3}
                    value={botInstructions}
                    onChange={(event) => setBotInstructions(event.target.value)}
                    placeholder={gt`Persistent responsibilities and guardrails...`}
                  />
                </div>

                {editingBotId ? (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      <T>Binding Change Note</T>
                    </label>
                    <Input
                      value={botNote}
                      onChange={(event) => setBotNote(event.target.value)}
                      placeholder={gt`Why the binding or instructions changed`}
                    />
                  </div>
                ) : null}

                <Button onClick={() => void handleSaveBot()}>
                  <PlusIcon />
                  {editingBotId ? <T>Save New Binding Version</T> : <T>Create Bot</T>}
                </Button>
              </div>

              <div className="flex flex-col gap-4 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    <T>
                      Registered Bots (<Var>{bots.length}</Var>)
                    </T>
                  </h3>
                  <Button size="xs" variant="ghost" onClick={() => botsQuery.refresh()}>
                    <RefreshCwIcon />
                    <T>Refresh</T>
                  </Button>
                </div>

                {bots.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                    <T>
                      No persistent Bots yet. Create a Coordinator (e.g. Codex), Worker (e.g.
                      OpenCode), and independent Reviewer to run cross-Harness Swarms.
                    </T>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {bots.map((bot) => (
                      <div
                        key={bot.botId}
                        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{bot.name}</span>
                            <Badge variant="secondary" size="sm">
                              {roleLabel(bot.role)}
                            </Badge>
                            <Badge
                              variant={bot.status === "active" ? "success" : "warning"}
                              size="sm"
                            >
                              {botStatusLabel(bot.status)}
                            </Badge>
                            <Badge variant="outline" size="sm">
                              v{bot.bindingVersion}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => handleLoadBotForEdit(bot)}
                            >
                              <T>Edit / Rebind</T>
                            </Button>
                            <Button
                              size="xs"
                              variant={bot.status === "active" ? "destructive-outline" : "outline"}
                              onClick={() => void handleToggleBotStatus(bot)}
                            >
                              {bot.status === "active" ? <T>Disable</T> : <T>Enable</T>}
                            </Button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span>
                            <T>
                              ID:{" "}
                              <code>
                                <Var>{bot.botId}</Var>
                              </code>
                            </T>
                          </span>
                          <span>
                            <T>
                              Harness:{" "}
                              <code>
                                <Var>{bot.defaultBinding.driverKind}</Var>/
                                <Var>{bot.defaultBinding.providerInstanceId}</Var>
                              </code>
                            </T>
                          </span>
                          <span>
                            <T>
                              Model:{" "}
                              <code>
                                <Var>{bot.defaultBinding.model}</Var>
                              </code>
                            </T>
                          </span>
                          <span>
                            <T>
                              Writable:{" "}
                              <code>
                                <Var>
                                  {bot.writablePaths.length === 0
                                    ? gt`read-only`
                                    : bot.writablePaths.join(", ")}
                                </Var>
                              </code>
                            </T>
                          </span>
                        </div>

                        {bot.instructions ? (
                          <p className="text-xs text-muted-foreground">{bot.instructions}</p>
                        ) : null}

                        {bot.bindingHistory.length > 1 ? (
                          <div className="rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">
                            <span className="font-medium">
                              <T>Binding History:</T>
                            </span>{" "}
                            {bot.bindingHistory
                              .map(
                                (entry) =>
                                  `v${entry.version} (${entry.binding.driverKind}:${entry.binding.model})`,
                              )
                              .join(" → ")}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {activeTab === "memory" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
                <h3 className="text-sm font-semibold">
                  <T>Scoped Knowledge &amp; Memory</T>
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {MEMORY_SCOPES.map((scope) => (
                    <Button
                      key={scope}
                      size="xs"
                      variant={memScope === scope ? "default" : "outline"}
                      onClick={() => setMemScope(scope)}
                    >
                      {scopeLabel(scope)}
                    </Button>
                  ))}
                </div>
                {memScope === "bot_private" && bots.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {bots.map((b) => (
                      <Button
                        key={b.botId}
                        size="xs"
                        variant={memOwnerBotId === b.botId ? "default" : "ghost"}
                        onClick={() => setMemOwnerBotId(b.botId)}
                      >
                        {b.name}
                      </Button>
                    ))}
                  </div>
                ) : null}
                {memScope === "project_shared" && projects.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {projects.map((p) => (
                      <Button
                        key={p.id}
                        size="xs"
                        variant={memProjectId === p.id ? "default" : "ghost"}
                        onClick={() => setMemProjectId(p.id)}
                      >
                        {p.title}
                      </Button>
                    ))}
                  </div>
                ) : null}
                <Input
                  value={memTitle}
                  onChange={(event) => setMemTitle(event.target.value)}
                  placeholder={gt`Memory title`}
                />
                <Input
                  value={memSource}
                  onChange={(event) => setMemSource(event.target.value)}
                  placeholder={gt`Source (e.g. review-evid-1, manual)`}
                />
                <Textarea
                  rows={3}
                  value={memContent}
                  onChange={(event) => setMemContent(event.target.value)}
                  placeholder={gt`Knowledge content (secrets are redacted automatically)...`}
                />
                <Button onClick={() => void handleSaveMemory()}>
                  <T>Save Memory Entry</T>
                </Button>

                <div className="flex flex-col gap-2 pt-2">
                  {memories.map((entry) => (
                    <div
                      key={entry.memoryId}
                      className="rounded-lg border border-border bg-muted/20 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{entry.title}</span>
                        <div className="flex gap-1">
                          <Badge variant="outline" size="sm">
                            {scopeLabel(entry.scope)}
                          </Badge>
                          <Badge variant="secondary" size="sm">
                            v{entry.version}
                          </Badge>
                        </div>
                      </div>
                      <p className="mt-1 text-muted-foreground">{entry.content}</p>
                      <div className="mt-1 text-2xs text-muted-foreground">
                        <T>
                          Source: <Var>{entry.source}</Var>
                        </T>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
                <h3 className="text-sm font-semibold">
                  <T>Versioned Bot Skills</T>
                </h3>
                {bots.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {bots.map((b) => (
                      <Button
                        key={b.botId}
                        size="xs"
                        variant={skillBotId === b.botId ? "default" : "ghost"}
                        onClick={() => setSkillBotId(b.botId)}
                      >
                        {b.name}
                      </Button>
                    ))}
                  </div>
                ) : null}
                <Input
                  value={skillName}
                  onChange={(event) => setSkillName(event.target.value)}
                  placeholder={gt`Skill name (e.g. dfmea-review)`}
                />
                <Textarea
                  rows={4}
                  value={skillContent}
                  onChange={(event) => setSkillContent(event.target.value)}
                  placeholder={gt`Skill playbook instructions...`}
                />
                <Button onClick={() => void handleSaveSkill()}>
                  <T>Save Skill</T>
                </Button>

                <div className="flex flex-col gap-2 pt-2">
                  {skills.map((skill) => (
                    <div
                      key={skill.skillId}
                      className="rounded-lg border border-border bg-muted/20 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{skill.name}</span>
                        <Badge variant="secondary" size="sm">
                          v{skill.version}
                        </Badge>
                      </div>
                      <p className="mt-1 text-muted-foreground">{skill.content}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {activeTab === "group" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
                <h3 className="text-sm font-semibold">
                  <T>Group Rooms</T>
                </h3>
                <Input
                  value={roomName}
                  onChange={(event) => setRoomName(event.target.value)}
                  placeholder={gt`Room name`}
                />
                {projects.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {projects.map((p) => (
                      <Button
                        key={p.id}
                        size="xs"
                        variant={roomProjectId === p.id ? "default" : "ghost"}
                        onClick={() => setRoomProjectId(p.id)}
                      >
                        {p.title}
                      </Button>
                    ))}
                  </div>
                ) : null}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    <T>Max bot wakes per turn</T>
                  </label>
                  <Input
                    value={roomMaxWakes}
                    onChange={(event) => setRoomMaxWakes(event.target.value)}
                    placeholder={gt`Default 3`}
                  />
                </div>
                <Button onClick={() => void handleCreateRoom()}>
                  <T>Create Room</T>
                </Button>

                <div className="flex flex-col gap-2 pt-2">
                  {rooms.map((room) => (
                    <Button
                      key={room.roomId}
                      variant={effectiveRoomId === room.roomId ? "secondary" : "ghost"}
                      onClick={() => setSelectedRoomId(room.roomId)}
                    >
                      {room.name} ({room.memberBotIds.length})
                    </Button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    <T>Discussion &amp; Authorized Escalation</T>
                  </h3>
                  <Badge variant="outline" size="sm">
                    <ShieldAlertIcon />
                    <T>Writes require Swarm escalation</T>
                  </Badge>
                </div>

                <div className="flex max-h-96 flex-col gap-2 overflow-y-auto rounded-lg border border-border/60 p-3">
                  {messages.length === 0 ? (
                    <span className="text-xs text-muted-foreground">
                      <T>Post a message mentioning @BotName to coordinate.</T>
                    </span>
                  ) : (
                    messages.map((message) => (
                      <div
                        key={message.messageId}
                        className="flex flex-col gap-1 rounded-md bg-muted/30 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">
                            <T>
                              <Var>{message.senderType}</Var>: <Var>{message.senderId}</Var> (wake{" "}
                              <Var>{message.wakeDepth}</Var>)
                            </T>
                          </span>
                          {message.escalatedSwarmRunId ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() =>
                                void navigate({
                                  to: "/swarm",
                                  search: { runId: message.escalatedSwarmRunId ?? undefined },
                                })
                              }
                            >
                              <T>Open Swarm</T>
                            </Button>
                          ) : (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() =>
                                void handleEscalateMessage(message.messageId, message.content)
                              }
                            >
                              <T>Authorize &amp; Escalate to Swarm</T>
                            </Button>
                          )}
                        </div>
                        <p>{message.content}</p>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex gap-2">
                  <div className="flex-1">
                    <Input
                      value={groupDraft}
                      onChange={(event) => setGroupDraft(event.target.value)}
                      placeholder={gt`Message Bots with @BotName...`}
                    />
                  </div>
                  <Button onClick={() => void handlePostGroupMessage()}>
                    <T>Send</T>
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </SidebarInset>
  );
}
