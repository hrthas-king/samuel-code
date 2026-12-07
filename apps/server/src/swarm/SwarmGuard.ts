// @effect-diagnostics-next-line nodeBuiltinImport:off -- Pure synchronous crypto/fs/path guards for path boundary and digest verification.
import * as NodeCrypto from "node:crypto";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Synchronous filesystem checks for symlink and frozen-test verification.
import * as NodeFS from "node:fs";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Pure path normalization for workspace allowlists.
import * as NodePath from "node:path";

import {
  type BotId,
  type BotMemoryEntry,
  type OrchestrationV2ProviderFailure,
  type OrchestrationV2ProviderRetry,
  type SwarmApprovalRequest,
  type SwarmLimits,
  type SwarmPermissions,
  SwarmRequestError,
  type SwarmRestrictedAction,
  type SwarmTaskId,
  type SwarmTaskNode,
} from "@samuel/contracts";

export const TERMINAL_TASK_STATUSES = new Set([
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "HUMAN_REVIEW",
  "RECOVERY_REQUIRED",
]);

export const ACTIVE_TASK_STATUSES = new Set(["RUNNING", "REVIEWING", "CANCELLING"]);

export function sha256Text(input: string): string {
  return NodeCrypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function sha256Buffer(input: Uint8Array): string {
  return NodeCrypto.createHash("sha256").update(input).digest("hex");
}

/** Deterministic semantic fingerprint to prevent duplicate side-effecting tasks. */
export function computeTaskFingerprint(input: {
  readonly kind: string;
  readonly title: string;
  readonly prompt: string;
  readonly providerInstanceId: string;
  readonly writablePaths: ReadonlyArray<string>;
  readonly parentTaskId: string | null;
}): string {
  const normalized = JSON.stringify({
    kind: input.kind,
    title: input.title.trim().toLowerCase().replace(/\s+/g, " "),
    prompt: input.prompt.trim().toLowerCase().replace(/\s+/g, " "),
    providerInstanceId: input.providerInstanceId,
    writablePaths: [...input.writablePaths].map((p) => normalizeRelativePath(p)).toSorted(),
    parentTaskId: input.parentTaskId,
  });
  return sha256Text(normalized);
}

/** Detects whether adding `newTaskId -> dependencies` creates a cycle in the task graph. */
export function wouldCreateCycle(
  existingTasks: ReadonlyArray<Pick<SwarmTaskNode, "taskId" | "dependencies">>,
  newTaskId: SwarmTaskId,
  newDependencies: ReadonlyArray<SwarmTaskId>,
): boolean {
  if (newDependencies.includes(newTaskId)) return true;
  const adjacency = new Map<string, ReadonlyArray<string>>();
  for (const task of existingTasks) {
    adjacency.set(task.taskId, task.dependencies);
  }
  adjacency.set(newTaskId, newDependencies);

  const visited = new Set<string>();
  const stack = new Set<string>();

  const dfs = (node: string): boolean => {
    if (stack.has(node)) return true;
    if (visited.has(node)) return false;
    visited.add(node);
    stack.add(node);
    for (const dep of adjacency.get(node) ?? []) {
      if (dfs(dep)) return true;
    }
    stack.delete(node);
    return false;
  };

  for (const node of adjacency.keys()) {
    if (dfs(node)) return true;
  }
  return false;
}

/**
 * Counts worker slots currently occupied.
 * A parent task that is waiting on active children releases its worker slot (T06).
 */
export function countOccupiedWorkerSlots(tasks: ReadonlyArray<SwarmTaskNode>): number {
  const activeChildParentIds = new Set<string>();
  for (const task of tasks) {
    if (
      task.parentTaskId !== null &&
      (task.status === "RUNNING" || task.status === "READY" || task.status === "PENDING")
    ) {
      activeChildParentIds.add(task.parentTaskId);
    }
  }
  let occupied = 0;
  for (const task of tasks) {
    if (task.status !== "RUNNING") continue;
    if (activeChildParentIds.has(task.taskId)) continue;
    occupied += 1;
  }
  return occupied;
}

/** Returns tasks whose dependencies are all COMPLETED and that are READY/PENDING/RETRYING. */
export function selectDispatchableTasks(
  tasks: ReadonlyArray<SwarmTaskNode>,
  limits: SwarmLimits,
  canDispatch: (task: SwarmTaskNode) => boolean = () => true,
): ReadonlyArray<SwarmTaskNode> {
  const completedIds = new Set(
    tasks.filter((task) => task.status === "COMPLETED").map((task) => task.taskId),
  );
  const occupied = countOccupiedWorkerSlots(tasks);
  const availableSlots = Math.max(0, limits.maxConcurrentWorkers - occupied);
  if (availableSlots === 0) return [];

  const ready = tasks.filter(
    (task) =>
      (task.status === "PENDING" || task.status === "READY" || task.status === "RETRYING") &&
      task.dependencies.every((depId) => completedIds.has(depId)) &&
      canDispatch(task),
  );
  return ready.slice(0, availableSlots);
}

export function providerRateLimitDelayMs(
  failure: OrchestrationV2ProviderFailure,
  retry: OrchestrationV2ProviderRetry | undefined,
  nowMs: number,
  retryCount: number,
): number | null {
  if (failure.class !== "usage_limit" && failure.code !== "429") return null;
  const reportedAt = failure.resetAt == null ? nowMs : Date.parse(failure.resetAt);
  const exponentialDelay = 2_000 * 2 ** Math.min(retryCount, 5);
  return Math.max(
    exponentialDelay,
    Number.isFinite(reportedAt) ? reportedAt - nowMs : 0,
    retry?.retryDelayMs ?? 0,
  );
}

function normalizeRelativePath(rawPath: string): string {
  const cleaned = rawPath.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
  return cleaned;
}

function isPathInsideBase(baseRealPath: string, candidateRealPath: string): boolean {
  const rel = NodePath.relative(baseRealPath, candidateRealPath);
  return rel === "" || (!rel.startsWith("..") && !NodePath.isAbsolute(rel));
}

function resolveCanonicalPath(targetPath: string): string {
  const abs = NodePath.resolve(targetPath);
  let current = abs;
  const tail: Array<string> = [];
  while (true) {
    try {
      const real = NodeFS.realpathSync(current);
      return tail.length === 0 ? real : NodePath.join(real, ...tail.toReversed());
    } catch {
      const parent = NodePath.dirname(current);
      if (parent === current) {
        return abs;
      }
      tail.push(NodePath.basename(current));
      current = parent;
    }
  }
}

function matchesAllowedEntry(
  workspaceReal: string,
  candidateReal: string,
  allowedPattern: string,
): boolean {
  const normalized = normalizeRelativePath(allowedPattern);
  if (normalized === "" || normalized === ".")
    return isPathInsideBase(workspaceReal, candidateReal);
  const allowedAbs = resolveCanonicalPath(NodePath.resolve(workspaceReal, normalized));
  if (!isPathInsideBase(workspaceReal, allowedAbs)) return false;
  return isPathInsideBase(allowedAbs, candidateReal);
}

/**
 * Enforces read-only default, workspace containment, symlink escape detection,
 * writable path allowlist, and frozen test protection (T13).
 */
export function assertWritablePathInWorkspace(input: {
  readonly workspaceRoot: string;
  readonly targetPath: string;
  readonly writablePaths: ReadonlyArray<string>;
  readonly frozenTestPaths: ReadonlyArray<string>;
}): { readonly resolvedPath: string; readonly relativePath: string } {
  if (input.writablePaths.length === 0) {
    throw new SwarmRequestError({
      code: "path_boundary_violation",
      message: `Write to '${input.targetPath}' rejected: task is read-only (no writable paths granted).`,
    });
  }

  const workspaceReal = resolveCanonicalPath(input.workspaceRoot);
  const candidateAbs = NodePath.isAbsolute(input.targetPath)
    ? input.targetPath
    : NodePath.resolve(workspaceReal, input.targetPath);
  const candidateReal = resolveCanonicalPath(candidateAbs);

  if (!isPathInsideBase(workspaceReal, candidateReal)) {
    throw new SwarmRequestError({
      code: "path_boundary_violation",
      message: `Write to '${input.targetPath}' rejected: resolved path '${candidateReal}' escapes workspace root '${workspaceReal}'.`,
    });
  }

  for (const frozen of input.frozenTestPaths) {
    if (matchesAllowedEntry(workspaceReal, candidateReal, frozen)) {
      throw new SwarmRequestError({
        code: "frozen_test_tampered",
        message: `Write to '${input.targetPath}' rejected: path is protected as a frozen test file ('${frozen}').`,
      });
    }
  }

  const allowed = input.writablePaths.some((entry) =>
    matchesAllowedEntry(workspaceReal, candidateReal, entry),
  );
  if (!allowed) {
    throw new SwarmRequestError({
      code: "path_boundary_violation",
      message: `Write to '${input.targetPath}' rejected: outside allowed writable paths [${input.writablePaths.join(", ")}].`,
    });
  }

  return {
    resolvedPath: candidateReal,
    relativePath: normalizeRelativePath(NodePath.relative(workspaceReal, candidateReal)),
  };
}

/** Intersects child writable paths against parent/run writable paths so children can never escalate. */
export function intersectWritablePaths(
  allowedParentPaths: ReadonlyArray<string>,
  requestedChildPaths: ReadonlyArray<string>,
): ReadonlyArray<string> {
  if (requestedChildPaths.length === 0) return [];
  if (allowedParentPaths.length === 0) {
    throw new SwarmRequestError({
      code: "permission_denied",
      message: "Cannot grant writable paths because the Swarm run is read-only.",
    });
  }
  const normalizedParent = allowedParentPaths.map(normalizeRelativePath);
  const result: Array<string> = [];
  for (const rawChild of requestedChildPaths) {
    const child = normalizeRelativePath(rawChild);
    if (child.startsWith("..") || NodePath.isAbsolute(rawChild)) {
      throw new SwarmRequestError({
        code: "path_boundary_violation",
        message: `Writable path '${rawChild}' escapes the workspace boundary.`,
      });
    }
    const covered = normalizedParent.some(
      (parent) =>
        parent === "" || parent === "." || child === parent || child.startsWith(`${parent}/`),
    );
    if (!covered) {
      throw new SwarmRequestError({
        code: "permission_denied",
        message: `Requested writable path '${rawChild}' is outside granted Swarm scope [${normalizedParent.join(", ")}].`,
      });
    }
    result.push(child);
  }
  return result;
}

/** Computes SHA-256 digests for frozen test files in a workspace checkout. */
export function computeFrozenTestHashes(
  workspaceRoot: string,
  frozenTestPaths: ReadonlyArray<string>,
): Record<string, string> {
  const workspaceReal = resolveCanonicalPath(workspaceRoot);
  const hashes: Record<string, string> = {};
  for (const rawPath of frozenTestPaths) {
    const normalized = normalizeRelativePath(rawPath);
    const full = resolveCanonicalPath(NodePath.resolve(workspaceReal, normalized));
    if (!isPathInsideBase(workspaceReal, full)) {
      throw new SwarmRequestError({
        code: "path_boundary_violation",
        message: `Frozen test path '${rawPath}' escapes workspace root.`,
      });
    }
    if (!NodeFS.existsSync(full)) {
      throw new SwarmRequestError({
        code: "invalid_request",
        message: `Frozen test file '${rawPath}' does not exist in workspace.`,
      });
    }
    hashes[normalized] = sha256Buffer(NodeFS.readFileSync(full));
  }
  return hashes;
}

/** Verifies every frozen test file still matches its recorded baseline SHA-256 hash. */
export function verifyFrozenTestHashes(
  workspaceRoot: string,
  expectedHashes: Readonly<Record<string, string>>,
): { readonly valid: boolean; readonly mismatches: ReadonlyArray<string> } {
  const workspaceReal = resolveCanonicalPath(workspaceRoot);
  const mismatches: Array<string> = [];
  for (const [relPath, expected] of Object.entries(expectedHashes)) {
    const full = resolveCanonicalPath(NodePath.resolve(workspaceReal, relPath));
    if (!isPathInsideBase(workspaceReal, full) || !NodeFS.existsSync(full)) {
      mismatches.push(`${relPath}: missing or escaped workspace`);
      continue;
    }
    const actual = sha256Buffer(NodeFS.readFileSync(full));
    if (actual !== expected) {
      mismatches.push(`${relPath}: expected ${expected.slice(0, 12)}, got ${actual.slice(0, 12)}`);
    }
  }
  return { valid: mismatches.length === 0, mismatches };
}

/** Checks whether a restricted external action is explicitly granted or approved (T14). */
export function assertRestrictedActionAllowed(input: {
  readonly action: SwarmRestrictedAction;
  readonly target: string;
  readonly permissions: SwarmPermissions;
  readonly approvals: ReadonlyArray<SwarmApprovalRequest>;
  readonly nowIso: string;
}): void {
  if (input.permissions.allowedRestrictedActions.includes(input.action)) {
    return;
  }
  const nowMs = Date.parse(input.nowIso);
  const matchingApproval = input.approvals.find(
    (approval) =>
      approval.status === "approved" &&
      approval.action === input.action &&
      (approval.target === input.target || approval.scopeGranted === "*") &&
      (approval.expiresAt === null || Date.parse(approval.expiresAt) > nowMs),
  );
  if (matchingApproval !== undefined) {
    return;
  }
  throw new SwarmRequestError({
    code: "approval_required",
    message: `Restricted action '${input.action}' on '${input.target}' requires explicit user approval.`,
  });
}

const SECRET_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9_-]{8,}\b/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{12,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9_]{12,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\b(?:FAKE_SECRET|SAMUEL_SECRET|TEST_SECRET|SECRET_TOKEN)_[A-Za-z0-9_-]+\b/g,
  /(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi,
  /((?:api[_-]?key|secret|password|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?)[^\s"',;]{6,}/gi,
];

/** Redacts credential-like strings from logs, exports, cross-bot messages, and handoffs (T15/T20). */
export function redactSecrets(input: string): {
  readonly text: string;
  readonly redactionCount: number;
} {
  let text = input;
  let redactionCount = 0;
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    text = text.replace(pattern, (...args) => {
      redactionCount += 1;
      // Preserve prefix capture group for Bearer / key= patterns while masking the secret value.
      const prefix = typeof args[1] === "string" && args.length > 3 ? args[1] : "";
      return `${prefix}[REDACTED]`;
    });
  }
  return { text, redactionCount };
}

/** Enforces memory visibility rules across bots and projects (PR-11 / T15). */
export function canBotReadMemory(
  memory: Pick<BotMemoryEntry, "scope" | "ownerBotId" | "projectId">,
  requester: {
    readonly requesterBotId?: BotId | undefined;
    readonly projectId?: string | undefined;
  },
): boolean {
  switch (memory.scope) {
    case "user_global":
      return true;
    case "project_shared":
      return (
        memory.projectId === null ||
        requester.projectId === undefined ||
        memory.projectId === requester.projectId
      );
    case "bot_private":
      return (
        requester.requesterBotId !== undefined &&
        memory.ownerBotId !== null &&
        memory.ownerBotId === requester.requesterBotId
      );
  }
}

/** Evaluates simple safe boolean/comparison expressions for Graph Workflow condition nodes (v0.4.0). */
export function evaluateWorkflowCondition(
  expr: string | undefined,
  context: Record<string, unknown>,
): boolean {
  if (expr === undefined || expr.trim() === "") return true;
  const trimmed = expr.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;

  const match = /^([a-zA-Z0-9_.]+)\s*(==|!=|>=|<=|>|<)\s*(.+)$/.exec(trimmed);
  if (!match) {
    return Boolean(lookupContextPath(context, trimmed));
  }
  const [, leftKey, op, rawRight] = match;
  const leftVal = lookupContextPath(context, leftKey!);
  const rightVal = parseLiteral(rawRight!.trim());
  switch (op) {
    case "==":
      return leftVal === rightVal;
    case "!=":
      return leftVal !== rightVal;
    case ">":
      return typeof leftVal === "number" && typeof rightVal === "number" && leftVal > rightVal;
    case ">=":
      return typeof leftVal === "number" && typeof rightVal === "number" && leftVal >= rightVal;
    case "<":
      return typeof leftVal === "number" && typeof rightVal === "number" && leftVal < rightVal;
    case "<=":
      return typeof leftVal === "number" && typeof rightVal === "number" && leftVal <= rightVal;
    default:
      return false;
  }
}

function lookupContextPath(context: Record<string, unknown>, path: string): unknown {
  let current: unknown = context;
  for (const part of path.split(".")) {
    if (current === null || typeof current !== "object" || !(part in current)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function parseLiteral(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1);
  }
  const asNum = Number(raw);
  return Number.isNaN(asNum) ? raw : asNum;
}
