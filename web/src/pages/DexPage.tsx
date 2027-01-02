/* 地区图鉴页：胶囊子图鉴切换 + 吸顶工具栏 + 快速标记（M / Shift 连选） + 右侧快捷预览抽屉。
 * 手机端（≤768）走 mx- 原生分支：列表行 + 吸顶搜索 + 筛选抽屉 + 批量操作条。 */
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  TYPE_LIST,
  bulkUpdateCaughtState,
  fetchDex,
  fetchPokemonDetail,
  updateCaughtState,
  type DexEntryRow,
  type PokemonDetailResponse,
} from "../data/api";
import { stateCounts } from "../state/user";
import { useWorkspace } from "../state/workspace";
import { defenseMultipliers, loadGames, loadTypeChart, type GameRow } from "../components/games";
import { MonoIcon, TypeBadge } from "../components/badges";
import { EvoChain, GetMethodList, PokeImg, PokeToggle } from "../components/pokedex";
import { Badge, Button, Drawer, Popover, SegmentedControl } from "../components/ui";
import { toast } from "../components/toast";
import { confirmBox } from "../components/dialog";
import { navigate } from "../lib/router";
import { useIsMobile } from "../lib/useIsMobile";
import { MxBulkBar, MxHead, MxRow, MxSheet, MxTypeGrid } from "../components/mobiledex";
import { EmptyState, ProgressRing, SearchInput } from "../components/PageChrome";

type DexEntry = DexEntryRow;
type DexSort = "ndex" | "species" | "bst" | "uncaught";

/* U18：进出详情保持图鉴滚动位置（按 gameId+dex 记忆，模块级跨挂载存活） */
const dexScrollMem: Record<string, number> = {};

function isTypingTarget(target: EventTarget | null, blockButtons = false): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
    return true;
  }
  if (blockButtons && (tag === "BUTTON" || tag === "A")) return true;
  return false;
}

const DEFENSE_GROUPS: ReadonlyArray<{ label: string; cls: string; mult: number }> = [
  { label: "4× 弱点", cls: "bad", mult: 4 },
  { label: "2× 弱点", cls: "bad", mult: 2 },
  { label: "0.5× 抗性", cls: "good", mult: 0.5 },
  { label: "0.25× 抗性", cls: "good", mult: 0.25 },
  { label: "0× 免疫", cls: "immune", mult: 0 },
];

