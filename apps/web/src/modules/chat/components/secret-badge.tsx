import { Lock } from "lucide-react";

/** Marks a secret message for the people who can see it. `others` is how many besides the sender. */
export function SecretBadge({ own, others }: { own: boolean; others: number }) {
  const text = own
    ? `Secret. Only you and ${others} ${others === 1 ? "person" : "people"} you chose can see this.`
    : "Secret. Only the people chosen by the sender can see this.";
  return (
    <p className="m-0 flex items-center gap-1.5 pb-1 pl-16 text-[12px] text-text-muted">
      <Lock className="bb-ico" aria-hidden />
      {text}
    </p>
  );
}
