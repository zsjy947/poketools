/* 宝可梦详情页：种族值与实时能力值计算卡（地区详情与全国详情共用） */
import { useCallback, useMemo, useState } from "react";
import { STAT_KEYS, STAT_ZH } from "../../data/api";
import { statBarColor } from "../../components/format";

const ZERO_EV = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

export function StatCalculatorCard({
  id,
  baseStats,
  natures,
}: {
  id: string;
  baseStats: Record<string, number>;
  natures: any[];
}): JSX.Element {
  const [sc, setSc] = useState({
    level: 50,
    nature: "hardy",
    ev: { ...ZERO_EV } as Record<string, number>,
    iv: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } as Record<string, number>,
  });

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
    const b = baseStats;
    const L = sc.level;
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

  return (
    <div className="block" id={id}>
      <div className="page-head" style={{ marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>种族值与能力值</h3>
        <div className="spacer" />
        <span className="stat-lv-pills">
          {[50, 100].map((lv) => (
            <button
              key={lv}
              type="button"
              className={"stat-lv-pill" + (sc.level === lv ? " on" : "")}
              onClick={() => setSc((s) => ({ ...s, level: lv }))}
            >
              Lv.{lv}
            </button>
          ))}
        </span>
        <span className="stat-level-lbl">Lv.{sc.level}</span>
      </div>
      <input
        type="range"
        min={1}
        max={100}
        value={sc.level}
        onChange={(e) => setSc((s) => ({ ...s, level: Number(e.target.value) }))}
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
            {computedStats[k] != null && <span className="stat-actual">{computedStats[k]}</span>}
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
            onChange={(e) => setSc((s) => ({ ...s, nature: e.target.value }))}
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
              color: evSum > 510 ? "#d0392e" : "var(--muted)",
              fontWeight: evSum > 510 ? 700 : 400,
              marginLeft: "auto",
            }}
          >
            努力值合计 {evSum}/510{evSum > 510 ? "（已超上限）" : ""}
          </span>
          {evSum > 0 && (
            <button
              type="button"
              className="ev-quick-btn"
              onClick={() => setSc((s) => ({ ...s, ev: { ...ZERO_EV } }))}
            >
              清零
            </button>
          )}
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
                setSc((s) => ({ ...s, ev: { ...s.ev, [k]: v } }));
              }}
            />
            <button
              type="button"
              className="ev-quick-btn"
              title="一键设为 252 或 0"
              onClick={() =>
                setSc((s) => ({
                  ...s,
                  ev: { ...s.ev, [k]: s.ev[k] === 252 ? 0 : 252 },
                }))
              }
            >
              {sc.ev[k] === 252 ? "0" : "252"}
            </button>
            <span className="mini">个体值</span>
            <input
              type="number"
              className="pkt-input w96"
              min={0}
              max={31}
              value={sc.iv[k]}
              onChange={(e) => {
                const v = Math.max(0, Math.min(31, Number(e.target.value) || 0));
                setSc((s) => ({ ...s, iv: { ...s.iv, [k]: v } }));
              }}
            />
            <span className="mini result">
              = <b>{computedStats[k] ?? "—"}</b>
            </span>
          </div>
        ))}
      </details>
    </div>
  );
}
