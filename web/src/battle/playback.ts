/**
 * 分阶段演出状态机（Animation-First / State-After）：
 * 参考 Pokémon Showdown 客户端「协议逐条消费 → 先播演出、再落状态」的编排思路（纯自研实现）：
 *
 * - 舞台渲染消费 VisualBattleState（与引擎终态快照解耦）：
 *   1. |move|：先播招式起手 + 跨舞台弹道/光束/波动/斩击特效，目标血量与状态保持受击前；
 *   2. |-damage| / |-heal|：先触发受击闪红/冲击环与飘字，在命中瞬间（~28% 时点）扣/回血驱动血条与拖影；
 *   3. |-status| / |-curestatus| / |-boost| / |-unboost| / |-terastallize| / |-mega| / |-max| / |faint| / 场地展开：
 *      先播完专属动画（灼伤火焰/麻痹电弧/中毒气泡/睡眠 Zzz/冰冻结晶/能力升降流光/太晶爆发/濒死下沉/场地横幅），
 *      动画完成后再将状态图标、能力微章、太晶徽章、濒死灰化、天气/场地/钉子落到舞台上；
 *   4. |switch|：若槽位原本有存活宝可梦先播收回（switch-out），再替换槽位精灵并播入场（switch-in）；
 *   5. 队列播完、切「瞬间」或点击「跳过演出」时立即与权威 snapshot + enginePeek 对齐，零脱节。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BattleEvent,
  BattleSession,
  EngineFieldView,
  EngineMonView,
  SessionSnapshot,
  SideSlot,
} from "../engine-adapter";
import type { MonState, SideState } from "../engine-adapter/session";
import { STATUS_ZH, zhLine } from "../data";
import {
  ANIM_BASE_MS,
  MOVE_TO_HIT_GAP_MS,
  POPUP_MS,
  STEP_GAP_MS,
  classifyMoveFx,
  normAnimIdent,
  parseHpSeg,
} from "./anim";
import type {
  AnimKind,
  AnimPopup,
  AnimRuntime,
  AnimStep,
  AnimStyle,
  MoveFxKind,
  StepOpts,
} from "./anim";
import {
  FIELD_ICON,
  HAZARD_IDS,
  SIDE_COND_ICON,
  STAT_BOOST_ZH,
  STATUS_ICON,
  condLabel,
  fieldConditions,
} from "./field";
import type { FieldConditions } from "./field";
import { lastLogText } from "./turnLog";

export interface VisualBattleState {
  sides: Record<SideSlot, SideState>;
  /** 归一 ident ("p1: Garchomp") → 实时能力变化阶段 */
  boosts: Record<string, Record<string, number>>;
  field: FieldConditions;
  turn: number;
  finished: boolean;
  winner?: string | undefined;
  /** 当前演出/已揭示到的最近一条战报文本（舞台 ticker 用） */
  lastLine: string;
}

export interface StageProjectile {
  key: number;
  fromSide: SideSlot;
  fromSlot: number;
  toSide: SideSlot;
  toSlot: number;
  moveFx: MoveFxKind;
  moveType?: string | undefined;
  durMs: number;
  isSpread?: boolean | undefined;
}

export type FieldBannerTone = "weather" | "terrain" | "room" | "side-p1" | "side-p2" | "hazard";

export interface FieldBanner {
  key: number;
  icon: string;
  text: string;
  tone: FieldBannerTone;
  durMs: number;
}

export interface PlaybackItem {
  /** 动画开始前提交的事件（如换人槽位替换、前置效果标记） */
  commitBefore: BattleEvent[];
  /** 动画命中节点提交的事件（如 -damage/-heal 在命中瞬间驱动血条下降/回升） */
  commitAtImpact: BattleEvent[];
  /** 动画完成后提交的事件（状态图标/能力微章/太晶/濒死/场地展开——先动画、后标状态） */
  commitAfter: BattleEvent[];
  /** 覆盖到的全局事件索引上限（用于渐进揭示实时日志） */
  revealUpTo: number;
  /** 本步骤启动时展示的舞台战报条文案 */
  tickerText?: string | undefined;
  /** 宝可梦级动画与飘字 */
  step?: AnimStep | undefined;
  /** 跨舞台招式特效（光束/能量球/斩击/重击/波动/光环） */
  projectile?: Omit<StageProjectile, "key"> | undefined;
  /** 场地级展开提示横幅（天气/地形/空间/壁/钉子） */
  fieldBanner?: Omit<FieldBanner, "key"> | undefined;
  /** 主动画持续时长（ms） */
  durMs: number;
  /** 步骤结束后到下一步之前的呼吸间隔（ms） */
  gapMs: number;
}

export interface PlaybackTracker {
  hp: Map<string, { cur: number; max: number }>;
  active: Record<SideSlot, string[]>;
  fainted: Set<string>;
}

export interface PlaybackBuildOpts extends StepOpts {
  /** 本批 fresh 事件在全局 snapshot.events 中的起始偏移 */
  baseIndex?: number | undefined;
  /** 跨批次延续的 HP/在场/濒死追踪器（确保多回合与分块推送差量连续） */
  tracker?: PlaybackTracker | undefined;
}

const TERRAINS = ["electricterrain", "grassyterrain", "mistyterrain", "psychicterrain"];
const RECOIL_RE =
  /\[from\]\s*(?:Recoil|item:\s*Life Orb|Mind Blown|Steel Beam|Chloroblast|High Jump Kick|Jump Kick)/i;
const DRAIN_RE = /\[from\]\s*drain/i;
const VALID_STATUSES = new Set(["brn", "par", "slp", "psn", "tox", "frz"]);

function idOf(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function moveNameOf(seg: string | undefined): string | undefined {
  if (!seg) return undefined;
  return idOf(seg.replace(/^move:\s*/i, ""));
}

function clampBoost(n: number): number {
  return Math.max(-6, Math.min(6, Math.trunc(n)));
}

export function sideOfIdent(ident: string | undefined): SideSlot | undefined {
  if (!ident) return undefined;
  if (ident.startsWith("p1")) return "p1";
  if (ident.startsWith("p2")) return "p2";
  return undefined;
}

export function slotIndexOfIdent(ident: string | undefined): number {
  if (!ident) return 0;
  const m = /^p[12]([ab]):/.exec(ident);
  return m?.[1] === "b" ? 1 : 0;
}

function parseStatusSeg(seg: string | undefined): string | undefined {
  if (!seg) return undefined;
  for (const token of seg.trim().split(/\s+/)) {
    if (VALID_STATUSES.has(token)) return token;
  }
  return undefined;
}

function cloneMon(m: MonState): MonState {
  return { ...m };
}

function cloneSide(s: SideState): SideState {
  return {
    name: s.name,
    active: [...s.active],
    bench: s.bench.map(cloneMon),
  };
}

function cloneField(f: FieldConditions): FieldConditions {
  return {
    weather: f.weather,
    terrain: f.terrain,
    fieldMoves: [...f.fieldMoves],
    sideStatus: { p1: [...f.sideStatus.p1], p2: [...f.sideStatus.p2] },
    sideLayers: { p1: { ...f.sideLayers.p1 }, p2: { ...f.sideLayers.p2 } },
  };
}

function cloneBoosts(
  b: Record<string, Record<string, number>>,
): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const [k, v] of Object.entries(b)) out[k] = { ...v };
  return out;
}

