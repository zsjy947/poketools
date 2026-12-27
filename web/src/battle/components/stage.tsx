/* 舞台组件（RM-12 自 BattleView.tsx 拆出 + 动画/血条拖影/场地氛围升级）：
 * BattleStagePane / CondChip / SideBoard / MonStage / HpBarWithGhost */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type {
  EngineFieldView,
  EngineMonView,
  SessionSnapshot,
  BattleSession,
} from "../../engine-adapter";
import type { MonState } from "../../engine-adapter/session";
import { dexFor, moveView, STATUS_ZH, TYPE_ZH } from "../../data";
import type { Dex } from "../../data/dex-types";
import { zhNameOf } from "./command-panel";
import { spriteUrl } from "../sprites";
import { useBattleAnimQueue, normAnimIdent } from "../anim";
import type { AnimRuntime, AnimPopup } from "../anim";
import {
  fieldConditions,
  condLabel,
  STATUS_ICON,
  SIDE_COND_ICON,
  FIELD_ICON,
  HAZARD_IDS,
  LAYERED_SIDE_IDS,
  STAT_BOOST_ZH,
} from "../field";
import { buildMonInfo, HoverHost, MonHoverCard } from "../MonHover";
import { lastLogText, TurnLogView } from "../turnLog";
import { useApp } from "../store";

export interface TargetHighlight {
  side: "p1" | "p2";
  slot: number;
}

const STATUS_VFX_COLOR: Record<string, string> = {
  brn: "#f97316",
  par: "#eab308",
  psn: "#a855f7",
  tox: "#7e22ce",
  slp: "#818cf8",
  frz: "#38bdf8",
};

const STAT_SHORT_ZH: Record<string, string> = {
  atk: "攻",
  def: "防",
  spa: "特攻",
  spd: "特防",
  spe: "速",
  accuracy: "命中",
  evasion: "闪避",
};

