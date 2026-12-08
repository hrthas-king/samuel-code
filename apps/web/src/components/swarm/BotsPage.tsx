import { useAtomValue } from "@effect/atom-react";
import type { BotId, ServerProvider } from "@samuel/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { MessageSquareIcon, NetworkIcon, PanelRightIcon } from "lucide-react";
import { type RefObject, useRef, useState } from "react";

import { useProjects } from "../../state/entities";
import { useEnvironmentProviders } from "../../state/environments";
import { botsUpsertCommand } from "../../state/swarm";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { BotInspector, buildBotDraftPreview, createInitialBotDraft } from "./BotInspector";
import { type BotSaveCelebration, BotsWorkspaceHeader, BotWorkspace } from "./BotWorkspace";
import { useBotWorkspace } from "./useBotWorkspace";

function BotsSessionContent({
  environmentId,
  bots,
  selected,
  creating,
  search,
  refresh,
  providers,
  hasLoadedProviders,
  projects,
  canCreate,
  saveCelebration,
  onCelebrateSave,
  onCelebrationConsumed,
  activeSessionRef,
}: {
  readonly environmentId: ReturnType<typeof useBotWorkspace>["environmentId"];
  readonly bots: ReturnType<typeof useBotWorkspace>["bots"];
  readonly selected: ReturnType<typeof useBotWorkspace>["selected"];
  readonly creating: boolean;
  readonly search: ReturnType<typeof useBotWorkspace>["search"];
  readonly refresh: () => void;
  readonly providers: readonly ServerProvider[];
  readonly hasLoadedProviders: boolean;
  readonly projects: ReturnType<typeof useProjects>;
  readonly canCreate: boolean;
  readonly saveCelebration: BotSaveCelebration | null;
  readonly onCelebrateSave: (botId: BotId) => void;
  readonly onCelebrationConsumed: (celebrationId: number) => void;
  readonly activeSessionRef: RefObject<symbol | null>;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const [sessionToken] = useState(() => Symbol("bot-session"));
  const [draft, setDraft] = useState(() => createInitialBotDraft(selected));
  const groupMode = search.group === true;
  const inspectorOpen = search.inspector !== false && (creating || Boolean(selected));
  const activePreview = creating || selected ? buildBotDraftPreview(draft, providers) : null;
  const create = () => {
    if (canCreate) void navigate({ to: "/bots", search: { create: true } });
  };
  const headerActions = (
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
  );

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
          {environmentId ? (
            <BotWorkspace
              environmentId={environmentId}
              selected={selected}
              creating={creating}
              bots={bots}
              providers={providers}
              hasLoadedProviders={hasLoadedProviders}
              projects={projects}
              preview={activePreview}
              groupMode={groupMode}
              canCreate={canCreate}
              onCreate={create}
              headerActions={headerActions}
              saveCelebration={saveCelebration}
              onCelebrationConsumed={onCelebrationConsumed}
            />
          ) : (
            <>
              <BotsWorkspaceHeader
                selected={undefined}
                groupMode={groupMode}
                preview={null}
                providers={providers}
                liveState="idle"
                replayKey={0}
                actions={headerActions}
              />
              <p className="p-6 text-sm text-muted-foreground">
                <T>Connect an environment to manage Bots.</T>
              </p>
            </>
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
              if (activeSessionRef.current !== sessionToken) return;
              onCelebrateSave(bot.botId);
              if (creating) {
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
  const loadedProviders = environmentId ? providersMap.get(environmentId) : undefined;
  const hasLoadedProviders = loadedProviders !== undefined;
  const providers = loadedProviders ?? [];
  const activeSessionRef = useRef<symbol | null>(null);
  const [celebrationState, setCelebrationState] = useState<{
    readonly active: BotSaveCelebration | null;
    readonly nextId: number;
  }>({ active: null, nextId: 1 });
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
      hasLoadedProviders={hasLoadedProviders}
      projects={projects}
      canCreate={canCreate}
      saveCelebration={celebrationState.active}
      onCelebrateSave={(botId) =>
        setCelebrationState((current) => ({
          active: { botId, id: current.nextId },
          nextId: current.nextId + 1,
        }))
      }
      onCelebrationConsumed={(celebrationId) =>
        setCelebrationState((current) =>
          current.active?.id === celebrationId ? { active: null, nextId: current.nextId } : current,
        )
      }
      activeSessionRef={activeSessionRef}
    />
  );
}
