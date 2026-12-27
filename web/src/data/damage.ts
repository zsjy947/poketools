/* 伤害计算引擎（唯一实现，对齐 @smogon/calc Gen 9 修正链）。
 *
 * 取整语义铁律（与 calib 基准一致，勿改顺序）：
 * 能力值 floor → bpMods 4096 分数链（pokeRound）→ 太晶低威力补足 60 →
 * Z/极巨以原始威力换算 → 基础伤害每步 floor →
 * 扩散/天气 pokeRound 作用基础伤害 → 会心 ×1.5 floor → 随机最先 floor →
 * STAB/finalMod 4096 分数链（rndHalfDown 半舍去）→ min 1。
 * 对拍门禁：web/tests/calib.test.ts（tools/calib/smogon_baseline.json 51+41 基准）。
 */

export type TypeName = string;
export type Chart = Record<string, Record<string, number>>;

export const TYPES: TypeName[] = [
  "一般",
  "火",
  "水",
  "电",
  "草",
  "冰",
  "格斗",
  "毒",
  "地面",
  "飞行",
  "超能力",
  "虫",
  "岩石",
  "幽灵",
  "龙",
  "恶",
  "钢",
  "妖精",
];

export const CHART: Chart = {};
for (const t of TYPES) CHART[t] = {};
function _set(atk: string, pairs: Record<string, number>): void {
  Object.assign(CHART[atk]!, pairs);
}

_set("一般", { 岩石: 0.5, 钢: 0.5, 幽灵: 0 });
_set("火", { 火: 0.5, 水: 0.5, 草: 2, 冰: 2, 虫: 2, 岩石: 0.5, 龙: 0.5, 钢: 2, 妖精: 0.5 });
_set("水", { 火: 2, 水: 0.5, 草: 0.5, 地面: 2, 岩石: 2, 龙: 0.5 });
_set("电", { 水: 2, 电: 0.5, 草: 0.5, 地面: 0, 飞行: 2, 龙: 0.5 });
_set("草", {
  火: 0.5,
  水: 2,
  草: 0.5,
  毒: 0.5,
  地面: 2,
  飞行: 0.5,
  虫: 0.5,
  岩石: 2,
  龙: 0.5,
  钢: 0.5,
});
_set("冰", { 火: 0.5, 水: 0.5, 冰: 0.5, 地面: 2, 飞行: 2, 草: 2, 龙: 2, 钢: 0.5, 妖精: 0.5 });
_set("格斗", {
  一般: 2,
  冰: 2,
  毒: 0.5,
  飞行: 0.5,
  超能力: 0.5,
  虫: 0.5,
  岩石: 2,
  幽灵: 0,
  龙: 0.5,
  恶: 2,
  钢: 2,
  妖精: 0.5,
});
_set("毒", { 草: 2, 毒: 0.5, 地面: 0.5, 岩石: 0.5, 幽灵: 0.5, 钢: 0, 妖精: 2 });
_set("地面", { 火: 2, 电: 2, 草: 0.5, 毒: 2, 飞行: 0, 虫: 0.5, 岩石: 2, 钢: 2 });
_set("飞行", { 电: 0.5, 草: 2, 格斗: 2, 虫: 2, 岩石: 0.5, 钢: 0.5 });
_set("超能力", { 格斗: 2, 毒: 2, 超能力: 0.5, 幽灵: 0, 恶: 0, 钢: 0.5 });
_set("虫", {
  火: 0.5,
  草: 2,
  格斗: 0.5,
  毒: 0.5,
  飞行: 0.5,
  超能力: 2,
  幽灵: 0.5,
  恶: 2,
  钢: 0.5,
  妖精: 0.5,
});
_set("岩石", { 火: 2, 冰: 2, 格斗: 0.5, 地面: 0.5, 飞行: 2, 虫: 2, 钢: 0.5 });
_set("幽灵", { 一般: 0, 超能力: 2, 幽灵: 2, 恶: 0.5 });
_set("龙", { 龙: 2, 钢: 0.5, 妖精: 0 });
_set("恶", { 格斗: 0.5, 超能力: 2, 幽灵: 2, 恶: 0.5, 妖精: 0.5 });
_set("钢", { 火: 0.5, 水: 0.5, 电: 0.5, 冰: 2, 岩石: 2, 钢: 0.5, 妖精: 2 });
_set("妖精", { 火: 0.5, 格斗: 2, 毒: 0.5, 龙: 2, 恶: 2, 钢: 0.5 });

