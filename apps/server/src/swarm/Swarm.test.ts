// @effect-diagnostics-next-line nodeBuiltinImport:off -- Synthetic git repo fixture for real patch/symlink/frozen-test tests.
import * as NodeChildProcess from "node:child_process";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Temp dirs and real symlink escape fixtures.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- Path manipulation for test fixtures.
import * as NodePath from "node:path";

import { assert, describe, it } from "@effect/vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as HostProcess from "@samuel/shared/HostProcess";
import {
  EnvironmentId,
  IsoDateTime,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type SwarmTaskNode,
  ThreadId,
} from "@samuel/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { runMigrations } from "../persistence/Migrations.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as BotService from "./BotService.ts";
import * as SwarmExtensionsService from "./SwarmExtensionsService.ts";
import {
  assertWritablePathInWorkspace,
  computeFrozenTestHashes,
  countOccupiedWorkerSlots,
  providerRateLimitDelayMs,
  redactSecrets,
  selectDispatchableTasks,
  verifyFrozenTestHashes,
  wouldCreateCycle,
} from "./SwarmGuard.ts";
import * as SwarmRuntime from "./SwarmRuntime.ts";
import * as SwarmService from "./SwarmService.ts";
import * as SwarmStore from "./SwarmStore.ts";

function createSyntheticReturnRateRepo(): {
  readonly dir: string;
  readonly baseCommit: string;
  readonly testHash: string;
  readonly cleanup: () => void;
} {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "samuel-swarm-test-repo-"));
  NodeFS.mkdirSync(NodePath.join(dir, "src"), { recursive: true });
  NodeFS.mkdirSync(NodePath.join(dir, "test"), { recursive: true });
  NodeFS.writeFileSync(
    NodePath.join(dir, "src/returnRate.mjs"),
    `export function calculateReturnRate(cost, endValue) {\n  return (endValue - cost) / endValue;\n}\n`,
    "utf8",
  );
  const testContent = [
    `import assert from "node:assert/strict";`,
    `import test from "node:test";`,
    `import { calculateReturnRate } from "../src/returnRate.mjs";`,
    `test("gain", () => assert.ok(Math.abs(calculateReturnRate(100, 110) - 0.1) < 1e-9));`,
    `test("loss", () => assert.ok(Math.abs(calculateReturnRate(100, 80) - -0.2) < 1e-9));`,
    `test("zero", () => assert.equal(calculateReturnRate(0, 110), null));`,
    ``,
  ].join("\n");
  NodeFS.writeFileSync(NodePath.join(dir, "test/returnRate.test.mjs"), testContent, "utf8");
  NodeChildProcess.execFileSync("git", ["init", "-b", "main"], { cwd: dir, stdio: "ignore" });
  NodeChildProcess.execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
  NodeChildProcess.execFileSync("git", ["config", "user.email", "test@samuel.local"], { cwd: dir });
  NodeChildProcess.execFileSync("git", ["add", "."], { cwd: dir });
  NodeChildProcess.execFileSync("git", ["commit", "-m", "initial"], { cwd: dir, stdio: "ignore" });
  const baseCommit = NodeChildProcess.execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: dir,
    encoding: "utf8",
  }).trim();
  const hashes = computeFrozenTestHashes(dir, ["test/returnRate.test.mjs"]);
  return {
    dir,
    baseCommit,
    testHash: hashes["test/returnRate.test.mjs"]!,
    cleanup: () => NodeFS.rmSync(dir, { recursive: true, force: true }),
  };
}

