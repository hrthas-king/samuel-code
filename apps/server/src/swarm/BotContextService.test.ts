import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  IsoDateTime,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@samuel/contracts";
import * as HostProcess from "@samuel/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as BotContext from "./BotContextService.ts";
import * as BotService from "./BotService.ts";
import * as SwarmStore from "./SwarmStore.ts";

it.effect(
  "resolves only allowed context sources from the four layers and rejects linked paths",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const temp = yield* fs.makeTempDirectoryScoped({ prefix: "samuel-bot-context-" });
      const home = path.join(temp, "home");
      const projectRoot = path.join(temp, "project");
      const projectId = ProjectId.make("context-project");
      const outside = path.join(temp, "outside");
      const providerInstanceId = ProviderInstanceId.make("codex-fixture");
      const driverKind = ProviderDriverKind.make("codex");
      const now = IsoDateTime.make("2026-12-05T00:00:00.000Z");
      const seedFile = (file: string, text: string) =>
        fs
          .makeDirectory(path.dirname(file), { recursive: true })
          .pipe(Effect.andThen(fs.writeFileString(file, text)));
      yield* seedFile(
        path.join(projectRoot, ".agents", "skills", "design", "SKILL.md"),
        "Project skill body",
      );
      yield* seedFile(path.join(projectRoot, "CLAUDE.md"), "Project rules body");
      yield* seedFile(
        path.join(home, ".agents", "skills", "review", "SKILL.md"),
        "Global skill body",
      );
      yield* seedFile(path.join(outside, "SKILL.md"), "Outside file must stay unread");
      yield* fs.symlink(outside, path.join(projectRoot, ".agents", "skills", "escape"));
      yield* fs.symlink(path.join(outside, "SKILL.md"), path.join(projectRoot, "AGENTS.md"));
      const nativePath = path.join(outside, "SKILL.md");
      const snapshot: ServerProvider = {
        instanceId: providerInstanceId,
        driver: driverKind,
        enabled: true,
        installed: true,
        version: "1",
        status: "ready",
        auth: { status: "authenticated" },
        checkedAt: now,
        models: [],
        slashCommands: [],
        skills: [{ name: "Native skill name", path: nativePath, enabled: true }],
      };
      const project: ProjectStore.ProjectRow = {
        projectId,
        title: "Context project",
        hasCustomTitle: true,
        workspaceRoot: projectRoot,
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
      };
      const testLayer = BotContext.layer.pipe(
        Layer.provideMerge(BotService.layer.pipe(Layer.provide(SwarmStore.layer))),
        Layer.provideMerge(
          Layer.mergeAll(
            SqlitePersistence.layerMemory,
            Layer.mock(ProjectStore.ProjectStoreV2)({ get: () => Effect.succeedSome(project) }),
            Layer.mock(ProviderRegistry.ProviderRegistry)({
              getProviders: Effect.succeed([snapshot]),
              refreshWorkspaceSnapshot: () => Effect.succeed([snapshot]),
            }),
            Layer.succeed(HostProcess.HomeDirectory, home),
          ),
        ),
      );

      yield* Effect.gen(function* () {
        const bots = yield* BotService.BotService;
        const context = yield* BotContext.BotContextService;
        const bot = yield* bots.upsertBot({
          name: "Context Bot",
          role: "worker",
          instructions: "Bot instructions body",
          defaultBinding: { providerInstanceId, driverKind, model: "fixture" },
          allowedProjectIds: [projectId],
          memoryScopes: ["project_shared", "bot_private"],
          skillBindings: [
            { source: "harness", ref: `${providerInstanceId}:${nativePath}` },
            { source: "project", ref: "CLAUDE.md" },
            { source: "project", ref: "AGENTS.md" },
            { source: "project", ref: ".agents/skills/escape/SKILL.md" },
            { source: "global", ref: ".agents/skills/review/SKILL.md" },
          ],
        });
        yield* bots.upsertMemory({
          scope: "project_shared",
          projectId,
          title: "Project memory",
          content: "Project memory body",
          source: "test",
        });
        yield* bots.upsertMemory({
          scope: "project_shared",
          projectId: ProjectId.make("other-project"),
          title: "Another project",
          content: "Wrong project body",
          source: "test",
        });
        yield* bots.upsertMemory({
          scope: "user_global",
          title: "Global memory",
          content: "Disabled scope body",
          source: "test",
        });
        yield* bots.upsertMemory({
          scope: "bot_private",
          ownerBotId: bot.botId,
          title: "Private memory",
          content: "Private memory body",
          source: "test",
        });
        yield* bots.upsertSkill({
          botId: bot.botId,
          name: "Local Bot skill",
          content: "Local enabled skill body",
          enabled: true,
        });
        yield* bots.upsertSkill({
          botId: bot.botId,
          name: "Inactive Bot skill",
          content: "Local disabled skill body",
          enabled: false,
        });
        const found = yield* context.sources({ botId: bot.botId, projectId });
        assert.deepStrictEqual(
          found.projectSkills.map(({ ref, enabled }) => [ref, enabled]),
          [
            ["CLAUDE.md", true],
            [".agents/skills/design/SKILL.md", false],
          ],
        );
        assert.deepStrictEqual(
          found.harnessSkills.map(({ name }) => name),
          ["Native skill name"],
        );
        assert.deepStrictEqual(
          found.projectMemories.map(({ title }) => title),
          ["Project memory"],
        );
        assert.deepStrictEqual(found.globalMemories.map(({ title }) => title).sort(), [
          "Global memory",
          "Private memory",
        ]);
        assert.deepStrictEqual(
          found.globalSkills.map(({ name, enabled }) => [name, enabled]),
          [["review", true]],
        );
        assert.isTrue(
          yield* context
            .sources({ botId: bot.botId, projectId: ProjectId.make("other-project") })
            .pipe(Effect.isFailure),
        );
        const prompt = yield* context.prompt(BotService.freezeBotBinding(bot), projectId);
        for (const content of [
          "Bot instructions body",
          "Native skill name",
          "Project rules body",
          "Project memory body",
          "Private memory body",
          "Global skill body",
          "Local enabled skill body",
        ])
          assert.include(prompt, content);
        for (const content of [
          "Outside file must stay unread",
          "Wrong project body",
          "Disabled scope body",
          "Local disabled skill body",
          "Project skill body",
        ])
          assert.notInclude(prompt, content);
      }).pipe(Effect.provide(testLayer));
    }).pipe(Effect.provide(NodeServices.layer)),
);
