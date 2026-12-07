import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { BotIcon, MessageSquareIcon, NetworkIcon, PanelRightIcon } from "lucide-react";

import { isElectron } from "../../env";
import { useProjects } from "../../state/entities";
import { useEnvironmentProviders } from "../../state/environments";
import { botsUpsertCommand } from "../../state/swarm";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { BotAvatar } from "./BotAvatar";
import { BotInspector } from "./BotInspector";
import { providerLabel } from "./BotIdentityFields";
import { BotWorkspace } from "./BotWorkspace";
import { useBotWorkspace } from "./useBotWorkspace";

export function BotsPage() {
  const gt = useGT();
  const navigate = useNavigate();
  const { environmentId, bots, selected, creating, search, refresh } = useBotWorkspace();
  const providersMap = useEnvironmentProviders();
  const projects = useProjects().filter((project) => project.environmentId === environmentId);
  const canCreate = useAtomValue(botsUpsertCommand.permissionAtom(environmentId));
  const providers = environmentId ? (providersMap.get(environmentId) ?? []) : [];
  const binding = selected?.defaultBinding;
  const provider = providers.find((entry) => entry.instanceId === binding?.providerInstanceId);
  const bindingLabel = binding
    ? [provider ? providerLabel(provider) : binding.driverKind, binding.model].join(" · ")
    : null;
  const groupMode = search.group === true;
  const inspectorOpen = search.inspector !== false && (creating || Boolean(selected));
  const create = () => {
    if (canCreate) void navigate({ to: "/bots", search: { create: true } });
  };

  return (
    <SidebarInset className="flex h-dvh min-w-0 flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <WorkspacePageHeader
            electron={isElectron}
            className="justify-between border-b border-border"
          >
            <div className="flex min-w-0 items-center gap-2">
              {selected && !groupMode ? (
                <div className="flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-card px-2 py-1">
                  <BotAvatar avatar={selected.avatar} className="size-7" />
                  <div className="min-w-0">
                    <h1 className="truncate text-sm font-semibold">{selected.name}</h1>
                    <div className="truncate text-2xs text-muted-foreground">{bindingLabel}</div>
                  </div>
                </div>
              ) : (
                <div className="flex min-w-0 items-center gap-2">
                  <BotIcon className="size-4 shrink-0 text-muted-foreground" />
                  <h1 className="truncate text-sm font-semibold">
                    {groupMode ? gt`Group Chat` : gt`Bots`}
                  </h1>
                </div>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                size="xs"
                variant={groupMode ? "secondary" : "ghost"}
                aria-label={gt`Group Chat`}
                aria-pressed={groupMode}
                disabled={creating}
                onClick={() =>
                  void navigate({
                    to: "/bots",
                    search: { ...search, group: groupMode ? undefined : true },
                  })
                }
              >
                <MessageSquareIcon />
                <span className="hidden lg:inline">
                  <T>Group Chat</T>
                </span>
              </Button>
              <Button
                size="xs"
                variant="ghost"
                aria-label={gt`Open Swarm`}
                onClick={() => void navigate({ to: "/swarm", search: {} })}
              >
                <NetworkIcon />
                <span className="hidden lg:inline">
                  <T>Open Swarm</T>
                </span>
              </Button>
              {(selected || creating) && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-expanded={inspectorOpen}
                  aria-label={inspectorOpen ? gt`Close Bot inspector` : gt`Open Bot inspector`}
                  onClick={() =>
                    void navigate({
                      to: "/bots",
                      search: { ...search, inspector: inspectorOpen ? false : undefined },
                      replace: true,
                    })
                  }
                >
                  <PanelRightIcon />
                </Button>
              )}
            </div>
          </WorkspacePageHeader>
          {environmentId ? (
            <BotWorkspace
              key={selected?.botId ?? "none"}
              environmentId={environmentId}
              selected={selected}
              creating={creating}
              bots={bots}
              projects={projects}
              groupMode={groupMode}
              canCreate={canCreate}
              onCreate={create}
            />
          ) : (
            <p className="p-6 text-sm text-muted-foreground">
              <T>Connect an environment to manage Bots.</T>
            </p>
          )}
        </div>
        {environmentId && (selected || creating) ? (
          <BotInspector
            key={selected?.botId ?? "new"}
            bot={selected}
            open={inspectorOpen}
            environmentId={environmentId}
            providers={providers}
            projects={projects}
            groupNames={[
              ...new Set(bots.flatMap((bot) => (bot.groupName ? [bot.groupName] : []))),
            ].sort()}
            onClose={() =>
              void navigate({ to: "/bots", search: { ...search, inspector: false }, replace: true })
            }
            onSaved={(bot) => {
              refresh();
              void navigate({
                to: "/bots",
                search: { bot: bot.botId, ...(search.group ? { group: true } : {}) },
                replace: creating,
              });
            }}
          />
        ) : null}
      </div>
    </SidebarInset>
  );
}
