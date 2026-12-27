/**
 * Showdown ↔ PokéTools 跨子域实体解析桥（data/bridge.ts）：
 * 将引擎侧 PokemonSet（无连字符 Showdown id + 英文形态/特性/道具/招式/性格）
 * 映射到静态 v2-compact 数据库的 species_id / form_id / move_id 及中文口径 payload，
 * 供 DamageQuickCheck 等跨引擎场景复用。
 */
import type { PokemonSet } from "../engine-adapter";
import { table, type Row } from "./core";
import { abilityView, dexFor, itemView, moveView, speciesView } from "./index";

export const toShowdownId = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export interface CalcSidePayload {
  species_id: number;
  form_id: number | undefined;
  level: number;
  nature: string;
  evs: Partial<Record<"hp" | "atk" | "def" | "spa" | "spd" | "spe", number>>;
  ivs: Partial<Record<"hp" | "atk" | "def" | "spa" | "spd" | "spe", number>>;
  ability: string;
  item: string;
}

export interface CalcSideBridgeResult {
  nameZh: string;
  payload: CalcSidePayload;
  moveIds: Array<number | null>;
  moveNamesZh: string[];
}

/** 将 Showdown 形态 id（含无连字符及特殊后缀）解析为 PokeAPI species_id + form 行。 */
function resolveForm(
  speciesText: string,
  dex: ReturnType<typeof dexFor>,
  forms: Row[],
  speciesRows: Row[],
): { speciesId: number; form: Row | undefined; nameZh: string } {
  const full = (speciesText || "").toLowerCase();
  const rawId = toShowdownId(full);
  const rawSp = dex.species.get(speciesText);
  const spView = speciesView(dex, rawSp.exists ? rawSp.id : full);

  // Showdown 形态 id（如 calyrexshadow / urshifurapidstrike / indeedeef / ogerponwellspring /
  // necrozmaduskmane / mausholdfour）→ PokeAPI forms.identifier（带连字符与专属后缀）
  const formCandidates: string[] = [rawId];
  if (rawSp.exists) {
    const spId = toShowdownId(rawSp.id);
    if (spId && !formCandidates.includes(spId)) formCandidates.push(spId);
    const baseId = toShowdownId(rawSp.baseSpecies || rawSp.name);
    const formeId = toShowdownId(rawSp.forme || "");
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
    forms.find((f) => formCandidates.includes(toShowdownId(f.identifier || ""))) ??
    undefined;
  let speciesId: number;
  if (form) {
    speciesId = form.species_id;
  } else {
    const sp =
      (rawSp.exists && rawSp.num > 0 ? speciesRows.find((s) => s.id === rawSp.num) : undefined) ??
      speciesRows.find(
        (s) => s.identifier === full || toShowdownId(s.identifier || "") === rawId,
      ) ??
      (spView ? speciesRows.find((s) => s.name_zh === spView.zhName) : undefined);
    if (!sp) throw new Error(`未识别宝可梦：${spView?.zhName ?? speciesText}`);
    speciesId = sp.id;
    form = forms.find((f) => f.species_id === speciesId && f.is_default) ?? undefined;
  }
  return { speciesId, form, nameZh: spView?.zhName ?? speciesText };
}

/** PokemonSet（引擎形态）→ calcBatch side payload；支持非默认形态（无连字符 Showdown id）
 *  与特性/道具/招式中文转换。 */
export async function setToCalcSide(
  set: PokemonSet,
  dex: ReturnType<typeof dexFor>,
): Promise<CalcSideBridgeResult> {
  const [forms, speciesRows, moves, natures] = await Promise.all([
    table("forms"),
    table("species"),
    table("moves"),
    table("natures"),
  ]);
  const { speciesId, form, nameZh } = resolveForm(set.species, dex, forms, speciesRows);

  let nature = (set.nature || "Serious").toLowerCase();
  if (!natures.some((n) => n.identifier === nature)) {
    const byZh = natures.find((n) => n.name_zh === set.nature);
    if (byZh) nature = byZh.identifier;
  }

  // 特性与道具：Showdown 存英文名，damage.ts 中文表按简体中文名匹配
  const abilityZh = set.ability
    ? (abilityView(dex, toShowdownId(set.ability))?.zhName ?? set.ability)
    : "";
  const itemZh = set.item ? (itemView(dex, toShowdownId(set.item))?.zhName ?? set.item) : "";

  const resolveMove = (mv: string): { id: number | null; zh: string } => {
    if (!mv) return { id: null, zh: "" };
    const mvId = toShowdownId(mv);
    const mvZh = moveView(dex, mvId)?.zhName ?? mv;
    const m = moves.find(
      (x) =>
        x.name_zh === mvZh ||
        x.name_zh === mv ||
        x.name_en === mv ||
        x.identifier === mv.toLowerCase() ||
        toShowdownId(x.identifier || "") === mvId,
    );
    return { id: m ? m.id : null, zh: m?.name_zh ?? mvZh };
  };

  const resolvedMoves = set.moves.map(resolveMove);
  return {
    nameZh,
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