export function cloneVisualState(s: VisualBattleState): VisualBattleState {
  return {
    sides: { p1: cloneSide(s.sides.p1), p2: cloneSide(s.sides.p2) },
    boosts: cloneBoosts(s.boosts),
    field: cloneField(s.field),
    turn: s.turn,
    finished: s.finished,
    winner: s.winner,
    lastLine: s.lastLine,
  };
}

/** 从权威快照 + 引擎窥视构建视觉终态（用于首帧挂载、回放重建、跳过演出与播完对齐） */
export function createVisualStateFromSnapshot(
  snapshot: SessionSnapshot,
  engine: { mons: { p1: EngineMonView[]; p2: EngineMonView[] }; field: EngineFieldView } | null,
): VisualBattleState {
  const boosts: Record<string, Record<string, number>> = {};
  if (engine) {
    for (const side of ["p1", "p2"] as const) {
      for (const m of engine.mons[side]) {
        const nz: Record<string, number> = {};
        let any = false;
        for (const [k, v] of Object.entries(m.boosts ?? {})) {
          if (v !== 0) {
            nz[k] = v;
            any = true;
          }
        }
        if (any) boosts[normAnimIdent(m.ident)] = nz;
      }
    }
  }
  return {
    sides: {
      p1: cloneSide(snapshot.sides.p1),
      p2: cloneSide(snapshot.sides.p2),
    },
    boosts,
    field: fieldConditions(snapshot.events),
    turn: snapshot.turn,
    finished: snapshot.phase === "finished",
    winner: snapshot.winner,
    lastLine: lastLogText(snapshot.logTail),
  };
}

export function createTrackerFromVisual(visual: VisualBattleState): PlaybackTracker {
  const hp = new Map<string, { cur: number; max: number }>();
  const fainted = new Set<string>();
  for (const side of ["p1", "p2"] as const) {
    for (const m of visual.sides[side].bench) {
      const key = normAnimIdent(m.ident);
      hp.set(key, { cur: m.hp, max: m.maxhp });
      if (m.fainted) fainted.add(key);
    }
  }
  return {
    hp,
    active: {
      p1: visual.sides.p1.active.map(normAnimIdent),
      p2: visual.sides.p2.active.map(normAnimIdent),
    },
    fainted,
  };
}

function findOrCreateMon(
  sideState: SideState,
  normKey: string,
  details?: string,
  refSnapshot?: SessionSnapshot | null,
  side?: SideSlot,
): MonState {
  const existing = sideState.bench.find((m) => normAnimIdent(m.ident) === normKey);
  if (existing) {
    if (details) existing.details = details;
    return existing;
  }
  const ref =
    side && refSnapshot
      ? refSnapshot.sides[side].bench.find((m) => normAnimIdent(m.ident) === normKey)
      : undefined;
  const created: MonState = ref
    ? { ...ref, details: details || ref.details }
    : {
        ident: normKey,
        details: details || normKey.replace(/^p[12]:\s*/, ""),
        hp: 100,
        maxhp: 100,
        fainted: false,
      };
  sideState.bench.push(created);
  return created;
}

function applyHpSegToMon(mon: MonState, seg: string | undefined): void {
  if (!seg) return;
  const trimmed = seg.trim();
  if (trimmed === "0" || trimmed.startsWith("0 ") || trimmed.includes("fnt")) {
    mon.hp = 0;
    return;
  }
  const [cur, max] = parseHpSeg(seg);
  if (!Number.isFinite(cur)) return;
  if (max === 100 && mon.maxhp > 0 && mon.maxhp !== 100) {
    mon.hp = Math.max(0, Math.min(mon.maxhp, Math.round((cur / 100) * mon.maxhp)));
  } else {
    if (max != null && max > 0) mon.maxhp = max;
    mon.hp = Math.max(0, Math.min(mon.maxhp || cur, cur));
  }
}

function applyFieldEvent(field: FieldConditions, ev: BattleEvent): void {
  if (ev.kind === "weather") {
    field.weather = ev.value && idOf(ev.value) !== "none" ? idOf(ev.value) : undefined;
    return;
  }
  if (ev.kind === "fieldstart") {
    const name = moveNameOf(ev.value);
    if (!name) return;
    if (TERRAINS.includes(name)) field.terrain = name;
    else if (!field.fieldMoves.includes(name)) field.fieldMoves.push(name);
    return;
  }
  const raw = ev.raw;
  if (raw.startsWith("|-fieldend|")) {
    const name = moveNameOf(raw.split("|")[2]);
    if (name === field.terrain) field.terrain = undefined;
    field.fieldMoves = field.fieldMoves.filter((x) => x !== name);
    return;
  }
  if (raw.startsWith("|-sidestart|")) {
    const segs = raw.split("|");
    const side = segs[2]?.startsWith("p1") ? "p1" : segs[2]?.startsWith("p2") ? "p2" : undefined;
    const name = moveNameOf(segs[3]);
    if (side && name) {
      if (!field.sideStatus[side].includes(name)) field.sideStatus[side].push(name);
      field.sideLayers[side][name] = (field.sideLayers[side][name] ?? 0) + 1;
    }
    return;
  }
  if (raw.startsWith("|-sideend|")) {
    const segs = raw.split("|");
    const side = segs[2]?.startsWith("p1") ? "p1" : segs[2]?.startsWith("p2") ? "p2" : undefined;
    const name = moveNameOf(segs[3]);
    if (side && name) {
      field.sideStatus[side] = field.sideStatus[side].filter((x) => x !== name);
      delete field.sideLayers[side][name];
    }
  }
}

/**
 * 纯函数：把单条协议事件落到 VisualBattleState 上。
 * 注意：-damage 不读取状态码、且 HP 归零时不提前置 fainted=true（留给 |faint| 动画后再标记）。
 */
