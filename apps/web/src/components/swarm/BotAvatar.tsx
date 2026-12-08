import type { BotAvatarColor, BotAvatarShape, BotAvatarStyle } from "@samuel/contracts";
import { type CSSProperties, useId } from "react";

import { cn } from "../../lib/utils";

export type BotAvatarMood = "idle" | "happy" | "thinking" | "disabled";
export type BotAvatarMotion = "none" | "hop" | "pop";

interface BotColorPalette {
  readonly top: string;
  readonly base: string;
  readonly deep: string;
  readonly glow: string;
  readonly cheek: string;
}

const PALETTES: Record<BotAvatarColor, BotColorPalette> = {
  slate: {
    top: "#8599af",
    base: "#5f7287",
    deep: "#445466",
    glow: "rgba(95, 114, 135, 0.22)",
    cheek: "#cbd5e1",
  },
  indigo: {
    top: "#837ef0",
    base: "#5b57b6",
    deep: "#3f3b8c",
    glow: "rgba(99, 95, 209, 0.24)",
    cheek: "#f5b8d9",
  },
  teal: {
    top: "#45b3a3",
    base: "#268275",
    deep: "#195f55",
    glow: "rgba(38, 130, 117, 0.24)",
    cheek: "#a7f3d0",
  },
  amber: {
    top: "#e29a48",
    base: "#b76e24",
    deep: "#894f15",
    glow: "rgba(183, 110, 36, 0.24)",
    cheek: "#fde68a",
  },
  rose: {
    top: "#e1759a",
    base: "#b24c71",
    deep: "#833251",
    glow: "rgba(178, 76, 113, 0.24)",
    cheek: "#fecdd3",
  },
  plum: {
    top: "#b67ec7",
    base: "#835293",
    deep: "#5d3769",
    glow: "rgba(131, 82, 147, 0.24)",
    cheek: "#f5d0fe",
  },
  blue: {
    top: "#639fe0",
    base: "#386fb0",
    deep: "#244e82",
    glow: "rgba(56, 111, 176, 0.24)",
    cheek: "#bae6fd",
  },
};

const SHAPES: Record<BotAvatarShape, string> = {
  hexagon:
    "M16 2c1 0 2 .2 3 .8l8.5 5a5 5 0 0 1 2.5 4.3v7.8a5 5 0 0 1-2.5 4.3l-8.5 5a6 6 0 0 1-6 0l-8.5-5A5 5 0 0 1 2 20v-8a5 5 0 0 1 2.5-4.3l8.5-5a6 6 0 0 1 3-.7Z",
  drop: "M16 2c1.5 0 3 .9 3.9 2 4.3 4.9 9.6 10.2 9.6 16a13.5 10 0 0 1-27 0c0-5.8 5.3-11.1 9.6-16.1A5.2 5.2 0 0 1 16 2Z",
  capsule: "M13 2h6a11 11 0 0 1 11 11v6a11 11 0 0 1-11 11h-6A11 11 0 0 1 2 19v-6A11 11 0 0 1 13 2Z",
  diamond:
    "M13 3.3a4.4 4.4 0 0 1 6 0l9.7 9.7a4.4 4.4 0 0 1 0 6l-9.7 9.7a4.4 4.4 0 0 1-6 0L3.3 19a4.4 4.4 0 0 1 0-6Z",
};

export const DEFAULT_BOT_AVATAR: BotAvatarStyle = { color: "indigo", shape: "hexagon" };
export const BOT_AVATAR_COLORS = Object.keys(PALETTES) as BotAvatarColor[];
export const BOT_AVATAR_SHAPES = Object.keys(SHAPES) as BotAvatarShape[];

