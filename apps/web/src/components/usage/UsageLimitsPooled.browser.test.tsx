import {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@samuel/contracts";
import { CHATGPT_USAGE_URL } from "@samuel/shared/usageLimits";
import { describe, expect, it } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { UsageLimitsPooled } from "./UsageLimitsPooled";

const checkedAt = "2026-10-25T16:00:00.000Z";

function managedChatGpt(instanceId: string, displayName: string): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(instanceId),
    driver: ProviderDriverKind.make("codex"),
    displayName,
    enabled: true,
    installed: true,
    version: "0.164.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt,
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits: {
      checkedAt,
      windows: [],
      unavailable: { reason: "unsupported", message: "Track usage in ChatGPT." },
      externalUsage: { label: "ChatGPT usage", url: CHATGPT_USAGE_URL },
    },
  };
}

describe("UsageLimitsPooled ChatGPT usage card", () => {
  it("names the managed connections it covers", async () => {
    const presentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [
              managedChatGpt("chatgpt_work", "ChatGPT Work"),
              managedChatGpt("chatgpt_personal", "ChatGPT Personal"),
            ],
          },
        },
      ],
    ]);
    await using screen = await render(
      <UsageLimitsPooled presentations={presentations} now={Date.parse(checkedAt)} />,
    );

    await expect
      .element(screen.getByText("ChatGPT Work on Desk, ChatGPT Personal on Desk"))
      .toBeVisible();
    await expect
      .element(screen.getByText("View usage in ChatGPT with your connected account."))
      .toBeVisible();
  });
});

it("explains local history when an enabled Antigravity connection has no live limits", async () => {
  const { usageLimits: _limits, ...account } = managedChatGpt("antigravity", "Antigravity");
  const antigravity = { ...account, driver: ProviderDriverKind.make("antigravity") };
  const presentations = (enabled: boolean) =>
    new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: { providers: [{ ...antigravity, enabled }] },
        },
      ],
    ]);

  await using screen = await render(
    <UsageLimitsPooled presentations={presentations(true)} now={Date.parse(checkedAt)} />,
  );
  await expect.element(screen.getByRole("heading", { name: "Antigravity" })).toBeVisible();
  await expect.element(screen.getByText(/reads history from local Antigravity/)).toBeVisible();

  await screen.rerender(
    <UsageLimitsPooled presentations={presentations(false)} now={Date.parse(checkedAt)} />,
  );
  await expect
    .element(screen.getByRole("heading", { name: "Antigravity" }))
    .not.toBeInTheDocument();
});

it("renders pooled bars and local CLI attribution when Antigravity reports live limits", async () => {
  const antigravity: ServerProvider = {
    ...managedChatGpt("antigravity", "Antigravity"),
    driver: ProviderDriverKind.make("antigravity"),
    usageLimits: {
      checkedAt,
      windows: [
        {
          id: "gemini-5h",
          kind: "session",
          label: "Gemini Models · 5h",
          usedPercent: 6,
          windowDurationMins: 300,
          resetsAt: "2026-10-25T19:00:00.000Z",
        },
        {
          id: "gemini-weekly",
          kind: "weekly",
          label: "Gemini Models · Weekly",
          usedPercent: 4,
          windowDurationMins: 10080,
          resetsAt: "2026-11-01T16:00:00.000Z",
        },
      ],
    },
  };
  const presentations = new Map([
    [
      EnvironmentId.make("desk"),
      {
        entry: { target: { label: "Desk" } },
        serverConfig: { providers: [antigravity] },
      },
    ],
  ]);

  await using screen = await render(
    <UsageLimitsPooled presentations={presentations} now={Date.parse(checkedAt)} />,
  );
  await expect.element(screen.getByRole("heading", { name: "Antigravity" })).toBeVisible();
  await expect.element(screen.getByText("Gemini Models · 5h")).toBeVisible();
  await expect.element(screen.getByText("94%").first()).toBeVisible();
  await expect
    .element(screen.getByText(/Live quota is read from the local Antigravity CLI account/))
    .toBeVisible();
  await expect
    .element(screen.getByText(/reads history from local Antigravity/))
    .not.toBeInTheDocument();

  // Withdrawing limits via bare unsupported restores the Antigravity history explanation instead of an empty state.
  const withdrawnPresentations = new Map([
    [
      EnvironmentId.make("desk"),
      {
        entry: { target: { label: "Desk" } },
        serverConfig: {
          providers: [
            {
              ...antigravity,
              usageLimits: {
                checkedAt,
                windows: [],
                unavailable: { reason: "unsupported" as const },
              },
            },
          ],
        },
      },
    ],
  ]);
  await screen.rerender(
    <UsageLimitsPooled presentations={withdrawnPresentations} now={Date.parse(checkedAt)} />,
  );
  await expect.element(screen.getByText(/reads history from local Antigravity/)).toBeVisible();
});

describe("UsageLimitsPooled next refill", () => {
  it("skips elapsed resets while waiting for refreshed account data", async () => {
    function account(instanceId: string, usedPercent: number, resetsAt: string): ServerProvider {
      return {
        ...managedChatGpt(instanceId, instanceId),
        usageLimits: {
          checkedAt,
          windows: [{ id: "weekly", label: "Weekly", kind: "weekly", usedPercent, resetsAt }],
        },
      };
    }
    const presentations = new Map([
      [
        EnvironmentId.make("desk"),
        {
          entry: { target: { label: "Desk" } },
          serverConfig: {
            providers: [
              account("Work", 20, "2026-10-25T17:00:00.000Z"),
              account("Personal", 60, "2026-10-25T18:00:00.000Z"),
            ],
          },
        },
      ],
    ]);
    await using screen = await render(
      <UsageLimitsPooled presentations={presentations} now={Date.parse("2026-10-25T17:30:00Z")} />,
    );
    await expect.element(screen.getByText("↻ +30%", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("↻ +30% in 30m")).toBeVisible();

    await screen.rerender(
      <UsageLimitsPooled presentations={presentations} now={Date.parse("2026-10-25T18:00:00Z")} />,
    );
    await expect.element(screen.getByText(/^↻ \+\d+%$/)).not.toBeInTheDocument();
  });
});
