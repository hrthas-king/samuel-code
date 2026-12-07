import type {
  BotContextSkill,
  BotId,
  BotMemoryEntry,
  BotMemoryScope,
  BotSkillBinding,
  BotSkillEntry,
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
} from "@samuel/contracts";
import { msg, T, useGT, useMessages } from "gt-react";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useEnvironmentQuery } from "../../state/query";
import {
  botContextSourcesQuery,
  botMemoryUpsertCommand,
  botSkillUpsertCommand,
} from "../../state/swarm";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";

export type BotWorkspaceProject = { readonly id: ProjectId; readonly title: string };

const MEMORY_LABELS = {
  project_shared: msg("Project shared"),
  bot_private: msg("Bot private"),
  user_global: msg("User global"),
};

type EditEntry =
  | {
      readonly kind: "memory";
      readonly scope: BotMemoryScope;
      readonly entry?: BotMemoryEntry;
      readonly name: string;
      readonly content: string;
    }
  | {
      readonly kind: "skill";
      readonly entry?: BotSkillEntry;
      readonly name: string;
      readonly content: string;
    };

function ContextLayer({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="min-w-0 space-y-2 rounded-xl border border-border bg-card p-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export function BotContextPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly botId?: BotId | undefined;
  readonly providerInstanceId: ProviderInstanceId | null;
  readonly projects: readonly BotWorkspaceProject[];
  readonly projectId: ProjectId | null;
  readonly onProjectChange: (projectId: ProjectId | null) => void;
  readonly memoryScopes: readonly BotMemoryScope[];
  readonly onMemoryScopesChange: (scopes: readonly BotMemoryScope[]) => void;
  readonly skillBindings: readonly BotSkillBinding[];
  readonly onSkillBindingsChange: (bindings: readonly BotSkillBinding[]) => void;
  readonly canEdit: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const [editing, setEditing] = useState<EditEntry | null>(null);
  const query = useEnvironmentQuery(
    botContextSourcesQuery({
      environmentId: props.environmentId,
      input: {
        ...(props.botId === undefined ? {} : { botId: props.botId }),
        ...(props.providerInstanceId === null
          ? {}
          : { providerInstanceId: props.providerInstanceId }),
        ...(props.projectId === null ? {} : { projectId: props.projectId }),
        memoryScopes: props.memoryScopes,
        skillBindings: props.skillBindings,
      },
    }),
  );
  const upsertMemory = useAtomCommand(botMemoryUpsertCommand);
  const upsertSkill = useAtomCommand(botSkillUpsertCommand);
  const data = query.data;
  const sameSkill = (left: BotSkillBinding, right: BotSkillBinding) =>
    left.source === right.source && left.ref === right.ref;
  const listSkills = (skills: readonly BotContextSkill[]) =>
    skills.map((skill) => {
      const selected = props.skillBindings.some((binding) => sameSkill(binding, skill));
      return (
        <label key={`${skill.source}:${skill.ref}`} className="flex items-start gap-2 py-1 text-sm">
          <Checkbox
            checked={selected}
            disabled={!props.canEdit || (!skill.available && !selected)}
            onCheckedChange={(enabled) =>
              props.onSkillBindingsChange(
                enabled
                  ? [...props.skillBindings, { source: skill.source, ref: skill.ref }]
                  : props.skillBindings.filter((binding) => !sameSkill(binding, skill)),
              )
            }
          />
          <span className="min-w-0">
            <span className="block break-words">{skill.name}</span>
            <span className="block break-all text-xs text-muted-foreground">{skill.location}</span>
          </span>
        </label>
      );
    });
  const includeMemory = (scope: BotMemoryScope) => (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <Checkbox
        disabled={!props.canEdit}
        checked={props.memoryScopes.includes(scope)}
        onCheckedChange={(checked) =>
          props.onMemoryScopesChange(
            checked
              ? [...props.memoryScopes, scope]
              : props.memoryScopes.filter((entry) => entry !== scope),
          )
        }
      />
      {gt`Include ${{ scope: m(MEMORY_LABELS[scope]) }} memory`}
    </label>
  );
  const listMemories = (entries: readonly BotMemoryEntry[]) =>
    entries.map((entry) => (
      <div
        key={entry.memoryId}
        className="flex items-center justify-between gap-2 border-t border-border/70 py-1.5 text-sm"
      >
        <span className="min-w-0 break-words">{entry.title}</span>
        <Button
          variant="ghost-muted"
          size="icon-xs"
          aria-label={gt`Edit ${{ name: entry.title }}`}
          disabled={!props.canEdit}
          onClick={() =>
            setEditing({
              kind: "memory",
              scope: entry.scope,
              entry,
              name: entry.title,
              content: entry.content,
            })
          }
        >
          <PencilIcon />
        </Button>
      </div>
    ));
  const addMemory = (scope: BotMemoryScope) => (
    <Button
      size="xs"
      variant="ghost-muted"
      disabled={!props.canEdit}
      onClick={() => setEditing({ kind: "memory", scope, name: "", content: "" })}
    >
      <PlusIcon />
      {gt`Add ${{ scope: m(MEMORY_LABELS[scope]) }} memory`}
    </Button>
  );
  const saveEntry = async () => {
    if (!editing || !editing.name.trim() || !editing.content.trim()) return;
    if (editing.kind === "memory") {
      const result = await upsertMemory({
        environmentId: props.environmentId,
        input: {
          ...(editing.entry ? { memoryId: editing.entry.memoryId } : {}),
          scope: editing.scope,
          ...(editing.scope === "project_shared" && props.projectId !== null
            ? { projectId: props.projectId }
            : {}),
          ...(editing.scope === "bot_private" && props.botId !== undefined
            ? { ownerBotId: props.botId }
            : {}),
          title: editing.name.trim(),
          content: editing.content,
          source: editing.entry?.source ?? "manual",
        },
      });
      if (result._tag !== "Success") return;
    } else {
      if (!props.botId) return;
      const result = await upsertSkill({
        environmentId: props.environmentId,
        input: {
          ...(editing.entry ? { skillId: editing.entry.skillId } : {}),
          botId: props.botId,
          name: editing.name.trim(),
          content: editing.content,
        },
      });
      if (result._tag !== "Success") return;
    }
    setEditing(null);
    query.refresh();
  };
  const effective = data
    ? [
        ...[...data.harnessSkills, ...data.projectSkills, ...data.globalSkills]
          .filter((skill) => skill.enabled)
          .map((skill) => ({ key: `${skill.source}:${skill.ref}`, label: skill.location })),
        ...[...data.projectMemories, ...data.globalMemories]
          .filter((entry) => data.memoryScopes.includes(entry.scope))
          .map((entry) => ({ key: entry.memoryId, label: entry.title })),
        ...data.botSkills
          .filter((skill) => skill.enabled)
          .map((skill) => ({ key: skill.skillId, label: skill.name })),
      ]
    : [];
  const entryEditor = editing ? (
    <div className="space-y-2 border-t border-border pt-2">
      <h4 className="text-xs font-medium">
        {editing.kind === "skill" ? gt`Edit skill` : gt`Edit memory`}
      </h4>
      <Input
        aria-label={gt`Name`}
        value={editing.name}
        onChange={(event) => setEditing({ ...editing, name: event.target.value })}
      />
      <Textarea
        aria-label={gt`Content`}
        value={editing.content}
        onChange={(event) => setEditing({ ...editing, content: event.target.value })}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
          <T>Cancel</T>
        </Button>
        <Button
          size="sm"
          disabled={!props.canEdit || !editing.name.trim() || !editing.content.trim()}
          onClick={() => void saveEntry()}
        >
          <T>Save changes</T>
        </Button>
      </div>
    </div>
  ) : null;
  const contextProject = props.projects.find((project) => project.id === props.projectId);

  return (
    <div className="space-y-3">
      <Select<ProjectId>
        value={props.projectId}
        onValueChange={(value) => {
          setEditing(null);
          props.onProjectChange(value);
        }}
      >
        <SelectTrigger aria-label={gt`Context project`}>
          <SelectValue placeholder={gt`Context project`}>{contextProject?.title}</SelectValue>
        </SelectTrigger>
        <SelectPopup>
          {props.projects.map((project) => (
            <SelectItem value={project.id} key={project.id}>
              {project.title}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
      <details className="rounded-xl border border-border bg-card p-3 text-xs">
        <summary className="cursor-pointer font-medium">
          <T>Active context preview</T>
        </summary>
        {effective.length > 0 ? (
          <ul className="mt-2 list-inside list-disc space-y-1 break-words text-muted-foreground">
            {effective.map(({ key, label }) => (
              <li key={key}>{label}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted-foreground">
            <T>No selected memories or skills for this context.</T>
          </p>
        )}
      </details>
      {query.error ? (
        <p role="alert" className="text-sm text-destructive">
          {query.error}
        </p>
      ) : null}
      {query.isPending && !data ? (
        <p role="status" className="text-xs text-muted-foreground">
          <T>Loading context…</T>
        </p>
      ) : null}
      <ContextLayer title={gt`Harness skills`}>
        {data?.harnessSkills.length ? (
          listSkills(data.harnessSkills)
        ) : (
          <p className="text-xs text-muted-foreground">
            <T>No native skills detected.</T>
          </p>
        )}
      </ContextLayer>
      <ContextLayer title={gt`Project folder`}>
        {includeMemory("project_shared")}
        {data && listSkills(data.projectSkills)}
        {data && listMemories(data.projectMemories)}
        {props.projectId === null ? (
          <p className="text-xs text-muted-foreground">
            <T>Select a project to see its skills and shared memory.</T>
          </p>
        ) : (
          addMemory("project_shared")
        )}
        {editing?.kind === "memory" && editing.scope === "project_shared" && entryEditor}
      </ContextLayer>
      <ContextLayer title={gt`Global memory`}>
        {includeMemory("user_global")}
        {includeMemory("bot_private")}
        {data && listMemories(data.globalMemories)}
        {addMemory("user_global")}
        {props.botId && addMemory("bot_private")}
        {editing?.kind === "memory" && editing.scope !== "project_shared" && entryEditor}
      </ContextLayer>
      <ContextLayer title={gt`Global skills`}>
        {data && listSkills(data.globalSkills)}
        {data?.botSkills.map((skill) => (
          <div
            key={skill.skillId}
            className="flex items-center gap-2 border-t border-border/70 py-1.5 text-sm"
          >
            <Checkbox
              aria-label={gt`Include ${{ name: skill.name }}`}
              checked={skill.enabled}
              disabled={!props.canEdit}
              onCheckedChange={async (enabled) => {
                const result = await upsertSkill({
                  environmentId: props.environmentId,
                  input: { ...skill, enabled },
                });
                if (result._tag === "Success") query.refresh();
              }}
            />
            <span className="min-w-0 flex-1 break-words">{skill.name}</span>
            <Button
              aria-label={gt`Edit ${{ name: skill.name }}`}
              variant="ghost-muted"
              size="icon-xs"
              disabled={!props.canEdit}
              onClick={() =>
                setEditing({
                  kind: "skill",
                  entry: skill,
                  name: skill.name,
                  content: skill.content,
                })
              }
            >
              <PencilIcon />
            </Button>
          </div>
        ))}
        {props.botId ? (
          <Button
            size="xs"
            variant="ghost-muted"
            disabled={!props.canEdit}
            onClick={() => setEditing({ kind: "skill", name: "", content: "" })}
          >
            <PlusIcon />
            <T>Add Bot skill</T>
          </Button>
        ) : null}
        {editing?.kind === "skill" && entryEditor}
      </ContextLayer>
    </div>
  );
}
