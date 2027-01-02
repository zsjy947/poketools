import { useMemo, useState } from "react";
import { useApp } from "../store";
import { FORMAT_CATALOG, FORMAT_SECTIONS, verifyFormats } from "../../data/formats";
import type { FormatMeta } from "../../data/formats";
import { SearchInput } from "../../components/PageChrome";
import { storage } from "../storage";

const PINNED_FORMAT_IDS: ReadonlyArray<string> = [
  "gen9championsvgc2026regmc",
  "gen9vgc2025regi",
  "gen9bssregi",
  "gen9championsbssregmc",
];

function getMechBadge(f: FormatMeta): string | null {
  if (/customgame/i.test(f.id)) return "全机制";
  if (/champions/i.test(f.id) || f.mod.startsWith("champions")) return "超级进化";
  if (f.mod === "gen9") return "太晶化";
  return null;
}

/** 主页：常用/最近赛制置顶 + 搜索筛选 + 大类分组赛制选择（FR-01）。 */
export function HomePage(): JSX.Element {
  const format = useApp((s) => s.format);
  const setFormat = useApp((s) => s.setFormat);
  const go = useApp((s) => s.go);
  const [verify] = useState<{ ok: boolean; missing: string[] }>(() => verifyFormats());
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const [recentIds, setRecentIds] = useState<string[]>(() => storage.loadRecentFormats());

  const selectFormat = (f: FormatMeta, enter: boolean): void => {
    setFormat(f);
    setRecentIds(storage.pushRecentFormat(f.id));
    if (enter) go("team");
  };

  const pinnedFormats = useMemo((): FormatMeta[] => {
    const byId = new Map(FORMAT_CATALOG.map((f) => [f.id, f]));
    const ordered: FormatMeta[] = [];
    const seen = new Set<string>();
    for (const id of [...recentIds, ...PINNED_FORMAT_IDS]) {
      if (seen.has(id)) continue;
      const item = byId.get(id);
      if (!item) continue;
      seen.add(id);
      ordered.push(item);
      if (ordered.length >= 6) break;
    }
    return ordered;
  }, [recentIds]);

  const kw = query.trim().toLowerCase();
  const filteredCatalog = useMemo(() => {
    if (!kw) return FORMAT_CATALOG;
    return FORMAT_CATALOG.filter(
      (f) =>
        f.zhName.toLowerCase().includes(kw) ||
        f.name.toLowerCase().includes(kw) ||
        f.rulesZh.toLowerCase().includes(kw),
    );
  }, [kw]);

  return (
    <div className="page page-home">
      <div className="battle-hero-banner">
        <img
          src="/assets/battle_hero.jpg"
          alt="模拟对战竞技场"
          onError={(e) => ((e.target as HTMLElement).style.display = "none")}
        />
        <div className="battle-hero-overlay">
          <h1>选择赛制</h1>
          <p>
            完全本地 · 单人操控双方或对战 AI · 离线可用 · 数据源：pokemon-showdown（
            {verify && !verify.ok ? `缺失：${verify.missing.join(", ")}` : "赛制校验通过"}）
          </p>
        </div>
      </div>

      <div className="b-format-search">
        <SearchInput value={query} onChange={setQuery} placeholder="搜索赛制名、英文或规则…" />
      </div>

      {!kw && pinnedFormats.length > 0 && (
        <section className="b-pinned-section">
          <div className="format-subgroup-title muted">常用 / 最近赛制</div>
          <div className="b-pinned-formats">
            {pinnedFormats.map((f) => (
              <FormatCard
                key={f.id}
                f={f}
                selected={format?.id === f.id}
                onPick={() => selectFormat(f, false)}
                onEnter={() => selectFormat(f, true)}
              />
            ))}
          </div>
        </section>
      )}

      {FORMAT_SECTIONS.map((section) => {
        const items = filteredCatalog.filter((f) => f.section === section);
        if (kw && items.length === 0) return null;
        const singles = items.filter((f) => f.gameType === "单打");
        const doubles = items.filter((f) => f.gameType === "双打");
        const isCollapsed = !kw && collapsed[section];
        return (
          <section key={section} className="format-section">
            <button
              className="format-section-head"
              onClick={() => setCollapsed({ ...collapsed, [section]: !isCollapsed })}
            >
              <span className="format-section-name">{section}</span>
              <span className="format-section-count muted">{items.length} 个赛制</span>
              <span className="acc-arrow">{isCollapsed ? "›" : "⌄"}</span>
            </button>
            {!isCollapsed && (
              <>
                {[
                  { label: "双打", list: doubles },
                  { label: "单打", list: singles },
                ].map(
                  ({ label, list }) =>
                    list.length > 0 && (
                      <div key={label} className="format-subgroup">
                        <div className="format-subgroup-title muted">{label}</div>
                        <div className="format-grid">
                          {list.map((f) => (
                            <FormatCard
                              key={f.id}
                              f={f}
                              selected={format?.id === f.id}
                              onPick={() => selectFormat(f, false)}
                              onEnter={() => selectFormat(f, true)}
                            />
                          ))}
                        </div>
                      </div>
                    ),
                )}
              </>
            )}
          </section>
        );
      })}
      {kw && filteredCatalog.length === 0 && (
        <div className="empty-hint" style={{ padding: 24, textAlign: "center" }}>
          未找到匹配「{query}」的赛制
        </div>
      )}
      {/* RM-22：选中赛制后按钮吸底悬浮（见 battle.css），未选赛制时不渲染、不占位 */}
      {format && (
        <div className="home-actions">
          <button
            className="primary"
            onClick={() => {
              setRecentIds(storage.pushRecentFormat(format.id));
              go("team");
            }}
          >
            下一步：编辑队伍（{format.zhName}） →
          </button>
        </div>
      )}
    </div>
  );
}

function FormatCard({
  f,
  selected,
  onPick,
  onEnter,
}: {
  f: FormatMeta;
  selected: boolean;
  onPick: () => void;
  onEnter: () => void;
}): JSX.Element {
  const mechBadge = getMechBadge(f);
  const isOts = /\bOTS\b/i.test(f.rulesZh) || /\bOTS\b/i.test(f.name);
  const isBo3 = /bo3/i.test(f.id) || /Bo3/i.test(f.name) || /三局两胜/.test(f.rulesZh);
  return (
    <button
      className={"format-card" + (selected ? " on" : "")}
      onClick={onPick}
      onDoubleClick={onEnter}
      title="单击选中赛制，双击直接进入队伍编辑"
    >
      <div className="format-name">{f.zhName}</div>
      <div className="format-en muted">{f.name}</div>
      <div className="format-badges">
        <span className={"fmt-badge " + (f.gameType === "双打" ? "is-doubles" : "is-singles")}>
          {f.gameType}
        </span>
        <span className="fmt-badge">{f.pick}</span>
        <span className="fmt-badge">Lv.{f.level}</span>
        {mechBadge && <span className="fmt-badge is-mech">{mechBadge}</span>}
        {isOts && <span className="fmt-badge is-mech">OTS</span>}
        {isBo3 && <span className="fmt-badge is-mech">Bo3</span>}
      </div>
      <div className="format-rules muted">{f.rulesZh}</div>
    </button>
  );
}

/** 供测试导出：校验当前赛制下示例队伍 */
export async function quickValidate(
  formatId: string,
  sets: import("../../engine-adapter").PokemonSet[],
): Promise<string[] | null> {
  const { TeamValidator: TV, Dex } = await import("../../engine-adapter");
  Dex.includeFormats();
  return TV.get(Dex.formats.get(formatId) as never).validateTeam(sets);
}