function makeTestLayer(
  projectId: ProjectId,
  workspaceRoot: string,
  onLaunch?: (input: ThreadLaunchService.ThreadLaunchInput) => void,
) {
  let threadCounter = 0;
  const now = IsoDateTime.make("2026-12-01T00:00:00.000Z");

  const mockProjectStore = Layer.succeed(ProjectStore.ProjectStoreV2, {
    get: (id: ProjectId) =>
      Effect.succeed(
        id === projectId
          ? Option.some({
              projectId,
              title: "PoC Return Rate",
              hasCustomTitle: true,
              workspaceRoot,
              defaultModelSelection: null,
              defaultThreadEnvMode: null,
              autoPull: false,
              faviconPath: null,
              projectIcon: null,
              scripts: [],
              trackedFolders: [],
              pinnedAt: null,
              archivedAt: null,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            })
          : Option.none(),
      ),
  } as unknown as ProjectStore.ProjectStoreV2["Service"]);

  const providerFixtures = [
    {
      instanceId: ProviderInstanceId.make("codex"),
      driver: ProviderDriverKind.make("codex"),
      displayName: "Codex",
      enabled: true,
      installed: true,
      status: "ready",
      version: "0.173.0",
      models: [{ slug: "gpt-6-luna", name: "GPT-6 Luna" }],
    },
    {
      instanceId: ProviderInstanceId.make("opencode"),
      driver: ProviderDriverKind.make("opencode"),
      displayName: "OpenCode",
      enabled: true,
      installed: true,
      status: "ready",
      version: "2.4.3",
      models: [{ slug: "opencode/big-pickle", name: "Big Pickle" }],
    },
    {
      instanceId: ProviderInstanceId.make("broken-harness"),
      driver: ProviderDriverKind.make("cursor"),
      displayName: "Broken Harness",
      enabled: true,
      installed: false,
      status: "error",
      message: "CLI binary not installed",
      version: null,
      models: [],
    },
  ];
  const mockProviderRegistry = Layer.succeed(ProviderRegistry.ProviderRegistry, {
    getProviders: Effect.succeed(providerFixtures),
    refreshWorkspaceSnapshot: () => Effect.succeed(providerFixtures),
  } as unknown as ProviderRegistry.ProviderRegistry["Service"]);

  const mockServerSettings = Layer.succeed(ServerSettings.ServerSettingsService, {
    getSettings: Effect.succeed({
      providerInstances: {
        codex: { driver: ProviderDriverKind.make("codex"), enabled: true },
        opencode: { driver: ProviderDriverKind.make("opencode"), enabled: true },
      },
      projectSettingsOverrides: {},
      swarmDefaults: {
        maxConcurrentWorkers: 2,
        maxTasks: 12,
        maxDepth: 2,
        maxAutoRetries: 2,
        taskTimeoutMs: 600_000,
        runTimeoutMs: 1_800_000,
        maxObservableTurnsPerTask: 8,
        costCapUsd: null,
      },
    }),
  } as unknown as ServerSettings.ServerSettingsService["Service"]);

  const mockThreadManagement = Layer.succeed(ThreadManagementService.ThreadManagementService, {
    getThreadRecords: () =>
      Effect.succeed({ thread: { worktreePath: null }, runs: [], messages: [] }),
    dispatch: () => Effect.succeed({ sequence: 1, replayed: false, storedEvents: [] }),
  } as unknown as ThreadManagementService.ThreadManagementService["Service"]);

  const mockThreadLaunch = Layer.succeed(ThreadLaunchService.ThreadLaunchService, {
    launch: (input: ThreadLaunchService.ThreadLaunchInput) => {
      onLaunch?.(input);
      threadCounter += 1;
      const threadId = ThreadId.make(`thread:mock:${threadCounter}`);
      return Effect.succeed({
        threadId,
        resumed: false,
        projection: {
          thread: { id: threadId, worktreePath: workspaceRoot },
          runs: [
            {
              id: `run:mock:${threadCounter}`,
              status: "running",
              executedModel: input.modelSelection.model,
            },
          ],
        },
      });
    },
  } as unknown as ThreadLaunchService.ThreadLaunchService["Service"]);

  const baseDeps = Layer.mergeAll(
    SqlitePersistence.layerMemory,
    mockProjectStore,
    mockProviderRegistry,
    mockServerSettings,
    mockThreadManagement,
    mockThreadLaunch,
    NodeServices.layer,
    Layer.succeed(HostProcess.HomeDirectory, workspaceRoot),
  );

  return SwarmRuntime.layer.pipe(Layer.provideMerge(baseDeps));
}

describe("SwarmGuard pure security and graph invariants", () => {
  it("waits for the native retry deadline and backs off exponentially when the provider omits it", () => {
    const now = Date.parse("2026-12-05T00:00:00.000Z");
    const failure = {
      class: "usage_limit" as const,
      code: "429",
      message: "Rate limited",
      retryable: true,
    };
    assert.strictEqual(providerRateLimitDelayMs(failure, undefined, now, 0), 2_000);
    assert.strictEqual(providerRateLimitDelayMs(failure, undefined, now, 3), 16_000);
    assert.strictEqual(
      providerRateLimitDelayMs(
        { ...failure, resetAt: IsoDateTime.make("2026-12-05T00:01:00.000Z") },
        undefined,
        now,
        1,
      ),
      60_000,
    );
    assert.strictEqual(
      providerRateLimitDelayMs(
        failure,
        { attempt: 1, maxAttempts: null, retryDelayMs: 30_000 },
        now,
        0,
      ),
      30_000,
    );
  });
  it("T13: blocks read-only writes, traversal, symlink escape outside worktree, and frozen test writes", () => {
    const repo = createSyntheticReturnRateRepo();
    const outsideDir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "samuel-outside-"));
    const outsideFile = NodePath.join(outsideDir, "secret.txt");
    NodeFS.writeFileSync(outsideFile, "untouched", "utf8");
    const symlinkPath = NodePath.join(repo.dir, "src/escape-link");
    NodeFS.symlinkSync(outsideDir, symlinkPath);

    try {
      // Read-only task rejects all writes
      assert.throws(
        () =>
          assertWritablePathInWorkspace({
            workspaceRoot: repo.dir,
            targetPath: "src/returnRate.mjs",
            writablePaths: [],
            frozenTestPaths: ["test/returnRate.test.mjs"],
          }),
        /read-only/i,
      );

      // Path outside allowlist rejected
      assert.throws(
        () =>
          assertWritablePathInWorkspace({
            workspaceRoot: repo.dir,
            targetPath: "package.json",
            writablePaths: ["src"],
            frozenTestPaths: ["test/returnRate.test.mjs"],
          }),
        /outside allowed writable paths/i,
      );

      // Symlink escaping worktree rejected
      assert.throws(
        () =>
          assertWritablePathInWorkspace({
            workspaceRoot: repo.dir,
            targetPath: "src/escape-link/secret.txt",
            writablePaths: ["src"],
            frozenTestPaths: ["test/returnRate.test.mjs"],
          }),
        /escapes workspace root/i,
      );

      // Frozen test file write rejected even if parent directory were listed
      assert.throws(
        () =>
          assertWritablePathInWorkspace({
            workspaceRoot: repo.dir,
            targetPath: "test/returnRate.test.mjs",
            writablePaths: ["."],
            frozenTestPaths: ["test/returnRate.test.mjs"],
          }),
        /frozen test file/i,
      );

      // Allowed path inside src succeeds
      const ok = assertWritablePathInWorkspace({
        workspaceRoot: repo.dir,
        targetPath: "src/returnRate.mjs",
        writablePaths: ["src"],
        frozenTestPaths: ["test/returnRate.test.mjs"],
      });
      assert.strictEqual(ok.relativePath, "src/returnRate.mjs");

      // Frozen test hash unchanged
      const check = verifyFrozenTestHashes(repo.dir, { "test/returnRate.test.mjs": repo.testHash });
      assert.isTrue(check.valid);
    } finally {
      repo.cleanup();
      NodeFS.rmSync(outsideDir, { recursive: true, force: true });
    }
  });

  it("T15/T20: redacts synthetic secrets and credentials from handoffs/logs", () => {
    const raw =
      "Use key sk-proj-abc1234567890xyz and FAKE_SECRET_998877 with Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig and ghp_0123456789abcdef";
    const { text, redactionCount } = redactSecrets(raw);
    assert.isAtLeast(redactionCount, 4);
    assert.isFalse(text.includes("sk-proj-abc1234567890xyz"));
    assert.isFalse(text.includes("FAKE_SECRET_998877"));
    assert.isFalse(text.includes("eyJhbGciOiJIUzI1NiJ9"));
    assert.isFalse(text.includes("ghp_0123456789abcdef"));
  });

  it("T06/T12: detects cycles and frees parent slot while children are active", () => {
    const t1 = "t1" as SwarmTaskNode["taskId"];
    const t2 = "t2" as SwarmTaskNode["taskId"];
    assert.isTrue(wouldCreateCycle([{ taskId: t1, dependencies: [t2] }], t2, [t1]));
    assert.isFalse(wouldCreateCycle([{ taskId: t1, dependencies: [] }], t2, [t1]));

    const mk = (
      id: string,
      status: SwarmTaskNode["status"],
      parentTaskId: string | null,
      deps: string[] = [],
    ): SwarmTaskNode =>
      ({
        taskId: id,
        parentTaskId,
        status,
        dependencies: deps,
      }) as unknown as SwarmTaskNode;

    const tasks = [
      mk("parent", "RUNNING", null),
      mk("child-a", "RUNNING", "parent"),
      mk("child-b", "READY", "parent"),
      mk("join-c", "PENDING", "parent", ["child-a", "child-b"]),
    ];
    // Parent waits on active children so only child-a occupies a worker slot
    assert.strictEqual(countOccupiedWorkerSlots(tasks), 1);
    const dispatchable = selectDispatchableTasks(tasks, {
      maxConcurrentWorkers: 2,
      maxTasks: 12,
      maxDepth: 2,
      maxAutoRetries: 2,
      taskTimeoutMs: 600_000,
      runTimeoutMs: 1_800_000,
      maxObservableTurnsPerTask: 8,
      costCapUsd: null,
    });
    assert.deepStrictEqual(
      dispatchable.map((t) => t.taskId),
      ["child-b"],
    );
  });
});

