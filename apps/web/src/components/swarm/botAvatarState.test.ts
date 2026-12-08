import { BotAvatarState, type SwarmTaskStatus } from "@samuel/contracts";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { deriveBotWorkspaceState, deriveSwarmTaskBotState } from "./botAvatarState";

const isBotAvatarState = Schema.is(BotAvatarState);

describe("deriveBotWorkspaceState", () => {
  it.each([
    { flags: {}, state: "idle" },
    { flags: { listening: true }, state: "listen" },
    { flags: { listening: true, ephemeralReaction: "bounce" }, state: "bounce" },
    { flags: { listening: true, ephemeralReaction: "talk" }, state: "talk" },
    { flags: { listening: true, ephemeralReaction: "happy" }, state: "happy" },
    { flags: { listening: true, ephemeralReaction: "dash" }, state: "dash" },
    { flags: { listening: true, ephemeralReaction: "talk", sending: true }, state: "thinking" },
    {
      flags: { listening: true, ephemeralReaction: "happy", sending: true, escalating: true },
      state: "dash",
    },
  ] as const)("derives $state for $flags", ({ flags, state }) => {
    const result = deriveBotWorkspaceState(flags);
    expect(result).toBe(state);
    expect(isBotAvatarState(result)).toBe(true);
  });

  it.each(["disabled", "providerOffline", "hasError"] as const)(
    "prioritizes %s over activity and reactions",
    (flag) => {
      const result = deriveBotWorkspaceState({
        [flag]: true,
        escalating: true,
        sending: true,
        ephemeralReaction: "happy",
        listening: true,
      });
      expect(result).toBe("error");
      expect(isBotAvatarState(result)).toBe(true);
    },
  );
});

describe("deriveSwarmTaskBotState", () => {
  const expected = {
    PENDING: "idle",
    READY: "idle",
    RUNNING: "thinking",
    REVIEWING: "thinking",
    RETRYING: "thinking",
    CANCELLING: "idle",
    CANCELLED: "idle",
    COMPLETED: "happy",
    HUMAN_REVIEW: "listen",
    FAILED: "error",
    RECOVERY_REQUIRED: "error",
  } as const satisfies Record<SwarmTaskStatus, BotAvatarState>;

  it.each(Object.keys(expected) as SwarmTaskStatus[])("maps %s", (status) => {
    expect(deriveSwarmTaskBotState(status)).toBe(expected[status]);
  });
});
