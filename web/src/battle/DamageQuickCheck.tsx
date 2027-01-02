/* DamageQuickCheck（RM-06）：上阵预览页内嵌伤害速查——双方首位互算 4 招，
 * 直接复用 data/calc.ts 的 calcBatch（与计算器同一领域实现，无引擎/网络）。
 * Showdown 英文特性/道具/物种/招式统一经 data/bridge.ts 转为中文后送入中文伤害引擎。 */
import { useEffect, useMemo, useState } from "react";
import { navigate } from "../lib/router";
import { toast } from "../components/toast";
import { useWorkspace, type PendingCalcDraft } from "../state/workspace";
import type { PokemonSet } from "../engine-adapter";
import { calcBatch } from "../data/calc";
import { dexFor, speciesView, TYPE_ZH } from "../data";
import { setToCalcSide } from "../data/bridge";
import { koTextFromKo } from "../components/format";

export { setToCalcSide } from "../data/bridge";

type Phase = "idle" | "loading" | "done" | "error";

interface SideRow {
  /** 行归属方：镜像局（双方同一只）时两行 name 相同，React key 需 side 前缀去重（F-17） */
  side: "p1" | "p2";
  name: string;
  results: Array<{ move: string; text: string; cls: string }>;
}

interface BatchMoveRes {
  error?: string;
  pct_min?: number;
  pct_max?: number;
  min?: number;
  max?: number;
  ko?: Parameters<typeof koTextFromKo>[0];
}

function resultLine(
  r: BatchMoveRes | null | undefined,
  move: string,
): {
  move: string;
  text: string;
  cls: string;
} {
  if (!r || r.error) return { move, text: "无法计算", cls: "muted" };
  if (r.pct_max === 0) return { move, text: "没有效果…", cls: "muted" };
  const koTxt = koTextFromKo(r.ko);
  return {
    move,
    text: `${r.min}~${r.max}（${r.pct_min}%~${r.pct_max}%）${koTxt ? "，" + koTxt : ""}`,
    cls: (r.pct_max ?? 0) >= 100 ? "dqc-ko" : "",
  };
}

export function DamageQuickCheck({
  p1,
  p2,
  mod = "gen9",
}: {
  p1: PokemonSet[];
  p2: PokemonSet[];
  mod?: string | undefined;
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [err, setErr] = useState("");
  const [rows, setRows] = useState<SideRow[]>([]);
  const dex = useMemo(() => dexFor(mod), [mod]);

  const leadKey = `${p1[0]?.species ?? ""}|${p2[0]?.species ?? ""}`;
  useEffect(() => {
    setPhase("idle");
    setRows([]);
    setErr("");
  }, [leadKey]);

  if (p1.length === 0 || p2.length === 0) return null;

  const p1LeadZh = speciesView(dex, p1[0]!.species)?.zhName ?? p1[0]!.species;
  const p2LeadZh = speciesView(dex, p2[0]!.species)?.zhName ?? p2[0]!.species;

  async function run(): Promise<void> {
    setPhase("loading");
    setErr("");
    try {
      const a = await setToCalcSide(p1[0]!, dex);
      const b = await setToCalcSide(p2[0]!, dex);
      const resp = await calcBatch({
        attacker: a.payload,
        defender: b.payload,
        moves: {
          atk: a.moveIds.map((id) => (id ? { id } : null)),
          dfd: b.moveIds.map((id) => (id ? { id } : null)),
        },
      });
      const atkRows = (resp.atk.results as BatchMoveRes[]).map((r, i) =>
        resultLine(r, a.moveNamesZh[i] || ""),
      );
      const dfdRows = (resp.dfd.results as BatchMoveRes[]).map((r, i) =>
        resultLine(r, b.moveNamesZh[i] || ""),
      );
      setRows([
        { side: "p1", name: `阵营 A ${a.nameZh} → 阵营 B ${b.nameZh}`, results: atkRows },
        { side: "p2", name: `阵营 B ${b.nameZh} → 阵营 A ${a.nameZh}`, results: dfdRows },
      ]);
      setPhase("done");
    } catch (e) {
      setErr(String((e as Error).message || e));
      setPhase("error");
    }
  }

  async function openInFullCalc(): Promise<void> {
    try {
      const [a, b] = await Promise.all([setToCalcSide(p1[0]!, dex), setToCalcSide(p2[0]!, dex)]);
      const now = Date.now();
      const mapTera = (t: string | undefined): string | undefined => {
        if (!t) return undefined;
        return TYPE_ZH[t] ?? (t === "Stellar" ? "星晶" : t);
      };
      const toDraft = (
        side: "atk" | "dfd",
        res: Awaited<ReturnType<typeof setToCalcSide>>,
        set: PokemonSet,
      ): PendingCalcDraft => ({
        side,
        speciesId: res.payload.species_id,
        formId: res.payload.form_id,
        level: res.payload.level,
        nature: res.payload.nature,
        evs: res.payload.evs as Record<string, number>,
        ivs: res.payload.ivs as Record<string, number>,
        ability: res.payload.ability,
        item: res.payload.item,
        teraType: mapTera(set.teraType),
        moveIds: res.moveIds.map((id) => id ?? 0),
        createdAt: now,
      });
      useWorkspace.getState().setPendingCalcPair({
        atk: toDraft("atk", a, p1[0]!),
        dfd: toDraft("dfd", b, p2[0]!),
        createdAt: now,
      });
      navigate("#/calc");
    } catch (e) {
      toast(`无法跳转计算器：${String((e as Error).message || e)}`, "error");
    }
  }

  return (
    <div className="dqc-block">
      <div className="dqc-head-bar">
        <button className="pkt-btn pkt-btn-sm" onClick={() => setOpen(!open)}>
          {open ? "▾" : "▸"} 伤害速查（双方首发互算：{p1LeadZh} vs {p2LeadZh}）
        </button>
        <button
          type="button"
          className="pkt-btn pkt-btn-sm dqc-expand-btn"
          onClick={() => void openInFullCalc()}
          title="将双方首发完整配置带入伤害计算器"
        >
          在完整计算器中深度展开 ↗
        </button>
      </div>
      {open && (
        <div className="dqc-body">
          {phase === "idle" && (
            <button className="pkt-btn pkt-btn-sm primary" onClick={() => void run()}>
              计算（{p1LeadZh} vs {p2LeadZh}）
            </button>
          )}
          {phase === "loading" && <span className="muted">计算中…</span>}
          {phase === "error" && <span className="danger-text">速查失败：{err}</span>}
          {phase === "done" && (
            <>
              {rows.map((side) => (
                <div key={`${side.side}-${side.name}`} className="dqc-side">
                  <div className="dqc-head">{side.name}</div>
                  {side.results.map((r, i) => (
                    <div key={i} className="dqc-line">
                      <span className="dqc-move">{r.move || "—"}</span>
                      <span className={"dqc-val " + r.cls}>{r.text}</span>
                    </div>
                  ))}
                </div>
              ))}
              <div>
                <button className="mini" onClick={() => void run()}>
                  重新计算
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
