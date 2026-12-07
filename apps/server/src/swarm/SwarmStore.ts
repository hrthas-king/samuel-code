import {
  BotDefinition,
  BotGroupMessage,
  BotGroupRoom,
  type BotGroupRoomId,
  type BotId,
  BotMemoryEntry,
  BotSkillEntry,
  GraphWorkflowDefinition,
  type GraphWorkflowId,
  GraphWorkflowRun,
  type GraphWorkflowRunId,
  type ProjectId,
  RemoteSwarmDispatch,
  RemoteSwarmNode,
  type RemoteSwarmNodeId,
  type SwarmApprovalId,
  SwarmApprovalRequest,
  SwarmCandidateProposal,
  SwarmEvalDataset,
  type SwarmEvalDatasetId,
  SwarmEvalRun,
  SwarmHandoffPackage,
  type SwarmProposalId,
  SwarmRequestError,
  SwarmRoutine,
  type SwarmRoutineId,
  SwarmRoutineTriggerRecord,
  type SwarmRunDetail,
  type SwarmRunId,
  SwarmRunStatus,
  SwarmLimits,
  SwarmPermissions,
  BotFrozenBinding,
  SwarmTaskNode,
  type SwarmTaskId,
  type ThreadId,
  IsoDateTime,
} from "@samuel/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

const SwarmRunRecordSchema = Schema.Struct({
  swarmRunId: Schema.String,
  projectId: Schema.String,
  workspaceRoot: Schema.String,
  parentThreadId: Schema.NullOr(Schema.String),
  title: Schema.String,
  goal: Schema.String,
  acceptanceCriteria: Schema.NullOr(Schema.String),
  testCommand: Schema.NullOr(Schema.String),
  status: SwarmRunStatus,
  baseCommitSha: Schema.NullOr(Schema.String),
  frozenTestHashes: Schema.Record(Schema.String, Schema.String),
  limits: SwarmLimits,
  permissions: SwarmPermissions,
  frozenBots: Schema.Array(BotFrozenBinding),
  coordinatorBotId: Schema.NullOr(Schema.String),
  reviewerBotId: Schema.NullOr(Schema.String),
  appVersion: Schema.String,
  observableCostUsd: Schema.NullOr(Schema.Number),
  stopReason: Schema.NullOr(Schema.String),
  createdAt: IsoDateTime,
  startedAt: Schema.NullOr(IsoDateTime),
  completedAt: Schema.NullOr(IsoDateTime),
  deadlineAt: Schema.NullOr(IsoDateTime),
});
export type SwarmRunRecord = typeof SwarmRunRecordSchema.Type;

const mapStoreError = (operation: string) => (cause: unknown) =>
  new SwarmRequestError({
    code: "internal_error",
    message: `Swarm persistence failed during ${operation}.`,
    detail: cause instanceof Error ? cause.message : String(cause),
  });

const decodeJson = <S extends Schema.Top>(schema: S, raw: string, label: string) =>
  Schema.decodeEffect(Schema.fromJsonString(schema))(raw).pipe(
    Effect.mapError(mapStoreError(`decode:${label}`)),
  );

const encodeJson = (value: unknown): string => JSON.stringify(value);

const BotProfile = Schema.Struct({
  groupName: BotDefinition.fields.groupName,
  avatar: BotDefinition.fields.avatar,
  skillBindings: BotDefinition.fields.skillBindings,
});
type StoredBot = { readonly payload_json: string; readonly profile_json: string };
const decodeBot = Effect.fnUntraced(function* (row: StoredBot) {
  const bot = yield* decodeJson(BotDefinition, row.payload_json, "BotDefinition");
  const profile = yield* decodeJson(BotProfile, row.profile_json, "BotProfile");
  return { ...bot, ...profile };
});

export interface SwarmStoreShape {
  // Command receipts (idempotency)
  readonly getReceipt: (
    receiptKey: string,
  ) => Effect.Effect<
    { readonly operation: string; readonly resultId: string } | null,
    SwarmRequestError
  >;
  readonly putReceipt: (input: {
    readonly receiptKey: string;
    readonly operation: string;
    readonly resultId: string;
    readonly createdAt: string;
  }) => Effect.Effect<void, SwarmRequestError>;

  readonly listBots: (
    includeDisabled: boolean,
  ) => Effect.Effect<ReadonlyArray<BotDefinition>, SwarmRequestError>;
  readonly getBot: (botId: BotId) => Effect.Effect<BotDefinition | null, SwarmRequestError>;
  readonly saveBot: (bot: BotDefinition) => Effect.Effect<void, SwarmRequestError>;

  // Memories & Skills (v0.3)
  readonly listMemories: () => Effect.Effect<ReadonlyArray<BotMemoryEntry>, SwarmRequestError>;
  readonly getMemory: (memoryId: string) => Effect.Effect<BotMemoryEntry | null, SwarmRequestError>;
  readonly saveMemory: (entry: BotMemoryEntry) => Effect.Effect<void, SwarmRequestError>;
  readonly listSkills: (
    botId?: BotId,
  ) => Effect.Effect<ReadonlyArray<BotSkillEntry>, SwarmRequestError>;
  readonly saveSkill: (skill: BotSkillEntry) => Effect.Effect<void, SwarmRequestError>;

