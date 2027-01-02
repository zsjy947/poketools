/* 图鉴端点（自 data/pokemon.ts 拆出：games / dexEntries / nationalDex 及全国形态徽章） */
import { table, index, uniqueIndex, type Row } from "../core";
import { caughtMap } from "../../state/user";
import { FORM_MARKER_TO_SUFFIX, typeSort } from "./internal";

// ---- GET /api/games ----
export async function games(): Promise<any[]> {
  const gamesRows = (await table("games")).slice().sort((a, b) => a.sort - b.sort);
  const dexes = await table("regional_dexes");
  const entries = await table("dex_entries");
  const out = [];
  for (const gm of gamesRows) {
    let features: string[];
    try {
      features = JSON.parse(gm.features || "[]");
    } catch {
      features = [];
    }
    const myDexes = dexes
      .filter((d) => d.game_id === gm.id)
      .sort((a, b) => a.sort - b.sort)
      .map((d) => ({
        id: d.id,
        name_zh: d.name_zh,
        name_en: d.name_en,
        total: entries.filter((e) => e.dex_id === d.id).length,
      }));
    const row = Object.assign({}, gm);
    delete row.features;
    out.push(Object.assign(row, { features, dexes: myDexes }));
  }
  return out;
}

function compactGetHint(
  rows: Row[] | undefined,
  gameId: string,
  overrideSuffix: string,
): string | undefined {
  if (!rows || rows.length === 0) return undefined;
  const gameRows = rows.filter((r) => r.game === gameId);
  if (gameRows.length === 0) return undefined;

  let pool: Row[];
  if (overrideSuffix) {
    const matched = gameRows.filter(
      (r) => r.form && FORM_MARKER_TO_SUFFIX[String(r.form)] === overrideSuffix,
    );
    pool = matched.length > 0 ? matched : gameRows.filter((r) => !r.form);
  } else {
    const baseRows = gameRows.filter((r) => !r.form);
    pool = baseRows.length > 0 ? baseRows : gameRows;
  }
  const picked = pool.find((r) => String(r.location || r.method || "").trim()) ?? pool[0];
  if (!picked) return undefined;
  const loc = String(picked.location || "")
    .replace(/\s+/g, " ")
    .trim();
  const method = String(picked.method || "")
    .replace(/\s+/g, " ")
    .trim();
  const body = loc || method;
  if (!body) return undefined;
  const ver = String(picked.version_label || "").trim();
  const raw = ver && ver.length <= 6 && !body.startsWith(ver) ? `${ver}：${body}` : body;
  return raw.length > 32 ? `${raw.slice(0, 31)}…` : raw;
}

// ---- GET /api/dex/{dex_id} ----
export async function dexEntries(dexId: string, params?: any) {
  const p = params || {};
  const filter = p.filter || "all";
  const [dexById, gameById, ddfByDex, formById, allForms, spById, entriesByDex, gmBySp] =
    await Promise.all([
      uniqueIndex("regional_dexes", "id", (d) => d.id),
      uniqueIndex("games", "id", (g) => g.id),
      index("dex_default_forms", "dex_id", (r) => r.dex_id),
      uniqueIndex("forms", "id", (f) => f.id),
      table("forms"),
      uniqueIndex("species", "id", (s) => s.id),
      index("dex_entries", "dex_id", (e) => e.dex_id),
      index("get_methods", "species_id", (r) => r.species_id),
    ]);
  const dex = dexById.get(dexId);
  if (!dex) throw new Error("dex not found");
  const game = gameById.get(dex.game_id);
  const overrideMap = new Map((ddfByDex.get(dexId) || []).map((r) => [r.species_id, r.form_id]));
  const defaultFormMap = new Map<number, Row>();
  for (const f of allForms) {
    if (f.is_default) defaultFormMap.set(f.species_id, f);
  }
  const caught = caughtMap(dexId);
  const entryRows = (entriesByDex.get(dexId) || []).slice().sort((a, b) => a.ndex - b.ndex);
  const qLower = (p.q || "").trim().toLowerCase();
  let entries = entryRows.map((e) => {
    const sp = spById.get(e.species_id) || ({} as Row);
    const ofid = overrideMap.get(e.species_id);
    const frow = ofid ? formById.get(ofid) : defaultFormMap.get(e.species_id);
    const fid = ofid ? ofid : frow ? frow.id : 0;
    const tp = frow ? frow.types || "" : "";
    const bstVal = frow
      ? Number(frow.hp || 0) +
        Number(frow.atk || 0) +
        Number(frow.def || 0) +
        Number(frow.spa || 0) +
        Number(frow.spd || 0) +
        Number(frow.spe || 0)
      : 0;
    let overrideSuffix = "";
    if (ofid && frow) {
      const spIdent = String(sp.identifier || "");
      const fIdent = String(frow.identifier || "");
      if (spIdent && fIdent.startsWith(`${spIdent}-`)) {
        overrideSuffix = fIdent.slice(spIdent.length + 1);
      } else {
        const parts = fIdent.split("-");
        overrideSuffix = parts.length > 1 ? parts[parts.length - 1]! : "";
      }
    }
    const hint = compactGetHint(gmBySp.get(e.species_id), dex.game_id, overrideSuffix);
    const row: {
      ndex: number;
      species_id: number;
      name_zh: string;
      name_en: string;
      types: string;
      form_id: number;
      caught: boolean;
      bst?: number | undefined;
      get_hint?: string | undefined;
    } = {
      ndex: e.ndex,
      species_id: e.species_id,
      name_zh: sp.name_zh,
      name_en: sp.name_en,
      types: typeSort(tp),
      form_id: fid,
      caught: caught.get(e.species_id) || false,
    };
    if (bstVal > 0) row.bst = bstVal;
    if (hint) row.get_hint = hint;
    return row;
  });
  if (filter === "caught") entries = entries.filter((e) => e.caught);
  else if (filter === "uncaught") entries = entries.filter((e) => !e.caught);
  if (p.type) entries = entries.filter((e) => e.types.split(",").includes(p.type));
  if (qLower) {
    entries = entries.filter((e) =>
      qLower.includes
        ? (e.name_zh || "").toLowerCase().includes(qLower) ||
          (e.name_en || "").toLowerCase().includes(qLower) ||
          qLower === String(e.ndex)
        : true,
    );
  }
  return {
    id: dex.id,
    name_zh: dex.name_zh,
    name_en: dex.name_en,
    game_id: dex.game_id,
    game_zh: game ? game.name_zh : null,
    total: entries.length,
    entries,
  };
}

