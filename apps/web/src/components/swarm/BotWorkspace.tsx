import { useAtomValue } from "@effect/atom-react";
import type {
  BotAvatarStyle,
  BotDefinition,
  BotGroupMessage,
  BotGroupRoomId,
  EnvironmentId,
  ProjectId,
  ServerProvider,
  SwarmRunId,
} from "@samuel/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { msg, T, useGT, useMessages } from "gt-react";
import {
  ArrowUpIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  FileTextIcon,
  FolderIcon,
  NetworkIcon,
  PlusIcon,
  MousePointerClickIcon,
} from "lucide-react";
import { useState, type PointerEvent } from "react";

import { cn } from "../../lib/utils";
import { useEnvironmentQuery } from "../../state/query";
import {
  botGroupCreateRoomCommand,
  botGroupEscalateCommand,
  botGroupListMessagesQuery,
  botGroupListRoomsQuery,
  botGroupPostMessageCommand,
  swarmGetRunQuery,
} from "../../state/swarm";
import { useAtomCommand } from "../../state/use-atom-command";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { BotAvatar, botAvatarGlowColor, DEFAULT_BOT_AVATAR, type BotAvatarMood } from "./BotAvatar";
import type { BotWorkspaceProject } from "./BotContextPanel";
import { BOT_ROLES, defaultBotModel, providerLabel } from "./BotIdentityFields";
import type { BotDraftPreview } from "./BotInspector";

const STAGE_MOODS = [
  { id: "idle", label: msg("Calm") },
  { id: "happy", label: msg("Playful") },
  { id: "thinking", label: msg("Thinking") },
] as const satisfies ReadonlyArray<{ readonly id: BotAvatarMood; readonly label: unknown }>;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function pointerGaze(event: PointerEvent<HTMLElement>): { readonly x: number; readonly y: number } {
  if (prefersReducedMotion()) return { x: 0, y: 0 };
  const rect = event.currentTarget.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  return { x, y };
}

function BotMascotButton({
  avatar,
  mood,
  hopCount,
  gaze,
  sizeClass,
  onPoke,
}: {
  readonly avatar: BotAvatarStyle;
  readonly mood: BotAvatarMood;
  readonly hopCount: number;
  readonly gaze: { readonly x: number; readonly y: number };
  readonly sizeClass: string;
  readonly onPoke: () => void;
}) {
  const gt = useGT();
  const shapeKey = `${avatar.color}-${avatar.shape}`;
  return (
    <button
      type="button"
      aria-label={gt`Interact with Bot avatar`}
      onClick={onPoke}
      className="group relative mx-auto flex size-24 cursor-pointer items-center justify-center rounded-3xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      style={{
        background: `radial-gradient(circle at 50% 45%, ${botAvatarGlowColor(avatar.color)}, transparent 72%)`,
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-2 rounded-2xl border border-border/50 bg-background/50 shadow-xs motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-105"
      />
      <BotAvatar
        key={`${shapeKey}-${hopCount}`}
        avatar={avatar}
        mood={mood}
        interactive
        motion={hopCount > 0 ? "hop" : "pop"}
        gaze={gaze}
        className={cn("relative z-10", sizeClass)}
      />
    </button>
  );
}

