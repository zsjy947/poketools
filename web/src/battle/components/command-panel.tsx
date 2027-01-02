/* 指令面板组件（RM-12 自 BattleView.tsx 拆出 + 招式卡/相性提示/双打目标/键盘快捷键升级）：
 * SideCommandPanel / liveMoveSlots / moveEffectiveness / MoveOrders /
 * ForceSwitchChoice / TeamPreviewChoice / describeChoice 及其助手 */

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useApp } from "../store";
import type { BattleSession, SideSlot } from "../../engine-adapter";
import type { RequestChoice } from "../../engine-adapter/session";
import { dexFor, moveView, speciesView, STATUS_ZH, TYPE_ZH, zhLine } from "../../data";
import { CHART } from "../../data/damage";
import type { Dex } from "../../data/dex-types";
import { STATUS_ICON } from "../field";
import { Popover } from "../../components/ui";
import type { TargetHighlight } from "./stage";

type ActiveSlotData = NonNullable<NonNullable<RequestChoice["active"]>[number]>;

/** 快捷属性相性计算（只读复用 data/damage.ts 的 CHART，供招式按钮展示克制提示）。
 *  变化招式或属性缺失返回 null；其余返回倍率（0 / 0.25 / 0.5 / 1 / 2 / 4）。 */
export function moveEffectiveness(
  moveTypeZh: string | undefined,
  category: "physical" | "special" | "status" | undefined,
  defenderTypesZh: string[],
): number | null {
  if (!moveTypeZh || category === "status" || defenderTypesZh.length === 0) return null;
  const row = CHART[moveTypeZh];
  if (!row) return null;
  let mult = 1;
  for (const dt of defenderTypesZh) {
    if (!dt) continue;
    mult *= row[dt] ?? 1;
  }
  return mult;
}

function effBadgeOf(mult: number | null): { text: string; cls: string } | null {
  if (mult === null || mult === 1) return null;
  if (mult === 0) return { text: "0× 无效", cls: "eff-immune" };
  if (mult >= 4) return { text: "4× 绝佳", cls: "eff-super4" };
  if (mult >= 2) return { text: "2× 绝佳", cls: "eff-super" };
  if (mult <= 0.25) return { text: "¼× 不好", cls: "eff-resist" };
  return { text: "½× 不好", cls: "eff-resist" };
}

interface FieldMonMeta {
  slotIdx: number;
  nameZh: string;
  typesZh: string[];
  fainted: boolean;
  hpPct: number;
}

/** 从快照与引擎窥视提取某侧在场宝可梦（按槽位序），供目标按钮显示实名与相性提示 */
function activeMonsOf(
  side: SideSlot,
  snapshot: NonNullable<ReturnType<typeof useApp.getState>["snapshot"]>,
  session: BattleSession | null,
  dex: Dex,
): FieldMonMeta[] {
  const st = snapshot.sides[side];
  const peek = session?.enginePeek();
  const engList = peek?.mons[side] ?? [];
  return st.active.map((ident, slotIdx) => {
    const mon = st.bench.find((m) => m.ident === ident);
    const eng = engList.find((e) => e.ident === ident);
    const spName = mon?.details.split(",")[0]?.trim() ?? "";
    const sp = dex.species.get(spName);
    const nameId = sp.exists ? sp.id : spName.toLowerCase().replace(/ /g, "-");
    const nameZh = mon ? zhNameOf(dex, nameId) : "空位";
    let typesZh: string[] = [];
    if (eng?.types?.length) {
      typesZh = eng.types.map((t) => TYPE_ZH[t] ?? t);
    } else if (mon?.terastallized && mon.teraType && mon.teraType !== "Stellar") {
      typesZh = [TYPE_ZH[mon.teraType] ?? mon.teraType];
    } else if (sp.exists) {
      typesZh = sp.types.map((t) => TYPE_ZH[t] ?? t);
    }
    const hpPct = mon && mon.maxhp > 0 ? Math.round((mon.hp / mon.maxhp) * 100) : 0;
    return { slotIdx, nameZh, typesZh, fainted: !mon || mon.fainted, hpPct };
  });
}

