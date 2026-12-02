import { TriangleAlert } from "lucide-react";
import { Alert } from "@big-brain/ui";

/** A calm note above a form's save button: who is on leave that day or deactivated. A warning only; saving still works. */
export function LeaveWarning({ lines, className }: { lines: readonly string[]; className?: string }) {
  if (lines.length === 0) return null;
  return (
    <Alert tone="attention" icon={TriangleAlert} title={lines.length === 1 ? "Check before you save" : `${lines.length} people to check before you save`} titleAs="h3" className={className}>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Alert>
  );
}
