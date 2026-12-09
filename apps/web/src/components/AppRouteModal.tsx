import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { T, useGT } from "gt-react";
import { ArrowLeftIcon, XIcon } from "lucide-react";
import { useRouter } from "@tanstack/react-router";
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

import { getCommandPaletteOpener } from "../commandPaletteStore";
import { isElectron } from "../env";
import { cn, isMacPlatform } from "../lib/utils";
import { useNativeTitlebarHeight } from "../lib/windowControlsOverlay";
import { requestWorkspaceContentFocus, requestWorkspaceFocus } from "../lib/workspaceFocus";
import { useCloseAppModal } from "./sidebar/mainAppLocation";
import { GlobalVoiceInputIndicator } from "./chat/GlobalVoiceInputIndicator";
import { Button } from "./ui/button";
import { closeOpenPopups } from "./ui/open-popups";
import { SharedTooltipTrigger } from "./ui/shared-tooltip";

/** Keyboard guards that skip dialogs exempt `[data-app-modal]` for Settings and Usage shortcuts. */
export function AppRouteModal({
  label,
  actionsRef,
  children,
}: {
  label: string;
  actionsRef?: RefObject<DialogPrimitive.Root.Actions | null>;
  children: ReactNode;
}) {
  const closeAppModal = useCloseAppModal();
  const [open, setOpen] = useState(true);
  const closeReasonRef = useRef<DialogPrimitive.Root.ChangeEventReason | null>(null);
  // Focus the surface, not its first control: no stray focus ring, no phone keyboard.
  // On close, return focus to the opener only after a keyboard close (Esc, or a shortcut that
  // closes through `actionsRef`); after a pointer close it would paint a focus ring.
  const popupRef = useRef<HTMLDivElement>(null);
  const [opener] = useState(
    () =>
      getCommandPaletteOpener() ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null),
  );
  const nativeTitlebarHeight = useNativeTitlebarHeight();
  // The preload's 90-point inset converts native points to CSS pixels under macOS zoom.
  const titlebarHeight =
    isElectron && isMacPlatform(navigator.platform)
      ? `max(${nativeTitlebarHeight}px, calc(var(--desktop-window-controls-inset, 90px) * ${nativeTitlebarHeight} / 90))`
      : `${nativeTitlebarHeight}px`;
  const router = useRouter();
  // oxlint-disable-next-line samuel/no-unreasoned-state-sync -- popups opened before a keyboard shortcut opened the modal would stay drawn above it
  useEffect(closeOpenPopups, []);
  // Leaving the page without closing (Navigation: Back) unmounts a focused field during a
  // commit, when React no longer delivers its blur, so commit-on-blur rows would drop what was
  // typed. Blur text fields before the navigation renders; other controls keep their focus.
  // Not onBeforeNavigate: the router skips it while a past redirect is still recorded.
  // oxlint-disable-next-line samuel/no-unreasoned-state-sync -- router listener that blurs a field before navigation unmounts it
  useEffect(
    () =>
      router.subscribe("onBeforeLoad", ({ pathChanged }) => {
        const focused = document.activeElement;
        if (pathChanged && focused?.matches("input, textarea, [contenteditable]")) {
          blurFocusedWithin(popupRef.current);
        }
      }),
    [router],
  );

  return (
    <DialogPrimitive.Root
      open={open}
      actionsRef={actionsRef}
      disablePointerDismissal
      onOpenChange={(nextOpen, eventDetails) => {
        if (nextOpen) return;
        // Base UI's dismiss handler fires on held Esc repeats after a nested popup closes.
        // WebKit can report an IME Escape as keyCode 229 with isComposing cleared.
        if (
          eventDetails.reason === "escape-key" &&
          (eventDetails.event.repeat ||
            eventDetails.event.isComposing ||
            eventDetails.event.keyCode === 229)
        ) {
          return eventDetails.cancel();
        }
        // Esc from a layer outside Base UI (Clerk's modals) is that layer's to handle.
        const target = eventDetails.event.target;
        if (
          eventDetails.reason === "escape-key" &&
          target !== document.body &&
          target instanceof Node &&
          !popupRef.current?.contains(target)
        ) {
          return eventDetails.cancel();
        }
        // Closing unmounts a focused field without a blur, so commit-on-blur rows would
        // drop what was typed. Blur first so they commit.
        blurFocusedWithin(popupRef.current);
        closeReasonRef.current = eventDetails.reason;
        setOpen(false);
      }}
      onOpenChangeComplete={(nextOpen) => {
        if (!nextOpen) void closeAppModal();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          ref={popupRef}
          initialFocus={popupRef}
          finalFocus={(closeType) => {
            const keyboardClose =
              closeType === "keyboard" || closeReasonRef.current === "imperative-action";
            if (!keyboardClose) return false;
            if (!opener?.isConnected || opener === document.body) {
              // Dismissing a popup on open can remove its focused control.
              requestWorkspaceContentFocus();
              return false;
            }
            if (!opener.closest("[inert]")) return opener;
            // The thread behind the modal stays inert until the route closes, so its area
            // takes focus once it is usable again.
            const area = opener.closest<HTMLElement>("[data-workspace-area]");
            if (area?.dataset.workspaceArea)
              requestWorkspaceFocus({ area: area.dataset.workspaceArea });
            return false;
          }}
          aria-label={label}
          data-slot="dialog-popup"
          data-app-modal=""
          style={
            {
              "--app-modal-titlebar-height": titlebarHeight,
              "--app-modal-top-inset":
                "max(env(safe-area-inset-top), var(--app-modal-titlebar-height))",
            } as CSSProperties
          }
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-sidebar pb-safe pl-safe pr-safe pt-(--app-modal-top-inset) text-foreground outline-none transition-opacity duration-150 ease-out [-webkit-app-region:no-drag] motion-reduce:transition-none data-ending-style:opacity-0 data-starting-style:opacity-0"
        >
          <div
            aria-hidden
            className="drag-region absolute inset-x-0 top-0 h-(--app-modal-titlebar-height)"
          />
          {children}
          <GlobalVoiceInputIndicator />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function blurFocusedWithin(container: HTMLElement | null) {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && container?.contains(focused)) focused.blur();
}

export function AppRouteModalPane({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="app-route-modal-pane"
      className={cn(
        "surface-grain flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background md:mt-(--pane-top-inset) md:me-(--pane-inset) md:mb-(--pane-inset) md:rounded-(--pane-radius) md:border md:border-border/75 md:shadow-(--shadow-pane)",
        className,
      )}
      {...props}
    />
  );
}

export function AppRouteModalBackButton() {
  return (
    <DialogPrimitive.Close render={<Button size="sm" variant="ghost" />}>
      <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
      <span className="max-md:sr-only">
        <T>Back</T>
      </span>
    </DialogPrimitive.Close>
  );
}

export function AppRouteModalClose() {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <DialogPrimitive.Close
          aria-label={gt`Close`}
          render={<Button size="icon-sm" variant="ghost" />}
        />
      }
      label={
        <>
          <T>Close (Esc)</T>
        </>
      }
      side="bottom"
    >
      <XIcon />
    </SharedTooltipTrigger>
  );
}
