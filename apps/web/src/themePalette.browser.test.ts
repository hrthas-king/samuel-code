import { converter } from "culori/fn";
import { describe, expect, it } from "vite-plus/test";

import "~/index.css";
import { syncBrowserChromeTheme } from "./hooks/useTheme";
import { applyThemePalette, getStandardThemeColors } from "./themePalette";

const toRgb = converter("rgb");

function channels(value: string): number[] {
  const { r, g, b } = toRgb(value)!;
  return [r, g, b].map((channel) => Math.round(channel * 255));
}

function paintedChannels(variable: string, parent = document.body): number[] {
  const probe = document.createElement("div");
  probe.style.backgroundColor = `var(${variable})`;
  parent.append(probe);
  try {
    return channels(getComputedStyle(probe).backgroundColor);
  } finally {
    probe.remove();
  }
}

describe("standard painted theme colors", () => {
  it.each(["light", "dark"] as const)(
    "matches the %s workspace, sidebar, and browser chrome to the palette",
    (appearance) => {
      const root = document.documentElement;
      const sidebar = document.createElement("aside");
      sidebar.dataset.appSidebar = "";
      const main = document.createElement("main");
      main.dataset.slot = "sidebar-inset";
      main.style.backgroundColor = "var(--background)";
      document.body.append(sidebar, main);
      try {
        applyThemePalette("system", appearance);
        root.classList.toggle("dark", appearance === "dark");
        const colors = getStandardThemeColors(appearance);
        for (const [variable, role] of [
          ["--background", "canvas"],
          ["--app-chrome-background", "chrome"],
          ["--toolbar-background", "toolbar"],
          ["--toolbar-border", "toolbarBorder"],
          ["--toolbar-control", "toolbarControl"],
          ["--toolbar-control-hover", "toolbarControlHover"],
          ["--card", "surface"],
          ["--surface-raised", "surfaceRaised"],
          ["--popover", "surfaceOverlay"],
          ["--foreground", "text"],
          ["--muted-foreground", "textMuted"],
          ["--border", "border"],
          ["--input", "input"],
          ["--primary", "accent"],
          ["--message-surface", "messageSurface"],
          ["--code-background", "codeBackground"],
          ["--terminal-background", "terminalBackground"],
        ] as const) {
          expect(paintedChannels(variable), role).toEqual(channels(colors[role]));
        }
        for (const [variable, role] of [
          ["--background", "sidebar"],
          ["--sidebar", "sidebar"],
          ["--sidebar-control-surface", "sidebarControlSurface"],
          ["--sidebar-row-hover", "sidebarRowHover"],
          ["--sidebar-row-active", "sidebarRowActive"],
          ["--sidebar-row-selected", "sidebarRowSelected"],
          ["--sidebar-foreground", "sidebarForeground"],
          ["--sidebar-muted-foreground", "sidebarMutedForeground"],
          ["--sidebar-border", "sidebarBorder"],
        ] as const) {
          expect(paintedChannels(variable, sidebar), role).toEqual(channels(colors[role]));
        }
        syncBrowserChromeTheme();
        expect(channels(getComputedStyle(main).backgroundColor)).toEqual(channels(colors.canvas));
        expect(channels(root.style.backgroundColor)).toEqual(channels(colors.chrome));
        expect(channels(document.body.style.backgroundColor)).toEqual(channels(colors.chrome));
      } finally {
        sidebar.remove();
        main.remove();
        root.classList.remove("dark");
        applyThemePalette("system", "light");
        syncBrowserChromeTheme();
      }
    },
  );
});

it.each([
  ["obsidian", "dark", [9, 9, 11], [14, 14, 17]],
  ["warm-alabaster", "light", [238, 233, 223], [231, 225, 213]],
] as const)("paints the canvas and sidebar for %s", (theme, appearance, canvas, sidebar) => {
  const root = document.documentElement;
  try {
    applyThemePalette(theme, appearance);
    expect(root.dataset.themeId).toBe(theme);
    expect(paintedChannels("--background")).toEqual(canvas);
    expect(paintedChannels("--sidebar")).toEqual(sidebar);
  } finally {
    applyThemePalette("system", "light");
  }
});