export function applyEventToVisualState(
  prev: VisualBattleState,
  ev: BattleEvent,
  refSnapshot?: SessionSnapshot | null,
): VisualBattleState {
  const next = cloneVisualState(prev);
  const rendered = lastLogText([ev.raw]);
  if (rendered) next.lastLine = rendered;

  const findMon = (ident: string | undefined): MonState | undefined => {
    if (!ident) return undefined;
    const side = sideOfIdent(ident);
    const key = normAnimIdent(ident);
    if (side) return next.sides[side].bench.find((m) => normAnimIdent(m.ident) === key);
    for (const s of ["p1", "p2"] as const) {
      const m = next.sides[s].bench.find((x) => normAnimIdent(x.ident) === key);
      if (m) return m;
    }
    return undefined;
  };

  switch (ev.kind) {
    case "turn": {
      next.turn = Number(ev.value) || next.turn + 1;
      break;
    }
    case "switch": {
      const side = sideOfIdent(ev.from);
      if (!side || !ev.from) break;
      const slotIdx = slotIndexOfIdent(ev.from);
      const key = normAnimIdent(ev.from);
      const sideSt = next.sides[side];
      const prevActive = sideSt.active[slotIdx];
      const isReplace = ev.parts[1] === "replace";
      if (prevActive && normAnimIdent(prevActive) !== key && !isReplace) {
        delete next.boosts[normAnimIdent(prevActive)];
      }
      const mon = findOrCreateMon(sideSt, key, ev.parts[3], refSnapshot, side);
      applyHpSegToMon(mon, ev.parts[4]);
      if (ev.parts[4]) {
        mon.status = parseStatusSeg(ev.parts[4]);
      }
      mon.fainted = mon.hp <= 0;
      while (sideSt.active.length <= slotIdx) sideSt.active.push("");
      sideSt.active[slotIdx] = mon.ident;
      break;
    }
    case "damage":
    case "heal": {
      const mon = findMon(ev.from);
      if (mon) {
        applyHpSegToMon(mon, ev.parts[3]);
        if (ev.kind === "heal" && mon.hp > 0) mon.fainted = false;
      }
      break;
    }
    case "faint": {
      const mon = findMon(ev.from);
      if (mon) {
        mon.hp = 0;
        mon.fainted = true;
        delete next.boosts[normAnimIdent(mon.ident)];
      }
      break;
    }
    case "status": {
      const mon = findMon(ev.from);
      if (mon) {
        const code = (ev.value ?? "").trim();
        if (code) mon.status = code;
      }
      break;
    }
    case "curestatus": {
      const mon = findMon(ev.from);
      if (mon) {
        if (!ev.value || mon.status === ev.value) mon.status = undefined;
      }
      break;
    }
    case "boost":
    case "unboost": {
      if (!ev.from) break;
      const key = normAnimIdent(ev.from);
      const stat = ev.parts[3] ?? "";
      const stages = Number(ev.parts[4]) || 1;
      if (!stat) break;
      const bag = { ...(next.boosts[key] ?? {}) };
      const val = clampBoost((bag[stat] ?? 0) + (ev.kind === "boost" ? stages : -stages));
      if (val === 0) delete bag[stat];
      else bag[stat] = val;
      if (Object.keys(bag).length > 0) next.boosts[key] = bag;
      else delete next.boosts[key];
      break;
    }
    case "tera": {
      const mon = findMon(ev.from);
      if (mon) {
        mon.terastallized = true;
        if (ev.value) mon.teraType = ev.value;
      }
      break;
    }
    case "mega": {
      const mon = findMon(ev.from);
      if (mon) mon.mega = true;
      break;
    }
    case "max": {
      const mon = findMon(ev.from);
      if (mon) mon.max = true;
      break;
    }
    case "zmove": {
      const mon = findMon(ev.from);
      if (mon) mon.zmove = true;
      break;
    }
    case "weather":
    case "fieldstart": {
      applyFieldEvent(next.field, ev);
      break;
    }
    case "win":
    case "tie": {
      next.finished = true;
      next.winner = ev.kind === "win" ? ev.value : "平局";
      break;
    }
    case "raw": {
      const tag = ev.parts[1] ?? "";
      if (tag === "-fieldend" || tag === "-sidestart" || tag === "-sideend") {
        applyFieldEvent(next.field, ev);
      } else if (tag === "-setboost") {
        const key = ev.parts[2] ? normAnimIdent(ev.parts[2]) : "";
        const stat = ev.parts[3] ?? "";
        const val = clampBoost(Number(ev.parts[4]) || 0);
        if (key && stat) {
          const bag = { ...(next.boosts[key] ?? {}) };
          if (val === 0) delete bag[stat];
          else bag[stat] = val;
          if (Object.keys(bag).length > 0) next.boosts[key] = bag;
          else delete next.boosts[key];
        }
      } else if (tag === "-clearboost") {
        if (ev.parts[2]) delete next.boosts[normAnimIdent(ev.parts[2])];
      } else if (tag === "-clearallboost") {
        next.boosts = {};
      } else if (tag === "-clearnegativeboost") {
        const key = ev.parts[2] ? normAnimIdent(ev.parts[2]) : "";
        if (key && next.boosts[key]) {
          const bag: Record<string, number> = {};
          for (const [k, v] of Object.entries(next.boosts[key]!)) if (v > 0) bag[k] = v;
          if (Object.keys(bag).length > 0) next.boosts[key] = bag;
          else delete next.boosts[key];
        }
      } else if (tag === "-copyboost") {
        const dst = ev.parts[2] ? normAnimIdent(ev.parts[2]) : "";
        const src = ev.parts[3] ? normAnimIdent(ev.parts[3]) : "";
        if (dst && src) {
          if (next.boosts[src]) next.boosts[dst] = { ...next.boosts[src]! };
          else delete next.boosts[dst];
        }
      } else if (tag === "-swapboost") {
        const a = ev.parts[2] ? normAnimIdent(ev.parts[2]) : "";
        const b = ev.parts[3] ? normAnimIdent(ev.parts[3]) : "";
        if (a && b) {
          const stats = ev.parts[4]
            ? ev.parts[4]
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean)
            : ["atk", "def", "spa", "spd", "spe", "accuracy", "evasion"];
          const bagA = { ...(next.boosts[a] ?? {}) };
          const bagB = { ...(next.boosts[b] ?? {}) };
          for (const st of stats) {
            const va = bagA[st] ?? 0;
            const vb = bagB[st] ?? 0;
            if (vb === 0) delete bagA[st];
            else bagA[st] = vb;
            if (va === 0) delete bagB[st];
            else bagB[st] = va;
          }
          if (Object.keys(bagA).length > 0) next.boosts[a] = bagA;
          else delete next.boosts[a];
          if (Object.keys(bagB).length > 0) next.boosts[b] = bagB;
          else delete next.boosts[b];
        }
      } else if (tag === "-invertboost") {
        const key = ev.parts[2] ? normAnimIdent(ev.parts[2]) : "";
        if (key && next.boosts[key]) {
          const bag: Record<string, number> = {};
          for (const [k, v] of Object.entries(next.boosts[key]!)) bag[k] = -v;
          next.boosts[key] = bag;
        }
      } else if (tag === "-sethp") {
        const mon = findMon(ev.parts[2]);
        if (mon) applyHpSegToMon(mon, ev.parts[3]);
      } else if (tag === "-cureteam") {
        const side = sideOfIdent(ev.parts[2]);
        if (side) {
          for (const m of next.sides[side].bench) m.status = undefined;
        }
      } else if (tag === "swap") {
        const side = sideOfIdent(ev.parts[2]);
        if (side && next.sides[side].active.length >= 2) {
          const a = next.sides[side].active;
          const tmp = a[0]!;
          a[0] = a[1]!;
          a[1] = tmp;
        }
      } else if (tag === "detailschange" || tag === "-formechange") {
        const mon = findMon(ev.parts[2]);
        if (mon && ev.parts[3]) mon.details = ev.parts[3];
      } else if (tag === "-start" && (ev.parts[3] === "Dynamax" || ev.parts[3] === "Gmax")) {
        const mon = findMon(ev.parts[2]);
        if (mon) mon.max = true;
      } else if (tag === "-end" && (ev.parts[3] === "Dynamax" || ev.parts[3] === "Gmax")) {
        const mon = findMon(ev.parts[2]);
        if (mon) mon.max = false;
      }
      break;
    }
    default:
      break;
  }
  return next;
}

