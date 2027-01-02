import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "accent" | "success" | "warn" | "danger" | "info";

export interface BadgeProps {
  tone?: BadgeTone | undefined;
  size?: "sm" | "md" | undefined;
  dot?: boolean | undefined;
  className?: string | undefined;
  children: ReactNode;
}

export function Badge({
  tone = "neutral",
  size = "md",
  dot = false,
  className,
  children,
}: BadgeProps): JSX.Element {
  const classes = ["ui-badge", `ui-badge--${tone}`, `ui-badge--${size}`, className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={classes}>
      {dot ? <span className="ui-badge__dot" aria-hidden="true" /> : null}
      <span className="ui-badge__label">{children}</span>
    </span>
  );
}
