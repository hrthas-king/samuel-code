import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  EnvironmentId,
  IsoDateTime,
  NodeId,
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  RunId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { ProviderOptionSelection } from "./model.ts";
import { ProviderDriverKind, ProviderInstanceId } from "./providerInstance.ts";

export const BotId = TrimmedNonEmptyString.pipe(Schema.brand("BotId"));
export type BotId = typeof BotId.Type;

export const SwarmRunId = TrimmedNonEmptyString.pipe(Schema.brand("SwarmRunId"));
export type SwarmRunId = typeof SwarmRunId.Type;

export const SwarmTaskId = TrimmedNonEmptyString.pipe(Schema.brand("SwarmTaskId"));
export type SwarmTaskId = typeof SwarmTaskId.Type;

export const SwarmEvidenceId = TrimmedNonEmptyString.pipe(Schema.brand("SwarmEvidenceId"));
export type SwarmEvidenceId = typeof SwarmEvidenceId.Type;

export const SwarmApprovalId = TrimmedNonEmptyString.pipe(Schema.brand("SwarmApprovalId"));
export type SwarmApprovalId = typeof SwarmApprovalId.Type;

export const SwarmHandoffId = TrimmedNonEmptyString.pipe(Schema.brand("SwarmHandoffId"));
export type SwarmHandoffId = typeof SwarmHandoffId.Type;

export const BotMemoryId = TrimmedNonEmptyString.pipe(Schema.brand("BotMemoryId"));
export type BotMemoryId = typeof BotMemoryId.Type;

export const BotSkillId = TrimmedNonEmptyString.pipe(Schema.brand("BotSkillId"));
export type BotSkillId = typeof BotSkillId.Type;

export const BotGroupRoomId = TrimmedNonEmptyString.pipe(Schema.brand("BotGroupRoomId"));
export type BotGroupRoomId = typeof BotGroupRoomId.Type;

export const BotGroupMessageId = TrimmedNonEmptyString.pipe(Schema.brand("BotGroupMessageId"));
export type BotGroupMessageId = typeof BotGroupMessageId.Type;

export const GraphWorkflowId = TrimmedNonEmptyString.pipe(Schema.brand("GraphWorkflowId"));
export type GraphWorkflowId = typeof GraphWorkflowId.Type;

export const GraphWorkflowRunId = TrimmedNonEmptyString.pipe(Schema.brand("GraphWorkflowRunId"));
export type GraphWorkflowRunId = typeof GraphWorkflowRunId.Type;

export const SwarmRoutineId = TrimmedNonEmptyString.pipe(Schema.brand("SwarmRoutineId"));
export type SwarmRoutineId = typeof SwarmRoutineId.Type;

export const RemoteSwarmNodeId = TrimmedNonEmptyString.pipe(Schema.brand("RemoteSwarmNodeId"));
export type RemoteSwarmNodeId = typeof RemoteSwarmNodeId.Type;

export const SwarmEvalDatasetId = TrimmedNonEmptyString.pipe(Schema.brand("SwarmEvalDatasetId"));
export type SwarmEvalDatasetId = typeof SwarmEvalDatasetId.Type;

export const SwarmEvalRunId = TrimmedNonEmptyString.pipe(Schema.brand("SwarmEvalRunId"));
export type SwarmEvalRunId = typeof SwarmEvalRunId.Type;

export const SwarmProposalId = TrimmedNonEmptyString.pipe(Schema.brand("SwarmProposalId"));
export type SwarmProposalId = typeof SwarmProposalId.Type;

export const SwarmErrorCode = Schema.Literals([
  "invalid_request",
  "not_found",
  "bot_disabled",
  "provider_unavailable",
  "permission_denied",
  "path_boundary_violation",
  "frozen_test_tampered",
  "cycle_detected",
  "duplicate_task",
  "budget_exceeded",
  "depth_exceeded",
  "approval_required",
  "invalid_state",
  "conflict",
  "recovery_required",
  "internal_error",
]);
export type SwarmErrorCode = typeof SwarmErrorCode.Type;

export class SwarmRequestError extends Schema.TaggedError<SwarmRequestError>()(
  "SwarmRequestError",
  {
    code: SwarmErrorCode,
    message: Schema.String,
    detail: Schema.optional(Schema.String),
  },
) {}

export const BotStatus = Schema.Literals(["active", "disabled"]);
export type BotStatus = typeof BotStatus.Type;

export const BotRole = Schema.Literals([
  "coordinator",
  "worker",
  "reviewer",
  "researcher",
  "specialist",
]);
export type BotRole = typeof BotRole.Type;

export const BotMemoryScope = Schema.Literals(["bot_private", "project_shared", "user_global"]);
export type BotMemoryScope = typeof BotMemoryScope.Type;

export const LEGACY_BOT_COLORS = [
  "slate",
  "indigo",
  "teal",
  "amber",
  "rose",
  "plum",
  "blue",
] as const;
export const LEGACY_BOT_SHAPES = ["hexagon", "drop", "capsule", "diamond"] as const;

export const BotAvatarColor = Schema.Literals([
  ...LEGACY_BOT_COLORS,
  "orange",
  "coral",
  "emerald",
  "cyan",
  "violet",
  "gold",
]);
export type BotAvatarColor = typeof BotAvatarColor.Type;
export const BotAvatarShape = Schema.Literals([
  ...LEGACY_BOT_SHAPES,
  "sphere",
  "triangle",
  "oval",
  "cube",
]);
export type BotAvatarShape = typeof BotAvatarShape.Type;
export const BotAvatarStyle = Schema.Struct({ color: BotAvatarColor, shape: BotAvatarShape });
export type BotAvatarStyle = typeof BotAvatarStyle.Type;

export const BotAvatarState = Schema.Literals([
  "idle",
  "bounce",
  "listen",
  "thinking",
  "talk",
  "happy",
  "dash",
  "error",
]);
export type BotAvatarState = typeof BotAvatarState.Type;

