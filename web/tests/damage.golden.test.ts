/* damage.golden.test.ts —— 伤害引擎黄金用例（原 tests/test_damage.py 用例移植，
 * 基准向量 = Bulbapedia「Damage」页官方算例）。Python 版退役后此文件为公式层
 * 行为回归资产（数值对拍由 calib.test.ts 承担）。 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { setLoader } from "../src/data/core";
import { calc, calcBatch } from "../src/data/calc";
import {
  calcDamage,
  calcModernStats,
  hazardDamage,
  koSummary,
  pokeRoundRatio,
  zPower,
  maxPower,
  type Side,
  type Move,
} from "../src/data/damage";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "web", "public", "data");
setLoader((rel) => Promise.resolve(JSON.parse(readFileSync(path.join(DATA, rel), "utf-8"))));

function glaceonGarchompVector(crit = false) {
  /** 75级冰伊布(攻击123) 冰牙(65物理冰,STAB) vs 163防烈咬陆鲨(龙/地) → 168~196。
   * 属性相性 4 倍；无其他修正；会心一击 ×1.5。 */
  const a: Side = {
    types: "冰",
    level: 75,
    stats: { atk: 123, def: 100, spa: 200, spd: 150, spe: 100, hp: 200 },
    item: "",
    ability: "",
    boosts: {},
  };
  const d: Side = {
    types: "龙,地面",
    level: 75,
    stats: { atk: 150, def: 163, spa: 100, spd: 110, spe: 102, hp: 270 },
    item: "",
    ability: "",
    boosts: {},
    is_dynamax: false,
  };
  const move: Move = {
    name_zh: "冰牙",
    identifier: "ice-fang",
    type_zh: "冰",
    damage_class: "physical",
    power: 65,
  };
  return calcDamage(a, d, move, { crit });
}

