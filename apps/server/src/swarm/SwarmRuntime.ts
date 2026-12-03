import * as Layer from "effect/Layer";

import * as BotService from "./BotService.ts";
import * as SwarmExtensionsService from "./SwarmExtensionsService.ts";
import * as SwarmService from "./SwarmService.ts";
import * as SwarmStore from "./SwarmStore.ts";

const layerBotAndStore = BotService.layer.pipe(Layer.provideMerge(SwarmStore.layer));
const layerSwarmWithBots = SwarmService.layer.pipe(Layer.provideMerge(layerBotAndStore));

export const layer = SwarmExtensionsService.layer.pipe(Layer.provideMerge(layerSwarmWithBots));
