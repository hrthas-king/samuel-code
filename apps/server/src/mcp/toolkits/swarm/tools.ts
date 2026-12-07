import {
  BotId,
  BotRole,
  BotStatus,
  OrchestratorMcpFailure,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  SwarmApprovalId,
  SwarmRestrictedAction,
  SwarmReviewerVerdict,
  SwarmRunId,
  SwarmTaskId,
  SwarmTaskKind,
  ThreadId,
  TrimmedNonEmptyString,
} from "@samuel/contracts";
import { Tool, Toolkit } from "effect/ai";
import * as Schema from "effect/Schema";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as BotService from "../../../swarm/BotService.ts";
import * as BotContext from "../../../swarm/BotContextService.ts";
import * as SwarmService from "../../../swarm/SwarmService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

export const SWARM_READ_ACTIONS = ["list", "status", "bot_list", "bot_context"] as const;

const SwarmTool = Tool.make("samuel_swarm", {
  description:
    "Manage Samuel Bots and cross-Harness Swarm runs. Actions: list, status, create, add_task, dispatch, review, cancel, request_approval, decide_approval, handoff, bot_list, bot_context, bot_upsert, bot_status.",
  parameters: Schema.Struct({
    action: Schema.Literals([
      ...SWARM_READ_ACTIONS,
      "create",
      "add_task",
      "dispatch",
      "review",
      "cancel",
      "request_approval",
      "decide_approval",
      "handoff",
      "bot_upsert",
      "bot_status",
    ]),
    projectId: Schema.optional(ProjectId),
    swarmRunId: Schema.optional(SwarmRunId),
    taskId: Schema.optional(SwarmTaskId),
    parentTaskId: Schema.optional(SwarmTaskId),
    parentThreadId: Schema.optional(ThreadId),
    title: Schema.optional(TrimmedNonEmptyString),
    goal: Schema.optional(TrimmedNonEmptyString),
    prompt: Schema.optional(Schema.String),
    kind: Schema.optional(SwarmTaskKind),
    dependencies: Schema.optional(Schema.Array(SwarmTaskId)),
    botId: Schema.optional(BotId),
    botIds: Schema.optional(Schema.Array(BotId)),
    coordinatorBotId: Schema.optional(BotId),
    reviewerBotId: Schema.optional(BotId),
    botName: Schema.optional(TrimmedNonEmptyString),
    botRole: Schema.optional(BotRole),
    botStatus: Schema.optional(BotStatus),
    instructions: Schema.optional(Schema.String),
    providerInstanceId: Schema.optional(ProviderInstanceId),
    driverKind: Schema.optional(ProviderDriverKind),
    model: Schema.optional(TrimmedNonEmptyString),
    isolation: Schema.optional(Schema.Literals(["shared", "worktree"])),
    writablePaths: Schema.optional(Schema.Array(Schema.String)),
    frozenTestPaths: Schema.optional(Schema.Array(Schema.String)),
    testCommand: Schema.optional(Schema.String),
    acceptanceCriteria: Schema.optional(Schema.String),
    dynamicReason: Schema.optional(Schema.String),
    triggerEvidence: Schema.optional(Schema.String),
    clientRequestId: Schema.optional(TrimmedNonEmptyString),
    dispatchImmediately: Schema.optional(Schema.Boolean),
    autoStart: Schema.optional(Schema.Boolean),
    reason: Schema.optional(Schema.String),
    restrictedAction: Schema.optional(SwarmRestrictedAction),
    target: Schema.optional(TrimmedNonEmptyString),
    approvalId: Schema.optional(SwarmApprovalId),
    decision: Schema.optional(Schema.Literals(["approved", "rejected"])),
    explicitVerdict: Schema.optional(SwarmReviewerVerdict),
    explicitNotes: Schema.optional(Schema.String),
    toProviderInstanceId: Schema.optional(ProviderInstanceId),
    toBotId: Schema.optional(BotId),
    summary: Schema.optional(Schema.String),
  }),
  success: Schema.Unknown,
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    BotService.BotService,
    BotContext.BotContextService,
    SwarmService.SwarmService,
  ],
})
  .annotate(Tool.Title, "Bot and Swarm orchestration")
  .annotate(Tool.Destructive, true);

export const SwarmToolkit = Toolkit.make(SwarmTool);
