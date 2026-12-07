import { assert, it } from "@effect/vitest";
import {
  BotId,
  IsoDateTime,
  ProviderDriverKind,
  ProviderInstanceId,
  type BotDefinition,
} from "@samuel/contracts";
import * as NodeSqliteClient from "@samuel/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import * as BotService from "../../swarm/BotService.ts";
import * as SwarmStore from "../../swarm/SwarmStore.ts";
import { runMigrations } from "../Migrations.ts";

const testLayer = BotService.layer.pipe(
  Layer.provideMerge(SwarmStore.layer),
  Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
);

it.layer(testLayer)("127_BotProfiles", (it) => {
  it.effect("preserves old Bots and round-trips profile fields through older edits", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const bots = yield* BotService.BotService;
      const store = yield* SwarmStore.SwarmStore;
      const botId = BotId.make("legacy-bot");
      const now = IsoDateTime.make("2026-12-05T00:00:00.000Z");
      const providerInstanceId = ProviderInstanceId.make("codex");
      const binding = {
        providerInstanceId,
        driverKind: ProviderDriverKind.make("codex"),
        model: "fixture",
      };
      const old: BotDefinition = {
        botId,
        name: "Legacy Bot",
        role: "worker",
        status: "active",
        description: "",
        instructions: "",
        instructionsVersion: 1,
        bindingVersion: 1,
        defaultBinding: binding,
        allowedProviderInstanceIds: [providerInstanceId],
        allowedProjectIds: [],
        writablePaths: [],
        memoryScopes: [],
        bindingHistory: [],
        createdAt: now,
        updatedAt: now,
      };
      yield* runMigrations({ toMigrationInclusive: 126 });
      yield* sql`INSERT INTO bots (bot_id, name, role, status, binding_version, instructions_version, payload_json, created_at, updated_at)
        VALUES (${botId}, ${old.name}, 'worker', 'active', 1, 1, ${JSON.stringify(old)}, ${now}, ${now})`;
      yield* runMigrations();
      assert.deepStrictEqual(yield* store.getBot(botId), old);

      const profile = {
        groupName: "Planning",
        avatar: { color: "teal", shape: "diamond" },
        skillBindings: [{ source: "project", ref: "AGENTS.md" }],
      } as const;
      yield* bots.upsertBot({
        botId,
        name: old.name,
        role: "worker",
        defaultBinding: binding,
        ...profile,
      });
      yield* bots.upsertBot({
        botId,
        name: "Renamed Bot",
        role: "worker",
        defaultBinding: binding,
      });
      const restored = yield* bots.getBot(botId);
      assert.strictEqual(restored.name, "Renamed Bot");
      assert.strictEqual(restored.groupName, profile.groupName);
      assert.deepStrictEqual(restored.avatar, profile.avatar);
      assert.deepStrictEqual(restored.skillBindings, profile.skillBindings);
      const [row] = yield* sql<{
        readonly profile_json: string;
      }>`SELECT profile_json FROM bots WHERE bot_id = ${botId}`;
      assert.isDefined(row);
      assert.deepStrictEqual(JSON.parse(row!.profile_json), profile);
      yield* bots.upsertBot({
        botId,
        name: restored.name,
        role: "worker",
        defaultBinding: binding,
        groupName: "",
        skillBindings: [],
      });
      assert.strictEqual((yield* bots.getBot(botId)).groupName, "");
      assert.deepStrictEqual((yield* bots.getBot(botId)).skillBindings, []);
    }),
  );
});