  // Group Chat (v0.3)
  readonly listGroupRooms: (
    projectId?: ProjectId,
  ) => Effect.Effect<ReadonlyArray<BotGroupRoom>, SwarmRequestError>;
  readonly getGroupRoom: (
    roomId: BotGroupRoomId,
  ) => Effect.Effect<BotGroupRoom | null, SwarmRequestError>;
  readonly saveGroupRoom: (room: BotGroupRoom) => Effect.Effect<void, SwarmRequestError>;
  readonly listGroupMessages: (
    roomId: BotGroupRoomId,
  ) => Effect.Effect<ReadonlyArray<BotGroupMessage>, SwarmRequestError>;
  readonly getGroupMessage: (
    messageId: string,
  ) => Effect.Effect<BotGroupMessage | null, SwarmRequestError>;
  readonly saveGroupMessage: (message: BotGroupMessage) => Effect.Effect<void, SwarmRequestError>;

  // Swarm Runs, Tasks, Approvals, Handoffs
  readonly listSwarmRunRecords: (filter?: {
    readonly projectId?: ProjectId | undefined;
    readonly parentThreadId?: ThreadId | undefined;
  }) => Effect.Effect<ReadonlyArray<SwarmRunRecord>, SwarmRequestError>;
  readonly getSwarmRunRecord: (
    swarmRunId: SwarmRunId,
  ) => Effect.Effect<SwarmRunRecord | null, SwarmRequestError>;
  readonly findSwarmRunByThreadId: (
    threadId: ThreadId,
  ) => Effect.Effect<SwarmRunRecord | null, SwarmRequestError>;
  readonly saveSwarmRunRecord: (
    record: SwarmRunRecord,
    updatedAt: string,
  ) => Effect.Effect<void, SwarmRequestError>;
  readonly listSwarmTasks: (
    swarmRunId: SwarmRunId,
  ) => Effect.Effect<ReadonlyArray<SwarmTaskNode>, SwarmRequestError>;
  readonly providerDispatchState: (
    instanceId: string,
  ) => Effect.Effect<
    { readonly active: number; readonly retryAt: string | null },
    SwarmRequestError
  >;
  readonly getSwarmTask: (
    taskId: SwarmTaskId,
  ) => Effect.Effect<SwarmTaskNode | null, SwarmRequestError>;
  readonly saveSwarmTask: (
    task: SwarmTaskNode,
    updatedAt: string,
  ) => Effect.Effect<void, SwarmRequestError>;
  readonly listSwarmApprovals: (
    swarmRunId: SwarmRunId,
  ) => Effect.Effect<ReadonlyArray<SwarmApprovalRequest>, SwarmRequestError>;
  readonly getSwarmApproval: (
    approvalId: SwarmApprovalId,
  ) => Effect.Effect<SwarmApprovalRequest | null, SwarmRequestError>;
  readonly saveSwarmApproval: (
    approval: SwarmApprovalRequest,
  ) => Effect.Effect<void, SwarmRequestError>;
  readonly listSwarmHandoffs: (
    swarmRunId: SwarmRunId,
  ) => Effect.Effect<ReadonlyArray<SwarmHandoffPackage>, SwarmRequestError>;
  readonly saveSwarmHandoff: (
    handoff: SwarmHandoffPackage,
  ) => Effect.Effect<void, SwarmRequestError>;
  readonly getSwarmRunDetail: (
    swarmRunId: SwarmRunId,
  ) => Effect.Effect<SwarmRunDetail | null, SwarmRequestError>;

  // Graph Workflows (v0.4)
  readonly listGraphWorkflows: (
    projectId?: ProjectId,
  ) => Effect.Effect<ReadonlyArray<GraphWorkflowDefinition>, SwarmRequestError>;
  readonly getGraphWorkflow: (
    workflowId: GraphWorkflowId,
  ) => Effect.Effect<GraphWorkflowDefinition | null, SwarmRequestError>;
  readonly saveGraphWorkflow: (
    wf: GraphWorkflowDefinition,
  ) => Effect.Effect<void, SwarmRequestError>;
  readonly listGraphWorkflowRuns: (
    workflowId?: GraphWorkflowId,
  ) => Effect.Effect<ReadonlyArray<GraphWorkflowRun>, SwarmRequestError>;
  readonly getGraphWorkflowRun: (
    runId: GraphWorkflowRunId,
  ) => Effect.Effect<GraphWorkflowRun | null, SwarmRequestError>;
  readonly saveGraphWorkflowRun: (run: GraphWorkflowRun) => Effect.Effect<void, SwarmRequestError>;

  // Routines (v0.5)
  readonly listRoutines: (
    projectId?: ProjectId,
  ) => Effect.Effect<ReadonlyArray<SwarmRoutine>, SwarmRequestError>;
  readonly getRoutine: (
    routineId: SwarmRoutineId,
  ) => Effect.Effect<SwarmRoutine | null, SwarmRequestError>;
  readonly saveRoutine: (routine: SwarmRoutine) => Effect.Effect<void, SwarmRequestError>;
  readonly getRoutineTrigger: (
    routineId: SwarmRoutineId,
    triggerKey: string,
  ) => Effect.Effect<SwarmRoutineTriggerRecord | null, SwarmRequestError>;
  readonly listRoutineTriggers: (
    routineId: SwarmRoutineId,
  ) => Effect.Effect<ReadonlyArray<SwarmRoutineTriggerRecord>, SwarmRequestError>;
  readonly saveRoutineTrigger: (
    record: SwarmRoutineTriggerRecord,
  ) => Effect.Effect<void, SwarmRequestError>;

