import type { ComponentProps } from "react";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedSvg = withUniwind(Svg);
const SAMUEL_VIEWBOX_WIDTH = 64;
const SAMUEL_VIEWBOX_HEIGHT = 88;

export function SamuelWordmark({ height = 16, width, ...props }: ComponentProps<typeof ThemedSvg>) {
  const resolvedWidth =
    width ??
    (typeof height === "number"
      ? Math.round((height * SAMUEL_VIEWBOX_WIDTH) / SAMUEL_VIEWBOX_HEIGHT)
      : undefined);
  return (
    <ThemedSvg {...props} width={resolvedWidth} height={height} viewBox="32 20 64 88">
      <Path
        d="M 90 42 L 77 42 C 75.5 37.5 70.5 35.5 64 35.5 C 55 35.5 49.5 39 49.5 44.5 C 49.5 50.5 55.5 53.5 66.5 56 C 82 59.5 92.5 66.5 92.5 81.5 C 92.5 96 81 104 64 104 C 49.5 104 39.5 98 38 86 L 51 86 C 52.5 90.5 57.5 92.5 64 92.5 C 73 92.5 78.5 89 78.5 83.5 C 78.5 77.5 72.5 74.5 61.5 72 C 46 68.5 35.5 61.5 35.5 46.5 C 35.5 32 47 24 64 24 C 78.5 24 88.5 30 90 42 Z"
        fill="currentColor"
      />
    </ThemedSvg>
  );
}
