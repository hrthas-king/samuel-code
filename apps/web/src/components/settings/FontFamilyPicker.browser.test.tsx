import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { render, stubGlobal } from "../../../test/render";
import { SYSTEM_UI_FONT_LABEL } from "../../appearanceFonts";
import { FontFamilyPicker } from "./FontFamilyPicker";

it("lists System UI, recommendations, and remaining installed families in order", async () => {
  const queryLocalFonts = vi.fn(async () =>
    ["Fira Sans", "Segoe UI", "Inter", "INTER", "Yu Gothic"].map((family) => ({ family })),
  );
  using _fontAccess = stubGlobal("queryLocalFonts", queryLocalFonts);
  const onSelect = vi.fn();
  await using screen = await render(
    <FontFamilyPicker
      ariaLabel="Interface font family"
      defaultFamily={SYSTEM_UI_FONT_LABEL}
      selectedFamily="Yu Gothic"
      interfaceFont
      onSelect={onSelect}
    />,
    { router: false },
  );

  const trigger = screen.getByLabelText("Interface font family");
  await expect.element(trigger).toHaveTextContent("Yu Gothic");
  await trigger.click();
  const recommended = page.getByText("Recommended", { exact: true });
  const installed = page.getByText("Installed", { exact: true });
  await expect.element(installed).toBeVisible();
  expect(queryLocalFonts).toHaveBeenCalledTimes(1);
  expect(recommended.element().compareDocumentPosition(installed.element())).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );

  const option = (name: string | RegExp) => page.getByRole("option", { name, exact: true });
  const systemUi = option(/System UI/);
  await expect.element(systemUi.getByText("default", { exact: true })).toBeVisible();
  expect(page.getByRole("option").elements()).toEqual([
    systemUi.element(),
    option("Inter").element(),
    option("Segoe UI").element(),
    option("Fira Sans").element(),
    option("Yu Gothic").element(),
  ]);

  const search = page.getByRole("combobox", { name: "Search fonts…" });
  await search.fill("segoe");
  await expect.element(option("Segoe UI")).toBeVisible();
  await expect.element(recommended).toBeVisible();
  await expect.element(installed).not.toBeInTheDocument();

  await search.fill("fira");
  await expect.element(option("Fira Sans")).toBeVisible();
  await expect.element(recommended).not.toBeInTheDocument();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  expect(onSelect).toHaveBeenCalledWith("Fira Sans");
});
