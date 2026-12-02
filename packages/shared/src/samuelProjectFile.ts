import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import { SamuelProjectFile, SAMUEL_PROJECT_FILE_SCHEMA_URL } from "@samuel/contracts";

import { fromLenientJson } from "./schemaJson.ts";

export const SamuelProjectFileFromJson = fromLenientJson(SamuelProjectFile);

const decodeSamuelProjectFile = Schema.decodeExit(SamuelProjectFileFromJson);

export function parseSamuelProjectFile(contents: string): SamuelProjectFile | null {
  const decoded = decodeSamuelProjectFile(contents);
  return Exit.isSuccess(decoded) ? decoded.value : null;
}

export function buildSamuelProjectFileJsonSchema(): Record<string, unknown> {
  const document = Schema.toJsonSchemaDocument(SamuelProjectFile, { onExcessProperty: "error" });
  const jsonSchema: Record<string, unknown> = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: SAMUEL_PROJECT_FILE_SCHEMA_URL,
    ...document.schema,
  };
  if (document.definitions && Object.keys(document.definitions).length > 0) {
    jsonSchema.$defs = document.definitions;
  }
  return jsonSchema;
}
