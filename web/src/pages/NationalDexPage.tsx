/* 全国图鉴页（独立于游戏）：1025 物种全量形态收集 + Gen 1-9 快捷筛选 + 快速标记 + 未收集清单导出。 */
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  TYPE_LIST,
  bulkUpdateCaughtState,
  fetchNationalDex,
  updateCaughtState,
  type NationalDexEntry,
} from "../data/api";
import { stateCounts, NATIONAL_DEX } from "../state/user";
import { useWorkspace } from "../state/workspace";
import type { FormBadge } from "../data/pokemon";
import { MonoIcon, TypeBadge } from "../components/badges";
import { PokeToggle, PokeImg } from "../components/pokedex";
import { Badge, Button, Popover, SegmentedControl } from "../components/ui";
import { toast } from "../components/toast";
import { confirmBox } from "../components/dialog";
import { navigate } from "../lib/router";
import { useIsMobile } from "../lib/useIsMobile";
import { MxBulkBar, MxHead, MxRow, MxSheet, MxTypeGrid } from "../components/mobiledex";
import { EmptyState, ProgressRing, SearchInput } from "../components/PageChrome";

type NatEntry = NationalDexEntry;

const BADGE_ZH: Record<FormBadge, string> = {
  region: "地区形态",
  mega: "Mega",
  gmax: "超极巨化",
  cosmetic: "外观形态",
};
const GEN_ZH = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function NationalDexPage(): JSX.Element {
  const cardDensity = useWorkspace((s) => s.cardDensity);
  const setCardDensity = useWorkspace((s) => s.setCardDensity);
  const dataVersionTick = useWorkspace((s) => s.dataVersionTick);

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
  const [popIds, setPopIds] = useState<Set<number>>(new Set());

  const isMobile = useIsMobile();
  const lastMarkIdxRef = useRef<number | null>(null);
  const popTimersRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const timers = popTimersRef.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
    };
  }, []);

  const triggerPop = useCallback((speciesIds: number[]) => {
    if (!speciesIds.length) return;
    setPopIds((cur) => {
      const next = new Set(cur);
      for (const id of speciesIds) next.add(id);
      return next;
    });
    for (const id of speciesIds) {
      const prev = popTimersRef.current.get(id);
      if (prev !== undefined) window.clearTimeout(prev);
      const timer = window.setTimeout(() => {
        popTimersRef.current.delete(id);
        setPopIds((cur) => {
          if (!cur.has(id)) return cur;
          const next = new Set(cur);
          next.delete(id);
          return next;
        });
      }, 460);
      popTimersRef.current.set(id, timer);
    }
  }, []);

  const refreshCounts = useCallback(() => setCounts(stateCounts()), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchNationalDex()
      .then((data) => {
        if (!alive) return;
        setRaw(data.entries);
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
  }, [dataVersionTick, refreshCounts]);

  /* 筛选变化时重置 Shift 连选锚点 */
  useEffect(() => {
    lastMarkIdxRef.current = null;
  }, [filter, typeFilter, badgeFilter, genFilter, q, markMode]);

  /* 快捷键 M 切换快速标记模式 */
  useEffect(() => {
    if (isMobile) return;
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if ((ev.key === "m" || ev.key === "M") && !isTypingTarget(ev.target)) {
        ev.preventDefault();
        setMarkMode((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobile]);

  const genStats = useMemo(() => {
    const out: Array<{ gen: number; caught: number; total: number }> = [];
    for (let g = 1; g <= 9; g++) {
      out.push({ gen: g, caught: 0, total: 0 });
    }
    for (const e of raw) {
      const slot = out[e.generation - 1];
      if (!slot) continue;
      slot.total += 1;
      if (e.caught) slot.caught += 1;
    }
    return out;
  }, [raw]);

  const entries = useMemo(() => {
    let list = raw;
    if (filter === "caught") list = list.filter((e) => e.caught);
    if (filter === "uncaught") list = list.filter((e) => !e.caught);
    if (typeFilter) list = list.filter((e) => e.types.split(",").includes(typeFilter));
    if (badgeFilter) list = list.filter((e) => e.badges.includes(badgeFilter as FormBadge));
    if (genFilter) list = list.filter((e) => String(e.generation) === genFilter);
    const kw = q.trim().toLowerCase();
    if (kw) {
      list = list.filter(
        (e) =>
          e.name_zh.toLowerCase().includes(kw) ||
          (e.name_en || "").toLowerCase().includes(kw) ||
          String(e.ndex) === kw.replace(/^#/, ""),
      );
    }
    return list;
  }, [raw, filter, typeFilter, badgeFilter, genFilter, q]);

  const caughtCount = counts[NATIONAL_DEX] || 0;
  const remainingCount = Math.max(0, total - caughtCount);
  const progressPct = total ? Math.round((caughtCount / total) * 100) : 0;
  const isComplete = total > 0 && caughtCount >= total;

  async function toggle(e: NatEntry): Promise<void> {
    const prev = e.caught;
    const nextCaught = !prev;
    setRaw((rows) =>
      rows.map((x) => (x.species_id === e.species_id ? { ...x, caught: nextCaught } : x)),
    );
    if (nextCaught) triggerPop([e.species_id]);
    try {
      await updateCaughtState({
        profile_id: 1,
        dex_id: NATIONAL_DEX,
        species_id: e.species_id,
        caught: nextCaught,
      });
      refreshCounts();
    } catch (err) {
      setRaw((rows) =>
        rows.map((x) => (x.species_id === e.species_id ? { ...x, caught: prev } : x)),
      );
      toast("标记失败：" + (err as Error).message, "error");
    }
  }

  async function applyRangeMark(startIdx: number, endIdx: number, targetCaught: boolean) {
    const lo = Math.min(startIdx, endIdx);
    const hi = Math.max(startIdx, endIdx);
    const slice = entries.slice(lo, hi + 1);
    const ids = slice.map((x) => x.species_id);
    if (!ids.length) return;
    const idSet = new Set(ids);
    const prevRows = raw;
    setRaw((rows) =>
      rows.map((x) => (idSet.has(x.species_id) ? { ...x, caught: targetCaught } : x)),
    );
    if (targetCaught) triggerPop(ids);
    try {
      await bulkUpdateCaughtState({
        profile_id: 1,
        dex_id: NATIONAL_DEX,
        caught: targetCaught,
        species_ids: ids,
      });
      refreshCounts();
      toast(
        targetCaught
          ? `范围连选：已标记 ${ids.length} 只物种`
          : `范围连选：已清除 ${ids.length} 只标记`,
        "success",
      );
    } catch (err) {
      setRaw(prevRows);
      toast("范围标记失败：" + (err as Error).message, "error");
    }
  }

  async function bulkSet(ids: number[], caught: boolean, label: string): Promise<boolean> {
    const ok = confirmBox(`${label}：将影响 ${ids.length} 只宝可梦（各地区图鉴将自动同步）`);
    if (!ok) return false;
    try {
      await bulkUpdateCaughtState({
        profile_id: 1,
        dex_id: NATIONAL_DEX,
        caught,
        species_ids: ids,
      });
      const data = await fetchNationalDex();
      setRaw(data.entries);
      refreshCounts();
      toast(caught ? `已标记 ${ids.length} 只` : `已清除 ${ids.length} 只标记`, "success");
      return true;
    } catch (err) {
      toast("批量操作失败：" + (err as Error).message, "error");
      return false;
    }
  }

  function exportUncaughtList(): void {
    const uncaught = raw.filter((e) => !e.caught);
    if (!uncaught.length) {
      toast("恭喜！全国图鉴已全部收集完成", "success");
      return;
    }
    const now = new Date();
    const ymd =
      String(now.getFullYear()) +
      String(now.getMonth() + 1).padStart(2, "0") +
      String(now.getDate()).padStart(2, "0");
    const lines = [
      `# 全国图鉴未收集清单（共 ${uncaught.length} / ${total} 只）`,
      `# 导出时间：${now.toLocaleString("zh-CN")}`,
      "",
      ...uncaught.map((e) => `#${String(e.ndex).padStart(4, "0")} ${e.name_zh} (${e.name_en})`),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `national-dex-uncaught-${ymd}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast(`已导出 ${uncaught.length} 只未收集清单`, "success");
  }

  function onCardClick(ev: MouseEvent<HTMLDivElement>, e: NatEntry, idx: number): void {
    if (markMode) {
      const targetCaught = !e.caught;
      if (ev.shiftKey && lastMarkIdxRef.current !== null && lastMarkIdxRef.current !== idx) {
        void applyRangeMark(lastMarkIdxRef.current, idx, targetCaught);
        lastMarkIdxRef.current = idx;
        return;
      }
      lastMarkIdxRef.current = idx;
      void toggle(e);
      return;
    }
    navigate(`#/pokemon/${e.species_id}?national=1`);
  }

  const hasActiveFilter =
    filter !== "all" ||
    Boolean(typeFilter) ||
    Boolean(badgeFilter) ||
    Boolean(genFilter) ||
    Boolean(q);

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
              type="button"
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
                <button
                  key={v}
                  type="button"
                  className={filter === v ? " on" : ""}
                  onClick={() => setFilter(v)}
                >
                  {t}
                </button>
              ))}
            </div>
            <button
              type="button"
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
                navigate(`#/pokemon/${e.species_id}?national=1`);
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
                type="button"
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
                type="button"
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
              type="button"
              className="mx-btn"
              onClick={() => {
                setSheet(false);
                exportUncaughtList();
              }}
            >
              导出未收集清单（{remainingCount}）
            </button>
            <button
              type="button"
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
              type="button"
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
      <div className="dex-header-bar">
        <div className="dex-header-main">
          <div className="nat-title-row">
            <span className="page-title">全国图鉴 · 收集追踪</span>
            <Badge tone="neutral" size="sm">
              与各地区图鉴自动同步
            </Badge>
          </div>
          {/* Gen 1-9 快捷筛选/进度条 */}
          <div className="nat-gen-bar" role="tablist" aria-label="按世代筛选">
            <button
              type="button"
              role="tab"
              aria-selected={!genFilter}
              className={"nat-gen-pill" + (!genFilter ? " active" : "")}
              onClick={() => setGenFilter("")}
            >
              <span>全部</span>
              <span className="nat-gen-cnt">
                {caughtCount}/{total}
              </span>
            </button>
            {genStats.map((g) => {
              const complete = g.total > 0 && g.caught >= g.total;
              const isAct = genFilter === String(g.gen);
              return (
                <button
                  key={g.gen}
                  type="button"
                  role="tab"
                  aria-selected={isAct}
                  className={
                    "nat-gen-pill" + (isAct ? " active" : "") + (complete ? " is-complete" : "")
                  }
                  onClick={() => setGenFilter(isAct ? "" : String(g.gen))}
                >
                  <span>Gen {g.gen}</span>
                  <span className="nat-gen-cnt">
                    {g.caught}/{g.total}
                  </span>
                  {complete && <span className="dex-complete-crown">♛</span>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="dex-header-progress">
          <ProgressRing pct={progressPct} size={62} />
          <div className="dex-progress-txt">
            <div className="dex-progress-num">
              <b>{caughtCount}</b>
              <span> / {total}</span>
            </div>
            {isComplete ? (
              <Badge tone="success" size="sm" dot>
                ♛ 全收集达成
              </Badge>
            ) : (
              <Button
                size="sm"
                variant={filter === "uncaught" ? "primary" : "secondary"}
                onClick={() => setFilter((cur) => (cur === "uncaught" ? "all" : "uncaught"))}
              >
                剩余未抓 {remainingCount} 只
              </Button>
            )}
          </div>
        </div>
      </div>

      {markMode && (
        <div className="dex-mark-banner" role="status">
          <div className="dex-mark-banner-text">
            <strong>快速标记模式已开启</strong>
            <span>
              点击卡片切换收集状态 · <b>Shift + 点击</b> 范围批量连选 · 按 <kbd>M</kbd> 随时开关
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setMarkMode(false)}>
            退出标记模式
          </Button>
        </div>
      )}

      {/* 吸顶筛选工具栏 */}
      <div className="dex-toolbar-sticky">
        <SegmentedControl
          size="sm"
          ariaLabel="收集状态筛选"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "全部" },
            { value: "caught", label: "已收集" },
            { value: "uncaught", label: "未收集" },
          ]}
        />
        <select
          className="pkt-select"
          aria-label="属性筛选"
          style={{ width: 98 }}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="">全属性</option>
          {TYPE_LIST.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          className="pkt-select"
          aria-label="形态类别筛选"
          style={{ width: 112 }}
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
        <SearchInput value={q} onChange={setQ} placeholder="搜索名称/编号" width={172} />
        <SegmentedControl
          size="sm"
          ariaLabel="卡片密度"
          value={cardDensity}
          onChange={setCardDensity}
          options={[
            { value: "standard", label: "标准" },
            { value: "compact", label: "紧凑" },
          ]}
        />
        {hasActiveFilter && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setFilter("all");
              setTypeFilter("");
              setBadgeFilter("");
              setGenFilter("");
              setQ("");
            }}
          >
            重置
          </Button>
        )}
        <div className="spacer" />
        <span className="muted-13 dex-count-pill">显示 {entries.length} 只</span>
        <Button
          size="sm"
          variant="default"
          icon={<MonoIcon name="download" size={14} />}
          onClick={exportUncaughtList}
          title="导出全部未收集的全国图鉴物种为 UTF-8 文本清单"
        >
          导出未收集清单
        </Button>
        <Button
          size="sm"
          variant={markMode ? "primary" : "default"}
          title="快捷键 M 切换快速标记模式"
          onClick={() => setMarkMode((v) => !v)}
        >
          {markMode ? "标记中 (M)" : "快速标记 (M)"}
        </Button>
        <Popover
          align="end"
          placement="bottom"
          ariaLabel="批量操作"
          trigger={
            <Button size="sm" variant="secondary">
              批量操作 ▾
            </Button>
          }
        >
          {(close) => (
            <div className="dex-pop-menu">
              <button
                type="button"
                className="dex-pop-item"
                onClick={() => {
                  close();
                  void bulkSet(
                    entries.map((e) => e.species_id),
                    true,
                    "标记当前筛选",
                  );
                }}
              >
                标记当前筛选（{entries.length} 只）
              </button>
              <button
                type="button"
                className="dex-pop-item"
                onClick={() => {
                  close();
                  void bulkSet(
                    entries.map((e) => e.species_id),
                    false,
                    "清除当前筛选标记",
                  );
                }}
              >
                清除当前筛选标记（{entries.length} 只）
              </button>
              <div className="dex-pop-div" />
              <button
                type="button"
                className="dex-pop-item"
                onClick={() => {
                  close();
                  void bulkSet(
                    raw.map((e) => e.species_id),
                    true,
                    "标记全部物种",
                  );
                }}
              >
                标记全部物种（{total} 只）
              </button>
              <button
                type="button"
                className="dex-pop-item is-danger"
                onClick={() => {
                  close();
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
              </button>
            </div>
          )}
        </Popover>
      </div>

      <div
        className={
          "dex-grid" +
          (cardDensity === "compact" ? " is-compact" : "") +
          (loading ? " loading" : "")
        }
      >
        {entries.map((e, idx) => {
          const isPopping = popIds.has(e.species_id);
          return (
            <div
              key={e.species_id}
              className={"dex-card" + (markMode ? " markable" : "") + (isPopping ? " is-pop" : "")}
              onClick={(ev) => onCardClick(ev, e, idx)}
            >
              <div className="card-top">
                <span className="ndex">#{String(e.ndex).padStart(4, "0")}</span>
                <span className={isPopping ? "dex-ball-pop" : ""}>
                  <PokeToggle
                    caught={e.caught}
                    onToggle={() => {
                      lastMarkIdxRef.current = idx;
                      void toggle(e);
                    }}
                  />
                </span>
              </div>
              <PokeImg formId={e.form_id} size={cardDensity === "compact" ? 68 : 88} />
              <div className="pname">{e.name_zh}</div>
              {cardDensity !== "compact" && <div className="en">{e.name_en}</div>}
              <TypeBadge types={e.types} plain={cardDensity === "compact"} />
              {e.badges.length > 0 && cardDensity !== "compact" && (
                <div className="nat-badges">
                  {e.badges.map((b) => (
                    <span key={b} className={"nat-badge nb-" + b}>
                      {BADGE_ZH[b]}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {!loading && !entries.length && (
          <div style={{ gridColumn: "1/-1" }}>
            <EmptyState
              text="没有符合条件的宝可梦"
              actionLabel={hasActiveFilter ? "重置筛选" : undefined}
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
