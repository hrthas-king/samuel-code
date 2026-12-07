import {
  type BotContextSkill,
  type BotContextSources,
  type BotContextSourcesInput,
  type BotFrozenBinding,
  type BotSkillBinding,
  type ProjectId,
  SwarmRequestError,
} from "@samuel/contracts";
import * as HostProcess from "@samuel/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as BotService from "./BotService.ts";
import { redactSecrets } from "./SwarmGuard.ts";

const MAX_SKILL_FILE_BYTES = 32 * 1024;
const MAX_SKILL_ENTRIES = 128;
const MAX_CONTEXT_CHARS = 12_000;
const MAX_SECTION_CHARS = 2_000;

const bindingKey = ({ source, ref }: BotSkillBinding) => `${source}\0${ref}`;
const unavailableProject = () =>
  new SwarmRequestError({
    code: "permission_denied",
    message: "Project is unavailable for this Bot.",
  });

export class BotContextService extends Context.Service<
  BotContextService,
  {
    readonly sources: (
      input: BotContextSourcesInput,
    ) => Effect.Effect<BotContextSources, SwarmRequestError>;
    readonly prompt: (
      bot: BotFrozenBinding,
      projectId: ProjectId,
    ) => Effect.Effect<string, SwarmRequestError>;
  }
>()("samuel/swarm/BotContextService") {}

