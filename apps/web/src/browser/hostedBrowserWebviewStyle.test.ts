import { describe, expect, it } from "vite-plus/test";

import { resolveHostedBrowserWebviewWrapperStyle } from "./hostedBrowserWebviewStyle";

const hiddenSize = { width: 1280, height: 800 };

describe("resolveHostedBrowserWebviewWrapperStyle", () => {
  it("keeps a capture-active guest drawn but unseen behind translucent themes", () => {
    const style = resolveHostedBrowserWebviewWrapperStyle({
      active: false,
      renderingActive: true,
      rect: null,
      hiddenSize,
    });
    expect(style).toMatchObject({ left: 0, top: 0, zIndex: -1, visibility: "visible" });
    expect(style.opacity).toBeGreaterThan(0);
    expect(style.opacity).toBeLessThan(0.05);
  });

  it("supports both numeric and per-corner border radii when active", () => {
    const rect = { x: 10, y: 20, width: 400, height: 300 };
    expect(
      resolveHostedBrowserWebviewWrapperStyle({
        active: true,
        renderingActive: true,
        rect,
        hiddenSize,
        cornerRadius: 14,
      }).borderRadius,
    ).toBe(14);

    expect(
      resolveHostedBrowserWebviewWrapperStyle({
        active: true,
        renderingActive: true,
        rect,
        hiddenSize,
        cornerRadius: { topLeft: 0, topRight: 0, bottomRight: 15, bottomLeft: 15 },
      }).borderRadius,
    ).toBe("0px 0px 15px 15px");

    expect(
      resolveHostedBrowserWebviewWrapperStyle({
        active: true,
        renderingActive: true,
        rect,
        hiddenSize,
        cornerRadius: { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 },
      }).borderRadius,
    ).toBeUndefined();
  });
});