export function DexPage({ gameId }: { gameId: string }): JSX.Element {
  const cardDensity = useWorkspace((s) => s.cardDensity);
  const setCardDensity = useWorkspace((s) => s.setCardDensity);
  const dataVersionTick = useWorkspace((s) => s.dataVersionTick);

  const [game, setGameRow] = useState<GameRow | null>(null);
  const [dexId, setDexId] = useState("");
  const [filter, setFilter] = useState<"all" | "caught" | "uncaught">("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [sortBy, setSortBy] = useState<DexSort>("ndex");
  const [showGetHint, setShowGetHint] = useState(true);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [raw, setRaw] = useState<DexEntry[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [markMode, setMarkMode] = useState(false);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [sheet, setSheet] = useState(false);
  const [popIds, setPopIds] = useState<Set<number>>(new Set());

  /* 右侧快速预览抽屉 */
  const [previewEntry, setPreviewEntry] = useState<DexEntry | null>(null);
  const [previewDetail, setPreviewDetail] = useState<PokemonDetailResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [chartReady, setChartReady] = useState(false);

  const isMobile = useIsMobile();
  const lastMarkIdxRef = useRef<number | null>(null);
  const hoveredIdRef = useRef<number | null>(null);
  const focusedIdRef = useRef<number | null>(null);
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

  /* 记录滚动 + 挂载时恢复（数据渲染后再恢复一次，防高度不足被钳在顶部） */
  useEffect(() => {
    const el = document.querySelector(".game-main");
    if (!el) return;
    const key = gameId + ":" + dexId;
    const onScroll = () => {
      dexScrollMem[key] = el.scrollTop;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.scrollTop = dexScrollMem[key] || 0;
    return () => el.removeEventListener("scroll", onScroll);
  }, [gameId, dexId]);

  useEffect(() => {
    if (loading || !raw.length) return;
    const el = document.querySelector(".game-main");
    if (!el) return;
    const target = dexScrollMem[gameId + ":" + dexId] || 0;
    el.scrollTop = target;
    const stopPin = () => {
      window.clearInterval(iv);
      window.removeEventListener("wheel", stopPin);
      window.removeEventListener("touchstart", stopPin);
    };
    const iv = window.setInterval(() => {
      if (document.querySelector(".game-main") === el) el.scrollTop = target;
    }, 250);
    window.addEventListener("wheel", stopPin, { passive: true, once: true });
    window.addEventListener("touchstart", stopPin, { passive: true, once: true });
    window.setTimeout(stopPin, 2000);
    return () => stopPin();
  }, [loading, raw.length, gameId, dexId]);

  /* 筛选/排序/图鉴切换时重置 Shift 连选锚点 */
  useEffect(() => {
    lastMarkIdxRef.current = null;
  }, [dexId, filter, typeFilter, q, sortBy, markMode]);

  /* 初始化当前图鉴 tab：hash 参数 > sessionStorage > 第一个 */
  const initDex = useCallback((g: GameRow | null) => {
    setDexId((cur) => {
      if (cur || !g || !g.dexes.length) return cur;
      const fromHash = new URLSearchParams(location.hash.split("?")[1] || "").get("dex");
      const saved = sessionStorage.getItem("poketools-dex-" + g.id);
      const valid = (id: string | null) => id && g.dexes.some((x) => x.id === id);
      return valid(fromHash) ? fromHash! : valid(saved) ? saved! : g.dexes[0]!.id;
    });
  }, []);

  useEffect(() => {
    let alive = true;
    loadGames().then((gs) => {
      if (!alive) return;
      const g = gs.find((x) => x.id === gameId) || null;
      setGameRow(g);
      initDex(g);
    });
    return () => {
      alive = false;
    };
  }, [gameId, initDex]);

  const refreshCounts = useCallback(() => {
    setCounts(stateCounts());
  }, []);

  useEffect(() => {
    if (!dexId) return;
    sessionStorage.setItem("poketools-dex-" + gameId, dexId);
    let alive = true;
    setLoading(true);
    fetchDex(dexId)
      .then((data) => {
        if (!alive) return;
        setRaw(data.entries);
        refreshCounts();
      })
      .catch(() => {
        /* 计数失败不阻塞 */
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [dexId, gameId, dataVersionTick, refreshCounts]);

  /* 预览抽屉按需加载详情与属性相性表 */
  useEffect(() => {
    if (!previewEntry) {
      setPreviewDetail(null);
      return;
    }
    let alive = true;
    setPreviewLoading(true);
    setPreviewDetail(null);
    Promise.all([
      fetchPokemonDetail(previewEntry.species_id, { game: gameId, dex: dexId }),
      loadTypeChart(),
    ])
      .then(([detail]) => {
        if (!alive) return;
        setPreviewDetail(detail);
        setChartReady(true);
      })
      .catch(() => {
        if (alive) setPreviewDetail(null);
      })
      .finally(() => {
        if (alive) setPreviewLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [previewEntry, gameId, dexId]);

  const entries = useMemo(() => {
    let list = raw;
    if (filter === "caught") list = list.filter((e) => e.caught);
    if (filter === "uncaught") list = list.filter((e) => !e.caught);
    if (typeFilter) list = list.filter((e) => e.types.split(",").includes(typeFilter));
    const kw = q.trim().toLowerCase();
    if (kw) {
      list = list.filter(
        (e) =>
          e.name_zh.toLowerCase().includes(kw) ||
          (e.name_en || "").toLowerCase().includes(kw) ||
          String(e.ndex) === kw.replace(/^#/, ""),
      );
    }
    const sorted = list.slice();
    if (sortBy === "species") {
      sorted.sort((a, b) => a.species_id - b.species_id || a.ndex - b.ndex);
    } else if (sortBy === "bst") {
      sorted.sort((a, b) => (b.bst ?? 0) - (a.bst ?? 0) || a.ndex - b.ndex);
    } else if (sortBy === "uncaught") {
      sorted.sort((a, b) => (a.caught === b.caught ? a.ndex - b.ndex : a.caught ? 1 : -1));
    } else {
      sorted.sort((a, b) => a.ndex - b.ndex);
    }
    return sorted;
  }, [raw, filter, typeFilter, q, sortBy]);

  /* 快捷键：M 切换标记模式；Space 打开当前悬停/聚焦卡片的快捷预览 */
  useEffect(() => {
    if (isMobile) return;
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if ((ev.key === "m" || ev.key === "M") && !isTypingTarget(ev.target, false)) {
        ev.preventDefault();
        setMarkMode((v) => !v);
        return;
      }
      if (ev.key === " " && !isTypingTarget(ev.target, true) && !previewEntry) {
        const sid = focusedIdRef.current ?? hoveredIdRef.current;
        if (sid === null) return;
        const found = entries.find((x) => x.species_id === sid);
        if (!found) return;
        ev.preventDefault();
        setPreviewEntry(found);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobile, entries, previewEntry]);

  const curDex = useMemo(
    () => (game ? game.dexes.find((d) => d.id === dexId) || null : null),
    [game, dexId],
  );
  const caughtInDex = counts[dexId] || 0;
  const totalInDex = curDex ? curDex.total : 0;
  const remainingCount = Math.max(0, totalInDex - caughtInDex);
  const progressPct = totalInDex ? Math.round((caughtInDex / totalInDex) * 100) : 0;
  const isDexComplete = totalInDex > 0 && caughtInDex >= totalInDex;

  async function toggle(e: DexEntry): Promise<void> {
    const prev = e.caught;
    const nextCaught = !prev;
    setRaw((rows) =>
      rows.map((x) => (x.species_id === e.species_id ? { ...x, caught: nextCaught } : x)),
    );
    setPreviewEntry((cur) =>
      cur && cur.species_id === e.species_id ? { ...cur, caught: nextCaught } : cur,
    );
    if (nextCaught) triggerPop([e.species_id]);
    try {
      await updateCaughtState({
        profile_id: 1,
        dex_id: dexId,
        species_id: e.species_id,
        caught: nextCaught,
      });
      refreshCounts();
    } catch (err) {
      setRaw((rows) =>
        rows.map((x) => (x.species_id === e.species_id ? { ...x, caught: prev } : x)),
      );
      setPreviewEntry((cur) =>
        cur && cur.species_id === e.species_id ? { ...cur, caught: prev } : cur,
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
        dex_id: dexId,
        caught: targetCaught,
        species_ids: ids,
      });
      refreshCounts();
      toast(
        targetCaught
          ? `范围连选：已标记 ${ids.length} 只宝可梦`
          : `范围连选：已清除 ${ids.length} 只标记`,
        "success",
      );
    } catch (err) {
      setRaw(prevRows);
      toast("范围标记失败：" + (err as Error).message, "error");
    }
  }

  async function bulkSet(ids: number[], caught: boolean, label: string): Promise<boolean> {
    const ok = confirmBox(
      `${label}：将影响 ${ids.length} 只宝可梦（跨游戏图鉴与全国图鉴将自动同步）`,
    );
    if (!ok) return false;
    try {
      await bulkUpdateCaughtState({
        profile_id: 1,
        dex_id: dexId,
        caught,
        species_ids: ids,
      });
      const data = await fetchDex(dexId);
      setRaw(data.entries);
      refreshCounts();
      toast(caught ? `已标记 ${ids.length} 只` : `已清除 ${ids.length} 只标记`, "success");
      return true;
    } catch (err) {
      toast("批量操作失败：" + (err as Error).message, "error");
      return false;
    }
  }

  function onCardClick(ev: MouseEvent<HTMLDivElement>, e: DexEntry, idx: number): void {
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
    navigate(`#/pokemon/${e.species_id}?game=${gameId}&dex=${dexId}`);
  }

  const previewDefense = useMemo(() => {
    if (!chartReady || !previewEntry) return null;
    const types = previewEntry.types.split(",").filter(Boolean);
    if (!types.length) return null;
    return defenseMultipliers(types);
  }, [chartReady, previewEntry]);

  const previewCaught = useMemo(() => {
    if (!previewEntry) return false;
    const found = raw.find((x) => x.species_id === previewEntry.species_id);
    return found ? found.caught : previewEntry.caught;
  }, [previewEntry, raw]);

  const hasActiveFilter =
    filter !== "all" || Boolean(typeFilter) || Boolean(q) || sortBy !== "ndex";

  /* ===== 手机端（≤768）原生分支：列表行 + 吸顶工具区 + 筛选抽屉 + 批量操作条 ===== */
  if (isMobile) {
    const bulkSelected = async (caught: boolean) => {
      const done = await bulkSet([...sel], caught, caught ? "标记所选" : "清除所选");
      if (done) {
        setSel(new Set());
        setMarkMode(false);
      }
    };
    return (
      <div className="pkt-page mx-page">
        <MxHead
          title={(game ? game.name_zh : "") + " 图鉴追踪"}
          caught={caughtInDex}
          total={totalInDex}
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
          {game && game.dexes.length > 1 && (
            <div className="mx-pills">
              {game.dexes.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={"mx-pill" + (d.id === dexId ? " on" : "")}
                  onClick={() => {
                    setDexId(d.id);
                    setSel(new Set());
                  }}
                >
                  {d.name_zh}
                  <span className="mx-pill-cnt">
                    {counts[d.id] || 0}/{d.total}
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="mx-filters">
            <div className="mx-seg">
              {(
                [
                  ["all", "全部"],
                  ["caught", "已捕捉"],
                  ["uncaught", "未捕捉"],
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
              className={"mx-btn ghost" + (typeFilter ? " on" : "")}
              onClick={() => setSheet(true)}
            >
              {typeFilter ? "属性·" + typeFilter : "属性筛选"}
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
                navigate(`#/pokemon/${e.species_id}?game=${gameId}&dex=${dexId}`);
              }}
            />
          ))}
          {!loading && !entries.length && <div className="mx-empty">没有符合条件的宝可梦</div>}
        </div>
        <MxSheet open={sheet} onClose={() => setSheet(false)} title="属性筛选与整本操作">
          <MxTypeGrid value={typeFilter} onPick={setTypeFilter} />
          <div className="mx-sheet-div" />
          <div className="mx-sheet-btns">
            <button
              type="button"
              className="mx-btn"
              onClick={() => {
                setSheet(false);
                void bulkSet(
                  raw.map((e) => e.species_id),
                  true,
                  "标记整本图鉴",
                );
              }}
            >
              标记整本（{totalInDex}）
            </button>
            <button
              type="button"
              className="mx-btn danger"
              onClick={() => {
                if (!caughtInDex) {
                  toast("当前图鉴没有已标记的宝可梦");
                  return;
                }
                setSheet(false);
                void bulkSet(
                  raw.filter((e) => e.caught).map((e) => e.species_id),
                  false,
                  `清空整本图鉴（已捕捉 ${caughtInDex}/${totalInDex}）`,
                );
              }}
            >
              清空整本图鉴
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
      {/* 顶部标题 + 大进度环 + 剩余未抓快捷按钮 */}
      <div className="dex-header-bar">
        <div className="dex-header-main">
          <span className="page-title">{game ? game.name_zh : ""} · 图鉴追踪</span>
          {game && game.dexes.length > 0 && (
            <div className="dex-tabs" role="tablist" aria-label="子图鉴切换">
              {game.dexes.map((d) => {
                const c = counts[d.id] || 0;
                const complete = d.total > 0 && c >= d.total;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="tab"
                    aria-selected={d.id === dexId}
                    className={
                      "dex-tab" +
                      (d.id === dexId ? " active" : "") +
                      (complete ? " is-complete" : "")
                    }
                    onClick={() => setDexId(d.id)}
                  >
                    <span>{d.name_zh}</span>
                    <span className="cnt">
                      {c}/{d.total}
                    </span>
                    {complete && (
                      <span className="dex-complete-crown" title="已全收集">
                        ♛
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {game && (
          <div className="dex-header-progress">
            <ProgressRing pct={progressPct} size={62} />
            <div className="dex-progress-txt">
              <div className="dex-progress-num">
                <b>{caughtInDex}</b>
                <span> / {totalInDex}</span>
              </div>
              {isDexComplete ? (
                <Badge tone="success" size="sm" dot>
                  ♛ 已全收集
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
        )}
      </div>

      {/* 快速标记模式醒目横幅 */}
      {markMode && (
        <div className="dex-mark-banner" role="status">
          <div className="dex-mark-banner-text">
            <strong>快速标记模式已开启</strong>
            <span>
              点击卡片切换捕捉状态 · <b>Shift + 点击</b> 范围批量连选 · 按 <kbd>M</kbd> 随时开关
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
          ariaLabel="捕捉状态筛选"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "全部" },
            { value: "caught", label: "已捕捉" },
            { value: "uncaught", label: "未捕捉" },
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
          aria-label="排序方式"
          style={{ width: 122 }}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as DexSort)}
        >
          <option value="ndex">地区编号</option>
          <option value="species">全国编号</option>
          <option value="bst">种族值总和 ↓</option>
          <option value="uncaught">未捕捉优先</option>
        </select>
        <SearchInput value={q} onChange={setQ} placeholder="搜索名称/编号" width={176} />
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
        {filter === "uncaught" && (
          <Button
            size="sm"
            variant={showGetHint ? "secondary" : "ghost"}
            onClick={() => setShowGetHint((v) => !v)}
          >
            获取提示
          </Button>
        )}
        {hasActiveFilter && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setFilter("all");
              setTypeFilter("");
              setSortBy("ndex");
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
                    "标记整本图鉴",
                  );
                }}
              >
                标记整本图鉴（{totalInDex} 只）
              </button>
              <button
                type="button"
                className="dex-pop-item is-danger"
                onClick={() => {
                  close();
                  if (!caughtInDex) {
                    toast("当前图鉴没有已标记的宝可梦");
                    return;
                  }
                  void bulkSet(
                    raw.filter((e) => e.caught).map((e) => e.species_id),
                    false,
                    `清空整本图鉴（已捕捉 ${caughtInDex}/${totalInDex}）`,
                  );
                }}
              >
                清空整本图鉴
              </button>
            </div>
          )}
        </Popover>
      </div>

      {/* 卡片网格 */}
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
              tabIndex={0}
              className={"dex-card" + (markMode ? " markable" : "") + (isPopping ? " is-pop" : "")}
              onMouseEnter={() => {
                hoveredIdRef.current = e.species_id;
              }}
              onMouseLeave={() => {
                if (hoveredIdRef.current === e.species_id) hoveredIdRef.current = null;
              }}
              onFocus={() => {
                focusedIdRef.current = e.species_id;
              }}
              onBlur={() => {
                if (focusedIdRef.current === e.species_id) focusedIdRef.current = null;
              }}
              onClick={(ev) => onCardClick(ev, e, idx)}
            >
              <div className="card-top">
                <span className="ndex">#{String(e.ndex).padStart(4, "0")}</span>
                <div className="dex-card-actions">
                  {!markMode && (
                    <button
                      type="button"
                      className="dex-quick-btn"
                      title="快捷预览（或按空格键）"
                      aria-label={`快捷预览 ${e.name_zh}`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setPreviewEntry(e);
                      }}
                    >
                      <MonoIcon name="search" size={13} />
                    </button>
                  )}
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
              </div>
              <PokeImg formId={e.form_id} size={cardDensity === "compact" ? 68 : 88} />
              <div className="pname">{e.name_zh}</div>
              {cardDensity !== "compact" && <div className="en">{e.name_en}</div>}
              <TypeBadge types={e.types} plain={cardDensity === "compact"} />
              {filter === "uncaught" && showGetHint && e.get_hint && (
                <div className="dex-get-hint" title={e.get_hint}>
                  {e.get_hint}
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
                setSortBy("ndex");
                setQ("");
              }}
            />
          </div>
        )}
      </div>

      {/* 右侧快捷预览抽屉 */}
      <Drawer
        open={previewEntry !== null}
        onClose={() => setPreviewEntry(null)}
        side="right"
        width={400}
        className="dex-preview-drawer"
        title={
          previewEntry ? (
            <span className="dex-preview-title">
              <span className="dex-preview-no">#{String(previewEntry.ndex).padStart(4, "0")}</span>
              <span>{previewEntry.name_zh}</span>
            </span>
          ) : (
            "快捷预览"
          )
        }
      >
        {previewEntry && (
          <div className="dex-preview-body">
            <div className="dex-preview-hero">
              <PokeImg formId={previewEntry.form_id} size={88} />
              <div className="dex-preview-meta">
                <div className="dex-preview-name">{previewEntry.name_zh}</div>
                <div className="dex-preview-en">{previewEntry.name_en}</div>
                <div className="dex-preview-types">
                  <TypeBadge types={previewEntry.types} />
                </div>
                {previewEntry.bst !== undefined && (
                  <div className="dex-preview-bst">种族值总和：{previewEntry.bst}</div>
                )}
              </div>
              <button
                type="button"
                className={"dex-preview-catch" + (previewCaught ? " caught" : "")}
                onClick={() => void toggle({ ...previewEntry, caught: previewCaught })}
              >
                <PokeToggle
                  caught={previewCaught}
                  onToggle={() => void toggle({ ...previewEntry, caught: previewCaught })}
                />
                <span>{previewCaught ? "已捕捉" : "未捕捉"}</span>
              </button>
            </div>

            {previewLoading ? (
              <div className="dex-preview-loading">正在加载详情…</div>
            ) : (
              <>
                {previewDefense && (
                  <section className="dex-preview-sec">
                    <h4>属性相性（防守方）</h4>
                    <div className="eff-groups">
                      {DEFENSE_GROUPS.map((g) => {
                        const list = Object.entries(previewDefense)
                          .filter(([, m]) => m === g.mult)
                          .map(([t]) => t);
                        if (!list.length) return null;
                        return (
                          <div key={g.label} className="eff-group">
                            <span className={"eff-m " + g.cls}>{g.label}</span>
                            <div className="eff-types">
                              <TypeBadge types={list.join(",")} plain />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                <section className="dex-preview-sec">
                  <h4>本作获取方式</h4>
                  <GetMethodList
                    rows={previewDetail ? previewDetail.get_methods : []}
                    extra={previewDetail ? previewDetail.encounters_api : []}
                  />
                </section>

                <section className="dex-preview-sec">
                  <h4>进化简览</h4>
                  <div className="dex-preview-evo">
                    <EvoChain
                      evo={previewDetail ? previewDetail.evolution : null}
                      current={previewEntry.species_id}
                      gameId={gameId}
                      extraQuery={dexId ? `dex=${dexId}` : undefined}
                    />
                  </div>
                </section>
              </>
            )}

            <div className="dex-preview-footer">
              <Button
                variant="primary"
                onClick={() => {
                  const sid = previewEntry.species_id;
                  setPreviewEntry(null);
                  navigate(`#/pokemon/${sid}?game=${gameId}&dex=${dexId}`);
                }}
              >
                打开完整详情页 →
              </Button>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