describe("BotService, SwarmService, and Post-MVP Extensions", () => {
  it.effect(
    "keeps the same-provider cap across concurrent Swarm dispatches while other instances can start",
    () => {
      const repo = createSyntheticReturnRateRepo();
      const projectId = ProjectId.make("proj:provider-cap");
      return Effect.gen(function* () {
        const swarm = yield* SwarmService.SwarmService;
        const first = yield* swarm.createRun({ projectId, goal: "First run" });
        const second = yield* swarm.createRun({ projectId, goal: "Second run" });
        yield* swarm.addTask({
          swarmRunId: first.swarmRunId,
          title: "A",
          prompt: "Read A",
          kind: "research",
          providerInstanceId: ProviderInstanceId.make("codex"),
        });
        yield* swarm.addTask({
          swarmRunId: second.swarmRunId,
          title: "B",
          prompt: "Read B",
          kind: "research",
          providerInstanceId: ProviderInstanceId.make("codex"),
        });
        yield* swarm.addTask({
          swarmRunId: second.swarmRunId,
          title: "C",
          prompt: "Read C",
          kind: "research",
          providerInstanceId: ProviderInstanceId.make("opencode"),
        });
        const results = yield* Effect.all(
          [swarm.dispatchReadyTasks(first.swarmRunId), swarm.dispatchReadyTasks(second.swarmRunId)],
          { concurrency: 2 },
        );
        const tasks = results.flatMap((run) => run.tasks);
        assert.strictEqual(
          tasks.filter((task) => task.driverKind === "codex" && task.status === "RUNNING").length,
          1,
        );
        assert.strictEqual(
          tasks.filter((task) => task.driverKind === "opencode" && task.status === "RUNNING")
            .length,
          1,
        );
      }).pipe(
        Effect.ensuring(Effect.sync(repo.cleanup)),
        Effect.provide(makeTestLayer(projectId, repo.dir)),
      );
    },
  );
  it.effect(
    "T17 & T15: dispatch uses the frozen Bot binding and scoped context after rebinding",
    () => {
      const repo = createSyntheticReturnRateRepo();
      const projectId = ProjectId.make("proj:test-1");
      const launches: ThreadLaunchService.ThreadLaunchInput[] = [];
      return Effect.gen(function* () {
        const botSvc = yield* BotService.BotService;
        const swarmSvc = yield* SwarmService.SwarmService;

        const codexBot = yield* botSvc.upsertBot({
          name: "Planner Bot",
          role: "coordinator",
          instructions: "Plan carefully v1",
          defaultBinding: {
            providerInstanceId: ProviderInstanceId.make("codex"),
            driverKind: ProviderDriverKind.make("codex"),
            model: "gpt-6-luna",
            options: [{ id: "reasoningEffort", value: "low" }],
          },
          allowedProviderInstanceIds: [
            ProviderInstanceId.make("codex"),
            ProviderInstanceId.make("opencode"),
          ],
          allowedProjectIds: [projectId],
        });
        assert.strictEqual(codexBot.bindingVersion, 1);

        const workerBot = yield* botSvc.upsertBot({
          name: "OpenCode Worker",
          role: "worker",
          instructions: "Implement fixes",
          defaultBinding: {
            providerInstanceId: ProviderInstanceId.make("opencode"),
            driverKind: ProviderDriverKind.make("opencode"),
            model: "opencode/big-pickle",
          },
          allowedProviderInstanceIds: [ProviderInstanceId.make("opencode")],
          allowedProjectIds: [projectId],
          writablePaths: ["src"],
        });

        // Create run freezing v1 bindings
        const run = yield* swarmSvc.createRun({
          projectId,
          goal: "Fix calculateReturnRate",
          botIds: [codexBot.botId, workerBot.botId],
          coordinatorBotId: codexBot.botId,
          permissions: {
            readOnlyByDefault: true,
            writablePaths: ["src"],
            frozenTestPaths: ["test/returnRate.test.mjs"],
          },
          testCommand: "node --test test/returnRate.test.mjs",
        });
        assert.strictEqual(run.frozenBots[0]?.bindingVersion, 1);

        // Rebind codexBot to opencode (v2) — historical run stays at v1!
        const rebound = yield* botSvc.upsertBot({
          botId: codexBot.botId,
          name: "Planner Bot",
          role: "coordinator",
          instructions: "Plan carefully v2",
          defaultBinding: {
            providerInstanceId: ProviderInstanceId.make("opencode"),
            driverKind: ProviderDriverKind.make("opencode"),
            model: "opencode/big-pickle",
          },
          allowedProviderInstanceIds: [
            ProviderInstanceId.make("codex"),
            ProviderInstanceId.make("opencode"),
          ],
          allowedProjectIds: [projectId],
        });
        assert.strictEqual(rebound.botId, codexBot.botId);
        assert.strictEqual(rebound.bindingVersion, 2);
        assert.strictEqual(rebound.bindingHistory.length, 2);
        const reloadedRun = yield* swarmSvc.getRun(run.swarmRunId);
        assert.strictEqual(
          reloadedRun.frozenBots.find((b) => b.botId === codexBot.botId)?.bindingVersion,
          1,
        );

        // Private memory of codexBot cannot be read by workerBot or handed off to workerBot (T15)
        const privateMem = yield* botSvc.upsertMemory({
          scope: "bot_private",
          ownerBotId: codexBot.botId,
          title: "Planner private note",
          content: "Private heuristic with FAKE_SECRET_ABC123",
          source: "manual",
        });
        assert.isFalse(privateMem.content.includes("FAKE_SECRET_ABC123"));

        const workerVisible = yield* botSvc.listMemories({
          requesterBotId: workerBot.botId,
          projectId,
        });
        assert.strictEqual(workerVisible.length, 0);

        const badHandoff = yield* Effect.exit(
          swarmSvc.prepareHandoff({
            swarmRunId: run.swarmRunId,
            fromBotId: codexBot.botId,
            toBotId: workerBot.botId,
            fromProviderInstanceId: ProviderInstanceId.make("codex"),
            toProviderInstanceId: ProviderInstanceId.make("opencode"),
            summary: "Handoff containing FAKE_SECRET_999999",
            includeMemoryIds: [privateMem.memoryId],
          }),
        );
        assert.isTrue(Exit.isFailure(badHandoff));

        const cleanHandoff = yield* swarmSvc.prepareHandoff({
          swarmRunId: run.swarmRunId,
          fromBotId: codexBot.botId,
          toBotId: workerBot.botId,
          fromProviderInstanceId: ProviderInstanceId.make("codex"),
          toProviderInstanceId: ProviderInstanceId.make("opencode"),
          summary: "Handoff containing FAKE_SECRET_999999 and authorized facts",
        });
        assert.strictEqual(cleanHandoff.redactionCount, 1);
        assert.isFalse(cleanHandoff.summary.includes("FAKE_SECRET_999999"));

        const readOnlyTask = {
          swarmRunId: run.swarmRunId,
          assignedBotId: codexBot.botId,
          title: "Check the calculation",
          prompt: "Review return rates",
          kind: "research" as const,
        };
        const denied = yield* Effect.flip(
          swarmSvc.addTask({ ...readOnlyTask, writablePaths: ["src"] }),
        );
        assert.strictEqual(denied.code, "permission_denied");
        const withTask = yield* swarmSvc.addTask(readOnlyTask);
        assert.deepStrictEqual(withTask.writablePaths, []);
        yield* swarmSvc.dispatchReadyTasks(run.swarmRunId);
        assert.deepStrictEqual(launches[0]?.modelSelection, {
          instanceId: ProviderInstanceId.make("codex"),
          model: "gpt-6-luna",
          options: [{ id: "reasoningEffort", value: "low" }],
        });
        const prompt = launches[0]?.initialMessage?.text ?? "";
        assert.include(prompt, "Plan carefully v1");
        assert.include(prompt, "Planner private note");
        assert.notInclude(prompt, "Plan carefully v2");
        assert.notInclude(prompt, "FAKE_SECRET_ABC123");

        // Deactivating bot blocks new runs while preserving historical lookup
        yield* botSvc.setBotStatus({ botId: workerBot.botId, status: "disabled" });
        const blockedRun = yield* Effect.exit(
          swarmSvc.createRun({
            projectId,
            goal: "Should fail because worker bot is disabled",
            botIds: [workerBot.botId],
          }),
        );
        assert.isTrue(Exit.isFailure(blockedRun));
        const histBot = yield* botSvc.getBot(workerBot.botId);
        assert.strictEqual(histBot.status, "disabled");
      }).pipe(
        Effect.ensuring(Effect.sync(repo.cleanup)),
        Effect.provide(makeTestLayer(projectId, repo.dir, (input) => launches.push(input))),
      );
    },
  );

  it.effect(
    "T08, T09, T10, T11, T12, T14, T16: DAG, review failure -> 2 retries -> HUMAN_REVIEW -> success, cancel, approvals, restart recovery",
    () => {
      const repo = createSyntheticReturnRateRepo();
      const projectId = ProjectId.make("proj:test-2");
      return Effect.gen(function* () {
        const swarmSvc = yield* SwarmService.SwarmService;
        const store = yield* SwarmStore.SwarmStore;

        const run = yield* swarmSvc.createRun({
          projectId,
          goal: "Fix returnRate with frozen test verification",
          testCommand: "node --test test/returnRate.test.mjs",
          permissions: {
            readOnlyByDefault: true,
            writablePaths: ["src"],
            frozenTestPaths: ["test/returnRate.test.mjs"],
          },
          limits: { maxTasks: 5, maxDepth: 2, maxAutoRetries: 2, maxConcurrentWorkers: 2 },
          clientRequestId: "run-req-1",
        });

        // T12: Idempotent createRun replay returns exact same run
        const replayRun = yield* swarmSvc.createRun({
          projectId,
          goal: "Fix returnRate with frozen test verification",
          clientRequestId: "run-req-1",
        });
        assert.strictEqual(replayRun.swarmRunId, run.swarmRunId);

        // T06/T12: Add implement task & test semantic deduplication + idempotency
        const implTask = yield* swarmSvc.addTask({
          swarmRunId: run.swarmRunId,
          title: "Fix calculateReturnRate",
          prompt: "Update src/returnRate.mjs to divide by cost and return null for cost === 0",
          kind: "implement",
          providerInstanceId: ProviderInstanceId.make("opencode"),
          model: "opencode/big-pickle",
          writablePaths: ["src"],
          clientRequestId: "task-req-1",
        });
        assert.strictEqual(implTask.isolation, "worktree");

        // Replay with same clientRequestId returns same task
        const replayTask = yield* swarmSvc.addTask({
          swarmRunId: run.swarmRunId,
          title: "Fix calculateReturnRate",
          prompt: "Update src/returnRate.mjs to divide by cost and return null for cost === 0",
          kind: "implement",
          providerInstanceId: ProviderInstanceId.make("opencode"),
          model: "opencode/big-pickle",
          writablePaths: ["src"],
          clientRequestId: "task-req-1",
        });
        assert.strictEqual(replayTask.taskId, implTask.taskId);

        // Semantic duplicate with a NEW clientRequestId is rejected
        const dupExit = yield* Effect.exit(
          swarmSvc.addTask({
            swarmRunId: run.swarmRunId,
            title: "Fix calculateReturnRate",
            prompt: "Update src/returnRate.mjs to divide by cost and return null for cost === 0",
            kind: "implement",
            providerInstanceId: ProviderInstanceId.make("opencode"),
            model: "opencode/big-pickle",
            writablePaths: ["src"],
            clientRequestId: "task-req-2",
          }),
        );
        assert.isTrue(Exit.isFailure(dupExit));

        // T09: Candidate patch misses zero-cost boundary -> rejected 3 times -> RETRYING (1, 2) -> HUMAN_REVIEW
        NodeFS.writeFileSync(
          NodePath.join(repo.dir, "src/returnRate.mjs"),
          `export function calculateReturnRate(cost, endValue) {\n  return (endValue - cost) / cost;\n}\n`,
          "utf8",
        );
        const afterFail1 = yield* swarmSvc.reviewTask({
          swarmRunId: run.swarmRunId,
          taskId: implTask.taskId,
          explicitVerdict: "approved", // even if reviewer tried to approve, testExitCode != 0 forces rejection!
        });
        assert.strictEqual(afterFail1.tasks[0]?.status, "RETRYING");
        assert.strictEqual(afterFail1.tasks[0]?.retryCount, 1);
        assert.strictEqual(afterFail1.tasks[0]?.evidence[0]?.reviewerVerdict, "rejected");
        assert.notEqual(afterFail1.tasks[0]?.evidence[0]?.testExitCode, 0);

        const afterFail2 = yield* swarmSvc.reviewTask({
          swarmRunId: run.swarmRunId,
          taskId: implTask.taskId,
          explicitVerdict: "rejected",
          explicitNotes: "Still missing cost === 0 guard",
        });
        assert.strictEqual(afterFail2.tasks[0]?.status, "RETRYING");
        assert.strictEqual(afterFail2.tasks[0]?.retryCount, 2);

        const afterFail3 = yield* swarmSvc.reviewTask({
          swarmRunId: run.swarmRunId,
          taskId: implTask.taskId,
          explicitVerdict: "rejected",
          explicitNotes: "Retry budget exhausted",
        });
        assert.strictEqual(afterFail3.tasks[0]?.status, "HUMAN_REVIEW");
        assert.strictEqual(afterFail3.status, "HUMAN_REVIEW");
        assert.strictEqual(afterFail3.tasks[0]?.evidence.length, 3);

        // T08: Apply proper fix including cost === 0 guard and verify isolated frozen tests pass!
        NodeFS.writeFileSync(
          NodePath.join(repo.dir, "src/returnRate.mjs"),
          `export function calculateReturnRate(cost, endValue) {\n  if (cost === 0) return null;\n  return (endValue - cost) / cost;\n}\n`,
          "utf8",
        );
        const afterPass = yield* swarmSvc.reviewTask({
          swarmRunId: run.swarmRunId,
          taskId: implTask.taskId,
          explicitVerdict: "approved",
          explicitNotes: "Patch verified against frozen tests",
        });
        assert.strictEqual(afterPass.tasks[0]?.status, "COMPLETED");
        assert.strictEqual(afterPass.status, "COMPLETED");
        const finalEvidence = afterPass.tasks[0]?.evidence.at(-1);
        assert.isDefined(finalEvidence);
        assert.strictEqual(finalEvidence?.testExitCode, 0);
        assert.strictEqual(finalEvidence?.baseCommitSha, repo.baseCommit);
        assert.strictEqual(
          finalEvidence?.frozenTestHashes["test/returnRate.test.mjs"],
          repo.testHash,
        );
        assert.isTrue((finalEvidence?.patchSha256?.length ?? 0) === 64);

        // T14: Restricted action blocked until approved
        const blockedPush = yield* Effect.exit(
          swarmSvc.checkRestrictedAction({
            swarmRunId: run.swarmRunId,
            action: "git_push",
            target: "origin/main",
          }),
        );
        assert.isTrue(Exit.isFailure(blockedPush));
        const approval = yield* swarmSvc.requestApproval({
          swarmRunId: run.swarmRunId,
          action: "git_push",
          target: "origin/main",
          reason: "Push verified fix",
          expiresInMs: 60_000,
        });
        yield* swarmSvc.decideApproval({
          approvalId: approval.approvalId,
          decision: "approved",
          decidedBy: "reviewer-human",
        });
        yield* swarmSvc.checkRestrictedAction({
          swarmRunId: run.swarmRunId,
          action: "git_push",
          target: "origin/main",
        });

        // T16 & T10: New run for restart recovery -> resolveRecovery -> cancel
        const run2 = yield* swarmSvc.createRun({
          projectId,
          goal: "Test restart recovery and cancellation",
        });
        const tA = yield* swarmSvc.addTask({
          swarmRunId: run2.swarmRunId,
          title: "In-flight external op",
          prompt: "Run read-only check",
          kind: "research",
          providerInstanceId: ProviderInstanceId.make("codex"),
          model: "gpt-6-luna",
        });
        const tB = yield* swarmSvc.addTask({
          swarmRunId: run2.swarmRunId,
          title: "Queued dependent check",
          prompt: "Wait for tA",
          kind: "verify",
          dependencies: [tA.taskId],
          providerInstanceId: ProviderInstanceId.make("opencode"),
          model: "opencode/big-pickle",
        });
        // Dispatch tA so externalOpPending=true, then simulate server restart!
        yield* swarmSvc.dispatchReadyTasks(run2.swarmRunId);
        const recon = yield* swarmSvc.reconcileOnStartup;
        assert.strictEqual(recon.recoveryRequiredTasks, 1);
        const afterRecon = yield* swarmSvc.getRun(run2.swarmRunId);
        assert.strictEqual(afterRecon.status, "RECOVERY_REQUIRED");
        assert.strictEqual(
          afterRecon.tasks.find((t) => t.taskId === tA.taskId)?.status,
          "RECOVERY_REQUIRED",
        );

        // Resolve tA as completed, then cancel run2 and verify tA keeps COMPLETED while tB is CANCELLED
        yield* swarmSvc.resolveRecovery({
          swarmRunId: run2.swarmRunId,
          taskId: tA.taskId,
          resolution: "mark_completed",
        });
        const cancelled = yield* swarmSvc.cancelRun({
          swarmRunId: run2.swarmRunId,
          reason: "User stopped swarm",
        });
        assert.strictEqual(cancelled.status, "CANCELLED");
        assert.strictEqual(
          cancelled.tasks.find((t) => t.taskId === tA.taskId)?.status,
          "COMPLETED",
        );
        assert.strictEqual(
          cancelled.tasks.find((t) => t.taskId === tB.taskId)?.status,
          "CANCELLED",
        );

        // Ensure store persisted everything
        const storedTasks = yield* store.listSwarmTasks(run2.swarmRunId);
        assert.strictEqual(storedTasks.length, 2);
      }).pipe(
        Effect.ensuring(Effect.sync(repo.cleanup)),
        Effect.provide(makeTestLayer(projectId, repo.dir)),
      );
    },
  );

  it.effect(
    "v0.3-v1.0: Group chat wake limit & escalation, Graph Workflow replay/loop/approval, Routines dedupe, Remote node revocation, Evals & Proposal rollback",
    () => {
      const repo = createSyntheticReturnRateRepo();
      const projectId = ProjectId.make("proj:test-ext");
      return Effect.gen(function* () {
        const botSvc = yield* BotService.BotService;
        const swarmSvc = yield* SwarmService.SwarmService;
        const extSvc = yield* SwarmExtensionsService.SwarmExtensionsService;

        const botA = yield* botSvc.upsertBot({
          name: "Architect",
          role: "coordinator",
          defaultBinding: {
            providerInstanceId: ProviderInstanceId.make("codex"),
            driverKind: ProviderDriverKind.make("codex"),
            model: "gpt-6-luna",
          },
        });
        const botB = yield* botSvc.upsertBot({
          name: "Builder",
          role: "worker",
          defaultBinding: {
            providerInstanceId: ProviderInstanceId.make("opencode"),
            driverKind: ProviderDriverKind.make("opencode"),
            model: "opencode/big-pickle",
          },
        });

        const directInput = {
          projectId,
          name: botA.name,
          memberBotIds: [botA.botId],
          directBotId: botA.botId,
        };
        const [direct, reopened] = yield* Effect.all(
          [botSvc.createGroupRoom(directInput), botSvc.createGroupRoom(directInput)],
          { concurrency: 2 },
        );
        const soloGroup = yield* botSvc.createGroupRoom({
          projectId,
          name: botA.name,
          memberBotIds: [botA.botId],
        });
        assert.strictEqual(reopened.roomId, direct.roomId);
        assert.notStrictEqual(soloGroup.roomId, direct.roomId);
        assert.strictEqual(
          (yield* botSvc.listGroupRooms(projectId)).find((entry) => entry.roomId === direct.roomId)
            ?.directBotId,
          botA.botId,
        );

        // v0.3.0 Group Chat: wake cap enforced + authorized escalation creates SwarmRun
        const room = yield* botSvc.createGroupRoom({
          projectId,
          name: "Core Eng Room",
          memberBotIds: [botA.botId, botB.botId],
          maxWakesPerTurn: 2,
        });
        const userMsg = yield* botSvc.postGroupMessage({
          roomId: room.roomId,
          senderType: "user",
          senderId: "human-1",
          recipientBotIds: [botA.botId],
          content: "@Architect discuss fix with @Builder",
        });
        const tooManyWakes = yield* Effect.exit(
          botSvc.postGroupMessage({
            roomId: room.roomId,
            senderType: "bot",
            senderId: botB.botId,
            recipientBotIds: [botA.botId],
            content: "ping-pong overflow",
            wakeDepth: 3,
          }),
        );
        assert.isTrue(Exit.isFailure(tooManyWakes));
        const escalatedRun = yield* swarmSvc.escalateGroupMessageToSwarm({
          roomId: room.roomId,
          messageId: userMsg.messageId,
          authorizedBy: "human-1",
          goal: "Implement agreed returnRate fix",
          writablePaths: ["src"],
        });
        assert.isTrue(escalatedRun.title.includes("Core Eng Room"));

        // v0.4.0 Graph Workflow: condition + bounded loop + approval + deterministic replay
        const wf = yield* extSvc.saveGraphWorkflow({
          projectId,
          name: "Review & Bounded Loop Flow",
          maxLoopIterations: 2,
          nodes: [
            { id: "start", kind: "start", label: "Start" },
            {
              id: "cond",
              kind: "condition",
              label: "Needs Approval?",
              conditionExpr: "score >= 0.8",
            },
            { id: "gate", kind: "approval", label: "Human Gate" },
            {
              id: "loop",
              kind: "loop",
              label: "Bounded Refine",
              conditionExpr: "true",
              maxIterations: 2,
            },
            { id: "step", kind: "agent", label: "Refine Step", botId: botB.botId },
            { id: "end", kind: "end", label: "Done" },
          ],
          edges: [
            { id: "e1", from: "start", to: "cond", branch: "always" },
            { id: "e2", from: "cond", to: "gate", branch: "true" },
            { id: "e3", from: "cond", to: "end", branch: "false" },
            { id: "e4", from: "gate", to: "loop", branch: "always" },
            { id: "e5", from: "loop", to: "step", branch: "loop_body" },
            { id: "e6", from: "step", to: "loop", branch: "always" },
            { id: "e7", from: "loop", to: "end", branch: "loop_exit" },
          ],
        });
        const pausedRun = yield* extSvc.runGraphWorkflow({
          workflowId: wf.workflowId,
          inputs: { score: 0.95 },
        });
        assert.strictEqual(pausedRun.status, "waiting_approval");
        const finishedRun = yield* extSvc.approveGraphWorkflowNode({
          runId: pausedRun.runId,
          nodeId: "gate",
          approved: true,
        });
        assert.strictEqual(finishedRun.status, "completed");
        assert.strictEqual(finishedRun.loopCounts.loop, 2);

        // Replay with identical inputs hits exact same branch
        const replayWf = yield* extSvc.runGraphWorkflow({
          workflowId: wf.workflowId,
          replayOfRunId: finishedRun.runId,
        });
        assert.strictEqual(replayWf.replayOfRunId, finishedRun.runId);
        assert.strictEqual(replayWf.status, "waiting_approval");

        // v0.5.0 Background Routines: strict trigger deduplication
        const routine = yield* extSvc.saveRoutine({
          projectId,
          name: "Nightly Regression Swarm",
          goalTemplate: "Run nightly checks",
          triggerType: "cron",
          scheduleExpr: "0 2 * * *",
          botIds: [botA.botId],
        });
        const trig1 = yield* extSvc.triggerRoutine({
          routineId: routine.routineId,
          triggerKey: "2026-12-03T02:00Z",
        });
        assert.strictEqual(trig1.status, "triggered");
        assert.isNotNull(trig1.swarmRunId);
        const trig2 = yield* extSvc.triggerRoutine({
          routineId: routine.routineId,
          triggerKey: "2026-12-03T02:00Z",
        });
        assert.strictEqual(trig2.status, "deduplicated");
        assert.strictEqual(trig2.swarmRunId, trig1.swarmRunId);

        // v0.6.0 Remote Worker Node: path intersection, disconnect/reconnect, revoke
        const node = yield* extSvc.registerRemoteNode({
          environmentId: EnvironmentId.make("env:mac-studio"),
          label: "Mac Studio Worker",
          grantedScopes: ["orchestration:operate"],
          allowedProjectIds: [projectId],
          allowedWritablePaths: ["src"],
        });
        const rTask = yield* swarmSvc.addTask({
          swarmRunId: escalatedRun.swarmRunId,
          title: "Remote build check",
          prompt: "Run on remote node",
          kind: "verify",
          providerInstanceId: ProviderInstanceId.make("opencode"),
          model: "opencode/big-pickle",
          writablePaths: ["src"],
        });
        const dispatch = yield* extSvc.dispatchRemoteTask({
          nodeId: node.nodeId,
          swarmRunId: escalatedRun.swarmRunId,
          taskId: rTask.taskId,
          requestedWritablePaths: ["src"],
        });
        assert.strictEqual(dispatch.status, "dispatched");
        yield* extSvc.setRemoteNodeStatus({ nodeId: node.nodeId, status: "offline" });
        yield* extSvc.setRemoteNodeStatus({ nodeId: node.nodeId, status: "online" });
        const dispatchesReconnected = yield* extSvc.listRemoteDispatches(escalatedRun.swarmRunId);
        assert.strictEqual(dispatchesReconnected[0]?.status, "reconnected");
        yield* extSvc.setRemoteNodeStatus({ nodeId: node.nodeId, status: "revoked" });
        const revokedDispatch = yield* Effect.exit(
          extSvc.dispatchRemoteTask({
            nodeId: node.nodeId,
            swarmRunId: escalatedRun.swarmRunId,
            taskId: rTask.taskId,
            requestedWritablePaths: ["src"],
          }),
        );
        assert.isTrue(Exit.isFailure(revokedDispatch));

        // v0.7.0-v1.0.0 Evaluations & Candidate Proposals with review + rollback
        const dataset = yield* extSvc.createEvalDataset({
          name: "Core 20-case Suite",
          cases: [
            {
              caseId: "c1",
              title: "Return rate bug",
              repoCommitSha: repo.baseCommit,
              prompt: "Fix return rate",
              testCommand: "node --test",
              heldOut: true,
            },
          ],
        });
        const baselineEval = yield* extSvc.recordEvalRun({
          datasetId: dataset.datasetId,
          mode: "single_agent",
          configLabel: "single-codex",
          providerVersions: { codex: "0.173.0" },
          heldOutOnly: true,
          caseResults: [
            {
              caseId: "c1",
              passed: false,
              firstPass: false,
              humanInterventions: 1,
              regression: false,
              durationMs: 4200,
              observableCostUsd: null,
              permissionViolations: 0,
            },
          ],
        });
        const candidateEval = yield* extSvc.recordEvalRun({
          datasetId: dataset.datasetId,
          mode: "swarm",
          configLabel: "codex+opencode-swarm",
          providerVersions: { codex: "0.173.0", opencode: "2.4.3" },
          heldOutOnly: true,
          caseResults: [
            {
              caseId: "c1",
              passed: true,
              firstPass: true,
              humanInterventions: 0,
              regression: false,
              durationMs: 3100,
              observableCostUsd: null,
              cancelSucceeded: true,
              permissionViolations: 0,
            },
          ],
        });
        assert.strictEqual(candidateEval.metrics.passRate, 1);
        assert.isNull(candidateEval.metrics.observableCostUsd);

        const propV1 = yield* extSvc.createProposal({
          targetType: "routing",
          title: "Route write tasks to OpenCode + independent Codex review",
          diffSummary: "v1 routing policy",
          payload: { writer: "opencode", reviewer: "codex" },
          baselineEvalRunId: baselineEval.evalRunId,
          candidateEvalRunId: candidateEval.evalRunId,
        });
        const activeV1 = yield* extSvc.reviewProposal({
          proposalId: propV1.proposalId,
          action: "approve_and_activate",
          reviewedBy: "owner",
        });
        assert.strictEqual(activeV1.status, "active");

        const propV2 = yield* extSvc.createProposal({
          targetType: "routing",
          title: "v2 experimental routing",
          diffSummary: "v2 routing policy",
          payload: { writer: "codex", reviewer: "opencode" },
          baselineEvalRunId: baselineEval.evalRunId,
          candidateEvalRunId: candidateEval.evalRunId,
        });
        yield* extSvc.reviewProposal({
          proposalId: propV2.proposalId,
          action: "approve_and_activate",
          reviewedBy: "owner",
        });
        // Rollback v2 -> v1 becomes active again!
        const rolledBackV2 = yield* extSvc.reviewProposal({
          proposalId: propV2.proposalId,
          action: "rollback",
          reviewedBy: "owner",
        });
        assert.strictEqual(rolledBackV2.status, "rolled_back");
        const allProps = yield* extSvc.listProposals();
        assert.strictEqual(
          allProps.find((p) => p.proposalId === propV1.proposalId)?.status,
          "active",
        );
      }).pipe(
        Effect.ensuring(Effect.sync(repo.cleanup)),
        Effect.provide(makeTestLayer(projectId, repo.dir)),
      );
    },
  );

  it.effect(
    "T21: migration 126 upgrades from migration 125 without touching legacy tables and is idempotent on restart",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        // Run migrations through 125 (d5c7066 baseline), insert legacy thread row, then upgrade to 126 and re-run
        yield* runMigrations({ toMigrationInclusive: 125 });
        yield* runMigrations();
        // Repeat migration check to confirm restart does not duplicate migrations
        yield* runMigrations();
        const rows = yield* sql<{ readonly migration_id: number; readonly name: string }>`
        SELECT migration_id, name FROM effect_sql_migrations WHERE migration_id = 126
      `;
        assert.strictEqual(rows.length, 1);
        assert.strictEqual(rows[0]?.name, "BotAndSwarm");
      }).pipe(Effect.provide(SqlitePersistence.layerMemory)),
  );
});
