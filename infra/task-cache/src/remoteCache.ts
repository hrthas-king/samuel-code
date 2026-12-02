// @effect-diagnostics nodeBuiltinImport:off - Vite configuration also loads before dependency installation.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

function readJson(path: string): unknown {
  try {
    return JSON.parse(NodeFS.readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

export function remoteCacheUrl(root: string, env = process.env, home = NodeOS.homedir()) {
  if (env.VP_REMOTE_CACHE_URL) return env.VP_REMOTE_CACHE_URL;
  const config = readJson(NodePath.join(root, ".task-cache.json")) as
    | { readonly endpoint?: unknown }
    | undefined;
  if (!config || typeof config.endpoint !== "string" || !config.endpoint) return undefined;
  const credentials = readJson(
    NodePath.join(home, ".config/samuel-task-cache/credentials.json"),
  ) as
    | Readonly<Record<string, { readonly name?: unknown; readonly token?: unknown } | undefined>>
    | undefined;
  const entry = credentials?.[config.endpoint];
  if (!entry || typeof entry.name !== "string" || typeof entry.token !== "string") return undefined;
  const url = new URL(config.endpoint);
  url.username = entry.name;
  url.password = entry.token;
  return url.href;
}
