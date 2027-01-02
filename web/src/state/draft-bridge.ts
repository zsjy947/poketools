/* 跨页配置草稿桥接工具（纯函数，零对战引擎依赖，严禁导入 battle/store、engine-adapter 等）。
 * 统一详情页 → 伤害计算器 / 模拟对战队伍编辑器的数值归一、性格映射与物种标识符转换。 */
import { NATURE_ZH, ZH_NATURE_ID } from "../data/constants";
import type { PendingBattleDraft, PendingCalcDraft } from "./workspace";

const STAT_ORDER = ["hp", "atk", "def", "spa", "spd", "spe"] as const;
const MAX_SINGLE_EV = 252;
const MAX_TOTAL_EV = 510;
const MAX_IV = 31;

export const ZERO_EVS: Record<string, number> = {
  hp: 0,
  atk: 0,
  def: 0,
  spa: 0,
  spd: 0,
  spe: 0,
};

export const MAX_IVS: Record<string, number> = {
  hp: 31,
  atk: 31,
  def: 31,
  spa: 31,
  spd: 31,
  spe: 31,
};

const LOWER_TO_TITLE_NATURE: Record<string, string> = {};
for (const key of Object.keys(NATURE_ZH)) {
  LOWER_TO_TITLE_NATURE[key.toLowerCase()] = key;
}

const EXACT_FORM_ID_MAP: Record<string, string> = {
  "tauros-paldea-combat-breed": "taurospaldeacombat",
  "tauros-paldea-blaze-breed": "taurospaldeablaze",
  "tauros-paldea-aqua-breed": "taurospaldeaaqua",
  "urshifu-single-strike": "urshifu",
  "urshifu-rapid-strike": "urshifurapidstrike",
  "ogerpon-wellspring-mask": "ogerponwellspring",
  "ogerpon-hearthflame-mask": "ogerponhearthflame",
  "ogerpon-cornerstone-mask": "ogerponcornerstone",
  "ogerpon-teal-mask": "ogerpon",
  "indeedee-male": "indeedee",
  "indeedee-female": "indeedeef",
  "basculegion-male": "basculegion",
  "basculegion-female": "basculegionf",
  "meowstic-male": "meowstic",
  "meowstic-female": "meowsticf",
  "oinkologne-male": "oinkologne",
  "oinkologne-female": "oinkolognef",
};

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const rounded = Math.round(n);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** 归一努力值：单项钳制 0..252，总和按 hp→atk→def→spa→spd→spe 顺序封顶 510。 */
export function normalizeEvs(evs?: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = { ...ZERO_EVS };
  if (!evs) return out;
  let remaining = MAX_TOTAL_EV;
  for (const stat of STAT_ORDER) {
    const val = clampInt(evs[stat], 0, MAX_SINGLE_EV, 0);
    const capped = Math.min(val, remaining);
    out[stat] = capped;
    remaining -= capped;
  }
  return out;
}

/** 归一单个能力值的个体值：钳制 0..31，缺失或非法值默认 31。 */
export function normalizeIvs(ivs?: Record<string, number> | undefined): Record<string, number> {
  const out: Record<string, number> = { ...MAX_IVS };
  if (!ivs) return out;
  for (const stat of STAT_ORDER) {
    if (ivs[stat] !== undefined) {
      out[stat] = clampInt(ivs[stat], 0, MAX_IV, MAX_IV);
    }
  }
  return out;
}

/** 归一性格为伤害计算器使用的小写 identifier（非法回退 "hardy"）。 */
export function normalizeNatureForCalc(nature?: string | undefined): string {
  const raw = (nature ?? "").trim();
  if (!raw) return "hardy";
  const lower = raw.toLowerCase();
  if (hasOwn(LOWER_TO_TITLE_NATURE, lower)) return lower;
  if (hasOwn(ZH_NATURE_ID, raw)) return ZH_NATURE_ID[raw]!;
  return "hardy";
}

/** 归一性格为模拟对战/Showdown 使用的 TitleCase 键名（对齐 NATURE_ZH，非法回退 "Hardy"）。 */
export function normalizeNatureForBattle(nature?: string | undefined): string {
  const lower = normalizeNatureForCalc(nature);
  return LOWER_TO_TITLE_NATURE[lower] ?? "Hardy";
}

function stripNonAlnum(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** 将 PokeAPI 形态 identifier 转换为 Showdown 小写字母数字物种 ID。 */
export function pokeApiIdentifierToShowdownId(
  formIdentifier: string,
  speciesIdentifier?: string | undefined,
): string {
  const raw = formIdentifier.trim().toLowerCase();
  const baseFallback = stripNonAlnum(speciesIdentifier ?? "");
  if (!raw) return baseFallback;

  if (hasOwn(EXACT_FORM_ID_MAP, raw)) {
    return EXACT_FORM_ID_MAP[raw]!;
  }

  let norm = raw;
  if (norm.endsWith("-male")) {
    norm = norm.slice(0, -"-male".length);
  } else if (norm.endsWith("-female")) {
    norm = `${norm.slice(0, -"-female".length)}f`;
  } else if (norm.endsWith("-breed") && norm.includes("-paldea-")) {
    norm = norm.slice(0, -"-breed".length);
  } else if (norm.endsWith("-mask") && norm.startsWith("ogerpon-")) {
    norm = norm.slice(0, -"-mask".length);
  }

  const stripped = stripNonAlnum(norm);
  return stripped || baseFallback;
}

export interface CalcDraftInput {
  side: "atk" | "dfd";
  speciesId: number;
  formId?: number | undefined;
  level?: number | undefined;
  nature?: string | undefined;
  evs?: Record<string, number> | undefined;
  ivs?: Record<string, number> | undefined;
  ability?: string | undefined;
  item?: string | undefined;
  moves?: string[] | undefined;
}

/** 由图鉴详情页配置构建伤害计算器草稿。 */
export function buildCalcDraftFromDetail(input: CalcDraftInput): PendingCalcDraft {
  return {
    side: input.side,
    speciesId: input.speciesId,
    formId: input.formId,
    level: input.level !== undefined ? clampInt(input.level, 1, 100, 50) : 50,
    nature: normalizeNatureForCalc(input.nature),
    evs: normalizeEvs(input.evs),
    ivs: normalizeIvs(input.ivs),
    ability: input.ability,
    item: input.item,
    moves: input.moves ? input.moves.slice(0, 4) : undefined,
    createdAt: Date.now(),
  };
}

export interface BattleDraftInput {
  team: "A" | "B";
  speciesId: number;
  formSuffix?: string | undefined;
  formIdentifier?: string | undefined;
  speciesIdentifier?: string | undefined;
  nameZh?: string | undefined;
  level?: number | undefined;
  nature?: string | undefined;
  evs?: Record<string, number> | undefined;
  ivs?: Record<string, number> | undefined;
}

/** 由图鉴详情页配置构建模拟对战队伍草稿。 */
export function buildBattleDraftFromDetail(input: BattleDraftInput): PendingBattleDraft {
  return {
    team: input.team,
    speciesId: input.speciesId,
    formSuffix: input.formSuffix,
    formIdentifier: input.formIdentifier,
    speciesIdentifier: input.speciesIdentifier,
    nameZh: input.nameZh,
    level: input.level !== undefined ? clampInt(input.level, 1, 100, 50) : 50,
    nature: normalizeNatureForBattle(input.nature),
    evs: normalizeEvs(input.evs),
    ivs: normalizeIvs(input.ivs),
    createdAt: Date.now(),
  };
}
