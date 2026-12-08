/* 确认框与弹层容器（自 components/shared.tsx 拆出） */
import { useEffect, useRef, type ReactNode } from "react";

/* ===== 安卓返回键协同 =====
 * MainActivity.onBackPressed → window.__onBackPressed（main.tsx 接线到 closeTopOverlay）：
 * 打开中的弹层（Modal / MxSheet）依次入栈，返回键先关栈顶弹层；栈空返回 false，
 * 由壳继续 hash 后退 / 退出（文档承诺的「返回键 = 前端弹层 → hash → 退出」）。 */
const backStack: Array<() => void> = [];

/** 返回键入口：关闭栈顶弹层返回 true；无弹层返回 false（调用方继续后退/退出）。 */
export function closeTopOverlay(): boolean {
  const close = backStack[backStack.length - 1];
  if (!close) return false;
  close();
  return true;
}

/** 弹层打开期间把关闭器入栈（onClose 走 ref 保最新闭包；调用即自摘、卸载/关闭再兜底摘除）。 */
export function useBackCloser(open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const closer = (): void => {
      const i = backStack.indexOf(closer);
      if (i >= 0) backStack.splice(i, 1);
      closeRef.current();
    };
    backStack.push(closer);
    return () => {
      const i = backStack.indexOf(closer);
      if (i >= 0) backStack.splice(i, 1);
    };
  }, [open]);
}

/* 简易确认（替代 ElMessageBox.confirm；返回 true=确认） */
export function confirmBox(message: string, title = "确认操作"): boolean {
  return window.confirm(`${title}\n\n${message}`);
}

/* 弹层容器（替代 el-dialog） */
export function Modal({
  open,
  title,
  width,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  width?: number;
  onClose: () => void;
  children: ReactNode;
}): JSX.Element | null {
  useBackCloser(open, onClose);
  if (!open) return null;
  return (
    <div className="pkt-modal-mask" onClick={onClose}>
      <div
        className="pkt-modal"
        style={{ width: (width || 560) + "px", maxWidth: "94vw" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pkt-modal-head">
          <span>{title}</span>
          <button className="pkt-modal-x" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="pkt-modal-body">{children}</div>
      </div>
    </div>
  );
}
