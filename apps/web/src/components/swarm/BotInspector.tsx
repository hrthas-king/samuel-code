import { useAtomValue } from "@effect/atom-react";
import {
  MINIMALIST_BOT_AVATAR_PRESETS,
  MINIMALIST_BOT_COLORS,
  MINIMALIST_BOT_SHAPES,
  type BotAvatarColor,
  type BotAvatarShape,
  type BotAvatarStyle,
  type BotDefinition,
  type BotMemoryScope,
  type BotRole,
  type BotSkillBinding,
  type EnvironmentId,
  type ProjectId,
  type ProviderInstanceId,
  type ProviderOptionSelection,
  type ServerProvider,
} from "@samuel/contracts";
import { msg, type Msg, T, useGT, useMessages } from "gt-react";
import { BrainIcon, UserRoundIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { useMediaQuery } from "../../hooks/useMediaQuery";
import { botsSetStatusCommand, botsUpsertCommand } from "../../state/swarm";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Sheet, SheetPopup, SheetTitle } from "../ui/sheet";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import {
  BotAvatar,
  BOT_AVATAR_COLORS,
  BOT_AVATAR_SHAPES,
  botAvatarGlowColor,
  DEFAULT_BOT_AVATAR,
} from "./BotAvatar";
import { BotContextPanel, type BotWorkspaceProject } from "./BotContextPanel";
import {
  BotField,
  BotModelBinding,
  BOT_ROLES,
  defaultBotModel,
  providerLabel,
} from "./BotIdentityFields";

export interface BotDraftPreview {
  readonly name: string;
  readonly groupName: string;
  readonly description: string;
  readonly role: BotRole;
  readonly avatar: BotAvatarStyle;
  readonly providerInstanceId: ProviderInstanceId | null;
  readonly model: string;
  readonly hasMemoryOrSkills: boolean;
}

const COLOR_NAMES: Record<BotAvatarColor, string | Msg> = {
  orange: msg({ context: "Bot avatar color" })`Orange`,
  blue: msg("Blue"),
  coral: msg({ context: "Bot avatar color" })`Coral`,
  emerald: msg({ context: "Bot avatar color" })`Emerald`,
  violet: msg({ context: "Bot avatar color" })`Violet`,
  cyan: msg({ context: "Bot avatar color" })`Cyan`,
  gold: msg({ context: "Bot avatar color" })`Gold`,
  slate: msg("Slate"),
  indigo: msg("Indigo"),
  teal: msg("Teal"),
  amber: msg("Amber"),
  rose: msg("Rose"),
  plum: msg("Plum"),
};
const SHAPE_NAMES: Record<BotAvatarShape, string | Msg> = {
  sphere: msg("Sphere"),
  triangle: msg("Triangle"),
  oval: msg("Oval"),
  cube: msg("Cube"),
  capsule: msg("Capsule"),
  drop: msg("Drop"),
  diamond: msg("Diamond"),
  hexagon: msg("Hexagon"),
};

const MINIMALIST_COLOR_SET = new Set<BotAvatarColor>(MINIMALIST_BOT_COLORS);
const LEGACY_MUTED_COLORS = BOT_AVATAR_COLORS.filter((color) => !MINIMALIST_COLOR_SET.has(color));
const MINIMALIST_SHAPE_SET = new Set<BotAvatarShape>(MINIMALIST_BOT_SHAPES);
const LEGACY_EXTRA_SHAPES = BOT_AVATAR_SHAPES.filter((shape) => !MINIMALIST_SHAPE_SET.has(shape));