export function BattleStagePane(props: {
  snapshot: SessionSnapshot;
  session: BattleSession;
  dex: Dex;
  animation: boolean;
  /** ms/事件（设置页口径） */
  animationSpeed: number;
  /** 日志行（默认 snapshot.logTail；回放传完整记录日志） */
  logLines?: string[] | undefined;
  /** 高亮并滚动定位的回合（回放进度） */
  highlightTurn?: number | null;
  /** 指令面板悬停目标时，在舞台对应站位显示瞄准高亮环 */
  highlightedTarget?: TargetHighlight | null;
}): JSX.Element {
  const { snapshot, session, dex, animation, highlightedTarget } = props;
  // 闪回：点击回合指示/天气 chip → 日志面板滚动至该回合块并高亮（2.5s 后熄灭）
  const [flashTurn, setFlashTurn] = useState<number | null>(null);
  useEffect(() => {
    if (flashTurn == null) return;
    const t = window.setTimeout(() => setFlashTurn(null), 2500);
    return () => window.clearTimeout(t);
  }, [flashTurn]);
  // 速度：设置为 ms/事件（基准 420），动画契约为倍率——420ms→1x，越大越慢
  const animSpeed = props.animationSpeed > 0 ? 420 / props.animationSpeed : 1;
  // 飘字 HP 种子：首个带完整 bench 且尚无 HP 事件的快照（一次性捕获开局血量）
  const initialHpRef = useRef<Record<string, [number, number]> | null>(null);
  if (
    !initialHpRef.current &&
    snapshot.sides.p1.bench.length > 0 &&
    !snapshot.events.some((e) => e.kind === "damage" || e.kind === "heal")
  ) {
    const m: Record<string, [number, number]> = {};
    for (const side of ["p1", "p2"] as const)
      for (const mon of snapshot.sides[side].bench) m[mon.ident] = [mon.hp, mon.maxhp];
    initialHpRef.current = m;
  }
  // 招式类别 & 属性缓存（位移风格分化 + 属性着色冲击光效）
  const moveCacheRef = useRef(
    new Map<
      string,
      { category?: "physical" | "special" | "status" | undefined; type?: string | undefined }
    >(),
  );
  const lookupMove = useCallback(
    (moveName: string) => {
      const key = moveName.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!key) return undefined;
      if (!moveCacheRef.current.has(key)) {
        const mv = moveView(dex, key);
        moveCacheRef.current.set(key, { category: mv?.category, type: mv?.type });
      }
      return moveCacheRef.current.get(key);
    },
    [dex],
  );
  const categoryOf = useCallback(
    (moveName: string) => lookupMove(moveName)?.category,
    [lookupMove],
  );
  const typeOf = useCallback((moveName: string) => lookupMove(moveName)?.type, [lookupMove]);

  const { anims: animMap, popups: animPopups } = useBattleAnimQueue(
    snapshot.events,
    animation,
    animSpeed,
    { initialHp: initialHpRef.current, categoryOf, typeOf },
  );
  // 场地状态（天气/地形/空间/侧壁与场地钉）：从事件流推导
  const conds = useMemo(() => fieldConditions(snapshot.events), [snapshot.events]);
  // 引擎窥视（每次快照即时消费，不缓存）：悬浮框数据 + 场地剩余回合的引擎权威值
  const engine = useMemo(() => session.enginePeek(), [session, snapshot]);
  const engineMons = useMemo(() => {
    const m: Record<string, EngineMonView> = {};
    for (const side of ["p1", "p2"] as const)
      for (const p of engine?.mons[side] ?? []) m[p.ident] = p;
    return m;
  }, [engine]);

  const hasTrickRoom = conds.fieldMoves.includes("trickroom");
  const fieldCls =
    "stage-field" +
    (conds.weather ? " w-" + conds.weather : "") +
    (conds.terrain ? " t-" + conds.terrain : "") +
    (hasTrickRoom ? " f-trickroom" : "");

  return (
    <>
      <div className={fieldCls}>
        {conds.weather && <div className={"fx fx-" + conds.weather} aria-hidden="true" />}
        {conds.terrain && (
          <div className={"fx fx-terrain fx-t-" + conds.terrain} aria-hidden="true" />
        )}
        {hasTrickRoom && <div className="fx fx-room-warp" aria-hidden="true" />}
        <SideBoard
          side="p2"
          snapshot={snapshot}
          dex={dex}
          animated={animation}
          animMap={animMap}
          sideConds={conds.sideStatus.p2}
          sideLayers={conds.sideLayers.p2}
          engineMons={engineMons}
          popups={animPopups}
          engineField={engine?.field ?? null}
          highlightedSlot={highlightedTarget?.side === "p2" ? highlightedTarget.slot : null}
        />
        <div className="field-strip">
          <div className="field-conds">
            <CondChip
              cls="cond-weather"
              id={conds.weather}
              icon={conds.weather ? FIELD_ICON[conds.weather] : undefined}
              turns={engine ? engine.field.weatherDuration : undefined}
              onClick={conds.weather ? () => setFlashTurn(snapshot.turn) : undefined}
            />
            <CondChip
              cls="cond-terrain"
              id={conds.terrain}
              icon={conds.terrain ? FIELD_ICON[conds.terrain] : undefined}
              turns={engine ? engine.field.terrainDuration : undefined}
            />
            {conds.fieldMoves.map((f) => (
              <CondChip
                key={f}
                cls="cond-room"
                id={f}
                icon={FIELD_ICON[f]}
                turns={engine ? engine.field.pseudoWeather[f]?.duration : undefined}
              />
            ))}
            {conds.sideStatus.p1.map((s) => (
              <CondChip
                key={"p1" + s}
                cls={"cond-side p1" + (HAZARD_IDS.has(s) ? " is-hazard" : "")}
                id={s}
                icon={SIDE_COND_ICON[s]}
                label={"我·" + condLabel(s)}
                layers={LAYERED_SIDE_IDS.has(s) ? conds.sideLayers.p1[s] : undefined}
                turns={engine ? engine.field.sideConditions.p1[s]?.duration : undefined}
              />
            ))}
            {conds.sideStatus.p2.map((s) => (
              <CondChip
                key={"p2" + s}
                cls={"cond-side p2" + (HAZARD_IDS.has(s) ? " is-hazard" : "")}
                id={s}
                icon={SIDE_COND_ICON[s]}
                label={"敌·" + condLabel(s)}
                layers={LAYERED_SIDE_IDS.has(s) ? conds.sideLayers.p2[s] : undefined}
                turns={engine ? engine.field.sideConditions.p2[s]?.duration : undefined}
              />
            ))}
          </div>
          <div className="field-mid">
            <button
              className="turn-indicator"
              title="点击在日志中定位当前回合"
              onClick={() => setFlashTurn(snapshot.turn)}
            >
              第 {snapshot.turn} 回合
            </button>
            <span className="ticker">{lastLogText(snapshot.logTail)}</span>
          </div>
        </div>
        <SideBoard
          side="p1"
          snapshot={snapshot}
          dex={dex}
          animated={animation}
          animMap={animMap}
          sideConds={conds.sideStatus.p1}
          sideLayers={conds.sideLayers.p1}
          engineMons={engineMons}
          popups={animPopups}
          engineField={engine?.field ?? null}
          highlightedSlot={highlightedTarget?.side === "p1" ? highlightedTarget.slot : null}
          back
        />
        {snapshot.phase === "finished" && (
          <div className="victory-banner" role="status">
            <div className="victory-card">
              <div className="victory-trophy">{snapshot.winner ? "🏆" : "🤝"}</div>
              <div className="victory-title">
                {snapshot.winner ? `${snapshot.winner} 获胜！` : "平局"}
              </div>
              <div className="victory-sub">共 {snapshot.turn} 回合 · 对局记录已自动保存</div>
            </div>
          </div>
        )}
      </div>
      {/* 信息流日志（FR-09）—— 中列下半（唯一内部滚动区）：Showdown 式回合分组 */}
      <div className="battle-log">
        <TurnLogView
          lines={props.logLines ?? snapshot.logTail}
          highlightTurn={flashTurn ?? props.highlightTurn ?? null}
        />
      </div>
    </>
  );
}

