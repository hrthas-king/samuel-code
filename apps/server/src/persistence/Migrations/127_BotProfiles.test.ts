import { assert, it } from "@effect/vitest";
import {
  BotId,
  IsoDateTime,
  MINIMALIST_BOT_AVATAR_PRESETS,
  MINIMALIST_BOT_COLORS,
  MINIMALIST_BOT_SHAPES,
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

const fixtureBinding = {
  providerInstanceId: ProviderInstanceId.make("codex"),
  driverKind: ProviderDriverKind.make("codex"),
  model: "fixture",
};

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

  it.effect("round-trips each signature avatar preset through the stored profile", () =>
    Effect.gen(function* () {
      const bots = yield* BotService.BotService;
      const store = yield* SwarmStore.SwarmStore;
      yield* runMigrations();

      const expectedPresets = [
        { shape: "sphere", color: "orange" },
        { shape: "triangle", color: "blue" },
        { shape: "oval", color: "coral" },
        { shape: "cube", color: "emerald" },
        { shape: "capsule", color: "violet" },
        { shape: "drop", color: "cyan" },
        { shape: "diamond", color: "gold" },
      ] as const;
      assert.deepStrictEqual(MINIMALIST_BOT_AVATAR_PRESETS, expectedPresets);
      assert.deepStrictEqual(
        MINIMALIST_BOT_SHAPES,
        expectedPresets.map(({ shape }) => shape),
      );
      assert.deepStrictEqual(
        MINIMALIST_BOT_COLORS,
        expectedPresets.map(({ color }) => color),
      );

      for (const avatar of MINIMALIST_BOT_AVATAR_PRESETS) {
        const { botId } = yield* bots.upsertBot({
          name: avatar.shape,
          role: "worker",
          defaultBinding: fixtureBinding,
          avatar,
        });
        assert.deepStrictEqual((yield* store.getBot(botId))?.avatar, avatar, avatar.shape);
      }
    }),
  );

  it.effect("reads existing legacy avatar profiles and keeps their styles through edits", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const bots = yield* BotService.BotService;
      yield* runMigrations();

      const legacyAvatars = [
        { shape: "hexagon", color: "slate" },
        { shape: "drop", color: "indigo" },
        { shape: "capsule", color: "teal" },
        { shape: "diamond", color: "amber" },
        { shape: "hexagon", color: "rose" },
        { shape: "hexagon", color: "plum" },
        { shape: "hexagon", color: "blue" },
      ];

      for (const avatar of legacyAvatars) {
        const { botId } = yield* bots.upsertBot({
          name: `Legacy ${avatar.color}`,
          role: "worker",
          defaultBinding: fixtureBinding,
        });
        yield* sql`UPDATE bots SET profile_json = ${JSON.stringify({ avatar })} WHERE bot_id = ${botId}`;
        assert.deepStrictEqual((yield* bots.getBot(botId)).avatar, avatar, avatar.color);

        yield* bots.upsertBot({
          botId,
          name: `Renamed ${avatar.color}`,
          role: "worker",
          defaultBinding: fixtureBinding,
        });
        assert.deepStrictEqual((yield* bots.getBot(botId)).avatar, avatar, avatar.color);
      }
    }),
  );
});
