import { z } from "zod";

/** The ids of a list as the person arranged it. It may be part of the list, when a search or filter hides the rest. */
export const personalOrderInput = z.object({
  ids: z.array(z.string().min(1).max(100)).min(1, "Nothing to arrange.").max(500, "Arrange at most 500 at once."),
});
