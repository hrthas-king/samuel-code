import { useAtomValue } from "@effect/atom-react";
import { type BotDefinition, type BotId, type ServerProvider } from "@samuel/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { ArrowLeftIcon, NetworkIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { useEnvironmentProviders } from "../../state/environments";
import { botsUpsertCommand } from "../../state/swarm";
import { useNavigateToMainApp } from "../sidebar/mainAppLocation";
import { SidebarChromeHeader } from "../sidebar/SidebarChrome";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarContent, SidebarFooter, useSidebar, useSidebarMobile } from "../ui/sidebar";
import { BotAvatar } from "./BotAvatar";
import {
  type BotLiveStateEntry,
  resolveRosterBotState,
  useEnvironmentBotLiveStates,
} from "./botLiveStateStore";
import { BOT_STATE_LABELS } from "./BotWorkspace";
import { useBotWorkspace } from "./useBotWorkspace";

function BotRoster({
  bots,
  selected,
  providersById,
  hasLoadedProviders,
  liveWorkspaceStates,
  collapsed,
  onSelect,
  onAdd,
  canAdd,
}: {
  readonly bots: readonly BotDefinition[];
  readonly selected: BotId | undefined;
  readonly providersById: ReadonlyMap<string, ServerProvider>;
  readonly hasLoadedProviders: boolean;
  readonly liveWorkspaceStates: ReadonlyMap<BotId, BotLiveStateEntry>;
  readonly collapsed: boolean;
  readonly onSelect: (id: BotId) => void;
  readonly onAdd: () => void;
  readonly canAdd: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const [search, setSearch] = useState("");
  const groups = new Map<string, BotDefinition[]>();
  const query = collapsed ? "" : search.trim().toLocaleLowerCase();
  for (const bot of bots) {
    const group = bot.groupName || "";
    const providerRecord = providersById.get(bot.defaultBinding.providerInstanceId);
    const provider =
      providerRecord?.displayName ?? providerRecord?.instanceId ?? bot.defaultBinding.driverKind;
    if (
      query &&
      ![bot.name, group, bot.description, provider, bot.defaultBinding.model].some((value) =>
        value.toLocaleLowerCase().includes(query),
      )
    )
      continue;
    const members = groups.get(group);
    if (members) members.push(bot);
    else groups.set(group, [bot]);
  }
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 px-2 py-2 group-data-[collapsible=icon]:justify-center">
        <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
          <Input
            aria-label={gt`Search Bots`}
            placeholder={gt`Search Bots`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <SharedTooltipTrigger
          side="right"
          label={gt`Add Bot`}
          render={
            <Button
              variant="secondary"
              size="icon-sm-pill"
              aria-label={gt`Add Bot`}
              disabled={!canAdd}
              onClick={onAdd}
            >
              <PlusIcon />
            </Button>
          }
        />
      </div>
      <SidebarContent>
        <div
          className="space-y-4 px-2 pb-3 group-data-[collapsible=icon]:space-y-1.5 group-data-[collapsible=icon]:px-1.5"
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            const rows = [
              ...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-bot-row]"),
            ];
            const index = rows.findIndex((row) => row === document.activeElement);
            const next = rows[index + (event.key === "ArrowDown" ? 1 : -1)];
            if (!next) return;
            event.preventDefault();
            next.focus();
          }}
        >
          {[...groups].map(([group, members]) => (
            <section key={group} aria-label={group || gt`Ungrouped`}>
              <h2 className="truncate px-2 pb-1.5 text-2xs font-semibold text-sidebar-muted-foreground group-data-[collapsible=icon]:hidden">
                {group || gt`Ungrouped`}
              </h2>
              <ul className="space-y-0.5 group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:space-y-1.5">
                {members.map((bot) => {
                  const providerRecord = providersById.get(bot.defaultBinding.providerInstanceId);
                  const providerName =
                    providerRecord?.displayName ??
                    providerRecord?.instanceId ??
                    bot.defaultBinding.driverKind;
                  const providerOffline =
                    hasLoadedProviders &&
                    (!providerRecord ||
                      !providerRecord.enabled ||
                      !providerRecord.installed ||
                      providerRecord.status === "error");
                  const liveEntry = liveWorkspaceStates.get(bot.botId);
                  const botState = resolveRosterBotState({
                    disabled: bot.status === "disabled",
                    providerOffline,
                    liveWorkspaceState: liveEntry?.state,
                  });
                  const replayKey = liveEntry?.state === botState ? liveEntry.replayKey : 0;
                  const modelSummary = `${providerName} · ${bot.defaultBinding.model}`;
                  const subtitle = bot.description || modelSummary;
                  return (
                    <li key={bot.botId}>
                      <SharedTooltipTrigger
                        side="right"
                        disabled={!collapsed}
                        label={
                          <div className="space-y-0.5">
                            <div className="font-medium">{bot.name}</div>
                            <div className="text-2xs text-muted-foreground">{modelSummary}</div>
                            {bot.status === "disabled" ? (
                              <div className="text-2xs text-destructive">
                                <T>Disabled</T>
                              </div>
                            ) : (
                              <div className="text-2xs text-muted-foreground">
                                {m(BOT_STATE_LABELS[botState])}
                              </div>
                            )}
                          </div>
                        }
                        render={
                          <button
                            data-bot-row=""
                            type="button"
                            aria-label={bot.name}
                            aria-current={selected === bot.botId ? "true" : undefined}
                            onClick={() => onSelect(bot.botId)}
                            className={cn(
                              "group flex w-full min-w-0 items-center gap-2.5 rounded-2xl px-2 py-2 text-start outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring hover:bg-sidebar-row-hover",
                              "group-data-[collapsible=icon]:size-14 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0",
                              selected === bot.botId && "bg-sidebar-row-selected",
                            )}
                          >
                            <BotAvatar
                              key={botState === "idle" ? "idle" : `${botState}-${replayKey}`}
                              avatar={bot.avatar}
                              interactive={bot.status !== "disabled"}
                              state={botState}
                              detail="hero"
                              className="size-12"
                            />
                            <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                              <span className="block truncate text-sm font-medium">{bot.name}</span>
                              <span className="block truncate text-2xs text-sidebar-muted-foreground">
                                {subtitle}
                              </span>
                            </span>
                            {bot.status === "disabled" ? (
                              <span className="shrink-0 group-data-[collapsible=icon]:hidden">
                                <Badge variant="outline" size="sm">
                                  <T>Disabled</T>
                                </Badge>
                              </span>
                            ) : null}
                          </button>
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {groups.size === 0 && query ? (
            <p className="px-2 text-xs text-sidebar-muted-foreground">
              <T>No matching Bots</T>
            </p>
          ) : null}
        </div>
      </SidebarContent>
    </>
  );
}

export function BotRosterSidebar({ isElectron }: { readonly isElectron: boolean }) {
  const gt = useGT();
  const navigate = useNavigate();
  const backToThreads = useNavigateToMainApp();
  const { state } = useSidebar();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const collapsed = state === "collapsed" && !isMobile;
  const { bots, selected, environmentId } = useBotWorkspace();
  const providers = useEnvironmentProviders();
  const canEdit = useAtomValue(botsUpsertCommand.permissionAtom(environmentId));
  const liveWorkspaceStates = useEnvironmentBotLiveStates(environmentId);

  const loadedProviders = environmentId ? providers.get(environmentId) : undefined;
  const hasLoadedProviders = loadedProviders !== undefined;
  const environmentProviders = loadedProviders ?? [];
  const providersById = new Map(
    environmentProviders.map((provider) => [provider.instanceId, provider]),
  );
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  return (
    <>
      <SidebarChromeHeader isElectron={isElectron} />
      <BotRoster
        bots={bots}
        selected={selected?.botId}
        providersById={providersById}
        hasLoadedProviders={hasLoadedProviders}
        liveWorkspaceStates={liveWorkspaceStates}
        collapsed={collapsed}
        onAdd={() => {
          closeMobile();
          void navigate({ to: "/bots", search: { create: true } });
        }}
        onSelect={(bot) => {
          closeMobile();
          void navigate({ to: "/bots", search: { bot } });
        }}
        canAdd={canEdit}
      />
      <div className="shrink-0 border-t border-sidebar-border">
        <SidebarFooter>
          <div className="flex flex-wrap items-center gap-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center">
            <SharedTooltipTrigger
              side="right"
              disabled={!collapsed}
              label={gt`Threads`}
              render={
                <Button
                  variant="ghost-muted"
                  size={collapsed ? "icon-xs" : "xs"}
                  aria-label={gt`Threads`}
                  onClick={() => {
                    closeMobile();
                    backToThreads();
                  }}
                >
                  <ArrowLeftIcon />
                  <span className="group-data-[collapsible=icon]:hidden">
                    <T>Threads</T>
                  </span>
                </Button>
              }
            />
            <SharedTooltipTrigger
              side="right"
              label={gt`Open Swarm`}
              render={
                <Button
                  variant="ghost-muted"
                  size="icon-xs"
                  aria-label={gt`Open Swarm`}
                  onClick={() => {
                    closeMobile();
                    void navigate({ to: "/swarm", search: {} });
                  }}
                >
                  <NetworkIcon />
                </Button>
              }
            />
            <SharedTooltipTrigger
              side="right"
              label={gt`Settings`}
              render={
                <Button
                  variant="ghost-muted"
                  size="icon-xs"
                  aria-label={gt`Settings`}
                  onClick={() => {
                    closeMobile();
                    void navigate({ to: "/settings" });
                  }}
                >
                  <SettingsIcon />
                </Button>
              }
            />
          </div>
        </SidebarFooter>
      </div>
    </>
  );
}