function makeFieldBanner(ev: BattleEvent, durMs: number): Omit<FieldBanner, "key"> | undefined {
  if (ev.kind === "weather") {
    if (ev.parts.includes("[upkeep]")) return undefined;
    const rawW = ev.value ?? "";
    const id = idOf(rawW);
    if (!id || id === "none") {
      return { icon: "🌤️", text: "天气恢复了平静", tone: "weather", durMs };
    }
    return {
      icon: FIELD_ICON[id] ?? "🌤️",
      text: `天气变为${condLabel(id)}！`,
      tone: "weather",
      durMs,
    };
  }
  if (ev.kind === "fieldstart") {
    const id = moveNameOf(ev.value);
    if (!id) return undefined;
    const isTerrain = TERRAINS.includes(id);
    return {
      icon: FIELD_ICON[id] ?? "✨",
      text: isTerrain ? `展开${condLabel(id)}！` : `${condLabel(id)}启动！`,
      tone: isTerrain ? "terrain" : "room",
      durMs,
    };
  }
  if (ev.kind === "raw" && ev.parts[1] === "-sidestart") {
    const side = sideOfIdent(ev.parts[2]);
    const id = moveNameOf(ev.parts[3]);
    if (!side || !id) return undefined;
    const isHazard = HAZARD_IDS.has(id);
    const sideLabel = side === "p1" ? "我方场地" : "对方场地";
    return {
      icon: SIDE_COND_ICON[id] ?? (isHazard ? "🪨" : "🛡"),
      text: isHazard
        ? `${sideLabel}布置了${condLabel(id)}！`
        : `${sideLabel}展开了${condLabel(id)}！`,
      tone: isHazard ? "hazard" : side === "p1" ? "side-p1" : "side-p2",
      durMs,
    };
  }
  return undefined;
}

/**
 * 将一段新增事件流编译为「先动画、后落状态」的串行演出计划（纯函数，可完整单测）。
 */
