import { WS_METHODS } from "@samuel/contracts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
} from "@samuel/client-runtime/state/runtime";

import { connectionAtomRuntime } from "../connection/runtime";

export const botsListQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:bots:list",
  tag: WS_METHODS.botsList,
  staleTimeMs: 5_000,
  idleTtlMs: 5 * 60_000,
});
export const botsUpsertCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:bots:upsert",
  tag: WS_METHODS.botsUpsert,
});
export const botsSetStatusCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:bots:setStatus",
  tag: WS_METHODS.botsSetStatus,
});
export const botContextSourcesQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:bots:context-sources",
  tag: WS_METHODS.botContextSources,
  staleTimeMs: 5_000,
  idleTtlMs: 60_000,
});

export const botMemoryListQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:bot-memory:list",
  tag: WS_METHODS.botMemoryList,
  staleTimeMs: 5_000,
  idleTtlMs: 5 * 60_000,
});
export const botMemoryUpsertCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:bot-memory:upsert",
  tag: WS_METHODS.botMemoryUpsert,
});

export const botSkillListQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:bot-skill:list",
  tag: WS_METHODS.botSkillList,
  staleTimeMs: 5_000,
  idleTtlMs: 5 * 60_000,
});
export const botSkillUpsertCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:bot-skill:upsert",
  tag: WS_METHODS.botSkillUpsert,
});

export const botGroupListRoomsQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:bot-group:listRooms",
  tag: WS_METHODS.botGroupListRooms,
  staleTimeMs: 5_000,
  idleTtlMs: 5 * 60_000,
});
export const botGroupCreateRoomCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:bot-group:createRoom",
  tag: WS_METHODS.botGroupCreateRoom,
});
export const botGroupListMessagesQuery = createEnvironmentRpcQueryAtomFamily(
  connectionAtomRuntime,
  {
    label: "environment-data:bot-group:listMessages",
    tag: WS_METHODS.botGroupListMessages,
    staleTimeMs: 3_000,
    idleTtlMs: 5 * 60_000,
  },
);
export const botGroupPostMessageCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:bot-group:postMessage",
  tag: WS_METHODS.botGroupPostMessage,
});
export const botGroupEscalateCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:bot-group:escalateToSwarm",
  tag: WS_METHODS.botGroupEscalateToSwarm,
});

export const swarmListRunsQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:swarm:listRuns",
  tag: WS_METHODS.swarmListRuns,
  staleTimeMs: 3_000,
  idleTtlMs: 5 * 60_000,
});
export const swarmGetRunQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:swarm:getRun",
  tag: WS_METHODS.swarmGetRun,
  staleTimeMs: 2_000,
  idleTtlMs: 5 * 60_000,
});
export const swarmCreateRunCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm:createRun",
  tag: WS_METHODS.swarmCreateRun,
});
export const swarmAddTaskCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm:addTask",
  tag: WS_METHODS.swarmAddTask,
});
export const swarmDispatchReadyCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm:dispatchReady",
  tag: WS_METHODS.swarmDispatchReady,
});
export const swarmReviewTaskCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm:reviewTask",
  tag: WS_METHODS.swarmReviewTask,
});
export const swarmCancelRunCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm:cancelRun",
  tag: WS_METHODS.swarmCancelRun,
});
export const swarmDecideApprovalCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm:decideApproval",
  tag: WS_METHODS.swarmDecideApproval,
});
export const swarmPrepareHandoffCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm:prepareHandoff",
  tag: WS_METHODS.swarmPrepareHandoff,
});
export const swarmResolveRecoveryCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm:resolveRecovery",
  tag: WS_METHODS.swarmResolveRecovery,
});

export const graphWorkflowsListQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:graph-workflows:list",
  tag: WS_METHODS.graphWorkflowsList,
  staleTimeMs: 5_000,
  idleTtlMs: 5 * 60_000,
});
export const graphWorkflowsSaveCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:graph-workflows:save",
  tag: WS_METHODS.graphWorkflowsSave,
});
export const graphWorkflowsListRunsQuery = createEnvironmentRpcQueryAtomFamily(
  connectionAtomRuntime,
  {
    label: "environment-data:graph-workflows:listRuns",
    tag: WS_METHODS.graphWorkflowsListRuns,
    staleTimeMs: 3_000,
    idleTtlMs: 5 * 60_000,
  },
);
export const graphWorkflowsRunCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:graph-workflows:run",
  tag: WS_METHODS.graphWorkflowsRun,
});
export const graphWorkflowsApproveCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:graph-workflows:approve",
  tag: WS_METHODS.graphWorkflowsApprove,
});

export const swarmRoutinesListQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:swarm-routines:list",
  tag: WS_METHODS.swarmRoutinesList,
  staleTimeMs: 5_000,
  idleTtlMs: 5 * 60_000,
});
export const swarmRoutinesSaveCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm-routines:save",
  tag: WS_METHODS.swarmRoutinesSave,
});
export const swarmRoutinesTriggerCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm-routines:trigger",
  tag: WS_METHODS.swarmRoutinesTrigger,
});

export const remoteSwarmListNodesQuery = createEnvironmentRpcQueryAtomFamily(
  connectionAtomRuntime,
  {
    label: "environment-data:remote-swarm:listNodes",
    tag: WS_METHODS.remoteSwarmListNodes,
    staleTimeMs: 5_000,
    idleTtlMs: 5 * 60_000,
  },
);
export const remoteSwarmRegisterNodeCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:remote-swarm:registerNode",
  tag: WS_METHODS.remoteSwarmRegisterNode,
});
export const remoteSwarmSetNodeStatusCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:remote-swarm:setNodeStatus",
  tag: WS_METHODS.remoteSwarmSetNodeStatus,
});

export const swarmEvalsListDatasetsQuery = createEnvironmentRpcQueryAtomFamily(
  connectionAtomRuntime,
  {
    label: "environment-data:swarm-evals:listDatasets",
    tag: WS_METHODS.swarmEvalsListDatasets,
    staleTimeMs: 5_000,
    idleTtlMs: 5 * 60_000,
  },
);
export const swarmEvalsListRunsQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:swarm-evals:listRuns",
  tag: WS_METHODS.swarmEvalsListRuns,
  staleTimeMs: 5_000,
  idleTtlMs: 5 * 60_000,
});
export const swarmProposalsListQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:swarm-proposals:list",
  tag: WS_METHODS.swarmProposalsList,
  staleTimeMs: 5_000,
  idleTtlMs: 5 * 60_000,
});
export const swarmProposalsReviewCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:swarm-proposals:review",
  tag: WS_METHODS.swarmProposalsReview,
});
