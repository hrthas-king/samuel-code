import { assert, it } from "@effect/vitest";

import {
  repositoryPathFromRemoteUrl,
  transportSafeSourceControlErrorValue,
} from "./SourceControlProvider.ts";

it("removes URL credentials, query parameters, and fragments from error transport values", () => {
  assert.strictEqual(
    transportSafeSourceControlErrorValue(
      "https://user:secret@example.test/org/repo/pull/42?token=secret#discussion",
    ),
    "https://example.test/org/repo/pull/42",
  );
});

it.each([
  ["git@github.com:Samuel/samuel.git", "Samuel/samuel"],
  ["git@github.com:/Samuel/samuel.git", "Samuel/samuel"],
  ["github.com:Samuel/samuel.git", "Samuel/samuel"],
  ["github.com:/Samuel/samuel.git", "Samuel/samuel"],
  ["gitlab.com:Samuel/platform/samuel", "Samuel/platform/samuel"],
  ["hg::user@host:Owner/Repo.git", null],
  ["https://github.com/Samuel/samuel.git", "Samuel/samuel"],
  ["https://github.com/Samuel/samuel.git?view=compact", "Samuel/samuel"],
  ["https://github.com/Samuel/samuel.git#section", "Samuel/samuel"],
  ["C:/repos/samuel", null],
  ["file:///tmp/Samuel/samuel.git", null],
])("reads the repository path of %s", (remoteUrl, expected) => {
  assert.strictEqual(repositoryPathFromRemoteUrl(remoteUrl), expected);
});