export const MINIMALIST_BOT_AVATAR_PRESETS = [
  { shape: "sphere", color: "orange" },
  { shape: "triangle", color: "blue" },
  { shape: "oval", color: "coral" },
  { shape: "cube", color: "emerald" },
  { shape: "capsule", color: "violet" },
  { shape: "drop", color: "cyan" },
  { shape: "diamond", color: "gold" },
] as const satisfies readonly BotAvatarStyle[];
export const MINIMALIST_BOT_SHAPES = MINIMALIST_BOT_AVATAR_PRESETS.map(({ shape }) => shape);
export const MINIMALIST_BOT_COLORS = MINIMALIST_BOT_AVATAR_PRESETS.map(({ color }) => color);

export const BotSkillSource = Schema.Literals(["harness", "project", "global"]);
export type BotSkillSource = typeof BotSkillSource.Type;
export const BotSkillBinding = Schema.Struct({
  source: BotSkillSource,
  ref: TrimmedNonEmptyString.check(Schema.isMaxLength(1024)),
});
export type BotSkillBinding = typeof BotSkillBinding.Type;
const BotSkillBindings = Schema.Array(BotSkillBinding).check(Schema.isMaxLength(128));

export const BotProviderBinding = Schema.Struct({
  providerInstanceId: ProviderInstanceId,
  driverKind: ProviderDriverKind,
  model: TrimmedNonEmptyString,
  options: Schema.optional(Schema.Array(ProviderOptionSelection)),
});
export type BotProviderBinding = typeof BotProviderBinding.Type;

export const BotBindingHistoryEntry = Schema.Struct({
  version: PositiveInt,
  binding: BotProviderBinding,
  instructionsVersion: PositiveInt,
  changedAt: IsoDateTime,
  note: Schema.optional(Schema.String),
});
export type BotBindingHistoryEntry = typeof BotBindingHistoryEntry.Type;