describe("damage 黄金用例（Bulbapedia 官方算例）", () => {
  it("官方基准向量 168~196（4 倍相性）", () => {
    const r = glaceonGarchompVector();
    expect([r.min, r.max]).toEqual([168, 196]);
    expect(r.effectiveness).toBe(4);
    expect(r.rolls.length).toBe(16);
    expect(r.rolls[0]).toBe(168);
    expect(r.rolls[r.rolls.length - 1]).toBe(196);
  });

  it("会心 ×1.5（作用于基础伤害，随机最先 floor，STAB 4096 分数链）", () => {
    const r = glaceonGarchompVector(true);
    expect([r.min, r.max]).toEqual([244, 292]);
  });

  it("幽灵免疫一般", () => {
    const r = calcDamage(
      {
        types: "一般",
        level: 50,
        stats: { atk: 100, def: 100, spa: 100, spd: 100, spe: 100, hp: 100 },
        item: "",
        ability: "",
        boosts: {},
      },
      {
        types: "幽灵",
        level: 50,
        stats: { atk: 100, def: 100, spa: 100, spd: 100, spe: 100, hp: 100 },
        item: "",
        ability: "",
        boosts: {},
      },
      {
        name_zh: "破坏光线",
        identifier: "hyper-beam",
        type_zh: "一般",
        damage_class: "special",
        power: 150,
      },
      {},
    );
    expect(r.effectiveness).toBe(0);
    expect(r.max).toBe(0);
  });

  it("漂浮免疫地面", () => {
    const r = calcDamage(
      {
        types: "地面",
        level: 50,
        stats: { atk: 150, def: 100, spa: 100, spd: 100, spe: 100, hp: 100 },
        item: "",
        ability: "",
        boosts: {},
      },
      {
        types: "超能力,飞行",
        level: 50,
        stats: { atk: 100, def: 100, spa: 100, spd: 100, spe: 100, hp: 100 },
        item: "",
        ability: "漂浮",
        boosts: {},
      },
      {
        name_zh: "地震",
        identifier: "earthquake",
        type_zh: "地面",
        damage_class: "physical",
        power: 100,
      },
      {},
    );
    expect(r.max).toBe(0);
  });

  it("能力值计算（烈咬陆鲨 50 级固执 252 攻）", () => {
    const form = { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 };
    const evs = { hp: 0, atk: 252, def: 0, spa: 0, spd: 4, spe: 252 };
    const ivs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
    const nature = { up: "atk", down: "spa" };
    const s = calcModernStats(form, 50, nature, evs, ivs, "", false);
    expect(s.hp).toBe(183);
    expect(s.atk).toBe(200);
    expect(s.spa).toBe(90);
  });

  it("极巨化 HP×2 与巨兽系 ×2", () => {
    const a: Side = {
      types: "钢",
      level: 100,
      stats: { atk: 200, def: 150, spa: 100, spd: 150, spe: 100, hp: 100 },
      item: "",
      ability: "",
      boosts: {},
    };
    const dNormal: Side = {
      types: "龙",
      level: 100,
      stats: { atk: 150, def: 150, spa: 100, spd: 120, spe: 100, hp: 300 },
      item: "",
      ability: "",
      boosts: {},
    };
    const move: Move = {
      name_zh: "巨兽斩击",
      identifier: "behemoth-blade",
      type_zh: "钢",
      damage_class: "physical",
      power: 100,
    };
    const r1 = calcDamage(a, dNormal, move, {});
    const dMax = { ...dNormal, is_dynamax: true, stats: { ...dNormal.stats, hp: 600 } };
    const r2 = calcDamage(a, dMax, move, {});
    expect(r2.hp).toBe(600);
    expect([r2.min, r2.max]).toEqual([r1.min! * 2, r1.max! * 2]);
  });

  it("灼伤减半物理 / 毅性反转", () => {
    const base = vector();
    const burned = vector({ burn: true });
    expect(burned.max!).toBeLessThan(base.max!);
    const guts = calcDamage(
      {
        types: "火",
        level: 50,
        stats: { atk: 150, def: 100, spa: 150, spd: 100, spe: 100, hp: 160 },
        item: "",
        ability: "毅力",
        boosts: {},
      },
      vectorSideD(),
      vectorMove(),
      { burn: true },
    );
    expect(guts.max!).toBeGreaterThan(base.max!);
  });

  it("Z/极巨威力表档位与特例", () => {
    expect(zPower(85, "test")).toBe(160);
    expect(zPower(150, "test")).toBe(200);
    expect(zPower(90, "hex")).toBe(160);
    expect(maxPower(90, "火", "test")).toBe(130);
    expect(maxPower(90, "格斗", "test")).toBe(90);
    expect(maxPower(120, "火", "test")).toBe(140);
    // 多段：2~5 段取 3 段；固定 2 段 Z 用单段、极巨取 2 倍
    expect(zPower(25, "rock-blast")).toBe(140);
    expect(maxPower(25, "岩石", "rock-blast")).toBe(130);
    expect(zPower(30, "double-kick")).toBe(100);
    expect(maxPower(30, "格斗", "double-kick")).toBe(80);
    expect(maxPower(15, "水", "water-shuriken")).toBe(90);
    expect(maxPower(20, "冰", "triple-axel")).toBe(140);
    expect(maxPower(50, "一般", "weather-ball")).toBe(130);
  });

  it("太晶 STAB 与防守方相性替换", () => {
    const a: Side = {
      types: "一般",
      level: 50,
      stats: { atk: 150, def: 100, spa: 150, spd: 100, spe: 100, hp: 160 },
      item: "",
      ability: "",
      boosts: {},
    };
    const d: Side = {
      types: "钢",
      level: 50,
      stats: { atk: 100, def: 120, spa: 100, spd: 120, spe: 90, hp: 190 },
      item: "",
      ability: "",
      boosts: {},
      is_dynamax: false,
    };
    const move = vectorMove();
    const base = calcDamage(a, d, move, {});
    const teraAtk = calcDamage({ ...a, tera_type: "一般" }, d, move, {});
    expect(teraAtk.max!).toBeGreaterThan(base.max!);
    const teraDef = calcDamage(a, { ...d, tera_type: "钢" }, move, {});
    expect(teraDef.effectiveness).toBe(base.effectiveness);
    const teraDef2 = calcDamage(a, { ...d, tera_type: "幽灵" }, move, {});
    expect(teraDef2.effectiveness).toBe(0);
  });

  it("帮助为威力阶段修正（bpMods 6144/4096）", () => {
    const base = vectorWith({ power: 65 });
    const helped = vectorWith({ power: 97 });
    const same = vectorWith({ power: 65, helping_hand: true });
    expect(same.min).toBe(helped.min);
    expect(same.max).toBe(helped.max);
    expect(same.max!).toBeGreaterThan(base.max!);
  });

  it("极光幕等同屏幕，会心无视壁", () => {
    const plain = vectorWith({});
    const veiled = vectorWith({ screen: "aurora" });
    expect(veiled.max!).toBeLessThan(plain.max!);
    const critPlain = vectorWith({ crit: true });
    const critVeiled = vectorWith({ screen: "aurora", crit: true });
    expect(critVeiled.max).toBe(critPlain.max);
  });

  it("青草场地仅削弱接地防守方的地震/跺脚", () => {
    const base = vectorWith({ move_type: "地面", power: 90, identifier: "earthquake" });
    const grassy = vectorWith({
      move_type: "地面",
      power: 90,
      identifier: "earthquake",
      terrain: "grassy",
    });
    const expected = vectorWith({ move_type: "地面", power: 45, identifier: "earthquake" });
    expect(grassy.max).toBe(expected.max);
    expect(expected.max!).toBeLessThan(base.max!);
    const other = vectorWith({
      move_type: "地面",
      power: 90,
      identifier: "test-move",
      terrain: "grassy",
    });
    const otherBase = vectorWith({ move_type: "地面", power: 90, identifier: "test-move" });
    expect(other.max).toBe(otherBase.max);
    const flying = calcDamage(
      vectorSideA({ types: "冰" }),
      vectorSideD({ types: "飞行" }),
      {
        name_zh: "地震",
        identifier: "earthquake",
        type_zh: "地面",
        damage_class: "physical",
        power: 90,
      },
      { terrain: "grassy" },
    );
    const flyingPlain = calcDamage(
      vectorSideA({ types: "冰" }),
      vectorSideD({ types: "飞行" }),
      {
        name_zh: "地震",
        identifier: "earthquake",
        type_zh: "地面",
        damage_class: "physical",
        power: 90,
      },
      {},
    );
    expect(flying.max).toBe(flyingPlain.max);
  });

  it("烈日/大雨别名与沙暴不影响数值", () => {
    const sun = vectorWith({ move_type: "火", power: 90, weather: "sun" });
    const harsh = vectorWith({ move_type: "火", power: 90, weather: "harsh_sun" });
    const neutral = vectorWith({ move_type: "火", power: 90 });
    const sand = vectorWith({ move_type: "火", power: 90, weather: "sand" });
    expect(harsh.max).toBe(sun.max);
    expect(sun.max!).toBeGreaterThan(neutral.max!);
    expect(sand.max).toBe(neutral.max);
  });

  it("雪天冰系防御 / 沙暴岩石系特防", () => {
    const mv: Move = {
      name_zh: "测试",
      identifier: "earthquake",
      type_zh: "地面",
      damage_class: "physical",
      power: 90,
    };
    const plain = calcDamage(vectorSideA(), vectorSideD({ types: "冰" }), mv, {});
    const snowy = calcDamage(vectorSideA(), vectorSideD({ types: "冰" }), mv, { weather: "snow" });
    expect(snowy.max!).toBeLessThan(plain.max!);
    const snowy2 = calcDamage(vectorSideA(), vectorSideD(), mv, { weather: "snow" });
    const plain2 = calcDamage(vectorSideA(), vectorSideD(), mv, {});
    expect(snowy2.max).toBe(plain2.max);
    const fire: Move = {
      name_zh: "测试",
      identifier: "test-move",
      type_zh: "火",
      damage_class: "special",
      power: 90,
    };
    const rockPlain = calcDamage(vectorSideA(), vectorSideD({ types: "岩石" }), fire, {});
    const rockSandy = calcDamage(vectorSideA(), vectorSideD({ types: "岩石" }), fire, {
      weather: "sand",
    });
    expect(rockSandy.max!).toBeLessThan(rockPlain.max!);
  });

  it("双打扩散 3072 与屏幕 2732", () => {
    const mv: Move = {
      name_zh: "测试",
      identifier: "earthquake",
      type_zh: "地面",
      damage_class: "physical",
      power: 90,
      is_spread: true,
    };
    const singles = calcDamage(vectorSideA(), vectorSideD(), mv, {});
    const doubles = calcDamage(vectorSideA(), vectorSideD(), mv, { mode: "doubles" });
    expect(doubles.max!).toBeLessThan(singles.max!);
    const mv2: Move = {
      name_zh: "测试",
      identifier: "test-move",
      type_zh: "冰",
      damage_class: "physical",
      power: 65,
    };
    const s2 = calcDamage(vectorSideA(), vectorSideD(), mv2, { mode: "singles" });
    const d2 = calcDamage(vectorSideA(), vectorSideD(), mv2, { mode: "doubles" });
    expect(s2.max).toBe(d2.max);
    const scr1 = calcDamage(vectorSideA(), vectorSideD(), mv2, { screen: "reflect" });
    const scr2 = calcDamage(vectorSideA(), vectorSideD(), mv2, {
      screen: "reflect",
      mode: "doubles",
    });
    expect(scr2.max!).toBeGreaterThan(scr1.max!);
  });

  it("气场与气场破坏", () => {
    const mv: Move = {
      name_zh: "测试",
      identifier: "test-move",
      type_zh: "妖精",
      damage_class: "physical",
      power: 90,
    };
    const plain = calcDamage(vectorSideA(), vectorSideD(), mv, {});
    const aura = calcDamage(vectorSideA(), vectorSideD(), mv, { auras: { fairy: true } });
    const broken = calcDamage(vectorSideA(), vectorSideD(), mv, {
      auras: { fairy: true, break: true },
    });
    expect(aura.max!).toBeGreaterThan(plain.max!);
    expect(broken.max!).toBeLessThan(plain.max!);
  });

  it("灾祸系特性（剑/简）", () => {
    const mv: Move = {
      name_zh: "测试",
      identifier: "test-move",
      type_zh: "冰",
      damage_class: "physical",
      power: 65,
    };
    const plain = calcDamage(vectorSideA(), vectorSideD(), mv, {});
    const sword = calcDamage(vectorSideA(), vectorSideD(), mv, { ruin: { sword: true } });
    const tablets = calcDamage(vectorSideA(), vectorSideD(), mv, { ruin: { tablets: true } });
    expect(sword.max!).toBeGreaterThan(plain.max!);
    expect(tablets.max!).toBeLessThan(plain.max!);
    const byAb = calcDamage(vectorSideA({ ability: "灾祸之剑" }), vectorSideD(), mv, {});
    expect(byAb.max).toBe(sword.max);
  });

  it("星晶攻击 STAB ×2、星晶防守保原属性", () => {
    const mv: Move = {
      name_zh: "测试",
      identifier: "test-move",
      type_zh: "冰",
      damage_class: "physical",
      power: 65,
    };
    const base = calcDamage(vectorSideA(), vectorSideD(), mv, {});
    const stellar = calcDamage(vectorSideA({ tera_type: "星晶" }), vectorSideD(), mv, {});
    expect(stellar.max!).toBeGreaterThan(base.max!);
    const dStellar = calcDamage(vectorSideA(), vectorSideD({ tera_type: "星晶" }), mv, {});
    expect(dStellar.effectiveness).toBe(4);
    expect(base.effectiveness).toBe(4);
  });

  it("KO 概率与气势披带", () => {
    const mv: Move = {
      name_zh: "测试",
      identifier: "test-move",
      type_zh: "冰",
      damage_class: "physical",
      power: 65,
    };
    const r = calcDamage(vectorSideA(), vectorSideD(), mv, {});
    const ko = r.ko;
    expect(Object.keys(ko.probs).sort()).toEqual(["1", "2", "3", "4"]);
    expect(ko.probs["1"]).toBe(r.ohko ? 100.0 : 0.0);
    expect(ko.probs["2"]!).toBeGreaterThanOrEqual(ko.probs["1"]!);
    const r2 = calcDamage(vectorSideA(), vectorSideD(), mv, { defender_sash: true });
    expect(r2.ko.probs["1"]).toBe(0.0);
    expect(r2.ko.probs["2"]).toBe(100.0);
  });

  it("进场钉子伤害", () => {
    expect(hazardDamage(["飞行"], 100, { rocks: true }, true)).toBe(25);
    expect(hazardDamage(["一般"], 100, { rocks: true }, true)).toBe(12);
    expect(hazardDamage(["一般"], 120, { spikes: 3 }, true)).toBe(30);
    expect(hazardDamage(["一般"], 120, { spikes: 3 }, false)).toBe(0);
    expect(hazardDamage(["水"], 80, { salt_cure: true }, true)).toBe(20);
    expect(hazardDamage(["草"], 80, { leech_seed: true }, true)).toBe(10);
  });

  it("突击背心 / 进化奇石 / 黑洞奇妙空间 / 免疫特性", () => {
    const fire: Move = {
      name_zh: "测试",
      identifier: "test-move",
      type_zh: "火",
      damage_class: "special",
      power: 90,
    };
    const plain = calcDamage(vectorSideA(), vectorSideD(), fire, {});
    const vested = calcDamage(vectorSideA(), vectorSideD({ item: "突击背心" }), fire, {});
    expect(vested.max!).toBeLessThan(plain.max!);
    const evo = calcDamage(
      vectorSideA(),
      vectorSideD({ item: "进化奇石", can_evolve: true }),
      fire,
      {},
    );
    const noEvo = calcDamage(
      vectorSideA(),
      vectorSideD({ item: "进化奇石", can_evolve: false }),
      fire,
      {},
    );
    expect(evo.max!).toBeLessThan(plain.max!);
    expect(noEvo.max).toBe(plain.max);
    const lo = calcDamage(vectorSideA({ item: "生命宝珠" }), vectorSideD(), vectorMove(), {});
    const loMagic = calcDamage(vectorSideA({ item: "生命宝珠" }), vectorSideD(), vectorMove(), {
      magic_room: true,
    });
    expect(lo.max!).toBeGreaterThan(loMagic.max!);
    const wonder = calcDamage(
      vectorSideA(),
      vectorSideD({ stats: { atk: 150, def: 300, spa: 100, spd: 100, spe: 102, hp: 270 } }),
      fire,
      { wonder_room: true },
    );
    const wonderPlain = calcDamage(
      vectorSideA(),
      vectorSideD({ stats: { atk: 150, def: 300, spa: 100, spd: 100, spe: 102, hp: 270 } }),
      fire,
      {},
    );
    expect(wonder.max!).toBeLessThan(wonderPlain.max!);
    const fireR = calcDamage(vectorSideA(), vectorSideD({ ability: "引火" }), fire, {});
    expect(fireR.max).toBe(0);
    expect(fireR.immune_by).toBe("引火");
    const water: Move = {
      name_zh: "测试",
      identifier: "test-move",
      type_zh: "水",
      damage_class: "special",
      power: 90,
    };
    const waterR = calcDamage(vectorSideA(), vectorSideD({ ability: "储水" }), water, {});
    expect(waterR.max).toBe(0);
  });
});