/** 场地状态 chip：id 缺失不渲染；带图标、层数与引擎剩余回合（≤1 高亮临期） */
function CondChip(props: {
  cls: string;
  id?: string | undefined;
  icon?: string | undefined;
  label?: string | undefined;
  layers?: number | undefined;
  turns?: number | undefined;
  onClick?: (() => void) | undefined;
}): JSX.Element | null {
  const { cls, id, icon, label, layers, turns, onClick } = props;
  if (!id) return null;
  const low = turns != null && turns <= 1;
  const layerSuffix = layers != null && layers > 1 ? `×${layers}` : "";
  return (
    <span
      className={"cond " + cls + (low ? " low" : "") + (onClick ? " clickable" : "")}
      title={
        condLabel(id) +
        (layerSuffix ? `（${layers} 层）` : "") +
        (turns != null && turns > 0 ? `（剩余 ${turns} 回合）` : "")
      }
      onClick={onClick}
    >
      {icon ? `${icon} ` : ""}
      {label ?? condLabel(id)}
      {layerSuffix}
      {turns != null && turns > 0 ? ` ${turns}` : ""}
    </span>
  );
}

/** 阵营舞台板：展示在场精灵、场地侧壁/场地钉徽章与替补球 */
function SideBoard(props: {
  side: "p1" | "p2";
  snapshot: NonNullable<ReturnType<typeof useApp.getState>["snapshot"]>;
  dex: ReturnType<typeof dexFor>;
  animated: boolean;
  animMap: Record<string, AnimRuntime>;
  /** 活跃飘字（伤害/回复/能力/状态/未命中；按 ident 归一匹配本侧宝可梦） */
  popups: AnimPopup[];
  /** 该侧生效的侧壁与场地钉 */
  sideConds: string[];
  sideLayers: Record<string, number>;
  /** 引擎窥视（ident → 引擎宝可梦视图；悬浮框与能力阶段数据源） */
  engineMons: Record<string, EngineMonView>;
  engineField: EngineFieldView | null;
  highlightedSlot?: number | null;
  back?: boolean;
}): JSX.Element {
  const {
    side,
    snapshot,
    dex,
    animated,
    back,
    animMap,
    sideConds,
    sideLayers,
    engineMons,
    popups,
    engineField,
    highlightedSlot,
  } = props;
  const state = snapshot.sides[side];
  const payloadOf = (ident: string) =>
    (snapshot.requests[side]?.side?.pokemon ?? []).find((p) => p.ident === ident);
  const actives = state.active
    .map((ident, slotIdx) => ({
      mon: state.bench.find((m) => m.ident === ident),
      slotIdx,
    }))
    .filter((x): x is { mon: MonState; slotIdx: number } => !!x.mon);
  const popupsOf = (ident: string) => popups.filter((p) => p.ident === normAnimIdent(ident));
  const buffs = sideConds.filter((s) => !HAZARD_IDS.has(s));
  const hazards = sideConds.filter((s) => HAZARD_IDS.has(s));
  const sideCondDurs = engineField?.sideConditions[side] ?? {};

  return (
    <div className={"side-board sb-" + side + (back ? " back-view" : "")}>
      <div className="board-head">
        <span className="board-side-name">
          <span className={"board-dot dot-" + side} aria-hidden="true" />
          {state.name}
        </span>
        <span className="muted">
          {state.bench.filter((m) => !m.fainted).length}/{state.bench.length} 存活
        </span>
      </div>
      {hazards.length > 0 && (
        <div className="side-hazards-row" aria-label="场地障碍">
          {hazards.map((h) => {
            const cnt = sideLayers[h] ?? 1;
            return (
              <span
                key={h}
                className={"hazard-pill hz-" + h}
                title={`${condLabel(h)}${cnt > 1 ? ` ×${cnt} 层` : ""}`}
              >
                {SIDE_COND_ICON[h] ?? "🪨"} {condLabel(h)}
                {LAYERED_SIDE_IDS.has(h) && cnt > 1 ? `×${cnt}` : ""}
              </span>
            );
          })}
        </div>
      )}
      <div className="side-actives">
        {actives.length > 0 ? (
          actives.map(({ mon: m, slotIdx }) => (
            <HoverHost
              key={m.ident}
              place={side === "p1" ? "up" : "down"}
              panel={
                <MonHoverCard
                  dex={dex}
                  info={buildMonInfo({
                    dex,
                    mon: m,
                    payload: payloadOf(m.ident),
                    engineMon: engineMons[m.ident],
                  })}
                />
              }
            >
              <MonStage
                mon={m}
                dex={dex}
                animated={animated}
                side={side}
                back={!!back}
                anim={animMap[normAnimIdent(m.ident)]}
                popups={popupsOf(m.ident)}
                sideConds={buffs}
                sideCondDurs={sideCondDurs}
                boosts={engineMons[m.ident]?.boosts}
                targeted={highlightedSlot === slotIdx}
              />
            </HoverHost>
          ))
        ) : (
          <div className="mon-stage empty muted">（无在场宝可梦）</div>
        )}
      </div>
      <div className="bench-row">
        {state.bench.map((m) => (
          <HoverHost
            key={m.ident}
            place="down"
            panel={
              <MonHoverCard
                dex={dex}
                info={buildMonInfo({
                  dex,
                  mon: m,
                  payload: payloadOf(m.ident),
                  engineMon: engineMons[m.ident],
                })}
              />
            }
          >
            <span
              className={
                "bench-ball" +
                (m.fainted ? " fainted" : m.status ? " has-status" : "") +
                (state.active.includes(m.ident) ? " on-field" : "")
              }
              title={`${m.details}${m.status ? `（${STATUS_ZH[m.status] ?? m.status}）` : ""}`}
            >
              {m.fainted ? "×" : "●"}
            </span>
          </HoverHost>
        ))}
      </div>
    </div>
  );
}

