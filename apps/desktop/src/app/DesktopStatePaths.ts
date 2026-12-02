import * as Option from "effect/Option";

export type JoinPath = (first: string, ...segments: string[]) => string;

function normalizeConfiguredBaseDir(samuelHome: Option.Option<string>): Option.Option<string> {
  if (Option.isNone(samuelHome)) {
    return Option.none();
  }
  const trimmed = samuelHome.value.trim();
  return trimmed.length > 0 ? Option.some(trimmed) : Option.none();
}

export function resolveDesktopBaseDir(input: {
  readonly homeDirectory: string;
  readonly joinPath: JoinPath;
  readonly samuelHome: Option.Option<string>;
}): string {
  return Option.getOrElse(normalizeConfiguredBaseDir(input.samuelHome), () =>
    input.joinPath(input.homeDirectory, ".samuel"),
  );
}

export function resolveDesktopStateDir(input: {
  readonly baseDir: string;
  readonly isDevelopment: boolean;
  readonly joinPath: JoinPath;
  readonly samuelHome: Option.Option<string>;
}): string {
  const useDevSubdir =
    input.isDevelopment && Option.isNone(normalizeConfiguredBaseDir(input.samuelHome));
  return input.joinPath(input.baseDir, useDevSubdir ? "dev" : "userdata");
}
