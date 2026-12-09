import { useLegendListRef } from "~/hooks/useLegendListRef";
import { LegendList, type LegendListRef } from "@legendapp/list/react";
import { T, useGT } from "gt-react";
import { CheckIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  displayFontFamily,
  getRecommendedSansFontFamilies,
  isFontFamilyAvailable,
  isMonospaceFamily,
  isSystemUiFontFamily,
  queryInstalledFontFamilies,
  SYSTEM_UI_FONT_LABEL,
} from "../../appearanceFonts";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxSearchInput,
  ComboboxItem,
  ComboboxListVirtualized,
  ComboboxPopup,
  ComboboxTrigger,
} from "../ui/combobox";
import { SelectButton } from "../ui/select";
import { stackedThreadToast, toastManager } from "../ui/toast";

const DEFAULT_FONT_VALUE = "__default__";

function supportsFontEnumeration(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as { queryLocalFonts?: unknown }).queryLocalFonts === "function"
  );
}

type FontEnumerationState =
  | { readonly status: "unknown" }
  | { readonly status: "granted"; readonly families: readonly string[] }
  | { readonly status: "unavailable" };

let enumerationState: FontEnumerationState = { status: "unknown" };
const enumerationListeners = new Set<() => void>();

function subscribeToEnumeration(listener: () => void): () => void {
  probeAlreadyGrantedPermission();
  enumerationListeners.add(listener);
  return () => enumerationListeners.delete(listener);
}

function readEnumerationState(): FontEnumerationState {
  return enumerationState;
}

let enumerationLoad: Promise<void> | null = null;

/** Query installed fonts; call from a user gesture (the permission prompt needs one). */
export function discoverInstalledFonts(): void {
  if (enumerationState.status !== "unknown" || enumerationLoad !== null) return;
  enumerationLoad = queryInstalledFontFamilies().then((result) => {
    enumerationState =
      result.status === "granted"
        ? { status: "granted", families: result.families }
        : { status: "unavailable" };
    enumerationLoad = null;
    for (const listener of enumerationListeners) listener();
  });
}

let grantedProbeStarted = false;

/** Electron and previously granted browsers need no user gesture to enumerate fonts. */
function probeAlreadyGrantedPermission(): void {
  if (grantedProbeStarted || enumerationState.status !== "unknown" || !supportsFontEnumeration()) {
    return;
  }
  grantedProbeStarted = true;
  const permissions = typeof navigator !== "undefined" ? navigator.permissions : undefined;
  if (typeof permissions?.query !== "function") return;
  permissions.query({ name: "local-fonts" as PermissionName }).then(
    (status) => {
      if (status.state === "granted") discoverInstalledFonts();
    },
    () => {},
  );
}

export function useFontEnumeration(): FontEnumerationState {
  return useSyncExternalStore(subscribeToEnumeration, readEnumerationState);
}

