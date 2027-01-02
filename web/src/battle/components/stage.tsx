/* 舞台组件（RM-12 自 BattleView.tsx 拆出 + Showdown 式先动画后落状态编排 + 跨舞台招式特效）：
 * BattleStagePane / StageAttackFx / CondChip / SideBoard / MonStage / HpBarWithGhost */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type {
  EngineFieldView,
  EngineMonView,
  SessionSnapshot,
  BattleSession,
  SideSlot,
} from "../../engine-adapter";
import type { MonState, SideState } from "../../engine-adapter/session";
import { dexFor, moveView, STATUS_ZH, TYPE_ZH } from "../../data";
import type { Dex } from "../../data/dex-types";
import { zhNameOf } from "./command-panel";
import { spriteUrl } from "../sprites";
import { normAnimIdent } from "../anim";
import type { AnimRuntime, AnimPopup } from "../anim";
import { useStagedBattlePlayback } from "../playback";
import type { FieldBanner, StageProjectile } from "../playback";
import {
  condLabel,
  STATUS_ICON,
  SIDE_COND_ICON,
  FIELD_ICON,
  HAZARD_IDS,
  LAYERED_SIDE_IDS,
  STAT_BOOST_ZH,
} from "../field";
import { buildMonInfo, HoverHost, MonHoverCard } from "../MonHover";
import { TurnLogView } from "../turnLog";
import { useApp } from "../store";
import { useWorkspace, type ArenaSkin } from "../../state/workspace";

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
  /** 日志行（默认使用实时渐进日志；回放传完整记录日志） */
  logLines?: string[] | undefined;
  /** 高亮并滚动定位的回合（回放进度） */
  highlightTurn?: number | null;
  /** 指令面板悬停目标时，在舞台对应站位显示瞄准高亮环 */
  highlightedTarget?: TargetHighlight | null;
  /** 演出忙闲变化通知（回放器自动播放等待本回合演完再推下一回合） */
  onPlayingChange?: ((playing: boolean) => void) | undefined;
  /** 可选舞台皮肤覆盖（默认跟随工作区 arenaSkin 设置） */
  arenaSkin?: ArenaSkin | undefined;
}): JSX.Element {
  const { snapshot, session, dex, animation, highlightedTarget, onPlayingChange } = props;
  const storeSkin = useWorkspace((s) => s.arenaSkin);
  const effSkin: ArenaSkin = props.arenaSkin ?? storeSkin;
  // 闪回：点击回合指示/天气 chip → 日志面板滚动至该回合块并高亮（2.5s 后熄灭）
  const [flashTurn, setFlashTurn] = useState<number | null>(null);
  useEffect(() => {
    if (flashTurn == null) return;
    const t = window.setTimeout(() => setFlashTurn(null), 2500);
    return () => window.clearTimeout(t);
  }, [flashTurn]);

  // 速度：设置为 ms/事件（基准 420），动画契约为倍率——420ms→1x，越大越慢
  const animSpeed = props.animationSpeed > 0 ? 420 / props.animationSpeed : 1;

  // 招式类别 & 属性缓存（位移风格分化 + 属性着色冲击光效 + 跨舞台弹道原型）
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

  // 引擎窥视（每次快照即时消费，不缓存）：悬浮框数据 + 场地剩余回合的引擎权威值
  const engine = useMemo(() => session.enginePeek(), [session, snapshot]);
  const engineMons = useMemo(() => {
    const m: Record<string, EngineMonView> = {};
    for (const side of ["p1", "p2"] as const)
      for (const p of engine?.mons[side] ?? []) m[p.ident] = p;
    return m;
  }, [engine]);

  // 分阶段演出状态机：先播动画，再落 HP/状态/能力微章/太晶/濒死/天气场地！
  const stepOpts = useMemo(() => ({ categoryOf, typeOf }), [categoryOf, typeOf]);
  const {
    visual,
    anims: animMap,
    popups: animPopups,
    projectile,
    fieldBanner,
    isPlaying,
    revealedCount,
    skipPlayback,
  } = useStagedBattlePlayback({
    session,
    snapshot,
    engine,
    enabled: animation,
    speed: animSpeed,
    stepOpts,
  });

  useEffect(() => {
    onPlayingChange?.(isPlaying);
  }, [isPlaying, onPlayingChange]);

  // 实时日志与演出进度同步：演出中只揭示到当前演出游标，演出结束/瞬间模式直出完整 logTail
  const liveLogLines = useMemo(() => {
    if (props.logLines) return props.logLines;
    if (!isPlaying) return snapshot.logTail;
    const sliced: string[] = [];
    const end = Math.min(revealedCount, snapshot.events.length);
    for (let i = 0; i < end; i++) {
      const raw = snapshot.events[i]!.raw;
      if (raw.startsWith("|") && !raw.startsWith("|request|")) sliced.push(raw);
    }
    return sliced.length > 400 ? sliced.slice(sliced.length - 400) : sliced;
  }, [props.logLines, isPlaying, revealedCount, snapshot.events, snapshot.logTail]);

  const conds = visual.field;
  const hasTrickRoom = conds.fieldMoves.includes("trickroom");
  const fieldCls =
    "stage-field" +
    ` skin-${effSkin}` +
    (conds.weather ? " w-" + conds.weather : "") +
    (conds.terrain ? " t-" + conds.terrain : "") +
    (hasTrickRoom ? " f-trickroom" : "");

  // 仅在演出空闲或条件已与视觉态一致时展示引擎剩余回合，避免剧透尚未演出的场地变化
  const showEngDur = !isPlaying;

  return (
    <>
      <div className={fieldCls}>
        {conds.weather && <div className={"fx fx-" + conds.weather} aria-hidden="true" />}
        {conds.terrain && (
          <div className={"fx fx-terrain fx-t-" + conds.terrain} aria-hidden="true" />
        )}
        {hasTrickRoom && <div className="fx fx-room-warp" aria-hidden="true" />}
        {projectile && (
          <StageAttackFx
            projectile={projectile}
            p1Slots={Math.max(1, visual.sides.p1.active.length)}
            p2Slots={Math.max(1, visual.sides.p2.active.length)}
          />
        )}
        {fieldBanner && <StageFieldBanner banner={fieldBanner} />}
        <SideBoard
          side="p2"
          sideState={visual.sides.p2}
          snapshot={snapshot}
          dex={dex}
          animated={animation}
          animMap={animMap}
          sideConds={conds.sideStatus.p2}
          sideLayers={conds.sideLayers.p2}
          visualBoosts={visual.boosts}
          engineMons={engineMons}
          isPlaying={isPlaying}
          popups={animPopups}
          engineField={showEngDur ? (engine?.field ?? null) : null}
          highlightedSlot={highlightedTarget?.side === "p2" ? highlightedTarget.slot : null}
        />
        <div className="field-strip">
          <div className="field-conds">
            <CondChip
              cls="cond-weather"
              id={conds.weather}
              icon={conds.weather ? FIELD_ICON[conds.weather] : undefined}
              turns={showEngDur && engine ? engine.field.weatherDuration : undefined}
              onClick={conds.weather ? () => setFlashTurn(visual.turn) : undefined}
            />
            <CondChip
              cls="cond-terrain"
              id={conds.terrain}
              icon={conds.terrain ? FIELD_ICON[conds.terrain] : undefined}
              turns={showEngDur && engine ? engine.field.terrainDuration : undefined}
            />
            {conds.fieldMoves.map((f) => (
              <CondChip
                key={f}
                cls="cond-room"
                id={f}
                icon={FIELD_ICON[f]}
                turns={showEngDur && engine ? engine.field.pseudoWeather[f]?.duration : undefined}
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
                turns={
                  showEngDur && engine ? engine.field.sideConditions.p1[s]?.duration : undefined
                }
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
                turns={
                  showEngDur && engine ? engine.field.sideConditions.p2[s]?.duration : undefined
                }
              />
            ))}
          </div>
          <div className="field-mid">
            <button
              className="turn-indicator"
              title="点击在日志中定位当前回合"
              onClick={() => setFlashTurn(visual.turn)}
            >
              第 {visual.turn} 回合
            </button>
            {isPlaying && (
              <button
                type="button"
                className="skip-anim-btn"
                title="跳过当前回合剩余动画，立即同步终态"
                onClick={skipPlayback}
              >
                演出中 · 跳过 ⏭
              </button>
            )}
            <span className="ticker">{visual.lastLine}</span>
          </div>
        </div>
        <SideBoard
          side="p1"
          sideState={visual.sides.p1}
          snapshot={snapshot}
          dex={dex}
          animated={animation}
          animMap={animMap}
          sideConds={conds.sideStatus.p1}
          sideLayers={conds.sideLayers.p1}
          visualBoosts={visual.boosts}
          engineMons={engineMons}
          isPlaying={isPlaying}
          popups={animPopups}
          engineField={showEngDur ? (engine?.field ?? null) : null}
          highlightedSlot={highlightedTarget?.side === "p1" ? highlightedTarget.slot : null}
          back
        />
        {visual.finished && (
          <div className="victory-banner" role="status">
            <div className="victory-card">
              <div className="victory-trophy">{visual.winner ? "🏆" : "🤝"}</div>
              <div className="victory-title">
                {visual.winner ? `${visual.winner} 获胜！` : "平局"}
              </div>
              <div className="victory-sub">共 {visual.turn} 回合 · 对局记录已自动保存</div>
            </div>
          </div>
        )}
      </div>
      {/* 信息流日志（FR-09）—— 中列下半（唯一内部滚动区）：Showdown 式回合分组 */}
      <div className="battle-log">
        <TurnLogView
          lines={liveLogLines}
          highlightTurn={flashTurn ?? props.highlightTurn ?? null}
        />
      </div>
    </>
  );
}

