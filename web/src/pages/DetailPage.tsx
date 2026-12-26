/* 宝可梦详情页（自 Vue detail.js 迁移；含 U4 修复语义、U6 攻击面徽章定宽、U7 能力卡移左栏） */
import { useCallback, useEffect, useMemo, useRef, useState, Fragment } from "react";
import { defenseGroups, attackGroups, effClass } from "./detail/typechart";
import { apiGet, STAT_KEYS, STAT_ZH } from "../data/api";
import { loadGames, type GameRow } from "../components/games";
import { TypeBadge, MoveClassBadge } from "../components/badges";
import {
  PokeImg,
  EvBadges,
  FlavorList,
  GetMethodList,
  AbilityList,
  EvoChain,
} from "../components/pokedex";
import { formDisplayName, genderRatioText, statBarColor } from "../components/format";
import { Modal } from "../components/dialog";
import { useIsMobile } from "../lib/useIsMobile";

/* ---- 招式表等级格语义：进化/回忆/等级；整组无等级递进时 Lv.1 记为「—」 ---- */

/** 整组升级招式无等级递进（全部 Lv.1/0——进化型整组可随时回忆，如剑盾九尾）：
 *  此时 Lv.1 属「无等级限制」而非起始等级，统一显示横杠避免误导读级路线 */
function levelGroupNoProgression(rows: any[]): boolean {
  return rows.length > 0 && rows.every((r) => !r.recall && (r.level == null || r.level <= 1));
}
function levelCellText(row: any, noProg: boolean): string {
  if (row.recall) return "回忆";
  if (row.evolution) return "进化";
  if (row.level == null) return "—"; /* Z-A 等无等级语义 */
  if (row.level <= 1 && noProg) return "—";
  return `Lv.${row.level}`;
}

