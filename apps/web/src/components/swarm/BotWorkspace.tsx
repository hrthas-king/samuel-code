import { useAtomValue } from "@effect/atom-react";
import type {
  BotDefinition,
  BotGroupMessage,
  BotGroupRoomId,
  EnvironmentId,
  ProjectId,
  SwarmRunId,
} from "@samuel/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { ArrowUpIcon, FileTextIcon, FolderIcon, NetworkIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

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
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { BotAvatar } from "./BotAvatar";
import type { BotWorkspaceProject } from "./BotContextPanel";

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
  projects,
  groupMode,
  creating,
  canCreate,
  onCreate,
}: {
  readonly environmentId: EnvironmentId;
  readonly selected: BotDefinition | undefined;
  readonly bots: readonly BotDefinition[];
  readonly projects: readonly BotWorkspaceProject[];
  readonly groupMode: boolean;
  readonly creating: boolean;
  readonly canCreate: boolean;
  readonly onCreate: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const [roomId, setRoomId] = useState<BotGroupRoomId | null>(null);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [projectId, setProjectId] = useState<ProjectId | null>(null);
  const [maxWakes, setMaxWakes] = useState("3");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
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
      <div className="grid min-h-0 flex-1 place-items-center p-6">
        <div className="max-w-sm space-y-3 rounded-2xl border border-border bg-card p-6 text-center">
          <BotAvatar className="mx-auto size-12" />
          <h2 className="text-lg font-semibold">
            {creating ? gt`Set up your Bot` : gt`Create a Bot`}
          </h2>
          <p className="text-sm text-muted-foreground">
            <T>Choose a Harness and model, then set the memory and skills this Bot should use.</T>
          </p>
          {!creating ? (
            <Button disabled={!canCreate} onClick={onCreate}>
              <PlusIcon />
              <T>Add Bot</T>
            </Button>
          ) : null}
        </div>
      </div>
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
            <p className="self-center pt-4 text-sm text-muted-foreground">
              {groupMode
                ? gt`Post a message mentioning @BotName to coordinate.`
                : gt`Send a message to start this Bot's activity.`}
            </p>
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
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                      <BotAvatar avatar={sender.avatar} className="size-5" />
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
