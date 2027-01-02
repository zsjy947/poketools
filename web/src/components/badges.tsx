/* Monoline 图标、游戏商标图标与属性/招式分类徽章（自 components/shared.tsx 拆出） */

/* ---- Monoline 图标（viewBox 24 / stroke 1.85 / round / fill none / currentColor） ---- */
const MONO_ICONS: Record<string, string> = {
  dex:
    '<path d="M12 6.8C10 5.1 7.2 4.5 4 4.5a1 1 0 0 0-1 1v12.8a1 1 0 0 0 1 1c3.2 0 6 .6 8 2.2 2-1.6 4.8-2.2 8-2.2a1 1 0 0 0 1-1V5.5a1 1 0 0 0-1-1c-3.2 0-6 .6-8 2.3z"/>' +
    '<path d="M12 6.8v3.6M12 14.4v7.1"/><circle cx="12" cy="12.4" r="2"/>',
  ev:
    '<path d="M3.5 20h17"/><rect x="5" y="13" width="3.5" height="7" rx="1"/>' +
    '<rect x="10.25" y="9" width="3.5" height="11" rx="1"/>' +
    '<rect x="15.5" y="4.5" width="3.5" height="15.5" rx="1"/>',
  sandwich:
    '<path d="M3.5 9.5C3.5 6.8 7.3 5 12 5s8.5 1.8 8.5 4.5H3.5z"/>' +
    '<path d="M4.5 12.8c1.2-.8 2.4.8 3.6 0s2.4.8 3.6 0 2.4.8 3.6 0 2.4.8 3.6 0"/>' +
    '<path d="M4 15.8h16v1.4a2.3 2.3 0 0 1-2.3 2.3H6.3A2.3 2.3 0 0 1 4 17.2v-1.4z"/>',
  donut:
    '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/>' +
    '<path d="M4.2 10.5c1.5 1.4 3.2 1.2 4.3 0M15.5 10.5c1.1 1.2 2.8 1.4 4.3 0"/>' +
    '<circle cx="9" cy="7.2" r=".7" fill="currentColor" stroke="none"/>' +
    '<circle cx="14.5" cy="6.8" r=".7" fill="currentColor" stroke="none"/>' +
    '<circle cx="16.8" cy="9.2" r=".7" fill="currentColor" stroke="none"/>',
  curry:
    '<path d="M4.5 11h15v2.5a6.5 6.5 0 0 1-6.5 6.5h-2a6.5 6.5 0 0 1-6.5-6.5V11z"/>' +
    '<path d="M2 11h2.5M19.5 11H22"/>' +
    '<path d="M8.8 7.8c0-1.2 1.2-1.4 1.2-2.6M12 7.8c0-1.2 1.2-1.4 1.2-2.6M15.2 7.8c0-1.2 1.2-1.4 1.2-2.6"/>',
  calc:
    '<rect x="4.5" y="2.5" width="15" height="19" rx="2.5"/>' +
    '<rect x="7.5" y="5.5" width="9" height="3.8" rx="1"/>' +
    '<path d="M8.2 13h.01M12 13h.01M15.8 13h.01M8.2 16.5h.01M12 16.5h.01"/>' +
    '<path d="M15.8 15.6v2.6"/>',
  /* 对称交叉双剑（纯线性 20×20 构图） */
  battle:
    '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/>' +
    '<path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/>' +
    '<path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/>' +
    '<path d="M9.5 11.5 6.5 14.5"/><path d="M12.5 14.5 9.5 17.5"/>' +
    '<path d="M5 13l6 6"/><path d="M8 16l-4 4"/><path d="M3 19l2 2"/>',
  games:
    '<path d="M6.8 6.5h10.4a4.5 4.5 0 0 1 4.4 3.7l.7 4.2a3.3 3.3 0 0 1-5.6 2.8l-1.5-1.4H8.8l-1.5 1.4a3.3 3.3 0 0 1-5.6-2.8l.7-4.2a4.5 4.5 0 0 1 4.4-3.7z"/>' +
    '<path d="M8 10v3.6M6.2 11.8h3.6"/>' +
    '<circle cx="15.5" cy="10.8" r=".8" fill="currentColor" stroke="none"/>' +
    '<circle cx="17.5" cy="12.8" r=".8" fill="currentColor" stroke="none"/>',
  home:
    '<path d="M3.5 10.8 12 3.8l8.5 7"/>' +
    '<path d="M5.5 9.5V19a1.8 1.8 0 0 0 1.8 1.8h9.4A1.8 1.8 0 0 0 18.5 19V9.5"/>' +
    '<path d="M9.8 20.8v-5.2a2.2 2.2 0 0 1 4.4 0v5.2"/>',
  back: '<path d="M19 12H5"/><path d="M11 5.4L4.4 12l6.6 6.6"/>',
  forward: '<path d="M5 12h14"/><path d="M13 5.4L19.6 12 13 18.6"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/>' +
    '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  move: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  ability: '<path d="M12 2.5l2.3 6.3 6.2 2.2-6.2 2.2L12 19.5l-2.3-6.3L3.5 11l6.2-2.2z"/>',
  item:
    '<path d="M6.2 8h11.6l1 12.2a1.2 1.2 0 0 1-1.2 1.3H6.4a1.2 1.2 0 0 1-1.2-1.3z"/>' +
    '<path d="M9 8V6.2a3 3 0 0 1 6 0V8"/>' +
    '<path d="M9.5 12.5h5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/>',
  sun:
    '<circle cx="12" cy="12" r="4"/>' +
    '<path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20.4 14.5A8.5 8.5 0 0 1 9.5 3.6a8.5 8.5 0 1 0 10.9 10.9z"/>',
  system: '<rect x="3" y="4" width="18" height="12.5" rx="2"/>' + '<path d="M8 20h8M12 16.5V20"/>',
  chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
  chevronRight: '<path d="M9 6l6 6-6 6"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/>' + '<path d="M9 4v16"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  database:
    '<ellipse cx="12" cy="5.5" rx="8" ry="3"/>' +
    '<path d="M4 5.5v6.5c0 1.66 3.58 3 8 3s8-1.34 8-3V5.5"/>' +
    '<path d="M4 12v6.5c0 1.66 3.58 3 8 3s8-1.34 8-3V12"/>',
  palette:
    '<path d="M12 3a9 9 0 0 0-9 9 9 9 0 0 0 9 9h1.2a2.3 2.3 0 0 0 1.6-4 1.6 1.6 0 0 1 1.1-2.7H18a3 3 0 0 0 3-3A8.3 8.3 0 0 0 12 3z"/>' +
    '<circle cx="7.5" cy="11.5" r=".9" fill="currentColor" stroke="none"/>' +
    '<circle cx="10.2" cy="7.8" r=".9" fill="currentColor" stroke="none"/>' +
    '<circle cx="14.6" cy="7.8" r=".9" fill="currentColor" stroke="none"/>' +
    '<circle cx="16.8" cy="11.2" r=".9" fill="currentColor" stroke="none"/>',
  sparkles:
    '<path d="M12 3l1.9 5.3L19.2 10l-5.3 1.9L12 17.2l-1.9-5.3L4.8 10l5.3-1.7z"/>' +
    '<path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  download: '<path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/>' + '<path d="M4 19h16"/>',
  upload: '<path d="M12 15V4"/><path d="M7.5 8.5L12 4l4.5 4.5"/>' + '<path d="M4 19h16"/>',
  trash:
    '<path d="M4 7h16"/><path d="M9 7V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V7"/>' +
    '<path d="M6.5 7l.8 12.2a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7"/>' +
    '<path d="M10 11v6M14 11v6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
};

