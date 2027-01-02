/* 跨页共享轻量视觉骨架：SearchInput / ProgressRing / PageHero / EmptyState / LoadingState / FilterBar */
import { useState, type ReactNode } from "react";

/** 带内联清除按钮的搜索框（非空时右上显 × 一键清空）。 */
export function SearchInput({
  value,
  onChange,
  placeholder = "搜索…",
  width,
  className = "",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  width?: number | string;
  className?: string;
}): JSX.Element {
  return (
    <span className={"pkt-search-wrap " + className} style={width ? { width } : undefined}>
      <input
        className="pkt-input"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          className="pkt-search-clear"
          aria-label="清空搜索"
          onClick={() => onChange("")}
        >
          ×
        </button>
      )}
    </span>
  );
}

/** 图鉴收集进度环（地区图鉴与全国图鉴共用）。 */
export function ProgressRing({ pct, size = 44 }: { pct: number; size?: number }): JSX.Element {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r={r} fill="none" stroke="var(--line-2, #e2e8f0)" strokeWidth="4" />
      <circle
        cx="22"
        cy="22"
        r={r}
        fill="none"
        stroke="var(--ok, #2f9e66)"
        strokeWidth="4"
        strokeDasharray={`${(c * clamped) / 100} ${c}`}
        strokeLinecap="round"
        transform="rotate(-90 22 22)"
      />
      <text
        x="22"
        y="26"
        textAnchor="middle"
        fontSize="10.5"
        fontWeight="700"
        fill="var(--ink, #1e293b)"
      >
        {clamped}%
      </text>
    </svg>
  );
}

/** 特化页横幅图：图片加载失败自动收起，不操作 DOM。 */
export function PageHero({ src, alt = "" }: { src: string; alt?: string }): JSX.Element | null {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <div className="hero-banner">
      <img src={src} alt={alt} onError={() => setHidden(true)} />
    </div>
  );
}

/** 统一空态卡片（可选重置筛选动作）。 */
export function EmptyState({
  text,
  actionLabel,
  onAction,
}: {
  text: string;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
}): JSX.Element {
  return (
    <div className="pkt-empty">
      <span>{text}</span>
      {actionLabel && onAction && (
        <button type="button" className="pkt-btn pkt-btn-sm primary-plain" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/** 统一加载占位。 */
export function LoadingState({ text = "加载中…" }: { text?: string }): JSX.Element {
  return <div className="pkt-page pkt-loading-box">{text}</div>;
}

/** 统一折叠筛选栏（桌面常驻展开，移动端通过计数按钮抽屉展开）。 */
export function FilterBar({
  activeCount,
  onReset,
  rightSlot,
  children,
}: {
  activeCount: number;
  onReset?: () => void;
  rightSlot?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="page-head" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className="pkt-btn pkt-btn-sm filter-toggle"
          onClick={() => setOpen((v) => !v)}
        >
          筛选{activeCount > 0 ? ` (${activeCount})` : ""}
        </button>
        {activeCount > 0 && onReset && (
          <button type="button" className="pkt-btn pkt-btn-sm link filter-toggle" onClick={onReset}>
            重置
          </button>
        )}
        {rightSlot && (
          <>
            <div className="spacer" />
            {rightSlot}
          </>
        )}
      </div>
      <div className={"filter-bar" + (open ? " open" : "")}>
        <div className="page-head">
          {children}
          {activeCount > 0 && onReset && (
            <button type="button" className="pkt-btn pkt-btn-sm link" onClick={onReset}>
              重置筛选
            </button>
          )}
          <button
            type="button"
            className="pkt-btn pkt-btn-sm filter-toggle"
            onClick={() => setOpen(false)}
          >
            收起筛选
          </button>
        </div>
      </div>
    </>
  );
}

/** 自定义食谱食材/调味料/树果格式化（兼容旧字符串数组、对象数组与顿号文本）。 */
export function fmtRecipeItems(v: unknown): string {
  if (Array.isArray(v)) {
    return v
      .map((x) =>
        x && typeof x === "object" && "name" in x
          ? `${(x as { name: string; count?: number }).name} ×${(x as { count?: number }).count ?? 1}`
          : String(x),
      )
      .join("、");
  }
  return typeof v === "string" && v ? v : "—";
}