export const layer = Layer.effect(
  BotContextService,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const bots = yield* BotService.BotService;
    const projects = yield* ProjectStore.ProjectStoreV2;
    const providers = yield* ProviderRegistry.ProviderRegistry;

    // Files must resolve to the exact allowlisted name, even when a parent directory is linked.
    const inspectPath = Effect.fnUntraced(function* (absolute: string, type: "File" | "Directory") {
      const canonical = yield* fs.realPath(absolute).pipe(Effect.option);
      if (Option.getOrUndefined(canonical) !== absolute) return null;
      const info = yield* fs.lstat(absolute).pipe(Effect.option);
      return Option.isSome(info) && info.value.type === type ? info.value : null;
    });

    const canonicalRoot = (root: string) => fs.realPath(root).pipe(Effect.option);

    const readSkill = Effect.fn("BotContextService.readSkill")(function* (file: string) {
      const info = yield* inspectPath(file, "File");
      if (info === null || info.size > MAX_SKILL_FILE_BYTES) return "";
      return yield* Effect.scoped(
        Effect.gen(function* () {
          const handle = yield* fs.open(file, { flag: "r" });
          const opened = yield* handle.stat;
          if (
            opened.type !== "File" ||
            opened.dev !== info.dev ||
            Option.getOrUndefined(opened.ino) !== Option.getOrUndefined(info.ino)
          ) {
            return "";
          }
          const bytes = yield* handle.readAlloc(MAX_SKILL_FILE_BYTES + 1);
          return Option.isSome(bytes) && bytes.value.length <= MAX_SKILL_FILE_BYTES
            ? new TextDecoder().decode(bytes.value)
            : "";
        }),
      ).pipe(Effect.orElseSucceed(() => ""));
    });

    const scanFiles = Effect.fn("BotContextService.scanFiles")(function* (
      root: string,
      source: "project" | "global",
    ) {
      const directory = path.join(root, ".agents", "skills");
      const names = (yield* inspectPath(directory, "Directory"))
        ? yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed((): string[] => []))
        : [];
      const files = names
        .filter((name) => !name.startsWith(".") && path.basename(name) === name)
        .toSorted()
        .slice(0, MAX_SKILL_ENTRIES)
        .map((name) => ({ name, ref: `.agents/skills/${name}/SKILL.md` }));
      if (source === "project") {
        files.unshift(...["AGENTS.md", "CLAUDE.md"].map((name) => ({ name, ref: name })));
      }
      return (yield* Effect.forEach(
        files,
        ({ name, ref }) =>
          inspectPath(path.join(root, ...ref.split("/")), "File").pipe(
            Effect.map((info) =>
              info !== null && info.size <= MAX_SKILL_FILE_BYTES
                ? { source, ref, name, location: source === "global" ? `~/${ref}` : ref }
                : null,
            ),
          ),
        { concurrency: 8 },
      )).filter((file) => file !== null);
    });

    const discover = Effect.fn("BotContextService.discover")(function* (
      input: BotContextSourcesInput,
    ) {
      const project = input.projectId
        ? yield* projects.get(input.projectId).pipe(Effect.mapError(unavailableProject))
        : Option.none();
      if (input.projectId && Option.isNone(project)) return yield* unavailableProject();
      const projectRoot = Option.isSome(project)
        ? Option.getOrUndefined(yield* canonicalRoot(project.value.workspaceRoot))
        : undefined;
      const globalRoot = Option.getOrUndefined(
        yield* canonicalRoot(yield* HostProcess.HomeDirectory),
      );
      const selected = new Set(input.skillBindings?.map(bindingKey));
      const enable = (
        file: Omit<BotContextSkill, "available" | "enabled">,
        available = true,
      ): BotContextSkill => ({
        ...file,
        available,
        enabled: available && selected.has(bindingKey(file)),
      });

      const inventory = yield* providers.getProviders;
      const provider = inventory.find((entry) => entry.instanceId === input.providerInstanceId);
      const harness =
        projectRoot && provider?.enabled
          ? ((yield* providers.refreshWorkspaceSnapshot({
              instanceId: provider.instanceId,
              cwd: projectRoot,
            })).find((entry) => entry.instanceId === provider.instanceId) ?? provider)
          : provider;
      const nativeSkills =
        harness?.workspaceSnapshots?.find((entry) => entry.cwd === projectRoot)?.skills ??
        harness?.skills ??
        [];
      const harnessSkills = nativeSkills.slice(0, MAX_SKILL_ENTRIES).map((skill) =>
        enable(
          {
            source: "harness",
            ref: `${harness!.instanceId}:${skill.path}`,
            name: skill.displayName ?? skill.name,
            location: skill.path,
          },
          harness?.enabled === true && skill.enabled,
        ),
      );
      const projectSkills =
        projectRoot === undefined
          ? []
          : (yield* scanFiles(projectRoot, "project")).map((file) => enable(file));
      const globalSkills =
        globalRoot === undefined
          ? []
          : (yield* scanFiles(globalRoot, "global")).map((file) => enable(file));
      const memories = yield* bots.listMemories({
        ...(input.botId === undefined ? {} : { requesterBotId: input.botId }),
        ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
      });
      const botSkills = input.botId ? yield* bots.listSkills(input.botId) : [];
      const sources: BotContextSources = {
        harnessSkills,
        projectSkills,
        projectMemories: memories.filter(
          (entry) => entry.scope === "project_shared" && entry.projectId === input.projectId,
        ),
        globalMemories: memories.filter(
          (entry) => entry.scope === "user_global" || entry.scope === "bot_private",
        ),
        globalSkills,
        botSkills,
        memoryScopes: input.memoryScopes ?? ["bot_private", "project_shared"],
      };
      return { sources, projectRoot, globalRoot };
    });

    const sources = Effect.fn("BotContextService.sources")(function* (
      input: BotContextSourcesInput,
    ) {
      const bot = input.botId ? yield* bots.getBot(input.botId) : undefined;
      if (
        input.projectId &&
        bot?.allowedProjectIds.length &&
        !bot.allowedProjectIds.includes(input.projectId)
      ) {
        return yield* unavailableProject();
      }
      const providerInstanceId = input.providerInstanceId ?? bot?.defaultBinding.providerInstanceId;
      const result = yield* discover({
        ...(bot?.memoryScopes === undefined ? {} : { memoryScopes: bot.memoryScopes }),
        ...(bot?.skillBindings === undefined ? {} : { skillBindings: bot.skillBindings }),
        ...input,
        ...(providerInstanceId === undefined ? {} : { providerInstanceId }),
      });
      return result.sources;
    });

    const prompt = Effect.fn("BotContextService.prompt")(function* (
      bot: BotFrozenBinding,
      projectId: ProjectId,
    ) {
      if (bot.allowedProjectIds.length && !bot.allowedProjectIds.includes(projectId)) {
        return yield* unavailableProject();
      }
      const { sources, projectRoot, globalRoot } = yield* discover({
        botId: bot.botId,
        providerInstanceId: bot.providerInstanceId,
        projectId,
        memoryScopes: bot.memoryScopes,
        ...(bot.skillBindings === undefined ? {} : { skillBindings: bot.skillBindings }),
      });
      const sections: string[] = [];
      let remaining = MAX_CONTEXT_CHARS;
      const append = (label: string, body: string) => {
        if (remaining === 0 || !body.trim()) return;
        const section = redactSecrets(`${label}\n${body}`).text.slice(
          0,
          Math.min(MAX_SECTION_CHARS, remaining),
        );
        sections.push(section);
        remaining = Math.max(0, remaining - section.length - 2);
      };
      if (bot.instructions) append("Bot instructions", bot.instructions);
      for (const skill of sources.harnessSkills) {
        if (skill.enabled) append("Harness skill", skill.name);
      }
      for (const entry of [...sources.projectMemories, ...sources.globalMemories]) {
        if (sources.memoryScopes.includes(entry.scope)) append(entry.title, entry.content);
      }
      for (const skill of sources.botSkills) {
        if (skill.enabled) append(skill.name, skill.content);
      }
      for (const [root, skills] of [
        [projectRoot, sources.projectSkills],
        [globalRoot, sources.globalSkills],
      ] as const) {
        if (root === undefined) continue;
        for (const skill of skills) {
          if (remaining === 0) break;
          if (!skill.enabled) continue;
          const file = path.join(root, ...skill.ref.split("/"));
          const content = yield* readSkill(file);
          append(skill.location, content);
        }
      }
      return sections.join("\n\n");
    });

    return BotContextService.of({ sources, prompt });
  }),
);
