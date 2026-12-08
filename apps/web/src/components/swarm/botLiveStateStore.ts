import type { BotAvatarState, BotId, EnvironmentId } from "@samuel/contracts";
import { useSyncExternalStore } from "react";

export interface BotLiveStateEntry {
  readonly state: BotAvatarState;
  readonly replayKey: number;
}

export type BotLiveStateEntriesInput =
  | ReadonlyMap<BotId, BotLiveStateEntry>
  | ReadonlyArray<readonly [BotId, BotLiveStateEntry]>;

export interface BotLiveStatePublisher {
  publish(environmentId: EnvironmentId, entries: BotLiveStateEntriesInput): void;
  release(): void;
}

export interface BotLiveStateStore {
  createPublisher(): BotLiveStatePublisher;
  getSnapshot(environmentId: EnvironmentId): ReadonlyMap<BotId, BotLiveStateEntry>;
  subscribe(environmentId: EnvironmentId, listener: () => void): () => void;
}

const EMPTY_BOT_LIVE_STATES: ReadonlyMap<BotId, BotLiveStateEntry> = new Map();
const NOOP_UNSUBSCRIBE = () => {};

const LIVE_WORKSPACE_STATE_PRIORITY: Record<BotAvatarState, number> = {
  idle: 0,
  listen: 1,
  happy: 2,
  bounce: 3,
  talk: 4,
  thinking: 5,
  dash: 6,
  error: 7,
};

function areEntryMapsEqual(
  a: ReadonlyMap<BotId, BotLiveStateEntry> | undefined,
  b: ReadonlyMap<BotId, BotLiveStateEntry>,
): boolean {
  if (a === undefined) return b.size === 0;
  if (a.size !== b.size) return false;
  for (const [botId, entryA] of a) {
    const entryB = b.get(botId);
    if (!entryB || entryB.state !== entryA.state || entryB.replayKey !== entryA.replayKey) {
      return false;
    }
  }
  return true;
}

function normalizeEntries(
  entries: BotLiveStateEntriesInput,
): ReadonlyMap<BotId, BotLiveStateEntry> {
  if (entries instanceof Map) {
    return new Map(entries);
  }
  return new Map(entries);
}

export function createBotLiveStateStore(): BotLiveStateStore {
  const snapshots = new Map<EnvironmentId, ReadonlyMap<BotId, BotLiveStateEntry>>();
  const scopesByEnv = new Map<EnvironmentId, Map<symbol, ReadonlyMap<BotId, BotLiveStateEntry>>>();
  const scopeEnv = new Map<symbol, EnvironmentId>();
  const listenersByEnv = new Map<EnvironmentId, Set<() => void>>();

  const notify = (environmentId: EnvironmentId) => {
    const listeners = listenersByEnv.get(environmentId);
    if (!listeners) return;
    for (const listener of listeners) {
      listener();
    }
  };

  const recomputeEnvironment = (environmentId: EnvironmentId) => {
    const scopes = scopesByEnv.get(environmentId);
    if (!scopes || scopes.size === 0) {
      scopesByEnv.delete(environmentId);
      if (snapshots.delete(environmentId)) {
        notify(environmentId);
      }
      return;
    }

    const next = new Map<BotId, BotLiveStateEntry>();
    for (const scopeEntries of scopes.values()) {
      for (const [botId, candidate] of scopeEntries) {
        const existing = next.get(botId);
        if (!existing) {
          next.set(botId, candidate);
          continue;
        }
        const candidatePriority = LIVE_WORKSPACE_STATE_PRIORITY[candidate.state];
        const existingPriority = LIVE_WORKSPACE_STATE_PRIORITY[existing.state];
        if (
          candidatePriority > existingPriority ||
          (candidatePriority === existingPriority && candidate.replayKey > existing.replayKey)
        ) {
          next.set(botId, candidate);
        }
      }
    }

    const prev = snapshots.get(environmentId);
    if (areEntryMapsEqual(prev, next)) return;
    if (next.size === 0) {
      snapshots.delete(environmentId);
    } else {
      snapshots.set(environmentId, next);
    }
    notify(environmentId);
  };

  const releaseScope = (scope: symbol) => {
    const previousEnv = scopeEnv.get(scope);
    if (!previousEnv) return;
    scopeEnv.delete(scope);
    const scopes = scopesByEnv.get(previousEnv);
    if (scopes && scopes.delete(scope)) {
      recomputeEnvironment(previousEnv);
    }
  };

  const publishScope = (
    scope: symbol,
    environmentId: EnvironmentId,
    entriesInput: BotLiveStateEntriesInput,
  ) => {
    const entries = normalizeEntries(entriesInput);
    if (entries.size === 0) {
      releaseScope(scope);
      return;
    }

    const previousEnv = scopeEnv.get(scope);
    if (previousEnv && previousEnv !== environmentId) {
      releaseScope(scope);
    }

    let scopes = scopesByEnv.get(environmentId);
    if (!scopes) {
      scopes = new Map();
      scopesByEnv.set(environmentId, scopes);
    }

    if (areEntryMapsEqual(scopes.get(scope), entries)) {
      return;
    }

    scopes.set(scope, entries);
    scopeEnv.set(scope, environmentId);
    recomputeEnvironment(environmentId);
  };

  return {
    createPublisher() {
      const scope = Symbol("bot-live-state-scope");
      return {
        publish(environmentId, entries) {
          publishScope(scope, environmentId, entries);
        },
        release() {
          releaseScope(scope);
        },
      };
    },
    getSnapshot(environmentId) {
      return snapshots.get(environmentId) ?? EMPTY_BOT_LIVE_STATES;
    },
    subscribe(environmentId, listener) {
      let listeners = listenersByEnv.get(environmentId);
      if (!listeners) {
        listeners = new Set();
        listenersByEnv.set(environmentId, listeners);
      }
      listeners.add(listener);
      return () => {
        const currentListeners = listenersByEnv.get(environmentId);
        if (!currentListeners) return;
        currentListeners.delete(listener);
        if (currentListeners.size === 0) {
          listenersByEnv.delete(environmentId);
        }
      };
    },
  };
}

const botLiveStateStore = createBotLiveStateStore();

export function createBotLiveStatePublisher(
  store: BotLiveStateStore = botLiveStateStore,
): BotLiveStatePublisher {
  return store.createPublisher();
}

export function useEnvironmentBotLiveStates(
  environmentId: EnvironmentId | null,
  store: BotLiveStateStore = botLiveStateStore,
): ReadonlyMap<BotId, BotLiveStateEntry> {
  return useSyncExternalStore(
    (onStoreChange) =>
      environmentId === null ? NOOP_UNSUBSCRIBE : store.subscribe(environmentId, onStoreChange),
    () => (environmentId === null ? EMPTY_BOT_LIVE_STATES : store.getSnapshot(environmentId)),
    () => EMPTY_BOT_LIVE_STATES,
  );
}

export function resolveRosterBotState({
  disabled,
  providerOffline,
  liveWorkspaceState,
}: {
  readonly disabled?: boolean;
  readonly providerOffline?: boolean;
  readonly liveWorkspaceState?: BotAvatarState | undefined;
}): BotAvatarState {
  if (disabled || providerOffline) return "error";
  if (liveWorkspaceState !== undefined && liveWorkspaceState !== "idle") {
    return liveWorkspaceState;
  }
  return "idle";
}
