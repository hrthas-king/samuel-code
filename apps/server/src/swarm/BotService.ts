// @effect-diagnostics-next-line nodeBuiltinImport:off -- UUID allocation for durable Bot/Memory/Skill/Group records.
import * as NodeCrypto from "node:crypto";
import {
  type BotDefinition,
  type BotFrozenBinding,
  type BotGroupCreateRoomInput,
  type BotGroupMessage,
  BotGroupMessageId,
  type BotGroupPostMessageInput,
  type BotGroupRoom,
  BotGroupRoomId,
  BotId,
  type BotMemoryEntry,
  BotMemoryId,
  type BotMemoryQueryInput,
  type BotMemoryUpsertInput,
  type BotSetStatusInput,
  type BotSkillEntry,
  BotSkillId,
  type BotSkillUpsertInput,
  type BotUpsertInput,
  IsoDateTime,
  type ProjectId,
  SwarmRequestError,
  type SwarmRunId,
} from "@samuel/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { canBotReadMemory, redactSecrets, sha256Text } from "./SwarmGuard.ts";
import * as SwarmStore from "./SwarmStore.ts";

const nowIso = (): IsoDateTime => IsoDateTime.make(DateTime.formatIso(DateTime.nowUnsafe()));

function sameBindingOptions(
  a: ReadonlyArray<{ readonly id: string; readonly value: string | boolean }> | undefined,
  b: ReadonlyArray<{ readonly id: string; readonly value: string | boolean }> | undefined,
): boolean {
  const left = a ?? [];
  const right = b ?? [];
  if (left.length !== right.length) return false;
  return left.every(
    (entry, idx) => entry.id === right[idx]?.id && entry.value === right[idx]?.value,
  );
}

export function freezeBotBinding(bot: BotDefinition): BotFrozenBinding {
  return {
    botId: bot.botId,
    name: bot.name,
    role: bot.role,
    bindingVersion: bot.bindingVersion,
    instructionsVersion: bot.instructionsVersion,
    providerInstanceId: bot.defaultBinding.providerInstanceId,
    driverKind: bot.defaultBinding.driverKind,
    model: bot.defaultBinding.model,
    ...(bot.defaultBinding.options === undefined ? {} : { options: bot.defaultBinding.options }),
    allowedProjectIds: [...bot.allowedProjectIds],
    writablePaths: [...bot.writablePaths],
    memoryScopes: [...bot.memoryScopes],
    ...(bot.instructions ? { instructions: redactSecrets(bot.instructions).text } : {}),
    ...(bot.skillBindings ? { skillBindings: bot.skillBindings } : {}),
  };
}

export interface BotServiceShape {
  readonly listBots: (
    includeDisabled?: boolean,
  ) => Effect.Effect<ReadonlyArray<BotDefinition>, SwarmRequestError>;
  readonly getBot: (botId: BotId) => Effect.Effect<BotDefinition, SwarmRequestError>;
  readonly upsertBot: (input: BotUpsertInput) => Effect.Effect<BotDefinition, SwarmRequestError>;
  readonly setBotStatus: (
    input: BotSetStatusInput,
  ) => Effect.Effect<BotDefinition, SwarmRequestError>;

  readonly listMemories: (
    input: BotMemoryQueryInput,
  ) => Effect.Effect<ReadonlyArray<BotMemoryEntry>, SwarmRequestError>;
  readonly upsertMemory: (
    input: BotMemoryUpsertInput,
  ) => Effect.Effect<BotMemoryEntry, SwarmRequestError>;

  readonly listSkills: (
    botId?: BotId,
  ) => Effect.Effect<ReadonlyArray<BotSkillEntry>, SwarmRequestError>;
  readonly upsertSkill: (
    input: BotSkillUpsertInput,
  ) => Effect.Effect<BotSkillEntry, SwarmRequestError>;

