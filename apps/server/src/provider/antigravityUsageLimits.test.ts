import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, expect, it } from "@effect/vitest";
import {
  AntigravitySettings,
  DEFAULT_SERVER_SETTINGS,
  ProviderInstanceId,
  type ServerSettings,
} from "@samuel/contracts";
import * as HostProcess from "@samuel/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import {
  canProbeLocalAntigravityCliUsage,
  decodeAntigravityCliUsageJson,
  probeAntigravityCliUsageLimits,
} from "./antigravityUsageLimits.ts";

const checkedAt = "2026-12-07T08:10:00.000Z";
const decodeAntigravitySettings = Schema.decodeSync(AntigravitySettings);

const sampleAgyUsageJson = JSON.stringify({
  conversation_id: "",
  status: "SUCCESS",
  command: {
    name: "usage",
    data: {
      groups: [
        {
          name: "Gemini Models",
          buckets: [
            {
              id: "gemini-weekly",
              name: "Weekly Limit Remaining",
              window: "weekly",
              remaining_fraction: 0.96,
              reset_time: "2026-12-13T04:29:48Z",
            },
            {
              id: "gemini-5h",
              name: "Five Hour Limit Remaining",
              window: "5h",
              remaining_fraction: 0.94,
              reset_time: "2026-12-07T10:25:09Z",
            },
          ],
        },
        {
          name: "Claude and GPT models",
          buckets: [
            {
              id: "3p-weekly",
              name: "Weekly Limit Remaining",
              window: "weekly",
              remaining_fraction: 1,
              reset_time: "1970-01-01T00:00:00Z",
            },
            {
              id: "3p-5h",
              name: "Five Hour Limit Remaining",
              window: "5h",
              remaining_fraction: 1,
              reset_time: "1970-01-01T00:00:00Z",
            },
          ],
        },
      ],
    },
  },
});

describe("decodeAntigravityCliUsageJson", () => {
  it("maps 5h and weekly buckets to usage windows and drops epoch-zero reset times", () => {
    const limits = decodeAntigravityCliUsageJson(sampleAgyUsageJson, checkedAt);
    assert.isDefined(limits);
    expect(limits.checkedAt).toBe(checkedAt);
    expect(limits.windows).toEqual([
      {
        id: "3p-5h",
        kind: "session",
        label: "Claude and GPT models · 5h",
        usedPercent: 0,
        windowDurationMins: 300,
      },
      {
        id: "gemini-5h",
        kind: "session",
        label: "Gemini Models · 5h",
        usedPercent: expect.closeTo(6, 5),
        windowDurationMins: 300,
        resetsAt: "2026-12-07T10:25:09.000Z",
      },
      {
        id: "3p-weekly",
        kind: "weekly",
        label: "Claude and GPT models · Weekly",
        usedPercent: 0,
        windowDurationMins: 10080,
      },
      {
        id: "gemini-weekly",
        kind: "weekly",
        label: "Gemini Models · Weekly",
        usedPercent: expect.closeTo(4, 5),
        windowDurationMins: 10080,
        resetsAt: "2026-12-13T04:29:48.000Z",
      },
    ]);
  });

  it("returns undefined for malformed JSON or failed status", () => {
    assert.isUndefined(decodeAntigravityCliUsageJson("not-json", checkedAt));
    assert.isUndefined(
      decodeAntigravityCliUsageJson(
        JSON.stringify({
          status: "ERROR",
          command: { name: "usage", data: { groups: [] } },
        }),
        checkedAt,
      ),
    );
  });
});

describe("canProbeLocalAntigravityCliUsage", () => {
  it("allows single browser-auth instance and blocks API-key, disabled, or multi-instance setups", () => {
    const defaultConfig = decodeAntigravitySettings({});
    const primaryId = ProviderInstanceId.make("antigravity");
    const workId = ProviderInstanceId.make("antigravity_work");
    const singleOauth: ServerSettings = {
      ...DEFAULT_SERVER_SETTINGS,
      providerInstances: {
        ...DEFAULT_SERVER_SETTINGS.providerInstances,
        [primaryId]: {
          driver: "antigravity",
          displayName: "Antigravity",
          enabled: true,
          config: { ...defaultConfig, authMethod: "oauth-personal" },
        },
      },
    };
    assert.isTrue(canProbeLocalAntigravityCliUsage(singleOauth, primaryId, "oauth-personal"));
    assert.isFalse(canProbeLocalAntigravityCliUsage(singleOauth, workId, "oauth-personal"));
    assert.isFalse(canProbeLocalAntigravityCliUsage(singleOauth, primaryId, "gemini-api-key"));
    assert.isFalse(canProbeLocalAntigravityCliUsage(singleOauth, primaryId, "agent-platform"));

    const multipleOauth: ServerSettings = {
      ...singleOauth,
      providerInstances: {
        ...singleOauth.providerInstances,
        [workId]: {
          driver: "antigravity",
          displayName: "Antigravity Work",
          enabled: true,
          config: { ...defaultConfig, authMethod: "oauth-business" },
        },
      },
    };
    assert.isFalse(canProbeLocalAntigravityCliUsage(multipleOauth, primaryId, "oauth-personal"));
  });
});

