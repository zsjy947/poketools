/**
 * 队伍联防覆盖度分析 & 常用努力值模板（单源引用 data/damage.ts CHART，绝不重复维护属性相性表）。
 */
import type { PokemonSet } from "../../engine-adapter";
import { CHART, TYPES } from "../../data/damage";
import { TYPE_ZH } from "../../data/constants";
import { speciesView } from "../../data";

export const COVERAGE_TYPES: ReadonlyArray<string> = TYPES;

export interface CoverageDexLike {
  species: {
    get: (name: string) => {
      exists: boolean;
      id: string;
      name: string;
      types: string[];
    };
  };
}

export interface CoverageMember {
  speciesId: string;
  nameZh: string;
  mult: number;
  abilityTag?: string | undefined;
}

export interface TypeCoverageRow {
  type: string;
  weakCount: number;
  weak4xCount: number;
  resistCount: number;
  immuneCount: number;
  danger: boolean;
  members: CoverageMember[];
}

export type EvTemplateId = "phys_sweeper" | "spec_sweeper" | "phys_wall" | "spec_wall" | "clear";

export interface EvTemplate {
  id: EvTemplateId;
  label: string;
  shortDesc: string;
}

export const EV_TEMPLATES: ReadonlyArray<EvTemplate> = [
  { id: "phys_sweeper", label: "物攻速", shortDesc: "物攻 / 速度" },
  { id: "spec_sweeper", label: "特攻速", shortDesc: "特攻 / 速度" },
  { id: "phys_wall", label: "物耐", shortDesc: "HP / 防御" },
  { id: "spec_wall", label: "特耐", shortDesc: "HP / 特防" },
  { id: "clear", label: "清零", shortDesc: "全部归零" },
];

export type EvSpread = {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
};

const STD_SPREADS: Record<EvTemplateId, EvSpread> = {
  phys_sweeper: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
  spec_sweeper: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 },
  phys_wall: { hp: 252, atk: 0, def: 252, spa: 0, spd: 4, spe: 0 },
  spec_wall: { hp: 252, atk: 0, def: 4, spa: 0, spd: 252, spe: 0 },
  clear: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
};

const CHAMPIONS_SPREADS: Record<EvTemplateId, EvSpread> = {
  phys_sweeper: { hp: 2, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 },
  spec_sweeper: { hp: 2, atk: 0, def: 0, spa: 32, spd: 0, spe: 32 },
  phys_wall: { hp: 32, atk: 0, def: 32, spa: 0, spd: 2, spe: 0 },
  spec_wall: { hp: 32, atk: 0, def: 2, spa: 0, spd: 32, spe: 0 },
  clear: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
};

/** 生成常用努力值模板（标准赛制 510 上限 / Champions 赛制 66 上限、单项 ≤ 32）。 */
export function applyEvTemplate(presetId: EvTemplateId, isChampions: boolean): EvSpread {
  const src = isChampions ? CHAMPIONS_SPREADS[presetId] : STD_SPREADS[presetId];
  return { ...src };
}

interface AbilityDefMod {
  tag: string;
  immune?: ReadonlyArray<string>;
  mult?: Readonly<Record<string, number>>;
}

const ABILITY_DEF_MODS: Readonly<Record<string, AbilityDefMod>> = {
  levitate: { tag: "飘浮", immune: ["地面"] },
  eartheater: { tag: "食土", immune: ["地面"] },
  flashfire: { tag: "引火", immune: ["火"] },
  wellbakedbody: { tag: "焦香之躯", immune: ["火"] },
  waterabsorb: { tag: "储水", immune: ["水"] },
  stormdrain: { tag: "引水", immune: ["水"] },
  dryskin: { tag: "干燥皮肤", immune: ["水"], mult: { 火: 1.25 } },
  voltabsorb: { tag: "蓄电", immune: ["电"] },
  lightningrod: { tag: "避雷针", immune: ["电"] },
  motordrive: { tag: "电气引擎", immune: ["电"] },
  sapsipper: { tag: "食草", immune: ["草"] },
  thickfat: { tag: "厚脂肪", mult: { 火: 0.5, 冰: 0.5 } },
  purifyingsalt: { tag: "洁净之盐", mult: { 幽灵: 0.5 } },
  heatproof: { tag: "耐热", mult: { 火: 0.5 } },
  waterbubble: { tag: "水泡", mult: { 火: 0.5 } },
};

function normId(s: string | undefined): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function toZhType(t: string): string {
  return TYPE_ZH[t] ?? t;
}