// ---- 测试向量构造 ----
function vectorSideA(over: Partial<Side> = {}): Side {
  return {
    types: "冰",
    level: 75,
    stats: { atk: 123, def: 100, spa: 200, spd: 150, spe: 100, hp: 200 },
    item: "",
    ability: "",
    boosts: {},
    ...over,
  };
}
function vectorSideD(over: Partial<Side> = {}): Side {
  return {
    types: "龙,地面",
    level: 75,
    stats: { atk: 150, def: 163, spa: 100, spd: 110, spe: 102, hp: 270 },
    item: "",
    ability: "",
    boosts: {},
    is_dynamax: false,
    ...over,
  };
}
function vectorMove(): Move {
  return {
    name_zh: "百万吨重拳",
    identifier: "mega-punch",
    type_zh: "一般",
    damage_class: "physical",
    power: 80,
  };
}
function vector(optOver: Record<string, any> = {}) {
  return calcDamage(
    vectorSideA({ types: "火" }),
    vectorSideD({ types: "钢" }),
    vectorMove(),
    optOver,
  );
}
function vectorWith(
  opt: { move_type?: string; power?: number; identifier?: string } & Record<string, any>,
) {
  const { move_type = "冰", power = 65, identifier = "test-move", ...rest } = opt;
  return calcDamage(
    vectorSideA(),
    vectorSideD(),
    { name_zh: "测试招式", identifier, type_zh: move_type, damage_class: "physical", power },
    rest,
  );
}

