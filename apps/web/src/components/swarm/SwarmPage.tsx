import {
  EnvironmentId,
  type GraphWorkflowId,
  type ProjectId,
  ProviderInstanceId,
  type SwarmApprovalId,
  type SwarmProposalId,
  type SwarmRoutineId,
  SwarmRunId,
  type SwarmTaskId,
  type SwarmTaskKind,
  ThreadId,
} from "@samuel/contracts";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { T, Var, useGT } from "gt-react";
import {
  BotIcon,
  CheckCircle2Icon,
  ClockIcon,
  FlaskConicalIcon,
  GitBranchIcon,
  NetworkIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  ServerIcon,
  ShieldCheckIcon,
  SquareIcon,
  WorkflowIcon,
} from "lucide-react";
import { useState } from "react";

import { useProjects } from "../../state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import {
  botsListQuery,
  graphWorkflowsApproveCommand,
  graphWorkflowsListQuery,
  graphWorkflowsListRunsQuery,
  graphWorkflowsRunCommand,
  graphWorkflowsSaveCommand,
  remoteSwarmListNodesQuery,
  remoteSwarmRegisterNodeCommand,
  remoteSwarmSetNodeStatusCommand,
  swarmAddTaskCommand,
  swarmCancelRunCommand,
  swarmCreateRunCommand,
  swarmDecideApprovalCommand,
  swarmDispatchReadyCommand,
  swarmEvalsListDatasetsQuery,
  swarmEvalsListRunsQuery,
  swarmGetRunQuery,
  swarmListRunsQuery,
  swarmPrepareHandoffCommand,
  swarmProposalsListQuery,
  swarmProposalsReviewCommand,
  swarmResolveRecoveryCommand,
  swarmReviewTaskCommand,
  swarmRoutinesListQuery,
  swarmRoutinesSaveCommand,
  swarmRoutinesTriggerCommand,
} from "../../state/swarm";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { SidebarInset } from "../ui/sidebar";
import { Textarea } from "../ui/textarea";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { BotAvatar } from "./BotAvatar";
import { deriveSwarmTaskBotState } from "./botAvatarState";

export interface SwarmSearch {
  readonly projectId?: ProjectId | undefined;
  readonly threadId?: ThreadId | undefined;
  readonly runId?: SwarmRunId | undefined;
  readonly tab?: "runs" | "workflows" | "routines" | "remote" | "evals" | undefined;
}

function statusBadgeVariant(
  status: string,
): "success" | "warning" | "error" | "info" | "secondary" {
  switch (status) {
    case "COMPLETED":
    case "approved":
    case "active":
    case "online":
      return "success";
    case "RUNNING":
    case "REVIEWING":
    case "READY":
    case "waiting_approval":
      return "info";
    case "HUMAN_REVIEW":
    case "RECOVERY_REQUIRED":
    case "RETRYING":
    case "CANCELLING":
    case "offline":
      return "warning";
    case "FAILED":
    case "CANCELLED":
    case "rejected":
    case "revoked":
      return "error";
    default:
      return "secondary";
  }
}