  readonly listGroupRooms: (
    projectId?: ProjectId,
  ) => Effect.Effect<ReadonlyArray<BotGroupRoom>, SwarmRequestError>;
  readonly createGroupRoom: (
    input: BotGroupCreateRoomInput,
  ) => Effect.Effect<BotGroupRoom, SwarmRequestError>;
  readonly listGroupMessages: (
    roomId: BotGroupRoomId,
  ) => Effect.Effect<ReadonlyArray<BotGroupMessage>, SwarmRequestError>;
  readonly postGroupMessage: (
    input: BotGroupPostMessageInput,
  ) => Effect.Effect<BotGroupMessage, SwarmRequestError>;
  readonly markGroupMessageEscalated: (input: {
    readonly messageId: BotGroupMessageId;
    readonly swarmRunId: SwarmRunId;
    readonly authorizedBy: string;
  }) => Effect.Effect<BotGroupMessage, SwarmRequestError>;
}

export class BotService extends Context.Service<BotService, BotServiceShape>()(
  "samuel/swarm/BotService",
) {}

export const layer: Layer.Layer<BotService, never, SwarmStore.SwarmStore> = Layer.effect(
  BotService,
  Effect.gen(function* () {
    const store = yield* SwarmStore.SwarmStore;

    const getBot = Effect.fn("BotService.getBot")(function* (botId: BotId) {
      const bot = yield* store.getBot(botId);
      if (bot === null) {
        return yield* new SwarmRequestError({
          code: "not_found",
          message: `Bot '${botId}' does not exist.`,
        });
      }
      return bot;
    });

    return BotService.of({
      listBots: Effect.fn("BotService.listBots")(function* (includeDisabled = true) {
        return yield* store.listBots(includeDisabled);
      }),

      getBot,

      upsertBot: Effect.fn("BotService.upsertBot")(function* (input) {
        const now = nowIso();
        const existing = input.botId !== undefined ? yield* store.getBot(input.botId) : null;
        const botId = input.botId ?? BotId.make(`bot:${NodeCrypto.randomUUID()}`);

        const allowedProviders = input.allowedProviderInstanceIds ?? [
          input.defaultBinding.providerInstanceId,
        ];
        if (!allowedProviders.includes(input.defaultBinding.providerInstanceId)) {
          return yield* new SwarmRequestError({
            code: "invalid_request",
            message: `Default provider instance '${input.defaultBinding.providerInstanceId}' must be included in allowedProviderInstanceIds.`,
          });
        }

        const instructions = input.instructions ?? existing?.instructions ?? "";
        const groupName = input.groupName?.trim() ?? existing?.groupName;
        const avatar = input.avatar ?? existing?.avatar;
        const skillBindings = input.skillBindings ?? existing?.skillBindings;
        const instructionsChanged = existing !== null && existing.instructions !== instructions;
        const bindingChanged =
          existing !== null &&
          (existing.defaultBinding.providerInstanceId !== input.defaultBinding.providerInstanceId ||
            existing.defaultBinding.driverKind !== input.defaultBinding.driverKind ||
            existing.defaultBinding.model !== input.defaultBinding.model ||
            !sameBindingOptions(existing.defaultBinding.options, input.defaultBinding.options));

        const instructionsVersion =
          existing === null
            ? 1
            : instructionsChanged
              ? existing.instructionsVersion + 1
              : existing.instructionsVersion;
        const bindingVersion =
          existing === null
            ? 1
            : bindingChanged
              ? existing.bindingVersion + 1
              : existing.bindingVersion;

        const nextHistory =
          existing === null
            ? [
                {
                  version: 1,
                  binding: input.defaultBinding,
                  instructionsVersion: 1,
                  changedAt: now,
                  ...(input.note === undefined ? {} : { note: input.note }),
                },
              ]
            : bindingChanged || instructionsChanged
              ? [
                  ...existing.bindingHistory,
                  {
                    version: bindingVersion,
                    binding: input.defaultBinding,
                    instructionsVersion,
                    changedAt: now,
                    ...(input.note === undefined ? {} : { note: input.note }),
                  },
                ]
              : existing.bindingHistory;

        const bot: BotDefinition = {
          botId,
          name: input.name,
          role: input.role,
          status: existing?.status ?? "active",
          ...(groupName === undefined ? {} : { groupName }),
          ...(avatar === undefined ? {} : { avatar }),
          ...(skillBindings === undefined ? {} : { skillBindings }),
          description: input.description ?? existing?.description ?? "",
          instructions,
          instructionsVersion,
          bindingVersion,
          defaultBinding: input.defaultBinding,
          allowedProviderInstanceIds: [...allowedProviders],
          allowedProjectIds: [...(input.allowedProjectIds ?? existing?.allowedProjectIds ?? [])],
          writablePaths: [...(input.writablePaths ?? existing?.writablePaths ?? [])],
          memoryScopes: [
            ...(input.memoryScopes ?? existing?.memoryScopes ?? ["bot_private", "project_shared"]),
          ],
          bindingHistory: nextHistory,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };

        yield* store.saveBot(bot);
        return bot;
      }),

      setBotStatus: Effect.fn("BotService.setBotStatus")(function* (input) {
        const existing = yield* getBot(input.botId);
        const updated: BotDefinition = {
          ...existing,
          status: input.status,
          updatedAt: nowIso(),
        };
        yield* store.saveBot(updated);
        return updated;
      }),

      listMemories: Effect.fn("BotService.listMemories")(function* (input) {
        const all = yield* store.listMemories();
        const search = input.query?.trim().toLowerCase();
        return all.filter((entry) => {
          if (input.scope !== undefined && entry.scope !== input.scope) return false;
          if (
            !canBotReadMemory(entry, {
              requesterBotId: input.requesterBotId,
              projectId: input.projectId,
            })
          ) {
            return false;
          }
          if (search && search.length > 0) {
            return (
              entry.title.toLowerCase().includes(search) ||
              entry.content.toLowerCase().includes(search) ||
              entry.tags.some((tag) => tag.toLowerCase().includes(search))
            );
          }
          return true;
        });
      }),

      upsertMemory: Effect.fn("BotService.upsertMemory")(function* (input) {
        const now = nowIso();
        const existing =
          input.memoryId !== undefined ? yield* store.getMemory(input.memoryId) : null;
        if (input.scope === "bot_private" && !input.ownerBotId) {
          return yield* new SwarmRequestError({
            code: "invalid_request",
            message: "bot_private memory entries require ownerBotId.",
          });
        }
        if (input.scope === "project_shared" && !input.projectId) {
          return yield* new SwarmRequestError({
            code: "invalid_request",
            message: "project_shared memory entries require projectId.",
          });
        }
        const entry: BotMemoryEntry = {
          memoryId: input.memoryId ?? BotMemoryId.make(`mem:${NodeCrypto.randomUUID()}`),
          scope: input.scope,
          ownerBotId: input.ownerBotId ?? null,
          projectId: input.projectId ?? null,
          title: input.title,
          content: redactSecrets(input.content).text,
          source: input.source,
          version: existing ? existing.version + 1 : 1,
          tags: [...(input.tags ?? existing?.tags ?? [])],
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        yield* store.saveMemory(entry);
        return entry;
      }),

      listSkills: Effect.fn("BotService.listSkills")(function* (botId) {
        return yield* store.listSkills(botId);
      }),

      upsertSkill: Effect.fn("BotService.upsertSkill")(function* (input) {
        yield* getBot(input.botId);
        const now = nowIso();
        const existingAll = yield* store.listSkills(input.botId);
        const existing =
          input.skillId !== undefined
            ? existingAll.find((skill) => skill.skillId === input.skillId)
            : undefined;
        const skill: BotSkillEntry = {
          skillId: input.skillId ?? BotSkillId.make(`skill:${NodeCrypto.randomUUID()}`),
          botId: input.botId,
          name: input.name,
          version: existing ? existing.version + 1 : 1,
          description: input.description ?? existing?.description ?? "",
          content: redactSecrets(input.content).text,
          enabled: input.enabled ?? existing?.enabled ?? true,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        yield* store.saveSkill(skill);
        return skill;
      }),

      listGroupRooms: Effect.fn("BotService.listGroupRooms")(function* (projectId) {
        return yield* store.listGroupRooms(projectId);
      }),

      createGroupRoom: Effect.fn("BotService.createGroupRoom")(function* (input) {
        const memberBotIds = [...new Set(input.memberBotIds)];
        const directBotId = input.directBotId;
        if (
          directBotId !== undefined &&
          (memberBotIds.length !== 1 || memberBotIds[0] !== directBotId)
        ) {
          return yield* new SwarmRequestError({
            code: "invalid_request",
            message: "A direct Bot room must have exactly one matching Bot.",
          });
        }
        for (const botId of memberBotIds) {
          const bot = yield* getBot(botId);
          if (bot.status !== "active") {
            return yield* new SwarmRequestError({
              code: "bot_disabled",
              message: `Disabled bot '${bot.name}' (${bot.botId}) cannot join a group room.`,
            });
          }
          if (
            directBotId === botId &&
            bot.allowedProjectIds.length &&
            !bot.allowedProjectIds.includes(input.projectId)
          ) {
            return yield* new SwarmRequestError({
              code: "permission_denied",
              message: `Project is unavailable for Bot '${bot.name}'.`,
            });
          }
        }
        const projectKey = `${input.projectId.length}:${input.projectId}`;
        const roomKey =
          directBotId === undefined
            ? NodeCrypto.randomUUID()
            : `direct:${sha256Text(projectKey + directBotId)}`;
        const roomId = BotGroupRoomId.make(`room:${roomKey}`);
        if (directBotId !== undefined) {
          const existing = yield* store.getGroupRoom(roomId);
          if (existing) return existing;
        }
        const now = nowIso();
        const room: BotGroupRoom = {
          roomId,
          projectId: input.projectId,
          name: input.name,
          memberBotIds,
          ...(directBotId === undefined ? {} : { directBotId }),
          maxWakesPerTurn: input.maxWakesPerTurn ?? 3,
          createdAt: now,
          updatedAt: now,
        };
        yield* store.saveGroupRoom(room);
        return room;
      }),

      listGroupMessages: Effect.fn("BotService.listGroupMessages")(function* (roomId) {
        const room = yield* store.getGroupRoom(roomId);
        if (!room) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Group room '${roomId}' not found.`,
          });
        }
        return yield* store.listGroupMessages(roomId);
      }),

      postGroupMessage: Effect.fn("BotService.postGroupMessage")(function* (input) {
        const room = yield* store.getGroupRoom(input.roomId);
        if (!room) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Group room '${input.roomId}' not found.`,
          });
        }
        const wakeDepth = input.wakeDepth ?? 0;
        if (input.senderType === "bot" && wakeDepth > room.maxWakesPerTurn) {
          return yield* new SwarmRequestError({
            code: "budget_exceeded",
            message: `Bot wake depth ${wakeDepth} exceeds group room limit (${room.maxWakesPerTurn}). Human message required to continue.`,
          });
        }
        const recipientBotIds = (input.recipientBotIds ?? []).filter((botId) =>
          room.memberBotIds.includes(botId),
        );
        const scrubbed = redactSecrets(input.content);
        const message: BotGroupMessage = {
          messageId: BotGroupMessageId.make(`gmsg:${NodeCrypto.randomUUID()}`),
          roomId: input.roomId,
          senderType: input.senderType,
          senderId: input.senderId,
          recipientBotIds,
          content: scrubbed.text,
          wakeDepth,
          escalatedSwarmRunId: null,
          escalationAuthorizedBy: null,
          createdAt: nowIso(),
        };
        yield* store.saveGroupMessage(message);
        return message;
      }),

      markGroupMessageEscalated: Effect.fn("BotService.markGroupMessageEscalated")(
        function* (input) {
          const existing = yield* store.getGroupMessage(input.messageId);
          if (!existing) {
            return yield* new SwarmRequestError({
              code: "not_found",
              message: `Group message '${input.messageId}' not found.`,
            });
          }
          const updated: BotGroupMessage = {
            ...existing,
            escalatedSwarmRunId: input.swarmRunId,
            escalationAuthorizedBy: input.authorizedBy,
          };
          yield* store.saveGroupMessage(updated);
          return updated;
        },
      ),
    });
  }),
);