export type Stats = { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
export type Side = {
  species_id?: number;
  form_identifier?: string;
  types?: string;
  tera_type?: string;
  ability?: string;
  item?: string;
  level: number;
  stats: Stats;
  boosts?: Partial<Record<keyof Stats, number>>;
  is_dynamax?: boolean;
  can_evolve?: boolean;
  [k: string]: any;
};
export type Move = {
  identifier?: string;
  type_zh?: string;
  damage_class?: string;
  power?: number;
  priority?: number;
  name_zh?: string;
  is_spread?: boolean;
  [k: string]: any;
};
export type CalcOptions = Record<string, any>;
export interface CalcResult {
  base?: number;
  rolls: number[];
  min: number;
  max: number;
  effectiveness: number;
  label: string;
  hp: number;
  pct_min: number;
  pct_max: number;
  ohko: boolean;
  ko: KoSummary;
  hits?: number;
  immune_by?: string;
  z_move_name?: string;
  error?: string;
}
export interface KoSummary {
  guaranteed_turns: number | null;
  probs: Record<string, number>;
}

const SPECIAL_MOVES: Record<string, string | Record<string, number>> = {
  "freeze-dry": { 水: 2 },
  "flying-press": "__both__",
};

const DYNAMAX_SUPER_IDENTS = new Set(["behemoth-blade", "behemoth-bash", "dynamax-cannon"]);
const DYNAMAX_SUPER_NAMES = new Set(["巨兽斩", "巨兽弹", "极巨炮", "巨兽斩击", "巨兽弹击"]);

const IMMUNE_ABILITIES: Record<string, string[]> = {
  引火: ["火"],
  焦香之躯: ["火"],
  避雷针: ["电"],
  蓄电: ["电"],
  电气引擎: ["电"],
  马达驱动: ["电"], // 旧译兼容
  储水: ["水"],
  引水: ["水"],
  干燥皮肤: ["水"],
  食草: ["草"],
  食土: ["地面"],
};

const MOLD_BREAKER_ABILITIES = new Set(["破格", "涡轮火焰", "兆级电压"]);
const MOLD_BREAKER_MOVES = new Set(["sunsteel-strike", "moongeist-beam", "photon-geyser"]);
const MOLD_BREAKER_Z_NAMES = new Set(["日光回旋下苍穹", "月华飞溅落灵霄", "焚天灭世炽光爆"]);

const WEATHER_NEGATE_ABILITIES = new Set(["无关天气", "气闸"]);
const ALWAYS_CRIT_MOVES = new Set([
  "surging-strikes",
  "wicked-blow",
  "flower-trick",
  "frost-breath",
  "storm-throw",
  "zippy-zap",
]);
const CRIT_IMMUNE_ABILITIES = new Set(["战斗盔甲", "硬壳盔甲"]);
const SCREEN_BREAK_MOVES = new Set(["brick-break", "psychic-fangs", "raging-bull"]);
const IGNORE_DEF_BOOST_MOVES = new Set(["sacred-sword", "darkest-lariat", "chip-away"]);
const DEF_OVERRIDE_SPECIAL_MOVES = new Set(["psyshock", "psystrike", "secret-sword"]);
const SUPER_EFFECTIVE_BOOST_MOVES = new Set(["collision-course", "electro-drift"]);
const VARIABLE_BP_NO_TERA_FLOOR = new Set([
  "low-kick",
  "grass-knot",
  "heavy-slam",
  "heat-crash",
  "gyro-ball",
  "electro-ball",
  "flail",
  "reversal",
  "crush-grip",
  "wring-out",
  "punishment",
  "trump-card",
  "natural-gift",
  "fling",
  "return",
  "frustration",
  "magnitude",
  "present",
  "spit-up",
  "beat-up",
  "eruption",
  "water-spout",
  "dragon-energy",
  "final-gambit",
  "endeavor",
  "super-fang",
  "natures-madness",
  "ruination",
  "seismic-toss",
  "night-shade",
]);

const TYPE_BOOST_ITEMS: Record<string, string> = {
  丝绸围巾: "一般",
  木炭: "火",
  火球石板: "火",
  神秘水滴: "水",
  水滴石板: "水",
  海潮薰香: "水",
  涟漪薰香: "水",
  磁铁: "电",
  雷电石板: "电",
  奇迹种子: "草",
  碧绿石板: "草",
  花朵薰香: "草",
  不融冰: "冰",
  冰柱石板: "冰",
  黑带: "格斗",
  拳头石板: "格斗",
  毒针: "毒",
  剧毒石板: "毒",
  柔软沙子: "地面",
  大地石板: "地面",
  锐利鸟嘴: "飞行",
  蓝天石板: "飞行",
  弯曲的汤匙: "超能力",
  神奇石板: "超能力",
  奇异薰香: "超能力",
  银粉: "虫",
  玉虫石板: "虫",
  硬石头: "岩石",
  岩石石板: "岩石",
  岩石薰香: "岩石",
  诅咒之符: "幽灵",
  妖怪石板: "幽灵",
  龙之牙: "龙",
  龙之石板: "龙",
  黑色眼镜: "恶",
  恶颜石板: "恶",
  金属膜: "钢",
  钢铁石板: "钢",
  妖精之羽: "妖精",
  妖精石板: "妖精",
};

const TYPE_GEM_ITEMS: Record<string, string> = {
  一般宝石: "一般",
  火之宝石: "火",
  水之宝石: "水",
  电之宝石: "电",
  草之宝石: "草",
  冰之宝石: "冰",
  格斗宝石: "格斗",
  毒之宝石: "毒",
  地面宝石: "地面",
  飞行宝石: "飞行",
  超能力宝石: "超能力",
  虫之宝石: "虫",
  岩石宝石: "岩石",
  幽灵宝石: "幽灵",
  龙之宝石: "龙",
  恶之宝石: "恶",
  钢之宝石: "钢",
  妖精宝石: "妖精",
};

const RESIST_BERRY_ITEMS: Record<string, string> = {
  灯浆果: "一般",
  巧可果: "火",
  千香果: "水",
  烛木果: "电",
  罗子果: "草",
  番荔果: "冰",
  莲蒲果: "格斗",
  通通果: "毒",
  腰木果: "地面",
  棱瓜果: "飞行",
  福禄果: "超能力",
  扁樱果: "虫",
  草蚕果: "岩石",
  佛柑果: "幽灵",
  莓榴果: "龙",
  刺耳果: "恶",
  霹霹果: "钢",
  洛玫果: "妖精",
};

const OGERPON_MASKS = new Set(["水井面具", "火灶面具", "础石面具"]);
const UNREMOVABLE_ITEMS = new Set([
  "靛蓝色宝珠",
  "朱红色宝珠",
  "腐朽的剑",
  "腐朽的盾",
  "水井面具",
  "火灶面具",
  "础石面具",
]);

const Z_SPECIAL: Record<string, number> = {
  "weather-ball": 160,
  hex: 160,
  "v-create": 220,
  "flying-press": 170,
  "thousand-arrows": 180,
  "core-enforcer": 140,
  "multi-attack": 185,
  struggle: 1,
  "low-kick": 160,
  "grass-knot": 160,
  "heavy-slam": 160,
  "heat-crash": 160,
  "gyro-ball": 160,
  "electro-ball": 160,
  flail: 160,
  reversal: 160,
  "crush-grip": 190,
  "wring-out": 190,
  punishment: 160,
  "trump-card": 160,
  "natural-gift": 160,
  fling: 100,
  return: 160,
  frustration: 160,
  magnitude: 140,
  present: 100,
  "spit-up": 100,
  "beat-up": 100,
};

const MULTIHIT: Record<string, [number, number]> = {
  "comet-punch": [2, 5],
  "double-slap": [2, 5],
  "fury-attack": [2, 5],
  "fury-swipes": [2, 5],
  "pin-missile": [2, 5],
  "icicle-spear": [2, 5],
  "rock-blast": [2, 5],
  "tail-slap": [2, 5],
  "bullet-seed": [2, 5],
  "spike-cannon": [2, 5],
  barrage: [2, 5],
  "water-shuriken": [2, 5],
  "arm-thrust": [2, 5],
  "bone-rush": [2, 5],
  "scale-shot": [2, 5],
  "double-kick": [2, 2],
  bonemerang: [2, 2],
  "twin-beam": [2, 2],
  "dragon-darts": [2, 2],
  "double-iron-bash": [2, 2],
  "gear-grind": [2, 2],
  "double-hit": [2, 2],
  "dual-chop": [2, 2],
  "dual-wingbeat": [2, 2],
  "tachyon-cutter": [2, 2],
  twineedle: [2, 2],
  "triple-dive": [3, 3],
  "surging-strikes": [3, 3],
  "triple-kick": [3, 3],
  "triple-axel": [3, 3],
  "population-bomb": [1, 10],
};

const MAX_SPECIAL: Record<string, number> = {
  "water-shuriken": 90,
  "triple-axel": 140,
  "weather-ball": 130,
  "low-kick": 75,
  "grass-knot": 130,
  "heavy-slam": 130,
  "heat-crash": 130,
  "gyro-ball": 130,
  "electro-ball": 130,
  flail: 130,
  reversal: 95,
  "crush-grip": 140,
  "wring-out": 140,
  punishment: 130,
  "trump-card": 130,
  "natural-gift": 130,
  fling: 100,
  return: 130,
  frustration: 130,
  magnitude: 140,
  present: 100,
  "spit-up": 130,
  "beat-up": 100,
};

export function isLevitate(abil: string | undefined | null): boolean {
  return abil === "飘浮" || abil === "漂浮";
}

function isUnremovableItem(item: string): boolean {
  if (!item) return true;
  if (UNREMOVABLE_ITEMS.has(item)) return true;
  if (item.includes("进化石") || item.endsWith("Ｚ")) return true;
  return false;
}

function sideMatchesSpecies(side: Side, speciesIds: number[], identPrefix: string): boolean {
  if (side.species_id !== undefined && speciesIds.includes(side.species_id)) return true;
  const fi = side.form_identifier || "";
  return Boolean(fi && (fi === identPrefix || fi.startsWith(identPrefix + "-")));
}

function highestParadoxStat(stats: Stats): keyof Stats {
  const order: Array<keyof Stats> = ["atk", "def", "spa", "spd", "spe"];
  let best: keyof Stats = "atk";
  let bestVal = -1;
  for (const k of order) {
    const v = stats[k];
    if (v > bestVal) {
      bestVal = v;
      best = k;
    }
  }
  return best;
}

function collectStatuses(burn: boolean | undefined, extra: unknown): string[] {
  const out: string[] = [];
  if (burn) out.push("灼伤");
  if (typeof extra === "string" && extra) out.push(extra);
  else if (Array.isArray(extra)) {
    for (const s of extra) if (typeof s === "string" && s) out.push(s);
  }
  return out;
}

function isPoisoned(statuses: string[]): boolean {
  return statuses.some((s) => s === "中毒" || s === "剧毒" || s === "psn" || s === "tox");
}

function isBurned(statuses: string[]): boolean {
  return statuses.some((s) => s === "灼伤" || s === "brn");
}

function isParalyzed(statuses: string[]): boolean {
  return statuses.some((s) => s === "麻痹" || s === "par");
}

function _multihitPower(base: number, ident: string, forMax: boolean): number {
  const mh = MULTIHIT[ident];
  if (!mh) return base;
  const hi = mh[1]!;
  let n: number;
  if (hi === 5 || hi === 3) n = 3;
  else if (hi === 2) n = 2;
  else return base;
  if (!forMax && n === 2) return base;
  if (ident === "triple-axel" && forMax) return 120;
  if (ident === "water-shuriken" && forMax) return 40;
  return base * n;
}

export function zPower(base: number, ident: string): number {
  if (Z_SPECIAL[ident] !== undefined) return Z_SPECIAL[ident]!;
  base = _multihitPower(base, ident, false);
  if (base < 60) return 100;
  if (base < 70) return 120;
  if (base < 80) return 140;
  if (base < 90) return 160;
  if (base < 100) return 175;
  if (base < 110) return 180;
  if (base < 120) return 185;
  if (base < 130) return 190;
  if (base < 140) return 195;
  return 200;
}

export function maxPower(base: number, moveType: string, ident: string): number {
  if (MAX_SPECIAL[ident] !== undefined) return MAX_SPECIAL[ident]!;
  base = _multihitPower(base, ident, true);
  const fp = moveType === "格斗" || moveType === "毒";
  if (base <= 40) return fp ? 70 : 90;
  if (base < 55) return fp ? 75 : 100;
  if (base <= 60) return fp ? 80 : 110;
  if (base <= 70) return fp ? 85 : 120;
  if (base <= 100) return fp ? 90 : 130;
  if (base <= 140) return fp ? 95 : 140;
  return fp ? 100 : 150;
}

export function rndHalfDown(x: number): number {
  const f = Math.floor(x);
  return x - f > 0.5 ? f + 1 : f;
}

export function pokeRoundRatio(num: number, den?: number): number {
  den = den === undefined ? 4096 : den;
  return rndHalfDown(num / den);
}

export function chainMods(mods: number[], lower?: number, upper?: number): number {
  lower = lower === undefined ? 1 : lower;
  upper = upper === undefined ? 131072 : upper;
  let m = 4096;
  for (const mod of mods) {
    if (mod !== 4096) m = (m * mod + 2048) >> 12;
  }
  return Math.max(Math.min(m, upper), lower);
}

export function statHp(base: number, iv: number, ev: number, level: number): number {
  if (base === 1) return 1;
  return Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + level + 10;
}

export function statOther(
  base: number,
  iv: number,
  ev: number,
  level: number,
  nature?: number,
): number {
  const v = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100) + 5;
  return Math.floor(v * (nature === undefined ? 1.0 : nature));
}