describe("Gen 9 机制与回归审计用例", () => {
  it("pokeRoundRatio 严格半舍去（对齐 @smogon/calc pokeRound）", () => {
    // 189 * 6144 / 4096 = 283.5 -> 半舍去为 283（非 284）
    expect(pokeRoundRatio(189 * 6144)).toBe(283);
    // 143 * 6144 / 4096 = 214.5 -> 半舍去为 214
    expect(pokeRoundRatio(143 * 6144)).toBe(214);
    // >0.5 进位
    expect(pokeRoundRatio(4096 + 2049)).toBe(2);
    expect(pokeRoundRatio(4096 + 2048)).toBe(1);
  });

  it("DB 正式译名：飘浮/电气引擎/食土/焦香之躯/幻影防守/过滤/坚硬岩石/棱镜装甲/脑核之力/巨兽斩/硬撑", () => {
    const eq: Move = {
      name_zh: "地震",
      identifier: "earthquake",
      type_zh: "地面",
      damage_class: "physical",
      power: 100,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "电,水", ability: "飘浮" }), eq, {}).max,
    ).toBe(0);
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "钢", ability: "食土" }), eq, {}).immune_by,
    ).toBe("食土");

    const tbolt: Move = {
      name_zh: "十万伏特",
      identifier: "thunderbolt",
      type_zh: "电",
      damage_class: "special",
      power: 90,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "电", ability: "电气引擎" }), tbolt, {})
        .immune_by,
    ).toBe("电气引擎");

    const flame: Move = {
      name_zh: "喷射火焰",
      identifier: "flamethrower",
      type_zh: "火",
      damage_class: "special",
      power: 90,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "妖精", ability: "焦香之躯" }), flame, {})
        .immune_by,
    ).toBe("焦香之躯");

    const baseIce = calcDamage(
      vectorSideA(),
      vectorSideD(),
      {
        name_zh: "冰牙",
        identifier: "ice-fang",
        type_zh: "冰",
        damage_class: "physical",
        power: 65,
      },
      {},
    );
    const shadowShield = calcDamage(
      vectorSideA(),
      vectorSideD({ ability: "幻影防守" }),
      {
        name_zh: "冰牙",
        identifier: "ice-fang",
        type_zh: "冰",
        damage_class: "physical",
        power: 65,
      },
      {},
    );
    expect(shadowShield.max).toBeLessThan(baseIce.max);
    // 幻影防守不受破格影响，多重鳞片受破格影响
    const mbShadow = calcDamage(
      vectorSideA({ ability: "破格" }),
      vectorSideD({ ability: "幻影防守" }),
      {
        name_zh: "冰牙",
        identifier: "ice-fang",
        type_zh: "冰",
        damage_class: "physical",
        power: 65,
      },
      {},
    );
    const mbMulti = calcDamage(
      vectorSideA({ ability: "破格" }),
      vectorSideD({ ability: "多重鳞片" }),
      {
        name_zh: "冰牙",
        identifier: "ice-fang",
        type_zh: "冰",
        damage_class: "physical",
        power: 65,
      },
      {},
    );
    expect(mbShadow.max).toBe(shadowShield.max);
    expect(mbMulti.max).toBe(baseIce.max);

    for (const ab of ["过滤", "坚硬岩石", "棱镜装甲"]) {
      const reduced = calcDamage(
        vectorSideA(),
        vectorSideD({ ability: ab }),
        {
          name_zh: "冰牙",
          identifier: "ice-fang",
          type_zh: "冰",
          damage_class: "physical",
          power: 65,
        },
        {},
      );
      expect(reduced.max).toBeLessThan(baseIce.max);
    }
    const neuro = calcDamage(
      vectorSideA({ ability: "脑核之力" }),
      vectorSideD(),
      {
        name_zh: "冰牙",
        identifier: "ice-fang",
        type_zh: "冰",
        damage_class: "physical",
        power: 65,
      },
      {},
    );
    expect(neuro.max).toBeGreaterThan(baseIce.max);

    // 巨兽斩（DB 名非巨兽斩击）对极巨化 ×2
    const behemoth: Move = {
      name_zh: "巨兽斩",
      identifier: "behemoth-blade",
      type_zh: "钢",
      damage_class: "physical",
      power: 100,
    };
    const bNorm = calcDamage(vectorSideA(), vectorSideD(), behemoth, {});
    const bDmax = calcDamage(vectorSideA(), vectorSideD({ is_dynamax: true }), behemoth, {});
    expect(bDmax.max).toBe(bNorm.max * 2);

    // 硬撑：灼伤时威力 ×2 且无视灼伤物理减半
    const facade: Move = {
      name_zh: "硬撑",
      identifier: "facade",
      type_zh: "一般",
      damage_class: "physical",
      power: 70,
    };
    const facPlain = calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), facade, {});
    const facBurn = calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), facade, {
      burn: true,
    });
    expect(facBurn.max).toBeGreaterThan(facPlain.max * 1.8);
  });

  it("四灾兽：仅作用于对方（自身免疫）且灾祸之简仅降物理攻击", () => {
    const phys: Move = {
      name_zh: "测试物",
      identifier: "test-phys",
      type_zh: "一般",
      damage_class: "physical",
      power: 80,
    };
    const spec: Move = {
      name_zh: "测试特",
      identifier: "test-spec",
      type_zh: "一般",
      damage_class: "special",
      power: 80,
    };
    const pBase = calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), phys, {});
    const sBase = calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), spec, {});

    // 守方灾祸之简降低攻方物攻，不影响特攻；攻方自带灾祸之简时免疫
    const pDefTab = calcDamage(
      vectorSideA(),
      vectorSideD({ types: "一般", ability: "灾祸之简" }),
      phys,
      {},
    );
    const sDefTab = calcDamage(
      vectorSideA(),
      vectorSideD({ types: "一般", ability: "灾祸之简" }),
      spec,
      {},
    );
    const pSelfTab = calcDamage(
      vectorSideA({ ability: "灾祸之简" }),
      vectorSideD({ types: "一般", ability: "灾祸之简" }),
      phys,
      {},
    );
    expect(pDefTab.max).toBeLessThan(pBase.max);
    expect(sDefTab.max).toBe(sBase.max);
    expect(pSelfTab.max).toBe(pBase.max);

    // 攻方灾祸之剑降低守方防御，守方同为灾祸之剑则免疫
    const pAtkSword = calcDamage(
      vectorSideA({ ability: "灾祸之剑" }),
      vectorSideD({ types: "一般" }),
      phys,
      {},
    );
    const pMirrorSword = calcDamage(
      vectorSideA({ ability: "灾祸之剑" }),
      vectorSideD({ types: "一般", ability: "灾祸之剑" }),
      phys,
      {},
    );
    expect(pAtkSword.max).toBeGreaterThan(pBase.max);
    expect(pMirrorSword.max).toBe(pBase.max);
  });

  it("毅力仅加成物理招式，且非灼伤异常（中毒/麻痹）也触发", () => {
    const spec: Move = {
      name_zh: "喷射火焰",
      identifier: "flamethrower",
      type_zh: "火",
      damage_class: "special",
      power: 90,
    };
    const sPlain = calcDamage(
      vectorSideA({ ability: "毅力" }),
      vectorSideD({ types: "一般" }),
      spec,
      {},
    );
    const sBurn = calcDamage(
      vectorSideA({ ability: "毅力" }),
      vectorSideD({ types: "一般" }),
      spec,
      { burn: true },
    );
    expect(sBurn.max).toBe(sPlain.max);

    const phys: Move = {
      name_zh: "百万吨重拳",
      identifier: "mega-punch",
      type_zh: "一般",
      damage_class: "physical",
      power: 80,
    };
    const pPlain = calcDamage(
      vectorSideA({ ability: "毅力" }),
      vectorSideD({ types: "一般" }),
      phys,
      {},
    );
    const pPsn = calcDamage(
      vectorSideA({ ability: "毅力" }),
      vectorSideD({ types: "一般" }),
      phys,
      {
        attacker_statuses: ["剧毒"],
      },
    );
    expect(pPsn.max).toBeGreaterThan(pPlain.max);
  });

  it("适应力 + 太晶 + 星晶 STAB 精确规则", () => {
    const water: Move = {
      name_zh: "冲浪",
      identifier: "surf",
      type_zh: "水",
      damage_class: "special",
      power: 90,
    };
    const dark: Move = {
      name_zh: "恶之波动",
      identifier: "dark-pulse",
      type_zh: "恶",
      damage_class: "special",
      power: 80,
    };
    const aBase = vectorSideA({ types: "水,恶", ability: "适应力" });
    const dBase = vectorSideD({ types: "一般" });

    // 太晶妖精（异属性）后使用原属性水：仅 1.5x STAB（无适应力加成）
    const noAbilTeraFairy = calcDamage(
      vectorSideA({ types: "水,恶", tera_type: "妖精" }),
      dBase,
      water,
      {},
    );
    const adaptTeraFairy = calcDamage({ ...aBase, tera_type: "妖精" }, dBase, water, {});
    expect(adaptTeraFairy.rolls).toEqual(noAbilTeraFairy.rolls);

    // 太晶水（同本属性）后使用另一本属性恶：仅 1.5x（无适应力加成）
    const noAbilTeraWaterDark = calcDamage(
      vectorSideA({ types: "水,恶", tera_type: "水" }),
      dBase,
      dark,
      {},
    );
    const adaptTeraWaterDark = calcDamage({ ...aBase, tera_type: "水" }, dBase, dark, {});
    expect(adaptTeraWaterDark.rolls).toEqual(noAbilTeraWaterDark.rolls);

    // 太晶水 + 适应力用水招：2.25x > 普通太晶水 2.0x
    const noAbilTeraWater = calcDamage(
      vectorSideA({ types: "水,恶", tera_type: "水" }),
      dBase,
      water,
      {},
    );
    const adaptTeraWater = calcDamage({ ...aBase, tera_type: "水" }, dBase, water, {});
    expect(adaptTeraWater.max).toBeGreaterThan(noAbilTeraWater.max);

    // 星晶 + 适应力：原属性为 2.0x（不叠到 2.5x）
    const noAbilStellar = calcDamage(
      vectorSideA({ types: "水,恶", tera_type: "星晶" }),
      dBase,
      water,
      {},
    );
    const adaptStellar = calcDamage({ ...aBase, tera_type: "星晶" }, dBase, water, {});
    expect(adaptStellar.rolls).toEqual(noAbilStellar.rolls);
  });

  it("雪天冰防/沙暴岩特防跟随防守方太晶属性，气球免疫地面（重力/魔法空间/千箭齐发失效）", () => {
    const eq: Move = {
      name_zh: "地震",
      identifier: "earthquake",
      type_zh: "地面",
      damage_class: "physical",
      power: 100,
    };
    const snorlaxNormal = vectorSideD({ types: "一般" });
    const snorlaxTeraIce = vectorSideD({ types: "一般", tera_type: "冰" });
    const iceSnow = calcDamage(vectorSideA(), snorlaxTeraIce, eq, { weather: "snow" });
    const icePlain = calcDamage(vectorSideA(), snorlaxTeraIce, eq, {});
    expect(iceSnow.max).toBeLessThan(icePlain.max);

    // 原冰系太晶水后不再享受雪天防御加成
    const glaceonTeraWater = vectorSideD({ types: "冰", tera_type: "水" });
    expect(calcDamage(vectorSideA(), glaceonTeraWater, eq, { weather: "snow" }).rolls).toEqual(
      calcDamage(vectorSideA(), glaceonTeraWater, eq, {}).rolls,
    );

    // 气球免疫地面；魔法空间/重力/千箭齐发击穿气球
    const balloon = vectorSideD({ types: "一般", item: "气球" });
    expect(calcDamage(vectorSideA(), balloon, eq, {}).max).toBe(0);
    expect(calcDamage(vectorSideA(), balloon, eq, { magic_room: true }).max).toBeGreaterThan(0);
    expect(calcDamage(vectorSideA(), balloon, eq, { gravity: true }).max).toBeGreaterThan(0);
    const tArrows: Move = {
      name_zh: "千箭齐发",
      identifier: "thousand-arrows",
      type_zh: "地面",
      damage_class: "physical",
      power: 90,
    };
    expect(calcDamage(vectorSideA(), balloon, tArrows, {}).max).toBeGreaterThan(0);
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "飞行" }), tArrows, {}).max,
    ).toBeGreaterThan(0);
    expect(snorlaxNormal.types).toBe("一般");
  });

  it("特殊招式：扑击/欺诈/精神冲击/太晶爆发/晶光星群/光子喷涌/毒液冲击/祸不单行/拍落/杂技/水蒸气/气象球", () => {
    // 扑击使用攻方防御与防御升降
    const bodyPress: Move = {
      name_zh: "扑击",
      identifier: "body-press",
      type_zh: "格斗",
      damage_class: "physical",
      power: 80,
    };
    const highDef = vectorSideA({
      stats: { hp: 200, atk: 60, def: 220, spa: 80, spd: 100, spe: 80 },
    });
    const lowDef = vectorSideA({
      stats: { hp: 200, atk: 220, def: 60, spa: 80, spd: 100, spe: 80 },
    });
    expect(calcDamage(highDef, vectorSideD({ types: "一般" }), bodyPress, {}).max).toBeGreaterThan(
      calcDamage(lowDef, vectorSideD({ types: "一般" }), bodyPress, {}).max * 3,
    );

    // 欺诈使用守方物攻与物攻升降
    const foulPlay: Move = {
      name_zh: "欺诈",
      identifier: "foul-play",
      type_zh: "恶",
      damage_class: "physical",
      power: 95,
    };
    const weakAtk = vectorSideA({
      stats: { hp: 200, atk: 50, def: 100, spa: 100, spd: 100, spe: 100 },
    });
    const strongDefAtk = vectorSideD({
      types: "一般",
      stats: { hp: 200, atk: 220, def: 100, spa: 100, spd: 100, spe: 100 },
    });
    const weakDefAtk = vectorSideD({
      types: "一般",
      stats: { hp: 200, atk: 60, def: 100, spa: 100, spd: 100, spe: 100 },
    });
    expect(calcDamage(weakAtk, strongDefAtk, foulPlay, {}).max).toBeGreaterThan(
      calcDamage(weakAtk, weakDefAtk, foulPlay, {}).max * 3,
    );

    // 精神冲击：走守方物防（不受突击背心影响，受光墙影响、不受反射壁影响）
    const psyshock: Move = {
      name_zh: "精神冲击",
      identifier: "psyshock",
      type_zh: "超能力",
      damage_class: "special",
      power: 80,
    };
    const blissey = vectorSideD({
      types: "一般",
      stats: { hp: 300, atk: 50, def: 50, spa: 100, spd: 250, spe: 80 },
    });
    const psyPlain = calcDamage(vectorSideA(), blissey, psyshock, {});
    const psyVest = calcDamage(vectorSideA(), { ...blissey, item: "突击背心" }, psyshock, {});
    const psyLight = calcDamage(vectorSideA(), blissey, psyshock, { screen: "light_screen" });
    const psyRefl = calcDamage(vectorSideA(), blissey, psyshock, { screen: "reflect" });
    expect(psyVest.rolls).toEqual(psyPlain.rolls);
    expect(psyLight.max).toBeLessThan(psyPlain.max);
    expect(psyRefl.rolls).toEqual(psyPlain.rolls);

    // 太晶爆发：太晶火变火属性，物攻>特攻时转物理且触发引火免疫
    const teraBlast: Move = {
      name_zh: "太晶爆发",
      identifier: "tera-blast",
      type_zh: "一般",
      damage_class: "special",
      power: 80,
    };
    const physMon = vectorSideA({
      types: "一般",
      tera_type: "火",
      stats: { hp: 200, atk: 200, def: 100, spa: 80, spd: 100, spe: 100 },
    });
    expect(calcDamage(physMon, vectorSideD({ types: "草" }), teraBlast, {}).effectiveness).toBe(2);
    expect(
      calcDamage(physMon, vectorSideD({ types: "草", ability: "引火" }), teraBlast, {}).immune_by,
    ).toBe("引火");
    // 星晶太晶爆发威力升至 100 且克制太晶守方
    const stellarTb = calcDamage(
      vectorSideA({ types: "一般", tera_type: "星晶" }),
      vectorSideD({ types: "钢", tera_type: "钢" }),
      teraBlast,
      {},
    );
    expect(stellarTb.effectiveness).toBe(2);

    // 晶光星群：非太晶为单体一般招，太晶为星晶扩散招且仅享 1.2x 星晶加成（非 2.0x 一般 STAB）
    const starstorm: Move = {
      name_zh: "晶光星群",
      identifier: "tera-starstorm",
      type_zh: "一般",
      damage_class: "special",
      power: 120,
      is_spread: true,
    };
    const nonTeraSingle = calcDamage(
      vectorSideA({ types: "一般" }),
      vectorSideD({ types: "一般" }),
      starstorm,
      { mode: "singles" },
    );
    const nonTeraDouble = calcDamage(
      vectorSideA({ types: "一般" }),
      vectorSideD({ types: "一般" }),
      starstorm,
      { mode: "doubles" },
    );
    expect(nonTeraSingle.rolls).toEqual(nonTeraDouble.rolls);
    const teraDouble = calcDamage(
      vectorSideA({ types: "一般", tera_type: "星晶" }),
      vectorSideD({ types: "幽灵" }),
      starstorm,
      { mode: "doubles" },
    );
    expect(teraDouble.effectiveness).toBe(1);

    // 毒液冲击 / 祸不单行 / 拍落 / 杂技 / 水蒸气 / 气象球
    const veno: Move = {
      name_zh: "毒液冲击",
      identifier: "venoshock",
      type_zh: "毒",
      damage_class: "special",
      power: 65,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), veno, {
        defender_statuses: ["中毒"],
      }).max,
    ).toBeGreaterThan(
      calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), veno, {}).max * 1.8,
    );

    const hex: Move = {
      name_zh: "祸不单行",
      identifier: "hex",
      type_zh: "幽灵",
      damage_class: "special",
      power: 65,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "格斗" }), hex, { defender_burn: true }).max,
    ).toBeGreaterThan(calcDamage(vectorSideA(), vectorSideD({ types: "格斗" }), hex, {}).max * 1.8);

    const knockOff: Move = {
      name_zh: "拍落",
      identifier: "knock-off",
      type_zh: "恶",
      damage_class: "physical",
      power: 65,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "一般", item: "吃剩的东西" }), knockOff, {})
        .max,
    ).toBeGreaterThan(
      calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), knockOff, {}).max * 1.4,
    );

    const acro: Move = {
      name_zh: "杂技",
      identifier: "acrobatics",
      type_zh: "飞行",
      damage_class: "physical",
      power: 55,
    };
    expect(
      calcDamage(vectorSideA({ item: "" }), vectorSideD({ types: "一般" }), acro, {}).max,
    ).toBeGreaterThan(
      calcDamage(vectorSideA({ item: "吃剩的东西" }), vectorSideD({ types: "一般" }), acro, {})
        .max * 1.8,
    );

    const steam: Move = {
      name_zh: "水蒸气",
      identifier: "hydro-steam",
      type_zh: "水",
      damage_class: "special",
      power: 80,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), steam, { weather: "sun" }).max,
    ).toBeGreaterThan(
      calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), steam, {}).max * 1.4,
    );

    const wball: Move = {
      name_zh: "气象球",
      identifier: "weather-ball",
      type_zh: "一般",
      damage_class: "special",
      power: 50,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "草" }), wball, { weather: "sun" })
        .effectiveness,
    ).toBe(2);
  });

  it("大日照/大雨蒸发熄灭、乱流取消飞行弱点、无关天气取消天气", () => {
    const surf: Move = {
      name_zh: "冲浪",
      identifier: "surf",
      type_zh: "水",
      damage_class: "special",
      power: 90,
    };
    const flame: Move = {
      name_zh: "喷射火焰",
      identifier: "flamethrower",
      type_zh: "火",
      damage_class: "special",
      power: 90,
    };
    const tbolt: Move = {
      name_zh: "十万伏特",
      identifier: "thunderbolt",
      type_zh: "电",
      damage_class: "special",
      power: 90,
    };

    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), surf, { weather: "harsh_sun" }).max,
    ).toBe(0);
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), flame, { weather: "harsh_rain" })
        .max,
    ).toBe(0);
    // 无关天气使大日照失效
    expect(
      calcDamage(vectorSideA({ ability: "无关天气" }), vectorSideD({ types: "一般" }), surf, {
        weather: "harsh_sun",
      }).max,
    ).toBeGreaterThan(0);
    // 乱流下飞行弱点取消：电对龙/飞行 0.5×（龙抗电）、电对纯飞行 1×、冰对龙/飞行 2×（原 4×）
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "龙,飞行" }), tbolt, { weather: "air" })
        .effectiveness,
    ).toBe(0.5);
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "飞行" }), tbolt, { weather: "air" })
        .effectiveness,
    ).toBe(1);
    const iceBeam: Move = {
      name_zh: "冰冻光束",
      identifier: "ice-beam",
      type_zh: "冰",
      damage_class: "special",
      power: 90,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "龙,飞行" }), iceBeam, { weather: "air" })
        .effectiveness,
    ).toBe(2);
  });

  it("多段招式（水流连打必中要害+3段破披带/多鳞片、电光双击为单段、三旋击递增威力）", () => {
    const surging: Move = {
      name_zh: "水流连打",
      identifier: "surging-strikes",
      type_zh: "水",
      damage_class: "physical",
      power: 25,
    };
    const r = calcDamage(
      vectorSideA({
        types: "水",
        stats: { hp: 200, atk: 200, def: 100, spa: 80, spd: 100, spe: 100 },
      }),
      vectorSideD({
        types: "火",
        item: "气势披带",
        stats: { hp: 150, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
      }),
      surging,
      { defender_sash: true },
    );
    expect(r.hits).toBe(3);
    // 3 段破气势披带可 1 回合击倒
    expect(r.ohko).toBe(true);
    expect(r.ko.probs["1"]).toBe(100);

    // 电光双击不是多段招式
    const doubleShock: Move = {
      name_zh: "电光双击",
      identifier: "double-shock",
      type_zh: "电",
      damage_class: "physical",
      power: 120,
    };
    const ds = calcDamage(
      vectorSideA({ types: "电" }),
      vectorSideD({ types: "一般" }),
      doubleShock,
      {},
    );
    expect(ds.hits).toBeUndefined();
    expect(maxPower(120, "电", "double-shock")).toBe(140);
  });

  it("Gen 9 能力特性与道具：大力士/毛皮大衣/古代活性/绯红脉动/厚脂肪/洁净之盐/穿透/劈瓦/讲究魔法空间/电气球/粗骨头/心之水滴", () => {
    const phys: Move = {
      name_zh: "冲撞",
      identifier: "tackle",
      type_zh: "一般",
      damage_class: "physical",
      power: 80,
    };
    const ghost: Move = {
      name_zh: "暗影球",
      identifier: "shadow-ball",
      type_zh: "幽灵",
      damage_class: "special",
      power: 80,
    };
    const baseP = calcDamage(
      vectorSideA({ types: "水" }),
      vectorSideD({ types: "一般" }),
      phys,
      {},
    );

    expect(
      calcDamage(
        vectorSideA({ types: "水", ability: "大力士" }),
        vectorSideD({ types: "一般" }),
        phys,
        {},
      ).max,
    ).toBeGreaterThan(baseP.max * 1.9);
    expect(
      calcDamage(
        vectorSideA({ types: "水" }),
        vectorSideD({ types: "一般", ability: "毛皮大衣" }),
        phys,
        {},
      ).max,
    ).toBeLessThan(baseP.max * 0.55);
    expect(
      calcDamage(
        vectorSideA({
          types: "水",
          ability: "古代活性",
          stats: { hp: 180, atk: 200, def: 100, spa: 80, spd: 100, spe: 120 },
        }),
        vectorSideD({ types: "一般" }),
        phys,
        { weather: "sun" },
      ).max,
    ).toBeGreaterThan(baseP.max * 1.25);
    expect(
      calcDamage(
        vectorSideA({ types: "水", ability: "绯红脉动" }),
        vectorSideD({ types: "一般" }),
        phys,
        { weather: "sun" },
      ).max,
    ).toBeGreaterThan(baseP.max * 1.3);

    // 洁净之盐减半幽灵伤害
    const gBase = calcDamage(
      vectorSideA({ types: "幽灵" }),
      vectorSideD({ types: "岩石" }),
      ghost,
      {},
    );
    const gSalt = calcDamage(
      vectorSideA({ types: "幽灵" }),
      vectorSideD({ types: "岩石", ability: "洁净之盐" }),
      ghost,
      {},
    );
    expect(gSalt.max).toBeLessThan(gBase.max * 0.55);

    // 穿透与劈瓦无视反射壁
    const scr = calcDamage(vectorSideA({ types: "水" }), vectorSideD({ types: "一般" }), phys, {
      screen: "reflect",
    });
    const inf = calcDamage(
      vectorSideA({ types: "水", ability: "穿透" }),
      vectorSideD({ types: "一般" }),
      phys,
      { screen: "reflect" },
    );
    expect(inf.rolls).toEqual(baseP.rolls);
    expect(scr.max).toBeLessThan(baseP.max);

    const brick: Move = {
      name_zh: "劈瓦",
      identifier: "brick-break",
      type_zh: "格斗",
      damage_class: "physical",
      power: 75,
    };
    expect(
      calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), brick, { screen: "reflect" }).rolls,
    ).toEqual(calcDamage(vectorSideA(), vectorSideD({ types: "一般" }), brick, {}).rolls);

    // 讲究头带在魔法空间与极巨化下失效
    const cb = calcDamage(
      vectorSideA({ types: "水", item: "讲究头带" }),
      vectorSideD({ types: "一般" }),
      phys,
      {},
    );
    const cbMagic = calcDamage(
      vectorSideA({ types: "水", item: "讲究头带" }),
      vectorSideD({ types: "一般" }),
      phys,
      { magic_room: true },
    );
    expect(cb.max).toBeGreaterThan(baseP.max * 1.4);
    expect(cbMagic.rolls).toEqual(baseP.rolls);

    // 电气球（皮卡丘）与粗骨头（嘎啦嘎啦）与心之水滴（拉帝欧斯）
    const pika = vectorSideA({ species_id: 25, types: "电", item: "电气球" });
    const pikaNo = vectorSideA({ species_id: 25, types: "电", item: "" });
    expect(calcDamage(pika, vectorSideD({ types: "一般" }), phys, {}).max).toBeGreaterThan(
      calcDamage(pikaNo, vectorSideD({ types: "一般" }), phys, {}).max * 1.9,
    );
    const maro = vectorSideA({ species_id: 105, types: "地面", item: "粗骨头" });
    const maroNo = vectorSideA({ species_id: 105, types: "地面", item: "" });
    expect(calcDamage(maro, vectorSideD({ types: "一般" }), phys, {}).max).toBeGreaterThan(
      calcDamage(maroNo, vectorSideD({ types: "一般" }), phys, {}).max * 1.9,
    );
    const dragon: Move = {
      name_zh: "龙之波动",
      identifier: "dragon-pulse",
      type_zh: "龙",
      damage_class: "special",
      power: 85,
    };
    const latios = vectorSideA({ species_id: 381, types: "龙,超能力", item: "心之水滴" });
    const latiosNo = vectorSideA({ species_id: 381, types: "龙,超能力", item: "" });
    expect(calcDamage(latios, vectorSideD({ types: "一般" }), dragon, {}).max).toBeGreaterThan(
      calcDamage(latiosNo, vectorSideD({ types: "一般" }), dragon, {}).max * 1.15,
    );
  });

  it("koSummary 气势披带与结实精确卷积（低伤招式不再误判 100% 2HKO，破满血后披带失效）", () => {
    // 每次仅造成 10 点伤害，HP 200：气势披带绝不可能 2HKO！
    const chipRolls = Array(16).fill(10);
    const chipSash = koSummary(chipRolls, 200, { defender_sash: true });
    expect(chipSash.probs["1"]).toBe(0);
    expect(chipSash.probs["2"]).toBe(0);
    expect(chipSash.probs["4"]).toBe(0);
    expect(chipSash.guaranteed_turns).toBeNull();

    // 每次造成 250 点伤害，HP 200：满血披带首击残 1 HP -> 确定 2HKO；破满血后确定 1HKO
    const lethalRolls = Array(16).fill(250);
    const fullSash = koSummary(lethalRolls, 200, { defender_sash: true, defender_full_hp: true });
    expect(fullSash.probs["1"]).toBe(0);
    expect(fullSash.probs["2"]).toBe(100);
    expect(fullSash.guaranteed_turns).toBe(2);

    const brokenSash = koSummary(lethalRolls, 200, {
      defender_sash: true,
      defender_full_hp: false,
    });
    expect(brokenSash.probs["1"]).toBe(100);
    expect(brokenSash.guaranteed_turns).toBe(1);
  });
});

