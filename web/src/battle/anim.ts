/**
 * 动画演出（FR-08 → M4 P2 → 对战表现升级）：事件流 → 演出步骤**队列串播**（CSS 关键帧 + 特效层驱动）。
 *
 * - eventsToSteps/linesToSteps 纯函数映射可单测（事件序 = 演出序，逐条串播）；
 * - useBattleAnimQueue 组件侧按队列顺序消费：当前步骤挂类 + 传递时长/属性色/变体 → 到时摘类 → 下一步骤，
 *   节奏对齐 Showdown 客户端演出观感（支持 1×/1.5×/2×/瞬间，动画关闭直落终态）；
 * - 位移风格（style）：按招式类别（物理=突进/特殊=蓄能/变化=低幅起手），附带属性着色（moveType）；
 * - 伤害/回复/能力/状态/落空飘字（popup）：从事件流的 HP 段与 initialHp 种子推每次扣/回血量及百分比，
 *   命中要害/效果绝佳/效果不好/没有效果后置关联着色。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { BattleEvent } from "../engine-adapter";
import { parseLogLine } from "../engine-adapter";
import { STATUS_ZH } from "../data";
import { STAT_BOOST_ZH, STATUS_ICON } from "./field";

export type AnimKind =
  | "lunge" // 出手（物理突进/特殊蓄能/变化起手按 style 细分）
  | "hit" // 受击闪红 + 属性冲击环
  | "faint" // 濒死坠落
  | "switch-out" // 换下收回（精灵球红光收缩）
  | "switch-in" // 换上入场 + 精灵球闪光
  | "heal" // 回复绿光（含吸取变体）
  | "status" // 异常状态专属粒子演出
  | "boost" // 能力提升上升光柱 ↑
  | "unboost" // 能力下降下沉脉冲 ↓
  | "miss" // 闪避落空侧移
  | "tera" // 太晶辉光
  | "mega" // 超进化爆发
  | "max" // 极巨大体型
  | "zmove" // Z 力量汇聚
  | "field" // 天气/场地/障碍展开
  | "ability"; // 特性发动提示

/** 位移风格：lunge 演出按招式类别分化（CSS 变体类） */
export type AnimStyle = "lunge" | "cast" | "chant";

/** 跨舞台招式特效原型（参考 Showdown 客户端分类，纯自研 SVG/CSS 实现） */
export type MoveFxKind = "slash" | "impact" | "beam" | "orb" | "wave" | "aura";

export type PopupTone =
  | "dmg"
  | "heal"
  | "crit"
  | "super"
  | "resisted"
  | "immune"
  | "boost"
  | "unboost"
  | "status"
  | "miss"
  | "ability";

export interface AnimPopup {
  key: number;
  ident: string;
  text: string;
  /** 百分比副文案（live 绝对值口径下同时提示扣/回血百分比，如 "-22%"） */
  pctText?: string | undefined;
  tone: PopupTone;
  /** 效果角标文本（击中要害/效果绝佳/效果不好…；由后置 -crit/-supereffective… 回填合并） */
  label?: string | undefined;
  /** 实际驻留时长（ms，随速度适度缩放且保底可读） */
  liveMs: number;
}

/** 组件侧演出态：kind 驱动 keyframe，style 细分 lunge 位移，durMs 同步 CSS 动画时长 */
export interface AnimRuntime {
  kind: AnimKind;
  style?: AnimStyle | undefined;
  durMs: number;
  /** 招式中文属性（火/水/电…），用于属性着色冲击/蓄能光效 */
  moveType?: string | undefined;
  /** 招式跨场特效原型（光束/能量球/波动/斩击/重击/光环） */
  moveFx?: MoveFxKind | undefined;
  /** 异常状态码（brn/par/psn/tox/slp/frz），用于状态专属粒子特效 */
  statusCode?: string | undefined;
  /** 受击/回复细分变体（反伤震动 / 吸血脉冲） */
  variant?: "recoil" | "drain" | undefined;
}