export function stageMult(k: number): [number, number] {
  return k >= 0 ? [2 + k, 2] : [2, 2 - k];
}

export const NATURE_MULT = { up: 1.1, down: 0.9, neutral: 1.0 };
export const CHOICE: Record<string, ["atk" | "spa" | "spe", number]> = {
  讲究头带: ["atk", 1.5],
  讲究眼镜: ["spa", 1.5],
  讲究围巾: ["spe", 1.5],
};

const EFFECTIVENESS_LABEL: Record<string, string> = {
  0: "无效",
  0.25: "效果极差",
  0.5: "效果不好",
  1: "效果正常",
  2: "效果绝佳",
  4: "效果绝佳×2",
};

export function effectiveness(
  moveType: string,
  defTypes: string[],
  moveIdent: string,
  levitate: boolean,
  foresight: boolean,
  gravity: boolean,
  airWinds = false,
  groundedTarget = false,
): number {
  const isThousandArrows = moveIdent === "thousand-arrows";
  if (SPECIAL_MOVES[moveIdent] === "__both__") {
    let eff = 1.0;
    for (const t of defTypes) {
      const fightEff =
        foresight && t === "幽灵" ? 1 : CHART["格斗"]![t] === undefined ? 1 : CHART["格斗"]![t]!;
      const flyEff = CHART["飞行"]![t] === undefined ? 1 : CHART["飞行"]![t]!;
      eff *= fightEff * flyEff;
    }
    return eff;
  }
  if (levitate && moveType === "地面" && !isThousandArrows && !groundedTarget) return 0.0;
  let eff = 1.0;
  const overrides = SPECIAL_MOVES[moveIdent] as Record<string, number> | undefined;
  for (const t of defTypes) {
    if (foresight && (moveType === "一般" || moveType === "格斗") && t === "幽灵") continue;
    if ((gravity || isThousandArrows || groundedTarget) && moveType === "地面" && t === "飞行") {
      continue;
    }
    let single: number;
    if (overrides && overrides[t] !== undefined) single = overrides[t]!;
    else single = CHART[moveType] && CHART[moveType]![t] !== undefined ? CHART[moveType]![t]! : 1;
    if (airWinds && t === "飞行" && single > 1) single = 1;
    eff *= single;
  }
  return eff;
}

export interface NatureLike {
  up?: string;
  down?: string;
}
export type StatRecord = Partial<Record<keyof Stats, number>>;

export function calcModernStats(
  form: any,
  level: number,
  nature: NatureLike | null,
  evs: StatRecord,
  ivs: StatRecord,
  choiceItem: string,
  dynamax: boolean,
): Stats {
  nature = nature || null;
  const up = nature ? nature.up : undefined;
  const down = nature ? nature.down : undefined;
  function nm(k: string): number {
    if (up === k && down !== k) return 1.1;
    if (down === k && up !== k) return 0.9;
    return 1.0;
  }
  function ig(o: any, k: string, dflt: number): number {
    return o && o[k] !== undefined ? o[k]! : dflt;
  }
  let hp = statHp(form.hp, ig(ivs, "hp", 31), ig(evs, "hp", 0), level);
  if (dynamax) hp *= 2;
  const out = { hp } as Stats;
  for (const k of ["atk", "def", "spa", "spd", "spe"] as const) {
    let v = statOther(form[k], ig(ivs, k, 31), ig(evs, k, 0), level, nm(k));
    // 讲究头带/讲究眼镜已移入 damage.ts atMods（对齐 smogon，支持魔法空间/力量戏法/欺诈/极巨化）；
    // 仅讲究围巾保留于速度显示层。
    if (choiceItem === "讲究围巾" && k === "spe") v = Math.floor(v * 1.5);
    out[k] = v;
  }
  return out;
}

