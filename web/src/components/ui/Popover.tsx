import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useBackCloser } from "../dialog";

export interface PopoverProps {
  trigger: ReactNode | ((open: boolean) => ReactNode);
  children: ReactNode | ((close: () => void) => ReactNode);
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  align?: "start" | "end" | undefined;
  placement?: "bottom" | "top" | "right" | undefined;
  className?: string | undefined;
  panelClassName?: string | undefined;
  ariaLabel?: string | undefined;
}

export function Popover({
  trigger,
  children,
  open,
  onOpenChange,
  align = "start",
  placement = "bottom",
  className,
  panelClassName,
  ariaLabel,
}: PopoverProps): JSX.Element {
  const [innerOpen, setInnerOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : innerOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) setInnerOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const close = useCallback(() => setOpen(false), [setOpen]);
  const toggle = useCallback(() => setOpen(!isOpen), [isOpen, setOpen]);

  useBackCloser(isOpen, close);

  useEffect(() => {
    if (!isOpen) return;
    const onMouseDown = (ev: MouseEvent): void => {
      const target = ev.target as Node | null;
      if (rootRef.current && target && !rootRef.current.contains(target)) {
        close();
      }
    };
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === "Escape") close();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, close]);

  const rootClass = ["ui-popover", isOpen ? "is-open" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  const panelClass = [
    "ui-popover__panel",
    `ui-popover__panel--${placement}`,
    `ui-popover__panel--align-${align}`,
    panelClassName ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={rootRef} className={rootClass}>
      <span className="ui-popover__trigger" onClick={toggle}>
        {typeof trigger === "function" ? trigger(isOpen) : trigger}
      </span>
      {isOpen ? (
        <div className={panelClass} role="dialog" aria-label={ariaLabel}>
          {typeof children === "function" ? children(close) : children}
        </div>
      ) : null}
    </div>
  );
}