export const BotDefinition = Schema.Struct({
  botId: BotId,
  name: TrimmedNonEmptyString,
  role: BotRole,
  status: BotStatus,
  groupName: Schema.optional(Schema.String.check(Schema.isMaxLength(80))),
  avatar: Schema.optional(BotAvatarStyle),
  skillBindings: Schema.optional(BotSkillBindings),
  description: Schema.String,
  instructions: Schema.String,
  instructionsVersion: PositiveInt,
  bindingVersion: PositiveInt,
  defaultBinding: BotProviderBinding,
  allowedProviderInstanceIds: Schema.Array(ProviderInstanceId),
  allowedProjectIds: Schema.Array(ProjectId),
  writablePaths: Schema.Array(Schema.String),
  memoryScopes: Schema.Array(BotMemoryScope),
  bindingHistory: Schema.Array(BotBindingHistoryEntry),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type BotDefinition = typeof BotDefinition.Type;

export const BotFrozenBinding = Schema.Struct({
  botId: BotId,
  name: Schema.String,
  role: BotRole,
  bindingVersion: PositiveInt,
  instructionsVersion: PositiveInt,
  providerInstanceId: ProviderInstanceId,
  driverKind: ProviderDriverKind,
  model: TrimmedNonEmptyString,
  options: Schema.optional(Schema.Array(ProviderOptionSelection)),
  allowedProjectIds: Schema.Array(ProjectId),
  writablePaths: Schema.Array(Schema.String),
  memoryScopes: Schema.Array(BotMemoryScope),
  instructions: Schema.optional(Schema.String),
  skillBindings: Schema.optional(BotSkillBindings),
});
export type BotFrozenBinding = typeof BotFrozenBinding.Type;

export const BotUpsertInput = Schema.Struct({
  botId: Schema.optional(BotId),
  name: TrimmedNonEmptyString,
  role: BotRole,
  groupName: Schema.optional(Schema.String.check(Schema.isMaxLength(80))),
  avatar: Schema.optional(BotAvatarStyle),
  skillBindings: Schema.optional(BotSkillBindings),
  description: Schema.optional(Schema.String),
  instructions: Schema.optional(Schema.String),
  defaultBinding: BotProviderBinding,
  allowedProviderInstanceIds: Schema.optional(Schema.Array(ProviderInstanceId)),
  allowedProjectIds: Schema.optional(Schema.Array(ProjectId)),
  writablePaths: Schema.optional(Schema.Array(Schema.String)),
  memoryScopes: Schema.optional(Schema.Array(BotMemoryScope)),
  note: Schema.optional(Schema.String),
});
export type BotUpsertInput = typeof BotUpsertInput.Type;

export const BotSetStatusInput = Schema.Struct({
  botId: BotId,
  status: BotStatus,
});
export type BotSetStatusInput = typeof BotSetStatusInput.Type;

export const SwarmRunStatus = Schema.Literals([
  "PENDING",
  "READY",
  "RUNNING",
  "REVIEWING",
  "CANCELLING",
  "CANCELLED",
  "COMPLETED",
  "HUMAN_REVIEW",
  "FAILED",
  "RECOVERY_REQUIRED",
]);
export type SwarmRunStatus = typeof SwarmRunStatus.Type;

export const SwarmTaskStatus = Schema.Literals([
  "PENDING",
  "READY",
  "RUNNING",
  "REVIEWING",
  "RETRYING",
  "CANCELLING",
  "CANCELLED",
  "COMPLETED",
  "HUMAN_REVIEW",
  "FAILED",
  "RECOVERY_REQUIRED",
]);
export type SwarmTaskStatus = typeof SwarmTaskStatus.Type;

export const SwarmTaskKind = Schema.Literals([
  "plan",
  "research",
  "implement",
  "verify",
  "review",
  "followup",
]);
export type SwarmTaskKind = typeof SwarmTaskKind.Type;

export const SwarmRestrictedAction = Schema.Literals([
  "git_push",
  "delete_resource",
  "install_package",
  "deploy",
  "external_send",
]);
export type SwarmRestrictedAction = typeof SwarmRestrictedAction.Type;

export const SwarmLimits = Schema.Struct({
  maxConcurrentWorkers: PositiveInt.pipe(Schema.withDecodingDefault(Effect.succeed(2))),
  maxTasks: PositiveInt.pipe(Schema.withDecodingDefault(Effect.succeed(12))),
  maxDepth: NonNegativeInt.pipe(Schema.withDecodingDefault(Effect.succeed(2))),
  maxAutoRetries: NonNegativeInt.pipe(Schema.withDecodingDefault(Effect.succeed(2))),
  taskTimeoutMs: PositiveInt.pipe(Schema.withDecodingDefault(Effect.succeed(600_000))),
  runTimeoutMs: PositiveInt.pipe(Schema.withDecodingDefault(Effect.succeed(1_800_000))),
  maxObservableTurnsPerTask: PositiveInt.pipe(Schema.withDecodingDefault(Effect.succeed(8))),
  /** Null when provider cannot meter cost reliably; UI shows Unknown. */
  costCapUsd: Schema.NullOr(Schema.Number).pipe(Schema.withDecodingDefault(Effect.succeed(null))),
});
export type SwarmLimits = typeof SwarmLimits.Type;

export const DEFAULT_SWARM_LIMITS: SwarmLimits = Schema.decodeSync(SwarmLimits)({});

export const SwarmPermissions = Schema.Struct({
  readOnlyByDefault: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  writablePaths: Schema.Array(Schema.String).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  frozenTestPaths: Schema.Array(Schema.String).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  allowedRestrictedActions: Schema.Array(SwarmRestrictedAction).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  allowCrossProviderData: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
});
export type SwarmPermissions = typeof SwarmPermissions.Type;

export const SwarmTaskAttempt = Schema.Struct({
  attemptNumber: PositiveInt,
  status: SwarmTaskStatus,
  providerInstanceId: ProviderInstanceId,
  driverKind: ProviderDriverKind,
  requestedModel: Schema.NullOr(Schema.String),
  executedModel: Schema.NullOr(Schema.String),
  providerVersion: Schema.NullOr(Schema.String),
  delegatedTaskId: Schema.NullOr(NodeId),
  childThreadId: Schema.NullOr(ThreadId),
  childRunId: Schema.NullOr(RunId),
  worktreePath: Schema.NullOr(Schema.String),
  baseCommitSha: Schema.NullOr(Schema.String),
  observableTurns: NonNegativeInt,
  summary: Schema.NullOr(Schema.String),
  errorMessage: Schema.NullOr(Schema.String),
  startedAt: IsoDateTime,
  endedAt: Schema.NullOr(IsoDateTime),
});
export type SwarmTaskAttempt = typeof SwarmTaskAttempt.Type;

export const SwarmReviewerVerdict = Schema.Literals(["approved", "rejected", "inconclusive"]);
export type SwarmReviewerVerdict = typeof SwarmReviewerVerdict.Type;

export const SwarmEvidence = Schema.Struct({
  evidenceId: SwarmEvidenceId,
  swarmRunId: SwarmRunId,
  taskId: SwarmTaskId,
  attemptNumber: PositiveInt,
  baseCommitSha: Schema.NullOr(Schema.String),
  patchSha256: Schema.NullOr(Schema.String),
  patchDiff: Schema.NullOr(Schema.String),
  worktreePath: Schema.NullOr(Schema.String),
  frozenTestHashes: Schema.Record(Schema.String, Schema.String),
  testCommand: Schema.NullOr(Schema.String),
  testExitCode: Schema.NullOr(Schema.Int),
  testOutput: Schema.NullOr(Schema.String),
  reviewerThreadId: Schema.NullOr(ThreadId),
  reviewerRunId: Schema.NullOr(RunId),
  reviewerProviderInstanceId: Schema.NullOr(ProviderInstanceId),
  reviewerDriverKind: Schema.NullOr(ProviderDriverKind),
  reviewerModel: Schema.NullOr(Schema.String),
  reviewerVerdict: Schema.NullOr(SwarmReviewerVerdict),
  reviewerNotes: Schema.NullOr(Schema.String),
  createdAt: IsoDateTime,
});
export type SwarmEvidence = typeof SwarmEvidence.Type;

export const SwarmApprovalStatus = Schema.Literals(["pending", "approved", "rejected", "expired"]);
export type SwarmApprovalStatus = typeof SwarmApprovalStatus.Type;

export const SwarmApprovalRequest = Schema.Struct({
  approvalId: SwarmApprovalId,
  swarmRunId: SwarmRunId,
  taskId: Schema.NullOr(SwarmTaskId),
  action: SwarmRestrictedAction,
  target: Schema.String,
  reason: Schema.String,
  scopeGranted: Schema.NullOr(Schema.String),
  status: SwarmApprovalStatus,
  expiresAt: Schema.NullOr(IsoDateTime),
  decidedBy: Schema.NullOr(Schema.String),
  decidedAt: Schema.NullOr(IsoDateTime),
  createdAt: IsoDateTime,
});
export type SwarmApprovalRequest = typeof SwarmApprovalRequest.Type;

export const SwarmTaskNode = Schema.Struct({
  taskId: SwarmTaskId,
  swarmRunId: SwarmRunId,
  parentTaskId: Schema.NullOr(SwarmTaskId),
  title: TrimmedNonEmptyString,
  prompt: Schema.String,
  kind: SwarmTaskKind,
  status: SwarmTaskStatus,
  depth: NonNegativeInt,
  dependencies: Schema.Array(SwarmTaskId),
  fingerprint: Schema.String,
  clientRequestId: Schema.NullOr(Schema.String),
  assignedBotId: Schema.NullOr(BotId),
  providerInstanceId: ProviderInstanceId,
  driverKind: ProviderDriverKind,
  requestedModel: Schema.NullOr(Schema.String),
  executedModel: Schema.NullOr(Schema.String),
  isolation: Schema.Literals(["shared", "worktree"]),
  writablePaths: Schema.Array(Schema.String),
  acceptanceCriteria: Schema.NullOr(Schema.String),
  testCommand: Schema.NullOr(Schema.String),
  delegatedTaskId: Schema.NullOr(NodeId),
  childThreadId: Schema.NullOr(ThreadId),
  childRunId: Schema.NullOr(RunId),
  worktreePath: Schema.NullOr(Schema.String),
  baseCommitSha: Schema.NullOr(Schema.String),
  retryCount: NonNegativeInt,
  providerRetryAt: Schema.optionalKey(IsoDateTime),
  maxAutoRetries: NonNegativeInt,
  observableTurns: NonNegativeInt,
  createdByAgent: Schema.Boolean,
  createdByThreadId: Schema.NullOr(ThreadId),
  dynamicReason: Schema.NullOr(Schema.String),
  triggerEvidence: Schema.NullOr(Schema.String),
  /** Null when provider does not report metered cost; displayed as Unknown. */
  observableCostUsd: Schema.NullOr(Schema.Number),
  summary: Schema.NullOr(Schema.String),
  lastError: Schema.NullOr(Schema.String),
  externalOpPending: Schema.Boolean,
  createdAt: IsoDateTime,
  startedAt: Schema.NullOr(IsoDateTime),
  completedAt: Schema.NullOr(IsoDateTime),
  attempts: Schema.Array(SwarmTaskAttempt),
  evidence: Schema.Array(SwarmEvidence),
});
export type SwarmTaskNode = typeof SwarmTaskNode.Type;

export const SwarmHandoffPackage = Schema.Struct({
  handoffId: SwarmHandoffId,
  swarmRunId: SwarmRunId,
  fromTaskId: Schema.NullOr(SwarmTaskId),
  toTaskId: Schema.NullOr(SwarmTaskId),
  fromBotId: Schema.NullOr(BotId),
  toBotId: Schema.NullOr(BotId),
  fromProviderInstanceId: ProviderInstanceId,
  toProviderInstanceId: ProviderInstanceId,
  goal: Schema.String,
  constraints: Schema.Array(Schema.String),
  writablePaths: Schema.Array(Schema.String),
  summary: Schema.String,
  openQuestions: Schema.Array(Schema.String),
  evidenceRefs: Schema.Array(
    Schema.Struct({
      evidenceId: SwarmEvidenceId,
      baseCommitSha: Schema.NullOr(Schema.String),
      patchSha256: Schema.NullOr(Schema.String),
      testExitCode: Schema.NullOr(Schema.Int),
      reviewerVerdict: Schema.NullOr(SwarmReviewerVerdict),
    }),
  ),
  redactionCount: NonNegativeInt,
  createdAt: IsoDateTime,
});
export type SwarmHandoffPackage = typeof SwarmHandoffPackage.Type;

export const SwarmRunSummary = Schema.Struct({
  swarmRunId: SwarmRunId,
  projectId: ProjectId,
  parentThreadId: Schema.NullOr(ThreadId),
  title: TrimmedNonEmptyString,
  goal: Schema.String,
  status: SwarmRunStatus,
  baseCommitSha: Schema.NullOr(Schema.String),
  taskCount: NonNegativeInt,
  completedTaskCount: NonNegativeInt,
  activeTaskCount: NonNegativeInt,
  pendingApprovalCount: NonNegativeInt,
  driversUsed: Schema.Array(ProviderDriverKind),
  appVersion: Schema.String,
  createdAt: IsoDateTime,
  startedAt: Schema.NullOr(IsoDateTime),
  completedAt: Schema.NullOr(IsoDateTime),
  deadlineAt: Schema.NullOr(IsoDateTime),
  stopReason: Schema.NullOr(Schema.String),
});
export type SwarmRunSummary = typeof SwarmRunSummary.Type;

export const SwarmRunDetail = Schema.Struct({
  swarmRunId: SwarmRunId,
  projectId: ProjectId,
  workspaceRoot: Schema.String,
  parentThreadId: Schema.NullOr(ThreadId),
  title: TrimmedNonEmptyString,
  goal: Schema.String,
  acceptanceCriteria: Schema.NullOr(Schema.String),
  testCommand: Schema.NullOr(Schema.String),
  status: SwarmRunStatus,
  baseCommitSha: Schema.NullOr(Schema.String),
  frozenTestHashes: Schema.Record(Schema.String, Schema.String),
  limits: SwarmLimits,
  permissions: SwarmPermissions,
  frozenBots: Schema.Array(BotFrozenBinding),
  coordinatorBotId: Schema.NullOr(BotId),
  reviewerBotId: Schema.NullOr(BotId),
  appVersion: Schema.String,
  /** Null when cost is unmeasurable across native harness subscriptions. */
  observableCostUsd: Schema.NullOr(Schema.Number),
  stopReason: Schema.NullOr(Schema.String),
  createdAt: IsoDateTime,
  startedAt: Schema.NullOr(IsoDateTime),
  completedAt: Schema.NullOr(IsoDateTime),
  deadlineAt: Schema.NullOr(IsoDateTime),
  tasks: Schema.Array(SwarmTaskNode),
  approvals: Schema.Array(SwarmApprovalRequest),
  handoffs: Schema.Array(SwarmHandoffPackage),
});
export type SwarmRunDetail = typeof SwarmRunDetail.Type;

// Inputs for Swarm operations
export const SwarmInitialTaskSpec = Schema.Struct({
  clientTaskKey: Schema.optional(TrimmedNonEmptyString),
  title: TrimmedNonEmptyString,
  prompt: Schema.String,
  kind: SwarmTaskKind,
  dependsOnKeys: Schema.optional(Schema.Array(TrimmedNonEmptyString)),
  assignedBotId: Schema.optional(BotId),
  providerInstanceId: Schema.optional(ProviderInstanceId),
  model: Schema.optional(TrimmedNonEmptyString),
  isolation: Schema.optional(Schema.Literals(["shared", "worktree"])),
  writablePaths: Schema.optional(Schema.Array(Schema.String)),
  acceptanceCriteria: Schema.optional(Schema.String),
  testCommand: Schema.optional(Schema.String),
});
export type SwarmInitialTaskSpec = typeof SwarmInitialTaskSpec.Type;

export const SwarmCreateRunInput = Schema.Struct({
  projectId: ProjectId,
  parentThreadId: Schema.optional(ThreadId),
  title: Schema.optional(TrimmedNonEmptyString),
  goal: TrimmedNonEmptyString,
  acceptanceCriteria: Schema.optional(Schema.String),
  testCommand: Schema.optional(Schema.String),
  botIds: Schema.optional(Schema.Array(BotId)),
  coordinatorBotId: Schema.optional(BotId),
  reviewerBotId: Schema.optional(BotId),
  limits: Schema.optional(
    Schema.Struct({
      maxConcurrentWorkers: Schema.optional(PositiveInt),
      maxTasks: Schema.optional(PositiveInt),
      maxDepth: Schema.optional(NonNegativeInt),
      maxAutoRetries: Schema.optional(NonNegativeInt),
      taskTimeoutMs: Schema.optional(PositiveInt),
      runTimeoutMs: Schema.optional(PositiveInt),
      maxObservableTurnsPerTask: Schema.optional(PositiveInt),
      costCapUsd: Schema.optional(Schema.NullOr(Schema.Number)),
    }),
  ),
  permissions: Schema.optional(
    Schema.Struct({
      readOnlyByDefault: Schema.optional(Schema.Boolean),
      writablePaths: Schema.optional(Schema.Array(Schema.String)),
      frozenTestPaths: Schema.optional(Schema.Array(Schema.String)),
      allowedRestrictedActions: Schema.optional(Schema.Array(SwarmRestrictedAction)),
      allowCrossProviderData: Schema.optional(Schema.Boolean),
    }),
  ),
  initialTasks: Schema.optional(Schema.Array(SwarmInitialTaskSpec)),
  autoStart: Schema.optional(Schema.Boolean),
  clientRequestId: Schema.optional(TrimmedNonEmptyString),
});
export type SwarmCreateRunInput = typeof SwarmCreateRunInput.Type;

export const SwarmAddTaskInput = Schema.Struct({
  swarmRunId: SwarmRunId,
  parentTaskId: Schema.optional(SwarmTaskId),
  title: TrimmedNonEmptyString,
  prompt: Schema.String,
  kind: SwarmTaskKind,
  dependencies: Schema.optional(Schema.Array(SwarmTaskId)),
  assignedBotId: Schema.optional(BotId),
  providerInstanceId: Schema.optional(ProviderInstanceId),
  model: Schema.optional(TrimmedNonEmptyString),
  isolation: Schema.optional(Schema.Literals(["shared", "worktree"])),
  writablePaths: Schema.optional(Schema.Array(Schema.String)),
  acceptanceCriteria: Schema.optional(Schema.String),
  testCommand: Schema.optional(Schema.String),
  createdByAgent: Schema.optional(Schema.Boolean),
  createdByThreadId: Schema.optional(ThreadId),
  dynamicReason: Schema.optional(Schema.String),
  triggerEvidence: Schema.optional(Schema.String),
  clientRequestId: Schema.optional(TrimmedNonEmptyString),
  dispatchImmediately: Schema.optional(Schema.Boolean),
});
export type SwarmAddTaskInput = typeof SwarmAddTaskInput.Type;

export const SwarmCancelRunInput = Schema.Struct({
  swarmRunId: SwarmRunId,
  reason: Schema.optional(Schema.String),
  clientRequestId: Schema.optional(TrimmedNonEmptyString),
});
export type SwarmCancelRunInput = typeof SwarmCancelRunInput.Type;

export const SwarmRequestApprovalInput = Schema.Struct({
  swarmRunId: SwarmRunId,
  taskId: Schema.optional(SwarmTaskId),
  action: SwarmRestrictedAction,
  target: TrimmedNonEmptyString,
  reason: TrimmedNonEmptyString,
  expiresInMs: Schema.optional(PositiveInt),
});
export type SwarmRequestApprovalInput = typeof SwarmRequestApprovalInput.Type;

export const SwarmDecideApprovalInput = Schema.Struct({
  approvalId: SwarmApprovalId,
  decision: Schema.Literals(["approved", "rejected"]),
  scopeGranted: Schema.optional(Schema.String),
  decidedBy: Schema.optional(Schema.String),
});
export type SwarmDecideApprovalInput = typeof SwarmDecideApprovalInput.Type;

export const SwarmReviewTaskInput = Schema.Struct({
  swarmRunId: SwarmRunId,
  taskId: SwarmTaskId,
  reviewerBotId: Schema.optional(BotId),
  reviewerProviderInstanceId: Schema.optional(ProviderInstanceId),
  reviewerModel: Schema.optional(TrimmedNonEmptyString),
  testCommand: Schema.optional(Schema.String),
  /** Optional override when reviewer is evaluated deterministically or externally. */
  explicitVerdict: Schema.optional(SwarmReviewerVerdict),
  explicitNotes: Schema.optional(Schema.String),
});
export type SwarmReviewTaskInput = typeof SwarmReviewTaskInput.Type;

export const SwarmPrepareHandoffInput = Schema.Struct({
  swarmRunId: SwarmRunId,
  fromTaskId: Schema.optional(SwarmTaskId),
  toTaskId: Schema.optional(SwarmTaskId),
  fromBotId: Schema.optional(BotId),
  toBotId: Schema.optional(BotId),
  fromProviderInstanceId: ProviderInstanceId,
  toProviderInstanceId: ProviderInstanceId,
  summary: Schema.String,
  openQuestions: Schema.optional(Schema.Array(Schema.String)),
  includeMemoryIds: Schema.optional(Schema.Array(BotMemoryId)),
});
export type SwarmPrepareHandoffInput = typeof SwarmPrepareHandoffInput.Type;

export const SwarmResolveRecoveryInput = Schema.Struct({
  swarmRunId: SwarmRunId,
  taskId: SwarmTaskId,
  resolution: Schema.Literals(["mark_completed", "mark_failed", "retry", "cancel"]),
  note: Schema.optional(Schema.String),
});
export type SwarmResolveRecoveryInput = typeof SwarmResolveRecoveryInput.Type;

export const BotMemoryEntry = Schema.Struct({
  memoryId: BotMemoryId,
  scope: BotMemoryScope,
  ownerBotId: Schema.NullOr(BotId),
  projectId: Schema.NullOr(ProjectId),
  title: TrimmedNonEmptyString,
  content: Schema.String,
  source: Schema.String,
  version: PositiveInt,
  tags: Schema.Array(Schema.String),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type BotMemoryEntry = typeof BotMemoryEntry.Type;

export const BotMemoryUpsertInput = Schema.Struct({
  memoryId: Schema.optional(BotMemoryId),
  scope: BotMemoryScope,
  ownerBotId: Schema.optional(Schema.NullOr(BotId)),
  projectId: Schema.optional(Schema.NullOr(ProjectId)),
  title: TrimmedNonEmptyString,
  content: Schema.String,
  source: TrimmedNonEmptyString,
  tags: Schema.optional(Schema.Array(Schema.String)),
});
export type BotMemoryUpsertInput = typeof BotMemoryUpsertInput.Type;

export const BotMemoryQueryInput = Schema.Struct({
  requesterBotId: Schema.optional(BotId),
  projectId: Schema.optional(ProjectId),
  scope: Schema.optional(BotMemoryScope),
  query: Schema.optional(Schema.String),
});
export type BotMemoryQueryInput = typeof BotMemoryQueryInput.Type;

export const BotSkillEntry = Schema.Struct({
  skillId: BotSkillId,
  botId: BotId,
  name: TrimmedNonEmptyString,
  version: PositiveInt,
  description: Schema.String,
  content: Schema.String,
  enabled: Schema.Boolean,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type BotSkillEntry = typeof BotSkillEntry.Type;

export const BotSkillUpsertInput = Schema.Struct({
  skillId: Schema.optional(BotSkillId),
  botId: BotId,
  name: TrimmedNonEmptyString,
  description: Schema.optional(Schema.String),
  content: Schema.String,
  enabled: Schema.optional(Schema.Boolean),
});
export type BotSkillUpsertInput = typeof BotSkillUpsertInput.Type;

export const BotContextSourcesInput = Schema.Struct({
  botId: Schema.optional(BotId),
  providerInstanceId: Schema.optional(ProviderInstanceId),
  projectId: Schema.optional(ProjectId),
  memoryScopes: Schema.optional(Schema.Array(BotMemoryScope)),
  skillBindings: Schema.optional(BotSkillBindings),
});
export type BotContextSourcesInput = typeof BotContextSourcesInput.Type;

export const BotContextSkill = Schema.Struct({
  ...BotSkillBinding.fields,
  name: Schema.String,
  location: Schema.String,
  available: Schema.Boolean,
  enabled: Schema.Boolean,
});
export type BotContextSkill = typeof BotContextSkill.Type;

export const BotContextSources = Schema.Struct({
  harnessSkills: Schema.Array(BotContextSkill),
  projectSkills: Schema.Array(BotContextSkill),
  projectMemories: Schema.Array(BotMemoryEntry),
  globalMemories: Schema.Array(BotMemoryEntry),
  globalSkills: Schema.Array(BotContextSkill),
  botSkills: Schema.Array(BotSkillEntry),
  memoryScopes: Schema.Array(BotMemoryScope),
});
export type BotContextSources = typeof BotContextSources.Type;

export const BotGroupRoom = Schema.Struct({
  roomId: BotGroupRoomId,
  projectId: ProjectId,
  name: TrimmedNonEmptyString,
  memberBotIds: Schema.Array(BotId),
  directBotId: Schema.optional(BotId),
  maxWakesPerTurn: PositiveInt,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type BotGroupRoom = typeof BotGroupRoom.Type;

export const BotGroupMessage = Schema.Struct({
  messageId: BotGroupMessageId,
  roomId: BotGroupRoomId,
  senderType: Schema.Literals(["user", "bot", "system"]),
  senderId: Schema.String,
  recipientBotIds: Schema.Array(BotId),
  content: Schema.String,
  wakeDepth: NonNegativeInt,
  escalatedSwarmRunId: Schema.NullOr(SwarmRunId),
  escalationAuthorizedBy: Schema.NullOr(Schema.String),
  createdAt: IsoDateTime,
});
export type BotGroupMessage = typeof BotGroupMessage.Type;

export const BotGroupCreateRoomInput = Schema.Struct({
  projectId: ProjectId,
  name: TrimmedNonEmptyString,
  memberBotIds: Schema.Array(BotId),
  directBotId: Schema.optional(BotId),
  maxWakesPerTurn: Schema.optional(PositiveInt),
});
export type BotGroupCreateRoomInput = typeof BotGroupCreateRoomInput.Type;

export const BotGroupPostMessageInput = Schema.Struct({
  roomId: BotGroupRoomId,
  senderType: Schema.Literals(["user", "bot"]),
  senderId: TrimmedNonEmptyString,
  recipientBotIds: Schema.optional(Schema.Array(BotId)),
  content: TrimmedNonEmptyString,
  wakeDepth: Schema.optional(NonNegativeInt),
});
export type BotGroupPostMessageInput = typeof BotGroupPostMessageInput.Type;

export const BotGroupEscalateInput = Schema.Struct({
  roomId: BotGroupRoomId,
  messageId: BotGroupMessageId,
  authorizedBy: TrimmedNonEmptyString,
  goal: TrimmedNonEmptyString,
  writablePaths: Schema.optional(Schema.Array(Schema.String)),
  frozenTestPaths: Schema.optional(Schema.Array(Schema.String)),
  testCommand: Schema.optional(Schema.String),
});
export type BotGroupEscalateInput = typeof BotGroupEscalateInput.Type;

export const GraphWorkflowNodeKind = Schema.Literals([
  "start",
  "agent",
  "swarm",
  "condition",
  "join",
  "approval",
  "loop",
  "end",
]);
export type GraphWorkflowNodeKind = typeof GraphWorkflowNodeKind.Type;

export const GraphWorkflowNode = Schema.Struct({
  id: TrimmedNonEmptyString,
  kind: GraphWorkflowNodeKind,
  label: TrimmedNonEmptyString,
  botId: Schema.optional(BotId),
  prompt: Schema.optional(Schema.String),
  /** Expression evaluated against run inputs/outputs for condition nodes (e.g. "score >= 0.8" or "approved == true"). */
  conditionExpr: Schema.optional(Schema.String),
  maxIterations: Schema.optional(PositiveInt),
  position: Schema.optional(Schema.Struct({ x: Schema.Number, y: Schema.Number })),
});
export type GraphWorkflowNode = typeof GraphWorkflowNode.Type;

export const GraphWorkflowEdge = Schema.Struct({
  id: TrimmedNonEmptyString,
  from: TrimmedNonEmptyString,
  to: TrimmedNonEmptyString,
  branch: Schema.optional(Schema.Literals(["always", "true", "false", "loop_body", "loop_exit"])),
});
export type GraphWorkflowEdge = typeof GraphWorkflowEdge.Type;

export const GraphWorkflowDefinition = Schema.Struct({
  workflowId: GraphWorkflowId,
  projectId: Schema.NullOr(ProjectId),
  name: TrimmedNonEmptyString,
  version: PositiveInt,
  description: Schema.String,
  nodes: Schema.Array(GraphWorkflowNode),
  edges: Schema.Array(GraphWorkflowEdge),
  maxLoopIterations: PositiveInt,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type GraphWorkflowDefinition = typeof GraphWorkflowDefinition.Type;

export const GraphWorkflowNodeExecution = Schema.Struct({
  nodeId: Schema.String,
  kind: GraphWorkflowNodeKind,
  status: Schema.Literals([
    "pending",
    "running",
    "waiting_approval",
    "completed",
    "skipped",
    "failed",
  ]),
  iteration: NonNegativeInt,
  branchTaken: Schema.NullOr(Schema.String),
  output: Schema.NullOr(Schema.Json),
  startedAt: Schema.NullOr(IsoDateTime),
  endedAt: Schema.NullOr(IsoDateTime),
});
export type GraphWorkflowNodeExecution = typeof GraphWorkflowNodeExecution.Type;

export const GraphWorkflowRun = Schema.Struct({
  runId: GraphWorkflowRunId,
  workflowId: GraphWorkflowId,
  workflowVersion: PositiveInt,
  status: Schema.Literals(["running", "waiting_approval", "completed", "failed", "cancelled"]),
  inputs: Schema.Json,
  outputs: Schema.NullOr(Schema.Json),
  replayOfRunId: Schema.NullOr(GraphWorkflowRunId),
  nodeExecutions: Schema.Array(GraphWorkflowNodeExecution),
  loopCounts: Schema.Record(Schema.String, NonNegativeInt),
  startedAt: IsoDateTime,
  endedAt: Schema.NullOr(IsoDateTime),
});
export type GraphWorkflowRun = typeof GraphWorkflowRun.Type;

export const GraphWorkflowSaveInput = Schema.Struct({
  workflowId: Schema.optional(GraphWorkflowId),
  projectId: Schema.optional(Schema.NullOr(ProjectId)),
  name: TrimmedNonEmptyString,
  description: Schema.optional(Schema.String),
  nodes: Schema.Array(GraphWorkflowNode),
  edges: Schema.Array(GraphWorkflowEdge),
  maxLoopIterations: Schema.optional(PositiveInt),
});
export type GraphWorkflowSaveInput = typeof GraphWorkflowSaveInput.Type;

export const GraphWorkflowRunInput = Schema.Struct({
  workflowId: GraphWorkflowId,
  inputs: Schema.optional(Schema.Json),
  replayOfRunId: Schema.optional(GraphWorkflowRunId),
});
export type GraphWorkflowRunInput = typeof GraphWorkflowRunInput.Type;

export const GraphWorkflowApproveInput = Schema.Struct({
  runId: GraphWorkflowRunId,
  nodeId: TrimmedNonEmptyString,
  approved: Schema.Boolean,
});
export type GraphWorkflowApproveInput = typeof GraphWorkflowApproveInput.Type;

export const SwarmRoutineTriggerType = Schema.Literals(["interval", "cron", "webhook", "manual"]);
export type SwarmRoutineTriggerType = typeof SwarmRoutineTriggerType.Type;

export const SwarmRoutine = Schema.Struct({
  routineId: SwarmRoutineId,
  projectId: ProjectId,
  name: TrimmedNonEmptyString,
  goalTemplate: Schema.String,
  triggerType: SwarmRoutineTriggerType,
  scheduleExpr: Schema.NullOr(Schema.String),
  enabled: Schema.Boolean,
  botIds: Schema.Array(BotId),
  limits: SwarmLimits,
  permissions: SwarmPermissions,
  lastTriggerKey: Schema.NullOr(Schema.String),
  lastSwarmRunId: Schema.NullOr(SwarmRunId),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type SwarmRoutine = typeof SwarmRoutine.Type;

export const SwarmRoutineTriggerRecord = Schema.Struct({
  routineId: SwarmRoutineId,
  triggerKey: Schema.String,
  swarmRunId: Schema.NullOr(SwarmRunId),
  status: Schema.Literals(["triggered", "deduplicated", "paused", "cancelled", "recovered"]),
  triggeredAt: IsoDateTime,
});
export type SwarmRoutineTriggerRecord = typeof SwarmRoutineTriggerRecord.Type;

export const SwarmRoutineSaveInput = Schema.Struct({
  routineId: Schema.optional(SwarmRoutineId),
  projectId: ProjectId,
  name: TrimmedNonEmptyString,
  goalTemplate: TrimmedNonEmptyString,
  triggerType: SwarmRoutineTriggerType,
  scheduleExpr: Schema.optional(Schema.NullOr(Schema.String)),
  enabled: Schema.optional(Schema.Boolean),
  botIds: Schema.optional(Schema.Array(BotId)),
  writablePaths: Schema.optional(Schema.Array(Schema.String)),
});
export type SwarmRoutineSaveInput = typeof SwarmRoutineSaveInput.Type;

export const SwarmRoutineTriggerInput = Schema.Struct({
  routineId: SwarmRoutineId,
  triggerKey: TrimmedNonEmptyString,
});
export type SwarmRoutineTriggerInput = typeof SwarmRoutineTriggerInput.Type;

export const RemoteSwarmNodeStatus = Schema.Literals(["online", "offline", "revoked"]);
export type RemoteSwarmNodeStatus = typeof RemoteSwarmNodeStatus.Type;

export const RemoteSwarmNode = Schema.Struct({
  nodeId: RemoteSwarmNodeId,
  environmentId: EnvironmentId,
  label: TrimmedNonEmptyString,
  status: RemoteSwarmNodeStatus,
  grantedScopes: Schema.Array(Schema.String),
  allowedProjectIds: Schema.Array(ProjectId),
  allowedWritablePaths: Schema.Array(Schema.String),
  lastHeartbeatAt: IsoDateTime,
  revokedAt: Schema.NullOr(IsoDateTime),
  createdAt: IsoDateTime,
});
export type RemoteSwarmNode = typeof RemoteSwarmNode.Type;

export const RemoteSwarmDispatch = Schema.Struct({
  dispatchId: TrimmedNonEmptyString,
  nodeId: RemoteSwarmNodeId,
  swarmRunId: SwarmRunId,
  taskId: SwarmTaskId,
  effectiveWritablePaths: Schema.Array(Schema.String),
  status: Schema.Literals([
    "dispatched",
    "disconnected",
    "reconnected",
    "completed",
    "revoked",
    "failed",
  ]),
  resultSummary: Schema.NullOr(Schema.String),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type RemoteSwarmDispatch = typeof RemoteSwarmDispatch.Type;

export const RemoteSwarmRegisterNodeInput = Schema.Struct({
  environmentId: EnvironmentId,
  label: TrimmedNonEmptyString,
  grantedScopes: Schema.Array(Schema.String),
  allowedProjectIds: Schema.Array(ProjectId),
  allowedWritablePaths: Schema.Array(Schema.String),
});
export type RemoteSwarmRegisterNodeInput = typeof RemoteSwarmRegisterNodeInput.Type;

export const RemoteSwarmDispatchInput = Schema.Struct({
  nodeId: RemoteSwarmNodeId,
  swarmRunId: SwarmRunId,
  taskId: SwarmTaskId,
  requestedWritablePaths: Schema.Array(Schema.String),
});
export type RemoteSwarmDispatchInput = typeof RemoteSwarmDispatchInput.Type;

export const SwarmEvalCase = Schema.Struct({
  caseId: TrimmedNonEmptyString,
  title: TrimmedNonEmptyString,
  repoCommitSha: Schema.String,
  prompt: Schema.String,
  testCommand: Schema.String,
  heldOut: Schema.Boolean,
});
export type SwarmEvalCase = typeof SwarmEvalCase.Type;

export const SwarmEvalDataset = Schema.Struct({
  datasetId: SwarmEvalDatasetId,
  name: TrimmedNonEmptyString,
  version: PositiveInt,
  cases: Schema.Array(SwarmEvalCase),
  createdAt: IsoDateTime,
});
export type SwarmEvalDataset = typeof SwarmEvalDataset.Type;

export const SwarmEvalMetrics = Schema.Struct({
  sampleCount: NonNegativeInt,
  passRate: Schema.Number,
  firstPassRate: Schema.Number,
  humanInterventions: NonNegativeInt,
  regressions: NonNegativeInt,
  medianDurationMs: Schema.Number,
  p95DurationMs: Schema.Number,
  observableCostUsd: Schema.NullOr(Schema.Number),
  cancelSuccessRate: Schema.Number,
  permissionViolations: NonNegativeInt,
});
export type SwarmEvalMetrics = typeof SwarmEvalMetrics.Type;

export const SwarmEvalRun = Schema.Struct({
  evalRunId: SwarmEvalRunId,
  datasetId: SwarmEvalDatasetId,
  datasetVersion: PositiveInt,
  mode: Schema.Literals(["single_agent", "swarm"]),
  configLabel: Schema.String,
  providerVersions: Schema.Record(Schema.String, Schema.String),
  heldOutOnly: Schema.Boolean,
  metrics: SwarmEvalMetrics,
  failedCaseIds: Schema.Array(Schema.String),
  createdAt: IsoDateTime,
});
export type SwarmEvalRun = typeof SwarmEvalRun.Type;

export const SwarmProposalTargetType = Schema.Literals(["routing", "rule", "skill"]);
export type SwarmProposalTargetType = typeof SwarmProposalTargetType.Type;

export const SwarmProposalStatus = Schema.Literals([
  "draft",
  "evaluated",
  "active",
  "rejected",
  "rolled_back",
]);
export type SwarmProposalStatus = typeof SwarmProposalStatus.Type;

export const SwarmCandidateProposal = Schema.Struct({
  proposalId: SwarmProposalId,
  targetType: SwarmProposalTargetType,
  title: TrimmedNonEmptyString,
  version: PositiveInt,
  previousProposalId: Schema.NullOr(SwarmProposalId),
  diffSummary: Schema.String,
  payload: Schema.Json,
  baselineEvalRunId: Schema.NullOr(SwarmEvalRunId),
  candidateEvalRunId: Schema.NullOr(SwarmEvalRunId),
  status: SwarmProposalStatus,
  reviewedBy: Schema.NullOr(Schema.String),
  reviewedAt: Schema.NullOr(IsoDateTime),
  appliedAt: Schema.NullOr(IsoDateTime),
  rolledBackAt: Schema.NullOr(IsoDateTime),
  createdAt: IsoDateTime,
});
export type SwarmCandidateProposal = typeof SwarmCandidateProposal.Type;

export const SwarmEvalCreateDatasetInput = Schema.Struct({
  name: TrimmedNonEmptyString,
  cases: Schema.Array(SwarmEvalCase),
});
export type SwarmEvalCreateDatasetInput = typeof SwarmEvalCreateDatasetInput.Type;

export const SwarmEvalRecordRunInput = Schema.Struct({
  datasetId: SwarmEvalDatasetId,
  mode: Schema.Literals(["single_agent", "swarm"]),
  configLabel: TrimmedNonEmptyString,
  providerVersions: Schema.Record(Schema.String, Schema.String),
  heldOutOnly: Schema.optional(Schema.Boolean),
  caseResults: Schema.Array(
    Schema.Struct({
      caseId: TrimmedNonEmptyString,
      passed: Schema.Boolean,
      firstPass: Schema.Boolean,
      humanInterventions: NonNegativeInt,
      regression: Schema.Boolean,
      durationMs: NonNegativeInt,
      observableCostUsd: Schema.NullOr(Schema.Number),
      cancelSucceeded: Schema.optional(Schema.Boolean),
      permissionViolations: NonNegativeInt,
    }),
  ),
});
export type SwarmEvalRecordRunInput = typeof SwarmEvalRecordRunInput.Type;

export const SwarmCreateProposalInput = Schema.Struct({
  targetType: SwarmProposalTargetType,
  title: TrimmedNonEmptyString,
  diffSummary: Schema.String,
  payload: Schema.Json,
  baselineEvalRunId: Schema.optional(SwarmEvalRunId),
  candidateEvalRunId: Schema.optional(SwarmEvalRunId),
});
export type SwarmCreateProposalInput = typeof SwarmCreateProposalInput.Type;

export const SwarmReviewProposalInput = Schema.Struct({
  proposalId: SwarmProposalId,
  action: Schema.Literals(["approve_and_activate", "reject", "rollback"]),
  reviewedBy: TrimmedNonEmptyString,
});
export type SwarmReviewProposalInput = typeof SwarmReviewProposalInput.Type;
