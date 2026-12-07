// @effect-diagnostics-next-line nodeBuiltinImport:off -- Git diff/worktree/test verification for Swarm evidence and independent review.
import * as NodeChildProcess from "node:child_process";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- UUID allocation for Swarm runs, tasks, approvals, evidence, and handoffs.
import * as NodeCrypto from "node:crypto";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Isolated review checkout preparation and cleanup.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Path helpers for worktree diffs.
import * as NodePath from "node:path";

import {
  type BotFrozenBinding,
  type BotGroupEscalateInput,
  CommandId,
  DEFAULT_SWARM_LIMITS,
  IsoDateTime,
  type NodeId,
  type ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  resolveProjectProviderInstanceEnabled,
  type RunId,
  type SwarmAddTaskInput,
  SwarmApprovalId,
  type SwarmApprovalRequest,
  type SwarmCancelRunInput,
  type SwarmCreateRunInput,
  type SwarmDecideApprovalInput,
  type SwarmEvidence,
  SwarmEvidenceId,
  SwarmHandoffId,
  type SwarmHandoffPackage,
  type SwarmLimits,
  type SwarmPermissions,
  type SwarmPrepareHandoffInput,
  type SwarmRequestApprovalInput,
  SwarmRequestError,
  type SwarmResolveRecoveryInput,
  type SwarmReviewerVerdict,
  type SwarmReviewTaskInput,
  type SwarmRunDetail,
  SwarmRunId,
  type SwarmRunStatus,
  type SwarmRunSummary,
  SwarmTaskId,
  type SwarmTaskNode,
  type SwarmTaskStatus,
  type ThreadId,
} from "@samuel/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import { DEFAULT_PROVIDER_RUN_CAP } from "@samuel/contracts";

import packageJson from "../../package.json" with { type: "json" };
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as BotContext from "./BotContextService.ts";
import * as BotService from "./BotService.ts";
import {
  ACTIVE_TASK_STATUSES,
  assertRestrictedActionAllowed,
  assertWritablePathInWorkspace,
  canBotReadMemory,
  computeFrozenTestHashes,
  computeTaskFingerprint,
  intersectWritablePaths,
  providerRateLimitDelayMs,
  redactSecrets,
  selectDispatchableTasks,
  sha256Text,
  TERMINAL_TASK_STATUSES,
  verifyFrozenTestHashes,
  wouldCreateCycle,
} from "./SwarmGuard.ts";
import * as SwarmStore from "./SwarmStore.ts";

const nowIsoEffect = DateTime.now.pipe(
  Effect.map((dt) => IsoDateTime.make(DateTime.formatIso(dt))),
);
const isSwarmRequestError = Schema.is(SwarmRequestError);
const isoAfterMs = (nowMs: number, deltaMs: number): IsoDateTime =>
  IsoDateTime.make(DateTime.formatIso(DateTime.makeUnsafe(nowMs + deltaMs)));

