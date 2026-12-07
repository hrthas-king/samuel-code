import {
  type AntigravitySettings,
  ProviderInstanceId,
  type ServerSettings,
  UsageReadError,
} from "@samuel/contracts";
import { expandHomePath } from "@samuel/provider-core/server/pathExpansion";
import * as ProviderHost from "@samuel/provider-core/server/ProviderHost";
import type {
  ProviderUsageInstance,
  ProviderUsageReader,
  ProviderUsageScan,
} from "@samuel/provider-core/server/usage";
import { writeFileStringAtomically } from "@samuel/shared/atomicWrite";
import * as HostProcess from "@samuel/shared/HostProcess";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import { resolveAntigravityInstanceDirectories } from "../antigravityAuthSupport.ts";
import {
  antigravityRateModel,
  decodeAntigravityUsageCache,
  encodeAntigravityUsageCache,
  makeAntigravityUsageCache,
  readAntigravityUsage,
} from "./antigravityUsageReader.ts";

interface Sources {
  readonly instances: ReadonlyArray<ProviderUsageInstance<AntigravitySettings>>;
  readonly unreadInstanceIds: ReadonlyArray<ProviderInstanceId>;
}

export class AntigravityUsage extends Context.Service<
  AntigravityUsage,
  {
    readonly directories: (sources: Sources) => Effect.Effect<readonly string[], UsageReadError>;
    readonly scan: (
      input: Sources & { readonly windowStartMs: number },
    ) => Effect.Effect<ReadonlyArray<ProviderUsageScan>, UsageReadError>;
  }
>()("samuel/provider/Drivers/AntigravityUsage") {}