/** 延迟伤害拖影血条：HP 下降时主血条先缩、暖色拖影短暂停顿后平滑追上；回复或换人立即对齐 */
function HpBarWithGhost(props: { ident: string; pct: number }): JSX.Element {
  const { ident, pct } = props;
  const [ghostPct, setGhostPct] = useState(pct);
  const identRef = useRef(ident);
  const prevPctRef = useRef(pct);

  useEffect(() => {
    if (identRef.current !== ident) {
      identRef.current = ident;
      prevPctRef.current = pct;
      setGhostPct(pct);
      return;
    }
    const prev = prevPctRef.current;
    prevPctRef.current = pct;
    if (pct < prev) {
      setGhostPct(prev);
      const t = window.setTimeout(() => setGhostPct(pct), 240);
      return () => window.clearTimeout(t);
    }
    setGhostPct(pct);
    return undefined;
  }, [ident, pct]);

  const tier = pct > 50 ? "hp-high" : pct > 20 ? "hp-mid" : "hp-low";
  return (
    <div className="hp-bar">
      <div className="hp-ghost" style={{ width: ghostPct + "%" }} />
      <div className={"hp-fill " + tier} style={{ width: pct + "%" }} />
    </div>
  );
}

function MonStage(props: {
  mon: MonState;
  dex: ReturnType<typeof dexFor>;
  animated: boolean;
  side: "p1" | "p2";
  back: boolean;
  anim?: AnimRuntime | undefined;
  popups?: AnimPopup[] | undefined;
  sideConds?: string[] | undefined;
  sideCondDurs?: Record<string, { duration?: number | undefined }> | undefined;
  boosts?: Record<string, number> | undefined;
  targeted?: boolean | undefined;
}): JSX.Element {
  const {
    mon,
    dex,
    animated,
    side,
    back,
    anim,
    popups,
    sideConds,
    sideCondDurs,
    boosts,
    targeted,
  } = props;
  // 精灵文件名 = 引擎 spriteid（官方 dump 口径：garchomp-mega/hooh/muk-alola）；中文名按物种 id 查
  const spName = mon.details.split(",")[0]?.trim() ?? "";
  const sp = dex.species.get(spName);
  const nameId = sp.exists ? sp.id : spName.toLowerCase().replace(/ /g, "-");
  const spriteId = sp.exists ? sp.spriteid : nameId;
  // 三级回退：静态 → 动画 → 官方绘图（dex）；全部缺失时占位隐藏（dump 个别缺口兜底）
  const [srcIdx, setSrcIdx] = useState(0);
  useEffect(() => {
    setSrcIdx(0);
  }, [spriteId, animated, back]);
  const candidates = (
    animated
      ? [spriteUrl(spriteId, { back, animated: true }), spriteUrl(spriteId, { dex: true })]
      : [
          spriteUrl(spriteId, { back }),
          spriteUrl(spriteId, { back, animated: true }),
          spriteUrl(spriteId, { dex: true }),
        ]
  ).filter(Boolean);
  const url = candidates[srcIdx] ?? null;
  const pct = mon.maxhp > 0 ? Math.round((mon.hp / mon.maxhp) * 100) : 0;
  const animCls = anim
    ? " anim-" +
      anim.kind +
      (anim.style && anim.kind === "lunge" ? " style-" + anim.style : "") +
      (anim.variant ? " variant-" + anim.variant : "")
    : "";

  const fxColor = anim?.moveType
    ? `var(--type-${anim.moveType}, #f97316)`
    : anim?.statusCode
      ? (STATUS_VFX_COLOR[anim.statusCode] ?? "#a855f7")
      : undefined;

  const wrapStyle: CSSProperties & Record<string, string> = {};
  if (anim?.durMs) wrapStyle["--anim-dur"] = `${anim.durMs}ms`;
  if (fxColor) wrapStyle["--fx-color"] = fxColor;

  const activeBoosts = Object.entries(boosts ?? {}).filter(([k, v]) => v !== 0 && STAT_BOOST_ZH[k]);
  const teraZh = mon.teraType ? (TYPE_ZH[mon.teraType] ?? mon.teraType) : "";

  return (
    // 竖排舞台单元：名字+血条在精灵头顶，血条宽与精灵对齐
    <div className={"mon-stage" + (targeted ? " is-targeted" : "")}>
      <div className="hp-panel">
        <div className="hp-head">
          <span className="hp-name">{zhNameOf(dex, nameId)}</span>
          {mon.terastallized && <span className="tera-badge">太晶·{teraZh}</span>}
          {mon.mega && <span className="mega-badge">超级进化</span>}
          {mon.max && <span className="max-badge">极巨</span>}
        </div>
        {/* 血条（含拖影）+ 异常状态图标 */}
        <div className="hp-row">
          <HpBarWithGhost ident={mon.ident} pct={pct} />
          {mon.status && (
            <span className={"status st-" + mon.status} title={STATUS_ZH[mon.status] ?? mon.status}>
              {STATUS_ICON[mon.status] ?? STATUS_ZH[mon.status]}
            </span>
          )}
        </div>
        <div className="hp-meta-row">
          <span className="hp-num">
            {mon.hp}/{mon.maxhp}
          </span>
          <span className={"hp-pct" + (pct <= 20 && pct > 0 ? " low" : "")}>{pct}%</span>
        </div>
        {/* 实时能力变化微章（无需悬停即可一眼看清攻防速升降） */}
        {activeBoosts.length > 0 && (
          <div className="stage-boosts">
            {activeBoosts.map(([k, v]) => (
              <span
                key={k}
                className={"sb-boost " + (v > 0 ? "up" : "down")}
                title={`${STAT_BOOST_ZH[k]} ${v > 0 ? "+" : ""}${v}`}
              >
                {STAT_SHORT_ZH[k] ?? k}
                {v > 0 ? `+${v}` : v}
              </span>
            ))}
          </div>
        )}
        {/* 该侧生效的侧壁/顺风图标（Showdown 风呼吸提示，带剩余回合） */}
        {(sideConds?.length ?? 0) > 0 && (
          <div className="side-cond-row">
            {sideConds!.map((sc) => {
              const dur = sideCondDurs?.[sc]?.duration;
              return (
                <span
                  key={sc}
                  className={"side-cond sc-" + sc}
                  title={condLabel(sc) + (dur ? `（剩余 ${dur} 回合）` : "")}
                >
                  {SIDE_COND_ICON[sc] ?? "🛡"}
                  {dur != null && dur > 0 ? <sub>{dur}</sub> : null}
                </span>
              );
            })}
          </div>
        )}
      </div>
      <div className="mon-sprite-wrap" style={wrapStyle}>
        {targeted && <div className="target-reticle" aria-hidden="true" />}
        {anim && (
          <div
            className={
              "anim-vfx vfx-" +
              anim.kind +
              (anim.style ? " vfx-style-" + anim.style : "") +
              (anim.variant ? " vfx-var-" + anim.variant : "")
            }
            aria-hidden="true"
          />
        )}
        {url ? (
          <img
            className={"mon-sprite" + (mon.fainted ? " fainted" : "") + animCls}
            data-side={side}
            src={url}
            alt={mon.details}
            onError={(e) => {
              if (srcIdx + 1 < candidates.length) setSrcIdx(srcIdx + 1);
              else (e.target as HTMLImageElement).style.visibility = "hidden";
            }}
          />
        ) : (
          <div className="mon-sprite placeholder" />
        )}
        {/* 伤害/回复/能力/状态/未命中飘字：垂直堆叠不重叠，保底驻留时长清晰可读 */}
        {(popups?.length ?? 0) > 0 && (
          <div className="popup-layer" aria-hidden="true">
            {popups!.map((p) => (
              <span
                key={p.key}
                className={"dmg-popup tone-" + p.tone}
                style={{ "--popup-dur": `${p.liveMs}ms` } as CSSProperties}
              >
                <span className="popup-main">{p.text}</span>
                {p.pctText && <span className="popup-pct">{p.pctText}</span>}
                {p.label && <em>{p.label}</em>}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
