import { useAtomValue } from "@effect/atom-react";
import {
  MINIMALIST_BOT_AVATAR_PRESETS,
  type BotAvatarState,
  type BotAvatarStyle,
  type BotDefinition,
  type BotGroupMessage,
  type BotGroupMessageId,
  type BotGroupRoom,
  type BotGroupRoomId,
  type BotId,
  type EnvironmentId,
  type ProjectId,
  type ServerProvider,
  type SwarmRunId,
} from "@samuel/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { msg, type Msg, T, useGT, useMessages } from "gt-react";
import {
  ArrowUpIcon,
  BotIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  FileTextIcon,
  FolderIcon,
  NetworkIcon,
  PlusIcon,
  MousePointerClickIcon,
} from "lucide-react";
import { type PointerEvent, type ReactNode, type RefObject, useRef, useState } from "react";

import { isElectron } from "../../env";
import { useStableCallback } from "../../hooks/useStableCallback";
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
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { BotAvatar, botAvatarGlowColor, DEFAULT_BOT_AVATAR } from "./BotAvatar";
import { deriveBotWorkspaceState } from "./botAvatarState";
import { type BotLiveStateEntry, createBotLiveStatePublisher } from "./botLiveStateStore";
import type { BotWorkspaceProject } from "./BotContextPanel";
import { BOT_ROLES, defaultBotModel, providerLabel } from "./BotIdentityFields";
import type { BotDraftPreview } from "./BotInspector";

const REACTION_DURATION_MS = 1_200;

export interface BotSaveCelebration {
  readonly botId: BotId;
  readonly id: number;
}

const STAGE_STATES = [
  { id: "idle", label: msg({ context: "Bot motion state" })`Idle` },
  { id: "bounce", label: msg({ context: "Bot motion state" })`Bounce` },
  { id: "listen", label: msg({ context: "Bot motion state" })`Listen` },
  { id: "thinking", label: msg({ context: "Bot motion state" })`Thinking` },
  { id: "talk", label: msg({ context: "Bot motion state" })`Talk` },
  { id: "happy", label: msg({ context: "Bot motion state" })`Happy` },
  { id: "dash", label: msg({ context: "Bot motion state" })`Dash` },
  { id: "error", label: msg({ context: "Bot motion state" })`Error` },
] as const satisfies ReadonlyArray<{ readonly id: BotAvatarState; readonly label: string | Msg }>;