function _effectiveTypes(p: Side): string[] {
  const base = (p.types || "").split(",").filter(Boolean);
  const tera = p.tera_type || "";
  return tera === "" || tera === "星晶" ? base : [tera];
}

function _grounded(p: Side, opt: CalcOptions, ignoreAbility = false): boolean {
  if (opt.gravity) return true;
  const item = opt.magic_room ? "" : p.item || "";
  if (item === "黑色铁球") return true;
  const types = _effectiveTypes(p);
  const hasLevitate = !ignoreAbility && isLevitate(p.ability);
  return !(types.includes("飞行") || hasLevitate || item === "气球");
}

function _modifiedStat(stat: number, boost: number): number {
  const [n, d] = stageMult(boost);
  return Math.floor((stat * n) / d);
}

function _zeroResult(hp: number, opt: CalcOptions, immuneBy?: string): CalcResult {
  const res: CalcResult = {
    min: 0,
    max: 0,
    effectiveness: 0,
    label: EFFECTIVENESS_LABEL[0]!,
    hp,
    pct_min: 0,
    pct_max: 0,
    ohko: false,
    rolls: [0],
    ko: koSummary([0], hp, opt),
  };
  if (immuneBy) res.immune_by = immuneBy;
  return res;
}

function _calcSingleHitRolls(
  a: Side,
  d: Side,
  move: Move,
  opt: CalcOptions,
  powerInput: number,
  dfhFull: boolean,
  isSpreadOverride?: boolean,
): {
  base?: number;
  rolls: number[];
  effectiveness: number;
  hp: number;
  immune_by?: string;
  z_move_name?: string;
  error?: string;
} {
  const atkTypes = (a.types || "").split(",").filter(Boolean);
  const teraA = a.tera_type || "";
  const defTypes = (d.types || "").split(",").filter(Boolean);
  const teraD = d.tera_type || "";
  const aAbil = a.ability || "";
  const dAbil = d.ability || "";
  const aItem = opt.magic_room ? "" : a.item || "";
  const dItem = opt.magic_room ? "" : d.item || "";
  const doubles = (opt.mode || "singles") !== "singles";

  const moveIdent = move.identifier || "";
  const zEx = opt.z_exclusive || {};
  const hasZEx = Boolean(zEx && Object.keys(zEx).length);
  const isZ = Boolean(opt.z_move || hasZEx);
  const isMax = Boolean(opt.max_move);
  const isConverted = isZ || isMax;

  if (hasZEx && zEx.no_damage) {
    return {
      rolls: [],
      effectiveness: 1,
      hp: d.stats.hp,
      z_move_name: zEx.name,
      error: "status_or_no_power",
    };
  }

  // 天气（无关天气/气闸使双方天气失效）
  const weatherNegated = WEATHER_NEGATE_ABILITIES.has(aAbil) || WEATHER_NEGATE_ABILITIES.has(dAbil);
  const rawWeather = weatherNegated ? "" : opt.weather || "";
  let weather = rawWeather;
  if (weather === "harsh_sun") weather = "sun";
  else if (weather === "harsh_rain") weather = "rain";

  const ignoresAbility =
    MOLD_BREAKER_ABILITIES.has(aAbil) ||
    (!isConverted && MOLD_BREAKER_MOVES.has(moveIdent)) ||
    (hasZEx && MOLD_BREAKER_Z_NAMES.has(zEx.name || ""));
  const effDAbil = ignoresAbility ? "" : dAbil;

  // 状态收集
  const atkStatuses = collectStatuses(Boolean(opt.burn), opt.attacker_statuses ?? opt.status);
  const defStatuses = collectStatuses(
    Boolean(opt.defender_burn),
    opt.defender_statuses ?? opt.defender_status,
  );
  const atkBurned = isBurned(atkStatuses);
  const atkHasStatus = atkStatuses.length > 0;
  const defHasStatus = defStatuses.length > 0;

  // 属性与物理/特殊分类派生
  let moveType = move.type_zh || "";
  let physical = move.damage_class === "physical";
  let power = powerInput;
  const manualOverride = Boolean(opt.move_power_override);

  // 气象球
  if (
    moveIdent === "weather-ball" &&
    (weather === "sun" || weather === "rain" || weather === "sand" || weather === "snow")
  ) {
    if (weather === "sun") moveType = "火";
    else if (weather === "rain") moveType = "水";
    else if (weather === "sand") moveType = "岩石";
    else if (weather === "snow") moveType = "冰";
    if (!isConverted && !manualOverride) power = power * 2;
  }

  // 大地波动
  if (moveIdent === "terrain-pulse" && _grounded(a, opt) && opt.terrain) {
    if (opt.terrain === "electric") moveType = "电";
    else if (opt.terrain === "grassy") moveType = "草";
    else if (opt.terrain === "psychic") moveType = "超能力";
    else if (opt.terrain === "misty") moveType = "妖精";
    if (!isConverted && !manualOverride) power = power * 2;
  }

  // 太晶爆发 / 晶光星群 / 光子喷涌（物理/特殊自适应）
  const atkBoosts = a.boosts || {};
  const atkHigherThanSpa =
    _modifiedStat(a.stats.atk, atkBoosts.atk || 0) > _modifiedStat(a.stats.spa, atkBoosts.spa || 0);

  let stellarMove = false;
  if (moveIdent === "tera-blast" && teraA && !isConverted) {
    moveType = teraA;
    if (teraA === "星晶") {
      stellarMove = true;
      if (!manualOverride) power = 100;
    }
    physical = atkHigherThanSpa;
  } else if (moveIdent === "tera-starstorm" && teraA) {
    moveType = "星晶";
    stellarMove = true;
    physical = atkHigherThanSpa;
  } else if (
    (moveIdent === "photon-geyser" && !isConverted) ||
    (hasZEx && zEx.name === "焚天灭世炽光爆")
  ) {
    physical = atkHigherThanSpa;
  }

  // 终结之地/始源之海 直接蒸发/熄灭
  if (rawWeather === "harsh_sun" && moveType === "水") {
    return { rolls: [0], effectiveness: 0, hp: d.stats.hp, immune_by: "大日照" };
  }
  if (rawWeather === "harsh_rain" && moveType === "火") {
    return { rolls: [0], effectiveness: 0, hp: d.stats.hp, immune_by: "大雨" };
  }

  // 特性免疫（在招式属性派生之后、考虑破格）
  const immuneTypes = IMMUNE_ABILITIES[effDAbil] || [];
  if (immuneTypes.includes(moveType)) {
    return { rolls: [0], effectiveness: 0, hp: d.stats.hp, immune_by: effDAbil };
  }

  // Z / 极巨换算（以原始威力为输入）
  if (hasZEx) {
    power = zEx.power || power;
    if (zEx.damage_class === "physical") physical = true;
    else if (zEx.damage_class === "special") physical = false;
  } else if (opt.z_move) {
    power = zPower(move.power || power, moveIdent);
  } else if (opt.max_move) {
    const gmax = opt.gmax_move;
    power =
      gmax && gmax.power
        ? gmax.power
        : maxPower(move.power || power, moveType || move.type_zh || "", moveIdent);
  }

  if (!power || move.damage_class === "status") {
    return { rolls: [], effectiveness: 1, hp: d.stats.hp, error: "status_or_no_power" };
  }

  // 条件威力变动招式（非 Z/极巨、无手动威力覆盖）
  if (!isConverted && !manualOverride) {
    if (moveIdent === "pursuit" && opt.is_switching_out) power = power * 2;
    if (
      (moveIdent === "facade" || move.name_zh === "硬撑") &&
      (atkBurned || isPoisoned(atkStatuses) || isParalyzed(atkStatuses))
    ) {
      power = power * 2;
    }
    if (moveIdent === "venoshock" && isPoisoned(defStatuses)) power = power * 2;
    if (moveIdent === "hex" && defHasStatus) power = power * 2;
    if (moveIdent === "acrobatics" && !(a.item || "")) power = power * 2;
    if (
      moveIdent === "rising-voltage" &&
      opt.terrain === "electric" &&
      _grounded(d, opt, ignoresAbility)
    ) {
      power = power * 2;
    }
    if (moveIdent === "stored-power" || moveIdent === "power-trip") {
      let posBoosts = 0;
      for (const v of Object.values(atkBoosts)) {
        if (typeof v === "number" && v > 0) posBoosts += v;
      }
      power = 20 + 20 * posBoosts;
    }
  }

  // 威力阶段修正（bpMods 4096 分数链）
  const bpMods: number[] = [];
  if (opt.helping_hand) bpMods.push(6144);

  const atkGrounded = _grounded(a, opt);
  const defGrounded = _grounded(d, opt, ignoresAbility);
  const terrain = opt.terrain || "";
  if (atkGrounded) {
    if (
      (terrain === "electric" && moveType === "电") ||
      (terrain === "psychic" && moveType === "超能力") ||
      (terrain === "grassy" && moveType === "草")
    ) {
      bpMods.push(5325);
    }
    if (!isConverted && moveIdent === "expanding-force" && terrain === "psychic") {
      bpMods.push(6144);
    }
    if (!isConverted && moveIdent === "misty-explosion" && terrain === "misty") {
      bpMods.push(6144);
    }
  }
  if (!isConverted && moveIdent === "psyblade" && terrain === "electric") {
    bpMods.push(6144);
  }
  if (defGrounded) {
    if (
      (terrain === "misty" && moveType === "龙") ||
      (terrain === "grassy" &&
        (moveIdent === "earthquake" || moveIdent === "bulldoze" || moveIdent === "magnitude"))
    ) {
      bpMods.push(2048);
    }
  }

  const auras = opt.auras || {};
  const auraActive =
    (auras.fairy && moveType === "妖精") ||
    (auras.dark && moveType === "恶") ||
    (aAbil === "妖精气场" && moveType === "妖精") ||
    (dAbil === "妖精气场" && moveType === "妖精") ||
    (aAbil === "暗黑气场" && moveType === "恶") ||
    (dAbil === "暗黑气场" && moveType === "恶");
  if (auraActive) {
    bpMods.push(auras.break || aAbil === "气场破坏" || dAbil === "气场破坏" ? 3072 : 5448);
  }
  if (opt.battery && !physical) bpMods.push(5325);
  if (opt.power_spot) bpMods.push(5325);

  if (
    !isConverted &&
    moveIdent === "knock-off" &&
    !opt.magic_room &&
    !isUnremovableItem(d.item || "")
  ) {
    bpMods.push(6144);
  }

  // 威力阶段特性修正
  if (aAbil === "技术高手" && power <= 60 && !isConverted) bpMods.push(6144);
  if (aAbil === "中毒激升" && physical && isPoisoned(atkStatuses)) bpMods.push(6144);
  if (aAbil === "受热激升" && !physical && atkBurned) bpMods.push(6144);
  if (effDAbil === "干燥皮肤" && moveType === "火") bpMods.push(5120);

  // 威力阶段道具修正（魔法空间下失效）
  if (aItem === "力量头带" && physical) bpMods.push(4505);
  else if (aItem === "博识眼镜" && !physical) bpMods.push(4505);
  else if (TYPE_BOOST_ITEMS[aItem] === moveType) bpMods.push(4915);
  else if (
    aItem === "心之水滴" &&
    sideMatchesSpecies(a, [380, 381], "lati") &&
    (moveType === "龙" || moveType === "超能力")
  ) {
    bpMods.push(4915);
  } else if (
    (aItem === "金刚宝珠" || aItem === "大金刚宝玉") &&
    sideMatchesSpecies(a, [483], "dialga") &&
    (moveType === "钢" || moveType === "龙")
  ) {
    bpMods.push(4915);
  } else if (
    (aItem === "白玉宝珠" || aItem === "大白宝玉") &&
    sideMatchesSpecies(a, [484], "palkia") &&
    (moveType === "水" || moveType === "龙")
  ) {
    bpMods.push(4915);
  } else if (
    (aItem === "白金宝珠" || aItem === "大白金宝玉") &&
    sideMatchesSpecies(a, [487], "giratina") &&
    (moveType === "幽灵" || moveType === "龙")
  ) {
    bpMods.push(4915);
  } else if (OGERPON_MASKS.has(aItem) && sideMatchesSpecies(a, [1017], "ogerpon")) {
    bpMods.push(4915);
  } else if (!isConverted && TYPE_GEM_ITEMS[aItem] === moveType) {
    bpMods.push(5325);
  }

  power = Math.max(1, pokeRoundRatio(power * chainMods(bpMods)));

  // Gen 9 太晶 60 威力保底（非先制、非多段、非 Z/极巨、非变动威力、匹配太晶属性或星晶）
  if (
    teraA &&
    !isConverted &&
    !MULTIHIT[moveIdent] &&
    (move.priority || 0) <= 0 &&
    move.power &&
    !VARIABLE_BP_NO_TERA_FLOOR.has(moveIdent) &&
    (teraA === "星晶" || teraA === moveType) &&
    power < 60
  ) {
    power = 60;
  }

  // 属性相性（防守方太晶后属性替换；星晶保持原属性）
  const effTypes = teraD === "" || teraD === "星晶" ? defTypes : [teraD];
  const hasScrappy = aAbil === "胆量" || aAbil === "心眼";
  const ironBallGrounded = dItem === "黑色铁球";
  const balloonImmune = dItem === "气球" && !opt.gravity && moveIdent !== "thousand-arrows";
  const levitateImmune = !ignoresAbility && isLevitate(dAbil) && !opt.gravity && !ironBallGrounded;

  let eff: number;
  if (stellarMove) {
    eff = teraD ? 2.0 : 1.0;
  } else if (balloonImmune && moveType === "地面") {
    eff = 0.0;
  } else {
    eff = effectiveness(
      moveType,
      effTypes,
      isConverted ? "" : moveIdent,
      levitateImmune,
      Boolean(opt.foresight || hasScrappy),
      Boolean(opt.gravity),
      rawWeather === "air",
      ironBallGrounded,
    );
  }

  if (effDAbil === "神奇守护" && eff <= 1 && eff > 0) {
    return { rolls: [0], effectiveness: 0, hp: d.stats.hp, immune_by: "神奇守护" };
  }
  if (eff === 0) {
    const zero: {
      rolls: number[];
      effectiveness: number;
      hp: number;
      immune_by?: string;
    } = {
      rolls: [0],
      effectiveness: 0,
      hp: d.stats.hp,
    };
    if (balloonImmune && moveType === "地面") zero.immune_by = "气球";
    return zero;
  }
  if (effDAbil === "太晶甲壳" && dfhFull && eff >= 1) {
    eff = 0.5;
  }

  // 攻防能力值
  const atkSt = Object.assign({}, a.stats) as Stats;
  const defSt = Object.assign({}, d.stats) as Stats;
  if (opt.wonder_room) {
    [atkSt.def, atkSt.spd] = [atkSt.spd, atkSt.def];
    [defSt.def, defSt.spd] = [defSt.spd, defSt.def];
  }

  const alwaysCrit = !isConverted && ALWAYS_CRIT_MOVES.has(moveIdent);
  const critBlocked = CRIT_IMMUNE_ABILITIES.has(effDAbil);
  const crit = critBlocked ? false : Boolean(opt.crit || alwaysCrit);

  const isBodyPress = !isConverted && moveIdent === "body-press";
  const isFoulPlay = !isConverted && moveIdent === "foul-play";
  const defOverridePhysical = !isConverted && DEF_OVERRIDE_SPECIAL_MOVES.has(moveIdent);
  const defStatPhysical = defOverridePhysical ? true : physical;

  const atkKey: "atk" | "def" | "spa" = isBodyPress ? "def" : physical ? "atk" : "spa";
  const defKey: "def" | "spd" = defStatPhysical ? "def" : "spd";

  const atkSourceStats = isFoulPlay ? defSt : atkSt;
  const atkSourceBoosts = isFoulPlay ? d.boosts || {} : a.boosts || {};

  const ignoreAtkBoosts = effDAbil === "纯朴";
  const ignoreDefBoosts =
    aAbil === "纯朴" || (!isConverted && IGNORE_DEF_BOOST_MOVES.has(moveIdent));

  const boostA = ignoreAtkBoosts ? 0 : atkSourceBoosts[atkKey] || 0;
  const boostD = ignoreDefBoosts ? 0 : (d.boosts || {})[defKey] || 0;

  let atkV =
    crit && boostA < 0 ? atkSourceStats[atkKey] : _modifiedStat(atkSourceStats[atkKey], boostA);
  let defV = crit && boostD > 0 ? defSt[defKey] : _modifiedStat(defSt[defKey], boostD);

  // 活力在 atMods 之前独立 pokeRound（对齐 Gen 9 Showdown / @smogon/calc）
  if (aAbil === "活力" && physical) {
    atkV = pokeRoundRatio(atkV * 6144);
  }

  // 攻击端 atMods（4096 分数链）
  const atMods: number[] = [];
  if (aAbil === "毅力" && physical && atkHasStatus) atMods.push(6144);
  if ((aAbil === "大力士" || aAbil === "瑜伽之力") && physical) atMods.push(8192);
  if (aAbil === "太阳之力" && !physical && weather === "sun") atMods.push(6144);
  if (aAbil === "绯红脉动" && physical && weather === "sun") atMods.push(5461);
  if (aAbil === "强子引擎" && !physical && terrain === "electric") atMods.push(5461);
  if (
    (aAbil === "古代活性" && (weather === "sun" || aItem === "驱劲能量")) ||
    (aAbil === "夸克充能" && (terrain === "electric" || aItem === "驱劲能量"))
  ) {
    const bestA = highestParadoxStat(a.stats);
    if ((physical && bestA === "atk") || (!physical && bestA === "spa")) {
      atMods.push(5325);
    }
  }
  const ruin = opt.ruin || {};
  if ((ruin.tablets || dAbil === "灾祸之简") && aAbil !== "灾祸之简" && physical) {
    atMods.push(3072);
  }
  if ((ruin.vessel || dAbil === "灾祸之鼎") && aAbil !== "灾祸之鼎" && !physical) {
    atMods.push(3072);
  }
  if ((opt.flower_gift || aAbil === "花之礼") && weather === "sun" && physical) atMods.push(6144);
  if ((opt.steely_spirit || aAbil === "钢之意志" || aAbil === "钢能力者") && moveType === "钢") {
    atMods.push(6144);
  }
  if (aAbil === "龙颚" && moveType === "龙") atMods.push(6144);
  if (aAbil === "电晶体" && moveType === "电") atMods.push(5325);
  if (aAbil === "水泡" && moveType === "水") atMods.push(8192);

  // 攻方能力道具（极巨化压制讲究系列；魔法空间已清空 aItem）
  const atkDynamaxed = Boolean(a.is_dynamax || isMax);
  if (!atkDynamaxed) {
    if (aItem === "讲究头带" && physical) atMods.push(6144);
    else if (aItem === "讲究眼镜" && !physical) atMods.push(6144);
  }
  if (aItem === "电气球" && sideMatchesSpecies(a, [25], "pikachu")) atMods.push(8192);
  if (
    aItem === "粗骨头" &&
    physical &&
    (sideMatchesSpecies(a, [104], "cubone") || sideMatchesSpecies(a, [105], "marowak"))
  ) {
    atMods.push(8192);
  }
  if (aItem === "深海之牙" && !physical && sideMatchesSpecies(a, [366], "clamperl")) {
    atMods.push(8192);
  }

  // 防守方减半攻方特性的修正（厚脂肪/洁净之盐/耐热/水泡）
  if (effDAbil === "厚脂肪" && (moveType === "火" || moveType === "冰")) atMods.push(2048);
  if (effDAbil === "洁净之盐" && moveType === "幽灵") atMods.push(2048);
  if (effDAbil === "耐热" && moveType === "火") atMods.push(2048);
  if (effDAbil === "水泡" && moveType === "火") atMods.push(2048);

  atkV = Math.max(1, pokeRoundRatio(atkV * chainMods(atMods)));

  // 防御端 dfMods（4096 分数链）
  if (weather === "snow" && effTypes.includes("冰") && defStatPhysical) {
    defV = rndHalfDown(defV * 1.5);
  }
  if (weather === "sand" && effTypes.includes("岩石") && !defStatPhysical) {
    defV = rndHalfDown(defV * 1.5);
  }

  const dfMods: number[] = [];
  if ((ruin.sword || aAbil === "灾祸之剑") && dAbil !== "灾祸之剑" && defStatPhysical) {
    dfMods.push(3072);
  }
  if ((ruin.beads || aAbil === "灾祸之玉") && dAbil !== "灾祸之玉" && !defStatPhysical) {
    dfMods.push(3072);
  }
  if ((opt.flower_gift_d || dAbil === "花之礼") && weather === "sun" && !defStatPhysical) {
    dfMods.push(6144);
  }
  if (effDAbil === "毛皮大衣" && defStatPhysical) dfMods.push(8192);
  if (effDAbil === "神奇鳞片" && defStatPhysical && defHasStatus) dfMods.push(6144);
  if (effDAbil === "草之毛皮" && defStatPhysical && terrain === "grassy") dfMods.push(6144);
  if (
    (dAbil === "古代活性" && (weather === "sun" || dItem === "驱劲能量")) ||
    (dAbil === "夸克充能" && (terrain === "electric" || dItem === "驱劲能量"))
  ) {
    const bestD = highestParadoxStat(d.stats);
    if ((defStatPhysical && bestD === "def") || (!defStatPhysical && bestD === "spd")) {
      dfMods.push(5325);
    }
  }
  if (dItem === "突击背心" && !defStatPhysical) dfMods.push(6144);
  if (dItem === "进化奇石" && d.can_evolve) dfMods.push(6144);
  if (dItem === "深海鳞片" && !defStatPhysical && sideMatchesSpecies(d, [366], "clamperl")) {
    dfMods.push(8192);
  }
  defV = Math.max(1, pokeRoundRatio(defV * chainMods(dfMods)));

  // 基础伤害
  let base = Math.floor(
    Math.floor((Math.floor(Math.floor((2 * a.level) / 5 + 2) * power) * atkV) / defV) / 50 + 2,
  );
  const spreadActive =
    isSpreadOverride !== undefined
      ? isSpreadOverride
      : moveIdent === "tera-starstorm"
        ? Boolean(teraA)
        : moveIdent === "expanding-force" && !isConverted && terrain === "psychic" && atkGrounded
          ? true
          : Boolean(move.is_spread && !isConverted);
  if (doubles && spreadActive) base = rndHalfDown((base * 3072) / 4096);

  if (moveIdent === "hydro-steam" && weather === "sun") {
    base = rndHalfDown((base * 6144) / 4096);
  } else if (
    (weather === "sun" && moveType === "火") ||
    (weather === "rain" && moveType === "水")
  ) {
    base = rndHalfDown((base * 6144) / 4096);
  } else if (
    (weather === "sun" && moveType === "水") ||
    (weather === "rain" && moveType === "火")
  ) {
    base = rndHalfDown((base * 2048) / 4096);
  }
  if (crit) base = Math.floor(base * 1.5);

  // STAB（精确 Gen 9 太晶 / 适应力 / 星晶逻辑）
  let stabMod = 4096;
  const matchesBase = atkTypes.includes(moveType);
  if (teraA === "星晶") {
    stabMod = matchesBase ? 8192 : 4915;
  } else if (teraA) {
    const matchesTera = teraA === moveType;
    if (matchesBase && matchesTera) {
      stabMod = aAbil === "适应力" ? 9216 : 8192;
    } else if (matchesTera) {
      stabMod = aAbil === "适应力" ? 8192 : 6144;
    } else if (matchesBase) {
      // 太晶改变当前属性后，适应力不再作用于非当前属性的原属性招式
      stabMod = 6144;
    }
  } else if (matchesBase) {
    stabMod = aAbil === "适应力" ? 8192 : 6144;
  }

  const isFacade = moveIdent === "facade" || move.name_zh === "硬撑" || move.name_zh === "装模作样";
  const applyBurn = atkBurned && physical && aAbil !== "毅力" && !isFacade;

  // finalMod 4096 链
  const mods: number[] = [];
  const screen = opt.screen || "";
  const screenOn = screen === (physical ? "reflect" : "light_screen") || screen === "aurora";
  const bypassScreen =
    crit || aAbil === "穿透" || (!isConverted && SCREEN_BREAK_MOVES.has(moveIdent));
  if (screenOn && !bypassScreen) mods.push(doubles ? 2732 : 2048);

  if ((aAbil === "脑核之力" || aAbil === "超感知") && eff > 1) mods.push(5120);
  else if (aAbil === "狙击手" && crit) mods.push(6144);
  else if (aAbil === "有色眼镜" && eff < 1) mods.push(8192);

  if (!isConverted && SUPER_EFFECTIVE_BOOST_MOVES.has(moveIdent) && eff > 1) mods.push(5461);

  if (
    d.is_dynamax &&
    (DYNAMAX_SUPER_IDENTS.has(moveIdent) || DYNAMAX_SUPER_NAMES.has(move.name_zh || ""))
  ) {
    mods.push(8192);
  }

  // 满血减伤（多重鳞片受破格影响，幻影防守不受破格影响）
  if (dfhFull && (effDAbil === "多重鳞片" || dAbil === "幻影防守" || dAbil === "影甲")) {
    mods.push(2048);
  }
  if (effDAbil === "冰鳞粉" && !physical) mods.push(2048);
  // 过滤/坚硬岩石受破格影响，棱镜装甲不受破格影响
  if (
    eff > 1 &&
    (effDAbil === "过滤" ||
      effDAbil === "滤芯" ||
      effDAbil === "坚硬岩石" ||
      dAbil === "棱镜装甲" ||
      dAbil === "Prism装甲")
  ) {
    mods.push(3072);
  }
  if (effDAbil === "毛茸茸" && moveType === "火") mods.push(8192);
  if (opt.friend_guard) mods.push(3072);

  // 抗属性树果（魔法空间已清空 dItem）
  const berryType = RESIST_BERRY_ITEMS[dItem];
  if (berryType && berryType === moveType && (eff > 1 || berryType === "一般")) {
    mods.push(2048);
  }

  if (aItem === "达人带" && eff > 1 && !isZ) mods.push(4915);
  else if (aItem === "生命宝珠" && !isZ) mods.push(5324);

  const finalMod = chainMods(mods);

  const rolls: number[] = [];
  for (let i = 0; i < 16; i++) {
    let dmg = Math.floor((base * (85 + i)) / 100);
    if (stabMod !== 4096) dmg = (dmg * stabMod) / 4096;
    dmg = Math.floor(rndHalfDown(dmg) * eff);
    if (applyBurn) dmg = Math.floor(dmg / 2);
    rolls.push(Math.max(1, rndHalfDown((dmg * finalMod) / 4096)));
  }

  return {
    base,
    rolls,
    effectiveness: eff,
    hp: defSt.hp,
    z_move_name: zEx.name,
  };
}