export function FontFamilyPicker({
  ariaLabel,
  defaultFamily,
  selectedFamily,
  interfaceFont = false,
  requireMonospace = false,
  initialOpen = false,
  onSelect,
}: {
  ariaLabel: string;
  defaultFamily: string;
  selectedFamily: string;
  interfaceFont?: boolean;
  requireMonospace?: boolean;
  initialOpen?: boolean;
  onSelect: (family: string) => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [availableRecommendations, setAvailableRecommendations] = useState<readonly string[]>([]);
  // Base UI needs an initial closed commit; mounting open loses exit transitionend and leaves the popup
  // stuck.
  const [openAfterMount] = useState(initialOpen);
  // oxlint-disable-next-line samuel/no-unreasoned-state-sync -- opens the Base UI popup after its first closed commit so the entrance transition is recorded
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Base UI needs one closed commit first to record the popup's entrance style.
    if (openAfterMount) setOpen(true);
  }, [openAfterMount]);
  const listRef = useRef<LegendListRef | null>(null);
  const [listHeight, setListHeight] = useState(288);
  const handleMetricsChange = () => {
    const metrics = listRef.current?.getState();
    if (metrics) setListHeight(Math.min(metrics.contentLength, 288));
  };
  const scrollRef = useLegendListRef(listRef, handleMetricsChange);
  const enumeration = useFontEnumeration();

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) return;
    setQuery("");
    discoverInstalledFonts();
    if (interfaceFont && enumeration.status !== "granted") {
      setAvailableRecommendations(getRecommendedSansFontFamilies());
    }
  };

  const installedFamilies = enumeration.status === "granted" ? enumeration.families : undefined;
  const recommendedFamilies = !interfaceFont
    ? []
    : installedFamilies
      ? getRecommendedSansFontFamilies(installedFamilies)
      : availableRecommendations;
  const trimmedQuery = query.trim();
  const queryKey = trimmedQuery.toLowerCase();
  const matchesQuery = (family: string) => family.toLowerCase().includes(queryKey);
  const showDefault =
    trimmedQuery.length === 0 ||
    (interfaceFont &&
      (matchesQuery(defaultFamily) ||
        matchesQuery(SYSTEM_UI_FONT_LABEL) ||
        matchesQuery("system-ui")));
  const recommended = recommendedFamilies.filter(matchesQuery);
  const installed =
    installedFamilies?.filter(
      (family) => !recommendedFamilies.includes(family) && matchesQuery(family),
    ) ?? [];
  const items = [...(showDefault ? [DEFAULT_FONT_VALUE] : []), ...recommended, ...installed];
  if (
    interfaceFont &&
    installedFamilies === undefined &&
    trimmedQuery.length > 0 &&
    !isSystemUiFontFamily(trimmedQuery) &&
    !recommended.some((family) => family.toLowerCase() === queryKey) &&
    isFontFamilyAvailable(trimmedQuery)
  ) {
    items.push(trimmedQuery);
  }
  const usesDefault =
    selectedFamily.length === 0 || (interfaceFont && isSystemUiFontFamily(selectedFamily));
  const selectedValue = usesDefault ? DEFAULT_FONT_VALUE : selectedFamily;

  const handlePick = (value: string) => {
    setOpen(false);
    if (value !== DEFAULT_FONT_VALUE && requireMonospace && !isMonospaceFamily(value)) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`"${{ font: value }}" isn't monospace`,
          description: gt`Code and terminal need a fixed-width font, so the current font was kept.`,
        }),
      );
      return;
    }
    onSelect(value === DEFAULT_FONT_VALUE ? "" : value);
  };

  const renderItem = (item: string, index: number) => {
    const isDefault = item === DEFAULT_FONT_VALUE;
    const family = isDefault ? defaultFamily : item;
    const previewFamily = isDefault && interfaceFont ? SYSTEM_UI_FONT_LABEL : family;
    const section =
      item === recommended[0]
        ? gt({ context: "font picker group heading" })`Recommended`
        : interfaceFont && item === installed[0]
          ? gt({ context: "font picker group heading" })`Installed`
          : null;
    return (
      <>
        {section !== null ? (
          <div aria-hidden="true" className="px-2 pt-2 pb-1 text-xs text-muted-foreground">
            {section}
          </div>
        ) : null}
        <ComboboxItem hideIndicator index={index} key={item} value={item}>
          <div className="flex w-full min-w-0 items-center justify-between gap-2">
            <span
              className="min-w-0 truncate"
              style={{ fontFamily: displayFontFamily(previewFamily) }}
            >
              {family}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {isDefault ? (
                <span className="text-3xs text-muted-foreground">
                  {gt({ context: "marks the default font" })`default`}
                </span>
              ) : null}
              {item === selectedValue ? (
                <CheckIcon className="size-3.5 text-muted-foreground" />
              ) : null}
            </span>
          </div>
        </ComboboxItem>
      </>
    );
  };

  const extraData = { items, selectedValue, defaultFamily, recommended, installed };
  const searchLabel = gt`Search fonts…`;

  return (
    <Combobox
      items={items}
      filteredItems={items}
      autoHighlight
      virtualized
      open={open}
      onOpenChange={handleOpenChange}
      value={selectedValue}
      onValueChange={(next) => {
        if (typeof next === "string") handlePick(next);
      }}
      onItemHighlighted={(_value, eventDetails) => {
        if (!open || eventDetails.index < 0 || eventDetails.reason !== "keyboard") return;
        void listRef.current?.scrollIndexIntoView?.({ index: eventDetails.index, animated: false });
      }}
    >
      <ComboboxTrigger aria-label={ariaLabel} render={<SelectButton size="sm" />}>
        {usesDefault ? defaultFamily : selectedFamily}
      </ComboboxTrigger>
      <ComboboxPopup align="end" className="flex w-72 flex-col">
        <ComboboxSearchInput
          aria-label={searchLabel}
          placeholder={searchLabel}
          maxLength={200}
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ComboboxEmpty>
            <T>No fonts found.</T>
          </ComboboxEmpty>
          {/* Short windows cap the popup; every level down to the list must shrink or rows are clipped unreachably. */}
          <div className="relative flex min-h-0 max-h-72 w-full flex-1 flex-col overflow-hidden">
            <ComboboxListVirtualized className="flex min-h-0 flex-col">
              <LegendList<string>
                ref={scrollRef}
                data={items}
                dataKey={query}
                initialScrollOffset={0}
                // Base UI selects virtualized rows by index; rerender surviving items when filtering changes
                // their indices.
                extraData={extraData}
                keyExtractor={(item) => item}
                renderItem={({ item, index }) => renderItem(item, index)}
                estimatedItemSize={30}
                drawDistance={360}
                onScroll={handleMetricsChange}
                onLayout={handleMetricsChange}
                onReady={handleMetricsChange}
                className="min-h-0"
                style={{ height: listHeight }}
              />
            </ComboboxListVirtualized>
          </div>
        </div>
      </ComboboxPopup>
    </Combobox>
  );
}