export function DetailPage({
  speciesId,
  query,
}: {
  speciesId: number;
  query: URLSearchParams;
}): JSX.Element {
  /* national 模式：全国图鉴语境下的详情——隐藏图鉴介绍/获取方式/招式表，
     形态切换不做游戏可用性过滤（全量形态可选） */
  const national = query.get("national") === "1";
  const [loading, setLoading] = useState(true);
  const [d, setD] = useState<any>(null);
  const [formId, setFormId] = useState<number | null>(null);
  const [moves, setMoves] = useState<any>(null);
  const [tab, setTab] = useState("level");
  const [natures, setNatures] = useState<any[]>([]);
  const [effMode, setEffMode] = useState<"defend" | "attack">("defend");
  const [game, setGameRow] = useState<GameRow | null>(null);
  const [expandedTm, setExpandedTm] = useState<Record<number, boolean>>({});
  const [expandedMove, setExpandedMove] = useState<Record<number, boolean>>({});
  const isMobile = useIsMobile();

  /* 生蛋链弹层 */
  const [chainDlg, setChainDlg] = useState(false);
  const [chainLoading, setChainLoading] = useState(false);
  const [chains, setChains] = useState<any>(null);
  const [chainTitle, setChainTitle] = useState("");

  const gameId = query.get("game") || "";
  const backParams = useRef(query);
  backParams.current = query; // 每次渲染同步（Vue parseRoute 语义）；邻居翻页 query 不变，进化链跳转后不再指向旧图鉴

  /* ---- U4 修复语义：appliedFormId 跳过 load 自身触发的 watch 联动 ---- */
  const appliedFormId = useRef<number | null>(null);

  /* ---- 能力值计算器状态 ---- */
  const [sc, setSc] = useState({
    level: 50,
    nature: "hardy",
    ev: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } as Record<string, number>,
    iv: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } as Record<string, number>,
  });

  /* ---- 图鉴内翻页导航 ---- */
  const [navList, setNavList] = useState<number[]>([]);
  const navIdx = navList.indexOf(speciesId);
  const prevId = navIdx > 0 ? navList[navIdx - 1]! : 0;
  const nextId = navIdx >= 0 && navIdx < navList.length - 1 ? navList[navIdx + 1]! : 0;

  const noAbilities = gameId === "legends-arceus" || gameId === "legends-za";

  useEffect(() => {
    let alive = true;
    loadGames().then((gs) => {
      if (alive) setGameRow(gs.find((g) => g.id === gameId) || null);
    });
    return () => {
      alive = false;
    };
  }, [gameId]);

  const loadMovesFor = useCallback(
    async (sid: number, fid: number | null, gid: string) => {
      if (!gid) {
        setMoves(null);
        return;
      }
      try {
        const res = await apiGet(`/api/pokemon/${sid}/moves`, {
          game: gid,
          form_id: fid || undefined,
        });
        setMoves(res);
        if (res.tabs.length && !res.tabs.some((t: any) => t.key === tab)) {
          setTab(res.tabs[0].key);
        }
      } catch {
        setMoves(null);
      }
    },
    [tab],
  );

  useEffect(() => {
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const data = await apiGet(`/api/pokemon/${speciesId}`, {
          game: gameId || undefined,
          form: query.get("form") || undefined,
          dex: backParams.current.get("dex") || undefined,
        });
        if (!alive) return;
        setD(data);
        const wantSuffix = data.selected_suffix || "";
        const want = wantSuffix
          ? data.forms.find((f: any) => (f.identifier || "").endsWith("-" + wantSuffix))
          : null;
        appliedFormId.current = (want || data.default_form || data.forms[0] || {}).id || null;
        setFormId(appliedFormId.current);
        await Promise.all([
          loadMovesFor(speciesId, appliedFormId.current, gameId),
          (async () => {
            if (!natures.length) setNatures(await apiGet("/api/meta/natures"));
          })(),
        ]);
      } catch {
        if (alive) setD(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [speciesId, gameId, query.get("dex"), query.get("form")]);

  /* 图鉴导航列表 + 回顶（DetailPage 挂载在 .app-main 内） */
  useEffect(() => {
    setExpandedTm({});
    setExpandedMove({});
    const scroller = document.querySelector(".app-main") || document.querySelector(".game-main");
    scroller?.scrollTo({ top: 0, behavior: "smooth" });
    const dex = backParams.current.get("dex");
    if (!dex) {
      setNavList([]);
      return;
    }
    apiGet("/api/dex/" + dex)
      .then((data) => {
        setNavList((data.entries as any[]).map((e) => e.species_id));
      })
      .catch(() => {
        /* 导航缺失不影响详情 */
      });
  }, [speciesId]);

  /* 切换形态：招式表重载；后缀变化时详情重载（获取方式/进化链按形态过滤） */
  const onFormChange = (fid: number) => {
    if (fid === appliedFormId.current) return;
    setFormId(fid);
    const f = (d.forms || []).find((x: any) => x.id === fid);
    const ident = (f && f.identifier) || "";
    const suffix = f && f.is_default ? "" : ident.split("-").slice(1).join("-");
    const curSuffix = d.selected_suffix || "";
    /* 无条件记录：同后缀跳过重载时也要更新，否则来回切换会被上面的守卫提前返回 */
    appliedFormId.current = fid;
    if (suffix !== curSuffix) {
      /* 形态专属内容重载（非冗余：过滤条件不同）；基础形态传哨兵，
         避免图鉴默认=地区形态时服务器把请求回落到地区形态 */
      void (async () => {
        const data = await apiGet(`/api/pokemon/${speciesId}`, {
          game: gameId || undefined,
          form: suffix || "base",
          dex: backParams.current.get("dex") || undefined,
        });
        setD(data);
      })();
    }
    void loadMovesFor(speciesId, fid, gameId);
  };

  const curForm = useMemo(() => {
    if (!d) return { types: "", ability_list: [], height: 0, weight: 0, id: 0 } as any;
    return d.forms.find((f: any) => f.id === formId) || d.default_form;
  }, [d, formId]);
  const curFlavor = useMemo(() => {
    if (!d) return [];
    const ff = d.form_flavor || {};
    return ff[curForm.id] || d.flavor;
  }, [d, curForm]);
  const curEv = useMemo(() => {
    const f = curForm;
    const pick = (k: string) => (f["ev_" + k] != null ? f["ev_" + k] : (d?.ev || {})[k] || 0);
    return {
      hp: pick("hp"),
      atk: pick("atk"),
      def: pick("def"),
      spa: pick("spa"),
      spd: pick("spd"),
      spe: pick("spe"),
    };
  }, [curForm, d]);
  const curGameDexes = useMemo(() => {
    if (!d || !game) return [];
    const activeDex = backParams.current.get("dex");
    return (d.dex_list as any[])
      .filter((x) => x.game_id === game.id)
      .sort((a, b) => (a.dex_id === activeDex ? -1 : b.dex_id === activeDex ? 1 : 0));
  }, [d, game]);
  const baseStats = useMemo((): Record<string, number> => {
    const f = curForm;
    if (!f || f.hp == null) return {};
    return { hp: f.hp, atk: f.atk, def: f.def, spa: f.spa, spd: f.spd, spe: f.spe };
  }, [curForm]);
  const statSum = useMemo(
    () => Object.values(baseStats).reduce((a, b) => a + (b || 0), 0),
    [baseStats],
  );

  const natureMult = useCallback(
    (k: string) => {
      const n = natures.find((x) => x.identifier === sc.nature);
      if (!n || !n.up || n.up === n.down) return 1.0;
      if (n.up === k) return 1.1;
      if (n.down === k) return 0.9;
      return 1.0;
    },
    [natures, sc.nature],
  );
  const computedStats = useMemo(() => {
    const b = baseStats,
      L = sc.level;
    const out: Record<string, number> = {};
    if (b.hp == null) return out;
    out.hp =
      b.hp === 1
        ? 1
        : Math.floor(((2 * b.hp + sc.iv.hp! + Math.floor(sc.ev.hp! / 4)) * L) / 100) + L + 10;
    for (const k of ["atk", "def", "spa", "spd", "spe"]) {
      const v = Math.floor(((2 * b[k]! + sc.iv[k]! + Math.floor(sc.ev[k]! / 4)) * L) / 100) + 5;
      out[k] = Math.floor(v * natureMult(k));
    }
    return out;
  }, [baseStats, sc, natureMult]);
  const evSum = useMemo(() => Object.values(sc.ev).reduce((a, b) => a + b, 0), [sc.ev]);
  /* 当前招式 tab 是否整组无等级递进（决定 Lv.1 是否显示为「—」） */
  const levelNoProg = useMemo(
    () => (moves ? levelGroupNoProgression(moves.groups[tab] || []) : false),
    [moves, tab],
  );

  function rangeOf(k: string): string {
    const b = baseStats[k];
    if (b == null) return "—";
    const L = sc.level;
    if (k === "hp") {
      if (b === 1) return "1";
      const lo = Math.floor(((2 * b + 31) * L) / 100) + L + 10;
      const hi = Math.floor(((2 * b + 31 + 63) * L) / 100) + L + 10;
      return `${lo}~${hi}`;
    }
    const lo = Math.floor((Math.floor(((2 * b + 31) * L) / 100) + 5) * 0.9);
    const hi = Math.floor((Math.floor(((2 * b + 31 + 63) * L) / 100) + 5) * 1.1);
    return `${lo}~${hi}`;
  }
  function pct(v?: number): string {
    return Math.min(100, ((v || 0) / 255) * 100) + "%";
  }

  /* ---- 属性相性（纯函数已拆至 pages/detail/typechart.ts，RM-19 第一步） ---- */
  const myTypes = useMemo(() => (curForm.types || "").split(",").filter(Boolean), [curForm]);
  const effGroups = useMemo(() => defenseGroups(myTypes), [myTypes]);

  function goBack(): void {
    if (national) {
      location.hash = "#/national";
      return;
    }
    if (gameId) {
      location.hash =
        `#/game/${gameId}/dex` +
        (backParams.current.get("dex") ? `?dex=${backParams.current.get("dex")}` : "");
    } else {
      location.hash = "#/home";
    }
  }
  function goNeighbor(id: number): void {
    if (!id) return;
    const dex = backParams.current.get("dex");
    location.hash = `#/pokemon/${id}?game=${gameId}` + (dex ? `&dex=${dex}` : "");
  }
  async function showChains(row: any): Promise<void> {
    setChainDlg(true);
    setChainLoading(true);
    setChains(null);
    setChainTitle(`生蛋链：「${row.name_zh}」 → ${d.species.name_zh}`);
    try {
      setChains(
        await apiGet("/api/breed-chains", {
          species_id: speciesId,
          move_id: row.move_id,
          game: gameId,
        }),
      );
    } finally {
      setChainLoading(false);
    }
  }

  if (loading && !d)
    return (
      <div className="pkt-page pkt-loading" style={{ padding: 60, textAlign: "center" }}>
        加载中…
      </div>
    );
  if (!d)
    return (
      <div className="pkt-page empty-hint" style={{ padding: 60 }}>
        未找到该宝可梦
      </div>
    );

  return (
    <div className={"pkt-page" + (loading ? " loading" : "")}>
      <div className="page-head">
        <button className="pkt-btn pkt-btn-sm" onClick={goBack}>
          ← 返回图鉴
        </button>
        {navList.length > 0 && (
          <>
            <button
              className="pkt-btn pkt-btn-sm"
              disabled={!prevId}
              onClick={() => goNeighbor(prevId)}
            >
              ← 上一只
            </button>
            <button
              className="pkt-btn pkt-btn-sm"
              disabled={!nextId}
              onClick={() => goNeighbor(nextId)}
            >
              下一只 →
            </button>
          </>
        )}
        {game && <span className="pkt-chip">{game.name_zh}</span>}
      </div>

      {/* 形态选择（手机端不吸顶，按用户反馈直接置顶） */}
      {d.forms.length > 1 && (
        <div className="form-strip">
          {d.forms.map((f: any) => (
            <div
              key={f.id}
              className={"form-chip" + (f.id === formId ? " active" : "")}
              onClick={() => onFormChange(f.id)}
            >
              <PokeImg formId={f.id} size={52} />
              {!f.is_default && <span className="fname">{formDisplayName(f)}</span>}
            </div>
          ))}
        </div>
      )}

      <div className="detail-cols">
        {/* 左栏：头部 / 图鉴介绍 / 特性 / 属性相性 / 种族值与能力值（U7 移入左栏） */}
        <div className="dcol">
          <div className="detail-head" id="sec-basic">
            <div className="detail-art">
              <PokeImg formId={curForm.id} size={176} />
            </div>
            <div className="meta">
              <div className="names">
                <h2>{d.species.name_zh}</h2>
                <span className="en">{d.species.name_en}</span>
                <span className="en ndex-num">#{String(d.species.id).padStart(4, "0")}</span>
                {Boolean(d.species.is_legendary) && (
                  <span className="pkt-chip rare-legendary">传说</span>
                )}
                {Boolean(d.species.is_mythical) && (
                  <span className="pkt-chip rare-mythical">幻之</span>
                )}
              </div>
              <div
                style={{
                  marginTop: 8,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  flexWrap: "wrap",
                }}
              >
                <TypeBadge types={curForm.types} />
                {d.species.genus_zh && <span className="pkt-chip">{d.species.genus_zh}</span>}
                {d.species.shape_zh && <span className="pkt-chip">{d.species.shape_zh}</span>}
                {d.species.egg_groups && d.species.egg_groups !== "未发现" && (
                  <span className="pkt-chip">{d.species.egg_groups}</span>
                )}
              </div>
              <div className="kv">
                <span>
                  <b>捕获率：</b>
                  {d.species.capture_rate}
                </span>
                {genderRatioText(d.species.gender_rate) && (
                  <span>
                    <b>性别比：</b>
                    {genderRatioText(d.species.gender_rate)}
                  </span>
                )}
                <span>
                  <b>身高/体重：</b>
                  {(curForm.height / 10).toFixed(1)}m / {(curForm.weight / 10).toFixed(1)}kg
                </span>
                <span style={{ display: "inline-flex", alignItems: "center" }}>
                  <b>击倒努力值：</b>
                  <EvBadges ev={curEv} />
                </span>
              </div>
              {curGameDexes.length > 0 ? (
                <div className="kv" style={{ gap: 6 }}>
                  {curGameDexes.map((x: any, idx: number) => (
                    <span key={x.dex_id} className={"pkt-chip" + (idx === 0 ? " success" : "")}>
                      {game!.name_zh}·{x.dex_zh} #{String(x.ndex).padStart(3, "0")}
                    </span>
                  ))}
                </div>
              ) : (
                d.dex_list.length > 0 && (
                  <div className="kv">
                    <span>
                      <b>图鉴收录：</b>
                      {d.dex_list.map((x: any) => (
                        <span key={x.dex_id} className="pkt-chip" style={{ marginRight: 6 }}>
                          {x.game_zh}·{x.dex_zh} #{String(x.ndex).padStart(3, "0")}
                        </span>
                      ))}
                    </span>
                  </div>
                )
              )}
            </div>
          </div>

          {!national && (
            <div className="block">
              <h3>图鉴介绍{game ? `（${game.name_zh}）` : ""}</h3>
              <FlavorList flavor={curFlavor} />
            </div>
          )}

          {!noAbilities && (
            <div className="block">
              <h3>特性</h3>
              <AbilityList abilities={curForm.ability_list} />
            </div>
          )}

          <div className="block">
            <div className="page-head" style={{ marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}>属性相性</h3>
              <div className="pkt-radio-group">
                <button
                  className={"pkt-radio" + (effMode === "defend" ? " on" : "")}
                  onClick={() => setEffMode("defend")}
                >
                  抗击面
                </button>
                <button
                  className={"pkt-radio" + (effMode === "attack" ? " on" : "")}
                  onClick={() => setEffMode("attack")}
                >
                  攻击面
                </button>
              </div>
            </div>
            {effMode === "defend" ? (
              effGroups ? (
                <div className="eff-groups">
                  {effGroups.map((g) => (
                    <div key={g.m} className="eff-group">
                      <span className={"eff-m " + effClass(g.m)}>×{g.m}</span>
                      <div className="eff-types">
                        {g.types.map((t) => (
                          <TypeBadge key={t} types={t} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-hint">加载中…</div>
              )
            ) : (
              <>
                {myTypes.map((t: string) => (
                  <div key={t} className="eff-group atk-group">
                    {/* U6：攻击面属性徽章固定宽 70px 内容居中 */}
                    <span className="eff-m atk-src">⚔ {t}</span>
                    <div className="eff-atk-list">
                      {attackGroups(t).map((g) => (
                        <span key={g.m} className="eff-inline">
                          <span className={"eff-m " + effClass(g.m)}>×{g.m}</span>
                          <div className="eff-types">
                            {g.types.map((t2) => (
                              <TypeBadge key={t2} types={t2} plain />
                            ))}
                          </div>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
                {!myTypes.length && <div className="empty-hint">待补充</div>}
              </>
            )}
          </div>

          {/* U7：种族值与能力值卡（自右栏移至左栏末，锚点同步保留 #sec-ability） */}
          <div className="block" id="sec-ability">
            <div className="page-head" style={{ marginBottom: 6 }}>
              <h3 style={{ margin: 0 }}>种族值与能力值</h3>
              <div className="spacer" />
              <span className="stat-level-lbl">Lv.{sc.level}</span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={sc.level}
              onChange={(e) => setSc({ ...sc, level: Number(e.target.value) })}
              style={{ width: "calc(100% - 12px)", margin: "0 6px" }}
            />
            <div className="stat-rows">
              {STAT_KEYS.map((k) => (
                <div key={k} className="stat-row">
                  <span className="stat-k">{STAT_ZH[k]}</span>
                  <span className="stat-base">{baseStats[k] ?? "—"}</span>
                  <div className="stat-track">
                    <div
                      className="stat-fill"
                      style={{ width: pct(baseStats[k]), background: statBarColor(baseStats[k]) }}
                    />
                  </div>
                  <span className="stat-range">{rangeOf(k)}</span>
                  {computedStats[k] != null && (
                    <span className="stat-actual">{computedStats[k]}</span>
                  )}
                </div>
              ))}
            </div>
            <div className="stat-sum">
              种族值合计：<b>{statSum}</b>
              {computedStats.hp != null && (
                <span className="stat-actual-hint">Lv.{sc.level} 实际值以蓝色数字显示</span>
              )}
            </div>
            <details className="sc-details">
              <summary>性格 / 努力值 / 个体值（展开后实时重算）</summary>
              <div className="fld-row">
                <span className="lbl">性格</span>
                <select
                  className="pkt-select"
                  style={{ width: 170 }}
                  value={sc.nature}
                  onChange={(e) => setSc({ ...sc, nature: e.target.value })}
                >
                  {natures.map((n) => (
                    <option key={n.identifier} value={n.identifier}>
                      {n.name_zh}
                      {n.up && n.up !== n.down ? `（+${STAT_ZH[n.up]} -${STAT_ZH[n.down]}）` : ""}
                    </option>
                  ))}
                </select>
                <span
                  style={{
                    fontSize: 12,
                    color: evSum > 510 ? "#d0392e" : "#98a1b3",
                    fontWeight: evSum > 510 ? 700 : 400,
                    marginLeft: "auto",
                  }}
                >
                  努力值合计 {evSum}/510{evSum > 510 ? "（已超上限）" : ""}
                </span>
              </div>
              {/* 手机端表头（桌面隐藏）：努力值/个体值列标签上移，行内改单行网格 */}
              <div className="fld-row sc-head" aria-hidden="true">
                <span className="lbl" />
                <span className="mini">努力值</span>
                <span className="mini">个体值</span>
                <span className="mini result">实际值</span>
              </div>
              {STAT_KEYS.map((k) => (
                <div key={k} className="fld-row sc-stat">
                  <span className="lbl">{STAT_ZH[k]}</span>
                  <span className="mini">努力值</span>
                  <input
                    type="number"
                    className="pkt-input w96"
                    min={0}
                    max={252}
                    step={4}
                    value={sc.ev[k]}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(252, Number(e.target.value) || 0));
                      setSc({ ...sc, ev: { ...sc.ev, [k]: v } });
                    }}
                  />
                  <span className="mini">个体值</span>
                  <input
                    type="number"
                    className="pkt-input w96"
                    min={0}
                    max={31}
                    value={sc.iv[k]}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(31, Number(e.target.value) || 0));
                      setSc({ ...sc, iv: { ...sc.iv, [k]: v } });
                    }}
                  />
                  <span className="mini result">
                    = <b>{computedStats[k] ?? "—"}</b>
                  </span>
                </div>
              ))}
            </details>
          </div>
        </div>

        {/* 右栏：进化链 / 获取方式 / 招式表 */}
        <div className="dcol">
          <div className="block">
            <h3>进化链</h3>
            <EvoChain evo={d.evolution} current={speciesId} gameId={gameId} />
          </div>

          {!national && (
            <div className="block" id="sec-get">
              <h3>获取方式{game ? `（${game.name_zh}）` : ""}</h3>
              <GetMethodList rows={d.get_methods} extra={d.encounters_api} />
            </div>
          )}

          {!national && (
            <div className="block" id="sec-moves">
              <h3>招式表{game ? `（${game.name_zh}）` : ""}</h3>
              {moves && (
                <>
                  <div className="pkt-tabs">
                    {moves.tabs.map((t: any) => (
                      <button
                        key={t.key}
                        className={"pkt-tab" + (tab === t.key ? " on" : "")}
                        onClick={() => setTab(t.key)}
                      >
                        {t.label} ({(moves.groups[t.key] || []).length})
                      </button>
                    ))}
                  </div>
                  {isMobile ? (
                    /* 手机端三段式招式行：左=来源（等级/编号/回忆…）中=名称+小字数值 右=属性+分类 */
                    <MovesMobileList
                      rows={moves.groups[tab] || []}
                      tab={tab}
                      levelNoProg={levelNoProg}
                      expandedTm={expandedTm}
                      expandedMove={expandedMove}
                      onToggleTm={(mid) => setExpandedTm((s) => ({ ...s, [mid]: !s[mid] }))}
                      onToggleMove={(mid) => setExpandedMove((s) => ({ ...s, [mid]: !s[mid] }))}
                      onChain={(row) => void showChains(row)}
                    />
                  ) : (
                    <div className="pkt-table-wrap" style={{ maxHeight: 480, overflow: "auto" }}>
                      <table className="pkt-table pkt-table-sm">
                        <thead>
                          <tr>
                            {(tab === "level" || tab === "evolution-recall") && (
                              <th style={{ width: 96 }}>等级</th>
                            )}
                            {tab === "machine" && <th style={{ width: 140 }}>编号</th>}
                            <th style={{ minWidth: 120 }}>招式</th>
                            <th style={{ width: 96 }}>属性</th>
                            <th style={{ width: 76 }}>分类</th>
                            <th style={{ width: 66 }}>威力</th>
                            <th style={{ width: 66 }}>命中</th>
                            <th style={{ width: 60 }}>PP</th>
                            <th style={{ width: 70 }}>优先度</th>
                            {tab === "egg" && <th style={{ width: 120 }}>生蛋链</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {(moves.groups[tab] || []).map((row: any) => (
                            <Fragment key={row.move_id}>
                              <tr>
                                {(tab === "level" || tab === "evolution-recall") && (
                                  <td>
                                    {levelCellText(row, levelNoProg)}
                                    {row.mastery != null && row.level != null && !row.evolution && (
                                      <span className="mastery">精通+{row.mastery}</span>
                                    )}
                                  </td>
                                )}
                                {tab === "machine" && (
                                  <td>
                                    {/* 点击编号 chip 展开/收起获取方式（展开内容在下方独立行，招式行保持不动） */}
                                    {(row.tm || []).map((t2: any) => (
                                      <span
                                        key={t2.number}
                                        className={
                                          "pkt-chip tm-chip " +
                                          (t2.kind === "TR" ? "warning" : "info")
                                        }
                                        style={{ marginRight: 4 }}
                                        onClick={() =>
                                          setExpandedTm((s) => ({
                                            ...s,
                                            [row.move_id]: !s[row.move_id],
                                          }))
                                        }
                                      >
                                        {t2.kind}
                                        {String(t2.number).padStart(3, "0")}
                                      </span>
                                    ))}
                                  </td>
                                )}
                                <td>
                                  {row.flavor ? (
                                    <span
                                      className={
                                        "move-name-btn" + (expandedMove[row.move_id] ? " open" : "")
                                      }
                                      title={row.flavor}
                                      onClick={() =>
                                        setExpandedMove((s) => ({
                                          ...s,
                                          [row.move_id]: !s[row.move_id],
                                        }))
                                      }
                                    >
                                      {row.name_zh}
                                      <span className="move-info-dot" aria-hidden="true">
                                        {expandedMove[row.move_id] ? "▾" : "▸"}
                                      </span>
                                    </span>
                                  ) : (
                                    row.name_zh
                                  )}
                                </td>
                                <td>
                                  <TypeBadge types={row.type_zh} />
                                </td>
                                <td>
                                  <MoveClassBadge cls={row.damage_class} />
                                </td>
                                <td className="num-cell">{row.power ?? "—"}</td>
                                <td className="num-cell">{row.accuracy ?? "—"}</td>
                                <td className="num-cell">{row.pp}</td>
                                <td className="num-cell">
                                  {row.priority > 0 ? "+" + row.priority : row.priority}
                                </td>
                                {tab === "egg" && (
                                  <td>
                                    <button
                                      className="pkt-btn pkt-btn-sm primary-plain"
                                      onClick={() => void showChains(row)}
                                    >
                                      计算繁殖链
                                    </button>
                                  </td>
                                )}
                              </tr>
                              {expandedMove[row.move_id] && row.flavor && (
                                <tr className="move-flavor-row">
                                  <td colSpan={8}>{row.flavor}</td>
                                </tr>
                              )}
                              {tab === "machine" && expandedTm[row.move_id] && (
                                <tr className="tm-how-row">
                                  <td colSpan={8}>
                                    <div className="tm-how-list">
                                      {(row.tm || []).map((t2: any) => (
                                        <div key={t2.number} className="tm-how">
                                          <b>
                                            {t2.kind} {String(t2.number).padStart(3, "0")}
                                          </b>
                                          {t2.how && (
                                            <>
                                              <br />
                                              获取：{t2.how}
                                            </>
                                          )}
                                          {t2.materials && (
                                            <>
                                              <br />
                                              制作材料：{t2.materials}
                                            </>
                                          )}
                                          {!t2.how && !t2.materials && (
                                            <>
                                              <br />
                                              获取方式待补充
                                            </>
                                          )}
                                        </div>
                                      ))}
                                      {!(row.tm || []).length && (
                                        <div className="tm-how">获取方式待补充</div>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {tab === "egg" && !moves.has_breeding && (
                    <div className="empty-hint">
                      当前游戏没有生蛋孵化机制（{game ? game.name_zh : ""}）
                    </div>
                  )}
                </>
              )}
              {!moves && <div className="empty-hint">招式表加载中…</div>}
            </div>
          )}
        </div>
      </div>

      {/* 生蛋链弹层 */}
      <Modal open={chainDlg} title={chainTitle} width={720} onClose={() => setChainDlg(false)}>
        {chainLoading ? (
          <div className="empty-hint" style={{ padding: 30 }}>
            计算中…
          </div>
        ) : chains?.ok ? (
          <>
            <div className="pkt-alert info">
              最短需 {chains.min_length} 次繁殖，共找到 {chains.chain_count} 条最短路线
            </div>
            {chains.chains.slice(0, 30).map((c: any, i: number) => (
              <div key={i} className="block" style={{ marginBottom: 10 }}>
                <div className="chain-step">
                  <div className="chain-box">
                    <div className="nm">{c.steps[0].from.name}</div>
                    <div className="sub">{c.steps[0].from.learn}</div>
                  </div>
                  {c.steps.map((s: any, j: number) => (
                    <div key={j} style={{ display: "contents" }}>
                      <div className="chain-arrow">→</div>
                      <div
                        className={"chain-box" + (j === c.steps.length - 1 ? " chain-target" : "")}
                      >
                        <div className="nm">{s.to.name}</div>
                        <div className="sub">
                          {j === c.steps.length - 1
                            ? `同蛋组：${s.shared_groups.join("、")}`
                            : `${s.to.learn}；同蛋组：${s.shared_groups.join("、")}`}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <div style={{ fontSize: 12, color: "#999" }}>
              {chains.note}
              {chains.truncated ? "（仅展示前 30 条）" : ""}
            </div>
          </>
        ) : chains ? (
          <div className="pkt-alert warn">{chains.reason}</div>
        ) : null}
      </Modal>
    </div>
  );
}

/* ---- 手机端招式列表（≤768）：三段式行，替代横向滚动的桌面表格 ----
 * 左 = 来源标记（Lv./—/回忆/进化/TM 编号/教授/蛋），中 = 招式名 + 小字数值，
 * 右 = 属性徽章 + 物理/特殊/变化徽章；学习器编号点按展开获取方式。 */
function MovesMobileList({
  rows,
  tab,
  levelNoProg,
  expandedTm,
  expandedMove,
  onToggleTm,
  onToggleMove,
  onChain,
}: {
  rows: any[];
  tab: string;
  levelNoProg: boolean;
  expandedTm: Record<number, boolean>;
  expandedMove: Record<number, boolean>;
  onToggleTm: (moveId: number) => void;
  onToggleMove: (moveId: number) => void;
  onChain: (row: any) => void;
}): JSX.Element {
  const srcLabel = (row: any): string => {
    if (tab === "machine") return "";
    if (tab === "tutor") return "教授";
    if (tab === "egg") return "蛋";
    return levelCellText(row, levelNoProg);
  };
  return (
    <div className="mvx-list">
      {rows.map((row) => (
        <div key={row.move_id} className="mvx-item">
          <div
            className="mvx-row"
            onClick={() => {
              if (row.flavor) onToggleMove(row.move_id);
            }}
          >
            <span className="mvx-src">
              {tab === "machine" ? (
                (row.tm || []).map((t2: any) => (
                  <button
                    key={t2.number}
                    className={"pkt-chip tm-chip " + (t2.kind === "TR" ? "warning" : "info")}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTm(row.move_id);
                    }}
                  >
                    {t2.kind}
                    {String(t2.number).padStart(3, "0")}
                  </button>
                ))
              ) : (
                <>
                  <span className="mvx-lv">{srcLabel(row)}</span>
                  {row.mastery != null && row.level != null && !row.evolution && (
                    <span className="mvx-mastery">精通+{row.mastery}</span>
                  )}
                </>
              )}
            </span>
            <span className="mvx-main">
              <span className="mvx-name">{row.name_zh}</span>
              <span className="mvx-meta">
                威力 {row.power ?? "—"} · 命中 {row.accuracy ?? "—"} · PP {row.pp}
                {row.priority !== 0 &&
                  ` · 优先${row.priority > 0 ? "+" + row.priority : row.priority}`}
              </span>
              {tab === "egg" && (
                <button
                  className="mvx-chain"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChain(row);
                  }}
                >
                  计算繁殖链
                </button>
              )}
            </span>
            <span className="mvx-badges">
              <TypeBadge types={row.type_zh} plain />
              <MoveClassBadge cls={row.damage_class} />
            </span>
          </div>
          {expandedMove[row.move_id] && row.flavor && (
            <div className="mvx-flavor">{row.flavor}</div>
          )}
          {tab === "machine" && expandedTm[row.move_id] && (
            <div className="tm-how-list">
              {(row.tm || []).map((t2: any) => (
                <div key={t2.number} className="tm-how">
                  <b>
                    {t2.kind} {String(t2.number).padStart(3, "0")}
                  </b>
                  {t2.how && (
                    <>
                      <br />
                      获取：{t2.how}
                    </>
                  )}
                  {t2.materials && (
                    <>
                      <br />
                      制作材料：{t2.materials}
                    </>
                  )}
                  {!t2.how && !t2.materials && (
                    <>
                      <br />
                      获取方式待补充
                    </>
                  )}
                </div>
              ))}
              {!(row.tm || []).length && <div className="tm-how">获取方式待补充</div>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
