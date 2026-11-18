import { schema } from "@big-brain/db";
import { people } from "@big-brain/api-client/mock/fixtures";
import { draftsFor } from "@big-brain/api-client/modules/notifications";
import { seedRows, type ModuleSeed } from "../../seed/types";

/** Each active person's notification centre, as the mock shows it (same titles, links and read state). */
export const seed: ModuleSeed = async () => {
  const rows = people
    .filter((p) => p.status === "active")
    .flatMap((who) =>
      draftsFor(who).map((draft, i) => {
        const at = Date.parse(draft.createdAt);
        return {
          id: `ntf_${who.id.slice(4)}_${String(i + 1).padStart(2, "0")}`,
          userId: who.id,
          kind: draft.kind,
          payload: {
            title: draft.title,
            ...(draft.body ? { body: draft.body } : {}),
            link: draft.link,
            ...(draft.actor ? { actorId: draft.actor.id } : {}),
          },
          readAt: draft.read ? at : null,
          createdAt: at,
        };
      }),
    );
  return [seedRows(schema.notifications, rows)];
};
