import { DEFAULT_UNIFIED_SETTINGS, type UnifiedSettings } from "@samuel/contracts/settings";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { act, fakeTimers, render, stubGlobal } from "../../../test/render";
import { TYPOGRAPHY_ADVANCED_STORAGE_KEY } from "../../appearanceFonts";
import { getLocalStorageItem, removeLocalStorageItem } from "../../hooks/useLocalStorage";
import { TypographySection } from "./TypographySettings";

const state = vi.hoisted(() => ({
  searchTargetId: null as string | null,
  settings: null as UnifiedSettings | null,
  listeners: new Set<() => void>(),
}));

vi.mock(import("./useScopedSettings"), async (original) => ({
  ...(await original()),
  useScopedSettings: (() =>
    useSyncExternalStore(
      (listener) => {
        state.listeners.add(listener);
        return () => state.listeners.delete(listener);
      },
      () => state.settings ?? DEFAULT_UNIFIED_SETTINGS,
    )) as never,
  useUpdateScopedSettings: (() => (patch: Partial<UnifiedSettings>) => {
    state.settings = { ...(state.settings ?? DEFAULT_UNIFIED_SETTINGS), ...patch };
    for (const listener of state.listeners) listener();
  }) as never,
}));
// The previews mount Ghostty and Shiki, which this test does not exercise.
vi.mock(import("./SettingsFontPreviews"), () => ({
  CodeFontPreview: () => <div />,
  PromptFontPreview: () => <div />,
  TerminalFontPreview: () => <div />,
}));
vi.mock(import("./settingsLayout"), async (original) => ({
  ...(await original()),
  useSettingsSearchTargetId: () => state.searchTargetId,
}));

function setup(searchTargetId: string | null, settings = DEFAULT_UNIFIED_SETTINGS) {
  const fontAccess = stubGlobal("queryLocalFonts", undefined);
  state.searchTargetId = searchTargetId;
  state.settings = settings;
  state.listeners.clear();
  removeLocalStorageItem(TYPOGRAPHY_ADVANCED_STORAGE_KEY);
  return {
    [Symbol.dispose]: () => {
      fontAccess[Symbol.dispose]();
      state.settings = DEFAULT_UNIFIED_SETTINGS;
      state.listeners.clear();
      removeLocalStorageItem(TYPOGRAPHY_ADVANCED_STORAGE_KEY);
    },
  };
}

async function dispatchEscape(input: { element(): Element }) {
  const event = new KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  });
  let propagated = false;
  const onDocumentKeyDown = (received: KeyboardEvent) => {
    if (received === event) propagated = true;
  };
  document.addEventListener("keydown", onDocumentKeyDown);
  try {
    await act(() => input.element().dispatchEvent(event));
  } finally {
    document.removeEventListener("keydown", onDocumentKeyDown);
  }
  return { defaultPrevented: event.defaultPrevented, propagated };
}

