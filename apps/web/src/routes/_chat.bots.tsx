import { createFileRoute } from "@tanstack/react-router";

import { BotsPage } from "../components/swarm/BotsPage";

export const Route = createFileRoute("/_chat/bots")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    readonly bot?: string;
    readonly create?: true;
    readonly inspector?: false | undefined;
    readonly group?: true | undefined;
  } => {
    return {
      ...(search.create === true
        ? { create: true }
        : typeof search.bot === "string" && search.bot.length > 0
          ? { bot: search.bot }
          : {}),
      ...(search.inspector === false ? { inspector: false } : {}),
      ...(search.group === true && search.create !== true ? { group: true } : {}),
    };
  },
  component: BotsPage,
});
