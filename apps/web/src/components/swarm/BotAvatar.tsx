import {
  LEGACY_BOT_COLORS,
  LEGACY_BOT_SHAPES,
  type BotAvatarColor,
  type BotAvatarShape,
  type BotAvatarState,
  type BotAvatarStyle,
} from "@samuel/contracts";
import { type CSSProperties, useId } from "react";

import { cn } from "../../lib/utils";
import { BOT_PALETTES, BOT_SHAPES, resolveSilhouette } from "./botAvatarShapes";

export type BotAvatarMood = "idle" | "happy" | "thinking" | "disabled";
export type BotAvatarMotion = "none" | "hop" | "pop";
export type BotAvatarDetail = "compact" | "hero";

export const DEFAULT_BOT_AVATAR: BotAvatarStyle = { color: "indigo", shape: "hexagon" };
export const BOT_AVATAR_COLORS = LEGACY_BOT_COLORS;
export const BOT_AVATAR_SHAPES = LEGACY_BOT_SHAPES;

export function botAvatarGlowColor(color: BotAvatarColor = DEFAULT_BOT_AVATAR.color): string {
  return (BOT_PALETTES[color] ?? BOT_PALETTES.indigo).glow;
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function moodToState(mood: BotAvatarMood | undefined): BotAvatarState {
  switch (mood) {
    case "happy":
      return "happy";
    case "thinking":
      return "thinking";
    case "disabled":
      return "error";
    case "idle":
    case undefined:
      return "idle";
  }
}

function stateToMood(state: BotAvatarState): BotAvatarMood {
  switch (state) {
    case "happy":
      return "happy";
    case "thinking":
      return "thinking";
    case "error":
      return "disabled";
    case "idle":
    case "bounce":
    case "listen":
    case "talk":
    case "dash":
      return "idle";
  }
}

function resolveEyeConfig(
  state: BotAvatarState,
  shapeDef: (typeof BOT_SHAPES)[BotAvatarShape],
): { readonly eyeY: number; readonly transform?: string } {
  switch (state) {
    case "bounce":
      return { eyeY: shapeDef.eyeCenterY - 2.5 };
    case "listen":
      return { eyeY: shapeDef.eyeCenterY, transform: "translate(3.2, -0.4)" };
    case "thinking":
      return { eyeY: shapeDef.thinkingEyeY, transform: "translate(1.2, 0)" };
    case "talk":
      return { eyeY: shapeDef.eyeCenterY - 0.5, transform: "rotate(4 48 46)" };
    case "happy":
      return { eyeY: shapeDef.happyEyeY, transform: "rotate(-5 48 45)" };
    case "dash":
      return { eyeY: shapeDef.dashEyeY, transform: "translate(6.5, -0.5)" };
    case "error":
      return { eyeY: 57.5 };
    case "idle":
      return { eyeY: shapeDef.eyeCenterY };
  }
}

function BotAvatarEyes({ state, eyeY }: { readonly state: BotAvatarState; readonly eyeY: number }) {
  if (state === "happy") {
    return (
      <>
        <path
          d={`M 37.2 ${eyeY + 2} Q 41.2 ${eyeY - 3.8} 45.2 ${eyeY + 2}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d={`M 50.8 ${eyeY + 2} Q 54.8 ${eyeY - 3.8} 58.8 ${eyeY + 2}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </>
    );
  }

  if (state === "error") {
    return (
      <>
        <path
          d={`M 36.5 ${eyeY + 1.5} L 43.2 ${eyeY - 1.5}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.7"
          strokeLinecap="round"
        />
        <path
          d={`M 52.8 ${eyeY - 1.5} L 59.5 ${eyeY + 1.5}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.7"
          strokeLinecap="round"
        />
      </>
    );
  }

  return (
    <>
      <rect x={38.4} y={eyeY - 6} width={5.6} height={12} rx={2.8} fill="currentColor" />
      <rect x={52.0} y={eyeY - 6} width={5.6} height={12} rx={2.8} fill="currentColor" />
    </>
  );
}

const STARBURST_RAYS = [
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
] as const;

function BotAvatarHeroVfx({
  state,
  vfxColor,
}: {
  readonly state: BotAvatarState;
  readonly vfxColor: string;
}) {
  switch (state) {
    case "bounce":
      return (
        <g
          data-bot-vfx="bounce"
          className="bot-avatar-vfx bot-avatar-vfx-bounce"
          stroke={vfxColor}
          strokeLinecap="round"
        >
          <line x1={43} y1={72.8} x2={43} y2={78.5} strokeWidth={1.7} strokeOpacity={0.58} />
          <line x1={48} y1={71.5} x2={48} y2={80} strokeWidth={1.9} strokeOpacity={0.78} />
          <line x1={53} y1={72.8} x2={53} y2={78.3} strokeWidth={1.7} strokeOpacity={0.58} />
        </g>
      );
    case "listen":
      return (
        <g
          data-bot-vfx="listen"
          className="bot-avatar-vfx bot-avatar-vfx-wave"
          fill="none"
          stroke={vfxColor}
          strokeLinecap="round"
        >
          <path d="M 76.5 39.5 A 12 12 0 0 1 76.5 52.5" strokeWidth={2.3} strokeOpacity={0.88} />
          <path d="M 81.5 36.2 A 16.5 16.5 0 0 1 81.5 55.8" strokeWidth={2.1} strokeOpacity={0.6} />
          <path d="M 86.5 33.2 A 21 21 0 0 1 86.5 58.8" strokeWidth={1.9} strokeOpacity={0.34} />
        </g>
      );
    case "thinking":
      return (
        <g data-bot-vfx="thinking" className="bot-avatar-vfx bot-avatar-orbit">
          <path
            d="M 60 9.4 C 67 10.4 69 13.7 64 16.4 C 57.5 19.7 40 19.7 32.5 16.4 C 26 13.4 28.5 9.4 38 8.4"
            fill="none"
            stroke={vfxColor}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeOpacity={0.72}
          />
          <path
            d="M 60.8 6.8 L 58.2 9.4 L 61.5 11.4"
            fill="none"
            stroke={vfxColor}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={0.82}
          />
          <circle cx={38.5} cy={18} r={2.5} fill={vfxColor} />
          <circle cx={56} cy={8.4} r={1.8} fill={vfxColor} fillOpacity={0.85} />
        </g>
      );
    case "talk":
      return (
        <g
          data-bot-vfx="talk"
          className="bot-avatar-vfx bot-avatar-vfx-wave"
          fill="none"
          stroke={vfxColor}
          strokeLinecap="round"
        >
          <path d="M 20.5 37 A 16 16 0 0 0 20.5 55" strokeWidth={2.3} strokeOpacity={0.85} />
          <path d="M 16 32.5 A 22 22 0 0 0 16 59.5" strokeWidth={2.1} strokeOpacity={0.55} />
          <path d="M 11.5 28 A 28 28 0 0 0 11.5 64" strokeWidth={1.9} strokeOpacity={0.3} />
          <path d="M 75.5 37 A 16 16 0 0 1 75.5 55" strokeWidth={2.3} strokeOpacity={0.85} />
          <path d="M 80 32.5 A 22 22 0 0 1 80 59.5" strokeWidth={2.1} strokeOpacity={0.55} />
          <path d="M 84.5 28 A 28 28 0 0 1 84.5 64" strokeWidth={1.9} strokeOpacity={0.3} />
        </g>
      );
    case "happy":
      return (
        <g data-bot-vfx="happy" className="bot-avatar-vfx bot-avatar-vfx-sparkle">
          <path
            d="M 16 41.5 L 17.4 45.6 L 21.5 47 L 17.4 48.4 L 16 52.5 L 14.6 48.4 L 10.5 47 L 14.6 45.6 Z"
            fill={vfxColor}
            fillOpacity={0.85}
          />
          <g stroke={vfxColor} strokeWidth={1.9} strokeLinecap="round" strokeOpacity={0.88}>
            {STARBURST_RAYS.map(([dx, dy]) => (
              <line
                key={`${dx},${dy}`}
                x1={76.5 + dx * 4.2}
                y1={19.5 + dy * 4.2}
                x2={76.5 + dx * 7.8}
                y2={19.5 + dy * 7.8}
              />
            ))}
          </g>
          <path
            d="M 84 29.8 L 85 33 L 88.2 34 L 85 35 L 84 38.2 L 83 35 L 79.8 34 L 83 33 Z"
            fill={vfxColor}
            fillOpacity={0.68}
          />
        </g>
      );
    case "dash":
      return (
        <g data-bot-vfx="dash" className="bot-avatar-vfx bot-avatar-vfx-trail" fill={vfxColor}>
          <path d="M 9 33.5 L 25 32.3 L 25 34.7 Z" fillOpacity={0.72} />
          <path d="M 5 40.5 L 22 39.2 L 22 41.8 Z" fillOpacity={0.84} />
          <path d="M 7.5 48.5 L 23.5 47.3 L 23.5 49.7 Z" fillOpacity={0.64} />
          <path d="M 12.5 55.5 L 26 54.5 L 26 56.5 Z" fillOpacity={0.46} />
        </g>
      );
    case "error":
      return (
        <g data-bot-vfx="error" transform="rotate(14 73 27)">
          <g className="bot-avatar-vfx bot-avatar-vfx-question">
            <path
              d="M 69.2 22.8 C 69.2 19.5 72.2 17.8 75 18.2 C 77.6 18.6 79 20.6 78.6 22.8 C 78.2 25 75.5 25.8 74.2 27.6 C 73.6 28.4 73.5 29.4 73.5 30.2"
              fill="none"
              stroke={vfxColor}
              strokeWidth={3.1}
              strokeLinecap="round"
            />
            <circle cx={73.5} cy={35} r={1.9} fill={vfxColor} />
          </g>
        </g>
      );
    case "idle":
      return null;
  }
}

export function BotAvatar({
  avatar = DEFAULT_BOT_AVATAR,
  state,
  mood,
  interactive = false,
  motion = "none",
  gaze,
  detail = "compact",
  className,
}: {
  readonly avatar?: BotAvatarStyle | undefined;
  readonly state?: BotAvatarState | undefined;
  readonly mood?: BotAvatarMood | undefined;
  readonly interactive?: boolean | undefined;
  readonly motion?: BotAvatarMotion | undefined;
  readonly gaze?: { readonly x: number; readonly y: number } | undefined;
  readonly detail?: BotAvatarDetail | undefined;
  readonly className?: string;
}) {
  const uid = useId();
  const faceGradientId = `${uid}-face`;
  const shadowGradientId = `${uid}-shadow`;
  const palette = BOT_PALETTES[avatar.color] ?? BOT_PALETTES.indigo;
  const shapeDef = BOT_SHAPES[avatar.shape] ?? BOT_SHAPES.hexagon;
  const resolvedState = state ?? moodToState(mood);
  const resolvedMood = mood ?? stateToMood(resolvedState);
  const isHero = detail === "hero";
  const silhouette = resolveSilhouette(shapeDef, resolvedState);
  const eyeConfig = resolveEyeConfig(resolvedState, shapeDef);

  const poseTransform =
    resolvedState === "listen"
      ? `rotate(10 ${shapeDef.listenPivot[0]} ${shapeDef.listenPivot[1]})`
      : resolvedState === "thinking"
        ? "rotate(6 48 50)"
        : resolvedState === "error" && isHero
          ? "translate(0 8.5)"
          : undefined;

  const shadowRx =
    resolvedState === "error"
      ? 26.5
      : resolvedState === "bounce"
        ? shapeDef.shadowRx * 0.72
        : shapeDef.shadowRx;
  const shadowRy = resolvedState === "error" ? 4.3 : resolvedState === "bounce" ? 2.6 : 3.5;

  const faceStyle =
    gaze !== undefined
      ? ({
          "--bot-gaze-x": `${(clampUnit(gaze.x) * 3.8).toFixed(2)}px`,
          "--bot-gaze-y": `${(clampUnit(gaze.y) * 2.6).toFixed(2)}px`,
        } as CSSProperties)
      : undefined;

  return (
    <svg
      aria-hidden="true"
      viewBox={isHero ? "0 0 96 96" : "10 5 76 76"}
      data-bot-avatar=""
      data-bot-color={avatar.color}
      data-bot-shape={avatar.shape}
      data-bot-state={resolvedState}
      data-bot-mood={resolvedMood}
      data-bot-detail={detail}
      data-bot-interactive={interactive ? "true" : undefined}
      data-bot-motion={motion !== "none" ? motion : undefined}
      className={cn(
        "bot-avatar size-8 shrink-0 text-white",
        mood === "disabled" && state === undefined && "opacity-80 saturate-75",
        className,
      )}
    >
      <defs>
        <linearGradient id={faceGradientId} x1="20%" y1="8%" x2="82%" y2="92%">
          <stop offset="0%" stopColor={palette.top} />
          <stop offset="100%" stopColor={palette.face} />
        </linearGradient>
        {isHero ? (
          <radialGradient id={shadowGradientId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--color-black)" stopOpacity="1" />
            <stop offset="68%" stopColor="var(--color-black)" stopOpacity="0.65" />
            <stop offset="100%" stopColor="var(--color-black)" stopOpacity="0" />
          </radialGradient>
        ) : null}
      </defs>

      {isHero ? (
        <g className="bot-avatar-shadow-wrap">
          <ellipse
            data-bot-shadow=""
            cx={48}
            cy={84}
            rx={shadowRx}
            ry={shadowRy}
            fill={`url(#${shadowGradientId})`}
            className="bot-avatar-shadow"
          />
        </g>
      ) : null}

      {isHero ? <BotAvatarHeroVfx state={resolvedState} vfxColor={palette.vfx} /> : null}

      <g className="bot-avatar-rig">
        <g transform={poseTransform}>
          <path d={silhouette.bevel} fill={palette.bevel} />
          <path d={silhouette.face} fill={`url(#${faceGradientId})`} />
          {silhouette.specular ? (
            <path
              d={silhouette.specular}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.34}
              strokeWidth={2.3}
              strokeLinecap="round"
            />
          ) : null}

          <g className="bot-avatar-face" style={faceStyle}>
            <g transform={eyeConfig.transform}>
              <g className="bot-avatar-eyes">
                <BotAvatarEyes state={resolvedState} eyeY={eyeConfig.eyeY} />
              </g>
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
