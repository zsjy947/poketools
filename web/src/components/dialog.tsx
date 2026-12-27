/* 确认框与弹层容器（自 components/shared.tsx 拆出） */
import { useEffect, useRef, type ReactNode } from "react";

/* ===== 安卓返回键协同 =====
 * MainActivity.onBackPressed → window.__onBackPressed（main.tsx 接线到 closeTopOverlay）：
 * 1. 优先关闭打开中的弹层（Modal / MxSheet，依次入 backStack）；
 * 2. 无弹层时询问低优先级子页返回处理器（backHandlers，如模拟对战子页回退到对战主页）；
 * 3. 均未消费返回 false，由壳继续 hash 后退 / 退出（返回键 = 前端弹层 → 子页 → hash → 退出）。 */
const backStack: Array<() => void> = [];
const backHandlers: Array<() => boolean> = [];

/** 返回键入口：优先关栈顶弹层；无弹层时依次询问子页返回处理器；均未消费返回 false。 */
export function closeTopOverlay(): boolean {
  const close = backStack[backStack.length - 1];
  if (close) {
    close();
    return true;
  }
  for (let i = backHandlers.length - 1; i >= 0; i--) {
    if (backHandlers[i]!()) return true;
  }
  return false;
}

/** 注册低优先级返回键处理器（弹层全部关闭后才触发）；返回注销函数。 */
export function registerBackHandler(handler: () => boolean): () => void {
  backHandlers.push(handler);
  return () => {
    const i = backHandlers.indexOf(handler);
    if (i >= 0) backHandlers.splice(i, 1);
  };
}

/** 组件挂载期间注册返回键处理器（handler 走 ref 保最新闭包）。 */
export function useBackHandler(handler: () => boolean): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => registerBackHandler(() => handlerRef.current()), []);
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
