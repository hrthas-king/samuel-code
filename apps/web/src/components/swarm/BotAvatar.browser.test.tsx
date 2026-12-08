import {
  BotAvatarColor,
  BotAvatarShape,
  BotAvatarState,
  MINIMALIST_BOT_AVATAR_PRESETS,
} from "@samuel/contracts";
import { expect, it } from "vite-plus/test";
import { cdp, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { BotAvatar, botAvatarGlowColor, type BotAvatarMood } from "./BotAvatar";

const ALL_COLORS = BotAvatarColor.literals;
const ALL_SHAPES = BotAvatarShape.literals;
const ALL_STATES = BotAvatarState.literals;

function parseViewBox(svg: SVGSVGElement) {
  const [x = 0, y = 0, width = 0, height = 0] = (svg.getAttribute("viewBox") ?? "")
    .trim()
    .split(/\s+/)
    .map(Number);
  return { minX: x, minY: y, width, height, maxX: x + width, maxY: y + height };
}

function rectToViewBoxBounds(svg: SVGSVGElement, rect: DOMRect, strokeMargin = 0) {
  const vb = parseViewBox(svg);
  const svgRect = svg.getBoundingClientRect();
  const scaleX = vb.width / svgRect.width;
  const scaleY = vb.height / svgRect.height;
  return {
    minX: vb.minX + (rect.left - svgRect.left) * scaleX - strokeMargin,
    minY: vb.minY + (rect.top - svgRect.top) * scaleY - strokeMargin,
    maxX: vb.minX + (rect.right - svgRect.left) * scaleX + strokeMargin,
    maxY: vb.minY + (rect.bottom - svgRect.top) * scaleY + strokeMargin,
  };
}

function sampleCssAnimationBounds(
  svg: SVGSVGElement,
  target: Element,
  strokeMargin = 0,
  measureElements?: readonly Element[],
): ReadonlyArray<{
  readonly offset: number;
  readonly bounds: { minX: number; minY: number; maxX: number; maxY: number };
}> {
  const animations = target.getAnimations();
  expect(animations.length).toBeGreaterThan(0);
  const anim = animations[0]!;
  expect(anim.effect).toBeInstanceOf(KeyframeEffect);
  const effect = anim.effect as KeyframeEffect;
  const duration = Number(effect.getComputedTiming().duration ?? 0);
  expect(duration).toBeGreaterThan(0);

  const targets = measureElements && measureElements.length > 0 ? measureElements : [target];
  anim.pause();
  effect.updateTiming({ iterations: 1, fill: "both" });
  const keyframes = effect.getKeyframes();
  expect(keyframes.length).toBeGreaterThanOrEqual(2);
  const samples = keyframes.map((keyframe) => {
    const offset = keyframe.computedOffset ?? 0;
    anim.currentTime = offset * duration;
    const rects = targets.map((el) =>
      rectToViewBoxBounds(svg, el.getBoundingClientRect(), strokeMargin),
    );
    return {
      offset,
      bounds: {
        minX: Math.min(...rects.map((b) => b.minX)),
        minY: Math.min(...rects.map((b) => b.minY)),
        maxX: Math.max(...rects.map((b) => b.maxX)),
        maxY: Math.max(...rects.map((b) => b.maxY)),
      },
    };
  });
  return samples;
}

it("renders all 7 minimalist presets, all shapes, and all colors with unique defs IDs and zero filters", async () => {
  const combinations = [
    ...MINIMALIST_BOT_AVATAR_PRESETS.map((avatar) => ({
      key: `preset-${avatar.color}-${avatar.shape}`,
      avatar,
      detail: "hero" as const,
    })),
    ...ALL_COLORS.map((color, index) => {
      const shape = ALL_SHAPES[index % ALL_SHAPES.length]!;
      return {
        key: `palette-${color}-${shape}`,
        avatar: { color, shape },
        detail: "compact" as const,
      };
    }),
  ];

  // Pure SVG presentation component; no router links or navigation hooks.
  await using screen = await render(
    <div>
      {combinations.map(({ key, avatar, detail }) => (
        <BotAvatar key={key} avatar={avatar} detail={detail} />
      ))}
    </div>,
    { router: false },
  );

  const svgs = [...screen.container.querySelectorAll<SVGSVGElement>("svg[data-bot-avatar]")];
  expect(svgs).toHaveLength(combinations.length);
  expect(screen.container.querySelectorAll("filter")).toHaveLength(0);

  const gradientIds = [...screen.container.querySelectorAll("defs [id]")].map((el) => el.id);
  expect(gradientIds.length).toBeGreaterThanOrEqual(combinations.length);
  expect(new Set(gradientIds).size).toBe(gradientIds.length);

  for (const [index, svg] of svgs.entries()) {
    const expected = combinations[index]!;
    expect(svg).toHaveAttribute("data-bot-color", expected.avatar.color);
    expect(svg).toHaveAttribute("data-bot-shape", expected.avatar.shape);
    expect(svg.querySelectorAll(".bot-avatar-face ellipse")).toHaveLength(0);
    expect(svg.querySelectorAll(".bot-avatar-rig path").length).toBeGreaterThanOrEqual(2);
  }
});

it("switches viewBox, shadow, VFX, eye geometry, and body silhouettes across compact and hero modes", async () => {
  // Pure SVG presentation component; no router links or navigation hooks.
  await using screen = await render(
    <div>
      <div data-compact-grid="">
        {ALL_STATES.map((state) => (
          <BotAvatar
            key={`compact-${state}`}
            avatar={{ color: "orange", shape: "sphere" }}
            state={state}
            className="size-4"
          />
        ))}
      </div>
      <div data-hero-grid="">
        {ALL_STATES.map((state) => (
          <BotAvatar
            key={`hero-${state}`}
            avatar={{ color: "violet", shape: "capsule" }}
            state={state}
            detail="hero"
            className="size-20"
          />
        ))}
      </div>
    </div>,
    { router: false },
  );

  const compactBodies = new Map<BotAvatarState, string>();
  for (const state of ALL_STATES) {
    const compact = screen.container.querySelector<SVGSVGElement>(
      `[data-compact-grid] [data-bot-state="${state}"]`,
    )!;
    expect(compact).toHaveAttribute("viewBox", "10 5 76 76");
    expect(compact).toHaveAttribute("data-bot-detail", "compact");
    expect(compact.querySelector("[data-bot-shadow]")).toBeNull();
    expect(compact.querySelector("[data-bot-vfx]")).toBeNull();

    const compactEyes = compact.querySelector<SVGGElement>(".bot-avatar-eyes")!;
    expect(compactEyes.hasAttribute("transform")).toBe(false);

    const bodyPaths = compact.querySelectorAll<SVGPathElement>(".bot-avatar-rig path");
    compactBodies.set(state, bodyPaths[1]?.getAttribute("d") ?? "");

    const hero = screen.container.querySelector<SVGSVGElement>(
      `[data-hero-grid] [data-bot-state="${state}"]`,
    )!;
    expect(hero).toHaveAttribute("viewBox", "0 0 96 96");
    expect(hero).toHaveAttribute("data-bot-detail", "hero");
    const shadow = hero.querySelector<SVGEllipseElement>("[data-bot-shadow]");
    expect(shadow).not.toBeNull();

    const heroEyes = hero.querySelector<SVGGElement>(".bot-avatar-eyes")!;
    expect(heroEyes.hasAttribute("transform")).toBe(false);
    if (
      state === "listen" ||
      state === "thinking" ||
      state === "talk" ||
      state === "happy" ||
      state === "dash"
    ) {
      expect(heroEyes.parentElement?.getAttribute("transform")).toBeTruthy();
    }

    if (state === "idle") {
      expect(hero.querySelector("[data-bot-vfx]")).toBeNull();
    } else {
      expect(hero.querySelector(`[data-bot-vfx="${state}"]`)).not.toBeNull();
    }

    if (state === "error") {
      const errorVfx = hero.querySelector<SVGGElement>('[data-bot-vfx="error"]')!;
      const question = hero.querySelector<SVGGElement>(".bot-avatar-vfx-question")!;
      expect(errorVfx.getAttribute("transform")).toBe("rotate(14 73 27)");
      expect(question.hasAttribute("transform")).toBe(false);
    }

    if (state === "happy" || state === "error") {
      expect(hero.querySelectorAll(".bot-avatar-eyes rect")).toHaveLength(0);
      expect(hero.querySelectorAll(".bot-avatar-eyes path")).toHaveLength(2);
    } else {
      expect(hero.querySelectorAll(".bot-avatar-eyes rect")).toHaveLength(2);
    }
  }

  for (const deformed of ["bounce", "thinking", "happy", "dash", "error"] as const) {
    expect(compactBodies.get(deformed)).not.toBe(compactBodies.get("idle"));
  }

  const idleShadowRx = Number(
    screen.container
      .querySelector('[data-hero-grid] [data-bot-state="idle"] [data-bot-shadow]')
      ?.getAttribute("rx"),
  );
  const bounceShadowRx = Number(
    screen.container
      .querySelector('[data-hero-grid] [data-bot-state="bounce"] [data-bot-shadow]')
      ?.getAttribute("rx"),
  );
  const errorShadowRx = Number(
    screen.container
      .querySelector('[data-hero-grid] [data-bot-state="error"] [data-bot-shadow]')
      ?.getAttribute("rx"),
  );
  expect(bounceShadowRx).toBeLessThan(idleShadowRx);
  expect(errorShadowRx).toBeGreaterThan(idleShadowRx);
});

it("preserves legacy mood/gaze/glow compatibility and enforces finite GPU-safe motion and reduced motion", async () => {
  const session = cdp();
  await using _restoreMedia = {
    [Symbol.asyncDispose]: async () => {
      await session.send("Emulation.setEmulatedMedia", { features: [] });
    },
  };

  await session.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });

  const moodPairs: ReadonlyArray<readonly [BotAvatarMood, BotAvatarState]> = [
    ["idle", "idle"],
    ["happy", "happy"],
    ["thinking", "thinking"],
    ["disabled", "error"],
  ];

  // Pure SVG presentation component; no router links or navigation hooks.
  await using screen = await render(
    <div>
      {moodPairs.map(([mood]) => (
        <BotAvatar key={mood} mood={mood} detail="hero" motion="hop" />
      ))}
      <BotAvatar
        avatar={{ color: "cyan", shape: "drop" }}
        state="dash"
        detail="hero"
        gaze={{ x: 1, y: -0.5 }}
      />
      <BotAvatar avatar={{ color: "emerald", shape: "cube" }} state="thinking" detail="hero" />
      <BotAvatar avatar={{ color: "gold", shape: "diamond" }} state="bounce" detail="hero" />
      <BotAvatar
        avatar={{ color: "blue", shape: "triangle" }}
        state="listen"
        detail="hero"
        interactive
      />
    </div>,
    { router: false },
  );

  for (const [mood, expectedState] of moodPairs) {
    const el = screen.container.querySelector<SVGSVGElement>(`[data-bot-mood="${mood}"]`)!;
    expect(el).toHaveAttribute("data-bot-state", expectedState);
  }

  const gazeFace = screen.container.querySelector<SVGGElement>(
    '[data-bot-color="cyan"] .bot-avatar-face',
  )!;
  expect(gazeFace.style.getPropertyValue("--bot-gaze-x")).toBe("3.80px");
  expect(gazeFace.style.getPropertyValue("--bot-gaze-y")).toBe("-1.30px");

  const interactiveSvg = screen.container.querySelector<SVGSVGElement>(
    '[data-bot-interactive="true"]',
  )!;
  const interactiveEyes = interactiveSvg.querySelector<SVGGElement>(".bot-avatar-eyes")!;
  await userEvent.hover(interactiveSvg);

  // Reduced motion disables CSS transitions/animations, hover blink/tilt, and gaze offset.
  for (const selector of [
    '[data-bot-state="bounce"]',
    '[data-bot-state="thinking"] .bot-avatar-rig',
    '[data-bot-state="thinking"] .bot-avatar-orbit',
    '[data-bot-state="dash"] .bot-avatar-rig',
    '[data-bot-state="dash"] .bot-avatar-vfx-trail',
  ]) {
    const node = screen.container.querySelector(selector)!;
    expect(getComputedStyle(node).animationName).toBe("none");
  }
  expect(getComputedStyle(gazeFace).transform).toBe("none");
  expect(getComputedStyle(interactiveSvg).transitionDuration).toBe("0s");
  expect(getComputedStyle(interactiveSvg).transform).toBe("none");
  expect(getComputedStyle(interactiveEyes).animationName).toBe("none");

  // Re-enable motion and verify idle stays completely static while active/hover states animate finitely.
  await session.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });

  await userEvent.unhover(interactiveSvg);
  await userEvent.hover(interactiveSvg);
  expect(getComputedStyle(interactiveSvg).transform).not.toBe("none");
  expect(getComputedStyle(interactiveEyes).animationName).toBe("bot-avatar-blink");

  const idleRoot = screen.container.querySelector('[data-bot-state="idle"]')!;
  const idleRig = idleRoot.querySelector(".bot-avatar-rig")!;
  expect(getComputedStyle(idleRig).animationName).toBe("none");

  for (const selector of [
    '[data-bot-state="bounce"] .bot-avatar-rig',
    '[data-bot-state="thinking"] .bot-avatar-rig',
    '[data-bot-state="thinking"] .bot-avatar-orbit',
    '[data-bot-state="dash"] .bot-avatar-rig',
  ]) {
    const style = getComputedStyle(screen.container.querySelector(selector)!);
    expect(style.animationName).not.toBe("none");
    expect(style.animationIterationCount).not.toBe("infinite");
  }

  for (const color of ALL_COLORS) {
    expect(botAvatarGlowColor(color)).toMatch(/^rgba\(/);
  }
});

