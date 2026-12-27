/* DamageQuickCheck（RM-06）：上阵预览页内嵌伤害速查——双方首位互算 4 招，
 * 直接复用 data/calc.ts 的 calcBatch（与计算器同一领域实现，无引擎/网络）。
 * Showdown 英文特性/道具/物种/招式统一经 data 层视图转为中文后送入中文伤害引擎。 */
import { useEffect, useMemo, useState } from "react";
import type { PokemonSet } from "../engine-adapter";
import { table } from "../data/core";
import { calcBatch } from "../data/calc";
import { abilityView, dexFor, itemView, moveView, speciesView } from "../data";
import { koTextFromKo } from "../components/format";

type Phase = "idle" | "loading" | "done" | "error";

interface SideRow {
  /** 行归属方：镜像局（双方同一只）时两行 name 相同，React key 需 side 前缀去重（F-17） */
  side: "p1" | "p2";
  name: string;
  results: Array<{ move: string; text: string; cls: string }>;
}

const toId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** PokemonSet（引擎形态）→ calcBatch side payload；支持非默认形态（无连字符 Showdown id）
 *  与特性/道具/招式中文转换。导出供单测回归。 */
export async function setToCalcSide(set: PokemonSet, dex: ReturnType<typeof dexFor>) {
  const [forms, speciesRows, moves, natures] = await Promise.all([
    table("forms"),
    table("species"),
    table("moves"),
    table("natures"),
  ]);
  const full = (set.species || "").toLowerCase();
  const rawId = toId(full);
  const rawSp = dex.species.get(set.species);
  const spView = speciesView(dex, rawSp.exists ? rawSp.id : full);

  // Showdown 形态 id（如 calyrexshadow / urshifurapidstrike / indeedeef / ogerponwellspring /
  // necrozmaduskmane / mausholdfour）→ PokeAPI forms.identifier（带连字符与专属后缀）
  const formCandidates: string[] = [rawId];
  if (rawSp.exists) {
    const spId = toId(rawSp.id);
    if (spId && !formCandidates.includes(spId)) formCandidates.push(spId);
    const baseId = toId(rawSp.baseSpecies || rawSp.name);
    const formeId = toId(rawSp.forme || "");
    if (formeId) {
      if (formeId === "f") formCandidates.push(`${baseId}female`);
      else if (formeId === "m") formCandidates.push(`${baseId}male`);
      else if (formeId === "duskmane") formCandidates.push(`${baseId}dusk`);
      else if (formeId === "dawnwings") formCandidates.push(`${baseId}dawn`);
      else if (formeId === "four") formCandidates.push(`${baseId}familyoffour`);
      else if (formeId === "three") formCandidates.push(`${baseId}familyofthree`);
      // 厄诡椪面具形态：ogerponwellspring → ogerpon-wellspring-mask
      formCandidates.push(`${spId}mask`);
      formCandidates.push(`${baseId}${formeId}`);
    }
  }

  let form =
    forms.find((f) => (f.identifier || "") === full) ??
    forms.find((f) => formCandidates.includes(toId(f.identifier || ""))) ??
    undefined;
  let speciesId: number;
  if (form) {
    speciesId = form.species_id;
  } else {
    const sp =
      (rawSp.exists && rawSp.num > 0 ? speciesRows.find((s) => s.id === rawSp.num) : undefined) ??
      speciesRows.find((s) => s.identifier === full || toId(s.identifier || "") === rawId) ??
      (spView ? speciesRows.find((s) => s.name_zh === spView.zhName) : undefined);
    if (!sp) throw new Error(`未识别宝可梦：${spView?.zhName ?? set.species}`);
    speciesId = sp.id;
    form = forms.find((f) => f.species_id === speciesId && f.is_default) ?? undefined;
  }
  let nature = (set.nature || "Serious").toLowerCase();
  if (!natures.some((n) => n.identifier === nature)) {
    const byZh = natures.find((n) => n.name_zh === set.nature);
    if (byZh) nature = byZh.identifier;
  }
  // 特性与道具：Showdown 存英文名，damage.ts 中文表按简体中文名匹配
  const abilityZh = set.ability ? (abilityView(dex, toId(set.ability))?.zhName ?? set.ability) : "";
  const itemZh = set.item ? (itemView(dex, toId(set.item))?.zhName ?? set.item) : "";
  const resolveMove = (mv: string): { id: number | null; zh: string } => {
    if (!mv) return { id: null, zh: "" };
    const mvId = toId(mv);
    const mvZh = moveView(dex, mvId)?.zhName ?? mv;
    const m = moves.find(
      (x) =>
        x.name_zh === mvZh ||
        x.name_zh === mv ||
        x.name_en === mv ||
        x.identifier === mv.toLowerCase() ||
        toId(x.identifier || "") === mvId,
    );
    return { id: m ? m.id : null, zh: m?.name_zh ?? mvZh };
  };
  const resolvedMoves = set.moves.map(resolveMove);
  return {
    nameZh: spView?.zhName ?? set.species,
    payload: {
      species_id: speciesId,
      form_id: form?.id,
      level: set.level ?? 50,
      nature,
      evs: set.evs || {},
      ivs: set.ivs || {},
      ability: abilityZh,
      item: itemZh,
    },
    moveIds: resolvedMoves.map((m) => m.id),
    moveNamesZh: resolvedMoves.map((m) => m.zh),
  };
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

  return (
    <div className="dqc-block">
      <button className="pkt-btn pkt-btn-sm" onClick={() => setOpen(!open)}>
        {open ? "▾" : "▸"} 伤害速查（双方首发互算：{p1LeadZh} vs {p2LeadZh}）
      </button>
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