  // Remote Workers (v0.6)
  readonly listRemoteNodes: () => Effect.Effect<ReadonlyArray<RemoteSwarmNode>, SwarmRequestError>;
  readonly getRemoteNode: (
    nodeId: RemoteSwarmNodeId,
  ) => Effect.Effect<RemoteSwarmNode | null, SwarmRequestError>;
  readonly saveRemoteNode: (
    node: RemoteSwarmNode,
    updatedAt: string,
  ) => Effect.Effect<void, SwarmRequestError>;
  readonly listRemoteDispatches: (
    swarmRunId?: SwarmRunId,
  ) => Effect.Effect<ReadonlyArray<RemoteSwarmDispatch>, SwarmRequestError>;
  readonly saveRemoteDispatch: (
    dispatch: RemoteSwarmDispatch,
  ) => Effect.Effect<void, SwarmRequestError>;

  // Evals & Candidate Proposals (v0.7-v1.0)
  readonly listEvalDatasets: () => Effect.Effect<
    ReadonlyArray<SwarmEvalDataset>,
    SwarmRequestError
  >;
  readonly getEvalDataset: (
    datasetId: SwarmEvalDatasetId,
  ) => Effect.Effect<SwarmEvalDataset | null, SwarmRequestError>;
  readonly saveEvalDataset: (dataset: SwarmEvalDataset) => Effect.Effect<void, SwarmRequestError>;
  readonly listEvalRuns: () => Effect.Effect<ReadonlyArray<SwarmEvalRun>, SwarmRequestError>;
  readonly saveEvalRun: (run: SwarmEvalRun) => Effect.Effect<void, SwarmRequestError>;
  readonly listProposals: () => Effect.Effect<
    ReadonlyArray<SwarmCandidateProposal>,
    SwarmRequestError
  >;
  readonly getProposal: (
    proposalId: SwarmProposalId,
  ) => Effect.Effect<SwarmCandidateProposal | null, SwarmRequestError>;
  readonly saveProposal: (
    proposal: SwarmCandidateProposal,
  ) => Effect.Effect<void, SwarmRequestError>;
}

export class SwarmStore extends Context.Service<SwarmStore, SwarmStoreShape>()(
  "samuel/swarm/SwarmStore",
) {}

const decodeRoutineTriggerRecord = Schema.decodeUnknownEffect(SwarmRoutineTriggerRecord);