function _resolveHitCount(a: Side, moveIdent: string, opt: CalcOptions): number {
  const isConverted = Boolean(
    opt.z_move || opt.max_move || (opt.z_exclusive && Object.keys(opt.z_exclusive).length),
  );
  if (isConverted) return 1;
  if (typeof opt.hits === "number" && opt.hits >= 1) return Math.floor(opt.hits);
  const mh = MULTIHIT[moveIdent];
  if (!mh) return 1;
  const [lo, hi] = mh;
  if (lo === hi) return hi;
  if (moveIdent === "population-bomb") return 10;
  if (hi === 5) {
    if (a.ability === "连续攻击") return 5;
    const item = opt.magic_room ? "" : a.item || "";
    if (item === "机变骰子") return 4;
    return 3;
  }
  return hi;
}

export function calcDamageModern(a: Side, d: Side, move: Move, opt: CalcOptions): CalcResult {
  const zEx = opt.z_exclusive || {};
  const hasZEx = Boolean(zEx && Object.keys(zEx).length);
  const isConverted = Boolean(opt.z_move || opt.max_move || hasZEx);
  const moveIdent = move.identifier || "";

  if (move.damage_class === "status" || (hasZEx && zEx.no_damage)) {
    return { error: "status_or_no_power", z_move_name: zEx.name } as CalcResult;
  }

  const rawPower = opt.move_power_override || move.power || 0;
  if (!rawPower && !isConverted) {
    return { error: "status_or_no_power" } as CalcResult;
  }

  // 满血判定：键缺失 = 默认满血；显式 null/false = 已被削血
  const dfhFull = opt.defender_full_hp === undefined ? true : Boolean(opt.defender_full_hp);

  const hits = _resolveHitCount(a, moveIdent, opt);
  const escalatingPowers: number[] | null =
    !isConverted && !opt.move_power_override && moveIdent === "triple-axel"
      ? [20, 40, 60].slice(0, hits)
      : !isConverted && !opt.move_power_override && moveIdent === "triple-kick"
        ? [10, 20, 30].slice(0, hits)
        : null;

  const first = _calcSingleHitRolls(
    a,
    d,
    move,
    opt,
    escalatingPowers ? escalatingPowers[0]! : rawPower,
    dfhFull,
  );
  if (first.error) {
    return { error: first.error, z_move_name: first.z_move_name } as CalcResult;
  }
  if (first.effectiveness === 0) {
    return _zeroResult(first.hp, opt, first.immune_by);
  }

  let rolls = first.rolls;
  if (escalatingPowers && escalatingPowers.length > 1) {
    rolls = rolls.slice();
    for (let h = 1; h < escalatingPowers.length; h++) {
      const nextHit = _calcSingleHitRolls(a, d, move, opt, escalatingPowers[h]!, false);
      for (let i = 0; i < 16; i++) rolls[i] = rolls[i]! + nextHit.rolls[i]!;
    }
  } else if (hits > 1) {
    const restHit = dfhFull ? _calcSingleHitRolls(a, d, move, opt, rawPower, false) : first;
    rolls = rolls.map((v, i) => v + restHit.rolls[i]! * (hits - 1));
  }

  const aAbil = a.ability || "";
  const ignoresAbility =
    MOLD_BREAKER_ABILITIES.has(aAbil) ||
    (!isConverted && MOLD_BREAKER_MOVES.has(moveIdent)) ||
    (hasZEx && MOLD_BREAKER_Z_NAMES.has(zEx.name || ""));
  const dItem = opt.magic_room ? "" : d.item || "";
  const sturdyActive = !ignoresAbility && (d.ability || "") === "结实";
  const sashActive = Boolean((opt.defender_sash && !opt.magic_room) || dItem === "气势披带");

  const koOpt = Object.assign({}, opt, {
    defender_full_hp: dfhFull,
    defender_sash: sashActive,
    defender_sturdy: sturdyActive,
    hits,
  });

  const hp = first.hp;
  const minDmg = Math.min(...rolls);
  const maxDmg = Math.max(...rolls);
  const pct = [Math.floor((minDmg * 1000) / hp) / 10, Math.floor((maxDmg * 1000) / hp) / 10];
  const ko = koSummary(rolls, hp, koOpt);
  const result: CalcResult = {
    rolls,
    min: minDmg,
    max: maxDmg,
    effectiveness: first.effectiveness,
    label:
      EFFECTIVENESS_LABEL[first.effectiveness] !== undefined
        ? EFFECTIVENESS_LABEL[first.effectiveness]!
        : "×" + first.effectiveness,
    hp,
    pct_min: pct[0]!,
    pct_max: pct[1]!,
    ohko: ko.probs["1"]! >= 100.0,
    ko,
  };
  if (first.base !== undefined) result.base = first.base;
  if (hits > 1) result.hits = hits;
  if (first.z_move_name) result.z_move_name = first.z_move_name;
  return result;
}

