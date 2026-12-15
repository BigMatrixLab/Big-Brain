import { sql } from "drizzle-orm";
import { schema } from "@big-brain/db";

/** SQL twin of `isFinishedLane` in packages/shared: the lane is Done, or its name says Review. */
export const laneFinished = sql<boolean>`(${schema.lists.isDone} = 1 or lower(${schema.lists.name}) like '%review%')`.mapWith(Boolean);