export interface AnimStep {
  kind: AnimKind;
  /** 宝可梦 ident（p1a: Garchomp） */
  ident: string;
  durMs: number;
  /** lunge 的位移风格（物理/特殊/变化） */
  style?: AnimStyle | undefined;
  /** 目标 ident（方向化位移/跨舞台弹道目标） */
  target?: string | undefined;
  /** 招式原名（用于跨场特效原型判定） */
  moveName?: string | undefined;
  /** 跨场特效原型 */
  moveFx?: MoveFxKind | undefined;
  /** 是否群攻（[spread] 标记） */
  isSpread?: boolean | undefined;
  /** 招式中文属性（驱动属性着色光效） */
  moveType?: string | undefined;
  /** 状态码（驱动状态特效色与专属粒子） */
  statusCode?: string | undefined;
  /** 变体（recoil 反伤 / drain 吸取） */
  variant?: "recoil" | "drain" | undefined;
  /** 伤害/回复/能力/状态/未命中飘字 */
  popup?:
    | {
        text: string;
        pctText?: string | undefined;
        tone: PopupTone;
        label?: string | undefined;
      }
    | undefined;
  /** 纯飘字步骤（免疫/标记修正，不阻塞演出节奏太久） */
  markerOnly?: boolean;
}

/** 各演出基准时长（ms，1× 档刻意放慢并留足呼吸感，对齐 Showdown 普通速度观感） */
export const ANIM_BASE_MS: Record<AnimKind, number> = {
  lunge: 560,
  hit: 620,
  faint: 880,
  "switch-out": 360,
  "switch-in": 580,
  heal: 600,
  status: 680,
  boost: 580,
  unboost: 580,
  miss: 500,
  tera: 860,
  mega: 860,
  max: 860,
  zmove: 760,
  field: 560,
  ability: 460,
};

/** 步间默认呼吸间隔（ms，1× 基准） */
export const STEP_GAP_MS = 160;
/** 出招 → 命中受击衔接间隔（紧凑衔接，避免弹道到位后卡顿） */
export const MOVE_TO_HIT_GAP_MS = 60;
/** 飘字基准驻留时长（ms） */
export const POPUP_MS = 1550;

/** 对战页/设置页共用的动画节奏预设（animationSpeed 为 ms/事件，基准 420ms = 1×） */
export const ANIM_SPEED_PRESETS = [
  { id: "1x", label: "1×", speedMs: 420, enabled: true },
  { id: "1.5x", label: "1.5×", speedMs: 280, enabled: true },
  { id: "2x", label: "2×", speedMs: 210, enabled: true },
  { id: "instant", label: "瞬间", speedMs: 420, enabled: false },
] as const;

const BEAM_RE =
  /beam|ray|cannon|flamethrower|thunderbolt|thunder|hydro|solar|hyper|flash|electro|psystrike|laser|ice|fireblast|overheat|scald|watergun|dragonpulse|darkpulse|aurasphere|moonblast|dazzling|draco|leafstorm|giga|bolt|zap/i;
const WAVE_RE =
  /earthquake|surf|wave|blizzard|rockslide|storm|gleam|barrage|voice|eruption|discharge|muddy|sludgewave|lava|snarl|icywind|bulldoze|magnitude|boomburst|makeitrain|bleakwind|sandsear|wildbolt|springtide|matchagotcha|expandingforce|glaciallance|astralb|precipice|originpulse/i;
const SLASH_RE =
  /claw|slash|cut|blade|edge|fang|bite|scratch|chop|scissor|cleave|slicer|rend|aerial|sacredsword|behemothblade|kowtow|bitterblade|aquacutter|psychocut|leafblade|nightslash|xscissor|crosspoison|razor/i;
const ORB_RE =
  /ball|bomb|shot|pulse|blast|orb|star|sphere|spore|powder|seed|puff|sludge|focus|shadow|energy|weather|pollen|aura|mist|bolt|cannon/i;

/** 按招式名/类别/群攻特征归类跨舞台特效原型（用于原创 SVG/CSS 招式演出） */
export function classifyMoveFx(
  moveName: string,
  category?: "physical" | "special" | "status" | undefined,
  isSpread?: boolean,
): MoveFxKind {
  if (category === "status") return "aura";
  const compact = moveName.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (isSpread || WAVE_RE.test(compact)) return "wave";
  if (category === "physical") {
    return SLASH_RE.test(compact) ? "slash" : "impact";
  }
  if (category === "special") {
    if (ORB_RE.test(compact) && !/beam|ray|cannon|flamethrower|thunderbolt|laser/i.test(compact))
      return "orb";
    if (BEAM_RE.test(compact)) return "beam";
    return "orb";
  }
  if (SLASH_RE.test(compact)) return "slash";
  if (BEAM_RE.test(compact)) return "beam";
  return "impact";
}

export interface StepOpts {
  /** 开局 HP 种子（ident → [hp, maxhp]，request 快照；首击差量依赖它） */
  initialHp?: Record<string, [number, number]> | null;
  /** 招式名 → 类别（物理/特殊/变化；BattleView 注入 dex 查询） */
  categoryOf?: (moveName: string) => "physical" | "special" | "status" | undefined;
  /** 招式名 → 中文属性（火/水/电…；BattleView 注入 dex 查询，驱动属性光效） */
  typeOf?: (moveName: string) => string | undefined;
}