export const BOT_STATE_LABELS: Readonly<Record<BotAvatarState, string | Msg>> = {
  idle: STAGE_STATES[0].label,
  bounce: STAGE_STATES[1].label,
  listen: STAGE_STATES[2].label,
  thinking: STAGE_STATES[3].label,
  talk: STAGE_STATES[4].label,
  happy: STAGE_STATES[5].label,
  dash: STAGE_STATES[6].label,
  error: STAGE_STATES[7].label,
};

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
  state,
  replayKey,
  gaze,
  sizeClass,
  onPoke,
}: {
  readonly avatar: BotAvatarStyle;
  readonly state: BotAvatarState;
  readonly replayKey: number;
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
      className="group relative mx-auto flex size-28 cursor-pointer items-center justify-center rounded-3xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      style={{
        background: `radial-gradient(circle at 50% 48%, ${botAvatarGlowColor(avatar.color)}, transparent 70%)`,
      }}
    >
      <BotAvatar
        key={`${shapeKey}-${state}-${replayKey}`}
        avatar={avatar}
        state={state}
        detail="hero"
        interactive={state !== "error"}
        motion={state === "idle" && replayKey === 0 ? "pop" : "none"}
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
  const [stageState, setStageState] = useState<BotAvatarState>("idle");
  const [replayKey, setReplayKey] = useState(0);

  const fallbackProvider = providers.find((entry) => entry.enabled && entry.installed);
  const avatar = preview?.avatar ?? MINIMALIST_BOT_AVATAR_PRESETS[0];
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
    setReplayKey((count) => count + 1);
    setStageState((current) => (current === "bounce" ? "happy" : "bounce"));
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
          state={stageState}
          replayKey={replayKey}
          gaze={gaze}
          sizeClass="size-24"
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
            <div className="mt-5 grid grid-cols-4 gap-1">
              {STAGE_STATES.map((entry) => (
                <Button
                  key={entry.id}
                  size="xs"
                  variant={stageState === entry.id ? "secondary" : "ghost"}
                  aria-pressed={stageState === entry.id}
                  onClick={() => {
                    setStageState(entry.id);
                    setReplayKey((count) => count + 1);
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

export function BotsWorkspaceHeader({
  selected,
  groupMode,
  preview,
  providers,
  liveState,
  replayKey,
  actions,
}: {
  readonly selected: BotDefinition | undefined;
  readonly groupMode: boolean;
  readonly preview: BotDraftPreview | null;
  readonly providers: readonly ServerProvider[];
  readonly liveState: BotAvatarState;
  readonly replayKey: number;
  readonly actions: ReactNode;
}) {
  const gt = useGT();
  const binding = selected?.defaultBinding;
  const previewProvider = providers.find(
    (entry) => entry.instanceId === preview?.providerInstanceId,
  );
  const savedProvider = providers.find((entry) => entry.instanceId === binding?.providerInstanceId);
  const bindingProviderLabel = preview
    ? previewProvider
      ? providerLabel(previewProvider)
      : preview.providerInstanceId === binding?.providerInstanceId
        ? binding?.driverKind
        : undefined
    : savedProvider
      ? providerLabel(savedProvider)
      : binding?.driverKind;
  const bindingModel = preview ? preview.model.trim() : (binding?.model ?? "");
  const bindingLabel =
    bindingProviderLabel || bindingModel
      ? [bindingProviderLabel, bindingModel].filter(Boolean).join(" · ")
      : null;
  const headerAvatar = preview?.avatar ?? selected?.avatar;
  const headerName = preview?.name.trim() || selected?.name;

  return (
    <WorkspacePageHeader electron={isElectron} className="justify-between border-b border-border">
      <div className="flex min-w-0 items-center gap-2">
        {selected && !groupMode ? (
          <div className="group flex min-w-0 items-center gap-2.5 rounded-2xl border border-border/80 bg-card px-2.5 py-1 shadow-xs">
            <div className="relative shrink-0">
              <BotAvatar
                key={`${selected.botId}-${liveState}-${replayKey}`}
                avatar={headerAvatar}
                interactive={selected.status !== "disabled"}
                state={liveState}
                detail="compact"
                className="size-7"
              />
              <span
                aria-hidden="true"
                className={
                  selected.status === "disabled"
                    ? "absolute -end-0.5 -bottom-0.5 size-2 rounded-full bg-muted-foreground/50 ring-2 ring-card"
                    : "absolute -end-0.5 -bottom-0.5 size-2 rounded-full bg-success ring-2 ring-card"
                }
              />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold">{headerName}</h1>
              <div className="truncate text-2xs text-muted-foreground">{bindingLabel}</div>
            </div>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <BotIcon className="size-4 shrink-0 text-muted-foreground" />
            <h1 className="truncate text-sm font-semibold">
              {groupMode ? gt`Group Chat` : gt`Bots`}
            </h1>
          </div>
        )}
      </div>
      {actions}
    </WorkspacePageHeader>
  );
}

function ReactionExpiryTimer({
  onMount,
  onExpire,
}: {
  readonly onMount?: (() => void) | undefined;
  readonly onExpire: () => void;
}) {
  const stableOnMount = useStableCallback(() => {
    onMount?.();
  });
  const stableOnExpire = useStableCallback(onExpire);
  const [attachRef] = useState(() => (node: HTMLSpanElement | null) => {
    if (node === null) return;
    stableOnMount();
    const timer = setTimeout(() => {
      stableOnExpire();
    }, REACTION_DURATION_MS);
    return () => {
      clearTimeout(timer);
    };
  });

  return <span hidden aria-hidden="true" ref={attachRef} />;
}

interface ActiveChatReaction {
  readonly kind: "bounce" | "talk" | "happy" | "dash";
  readonly targetBotIds: readonly string[] | null;
  readonly nonce: number;
  readonly celebrationId?: number;
}

function BotChatSession({
  environmentId,
  selected,
  bots,
  providers,
  hasLoadedProviders,
  projects,
  targetProject,
  onProjectChange,
  room,
  groupRooms,
  onRoomChange,
  refreshRooms,
  preview,
  groupMode,
  headerActions,
  saveCelebration,
  onCelebrationConsumed,
  activeChatSessionRef,
}: {
  readonly environmentId: EnvironmentId;
  readonly selected: BotDefinition | undefined;
  readonly bots: readonly BotDefinition[];
  readonly providers: readonly ServerProvider[];
  readonly hasLoadedProviders: boolean;
  readonly projects: readonly BotWorkspaceProject[];
  readonly targetProject: BotWorkspaceProject | undefined;
  readonly onProjectChange: (projectId: ProjectId | null) => void;
  readonly room: BotGroupRoom | undefined;
  readonly groupRooms: readonly BotGroupRoom[];
  readonly onRoomChange: (roomId: BotGroupRoomId | null) => void;
  readonly refreshRooms: () => void;
  readonly preview: BotDraftPreview | null;
  readonly groupMode: boolean;
  readonly headerActions: ReactNode;
  readonly saveCelebration: BotSaveCelebration | null;
  readonly onCelebrationConsumed: (celebrationId: number) => void;
  readonly activeChatSessionRef: RefObject<symbol | null>;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const [sessionToken] = useState(() => Symbol("bot-chat-session"));
  const [liveStatePublisher] = useState(() => createBotLiveStatePublisher());
  const [attachSession] = useState(() => (node: HTMLDivElement | null) => {
    if (node === null) return;
    activeChatSessionRef.current = sessionToken;
    return () => {
      if (activeChatSessionRef.current === sessionToken) {
        activeChatSessionRef.current = null;
      }
      liveStatePublisher.release();
    };
  });
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [maxWakes, setMaxWakes] = useState("3");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendingTargetBotIds, setSendingTargetBotIds] = useState<readonly string[] | null>(null);
  const [escalating, setEscalating] = useState(false);
  const [escalatingTargetBotIds, setEscalatingTargetBotIds] = useState<readonly string[] | null>(
    null,
  );
  const [composerFocused, setComposerFocused] = useState(false);
  const [lastSendFailed, setLastSendFailed] = useState(false);
  const [chatGaze, setChatGaze] = useState<{ readonly x: number; readonly y: number }>({
    x: 0,
    y: 0,
  });
  const [reactionState, setReactionState] = useState<{
    readonly active: ActiveChatReaction | null;
    readonly nextNonce: number;
  }>({ active: null, nextNonce: 1 });
  const canPost = useAtomValue(botGroupPostMessageCommand.permissionAtom(environmentId));
  const canCreateRoom = useAtomValue(botGroupCreateRoomCommand.permissionAtom(environmentId));
  const canEscalate = useAtomValue(botGroupEscalateCommand.permissionAtom(environmentId));
  const createRoom = useAtomCommand(botGroupCreateRoomCommand);
  const post = useAtomCommand(botGroupPostMessageCommand);
  const escalate = useAtomCommand(botGroupEscalateCommand);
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
  const messageList = messages.data?.messages ?? [];
  const botMessages = messageList.filter((entry) => entry.senderType === "bot");
  const latestBotMessage = botMessages.at(-1) ?? null;

  const [seenBotMessageState, setSeenBotMessageState] = useState<{
    readonly initialized: boolean;
    readonly latestId: BotGroupMessageId | null;
  }>(() => ({
    initialized: room === undefined || messages.isSuccess,
    latestId: latestBotMessage?.messageId ?? null,
  }));
  if (!seenBotMessageState.initialized && messages.isSuccess) {
    setSeenBotMessageState({
      initialized: true,
      latestId: latestBotMessage?.messageId ?? null,
    });
  } else if (
    seenBotMessageState.initialized &&
    latestBotMessage !== null &&
    latestBotMessage.messageId !== seenBotMessageState.latestId
  ) {
    const lastSeenIndex =
      seenBotMessageState.latestId === null
        ? -1
        : botMessages.findIndex((entry) => entry.messageId === seenBotMessageState.latestId);
    const newBotMessages =
      lastSeenIndex >= 0 ? botMessages.slice(lastSeenIndex + 1) : [latestBotMessage];
    const replyingBotIds = [...new Set(newBotMessages.map((entry) => entry.senderId))];
    setSeenBotMessageState({
      initialized: true,
      latestId: latestBotMessage.messageId,
    });
    setReactionState((prev) => ({
      active: {
        kind: "talk",
        targetBotIds: replyingBotIds,
        nonce: prev.nextNonce,
      },
      nextNonce: prev.nextNonce + 1,
    }));
  }

  const botsById = new Map(bots.map((bot) => [bot.botId, bot]));
  const roomMembers = (room?.memberBotIds ?? []).flatMap((id) => {
    const bot = botsById.get(id);
    return bot ? [bot] : [];
  });

  const [handledCelebrationId, setHandledCelebrationId] = useState<number | null>(null);
  const celebrationMatches =
    saveCelebration !== null &&
    (groupMode
      ? roomMembers.some((bot) => bot.botId === saveCelebration.botId)
      : selected?.botId === saveCelebration.botId);
  if (
    saveCelebration !== null &&
    celebrationMatches &&
    saveCelebration.id !== handledCelebrationId
  ) {
    setHandledCelebrationId(saveCelebration.id);
    setReactionState((prev) => ({
      active: {
        kind: "happy",
        targetBotIds: groupMode ? [saveCelebration.botId] : null,
        nonce: prev.nextNonce,
        celebrationId: saveCelebration.id,
      },
      nextNonce: prev.nextNonce + 1,
    }));
  }

  const savedBindingProviderId = selected?.defaultBinding.providerInstanceId ?? null;
  const savedBindingProvider = providers.find(
    (entry) => entry.instanceId === savedBindingProviderId,
  );
  // Health tracks the saved binding that runs chat messages, never unsaved draft edits.
  const chatProviderOffline =
    hasLoadedProviders &&
    Boolean(selected) &&
    (!savedBindingProvider ||
      !savedBindingProvider.enabled ||
      !savedBindingProvider.installed ||
      savedBindingProvider.status === "error");

  const chatInstanceId = preview ? preview.providerInstanceId : savedBindingProviderId;
  const chatProvider = providers.find((entry) => entry.instanceId === chatInstanceId);
  const chatModel = preview ? preview.model.trim() : (selected?.defaultBinding.model ?? "");
  const chatDriverLabel = chatProvider
    ? providerLabel(chatProvider)
    : selected && chatInstanceId === savedBindingProviderId
      ? selected.defaultBinding.driverKind
      : null;

  const activeReaction = reactionState.active;
  const directReactionTargeted =
    activeReaction !== null &&
    (activeReaction.targetBotIds === null ||
      (selected ? activeReaction.targetBotIds.includes(selected.botId) : false));
  const directEphemeralReaction = directReactionTargeted ? activeReaction.kind : undefined;
  const liveWorkspaceState = deriveBotWorkspaceState({
    disabled: selected?.status === "disabled",
    providerOffline: chatProviderOffline,
    hasError: Boolean(messages.error) || lastSendFailed,
    escalating,
    sending,
    ephemeralReaction: directEphemeralReaction,
    listening: composerFocused || draft.trim().length > 0,
  });
  const directReplayKey =
    activeReaction !== null && directReactionTargeted && liveWorkspaceState === activeReaction.kind
      ? activeReaction.nonce
      : 0;

  const lowerDraft = draft.toLocaleLowerCase();
  const hasMentionedMember = roomMembers.some((bot) =>
    lowerDraft.includes(`@${bot.name.toLocaleLowerCase()}`),
  );
  const deriveMemberLiveState = (bot: BotDefinition): BotLiveStateEntry => {
    const memberProvider = providers.find(
      (entry) => entry.instanceId === bot.defaultBinding.providerInstanceId,
    );
    const memberProviderOffline =
      hasLoadedProviders &&
      (!memberProvider ||
        !memberProvider.enabled ||
        !memberProvider.installed ||
        memberProvider.status === "error");
    const listenTargeted =
      !hasMentionedMember || lowerDraft.includes(`@${bot.name.toLocaleLowerCase()}`);
    const sendTargeted =
      sending && (sendingTargetBotIds === null || sendingTargetBotIds.includes(bot.botId));
    const escalateTargeted =
      escalating && (escalatingTargetBotIds === null || escalatingTargetBotIds.includes(bot.botId));
    const reactionTargeted =
      activeReaction !== null &&
      (activeReaction.targetBotIds === null || activeReaction.targetBotIds.includes(bot.botId));
    const state = deriveBotWorkspaceState({
      disabled: bot.status === "disabled",
      providerOffline: memberProviderOffline,
      hasError: Boolean(messages.error) || lastSendFailed,
      escalating: escalateTargeted,
      sending: sendTargeted,
      ephemeralReaction: reactionTargeted ? activeReaction.kind : undefined,
      listening: listenTargeted && (composerFocused || draft.trim().length > 0),
    });
    const replayKey =
      activeReaction !== null && reactionTargeted && state === activeReaction.kind
        ? activeReaction.nonce
        : 0;
    return { state, replayKey };
  };

  const publishedLiveEntries: ReadonlyArray<readonly [BotId, BotLiveStateEntry]> = groupMode
    ? roomMembers.map((bot) => [bot.botId, deriveMemberLiveState(bot)])
    : selected
      ? [[selected.botId, { state: liveWorkspaceState, replayKey: directReplayKey }]]
      : [];

  const addRoom = async () => {
    if (!canCreateRoom || !targetProject || !roomName.trim()) return;
    const currentSessionToken = sessionToken;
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
    if (activeChatSessionRef.current !== currentSessionToken) return;
    if (result._tag === "Success") {
      onRoomChange(result.value.roomId);
      setRoomName("");
      setCreatingRoom(false);
      refreshRooms();
    }
  };

  const send = async () => {
    if (!canSend || !draft.trim() || sending) return;
    const submittedDraft = draft;
    const trimmedContent = submittedDraft.trim();
    const currentSessionToken = sessionToken;
    const isCurrentSession = () => activeChatSessionRef.current === currentSessionToken;

    let destination = room;
    const recipientBotIds = groupMode
      ? (destination?.memberBotIds ?? []).filter((botId) => {
          const bot = botsById.get(botId);
          return (
            bot?.status === "active" &&
            submittedDraft.toLocaleLowerCase().includes(`@${bot.name.toLocaleLowerCase()}`)
          );
        })
      : selected === undefined
        ? []
        : [selected.botId];

    setLastSendFailed(false);
    setReactionState((prev) => ({ active: null, nextNonce: prev.nextNonce }));
    setSendingTargetBotIds(recipientBotIds);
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
        if (!isCurrentSession()) return;
        setSending(false);
        setSendingTargetBotIds(null);
        setLastSendFailed(true);
        return;
      }
      destination = created.value;
      refreshRooms();
    }
    if (!destination) {
      if (!isCurrentSession()) return;
      setSending(false);
      setSendingTargetBotIds(null);
      setLastSendFailed(true);
      return;
    }
    const result = await post({
      environmentId,
      input: {
        roomId: destination.roomId,
        senderType: "user",
        senderId: "user",
        recipientBotIds,
        content: trimmedContent,
      },
    });
    if (!isCurrentSession()) return;
    setSending(false);
    setSendingTargetBotIds(null);
    if (result._tag === "Success") {
      setDraft((current) => (current === submittedDraft ? "" : current));
      setReactionState((prev) => ({
        active: {
          kind: "talk",
          targetBotIds: recipientBotIds,
          nonce: prev.nextNonce,
        },
        nextNonce: prev.nextNonce + 1,
      }));
      messages.refresh();
      refreshRooms();
    } else {
      setLastSendFailed(true);
    }
  };

  const escalateMessage = async (message: BotGroupMessage) => {
    if (!canEscalate || escalating) return;
    const currentSessionToken = sessionToken;
    const isCurrentSession = () => activeChatSessionRef.current === currentSessionToken;
    const targetBotIds = message.recipientBotIds.length > 0 ? message.recipientBotIds : null;

    setLastSendFailed(false);
    setEscalatingTargetBotIds(targetBotIds);
    setEscalating(true);
    const result = await escalate({
      environmentId,
      input: {
        roomId: message.roomId,
        messageId: message.messageId,
        authorizedBy: "user",
        goal: message.content,
      },
    });
    if (!isCurrentSession()) return;
    setEscalating(false);
    setEscalatingTargetBotIds(null);
    if (result._tag === "Success") {
      setReactionState((prev) => ({
        active: {
          kind: "dash",
          targetBotIds,
          nonce: prev.nextNonce,
        },
        nextNonce: prev.nextNonce + 1,
      }));
      messages.refresh();
      void navigate({ to: "/swarm", search: { runId: result.value.swarmRunId } });
    } else {
      setLastSendFailed(true);
    }
  };

  return (
    <div ref={attachSession} className="flex min-h-0 flex-1 flex-col">
      <span
        hidden
        aria-hidden="true"
        ref={(node) => {
          if (node !== null) liveStatePublisher.publish(environmentId, publishedLiveEntries);
        }}
      />
      {activeReaction ? (
        <ReactionExpiryTimer
          key={activeReaction.nonce}
          onMount={
            activeReaction.celebrationId !== undefined
              ? () => onCelebrationConsumed(activeReaction.celebrationId!)
              : undefined
          }
          onExpire={() => {
            if (activeChatSessionRef.current !== sessionToken) return;
            setReactionState((prev) =>
              prev.active?.nonce === activeReaction.nonce
                ? { active: null, nextNonce: prev.nextNonce }
                : prev,
            );
          }}
        />
      ) : null}
      <BotsWorkspaceHeader
        selected={selected}
        groupMode={groupMode}
        preview={preview}
        providers={providers}
        liveState={liveWorkspaceState}
        replayKey={directReplayKey}
        actions={headerActions}
      />
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card/50 px-4 py-2">
        {groupMode ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Select<BotGroupRoomId>
                value={room?.roomId ?? null}
                onValueChange={(next) => onRoomChange(next)}
              >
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
              {roomMembers.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5" data-group-bot-states="">
                  {roomMembers.map((bot) => {
                    const { state: memberState, replayKey: memberReplayKey } =
                      deriveMemberLiveState(bot);
                    return (
                      <span
                        key={bot.botId}
                        className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/80 px-2 py-0.5 text-xs text-muted-foreground"
                      >
                        <BotAvatar
                          key={`${bot.botId}-${memberState}-${memberReplayKey}`}
                          avatar={bot.avatar}
                          detail="compact"
                          state={memberState}
                          className="size-4"
                        />
                        <span className="max-w-24 truncate">{bot.name}</span>
                      </span>
                    );
                  })}
                </div>
              ) : null}
            </div>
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
          <div className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex min-w-0 items-center gap-2">
              <FolderIcon className="size-3.5 shrink-0" />
              <span className="truncate">{targetProject?.title ?? gt`No project available`}</span>
            </div>
            {messageList.length > 0 && selected ? (
              <BotAvatar
                key={`${selected.botId}-${liveWorkspaceState}-${directReplayKey}`}
                avatar={preview?.avatar ?? selected.avatar ?? DEFAULT_BOT_AVATAR}
                detail="compact"
                state={liveWorkspaceState}
                interactive={selected.status !== "disabled"}
                className="size-5"
              />
            ) : null}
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
          <Select<ProjectId> value={targetProject?.id ?? null} onValueChange={onProjectChange}>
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
          {!messageList.length ? (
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
                  state={liveWorkspaceState}
                  replayKey={directReplayKey}
                  gaze={chatGaze}
                  sizeClass="size-20"
                  onPoke={() => {
                    setLastSendFailed(false);
                    setReactionState((prev) => ({
                      active: {
                        kind: prev.active?.kind === "bounce" ? "happy" : "bounce",
                        targetBotIds: null,
                        nonce: prev.nextNonce,
                      },
                      nextNonce: prev.nextNonce + 1,
                    }));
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
                {chatDriverLabel || chatModel ? (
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
                ) : null}
              </div>
            )
          ) : null}
          {messageList.map((message) => {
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
                        <BotAvatar
                          avatar={bot.avatar}
                          detail="compact"
                          state={bot.status === "disabled" ? "error" : "idle"}
                          className="size-4"
                        />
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
                        detail="compact"
                        interactive={sender.status !== "disabled"}
                        state={sender.status === "disabled" ? "error" : "idle"}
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
                        disabled={
                          !canEscalate ||
                          escalating ||
                          (!groupMode && selected?.status === "disabled")
                        }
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
            onFocus={() => {
              setComposerFocused(true);
              if (activeReaction) {
                setReactionState((prev) => ({ active: null, nextNonce: prev.nextNonce }));
              }
            }}
            onBlur={() => setComposerFocused(false)}
            onChange={(event) => {
              setDraft(event.target.value);
              if (lastSendFailed) setLastSendFailed(false);
              if (activeReaction) {
                setReactionState((prev) => ({ active: null, nextNonce: prev.nextNonce }));
              }
            }}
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
    </div>
  );
}

export function BotWorkspace({
  environmentId,
  selected,
  bots,
  providers,
  hasLoadedProviders,
  projects,
  preview,
  groupMode,
  creating,
  canCreate,
  onCreate,
  headerActions,
  saveCelebration,
  onCelebrationConsumed,
}: {
  readonly environmentId: EnvironmentId;
  readonly selected: BotDefinition | undefined;
  readonly bots: readonly BotDefinition[];
  readonly providers: readonly ServerProvider[];
  readonly hasLoadedProviders: boolean;
  readonly projects: readonly BotWorkspaceProject[];
  readonly preview: BotDraftPreview | null;
  readonly groupMode: boolean;
  readonly creating: boolean;
  readonly canCreate: boolean;
  readonly onCreate: () => void;
  readonly headerActions: ReactNode;
  readonly saveCelebration: BotSaveCelebration | null;
  readonly onCelebrationConsumed: (celebrationId: number) => void;
}) {
  const [roomId, setRoomId] = useState<BotGroupRoomId | null>(null);
  const [projectId, setProjectId] = useState<ProjectId | null>(null);
  const activeChatSessionRef = useRef<symbol | null>(null);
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

  if (!groupMode && (!selected || creating)) {
    return (
      <>
        <BotsWorkspaceHeader
          selected={selected}
          groupMode={false}
          preview={preview}
          providers={providers}
          liveState={selected?.status === "disabled" ? "error" : "idle"}
          replayKey={0}
          actions={headerActions}
        />
        <BotSetupStage
          creating={creating}
          canCreate={canCreate}
          providers={providers}
          preview={preview}
          onCreate={onCreate}
        />
      </>
    );
  }

  const chatContextKey = groupMode
    ? `group:${room?.roomId ?? "none"}`
    : `direct:${selected?.botId ?? "none"}:${targetProject?.id ?? "none"}`;

  return (
    <BotChatSession
      key={chatContextKey}
      environmentId={environmentId}
      selected={selected}
      bots={bots}
      providers={providers}
      hasLoadedProviders={hasLoadedProviders}
      projects={projects}
      targetProject={targetProject}
      onProjectChange={setProjectId}
      room={room}
      groupRooms={groupRooms}
      onRoomChange={setRoomId}
      refreshRooms={roomsQuery.refresh}
      preview={preview}
      groupMode={groupMode}
      headerActions={headerActions}
      saveCelebration={saveCelebration}
      onCelebrationConsumed={onCelebrationConsumed}
      activeChatSessionRef={activeChatSessionRef}
    />
  );
}
