import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Argument, Command, Flag } from "effect/cli";

import { projectLocationFlags } from "./config.ts";
import { printJson, reportThreadErrors, ThreadUsageError, withThreadTools } from "./thread.ts";

const decodeJsonObject = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
);

const swarmCallCommand = Command.make("call", {
  baseDir: projectLocationFlags.baseDir,
  action: Argument.String("action"),
  payloadJson: Flag.String("json-args").pipe(
    Flag.withDescription("JSON object of additional arguments for samuel_swarm."),
    Flag.optional,
  ),
}).pipe(
  Command.withDescription("Invoke a samuel_swarm action against the running Samuel server."),
  Command.withHandler((flags) =>
    reportThreadErrors(
      withThreadTools(
        { baseDir: flags.baseDir, json: true, clientLabel: "samuel swarm cli" },
        (tools) =>
          Effect.gen(function* () {
            const extra = Option.isSome(flags.payloadJson)
              ? yield* decodeJsonObject(flags.payloadJson.value).pipe(
                  Effect.mapError(
                    (cause) =>
                      new ThreadUsageError({
                        detail: `Invalid --json-args JSON: ${cause.message}`,
                      }),
                  ),
                )
              : {};
            const result = yield* tools.call(
              "samuel_swarm",
              { ...extra, action: flags.action },
              Schema.Unknown,
            );
            yield* printJson(result);
          }),
      ),
    ),
  ),
);

export const swarmCommand = Command.make("swarm").pipe(
  Command.withDescription("Manage persistent Bots and cross-Harness Swarm runs."),
  Command.withSubcommands([swarmCallCommand]),
);
