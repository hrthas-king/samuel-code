import type { BotAvatarColor, BotAvatarShape, BotAvatarStyle } from "@samuel/contracts";

import { cn } from "../../lib/utils";

const COLORS: Record<BotAvatarColor, string> = {
  slate: "#607286",
  indigo: "#5b57a9",
  teal: "#267f72",
  amber: "#a56525",
  rose: "#ab4e70",
  plum: "#80538c",
  blue: "#386da8",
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
export const BOT_AVATAR_COLORS = Object.keys(COLORS) as BotAvatarColor[];
export const BOT_AVATAR_SHAPES = Object.keys(SHAPES) as BotAvatarShape[];

export function BotAvatar({
  avatar = DEFAULT_BOT_AVATAR,
  className,
}: {
  readonly avatar?: BotAvatarStyle | undefined;
  readonly className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      className={cn("size-8 shrink-0 text-zinc-25", className)}
    >
      <path d={SHAPES[avatar.shape]} fill={COLORS[avatar.color]} />
      <path d="M11.5 13.5v3m9-3v3" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="M14 21h4"
        stroke="currentColor"
        strokeOpacity=".6"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}
