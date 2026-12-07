import { OrchestratorMcpFailure, ProviderDriverKind, ProviderInstanceId } from "@samuel/contracts";
import * as Effect from "effect/Effect";

import * as BotService from "../../../swarm/BotService.ts";
import * as BotContext from "../../../swarm/BotContextService.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as SwarmService from "../../../swarm/SwarmService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { SWARM_READ_ACTIONS, SwarmToolkit } from "./tools.ts";

const invalid = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });
const fromSwarmError = (error: { readonly code: string; readonly message: string }) =>
  new OrchestratorMcpFailure({
    code: "invalid_request",
    message: `[${error.code}] ${error.message}`,
  });
const required = <A>(value: A | undefined, name: string) =>
  value === undefined ? Effect.fail(invalid(`Action requires '${name}'.`)) : Effect.succeed(value);
const isRead = (action: string): action is (typeof SWARM_READ_ACTIONS)[number] =>
  (SWARM_READ_ACTIONS as ReadonlyArray<string>).includes(action);

export const layer = McpToolAccess.toLayer(SwarmToolkit, {
  samuel_swarm: McpToolAccess.either(
    (input) => isRead(input.action),
    McpToolAccess.reads((input) =>
      Effect.gen(function* () {
        const swarm = yield* SwarmService.SwarmService;
        const bots = yield* BotService.BotService;
        const scope = yield* McpInvocationContext.McpInvocationContext;

        if (input.action === "bot_list") {
          return { bots: yield* bots.listBots(true).pipe(Effect.mapError(fromSwarmError)) };
        }
        if (input.action === "bot_context") {
          const botId = yield* required(input.botId, "botId");
          const context = yield* BotContext.BotContextService;
          const projectId = scope.thread
            ? (yield* (yield* ThreadManagement.ThreadManagementService)
                .getThreadRecords(scope.thread.threadId, [])
                .pipe(Effect.mapError((cause) => invalid(cause.message)))).thread.projectId
            : input.projectId;
          const result = yield* context
            .sources({
              botId,
              ...(projectId === undefined ? {} : { projectId }),
            })
            .pipe(Effect.mapError(fromSwarmError));
          return {
            ...result,
            harnessSkills: result.harnessSkills.map(({ name, enabled }) => ({ name, enabled })),
            projectMemories: result.projectMemories.map(({ title, version }) => ({
              title,
              version,
            })),
            globalMemories: result.globalMemories.map(({ title, scope, version }) => ({
              title,
              scope,
              version,
            })),
            botSkills: result.botSkills.map(({ name, enabled, version }) => ({
              name,
              enabled,
              version,
            })),
          };
        }
        if (input.action === "list") {
          return {
            runs: yield* swarm
              .listRuns({
                ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
                ...(input.parentThreadId === undefined
                  ? {}
                  : { parentThreadId: input.parentThreadId }),
              })
              .pipe(Effect.mapError(fromSwarmError)),
          };
        }
        // status: resolve by swarmRunId or caller's current thread
        if (input.swarmRunId !== undefined) {
          return yield* swarm.getRun(input.swarmRunId).pipe(Effect.mapError(fromSwarmError));
        }
        if (scope.thread !== undefined) {
          const found = yield* swarm
            .findRunByThreadId(scope.thread.threadId)
            .pipe(Effect.mapError(fromSwarmError));
          if (found !== null) return found;
        }
        return yield* invalid(
          "Provide `swarmRunId` or invoke from a thread belonging to a Swarm run.",
        );
      }),
    ),
    McpToolAccess.writes((input) =>
      Effect.gen(function* () {
        const swarm = yield* SwarmService.SwarmService;
        const bots = yield* BotService.BotService;
        const scope = yield* McpInvocationContext.McpInvocationContext;

        if (input.action === "bot_upsert") {
          const name = yield* required(input.botName, "botName");
          const role = yield* required(input.botRole, "botRole");
          const providerInstanceId = yield* required(
            input.providerInstanceId,
            "providerInstanceId",
          );
          const model = yield* required(input.model, "model");
          const driverKind =
            input.driverKind ??
            (providerInstanceId.toLowerCase().includes("opencode")
              ? ProviderDriverKind.make("opencode")
              : ProviderDriverKind.make("codex"));
          return yield* bots
            .upsertBot({
              botId: input.botId,
              name,
              role,
              instructions: input.instructions,
              defaultBinding: { providerInstanceId, driverKind, model },
              allowedProviderInstanceIds: [providerInstanceId],
              allowedProjectIds: input.projectId ? [input.projectId] : [],
              writablePaths: input.writablePaths,
            })
            .pipe(Effect.mapError(fromSwarmError));
        }

        if (input.action === "bot_status") {
          const botId = yield* required(input.botId, "botId");
          const status = yield* required(input.botStatus, "botStatus");
          return yield* bots.setBotStatus({ botId, status }).pipe(Effect.mapError(fromSwarmError));
        }

        if (input.action === "create") {
          const projectId = yield* required(input.projectId, "projectId");
          const goal = yield* required(input.goal, "goal");
          return yield* swarm
            .createRun({
              projectId,
              parentThreadId: input.parentThreadId ?? scope.thread?.threadId,
              title: input.title,
              goal,
              acceptanceCriteria: input.acceptanceCriteria,
              testCommand: input.testCommand,
              botIds: input.botIds,
              coordinatorBotId: input.coordinatorBotId,
              reviewerBotId: input.reviewerBotId,
              permissions: {
                readOnlyByDefault: (input.writablePaths ?? []).length === 0,
                writablePaths: input.writablePaths,
                frozenTestPaths: input.frozenTestPaths,
              },
              autoStart: input.autoStart,
              clientRequestId: input.clientRequestId,
            })
            .pipe(Effect.mapError(fromSwarmError));
        }

        if (input.action === "add_task") {
          const swarmRunId =
            input.swarmRunId ??
            (scope.thread
              ? (yield* swarm
                  .findRunByThreadId(scope.thread.threadId)
                  .pipe(Effect.mapError(fromSwarmError)))?.swarmRunId
              : undefined);
          const resolvedRunId = yield* required(swarmRunId, "swarmRunId");
          const title = yield* required(input.title, "title");
          const prompt = yield* required(input.prompt, "prompt");
          return yield* swarm
            .addTask({
              swarmRunId: resolvedRunId,
              parentTaskId: input.parentTaskId,
              title,
              prompt,
              kind: input.kind ?? "followup",
              dependencies: input.dependencies,
              assignedBotId: input.botId,
              providerInstanceId: input.providerInstanceId,
              model: input.model,
              isolation: input.isolation,
              writablePaths: input.writablePaths,
              acceptanceCriteria: input.acceptanceCriteria,
              testCommand: input.testCommand,
              createdByAgent: scope.thread !== undefined,
              createdByThreadId: scope.thread?.threadId,
              dynamicReason: input.dynamicReason,
              triggerEvidence: input.triggerEvidence,
              clientRequestId: input.clientRequestId,
              dispatchImmediately: input.dispatchImmediately ?? true,
            })
            .pipe(Effect.mapError(fromSwarmError));
        }

        if (input.action === "dispatch") {
          const swarmRunId = yield* required(input.swarmRunId, "swarmRunId");
          return yield* swarm.dispatchReadyTasks(swarmRunId).pipe(Effect.mapError(fromSwarmError));
        }

        if (input.action === "review") {
          const swarmRunId = yield* required(input.swarmRunId, "swarmRunId");
          const taskId = yield* required(input.taskId, "taskId");
          return yield* swarm
            .reviewTask({
              swarmRunId,
              taskId,
              reviewerBotId: input.reviewerBotId,
              reviewerProviderInstanceId: input.providerInstanceId,
              reviewerModel: input.model,
              testCommand: input.testCommand,
              explicitVerdict: input.explicitVerdict,
              explicitNotes: input.explicitNotes,
            })
            .pipe(Effect.mapError(fromSwarmError));
        }

        if (input.action === "cancel") {
          const swarmRunId = yield* required(input.swarmRunId, "swarmRunId");
          return yield* swarm
            .cancelRun({
              swarmRunId,
              reason: input.reason,
              clientRequestId: input.clientRequestId,
            })
            .pipe(Effect.mapError(fromSwarmError));
        }

        if (input.action === "request_approval") {
          const swarmRunId = yield* required(input.swarmRunId, "swarmRunId");
          const action = yield* required(input.restrictedAction, "restrictedAction");
          const target = yield* required(input.target, "target");
          const reason = yield* required(input.reason, "reason");
          return yield* swarm
            .requestApproval({
              swarmRunId,
              taskId: input.taskId,
              action,
              target,
              reason,
            })
            .pipe(Effect.mapError(fromSwarmError));
        }

        if (input.action === "decide_approval") {
          const approvalId = yield* required(input.approvalId, "approvalId");
          const decision = yield* required(input.decision, "decision");
          return yield* swarm
            .decideApproval({ approvalId, decision })
            .pipe(Effect.mapError(fromSwarmError));
        }

        // handoff
        const swarmRunId = yield* required(input.swarmRunId, "swarmRunId");
        const fromProviderInstanceId =
          input.providerInstanceId ??
          scope.thread?.providerInstanceId ??
          ProviderInstanceId.make("codex");
        const toProviderInstanceId = yield* required(
          input.toProviderInstanceId,
          "toProviderInstanceId",
        );
        const summary = yield* required(input.summary, "summary");
        return yield* swarm
          .prepareHandoff({
            swarmRunId,
            fromTaskId: input.parentTaskId,
            toTaskId: input.taskId,
            fromBotId: input.botId,
            toBotId: input.toBotId,
            fromProviderInstanceId,
            toProviderInstanceId,
            summary,
          })
          .pipe(Effect.mapError(fromSwarmError));
      }),
    ),
  ),
});
