/* 全国图鉴页（独立于游戏）：1025 物种全量形态的收集网格。
 * 标记为物种级（形态共享），经 user.ts 全局传播与各地区图鉴自动双向同步；
 * 卡片点击跳详情 national 模式（裁剪图鉴介绍/获取方式/招式表三区）。 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiGet, apiSend, TYPE_LIST } from "../data/api";
import { stateCounts, NATIONAL_DEX } from "../state/user";
import type { FormBadge } from "../data/pokemon";
import { TypeBadge } from "../components/badges";
import { PokeToggle, PokeImg } from "../components/pokedex";
import { toast } from "../components/toast";
import { confirmBox } from "../components/dialog";
import { useIsMobile } from "../lib/useIsMobile";
import { MxBulkBar, MxHead, MxRow, MxSheet, MxTypeGrid } from "../components/mobiledex";
import { EmptyState, ProgressRing, SearchInput } from "../components/PageChrome";

interface NatEntry {
  ndex: number;
  species_id: number;
  name_zh: string;
  name_en: string;
  types: string;
  form_id: number;
  form_count: number;
  generation: number;
  badges: FormBadge[];
  caught: boolean;
}

const BADGE_ZH: Record<FormBadge, string> = {
  region: "地区形态",
  mega: "Mega",
  gmax: "超极巨化",
  cosmetic: "外观形态",
};
const GEN_ZH = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];

export function NationalDexPage(): JSX.Element {
  const [loading, setLoading] = useState(false);
  const [raw, setRaw] = useState<NatEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState<"all" | "caught" | "uncaught">("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [badgeFilter, setBadgeFilter] = useState("");
  const [genFilter, setGenFilter] = useState("");
  const [q, setQ] = useState("");
  const [markMode, setMarkMode] = useState(false);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [sheet, setSheet] = useState(false);
  const isMobile = useIsMobile();

  const refreshCounts = useCallback(() => setCounts(stateCounts()), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    apiGet("/api/national")
      .then((data) => {
        if (!alive) return;
        setRaw(data.entries as NatEntry[]);
        setTotal(data.total);
        refreshCounts();
      })
      .catch(() => {
        /* 空列表由占位文案兜底 */
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [refreshCounts]);

  const entries = useMemo(() => {
    let list = raw;
    if (filter === "caught") list = list.filter((e) => e.caught);
    if (filter === "uncaught") list = list.filter((e) => !e.caught);
    if (typeFilter) list = list.filter((e) => e.types.split(",").includes(typeFilter));
    if (badgeFilter) list = list.filter((e) => e.badges.includes(badgeFilter as FormBadge));
    if (genFilter) list = list.filter((e) => String(e.generation) === genFilter);
    const kw = q.trim().toLowerCase();
    if (kw)
      list = list.filter(
        (e) =>
          e.name_zh.toLowerCase().includes(kw) ||
          (e.name_en || "").toLowerCase().includes(kw) ||
          String(e.ndex) === kw.replace(/^#/, ""),
      );
    return list;
  }, [raw, filter, typeFilter, badgeFilter, genFilter, q]);

  const caughtCount = counts[NATIONAL_DEX] || 0;
  const progressPct = total ? Math.round((caughtCount / total) * 100) : 0;

  async function toggle(e: NatEntry): Promise<void> {
    const prev = e.caught;
    setRaw((rows) =>
      rows.map((x) => (x.species_id === e.species_id ? { ...x, caught: !prev } : x)),
    );
    try {
      await apiSend("PUT", "/api/state", {
        profile_id: 1,
        dex_id: NATIONAL_DEX,
        species_id: e.species_id,
        caught: !prev,
      });
      refreshCounts();
    } catch (err) {
      setRaw((rows) =>
        rows.map((x) => (x.species_id === e.species_id ? { ...x, caught: prev } : x)),
      );
      toast("标记失败：" + (err as Error).message, "error");
    }
  }

  async function bulkSet(ids: number[], caught: boolean, label: string): Promise<boolean> {
    const ok = confirmBox(`${label}：将影响 ${ids.length} 只宝可梦（各地区图鉴将自动同步）`);
    if (!ok) return false;
    try {
      await apiSend("POST", "/api/state/bulk", {
        profile_id: 1,
        dex_id: NATIONAL_DEX,
        caught,
        species_ids: ids,
      });
      const data = await apiGet("/api/national");
      setRaw(data.entries as NatEntry[]);
      refreshCounts();
      toast(caught ? `已标记 ${ids.length} 只` : `已清除 ${ids.length} 只标记`, "success");
      return true;
    } catch (err) {
      toast("批量操作失败：" + (err as Error).message, "error");
      return false;
    }
  }

  function onCardClick(e: NatEntry): void {
    if (markMode) {
      void toggle(e);
      return;
    }
    location.hash = `#/pokemon/${e.species_id}?national=1`;
  }

  /* ===== 手机端（≤768）原生分支：同地区图鉴列表模式 + 世代/形态筛选进抽屉 ===== */
  if (isMobile) {
    const bulkSelected = async (caught: boolean) => {
      const done = await bulkSet([...sel], caught, caught ? "标记所选" : "清除所选");
      if (done) {
        setSel(new Set());
        setMarkMode(false);
      }
    };
    const badgeList = (Object.keys(BADGE_ZH) as FormBadge[]).map((b) => ({
      k: b,
      label: BADGE_ZH[b],
    }));
    return (
      <div className="pkt-page mx-page">
        <button className="back-btn mx-back" onClick={() => (location.hash = "#/home")}>
          ← 返回首页
        </button>
        <MxHead
          title="全国图鉴 · 收集追踪"
          caught={caughtCount}
          total={total}
          hint="与各地区图鉴自动同步"
        />
        <div className="mx-tools">
          <div className="mx-tools-row">
            <input
              className="mx-search"
              placeholder="搜索名称/编号…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button
              className={"mx-btn" + (markMode ? " dark" : " ghost")}
              onClick={() => {
                setMarkMode((v) => !v);
                setSel(new Set());
              }}
            >
              {markMode ? "退出" : "批量"}
            </button>
          </div>
          <div className="mx-filters">
            <div className="mx-seg">
              {(
                [
                  ["all", "全部"],
                  ["caught", "已收集"],
                  ["uncaught", "未收集"],
                ] as const
              ).map(([v, t]) => (
                <button key={v} className={filter === v ? " on" : ""} onClick={() => setFilter(v)}>
                  {t}
                </button>
              ))}
            </div>
            <button
              className={"mx-btn ghost" + (typeFilter || badgeFilter || genFilter ? " on" : "")}
              onClick={() => setSheet(true)}
            >
              {(() => {
                const active = [
                  typeFilter,
                  badgeFilter ? BADGE_ZH[badgeFilter as FormBadge] : "",
                  genFilter ? `第${GEN_ZH[Number(genFilter) - 1]}世代` : "",
                ].filter(Boolean);
                if (!active.length) return "更多筛选";
                return active.length === 1 ? `筛选·${active[0]}` : `筛选 (${active.length})`;
              })()}
            </button>
            <span className="mx-count">共 {entries.length} 只</span>
          </div>
        </div>
        <div className={"mx-list" + (loading ? " loading" : "")}>
          {entries.map((e) => (
            <MxRow
              key={e.species_id}
              e={e}
              markMode={markMode}
              checked={sel.has(e.species_id)}
              badges={e.badges.map((b) => ({ k: b, label: BADGE_ZH[b] }))}
              onToggle={() => void toggle(e)}
              onClick={() => {
                if (markMode) {
                  setSel((s) => {
                    const n = new Set(s);
                    if (n.has(e.species_id)) n.delete(e.species_id);
                    else n.add(e.species_id);
                    return n;
                  });
                  return;
                }
                location.hash = `#/pokemon/${e.species_id}?national=1`;
              }}
            />
          ))}
          {!loading && !entries.length && <div className="mx-empty">没有符合条件的宝可梦</div>}
        </div>
        <MxSheet open={sheet} onClose={() => setSheet(false)} title="筛选与整本操作">
          <div className="mx-sheet-lbl">属性</div>
          <MxTypeGrid value={typeFilter} onPick={setTypeFilter} />
          <div className="mx-sheet-lbl">形态类别</div>
          <div className="mx-chip-grid">
            {badgeList.map((b) => (
              <button
                key={b.k}
                className={"mx-type-chip plain" + (badgeFilter === b.k ? " on" : "")}
                onClick={() => setBadgeFilter(badgeFilter === b.k ? "" : b.k)}
              >
                {b.label}
              </button>
            ))}
          </div>
          <div className="mx-sheet-lbl">世代</div>
          <div className="mx-chip-grid">
            {GEN_ZH.map((g, i) => (
              <button
                key={g}
                className={"mx-type-chip plain" + (genFilter === String(i + 1) ? " on" : "")}
                onClick={() => setGenFilter(genFilter === String(i + 1) ? "" : String(i + 1))}
              >
                第{g}世代
              </button>
            ))}
          </div>
          <div className="mx-sheet-div" />
          <div className="mx-sheet-btns">
            <button
              className="mx-btn"
              onClick={() => {
                setSheet(false);
                void bulkSet(
                  raw.map((e) => e.species_id),
                  true,
                  "标记全部物种",
                );
              }}
            >
              标记全部物种（{total}）
            </button>
            <button
              className="mx-btn danger"
              onClick={() => {
                if (!caughtCount) {
                  toast("当前没有已收集的物种");
                  return;
                }
                setSheet(false);
                void bulkSet(
                  raw.filter((e) => e.caught).map((e) => e.species_id),
                  false,
                  `清空全部收集（已收集 ${caughtCount}/${total}）`,
                );
              }}
            >
              清空全部收集
            </button>
          </div>
        </MxSheet>
        {markMode && (
          <MxBulkBar
            selected={sel.size}
            total={entries.length}
            onSelectAll={() =>
              setSel((s) =>
                s.size === entries.length ? new Set() : new Set(entries.map((e) => e.species_id)),
              )
            }
            onBulk={(c) => void bulkSelected(c)}
            onDone={() => {
              setMarkMode(false);
              setSel(new Set());
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="pkt-page">
      <button className="back-btn" onClick={() => (location.hash = "#/home")}>
        ← 返回首页
      </button>
      <div className="page-head">
        <span className="page-title">全国图鉴 · 收集追踪</span>
        <div className="dex-progress">
          <ProgressRing pct={progressPct} size={50} />
          <div className="dex-progress-txt">
            <b>
              {caughtCount}/{total}
            </b>
            <br />
            <span style={{ color: "var(--muted)", fontSize: 12 }}>已收集 / 全物种</span>
          </div>
        </div>
        <div className="spacer" />
        <span className="muted-13" style={{ marginRight: 10 }}>
          与各地区图鉴自动同步
        </span>
        <span className="mark-mode">
          <span className="lbl">标记模式</span>
          <label className="pkt-switch">
            <input
              type="checkbox"
              checked={markMode}
              onChange={(e) => setMarkMode(e.target.checked)}
            />
            <span className="slider" />
          </label>
        </span>
        <div className="pkt-dropdown">
          <button className="pkt-btn primary-plain pkt-btn-sm">批量操作 ▾</button>
          <div className="pkt-dropdown-menu">
            <div
              onClick={() =>
                void bulkSet(
                  entries.map((e) => e.species_id),
                  true,
                  "标记当前筛选",
                )
              }
            >
              标记当前筛选（{entries.length} 只）
            </div>
            <div
              onClick={() =>
                void bulkSet(
                  entries.map((e) => e.species_id),
                  false,
                  "清除当前筛选标记",
                )
              }
            >
              清除当前筛选标记（{entries.length} 只）
            </div>
            <div
              className="divided"
              onClick={() =>
                void bulkSet(
                  raw.map((e) => e.species_id),
                  true,
                  "标记全部物种",
                )
              }
            >
              标记全部物种（{total} 只）
            </div>
            <div
              onClick={() => {
                if (!caughtCount) {
                  toast("当前没有已收集的物种");
                  return;
                }
                void bulkSet(
                  raw.filter((e) => e.caught).map((e) => e.species_id),
                  false,
                  `清空全部收集（已收集 ${caughtCount}/${total}）`,
                );
              }}
            >
              清空全部收集
            </div>
          </div>
        </div>
      </div>

      <div className="page-head">
        <div className="pkt-radio-group">
          {(
            [
              ["all", "全部"],
              ["caught", "已收集"],
              ["uncaught", "未收集"],
            ] as const
          ).map(([v, t]) => (
            <button
              key={v}
              className={"pkt-radio" + (filter === v ? " on" : "")}
              onClick={() => setFilter(v)}
            >
              {t}
            </button>
          ))}
        </div>
        <select
          className="pkt-select"
          style={{ width: 110 }}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="">属性</option>
          {TYPE_LIST.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          className="pkt-select"
          style={{ width: 120 }}
          value={badgeFilter}
          onChange={(e) => setBadgeFilter(e.target.value)}
        >
          <option value="">形态类别</option>
          {(Object.keys(BADGE_ZH) as FormBadge[]).map((b) => (
            <option key={b} value={b}>
              {BADGE_ZH[b]}
            </option>
          ))}
        </select>
        <select
          className="pkt-select"
          style={{ width: 120 }}
          value={genFilter}
          onChange={(e) => setGenFilter(e.target.value)}
        >
          <option value="">世代</option>
          {GEN_ZH.map((g, i) => (
            <option key={i + 1} value={String(i + 1)}>
              第{g}世代
            </option>
          ))}
        </select>
        <SearchInput value={q} onChange={setQ} placeholder="搜索名称/编号" width={190} />
        {(filter !== "all" || typeFilter || badgeFilter || genFilter || q) && (
          <button
            type="button"
            className="pkt-btn pkt-btn-sm link"
            onClick={() => {
              setFilter("all");
              setTypeFilter("");
              setBadgeFilter("");
              setGenFilter("");
              setQ("");
            }}
          >
            重置筛选
          </button>
        )}
        <div className="spacer" />
        <span className="muted-13">显示 {entries.length} 只</span>
      </div>

      <div className={"dex-grid" + (loading ? " loading" : "")}>
        {entries.map((e) => (
          <div
            key={e.species_id}
            className={"dex-card" + (markMode ? " markable" : "")}
            onClick={() => onCardClick(e)}
          >
            <div className="card-top">
              <span className="ndex">#{String(e.ndex).padStart(4, "0")}</span>
              <PokeToggle caught={e.caught} onToggle={() => void toggle(e)} />
            </div>
            <PokeImg formId={e.form_id} size={88} />
            <div className="pname">{e.name_zh}</div>
            <div className="en">{e.name_en}</div>
            <TypeBadge types={e.types} />
            {e.badges.length > 0 && (
              <div className="nat-badges">
                {e.badges.map((b) => (
                  <span key={b} className={"nat-badge nb-" + b}>
                    {BADGE_ZH[b]}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {!loading && !entries.length && (
          <div style={{ gridColumn: "1/-1" }}>
            <EmptyState
              text="没有符合条件的宝可梦"
              actionLabel={
                filter !== "all" || typeFilter || badgeFilter || genFilter || q
                  ? "重置筛选"
                  : undefined
              }
              onAction={() => {
                setFilter("all");
                setTypeFilter("");
                setBadgeFilter("");
                setGenFilter("");
                setQ("");
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