/** 根据站位槽数计算 SVG 舞台坐标（400×220 逻辑坐标系，与 .sb-p2 上右 / .sb-p1 下左对齐） */
function slotPoint(side: SideSlot, slot: number, count: number): [number, number] {
  if (side === "p2") {
    if (count <= 1) return [295, 58];
    return slot === 0 ? [242, 58] : [338, 58];
  }
  if (count <= 1) return [105, 166];
  return slot === 0 ? [62, 166] : [158, 166];
}

/** 跨舞台招式特效层（自研 SVG/CSS：光束 / 能量球 / 斩击 / 重击 / 群攻波动 / 变化光环） */
function StageAttackFx(props: {
  projectile: StageProjectile;
  p1Slots: number;
  p2Slots: number;
}): JSX.Element {
  const { projectile, p1Slots, p2Slots } = props;
  const fromCount = projectile.fromSide === "p1" ? p1Slots : p2Slots;
  const toCount = projectile.toSide === "p1" ? p1Slots : p2Slots;
  const [x1, y1] = slotPoint(projectile.fromSide, projectile.fromSlot, fromCount);
  const [x2, y2] = slotPoint(projectile.toSide, projectile.toSlot, toCount);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(24, Math.hypot(dx, dy));
  const fxColor = projectile.moveType ? `var(--type-${projectile.moveType}, #f97316)` : "#60a5fa";
  const style: CSSProperties & Record<string, string> = {
    "--fx-dur": `${projectile.durMs}ms`,
    "--fx-color": fxColor,
    "--fx-len": `${Math.round(len)}`,
    "--fx-x1": `${(x1 / 400) * 100}%`,
    "--fx-y1": `${(y1 / 220) * 100}%`,
    "--fx-x2": `${(x2 / 400) * 100}%`,
    "--fx-y2": `${(y2 / 220) * 100}%`,
  };

  return (
    <div
      key={projectile.key}
      className={"stage-fx-overlay fx-arch-" + projectile.moveFx}
      style={style}
      aria-hidden="true"
    >
      <svg className="stage-fx-svg" viewBox="0 0 400 220" preserveAspectRatio="none">
        {projectile.moveFx === "beam" && (
          <g className="sfx-beam-group">
            <line className="sfx-beam-glow" x1={x1} y1={y1} x2={x2} y2={y2} />
            <line className="sfx-beam-core" x1={x1} y1={y1} x2={x2} y2={y2} />
            <circle className="sfx-impact-ring" cx={x2} cy={y2} r="22" />
          </g>
        )}
        {projectile.moveFx === "orb" && (
          <g className="sfx-orb-group">
            <line className="sfx-orb-trail" x1={x1} y1={y1} x2={x2} y2={y2} />
            <circle className="sfx-impact-ring" cx={x2} cy={y2} r="20" />
          </g>
        )}
        {projectile.moveFx === "slash" && (
          <g className="sfx-slash-group" transform={`translate(${x2} ${y2})`}>
            <path className="sfx-slash-a" d="M -28 -24 Q 0 -4 28 24" />
            <path className="sfx-slash-b" d="M 26 -24 Q -2 -4 -26 24" />
            <circle className="sfx-impact-ring" cx="0" cy="0" r="24" />
          </g>
        )}
        {projectile.moveFx === "impact" && (
          <g className="sfx-impact-group">
            <line className="sfx-dash-streak" x1={x1} y1={y1} x2={x2} y2={y2} />
            <g transform={`translate(${x2} ${y2})`}>
              <polygon
                className="sfx-starburst"
                points="0,-24 6,-7 24,-6 10,5 16,22 0,12 -16,22 -10,5 -24,-6 -6,-7"
              />
            </g>
          </g>
        )}
        {projectile.moveFx === "wave" && (
          <g className="sfx-wave-group">
            <ellipse
              className="sfx-wave-ring sfx-wave-1"
              cx={projectile.toSide === "p2" ? 280 : 120}
              cy={projectile.toSide === "p2" ? 64 : 162}
              rx="105"
              ry="34"
            />
            <ellipse
              className="sfx-wave-ring sfx-wave-2"
              cx={projectile.toSide === "p2" ? 280 : 120}
              cy={projectile.toSide === "p2" ? 64 : 162}
              rx="135"
              ry="46"
            />
          </g>
        )}
        {projectile.moveFx === "aura" && (
          <g className="sfx-aura-group">
            <circle className="sfx-aura-ring sfx-aura-1" cx={x1} cy={y1} r="26" />
            <circle className="sfx-aura-ring sfx-aura-2" cx={x1} cy={y1} r="40" />
          </g>
        )}
      </svg>
      {projectile.moveFx === "orb" && <span className="sfx-orb-ball" />}
    </div>
  );
}

