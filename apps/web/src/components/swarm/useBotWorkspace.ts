import { useSearch } from "@tanstack/react-router";

import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { botsListQuery } from "../../state/swarm";

export function useBotWorkspace() {
  const primary = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const environmentId = primary ?? environments[0]?.environmentId ?? null;
  const search = useSearch({ from: "/_chat/bots" });
  const query = useEnvironmentQuery(
    environmentId === null
      ? null
      : botsListQuery({ environmentId, input: { includeDisabled: true } }),
  );
  const bots = query.data?.bots ?? [];
  const selected = search.create
    ? undefined
    : search.bot
      ? bots.find((bot) => bot.botId === search.bot)
      : bots[0];
  return {
    environmentId,
    bots,
    selected,
    creating: search.create === true,
    search,
    refresh: query.refresh,
  };
}