export function buildPlaybackQueue(
  events: BattleEvent[],
  speed = 1,
  opts?: PlaybackBuildOpts,
): PlaybackItem[] {
  const scale = speed > 0 ? speed : 1;
  const dur = (k: AnimKind) => Math.max(80, Math.round(ANIM_BASE_MS[k] / scale));
  const gap = (ms = STEP_GAP_MS) => Math.max(30, Math.round(ms / scale));
  const baseIndex = opts?.baseIndex ?? 0;

  const tracker: PlaybackTracker = opts?.tracker ?? {
    hp: new Map<string, { cur: number; max: number }>(),
    active: { p1: [], p2: [] },
    fainted: new Set<string>(),
  };
  if (!opts?.tracker && opts?.initialHp) {
    for (const [ident, pair] of Object.entries(opts.initialHp)) {
      tracker.hp.set(normAnimIdent(ident), { cur: pair[0], max: pair[1] });
    }
  }

  const out: PlaybackItem[] = [];
  let pendingBefore: BattleEvent[] = [];
  const lastDmgItemIdx = new Map<string, number>();
  const pendingMarks = new Map<
    string,
    { crit?: boolean | undefined; eff?: "super" | "resisted" | undefined }
  >();
  let inMove = false;
  let lastMoveType: string | undefined;
  let splitSkip = 0;

  const hasUpcomingDamage = (fromIdx: number, targetKey: string): boolean => {
    for (let j = fromIdx + 1; j < events.length; j++) {
      const nxt = events[j]!;
      if (
        nxt.kind === "move" ||
        nxt.kind === "turn" ||
        nxt.kind === "switch" ||
        nxt.kind === "faint"
      )
        return false;
      if (nxt.kind === "damage" && normAnimIdent(nxt.from ?? "") === targetKey) return true;
    }
    return false;
  };

  const applyMarkToPopup = (
    p: NonNullable<AnimStep["popup"]>,
    mark: { crit?: boolean | undefined; eff?: "super" | "resisted" | undefined },
  ): NonNullable<AnimStep["popup"]> => {
    const labels = p.label ? p.label.split("·") : [];
    let tone = p.tone;
    if (mark.crit) {
      if (!labels.includes("击中要害")) labels.unshift("击中要害");
      tone = "crit";
    }
    if (mark.eff) {
      const effLabel = mark.eff === "super" ? "效果绝佳" : "效果不好";
      if (!labels.includes(effLabel)) labels.push(effLabel);
      if (tone !== "crit") tone = mark.eff === "super" ? "super" : "resisted";
    }
    return { ...p, tone, label: labels.length ? labels.join("·") : p.label };
  };

  const flushBefore = (extra?: BattleEvent): BattleEvent[] => {
    const list = pendingBefore;
    pendingBefore = [];
    if (extra) list.push(extra);
    return list;
  };

  for (let idx = 0; idx < events.length; idx++) {
    const ev = events[idx]!;
    // 兜底：若直接传入含 |split| 的原始 omniscient 日志，保留私密精确行并跳过紧随的公开副本行
    if (ev.kind === "raw" && ev.parts[1] === "split") {
      splitSkip = 1;
      continue;
    }
    if (splitSkip === 1) {
      splitSkip = 2;
    } else if (splitSkip === 2) {
      splitSkip = 0;
      if (
        ev.kind === "damage" ||
        ev.kind === "heal" ||
        ev.kind === "switch" ||
        (ev.kind === "raw" && (ev.parts[1] === "-sethp" || ev.parts[1] === "detailschange"))
      ) {
        continue;
      }
    }
    const globalEnd = baseIndex + idx + 1;
    const ticker = lastLogText([ev.raw]) || undefined;

    switch (ev.kind) {
      case "turn": {
        inMove = false;
        lastDmgItemIdx.clear();
        pendingMarks.clear();
        pendingBefore.push(ev);
        break;
      }
      case "move": {
        inMove = true;
        lastDmgItemIdx.clear();
        pendingMarks.clear();
        const moveName = ev.value ?? "";
        const cat = opts?.categoryOf?.(moveName);
        const moveType = opts?.typeOf?.(moveName);
        const isSpread = ev.raw.includes("[spread]");
        const moveFx = classifyMoveFx(moveName, cat, isSpread);
        lastMoveType = moveType;
        const style: AnimStyle = cat === "special" ? "cast" : cat === "status" ? "chant" : "lunge";
        const moveDur = dur("lunge");
        const fromSide = sideOfIdent(ev.from) ?? "p1";
        const fromSlot = slotIndexOfIdent(ev.from);
        const targetSide =
          sideOfIdent(ev.to) ?? (cat === "status" ? fromSide : fromSide === "p1" ? "p2" : "p1");
        const targetSlot = ev.to ? slotIndexOfIdent(ev.to) : 0;
        const step: AnimStep = {
          kind: "lunge",
          ident: ev.from!,
          durMs: moveDur,
          style,
          target: ev.to,
          moveName,
          moveFx,
          isSpread,
          moveType,
        };
        const projectile: Omit<StageProjectile, "key"> = {
          fromSide,
          fromSlot,
          toSide: targetSide,
          toSlot: targetSlot,
          moveFx,
          moveType,
          durMs: moveDur,
          isSpread,
        };
        out.push({
          commitBefore: flushBefore(),
          commitAtImpact: [],
          commitAfter: [ev],
          revealUpTo: globalEnd,
          tickerText: ticker,
          step,
          projectile,
          durMs: moveDur,
          // 紧接着是受击时缩短衔接间隙，让弹道自然打到目标身上
          gapMs: gap(MOVE_TO_HIT_GAP_MS),
        });
        break;
      }
      case "damage": {
        const [after, max] = parseHpSeg(ev.parts[3]);
        const key = normAnimIdent(ev.from ?? "");
        const prev = tracker.hp.get(key);
        let effMax = max ?? prev?.max ?? after;
        let scaledAfter = after;
        if (max === 100 && prev && prev.max > 0 && prev.max !== 100 && Number.isFinite(after)) {
          effMax = prev.max;
          scaledAfter = Math.round((after / 100) * prev.max);
        }
        let delta: number | undefined;
        if (prev && Number.isFinite(scaledAfter)) delta = Math.max(0, prev.cur - scaledAfter);
        if (Number.isFinite(scaledAfter)) tracker.hp.set(key, { cur: scaledAfter, max: effMax });
        const isResidual = ev.raw.includes("[from]");
        const isRecoil = RECOIL_RE.test(ev.raw);
        let pctText: string | undefined;
        if (delta != null && delta > 0 && effMax > 0 && effMax !== 100) {
          const pct = Math.max(1, Math.round((delta / effMax) * 100));
          pctText = `-${pct}%`;
        }
        let popup: AnimStep["popup"] =
          delta != null ? { text: `-${delta}`, pctText, tone: "dmg" } : undefined;
        const buffered = pendingMarks.get(key);
        if (buffered) {
          pendingMarks.delete(key);
          if (popup) popup = applyMarkToPopup(popup, buffered);
        }
        const hitDur = dur("hit");
        const step: AnimStep = {
          kind: "hit",
          ident: ev.from!,
          durMs: hitDur,
          moveType: isResidual ? undefined : lastMoveType,
          variant: isRecoil ? "recoil" : undefined,
          popup,
        };
        out.push({
          commitBefore: flushBefore(),
          // 命中瞬间再扣血：先闪受击与飘字 → 血条同步下坠并拖出暖色残影
          commitAtImpact: [ev],
          commitAfter: [],
          revealUpTo: globalEnd,
          tickerText: ticker,
          step,
          durMs: hitDur,
          gapMs: gap(STEP_GAP_MS),
        });
        if (popup) lastDmgItemIdx.set(key, out.length - 1);
        break;
      }
      case "heal": {
        const [after, max] = parseHpSeg(ev.parts[3]);
        const key = normAnimIdent(ev.from ?? "");
        const prev = tracker.hp.get(key);
        let effMax = max ?? prev?.max ?? after;
        let scaledAfter = after;
        if (max === 100 && prev && prev.max > 0 && prev.max !== 100 && Number.isFinite(after)) {
          effMax = prev.max;
          scaledAfter = Math.round((after / 100) * prev.max);
        }
        let delta: number | undefined;
        if (prev && Number.isFinite(scaledAfter)) delta = Math.max(0, scaledAfter - prev.cur);
        if (Number.isFinite(scaledAfter)) tracker.hp.set(key, { cur: scaledAfter, max: effMax });
        const isDrain = DRAIN_RE.test(ev.raw);
        let pctText: string | undefined;
        if (delta != null && delta > 0 && effMax > 0 && effMax !== 100) {
          const pct = Math.max(1, Math.round((delta / effMax) * 100));
          pctText = `+${pct}%`;
        }
        const healDur = dur("heal");
        out.push({
          commitBefore: flushBefore(),
          commitAtImpact: [ev],
          commitAfter: [],
          revealUpTo: globalEnd,
          tickerText: ticker,
          step: {
            kind: "heal",
            ident: ev.from!,
            durMs: healDur,
            variant: isDrain ? "drain" : undefined,
            popup:
              delta != null && delta > 0 ? { text: `+${delta}`, pctText, tone: "heal" } : undefined,
          },
          durMs: healDur,
          gapMs: gap(STEP_GAP_MS),
        });
        break;
      }
      case "faint": {
        const key = normAnimIdent(ev.from ?? "");
        tracker.fainted.add(key);
        const faintDur = dur("faint");
        out.push({
          commitBefore: flushBefore(),
          commitAtImpact: [],
          // 先播完濒死坠落动画，再把精灵与替补球标成濒死！
          commitAfter: [ev],
          revealUpTo: globalEnd,
          tickerText: ticker,
          step: { kind: "faint", ident: ev.from!, durMs: faintDur },
          durMs: faintDur,
          gapMs: gap(STEP_GAP_MS + 40),
        });
        break;
      }
      case "switch": {
        const side = sideOfIdent(ev.from);
        const slotIdx = slotIndexOfIdent(ev.from);
        const key = normAnimIdent(ev.from ?? "");
        const [hpAfter, hpMax] = parseHpSeg(ev.parts[4]);
        if (Number.isFinite(hpAfter)) {
          const prev = tracker.hp.get(key);
          if (hpMax === 100 && prev && prev.max > 0 && prev.max !== 100) {
            tracker.hp.set(key, { cur: Math.round((hpAfter / 100) * prev.max), max: prev.max });
          } else {
            tracker.hp.set(key, { cur: hpAfter, max: hpMax ?? prev?.max ?? hpAfter });
          }
        }
        tracker.fainted.delete(key);
        const isReplace = ev.parts[1] === "replace";
        const prevIdent = side ? tracker.active[side][slotIdx] : undefined;
        // 主动/强制替换场上仍存活的宝可梦：先收回旧精灵，再换上新精灵
        if (
          side &&
          !isReplace &&
          prevIdent &&
          prevIdent !== key &&
          !tracker.fainted.has(prevIdent)
        ) {
          const outDur = dur("switch-out");
          out.push({
            commitBefore: flushBefore(),
            commitAtImpact: [],
            commitAfter: [],
            revealUpTo: globalEnd - 1,
            tickerText: ticker,
            step: { kind: "switch-out", ident: prevIdent, durMs: outDur },
            durMs: outDur,
            gapMs: gap(70),
          });
        }
        if (side) {
          while (tracker.active[side].length <= slotIdx) tracker.active[side].push("");
          tracker.active[side][slotIdx] = key;
        }
        const inDur = dur("switch-in");
        out.push({
          // 换上入场：切换槽位精灵后立即播放精灵球闪光与滑入动画
          commitBefore: flushBefore(ev),
          commitAtImpact: [],
          commitAfter: [],
          revealUpTo: globalEnd,
          tickerText: ticker,
          step: { kind: "switch-in", ident: ev.from!, durMs: inDur },
          durMs: inDur,
          gapMs: gap(STEP_GAP_MS),
        });
        break;
      }
      case "status": {
        const code = (ev.value ?? "").trim();
        const stZh = STATUS_ZH[code] ?? code;
        const ic = STATUS_ICON[code] ?? "";
        const stDur = dur("status");
        out.push({
          commitBefore: flushBefore(),
          commitAtImpact: [],
          // 核心要求：先播完异常状态专属动画（火焰/电弧/毒泡/Zzz/冰晶），再把状态图标标到血条上！
          commitAfter: [ev],
          revealUpTo: globalEnd,
          tickerText: ticker,
          step: {
            kind: "status",
            ident: ev.from!,
            durMs: stDur,
            statusCode: code || undefined,
            popup: stZh ? { text: `${ic ? ic + " " : ""}${stZh}`, tone: "status" } : undefined,
          },
          durMs: stDur,
          gapMs: gap(STEP_GAP_MS),
        });
        break;
      }
      case "curestatus": {
        const code = (ev.value ?? "").trim();
        const stZh = STATUS_ZH[code] ?? "异常状态";
        const cureDur = dur("heal");
        out.push({
          commitBefore: flushBefore(),
          commitAtImpact: [],
          // 先播净化绿光与飘字，动画结束后再摘除状态图标
          commitAfter: [ev],
          revealUpTo: globalEnd,
          tickerText: ticker,
          step: {
            kind: "heal",
            ident: ev.from!,
            durMs: cureDur,
            popup: { text: `${stZh}解除`, tone: "heal" },
          },
          durMs: cureDur,
          gapMs: gap(STEP_GAP_MS),
        });
        break;
      }
      case "boost":
      case "unboost": {
        const statKey = ev.parts[3] ?? "";
        const stages = Math.max(1, Number(ev.parts[4]) || 1);
        const statZh = STAT_BOOST_ZH[statKey] ?? (statKey || "能力");
        const up = ev.kind === "boost";
        const arrow = (up ? "↑" : "↓").repeat(Math.min(stages, 3));
        const suffix = stages > 3 ? `${stages}` : "";
        const bDur = dur(up ? "boost" : "unboost");
        out.push({
          commitBefore: flushBefore(),
          commitAtImpact: [],
          // 核心要求：先播完能力升降光柱与箭头动画，再把 攻+2 / 防-1 微章标到舞台上！
          commitAfter: [ev],
          revealUpTo: globalEnd,
          tickerText: ticker,
          step: {
            kind: up ? "boost" : "unboost",
            ident: ev.from!,
            durMs: bDur,
            popup: {
              text: `${statZh} ${arrow}${suffix}`,
              tone: up ? "boost" : "unboost",
            },
          },
          durMs: bDur,
          gapMs: gap(STEP_GAP_MS),
        });
        break;
      }
      case "tera":
      case "mega":
      case "max":
      case "zmove": {
        const mDur = dur(ev.kind);
        out.push({
          commitBefore: flushBefore(),
          commitAtImpact: [],
          // 先播机制变身爆发动画，动画完成后再标上太晶/超级进化/极巨徽章！
          commitAfter: [ev],
          revealUpTo: globalEnd,
          tickerText: ticker,
          step: { kind: ev.kind, ident: ev.from!, durMs: mDur },
          durMs: mDur,
          gapMs: gap(STEP_GAP_MS),
        });
        break;
      }
      case "weather":
      case "fieldstart": {
        const fDur = dur("field");
        const banner = makeFieldBanner(ev, fDur);
        if (banner) {
          out.push({
            commitBefore: flushBefore(),
            commitAtImpact: [],
            // 先出场地展开横幅与提示，动画后再把天气/场地背景和 chip 标上！
            commitAfter: [ev],
            revealUpTo: globalEnd,
            tickerText: ticker,
            fieldBanner: banner,
            durMs: fDur,
            gapMs: gap(STEP_GAP_MS),
          });
        } else {
          pendingBefore.push(ev);
        }
        break;
      }
      case "crit": {
        const key = normAnimIdent(ev.from ?? "");
        if ((inMove || !lastDmgItemIdx.has(key)) && hasUpcomingDamage(idx, key)) {
          const cur = pendingMarks.get(key) ?? {};
          pendingMarks.set(key, { ...cur, crit: true });
        } else {
          const prevIdx = lastDmgItemIdx.get(key);
          if (prevIdx != null && out[prevIdx]?.step?.popup) {
            out[prevIdx]!.step!.popup = applyMarkToPopup(out[prevIdx]!.step!.popup!, {
              crit: true,
            });
          }
        }
        pendingBefore.push(ev);
        break;
      }
      case "effectiveness": {
        const key = normAnimIdent(ev.from ?? "");
        if (ev.eff === "immune") {
          const immDur = Math.max(240, Math.round(380 / scale));
          out.push({
            commitBefore: flushBefore(ev),
            commitAtImpact: [],
            commitAfter: [],
            revealUpTo: globalEnd,
            tickerText: ticker,
            step: {
              kind: "miss",
              ident: ev.from!,
              durMs: immDur,
              markerOnly: true,
              popup: { text: "没有效果", tone: "immune" },
            },
            durMs: immDur,
            gapMs: gap(STEP_GAP_MS),
          });
          break;
        }
        if (ev.eff === "super" || ev.eff === "resisted") {
          if ((inMove || !lastDmgItemIdx.has(key)) && hasUpcomingDamage(idx, key)) {
            const cur = pendingMarks.get(key) ?? {};
            pendingMarks.set(key, { ...cur, eff: ev.eff });
          } else {
            const prevIdx = lastDmgItemIdx.get(key);
            if (
              prevIdx != null &&
              out[prevIdx]?.step?.popup &&
              (out[prevIdx]!.step!.popup!.tone === "dmg" ||
                out[prevIdx]!.step!.popup!.tone === "crit")
            ) {
              out[prevIdx]!.step!.popup = applyMarkToPopup(out[prevIdx]!.step!.popup!, {
                eff: ev.eff,
              });
            }
          }
        }
        pendingBefore.push(ev);
        break;
      }
      case "raw": {
        const tag = ev.parts[1] ?? "";
        if (tag === "-miss") {
          const targetIdent = ev.parts[3] || ev.parts[2];
          if (targetIdent && /^p[12][ab]?: /.test(targetIdent)) {
            const missDur = dur("miss");
            out.push({
              commitBefore: flushBefore(ev),
              commitAtImpact: [],
              commitAfter: [],
              revealUpTo: globalEnd,
              tickerText: ticker,
              step: {
                kind: "miss",
                ident: targetIdent,
                durMs: missDur,
                popup: { text: "未命中!", tone: "miss" },
              },
              durMs: missDur,
              gapMs: gap(STEP_GAP_MS),
            });
            break;
          }
        }
        if (tag === "-sidestart") {
          const fDur = dur("field");
          const banner = makeFieldBanner(ev, fDur);
          if (banner) {
            out.push({
              commitBefore: flushBefore(),
              commitAtImpact: [],
              // 场地钉/光墙/反射壁/顺风：先出提示动画，再把侧状态徽章挂上！
              commitAfter: [ev],
              revealUpTo: globalEnd,
              tickerText: ticker,
              fieldBanner: banner,
              durMs: fDur,
              gapMs: gap(STEP_GAP_MS),
            });
            break;
          }
        }
        if (tag === "-ability" && ev.parts[2] && ev.parts[3] && /^p[12][ab]?: /.test(ev.parts[2])) {
          const abDur = dur("ability");
          const abZh = zhLine(ev.parts[3]);
          out.push({
            commitBefore: flushBefore(ev),
            commitAtImpact: [],
            commitAfter: [],
            revealUpTo: globalEnd,
            tickerText: ticker,
            step: {
              kind: "ability",
              ident: ev.parts[2],
              durMs: abDur,
              popup: { text: `特性·${abZh}`, tone: "ability" },
            },
            durMs: abDur,
            gapMs: gap(110),
          });
          break;
        }
        pendingBefore.push(ev);
        break;
      }
      default: {
        pendingBefore.push(ev);
        break;
      }
    }
  }

  // 尾部无动画事件（如 |turn|N、|win|、|-fieldend|、|-sideend|）：挂到收尾提交项，确保终态完备
  if (pendingBefore.length > 0) {
    out.push({
      commitBefore: [],
      commitAtImpact: [],
      commitAfter: flushBefore(),
      revealUpTo: baseIndex + events.length,
      tickerText: lastLogText(events.map((e) => e.raw)) || undefined,
      durMs: 0,
      gapMs: 0,
    });
  }

  return out;
}