export function MonoIcon({ name, size = 22 }: { name: string; size?: number }): JSX.Element {
  return (
    <svg
      className="mono-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: MONO_ICONS[name] || "" }}
    />
  );
}

/* ---- 官方简中商标图标（双版本游戏两枚；U2 竖排形态由 CSS 控制） ---- */
const GAME_ICONS: Record<string, string[]> = {
  "sword-shield": ["sword", "shield"],
  "brilliant-diamond-shining-pearl": ["diamond", "pearl"],
  "legends-arceus": ["arceus"],
  "scarlet-violet": ["scarlet", "violet"],
  "legends-za": ["za"],
};

export function GameIcons({ gid, h = 22 }: { gid: string; h?: number }): JSX.Element {
  return (
    <span className="game-icons" style={{ height: h + "px" }}>
      {(GAME_ICONS[gid] || []).map((k) => (
        <img
          key={k}
          className="game-logo"
          src={`/assets/games/${k}.webp`}
          style={{ height: h + "px" }}
          alt={gid}
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLElement).style.display = "none";
          }}
        />
      ))}
    </span>
  );
}
export function isDualGame(gid: string): boolean {
  return (
    gid === "sword-shield" || gid === "brilliant-diamond-shining-pearl" || gid === "scarlet-violet"
  );
}

/* ---- 属性徽章（雪碧图图标） ---- */
export const TYPE_ICON_POS: Record<string, number> = {
  一般: 0,
  格斗: 1,
  飞行: 2,
  毒: 3,
  地面: 4,
  岩石: 5,
  虫: 6,
  幽灵: 7,
  钢: 8,
  火: 9,
  水: 10,
  草: 11,
  电: 12,
  超能力: 13,
  冰: 14,
  龙: 15,
  恶: 16,
  妖精: 17,
};
const MOVE_CLASS_ICON_POS: Record<string, number> = { physical: 18, special: 19, status: 20 };

export function TypeBadge({
  types,
  plain,
}: {
  types: string | undefined;
  plain?: boolean;
}): JSX.Element {
  const list = (types || "").split(",").filter(Boolean);
  return (
    <span>
      {list.map((t) => (
        <span
          key={t}
          className={"type-badge" + (plain ? " plain" : "")}
          style={{ ["--t" as string]: `var(--type-${t})` }}
        >
          {TYPE_ICON_POS[t] != null && (
            <span className="ti" style={{ ["--iy" as string]: TYPE_ICON_POS[t] }} />
          )}
          {t}
        </span>
      ))}
    </span>
  );
}

export function MoveClassBadge({ cls }: { cls: string | undefined }): JSX.Element {
  const label =
    ({ physical: "物理", special: "特殊", status: "变化" } as Record<string, string>)[cls || ""] ||
    "-";
  return (
    <span className={"mcls-badge mc-" + (cls || "")}>
      {cls != null && cls in MOVE_CLASS_ICON_POS && (
        <span className="ti" style={{ ["--iy" as string]: MOVE_CLASS_ICON_POS[cls]! }} />
      )}
      {label}
    </span>
  );
}
