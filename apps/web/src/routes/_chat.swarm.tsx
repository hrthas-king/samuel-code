import { ProjectId, SwarmRunId, ThreadId } from "@samuel/contracts";
import { createFileRoute } from "@tanstack/react-router";

import { SwarmPage, type SwarmSearch } from "../components/swarm/SwarmPage";

const asString = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;

export const Route = createFileRoute("/_chat/swarm")({
  validateSearch: (raw: Record<string, unknown>): SwarmSearch => {
    const projectId = asString(raw.projectId);
    const threadId = asString(raw.threadId);
    const runId = asString(raw.runId);
    return {
      projectId: projectId ? ProjectId.make(projectId) : undefined,
      threadId: threadId ? ThreadId.make(threadId) : undefined,
      runId: runId ? SwarmRunId.make(runId) : undefined,
      tab:
        raw.tab === "workflows" ||
        raw.tab === "routines" ||
        raw.tab === "remote" ||
        raw.tab === "evals"
          ? raw.tab
          : "runs",
    };
  },
  component: SwarmPage,
});