function BotSetupStage({
  creating,
  canCreate,
  providers,
  preview,
  onCreate,
}: {
  readonly creating: boolean;
  readonly canCreate: boolean;
  readonly providers: readonly ServerProvider[];
  readonly preview: BotDraftPreview | null;
  readonly onCreate: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [gaze, setGaze] = useState<{ readonly x: number; readonly y: number }>({ x: 0, y: 0 });
  const [mood, setMood] = useState<BotAvatarMood>("idle");
  const [hopCount, setHopCount] = useState(0);

  const fallbackProvider = providers.find((entry) => entry.enabled && entry.installed);
  const avatar = preview?.avatar ?? DEFAULT_BOT_AVATAR;
  const activeProvider =
    providers.find((entry) => entry.instanceId === preview?.providerInstanceId) ?? fallbackProvider;
  const activeModel = (preview?.model ?? defaultBotModel(activeProvider)).trim();
  const botName = preview?.name.trim() ?? "";
  const botRole = preview?.role ?? "worker";
  const botGroup = preview?.groupName.trim() ?? "";
  const botDescription = preview?.description.trim() ?? "";
  const hasIdentity = botName.length > 0;
  const hasBinding = Boolean(activeProvider && activeModel);
  const hasContext = preview?.hasMemoryOrSkills ?? true;

  const poke = () => {
    setHopCount((count) => count + 1);
    setMood((current) => (current === "happy" ? "idle" : "happy"));
  };

  return (
    <div
      data-bot-stage=""
      onPointerMove={(event) => {
        if (!prefersReducedMotion()) setGaze(pointerGaze(event));
      }}
      onPointerLeave={() => setGaze({ x: 0, y: 0 })}
      className="scrollbar-gutter-both relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-6 sm:p-10"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            "radial-gradient(color-mix(in srgb, var(--border) 85%, transparent) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      />
      <div className="relative w-full max-w-md rounded-3xl border border-border/80 bg-card/95 p-7 text-center shadow-sm backdrop-blur-xs">
        <BotMascotButton
          avatar={avatar}
          mood={mood}
          hopCount={hopCount}
          gaze={gaze}
          sizeClass="size-16"
          onPoke={poke}
        />

        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {creating ? (
              <Badge variant="secondary" size="sm">
                {m(BOT_ROLES[botRole])}
              </Badge>
            ) : null}
            {creating && botGroup ? (
              <Badge variant="outline" size="sm">
                {botGroup}
              </Badge>
            ) : null}
          </div>
          <h2 className="truncate text-lg font-semibold tracking-tight">
            {creating ? botName || gt`Set up your Bot` : gt`Create a Bot`}
          </h2>
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
            {creating && botDescription ? (
              botDescription
            ) : (
              <T>Choose a Harness and model, then set the memory and skills this Bot should use.</T>
            )}
          </p>
        </div>

        {creating && activeProvider ? (
          <div className="mt-4 inline-flex max-w-full items-center gap-2 rounded-full border border-border/80 bg-background/80 px-3 py-1.5 text-xs text-muted-foreground">
            <ProviderInstanceIcon
              driverKind={activeProvider.driver}
              displayName={providerLabel(activeProvider)}
              className="size-4 shrink-0"
            />
            <span className="truncate font-medium text-foreground">
              {providerLabel(activeProvider)}
            </span>
            {activeModel ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate font-mono text-2xs">{activeModel}</span>
              </>
            ) : null}
          </div>
        ) : null}

        {creating ? (
          <>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-1">
              {STAGE_MOODS.map((entry) => (
                <Button
                  key={entry.id}
                  size="xs"
                  variant={mood === entry.id ? "secondary" : "ghost"}
                  aria-pressed={mood === entry.id}
                  onClick={() => {
                    setMood(entry.id);
                    if (entry.id === "happy") setHopCount((count) => count + 1);
                  }}
                >
                  {m(entry.label)}
                </Button>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2 border-t border-border/70 pt-4 text-start">
              {[
                { label: gt`Identity`, done: hasIdentity },
                { label: gt`Model`, done: hasBinding },
                { label: gt`Context`, done: hasContext },
              ].map((step) => (
                <div
                  key={step.label}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-muted/40 px-2 py-1.5 text-xs text-muted-foreground"
                >
                  {step.done ? (
                    <CheckCircle2Icon className="size-3.5 shrink-0 text-success" />
                  ) : (
                    <CircleDashedIcon className="size-3.5 shrink-0 text-muted-foreground/60" />
                  )}
                  <span className={cn("truncate", step.done && "text-foreground")}>
                    {step.label}
                  </span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="mt-5 flex flex-col items-center gap-3">
            <Button disabled={!canCreate} onClick={onCreate}>
              <PlusIcon />
              <T>Add Bot</T>
            </Button>
            <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <MousePointerClickIcon className="size-3.5" />
              <T>Click the avatar to preview its reaction</T>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function GroupEvidence({
  runId,
  environmentId,
}: {
  readonly runId: SwarmRunId;
  readonly environmentId: EnvironmentId;
}) {
  const run = useEnvironmentQuery(
    swarmGetRunQuery({ environmentId, input: { swarmRunId: runId } }),
  ).data;
  if (!run) return null;
  const evidence = run.tasks
    .flatMap((task) => task.evidence.map((entry) => ({ ...entry, title: task.title })))
    .slice(-3);
  return (
    <div className="mt-2 space-y-2">
      {evidence.map((entry) => (
        <Link
          key={entry.evidenceId}
          to="/swarm"
          search={{ runId }}
          className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs focus-visible:outline-2 focus-visible:outline-ring"
        >
          <FileTextIcon className="size-3.5 shrink-0" />
          <span className="truncate">{entry.title}</span>
          <span className="ms-auto shrink-0 text-muted-foreground">
            <T>Evidence</T>
          </span>
        </Link>
      ))}
    </div>
  );
}

export function BotWorkspace({
  environmentId,
  selected,
  bots,
  providers,
  projects,
  preview,
  groupMode,
  creating,
  canCreate,
  onCreate,
}: {
  readonly environmentId: EnvironmentId;
  readonly selected: BotDefinition | undefined;
  readonly bots: readonly BotDefinition[];
  readonly providers: readonly ServerProvider[];
  readonly projects: readonly BotWorkspaceProject[];
  readonly preview: BotDraftPreview | null;
  readonly groupMode: boolean;
  readonly creating: boolean;
  readonly canCreate: boolean;
  readonly onCreate: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const [roomId, setRoomId] = useState<BotGroupRoomId | null>(null);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [projectId, setProjectId] = useState<ProjectId | null>(null);
  const [maxWakes, setMaxWakes] = useState("3");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatGaze, setChatGaze] = useState<{ readonly x: number; readonly y: number }>({
    x: 0,
    y: 0,
  });
  const [chatHopCount, setChatHopCount] = useState(0);
  const [chatHappy, setChatHappy] = useState(false);
  const canPost = useAtomValue(botGroupPostMessageCommand.permissionAtom(environmentId));
  const canCreateRoom = useAtomValue(botGroupCreateRoomCommand.permissionAtom(environmentId));
  const canEscalate = useAtomValue(botGroupEscalateCommand.permissionAtom(environmentId));
  const createRoom = useAtomCommand(botGroupCreateRoomCommand);
  const post = useAtomCommand(botGroupPostMessageCommand);
  const escalate = useAtomCommand(botGroupEscalateCommand);
  const roomsQuery = useEnvironmentQuery(botGroupListRoomsQuery({ environmentId, input: {} }));
  const rooms = roomsQuery.data?.rooms ?? [];
  const groupRooms = rooms.filter((room) => room.directBotId === undefined);
  const eligibleProjects = projects.filter(
    (project) =>
      !selected?.allowedProjectIds.length || selected.allowedProjectIds.includes(project.id),
  );
  const targetProject =
    (groupMode ? projects : eligibleProjects).find((project) => project.id === projectId) ??
    (groupMode ? projects : eligibleProjects)[0];
  const directRoom = selected
    ? rooms.find(
        (room) => room.projectId === targetProject?.id && room.directBotId === selected.botId,
      )
    : undefined;
  const room = groupMode
    ? (groupRooms.find((candidate) => candidate.roomId === roomId) ?? groupRooms[0])
    : directRoom;
  const canSend =
    canPost &&
    (groupMode
      ? Boolean(room)
      : selected?.status === "active" &&
        Boolean(targetProject) &&
        (Boolean(room) || canCreateRoom));
  const messages = useEnvironmentQuery(
    room ? botGroupListMessagesQuery({ environmentId, input: { roomId: room.roomId } }) : null,
  );
  const botsById = new Map(bots.map((bot) => [bot.botId, bot]));

  const addRoom = async () => {
    if (!canCreateRoom || !targetProject || !roomName.trim()) return;
    const parsedMax = Math.max(1, Number.parseInt(maxWakes, 10) || 3);
    const result = await createRoom({
      environmentId,
      input: {
        projectId: targetProject.id,
        name: roomName.trim(),
        memberBotIds: bots
          .filter(
            (bot) =>
              bot.status === "active" &&
              (!bot.allowedProjectIds.length || bot.allowedProjectIds.includes(targetProject.id)),
          )
          .map((bot) => bot.botId),
        maxWakesPerTurn: parsedMax,
      },
    });
    if (result._tag === "Success") {
      setRoomId(result.value.roomId);
      setRoomName("");
      setCreatingRoom(false);
      roomsQuery.refresh();
    }
  };

  const send = async () => {
    if (!canSend || !draft.trim() || sending) return;
    let destination = room;
    setSending(true);
    if (!destination && selected && targetProject) {
      const created = await createRoom({
        environmentId,
        input: {
          projectId: targetProject.id,
          name: selected.name,
          memberBotIds: [selected.botId],
          directBotId: selected.botId,
        },
      });
      if (created._tag !== "Success") {
        setSending(false);
        return;
      }
      destination = created.value;
      roomsQuery.refresh();
    }
    if (!destination) {
      setSending(false);
      return;
    }
    const recipientBotIds = groupMode
      ? destination.memberBotIds.filter((botId) => {
          const bot = botsById.get(botId);
          return (
            bot?.status === "active" &&
            draft.toLocaleLowerCase().includes(`@${bot.name.toLocaleLowerCase()}`)
          );
        })
      : selected === undefined
        ? []
        : [selected.botId];
    const result = await post({
      environmentId,
      input: {
        roomId: destination.roomId,
        senderType: "user",
        senderId: "user",
        recipientBotIds,
        content: draft.trim(),
      },
    });
    setSending(false);
    if (result._tag === "Success") {
      setDraft("");
      messages.refresh();
      roomsQuery.refresh();
    }
  };

  const escalateMessage = async (message: BotGroupMessage) => {
    if (!canEscalate) return;
    const result = await escalate({
      environmentId,
      input: {
        roomId: message.roomId,
        messageId: message.messageId,
        authorizedBy: "user",
        goal: message.content,
      },
    });
    if (result._tag === "Success") {
      messages.refresh();
      void navigate({ to: "/swarm", search: { runId: result.value.swarmRunId } });
    }
  };

  if (!groupMode && (!selected || creating)) {
    return (
      <BotSetupStage
        creating={creating}
        canCreate={canCreate}
        providers={providers}
        preview={preview}
        onCreate={onCreate}
      />
    );
  }

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card/50 px-4 py-2">
        {groupMode ? (
          <>
            <Select<BotGroupRoomId> value={room?.roomId ?? null} onValueChange={setRoomId}>
              <SelectTrigger aria-label={gt`Group Rooms`}>
                <SelectValue placeholder={gt`Group Rooms`}>{room?.name}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {groupRooms.map((entry) => (
                  <SelectItem key={entry.roomId} value={entry.roomId}>
                    {entry.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <Button
              size="sm"
              variant="outline"
              disabled={!canCreateRoom}
              aria-expanded={creatingRoom}
              onClick={() => setCreatingRoom(!creatingRoom)}
            >
              <PlusIcon />
              <T>Create Room</T>
            </Button>
          </>
        ) : (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <FolderIcon className="size-3.5" />
            {targetProject?.title ?? gt`No project available`}
          </div>
        )}
      </div>
      {groupMode && creatingRoom ? (
        <div className="space-y-2 border-b border-border bg-card p-4">
          <Input
            aria-label={gt`Room name`}
            placeholder={gt`Room name`}
            value={roomName}
            onChange={(event) => setRoomName(event.target.value)}
          />
          <Select<ProjectId> value={targetProject?.id ?? null} onValueChange={setProjectId}>
            <SelectTrigger aria-label={gt`Project`}>
              <SelectValue placeholder={gt`Project`}>{targetProject?.title}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {projects.map((project) => (
                <SelectItem key={project.id} value={project.id}>
                  {project.title}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <label className="block space-y-1 text-xs text-muted-foreground">
            <span>
              <T>Max bot wakes per turn</T>
            </span>
            <Input
              type="number"
              min={1}
              value={maxWakes}
              onChange={(event) => setMaxWakes(event.target.value)}
            />
          </label>
          <Button
            size="sm"
            disabled={!targetProject || !roomName.trim()}
            onClick={() => void addRoom()}
          >
            <T>Create Room</T>
          </Button>
        </div>
      ) : null}
      <ScrollArea className="min-h-0 flex-1" observeContent>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-5 py-5" aria-live="polite">
          {messages.error ? (
            <p role="alert" className="text-sm text-destructive">
              {messages.error}
            </p>
          ) : null}
          {!messages.data?.messages.length ? (
            groupMode || !selected ? (
              <p className="self-center pt-4 text-sm text-muted-foreground">
                {groupMode
                  ? gt`Post a message mentioning @BotName to coordinate.`
                  : gt`Send a message to start this Bot's activity.`}
              </p>
            ) : (
              <div
                onPointerMove={(event) => {
                  if (!prefersReducedMotion()) setChatGaze(pointerGaze(event));
                }}
                onPointerLeave={() => setChatGaze({ x: 0, y: 0 })}
                className="mx-auto mt-10 flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl border border-border/70 bg-card/80 p-6 text-center shadow-xs"
              >
                <BotMascotButton
                  avatar={preview?.avatar ?? selected.avatar ?? DEFAULT_BOT_AVATAR}
                  mood={
                    selected.status === "disabled"
                      ? "disabled"
                      : sending
                        ? "thinking"
                        : chatHappy
                          ? "happy"
                          : "idle"
                  }
                  hopCount={chatHopCount}
                  gaze={chatGaze}
                  sizeClass="size-14"
                  onPoke={() => {
                    setChatHopCount((count) => count + 1);
                    setChatHappy((value) => !value);
                  }}
                />
                <div className="space-y-1">
                  <div className="flex items-center justify-center gap-1.5">
                    <h2 className="text-base font-semibold">
                      {preview?.name.trim() || selected.name}
                    </h2>
                    <Badge variant="secondary" size="sm">
                      {m(BOT_ROLES[preview?.role ?? selected.role])}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {preview?.description.trim() ||
                      selected.description ||
                      gt`Send a message to start this Bot's activity.`}
                  </p>
                </div>
                {(() => {
                  const chatInstanceId = preview
                    ? preview.providerInstanceId
                    : selected.defaultBinding.providerInstanceId;
                  const chatProvider = providers.find(
                    (entry) => entry.instanceId === chatInstanceId,
                  );
                  const chatModel = preview ? preview.model.trim() : selected.defaultBinding.model;
                  const chatDriverLabel = chatProvider
                    ? providerLabel(chatProvider)
                    : chatInstanceId === selected.defaultBinding.providerInstanceId
                      ? selected.defaultBinding.driverKind
                      : null;
                  if (!chatDriverLabel && !chatModel) return null;
                  return (
                    <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-border/80 bg-background/80 px-3 py-1 text-xs text-muted-foreground">
                      {chatProvider ? (
                        <ProviderInstanceIcon
                          driverKind={chatProvider.driver}
                          displayName={providerLabel(chatProvider)}
                          className="size-3.5 shrink-0"
                        />
                      ) : null}
                      {chatDriverLabel ? (
                        <span className="truncate font-medium text-foreground">
                          {chatDriverLabel}
                        </span>
                      ) : null}
                      {chatDriverLabel && chatModel ? <span aria-hidden="true">·</span> : null}
                      {chatModel ? (
                        <span className="truncate font-mono text-2xs">{chatModel}</span>
                      ) : null}
                    </div>
                  );
                })()}
              </div>
            )
          ) : null}
          {messages.data?.messages.map((message) => {
            const sender = bots.find((bot) => bot.botId === message.senderId);
            const recipients = message.recipientBotIds.flatMap((id) => {
              const bot = botsById.get(id);
              return bot ? [bot] : [];
            });
            return (
              <article
                key={message.messageId}
                className={cn(
                  "max-w-[88%] space-y-2",
                  message.senderType === "user" ? "self-end" : "self-start",
                )}
              >
                {recipients.length ? (
                  <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    <T>Delivered to</T>
                    {recipients.map((bot) => (
                      <span key={bot.botId} className="inline-flex items-center gap-1">
                        <BotAvatar avatar={bot.avatar} className="size-4" />
                        {bot.name}
                      </span>
                    ))}
                  </div>
                ) : null}
                <div
                  className={cn(
                    "rounded-2xl border border-border px-4 py-3",
                    message.senderType === "user"
                      ? "bg-message text-message-foreground"
                      : "bg-card",
                  )}
                >
                  {sender ? (
                    <div className="group mb-1 flex items-center gap-1.5 text-xs font-semibold">
                      <BotAvatar
                        avatar={sender.avatar}
                        interactive={sender.status !== "disabled"}
                        mood={sender.status === "disabled" ? "disabled" : "idle"}
                        className="size-5"
                      />
                      {sender.name}
                    </div>
                  ) : null}
                  <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
                </div>
                <div className="flex justify-end">
                  {message.escalatedSwarmRunId ? (
                    <Button
                      variant="ghost-muted"
                      size="xs"
                      onClick={() =>
                        void navigate({
                          to: "/swarm",
                          search: { runId: message.escalatedSwarmRunId ?? undefined },
                        })
                      }
                    >
                      <NetworkIcon />
                      <T>Open Swarm</T>
                    </Button>
                  ) : (
                    message.senderType === "user" && (
                      <Button
                        variant="ghost-muted"
                        size="xs"
                        disabled={!canEscalate || (!groupMode && selected?.status === "disabled")}
                        onClick={() => void escalateMessage(message)}
                      >
                        <NetworkIcon />
                        <T>Authorize &amp; Escalate to Swarm</T>
                      </Button>
                    )
                  )}
                </div>
                {message.escalatedSwarmRunId ? (
                  <GroupEvidence
                    runId={message.escalatedSwarmRunId}
                    environmentId={environmentId}
                  />
                ) : null}
              </article>
            );
          })}
        </div>
      </ScrollArea>
      <form
        className="mx-auto flex w-full max-w-3xl shrink-0 items-center gap-2 px-5 py-4"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div className="min-w-0 flex-1 rounded-full border border-input bg-card px-3 focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
          <Input
            unstyled
            aria-label={gt`Message`}
            placeholder={groupMode ? gt`Message Bots with @BotName...` : gt`Message this Bot`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={!canSend}
          />
        </div>
        <Button
          variant="default"
          size="icon-sm-pill"
          type="submit"
          aria-label={gt`Send`}
          disabled={!canSend || !draft.trim() || sending}
        >
          <ArrowUpIcon />
        </Button>
      </form>
    </>
  );
}