export interface StagedPlaybackResult {
  visual: VisualBattleState;
  anims: Record<string, AnimRuntime>;
  popups: AnimPopup[];
  projectile: StageProjectile | null;
  fieldBanner: FieldBanner | null;
  isPlaying: boolean;
  revealedCount: number;
  skipPlayback: () => void;
}

/**
 * 舞台分阶段演出驱动 Hook：
 * - 新事件到达时进入顺序队列：先播动画 → 按节点（impact / after）逐一提交到 visual；
 * - 队列清空或切「瞬间」/点击「跳过」时立即与权威 snapshot + enginePeek 对齐；
 * - session 切换或卸载时清空所有定时器，严格防 StrictMode 与异步竞态泄漏。
 */
export function useStagedBattlePlayback(params: {
  session: BattleSession;
  snapshot: SessionSnapshot;
  engine: { mons: { p1: EngineMonView[]; p2: EngineMonView[] }; field: EngineFieldView } | null;
  enabled: boolean;
  speed: number;
  stepOpts?: StepOpts | undefined;
}): StagedPlaybackResult {
  const { session, snapshot, engine, enabled, speed, stepOpts } = params;

  const [visual, setVisual] = useState<VisualBattleState>(() =>
    createVisualStateFromSnapshot(snapshot, engine),
  );
  const [anims, setAnims] = useState<Record<string, AnimRuntime>>({});
  const [popups, setPopups] = useState<AnimPopup[]>([]);
  const [projectile, setProjectile] = useState<StageProjectile | null>(null);
  const [fieldBanner, setFieldBanner] = useState<FieldBanner | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [revealedCount, setRevealedCount] = useState(snapshot.events.length);

  const sessionRef = useRef<BattleSession>(session);
  const cursorRef = useRef<number>(snapshot.events.length);
  const trackerRef = useRef<PlaybackTracker>(createTrackerFromVisual(visual));
  const queueRef = useRef<PlaybackItem[]>([]);
  const playingRef = useRef(false);
  const mountedRef = useRef(true);
  const timersRef = useRef<Set<number>>(new Set());
  const fxKeyRef = useRef(0);
  const latestSnapRef = useRef(snapshot);
  latestSnapRef.current = snapshot;
  const latestEngineRef = useRef(engine);
  latestEngineRef.current = engine;
  const stepOptsRef = useRef(stepOpts);
  stepOptsRef.current = stepOpts;
  const speedRef = useRef(speed);
  speedRef.current = speed;

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      if (!mountedRef.current) return;
      fn();
    }, ms);
    timersRef.current.add(id);
  }, []);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current.clear();
  }, []);

  const syncToLatest = useCallback(() => {
    clearTimers();
    queueRef.current = [];
    playingRef.current = false;
    const snap = latestSnapRef.current;
    const eng = latestEngineRef.current;
    cursorRef.current = snap.events.length;
    const synced = createVisualStateFromSnapshot(snap, eng);
    trackerRef.current = createTrackerFromVisual(synced);
    setVisual(synced);
    setAnims({});
    setPopups([]);
    setProjectile(null);
    setFieldBanner(null);
    setIsPlaying(false);
    setRevealedCount(snap.events.length);
  }, [clearTimers]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  // 会话切换（新对局 / 回放向后跳转重建）：立即复位视觉态，不跨局残留队列
  useEffect(() => {
    if (sessionRef.current !== session) {
      sessionRef.current = session;
      syncToLatest();
    }
  }, [session, syncToLatest]);

  const applyBatch = useCallback((evs: BattleEvent[], tickerOverride?: string) => {
    if (evs.length === 0 && !tickerOverride) return;
    setVisual((prev) => {
      let cur = prev;
      for (const ev of evs) cur = applyEventToVisualState(cur, ev, latestSnapRef.current);
      if (tickerOverride) cur = { ...cur, lastLine: tickerOverride };
      return cur;
    });
  }, []);

  const pump = useCallback(() => {
    if (playingRef.current) return;
    const item = queueRef.current.shift();
    if (!item) {
      // 队列全部播完：与引擎权威快照最终对齐（含残余属性/回合倒计时）
      const snap = latestSnapRef.current;
      const eng = latestEngineRef.current;
      const synced = createVisualStateFromSnapshot(snap, eng);
      trackerRef.current = createTrackerFromVisual(synced);
      setVisual(synced);
      setIsPlaying(false);
      setRevealedCount(snap.events.length);
      return;
    }

    playingRef.current = true;
    setIsPlaying(true);

    // 1. 动画前提交（如 switch-in 换上新精灵、无动画过渡事件）+ 同步战报条文案
    applyBatch(item.commitBefore, item.tickerText);

    // 2. 启动宝可梦级动画 + 飘字 + 跨场特效 + 场地横幅
    const step = item.step;
    const animKey = step ? normAnimIdent(step.ident) : undefined;
    if (step && animKey) {
      setAnims((prev) => ({
        ...prev,
        [animKey]: {
          kind: step.kind,
          style: step.style,
          durMs: Math.max(80, item.durMs),
          moveType: step.moveType,
          moveFx: step.moveFx,
          statusCode: step.statusCode,
          variant: step.variant,
        },
      }));
      if (step.popup) {
        const pk = ++fxKeyRef.current;
        const curScale = speedRef.current > 0 ? speedRef.current : 1;
        const live = Math.max(920, Math.round(POPUP_MS / Math.sqrt(curScale)));
        const popup: AnimPopup = {
          key: pk,
          ident: animKey,
          text: step.popup.text,
          pctText: step.popup.pctText,
          tone: step.popup.tone,
          label: step.popup.label,
          liveMs: live,
        };
        setPopups((prev) => [...prev.slice(-6), popup]);
        schedule(() => {
          setPopups((prev) => prev.filter((p) => p.key !== pk));
        }, live);
      }
    }

    let projKey: number | undefined;
    if (item.projectile) {
      projKey = ++fxKeyRef.current;
      setProjectile({ ...item.projectile, key: projKey });
    }

    let bannerKey: number | undefined;
    if (item.fieldBanner) {
      bannerKey = ++fxKeyRef.current;
      setFieldBanner({ ...item.fieldBanner, key: bannerKey });
    }

    // 3. 命中节点提交（damage/heal：先闪受击与飘字，~28% 时点扣/回血驱动血条动画）
    if (item.commitAtImpact.length > 0) {
      const impactDelay = item.durMs > 0 ? Math.max(60, Math.round(item.durMs * 0.28)) : 0;
      if (impactDelay > 0) {
        schedule(() => {
          applyBatch(item.commitAtImpact);
        }, impactDelay);
      } else {
        applyBatch(item.commitAtImpact);
      }
    }

    const finishStep = () => {
      if (step && animKey) {
        setAnims((prev) => {
          if (prev[animKey]?.kind !== step.kind) return prev;
          const next = { ...prev };
          delete next[animKey];
          return next;
        });
      }
      if (projKey != null) {
        const pk = projKey;
        setProjectile((prev) => (prev?.key === pk ? null : prev));
      }
      if (bannerKey != null) {
        const bk = bannerKey;
        setFieldBanner((prev) => (prev?.key === bk ? null : prev));
      }

      // 4. 动画完成后提交状态（状态图标/能力微章/太晶/濒死/场地展开——严格后置于动画！）
      applyBatch(item.commitAfter);
      setRevealedCount((prev) => Math.max(prev, item.revealUpTo));

      const nextStep = () => {
        playingRef.current = false;
        pump();
      };
      if (item.gapMs > 0 && queueRef.current.length > 0) {
        schedule(nextStep, item.gapMs);
      } else {
        nextStep();
      }
    };

    if (item.durMs > 0) {
      schedule(finishStep, item.durMs);
    } else {
      finishStep();
    }
  }, [applyBatch, schedule]);

  // 消费新增事件或关闭动画直落终态
  useEffect(() => {
    if (!enabled) {
      syncToLatest();
      return;
    }
    if (snapshot.events.length < cursorRef.current) {
      // 快照长度回退（极端重置兜底）
      syncToLatest();
      return;
    }
    if (snapshot.events.length === cursorRef.current) {
      // 无新事件且未在演出中：同步静态元数据（如开局 request 补齐 bench/HP 上限）
      if (!playingRef.current && queueRef.current.length === 0) {
        const synced = createVisualStateFromSnapshot(snapshot, engine);
        trackerRef.current = createTrackerFromVisual(synced);
        setVisual(synced);
        setRevealedCount(snapshot.events.length);
      }
      return;
    }
    const baseIdx = cursorRef.current;
    const fresh = snapshot.events.slice(baseIdx);
    cursorRef.current = snapshot.events.length;
    const items = buildPlaybackQueue(fresh, speedRef.current, {
      ...stepOptsRef.current,
      baseIndex: baseIdx,
      tracker: trackerRef.current,
    });
    if (items.length === 0) {
      if (!playingRef.current && queueRef.current.length === 0) {
        syncToLatest();
      }
      return;
    }
    queueRef.current.push(...items);
    pump();
  }, [snapshot, engine, enabled, pump, syncToLatest]);

  return {
    visual,
    anims,
    popups,
    projectile,
    fieldBanner,
    isPlaying,
    revealedCount,
    skipPlayback: syncToLatest,
  };
}