it("keeps rendered SVG geometry and peak motion bounds inside compact and hero viewBoxes", async () => {
  const compactCases = ALL_SHAPES.flatMap((shape) =>
    ALL_STATES.map((state) => ({ shape, state, detail: "compact" as const })),
  );
  const heroCases = [
    { shape: "capsule" as const, state: "bounce" as const, detail: "hero" as const },
    { shape: "drop" as const, state: "bounce" as const, detail: "hero" as const },
    { shape: "oval" as const, state: "dash" as const, detail: "hero" as const },
    { shape: "diamond" as const, state: "dash" as const, detail: "hero" as const },
    { shape: "hexagon" as const, state: "thinking" as const, detail: "hero" as const },
    { shape: "oval" as const, state: "talk" as const, detail: "hero" as const },
    { shape: "sphere" as const, state: "error" as const, detail: "hero" as const },
  ];

  // Pure SVG presentation component; no router links or navigation hooks.
  await using screen = await render(
    <div
      ref={(el) => {
        if (!el) return;
        for (const anim of el.ownerDocument.getAnimations()) {
          anim.pause();
        }
      }}
    >
      {[...compactCases, ...heroCases].map(({ shape, state, detail }) => (
        <BotAvatar
          key={`${detail}-${shape}-${state}`}
          avatar={{ color: "violet", shape }}
          state={state}
          detail={detail}
          className={detail === "hero" ? "size-24" : "size-8"}
        />
      ))}
    </div>,
    { router: false },
  );

  const assertInsideViewBox = (
    svg: SVGSVGElement,
    bounds: { minX: number; minY: number; maxX: number; maxY: number },
    label: string,
  ) => {
    const vb = parseViewBox(svg);
    expect(bounds.minX, `${label} minX`).toBeGreaterThanOrEqual(vb.minX);
    expect(bounds.minY, `${label} minY`).toBeGreaterThanOrEqual(vb.minY);
    expect(bounds.maxX, `${label} maxX`).toBeLessThanOrEqual(vb.maxX);
    expect(bounds.maxY, `${label} maxY`).toBeLessThanOrEqual(vb.maxY);
  };

  for (const { shape, state, detail } of [...compactCases, ...heroCases]) {
    const svg = screen.container.querySelector<SVGSVGElement>(
      `svg[data-bot-detail="${detail}"][data-bot-shape="${shape}"][data-bot-state="${state}"]`,
    )!;
    const rig = svg.querySelector<SVGGElement>(".bot-avatar-rig")!;
    const box = rig.getBBox();

    assertInsideViewBox(
      svg,
      { minX: box.x, minY: box.y, maxX: box.x + box.width, maxY: box.y + box.height },
      `${detail}/${shape}/${state} rest`,
    );

    if (state === "bounce" || state === "dash" || state === "thinking") {
      for (const { offset, bounds } of sampleCssAnimationBounds(svg, rig)) {
        assertInsideViewBox(svg, bounds, `${detail}/${shape}/${state} @${offset}`);
      }
    }
  }

  const hexThinking = screen.container.querySelector<SVGSVGElement>(
    'svg[data-bot-detail="hero"][data-bot-shape="hexagon"][data-bot-state="thinking"]',
  )!;
  const orbit = hexThinking.querySelector<SVGGElement>(".bot-avatar-orbit")!;
  const orbitStyle = getComputedStyle(orbit);
  expect(orbitStyle.transformBox).toBe("fill-box");
  const orbitBox = orbit.getBBox();
  const [originX = 0, originY = 0] = orbitStyle.transformOrigin.split(/\s+/).map(parseFloat);
  expect(Math.abs(originX - orbitBox.width / 2)).toBeLessThan(0.5);
  expect(Math.abs(originY - orbitBox.height / 2)).toBeLessThan(0.5);
  expect(Math.abs(orbitBox.x + orbitBox.width / 2 - 48)).toBeLessThan(2);

  const hexBevelBox = hexThinking.querySelector<SVGPathElement>(".bot-avatar-rig path")!.getBBox();
  const orbitChildren = [...orbit.querySelectorAll<SVGGeometryElement>("path, circle")];
  for (const { offset, bounds } of sampleCssAnimationBounds(hexThinking, orbit, 1, orbitChildren)) {
    assertInsideViewBox(hexThinking, bounds, `hero/hexagon/thinking orbit @${offset}`);
    expect(bounds.maxY).toBeLessThanOrEqual(hexBevelBox.y);
  }

  const talkHero = screen.container.querySelector<SVGSVGElement>(
    'svg[data-bot-detail="hero"][data-bot-shape="oval"][data-bot-state="talk"]',
  )!;
  const talkWave = talkHero.querySelector<SVGGElement>(".bot-avatar-vfx-wave")!;
  for (const { offset, bounds } of sampleCssAnimationBounds(talkHero, talkWave, 1.15)) {
    assertInsideViewBox(talkHero, bounds, `hero/oval/talk waves @${offset}`);
  }
});

it("adapts ground shadow opacity cleanly between light and dark themes", async () => {
  // Pure SVG presentation component; no router links or navigation hooks.
  await using screen = await render(
    <div>
      <div data-light-wrap="">
        <BotAvatar avatar={{ color: "blue", shape: "triangle" }} detail="hero" />
      </div>
      <div className="dark" data-dark-wrap="">
        <BotAvatar avatar={{ color: "blue", shape: "triangle" }} detail="hero" />
      </div>
    </div>,
    { router: false },
  );

  const lightShadowWrap = screen.container.querySelector(
    "[data-light-wrap] .bot-avatar-shadow-wrap",
  )!;
  const darkShadowWrap = screen.container.querySelector(
    "[data-dark-wrap] .bot-avatar-shadow-wrap",
  )!;
  expect(Number(getComputedStyle(darkShadowWrap).opacity)).toBeGreaterThan(
    Number(getComputedStyle(lightShadowWrap).opacity),
  );
});