export function SideCommandPanel(props: {
  side: SideSlot;
  snapshot: NonNullable<ReturnType<typeof useApp.getState>["snapshot"]>;
  dex: ReturnType<typeof dexFor>;
  onHoverTarget?: ((t: TargetHighlight | null) => void) | undefined;
}): JSX.Element {
  const { side, snapshot, dex, onHoverTarget } = props;
  const session = useApp((s) => s.session);
  const aiSide = useApp((s) => s.aiSide);
  const req = snapshot.requests[side];
  const awaiting = snapshot.pending.includes(side);
  const isAi = aiSide[side];
  const isForceSwitch = awaiting && !!req?.forceSwitch;
  const label = side === "p1" ? "阵营 A（我方）" : "阵营 B（对方）";
  const otherSide: SideSlot = side === "p1" ? "p2" : "p1";
  const choose = (choice: string) => {
    onHoverTarget?.(null);
    if (session) void session.choose(side, choice);
  };

  // 本侧是否是当前唯一等待人工指令的侧（单人控单侧 / 另一侧已下达时启用 1-4/Enter 快捷键）
  const soleHumanPending =
    awaiting && !isAi && (!snapshot.pending.includes(otherSide) || aiSide[otherSide]);

  const foeMons = useMemo(
    () => activeMonsOf(otherSide, snapshot, session, dex),
    [otherSide, snapshot, session, dex],
  );
  const allyMons = useMemo(
    () => activeMonsOf(side, snapshot, session, dex),
    [side, snapshot, session, dex],
  );

  const statusPill = (() => {
    if (snapshot.phase === "finished") return { text: "对局结束", cls: "pill-done" };
    if (isAi) return { text: "🤖 AI 托管", cls: "pill-ai" };
    if (isForceSwitch) return { text: "🚨 被迫换人", cls: "pill-urgent" };
    if (awaiting) return { text: "⚡ 等待下令", cls: "pill-wait" };
    return { text: "✓ 已下达", cls: "pill-ready" };
  })();

  const isInactive = snapshot.phase !== "finished" && (!awaiting || isAi);

  return (
    <div
      className={
        "side-panel sp-" +
        side +
        (awaiting && !isAi ? " awaiting" : "") +
        (isInactive ? " is-inactive" : "") +
        (isForceSwitch ? " force-switch" : "")
      }
    >
      <div className="side-panel-head">
        <b className={"sp-title sp-title-" + side}>{label}</b>
        <span className={"sp-pill " + statusPill.cls}>{statusPill.text}</span>
      </div>
      {snapshot.lastError && snapshot.lastError.side === side && (
        <div className="alert warn">
          <b>指令未被接受：</b>
          {zhLine(snapshot.lastError.message)}（已复位，请重新下达）
        </div>
      )}
      {snapshot.phase === "finished" ? (
        <div className="battle-result">
          <div className="br-winner">🏆 对局结束：{snapshot.winner || "平局"}</div>
          <div className="br-actions">
            <button
              className="primary"
              onClick={() => {
                useApp.getState().detachSession();
                useApp.getState().go("preview");
              }}
            >
              再来一局
            </button>
            <button onClick={() => useApp.getState().go("records")}>查看记录</button>
            <button
              onClick={() => {
                useApp.getState().detachSession();
                useApp.getState().go("home");
              }}
            >
              返回主页
            </button>
          </div>
        </div>
      ) : isAi ? (
        <div className="choices locked ai-locked">🤖 由随机 AI 自动思考并下达指令…</div>
      ) : awaiting && req ? (
        <div className={"choices choices-" + side}>
          {req.teamPreview && (
            <TeamPreviewChoice
              req={req}
              dex={dex}
              onChoose={(order) => choose(`team ${order.join(",")}`)}
            />
          )}
          {req.forceSwitch && <ForceSwitchChoice req={req} dex={dex} onChoose={choose} />}
          {req.active && (
            <MoveOrders
              req={req}
              dex={dex}
              onChoose={choose}
              side={side}
              foeMons={foeMons}
              allyMons={allyMons}
              soleHumanPending={soleHumanPending}
              onHoverTarget={onHoverTarget}
            />
          )}
        </div>
      ) : (
        <div className="choices locked">
          <span className="locked-dot" aria-hidden="true" />
          已提交本回合指令，等待另一侧或结算完成…
        </div>
      )}
    </div>
  );
}

