import { CircleAlert } from "lucide-react";

/** Marks an urgent message. An icon and a word, never colour alone. */
export function UrgentBadge() {
  return (
    <p className="m-0 flex items-center gap-1.5 pb-1 pl-16 text-[12px] font-medium text-danger">
      <CircleAlert className="bb-ico" aria-hidden />
      Urgent
    </p>
  );
}