export function SwarmPage() {
  const gt = useGT();
  const statusLabel = (status: string) => {
    switch (status) {
      case "PENDING":
        return gt`Pending`;
      case "READY":
        return gt`Ready`;
      case "RUNNING":
        return gt`Running`;
      case "REVIEWING":
        return gt`Reviewing`;
      case "RETRYING":
        return gt`Retrying`;
      case "CANCELLING":
        return gt`Cancelling`;
      case "HUMAN_REVIEW":
        return gt`Human Review`;
      case "RECOVERY_REQUIRED":
        return gt`Recovery Required`;
      case "COMPLETED":
        return gt`Completed`;
      case "CANCELLED":
        return gt`Cancelled`;
      case "FAILED":
        return gt`Failed`;
      case "approved":
        return gt`Approved`;
      case "rejected":
        return gt`Rejected`;
      case "pending":
        return gt`Pending`;
      case "waiting_approval":
        return gt`Waiting Approval`;
      case "online":
        return gt`Online`;
      case "offline":
        return gt`Offline`;
      case "revoked":
        return gt`Revoked`;
      case "evaluated":
        return gt`Evaluated`;
      case "active":
        return gt`Active`;
      case "rolled_back":
        return gt`Rolled Back`;
      default:
        return status;
    }
  };
  const taskKindLabel = (kind: SwarmTaskKind) => {
    switch (kind) {
      case "research":
        return gt`Research`;
      case "implement":
        return gt`Implement`;
      case "verify":
        return gt`Verify`;
      case "review":
        return gt`Review`;
      case "followup":
        return gt`Follow-up`;
    }
  };
  const isolationLabel = (isolation: string) =>
    isolation === "worktree" ? gt`Worktree` : gt`Shared workspace`;
  const navigate = useNavigate();
  const search = useSearch({ from: "/_chat/swarm" });
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const environmentId = primaryEnvironmentId ?? environments[0]?.environmentId ?? null;
  const projects = useProjects().filter((project) => project.environmentId === environmentId);

  const activeTab = search.tab ?? "runs";
  const [notice, setNotice] = useState<string | null>(null);

  // New Swarm form
  const [selectedProjectId, setSelectedProjectId] = useState<string>(search.projectId ?? "");
  const [goal, setGoal] = useState("");
  const [writablePathsText, setWritablePathsText] = useState("src");
  const [frozenTestPathsText, setFrozenTestPathsText] = useState("");
  const [testCommand, setTestCommand] = useState("");
  const [selectedCoordinatorId, setSelectedCoordinatorId] = useState<string>("");
  const [selectedReviewerId, setSelectedReviewerId] = useState<string>("");

  // Add task form
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPrompt, setTaskPrompt] = useState("");
  const [taskKind, setTaskKind] = useState<SwarmTaskKind>("implement");
  const [taskProviderId, setTaskProviderId] = useState("opencode");
  const [taskModel, setTaskModel] = useState("opencode/big-pickle");
  const [taskWritable, setTaskWritable] = useState("src");

  // Extensions forms (v0.4-v0.7)
  const [wfName, setWfName] = useState("Review Loop Workflow");
  const [routineName, setRoutineName] = useState("");
  const [routineGoal, setRoutineGoal] = useState("");
  const [routineTriggerKey, setRoutineTriggerKey] = useState("manual-trigger-1");
  const [remoteEnvId, setRemoteEnvId] = useState("env:remote-worker");
  const [remoteLabel, setRemoteLabel] = useState("Remote Mac Worker");
  const [remotePaths, setRemotePaths] = useState("src");

  const resolvedProjectId: ProjectId | undefined = (
    projects.find((p) => p.id === (selectedProjectId || search.projectId)) ?? projects[0]
  )?.id;

  const runsQuery = useEnvironmentQuery(
    environmentId === null
      ? null
      : swarmListRunsQuery({
          environmentId,
          input: search.projectId ? { projectId: search.projectId } : {},
        }),
  );
  const botsQuery = useEnvironmentQuery(
    environmentId === null
      ? null
      : botsListQuery({ environmentId, input: { includeDisabled: true } }),
  );

  const runs = runsQuery.data?.runs ?? [];
  const bots = botsQuery.data?.bots ?? [];
  const activeBots = bots.filter((bot) => bot.status === "active");
  const botsById = new Map(bots.map((bot) => [bot.botId, bot]));
  const activeRunId: SwarmRunId | null =
    search.runId !== undefined ? SwarmRunId.make(search.runId) : (runs[0]?.swarmRunId ?? null);

  const detailQuery = useEnvironmentQuery(
    environmentId === null || activeRunId === null
      ? null
      : swarmGetRunQuery({ environmentId, input: { swarmRunId: activeRunId } }),
  );
  const graphWorkflowsQuery = useEnvironmentQuery(
    environmentId === null || activeTab !== "workflows"
      ? null
      : graphWorkflowsListQuery({ environmentId, input: {} }),
  );
  const graphRunsQuery = useEnvironmentQuery(
    environmentId === null || activeTab !== "workflows"
      ? null
      : graphWorkflowsListRunsQuery({ environmentId, input: {} }),
  );
  const routinesQuery = useEnvironmentQuery(
    environmentId === null || activeTab !== "routines"
      ? null
      : swarmRoutinesListQuery({ environmentId, input: {} }),
  );
  const remoteNodesQuery = useEnvironmentQuery(
    environmentId === null || activeTab !== "remote"
      ? null
      : remoteSwarmListNodesQuery({ environmentId, input: {} }),
  );
  const evalDatasetsQuery = useEnvironmentQuery(
    environmentId === null || activeTab !== "evals"
      ? null
      : swarmEvalsListDatasetsQuery({ environmentId, input: {} }),
  );
  const evalRunsQuery = useEnvironmentQuery(
    environmentId === null || activeTab !== "evals"
      ? null
      : swarmEvalsListRunsQuery({ environmentId, input: {} }),
  );
  const proposalsQuery = useEnvironmentQuery(
    environmentId === null || activeTab !== "evals"
      ? null
      : swarmProposalsListQuery({ environmentId, input: {} }),
  );

  const createRun = useAtomCommand(swarmCreateRunCommand, { reportFailure: false });
  const addTask = useAtomCommand(swarmAddTaskCommand, { reportFailure: false });
  const dispatchReady = useAtomCommand(swarmDispatchReadyCommand, { reportFailure: false });
  const reviewTask = useAtomCommand(swarmReviewTaskCommand, { reportFailure: false });
  const cancelRun = useAtomCommand(swarmCancelRunCommand, { reportFailure: false });
  const decideApproval = useAtomCommand(swarmDecideApprovalCommand, { reportFailure: false });
  const prepareHandoff = useAtomCommand(swarmPrepareHandoffCommand, { reportFailure: false });
  const resolveRecovery = useAtomCommand(swarmResolveRecoveryCommand, { reportFailure: false });
  const saveGraphWorkflow = useAtomCommand(graphWorkflowsSaveCommand, { reportFailure: false });
  const runGraphWorkflow = useAtomCommand(graphWorkflowsRunCommand, { reportFailure: false });
  const approveGraphNode = useAtomCommand(graphWorkflowsApproveCommand, { reportFailure: false });
  const saveRoutine = useAtomCommand(swarmRoutinesSaveCommand, { reportFailure: false });
  const triggerRoutine = useAtomCommand(swarmRoutinesTriggerCommand, { reportFailure: false });
  const registerRemoteNode = useAtomCommand(remoteSwarmRegisterNodeCommand, {
    reportFailure: false,
  });
  const setRemoteStatus = useAtomCommand(remoteSwarmSetNodeStatusCommand, { reportFailure: false });
  const reviewProposal = useAtomCommand(swarmProposalsReviewCommand, { reportFailure: false });

  const detail = detailQuery.data;

  const setTab = (tab: NonNullable<SwarmSearch["tab"]>) =>
    void navigate({ to: "/swarm", search: { ...search, tab }, replace: true });

  const selectRun = (runId: SwarmRunId) =>
    void navigate({ to: "/swarm", search: { ...search, runId } });

  const handleCreateSwarm = async () => {
    if (environmentId === null || resolvedProjectId === undefined || goal.trim() === "") return;
    const writablePaths = writablePathsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const frozenTestPaths = frozenTestPathsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const botIds = activeBots.map((b) => b.botId);
    const res = await createRun({
      environmentId,
      input: {
        projectId: resolvedProjectId,
        parentThreadId: search.threadId ? ThreadId.make(search.threadId) : undefined,
        goal: goal.trim(),
        testCommand: testCommand.trim() || undefined,
        botIds,
        coordinatorBotId:
          activeBots.find((b) => b.botId === selectedCoordinatorId)?.botId ??
          activeBots.find((b) => b.role === "coordinator")?.botId,
        reviewerBotId:
          activeBots.find((b) => b.botId === selectedReviewerId)?.botId ??
          activeBots.find((b) => b.role === "reviewer")?.botId,
        permissions: {
          readOnlyByDefault: writablePaths.length === 0,
          writablePaths,
          frozenTestPaths,
        },
      },
    });
    if (res._tag === "Success") {
      setGoal("");
      setNotice(gt`Created Swarm run ${{ id: res.value.swarmRunId }}.`);
      runsQuery.refresh();
      selectRun(res.value.swarmRunId);
    } else {
      setNotice(gt`Failed to create Swarm run.`);
    }
  };

  const handleAddTask = async () => {
    if (environmentId === null || !detail || taskTitle.trim() === "" || taskPrompt.trim() === "") {
      return;
    }
    const writable = taskWritable
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await addTask({
      environmentId,
      input: {
        swarmRunId: detail.swarmRunId,
        title: taskTitle.trim(),
        prompt: taskPrompt.trim(),
        kind: taskKind,
        providerInstanceId: ProviderInstanceId.make(taskProviderId.trim() || "opencode"),
        model: taskModel.trim() || undefined,
        writablePaths: taskKind === "implement" ? writable : [],
        dispatchImmediately: true,
      },
    });
    if (res._tag === "Success") {
      setTaskTitle("");
      setTaskPrompt("");
      setNotice(gt`Added and dispatched task "${{ title: res.value.title }}".`);
      detailQuery.refresh();
      runsQuery.refresh();
    } else {
      setNotice(gt`Task rejected by Swarm governance.`);
    }
  };

  const handleDispatch = async () => {
    if (environmentId === null || !detail) return;
    await dispatchReady({ environmentId, input: { swarmRunId: detail.swarmRunId } });
    detailQuery.refresh();
  };

  const handleReview = async (taskId: SwarmTaskId) => {
    if (environmentId === null || !detail) return;
    await reviewTask({
      environmentId,
      input: { swarmRunId: detail.swarmRunId, taskId },
    });
    detailQuery.refresh();
    runsQuery.refresh();
  };

  const handleCancel = async () => {
    if (environmentId === null || !detail) return;
    await cancelRun({
      environmentId,
      input: { swarmRunId: detail.swarmRunId, reason: "Stopped from Swarm board" },
    });
    detailQuery.refresh();
    runsQuery.refresh();
  };

  const handleDecideApproval = async (
    approvalId: SwarmApprovalId,
    decision: "approved" | "rejected",
  ) => {
    if (environmentId === null) return;
    await decideApproval({ environmentId, input: { approvalId, decision } });
    detailQuery.refresh();
    runsQuery.refresh();
  };

  const handleRecovery = async (
    taskId: SwarmTaskId,
    resolution: "retry" | "mark_completed" | "cancel",
  ) => {
    if (environmentId === null || !detail) return;
    await resolveRecovery({
      environmentId,
      input: { swarmRunId: detail.swarmRunId, taskId, resolution },
    });
    detailQuery.refresh();
    runsQuery.refresh();
  };

  const handleCreateHandoff = async () => {
    if (environmentId === null || !detail) return;
    const res = await prepareHandoff({
      environmentId,
      input: {
        swarmRunId: detail.swarmRunId,
        fromProviderInstanceId: ProviderInstanceId.make("codex"),
        toProviderInstanceId: ProviderInstanceId.make("opencode"),
        summary: gt`Authorized handoff for ${{ title: detail.title }} (${{ count: detail.tasks.length }} tasks).`,
      },
    });
    if (res._tag === "Success") {
      setNotice(
        gt`Prepared scrubbed cross-Harness handoff (${{ count: res.value.redactionCount }} redactions).`,
      );
      detailQuery.refresh();
    }
  };

  const handleCreateSampleGraphWorkflow = async () => {
    if (environmentId === null || wfName.trim() === "") return;
    const res = await saveGraphWorkflow({
      environmentId,
      input: {
        projectId: resolvedProjectId ?? null,
        name: wfName.trim(),
        maxLoopIterations: 2,
        nodes: [
          { id: "start", kind: "start", label: gt`Start` },
          { id: "plan", kind: "agent", label: gt`Plan (Codex)` },
          { id: "gate", kind: "approval", label: gt`Approve Write Scope` },
          {
            id: "loop",
            kind: "loop",
            label: gt`Bounded Fix Loop`,
            conditionExpr: "true",
            maxIterations: 2,
          },
          { id: "build", kind: "swarm", label: gt`Build and Review` },
          { id: "end", kind: "end", label: gt`Complete` },
        ],
        edges: [
          { id: "e1", from: "start", to: "plan", branch: "always" },
          { id: "e2", from: "plan", to: "gate", branch: "always" },
          { id: "e3", from: "gate", to: "loop", branch: "always" },
          { id: "e4", from: "loop", to: "build", branch: "loop_body" },
          { id: "e5", from: "build", to: "loop", branch: "always" },
          { id: "e6", from: "loop", to: "end", branch: "loop_exit" },
        ],
      },
    });
    if (res._tag === "Success") {
      graphWorkflowsQuery.refresh();
      setNotice(
        gt`Saved Graph Workflow "${{ name: res.value.name }}" v${{ version: res.value.version }}.`,
      );
    }
  };

  const handleRunGraphWorkflow = async (workflowId: GraphWorkflowId) => {
    if (environmentId === null) return;
    await runGraphWorkflow({ environmentId, input: { workflowId, inputs: { approved: false } } });
    graphRunsQuery.refresh();
  };

  const handleCreateRoutine = async () => {
    if (
      environmentId === null ||
      !resolvedProjectId ||
      routineName.trim() === "" ||
      routineGoal.trim() === ""
    ) {
      return;
    }
    const res = await saveRoutine({
      environmentId,
      input: {
        projectId: resolvedProjectId,
        name: routineName.trim(),
        goalTemplate: routineGoal.trim(),
        triggerType: "cron",
        scheduleExpr: "0 2 * * *",
        botIds: activeBots.map((b) => b.botId),
      },
    });
    if (res._tag === "Success") {
      setRoutineName("");
      setRoutineGoal("");
      routinesQuery.refresh();
    }
  };

  const handleTriggerRoutine = async (routineId: SwarmRoutineId) => {
    if (environmentId === null) return;
    const res = await triggerRoutine({
      environmentId,
      input: { routineId, triggerKey: routineTriggerKey.trim() || "manual-trigger" },
    });
    if (res._tag === "Success") {
      setNotice(gt`Routine trigger status: ${{ status: res.value.status }}`);
      runsQuery.refresh();
      routinesQuery.refresh();
    }
  };

  const handleRegisterRemoteNode = async () => {
    if (environmentId === null || remoteLabel.trim() === "") return;
    const res = await registerRemoteNode({
      environmentId,
      input: {
        environmentId: EnvironmentId.make(remoteEnvId.trim() || "env:remote-worker"),
        label: remoteLabel.trim(),
        grantedScopes: ["orchestration:operate"],
        allowedProjectIds: resolvedProjectId ? [resolvedProjectId] : [],
        allowedWritablePaths: remotePaths
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      },
    });
    if (res._tag === "Success") {
      remoteNodesQuery.refresh();
    }
  };

  const handleProposalAction = async (
    proposalId: SwarmProposalId,
    action: "approve_and_activate" | "reject" | "rollback",
  ) => {
    if (environmentId === null) return;
    await reviewProposal({
      environmentId,
      input: { proposalId, action, reviewedBy: "user" },
    });
    proposalsQuery.refresh();
  };

  return (
    <SidebarInset className="flex h-dvh flex-col overflow-hidden">
      <WorkspacePageHeader className="justify-between border-b border-border">
        <div className="flex items-center gap-2">
          <NetworkIcon className="size-4 text-muted-foreground" />
          <span className="text-sm font-semibold">
            <T>Swarm</T>
          </span>
        </div>
        <Button size="sm" variant="outline" onClick={() => void navigate({ to: "/bots" })}>
          <BotIcon />
          <T>Bots</T>
        </Button>
      </WorkspacePageHeader>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border px-6 py-2">
        <Button
          size="sm"
          variant={activeTab === "runs" ? "default" : "ghost"}
          onClick={() => setTab("runs")}
        >
          <NetworkIcon />
          <T>Swarm Runs</T>
        </Button>
        <Button
          size="sm"
          variant={activeTab === "workflows" ? "default" : "ghost"}
          onClick={() => setTab("workflows")}
        >
          <WorkflowIcon />
          <T>Graph Workflows</T>
        </Button>
        <Button
          size="sm"
          variant={activeTab === "routines" ? "default" : "ghost"}
          onClick={() => setTab("routines")}
        >
          <ClockIcon />
          <T>Routines</T>
        </Button>
        <Button
          size="sm"
          variant={activeTab === "remote" ? "default" : "ghost"}
          onClick={() => setTab("remote")}
        >
          <ServerIcon />
          <T>Remote Workers</T>
        </Button>
        <Button
          size="sm"
          variant={activeTab === "evals" ? "default" : "ghost"}
          onClick={() => setTab("evals")}
        >
          <FlaskConicalIcon />
          <T>Evals &amp; Proposals</T>
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-gutter-both p-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-6">
          {notice !== null ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-4 py-2 text-sm">
              <span>{notice}</span>
              <Button size="xs" variant="ghost" onClick={() => setNotice(null)}>
                <T>Dismiss</T>
              </Button>
            </div>
          ) : null}

          {activeTab === "runs" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Left Column: Launch Swarm + Runs List */}
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                  <h3 className="text-sm font-semibold">
                    <T>Start Swarm Run</T>
                  </h3>
                  {projects.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {projects.map((project) => (
                        <Button
                          key={project.id}
                          size="xs"
                          variant={resolvedProjectId === project.id ? "default" : "outline"}
                          onClick={() => setSelectedProjectId(project.id)}
                        >
                          {project.title}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                  <Textarea
                    rows={3}
                    value={goal}
                    onChange={(event) => setGoal(event.target.value)}
                    placeholder={gt`Goal (e.g. Fix calculateReturnRate without modifying frozen tests)`}
                  />
                  <Input
                    value={writablePathsText}
                    onChange={(event) => setWritablePathsText(event.target.value)}
                    placeholder={gt`Writable paths (e.g. src)`}
                  />
                  <Input
                    value={frozenTestPathsText}
                    onChange={(event) => setFrozenTestPathsText(event.target.value)}
                    placeholder={gt`Frozen test files (e.g. test/returnRate.test.mjs)`}
                  />
                  <Input
                    value={testCommand}
                    onChange={(event) => setTestCommand(event.target.value)}
                    placeholder={gt`Fixed test command (e.g. node --test test/returnRate.test.mjs)`}
                  />
                  {activeBots.length > 0 ? (
                    <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                      <span>
                        <T>Team Bots (Coordinator / Reviewer):</T>
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {activeBots.map((bot) => (
                          <Button
                            key={bot.botId}
                            size="xs"
                            variant={
                              selectedCoordinatorId === bot.botId ||
                              selectedReviewerId === bot.botId
                                ? "default"
                                : "ghost"
                            }
                            onClick={() =>
                              bot.role === "reviewer"
                                ? setSelectedReviewerId(bot.botId)
                                : setSelectedCoordinatorId(bot.botId)
                            }
                          >
                            <BotAvatar
                              avatar={bot.avatar}
                              state="idle"
                              detail="compact"
                              className="size-4"
                            />
                            {bot.name} ({bot.defaultBinding.driverKind})
                          </Button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <Button onClick={() => void handleCreateSwarm()}>
                    <PlusIcon />
                    <T>Launch Swarm</T>
                  </Button>
                </div>

                <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">
                      <T>
                        Swarm Runs (<Var>{runs.length}</Var>)
                      </T>
                    </h3>
                    <Button size="xs" variant="ghost" onClick={() => runsQuery.refresh()}>
                      <RefreshCwIcon />
                    </Button>
                  </div>
                  {runs.length === 0 ? (
                    <span className="text-xs text-muted-foreground">
                      <T>No Swarm runs yet.</T>
                    </span>
                  ) : (
                    runs.map((run) => (
                      <button
                        key={run.swarmRunId}
                        type="button"
                        onClick={() => selectRun(run.swarmRunId)}
                        className={`flex flex-col gap-1 rounded-lg border p-3 text-left text-xs transition-colors ${
                          activeRunId === run.swarmRunId
                            ? "border-primary bg-muted/50"
                            : "border-border hover:bg-muted/30"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">{run.title}</span>
                          <Badge variant={statusBadgeVariant(run.status)} size="sm">
                            {statusLabel(run.status)}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-2 text-2xs text-muted-foreground">
                          <span>
                            <T>
                              <Var>{run.completedTaskCount}</Var>/<Var>{run.taskCount}</Var> tasks
                            </T>
                          </span>
                          <span>{run.driversUsed.join(" + ") || gt`unassigned`}</span>
                          <span>v{run.appVersion}</span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Right 2 Columns: Active Swarm Board & Evidence */}
              <div className="flex flex-col gap-5 lg:col-span-2">
                {detail === null ? (
                  <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                    <T>
                      Select a Swarm run or launch a new one to inspect tasks, worktrees, diffs, and
                      independent review evidence.
                    </T>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base font-semibold">{detail.title}</h2>
                            <Badge variant={statusBadgeVariant(detail.status)}>
                              {statusLabel(detail.status)}
                            </Badge>
                            <Badge variant="outline" size="sm">
                              v{detail.appVersion}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">{detail.goal}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button size="sm" variant="outline" onClick={() => detailQuery.refresh()}>
                            <RefreshCwIcon />
                            <T>Sync</T>
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => void handleDispatch()}>
                            <PlayIcon />
                            <T>Dispatch Ready</T>
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleCreateHandoff()}
                          >
                            <T>Prepare Handoff</T>
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => void handleCancel()}
                          >
                            <SquareIcon />
                            <T>Stop Swarm</T>
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          <T>
                            Base Commit:{" "}
                            <code>
                              <Var>{detail.baseCommitSha?.slice(0, 10) ?? gt`none`}</Var>
                            </code>
                          </T>
                        </span>
                        <span>
                          <T>
                            Writable:{" "}
                            <code>
                              <Var>
                                {detail.permissions.writablePaths.length === 0
                                  ? gt`read-only`
                                  : detail.permissions.writablePaths.join(", ")}
                              </Var>
                            </code>
                          </T>
                        </span>
                        <span>
                          <T>
                            Limits:{" "}
                            <code>
                              workers=<Var>{detail.limits.maxConcurrentWorkers}</Var> tasks=
                              <Var>{detail.limits.maxTasks}</Var> retries=
                              <Var>{detail.limits.maxAutoRetries}</Var>
                            </code>
                          </T>
                        </span>
                        <span>
                          <T>
                            Cost:{" "}
                            <code>
                              <Var>
                                {detail.observableCostUsd === null
                                  ? gt`Unknown`
                                  : `$${detail.observableCostUsd.toFixed(4)}`}
                              </Var>
                            </code>
                          </T>
                        </span>
                      </div>

                      {detail.approvals.filter((a) => a.status === "pending").length > 0 ? (
                        <div className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3">
                          <span className="text-xs font-semibold">
                            <T>Pending Approvals</T>
                          </span>
                          {detail.approvals
                            .filter((a) => a.status === "pending")
                            .map((approval) => (
                              <div
                                key={approval.approvalId}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <span>
                                  <T>
                                    <strong>
                                      <Var>{approval.action}</Var>
                                    </strong>{" "}
                                    on{" "}
                                    <code>
                                      <Var>{approval.target}</Var>
                                    </code>
                                    : <Var>{approval.reason}</Var>
                                  </T>
                                </span>
                                <div className="flex gap-1.5">
                                  <Button
                                    size="xs"
                                    onClick={() =>
                                      void handleDecideApproval(approval.approvalId, "approved")
                                    }
                                  >
                                    <T>Approve</T>
                                  </Button>
                                  <Button
                                    size="xs"
                                    variant="destructive-outline"
                                    onClick={() =>
                                      void handleDecideApproval(approval.approvalId, "rejected")
                                    }
                                  >
                                    <T>Reject</T>
                                  </Button>
                                </div>
                              </div>
                            ))}
                        </div>
                      ) : null}
                    </div>

                    {/* Task Graph Nodes */}
                    <div className="flex flex-col gap-3">
                      <h3 className="text-sm font-semibold">
                        <T>
                          Task Nodes (<Var>{detail.tasks.length}</Var>)
                        </T>
                      </h3>
                      {detail.tasks.map((task) => {
                        const assignedBot =
                          task.assignedBotId !== null
                            ? botsById.get(task.assignedBotId)
                            : undefined;
                        return (
                          <div
                            key={task.taskId}
                            className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                {assignedBot ? (
                                  <BotAvatar
                                    avatar={assignedBot.avatar}
                                    state={deriveSwarmTaskBotState(task.status)}
                                    detail="compact"
                                    className="size-5"
                                  />
                                ) : null}
                                <span className="text-sm font-medium">{task.title}</span>
                                <Badge variant={statusBadgeVariant(task.status)} size="sm">
                                  {statusLabel(task.status)}
                                </Badge>
                                <Badge variant="outline" size="sm">
                                  {taskKindLabel(task.kind)}
                                </Badge>
                                <Badge variant="secondary" size="sm">
                                  {task.driverKind} / {task.providerInstanceId}
                                </Badge>
                                {task.createdByAgent ? (
                                  <Badge variant="info" size="sm">
                                    <T>Dynamic Agent Task</T>
                                  </Badge>
                                ) : null}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {task.childThreadId !== null && environmentId !== null ? (
                                  <Link
                                    to="/$environmentId/$threadId"
                                    params={{
                                      environmentId,
                                      threadId: task.childThreadId,
                                    }}
                                    className="text-xs font-medium text-primary underline"
                                  >
                                    <T>Open Thread</T>
                                  </Link>
                                ) : null}
                                {(task.status === "REVIEWING" ||
                                  task.status === "READY" ||
                                  task.status === "RETRYING") &&
                                task.kind === "implement" ? (
                                  <Button
                                    size="xs"
                                    variant="outline"
                                    onClick={() => void handleReview(task.taskId)}
                                  >
                                    <ShieldCheckIcon />
                                    <T>Run Independent Review</T>
                                  </Button>
                                ) : null}
                                {task.status === "RECOVERY_REQUIRED" ||
                                task.status === "HUMAN_REVIEW" ? (
                                  <>
                                    <Button
                                      size="xs"
                                      variant="outline"
                                      onClick={() => void handleRecovery(task.taskId, "retry")}
                                    >
                                      <T>Retry</T>
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="outline"
                                      onClick={() =>
                                        void handleRecovery(task.taskId, "mark_completed")
                                      }
                                    >
                                      <T>Accept</T>
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="destructive-outline"
                                      onClick={() => void handleRecovery(task.taskId, "cancel")}
                                    >
                                      <T>Cancel</T>
                                    </Button>
                                  </>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              <span>
                                <T>
                                  Requested:{" "}
                                  <code>
                                    <Var>{task.requestedModel ?? gt`default`}</Var>
                                  </code>{" "}
                                  · Executed:{" "}
                                  <code>
                                    <Var>{task.executedModel ?? gt`Unknown`}</Var>
                                  </code>
                                </T>
                              </span>
                              <span>
                                <T>
                                  Isolation:{" "}
                                  <code>
                                    <Var>{isolationLabel(task.isolation)}</Var>
                                  </code>
                                </T>
                              </span>
                              <span>
                                <T>
                                  Retries:{" "}
                                  <code>
                                    <Var>{task.retryCount}</Var>/<Var>{task.maxAutoRetries}</Var>
                                  </code>
                                </T>
                              </span>
                              {task.worktreePath ? (
                                <span className="inline-flex items-center gap-1">
                                  <GitBranchIcon className="size-3" />
                                  <code className="max-w-xs truncate">{task.worktreePath}</code>
                                </span>
                              ) : null}
                            </div>

                            {task.dynamicReason ? (
                              <div className="text-xs text-muted-foreground">
                                <strong>
                                  <T>Trigger Reason:</T>
                                </strong>{" "}
                                {task.dynamicReason}
                                {task.triggerEvidence ? `: ${task.triggerEvidence}` : ""}
                              </div>
                            ) : null}

                            {task.lastError ? (
                              <div className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                                {task.lastError}
                              </div>
                            ) : null}

                            {task.evidence.length > 0 ? (
                              <div className="flex flex-col gap-2 border-t border-border/60 pt-2">
                                {task.evidence.map((ev) => (
                                  <div
                                    key={ev.evidenceId}
                                    className="flex flex-col gap-1.5 rounded-lg bg-muted/30 p-3 text-xs"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex items-center gap-2">
                                        <CheckCircle2Icon className="size-3.5" />
                                        <span className="font-medium">
                                          <T>
                                            Attempt #<Var>{ev.attemptNumber}</Var> · Reviewer:{" "}
                                            <Var>{ev.reviewerDriverKind ?? "n/a"}</Var> (
                                            <Var>{ev.reviewerVerdict ?? "pending"}</Var>)
                                          </T>
                                        </span>
                                        <Badge
                                          variant={ev.testExitCode === 0 ? "success" : "error"}
                                          size="sm"
                                        >
                                          <T>
                                            exit <Var>{ev.testExitCode ?? "n/a"}</Var>
                                          </T>
                                        </Badge>
                                      </div>
                                      {ev.reviewerThreadId !== null && environmentId !== null ? (
                                        <Link
                                          to="/$environmentId/$threadId"
                                          params={{
                                            environmentId,
                                            threadId: ev.reviewerThreadId,
                                          }}
                                          className="text-primary underline"
                                        >
                                          <T>Open Reviewer Thread</T>
                                        </Link>
                                      ) : null}
                                    </div>
                                    <div className="flex flex-wrap gap-x-3 text-2xs text-muted-foreground">
                                      <span>
                                        <T>
                                          Base: <Var>{ev.baseCommitSha?.slice(0, 10) ?? "n/a"}</Var>
                                        </T>
                                      </span>
                                      <span>
                                        <T>
                                          Patch SHA-256:{" "}
                                          <Var>{ev.patchSha256?.slice(0, 16) ?? "n/a"}</Var>
                                        </T>
                                      </span>
                                      <span>
                                        <T>
                                          Cmd: <Var>{ev.testCommand ?? "n/a"}</Var>
                                        </T>
                                      </span>
                                    </div>
                                    {ev.patchDiff ? (
                                      <pre className="max-h-80 overflow-auto rounded bg-background p-2 font-mono text-2xs whitespace-pre-wrap break-words">
                                        {ev.patchDiff}
                                      </pre>
                                    ) : null}
                                    {ev.testOutput ? (
                                      <pre className="max-h-60 overflow-auto rounded bg-background p-2 font-mono text-2xs whitespace-pre-wrap break-words text-muted-foreground">
                                        {ev.testOutput}
                                      </pre>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>

                    {/* Add Task & Handoffs */}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4">
                        <h4 className="text-xs font-semibold">
                          <T>Add Task Node to Swarm</T>
                        </h4>
                        <Input
                          value={taskTitle}
                          onChange={(event) => setTaskTitle(event.target.value)}
                          placeholder={gt`Task title`}
                        />
                        <div className="flex flex-wrap gap-1">
                          {(["research", "implement", "verify", "review", "followup"] as const).map(
                            (k) => (
                              <Button
                                key={k}
                                size="xs"
                                variant={taskKind === k ? "default" : "outline"}
                                onClick={() => setTaskKind(k)}
                              >
                                {taskKindLabel(k)}
                              </Button>
                            ),
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div className="flex flex-col gap-1">
                            <label className="text-2xs font-medium text-muted-foreground">
                              <T>Provider Instance</T>
                            </label>
                            <Input
                              value={taskProviderId}
                              onChange={(event) => setTaskProviderId(event.target.value)}
                              // oxlint-disable-next-line samuel/no-untranslated-copy -- Provider instance IDs stay English.
                              placeholder="opencode / codex"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label className="text-2xs font-medium text-muted-foreground">
                              <T>Model</T>
                            </label>
                            <Input
                              value={taskModel}
                              onChange={(event) => setTaskModel(event.target.value)}
                              placeholder="opencode/big-pickle"
                            />
                          </div>
                        </div>
                        {taskKind === "implement" ? (
                          <div className="flex flex-col gap-1">
                            <label className="text-2xs font-medium text-muted-foreground">
                              <T>Writable paths</T>
                            </label>
                            <Input
                              value={taskWritable}
                              onChange={(event) => setTaskWritable(event.target.value)}
                              placeholder={gt`Writable paths (e.g. src)`}
                            />
                          </div>
                        ) : null}
                        <Textarea
                          rows={2}
                          value={taskPrompt}
                          onChange={(event) => setTaskPrompt(event.target.value)}
                          placeholder={gt`Task prompt...`}
                        />
                        <Button size="sm" onClick={() => void handleAddTask()}>
                          <PlusIcon />
                          <T>Add &amp; Dispatch</T>
                        </Button>
                      </div>

                      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
                        <h4 className="text-xs font-semibold">
                          <T>
                            Cross-Harness Handoffs (<Var>{detail.handoffs.length}</Var>)
                          </T>
                        </h4>
                        {detail.handoffs.length === 0 ? (
                          <span className="text-xs text-muted-foreground">
                            <T>No handoff packages yet.</T>
                          </span>
                        ) : (
                          detail.handoffs.map((h) => (
                            <div key={h.handoffId} className="rounded-md bg-muted/30 p-2 text-xs">
                              <div className="font-medium">
                                <T>
                                  <Var>{h.fromProviderInstanceId}</Var> →{" "}
                                  <Var>{h.toProviderInstanceId}</Var> (<Var>{h.redactionCount}</Var>{" "}
                                  redacted)
                                </T>
                              </div>
                              <p className="mt-1 text-muted-foreground">{h.summary}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : null}

          {activeTab === "workflows" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
                <h3 className="text-sm font-semibold">
                  <T>Graph Workflows (DAG · Conditions · Joins · Bounded Loops)</T>
                </h3>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <Input
                      value={wfName}
                      onChange={(event) => setWfName(event.target.value)}
                      placeholder={gt`Workflow name`}
                    />
                  </div>
                  <Button onClick={() => void handleCreateSampleGraphWorkflow()}>
                    <T>Save Blueprint</T>
                  </Button>
                </div>
                {(graphWorkflowsQuery.data?.workflows ?? []).map((wf) => (
                  <div
                    key={wf.workflowId}
                    className="flex items-center justify-between rounded-lg border border-border p-3 text-xs"
                  >
                    <div>
                      <div className="font-medium">
                        {wf.name} (v{wf.version})
                      </div>
                      <div className="text-muted-foreground">
                        <T>
                          <Var>{wf.nodes.length}</Var> nodes · <Var>{wf.edges.length}</Var> edges ·
                          maxLoop <Var>{wf.maxLoopIterations}</Var>
                        </T>
                      </div>
                    </div>
                    <Button size="xs" onClick={() => void handleRunGraphWorkflow(wf.workflowId)}>
                      <PlayIcon />
                      <T>Run</T>
                    </Button>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
                <h3 className="text-sm font-semibold">
                  <T>Workflow Runs &amp; Deterministic Replay</T>
                </h3>
                {(graphRunsQuery.data?.runs ?? []).map((run) => (
                  <div
                    key={run.runId}
                    className="flex flex-col gap-2 rounded-lg border border-border p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{run.runId}</span>
                      <Badge variant={statusBadgeVariant(run.status)} size="sm">
                        {statusLabel(run.status)}
                      </Badge>
                    </div>
                    <div className="text-muted-foreground">
                      <T>
                        Steps:{" "}
                        <Var>
                          {run.nodeExecutions.map((e) => `${e.nodeId}(${e.status})`).join(" → ")}
                        </Var>
                      </T>
                    </div>
                    <div className="flex gap-2">
                      {run.status === "waiting_approval" && environmentId !== null ? (
                        <Button
                          size="xs"
                          onClick={() => {
                            const waiting = run.nodeExecutions.find(
                              (e) => e.status === "waiting_approval",
                            );
                            if (!waiting) return;
                            void approveGraphNode({
                              environmentId,
                              input: { runId: run.runId, nodeId: waiting.nodeId, approved: true },
                            }).then(() => graphRunsQuery.refresh());
                          }}
                        >
                          <T>Approve Gate</T>
                        </Button>
                      ) : null}
                      {environmentId !== null ? (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            void runGraphWorkflow({
                              environmentId,
                              input: { workflowId: run.workflowId, replayOfRunId: run.runId },
                            }).then(() => graphRunsQuery.refresh())
                          }
                        >
                          <T>Replay</T>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {activeTab === "routines" ? (
            <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
              <h3 className="text-sm font-semibold">
                <T>Background Swarm Routines (Deduplicated Triggers)</T>
              </h3>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                <Input
                  value={routineName}
                  onChange={(event) => setRoutineName(event.target.value)}
                  placeholder={gt`Routine name`}
                />
                <Input
                  value={routineGoal}
                  onChange={(event) => setRoutineGoal(event.target.value)}
                  placeholder={gt`Goal template`}
                />
                <Button onClick={() => void handleCreateRoutine()}>
                  <T>Save Routine</T>
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  <T>Trigger Idempotency Key:</T>
                </span>
                <div className="w-64">
                  <Input
                    value={routineTriggerKey}
                    onChange={(event) => setRoutineTriggerKey(event.target.value)}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {(routinesQuery.data?.routines ?? []).map((routine) => (
                  <div
                    key={routine.routineId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-xs"
                  >
                    <div>
                      <div className="font-medium">{routine.name}</div>
                      <div className="text-muted-foreground">
                        <T>
                          <Var>{routine.triggerType}</Var> (
                          <Var>{routine.scheduleExpr ?? "manual"}</Var>) · last key:{" "}
                          <Var>{routine.lastTriggerKey ?? "none"}</Var>
                        </T>
                      </div>
                    </div>
                    <Button size="xs" onClick={() => void handleTriggerRoutine(routine.routineId)}>
                      <PlayIcon />
                      <T>Trigger</T>
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {activeTab === "remote" ? (
            <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
              <h3 className="text-sm font-semibold">
                <T>Multi-Device &amp; Remote Swarm Workers</T>
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col gap-1">
                  <label className="text-2xs font-medium text-muted-foreground">
                    <T>Environment ID</T>
                  </label>
                  <Input
                    value={remoteEnvId}
                    onChange={(event) => setRemoteEnvId(event.target.value)}
                    placeholder="env:mac-studio"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-2xs font-medium text-muted-foreground">
                    <T>Node label</T>
                  </label>
                  <Input
                    value={remoteLabel}
                    onChange={(event) => setRemoteLabel(event.target.value)}
                    placeholder={gt`Node label`}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-2xs font-medium text-muted-foreground">
                    <T>Allowed writable paths</T>
                  </label>
                  <Input
                    value={remotePaths}
                    onChange={(event) => setRemotePaths(event.target.value)}
                    placeholder="src"
                  />
                </div>
                <div className="flex items-end">
                  <Button onClick={() => void handleRegisterRemoteNode()}>
                    <T>Register Node</T>
                  </Button>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {(remoteNodesQuery.data?.nodes ?? []).map((node) => (
                  <div
                    key={node.nodeId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{node.label}</span>
                      <Badge variant={statusBadgeVariant(node.status)} size="sm">
                        {statusLabel(node.status)}
                      </Badge>
                      <span className="text-muted-foreground">
                        <T>
                          Paths: <Var>{node.allowedWritablePaths.join(", ") || gt`read-only`}</Var>
                        </T>
                      </span>
                    </div>
                    {environmentId !== null ? (
                      <div className="flex gap-1.5">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            void setRemoteStatus({
                              environmentId,
                              input: { nodeId: node.nodeId, status: "online" },
                            }).then(() => remoteNodesQuery.refresh())
                          }
                        >
                          <T>Online</T>
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            void setRemoteStatus({
                              environmentId,
                              input: { nodeId: node.nodeId, status: "offline" },
                            }).then(() => remoteNodesQuery.refresh())
                          }
                        >
                          <T>Offline</T>
                        </Button>
                        <Button
                          size="xs"
                          variant="destructive-outline"
                          onClick={() =>
                            void setRemoteStatus({
                              environmentId,
                              input: { nodeId: node.nodeId, status: "revoked" },
                            }).then(() => remoteNodesQuery.refresh())
                          }
                        >
                          <T>Revoke</T>
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {activeTab === "evals" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
                <h3 className="text-sm font-semibold">
                  <T>
                    Benchmark Runs (<Var>{evalRunsQuery.data?.runs.length ?? 0}</Var>) · Datasets (
                    <Var>{evalDatasetsQuery.data?.datasets.length ?? 0}</Var>)
                  </T>
                </h3>
                {(evalRunsQuery.data?.runs ?? []).map((run) => (
                  <div key={run.evalRunId} className="rounded-lg border border-border p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">
                        {run.configLabel} ({run.mode})
                      </span>
                      <Badge variant="info" size="sm">
                        <T>
                          Pass <Var>{(run.metrics.passRate * 100).toFixed(0)}</Var>%
                        </T>
                      </Badge>
                    </div>
                    <div className="mt-1 text-muted-foreground">
                      <T>
                        n=<Var>{run.metrics.sampleCount}</Var> · firstPass=
                        <Var>{(run.metrics.firstPassRate * 100).toFixed(0)}</Var>% · median=
                        <Var>{run.metrics.medianDurationMs}</Var>ms · p95=
                        <Var>{run.metrics.p95DurationMs}</Var>ms · violations=
                        <Var>{run.metrics.permissionViolations}</Var>
                      </T>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
                <h3 className="text-sm font-semibold">
                  <T>Governed Candidate Proposals (Review &amp; Rollback)</T>
                </h3>
                {(proposalsQuery.data?.proposals ?? []).map((proposal) => (
                  <div
                    key={proposal.proposalId}
                    className="flex flex-col gap-2 rounded-lg border border-border p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium">
                        [{proposal.targetType} v{proposal.version}] {proposal.title}
                      </span>
                      <Badge variant={statusBadgeVariant(proposal.status)} size="sm">
                        {statusLabel(proposal.status)}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">{proposal.diffSummary}</p>
                    <div className="flex gap-1.5">
                      {proposal.status === "evaluated" ? (
                        <Button
                          size="xs"
                          onClick={() =>
                            void handleProposalAction(proposal.proposalId, "approve_and_activate")
                          }
                        >
                          <T>Approve &amp; Activate</T>
                        </Button>
                      ) : null}
                      {proposal.status === "active" ? (
                        <Button
                          size="xs"
                          variant="destructive-outline"
                          onClick={() => void handleProposalAction(proposal.proposalId, "rollback")}
                        >
                          <T>Rollback</T>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </SidebarInset>
  );
}
