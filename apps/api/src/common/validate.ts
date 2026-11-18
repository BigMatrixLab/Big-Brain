import type { Context } from "hono";
import type { z } from "zod";
import { fromZod, invalid } from "./errors";

/** Parses the JSON body with a schema from @big-brain/validation; invalid_input on failure. */
export async function parseBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    invalid("The request body must be JSON.");
  }
  const result = schema.safeParse(raw);
  if (!result.success) throw fromZod(result.error);
  return result.data;
}

/** Parses the query string (all values are strings) with a schema. */
export function parseQuery<S extends z.ZodType>(c: Context, schema: S): z.infer<S> {
  const result = schema.safeParse(c.req.query());
  if (!result.success) throw fromZod(result.error);
  return result.data;
}
