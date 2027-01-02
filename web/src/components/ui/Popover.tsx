import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useBackCloser } from "../dialog";

export interface PopoverProps {
  trigger: ReactNode | ((open: boolean) => ReactNode);
  children: ReactNode | ((close: () => void) => ReactNode);
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  align?: "start" | "end" | undefined;
  placement?: "bottom" | "top" | "right" | undefined;
  portal?: boolean | undefined;
  className?: string | undefined;
  panelClassName?: string | undefined;
  ariaLabel?: string | undefined;
}

const VIEWPORT_MARGIN = 12;

export function Popover({
  trigger,
  children,
  open,
  onOpenChange,
  align = "start",
  placement = "bottom",
  portal = false,
  className,
  panelClassName,
  ariaLabel,
}: PopoverProps): JSX.Element {
  const [innerOpen, setInnerOpen] = useState(false);
  const [portalPos, setPortalPos] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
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

  const updatePortalPos = useCallback(() => {
    if (!portal || !isOpen || !rootRef.current) return;
    const triggerRect = rootRef.current.getBoundingClientRect();
    const panelRect = panelRef.current?.getBoundingClientRect();
    const panelW = panelRect?.width ?? 0;
    const panelH = panelRect?.height ?? 0;

    let top: number;
    let left: number;

    if (placement === "right") {
      left = triggerRect.right + 8;
      top = align === "end" ? triggerRect.bottom - panelH : triggerRect.top;
    } else if (placement === "top") {
      top = triggerRect.top - 6 - panelH;
      left = align === "end" ? triggerRect.right - panelW : triggerRect.left;
    } else {
      top = triggerRect.bottom + 6;
      left = align === "end" ? triggerRect.right - panelW : triggerRect.left;
    }

    const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - panelW - VIEWPORT_MARGIN);
    const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - panelH - VIEWPORT_MARGIN);
    left = Math.min(Math.max(VIEWPORT_MARGIN, left), maxLeft);
    top = Math.min(Math.max(VIEWPORT_MARGIN, top), maxTop);

    setPortalPos({ top, left });
  }, [portal, isOpen, placement, align]);

  useLayoutEffect(() => {
    if (!portal || !isOpen) {
      setPortalPos(null);
      return;
    }
    updatePortalPos();
  }, [portal, isOpen, updatePortalPos]);

  useEffect(() => {
    if (!portal || !isOpen) return;
    window.addEventListener("resize", updatePortalPos);
    window.addEventListener("scroll", updatePortalPos, true);
    return () => {
      window.removeEventListener("resize", updatePortalPos);
      window.removeEventListener("scroll", updatePortalPos, true);
    };
  }, [portal, isOpen, updatePortalPos]);

  useEffect(() => {
    if (!isOpen) return;
    const onMouseDown = (ev: MouseEvent): void => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (rootRef.current && rootRef.current.contains(target)) return;
      if (panelRef.current && panelRef.current.contains(target)) return;
      close();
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
    portal ? "ui-popover__panel--portal" : "",
    panelClassName ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const panelStyle: CSSProperties | undefined = portal
    ? portalPos
      ? { top: `${portalPos.top}px`, left: `${portalPos.left}px` }
      : { top: "0px", left: "0px", visibility: "hidden" }
    : undefined;

  const panelEl = isOpen ? (
    <div
      ref={panelRef}
      className={panelClass}
      style={panelStyle}
      role="dialog"
      aria-label={ariaLabel}
    >
      {typeof children === "function" ? children(close) : children}
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={rootClass}>
      <span className="ui-popover__trigger" onClick={toggle}>
        {typeof trigger === "function" ? trigger(isOpen) : trigger}
      </span>
      {portal && panelEl && typeof document !== "undefined"
        ? createPortal(panelEl, document.body)
        : panelEl}
    </div>
  );
}