export interface Hazards {
  rocks?: boolean;
  spikes?: number;
  salt_cure?: boolean;
  leech_seed?: boolean;
  [k: string]: any;
}

export function hazardDamage(
  defTypes: string[],
  hp: number,
  hazards: Hazards,
  grounded: boolean,
): number {
  let total = 0;
  if (hazards.rocks) {
    let mult = 1.0;
    for (const t of defTypes) {
      mult *= CHART["岩石"]![t] === undefined ? 1 : CHART["岩石"]![t]!;
    }
    total += Math.floor(hp * 0.125 * mult);
  }
  const spikes = hazards.spikes || 0;
  if (spikes && grounded) {
    const frac: Record<number, number> = { 1: 1 / 8, 2: 1 / 6, 3: 1 / 4 };
    total += Math.floor(hp * frac[Math.min(3, spikes)]!);
  }
  if (hazards.salt_cure) {
    const frac = defTypes.some((t) => t === "水" || t === "钢") ? 1 / 4 : 1 / 8;
    total += Math.floor(hp * frac);
  }
  if (hazards.leech_seed) total += Math.floor(hp / 8);
  return Math.min(hp > 1 ? hp - 1 : 0, total);
}

export function koSummary(rolls: number[], hp: number, opt: CalcOptions): KoSummary {
  const fullHp = opt.defender_full_hp === undefined ? true : Boolean(opt.defender_full_hp);
  const hits = typeof opt.hits === "number" ? opt.hits : 1;
  const sashOn = Boolean(opt.defender_sash && !opt.magic_room);
  const sturdyOn = Boolean(opt.defender_sturdy);
  const surviveOneHit = (sashOn || sturdyOn) && fullHp && hits === 1 && hp > 1;
  const nRolls = rolls.length || 1;

  let dist = new Map<number, number>([[0, 1.0]]);
  const probs: Record<string, number> = {};
  for (let n = 1; n <= 4; n++) {
    const nxt = new Map<number, number>();
    for (const [s, p] of dist) {
      for (const r of rolls) {
        // 满血气势披带/结实：仅首击且单段触发，单次伤害封顶 hp - 1（残 1 HP），
        // 后续回合从实际已扣血量累加，避免低伤招式误判 100% 2HKO
        const effR = n === 1 && surviveOneHit && r >= hp ? hp - 1 : r;
        const nextSum = s + effR;
        nxt.set(nextSum, (nxt.get(nextSum) || 0) + p / nRolls);
      }
    }
    dist = nxt;
    let acc = 0;
    for (const [s, p] of dist) if (s >= hp) acc += p;
    probs[String(n)] = Math.round(acc * 100 * 100) / 100;
  }

  let guaranteed: number | null = null;
  for (const n of [1, 2, 3, 4]) {
    if (probs[String(n)]! >= 100.0) {
      guaranteed = n;
      break;
    }
  }
  if (guaranteed === null && probs["4"]! > 0) guaranteed = -1;
  return { guaranteed_turns: guaranteed, probs };
}

export function calcDamage(a: Side, d: Side, move: Move, opt: CalcOptions): CalcResult {
  return calcDamageModern(a, d, move, opt);
}