function AvatarPicker({
  avatar,
  canEdit,
  onChange,
}: {
  readonly avatar: BotAvatarStyle;
  readonly canEdit: boolean;
  readonly onChange: (avatar: BotAvatarStyle) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            aria-label={gt`Change Bot avatar`}
            size="icon-xl"
            variant="ghost"
            disabled={!canEdit}
          />
        }
      >
        <span
          className="relative flex size-12 items-center justify-center rounded-2xl transition-transform"
          style={{
            background: `radial-gradient(circle at 50% 45%, ${botAvatarGlowColor(avatar.color)}, transparent 72%)`,
          }}
        >
          <BotAvatar
            key={`${avatar.color}-${avatar.shape}`}
            avatar={avatar}
            interactive
            motion="pop"
            className="size-10"
          />
        </span>
      </PopoverTrigger>
      <PopoverPopup className="w-fit" align="start">
        <div className="space-y-3 p-2">
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              <T>Character presets</T>
            </p>
            <div className="flex flex-wrap gap-1">
              {MINIMALIST_BOT_AVATAR_PRESETS.map((preset) => {
                const selected = avatar.shape === preset.shape && avatar.color === preset.color;
                const colorLabel = m(COLOR_NAMES[preset.color]);
                const shapeLabel = m(SHAPE_NAMES[preset.shape]);
                return (
                  <Button
                    key={`${preset.shape}-${preset.color}`}
                    aria-label={gt`Preset: ${{ color: colorLabel }} ${{ shape: shapeLabel }}`}
                    aria-pressed={selected}
                    size="icon-sm"
                    variant={selected ? "secondary" : "ghost"}
                    onClick={() => onChange(preset)}
                  >
                    <BotAvatar avatar={preset} className="size-5" />
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              <T>Avatar shape</T>
            </p>
            <div className="flex flex-wrap gap-1">
              {MINIMALIST_BOT_SHAPES.map((shape) => (
                <Button
                  key={shape}
                  aria-label={m(SHAPE_NAMES[shape])}
                  aria-pressed={avatar.shape === shape}
                  size="icon-sm"
                  variant={avatar.shape === shape ? "secondary" : "ghost"}
                  onClick={() => onChange({ ...avatar, shape })}
                >
                  <BotAvatar avatar={{ ...avatar, shape }} className="size-5" />
                </Button>
              ))}
            </div>
            {LEGACY_EXTRA_SHAPES.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <span className="pe-1 text-2xs text-muted-foreground">
                  <T>Classic</T>
                </span>
                {LEGACY_EXTRA_SHAPES.map((shape) => (
                  <Button
                    key={shape}
                    aria-label={m(SHAPE_NAMES[shape])}
                    aria-pressed={avatar.shape === shape}
                    size="icon-sm"
                    variant={avatar.shape === shape ? "secondary" : "ghost"}
                    onClick={() => onChange({ ...avatar, shape })}
                  >
                    <BotAvatar avatar={{ ...avatar, shape }} className="size-5" />
                  </Button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              <T>Avatar color</T>
            </p>
            <div className="flex flex-wrap gap-1">
              {MINIMALIST_BOT_COLORS.map((color) => (
                <Button
                  key={color}
                  aria-label={m(COLOR_NAMES[color])}
                  aria-pressed={avatar.color === color}
                  size="icon-sm"
                  variant={avatar.color === color ? "secondary" : "ghost"}
                  onClick={() => onChange({ ...avatar, color })}
                >
                  <BotAvatar avatar={{ ...avatar, color }} className="size-5" />
                </Button>
              ))}
            </div>
            {LEGACY_MUTED_COLORS.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <span className="pe-1 text-2xs text-muted-foreground">
                  <T>Classic</T>
                </span>
                {LEGACY_MUTED_COLORS.map((color) => (
                  <Button
                    key={color}
                    aria-label={m(COLOR_NAMES[color])}
                    aria-pressed={avatar.color === color}
                    size="icon-sm"
                    variant={avatar.color === color ? "secondary" : "ghost"}
                    onClick={() => onChange({ ...avatar, color })}
                  >
                    <BotAvatar avatar={{ ...avatar, color }} className="size-5" />
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function createInitialBotDraft(bot: BotDefinition | undefined) {
  const defaultAvatar: BotAvatarStyle =
    bot === undefined ? MINIMALIST_BOT_AVATAR_PRESETS[0] : (bot.avatar ?? DEFAULT_BOT_AVATAR);
  return {
    name: bot?.name ?? "",
    groupName: bot?.groupName ?? "",
    description: bot?.description ?? "",
    instructions: bot?.instructions ?? "",
    role: bot?.role ?? ("worker" as const),
    avatar: defaultAvatar,
    provider: bot?.defaultBinding.providerInstanceId ?? null,
    model: bot?.defaultBinding.model ?? null,
    options: bot?.defaultBinding.options ?? ([] as readonly ProviderOptionSelection[]),
    projectIds: bot?.allowedProjectIds ?? ([] as readonly ProjectId[]),
    writablePaths: bot?.writablePaths.join(", ") ?? "",
    note: "",
    memoryScopes:
      bot?.memoryScopes ?? (["bot_private", "project_shared"] as readonly BotMemoryScope[]),
    skillBindings: bot?.skillBindings ?? ([] as readonly BotSkillBinding[]),
  };
}

export type BotDraft = ReturnType<typeof createInitialBotDraft>;

export function buildBotDraftPreview(
  draft: BotDraft,
  providers: readonly ServerProvider[],
): BotDraftPreview {
  const nextInstanceId =
    draft.provider ??
    providers.find((entry) => entry.enabled && entry.installed)?.instanceId ??
    null;
  const nextProvider = providers.find((entry) => entry.instanceId === nextInstanceId);
  return {
    name: draft.name,
    groupName: draft.groupName,
    description: draft.description,
    role: draft.role,
    avatar: draft.avatar,
    providerInstanceId: nextInstanceId,
    model: draft.model ?? defaultBotModel(nextProvider),
    hasMemoryOrSkills: draft.memoryScopes.length > 0 || draft.skillBindings.length > 0,
  };
}

export function BotInspector({
  bot,
  draft,
  onDraftChange,
  open,
  onClose,
  environmentId,
  providers,
  projects,
  groupNames,
  onSaved,
  onStatusChanged,
}: {
  readonly bot: BotDefinition | undefined;
  readonly draft: BotDraft;
  readonly onDraftChange: (updater: (current: BotDraft) => BotDraft) => void;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly environmentId: EnvironmentId;
  readonly providers: readonly ServerProvider[];
  readonly projects: readonly BotWorkspaceProject[];
  readonly groupNames: readonly string[];
  readonly onSaved: (bot: BotDefinition) => void;
  readonly onStatusChanged: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const wide = useMediaQuery({ min: 1150 });
  const [tab, setTab] = useState<"identity" | "context">("identity");
  const [contextProject, setContextProject] = useState<ProjectId | null>(null);
  const [saving, setSaving] = useState(false);
  const canEdit = useAtomValue(botsUpsertCommand.permissionAtom(environmentId));
  const canChangeStatus = useAtomValue(botsSetStatusCommand.permissionAtom(environmentId));
  const saveBot = useAtomCommand(botsUpsertCommand);
  const setBotStatus = useAtomCommand(botsSetStatusCommand);
  const instanceId =
    draft.provider ??
    providers.find((entry) => entry.enabled && entry.installed)?.instanceId ??
    null;
  const provider = providers.find((entry) => entry.instanceId === instanceId);
  const driverKind =
    provider?.driver ??
    (bot?.defaultBinding.providerInstanceId === instanceId
      ? bot?.defaultBinding.driverKind
      : undefined);
  const model = draft.model ?? defaultBotModel(provider);
  const allowedContextProjects = projects.filter(
    (project) => !bot?.allowedProjectIds.length || bot.allowedProjectIds.includes(project.id),
  );
  const pickedProject =
    allowedContextProjects.find((project) => project.id === contextProject)?.id ??
    allowedContextProjects[0]?.id ??
    null;
  const update = (fields: Partial<BotDraft>) => {
    onDraftChange((current) => ({ ...current, ...fields }));
  };
  const changeProvider = (providerId: ProviderInstanceId) =>
    update({
      provider: providerId,
      model: defaultBotModel(providers.find((entry) => entry.instanceId === providerId)),
      options: [],
    });
  const save = async () => {
    if (!canEdit || !draft.name.trim() || !model.trim() || !driverKind || !instanceId) return;
    const submittedNote = draft.note;
    setSaving(true);
    const result = await saveBot({
      environmentId,
      input: {
        ...(bot === undefined ? {} : { botId: bot.botId }),
        name: draft.name.trim(),
        groupName: draft.groupName.trim(),
        avatar: draft.avatar,
        role: draft.role,
        description: draft.description.trim(),
        instructions: draft.instructions,
        defaultBinding: {
          providerInstanceId: instanceId,
          driverKind,
          model: model.trim(),
          options: draft.options,
        },
        allowedProviderInstanceIds: [
          ...new Set([instanceId, ...(bot?.allowedProviderInstanceIds ?? [])]),
        ],
        allowedProjectIds: draft.projectIds,
        writablePaths: draft.writablePaths
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
        memoryScopes: draft.memoryScopes,
        skillBindings: draft.skillBindings,
        ...(submittedNote.trim() ? { note: submittedNote.trim() } : {}),
      },
    });
    setSaving(false);
    if (result._tag === "Success") {
      onDraftChange((current) =>
        current.note === submittedNote ? { ...current, note: "" } : current,
      );
      onSaved(result.value);
    }
  };

  if (!open) return null;
  const title = draft.name.trim() || bot?.name || gt`New Bot`;
  const body = (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="relative flex shrink-0 flex-col items-center gap-2 border-b border-border px-3 py-4 text-center">
        {wide ? (
          <div className="absolute end-2 top-2">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={gt`Close Bot inspector`}
              onClick={onClose}
            >
              <XIcon />
            </Button>
          </div>
        ) : null}
        <AvatarPicker
          avatar={draft.avatar}
          canEdit={canEdit && !saving}
          onChange={(avatar) => update({ avatar })}
        />
        {wide ? (
          <h2 className="max-w-full truncate text-base font-semibold">{title}</h2>
        ) : (
          <SheetTitle className="max-w-full">
            <span className="block truncate">{title}</span>
          </SheetTitle>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Badge variant="secondary" size="sm">
            {m(BOT_ROLES[draft.role])}
          </Badge>
          {!wide && draft.groupName.trim() ? (
            <Badge variant="outline" size="sm">
              {draft.groupName.trim()}
            </Badge>
          ) : null}
          {bot ? (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Switch
                checked={bot.status === "active"}
                disabled={!canChangeStatus}
                onCheckedChange={async (active) => {
                  const result = await setBotStatus({
                    environmentId,
                    input: { botId: bot.botId, status: active ? "active" : "disabled" },
                  });
                  if (result._tag === "Success") onStatusChanged();
                }}
              />
              <T>Enabled</T>
            </label>
          ) : null}
        </div>
        {!wide && (provider || driverKind) ? (
          <div className="max-w-full truncate text-2xs text-muted-foreground">
            {[provider ? providerLabel(provider) : driverKind, model.trim()]
              .filter(Boolean)
              .join(" · ")}
          </div>
        ) : null}
        <div className="flex items-center gap-1">
          <Button
            size="xs"
            variant={tab === "identity" ? "secondary" : "ghost"}
            aria-pressed={tab === "identity"}
            onClick={() => setTab("identity")}
          >
            <UserRoundIcon />
            <T>Identity &amp; Binding</T>
          </Button>
          <Button
            size="xs"
            variant={tab === "context" ? "secondary" : "ghost"}
            aria-pressed={tab === "context"}
            onClick={() => setTab("context")}
          >
            <BrainIcon />
            <T>Memory &amp; Skills</T>
          </Button>
        </div>
      </header>
      <ScrollArea className="min-h-0 flex-1" observeContent>
        <div className="space-y-3 p-4">
          {tab === "identity" ? (
            <fieldset disabled={!canEdit || saving} className="min-w-0 space-y-3">
              <BotField label={gt`Name`}>
                <Input
                  aria-label={gt`Name`}
                  value={draft.name}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </BotField>
              <BotField label={gt`Group`}>
                <Input
                  list="bot-group-names"
                  aria-label={gt`Group`}
                  placeholder={gt`Ungrouped`}
                  maxLength={80}
                  value={draft.groupName}
                  onChange={(event) => update({ groupName: event.target.value })}
                />
                <datalist id="bot-group-names">
                  {groupNames.map((group) => (
                    <option key={group} value={group} />
                  ))}
                </datalist>
              </BotField>
              <BotField label={gt`Role`}>
                <Select<BotRole>
                  value={draft.role}
                  onValueChange={(role) => {
                    if (role) update({ role });
                  }}
                >
                  <SelectTrigger aria-label={gt`Role`}>
                    <SelectValue>{m(BOT_ROLES[draft.role])}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    {(Object.keys(BOT_ROLES) as BotRole[]).map((role) => (
                      <SelectItem key={role} value={role}>
                        {m(BOT_ROLES[role])}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </BotField>
              <BotField label={gt`Description`}>
                <Input
                  aria-label={gt`Description`}
                  value={draft.description}
                  onChange={(event) => update({ description: event.target.value })}
                />
              </BotField>
              <BotField label={gt`Instructions`}>
                <Textarea
                  aria-label={gt`Instructions`}
                  value={draft.instructions}
                  onChange={(event) => update({ instructions: event.target.value })}
                />
              </BotField>
              <BotModelBinding
                bot={bot}
                providers={providers}
                instanceId={instanceId}
                model={model}
                options={draft.options}
                onProviderChange={changeProvider}
                onModelChange={(value) => update({ model: value, options: [] })}
                onOptionChange={(id, value) =>
                  update({
                    options: [...draft.options.filter((option) => option.id !== id), { id, value }],
                  })
                }
              />
              <BotField label={gt`Allowed Writable Paths (comma-separated, blank for read-only)`}>
                <Input
                  aria-label={gt`Writable paths`}
                  value={draft.writablePaths}
                  onChange={(event) => update({ writablePaths: event.target.value })}
                />
              </BotField>
              <BotField label={gt`Allowed projects`}>
                <div className="space-y-1.5 text-xs">
                  {projects.map((project) => (
                    <label key={project.id} className="flex items-center gap-2">
                      <Checkbox
                        checked={draft.projectIds.includes(project.id)}
                        onCheckedChange={(enabled) =>
                          update({
                            projectIds: enabled
                              ? [...draft.projectIds, project.id]
                              : draft.projectIds.filter((id) => id !== project.id),
                          })
                        }
                      />
                      {project.title}
                    </label>
                  ))}
                  {draft.projectIds.length === 0 ? (
                    <p className="text-muted-foreground">
                      <T>All projects allowed</T>
                    </p>
                  ) : null}
                </div>
              </BotField>
              <BotField label={gt`Change note`}>
                <Input
                  aria-label={gt`Change note`}
                  value={draft.note}
                  onChange={(event) => update({ note: event.target.value })}
                />
              </BotField>
              {bot?.bindingHistory.length ? (
                <details className="space-y-2 rounded-lg border border-border p-3 text-xs">
                  <summary className="cursor-pointer font-medium">
                    <T>Binding history</T>
                  </summary>
                  <ul className="space-y-2">
                    {[...bot.bindingHistory].reverse().map((entry) => (
                      <li
                        key={`${entry.version}:${entry.instructionsVersion}:${entry.changedAt}`}
                        className="break-words text-muted-foreground tabular-nums"
                      >
                        v{entry.version} · {entry.binding.providerInstanceId} ·{" "}
                        {entry.binding.model}
                        {entry.note ? <p>{entry.note}</p> : null}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </fieldset>
          ) : (
            <BotContextPanel
              environmentId={environmentId}
              botId={bot?.botId}
              providerInstanceId={instanceId}
              projects={allowedContextProjects}
              projectId={pickedProject}
              onProjectChange={setContextProject}
              canEdit={canEdit && !saving}
              memoryScopes={draft.memoryScopes}
              onMemoryScopesChange={(memoryScopes) => update({ memoryScopes })}
              skillBindings={draft.skillBindings}
              onSkillBindingsChange={(skillBindings) => update({ skillBindings })}
            />
          )}
        </div>
      </ScrollArea>
      <footer className="flex shrink-0 justify-end border-t border-border p-3">
        <Button
          disabled={!canEdit || saving || !draft.name.trim() || !model.trim() || !driverKind}
          onClick={() => void save()}
        >
          {bot ? gt`Save changes` : gt`Create Bot`}
        </Button>
      </footer>
    </div>
  );
  return wide ? (
    <aside
      aria-label={gt`Bot inspector`}
      className="flex min-h-0 w-[22rem] shrink-0 flex-col border-s border-border bg-card"
    >
      {body}
    </aside>
  ) : (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetPopup side="right">{body}</SheetPopup>
    </Sheet>
  );
}
