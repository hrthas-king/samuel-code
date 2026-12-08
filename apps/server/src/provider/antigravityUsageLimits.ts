import {
  AntigravitySettings,
  type ProviderInstanceId,
  type ServerProviderUsageLimits,
  type ServerProviderUsageWindow,
  type ServerSettings,
} from "@samuel/contracts";
import { collectUint8StreamText } from "@samuel/provider-core/server/collectStreamText";
import {
  clampPercent,
  makeUnavailableUsageLimits,
  makeUsageLimits,
} from "@samuel/provider-core/server/usageLimits";
import * as HostProcess from "@samuel/shared/HostProcess";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { antigravityAuthUsesBrowser } from "./antigravityAuthSupport.ts";

const USAGE_PROBE_TIMEOUT: Duration.Input = "15 seconds";
const USAGE_PROBE_FORCE_KILL_AFTER: Duration.Input = "1 second";
const MAX_USAGE_STDOUT_BYTES = 256 * 1024;
const MAX_USAGE_STDERR_BYTES = 16 * 1024;
const SESSION_MINS = 5 * 60;
const WEEK_MINS = 7 * 24 * 60;
const MONTH_MINS = 30 * 24 * 60;

const AgyUsageBucket = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  window: Schema.optional(Schema.String),
  remaining_fraction: Schema.Number,
  reset_time: Schema.optional(Schema.NullOr(Schema.String)),
});

const AgyUsageGroup = Schema.Struct({
  name: Schema.String,
  buckets: Schema.Array(AgyUsageBucket),
});

const AgyUsageJsonResponse = Schema.Struct({
  status: Schema.optional(Schema.String),
  command: Schema.Struct({
    name: Schema.Literal("usage"),
    data: Schema.Struct({
      groups: Schema.Array(AgyUsageGroup),
    }),
  }),
});

const decodeAgyUsageJson = Schema.decodeUnknownOption(Schema.fromJsonString(AgyUsageJsonResponse));

const UNSIGNED_OR_UNSUPPORTED_STDERR =
  /please sign in|not logged in|sign in to view|unknown command|flags provided but not defined|unrecognized|invalid flag/i;

const OMITTED_CLI_USAGE_ENV_KEYS = new Set([
  "GEMINI_HOME",
  "AGY_ACP_FORCE_FILE_STORAGE",
  "AGY_ACP_ENABLE_OAUTH",
  "AGY_ACP_CCPA_PROJECT",
  "ELECTRON_RUN_AS_NODE",
  "CHROME_CRASHPAD_PIPE_NAME",
  "BROWSER",
]);

function normalizeResetTime(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const parsed = DateTime.make(value);
  if (Option.isNone(parsed)) return undefined;
  // agy emits Unix epoch (1970-01-01T00:00:00Z) for untouched 100%-remaining buckets.
  return DateTime.toEpochMillis(parsed.value) > 0 ? DateTime.formatIso(parsed.value) : undefined;
}

function windowMetadata(
  windowKey: string | undefined,
  fallbackName: string,
): {
  readonly kind: ServerProviderUsageWindow["kind"];
  readonly labelSuffix: string;
  readonly windowDurationMins?: number;
} {
  const normalized = windowKey?.trim().toLowerCase();
  if (normalized === "5h") {
    return { kind: "session", labelSuffix: "5h", windowDurationMins: SESSION_MINS };
  }
  if (normalized === "weekly") {
    return { kind: "weekly", labelSuffix: "Weekly", windowDurationMins: WEEK_MINS };
  }
  if (normalized === "monthly") {
    return { kind: "monthly", labelSuffix: "Monthly", windowDurationMins: MONTH_MINS };
  }
  return { kind: "other", labelSuffix: fallbackName.trim() || normalized || "Limit" };
}

export function decodeAntigravityCliUsageJson(
  stdout: string,
  checkedAt: string,
): ServerProviderUsageLimits | undefined {
  const decoded = decodeAgyUsageJson(stdout.trim());
  if (Option.isNone(decoded)) return undefined;
  const payload = decoded.value;
  if (payload.status !== undefined && payload.status.toUpperCase() !== "SUCCESS") {
    return undefined;
  }
  const windows: ServerProviderUsageWindow[] = [];
  const seenIds = new Set<string>();
  for (const group of payload.command.data.groups) {
    const groupName = group.name.trim();
    for (const bucket of group.buckets) {
      if (!Number.isFinite(bucket.remaining_fraction)) continue;
      const id = bucket.id.trim();
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const meta = windowMetadata(bucket.window, bucket.name);
      const label = groupName ? `${groupName} · ${meta.labelSuffix}` : meta.labelSuffix;
      const resetsAt = normalizeResetTime(bucket.reset_time);
      windows.push({
        id,
        kind: meta.kind,
        label,
        usedPercent: clampPercent((1 - bucket.remaining_fraction) * 100),
        ...(meta.windowDurationMins !== undefined
          ? { windowDurationMins: meta.windowDurationMins }
          : {}),
        ...(resetsAt !== undefined ? { resetsAt } : {}),
      });
    }
  }
  return windows.length > 0 ? makeUsageLimits({ checkedAt, windows }) : undefined;
}