/** 场地/天气/障碍展开横幅（先出动画提示，结束后再标上场地覆盖与 chip） */
function StageFieldBanner(props: { banner: FieldBanner }): JSX.Element {
  const { banner } = props;
  return (
    <div
      key={banner.key}
      className={"stage-field-banner sfb-" + banner.tone}
      style={{ "--fb-dur": `${banner.durMs}ms` } as CSSProperties}
      aria-hidden="true"
    >
      <span className="sfb-icon">{banner.icon}</span>
      <span className="sfb-text">{banner.text}</span>
    </div>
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
      className={"cond badge-pop " + cls + (low ? " low" : "") + (onClick ? " clickable" : "")}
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
  sideState: SideState;
  snapshot: NonNullable<ReturnType<typeof useApp.getState>["snapshot"]>;
  dex: ReturnType<typeof dexFor>;
  animated: boolean;
  animMap: Record<string, AnimRuntime>;
  /** 活跃飘字（伤害/回复/能力/状态/未命中；按 ident 归一匹配本侧宝可梦） */
  popups: AnimPopup[];
  /** 该侧生效的侧壁与场地钉 */
  sideConds: string[];
  sideLayers: Record<string, number>;
  /** 分阶段视觉能力变化（先动画、后更新） */
  visualBoosts: Record<string, Record<string, number>>;
  /** 引擎窥视（悬浮框属性/PP 补充） */
  engineMons: Record<string, EngineMonView>;
  isPlaying: boolean;
  engineField: EngineFieldView | null;
  highlightedSlot?: number | null;
  back?: boolean;
}): JSX.Element {
  const {
    side,
    sideState: state,
    snapshot,
    dex,
    animated,
    back,
    animMap,
    sideConds,
    sideLayers,
    visualBoosts,
    engineMons,
    isPlaying,
    popups,
    engineField,
    highlightedSlot,
  } = props;
  const payloadOf = (ident: string) =>
    (snapshot.requests[side]?.side?.pokemon ?? []).find(
      (p) => normAnimIdent(p.ident) === normAnimIdent(ident),
    );
  const hoverEngineMon = (m: MonState): EngineMonView | undefined => {
    const raw = engineMons[m.ident];
    if (!raw) return undefined;
    if (!isPlaying) return raw;
    // 演出中悬浮框也遵守视觉态，不剧透尚未演出的 HP/状态/能力阶段
    return {
      ...raw,
      hp: m.hp,
      maxhp: m.maxhp,
      fainted: m.fainted,
      status: m.status ?? "",
      boosts: visualBoosts[normAnimIdent(m.ident)] ?? {},
    };
  };
  const actives = state.active
    .map((ident, slotIdx) => ({
      mon: state.bench.find((m) => normAnimIdent(m.ident) === normAnimIdent(ident)),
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
                className={"hazard-pill badge-pop hz-" + h}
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
                    engineMon: hoverEngineMon(m),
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
                boosts={visualBoosts[normAnimIdent(m.ident)]}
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
                  engineMon: hoverEngineMon(m),
                })}
              />
            }
          >
            <span
              className={
                "bench-ball" +
                (m.fainted ? " fainted" : m.status ? " has-status" : "") +
                (state.active.some((a) => normAnimIdent(a) === normAnimIdent(m.ident))
                  ? " on-field"
                  : "")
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
      const t = window.setTimeout(() => setGhostPct(pct), 280);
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

/** 异常状态与能力变化专属粒子层（播完动画后才会在血条上标出状态/能力微章） */
function MonAnimParticles(props: { anim: AnimRuntime }): JSX.Element | null {
  const { anim } = props;
  if (anim.kind === "status") {
    const code = anim.statusCode ?? "";
    if (code === "brn") {
      return (
        <div className="vfx-particles vfx-st-brn" aria-hidden="true">
          <span className="vp-ember e1" />
          <span className="vp-ember e2" />
          <span className="vp-ember e3" />
          <span className="vp-ember e4" />
        </div>
      );
    }
    if (code === "par") {
      return (
        <svg className="vfx-particles vfx-st-par" viewBox="0 0 100 100" aria-hidden="true">
          <polyline className="vp-bolt b1" points="22,12 10,44 26,48 16,84" />
          <polyline className="vp-bolt b2" points="78,16 90,46 74,52 84,86" />
        </svg>
      );
    }
    if (code === "psn" || code === "tox") {
      return (
        <div className="vfx-particles vfx-st-psn" aria-hidden="true">
          <span className="vp-bubble b1" />
          <span className="vp-bubble b2" />
          <span className="vp-bubble b3" />
          <span className="vp-bubble b4" />
        </div>
      );
    }
    if (code === "slp") {
      return (
        <div className="vfx-particles vfx-st-slp" aria-hidden="true">
          <span className="vp-zzz z1">Z</span>
          <span className="vp-zzz z2">z</span>
          <span className="vp-zzz z3">z</span>
        </div>
      );
    }
    if (code === "frz") {
      return (
        <div className="vfx-particles vfx-st-frz" aria-hidden="true">
          <span className="vp-ice i1" />
          <span className="vp-ice i2" />
        </div>
      );
    }
  }
  if (anim.kind === "boost" || anim.kind === "unboost") {
    const up = anim.kind === "boost";
    return (
      <div className={"vfx-particles " + (up ? "vfx-chev-up" : "vfx-chev-down")} aria-hidden="true">
        <span className="vp-chev c1">{up ? "▲" : "▼"}</span>
        <span className="vp-chev c2">{up ? "▲" : "▼"}</span>
        <span className="vp-chev c3">{up ? "▲" : "▼"}</span>
      </div>
    );
  }
  return null;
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
          {mon.terastallized && <span className="tera-badge badge-pop">太晶·{teraZh}</span>}
          {mon.mega && <span className="mega-badge badge-pop">超级进化</span>}
          {mon.max && <span className="max-badge badge-pop">极巨</span>}
        </div>
        {/* 血条（含拖影）+ 异常状态图标（在 status 动画完成后才标上并弹入） */}
        <div className="hp-row">
          <HpBarWithGhost ident={mon.ident} pct={pct} />
          {mon.status && (
            <span
              key={mon.status}
              className={"status badge-pop st-" + mon.status}
              title={STATUS_ZH[mon.status] ?? mon.status}
            >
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
        {/* 实时能力变化微章（在 boost/unboost 动画完成后才标上并弹入） */}
        {activeBoosts.length > 0 && (
          <div className="stage-boosts">
            {activeBoosts.map(([k, v]) => (
              <span
                key={`${k}-${v}`}
                className={"sb-boost badge-pop " + (v > 0 ? "up" : "down")}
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
                  className={"side-cond badge-pop sc-" + sc}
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
        {anim && <MonAnimParticles anim={anim} />}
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
        {/* 伤害/回复/能力/状态/特性/未命中飘字：垂直堆叠不重叠，保底驻留时长清晰可读 */}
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
