// @effect-diagnostics-next-line nodeBuiltinImport:off -- UUID allocation for workflow runs, routines, remote nodes, evals, and proposals.
import * as NodeCrypto from "node:crypto";
import {
  DEFAULT_SWARM_LIMITS,
  type GraphWorkflowApproveInput,
  type GraphWorkflowDefinition,
  GraphWorkflowId,
  type GraphWorkflowNodeExecution,
  type GraphWorkflowRun,
  GraphWorkflowRunId,
  type GraphWorkflowRunInput,
  type GraphWorkflowSaveInput,
  IsoDateTime,
  type ProjectId,
  type RemoteSwarmDispatch,
  type RemoteSwarmDispatchInput,
  type RemoteSwarmNode,
  RemoteSwarmNodeId,
  type RemoteSwarmRegisterNodeInput,
  type SwarmCandidateProposal,
  type SwarmCreateProposalInput,
  type SwarmEvalCreateDatasetInput,
  type SwarmEvalDataset,
  SwarmEvalDatasetId,
  type SwarmEvalRecordRunInput,
  type SwarmEvalRun,
  SwarmEvalRunId,
  SwarmProposalId,
  SwarmRequestError,
  type SwarmReviewProposalInput,
  type SwarmRoutine,
  SwarmRoutineId,
  type SwarmRoutineSaveInput,
  type SwarmRoutineTriggerInput,
  type SwarmRoutineTriggerRecord,
  type SwarmRunId,
} from "@samuel/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { evaluateWorkflowCondition, intersectWritablePaths } from "./SwarmGuard.ts";
import * as SwarmService from "./SwarmService.ts";
import * as SwarmStore from "./SwarmStore.ts";

const nowIso = (): IsoDateTime => IsoDateTime.make(DateTime.formatIso(DateTime.nowUnsafe()));

