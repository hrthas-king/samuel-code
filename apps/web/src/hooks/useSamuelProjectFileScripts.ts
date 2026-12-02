import {
  SAMUEL_PROJECT_FILE_NAME,
  type EnvironmentId,
  type SamuelProjectFile,
  type SamuelProjectFileScript,
} from "@samuel/contracts";
import { parseSamuelProjectFile } from "@samuel/shared/samuelProjectFile";

import { useProjectFileQuery } from "~/components/files/projectFilesQueryState";

const NO_SCRIPTS: ReadonlyArray<SamuelProjectFileScript> = [];

export interface SamuelProjectFileState {
  status: "loading" | "missing" | "invalid" | "valid";
  file: SamuelProjectFile | null;
  scripts: ReadonlyArray<SamuelProjectFileScript>;
  refresh: () => void;
}

export function useSamuelProjectFileState(
  environmentId: EnvironmentId,
  cwd: string | null,
): SamuelProjectFileState {
  const query = useProjectFileQuery(
    environmentId,
    cwd ?? "",
    SAMUEL_PROJECT_FILE_NAME,
    cwd !== null,
  );
  const contents = query.data && !query.data.truncated ? query.data.contents : null;
  const isPending = query.isPending;
  const refresh = query.refresh;
  if (contents === null) {
    return {
      status: isPending ? "loading" : "missing",
      file: null,
      scripts: NO_SCRIPTS,
      refresh,
    } as const;
  }
  const file = parseSamuelProjectFile(contents);
  if (file === null) {
    return { status: "invalid", file: null, scripts: NO_SCRIPTS, refresh } as const;
  }
  return { status: "valid", file, scripts: file.scripts ?? NO_SCRIPTS, refresh } as const;
}
