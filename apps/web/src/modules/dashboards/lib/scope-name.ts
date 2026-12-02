import { type EntityFilter } from "@/shell/entity-filter";
import { ENTITY_NAME } from "../lib/dashboard-format";

export function scopeName(entity: EntityFilter): string {
  return entity === "all" ? "Company and Lab" : ENTITY_NAME[entity];
}
