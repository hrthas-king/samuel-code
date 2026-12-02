import type { APIRoute } from "astro";

import { buildSamuelProjectFileJsonSchema } from "@samuel/shared/samuelProjectFile";

export const GET: APIRoute = () =>
  new Response(`${JSON.stringify(buildSamuelProjectFileJsonSchema(), null, 2)}\n`, {
    headers: { "Content-Type": "application/json" },
  });