function median(values: ReadonlyArray<number>): number {
  if (values.length === 0) return 0;
  const sorted = [...values].toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function percentile95(values: ReadonlyArray<number>): number {
  if (values.length === 0) return 0;
  const sorted = [...values].toSorted((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[Math.max(0, idx)]!;
}

function validateGraphWorkflow(input: GraphWorkflowSaveInput): void {
  const nodeIds = new Set<string>();
  let startCount = 0;
  for (const node of input.nodes) {
    if (nodeIds.has(node.id)) {
      throw new SwarmRequestError({
        code: "invalid_request",
        message: `Duplicate graph workflow node id '${node.id}'.`,
      });
    }
    nodeIds.add(node.id);
    if (node.kind === "start") startCount += 1;
  }
  if (startCount !== 1) {
    throw new SwarmRequestError({
      code: "invalid_request",
      message: `Graph workflow must have exactly one 'start' node (found ${startCount}).`,
    });
  }
  for (const edge of input.edges) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      throw new SwarmRequestError({
        code: "invalid_request",
        message: `Edge '${edge.id}' references missing node ('${edge.from}' -> '${edge.to}').`,
      });
    }
  }
}

export interface SwarmExtensionsServiceShape {
  // v0.4.0 Graph Workflows
  readonly listGraphWorkflows: (
    projectId?: ProjectId,
  ) => Effect.Effect<ReadonlyArray<GraphWorkflowDefinition>, SwarmRequestError>;
  readonly saveGraphWorkflow: (
    input: GraphWorkflowSaveInput,
  ) => Effect.Effect<GraphWorkflowDefinition, SwarmRequestError>;
  readonly listGraphWorkflowRuns: (
    workflowId?: GraphWorkflowId,
  ) => Effect.Effect<ReadonlyArray<GraphWorkflowRun>, SwarmRequestError>;
  readonly runGraphWorkflow: (
    input: GraphWorkflowRunInput,
  ) => Effect.Effect<GraphWorkflowRun, SwarmRequestError>;
  readonly approveGraphWorkflowNode: (
    input: GraphWorkflowApproveInput,
  ) => Effect.Effect<GraphWorkflowRun, SwarmRequestError>;

  // v0.5.0 Background Swarm Routines
  readonly listRoutines: (
    projectId?: ProjectId,
  ) => Effect.Effect<ReadonlyArray<SwarmRoutine>, SwarmRequestError>;
  readonly saveRoutine: (
    input: SwarmRoutineSaveInput,
  ) => Effect.Effect<SwarmRoutine, SwarmRequestError>;
  readonly triggerRoutine: (
    input: SwarmRoutineTriggerInput,
  ) => Effect.Effect<SwarmRoutineTriggerRecord, SwarmRequestError>;
  readonly listRoutineTriggers: (
    routineId: SwarmRoutineId,
  ) => Effect.Effect<ReadonlyArray<SwarmRoutineTriggerRecord>, SwarmRequestError>;

  // v0.6.0 Multi-Device Remote Workers
  readonly listRemoteNodes: () => Effect.Effect<ReadonlyArray<RemoteSwarmNode>, SwarmRequestError>;
  readonly registerRemoteNode: (
    input: RemoteSwarmRegisterNodeInput,
  ) => Effect.Effect<RemoteSwarmNode, SwarmRequestError>;
  readonly setRemoteNodeStatus: (input: {
    readonly nodeId: RemoteSwarmNodeId;
    readonly status: "online" | "offline" | "revoked";
  }) => Effect.Effect<RemoteSwarmNode, SwarmRequestError>;
  readonly dispatchRemoteTask: (
    input: RemoteSwarmDispatchInput,
  ) => Effect.Effect<RemoteSwarmDispatch, SwarmRequestError>;
  readonly listRemoteDispatches: (
    swarmRunId?: SwarmRunId,
  ) => Effect.Effect<ReadonlyArray<RemoteSwarmDispatch>, SwarmRequestError>;

  // v0.7.0-v1.0.0 Evals & Candidate Proposals
  readonly listEvalDatasets: () => Effect.Effect<
    ReadonlyArray<SwarmEvalDataset>,
    SwarmRequestError
  >;
  readonly createEvalDataset: (
    input: SwarmEvalCreateDatasetInput,
  ) => Effect.Effect<SwarmEvalDataset, SwarmRequestError>;
  readonly listEvalRuns: () => Effect.Effect<ReadonlyArray<SwarmEvalRun>, SwarmRequestError>;
  readonly recordEvalRun: (
    input: SwarmEvalRecordRunInput,
  ) => Effect.Effect<SwarmEvalRun, SwarmRequestError>;
  readonly listProposals: () => Effect.Effect<
    ReadonlyArray<SwarmCandidateProposal>,
    SwarmRequestError
  >;
  readonly createProposal: (
    input: SwarmCreateProposalInput,
  ) => Effect.Effect<SwarmCandidateProposal, SwarmRequestError>;
  readonly reviewProposal: (
    input: SwarmReviewProposalInput,
  ) => Effect.Effect<SwarmCandidateProposal, SwarmRequestError>;
}

export class SwarmExtensionsService extends Context.Service<
  SwarmExtensionsService,
  SwarmExtensionsServiceShape
>()("samuel/swarm/SwarmExtensionsService") {}

export const layer: Layer.Layer<
  SwarmExtensionsService,
  never,
  SwarmStore.SwarmStore | SwarmService.SwarmService
> = Layer.effect(
  SwarmExtensionsService,
  Effect.gen(function* () {
    const store = yield* SwarmStore.SwarmStore;
    const swarm = yield* SwarmService.SwarmService;

    const executeGraphFromNode = (
      wf: GraphWorkflowDefinition,
      startNodeId: string,
      initialContext: Record<string, unknown>,
      existingExecutions: Array<GraphWorkflowNodeExecution>,
      loopCounts: Record<string, number>,
    ): {
      readonly status: GraphWorkflowRun["status"];
      readonly executions: ReadonlyArray<GraphWorkflowNodeExecution>;
      readonly loopCounts: Record<string, number>;
      readonly outputs: Record<string, unknown>;
    } => {
      const nodeMap = new Map(wf.nodes.map((n) => [n.id, n]));
      const context: Record<string, unknown> = { ...initialContext };
      const executions = [...existingExecutions];
      const queue: Array<string> = [startNodeId];
      const completedJoins = new Set<string>();
      const MAX_STEPS = 200;
      let steps = 0;

      while (queue.length > 0 && steps < MAX_STEPS) {
        steps += 1;
        const currentId = queue.shift()!;
        const node = nodeMap.get(currentId);
        if (!node) continue;
        const now = nowIso();

        if (node.kind === "join") {
          const incoming = wf.edges.filter((e) => e.to === node.id);
          const allReady = incoming.every((e) =>
            executions.some((ex) => ex.nodeId === e.from && ex.status === "completed"),
          );
          if (!allReady) {
            continue;
          }
          if (completedJoins.has(node.id)) continue;
          completedJoins.add(node.id);
        }

        if (node.kind === "approval") {
          const alreadyApproved = executions.find(
            (ex) => ex.nodeId === node.id && ex.status === "completed",
          );
          if (!alreadyApproved) {
            executions.push({
              nodeId: node.id,
              kind: node.kind,
              status: "waiting_approval",
              iteration: loopCounts[node.id] ?? 0,
              branchTaken: null,
              output: { awaitingApproval: true },
              startedAt: now,
              endedAt: null,
            });
            return { status: "waiting_approval", executions, loopCounts, outputs: context };
          }
        }

        const outgoing = wf.edges.filter((e) => e.from === node.id);

        if (node.kind === "condition") {
          const passed = evaluateWorkflowCondition(node.conditionExpr, context);
          const branch = passed ? "true" : "false";
          executions.push({
            nodeId: node.id,
            kind: node.kind,
            status: "completed",
            iteration: loopCounts[node.id] ?? 0,
            branchTaken: branch,
            output: { expression: node.conditionExpr ?? "true", result: passed },
            startedAt: now,
            endedAt: now,
          });
          for (const edge of outgoing) {
            if (edge.branch === branch || edge.branch === "always" || edge.branch === undefined) {
              queue.push(edge.to);
            }
          }
          continue;
        }

        if (node.kind === "loop") {
          const currentCount = loopCounts[node.id] ?? 0;
          const cap = Math.min(node.maxIterations ?? wf.maxLoopIterations, wf.maxLoopIterations);
          const shouldContinue =
            currentCount < cap && evaluateWorkflowCondition(node.conditionExpr, context);
          const branch = shouldContinue ? "loop_body" : "loop_exit";
          if (shouldContinue) {
            loopCounts[node.id] = currentCount + 1;
            context.loopIteration = currentCount + 1;
          }
          executions.push({
            nodeId: node.id,
            kind: node.kind,
            status: "completed",
            iteration: loopCounts[node.id] ?? currentCount,
            branchTaken: branch,
            output: { count: loopCounts[node.id] ?? currentCount, cap, branch },
            startedAt: now,
            endedAt: now,
          });
          for (const edge of outgoing) {
            if (edge.branch === branch || edge.branch === "always") {
              queue.push(edge.to);
            }
          }
          continue;
        }

        executions.push({
          nodeId: node.id,
          kind: node.kind,
          status: "completed",
          iteration: loopCounts[node.id] ?? 0,
          branchTaken: "always",
          output: { label: node.label, kind: node.kind, botId: node.botId ?? null },
          startedAt: now,
          endedAt: now,
        });
        context[node.id] = { completed: true, label: node.label };

        if (node.kind === "end") {
          break;
        }
        for (const edge of outgoing) {
          queue.push(edge.to);
        }
      }

      return { status: "completed", executions, loopCounts, outputs: context };
    };

    return SwarmExtensionsService.of({
      listGraphWorkflows: Effect.fn("SwarmExtensionsService.listGraphWorkflows")(
        function* (projectId) {
          return yield* store.listGraphWorkflows(projectId);
        },
      ),

      saveGraphWorkflow: Effect.fn("SwarmExtensionsService.saveGraphWorkflow")(function* (input) {
        validateGraphWorkflow(input);
        const now = nowIso();
        const existing =
          input.workflowId !== undefined ? yield* store.getGraphWorkflow(input.workflowId) : null;
        const wf: GraphWorkflowDefinition = {
          workflowId: input.workflowId ?? GraphWorkflowId.make(`gwf:${NodeCrypto.randomUUID()}`),
          projectId: input.projectId ?? existing?.projectId ?? null,
          name: input.name,
          version: existing ? existing.version + 1 : 1,
          description: input.description ?? existing?.description ?? "",
          nodes: [...input.nodes],
          edges: [...input.edges],
          maxLoopIterations: input.maxLoopIterations ?? existing?.maxLoopIterations ?? 5,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        yield* store.saveGraphWorkflow(wf);
        return wf;
      }),

      listGraphWorkflowRuns: Effect.fn("SwarmExtensionsService.listGraphWorkflowRuns")(
        function* (workflowId) {
          return yield* store.listGraphWorkflowRuns(workflowId);
        },
      ),

      runGraphWorkflow: Effect.fn("SwarmExtensionsService.runGraphWorkflow")(function* (input) {
        const wf = yield* store.getGraphWorkflow(input.workflowId);
        if (!wf) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Graph workflow '${input.workflowId}' not found.`,
          });
        }
        const replaySource =
          input.replayOfRunId !== undefined
            ? yield* store.getGraphWorkflowRun(input.replayOfRunId)
            : null;
        const effectiveInputs = (replaySource?.inputs ?? input.inputs ?? {}) as Record<
          string,
          unknown
        >;
        const startNode = wf.nodes.find((n) => n.kind === "start");
        if (!startNode) {
          return yield* new SwarmRequestError({
            code: "invalid_request",
            message: "Graph workflow is missing a start node.",
          });
        }
        const now = nowIso();
        const outcome = executeGraphFromNode(wf, startNode.id, effectiveInputs, [], {});
        const run: GraphWorkflowRun = {
          runId: GraphWorkflowRunId.make(`gwfrun:${NodeCrypto.randomUUID()}`),
          workflowId: wf.workflowId,
          workflowVersion: wf.version,
          status: outcome.status,
          inputs: effectiveInputs as GraphWorkflowRun["inputs"],
          outputs: outcome.outputs as GraphWorkflowRun["outputs"],
          replayOfRunId: input.replayOfRunId ?? null,
          nodeExecutions: [...outcome.executions],
          loopCounts: outcome.loopCounts,
          startedAt: now,
          endedAt: outcome.status === "waiting_approval" ? null : now,
        };
        yield* store.saveGraphWorkflowRun(run);
        return run;
      }),

      approveGraphWorkflowNode: Effect.fn("SwarmExtensionsService.approveGraphWorkflowNode")(
        function* (input) {
          const run = yield* store.getGraphWorkflowRun(input.runId);
          if (!run) {
            return yield* new SwarmRequestError({
              code: "not_found",
              message: `Graph workflow run '${input.runId}' not found.`,
            });
          }
          if (run.status !== "waiting_approval") {
            return yield* new SwarmRequestError({
              code: "invalid_state",
              message: `Graph workflow run '${input.runId}' is not waiting for approval.`,
            });
          }
          const wf = yield* store.getGraphWorkflow(run.workflowId);
          if (!wf) {
            return yield* new SwarmRequestError({
              code: "not_found",
              message: `Graph workflow '${run.workflowId}' not found.`,
            });
          }
          const now = nowIso();
          if (!input.approved) {
            const cancelled: GraphWorkflowRun = {
              ...run,
              status: "cancelled",
              nodeExecutions: run.nodeExecutions.map((ex) =>
                ex.nodeId === input.nodeId && ex.status === "waiting_approval"
                  ? { ...ex, status: "failed", endedAt: now, output: { approved: false } }
                  : ex,
              ),
              endedAt: now,
            };
            yield* store.saveGraphWorkflowRun(cancelled);
            return cancelled;
          }

          const updatedExecutions: Array<GraphWorkflowNodeExecution> = run.nodeExecutions.map(
            (ex) =>
              ex.nodeId === input.nodeId && ex.status === "waiting_approval"
                ? { ...ex, status: "completed", endedAt: now, output: { approved: true } }
                : ex,
          );
          const nextEdges = wf.edges.filter((e) => e.from === input.nodeId);
          const baseCtx = {
            ...((run.outputs ?? run.inputs ?? {}) as Record<string, unknown>),
            approved: true,
          };
          let finalStatus: GraphWorkflowRun["status"] = "completed";
          let allExecs: ReadonlyArray<GraphWorkflowNodeExecution> = updatedExecutions;
          let loopCounts: Record<string, number> = { ...run.loopCounts };
          let outputs: Record<string, unknown> = baseCtx;

          for (const edge of nextEdges) {
            const outcome = executeGraphFromNode(wf, edge.to, outputs, [...allExecs], loopCounts);
            finalStatus = outcome.status;
            allExecs = outcome.executions;
            loopCounts = outcome.loopCounts;
            outputs = outcome.outputs;
            if (finalStatus === "waiting_approval") break;
          }

          const updated: GraphWorkflowRun = {
            ...run,
            status: finalStatus,
            outputs: outputs as GraphWorkflowRun["outputs"],
            nodeExecutions: [...allExecs],
            loopCounts,
            endedAt: finalStatus === "waiting_approval" ? null : now,
          };
          yield* store.saveGraphWorkflowRun(updated);
          return updated;
        },
      ),

      listRoutines: Effect.fn("SwarmExtensionsService.listRoutines")(function* (projectId) {
        return yield* store.listRoutines(projectId);
      }),

      saveRoutine: Effect.fn("SwarmExtensionsService.saveRoutine")(function* (input) {
        const now = nowIso();
        const existing =
          input.routineId !== undefined ? yield* store.getRoutine(input.routineId) : null;
        const routine: SwarmRoutine = {
          routineId: input.routineId ?? SwarmRoutineId.make(`routine:${NodeCrypto.randomUUID()}`),
          projectId: input.projectId,
          name: input.name,
          goalTemplate: input.goalTemplate,
          triggerType: input.triggerType,
          scheduleExpr: input.scheduleExpr ?? existing?.scheduleExpr ?? null,
          enabled: input.enabled ?? existing?.enabled ?? true,
          botIds: [...(input.botIds ?? existing?.botIds ?? [])],
          limits: existing?.limits ?? DEFAULT_SWARM_LIMITS,
          permissions: {
            readOnlyByDefault: (input.writablePaths ?? []).length === 0,
            writablePaths: [...(input.writablePaths ?? existing?.permissions.writablePaths ?? [])],
            frozenTestPaths: [...(existing?.permissions.frozenTestPaths ?? [])],
            allowedRestrictedActions: [],
            allowCrossProviderData: true,
          },
          lastTriggerKey: existing?.lastTriggerKey ?? null,
          lastSwarmRunId: existing?.lastSwarmRunId ?? null,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        yield* store.saveRoutine(routine);
        return routine;
      }),

      triggerRoutine: Effect.fn("SwarmExtensionsService.triggerRoutine")(function* (input) {
        const routine = yield* store.getRoutine(input.routineId);
        if (!routine) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Swarm routine '${input.routineId}' not found.`,
          });
        }
        const now = nowIso();
        // Deduplicate by (routineId, triggerKey) so identical trigger never spawns duplicate runs!
        const existingTrigger = yield* store.getRoutineTrigger(input.routineId, input.triggerKey);
        if (existingTrigger !== null) {
          return {
            ...existingTrigger,
            status: "deduplicated" as const,
          };
        }
        if (!routine.enabled) {
          const paused: SwarmRoutineTriggerRecord = {
            routineId: routine.routineId,
            triggerKey: input.triggerKey,
            swarmRunId: null,
            status: "paused",
            triggeredAt: now,
          };
          yield* store.saveRoutineTrigger(paused);
          return paused;
        }

        const run = yield* swarm.createRun({
          projectId: routine.projectId,
          title: `[Routine: ${routine.name}] ${input.triggerKey}`,
          goal: routine.goalTemplate,
          botIds: routine.botIds,
          limits: routine.limits,
          permissions: routine.permissions,
          clientRequestId: `routine:${routine.routineId}:${input.triggerKey}`,
        });

        const record: SwarmRoutineTriggerRecord = {
          routineId: routine.routineId,
          triggerKey: input.triggerKey,
          swarmRunId: run.swarmRunId,
          status: "triggered",
          triggeredAt: now,
        };
        yield* store.saveRoutineTrigger(record);
        yield* store.saveRoutine({
          ...routine,
          lastTriggerKey: input.triggerKey,
          lastSwarmRunId: run.swarmRunId,
          updatedAt: now,
        });
        return record;
      }),

      listRoutineTriggers: Effect.fn("SwarmExtensionsService.listRoutineTriggers")(
        function* (routineId) {
          return yield* store.listRoutineTriggers(routineId);
        },
      ),

      listRemoteNodes: Effect.fn("SwarmExtensionsService.listRemoteNodes")(function* () {
        return yield* store.listRemoteNodes();
      }),

      registerRemoteNode: Effect.fn("SwarmExtensionsService.registerRemoteNode")(function* (input) {
        const now = nowIso();
        const node: RemoteSwarmNode = {
          nodeId: RemoteSwarmNodeId.make(`rnode:${NodeCrypto.randomUUID()}`),
          environmentId: input.environmentId,
          label: input.label,
          status: "online",
          grantedScopes: [...input.grantedScopes],
          allowedProjectIds: [...input.allowedProjectIds],
          allowedWritablePaths: [...input.allowedWritablePaths],
          lastHeartbeatAt: now,
          revokedAt: null,
          createdAt: now,
        };
        yield* store.saveRemoteNode(node, now);
        return node;
      }),

      setRemoteNodeStatus: Effect.fn("SwarmExtensionsService.setRemoteNodeStatus")(
        function* (input) {
          const existing = yield* store.getRemoteNode(input.nodeId);
          if (!existing) {
            return yield* new SwarmRequestError({
              code: "not_found",
              message: `Remote node '${input.nodeId}' not found.`,
            });
          }
          const now = nowIso();
          const updated: RemoteSwarmNode = {
            ...existing,
            status: input.status,
            lastHeartbeatAt: input.status === "online" ? now : existing.lastHeartbeatAt,
            revokedAt: input.status === "revoked" ? now : existing.revokedAt,
          };
          yield* store.saveRemoteNode(updated, now);

          // Reflect disconnect / revocation on active dispatches
          const dispatches = yield* store.listRemoteDispatches();
          for (const dispatch of dispatches) {
            if (dispatch.nodeId !== input.nodeId) continue;
            if (input.status === "revoked" && dispatch.status === "dispatched") {
              yield* store.saveRemoteDispatch({ ...dispatch, status: "revoked", updatedAt: now });
            } else if (input.status === "offline" && dispatch.status === "dispatched") {
              yield* store.saveRemoteDispatch({
                ...dispatch,
                status: "disconnected",
                updatedAt: now,
              });
            } else if (input.status === "online" && dispatch.status === "disconnected") {
              yield* store.saveRemoteDispatch({
                ...dispatch,
                status: "reconnected",
                updatedAt: now,
              });
            }
          }
          return updated;
        },
      ),

      dispatchRemoteTask: Effect.fn("SwarmExtensionsService.dispatchRemoteTask")(function* (input) {
        const node = yield* store.getRemoteNode(input.nodeId);
        if (!node) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Remote node '${input.nodeId}' not found.`,
          });
        }
        if (node.status === "revoked") {
          return yield* new SwarmRequestError({
            code: "permission_denied",
            message: `Remote node '${node.label}' has been revoked and cannot accept tasks.`,
          });
        }
        if (node.status === "offline") {
          return yield* new SwarmRequestError({
            code: "provider_unavailable",
            message: `Remote node '${node.label}' is offline.`,
          });
        }

        const run = yield* swarm.getRun(input.swarmRunId);
        if (node.allowedProjectIds.length > 0 && !node.allowedProjectIds.includes(run.projectId)) {
          return yield* new SwarmRequestError({
            code: "permission_denied",
            message: `Remote node '${node.label}' is not authorized for project '${run.projectId}'.`,
          });
        }

        // Intersect requested writable paths against both Swarm run permissions AND remote node grant
        const runAllowed = intersectWritablePaths(
          run.permissions.writablePaths,
          input.requestedWritablePaths,
        );
        const effectiveWritable = intersectWritablePaths(node.allowedWritablePaths, runAllowed);

        const now = nowIso();
        const dispatch: RemoteSwarmDispatch = {
          dispatchId: `rdisp:${NodeCrypto.randomUUID()}`,
          nodeId: node.nodeId,
          swarmRunId: input.swarmRunId,
          taskId: input.taskId,
          effectiveWritablePaths: [...effectiveWritable],
          status: "dispatched",
          resultSummary: null,
          createdAt: now,
          updatedAt: now,
        };
        yield* store.saveRemoteDispatch(dispatch);
        return dispatch;
      }),

      listRemoteDispatches: Effect.fn("SwarmExtensionsService.listRemoteDispatches")(
        function* (swarmRunId) {
          return yield* store.listRemoteDispatches(swarmRunId);
        },
      ),

      listEvalDatasets: Effect.fn("SwarmExtensionsService.listEvalDatasets")(function* () {
        return yield* store.listEvalDatasets();
      }),

      createEvalDataset: Effect.fn("SwarmExtensionsService.createEvalDataset")(function* (input) {
        const now = nowIso();
        const dataset: SwarmEvalDataset = {
          datasetId: SwarmEvalDatasetId.make(`eds:${NodeCrypto.randomUUID()}`),
          name: input.name,
          version: 1,
          cases: [...input.cases],
          createdAt: now,
        };
        yield* store.saveEvalDataset(dataset);
        return dataset;
      }),

      listEvalRuns: Effect.fn("SwarmExtensionsService.listEvalRuns")(function* () {
        return yield* store.listEvalRuns();
      }),

      recordEvalRun: Effect.fn("SwarmExtensionsService.recordEvalRun")(function* (input) {
        const dataset = yield* store.getEvalDataset(input.datasetId);
        if (!dataset) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Eval dataset '${input.datasetId}' not found.`,
          });
        }
        const results = input.caseResults;
        const n = results.length;
        const passCount = results.filter((r) => r.passed).length;
        const firstPassCount = results.filter((r) => r.firstPass).length;
        const humanInterventions = results.reduce((sum, r) => sum + r.humanInterventions, 0);
        const regressions = results.filter((r) => r.regression).length;
        const durations = results.map((r) => r.durationMs);
        const cancelCases = results.filter((r) => r.cancelSucceeded !== undefined);
        const cancelSuccessRate =
          cancelCases.length === 0
            ? 1
            : cancelCases.filter((r) => r.cancelSucceeded === true).length / cancelCases.length;
        const permissionViolations = results.reduce((sum, r) => sum + r.permissionViolations, 0);
        const allCostsMeasured = n > 0 && results.every((r) => r.observableCostUsd !== null);
        const observableCostUsd = allCostsMeasured
          ? results.reduce((sum, r) => sum + (r.observableCostUsd ?? 0), 0)
          : null;

        const run: SwarmEvalRun = {
          evalRunId: SwarmEvalRunId.make(`erun:${NodeCrypto.randomUUID()}`),
          datasetId: dataset.datasetId,
          datasetVersion: dataset.version,
          mode: input.mode,
          configLabel: input.configLabel,
          providerVersions: { ...input.providerVersions },
          heldOutOnly: input.heldOutOnly ?? false,
          metrics: {
            sampleCount: n,
            passRate: n === 0 ? 0 : passCount / n,
            firstPassRate: n === 0 ? 0 : firstPassCount / n,
            humanInterventions,
            regressions,
            medianDurationMs: median(durations),
            p95DurationMs: percentile95(durations),
            observableCostUsd,
            cancelSuccessRate,
            permissionViolations,
          },
          failedCaseIds: results.filter((r) => !r.passed).map((r) => r.caseId),
          createdAt: nowIso(),
        };
        yield* store.saveEvalRun(run);
        return run;
      }),

      listProposals: Effect.fn("SwarmExtensionsService.listProposals")(function* () {
        return yield* store.listProposals();
      }),

      createProposal: Effect.fn("SwarmExtensionsService.createProposal")(function* (input) {
        const existing = yield* store.listProposals();
        const sameTarget = existing.filter((p) => p.targetType === input.targetType);
        const activePrev = sameTarget.find((p) => p.status === "active");
        const nextVersion =
          sameTarget.length === 0 ? 1 : Math.max(...sameTarget.map((p) => p.version)) + 1;
        const proposal: SwarmCandidateProposal = {
          proposalId: SwarmProposalId.make(`prop:${NodeCrypto.randomUUID()}`),
          targetType: input.targetType,
          title: input.title,
          version: nextVersion,
          previousProposalId: activePrev?.proposalId ?? null,
          diffSummary: input.diffSummary,
          payload: input.payload,
          baselineEvalRunId: input.baselineEvalRunId ?? null,
          candidateEvalRunId: input.candidateEvalRunId ?? null,
          status: input.candidateEvalRunId ? "evaluated" : "draft",
          reviewedBy: null,
          reviewedAt: null,
          appliedAt: null,
          rolledBackAt: null,
          createdAt: nowIso(),
        };
        yield* store.saveProposal(proposal);
        return proposal;
      }),

      reviewProposal: Effect.fn("SwarmExtensionsService.reviewProposal")(function* (input) {
        const proposal = yield* store.getProposal(input.proposalId);
        if (!proposal) {
          return yield* new SwarmRequestError({
            code: "not_found",
            message: `Candidate proposal '${input.proposalId}' not found.`,
          });
        }
        const now = nowIso();
        if (input.action === "approve_and_activate") {
          if (proposal.candidateEvalRunId === null) {
            return yield* new SwarmRequestError({
              code: "invalid_state",
              message: "Candidate proposal must be backed by an evaluation run before activation.",
            });
          }
          // Supersede currently active proposal for same targetType
          const all = yield* store.listProposals();
          for (const other of all) {
            if (
              other.targetType === proposal.targetType &&
              other.status === "active" &&
              other.proposalId !== proposal.proposalId
            ) {
              yield* store.saveProposal({ ...other, status: "rolled_back", rolledBackAt: now });
            }
          }
          const activated: SwarmCandidateProposal = {
            ...proposal,
            status: "active",
            reviewedBy: input.reviewedBy,
            reviewedAt: now,
            appliedAt: now,
          };
          yield* store.saveProposal(activated);
          return activated;
        }
        if (input.action === "reject") {
          const rejected: SwarmCandidateProposal = {
            ...proposal,
            status: "rejected",
            reviewedBy: input.reviewedBy,
            reviewedAt: now,
          };
          yield* store.saveProposal(rejected);
          return rejected;
        }
        // Rollback active proposal and restore previous version if present
        const rolledBack: SwarmCandidateProposal = {
          ...proposal,
          status: "rolled_back",
          reviewedBy: input.reviewedBy,
          reviewedAt: now,
          rolledBackAt: now,
        };
        yield* store.saveProposal(rolledBack);
        if (proposal.previousProposalId !== null) {
          const prev = yield* store.getProposal(proposal.previousProposalId);
          if (prev !== null) {
            yield* store.saveProposal({
              ...prev,
              status: "active",
              rolledBackAt: null,
              appliedAt: now,
            });
          }
        }
        return rolledBack;
      }),
    });
  }),
);
