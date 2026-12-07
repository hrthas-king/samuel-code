// @effect-diagnostics nodeBuiltinImport:off -- Verify the server's route registrations and the tracked Antigravity driver source.
import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { assert, it } from "@effect/vitest";
import { UsageLimitSourceId } from "@samuel/contracts";
import * as Effect from "effect/Effect";
import * as ServerSettings from "../serverSettings.ts";

it.effect("defaults old settings to local mode and rejects enabling an external quota source", () =>
  Effect.gen(function* () {
    const settings = yield* ServerSettings.ServerSettingsService;
    assert.isTrue((yield* settings.getSettings).strictLocalHarnessMode);
    const attempt = yield* Effect.result(
      settings.updateSettings({
        usageLimitSources: {
          [UsageLimitSourceId.make("external")]: {
            kind: "cliproxy",
            enabled: true,
            label: "Example",
            url: "https://quota.example.test",
            managementKey: "",
          },
        },
      }),
    );
    assert.strictEqual(attempt._tag, "Failure");
    if (attempt._tag === "Failure")
      assert.strictEqual(attempt.failure.operation, "strict-local-harness");
  }).pipe(Effect.provide(ServerSettings.layerTest())),
);

it("the server does not register inference proxy paths", () => {
  const root = NodeURL.fileURLToPath(new URL("../", import.meta.url));
  const inferencePath = /["'`]\/v1\/(?:chat\/completions|responses|messages)["'`/]/;
  const matchingFiles = NodeFS.readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(
      (entry) => entry.isFile() && entry.name.endsWith(".ts") && !entry.name.includes(".test"),
    )
    .filter((entry) =>
      inferencePath.test(NodeFS.readFileSync(`${entry.parentPath}/${entry.name}`, "utf8")),
    )
    .map((entry) => entry.name);
  assert.deepStrictEqual(matchingFiles, []);
});

it("the Antigravity driver starts through ACP and has no private quota request", () => {
  const source = NodeFS.readFileSync(
    new URL("./Drivers/AntigravityDriver.ts", import.meta.url),
    "utf8",
  );
  assert.include(source, "makeAntigravityAcpRuntime");
  assert.notMatch(source, /cloudcode-pa\.googleapis\.com|fetchAvailableModels|retrieveUserQuota/);
});
