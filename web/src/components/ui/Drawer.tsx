import { useEffect, type CSSProperties, type ReactNode } from "react";
import { useBackCloser } from "../dialog";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode | undefined;
  side?: "left" | "right" | "bottom" | undefined;
  width?: number | undefined;
  className?: string | undefined;
  children: ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  side = "left",
  width,
  className,
  children,
}: DrawerProps): JSX.Element | null {
  useBackCloser(open, onClose);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const panelClass = ["ui-drawer", `ui-drawer--${side}`, className ?? ""].filter(Boolean).join(" ");
  const panelStyle: CSSProperties | undefined =
    side !== "bottom" && width !== undefined
      ? { width: `${width}px`, maxWidth: "92vw" }
      : undefined;

  return (
    <div className="ui-drawer-backdrop" onClick={onClose}>
      <div
        className={panelClass}
        style={panelStyle}
        role="dialog"
        aria-modal="true"
        onClick={(ev) => ev.stopPropagation()}
      >
        {title !== undefined ? (
          <div className="ui-drawer__head">
            <div className="ui-drawer__title">{title}</div>
            <button type="button" className="ui-drawer__close" aria-label="关闭" onClick={onClose}>
              ×
            </button>
          </div>
        ) : null}
        <div className="ui-drawer__body">{children}</div>
      </div>
    </div>
  );
}