describe("probeAntigravityCliUsageLimits", () => {
  it.live("reads structured JSON from the executable and strips ACP-only env keys", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const tempDir = yield* fs.makeTempDirectoryScoped();
      const scriptPath = path.join(tempDir, "fake-agy.mjs");
      const envCapturePath = path.join(tempDir, "env.json");
      yield* fs.writeFileString(
        scriptPath,
        `#!${process.execPath}
import fs from "node:fs";
fs.writeFileSync(${JSON.stringify(envCapturePath)}, JSON.stringify({
  args: process.argv.slice(2),
  geminiHome: process.env.GEMINI_HOME ?? null,
  disableUpdate: process.env.AGY_CLI_DISABLE_AUTO_UPDATE ?? null,
}));
process.stdout.write(${JSON.stringify(sampleAgyUsageJson)});
`,
      );
      yield* fs.chmod(scriptPath, 0o755);

      const limits = yield* probeAntigravityCliUsageLimits({
        executablePath: scriptPath,
        environment: {
          ...process.env,
          GEMINI_HOME: "/tmp/should-be-stripped",
        },
      });
      assert.isDefined(limits);
      assert.isUndefined(limits.unavailable);
      assert.strictEqual(limits.windows.length, 4);

      const captured = JSON.parse(yield* fs.readFileString(envCapturePath)) as {
        args: string[];
        geminiHome: string | null;
        disableUpdate: string | null;
      };
      assert.deepStrictEqual(captured.args, ["usage", "--json"]);
      assert.isNull(captured.geminiHome);
      assert.strictEqual(captured.disableUpdate, "true");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live(
    "returns bare unsupported when CLI reports sign-in required so published limits withdraw",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const tempDir = yield* fs.makeTempDirectoryScoped();
        const scriptPath = path.join(tempDir, "unsigned-agy.mjs");
        yield* fs.writeFileString(
          scriptPath,
          `#!${process.execPath}
process.stderr.write("Error: Please sign in to view account usage.\\n");
process.exit(1);
`,
        );
        yield* fs.chmod(scriptPath, 0o755);

        const limits = yield* probeAntigravityCliUsageLimits({
          executablePath: scriptPath,
          environment: process.env,
        });
        assert.strictEqual(limits.unavailable?.reason, "unsupported");
        assert.isUndefined(limits.unavailable?.message);
        assert.strictEqual(limits.windows.length, 0);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live("returns probeFailed when CLI exits non-zero with an unexpected error", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const tempDir = yield* fs.makeTempDirectoryScoped();
      const scriptPath = path.join(tempDir, "error-agy.mjs");
      yield* fs.writeFileString(
        scriptPath,
        `#!${process.execPath}
process.stderr.write("temporary upstream outage\\n");
process.exit(1);
`,
      );
      yield* fs.chmod(scriptPath, 0o755);

      const limits = yield* probeAntigravityCliUsageLimits({
        executablePath: scriptPath,
        environment: process.env,
      });
      assert.strictEqual(limits.unavailable?.reason, "probeFailed");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.live.skipIf(HostProcess.Platform.defaultValue() === "win32")(
    "force-kills a timed-out CLI that ignores SIGTERM and returns probeFailed",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const tempDir = yield* fs.makeTempDirectoryScoped();
        const scriptPath = path.join(tempDir, "stuck-agy.sh");
        yield* fs.writeFileString(scriptPath, '#!/bin/sh\ntrap "" TERM\nsleep 30\n');
        yield* fs.chmod(scriptPath, 0o755);

        const timed = yield* probeAntigravityCliUsageLimits({
          executablePath: scriptPath,
          environment: process.env,
          timeout: "200 millis",
        }).pipe(Effect.timeoutOption("5 seconds"));
        assert.isTrue(Option.isSome(timed));
        assert.strictEqual(Option.getOrThrow(timed).unavailable?.reason, "probeFailed");
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
