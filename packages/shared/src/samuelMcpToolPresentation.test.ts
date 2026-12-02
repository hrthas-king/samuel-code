import { describe, expect, it } from "vite-plus/test";

import {
  SAMUEL_MCP_TOOL_NAMES,
  resolveSamuelMcpSummaryAction,
  resolveSamuelMcpToolDefinition,
  resolveSamuelMcpToolPresentation,
} from "./samuelMcpToolPresentation.ts";

describe("resolveSamuelMcpToolPresentation", () => {
  it("recognizes every T3 tool across provider prefixes and completion suffixes", () => {
    for (const tool of SAMUEL_MCP_TOOL_NAMES) {
      const presentation = resolveSamuelMcpToolPresentation(tool);
      for (const prefix of [
        "mcp__samuel__",
        "samuel.",
        "samuel-direct.",
        "mcp__samuel_direct__",
        "samuel/",
        "samuel:",
        "mcp_samuel_",
        "Samuel ",
        "samuel · ",
      ]) {
        expect(resolveSamuelMcpToolPresentation(`${prefix}${tool} completed`), tool).toEqual(
          presentation,
        );
      }
      expect(resolveSamuelMcpToolPresentation(`mcp__another-server__${tool}`), tool).toBeNull();
    }
  });

  it("matches OpenCode 2's per-thread server names, whose thread ids hold underscores", () => {
    expect(
      resolveSamuelMcpToolPresentation("samuel-thread_opencode2-adapter_delegate_task")
        ?.displayName,
    ).toBe("Delegate a child task");
    expect(
      resolveSamuelMcpToolPresentation("samuel-thread_opencode2-adapter_not_a_tool"),
    ).toBeNull();
  });
});

describe("resolveSamuelMcpToolDefinition", () => {
  it("labels an action tool call as the action it ran", () => {
    expect(
      resolveSamuelMcpToolDefinition("mcp__samuel__preview_act", { action: "type" })?.labels,
    ).toEqual(resolveSamuelMcpToolDefinition("preview_type")?.labels);
    expect(
      resolveSamuelMcpToolDefinition("samuel_thread_transfer", { action: "fork" })?.displayName,
    ).toBe(resolveSamuelMcpToolDefinition("samuel_thread_fork")?.displayName);
    expect(resolveSamuelMcpToolDefinition("preview_act", { action: "unknown" })?.labels[2]).toBe(
      "Used",
    );
  });
});

describe("resolveSamuelMcpSummaryAction", () => {
  it("summarizes an action tool by the action each call ran", () => {
    expect(resolveSamuelMcpSummaryAction("mcp__samuel__samuel_queue", { action: "list" })).toBe(
      "queue-list",
    );
    expect(resolveSamuelMcpSummaryAction("samuel_queue", { action: "edit" })).toBe("queue-edit");
    expect(resolveSamuelMcpSummaryAction("samuel_thread_transfer", { action: "status" })).toBe(
      "thread-transfers",
    );
    expect(resolveSamuelMcpSummaryAction("samuel_thread_configure", {})).toBe(
      "thread-configuration",
    );
    expect(resolveSamuelMcpSummaryAction("schedule_task", { scheduledTaskId: "task-1" })).toBe(
      "schedule-update",
    );
    expect(resolveSamuelMcpSummaryAction("delegate_task", { task: "x" })).toBe("delegate");
  });
});