// ---- GET /api/national（全国图鉴：1025 物种全量形态，物种级收集） ----
export type FormBadge = "region" | "mega" | "gmax" | "cosmetic";
const REGION_SUFFIXES = ["alola", "galar", "hisui", "paldea"];
const NATIONAL_COSMETIC_BASE = 900000; // build_db 合成外观形态行起点

export function nationalFormBadges(forms: Row[]): FormBadge[] {
  const out = new Set<FormBadge>();
  for (const f of forms) {
    const ident = f.identifier || "";
    if (f.is_mega === 1 || ident.endsWith("-primal")) out.add("mega");
    if (ident.endsWith("-gmax")) out.add("gmax");
    /* 仅匹配结尾后缀：pikachu-alola-cap（阿罗拉帽子）这类外观形态不是地区形态 */
    if (REGION_SUFFIXES.some((s) => ident.endsWith("-" + s))) out.add("region");
    if (f.id >= NATIONAL_COSMETIC_BASE) out.add("cosmetic");
  }
  return (["region", "mega", "gmax", "cosmetic"] as FormBadge[]).filter((k) => out.has(k));
}

export async function nationalDex(): Promise<{
  total: number;
  entries: Array<{
    ndex: number;
    species_id: number;
    name_zh: string;
    name_en: string;
    types: string;
    form_id: number;
    form_count: number;
    generation: number;
    badges: FormBadge[];
    caught: boolean;
  }>;
}> {
  const caught = caughtMap("national");
  const speciesRows = ((await table("species")) as Row[]).slice().sort((a, b) => a.id - b.id);
  const formsRows = await table("forms");
  const bySp = new Map<number, Row[]>();
  for (const f of formsRows) {
    let arr = bySp.get(f.species_id);
    if (!arr) {
      arr = [];
      bySp.set(f.species_id, arr);
    }
    arr.push(f);
  }
  const entries = speciesRows.map((sp) => {
    // 全国图鉴默认一般形态：is_default 行（不套用 dex_default_forms 的地区口径）
    const forms = (bySp.get(sp.id) || [])
      .slice()
      .sort((a, b) => b.is_default - a.is_default || a.id - b.id);
    const def = forms.find((f) => f.is_default) || forms[0] || ({} as Row);
    return {
      ndex: sp.id,
      species_id: sp.id,
      name_zh: sp.name_zh,
      name_en: sp.name_en,
      types: typeSort(def.types || ""),
      form_id: def.id || 0,
      form_count: forms.length,
      generation: sp.generation,
      badges: nationalFormBadges(forms),
      caught: caught.get(sp.id) || false,
    };
  });
  return { total: entries.length, entries };
}
