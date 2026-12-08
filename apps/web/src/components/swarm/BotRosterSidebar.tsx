import { useAtomValue } from "@effect/atom-react";
import { type BotDefinition, type BotId } from "@samuel/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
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
import { SidebarContent, SidebarFooter, useSidebarMobile } from "../ui/sidebar";
import { BotAvatar } from "./BotAvatar";
import { useBotWorkspace } from "./useBotWorkspace";

function BotRoster({
  bots,
  selected,
  providerNames,
  onSelect,
  onAdd,
  canAdd,
}: {
  readonly bots: readonly BotDefinition[];
  readonly selected: BotId | undefined;
  readonly providerNames: ReadonlyMap<string, string>;
  readonly onSelect: (id: BotId) => void;
  readonly onAdd: () => void;
  readonly canAdd: boolean;
}) {
  const gt = useGT();
  const [search, setSearch] = useState("");
  const groups = new Map<string, BotDefinition[]>();
  const query = search.trim().toLocaleLowerCase();
  for (const bot of bots) {
    const group = bot.groupName || "";
    const provider =
      providerNames.get(bot.defaultBinding.providerInstanceId) ?? bot.defaultBinding.driverKind;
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
      <div className="flex shrink-0 items-center gap-2 px-2 py-2">
        <div className="min-w-0 flex-1">
          <Input
            aria-label={gt`Search Bots`}
            placeholder={gt`Search Bots`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Button
          variant="secondary"
          size="icon-sm-pill"
          aria-label={gt`Add Bot`}
          disabled={!canAdd}
          onClick={onAdd}
        >
          <PlusIcon />
        </Button>
      </div>
      <SidebarContent>
        <div
          className="space-y-4 px-2 pb-3"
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
              <h2 className="truncate px-2 pb-1.5 text-2xs font-semibold text-sidebar-muted-foreground">
                {group || gt`Ungrouped`}
              </h2>
              <ul className="space-y-0.5">
                {members.map((bot) => (
                  <li key={bot.botId}>
                    <button
                      data-bot-row=""
                      type="button"
                      aria-current={selected === bot.botId ? "true" : undefined}
                      onClick={() => onSelect(bot.botId)}
                      className={cn(
                        "group flex w-full min-w-0 items-center gap-2.5 rounded-2xl px-2 py-2 text-start outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring hover:bg-sidebar-row-hover",
                        selected === bot.botId && "bg-sidebar-row-selected",
                      )}
                    >
                      <BotAvatar
                        avatar={bot.avatar}
                        interactive={bot.status !== "disabled"}
                        mood={bot.status === "disabled" ? "disabled" : "idle"}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{bot.name}</span>
                        <span className="block truncate text-2xs text-sidebar-muted-foreground">
                          {bot.description ||
                            `${providerNames.get(bot.defaultBinding.providerInstanceId) ?? bot.defaultBinding.driverKind} · ${bot.defaultBinding.model}`}
                        </span>
                      </span>
                      {bot.status === "disabled" ? (
                        <Badge variant="outline" size="sm">
                          <T>Disabled</T>
                        </Badge>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {groups.size === 0 && search.trim() ? (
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
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const { bots, selected, environmentId } = useBotWorkspace();
  const providers = useEnvironmentProviders();
  const canEdit = useAtomValue(botsUpsertCommand.permissionAtom(environmentId));
  const providerNames = new Map(
    (environmentId ? (providers.get(environmentId) ?? []) : []).map((provider) => [
      provider.instanceId,
      provider.displayName ?? provider.instanceId,
    ]),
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
        providerNames={providerNames}
        canAdd={canEdit}
        onAdd={() => {
          closeMobile();
          void navigate({ to: "/bots", search: { create: true } });
        }}
        onSelect={(bot) => {
          closeMobile();
          void navigate({ to: "/bots", search: { bot } });
        }}
      />
      <div className="shrink-0 border-t border-sidebar-border">
        <SidebarFooter>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              variant="ghost-muted"
              size="xs"
              onClick={() => {
                closeMobile();
                backToThreads();
              }}
            >
              <ArrowLeftIcon />
              <T>Threads</T>
            </Button>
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
          </div>
        </SidebarFooter>
      </div>
    </>
  );
}