const NO_TARGET = [
  "self",
  "randomNormal",
  "all",
  "allAdjacent",
  "allAdjacentFoes",
  "allySide",
  "foeSide",
  "usersSide",
  "allyTeam",
  "scripted",
];

interface SlotSel {
  kind: "move";
  moveIdx: number;
  target?: number | undefined;
}
interface SlotSwitch {
  kind: "switch";
  benchIdx: number; // req.side.pokemon 0 基索引
}
type SlotChoice = SlotSel | SlotSwitch;

/** 解析 condition 字符串（"82/194 brn" / "0 fnt"）→ 百分比与状态码 */
function parseCondInfo(cond: string): {
  pct: number;
  status?: string | undefined;
  fainted: boolean;
} {
  if (!cond || cond.includes("fnt")) return { pct: 0, fainted: true };
  const segs = cond.trim().split(/\s+/);
  const nums = (segs[0] ?? "").split("/").map(Number);
  const a = nums[0];
  const b = nums[1];
  const pct =
    a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b) && b > 0
      ? Math.round((a / b) * 100)
      : 100;
  return { pct, status: segs[1], fainted: false };
}

/** 招式回合可行动槽位：req.active[i] 与场上第 i 只（含濒死，按槽序）对齐，
 *  只保留**该槽位宝可梦存活**的槽。 */
export function liveMoveSlots(req: RequestChoice): Array<{
  a: ActiveSlotData;
  /** 场地槽位（0=左/单打位，1=右）；目标缺省与「左/右」标签按它取值 */
  i: number;
  mon: NonNullable<RequestChoice["side"]>["pokemon"][number];
}> {
  const mons = req.side?.pokemon ?? [];
  const onField = mons.filter((m) => m.active);
  const out: ReturnType<typeof liveMoveSlots> = [];
  (req.active ?? []).forEach((a, i) => {
    const mon = onField[i];
    if (a && mon && !mon.condition.includes("fnt")) out.push({ a, i, mon });
  });
  return out;
}

