/* 宝可梦详情页（地区图鉴语境）：薄装配页，复用 detail/ 子组件（FormStrip / DetailHeroCard /
 * TypeEffectivenessCard / StatCalculatorCard / MovesSection）。 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchBreedChains,
  fetchDex,
  fetchMetaNatures,
  fetchPokemonDetail,
  fetchPokemonMoves,
  updateCaughtState,
  type BreedChainsResponse,
  type NatureRow,
  type PokemonDetailResponse,
  type PokemonFormRow,
  type PokemonMoveRow,
  type PokemonMovesResponse,
} from "../data/api";
import { caughtMap, NATIONAL_DEX } from "../state/user";
import { loadGames, type GameRow } from "../components/games";
import { FlavorList, GetMethodList, AbilityList, EvoChain } from "../components/pokedex";
import { Modal } from "../components/dialog";
import { toast } from "../components/toast";
import { LoadingState, EmptyState } from "../components/PageChrome";
import { useIsMobile } from "../lib/useIsMobile";
import { navigate } from "../lib/router";
import {
  buildBattleDraftFromDetail,
  buildCalcDraftFromDetail,
  MAX_IVS,
  ZERO_EVS,
} from "../state/draft-bridge";
import { useWorkspace } from "../state/workspace";
import { FormStrip } from "./detail/FormStrip";
import { GameContextBar } from "./detail/GameContextBar";
import { DetailHeroCard } from "./detail/DetailHeroCard";
import { TypeEffectivenessCard } from "./detail/TypeEffectivenessCard";
import { StatCalculatorCard, type StatBuildConfig } from "./detail/StatCalculatorCard";
import { MovesSection } from "./detail/MovesSection";
import "./detail/detail-hub.css";

function makeDefaultStatCfg(): StatBuildConfig {
  return {
    level: 50,
    nature: "hardy",
    ev: { ...ZERO_EVS },
    iv: { ...MAX_IVS },
  };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function DetailPage({
  speciesId,
  query,
}: {
  speciesId: number;
  query: URLSearchParams;
}): JSX.Element {
  const [loading, setLoading] = useState(true);
  const [d, setD] = useState<PokemonDetailResponse | null>(null);
  const [formId, setFormId] = useState<number | null>(null);
  const [moves, setMoves] = useState<PokemonMovesResponse | null>(null);
  const [tab, setTab] = useState("level");
  const [natures, setNatures] = useState<NatureRow[]>([]);
  const [game, setGameRow] = useState<GameRow | null>(null);
  const [caught, setCaught] = useState<boolean>(() =>
    Boolean(caughtMap(NATIONAL_DEX).get(speciesId)),
  );
  const [statCfg, setStatCfg] = useState<StatBuildConfig>(makeDefaultStatCfg);
  const isMobile = useIsMobile();

  /* 生蛋链弹层 */
  const [chainDlg, setChainDlg] = useState(false);
  const [chainLoading, setChainLoading] = useState(false);
  const [chains, setChains] = useState<BreedChainsResponse | null>(null);
  const [chainTitle, setChainTitle] = useState("");

  const gameId = query.get("game") || "";
  const dexQuery = query.get("dex") || "";
  const formQuery = query.get("form") || "";
  const backParams = useRef(query);
  backParams.current = query;

  /* U4 修复语义：appliedFormId 跳过 load 自身触发的形态联动 */
  const appliedFormId = useRef<number | null>(null);

  /* 图鉴内翻页导航 */
  const [navList, setNavList] = useState<number[]>([]);
  const navIdx = navList.indexOf(speciesId);
  const prevId = navIdx > 0 ? navList[navIdx - 1]! : 0;
  const nextId = navIdx >= 0 && navIdx < navList.length - 1 ? navList[navIdx + 1]! : 0;

  const noAbilities = gameId === "legends-arceus" || gameId === "legends-za";

  useEffect(() => {
    setCaught(Boolean(caughtMap(NATIONAL_DEX).get(speciesId)));
    setStatCfg(makeDefaultStatCfg());
  }, [speciesId]);

  useEffect(() => {
    let alive = true;
    loadGames().then((gs) => {
      if (alive) setGameRow(gs.find((g) => g.id === gameId) || null);
    });
    return () => {
      alive = false;
    };
  }, [gameId]);

  const loadMovesFor = useCallback(async (sid: number, fid: number | null, gid: string) => {
    if (!gid) {
      setMoves(null);
      return;
    }
    try {
      const res = await fetchPokemonMoves(sid, {
        game: gid,
        form_id: fid || undefined,
      });
      setMoves(res);
      setTab((cur) =>
        res.tabs.length && !res.tabs.some((t) => t.key === cur) ? res.tabs[0]!.key : cur,
      );
    } catch {
      setMoves(null);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const data = await fetchPokemonDetail(speciesId, {
          game: gameId || undefined,
          form: formQuery || undefined,
          dex: dexQuery || undefined,
        });
        if (!alive) return;
        setD(data);
        const wantSuffix = data.selected_suffix || "";
        const want = wantSuffix
          ? data.forms.find((f) => (f.identifier || "").endsWith("-" + wantSuffix))
          : null;
        appliedFormId.current = (want || data.default_form || data.forms[0])?.id ?? null;
        setFormId(appliedFormId.current);
        await Promise.all([
          loadMovesFor(speciesId, appliedFormId.current, gameId),
          natures.length
            ? Promise.resolve()
            : fetchMetaNatures().then((ns) => alive && setNatures(ns)),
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
  }, [speciesId, gameId, dexQuery, formQuery, loadMovesFor, natures.length]);

  /* 图鉴导航列表 + 回顶 */
  useEffect(() => {
    const scroller = document.querySelector(".app-main") || document.querySelector(".game-main");
    scroller?.scrollTo({ top: 0, behavior: "smooth" });
    const dex = backParams.current.get("dex");
    if (!dex) {
      setNavList([]);
      return;
    }
    fetchDex(dex)
      .then((data) => setNavList(data.entries.map((e) => e.species_id)))
      .catch(() => {});
  }, [speciesId]);

  /* 切换形态：招式表重载；后缀变化时详情重载（获取方式/进化链按形态过滤） */
  const onFormChange = (fid: number) => {
    if (fid === appliedFormId.current || !d) return;
    setFormId(fid);
    const f = (d.forms || []).find((x) => x.id === fid);
    const ident = (f && f.identifier) || "";
    const suffix = f && f.is_default ? "" : ident.split("-").slice(1).join("-");
    const curSuffix = d.selected_suffix || "";
    appliedFormId.current = fid;
    if (suffix !== curSuffix) {
      void (async () => {
        const data = await fetchPokemonDetail(speciesId, {
          game: gameId || undefined,
          form: suffix || "base",
          dex: backParams.current.get("dex") || undefined,
        });
        setD(data);
      })();
    }
    void loadMovesFor(speciesId, fid, gameId);
  };

  async function toggleCaught(): Promise<void> {
    const next = !caught;
    setCaught(next);
    try {
      await updateCaughtState({
        profile_id: 1,
        dex_id: backParams.current.get("dex") || NATIONAL_DEX,
        species_id: speciesId,
        caught: next,
      });
    } catch (err) {
      setCaught(!next);
      toast("标记失败：" + (err as Error).message, "error");
    }
  }

  const curForm: PokemonFormRow = useMemo(() => {
    const fallback: PokemonFormRow = { types: "", ability_list: [], height: 0, weight: 0, id: 0 };
    if (!d) return fallback;
    return d.forms.find((f) => f.id === formId) || d.default_form || fallback;
  }, [d, formId]);

  const curFlavor = useMemo(() => {
    if (!d) return [];
    const ff = d.form_flavor || {};
    return ff[String(curForm.id)] || d.flavor;
  }, [d, curForm]);

  const curEv = useMemo(() => {
    const pick = (k: "hp" | "atk" | "def" | "spa" | "spd" | "spe"): number => {
      const fv = curForm[("ev_" + k) as keyof PokemonFormRow];
      return typeof fv === "number" ? fv : (d?.ev || {})[k] || 0;
    };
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
    return d.dex_list
      .filter((x) => x.game_id === game.id)
      .sort((a, b) => (a.dex_id === activeDex ? -1 : b.dex_id === activeDex ? 1 : 0));
  }, [d, game]);

  const baseStats = useMemo((): Record<string, number> => {
    if (!curForm || curForm.hp == null) return {};
    return {
      hp: curForm.hp,
      atk: curForm.atk ?? 0,
      def: curForm.def ?? 0,
      spa: curForm.spa ?? 0,
      spd: curForm.spd ?? 0,
      spe: curForm.spe ?? 0,
    };
  }, [curForm]);

  const curSuffix = useMemo(() => {
    if (!curForm || curForm.id === 0 || curForm.is_default) return "";
    const parts = (curForm.identifier || "").split("-");
    return parts.length > 1 ? parts.slice(1).join("-") : d?.selected_suffix || "";
  }, [curForm, d]);

  useEffect(() => {
    if (!d || d.species.id !== speciesId || !curForm.id) return;
    useWorkspace.getState().pushRecentPokemon({
      speciesId,
      nameZh: d.species.name_zh,
      formId: curForm.id,
      gameId: gameId || undefined,
      national: false,
    });
  }, [d, speciesId, curForm.id, gameId]);

  const goNeighbor = useCallback(
    (id: number): void => {
      if (!id) return;
      const dex = backParams.current.get("dex");
      navigate(`#/pokemon/${id}?game=${gameId}` + (dex ? `&dex=${dex}` : ""));
    },
    [gameId],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (isEditableTarget(e.target)) return;
      if (e.key === "ArrowLeft" && prevId) {
        e.preventDefault();
        goNeighbor(prevId);
      } else if (e.key === "ArrowRight" && nextId) {
        e.preventDefault();
        goNeighbor(nextId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [prevId, nextId, goNeighbor]);

  const handleSendToCalc = (side: "atk" | "dfd", cfg: StatBuildConfig): void => {
    const abList = curForm.ability_list || [];
    const pickedAbility = (abList.find((a) => !a.hidden) || abList[0])?.name;
    const draft = buildCalcDraftFromDetail({
      side,
      speciesId,
      formId: curForm.id || undefined,
      level: cfg.level,
      nature: cfg.nature,
      evs: cfg.ev,
      ivs: cfg.iv,
      ability: pickedAbility,
    });
    useWorkspace.getState().setPendingCalcDraft(draft);
    navigate("#/calc");
  };

  const handleAddToBattle = (team: "A" | "B", cfg: StatBuildConfig): void => {
    if (!d) return;
    const draft = buildBattleDraftFromDetail({
      team,
      speciesId,
      formSuffix: curSuffix || undefined,
      formIdentifier: curForm.identifier,
      speciesIdentifier: d.species.identifier,
      nameZh: d.species.name_zh,
      level: cfg.level,
      nature: cfg.nature,
      evs: cfg.ev,
      ivs: cfg.iv,
    });
    useWorkspace.getState().setPendingBattleDraft(draft);
    navigate("#/battle");
  };

  function goBack(): void {
    if (gameId) {
      navigate(
        `#/game/${gameId}/dex` +
          (backParams.current.get("dex") ? `?dex=${backParams.current.get("dex")}` : ""),
      );
    } else {
      navigate("#/home");
    }
  }

  async function showChains(row: PokemonMoveRow): Promise<void> {
    if (!d) return;
    setChainDlg(true);
    setChainLoading(true);
    setChains(null);
    setChainTitle(`生蛋链：「${row.name_zh}」 → ${d.species.name_zh}`);
    try {
      setChains(await fetchBreedChains(speciesId, row.move_id, gameId));
    } finally {
      setChainLoading(false);
    }
  }

  if (loading && !d) return <LoadingState />;
  if (!d)
    return (
      <EmptyState
        text="未找到该宝可梦"
        actionLabel="返回首页"
        onAction={() => (location.hash = "#/home")}
      />
    );

  const dexBadgesFooter =
    curGameDexes.length > 0 ? (
      <div className="kv" style={{ gap: 6 }}>
        {curGameDexes.map((x, idx) => (
          <span key={x.dex_id} className={"pkt-chip" + (idx === 0 ? " success" : "")}>
            {game!.name_zh}·{x.dex_zh} #{String(x.ndex).padStart(3, "0")}
          </span>
        ))}
      </div>
    ) : d.dex_list.length > 0 ? (
      <div className="kv">
        <span>
          <b>图鉴收录：</b>
          {d.dex_list.map((x) => (
            <span key={x.dex_id} className="pkt-chip" style={{ marginRight: 6 }}>
              {x.game_zh}·{x.dex_zh} #{String(x.ndex).padStart(3, "0")}
            </span>
          ))}
        </span>
      </div>
    ) : null;

  return (
    <div className={"pkt-page" + (loading ? " loading" : "")}>
      <div className="page-head">
        <button type="button" className="pkt-btn pkt-btn-sm" onClick={goBack}>
          ← 返回图鉴
        </button>
        {navList.length > 0 && (
          <>
            <button
              type="button"
              className="pkt-btn pkt-btn-sm"
              disabled={!prevId}
              onClick={() => goNeighbor(prevId)}
            >
              ← 上一只
            </button>
            <button
              type="button"
              className="pkt-btn pkt-btn-sm"
              disabled={!nextId}
              onClick={() => goNeighbor(nextId)}
            >
              下一只 →
            </button>
          </>
        )}
        {game && <span className="pkt-chip">{game.name_zh}</span>}
        {navList.length > 0 && (
          <span className="dhub-kbd-hint">
            <kbd className="dhub-kbd">←</kbd>
            <kbd className="dhub-kbd">→</kbd>
            切换上下只
          </span>
        )}
      </div>

      <GameContextBar
        speciesId={speciesId}
        dexList={d.dex_list}
        activeGameId={gameId}
        activeDexId={dexQuery}
        curSuffix={curSuffix}
      />

      <FormStrip forms={d.forms} activeId={formId} onSelect={onFormChange} />

      <div className="detail-cols">
        <div className="dcol">
          <DetailHeroCard
            variant="regional"
            id="sec-basic"
            species={d.species}
            curForm={curForm}
            curEv={curEv}
            caught={caught}
            onToggleCaught={() => void toggleCaught()}
            extraFooter={dexBadgesFooter}
            onSendToCalc={(side) => handleSendToCalc(side, statCfg)}
            onAddToBattle={(team) => handleAddToBattle(team, statCfg)}
          />

          <div className="block">
            <h3>图鉴介绍{game ? `（${game.name_zh}）` : ""}</h3>
            <FlavorList flavor={curFlavor} />
          </div>

          {!noAbilities && (
            <div className="block">
              <h3>特性</h3>
              <AbilityList abilities={curForm.ability_list || []} />
            </div>
          )}

          <TypeEffectivenessCard types={curForm.types} />
          <StatCalculatorCard
            id="sec-ability"
            baseStats={baseStats}
            natures={natures}
            value={statCfg}
            onConfigChange={setStatCfg}
            onSendToCalc={handleSendToCalc}
            onAddToBattle={handleAddToBattle}
          />
        </div>

        <div className="dcol">
          <div className="block">
            <h3>进化链</h3>
            <EvoChain
              evo={d.evolution}
              current={speciesId}
              gameId={gameId}
              extraQuery={dexQuery ? `dex=${dexQuery}` : undefined}
            />
          </div>

          <div className="block" id="sec-get">
            <h3>获取方式{game ? `（${game.name_zh}）` : ""}</h3>
            <GetMethodList rows={d.get_methods} extra={d.encounters_api} />
          </div>

          <MovesSection
            moves={moves}
            tab={tab}
            onTabChange={setTab}
            gameName={game?.name_zh}
            isMobile={isMobile}
            resetKey={`${speciesId}-${formId}`}
            onShowChains={(row) => void showChains(row)}
          />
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
            {chains.chains.slice(0, 30).map((c, i) => (
              <div key={i} className="block" style={{ marginBottom: 10 }}>
                <div className="chain-step">
                  <div className="chain-box">
                    <div className="nm">{c.steps[0]!.from.name}</div>
                    <div className="sub">{c.steps[0]!.from.learn}</div>
                  </div>
                  {c.steps.map((s, j) => (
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
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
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
