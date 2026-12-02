import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { parseSamuelProjectFile, SamuelProjectFileFromJson } from "./samuelProjectFile.ts";

const decodeJson = Schema.decodeUnknownSync(SamuelProjectFileFromJson);

describe("SamuelProjectFileFromJson", () => {
  it("decodes lenient JSONC with comments and trailing commas", () => {
    const decoded = decodeJson(`{
      // team scripts
      "iconPath": "assets/logo.svg",
      "scripts": [
        { "name": "Dev", "command": "pnpm dev", "stopOnSettle": true, },
      ],
    }`);

    expect(decoded.iconPath).toBe("assets/logo.svg");
    expect(decoded.scripts?.[0]).toEqual({ name: "Dev", command: "pnpm dev", stopOnSettle: true });
  });
});

describe("parseSamuelProjectFile", () => {
  it("reads project defaults from JSONC with a URL in a block comment", () => {
    expect(
      parseSamuelProjectFile(`{
        /* See https://samuel.local/schema/samuel.json */
        "defaultThreadEnvMode": "worktree"
      }`),
    ).toEqual({ defaultThreadEnvMode: "worktree" });
  });
});