function execGit(
  cwd: string,
  args: ReadonlyArray<string>,
): { readonly ok: boolean; readonly stdout: string; readonly stderr: string } {
  const result = NodeChildProcess.spawnSync("git", [...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function resolveGitHead(workspaceRoot: string): string | null {
  const res = execGit(workspaceRoot, ["rev-parse", "HEAD"]);
  return res.ok ? res.stdout.trim() || null : null;
}

function extractDiffModifiedFiles(diffText: string): ReadonlyArray<string> {
  const files = new Set<string>();
  for (const line of diffText.split("\n")) {
    const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
    if (match) {
      files.add(match[2]!);
    }
  }
  return [...files];
}

function runShellCommand(
  cwd: string,
  command: string,
  timeoutMs: number,
): {
  readonly exitCode: number;
  readonly output: string;
} {
  const result = NodeChildProcess.spawnSync("/bin/sh", ["-lc", command], {
    cwd,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 8 * 1024 * 1024,
  });
  const combined = [result.stdout ?? "", result.stderr ?? ""].filter(Boolean).join("\n");
  return {
    exitCode: result.status ?? (result.signal ? 128 : 1),
    output: redactSecrets(combined).text.slice(0, 16_000),
  };
}

function deriveRunStatus(
  currentStatus: SwarmRunStatus,
  tasks: ReadonlyArray<SwarmTaskNode>,
): SwarmRunStatus {
  if (currentStatus === "CANCELLING") {
    const stillActive = tasks.some((task) => ACTIVE_TASK_STATUSES.has(task.status));
    return stillActive ? "CANCELLING" : "CANCELLED";
  }
  if (currentStatus === "CANCELLED") return "CANCELLED";
  if (tasks.length === 0) return currentStatus;
  if (tasks.some((task) => task.status === "RECOVERY_REQUIRED")) return "RECOVERY_REQUIRED";
  if (tasks.some((task) => task.status === "HUMAN_REVIEW")) return "HUMAN_REVIEW";
  if (tasks.some((task) => task.status === "REVIEWING")) return "REVIEWING";
  if (tasks.some((task) => task.status === "RUNNING" || task.status === "RETRYING"))
    return "RUNNING";
  if (tasks.every((task) => task.status === "COMPLETED")) return "COMPLETED";
  if (
    tasks.some((task) => task.status === "FAILED") &&
    tasks.every((task) => TERMINAL_TASK_STATUSES.has(task.status))
  ) {
    return "FAILED";
  }
  if (tasks.some((task) => task.status === "READY" || task.status === "PENDING")) return "READY";
  return currentStatus;
}

export interface SwarmServiceShape {
  readonly listRuns: (filter?: {
    readonly projectId?: ProjectId | undefined;
    readonly parentThreadId?: ThreadId | undefined;
  }) => Effect.Effect<ReadonlyArray<SwarmRunSummary>, SwarmRequestError>;
  readonly getRun: (swarmRunId: SwarmRunId) => Effect.Effect<SwarmRunDetail, SwarmRequestError>;
  readonly findRunByThreadId: (
    threadId: ThreadId,
  ) => Effect.Effect<SwarmRunDetail | null, SwarmRequestError>;
  readonly createRun: (
    input: SwarmCreateRunInput,
  ) => Effect.Effect<SwarmRunDetail, SwarmRequestError>;
  readonly addTask: (input: SwarmAddTaskInput) => Effect.Effect<SwarmTaskNode, SwarmRequestError>;
  readonly dispatchReadyTasks: (
    swarmRunId: SwarmRunId,
  ) => Effect.Effect<SwarmRunDetail, SwarmRequestError>;
  readonly withProviderAdmission: <A, E, R>(
    instanceId: ProviderInstanceId,
    start: Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E | SwarmRequestError, R>;
  readonly syncRunFromThreads: (
    swarmRunId: SwarmRunId,
  ) => Effect.Effect<SwarmRunDetail, SwarmRequestError>;
  readonly reviewTask: (
    input: SwarmReviewTaskInput,
  ) => Effect.Effect<SwarmRunDetail, SwarmRequestError>;
  readonly cancelRun: (
    input: SwarmCancelRunInput,
  ) => Effect.Effect<SwarmRunDetail, SwarmRequestError>;
  readonly requestApproval: (
    input: SwarmRequestApprovalInput,
  ) => Effect.Effect<SwarmApprovalRequest, SwarmRequestError>;
  readonly decideApproval: (
    input: SwarmDecideApprovalInput,
  ) => Effect.Effect<SwarmApprovalRequest, SwarmRequestError>;
  readonly checkRestrictedAction: (input: {
    readonly swarmRunId: SwarmRunId;
    readonly action: SwarmApprovalRequest["action"];
    readonly target: string;
  }) => Effect.Effect<void, SwarmRequestError>;
  readonly prepareHandoff: (
    input: SwarmPrepareHandoffInput,
  ) => Effect.Effect<SwarmHandoffPackage, SwarmRequestError>;
  readonly reconcileOnStartup: Effect.Effect<
    {
      readonly checkedRuns: number;
      readonly recoveryRequiredTasks: number;
      readonly reconciledTasks: number;
    },
    SwarmRequestError
  >;
  readonly resolveRecovery: (
    input: SwarmResolveRecoveryInput,
  ) => Effect.Effect<SwarmRunDetail, SwarmRequestError>;
  readonly recordExternalDelegation: (input: {
    readonly parentThreadId: ThreadId;
    readonly title: string;
    readonly prompt: string;
    readonly providerInstanceId: ProviderInstanceId;
    readonly driverKind: ProviderDriverKind;
    readonly model: string | null;
    readonly isolation: "shared" | "worktree";
    readonly delegatedTaskId: NodeId;
    readonly childThreadId: ThreadId | null;
    readonly childRunId: RunId | null;
    readonly clientRequestId: string | undefined;
  }) => Effect.Effect<SwarmTaskNode | null, SwarmRequestError>;
  readonly escalateGroupMessageToSwarm: (
    input: BotGroupEscalateInput,
  ) => Effect.Effect<SwarmRunDetail, SwarmRequestError>;
}

export class SwarmService extends Context.Service<SwarmService, SwarmServiceShape>()(
  "samuel/swarm/SwarmService",
) {}

export const layer: Layer.Layer<
  SwarmService,
  never,
  | SwarmStore.SwarmStore
  | BotService.BotService
  | BotContext.BotContextService
  | ProjectStore.ProjectStoreV2
  | ProviderRegistry.ProviderRegistry
  | ServerSettings.ServerSettingsService
  | ThreadManagementService.ThreadManagementService
  | ThreadLaunchService.ThreadLaunchService
> = Layer.effect(
  SwarmService,
  Effect.gen(function* () {
    const store = yield* SwarmStore.SwarmStore;
    const bots = yield* BotService.BotService;
    const botContext = yield* BotContext.BotContextService;
    const projectStore = yield* ProjectStore.ProjectStoreV2;
    const providerRegistry = yield* ProviderRegistry.ProviderRegistry;
    const serverSettings = yield* ServerSettings.ServerSettingsService;
    const threadManagement = yield* ThreadManagementService.ThreadManagementService;
    const threadLaunch = yield* ThreadLaunchService.ThreadLaunchService;
    const dispatchLock = yield* Semaphore.make(1);
    const scope = yield* Effect.scope;

    const contextFor = (
      bot: BotFrozenBinding | undefined,
      projectId: ProjectId,
      providerInstanceId: ProviderInstanceId,
    ) => (bot ? botContext.prompt({ ...bot, providerInstanceId }, projectId) : Effect.succeed(""));

    const providerCaps = serverSettings.getSettings.pipe(
      Effect.map(
        (settings): Readonly<Record<string, number>> => settings.maxConcurrentRunsPerProvider,
      ),
      Effect.orElseSucceed((): Readonly<Record<string, number>> => ({})),
    );

    const withProviderAdmission: SwarmServiceShape["withProviderAdmission"] = Effect.fn(
      "SwarmService.withProviderAdmission",
    )(function* <A, E, R>(instanceId: ProviderInstanceId, start: Effect.Effect<A, E, R>) {
      const caps = yield* providerCaps;
      const { active, retryAt } = yield* store.providerDispatchState(instanceId);
      const nowMs = yield* Clock.currentTimeMillis;
      if (retryAt !== null && Date.parse(retryAt) > nowMs) {
        return yield* new SwarmRequestError({
          code: "budget_exceeded",
          message: `Provider '${instanceId}' is cooling down until ${retryAt}.`,
        });
      }
      const cap = caps?.[instanceId] ?? DEFAULT_PROVIDER_RUN_CAP;
      if (active >= cap) {
        return yield* new SwarmRequestError({
          code: "budget_exceeded",
          message: `Provider '${instanceId}' has reached its concurrent run limit (${cap}).`,
        });
      }
      return yield* start;
    }, dispatchLock.withPermit);

    const requireRunDetail = Effect.fn("SwarmService.requireRunDetail")(function* (
      swarmRunId: SwarmRunId,
    ) {
      const detail = yield* store.getSwarmRunDetail(swarmRunId);
      if (detail === null) {
        return yield* new SwarmRequestError({
          code: "not_found",
          message: `Swarm run '${swarmRunId}' not found.`,
        });
      }
      return detail;
    });

    const resolveProviderMeta = Effect.fn("SwarmService.resolveProviderMeta")(function* (input: {
      readonly projectId: ProjectId;
      readonly providerInstanceId: ProviderInstanceId;
      readonly requestedModel: string | null;
      readonly enforceAvailable: boolean;
    }) {
      const providers = yield* providerRegistry.getProviders;
      const settings = yield* serverSettings.getSettings.pipe(Effect.orElseSucceed(() => null));
      const provider = providers.find((p) => p.instanceId === input.providerInstanceId);
      const enabledForProject =
        settings === null
          ? true
          : resolveProjectProviderInstanceEnabled(
              settings,
              input.projectId,
              input.providerInstanceId,
            );

      if (input.enforceAvailable) {
        if (!provider) {
          return yield* new SwarmRequestError({
            code: "provider_unavailable",
            message: `Provider instance '${input.providerInstanceId}' is not installed or registered.`,
          });
        }
        if (!enabledForProject || !provider.enabled) {
          return yield* new SwarmRequestError({
            code: "provider_unavailable",
            message: `Provider instance '${input.providerInstanceId}' is disabled for project ${input.projectId}.`,
          });
        }
        if (provider.status === "error" || provider.installed === false) {
          return yield* new SwarmRequestError({
            code: "provider_unavailable",
            message: `Provider instance '${input.providerInstanceId}' is unavailable: ${provider.message ?? provider.status}.`,
          });
        }
        if (
          input.requestedModel !== null &&
          provider.models.length > 0 &&
          !provider.models.some((m) => m.slug === input.requestedModel)
        ) {
          return yield* new SwarmRequestError({
            code: "invalid_request",
            message: `Model '${input.requestedModel}' is not advertised by provider instance '${input.providerInstanceId}'.`,
          });
        }
      }

      const driverKind =
        provider?.driver ??
        (input.providerInstanceId.toLowerCase().includes("opencode")
          ? ProviderDriverKind.make("opencode")
          : input.providerInstanceId.toLowerCase().includes("claude")
            ? ProviderDriverKind.make("claudeAgent")
            : ProviderDriverKind.make("codex"));
      const fallbackModel = provider?.models[0]?.slug ?? null;
      return {
        driverKind,
        model: input.requestedModel ?? fallbackModel,
        version: provider?.version ?? null,
      };
    });

    const addTaskInternal = Effect.fn("SwarmService.addTaskInternal")(function* (
      input: SwarmAddTaskInput,
    ) {
      const now = yield* nowIsoEffect;
      if (input.clientRequestId !== undefined) {
        const receiptKey = `swarm:addTask:${input.swarmRunId}:${input.clientRequestId}`;
        const existingReceipt = yield* store.getReceipt(receiptKey);
        if (existingReceipt !== null) {
          const existingTask = yield* store.getSwarmTask(existingReceipt.resultId as SwarmTaskId);
          if (existingTask !== null) {
            return existingTask;
          }
        }
      }

      const run = yield* requireRunDetail(input.swarmRunId);
      if (
        run.status === "CANCELLING" ||
        run.status === "CANCELLED" ||
        run.status === "COMPLETED" ||
        run.status === "FAILED"
      ) {
        return yield* new SwarmRequestError({
          code: "invalid_state",
          message: `Cannot add tasks to Swarm run '${run.swarmRunId}' in status '${run.status}'.`,
        });
      }

      const nowMs = yield* Clock.currentTimeMillis;
      if (run.deadlineAt !== null && nowMs > Date.parse(run.deadlineAt)) {
        return yield* new SwarmRequestError({
          code: "budget_exceeded",
          message: `Swarm run '${run.swarmRunId}' exceeded its deadline (${run.deadlineAt}).`,
        });
      }

      if (run.tasks.length >= run.limits.maxTasks) {
        return yield* new SwarmRequestError({
          code: "budget_exceeded",
          message: `Swarm run '${run.swarmRunId}' reached maxTasks limit (${run.limits.maxTasks}).`,
        });
      }

      let depth = 0;
      if (input.parentTaskId !== undefined) {
        const parentTask = run.tasks.find((t) => t.taskId === input.parentTaskId);
        if (!parentTask) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Parent task '${input.parentTaskId}' not found in Swarm run '${run.swarmRunId}'.`,
          });
        }
        depth = parentTask.depth + 1;
      }
      if (depth > run.limits.maxDepth) {
        return yield* new SwarmRequestError({
          code: "depth_exceeded",
          message: `Task depth ${depth} exceeds maxDepth (${run.limits.maxDepth}).`,
        });
      }

      const dependencies = input.dependencies ?? [];
      for (const depId of dependencies) {
        if (!run.tasks.some((t) => t.taskId === depId)) {
          return yield* new SwarmRequestError({
            code: "invalid_request",
            message: `Dependency task '${depId}' does not exist in Swarm run '${run.swarmRunId}'.`,
          });
        }
      }

      const taskId = SwarmTaskId.make(`stask:${NodeCrypto.randomUUID()}`);
      if (wouldCreateCycle(run.tasks, taskId, dependencies)) {
        return yield* new SwarmRequestError({
          code: "cycle_detected",
          message: `Adding task '${input.title}' with dependencies [${dependencies.join(", ")}] would create a cycle.`,
        });
      }

      // Resolve bot / provider binding
      let assignedBot: BotFrozenBinding | undefined;
      if (input.assignedBotId !== undefined) {
        const liveBot = yield* bots.getBot(input.assignedBotId);
        if (liveBot.status !== "active") {
          return yield* new SwarmRequestError({
            code: "bot_disabled",
            message: `Bot '${liveBot.name}' (${liveBot.botId}) is disabled and cannot accept new tasks.`,
          });
        }
        if (
          liveBot.allowedProjectIds.length > 0 &&
          !liveBot.allowedProjectIds.includes(run.projectId)
        ) {
          return yield* new SwarmRequestError({
            code: "permission_denied",
            message: `Bot '${liveBot.name}' is not authorized for project '${run.projectId}'.`,
          });
        }
        assignedBot =
          run.frozenBots.find((b) => b.botId === input.assignedBotId) ??
          BotService.freezeBotBinding(liveBot);
      }

      const providerInstanceId =
        input.providerInstanceId ??
        assignedBot?.providerInstanceId ??
        run.frozenBots[0]?.providerInstanceId ??
        ProviderInstanceId.make("codex");
      const requestedModel = input.model ?? assignedBot?.model ?? null;

      const providerMeta = yield* resolveProviderMeta({
        projectId: run.projectId,
        providerInstanceId,
        requestedModel,
        enforceAvailable: input.dispatchImmediately ?? false,
      });

      // Intersect writable paths against run permissions AND bot writable paths
      const effectiveWritable = yield* Effect.try({
        try: () => {
          const runPaths = intersectWritablePaths(
            run.permissions.writablePaths,
            input.writablePaths ?? [],
          );
          return assignedBot
            ? intersectWritablePaths(assignedBot.writablePaths, runPaths)
            : runPaths;
        },
        catch: (cause) => {
          if (isSwarmRequestError(cause)) return cause;
          throw cause;
        },
      });

      // Single-writer enforcement: never allow two concurrent/active tasks to write overlapping paths
      if (effectiveWritable.length > 0) {
        for (const p of effectiveWritable) {
          if (
            run.permissions.frozenTestPaths.some(
              (frozen) => frozen === p || p.startsWith(`${frozen}/`) || frozen.startsWith(`${p}/`),
            )
          ) {
            return yield* new SwarmRequestError({
              code: "frozen_test_tampered",
              message: `Writable path '${p}' overlaps frozen test path.`,
            });
          }
        }
      }

      const isolation: "shared" | "worktree" =
        effectiveWritable.length > 0 || input.kind === "implement"
          ? "worktree"
          : (input.isolation ?? "shared");

      const fingerprint = computeTaskFingerprint({
        kind: input.kind,
        title: input.title,
        prompt: input.prompt,
        providerInstanceId,
        writablePaths: effectiveWritable,
        parentTaskId: input.parentTaskId ?? null,
      });

      const duplicate = run.tasks.find(
        (existing) =>
          existing.fingerprint === fingerprint &&
          existing.status !== "CANCELLED" &&
          existing.status !== "FAILED",
      );
      if (duplicate !== undefined) {
        return yield* new SwarmRequestError({
          code: "duplicate_task",
          message: `Semantically duplicate task already exists as '${duplicate.taskId}' (${duplicate.status}).`,
        });
      }

      const depsCompleted = dependencies.every(
        (depId) => run.tasks.find((t) => t.taskId === depId)?.status === "COMPLETED",
      );

      const task: SwarmTaskNode = {
        taskId,
        swarmRunId: run.swarmRunId,
        parentTaskId: input.parentTaskId ?? null,
        title: input.title,
        prompt: redactSecrets(input.prompt).text,
        kind: input.kind,
        status: depsCompleted ? "READY" : "PENDING",
        depth,
        dependencies: [...dependencies],
        fingerprint,
        clientRequestId: input.clientRequestId ?? null,
        assignedBotId: input.assignedBotId ?? null,
        providerInstanceId,
        driverKind: providerMeta.driverKind,
        requestedModel: providerMeta.model,
        executedModel: null,
        isolation,
        writablePaths: [...effectiveWritable],
        acceptanceCriteria: input.acceptanceCriteria ?? run.acceptanceCriteria,
        testCommand: input.testCommand ?? run.testCommand,
        delegatedTaskId: null,
        childThreadId: null,
        childRunId: null,
        worktreePath: null,
        baseCommitSha: run.baseCommitSha,
        retryCount: 0,
        maxAutoRetries: run.limits.maxAutoRetries,
        observableTurns: 0,
        createdByAgent: input.createdByAgent ?? false,
        createdByThreadId: input.createdByThreadId ?? null,
        dynamicReason: input.dynamicReason ?? null,
        triggerEvidence: input.triggerEvidence ? redactSecrets(input.triggerEvidence).text : null,
        observableCostUsd: null,
        summary: null,
        lastError: null,
        externalOpPending: false,
        createdAt: now,
        startedAt: null,
        completedAt: null,
        attempts: [],
        evidence: [],
      };

      yield* store.saveSwarmTask(task, now);
      if (input.clientRequestId !== undefined) {
        yield* store.putReceipt({
          receiptKey: `swarm:addTask:${run.swarmRunId}:${input.clientRequestId}`,
          operation: "swarm.addTask",
          resultId: task.taskId,
          createdAt: now,
        });
      }

      const updatedTasks = [...run.tasks, task];
      const nextRunStatus = deriveRunStatus(run.status, updatedTasks);
      const newBot =
        assignedBot && !run.frozenBots.some((bot) => bot.botId === assignedBot?.botId)
          ? assignedBot
          : undefined;
      if (nextRunStatus !== run.status || newBot) {
        const record = yield* store.getSwarmRunRecord(run.swarmRunId);
        if (record) {
          yield* store.saveSwarmRunRecord(
            {
              ...record,
              status: nextRunStatus,
              frozenBots:
                newBot && !record.frozenBots.some((bot) => bot.botId === newBot.botId)
                  ? [...record.frozenBots, newBot]
                  : record.frozenBots,
            },
            now,
          );
        }
      }

      return task;
    });

    const syncRunFromThreads = Effect.fn("SwarmService.syncRunFromThreads")(function* (
      swarmRunId: SwarmRunId,
    ) {
      const now = yield* nowIsoEffect;
      const run = yield* requireRunDetail(swarmRunId);
      const updatedTasks: Array<SwarmTaskNode> = [];

      for (const task of run.tasks) {
        if (
          task.childThreadId === null ||
          (task.status !== "RUNNING" && task.status !== "CANCELLING")
        ) {
          updatedTasks.push(task);
          continue;
        }

        const records = yield* threadManagement
          .getThreadRecords(task.childThreadId, ["runs", "messages"], {
            messageRoles: ["assistant"],
          })
          .pipe(Effect.orElseSucceed(() => null));

        if (records === null) {
          updatedTasks.push(task);
          continue;
        }

        const latestRun =
          (task.childRunId !== null
            ? records.runs.find((r) => r.id === task.childRunId)
            : undefined) ?? records.runs.at(-1);

        if (!latestRun) {
          updatedTasks.push(task);
          continue;
        }

        // Executed model remains null unless explicitly reported separately by the provider.
        const executedModel = task.executedModel;
        const observableTurns = Math.max(task.observableTurns, records.runs.length);
        const lastAssistant = records.messages.at(-1);
        const summary = lastAssistant
          ? redactSecrets(lastAssistant.text).text.slice(0, 4_000)
          : task.summary;
        const worktreePath = records.thread.worktreePath ?? task.worktreePath;

        let nextStatus: SwarmTaskStatus = task.status;
        let lastError = task.lastError;
        let completedAt = task.completedAt;
        let retryCount = task.retryCount;
        let providerRetryAt = task.providerRetryAt;
        let scheduleRetryAfterMs: number | null = null;

        if (observableTurns > run.limits.maxObservableTurnsPerTask && task.status === "RUNNING") {
          nextStatus = "CANCELLING";
          lastError = `Exceeded maxObservableTurnsPerTask (${run.limits.maxObservableTurnsPerTask}).`;
          yield* threadManagement
            .dispatch({
              type: "thread.stop",
              commandId: CommandId.make(`swarm:turn-cap:${task.taskId}:${observableTurns}`),
              threadId: task.childThreadId,
              stopDelegatedTasks: true,
              reason: lastError,
            })
            .pipe(Effect.ignore);
        } else if (latestRun.status === "completed") {
          // Implement tasks with writable paths or test commands must go through independent REVIEWING gate!
          const needsReview =
            task.kind === "implement" ||
            (task.writablePaths.length > 0 && task.testCommand !== null);
          nextStatus = needsReview ? "REVIEWING" : "COMPLETED";
          completedAt = needsReview ? null : now;
        } else if (latestRun.status === "failed") {
          nextStatus = "FAILED";
          lastError = "Provider run failed.";
          completedAt = now;
          const failureRecord = yield* threadManagement
            .getThreadRecords(task.childThreadId, ["turnItems"], {
              turnItemRunIds: [latestRun.id],
              turnItemTypes: ["error"],
              turnItemStatuses: ["failed"],
            })
            .pipe(Effect.orElseSucceed(() => null));
          const item = failureRecord?.turnItems.findLast((entry) => entry.type === "error");
          if (item?.type === "error") {
            const nowMs = yield* Clock.currentTimeMillis;
            const delay = providerRateLimitDelayMs(item.failure, item.retry, nowMs, retryCount);
            if (delay !== null) {
              providerRetryAt = isoAfterMs(nowMs, delay);
              lastError = `Provider rate limited until ${providerRetryAt}.`;
              if (
                task.status === "RUNNING" &&
                item.failure.retryable !== false &&
                retryCount < task.maxAutoRetries &&
                (run.deadlineAt === null ||
                  Date.parse(providerRetryAt) < Date.parse(run.deadlineAt))
              ) {
                nextStatus = "RETRYING";
                retryCount += 1;
                scheduleRetryAfterMs = delay;
                completedAt = null;
              }
            }
          }
        } else if (latestRun.status === "cancelled" || latestRun.status === "interrupted") {
          nextStatus = "CANCELLED";
          completedAt = now;
        }

        const attempts = task.attempts.map((attempt, idx) =>
          idx === task.attempts.length - 1
            ? {
                ...attempt,
                status: nextStatus,
                executedModel,
                worktreePath,
                observableTurns,
                summary,
                errorMessage: lastError,
                endedAt: TERMINAL_TASK_STATUSES.has(nextStatus) ? now : attempt.endedAt,
              }
            : attempt,
        );

        const nextTask: SwarmTaskNode = {
          ...task,
          status: nextStatus,
          executedModel,
          worktreePath,
          observableTurns,
          summary,
          lastError,
          completedAt,
          retryCount,
          ...(providerRetryAt === undefined ? {} : { providerRetryAt }),
          externalOpPending: nextStatus === "RUNNING",
          attempts,
        };
        const changed =
          nextTask.status !== task.status ||
          nextTask.executedModel !== task.executedModel ||
          nextTask.worktreePath !== task.worktreePath ||
          nextTask.observableTurns !== task.observableTurns ||
          nextTask.summary !== task.summary ||
          nextTask.lastError !== task.lastError ||
          nextTask.completedAt !== task.completedAt ||
          nextTask.externalOpPending !== task.externalOpPending;
        if (changed) {
          yield* store.saveSwarmTask(nextTask, now);
          if (scheduleRetryAfterMs !== null) {
            yield* Effect.sleep(scheduleRetryAfterMs).pipe(
              Effect.andThen(Effect.suspend(() => dispatchReadyTasks(swarmRunId))),
              Effect.ignoreCause({ log: true }),
              Effect.forkIn(scope),
            );
          }
        }
        updatedTasks.push(nextTask);
      }

      const nowMs = yield* Clock.currentTimeMillis;
      const record = yield* store.getSwarmRunRecord(swarmRunId);
      if (record) {
        let nextStatus = deriveRunStatus(record.status, updatedTasks);
        let stopReason = record.stopReason;
        if (
          record.deadlineAt !== null &&
          nowMs > Date.parse(record.deadlineAt) &&
          nextStatus === "RUNNING"
        ) {
          nextStatus = "CANCELLING";
          stopReason = `Run timeout exceeded (${record.limits.runTimeoutMs} ms).`;
        }
        if (nextStatus !== record.status || stopReason !== record.stopReason) {
          yield* store.saveSwarmRunRecord(
            {
              ...record,
              status: nextStatus,
              stopReason,
              completedAt:
                nextStatus === "COMPLETED" || nextStatus === "CANCELLED" || nextStatus === "FAILED"
                  ? now
                  : record.completedAt,
            },
            now,
          );
        }
      }

      return yield* requireRunDetail(swarmRunId);
    });

    const dispatchReadyTasks: SwarmServiceShape["dispatchReadyTasks"] = Effect.fn(
      "SwarmService.dispatchReadyTasks",
    )(function* (swarmRunId: SwarmRunId) {
      const now = yield* nowIsoEffect;
      const run = yield* syncRunFromThreads(swarmRunId);
      if (
        run.status === "CANCELLING" ||
        run.status === "CANCELLED" ||
        run.status === "COMPLETED" ||
        run.status === "FAILED" ||
        run.status === "RECOVERY_REQUIRED"
      ) {
        return run;
      }

      const caps = yield* providerCaps;
      const nowMs = yield* Clock.currentTimeMillis;
      const instanceIds = new Set(run.tasks.map((task) => task.providerInstanceId));
      const availableByProvider = new Map(
        yield* Effect.forEach(instanceIds, (instanceId) =>
          store
            .providerDispatchState(instanceId)
            .pipe(
              Effect.map(
                ({ active, retryAt }) =>
                  [
                    instanceId,
                    retryAt !== null && Date.parse(retryAt) > nowMs
                      ? 0
                      : Math.max(0, (caps?.[instanceId] ?? DEFAULT_PROVIDER_RUN_CAP) - active),
                  ] as const,
              ),
            ),
        ),
      );
      const dispatchable = selectDispatchableTasks(run.tasks, run.limits, (task) => {
        const available = availableByProvider.get(task.providerInstanceId) ?? 0;
        if (available === 0) return false;
        availableByProvider.set(task.providerInstanceId, available - 1);
        return true;
      });
      if (dispatchable.length === 0) {
        return run;
      }

      for (const task of dispatchable) {
        const providerMeta = yield* resolveProviderMeta({
          projectId: run.projectId,
          providerInstanceId: task.providerInstanceId,
          requestedModel: task.requestedModel,
          enforceAvailable: true,
        });

        const model = providerMeta.model;
        if (model === null) {
          return yield* new SwarmRequestError({
            code: "provider_unavailable",
            message: `No model available for provider instance '${task.providerInstanceId}'.`,
          });
        }

        const attemptNumber = task.attempts.length + 1;
        const commandId = CommandId.make(
          `swarm:dispatch:${run.swarmRunId}:${task.taskId}:a${attemptNumber}`,
        );

        const botPromptHeader = [
          `[Samuel Swarm Task ${task.taskId} · Attempt ${attemptNumber}/${task.maxAutoRetries + 1}]`,
          `Goal: ${run.goal}`,
          `Role/Kind: ${task.kind}`,
          task.writablePaths.length === 0
            ? "Permissions: READ-ONLY. Do NOT modify or create any files."
            : `Permissions: You may ONLY write to: ${task.writablePaths.join(", ")}. Frozen tests MUST NOT be edited: ${run.permissions.frozenTestPaths.join(", ") || "(none)"}.`,
          task.acceptanceCriteria ? `Acceptance Criteria: ${task.acceptanceCriteria}` : null,
          task.testCommand ? `Verification Command: ${task.testCommand}` : null,
        ]
          .filter(Boolean)
          .join("\n");

        const frozenBot = run.frozenBots.find((bot) => bot.botId === task.assignedBotId);
        const context = yield* contextFor(frozenBot, run.projectId, task.providerInstanceId);
        const selectedOptions =
          frozenBot?.providerInstanceId === task.providerInstanceId && frozenBot.model === model
            ? frozenBot.options
            : undefined;
        const fullPrompt = [
          botPromptHeader,
          task.prompt,
          context ? `[Samuel Bot context]\n${context}` : "",
        ]
          .filter(Boolean)
          .join("\n\n");

        const workspaceStrategy: ThreadLaunchService.ThreadLaunchWorkspaceStrategy =
          task.isolation === "worktree" && run.baseCommitSha !== null
            ? {
                type: "worktree",
                baseRef: run.baseCommitSha,
                startFromOrigin: false,
              }
            : { type: "root" };

        const launched = yield* threadLaunch
          .launch({
            commandId,
            projectId: run.projectId,
            title: `[Swarm] ${task.title}`,
            titleRenamed: true,
            modelSelection: {
              instanceId: task.providerInstanceId,
              model,
              ...(selectedOptions === undefined ? {} : { options: selectedOptions }),
            },
            runtimeMode: task.writablePaths.length > 0 ? "full-access" : "auto",
            // OpenCode's native plan mode can block on an interactive approval question;
            // Swarm enforces read-only boundaries and frozen test hashes at the server layer.
            interactionMode: "default",
            workspaceStrategy,
            initialMessage: {
              text: fullPrompt,
              attachments: [],
            },
            createdBy: "agent",
            creationSource: "mcp",
          })
          .pipe(
            Effect.mapError(
              (cause) =>
                new SwarmRequestError({
                  code: "provider_unavailable",
                  message: `Failed to launch thread for Swarm task '${task.taskId}': ${cause.message}`,
                }),
            ),
          );

        const launchedRunId = launched.projection.runs.at(-1)?.id ?? null;
        const launchedWorktree = launched.projection.thread.worktreePath ?? null;

        const attempt = {
          attemptNumber,
          status: "RUNNING" as const,
          providerInstanceId: task.providerInstanceId,
          driverKind: providerMeta.driverKind,
          requestedModel: model,
          executedModel: null,
          providerVersion: providerMeta.version,
          delegatedTaskId: task.delegatedTaskId,
          childThreadId: launched.threadId,
          childRunId: launchedRunId,
          worktreePath: launchedWorktree,
          baseCommitSha: run.baseCommitSha,
          observableTurns: 1,
          summary: null,
          errorMessage: null,
          startedAt: now,
          endedAt: null,
        };

        const updatedTask: SwarmTaskNode = {
          ...task,
          status: "RUNNING",
          driverKind: providerMeta.driverKind,
          requestedModel: model,
          childThreadId: launched.threadId,
          childRunId: launchedRunId,
          worktreePath: launchedWorktree,
          startedAt: task.startedAt ?? now,
          externalOpPending: true,
          attempts: [...task.attempts, attempt],
        };

        yield* store.saveSwarmTask(updatedTask, now);
      }

      const record = yield* store.getSwarmRunRecord(swarmRunId);
      if (record) {
        yield* store.saveSwarmRunRecord(
          {
            ...record,
            status: "RUNNING",
            startedAt: record.startedAt ?? now,
          },
          now,
        );
      }

      return yield* requireRunDetail(swarmRunId);
    }, dispatchLock.withPermit);

    const reviewTask = Effect.fn("SwarmService.reviewTask")(function* (
      input: SwarmReviewTaskInput,
    ) {
      const now = yield* nowIsoEffect;
      const run = yield* syncRunFromThreads(input.swarmRunId);
      const task = run.tasks.find((t) => t.taskId === input.taskId);
      if (!task) {
        return yield* new SwarmRequestError({
          code: "not_found",
          message: `Swarm task '${input.taskId}' not found in run '${input.swarmRunId}'.`,
        });
      }

      const writerWorkspace = task.worktreePath ?? run.workspaceRoot;

      // 1. Verify frozen test integrity in the writer workspace (T08/T13)
      const frozenCheck = verifyFrozenTestHashes(writerWorkspace, run.frozenTestHashes);
      if (!frozenCheck.valid) {
        return yield* new SwarmRequestError({
          code: "frozen_test_tampered",
          message: `Frozen test file integrity check failed: ${frozenCheck.mismatches.join("; ")}`,
        });
      }

      // 2. Capture exact unified patch against baseCommitSha & verify writable path boundaries (T13)
      const baseRef = task.baseCommitSha ?? run.baseCommitSha ?? "HEAD";
      const diffRes = execGit(writerWorkspace, ["diff", baseRef]);
      const patchDiff = diffRes.ok ? diffRes.stdout : "";
      const patchSha256 = sha256Text(patchDiff);
      const modifiedFiles = extractDiffModifiedFiles(patchDiff);
      for (const relFile of modifiedFiles) {
        assertWritablePathInWorkspace({
          workspaceRoot: writerWorkspace,
          targetPath: relFile,
          writablePaths: task.writablePaths,
          frozenTestPaths: run.permissions.frozenTestPaths,
        });
      }

      // 3. Apply the EXACT patch onto an isolated clean review copy at baseCommitSha and run frozen tests!
      const testCommand = input.testCommand ?? task.testCommand ?? run.testCommand;
      let testExitCode: number | null = null;
      let testOutput: string | null = null;

      if (testCommand !== null && run.baseCommitSha !== null) {
        const tempReviewDir = NodeFS.mkdtempSync(
          NodePath.join(NodeOS.tmpdir(), "samuel-swarm-review-"),
        );
        try {
          const wtAdd = execGit(run.workspaceRoot, [
            "worktree",
            "add",
            "--detach",
            tempReviewDir,
            run.baseCommitSha,
          ]);
          const execRoot = wtAdd.ok ? tempReviewDir : writerWorkspace;
          if (wtAdd.ok && patchDiff.trim().length > 0) {
            const patchPath = NodePath.join(tempReviewDir, ".samuel-review.patch");
            NodeFS.writeFileSync(patchPath, patchDiff, "utf8");
            const applyRes = execGit(tempReviewDir, ["apply", patchPath]);
            NodeFS.rmSync(patchPath, { force: true });
            if (!applyRes.ok) {
              testExitCode = 1;
              testOutput = `Failed to apply candidate patch onto base commit ${run.baseCommitSha}: ${applyRes.stderr}`;
            }
          }
          if (testExitCode === null) {
            const verifyIsolatedFrozen = verifyFrozenTestHashes(execRoot, run.frozenTestHashes);
            if (!verifyIsolatedFrozen.valid) {
              return yield* new SwarmRequestError({
                code: "frozen_test_tampered",
                message: `Isolated review checkout frozen test mismatch: ${verifyIsolatedFrozen.mismatches.join("; ")}`,
              });
            }
            const cmdRes = runShellCommand(
              execRoot,
              testCommand,
              Math.min(run.limits.taskTimeoutMs, 60_000),
            );
            testExitCode = cmdRes.exitCode;
            testOutput = cmdRes.output;
          }
        } finally {
          execGit(run.workspaceRoot, ["worktree", "remove", "--force", tempReviewDir]);
          NodeFS.rmSync(tempReviewDir, { recursive: true, force: true });
        }
      } else if (testCommand !== null) {
        const cmdRes = runShellCommand(
          writerWorkspace,
          testCommand,
          Math.min(run.limits.taskTimeoutMs, 60_000),
        );
        testExitCode = cmdRes.exitCode;
        testOutput = cmdRes.output;
      }

      // 4. Independent Reviewer session / verdict
      const reviewerBot = input.reviewerBotId
        ? run.frozenBots.find((b) => b.botId === input.reviewerBotId)
        : run.reviewerBotId
          ? run.frozenBots.find((b) => b.botId === run.reviewerBotId)
          : undefined;

      const reviewerProviderInstanceId =
        input.reviewerProviderInstanceId ??
        reviewerBot?.providerInstanceId ??
        ProviderInstanceId.make("codex");
      const reviewerModel = input.reviewerModel ?? reviewerBot?.model ?? null;
      const reviewerMeta = yield* resolveProviderMeta({
        projectId: run.projectId,
        providerInstanceId: reviewerProviderInstanceId,
        requestedModel: reviewerModel,
        enforceAvailable: false,
      });

      let reviewerThreadId: ThreadId | null = null;
      let reviewerRunId: RunId | null = null;
      let verdict: SwarmReviewerVerdict;
      let reviewerNotes: string;

      if (input.explicitVerdict !== undefined) {
        verdict = testExitCode !== null && testExitCode !== 0 ? "rejected" : input.explicitVerdict;
        reviewerNotes =
          input.explicitNotes ??
          (testExitCode !== null && testExitCode !== 0
            ? `Fixed test command failed with exit code ${testExitCode}.`
            : `Reviewer verdict: ${verdict}`);
      } else {
        // Launch an independent reviewer thread (guaranteed != writer childThreadId)
        const reviewModel = reviewerMeta.model;
        if (reviewModel !== null && testExitCode === 0) {
          const context = yield* contextFor(reviewerBot, run.projectId, reviewerProviderInstanceId);
          const options =
            reviewerBot?.providerInstanceId === reviewerProviderInstanceId &&
            reviewerBot.model === reviewModel
              ? reviewerBot.options
              : undefined;
          const reviewLaunch = yield* withProviderAdmission(
            reviewerProviderInstanceId,
            threadLaunch
              .launch({
                commandId: CommandId.make(
                  `swarm:review:${run.swarmRunId}:${task.taskId}:${task.evidence.length + 1}`,
                ),
                projectId: run.projectId,
                title: `[Swarm Review] ${task.title}`,
                titleRenamed: true,
                modelSelection: {
                  instanceId: reviewerProviderInstanceId,
                  model: reviewModel,
                  ...(options === undefined ? {} : { options }),
                },
                runtimeMode: "auto",
                interactionMode: "plan",
                workspaceStrategy: { type: "root" },
                initialMessage: {
                  text: [
                    `You are the independent READ-ONLY Reviewer for Swarm run ${run.swarmRunId}, task ${task.taskId}.`,
                    `Base commit: ${baseRef}`,
                    `Patch SHA-256: ${patchSha256}`,
                    `Frozen test command: ${testCommand ?? "(none)"} (exit code: ${testExitCode})`,
                    `Patch:\n\`\`\`diff\n${patchDiff.slice(0, 8000)}\n\`\`\``,
                    `Test output:\n\`\`\`\n${(testOutput ?? "").slice(0, 4000)}\n\`\`\``,
                    `Respond with APPROVED or REJECTED followed by concise review notes. Do NOT modify files.`,
                    context ? `[Samuel Bot context]\n${context}` : "",
                  ]
                    .filter(Boolean)
                    .join("\n\n"),
                  attachments: [],
                },
                createdBy: "agent",
                creationSource: "mcp",
              })
              .pipe(Effect.orElseSucceed(() => null)),
          );
          if (reviewLaunch !== null) {
            reviewerThreadId = reviewLaunch.threadId;
            reviewerRunId = reviewLaunch.projection.runs.at(-1)?.id ?? null;
          }
        }
        verdict = testExitCode === 0 ? "approved" : "rejected";
        reviewerNotes =
          testExitCode === 0
            ? `Isolated fixed tests passed (exitCode=0) for patch ${patchSha256.slice(0, 12)}.`
            : `Isolated fixed tests failed (exitCode=${testExitCode}).`;
      }

      // Ensure independent reviewer never reuses writer thread
      if (reviewerThreadId !== null && reviewerThreadId === task.childThreadId) {
        return yield* new SwarmRequestError({
          code: "invalid_state",
          message: "Independent reviewer cannot reuse the writer's thread.",
        });
      }

      const evidence: SwarmEvidence = {
        evidenceId: SwarmEvidenceId.make(`evid:${NodeCrypto.randomUUID()}`),
        swarmRunId: run.swarmRunId,
        taskId: task.taskId,
        attemptNumber: Math.max(1, task.attempts.length),
        baseCommitSha: run.baseCommitSha,
        patchSha256,
        patchDiff: redactSecrets(patchDiff).text.slice(0, 32_000),
        worktreePath: task.worktreePath,
        frozenTestHashes: { ...run.frozenTestHashes },
        testCommand,
        testExitCode,
        testOutput,
        reviewerThreadId,
        reviewerRunId,
        reviewerProviderInstanceId,
        reviewerDriverKind: reviewerMeta.driverKind,
        reviewerModel: reviewerMeta.model,
        reviewerVerdict: verdict,
        reviewerNotes: redactSecrets(reviewerNotes).text,
        createdAt: now,
      };

      // Decide state transition: COMPLETED vs RETRYING (bounded by maxAutoRetries) vs HUMAN_REVIEW (T08/T09)
      let nextTaskStatus: SwarmTaskStatus;
      let nextRetryCount = task.retryCount;
      let nextPrompt = task.prompt;
      let nextCompletedAt: IsoDateTime | null = null;
      let nextLastError: string | null = null;

      if (verdict === "approved" && (testExitCode === null || testExitCode === 0)) {
        nextTaskStatus = "COMPLETED";
        nextCompletedAt = now;
      } else {
        nextLastError = reviewerNotes;
        if (task.retryCount < task.maxAutoRetries) {
          nextRetryCount = task.retryCount + 1;
          nextTaskStatus = "RETRYING";
          const remaining = task.maxAutoRetries - nextRetryCount;
          nextPrompt = `${task.prompt}\n\n[Review Rejection: Retry ${nextRetryCount}/${task.maxAutoRetries}, remaining after this: ${remaining}]\nReason: ${reviewerNotes}\nTest Exit Code: ${testExitCode}\nTest Output:\n${(testOutput ?? "").slice(0, 2000)}`;
        } else {
          nextTaskStatus = "HUMAN_REVIEW";
          nextCompletedAt = now;
        }
      }

      const updatedTask: SwarmTaskNode = {
        ...task,
        status: nextTaskStatus,
        retryCount: nextRetryCount,
        prompt: nextPrompt,
        lastError: nextLastError,
        completedAt: nextCompletedAt,
        externalOpPending: false,
        evidence: [...task.evidence, evidence],
      };

      yield* store.saveSwarmTask(updatedTask, now);

      // Unlock dependent PENDING tasks if completed
      const allTasks = run.tasks.map((t) => (t.taskId === updatedTask.taskId ? updatedTask : t));
      const completedIds = new Set(
        allTasks.filter((t) => t.status === "COMPLETED").map((t) => t.taskId),
      );
      for (const candidate of allTasks) {
        if (
          candidate.status === "PENDING" &&
          candidate.dependencies.every((depId) => completedIds.has(depId))
        ) {
          yield* store.saveSwarmTask({ ...candidate, status: "READY" }, now);
        }
      }

      const refreshedTasks = yield* store.listSwarmTasks(run.swarmRunId);
      const record = yield* store.getSwarmRunRecord(run.swarmRunId);
      if (record) {
        const nextRunStatus = deriveRunStatus(record.status, refreshedTasks);
        yield* store.saveSwarmRunRecord(
          {
            ...record,
            status: nextRunStatus,
            completedAt:
              nextRunStatus === "COMPLETED" || nextRunStatus === "HUMAN_REVIEW"
                ? now
                : record.completedAt,
          },
          now,
        );
      }

      return yield* requireRunDetail(run.swarmRunId);
    });

    const cancelRun = Effect.fn("SwarmService.cancelRun")(function* (input: SwarmCancelRunInput) {
      const now = yield* nowIsoEffect;
      const run = yield* requireRunDetail(input.swarmRunId);
      const record = yield* store.getSwarmRunRecord(input.swarmRunId);
      if (!record) {
        return yield* new SwarmRequestError({
          code: "not_found",
          message: `Swarm run '${input.swarmRunId}' not found.`,
        });
      }

      const stopReason = input.reason ?? "Cancelled by user.";
      // Step 1: Enter CANCELLING immediately to halt all new dispatches (T10)
      yield* store.saveSwarmRunRecord(
        {
          ...record,
          status: "CANCELLING",
          stopReason,
        },
        now,
      );

      let anyUnconfirmed = false;
      for (const task of run.tasks) {
        // Preserve already completed work and its evidence!
        if (
          task.status === "COMPLETED" ||
          task.status === "CANCELLED" ||
          task.status === "FAILED"
        ) {
          continue;
        }
        if (task.status === "PENDING" || task.status === "READY" || task.status === "RETRYING") {
          yield* store.saveSwarmTask(
            {
              ...task,
              status: "CANCELLED",
              lastError: stopReason,
              completedAt: now,
              externalOpPending: false,
            },
            now,
          );
          continue;
        }
        if (task.childThreadId !== null) {
          const stopped = yield* threadManagement
            .dispatch({
              type: "thread.stop",
              commandId: CommandId.make(`swarm:cancel:${run.swarmRunId}:${task.taskId}:${now}`),
              threadId: task.childThreadId,
              stopDelegatedTasks: true,
              reason: stopReason,
            })
            .pipe(
              Effect.as(true),
              Effect.orElseSucceed(() => false),
            );
          if (stopped) {
            yield* store.saveSwarmTask(
              {
                ...task,
                status: "CANCELLED",
                lastError: stopReason,
                completedAt: now,
                externalOpPending: false,
              },
              now,
            );
          } else {
            anyUnconfirmed = true;
            yield* store.saveSwarmTask(
              {
                ...task,
                status: "CANCELLING",
                lastError: `Stop requested; awaiting confirmation (${stopReason}).`,
              },
              now,
            );
          }
        } else {
          yield* store.saveSwarmTask(
            {
              ...task,
              status: "CANCELLED",
              lastError: stopReason,
              completedAt: now,
              externalOpPending: false,
            },
            now,
          );
        }
      }

      const finalStatus: SwarmRunStatus = anyUnconfirmed ? "CANCELLING" : "CANCELLED";
      yield* store.saveSwarmRunRecord(
        {
          ...record,
          status: finalStatus,
          stopReason,
          completedAt: finalStatus === "CANCELLED" ? now : null,
        },
        now,
      );

      return yield* requireRunDetail(run.swarmRunId);
    });

    const createRun = Effect.fn("SwarmService.createRun")(function* (input: SwarmCreateRunInput) {
      const now = yield* nowIsoEffect;
      if (input.clientRequestId !== undefined) {
        const receiptKey = `swarm:createRun:${input.projectId}:${input.clientRequestId}`;
        const existingReceipt = yield* store.getReceipt(receiptKey);
        if (existingReceipt !== null) {
          const existingRun = yield* store.getSwarmRunDetail(
            existingReceipt.resultId as SwarmRunId,
          );
          if (existingRun !== null) return existingRun;
        }
      }

      const projectOpt = yield* projectStore.get(input.projectId).pipe(
        Effect.mapError(
          (cause) =>
            new SwarmRequestError({
              code: "internal_error",
              message: `Failed to resolve project '${input.projectId}'.`,
              detail: cause.message,
            }),
        ),
      );
      if (Option.isNone(projectOpt)) {
        return yield* new SwarmRequestError({
          code: "not_found",
          message: `Project '${input.projectId}' does not exist.`,
        });
      }
      const project = projectOpt.value;

      const settings = yield* serverSettings.getSettings.pipe(Effect.orElseSucceed(() => null));
      const baseLimits = settings?.swarmDefaults ?? DEFAULT_SWARM_LIMITS;
      const limits: SwarmLimits = {
        maxConcurrentWorkers: input.limits?.maxConcurrentWorkers ?? baseLimits.maxConcurrentWorkers,
        maxTasks: input.limits?.maxTasks ?? baseLimits.maxTasks,
        maxDepth: input.limits?.maxDepth ?? baseLimits.maxDepth,
        maxAutoRetries: input.limits?.maxAutoRetries ?? baseLimits.maxAutoRetries,
        taskTimeoutMs: input.limits?.taskTimeoutMs ?? baseLimits.taskTimeoutMs,
        runTimeoutMs: input.limits?.runTimeoutMs ?? baseLimits.runTimeoutMs,
        maxObservableTurnsPerTask:
          input.limits?.maxObservableTurnsPerTask ?? baseLimits.maxObservableTurnsPerTask,
        costCapUsd: input.limits?.costCapUsd ?? baseLimits.costCapUsd,
      };

      const permissions: SwarmPermissions = {
        readOnlyByDefault: input.permissions?.readOnlyByDefault ?? true,
        writablePaths: [...(input.permissions?.writablePaths ?? [])],
        frozenTestPaths: [...(input.permissions?.frozenTestPaths ?? [])],
        allowedRestrictedActions: [...(input.permissions?.allowedRestrictedActions ?? [])],
        allowCrossProviderData: input.permissions?.allowCrossProviderData ?? true,
      };

      // Validate and freeze Bot bindings at run creation time (PR-04 / T17)
      const requestedBotIds = [
        ...new Set([
          ...(input.botIds ?? []),
          ...(input.coordinatorBotId ? [input.coordinatorBotId] : []),
          ...(input.reviewerBotId ? [input.reviewerBotId] : []),
        ]),
      ];
      const frozenBots: Array<BotFrozenBinding> = [];
      for (const botId of requestedBotIds) {
        const bot = yield* bots.getBot(botId);
        if (bot.status !== "active") {
          return yield* new SwarmRequestError({
            code: "bot_disabled",
            message: `Bot '${bot.name}' (${bot.botId}) is disabled and cannot be included in a new Swarm run.`,
          });
        }
        if (bot.allowedProjectIds.length > 0 && !bot.allowedProjectIds.includes(input.projectId)) {
          return yield* new SwarmRequestError({
            code: "permission_denied",
            message: `Bot '${bot.name}' is not authorized for project '${input.projectId}'.`,
          });
        }
        frozenBots.push(BotService.freezeBotBinding(bot));
      }

      const baseCommitSha = resolveGitHead(project.workspaceRoot);
      const frozenTestHashes =
        permissions.frozenTestPaths.length > 0
          ? computeFrozenTestHashes(project.workspaceRoot, permissions.frozenTestPaths)
          : {};

      const swarmRunId = SwarmRunId.make(`swarm:${NodeCrypto.randomUUID()}`);
      const nowMs = yield* Clock.currentTimeMillis;
      const deadlineAt = isoAfterMs(nowMs, limits.runTimeoutMs);

      const record: SwarmStore.SwarmRunRecord = {
        swarmRunId,
        projectId: input.projectId,
        workspaceRoot: project.workspaceRoot,
        parentThreadId: input.parentThreadId ?? null,
        title: input.title ?? input.goal.slice(0, 80),
        goal: redactSecrets(input.goal).text,
        acceptanceCriteria: input.acceptanceCriteria ?? null,
        testCommand: input.testCommand ?? null,
        status: "PENDING",
        baseCommitSha,
        frozenTestHashes,
        limits,
        permissions,
        frozenBots,
        coordinatorBotId: input.coordinatorBotId ?? null,
        reviewerBotId: input.reviewerBotId ?? null,
        appVersion: packageJson.version,
        observableCostUsd: null,
        stopReason: null,
        createdAt: now,
        startedAt: null,
        completedAt: null,
        deadlineAt,
      };

      yield* store.saveSwarmRunRecord(record, now);
      if (input.clientRequestId !== undefined) {
        yield* store.putReceipt({
          receiptKey: `swarm:createRun:${input.projectId}:${input.clientRequestId}`,
          operation: "swarm.createRun",
          resultId: swarmRunId,
          createdAt: now,
        });
      }

      // Create initial tasks respecting clientTaskKey -> dependencies mapping
      const keyToTaskId = new Map<string, SwarmTaskId>();
      for (const spec of input.initialTasks ?? []) {
        const depIds: Array<SwarmTaskId> = [];
        for (const depKey of spec.dependsOnKeys ?? []) {
          const resolved = keyToTaskId.get(depKey);
          if (!resolved) {
            return yield* new SwarmRequestError({
              code: "invalid_request",
              message: `Initial task '${spec.title}' depends on unknown key '${depKey}'. Define dependencies before dependents.`,
            });
          }
          depIds.push(resolved);
        }
        const created = yield* addTaskInternal({
          swarmRunId,
          title: spec.title,
          prompt: spec.prompt,
          kind: spec.kind,
          dependencies: depIds,
          assignedBotId: spec.assignedBotId,
          providerInstanceId: spec.providerInstanceId,
          model: spec.model,
          isolation: spec.isolation,
          writablePaths: spec.writablePaths,
          acceptanceCriteria: spec.acceptanceCriteria,
          testCommand: spec.testCommand,
          createdByAgent: false,
          dispatchImmediately: false,
        });
        if (spec.clientTaskKey !== undefined) {
          keyToTaskId.set(spec.clientTaskKey, created.taskId);
        }
      }

      if (input.autoStart) {
        return yield* dispatchReadyTasks(swarmRunId);
      }

      return yield* requireRunDetail(swarmRunId);
    });

    return SwarmService.of({
      listRuns: Effect.fn("SwarmService.listRuns")(function* (filter) {
        const records = yield* store.listSwarmRunRecords(filter);
        return yield* Effect.forEach(records, (record) =>
          Effect.gen(function* () {
            const swarmRunId = record.swarmRunId as SwarmRunId;
            const [tasks, approvals] = yield* Effect.all([
              store.listSwarmTasks(swarmRunId),
              store.listSwarmApprovals(swarmRunId),
            ]);
            const driversUsed = [...new Set(tasks.map((t) => t.driverKind))];
            const summary: SwarmRunSummary = {
              swarmRunId,
              projectId: record.projectId as ProjectId,
              parentThreadId: record.parentThreadId as ThreadId | null,
              title: record.title,
              goal: record.goal,
              status: record.status,
              baseCommitSha: record.baseCommitSha,
              taskCount: tasks.length,
              completedTaskCount: tasks.filter((t) => t.status === "COMPLETED").length,
              activeTaskCount: tasks.filter((t) => ACTIVE_TASK_STATUSES.has(t.status)).length,
              pendingApprovalCount: approvals.filter((a) => a.status === "pending").length,
              driversUsed,
              appVersion: record.appVersion,
              createdAt: record.createdAt,
              startedAt: record.startedAt,
              completedAt: record.completedAt,
              deadlineAt: record.deadlineAt,
              stopReason: record.stopReason,
            };
            return summary;
          }),
        );
      }),

      getRun: Effect.fn("SwarmService.getRun")(function* (swarmRunId) {
        return yield* syncRunFromThreads(swarmRunId);
      }),

      findRunByThreadId: Effect.fn("SwarmService.findRunByThreadId")(function* (threadId) {
        const record = yield* store.findSwarmRunByThreadId(threadId);
        if (!record) return null;
        return yield* store.getSwarmRunDetail(record.swarmRunId as SwarmRunId);
      }),

      createRun,

      addTask: Effect.fn("SwarmService.addTask")(function* (input) {
        const task = yield* addTaskInternal(input);
        if (input.dispatchImmediately) {
          yield* dispatchReadyTasks(input.swarmRunId);
          return (yield* store.getSwarmTask(task.taskId)) ?? task;
        }
        return task;
      }),

      dispatchReadyTasks,
      withProviderAdmission,
      syncRunFromThreads,
      reviewTask,
      cancelRun,

      requestApproval: Effect.fn("SwarmService.requestApproval")(function* (input) {
        yield* requireRunDetail(input.swarmRunId);
        const now = yield* nowIsoEffect;
        const nowMs = yield* Clock.currentTimeMillis;
        const expiresAt =
          input.expiresInMs !== undefined ? isoAfterMs(nowMs, input.expiresInMs) : null;
        const approval: SwarmApprovalRequest = {
          approvalId: SwarmApprovalId.make(`sappr:${NodeCrypto.randomUUID()}`),
          swarmRunId: input.swarmRunId,
          taskId: input.taskId ?? null,
          action: input.action,
          target: input.target,
          reason: redactSecrets(input.reason).text,
          scopeGranted: null,
          status: "pending",
          expiresAt,
          decidedBy: null,
          decidedAt: null,
          createdAt: now,
        };
        yield* store.saveSwarmApproval(approval);
        return approval;
      }),

      decideApproval: Effect.fn("SwarmService.decideApproval")(function* (input) {
        const existing = yield* store.getSwarmApproval(input.approvalId);
        if (!existing) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Approval request '${input.approvalId}' not found.`,
          });
        }
        if (existing.status !== "pending") {
          return yield* new SwarmRequestError({
            code: "invalid_state",
            message: `Approval request '${input.approvalId}' is already '${existing.status}'.`,
          });
        }
        const now = yield* nowIsoEffect;
        const nowMs = yield* Clock.currentTimeMillis;
        if (existing.expiresAt !== null && nowMs > Date.parse(existing.expiresAt)) {
          const expired: SwarmApprovalRequest = { ...existing, status: "expired" };
          yield* store.saveSwarmApproval(expired);
          return expired;
        }
        const updated: SwarmApprovalRequest = {
          ...existing,
          status: input.decision,
          scopeGranted:
            input.decision === "approved" ? (input.scopeGranted ?? existing.target) : null,
          decidedBy: input.decidedBy ?? "user",
          decidedAt: now,
        };
        yield* store.saveSwarmApproval(updated);
        return updated;
      }),

      checkRestrictedAction: Effect.fn("SwarmService.checkRestrictedAction")(function* (input) {
        const run = yield* requireRunDetail(input.swarmRunId);
        assertRestrictedActionAllowed({
          action: input.action,
          target: input.target,
          permissions: run.permissions,
          approvals: run.approvals,
          nowIso: yield* nowIsoEffect,
        });
      }),

      prepareHandoff: Effect.fn("SwarmService.prepareHandoff")(function* (input) {
        const run = yield* requireRunDetail(input.swarmRunId);
        if (
          input.fromProviderInstanceId !== input.toProviderInstanceId &&
          !run.permissions.allowCrossProviderData
        ) {
          return yield* new SwarmRequestError({
            code: "permission_denied",
            message: "Cross-provider handoff is disabled for this Swarm run.",
          });
        }

        // Verify requested memories are readable by the receiving bot (T15)
        const authorizedMemorySnippets: Array<string> = [];
        for (const memId of input.includeMemoryIds ?? []) {
          const memory = yield* store.getMemory(memId);
          if (!memory) continue;
          if (
            !canBotReadMemory(memory, {
              requesterBotId: input.toBotId,
              projectId: run.projectId,
            })
          ) {
            return yield* new SwarmRequestError({
              code: "permission_denied",
              message: `Receiver bot '${input.toBotId ?? "unknown"}' is not authorized to read memory '${memId}' (scope '${memory.scope}').`,
            });
          }
          authorizedMemorySnippets.push(`[${memory.title} v${memory.version}] ${memory.content}`);
        }

        const rawSummary =
          authorizedMemorySnippets.length > 0
            ? `${input.summary}\n\nAuthorized context:\n${authorizedMemorySnippets.join("\n")}`
            : input.summary;
        const scrubbedSummary = redactSecrets(rawSummary);
        const scrubbedQuestions = (input.openQuestions ?? []).map((q) => redactSecrets(q));
        const totalRedactions =
          scrubbedSummary.redactionCount +
          scrubbedQuestions.reduce((acc, item) => acc + item.redactionCount, 0);

        const evidenceRefs = run.tasks.flatMap((t) =>
          t.evidence.map((e) => ({
            evidenceId: e.evidenceId,
            baseCommitSha: e.baseCommitSha,
            patchSha256: e.patchSha256,
            testExitCode: e.testExitCode,
            reviewerVerdict: e.reviewerVerdict,
          })),
        );

        const handoff: SwarmHandoffPackage = {
          handoffId: SwarmHandoffId.make(`shoff:${NodeCrypto.randomUUID()}`),
          swarmRunId: run.swarmRunId,
          fromTaskId: input.fromTaskId ?? null,
          toTaskId: input.toTaskId ?? null,
          fromBotId: input.fromBotId ?? null,
          toBotId: input.toBotId ?? null,
          fromProviderInstanceId: input.fromProviderInstanceId,
          toProviderInstanceId: input.toProviderInstanceId,
          goal: run.goal,
          constraints: [
            run.permissions.readOnlyByDefault ? "Default read-only" : "Scoped writes allowed",
            ...(run.permissions.frozenTestPaths.length > 0
              ? [`Frozen tests: ${run.permissions.frozenTestPaths.join(", ")}`]
              : []),
          ],
          writablePaths: [...run.permissions.writablePaths],
          summary: scrubbedSummary.text,
          openQuestions: scrubbedQuestions.map((q) => q.text),
          evidenceRefs,
          redactionCount: totalRedactions,
          createdAt: yield* nowIsoEffect,
        };

        yield* store.saveSwarmHandoff(handoff);
        return handoff;
      }),

      reconcileOnStartup: Effect.gen(function* () {
        const now = yield* nowIsoEffect;
        const allRuns = yield* store.listSwarmRunRecords();
        let checkedRuns = 0;
        let recoveryRequiredTasks = 0;
        let reconciledTasks = 0;

        for (const record of allRuns) {
          if (
            record.status === "COMPLETED" ||
            record.status === "CANCELLED" ||
            record.status === "FAILED"
          ) {
            continue;
          }
          checkedRuns += 1;
          const swarmRunId = record.swarmRunId as SwarmRunId;
          const tasks = yield* store.listSwarmTasks(swarmRunId);
          const nextTasks: Array<SwarmTaskNode> = [];

          for (const task of tasks) {
            if (task.status !== "RUNNING" && task.status !== "CANCELLING") {
              nextTasks.push(task);
              continue;
            }
            if (task.childThreadId === null || task.externalOpPending) {
              // Unconfirmed external operation across restart -> RECOVERY_REQUIRED (T16)
              const threadRecords =
                task.childThreadId !== null
                  ? yield* threadManagement
                      .getThreadRecords(task.childThreadId, ["runs"])
                      .pipe(Effect.orElseSucceed(() => null))
                  : null;
              const latestRun = threadRecords?.runs.at(-1);
              if (latestRun && latestRun.status === "completed") {
                const updated: SwarmTaskNode = {
                  ...task,
                  status: task.kind === "implement" ? "REVIEWING" : "COMPLETED",
                  externalOpPending: false,
                  completedAt: task.kind === "implement" ? null : now,
                };
                yield* store.saveSwarmTask(updated, now);
                nextTasks.push(updated);
                reconciledTasks += 1;
              } else {
                const updated: SwarmTaskNode = {
                  ...task,
                  status: "RECOVERY_REQUIRED",
                  lastError:
                    "Server restarted while task had an unconfirmed external execution. Review last evidence before retrying or resolving.",
                };
                yield* store.saveSwarmTask(updated, now);
                nextTasks.push(updated);
                recoveryRequiredTasks += 1;
              }
            } else {
              nextTasks.push(task);
            }
          }

          const nextRunStatus = deriveRunStatus(record.status, nextTasks);
          if (nextRunStatus !== record.status) {
            yield* store.saveSwarmRunRecord({ ...record, status: nextRunStatus }, now);
          }
        }

        return { checkedRuns, recoveryRequiredTasks, reconciledTasks };
      }).pipe(Effect.withSpan("SwarmService.reconcileOnStartup")),

      resolveRecovery: Effect.fn("SwarmService.resolveRecovery")(function* (input) {
        const now = yield* nowIsoEffect;
        const run = yield* requireRunDetail(input.swarmRunId);
        const task = run.tasks.find((t) => t.taskId === input.taskId);
        if (!task) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Task '${input.taskId}' not found in Swarm run '${input.swarmRunId}'.`,
          });
        }
        if (task.status !== "RECOVERY_REQUIRED" && task.status !== "HUMAN_REVIEW") {
          return yield* new SwarmRequestError({
            code: "invalid_state",
            message: `Task '${input.taskId}' is in status '${task.status}', not awaiting recovery or human review.`,
          });
        }

        const nextStatus: SwarmTaskStatus =
          input.resolution === "mark_completed"
            ? "COMPLETED"
            : input.resolution === "mark_failed"
              ? "FAILED"
              : input.resolution === "retry"
                ? "READY"
                : "CANCELLED";

        const updatedTask: SwarmTaskNode = {
          ...task,
          status: nextStatus,
          externalOpPending: false,
          lastError: input.note ?? task.lastError,
          completedAt: TERMINAL_TASK_STATUSES.has(nextStatus) ? now : null,
        };
        yield* store.saveSwarmTask(updatedTask, now);

        const refreshedTasks = yield* store.listSwarmTasks(run.swarmRunId);
        const record = yield* store.getSwarmRunRecord(run.swarmRunId);
        if (record) {
          yield* store.saveSwarmRunRecord(
            { ...record, status: deriveRunStatus("READY", refreshedTasks) },
            now,
          );
        }
        return yield* requireRunDetail(run.swarmRunId);
      }),

      recordExternalDelegation: Effect.fn("SwarmService.recordExternalDelegation")(
        function* (input) {
          const runRecord = yield* store.findSwarmRunByThreadId(input.parentThreadId);
          if (!runRecord) return null;
          const swarmRunId = runRecord.swarmRunId as SwarmRunId;
          const run = yield* requireRunDetail(swarmRunId);
          const parentTask = run.tasks.find((t) => t.childThreadId === input.parentThreadId);

          const created = yield* addTaskInternal({
            swarmRunId,
            parentTaskId: parentTask?.taskId,
            title: input.title,
            prompt: input.prompt,
            kind: "followup",
            providerInstanceId: input.providerInstanceId,
            model: input.model ?? undefined,
            isolation: input.isolation,
            createdByAgent: true,
            createdByThreadId: input.parentThreadId,
            dynamicReason: "Agent invoked delegate_task inside active Swarm run",
            clientRequestId: input.clientRequestId,
            dispatchImmediately: false,
          });

          const now = yield* nowIsoEffect;
          const linked: SwarmTaskNode = {
            ...created,
            status: "RUNNING",
            driverKind: input.driverKind,
            delegatedTaskId: input.delegatedTaskId,
            childThreadId: input.childThreadId,
            childRunId: input.childRunId,
            startedAt: now,
            externalOpPending: true,
            attempts: [
              {
                attemptNumber: 1,
                status: "RUNNING",
                providerInstanceId: input.providerInstanceId,
                driverKind: input.driverKind,
                requestedModel: input.model,
                executedModel: null,
                providerVersion: null,
                delegatedTaskId: input.delegatedTaskId,
                childThreadId: input.childThreadId,
                childRunId: input.childRunId,
                worktreePath: null,
                baseCommitSha: run.baseCommitSha,
                observableTurns: 1,
                summary: null,
                errorMessage: null,
                startedAt: now,
                endedAt: null,
              },
            ],
          };
          yield* store.saveSwarmTask(linked, now);
          return linked;
        },
      ),

      escalateGroupMessageToSwarm: Effect.fn("SwarmService.escalateGroupMessageToSwarm")(
        function* (input) {
          const room = yield* store.getGroupRoom(input.roomId);
          if (!room) {
            return yield* new SwarmRequestError({
              code: "not_found",
              message: `Group room '${input.roomId}' not found.`,
            });
          }
          const message = yield* store.getGroupMessage(input.messageId);
          if (!message || message.roomId !== input.roomId) {
            return yield* new SwarmRequestError({
              code: "not_found",
              message: `Message '${input.messageId}' not found in room '${input.roomId}'.`,
            });
          }
          if (message.escalatedSwarmRunId !== null) {
            return yield* requireRunDetail(message.escalatedSwarmRunId);
          }
          const run = yield* createRun({
            projectId: room.projectId,
            title: `[Group: ${room.name}] ${input.goal.slice(0, 60)}`,
            goal: input.goal,
            botIds: room.memberBotIds,
            testCommand: input.testCommand,
            permissions: {
              readOnlyByDefault: (input.writablePaths ?? []).length === 0,
              writablePaths: input.writablePaths ?? [],
              frozenTestPaths: input.frozenTestPaths ?? [],
              allowCrossProviderData: true,
            },
          });
          yield* bots.markGroupMessageEscalated({
            messageId: input.messageId,
            swarmRunId: run.swarmRunId,
            authorizedBy: input.authorizedBy,
          });
          return run;
        },
      ),
    });
  }),
);
