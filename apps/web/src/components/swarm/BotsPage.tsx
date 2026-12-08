import { useAtomValue } from "@effect/atom-react";
import type { ServerProvider } from "@samuel/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { BotIcon, MessageSquareIcon, NetworkIcon, PanelRightIcon } from "lucide-react";
import { type RefObject, useRef, useState } from "react";

import { isElectron } from "../../env";
import { useProjects } from "../../state/entities";
import { useEnvironmentProviders } from "../../state/environments";
import { botsUpsertCommand } from "../../state/swarm";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { BotAvatar } from "./BotAvatar";
import { BotInspector, buildBotDraftPreview, createInitialBotDraft } from "./BotInspector";
import { providerLabel } from "./BotIdentityFields";
import { BotWorkspace } from "./BotWorkspace";
import { useBotWorkspace } from "./useBotWorkspace";

function BotsSessionContent({
  environmentId,
  bots,
  selected,
  creating,
  search,
  refresh,
  providers,
  projects,
  canCreate,
  activeSessionRef,
}: {
  readonly environmentId: ReturnType<typeof useBotWorkspace>["environmentId"];
  readonly bots: ReturnType<typeof useBotWorkspace>["bots"];
  readonly selected: ReturnType<typeof useBotWorkspace>["selected"];
  readonly creating: boolean;
  readonly search: ReturnType<typeof useBotWorkspace>["search"];
  readonly refresh: () => void;
  readonly providers: readonly ServerProvider[];
  readonly projects: ReturnType<typeof useProjects>;
  readonly canCreate: boolean;
  readonly activeSessionRef: RefObject<symbol | null>;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const [sessionToken] = useState(() => Symbol("bot-session"));
  const [draft, setDraft] = useState(() => createInitialBotDraft(selected));
  const groupMode = search.group === true;
  const inspectorOpen = search.inspector !== false && (creating || Boolean(selected));
  const activePreview = creating || selected ? buildBotDraftPreview(draft, providers) : null;
  const previewProvider = providers.find(
    (entry) => entry.instanceId === activePreview?.providerInstanceId,
  );
  const binding = selected?.defaultBinding;
  const savedProvider = providers.find((entry) => entry.instanceId === binding?.providerInstanceId);
  const bindingProviderLabel = activePreview
    ? previewProvider
      ? providerLabel(previewProvider)
      : activePreview.providerInstanceId === binding?.providerInstanceId
        ? binding?.driverKind
        : undefined
    : savedProvider
      ? providerLabel(savedProvider)
      : binding?.driverKind;
  const bindingModel = activePreview ? activePreview.model.trim() : (binding?.model ?? "");
  const bindingLabel =
    bindingProviderLabel || bindingModel
      ? [bindingProviderLabel, bindingModel].filter(Boolean).join(" · ")
      : null;
  const headerAvatar = activePreview?.avatar ?? selected?.avatar;
  const headerName = activePreview?.name.trim() || selected?.name;
  const create = () => {
    if (canCreate) void navigate({ to: "/bots", search: { create: true } });
  };

  return (
    <SidebarInset className="flex h-dvh min-w-0 flex-col overflow-hidden">
      <div
        ref={() => {
          activeSessionRef.current = sessionToken;
          return () => {
            if (activeSessionRef.current === sessionToken) {
              activeSessionRef.current = null;
            }
          };
        }}
        className="flex min-h-0 flex-1"
      >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <WorkspacePageHeader
            electron={isElectron}
            className="justify-between border-b border-border"
          >
            <div className="flex min-w-0 items-center gap-2">
              {selected && !groupMode ? (
                <div className="group flex min-w-0 items-center gap-2.5 rounded-2xl border border-border/80 bg-card px-2.5 py-1 shadow-xs">
                  <div className="relative shrink-0">
                    <BotAvatar
                      avatar={headerAvatar}
                      interactive={selected.status !== "disabled"}
                      mood={selected.status === "disabled" ? "disabled" : "idle"}
                      className="size-7"
                    />
                    <span
                      aria-hidden="true"
                      className={
                        selected.status === "disabled"
                          ? "absolute -end-0.5 -bottom-0.5 size-2 rounded-full bg-muted-foreground/50 ring-2 ring-card"
                          : "absolute -end-0.5 -bottom-0.5 size-2 rounded-full bg-success ring-2 ring-card"
                      }
                    />
                  </div>
                  <div className="min-w-0">
                    <h1 className="truncate text-sm font-semibold">{headerName}</h1>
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
              environmentId={environmentId}
              selected={selected}
              creating={creating}
              bots={bots}
              providers={providers}
              projects={projects}
              preview={activePreview}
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
            bot={selected}
            draft={draft}
            onDraftChange={setDraft}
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
            onStatusChanged={refresh}
            onSaved={(bot) => {
              refresh();
              if (creating && activeSessionRef.current === sessionToken) {
                void navigate({
                  to: "/bots",
                  search: { bot: bot.botId, ...(search.group ? { group: true } : {}) },
                  replace: true,
                });
              }
            }}
          />
        ) : null}
      </div>
    </SidebarInset>
  );
}

export function BotsPage() {
  const { environmentId, bots, selected, creating, search, refresh } = useBotWorkspace();
  const providersMap = useEnvironmentProviders();
  const projects = useProjects().filter((project) => project.environmentId === environmentId);
  const canCreate = useAtomValue(botsUpsertCommand.permissionAtom(environmentId));
  const providers = environmentId ? (providersMap.get(environmentId) ?? []) : [];
  const activeSessionRef = useRef<symbol | null>(null);
  const sessionKey = `${environmentId ?? "none"}:${creating ? "new" : (selected?.botId ?? "none")}`;

  return (
    <BotsSessionContent
      key={sessionKey}
      environmentId={environmentId}
      bots={bots}
      selected={selected}
      creating={creating}
      search={search}
      refresh={refresh}
      providers={providers}
      projects={projects}
      canCreate={canCreate}
      activeSessionRef={activeSessionRef}
    />
  );
}