const decodeAntigravitySettingsOption = Schema.decodeUnknownOption(AntigravitySettings);

/**
 * `agy usage --json` ignores `GEMINI_HOME` and always reads the local default CLI login.
 * Probe it only when at most one browser-authenticated Antigravity instance is enabled so
 * multiple accounts are never shown the same local CLI quota.
 */
export function canProbeLocalAntigravityCliUsage(
  settings: ServerSettings,
  instanceId: ProviderInstanceId,
  authMethod: AntigravitySettings["authMethod"],
): boolean {
  if (!antigravityAuthUsesBrowser(authMethod)) return false;
  const requested = settings.providerInstances[instanceId];
  if (!requested || requested.driver !== "antigravity" || !requested.enabled) return false;
  const requestedParsed = decodeAntigravitySettingsOption(requested.config);
  const requestedAuth = Option.isSome(requestedParsed)
    ? requestedParsed.value.authMethod
    : "oauth-personal";
  if (!antigravityAuthUsesBrowser(requestedAuth)) return false;

  let enabledBrowserInstances = 0;
  for (const instance of Object.values(settings.providerInstances)) {
    if (instance.driver !== "antigravity" || !instance.enabled) continue;
    const parsed = decodeAntigravitySettingsOption(instance.config);
    const instanceAuthMethod = Option.isSome(parsed) ? parsed.value.authMethod : "oauth-personal";
    if (antigravityAuthUsesBrowser(instanceAuthMethod)) {
      enabledBrowserInstances += 1;
    }
  }
  return enabledBrowserInstances === 1;
}

function buildCliUsageEnvironment(
  baseEnv: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (!OMITTED_CLI_USAGE_ENV_KEYS.has(key.toUpperCase())) env[key] = value;
  }
  return {
    ...env,
    AGY_CLI_DISABLE_AUTO_UPDATE: "true",
    ...(platform === "win32" ? {} : { BROWSER: "/usr/bin/false" }),
  };
}

export const probeAntigravityCliUsageLimits = Effect.fn("AntigravityUsageLimits.probe")(
  function* (input: {
    readonly executablePath: string;
    readonly environment: NodeJS.ProcessEnv;
    readonly platform?: NodeJS.Platform;
    readonly timeout?: Duration.Input;
  }): Effect.fn.Return<ServerProviderUsageLimits, never, ChildProcessSpawner.ChildProcessSpawner> {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const checkedAt = DateTime.formatIso(yield* DateTime.now);
    const platform = input.platform ?? (yield* HostProcess.Platform);
    const env = buildCliUsageEnvironment(input.environment, platform);
    const command = ChildProcess.make(input.executablePath, ["usage", "--json"], {
      env,
      extendEnv: false,
      shell: false,
      stdin: "ignore",
      forceKillAfter: USAGE_PROBE_FORCE_KILL_AFTER,
    });

    return yield* Effect.gen(function* () {
      const child = yield* spawner.spawn(command);
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [
          collectUint8StreamText({ stream: child.stdout, maxBytes: MAX_USAGE_STDOUT_BYTES }),
          collectUint8StreamText({ stream: child.stderr, maxBytes: MAX_USAGE_STDERR_BYTES }),
          child.exitCode,
        ],
        { concurrency: "unbounded" },
      );
      if (Number(exitCode) !== 0) {
        if (UNSIGNED_OR_UNSUPPORTED_STDERR.test(stderr.text)) {
          return makeUnavailableUsageLimits({ checkedAt, reason: "unsupported" });
        }
        return makeUnavailableUsageLimits({ checkedAt, reason: "probeFailed" });
      }
      if (stdout.truncated) {
        return makeUnavailableUsageLimits({ checkedAt, reason: "probeFailed" });
      }
      const limits = decodeAntigravityCliUsageJson(stdout.text, checkedAt);
      return limits ?? makeUnavailableUsageLimits({ checkedAt, reason: "probeFailed" });
    }).pipe(
      Effect.scoped,
      Effect.timeoutOption(input.timeout ?? USAGE_PROBE_TIMEOUT),
      Effect.map(
        Option.getOrElse(() => makeUnavailableUsageLimits({ checkedAt, reason: "probeFailed" })),
      ),
      Effect.orElseSucceed(() => makeUnavailableUsageLimits({ checkedAt, reason: "probeFailed" })),
    );
  },
);