describe("calc / calcBatch 端点集成回归", () => {
  it("重力下撒菱对飞行系生效（修复 gravity 取反 bug）且厚底靴免疫钉子", async () => {
    const baseReq = {
      attacker: { species_id: 445, level: 50, nature: "adamant", evs: { atk: 252 } },
      defender: { species_id: 149, level: 50, nature: "careful" }, // 快龙（龙/飞行）
      move_id: 337, // 龙爪
      hazards: { spikes: 3 },
    };
    const noGravity = await calc(baseReq);
    const withGravity = await calc({ ...baseReq, gravity: true });
    expect(noGravity.hazard_hp).toBe(noGravity.defender.stats.hp);
    expect(withGravity.hazard_hp).toBeLessThan(withGravity.defender.stats.hp);

    const withBoots = await calc({
      ...baseReq,
      gravity: true,
      defender: { ...baseReq.defender, item: "厚底靴" },
    });
    expect(withBoots.hazard_hp).toBe(withBoots.defender.stats.hp);
  });

  it("隐形岩破快龙多重鳞片与气势披带（calc 与 calcBatch 均在伤害计算前生效）", async () => {
    const atk = { species_id: 445, level: 50, nature: "adamant", evs: { atk: 252 } };
    const dfd = {
      species_id: 149,
      level: 50,
      nature: "careful",
      ability: "多重鳞片",
      item: "气势披带",
    };

    // 单次 calc：缺省 defender_full_hp 应默认为满血（多鳞片生效），隐形岩应击破多鳞片
    const full = await calc({ attacker: atk, defender: dfd, move_id: 337 });
    const withRocks = await calc({
      attacker: atk,
      defender: dfd,
      move_id: 337,
      hazards: { rocks: true },
    });
    expect(withRocks.result.max).toBeGreaterThan(full.result.max * 1.8);

    // calcBatch 同理
    const batchFull = await calcBatch({
      attacker: atk,
      defender: dfd,
      moves: { atk: [337], dfd: [337] },
      field: { mode: "singles" },
      sides: { atk: {}, dfd: { sash: true } },
    });
    const batchRocks = await calcBatch({
      attacker: atk,
      defender: dfd,
      moves: { atk: [337], dfd: [337] },
      field: { mode: "singles" },
      sides: { atk: {}, dfd: { sash: true, hazards: { rocks: true } } },
    });
    expect(batchRocks.atk.results[0].max).toBeGreaterThan(batchFull.atk.results[0].max * 1.8);
  });

  it("calcBatch 校验右侧 Z 招式互斥，且九彩升华齐聚顶不误回退为 200 威力泛用 Z", async () => {
    const atk = { species_id: 445, level: 50 };
    const dfdTera = { species_id: 143, level: 50, tera_type: "一般" };
    await expect(
      calcBatch({
        attacker: atk,
        defender: dfdTera,
        moves: { atk: [89], dfd: [416] },
        field: { mode: "singles" },
        sides: { atk: {}, dfd: { z_moves: [true, false, false, false] } },
      }),
    ).rejects.toThrow("机制互斥");

    // 伊布 珍藏(387) -> 九彩升华齐聚顶（变化 Z 招式，不应计算 200 威力伤害）
    const eeveeZ = await calc({
      attacker: { species_id: 133, level: 50 },
      defender: { species_id: 143, level: 50 },
      move_id: 387,
      z_move: true,
    });
    expect(eeveeZ.z_info?.no_damage).toBe(true);
    expect(eeveeZ.result.error).toBe("status_or_no_power");
  });
});