/** "82/194" / "0 fnt" HP 段 → [当前, 最大]（无最大段返回 cur,undefined） */
export function parseHpSeg(seg: string | undefined): [number, number | undefined] {
  const first = (seg ?? "").split(" ")[0] ?? "";
  const nums = first.split("/").map(Number);
  const a = nums[0];
  const b = nums[1];
  if (a !== undefined && Number.isFinite(a)) {
    const max = b !== undefined && Number.isFinite(b) ? b : undefined;
    return [a, max] as [number, number | undefined];
  }
  return [NaN, undefined] as [number, number | undefined];
}

const RECOIL_RE =
  /\[from\]\s*(?:Recoil|item:\s*Life Orb|Mind Blown|Steel Beam|Chloroblast|High Jump Kick|Jump Kick)/i;
const DRAIN_RE = /\[from\]\s*drain/i;

/** 事件 → 演出步骤（含位移风格、属性光效与多类飘字）。串行播放：数组序即演出序。 */
export function eventsToSteps(events: BattleEvent[], speed = 1, opts?: StepOpts): AnimStep[] {
  const scale = speed > 0 ? speed : 1;
  const dur = (k: AnimKind) => Math.round(ANIM_BASE_MS[k] / scale);
  const out: AnimStep[] = [];
  // HP 追踪：种子（开局 request）+ 事件序内更新 → 每次扣/回血差量
  const hp = new Map<string, { cur: number; max: number }>();
  for (const [ident, pair] of Object.entries(opts?.initialHp ?? {}))
    hp.set(ident, { cur: pair[0], max: pair[1] });
  // 飘字着色关联：真实 Showdown 协议中 -crit/-supereffective/-resisted 在 -damage 之前
  // （可能夹杂 Focus Sash 等 -enditem 或双打 AOE 的其他槽位 -damage）；
  // 兼容旧单测把标记写在 -damage 之后的情形。
  const lastDmgIdx = new Map<string, number>();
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

  const push = (step: AnimStep) => {
    out.push(step);
  };

  for (let idx = 0; idx < events.length; idx++) {
    const ev = events[idx]!;
    // 兜底：若直接传入含 |split| 的原始 omniscient 日志，保留其后的私密精确行并跳过紧随的公开副本行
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
    switch (ev.kind) {
      case "turn": {
        inMove = false;
        lastDmgIdx.clear();
        pendingMarks.clear();
        break;
      }
      case "move": {
        inMove = true;
        lastDmgIdx.clear();
        pendingMarks.clear();
        const moveName = ev.value ?? "";
        const cat = opts?.categoryOf?.(moveName);
        const moveType = opts?.typeOf?.(moveName);
        const isSpread = ev.raw.includes("[spread]");
        const moveFx = classifyMoveFx(moveName, cat, isSpread);
        lastMoveType = moveType;
        const style: AnimStyle = cat === "special" ? "cast" : cat === "status" ? "chant" : "lunge";
        push({
          kind: "lunge",
          ident: ev.from!,
          durMs: dur("lunge"),
          style,
          target: ev.to,
          moveName,
          moveFx,
          isSpread,
          moveType,
        });
        // 受击不再预挂：实际伤害由 -damage 自带 hit（一次伤害只演一段受击，
        // 修复"单一招两段受击闪烁"）；未命中/无效不出受击动画，对齐 Showdown 观感
        break;
      }
      case "damage": {
        const [after, max] = parseHpSeg(ev.parts[3]);
        const key = normAnimIdent(ev.from ?? "");
        const prev = hp.get(key);
        const effMax = max ?? prev?.max ?? after;
        let delta: number | undefined;
        if (prev && Number.isFinite(after)) delta = Math.max(0, prev.cur - after);
        if (Number.isFinite(after)) hp.set(key, { cur: after, max: effMax });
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
        push({
          kind: "hit",
          ident: ev.from!,
          durMs: dur("hit"),
          moveType: isResidual ? undefined : lastMoveType,
          variant: isRecoil ? "recoil" : undefined,
          popup,
        });
        if (popup) lastDmgIdx.set(key, out.length - 1);
        break;
      }
      case "heal": {
        const [after, max] = parseHpSeg(ev.parts[3]);
        const key = normAnimIdent(ev.from ?? "");
        const prev = hp.get(key);
        const effMax = max ?? prev?.max ?? after;
        let delta: number | undefined;
        if (prev && Number.isFinite(after)) delta = Math.max(0, after - prev.cur);
        if (Number.isFinite(after)) hp.set(key, { cur: after, max: effMax });
        const isDrain = DRAIN_RE.test(ev.raw);
        let pctText: string | undefined;
        if (delta != null && delta > 0 && effMax > 0 && effMax !== 100) {
          const pct = Math.max(1, Math.round((delta / effMax) * 100));
          pctText = `+${pct}%`;
        }
        push({
          kind: "heal",
          ident: ev.from!,
          durMs: dur("heal"),
          variant: isDrain ? "drain" : undefined,
          popup:
            delta != null && delta > 0 ? { text: `+${delta}`, pctText, tone: "heal" } : undefined,
        });
        break;
      }
      case "faint":
        push({ kind: "faint", ident: ev.from!, durMs: dur("faint") });
        break;
      case "switch": {
        // 换人行自带 HP 段（parts[4]，"100/100"；replay 为百分比）：刷新 HP 追踪（替补首现即播种）
        const [hpAfter, hpMax] = parseHpSeg(ev.parts[4]);
        if (Number.isFinite(hpAfter))
          hp.set(normAnimIdent(ev.from ?? ""), { cur: hpAfter, max: hpMax ?? hpAfter });
        push({ kind: "switch-in", ident: ev.from!, durMs: dur("switch-in") });
        break;
      }
      case "status": {
        const code = (ev.value ?? "").trim();
        const stZh = STATUS_ZH[code] ?? code;
        const ic = STATUS_ICON[code] ?? "";
        push({
          kind: "status",
          ident: ev.from!,
          durMs: dur("status"),
          statusCode: code || undefined,
          popup: stZh ? { text: `${ic ? ic + " " : ""}${stZh}`, tone: "status" } : undefined,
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
        push({
          kind: up ? "boost" : "unboost",
          ident: ev.from!,
          durMs: dur(up ? "boost" : "unboost"),
          popup: {
            text: `${statZh} ${arrow}${suffix}`,
            tone: up ? "boost" : "unboost",
          },
        });
        break;
      }
      case "tera":
        push({ kind: "tera", ident: ev.from!, durMs: dur("tera") });
        break;
      case "mega":
        push({ kind: "mega", ident: ev.from!, durMs: dur("mega") });
        break;
      case "max":
        push({ kind: "max", ident: ev.from!, durMs: dur("max") });
        break;
      case "zmove":
        push({ kind: "zmove", ident: ev.from!, durMs: dur("zmove") });
        break;
      case "crit": {
        const key = normAnimIdent(ev.from ?? "");
        if ((inMove || !lastDmgIdx.has(key)) && hasUpcomingDamage(idx, key)) {
          const cur = pendingMarks.get(key) ?? {};
          pendingMarks.set(key, { ...cur, crit: true });
        } else {
          const prevIdx = lastDmgIdx.get(key);
          if (prevIdx != null && out[prevIdx]?.popup) {
            out[prevIdx]!.popup = applyMarkToPopup(out[prevIdx]!.popup!, { crit: true });
          }
        }
        break;
      }
      case "effectiveness": {
        const key = normAnimIdent(ev.from ?? "");
        if (ev.eff === "immune") {
          // 无 -damage 行的免疫：独立飘字
          push({
            kind: "hit",
            ident: ev.from!,
            durMs: 180,
            markerOnly: true,
            popup: { text: "没有效果", tone: "immune" },
          });
          break;
        }
        if (ev.eff === "super" || ev.eff === "resisted") {
          if ((inMove || !lastDmgIdx.has(key)) && hasUpcomingDamage(idx, key)) {
            const cur = pendingMarks.get(key) ?? {};
            pendingMarks.set(key, { ...cur, eff: ev.eff });
          } else {
            const prevIdx = lastDmgIdx.get(key);
            if (
              prevIdx != null &&
              out[prevIdx]?.popup &&
              (out[prevIdx]!.popup!.tone === "dmg" || out[prevIdx]!.popup!.tone === "crit")
            ) {
              out[prevIdx]!.popup = applyMarkToPopup(out[prevIdx]!.popup!, { eff: ev.eff });
            }
          }
        }
        break;
      }
      case "raw": {
        // 未命中（|-miss|attacker|target）：目标侧移 + 飘字「未命中!」
        if (ev.parts[1] === "-miss") {
          const targetIdent = ev.parts[3] || ev.parts[2];
          if (targetIdent && /^p[12][ab]?: /.test(targetIdent)) {
            push({
              kind: "miss",
              ident: targetIdent,
              durMs: dur("miss"),
              popup: { text: "未命中!", tone: "miss" },
            });
          }
        }
        break;
      }
      default:
        break;
    }
  }
  return out;
}

/** 协议行（外部日志/回放）同样可映射 */
export function linesToSteps(lines: string[], speed = 1, opts?: StepOpts): AnimStep[] {
  return eventsToSteps(lines.map(parseLogLine), speed, opts);
}

/** ident 归一：飘字/演出键与 session 同口径（"p1a: X" ↔ "p1: X"） */
export function normAnimIdent(ident: string): string {
  return ident.replace(/^(p[12])[ab]?:/, "$1:");
}

/**
 * 组件侧演出队列：ident → 当前演出（串播到时自动摘除）+ 活跃飘字。
 * - 队列顺序消费（一步演完再演下一步，节奏对齐 Showdown 观感）；
 * - 动画关闭：游标直落当前末尾、演出/飘字清空（纯信息流直落终态）；
 * - 首次挂载游标初始化为当前事件数（补挂不重播整局，StrictMode 双挂载安全）；
 * - 计时器经 mountedRef 兜底（卸载后不再 setState）。
 */
export function useBattleAnimQueue(
  events: BattleEvent[],
  enabled: boolean,
  speed = 1,
  opts?: StepOpts,
): { anims: Record<string, AnimRuntime>; popups: AnimPopup[] } {
  const [anims, setAnims] = useState<Record<string, AnimRuntime>>({});
  const [popups, setPopups] = useState<AnimPopup[]>([]);
  const cursorRef = useRef(-1);
  if (cursorRef.current === -1) cursorRef.current = events.length;
  const queueRef = useRef<AnimStep[]>([]);
  const playingRef = useRef(false);
  const popupKeyRef = useRef(0);
  const mountedRef = useRef(true);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const pump = useCallback(() => {
    if (playingRef.current) return;
    const step = queueRef.current.shift();
    if (!step) return;
    playingRef.current = true;
    const hold = step.markerOnly ? Math.min(step.durMs, 200) : step.durMs;
    // 键归一：事件行 "p1a: X" → "p1: X"（与 request/MonState 同口径，消费侧直接命中）
    const key = normAnimIdent(step.ident);
    setAnims((prev) => ({
      ...prev,
      [key]: {
        kind: step.kind,
        style: step.style,
        durMs: Math.max(80, hold),
        moveType: step.moveType,
        statusCode: step.statusCode,
        variant: step.variant,
      },
    }));
    if (step.popup) {
      const pk = ++popupKeyRef.current;
      const curScale = speedRef.current > 0 ? speedRef.current : 1;
      // 飘字保底 780ms 可读，避免 2× 速度下还没看清就消失
      const live = Math.max(780, Math.round(POPUP_MS / Math.sqrt(curScale)));
      const popup: AnimPopup = {
        key: pk,
        ident: key,
        text: step.popup.text,
        pctText: step.popup.pctText,
        tone: step.popup.tone,
        label: step.popup.label,
        liveMs: live,
      };
      setPopups((prev) => [...prev.slice(-6), popup]);
      setTimeout(() => {
        if (!mountedRef.current) return;
        setPopups((prev) => prev.filter((p) => p.key !== pk));
      }, live);
    }
    setTimeout(
      () => {
        if (!mountedRef.current) return;
        setAnims((prev) => {
          if (prev[key]?.kind !== step.kind) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
        playingRef.current = false;
        pump();
      },
      Math.max(40, hold),
    );
  }, []);

  useEffect(() => {
    if (!enabled) {
      cursorRef.current = events.length;
      queueRef.current = [];
      playingRef.current = false;
      setAnims({});
      setPopups([]);
      return;
    }
    if (events.length <= cursorRef.current) return;
    const fresh = events.slice(cursorRef.current);
    cursorRef.current = events.length;
    queueRef.current.push(...eventsToSteps(fresh, speed, optsRef.current));
    pump();
  }, [events, enabled, speed, pump]);

  return { anims, popups };
}

/** 旧名兼容（M3 前调用面）：仅返回演出态映射（kind 文本） */
export function useBattleAnim(
  events: BattleEvent[],
  enabled: boolean,
  speed = 1,
  opts?: StepOpts,
): Record<string, string> {
  const { anims } = useBattleAnimQueue(events, enabled, speed, opts);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(anims)) out[k] = v.kind;
  return out;
}