/** 计算单只宝可梦对某攻击属性的防御倍率（含常见联防特性）。 */
export function defensiveMultiplier(
  defTypesZh: ReadonlyArray<string>,
  atkTypeZh: string,
  abilityId: string,
): { mult: number; abilityTag?: string | undefined } {
  const row = CHART[atkTypeZh] ?? {};
  let mult = 1;
  for (const dt of defTypesZh) {
    const m = row[dt];
    if (m !== undefined) mult *= m;
  }

  let abilityTag: string | undefined;
  if (abilityId === "wonderguard") {
    if (mult <= 1) {
      return { mult: 0, abilityTag: "神奇守护" };
    }
    return { mult };
  }

  const mod = ABILITY_DEF_MODS[abilityId];
  if (mod) {
    if (mod.immune && mod.immune.includes(atkTypeZh)) {
      return { mult: 0, abilityTag: mod.tag };
    }
    const factor = mod.mult?.[atkTypeZh];
    if (factor !== undefined) {
      mult *= factor;
      abilityTag = mod.tag;
    }
  }

  return { mult, abilityTag };
}

/** 计算整队 18 属性联防覆盖度与共同弱点告警。 */
export function computeTeamCoverage(
  sets: ReadonlyArray<PokemonSet>,
  dex: CoverageDexLike,
): TypeCoverageRow[] {
  const resolved = sets
    .map((s) => {
      const sp = dex.species.get(s.species);
      if (!sp.exists) return null;
      const view = speciesView(dex as never, sp.id);
      return {
        speciesId: sp.id,
        nameZh: view?.zhName ?? sp.name,
        typesZh: (sp.types || []).map(toZhType),
        abilityId: normId(s.ability),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return COVERAGE_TYPES.map((atkType) => {
    let weakCount = 0;
    let weak4xCount = 0;
    let resistCount = 0;
    let immuneCount = 0;
    const members: CoverageMember[] = [];

    for (const mon of resolved) {
      const { mult, abilityTag } = defensiveMultiplier(mon.typesZh, atkType, mon.abilityId);
      if (mult === 0) {
        immuneCount += 1;
      } else if (mult > 1) {
        weakCount += 1;
        if (mult >= 4) weak4xCount += 1;
      } else if (mult < 1) {
        resistCount += 1;
      }
      if (mult !== 1) {
        members.push({
          speciesId: mon.speciesId,
          nameZh: mon.nameZh,
          mult,
          abilityTag,
        });
      }
    }

    const danger = weakCount >= 3 || (weakCount >= 2 && resistCount + immuneCount === 0);
    return {
      type: atkType,
      weakCount,
      weak4xCount,
      resistCount,
      immuneCount,
      danger,
      members,
    };
  });
}

export interface MonDefenseEntry {
  type: string;
  abilityTag?: string | undefined;
}

export interface MonDefenseGroup {
  mult: number;
  label: string;
  entries: MonDefenseEntry[];
}

const DEFENSE_GROUP_ORDER: ReadonlyArray<{ mult: number; label: string }> = [
  { mult: 4, label: "×4" },
  { mult: 2, label: "×2" },
  { mult: 1.25, label: "×1.25" },
  { mult: 0.5, label: "×0.5" },
  { mult: 0.25, label: "×0.25" },
  { mult: 0, label: "×0" },
];

/** 计算单只宝可梦受击 18 属性抗击面分组（复用 defensiveMultiplier，过滤 1× 等倍，降序排列）。 */
export function computeMonDefenseGroups(
  typesZh: ReadonlyArray<string>,
  abilityId: string,
): MonDefenseGroup[] {
  if (!typesZh.length) return [];
  const normAbility = normId(abilityId);
  const buckets = new Map<number, MonDefenseEntry[]>();

  for (const atkType of COVERAGE_TYPES) {
    const { mult, abilityTag } = defensiveMultiplier(typesZh, atkType, normAbility);
    if (mult === 1) continue;
    let arr = buckets.get(mult);
    if (!arr) {
      arr = [];
      buckets.set(mult, arr);
    }
    arr.push(abilityTag ? { type: atkType, abilityTag } : { type: atkType });
  }

  const out: MonDefenseGroup[] = [];
  for (const def of DEFENSE_GROUP_ORDER) {
    const entries = buckets.get(def.mult);
    if (entries && entries.length > 0) {
      out.push({ mult: def.mult, label: def.label, entries });
    }
  }
  return out;
}
