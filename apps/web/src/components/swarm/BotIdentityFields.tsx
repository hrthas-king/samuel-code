import {
  type BotDefinition,
  type BotRole,
  type ProviderInstanceId,
  type ProviderOptionDescriptor,
  type ProviderOptionSelection,
  type ServerProvider,
  type ServerProviderModel,
} from "@samuel/contracts";
import { getProviderOptionCurrentLabel } from "@samuel/shared/model";
import { msg, T, useGT, useMessages } from "gt-react";
import type { ReactNode } from "react";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "../ui/combobox";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";

export const BOT_ROLES = {
  coordinator: msg("Coordinator"),
  worker: msg("Worker"),
  reviewer: msg("Reviewer"),
  researcher: msg("Researcher"),
  specialist: msg("Specialist"),
} satisfies Record<BotRole, unknown>;

export function BotField({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}

export function providerLabel(provider: ServerProvider): string {
  return provider.displayName ?? provider.instanceId;
}

export function defaultBotModel(provider: ServerProvider | undefined): string {
  return provider?.models.find((model) => model.isDefault)?.slug ?? provider?.models[0]?.slug ?? "";
}

function ProviderChoice({ provider }: { readonly provider: ServerProvider }) {
  const gt = useGT();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <ProviderInstanceIcon
        driverKind={provider.driver}
        displayName={providerLabel(provider)}
        className="size-5"
      />
      <div className="min-w-0 flex-1">
        <span className="block truncate text-sm">{providerLabel(provider)}</span>
        <span className="block truncate text-2xs text-muted-foreground tabular-nums">
          {provider.version ? `${provider.version} · ` : ""}
          {provider.enabled && provider.installed && provider.status !== "error"
            ? gt`Available`
            : gt`Offline`}
        </span>
      </div>
    </div>
  );
}

export function BotModelBinding({
  bot,
  providers,
  instanceId,
  model,
  options,
  onProviderChange,
  onModelChange,
  onOptionChange,
}: {
  readonly bot: BotDefinition | undefined;
  readonly providers: readonly ServerProvider[];
  readonly instanceId: ProviderInstanceId | null;
  readonly model: string;
  readonly options: readonly ProviderOptionSelection[];
  readonly onProviderChange: (value: ProviderInstanceId) => void;
  readonly onModelChange: (value: string) => void;
  readonly onOptionChange: (id: string, value: string | boolean) => void;
}) {
  const gt = useGT();
  const provider = providers.find((entry) => entry.instanceId === instanceId);
  const models = provider?.models ?? [];
  const selectedModel = models.find((entry) => entry.slug === model) ?? null;
  const optionDescriptors = selectedModel?.capabilities?.optionDescriptors ?? [];
  return (
    <>
      <BotField label={gt`Harness`}>
        <Select<ProviderInstanceId>
          value={instanceId}
          onValueChange={(value) => {
            if (value) onProviderChange(value);
          }}
        >
          <SelectTrigger aria-label={gt`Harness`} size="lg">
            {provider ? (
              <ProviderChoice provider={provider} />
            ) : (
              <SelectValue placeholder={gt`Choose a Harness`} />
            )}
          </SelectTrigger>
          <SelectPopup>
            {providers.map((entry) => (
              <SelectItem key={entry.instanceId} value={entry.instanceId}>
                <ProviderChoice provider={entry} />
              </SelectItem>
            ))}
            {!provider && bot ? (
              <SelectItem value={bot.defaultBinding.providerInstanceId}>
                {bot.defaultBinding.providerInstanceId} · {gt`Offline`}
              </SelectItem>
            ) : null}
          </SelectPopup>
        </Select>
      </BotField>
      <BotField label={gt`Model`}>
        <Combobox<ServerProviderModel>
          key={instanceId}
          items={models}
          value={selectedModel}
          itemToStringLabel={(entry) => entry.name}
          itemToStringValue={(entry) => entry.slug}
          autoHighlight
          onValueChange={(entry) => {
            if (entry) onModelChange(entry.slug);
          }}
        >
          <ComboboxInput
            aria-label={gt`Search models`}
            placeholder={gt`Search models`}
            disabled={models.length === 0}
          />
          <ComboboxPopup>
            <ComboboxEmpty>
              <T>No models found</T>
            </ComboboxEmpty>
            <ComboboxList>
              {(entry: ServerProviderModel) => (
                <ComboboxItem key={entry.slug} value={entry}>
                  {entry.name}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxPopup>
        </Combobox>
        <details
          open={model.length > 0 && selectedModel === null ? true : undefined}
          className="space-y-1.5"
        >
          <summary className="cursor-pointer text-xs text-muted-foreground">
            <T>Custom model ID</T>
          </summary>
          <Input
            aria-label={gt`Custom model ID`}
            value={model}
            onChange={(event) => onModelChange(event.target.value)}
          />
        </details>
      </BotField>
      {optionDescriptors.map((descriptor) => (
        <BotOption
          key={descriptor.id}
          descriptor={descriptor}
          value={options.find((option) => option.id === descriptor.id)?.value}
          onChange={(value) => onOptionChange(descriptor.id, value)}
        />
      ))}
    </>
  );
}

function BotOption({
  descriptor,
  value,
  onChange,
}: {
  readonly descriptor: ProviderOptionDescriptor;
  readonly value: string | boolean | undefined;
  readonly onChange: (value: string | boolean) => void;
}) {
  const m = useMessages();
  if (descriptor.type === "boolean") {
    return (
      <div className="flex items-center justify-between gap-2 text-sm">
        {descriptor.label}
        <Switch
          aria-label={descriptor.label}
          checked={typeof value === "boolean" ? value : (descriptor.currentValue ?? false)}
          onCheckedChange={onChange}
        />
      </div>
    );
  }
  const defaultChoice = descriptor.options.find((option) => option.isDefault)?.id;
  return (
    <BotField label={descriptor.label}>
      <Select<string>
        value={
          typeof value === "string" ? value : (descriptor.currentValue ?? defaultChoice ?? null)
        }
        onValueChange={(next) => {
          if (next !== null) onChange(next);
        }}
      >
        <SelectTrigger aria-label={descriptor.label}>
          <SelectValue
            placeholder={getProviderOptionCurrentLabel(descriptor) ?? m(msg("Default"))}
          />
        </SelectTrigger>
        <SelectPopup>
          {descriptor.options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </BotField>
  );
}