const make = Effect.gen(function* () {
  const digest = yield* Digest.Digest;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const host = yield* ProviderHost.ProviderHost;
  const cache = makeAntigravityUsageCache();
  const scanLock = yield* Semaphore.make(1);
  const cachePath = path.join(host.paths.stateDir, "antigravity-usage-v1.json");
  const loadCache = yield* Effect.cached(
    fileSystem.readFileString(cachePath).pipe(
      Effect.flatMap(decodeAntigravityUsageCache),
      Effect.tap((entries) =>
        Effect.sync(() => {
          for (const [key, entry] of entries) cache.set(key, entry);
        }),
      ),
      Effect.ignore,
    ),
  );
  let cacheDirty = false;
  const saveCache = Effect.gen(function* () {
    const contents = yield* encodeAntigravityUsageCache([...cache]);
    yield* writeFileStringAtomically({ filePath: cachePath, contents }).pipe(
      Effect.provideService(FileSystem.FileSystem, fileSystem),
      Effect.provideService(Path.Path, path),
    );
    cacheDirty = false;
  }).pipe(Effect.ignore);

  const dataRoots = Effect.fn("AntigravityUsage.dataRoots")(function* (
    environment: NodeJS.ProcessEnv,
  ) {
    const home = yield* HostProcess.HomeDirectory;
    const configured = environment["ANTIGRAVITY_DATA_DIR"]
      ?.split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    const defaults = [
      ...["antigravity", "antigravity-cli", "antigravity-ide", "antigravity-backup"].map((name) =>
        path.join(home, ".gemini", name),
      ),
      path.join(home, ".config", "antigravity"),
    ];
    const canonical = new Set<string>();
    for (const root of configured?.length ? configured : defaults) {
      const resolved = path.resolve(expandHomePath(root, home));
      canonical.add(
        yield* fileSystem.realPath(resolved).pipe(Effect.orElseSucceed(() => resolved)),
      );
    }
    return [...canonical];
  });

  const profileDirectory = (instanceId: ProviderInstanceId) =>
    resolveAntigravityInstanceDirectories(host.paths.stateDir, instanceId).pipe(
      Effect.map((directories) => directories.profile),
      Effect.provideService(Digest.Digest, digest),
      Effect.provideService(Path.Path, path),
      Effect.mapError(
        (cause) =>
          new UsageReadError({
            reason: "scanFailed",
            detail: "Antigravity profile directory could not be resolved.",
            cause,
          }),
      ),
    );

  const directories = Effect.fn("AntigravityUsage.directories")(function* ({
    instances,
    unreadInstanceIds,
  }: Sources) {
    // No allowed instance means nothing to count, not even Samuel's own Antigravity profiles.
    if (instances.length === 0) return [];
    const roots: Array<string> = [];
    for (const instance of instances) roots.push(...(yield* dataRoots(instance.environment)));
    for (const { instanceId } of instances) {
      roots.push(path.join(yield* profileDirectory(instanceId), "antigravity-acp"));
    }
    const unreadProfiles = new Set<string>();
    for (const instanceId of unreadInstanceIds)
      unreadProfiles.add(yield* profileDirectory(instanceId));
    // Profiles of removed or renamed instances keep their history on disk; keep counting it.
    const profilesDir = path.join(host.paths.stateDir, "providers", "antigravity");
    const profiles = yield* fileSystem
      .readDirectory(profilesDir)
      .pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []));
    for (const profile of profiles) {
      const profileDir = path.join(profilesDir, profile);
      if (!unreadProfiles.has(profileDir)) roots.push(path.join(profileDir, "antigravity-acp"));
    }
    const conversationDirs = new Set<string>();
    for (const root of roots) {
      const resolvedRoot = yield* fileSystem.realPath(root).pipe(Effect.orElseSucceed(() => root));
      const nested = path.join(resolvedRoot, "conversations");
      const dir = (yield* fileSystem
        .exists(nested)
        .pipe(Effect.catchCause(() => Effect.succeed(false))))
        ? nested
        : resolvedRoot;
      conversationDirs.add(yield* fileSystem.realPath(dir).pipe(Effect.orElseSucceed(() => dir)));
    }
    return [...conversationDirs];
  });

  const scan: AntigravityUsage["Service"]["scan"] = Effect.fn("AntigravityUsage.scan")(function* (
    input,
  ) {
    const conversationDirs = yield* directories(input);
    if (conversationDirs.length === 0) return [];
    yield* loadCache;
    const previous = new Map(cache);
    const result = yield* readAntigravityUsage(conversationDirs, input.windowStartMs, cache).pipe(
      Effect.provideService(FileSystem.FileSystem, fileSystem),
      Effect.provideService(Path.Path, path),
    );
    if (
      previous.size !== cache.size ||
      [...cache].some(([key, entry]) => previous.get(key) !== entry)
    ) {
      cacheDirty = true;
    }
    if (cacheDirty) yield* saveCache;
    const scanned: ProviderUsageScan[] = [];
    for (const dir of conversationDirs) {
      const exists = yield* fileSystem
        .exists(dir)
        .pipe(Effect.catchCause(() => Effect.succeed(false)));
      const failed = result.errors.some(
        (error) => error === dir || error.startsWith(`${dir}${path.sep}`),
      );
      scanned.push({
        dir,
        files: !exists && !failed ? null : result.files.filter((file) => file.root === dir),
        status: failed ? "partial" : "ok",
        ...(failed ? { message: "Some Antigravity history could not be read." } : {}),
      });
    }
    return scanned;
  }, scanLock.withPermit);

  return AntigravityUsage.of({ directories, scan });
});

export const layer = Layer.effect(AntigravityUsage, make);

const usageSources = (
  instances: ReadonlyArray<ProviderUsageInstance<AntigravitySettings>>,
  settings: ServerSettings,
): Sources => {
  const included = new Set(instances.map(({ instanceId }) => instanceId));
  const unreadInstanceIds = Object.entries(settings.providerInstances).flatMap(([id, instance]) =>
    instance.driver === "antigravity" && !included.has(ProviderInstanceId.make(id))
      ? [ProviderInstanceId.make(id)]
      : [],
  );
  return { instances, unreadInstanceIds };
};

export const antigravityUsageReader: ProviderUsageReader<AntigravitySettings, AntigravityUsage> = {
  kind: "scan",
  provider: "antigravity",
  rateModel: antigravityRateModel,
  paths: ({ instances, settings }) =>
    AntigravityUsage.pipe(
      Effect.flatMap((usage) => usage.directories(usageSources(instances, settings))),
      Effect.orElseSucceed(() => []),
    ),
  scan: ({ instances, settings, windowStartMs }) =>
    AntigravityUsage.pipe(
      Effect.flatMap((usage) =>
        usage.scan({ ...usageSources(instances, settings), windowStartMs }),
      ),
    ),
};
