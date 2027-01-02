import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useApp } from "../store";
import { dexFor, itemView, moveView, speciesView, TYPE_ZH } from "../../data";
import { BattleSession } from "../../engine-adapter";
import type { PokemonSet } from "../../engine-adapter";
import { validateTeam } from "../../team/showdown";
import { speciesLabel } from "../data/roster";
import { spriteUrl } from "../sprites";
import { DamageQuickCheck } from "../DamageQuickCheck";

/** 上阵预览（FR-06）：按赛制 6 选 4 / 6 选 3 的**有序**上阵选择（点击顺序 = 上阵顺位，
 * 上移/下移调整）+ OTS 信息展示 + 开局。顺位语义：单打第 1 只 = 首发、双打前 2 只 = 首发、
 * 末位存活者 = 索罗亚克幻觉伪装目标（按顺位打包发送引擎）。 */
export function PreviewPage(): JSX.Element {
  const format = useApp((s) => s.format);
  const [aiB, setAiB] = useState(false); // RM-04：阵营 B 由随机 AI 托管
  const teams = useApp((s) => s.teams);
  const picks = useApp((s) => s.picks);
  const togglePick = useApp((s) => s.togglePick);
  const movePick = useApp((s) => s.movePick);
  const setPicks = useApp((s) => s.setPicks);
  const attachSession = useApp((s) => s.attachSession);
  const go = useApp((s) => s.go);

  const maxPick = useMemo(() => {
    if (!format) return 4;
    if (format.id.includes("bss")) return 3;
    if (format.gameType === "双打" && format.pick === "自定义") return 6;
    if (format.gameType === "双打") return 4;
    if (format.pick === "自定义") return 6; // 自由对战整队（无上限语义按 6 展示）
    return 6;
  }, [format]);

  if (!format) {
    return (
      <div className="page">
        <h1>上阵预览</h1>
        <p className="muted">请先选择赛制。</p>
      </div>
    );
  }

  const leadCount = format.gameType === "双打" ? 2 : 1;
  const dex = dexFor(format.mod);

  const start = async () => {
    // 有序上阵子集（按顺位打包发送引擎）
    const p1 = pickSets(teams.A.sets, picks.p1);
    const p2 = pickSets(teams.B.sets, picks.p2);
    // 引擎条款校验（Min Team Size 是注册要求：上阵子集按本局上阵数放行）
    const [ok1, ok2] = await Promise.all([
      validatePickedSubset(format.id, pickSets(teams.A.sets, picks.p1)),
      validatePickedSubset(format.id, pickSets(teams.B.sets, picks.p2)),
    ]);
    if (!ok1.ok || !ok2.ok) {
      alert(`上阵阵容校验未通过：\n${[...ok1.errors, ...ok2.errors].join("\n")}`);
      return;
    }
    // 显式种子：回放需要确定性复现（引擎自选种子不可回收）
    const seed: [number, number, number, number] = [
      Math.floor(Math.random() * 0x10000),
      Math.floor(Math.random() * 0x10000),
      Math.floor(Math.random() * 0x10000),
      Math.floor(Math.random() * 0x10000),
    ];
    const session = new BattleSession({
      formatid: format.id,
      teams: { p1, p2 },
      names: { p1: "阵营 A", p2: "阵营 B" },
      seed,
      // 上阵直通：sets 已按顺位排列，team 指令发恒等序列即保持顺位语义
      previewOrder: {
        p1: p1.map((_, i) => i + 1),
        p2: p2.map((_, i) => i + 1),
      },
    });
    if (aiB) session.enableAI("p2"); // RM-04
    attachSession(session, { p2: aiB });
    await session.start();
    void recordSeed(session);
  };

  const readyToStart = picks.p1.length === maxPick && picks.p2.length === maxPick;

  return (
    <div className="page page-preview">
      <div className="page-head-row">
        <h1>
          上阵预览 ·{" "}
          <span className="muted">
            {format.zhName}（{maxPick === 3 ? "6 选 3" : maxPick === 4 ? "6 选 4" : "整队"}）
          </span>
        </h1>
        <div className="grow" />
        <button onClick={() => go("team")}>返回队伍编辑</button>
        <label className="anim-toggle">
          <input type="checkbox" checked={aiB} onChange={(e) => setAiB(e.target.checked)} />
          🤖 阵营 B 由 AI 操控
        </label>
        <button className="primary" disabled={!readyToStart} onClick={() => void start()}>
          {readyToStart
            ? "⚔ 开始对战（OTS：双方阵容互见）"
            : `请选满双方上阵阵容（A ${picks.p1.length}/${maxPick} · B ${picks.p2.length}/${maxPick}）`}
        </button>
      </div>
      <DamageQuickCheck
        p1={pickSets(teams.A.sets, picks.p1)}
        p2={pickSets(teams.B.sets, picks.p2)}
        mod={format.mod}
      />
      <p className="muted pick-hint">
        点击顺序即上阵顺位：{format.gameType === "双打" ? "前 2 只为首发" : "第 1 只为首发"}
        ；顺位末位存活者将作为索罗亚克「幻觉」的伪装目标。
      </p>
      <div className="preview-grid">
        {(["A", "B"] as const).map((k) => {
          const side = k === "A" ? "p1" : "p2";
          const sets = teams[k].sets;
          return (
            <div key={k} className={"preview-side side-" + side}>
              <div className="preview-side-head">
                <h2>
                  阵营 {k}（本局上阵 {picks[side].length}/{maxPick}
                  <span className="muted"> · 已注册 {sets.length} 只</span>）
                </h2>
                <div className="preview-side-ops">
                  {sets.length > 0 && (
                    <button
                      type="button"
                      className="mini"
                      onClick={() => {
                        const count = Math.min(maxPick, sets.length);
                        setPicks(
                          side,
                          Array.from({ length: count }, (_, idx) => idx),
                        );
                      }}
                    >
                      默认顺位
                    </button>
                  )}
                  {picks[side].length > 0 && (
                    <button type="button" className="mini" onClick={() => setPicks(side, [])}>
                      清空
                    </button>
                  )}
                </div>
              </div>
              <div className="pv-slots-wrap">
                <div className="pv-slots-group">
                  <div className="pv-slots-label">
                    首发（{Math.min(picks[side].length, leadCount)}/{leadCount}）
                  </div>
                  <div className="pv-slots-row">
                    {Array.from({ length: leadCount }, (_, slotIdx) => {
                      const setIdx = picks[side][slotIdx];
                      const set = setIdx !== undefined ? sets[setIdx] : undefined;
                      if (setIdx === undefined || !set) {
                        return (
                          <div key={`lead-${slotIdx}`} className="pv-slot-card is-lead is-empty">
                            <span className="pv-slot-num">{slotIdx + 1}</span>
                            <span className="pv-slot-empty-txt">点击下方选入首发</span>
                          </div>
                        );
                      }
                      const slotSp = speciesView(dex, set.species);
                      const slotRawSp = dex.species.get(slotSp?.id ?? set.species);
                      const slotIcon = slotRawSp.exists
                        ? spriteUrl(slotRawSp.spriteid, { dex: true })
                        : null;
                      return (
                        <div key={`lead-${setIdx}`} className="pv-slot-card is-lead">
                          <span className="pv-slot-num">{slotIdx + 1}</span>
                          {slotIcon && (
                            <img
                              className="pv-slot-sprite"
                              src={slotIcon}
                              alt=""
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = "none";
                              }}
                            />
                          )}
                          <span className="pv-slot-name">{speciesLabel(dex, set.species)}</span>
                          <span className="pv-slot-ops">
                            <button
                              type="button"
                              className="pv-slot-btn"
                              disabled={slotIdx === 0}
                              title="前移"
                              onClick={() => movePick(side, setIdx, -1)}
                            >
                              ‹
                            </button>
                            <button
                              type="button"
                              className="pv-slot-btn"
                              disabled={slotIdx >= picks[side].length - 1}
                              title="后移"
                              onClick={() => movePick(side, setIdx, 1)}
                            >
                              ›
                            </button>
                            <button
                              type="button"
                              className="pv-slot-btn is-remove"
                              title="移出上阵"
                              onClick={() => togglePick(side, setIdx, maxPick)}
                            >
                              ×
                            </button>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {maxPick > leadCount && (
                  <div className="pv-slots-group">
                    <div className="pv-slots-label">
                      后排（{Math.max(0, picks[side].length - leadCount)}/{maxPick - leadCount}）
                    </div>
                    <div className="pv-slots-row">
                      {Array.from({ length: maxPick - leadCount }, (_, offset) => {
                        const slotIdx = leadCount + offset;
                        const setIdx = picks[side][slotIdx];
                        const set = setIdx !== undefined ? sets[setIdx] : undefined;
                        if (setIdx === undefined || !set) {
                          return (
                            <div key={`back-${slotIdx}`} className="pv-slot-card is-empty">
                              <span className="pv-slot-num">{slotIdx + 1}</span>
                              <span className="pv-slot-empty-txt">替补空位</span>
                            </div>
                          );
                        }
                        const slotSp = speciesView(dex, set.species);
                        const slotRawSp = dex.species.get(slotSp?.id ?? set.species);
                        const slotIcon = slotRawSp.exists
                          ? spriteUrl(slotRawSp.spriteid, { dex: true })
                          : null;
                        return (
                          <div key={`back-${setIdx}`} className="pv-slot-card">
                            <span className="pv-slot-num">{slotIdx + 1}</span>
                            {slotIcon && (
                              <img
                                className="pv-slot-sprite"
                                src={slotIcon}
                                alt=""
                                onError={(e) => {
                                  (e.target as HTMLImageElement).style.display = "none";
                                }}
                              />
                            )}
                            <span className="pv-slot-name">{speciesLabel(dex, set.species)}</span>
                            <span className="pv-slot-ops">
                              <button
                                type="button"
                                className="pv-slot-btn"
                                disabled={slotIdx === 0}
                                title="前移"
                                onClick={() => movePick(side, setIdx, -1)}
                              >
                                ‹
                              </button>
                              <button
                                type="button"
                                className="pv-slot-btn"
                                disabled={slotIdx >= picks[side].length - 1}
                                title="后移"
                                onClick={() => movePick(side, setIdx, 1)}
                              >
                                ›
                              </button>
                              <button
                                type="button"
                                className="pv-slot-btn is-remove"
                                title="移出上阵"
                                onClick={() => togglePick(side, setIdx, maxPick)}
                              >
                                ×
                              </button>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              <div className="preview-list">
                {sets.map((s, i) => {
                  const sp = speciesView(dex, s.species);
                  const rawSp = dex.species.get(sp?.id ?? s.species);
                  const iconUrl = rawSp.exists ? spriteUrl(rawSp.spriteid, { dex: true }) : null;
                  const order = picks[side].indexOf(i);
                  const on = order >= 0;
                  const isLead = on && order < leadCount;
                  const moveNames = (s.moves ?? [])
                    .filter(Boolean)
                    .map((m) => moveView(dex, m)?.zhName ?? m)
                    .join(" · ");
                  return (
                    <button
                      key={i}
                      className={"preview-mon" + (on ? " on" : "") + (isLead ? " is-lead" : "")}
                      onClick={() => togglePick(side, i, maxPick)}
                    >
                      <span className="name">
                        {on && (
                          <span className={"pick-role " + (isLead ? "role-lead" : "role-back")}>
                            {order + 1}·{isLead ? "首发" : "替补"}
                          </span>
                        )}
                        {iconUrl && (
                          <img
                            className="pv-thumb"
                            src={iconUrl}
                            alt=""
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = "none";
                            }}
                          />
                        )}
                        <span className="pv-name-txt">{speciesLabel(dex, s.species)}</span>
                      </span>
                      <span className="pv-types">
                        {(sp?.types ?? []).map((t: string) => {
                          const zh = TYPE_ZH[t] ?? t;
                          return (
                            <span
                              key={t}
                              className="pv-type-chip"
                              style={{ "--t-bg": `var(--type-${zh})` } as CSSProperties}
                            >
                              {zh}
                            </span>
                          );
                        })}
                      </span>
                      <span className="muted pv-item">
                        {s.item ? (itemView(dex, s.item)?.zhName ?? s.item) : "无道具"}
                      </span>
                      <span className="muted pv-moves" title={moveNames}>
                        {moveNames}
                      </span>
                      <span className="pick-ops" role="group" aria-label="顺位调整">
                        {on && (
                          <span
                            className="pick-ops-inner"
                            onClick={(e) => e.stopPropagation()}
                            role="group"
                          >
                            <button
                              className="mini"
                              disabled={order === 0}
                              onClick={() => movePick(side, i, -1)}
                              title="上移顺位"
                            >
                              ↑
                            </button>
                            <button
                              className="mini"
                              disabled={order === picks[side].length - 1}
                              onClick={() => movePick(side, i, 1)}
                              title="下移顺位"
                            >
                              ↓
                            </button>
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
                {sets.length === 0 && <p className="muted">队伍为空，请先在队伍编辑添加。</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** 有序上阵子集（点击顺序 = 顺位，不再排序） */
function pickSets(sets: PokemonSet[], picked: number[]): PokemonSet[] {
  if (picked.length === 0) return sets;
  return picked.map((i) => sets[i]).filter((x): x is PokemonSet => !!x);
}

/** 引擎条款校验（上阵子集）：忽略 Min Team Size（注册语义）与 bring at least（由本局上阵数把关） */
async function validatePickedSubset(
  formatId: string,
  sets: PokemonSet[],
): Promise<{ ok: boolean; errors: string[] }> {
  const r = await validateTeam(formatId, sets);
  if (r.ok) return r;
  const errors = r.errors.filter((e) => !e.includes("队伍至少需要"));
  return { ok: errors.length === 0, errors };
}

async function recordSeed(session: BattleSession): Promise<void> {
  // 开局即把会话桥到 store 快照流（BattleView 订阅）
  const { useApp: app } = await import("../store");
  const push = app.getState().pushSnapshot;
  session.subscribe(push);
}
