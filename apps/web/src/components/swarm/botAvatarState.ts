import type { BotAvatarState, SwarmTaskStatus } from "@samuel/contracts";

export function deriveBotWorkspaceState({
  disabled,
  providerOffline,
  hasError,
  escalating,
  sending,
  ephemeralReaction,
  listening,
}: {
  readonly disabled?: boolean;
  readonly providerOffline?: boolean;
  readonly hasError?: boolean;
  readonly escalating?: boolean;
  readonly sending?: boolean;
  readonly ephemeralReaction?: "bounce" | "talk" | "happy" | "dash" | undefined;
  readonly listening?: boolean;
}): BotAvatarState {
  if (disabled || providerOffline || hasError) return "error";
  if (escalating) return "dash";
  if (sending) return "thinking";
  if (ephemeralReaction !== undefined) return ephemeralReaction;
  if (listening) return "listen";
  return "idle";
}

const SWARM_TASK_BOT_STATES: Record<SwarmTaskStatus, BotAvatarState> = {
  PENDING: "idle",
  READY: "idle",
  RUNNING: "thinking",
  REVIEWING: "thinking",
  RETRYING: "thinking",
  // Cancellation is an intentional stop and uses the resting state.
  CANCELLING: "idle",
  CANCELLED: "idle",
  COMPLETED: "happy",
  HUMAN_REVIEW: "listen",
  FAILED: "error",
  RECOVERY_REQUIRED: "error",
};

export function deriveSwarmTaskBotState(status: SwarmTaskStatus): BotAvatarState {
  return SWARM_TASK_BOT_STATES[status];
}
