import { BotId, EnvironmentId } from "@samuel/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { createBotLiveStateStore, resolveRosterBotState } from "./botLiveStateStore";

const envOne = EnvironmentId.make("env-one");
const envTwo = EnvironmentId.make("env-two");
const botAlpha = BotId.make("bot-alpha");
const botBeta = BotId.make("bot-beta");

describe("botLiveStateStore", () => {
  it("tracks scoped publisher entries per environment, deduplicates identical publishes, and releases only owned entries", () => {
    const store = createBotLiveStateStore();
    const envOneListener = vi.fn();
    const envTwoListener = vi.fn();
    const unsubOne = store.subscribe(envOne, envOneListener);
    const unsubTwo = store.subscribe(envTwo, envTwoListener);

    const initialSnapshot = store.getSnapshot(envOne);
    expect(initialSnapshot.size).toBe(0);

    const publisherA = store.createPublisher();
    const publisherB = store.createPublisher();

    publisherA.publish(envOne, [[botAlpha, { state: "listen", replayKey: 1 }]]);
    expect(envOneListener).toHaveBeenCalledTimes(1);
    expect(envTwoListener).toHaveBeenCalledTimes(0);
    const snapshotAfterA = store.getSnapshot(envOne);
    expect(snapshotAfterA.get(botAlpha)).toEqual({ state: "listen", replayKey: 1 });

    // Identical republish is a no-op with referentially stable snapshot.
    publisherA.publish(envOne, [[botAlpha, { state: "listen", replayKey: 1 }]]);
    expect(envOneListener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot(envOne)).toBe(snapshotAfterA);

    publisherB.publish(envOne, [[botBeta, { state: "talk", replayKey: 2 }]]);
    expect(envOneListener).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot(envOne).get(botAlpha)).toEqual({ state: "listen", replayKey: 1 });
    expect(store.getSnapshot(envOne).get(botBeta)).toEqual({ state: "talk", replayKey: 2 });

    // Releasing publisherA leaves publisherB's entries intact.
    publisherA.release();
    expect(envOneListener).toHaveBeenCalledTimes(3);
    expect(store.getSnapshot(envOne).has(botAlpha)).toBe(false);
    expect(store.getSnapshot(envOne).get(botBeta)).toEqual({ state: "talk", replayKey: 2 });

    // Moving publisherB to envTwo cleanly clears its old envOne entry.
    publisherB.publish(envTwo, [[botBeta, { state: "happy", replayKey: 3 }]]);
    expect(envOneListener).toHaveBeenCalledTimes(4);
    expect(envTwoListener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot(envOne).size).toBe(0);
    expect(store.getSnapshot(envTwo).get(botBeta)).toEqual({ state: "happy", replayKey: 3 });

    publisherB.release();
    expect(envTwoListener).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot(envTwo).size).toBe(0);

    unsubOne();
    unsubTwo();
  });

  it("resolves same-bot collisions across active scopes by state priority and cleans up empty publishes", () => {
    const store = createBotLiveStateStore();
    const publisherA = store.createPublisher();
    const publisherB = store.createPublisher();

    publisherA.publish(envOne, [[botAlpha, { state: "listen", replayKey: 1 }]]);
    publisherB.publish(envOne, [[botAlpha, { state: "thinking", replayKey: 2 }]]);
    expect(store.getSnapshot(envOne).get(botAlpha)).toEqual({ state: "thinking", replayKey: 2 });

    // Publishing empty entries releases that scope cleanly.
    publisherB.publish(envOne, []);
    expect(store.getSnapshot(envOne).get(botAlpha)).toEqual({ state: "listen", replayKey: 1 });

    publisherA.release();
    expect(store.getSnapshot(envOne).size).toBe(0);
  });
});

describe("resolveRosterBotState", () => {
  it("gives disabled and providerOffline highest precedence over live workspace activity", () => {
    expect(
      resolveRosterBotState({
        disabled: true,
        providerOffline: false,
        liveWorkspaceState: "talk",
      }),
    ).toBe("error");

    for (const activeState of ["listen", "thinking", "talk", "happy", "dash", "bounce"] as const) {
      expect(
        resolveRosterBotState({
          disabled: false,
          providerOffline: true,
          liveWorkspaceState: activeState,
        }),
      ).toBe("error");
    }

    expect(
      resolveRosterBotState({
        disabled: false,
        providerOffline: true,
        liveWorkspaceState: "idle",
      }),
    ).toBe("error");

    expect(
      resolveRosterBotState({
        disabled: false,
        providerOffline: false,
        liveWorkspaceState: "listen",
      }),
    ).toBe("listen");

    expect(
      resolveRosterBotState({
        disabled: false,
        providerOffline: false,
        liveWorkspaceState: "idle",
      }),
    ).toBe("idle");

    expect(
      resolveRosterBotState({
        disabled: false,
        providerOffline: false,
        liveWorkspaceState: undefined,
      }),
    ).toBe("idle");
  });
});
