import { forwardRef, type AnchorHTMLAttributes } from "react";
import { ArrowUpRight } from "lucide-react";
import { cx } from "../lib/cx";

export interface LinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  /**
   * A link that leaves Big-Matrix Ops: opens in a new tab, ends with an arrow and
   * tells screen readers "(opens in a new tab)".
   */
  external?: boolean;
}

/**
 * Inline text link. Links go somewhere; buttons do something.
 * Text says where it goes ("Open the Q3 budget"), never "click here".
 * Spec: design/components/standard/Link.
 */
export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { external, className, children, target, rel, ...rest },
  ref,
) {
  if (!external) {
    return (
      <a ref={ref} className={cx("bb-link", className)} target={target} rel={rel} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <a
      ref={ref}
      className={cx("bb-link inline-flex items-center gap-[3px]", className)}
      target={target ?? "_blank"}
      rel={rel ?? "noopener noreferrer"}
      {...rest}
    >
      {children}
      <ArrowUpRight className="bb-ico" aria-hidden />
      <span className="bb-sr">(opens in a new tab)</span>
    </a>
  );
});