describe("TypographySection", () => {
  it("persists the advanced flag the terminal reads when a deep link targets an advanced row", async () => {
    using _storage = setup("terminal-font");
    await using screen = await render(<TypographySection />);

    await expect.element(screen.getByRole("heading", { name: "Terminal font" })).toBeVisible();
    expect(getLocalStorageItem(TYPOGRAPHY_ADVANCED_STORAGE_KEY, Schema.Boolean)).toBe(true);
  });

  it("pins System UI with its default badge and finds it without local font access", async () => {
    using _storage = setup(null);
    await using screen = await render(<TypographySection />);
    const trigger = screen.getByLabelText("Interface font family");
    await expect.element(trigger).toHaveTextContent("System UI");

    await trigger.click();
    const defaultOption = page.getByRole("option", { name: /System UI/ });
    await expect.element(defaultOption).toBeVisible();
    await expect.element(defaultOption.getByText("default", { exact: true })).toBeVisible();
    expect(page.getByRole("option").elements()[0]).toBe(defaultOption.element());

    const search = page.getByRole("combobox", { name: "Search fonts…" });
    await search.fill("system");
    await expect.element(defaultOption).toBeVisible();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect.element(search).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
    expect(state.settings?.fontFamilySans).toBe("");
  });

  it("keeps a saved interface font and supports changing or resetting it without font access", async () => {
    using _storage = setup(null, { ...DEFAULT_UNIFIED_SETTINGS, fontFamilySans: "serif" });
    await using screen = await render(<TypographySection />);
    const trigger = screen.getByLabelText("Interface font family");
    await expect.element(trigger).toHaveTextContent("serif");

    await trigger.click();
    const search = page.getByRole("combobox", { name: "Search fonts…" });
    await search.fill("system");
    await page.getByRole("option", { name: /System UI/ }).click();
    await expect.element(trigger).toHaveTextContent("System UI");
    expect(state.settings?.fontFamilySans).toBe("");

    await trigger.click();
    await search.fill("  serif  ");
    await page.getByRole("option", { name: "serif", exact: true }).click();
    await expect.element(trigger).toHaveTextContent("serif");
    expect(state.settings?.fontFamilySans).toBe("serif");

    await screen.getByRole("button", { name: "Reset interface font to default" }).click();
    await expect.element(trigger).toHaveTextContent("System UI");
    expect(state.settings?.fontFamilySans).toBe("");
  });

  it("keeps the typed font family when an IME Escape cancels a conversion", async () => {
    using _storage = setup("prompt-font");
    await using screen = await render(<TypographySection />);
    const input = screen.getByRole("textbox", { name: "Prompt font family" });
    await input.fill("Noto ゴシック");

    for (const composition of [
      { key: "Escape", isComposing: true, keyCode: 27 },
      { key: "Escape", isComposing: false, keyCode: 229 },
    ]) {
      const event = new KeyboardEvent("keydown", {
        ...composition,
        bubbles: true,
        cancelable: true,
      });
      await act(() => input.element().dispatchEvent(event));
      await expect.element(input).toHaveValue("Noto ゴシック");
    }

    await userEvent.keyboard("{Escape}");
    await expect.element(input).toHaveValue(DEFAULT_UNIFIED_SETTINGS.fontFamilyComposer);
  });

  it("only intercepts Escape when discarding a draft", async () => {
    using _storage = setup("prompt-font");
    await using screen = await render(<TypographySection />);
    using _timers = fakeTimers();
    const input = screen.getByRole("textbox", { name: "Prompt font family" });

    await expect.element(input).toHaveValue(DEFAULT_UNIFIED_SETTINGS.fontFamilyComposer);
    expect(await dispatchEscape(input)).toEqual({ defaultPrevented: false, propagated: true });

    await input.fill("Noto Sans");
    expect(await dispatchEscape(input)).toEqual({ defaultPrevented: true, propagated: false });
    await expect.element(input).toHaveValue(DEFAULT_UNIFIED_SETTINGS.fontFamilyComposer);

    expect(await dispatchEscape(input)).toEqual({ defaultPrevented: false, propagated: true });
  });

  it("trims whitespace from font family input before saving", async () => {
    using _storage = setup("prompt-font");
    await using screen = await render(<TypographySection />);
    using _timers = fakeTimers();
    const input = screen.getByRole("textbox", { name: "Prompt font family" });
    const resetButton = screen.getByRole("button", { name: "Reset prompt font to default" });

    const initialSettings = state.settings;
    await input.fill("   ");
    await userEvent.keyboard("{Enter}");
    await expect.element(input).toHaveValue("");
    await expect.element(resetButton).not.toBeInTheDocument();
    expect(state.settings).toBe(initialSettings);

    await input.fill("  monospace  ");
    await userEvent.keyboard("{Enter}");
    await expect.element(input).toHaveValue("monospace");
    expect(state.settings?.fontFamilyComposer).toBe("monospace");

    // A debounced save of the trimmed value must not strip the space the user is typing.
    const savedSettings = state.settings;
    await userEvent.keyboard(" ");
    await act(() => vi.advanceTimersByTime(400));
    expect(state.settings).toBe(savedSettings);
    await expect.element(input).toHaveValue("monospace ");
    expect(await dispatchEscape(input)).toEqual({ defaultPrevented: false, propagated: true });
    await userEvent.tab();
    await expect.element(input).toHaveValue("monospace");

    await input.fill("  NoSuchFont  ");
    await userEvent.tab();
    await expect.element(input).toHaveValue("  NoSuchFont  ");
    await expect.element(input).toHaveAttribute("aria-invalid", "true");
    expect(state.settings).toBe(savedSettings);
  });
});