function MoveOrders(props: {
  req: RequestChoice;
  dex: Dex;
  onChoose: (c: string) => void;
  side: SideSlot;
  foeMons: FieldMonMeta[];
  allyMons: FieldMonMeta[];
  soleHumanPending: boolean;
  onHoverTarget?: ((t: TargetHighlight | null) => void) | undefined;
}): JSX.Element {
  const { req, dex, onChoose, side, foeMons, allyMons, soleHumanPending, onHoverTarget } = props;
  const otherSide: SideSlot = side === "p1" ? "p2" : "p1";
  const mons = req.side?.pokemon ?? [];
  const slots = liveMoveSlots(req);
  const noSlots = slots.length === 0;
  // 目标选择取决于场地槽位数（双打残局单在场仍需指定目标），而非存活数
  const doubles = mons.filter((m) => m.active).length > 1;
  const [sel, setSel] = useState<Record<number, SlotChoice>>({});
  const [mechSel, setMechSel] = useState<Record<number, string | undefined>>({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setSel({});
    setMechSel({});
    setSubmitted(false);
  }, [req]);

  const benchOf = (req.side?.pokemon ?? [])
    .map((p, i) => ({ p, i, cond: parseCondInfo(p.condition) }))
    .filter((x) => !x.p.active && !x.cond.fainted);

  const toggleMech = (slot: number, mech: string) => {
    setMechSel((prev) => ({ ...prev, [slot]: prev[slot] === mech ? undefined : mech }));
  };

  const setSlot = (slot: number, choice: SlotChoice | undefined) => {
    setSel((prev) => {
      const next = { ...prev };
      if (!choice) delete next[slot];
      else {
        next[slot] = choice;
        // 换人目标互斥：同一替补只能给一个槽
        if (choice.kind === "switch") {
          for (const k of Object.keys(next)) {
            const n = Number(k);
            if (n !== slot && next[n]?.kind === "switch" && next[n].benchIdx === choice.benchIdx)
              delete next[n];
          }
        }
      }
      return next;
    });
  };

  const allChosen = slots.every((s) => sel[s.i]);
  const submit = () => {
    const parts = slots.map((s) => {
      const c = sel[s.i];
      if (!c) return "pass";
      if (c.kind === "switch") return `switch ${c.benchIdx + 1}`;
      let part = `move ${c.moveIdx + 1}`;
      const mv = s.a.moves[c.moveIdx];
      const needsTarget = doubles && !!mv?.target && !NO_TARGET.includes(mv.target);
      if (needsTarget && c.target !== undefined) part += ` ${c.target > 0 ? "+" : ""}${c.target}`;
      const mech = mechSel[s.i];
      if (mech) part += ` ${mech}`;
      return part;
    });
    setSubmitted(true);
    onChoose(parts.join(", "));
  };

  // 键盘快捷键（仅当本侧为唯一待人工操作侧时生效）：1~4 选招，Enter 确认下达
  useEffect(() => {
    if (!soleHumanPending || noSlots || submitted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key >= "1" && e.key <= "4") {
        const idx = Number(e.key) - 1;
        const targetSlot = slots.find((s) => !sel[s.i]) ?? slots[0];
        if (!targetSlot) return;
        const mv = targetSlot.a.moves[idx];
        if (!mv || mv.disabled) return;
        e.preventDefault();
        setSlot(targetSlot.i, {
          kind: "move",
          moveIdx: idx,
          target: smartDefaultTarget(mv.target, targetSlot.i, foeMons),
        });
      } else if (e.key === "Enter" && allChosen) {
        e.preventDefault();
        submit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (noSlots) {
    return (
      <div>
        <p className="muted">没有可行动的宝可梦。</p>
        <button className="primary" onClick={() => onChoose("pass")}>
          跳过（换人）
        </button>
      </div>
    );
  }

  // 解析用于相性提示的防守方属性（双打按已选对手目标，否则取首只存活对手）
  const defenderTypesFor = (cur: SlotChoice | undefined): string[] => {
    if (cur?.kind === "move" && cur.target != null && cur.target > 0) {
      const f = foeMons[cur.target - 1];
      if (f && !f.fainted && f.typesZh.length > 0) return f.typesZh;
    }
    const alive = foeMons.find((f) => !f.fainted && f.typesZh.length > 0);
    return alive?.typesZh ?? [];
  };

  const targetMetaOf = (
    loc: number,
  ): { label: string; name: string; disabled: boolean; hl: TargetHighlight } => {
    const isFoe = loc > 0;
    const idx = Math.abs(loc) - 1;
    const m = isFoe ? foeMons[idx] : allyMons[idx];
    const pos = `${isFoe ? "对手" : "己方"}${idx === 0 ? "左" : "右"}`;
    const alive = !!m && !m.fainted;
    return {
      label: pos,
      name: alive ? m.nameZh : "空位",
      disabled: !alive,
      hl: { side: isFoe ? otherSide : side, slot: idx },
    };
  };

  return (
    <div className="orders">
      {slots.map((s) => {
        const cur = sel[s.i];
        const curMove = cur?.kind === "move" ? s.a.moves[cur.moveIdx] : undefined;
        const targetUsable = doubles && !!curMove?.target && !NO_TARGET.includes(curMove.target);
        const defTypes = defenderTypesFor(cur);
        const chosenText = cur
          ? describeChoice(cur, s.a.moves, dex, doubles, mechSel[s.i], foeMons, allyMons)
          : "";
        return (
          <div key={s.i} className={"order-slot" + (cur ? " chosen" : "")}>
            <div className="slot-head">
              <span className="slot-pos">
                {slots.length > 1 ? (s.i === 0 ? "左位" : "右位") : "出战"}
              </span>
              <b className="slot-mon-name">{zhDetails(s.mon.details, dex)}</b>
              {chosenText && <span className="slot-chosen-tag">→ {chosenText}</span>}
            </div>
            <div className="move-grid">
              {s.a.moves.map((m, i) => {
                const mv = moveView(dex, m.id);
                const on = cur?.kind === "move" && cur.moveIdx === i;
                const eff = moveEffectiveness(mv?.type, mv?.category, defTypes);
                const effBadge = effBadgeOf(eff);
                const lowPp = m.maxpp > 0 && m.pp <= Math.max(1, Math.floor(m.maxpp * 0.25));
                const catCls =
                  mv?.category === "physical"
                    ? "cat-phys"
                    : mv?.category === "special"
                      ? "cat-spec"
                      : "cat-stat";
                const catZh =
                  mv?.category === "physical"
                    ? "物理"
                    : mv?.category === "special"
                      ? "特殊"
                      : "变化";
                const typeStyle: CSSProperties = mv?.type
                  ? ({ "--mv-type-color": `var(--type-${mv.type})` } as CSSProperties)
                  : {};
                return (
                  <div key={i} className="move-cell">
                    <button
                      disabled={m.disabled}
                      className={"move-btn" + (on ? " on" : "")}
                      style={typeStyle}
                      onClick={() =>
                        setSlot(s.i, {
                          kind: "move",
                          moveIdx: i,
                          target: smartDefaultTarget(m.target, s.i, foeMons),
                        })
                      }
                      title={
                        `${zhMoveName(dex, m.id, m.move)}` +
                        (mv?.type ? ` [${mv.type}/${catZh}]` : "") +
                        (mv?.basePower ? ` 威力 ${mv.basePower}` : "") +
                        (mv?.desc ? `\n${mv.desc}` : "")
                      }
                    >
                      <span className="mv-main">
                        <span className="mv-name">
                          {soleHumanPending && !doubles && <kbd className="mv-kbd">{i + 1}</kbd>}
                          {zhMoveName(dex, m.id, m.move)}
                        </span>
                        {effBadge && (
                          <span className={"mv-eff " + effBadge.cls}>{effBadge.text}</span>
                        )}
                      </span>
                      <span className="mv-sub">
                        {mv?.type && <span className="mv-type-pill">{mv.type}</span>}
                        <span className={"mv-cat-pill " + catCls}>{catZh}</span>
                        {mv && mv.basePower > 0 && (
                          <span className="bmv-power">威力 {mv.basePower}</span>
                        )}
                        <span className={"mv-pp" + (lowPp ? " low" : "")}>
                          PP {m.pp}/{m.maxpp}
                        </span>
                      </span>
                    </button>
                    <span
                      className="mv-info-anchor"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <Popover
                        align="end"
                        placement="top"
                        panelClassName="mv-info-popover"
                        ariaLabel="招式详情"
                        trigger={
                          <button
                            type="button"
                            className="mv-info-btn"
                            title="查看招式详情"
                            aria-label={`${zhMoveName(dex, m.id, m.move)} 详情`}
                          >
                            ?
                          </button>
                        }
                      >
                        <div className="mv-info-body">
                          <div className="mv-info-head">
                            <b>{zhMoveName(dex, m.id, m.move)}</b>
                            {effBadge && (
                              <span className={"mv-eff " + effBadge.cls}>{effBadge.text}</span>
                            )}
                          </div>
                          <div className="mv-info-tags">
                            {mv?.type && <span className="mv-type-pill">{mv.type}</span>}
                            <span className={"mv-cat-pill " + catCls}>{catZh}</span>
                          </div>
                          <div className="mv-info-stats">
                            <span>威力 {mv && mv.basePower > 0 ? mv.basePower : "—"}</span>
                            <span>
                              命中{" "}
                              {mv
                                ? mv.accuracy === true
                                  ? "必中"
                                  : mv.accuracy > 0
                                    ? `${mv.accuracy}%`
                                    : "—"
                                : "—"}
                            </span>
                            <span>
                              优先度 {mv ? (mv.priority > 0 ? `+${mv.priority}` : mv.priority) : 0}
                            </span>
                          </div>
                          <div className="mv-info-desc">{mv?.desc || "待补充"}</div>
                        </div>
                      </Popover>
                    </span>
                  </div>
                );
              })}
            </div>
            {(s.a.canMegaEvo ||
              s.a.canZMove ||
              s.a.canDynamax ||
              s.a.canGigantamax ||
              s.a.canTerastallize) && (
              <div className="mech-row">
                {s.a.canTerastallize &&
                  mechBtn(
                    mechSel[s.i],
                    "terastallize",
                    "太晶化",
                    () => toggleMech(s.i, "terastallize"),
                    {
                      icon: `/assets/mechanism/tera_${teraTypeOf(req, s.i) ?? "一般"}.png`,
                    },
                  )}
                {s.a.canDynamax &&
                  mechBtn(mechSel[s.i], "dynamax", "极巨化", () => toggleMech(s.i, "dynamax"), {
                    icon: "/assets/mechanism/dynamax.png",
                  })}
                {s.a.canGigantamax &&
                  mechBtn(mechSel[s.i], "dynamax", "超极巨化", () => toggleMech(s.i, "dynamax"), {
                    icon: "/assets/mechanism/dynamax.png",
                  })}
                {s.a.canMegaEvo &&
                  mechBtn(mechSel[s.i], "mega", "超级进化", () => toggleMech(s.i, "mega"))}
                {s.a.canZMove &&
                  mechBtn(mechSel[s.i], "zmove", "Z 招式", () => toggleMech(s.i, "zmove"))}
              </div>
            )}
            {/* 槽位级目标选择：双打常驻，展示真实目标宝可梦名称 + 悬停联动舞台瞄准环 */}
            {doubles && (
              <div className={"target-row slot-target" + (targetUsable ? "" : " off")}>
                <span className="target-lbl">目标</span>
                <div className="target-btns">
                  {[1, 2, -1, -2].map((loc) => {
                    const meta = targetMetaOf(loc);
                    const isSelf = loc < 0 && Math.abs(loc) - 1 === s.i;
                    const active = targetUsable && cur?.kind === "move" && cur.target === loc;
                    const dis =
                      !targetUsable ||
                      meta.disabled ||
                      (isSelf && curMove?.target === "adjacentAlly");
                    return (
                      <button
                        key={loc}
                        disabled={dis}
                        className={
                          "mini target-btn" +
                          (loc > 0 ? " is-foe" : " is-ally") +
                          (active ? " on" : "")
                        }
                        onMouseEnter={() => {
                          if (!dis) onHoverTarget?.(meta.hl);
                        }}
                        onMouseLeave={() => onHoverTarget?.(null)}
                        onClick={() => {
                          if (cur?.kind === "move") {
                            setSlot(s.i, { ...cur, target: loc });
                            onHoverTarget?.(meta.hl);
                          }
                        }}
                      >
                        <span className="tb-pos">{meta.label}</span>
                        <span className="tb-name">{meta.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {benchOf.length > 0 && (
              <div className="switch-row">
                {cur?.kind === "switch" ? (
                  <>
                    <span className="muted">换上：</span>
                    {benchOf.map((b) => (
                      <button
                        key={b.i}
                        className={"mini switch-mon-btn" + (cur.benchIdx === b.i ? " on" : "")}
                        onClick={() => setSlot(s.i, { kind: "switch", benchIdx: b.i })}
                      >
                        <span>{zhDetails(b.p.details, dex)}</span>
                        <span className="sm-hp">{b.cond.pct}%</span>
                        {b.cond.status && (
                          <span className="sm-st">
                            {STATUS_ICON[b.cond.status] ?? STATUS_ZH[b.cond.status]}
                          </span>
                        )}
                      </button>
                    ))}
                    <button className="mini" onClick={() => setSlot(s.i, undefined)}>
                      取消换人
                    </button>
                  </>
                ) : (
                  <button
                    className="mini"
                    onClick={() => {
                      const free = benchOf.find(
                        (b) =>
                          !Object.values(sel).some(
                            (c) => c.kind === "switch" && c.benchIdx === b.i,
                          ),
                      );
                      if (free) setSlot(s.i, { kind: "switch", benchIdx: free.i });
                    }}
                  >
                    ↻ 改为换人
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      <button
        className="primary submit-order-btn"
        disabled={!allChosen || submitted}
        onClick={submit}
      >
        {submitted
          ? "已下达，等待结算…"
          : allChosen
            ? `下达指令${soleHumanPending ? " (Enter)" : ""}`
            : `请为全部槽位选择行动（${Object.keys(sel).length}/${slots.length}）`}
      </button>
    </div>
  );
}

/** 机制按钮：点亮 = 启用；同一槽位机制互斥（mechSel 单值）。 */
function mechBtn(
  current: string | undefined,
  mech: string,
  label: string,
  toggle: () => void,
  opts?: { icon?: string },
): JSX.Element {
  const on = current === mech;
  return (
    <button
      className={"mech-btn mini" + (on ? " on" : "")}
      title={`${label}${on ? "（已点亮：出招时附加）" : ""}`}
      onClick={toggle}
    >
      {opts?.icon && (
        <img
          className={"mech-icon" + (on ? " on" : "")}
          src={opts.icon}
          alt={label}
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = "none";
          }}
        />
      )}
      {label}
      {on ? " ✓" : ""}
    </button>
  );
}

/** 当前槽位宝可梦的太晶属性（太晶图标按属性取 tera_{type}.png；引擎值为英文需转中文文件名） */
function teraTypeOf(req: RequestChoice, slotOrdinal: number): string | undefined {
  const mon = (req.side?.pokemon ?? []).filter((p) => p.active)[slotOrdinal];
  const t = mon?.teraType;
  if (!t) return undefined;
  return TYPE_ZH[t] ?? (t === "Stellar" ? "星晶" : t);
}

/** 被迫换人（多槽）：forceSwitch 每个槽位一条 switch/pass，带替补 HP% 与状态提示。 */
function ForceSwitchChoice(props: {
  req: RequestChoice;
  dex: ReturnType<typeof dexFor>;
  onChoose: (c: string) => void;
}): JSX.Element {
  const { req, dex, onChoose } = props;
  const needs = (req.forceSwitch ?? []).map((n, i) => ({ n: !!n, i })).filter((x) => x.n);
  const benchOf = (req.side?.pokemon ?? [])
    .map((p, i) => ({ p, i, cond: parseCondInfo(p.condition) }))
    .filter((x) => !x.p.active && !x.cond.fainted);
  const [sel, setSel] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setSel({});
    setSubmitted(false);
  }, [req]);

  const choosable = needs.slice(0, benchOf.length);
  const passCount = needs.length - choosable.length;

  const allChosen = choosable.every((x) => sel[x.i] !== undefined);
  const submit = () => {
    const parts = needs.map((x) => {
      const pick = sel[x.i];
      return pick === undefined ? "pass" : `switch ${pick + 1}`;
    });
    setSubmitted(true);
    onChoose(parts.join(", "));
  };

  if (benchOf.length === 0) {
    return (
      <div className="switch-grid">
        <b>没有可换上的宝可梦了</b>
        <button className="primary" onClick={() => onChoose(needs.map(() => "pass").join(", "))}>
          放弃行动（pass）
        </button>
      </div>
    );
  }

  return (
    <div className="switch-grid">
      <div className="force-switch-banner">
        🚨 请选择换上场的宝可梦{needs.length > 1 ? `（需补 ${needs.length} 位）` : ""}
        {passCount > 0 && <span className="muted">（替补不足：{passCount} 个空位将自动跳过）</span>}
      </div>
      {choosable.map((x, ordinal) => (
        <div key={x.i} className="order-slot">
          <div className="slot-head">
            <b>{choosable.length > 1 ? `第 ${ordinal + 1} 个空位` : "换上替补"}</b>
          </div>
          <div className="switch-row">
            {benchOf.map((b) => (
              <button
                key={b.i}
                className={"mini switch-mon-btn" + (sel[x.i] === b.i ? " on" : "")}
                onClick={() =>
                  setSel((prev) => {
                    const next = { ...prev };
                    for (const k of Object.keys(next))
                      if (next[Number(k)] === b.i) delete next[Number(k)];
                    next[x.i] = b.i;
                    return next;
                  })
                }
              >
                <span>{zhDetails(b.p.details, dex)}</span>
                <span className="sm-hp">{b.cond.pct}%</span>
                {b.cond.status && (
                  <span className="sm-st">
                    {STATUS_ICON[b.cond.status] ?? STATUS_ZH[b.cond.status]}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button
        className="primary submit-order-btn"
        disabled={!allChosen || submitted}
        onClick={submit}
      >
        {submitted ? "已确认，等待结算…" : "确认换人"}
      </button>
    </div>
  );
}

/** 上阵顺序（1 基编号）：按出招顺序排列上阵成员；须选满才能确认（引擎要求完整 pickedTeamSize） */
function TeamPreviewChoice(props: {
  req: RequestChoice;
  dex: ReturnType<typeof dexFor>;
  onChoose: (order: number[]) => void;
}): JSX.Element {
  const { req, dex, onChoose } = props;
  const [order, setOrder] = useState<number[]>([]);
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    setOrder([]);
    setSubmitted(false);
  }, [req]);
  const mons = req.side.pokemon;
  const max = req.maxChosenTeamSize ?? mons.length;
  return (
    <div className="tp-grid">
      <b>
        上阵预览（{order.length}/{max}，按出招顺序点击）：
      </b>
      {mons.map((p, i) => {
        const pos = order.indexOf(i);
        return (
          <button
            key={p.ident}
            className={pos >= 0 ? "on" : ""}
            disabled={submitted}
            onClick={() => {
              const next =
                pos >= 0
                  ? order.filter((x) => x !== i)
                  : order.length >= max
                    ? order
                    : [...order, i];
              setOrder(next);
            }}
          >
            {pos >= 0 ? `${pos + 1}. ` : ""}
            {zhDetails(p.details, dex)}
          </button>
        );
      })}
      <button
        className="primary submit-order-btn"
        disabled={order.length !== max || submitted}
        onClick={() => {
          setSubmitted(true);
          onChoose(order.map((i) => i + 1));
        }}
      >
        {submitted ? "已确认，等待对手…" : "确认上阵"}
      </button>
    </div>
  );
}

function describeChoice(
  c: SlotChoice,
  moves: Array<{ move: string; id: string }>,
  dex: Dex,
  doubles: boolean,
  mechSel?: string | undefined,
  foeMons?: FieldMonMeta[],
  allyMons?: FieldMonMeta[],
): string {
  if (c.kind === "switch") return "换人";
  const m = moves[c.moveIdx];
  const name = m ? zhMoveName(dex, m.id, m.move) : "";
  const mech =
    mechSel === "terastallize"
      ? "（太晶）"
      : mechSel === "dynamax"
        ? "（极巨）"
        : mechSel === "mega"
          ? "（超级进化）"
          : mechSel === "zmove"
            ? "（Z）"
            : "";
  let target = "";
  if (doubles && c.target !== undefined) {
    const idx = Math.abs(c.target) - 1;
    const list = c.target > 0 ? foeMons : allyMons;
    const monName = list?.[idx]?.nameZh;
    const pos = `${c.target > 0 ? "对手" : "己方"}${idx === 0 ? "左" : "右"}`;
    target = ` → ${monName ? `${pos}·${monName}` : pos}`;
  }
  return name + mech + target;
}

/** 智能目标缺省值：优先指向存活对手槽（左槽阵亡时自动指向右槽），队友招式指向同伴 */
function smartDefaultTarget(
  target: string | undefined,
  slotOrdinal: number,
  foeMons: FieldMonMeta[],
): number | undefined {
  if (!target) return undefined;
  if (target === "adjacentAlly") return slotOrdinal === 0 ? -2 : -1;
  if (target === "adjacentAllyOrSelf") return slotOrdinal === 0 ? -1 : -2;
  if (foeMons[0]?.fainted && foeMons[1] && !foeMons[1].fainted) return 2;
  return 1;
}

function zhDetails(details: string, dex: Dex): string {
  // "Garchomp, L50, M" → 物种段转中文名（其余保留）
  const seg = details.split(",")[0]?.trim() ?? "";
  const rest = details.includes(",") ? details.slice(details.indexOf(",")) : "";
  const id = seg.toLowerCase().replace(/ /g, "-");
  return (speciesView(dex, id)?.zhName ?? seg) + rest;
}

export function zhNameOf(dex: Dex, speciesId: string): string {
  return speciesView(dex, speciesId)?.zhName ?? speciesId;
}

function zhMoveName(dex: Dex, id: string, fallback: string): string {
  return moveView(dex, id)?.zhName ?? fallback;
}