export function botAvatarGlowColor(color: BotAvatarColor = DEFAULT_BOT_AVATAR.color): string {
  return PALETTES[color].glow;
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

export function BotAvatar({
  avatar = DEFAULT_BOT_AVATAR,
  mood = "idle",
  interactive = false,
  motion = "none",
  gaze,
  className,
}: {
  readonly avatar?: BotAvatarStyle | undefined;
  readonly mood?: BotAvatarMood | undefined;
  readonly interactive?: boolean | undefined;
  readonly motion?: BotAvatarMotion | undefined;
  readonly gaze?: { readonly x: number; readonly y: number } | undefined;
  readonly className?: string;
}) {
  const uid = useId();
  const bodyGradientId = `${uid}-body`;
  const sheenGradientId = `${uid}-sheen`;
  const palette = PALETTES[avatar.color];
  const shapePath = SHAPES[avatar.shape];
  const faceStyle =
    gaze !== undefined
      ? ({
          "--bot-gaze-x": `${(clampUnit(gaze.x) * 2.1).toFixed(2)}px`,
          "--bot-gaze-y": `${(clampUnit(gaze.y) * 1.5).toFixed(2)}px`,
        } as CSSProperties)
      : undefined;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      data-bot-avatar=""
      data-bot-color={avatar.color}
      data-bot-shape={avatar.shape}
      data-bot-mood={mood}
      data-bot-interactive={interactive ? "true" : undefined}
      data-bot-motion={motion !== "none" ? motion : undefined}
      className={cn(
        "bot-avatar size-8 shrink-0 text-zinc-25",
        mood === "disabled" && "opacity-65 saturate-75",
        className,
      )}
    >
      <defs>
        <linearGradient id={bodyGradientId} x1="20%" y1="5%" x2="80%" y2="95%">
          <stop offset="0%" stopColor={palette.top} />
          <stop offset="52%" stopColor={palette.base} />
          <stop offset="100%" stopColor={palette.deep} />
        </linearGradient>
        <radialGradient id={sheenGradientId} cx="32%" cy="22%" r="60%">
          <stop offset="0%" stopColor="var(--color-zinc-25)" stopOpacity="0.34" />
          <stop offset="62%" stopColor="var(--color-zinc-25)" stopOpacity="0.06" />
          <stop offset="100%" stopColor="var(--color-zinc-25)" stopOpacity="0" />
        </radialGradient>
      </defs>

      <path d={shapePath} fill={`url(#${bodyGradientId})`} />
      <path d={shapePath} fill={`url(#${sheenGradientId})`} />
      <path
        d={shapePath}
        fill="none"
        stroke="var(--color-zinc-25)"
        strokeOpacity="0.22"
        strokeWidth="0.9"
      />

      <g className="bot-avatar-face" style={faceStyle}>
        {mood !== "disabled" ? (
          <>
            <ellipse
              cx="8.6"
              cy="19.3"
              rx="1.8"
              ry="1.05"
              fill={palette.cheek}
              fillOpacity={mood === "happy" ? "0.52" : "0.28"}
            />
            <ellipse
              cx="23.4"
              cy="19.3"
              rx="1.8"
              ry="1.05"
              fill={palette.cheek}
              fillOpacity={mood === "happy" ? "0.52" : "0.28"}
            />
          </>
        ) : null}

        <g className="bot-avatar-eyes">
          {mood === "happy" ? (
            <>
              <path
                d="M9.6 15.8 Q11.6 12.6 13.6 15.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.15"
                strokeLinecap="round"
              />
              <path
                d="M18.4 15.8 Q20.4 12.6 22.4 15.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.15"
                strokeLinecap="round"
              />
            </>
          ) : mood === "disabled" ? (
            <>
              <path
                d="M9.7 15.3 Q11.6 17.2 13.5 15.3"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.78"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              <path
                d="M18.5 15.3 Q20.4 17.2 22.3 15.3"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.78"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            </>
          ) : mood === "thinking" ? (
            <>
              <rect x="10.4" y="13.2" width="2.8" height="4.2" rx="1.4" fill="currentColor" />
              <rect x="19.2" y="12.3" width="2.8" height="4.2" rx="1.4" fill="currentColor" />
              <circle cx="12.2" cy="14.3" r="0.6" fill={palette.deep} fillOpacity="0.55" />
              <circle cx="21" cy="13.4" r="0.6" fill={palette.deep} fillOpacity="0.55" />
            </>
          ) : (
            <>
              <rect x="10.2" y="12.9" width="2.9" height="4.6" rx="1.45" fill="currentColor" />
              <rect x="18.9" y="12.9" width="2.9" height="4.6" rx="1.45" fill="currentColor" />
              <circle cx="11.15" cy="14.1" r="0.62" fill="var(--color-zinc-25)" fillOpacity="0.9" />
              <circle cx="19.85" cy="14.1" r="0.62" fill="var(--color-zinc-25)" fillOpacity="0.9" />
            </>
          )}
        </g>

        {mood === "happy" ? (
          <path
            d="M12.3 20.1 Q16 23.6 19.7 20.1"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        ) : mood === "thinking" ? (
          <circle
            cx="16.4"
            cy="21.4"
            r="1.45"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.82"
            strokeWidth="1.45"
          />
        ) : mood === "disabled" ? (
          <path
            d="M13.6 21.1h4.8"
            stroke="currentColor"
            strokeOpacity="0.55"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M13.2 20.7 Q16 22.7 18.8 20.7"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.82"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        )}
      </g>
    </svg>
  );
}