export const layer: Layer.Layer<SwarmStore, never, SqlClient.SqlClient> = Layer.effect(
  SwarmStore,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const listSwarmTasks = Effect.fn("SwarmStore.listSwarmTasks")(function* (
      swarmRunId: SwarmRunId,
    ) {
      const rows = yield* sql<{ readonly payload_json: string }>`
        SELECT payload_json FROM swarm_tasks WHERE swarm_run_id = ${swarmRunId} ORDER BY created_at ASC
      `.pipe(Effect.mapError(mapStoreError("listSwarmTasks")));
      return yield* Effect.forEach(rows, (row) =>
        decodeJson(SwarmTaskNode, row.payload_json, "SwarmTaskNode"),
      );
    });

    const listSwarmApprovals = Effect.fn("SwarmStore.listSwarmApprovals")(function* (
      swarmRunId: SwarmRunId,
    ) {
      const rows = yield* sql<{ readonly payload_json: string }>`
        SELECT payload_json FROM swarm_approvals WHERE swarm_run_id = ${swarmRunId} ORDER BY created_at ASC
      `.pipe(Effect.mapError(mapStoreError("listSwarmApprovals")));
      return yield* Effect.forEach(rows, (row) =>
        decodeJson(SwarmApprovalRequest, row.payload_json, "SwarmApprovalRequest"),
      );
    });

    const listSwarmHandoffs = Effect.fn("SwarmStore.listSwarmHandoffs")(function* (
      swarmRunId: SwarmRunId,
    ) {
      const rows = yield* sql<{ readonly payload_json: string }>`
        SELECT payload_json FROM swarm_handoffs WHERE swarm_run_id = ${swarmRunId} ORDER BY created_at ASC
      `.pipe(Effect.mapError(mapStoreError("listSwarmHandoffs")));
      return yield* Effect.forEach(rows, (row) =>
        decodeJson(SwarmHandoffPackage, row.payload_json, "SwarmHandoffPackage"),
      );
    });

    const getSwarmRunRecord = Effect.fn("SwarmStore.getSwarmRunRecord")(function* (
      swarmRunId: SwarmRunId,
    ) {
      const rows = yield* sql<{ readonly payload_json: string }>`
        SELECT payload_json FROM swarm_runs WHERE swarm_run_id = ${swarmRunId}
      `.pipe(Effect.mapError(mapStoreError("getSwarmRunRecord")));
      const row = rows[0];
      if (!row) return null;
      return yield* decodeJson(SwarmRunRecordSchema, row.payload_json, "SwarmRunRecord");
    });

    return SwarmStore.of({
      getReceipt: Effect.fn("SwarmStore.getReceipt")(function* (receiptKey) {
        const rows = yield* sql<{ readonly operation: string; readonly result_id: string }>`
          SELECT operation, result_id FROM swarm_command_receipts WHERE receipt_key = ${receiptKey}
        `.pipe(Effect.mapError(mapStoreError("getReceipt")));
        const row = rows[0];
        return row ? { operation: row.operation, resultId: row.result_id } : null;
      }),

      putReceipt: Effect.fn("SwarmStore.putReceipt")(function* (input) {
        yield* sql`
          INSERT OR IGNORE INTO swarm_command_receipts (receipt_key, operation, result_id, created_at)
          VALUES (${input.receiptKey}, ${input.operation}, ${input.resultId}, ${input.createdAt})
        `.pipe(Effect.mapError(mapStoreError("putReceipt")));
      }),

      listBots: Effect.fn("SwarmStore.listBots")(function* (includeDisabled) {
        const rows = includeDisabled
          ? yield* sql<StoredBot>`
              SELECT payload_json, profile_json FROM bots ORDER BY created_at ASC
            `.pipe(Effect.mapError(mapStoreError("listBots")))
          : yield* sql<StoredBot>`
              SELECT payload_json, profile_json FROM bots WHERE status = 'active' ORDER BY created_at ASC
            `.pipe(Effect.mapError(mapStoreError("listBots")));
        return yield* Effect.forEach(rows, decodeBot);
      }),

      getBot: Effect.fn("SwarmStore.getBot")(function* (botId) {
        const rows = yield* sql<StoredBot>`
          SELECT payload_json, profile_json FROM bots WHERE bot_id = ${botId}
        `.pipe(Effect.mapError(mapStoreError("getBot")));
        const row = rows[0];
        return row ? yield* decodeBot(row) : null;
      }),

      saveBot: Effect.fn("SwarmStore.saveBot")(function* (bot) {
        const { avatar, groupName, skillBindings, ...definition } = bot;
        yield* sql`
          INSERT INTO bots (bot_id, name, role, status, binding_version, instructions_version, payload_json, profile_json, created_at, updated_at)
          VALUES (${bot.botId}, ${bot.name}, ${bot.role}, ${bot.status}, ${bot.bindingVersion}, ${bot.instructionsVersion}, ${encodeJson(definition)}, ${encodeJson({ avatar, groupName, skillBindings })}, ${bot.createdAt}, ${bot.updatedAt})
          ON CONFLICT(bot_id) DO UPDATE SET
            name = excluded.name,
            role = excluded.role,
            status = excluded.status,
            binding_version = excluded.binding_version,
            instructions_version = excluded.instructions_version,
            payload_json = excluded.payload_json,
            profile_json = excluded.profile_json,
            updated_at = excluded.updated_at
        `.pipe(Effect.mapError(mapStoreError("saveBot")));
      }),

      listMemories: Effect.fn("SwarmStore.listMemories")(function* () {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM bot_memories ORDER BY updated_at DESC
        `.pipe(Effect.mapError(mapStoreError("listMemories")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(BotMemoryEntry, row.payload_json, "BotMemoryEntry"),
        );
      }),

      getMemory: Effect.fn("SwarmStore.getMemory")(function* (memoryId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM bot_memories WHERE memory_id = ${memoryId}
        `.pipe(Effect.mapError(mapStoreError("getMemory")));
        const row = rows[0];
        return row ? yield* decodeJson(BotMemoryEntry, row.payload_json, "BotMemoryEntry") : null;
      }),

      saveMemory: Effect.fn("SwarmStore.saveMemory")(function* (entry) {
        yield* sql`
          INSERT INTO bot_memories (memory_id, scope, owner_bot_id, project_id, title, version, payload_json, created_at, updated_at)
          VALUES (${entry.memoryId}, ${entry.scope}, ${entry.ownerBotId}, ${entry.projectId}, ${entry.title}, ${entry.version}, ${encodeJson(entry)}, ${entry.createdAt}, ${entry.updatedAt})
          ON CONFLICT(memory_id) DO UPDATE SET
            scope = excluded.scope,
            owner_bot_id = excluded.owner_bot_id,
            project_id = excluded.project_id,
            title = excluded.title,
            version = excluded.version,
            payload_json = excluded.payload_json,
            updated_at = excluded.updated_at
        `.pipe(Effect.mapError(mapStoreError("saveMemory")));
      }),

      listSkills: Effect.fn("SwarmStore.listSkills")(function* (botId) {
        const rows =
          botId === undefined
            ? yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM bot_skills ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listSkills")))
            : yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM bot_skills WHERE bot_id = ${botId} ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listSkills")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(BotSkillEntry, row.payload_json, "BotSkillEntry"),
        );
      }),

      saveSkill: Effect.fn("SwarmStore.saveSkill")(function* (skill) {
        yield* sql`
          INSERT INTO bot_skills (skill_id, bot_id, name, version, enabled, payload_json, created_at, updated_at)
          VALUES (${skill.skillId}, ${skill.botId}, ${skill.name}, ${skill.version}, ${skill.enabled ? 1 : 0}, ${encodeJson(skill)}, ${skill.createdAt}, ${skill.updatedAt})
          ON CONFLICT(skill_id) DO UPDATE SET
            name = excluded.name,
            version = excluded.version,
            enabled = excluded.enabled,
            payload_json = excluded.payload_json,
            updated_at = excluded.updated_at
        `.pipe(Effect.mapError(mapStoreError("saveSkill")));
      }),

      listGroupRooms: Effect.fn("SwarmStore.listGroupRooms")(function* (projectId) {
        const rows =
          projectId === undefined
            ? yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM bot_group_rooms ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listGroupRooms")))
            : yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM bot_group_rooms WHERE project_id = ${projectId} ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listGroupRooms")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(BotGroupRoom, row.payload_json, "BotGroupRoom"),
        );
      }),

      getGroupRoom: Effect.fn("SwarmStore.getGroupRoom")(function* (roomId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM bot_group_rooms WHERE room_id = ${roomId}
        `.pipe(Effect.mapError(mapStoreError("getGroupRoom")));
        const row = rows[0];
        return row ? yield* decodeJson(BotGroupRoom, row.payload_json, "BotGroupRoom") : null;
      }),

      saveGroupRoom: Effect.fn("SwarmStore.saveGroupRoom")(function* (room) {
        yield* sql`
          INSERT INTO bot_group_rooms (room_id, project_id, name, payload_json, created_at, updated_at)
          VALUES (${room.roomId}, ${room.projectId}, ${room.name}, ${encodeJson(room)}, ${room.createdAt}, ${room.updatedAt})
          ON CONFLICT(room_id) DO UPDATE SET
            name = excluded.name,
            payload_json = excluded.payload_json,
            updated_at = excluded.updated_at
        `.pipe(Effect.mapError(mapStoreError("saveGroupRoom")));
      }),

      listGroupMessages: Effect.fn("SwarmStore.listGroupMessages")(function* (roomId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM bot_group_messages WHERE room_id = ${roomId} ORDER BY created_at ASC
        `.pipe(Effect.mapError(mapStoreError("listGroupMessages")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(BotGroupMessage, row.payload_json, "BotGroupMessage"),
        );
      }),

      getGroupMessage: Effect.fn("SwarmStore.getGroupMessage")(function* (messageId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM bot_group_messages WHERE message_id = ${messageId}
        `.pipe(Effect.mapError(mapStoreError("getGroupMessage")));
        const row = rows[0];
        return row ? yield* decodeJson(BotGroupMessage, row.payload_json, "BotGroupMessage") : null;
      }),

      saveGroupMessage: Effect.fn("SwarmStore.saveGroupMessage")(function* (message) {
        yield* sql`
          INSERT INTO bot_group_messages (message_id, room_id, created_at, payload_json)
          VALUES (${message.messageId}, ${message.roomId}, ${message.createdAt}, ${encodeJson(message)})
          ON CONFLICT(message_id) DO UPDATE SET
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveGroupMessage")));
      }),

      listSwarmRunRecords: Effect.fn("SwarmStore.listSwarmRunRecords")(function* (filter) {
        const rows =
          filter?.parentThreadId !== undefined
            ? yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM swarm_runs WHERE parent_thread_id = ${filter.parentThreadId} ORDER BY created_at DESC
              `.pipe(Effect.mapError(mapStoreError("listSwarmRunRecords")))
            : filter?.projectId !== undefined
              ? yield* sql<{ readonly payload_json: string }>`
                  SELECT payload_json FROM swarm_runs WHERE project_id = ${filter.projectId} ORDER BY created_at DESC
                `.pipe(Effect.mapError(mapStoreError("listSwarmRunRecords")))
              : yield* sql<{ readonly payload_json: string }>`
                  SELECT payload_json FROM swarm_runs ORDER BY created_at DESC
                `.pipe(Effect.mapError(mapStoreError("listSwarmRunRecords")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(SwarmRunRecordSchema, row.payload_json, "SwarmRunRecord"),
        );
      }),

      getSwarmRunRecord,

      findSwarmRunByThreadId: Effect.fn("SwarmStore.findSwarmRunByThreadId")(function* (threadId) {
        const byParent = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM swarm_runs WHERE parent_thread_id = ${threadId} ORDER BY created_at DESC LIMIT 1
        `.pipe(Effect.mapError(mapStoreError("findSwarmRunByThreadId:parent")));
        if (byParent[0]) {
          return yield* decodeJson(
            SwarmRunRecordSchema,
            byParent[0].payload_json,
            "SwarmRunRecord",
          );
        }
        const byChild = yield* sql<{ readonly swarm_run_id: string }>`
          SELECT swarm_run_id FROM swarm_tasks WHERE child_thread_id = ${threadId} ORDER BY created_at DESC LIMIT 1
        `.pipe(Effect.mapError(mapStoreError("findSwarmRunByThreadId:child")));
        if (!byChild[0]) return null;
        return yield* getSwarmRunRecord(byChild[0].swarm_run_id as SwarmRunId);
      }),

      saveSwarmRunRecord: Effect.fn("SwarmStore.saveSwarmRunRecord")(function* (record, updatedAt) {
        yield* sql`
          INSERT INTO swarm_runs (swarm_run_id, project_id, parent_thread_id, status, created_at, updated_at, payload_json)
          VALUES (${record.swarmRunId}, ${record.projectId}, ${record.parentThreadId}, ${record.status}, ${record.createdAt}, ${updatedAt}, ${encodeJson(record)})
          ON CONFLICT(swarm_run_id) DO UPDATE SET
            parent_thread_id = excluded.parent_thread_id,
            status = excluded.status,
            updated_at = excluded.updated_at,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveSwarmRunRecord")));
      }),

      listSwarmTasks,

      providerDispatchState: Effect.fn("SwarmStore.providerDispatchState")(function* (instanceId) {
        const rows = yield* sql<{ readonly active: number; readonly retryAt: string | null }>`
          WITH live_threads(thread_id) AS (
            SELECT thread_id FROM orchestration_v2_projection_runs
            WHERE status IN ('preparing', 'starting', 'running', 'waiting', 'queued')
              AND json_extract(payload_json, '$.providerInstanceId') = ${instanceId}
            UNION
            SELECT child_thread_id FROM swarm_tasks AS task
            WHERE status IN ('RUNNING', 'CANCELLING') AND child_thread_id IS NOT NULL
              AND json_extract(payload_json, '$.providerInstanceId') = ${instanceId}
              AND NOT EXISTS (
                SELECT 1 FROM orchestration_v2_projection_runs AS run
                WHERE run.thread_id = task.child_thread_id
              )
          )
          SELECT (SELECT COUNT(*) FROM live_threads) AS active,
                 MAX(json_extract(payload_json, '$.providerRetryAt')) AS retryAt
          FROM swarm_tasks
          WHERE json_extract(payload_json, '$.providerInstanceId') = ${instanceId}
            AND json_extract(payload_json, '$.providerRetryAt') IS NOT NULL
        `.pipe(Effect.mapError(mapStoreError("providerDispatchState")));
        return rows[0] ?? { active: 0, retryAt: null };
      }),

      getSwarmTask: Effect.fn("SwarmStore.getSwarmTask")(function* (taskId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM swarm_tasks WHERE task_id = ${taskId}
        `.pipe(Effect.mapError(mapStoreError("getSwarmTask")));
        const row = rows[0];
        return row ? yield* decodeJson(SwarmTaskNode, row.payload_json, "SwarmTaskNode") : null;
      }),

      saveSwarmTask: Effect.fn("SwarmStore.saveSwarmTask")(function* (task, updatedAt) {
        yield* sql`
          INSERT INTO swarm_tasks (task_id, swarm_run_id, status, fingerprint, child_thread_id, delegated_task_id, created_at, updated_at, payload_json)
          VALUES (${task.taskId}, ${task.swarmRunId}, ${task.status}, ${task.fingerprint}, ${task.childThreadId}, ${task.delegatedTaskId}, ${task.createdAt}, ${updatedAt}, ${encodeJson(task)})
          ON CONFLICT(task_id) DO UPDATE SET
            status = excluded.status,
            child_thread_id = excluded.child_thread_id,
            delegated_task_id = excluded.delegated_task_id,
            updated_at = excluded.updated_at,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveSwarmTask")));
      }),

      listSwarmApprovals,

      getSwarmApproval: Effect.fn("SwarmStore.getSwarmApproval")(function* (approvalId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM swarm_approvals WHERE approval_id = ${approvalId}
        `.pipe(Effect.mapError(mapStoreError("getSwarmApproval")));
        const row = rows[0];
        return row
          ? yield* decodeJson(SwarmApprovalRequest, row.payload_json, "SwarmApprovalRequest")
          : null;
      }),

      saveSwarmApproval: Effect.fn("SwarmStore.saveSwarmApproval")(function* (approval) {
        yield* sql`
          INSERT INTO swarm_approvals (approval_id, swarm_run_id, task_id, status, created_at, payload_json)
          VALUES (${approval.approvalId}, ${approval.swarmRunId}, ${approval.taskId}, ${approval.status}, ${approval.createdAt}, ${encodeJson(approval)})
          ON CONFLICT(approval_id) DO UPDATE SET
            status = excluded.status,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveSwarmApproval")));
      }),

      listSwarmHandoffs,

      saveSwarmHandoff: Effect.fn("SwarmStore.saveSwarmHandoff")(function* (handoff) {
        yield* sql`
          INSERT INTO swarm_handoffs (handoff_id, swarm_run_id, created_at, payload_json)
          VALUES (${handoff.handoffId}, ${handoff.swarmRunId}, ${handoff.createdAt}, ${encodeJson(handoff)})
          ON CONFLICT(handoff_id) DO UPDATE SET
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveSwarmHandoff")));
      }),

      getSwarmRunDetail: Effect.fn("SwarmStore.getSwarmRunDetail")(function* (swarmRunId) {
        const record = yield* getSwarmRunRecord(swarmRunId);
        if (!record) return null;
        const [tasks, approvals, handoffs] = yield* Effect.all([
          listSwarmTasks(swarmRunId),
          listSwarmApprovals(swarmRunId),
          listSwarmHandoffs(swarmRunId),
        ]);
        return {
          ...record,
          swarmRunId: record.swarmRunId as SwarmRunId,
          projectId: record.projectId as ProjectId,
          parentThreadId: record.parentThreadId as ThreadId | null,
          coordinatorBotId: record.coordinatorBotId as BotId | null,
          reviewerBotId: record.reviewerBotId as BotId | null,
          tasks,
          approvals,
          handoffs,
        };
      }),

      listGraphWorkflows: Effect.fn("SwarmStore.listGraphWorkflows")(function* (projectId) {
        const rows =
          projectId === undefined
            ? yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM graph_workflows ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listGraphWorkflows")))
            : yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM graph_workflows WHERE project_id = ${projectId} OR project_id IS NULL ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listGraphWorkflows")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(GraphWorkflowDefinition, row.payload_json, "GraphWorkflowDefinition"),
        );
      }),

      getGraphWorkflow: Effect.fn("SwarmStore.getGraphWorkflow")(function* (workflowId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM graph_workflows WHERE workflow_id = ${workflowId}
        `.pipe(Effect.mapError(mapStoreError("getGraphWorkflow")));
        const row = rows[0];
        return row
          ? yield* decodeJson(GraphWorkflowDefinition, row.payload_json, "GraphWorkflowDefinition")
          : null;
      }),

      saveGraphWorkflow: Effect.fn("SwarmStore.saveGraphWorkflow")(function* (wf) {
        yield* sql`
          INSERT INTO graph_workflows (workflow_id, project_id, name, version, updated_at, payload_json)
          VALUES (${wf.workflowId}, ${wf.projectId}, ${wf.name}, ${wf.version}, ${wf.updatedAt}, ${encodeJson(wf)})
          ON CONFLICT(workflow_id) DO UPDATE SET
            name = excluded.name,
            version = excluded.version,
            updated_at = excluded.updated_at,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveGraphWorkflow")));
      }),

      listGraphWorkflowRuns: Effect.fn("SwarmStore.listGraphWorkflowRuns")(function* (workflowId) {
        const rows =
          workflowId === undefined
            ? yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM graph_workflow_runs ORDER BY started_at DESC
              `.pipe(Effect.mapError(mapStoreError("listGraphWorkflowRuns")))
            : yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM graph_workflow_runs WHERE workflow_id = ${workflowId} ORDER BY started_at DESC
              `.pipe(Effect.mapError(mapStoreError("listGraphWorkflowRuns")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(GraphWorkflowRun, row.payload_json, "GraphWorkflowRun"),
        );
      }),

      getGraphWorkflowRun: Effect.fn("SwarmStore.getGraphWorkflowRun")(function* (runId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM graph_workflow_runs WHERE run_id = ${runId}
        `.pipe(Effect.mapError(mapStoreError("getGraphWorkflowRun")));
        const row = rows[0];
        return row
          ? yield* decodeJson(GraphWorkflowRun, row.payload_json, "GraphWorkflowRun")
          : null;
      }),

      saveGraphWorkflowRun: Effect.fn("SwarmStore.saveGraphWorkflowRun")(function* (run) {
        yield* sql`
          INSERT INTO graph_workflow_runs (run_id, workflow_id, status, started_at, payload_json)
          VALUES (${run.runId}, ${run.workflowId}, ${run.status}, ${run.startedAt}, ${encodeJson(run)})
          ON CONFLICT(run_id) DO UPDATE SET
            status = excluded.status,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveGraphWorkflowRun")));
      }),

      listRoutines: Effect.fn("SwarmStore.listRoutines")(function* (projectId) {
        const rows =
          projectId === undefined
            ? yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM swarm_routines ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listRoutines")))
            : yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM swarm_routines WHERE project_id = ${projectId} ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listRoutines")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(SwarmRoutine, row.payload_json, "SwarmRoutine"),
        );
      }),

      getRoutine: Effect.fn("SwarmStore.getRoutine")(function* (routineId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM swarm_routines WHERE routine_id = ${routineId}
        `.pipe(Effect.mapError(mapStoreError("getRoutine")));
        const row = rows[0];
        return row ? yield* decodeJson(SwarmRoutine, row.payload_json, "SwarmRoutine") : null;
      }),

      saveRoutine: Effect.fn("SwarmStore.saveRoutine")(function* (routine) {
        yield* sql`
          INSERT INTO swarm_routines (routine_id, project_id, enabled, updated_at, payload_json)
          VALUES (${routine.routineId}, ${routine.projectId}, ${routine.enabled ? 1 : 0}, ${routine.updatedAt}, ${encodeJson(routine)})
          ON CONFLICT(routine_id) DO UPDATE SET
            enabled = excluded.enabled,
            updated_at = excluded.updated_at,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveRoutine")));
      }),

      getRoutineTrigger: Effect.fn("SwarmStore.getRoutineTrigger")(
        function* (routineId, triggerKey) {
          const rows = yield* sql<{
            readonly routine_id: string;
            readonly trigger_key: string;
            readonly swarm_run_id: string | null;
            readonly status: string;
            readonly triggered_at: string;
          }>`
          SELECT routine_id, trigger_key, swarm_run_id, status, triggered_at
          FROM swarm_routine_triggers
          WHERE routine_id = ${routineId} AND trigger_key = ${triggerKey}
        `.pipe(Effect.mapError(mapStoreError("getRoutineTrigger")));
          const row = rows[0];
          if (!row) return null;
          return yield* decodeRoutineTriggerRecord({
            routineId: row.routine_id,
            triggerKey: row.trigger_key,
            swarmRunId: row.swarm_run_id,
            status: row.status,
            triggeredAt: row.triggered_at,
          }).pipe(Effect.mapError(mapStoreError("decode:SwarmRoutineTriggerRecord")));
        },
      ),

      listRoutineTriggers: Effect.fn("SwarmStore.listRoutineTriggers")(function* (routineId) {
        const rows = yield* sql<{
          readonly routine_id: string;
          readonly trigger_key: string;
          readonly swarm_run_id: string | null;
          readonly status: string;
          readonly triggered_at: string;
        }>`
          SELECT routine_id, trigger_key, swarm_run_id, status, triggered_at
          FROM swarm_routine_triggers
          WHERE routine_id = ${routineId}
          ORDER BY triggered_at DESC
        `.pipe(Effect.mapError(mapStoreError("listRoutineTriggers")));
        return yield* Effect.forEach(rows, (row) =>
          decodeRoutineTriggerRecord({
            routineId: row.routine_id,
            triggerKey: row.trigger_key,
            swarmRunId: row.swarm_run_id,
            status: row.status,
            triggeredAt: row.triggered_at,
          }).pipe(Effect.mapError(mapStoreError("decode:SwarmRoutineTriggerRecord"))),
        );
      }),

      saveRoutineTrigger: Effect.fn("SwarmStore.saveRoutineTrigger")(function* (record) {
        yield* sql`
          INSERT INTO swarm_routine_triggers (routine_id, trigger_key, swarm_run_id, status, triggered_at)
          VALUES (${record.routineId}, ${record.triggerKey}, ${record.swarmRunId}, ${record.status}, ${record.triggeredAt})
          ON CONFLICT(routine_id, trigger_key) DO UPDATE SET
            swarm_run_id = excluded.swarm_run_id,
            status = excluded.status
        `.pipe(Effect.mapError(mapStoreError("saveRoutineTrigger")));
      }),

      listRemoteNodes: Effect.fn("SwarmStore.listRemoteNodes")(function* () {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM remote_swarm_nodes ORDER BY updated_at DESC
        `.pipe(Effect.mapError(mapStoreError("listRemoteNodes")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(RemoteSwarmNode, row.payload_json, "RemoteSwarmNode"),
        );
      }),

      getRemoteNode: Effect.fn("SwarmStore.getRemoteNode")(function* (nodeId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM remote_swarm_nodes WHERE node_id = ${nodeId}
        `.pipe(Effect.mapError(mapStoreError("getRemoteNode")));
        const row = rows[0];
        return row ? yield* decodeJson(RemoteSwarmNode, row.payload_json, "RemoteSwarmNode") : null;
      }),

      saveRemoteNode: Effect.fn("SwarmStore.saveRemoteNode")(function* (node, updatedAt) {
        yield* sql`
          INSERT INTO remote_swarm_nodes (node_id, environment_id, status, updated_at, payload_json)
          VALUES (${node.nodeId}, ${node.environmentId}, ${node.status}, ${updatedAt}, ${encodeJson(node)})
          ON CONFLICT(node_id) DO UPDATE SET
            status = excluded.status,
            updated_at = excluded.updated_at,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveRemoteNode")));
      }),

      listRemoteDispatches: Effect.fn("SwarmStore.listRemoteDispatches")(function* (swarmRunId) {
        const rows =
          swarmRunId === undefined
            ? yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM remote_swarm_dispatches ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listRemoteDispatches")))
            : yield* sql<{ readonly payload_json: string }>`
                SELECT payload_json FROM remote_swarm_dispatches WHERE swarm_run_id = ${swarmRunId} ORDER BY updated_at DESC
              `.pipe(Effect.mapError(mapStoreError("listRemoteDispatches")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(RemoteSwarmDispatch, row.payload_json, "RemoteSwarmDispatch"),
        );
      }),

      saveRemoteDispatch: Effect.fn("SwarmStore.saveRemoteDispatch")(function* (dispatch) {
        yield* sql`
          INSERT INTO remote_swarm_dispatches (dispatch_id, node_id, swarm_run_id, task_id, status, updated_at, payload_json)
          VALUES (${dispatch.dispatchId}, ${dispatch.nodeId}, ${dispatch.swarmRunId}, ${dispatch.taskId}, ${dispatch.status}, ${dispatch.updatedAt}, ${encodeJson(dispatch)})
          ON CONFLICT(dispatch_id) DO UPDATE SET
            status = excluded.status,
            updated_at = excluded.updated_at,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveRemoteDispatch")));
      }),

      listEvalDatasets: Effect.fn("SwarmStore.listEvalDatasets")(function* () {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM swarm_eval_datasets ORDER BY created_at DESC
        `.pipe(Effect.mapError(mapStoreError("listEvalDatasets")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(SwarmEvalDataset, row.payload_json, "SwarmEvalDataset"),
        );
      }),

      getEvalDataset: Effect.fn("SwarmStore.getEvalDataset")(function* (datasetId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM swarm_eval_datasets WHERE dataset_id = ${datasetId}
        `.pipe(Effect.mapError(mapStoreError("getEvalDataset")));
        const row = rows[0];
        return row
          ? yield* decodeJson(SwarmEvalDataset, row.payload_json, "SwarmEvalDataset")
          : null;
      }),

      saveEvalDataset: Effect.fn("SwarmStore.saveEvalDataset")(function* (dataset) {
        yield* sql`
          INSERT INTO swarm_eval_datasets (dataset_id, name, version, created_at, payload_json)
          VALUES (${dataset.datasetId}, ${dataset.name}, ${dataset.version}, ${dataset.createdAt}, ${encodeJson(dataset)})
          ON CONFLICT(dataset_id) DO UPDATE SET
            version = excluded.version,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveEvalDataset")));
      }),

      listEvalRuns: Effect.fn("SwarmStore.listEvalRuns")(function* () {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM swarm_eval_runs ORDER BY created_at DESC
        `.pipe(Effect.mapError(mapStoreError("listEvalRuns")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(SwarmEvalRun, row.payload_json, "SwarmEvalRun"),
        );
      }),

      saveEvalRun: Effect.fn("SwarmStore.saveEvalRun")(function* (run) {
        yield* sql`
          INSERT INTO swarm_eval_runs (eval_run_id, dataset_id, mode, created_at, payload_json)
          VALUES (${run.evalRunId}, ${run.datasetId}, ${run.mode}, ${run.createdAt}, ${encodeJson(run)})
          ON CONFLICT(eval_run_id) DO UPDATE SET
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveEvalRun")));
      }),

      listProposals: Effect.fn("SwarmStore.listProposals")(function* () {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM swarm_candidate_proposals ORDER BY created_at DESC
        `.pipe(Effect.mapError(mapStoreError("listProposals")));
        return yield* Effect.forEach(rows, (row) =>
          decodeJson(SwarmCandidateProposal, row.payload_json, "SwarmCandidateProposal"),
        );
      }),

      getProposal: Effect.fn("SwarmStore.getProposal")(function* (proposalId) {
        const rows = yield* sql<{ readonly payload_json: string }>`
          SELECT payload_json FROM swarm_candidate_proposals WHERE proposal_id = ${proposalId}
        `.pipe(Effect.mapError(mapStoreError("getProposal")));
        const row = rows[0];
        return row
          ? yield* decodeJson(SwarmCandidateProposal, row.payload_json, "SwarmCandidateProposal")
          : null;
      }),

      saveProposal: Effect.fn("SwarmStore.saveProposal")(function* (proposal) {
        yield* sql`
          INSERT INTO swarm_candidate_proposals (proposal_id, target_type, status, version, created_at, payload_json)
          VALUES (${proposal.proposalId}, ${proposal.targetType}, ${proposal.status}, ${proposal.version}, ${proposal.createdAt}, ${encodeJson(proposal)})
          ON CONFLICT(proposal_id) DO UPDATE SET
            status = excluded.status,
            payload_json = excluded.payload_json
        `.pipe(Effect.mapError(mapStoreError("saveProposal")));
      }),
    });
  }),
);
