import type { EnvironmentThreadShell } from "@samuel/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@samuel/client-runtime/environment";
import { groupIconFallbacks } from "@samuel/client-runtime/state/project-grouping";
import type { ContextMenuSource } from "@samuel/contracts";
import {
  ChevronDownIcon,
  CopyIcon,
  MoreHorizontalIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
  SettingsIcon,
} from "lucide-react";
import { msg, T, useGT, useMessages, Var } from "gt-react";
import { memo, useState } from "react";

import { cn } from "~/lib/utils";
import { contextMenuSourceOf } from "../../contextMenuSource";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useUiStateStore } from "../../uiStateStore";
import { resolveSidebarFolderDot, resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const FOLDER_DOT_CLASS_NAME = {
  attention: "bg-warning",
  failed: "bg-error",
  unread: "bg-success",
  working: "bg-info",
} as const;

const FOLDER_DOT_LABEL = {
  attention: msg({ context: "project folder status, read after its name" })`, needs you`,
  failed: msg({ context: "project folder status, read after its name" })`, failed`,
  unread: msg({ context: "project folder status, read after its name" })`, done`,
  working: msg({ context: "project folder status, read after its name" })`, working`,
} as const;

/** The folder's sidebar tree row; its thread rows name it as their parent. */
export function sidebarFolderRowId(projectKey: string) {
  return `folder:${projectKey}`;
}

/**
 * A project folder in the Workspaces sidebar. It reads like a shelf header: a trailing
 * count and chevron, with the count only while closed and a status dot whenever hidden
 * threads need you.
 */
export const SidebarProjectFolderHeader = memo(function SidebarProjectFolderHeader(props: {
  group: SidebarProjectSnapshot;
  collapsed: boolean;
  hiddenThreads: readonly EnvironmentThreadShell[];
  canPin: boolean;
  onToggle: (group: SidebarProjectSnapshot) => void;
  onNewThread: (group: SidebarProjectSnapshot) => void;
  onTogglePin: (group: SidebarProjectSnapshot) => void;
  onCopyPath: (group: SidebarProjectSnapshot) => void;
  onOpenSettings: (group: SidebarProjectSnapshot) => void;
  onContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { group, collapsed, hiddenThreads, canPin } = props;
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const rowId = sidebarFolderRowId(group.projectKey);
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const hasHiddenThreads = hiddenThreads.length > 0;
  const dot = hasHiddenThreads
    ? resolveSidebarFolderDot(
        hiddenThreads.map((thread) => ({
          ...thread,
          lastVisitedAt: resolveThreadLastVisitedAt(
            thread.lastVisitedAt,
            localLastVisitedAtById[
              scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
            ],
          ),
        })),
      )
    : null;
  const hasCount = collapsed && hiddenThreads.length > 0;
  const pinLabel = group.pinned
    ? gt`Unpin ${{ name: group.displayName }}`
    : gt`Pin ${{ name: group.displayName }}`;

  return (
    <li
      data-testid="sidebar-project-folder"
      data-actions-open={actionsMenuOpen || undefined}
      className="group/project-folder relative mt-2 list-none first:mt-0"
    >
      <button
        type="button"
        data-sidebar-row={rowId}
        aria-expanded={!collapsed}
        onClick={() => props.onToggle(group)}
        onContextMenu={(event) => {
          event.preventDefault();
          props.onContextMenu(
            group,
            { x: event.clientX, y: event.clientY },
            contextMenuSourceOf(event),
          );
        }}
        className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-(--control-radius) px-(--sidebar-row-content-inset) text-left outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ProjectFavicon
          project={group}
          fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
          className="size-4 shrink-0"
        />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-sidebar-foreground/90">
          {group.displayName}
        </span>
        {group.pinned ? (
          <PinIcon
            aria-hidden
            className="size-3 shrink-0 text-sidebar-muted-foreground/75 pointer-fine:group-hover/project-folder:hidden pointer-fine:group-has-[[data-sidebar-action-for]:focus]/project-folder:hidden pointer-fine:group-data-[actions-open]/project-folder:hidden"
          />
        ) : null}
        {dot ? (
          <span className={cn("size-1.5 shrink-0 rounded-full", FOLDER_DOT_CLASS_NAME[dot])}>
            <span className="sr-only">{m(FOLDER_DOT_LABEL[dot])}</span>
          </span>
        ) : null}
        {/* Widens to the quick-action buttons while visible; empty, it gives back its flex gap. */}
        <span
          className={cn(
            "flex min-w-0 shrink-0 justify-end pointer-coarse:min-w-18! sm:pointer-coarse:min-w-16!",
            canPin
              ? "group-hover/project-folder:min-w-16 group-has-[[data-sidebar-action-for]:focus]/project-folder:min-w-16 group-data-[actions-open]/project-folder:min-w-16"
              : "group-hover/project-folder:min-w-10 group-has-[[data-sidebar-action-for]:focus]/project-folder:min-w-10 group-data-[actions-open]/project-folder:min-w-10",
            !hasCount &&
              "-ml-2.5 group-hover/project-folder:ml-0 group-has-[[data-sidebar-action-for]:focus]/project-folder:ml-0 group-data-[actions-open]/project-folder:ml-0 pointer-coarse:ml-0",
          )}
        >
          {hasCount ? (
            <span className="text-xs tabular-nums text-sidebar-muted-foreground group-hover/project-folder:invisible group-has-[[data-sidebar-action-for]:focus]/project-folder:invisible group-data-[actions-open]/project-folder:invisible pointer-coarse:invisible">
              {hiddenThreads.length}
            </span>
          ) : null}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3 shrink-0 text-sidebar-muted-foreground transition-transform",
            collapsed && "-rotate-90",
          )}
        />
      </button>
      {/* Sits over the count, which hides on hover or focus, and left of the chevron. */}
      <span
        className={cn(
          "absolute inset-y-0 right-6 flex items-center opacity-0 focus-within:opacity-100 group-hover/project-folder:opacity-100 pointer-coarse:gap-5 pointer-coarse:opacity-100",
          actionsMenuOpen && "opacity-100",
        )}
      >
        <SharedTooltipTrigger
          render={
            <Button
              data-sidebar-action-for={rowId}
              size="icon-xs"
              variant="ghost-muted"
              aria-label={gt`New thread in ${{ project: group.displayName }}`}
              onClick={() => props.onNewThread(group)}
            />
          }
          label={
            <>
              <T>
                New thread in <Var>{group.displayName}</Var>
              </T>
            </>
          }
        >
          <PlusIcon aria-hidden />
        </SharedTooltipTrigger>
        {canPin ? (
          <SharedTooltipTrigger
            render={
              <Button
                data-sidebar-action-for={rowId}
                size="icon-xs"
                variant="ghost-muted"
                className="pointer-coarse:hidden"
                aria-label={pinLabel}
                onClick={() => props.onTogglePin(group)}
              />
            }
            label={pinLabel}
          >
            {group.pinned ? <PinOffIcon aria-hidden /> : <PinIcon aria-hidden />}
          </SharedTooltipTrigger>
        ) : null}
        <Menu open={actionsMenuOpen} onOpenChange={setActionsMenuOpen}>
          <SharedTooltipTrigger
            render={
              <MenuTrigger
                render={
                  <Button
                    data-sidebar-action-for={rowId}
                    size="icon-xs"
                    variant="ghost-muted"
                    aria-label={gt`Project actions for ${{ project: group.displayName }}`}
                  />
                }
              />
            }
            label={gt`Project actions`}
          >
            <MoreHorizontalIcon aria-hidden />
          </SharedTooltipTrigger>
          <MenuPopup align="end" side="bottom">
            <MenuItem onClick={() => props.onNewThread(group)}>
              <PlusIcon aria-hidden />
              {gt`New thread`}
            </MenuItem>
            <MenuItem onClick={() => props.onCopyPath(group)}>
              <CopyIcon aria-hidden />
              {gt`Copy path`}
            </MenuItem>
            {canPin ? (
              <MenuItem onClick={() => props.onTogglePin(group)}>
                {group.pinned ? <PinOffIcon aria-hidden /> : <PinIcon aria-hidden />}
                {group.pinned ? gt`Unpin project` : gt`Pin project`}
              </MenuItem>
            ) : null}
            <MenuItem onClick={() => props.onOpenSettings(group)}>
              <SettingsIcon aria-hidden />
              {gt`Project settings`}
            </MenuItem>
          </MenuPopup>
        </Menu>
      </span>
    </li>
  );
});
