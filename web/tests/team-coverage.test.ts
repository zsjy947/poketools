/* team-coverage.test.ts —— 联防覆盖度分析、免疫/减伤特性、共同弱点预警、努力值模板 */
import { describe, expect, it } from "vitest";
import type { PokemonSet } from "../src/engine-adapter";
import {
  applyEvTemplate,
  computeMonDefenseGroups,
  computeTeamCoverage,
  COVERAGE_TYPES,
  defensiveMultiplier,
  EV_TEMPLATES,
  type CoverageDexLike,
} from "../src/battle/data/coverage";

const MOCK_SPECIES: Record<string, { id: string; name: string; types: string[] }> = {
  garchomp: { id: "garchomp", name: "Garchomp", types: ["Dragon", "Ground"] },
  dragonite: { id: "dragonite", name: "Dragonite", types: ["Dragon", "Flying"] },
  rotomwash: { id: "rotomwash", name: "Rotom-Wash", types: ["Electric", "Water"] },
  heatran: { id: "heatran", name: "Heatran", types: ["Fire", "Steel"] },
  gastrodon: { id: "gastrodon", name: "Gastrodon", types: ["Water", "Ground"] },
  snorlax: { id: "snorlax", name: "Snorlax", types: ["Normal"] },
  shedinja: { id: "shedinja", name: "Shedinja", types: ["Bug", "Ghost"] },
  kingambit: { id: "kingambit", name: "Kingambit", types: ["Dark", "Steel"] },
  tyranitar: { id: "tyranitar", name: "Tyranitar", types: ["Rock", "Dark"] },
};

const mockDex: CoverageDexLike = {
  species: {
    get: (name: string) => {
      const id = name.toLowerCase().replace(/[^a-z0-9]/g, "");
      const found = MOCK_SPECIES[id];
      if (!found) return { exists: false, id, name, types: [] };
      return { exists: true, ...found };
    },
  },
};

function makeSet(species: string, ability = ""): PokemonSet {
  return {
    name: species,
    species,
    item: "",
    ability,
    moves: [],
    nature: "Hardy",
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    level: 50,
  };
}

describe("defensiveMultiplier 与特性修正", () => {
  it("计算单/双属性倍率与四倍弱点", () => {
    expect(defensiveMultiplier(["地面", "龙"], "冰", "").mult).toBe(4);
    expect(defensiveMultiplier(["一般"], "格斗", "").mult).toBe(2);
    expect(defensiveMultiplier(["一般"], "幽灵", "").mult).toBe(0);
    expect(defensiveMultiplier(["火", "钢"], "草", "").mult).toBe(0.25);
  });

  it("处理常见免疫与减伤特性", () => {
    expect(defensiveMultiplier(["电", "水"], "地面", "levitate")).toEqual({
      mult: 0,
      abilityTag: "飘浮",
    });
    expect(defensiveMultiplier(["火", "钢"], "火", "flashfire")).toEqual({
      mult: 0,
      abilityTag: "引火",
    });
    expect(defensiveMultiplier(["水", "地面"], "水", "waterabsorb")).toEqual({
      mult: 0,
      abilityTag: "储水",
    });
    expect(defensiveMultiplier(["一般"], "火", "thickfat")).toEqual({
      mult: 0.5,
      abilityTag: "厚脂肪",
    });
    expect(defensiveMultiplier(["一般"], "冰", "thickfat")).toEqual({
      mult: 0.5,
      abilityTag: "厚脂肪",
    });
    expect(defensiveMultiplier(["虫", "幽灵"], "水", "wonderguard")).toEqual({
      mult: 0,
      abilityTag: "神奇守护",
    });
    expect(defensiveMultiplier(["虫", "幽灵"], "火", "wonderguard").mult).toBe(2);
  });

  it("锁定 Gen 9 容易误写的中性 1× 相性（火→妖精 / 冰→妖精 / 格斗→龙 / 超能力→幽灵）", () => {
    expect(defensiveMultiplier(["妖精"], "火", "").mult).toBe(1);
    expect(defensiveMultiplier(["妖精"], "冰", "").mult).toBe(1);
    expect(defensiveMultiplier(["龙"], "格斗", "").mult).toBe(1);
    expect(defensiveMultiplier(["幽灵"], "超能力", "").mult).toBe(1);
  });
});

describe("computeTeamCoverage", () => {
  it("覆盖全部 18 属性并正确检测高危共同弱点", () => {
    const sets = [makeSet("Garchomp"), makeSet("Dragonite"), makeSet("Heatran", "Flash Fire")];
    const rows = computeTeamCoverage(sets, mockDex);
    expect(rows).toHaveLength(COVERAGE_TYPES.length);

    const iceRow = rows.find((r) => r.type === "冰")!;
    expect(iceRow.weakCount).toBe(2);
    expect(iceRow.weak4xCount).toBe(2);
    expect(iceRow.resistCount).toBe(1); // Heatran 0.25x
    expect(iceRow.danger).toBe(false);

    const fireRow = rows.find((r) => r.type === "火")!;
    expect(fireRow.immuneCount).toBe(1); // Heatran Flash Fire
    expect(fireRow.members.find((m) => m.speciesId === "heatran")?.abilityTag).toBe("引火");

    // 3 只全弱格斗 / 2 只无抗性均触发 danger
    const fightingDanger = computeTeamCoverage(
      [makeSet("Snorlax"), makeSet("Tyranitar")],
      mockDex,
    ).find((r) => r.type === "格斗")!;
    expect(fightingDanger.weakCount).toBe(2);
    expect(fightingDanger.resistCount + fightingDanger.immuneCount).toBe(0);
    expect(fightingDanger.danger).toBe(true);

    const threeWeakDanger = computeTeamCoverage(
      [
        makeSet("Snorlax"),
        makeSet("Kingambit"),
        makeSet("Tyranitar"),
        makeSet("Shedinja", "Wonder Guard"),
      ],
      mockDex,
    ).find((r) => r.type === "格斗")!;
    expect(threeWeakDanger.weakCount).toBe(3);
    expect(threeWeakDanger.immuneCount).toBe(1);
    expect(threeWeakDanger.danger).toBe(true);
  });
});

describe("EV_TEMPLATES 与 applyEvTemplate", () => {
  it("标准赛制模板总和 <= 510 且单项 <= 252", () => {
    for (const tpl of EV_TEMPLATES) {
      const ev = applyEvTemplate(tpl.id, false);
      const vals = Object.values(ev);
      const sum = vals.reduce((a, b) => a + b, 0);
      expect(vals.every((v) => v >= 0 && v <= 252)).toBe(true);
      expect(sum).toBeLessThanOrEqual(510);
      if (tpl.id === "clear") expect(sum).toBe(0);
      else expect(sum).toBe(508);
    }
  });

  it("Champions 赛制模板总和 <= 66 且单项 <= 32", () => {
    for (const tpl of EV_TEMPLATES) {
      const ev = applyEvTemplate(tpl.id, true);
      const vals = Object.values(ev);
      const sum = vals.reduce((a, b) => a + b, 0);
      expect(vals.every((v) => v >= 0 && v <= 32)).toBe(true);
      expect(sum).toBeLessThanOrEqual(66);
      if (tpl.id === "clear") expect(sum).toBe(0);
      else expect(sum).toBe(66);
    }
  });
});

describe("computeMonDefenseGroups", () => {
  it("正确分组烈咬陆鲨（4倍冰 / 2倍龙妖 / 0.5倍火毒岩 / 0倍电）", () => {
    const groups = computeMonDefenseGroups(["龙", "地面"], "roughskin");
    const byMult = new Map(groups.map((g) => [g.mult, g.entries.map((e) => e.type)]));
    expect(groups.map((g) => g.label)).toEqual(["×4", "×2", "×0.5", "×0"]);
    expect(byMult.get(4)).toEqual(["冰"]);
    expect(byMult.get(2)?.sort()).toEqual(["妖精", "龙"].sort());
    expect(byMult.get(0.5)?.sort()).toEqual(["火", "岩石", "毒"].sort());
    expect(byMult.get(0)).toEqual(["电"]);
  });

  it("处理特性免疫与减伤标签（飘浮 / 引火 / 厚脂肪）", () => {
    const rotom = computeMonDefenseGroups(["电", "水"], "Levitate");
    const rotomImm = rotom.find((g) => g.mult === 0)!;
    expect(rotomImm.entries).toEqual([{ type: "地面", abilityTag: "飘浮" }]);

    const heatran = computeMonDefenseGroups(["火", "钢"], "Flash Fire");
    const heatranImm = heatran.find((g) => g.mult === 0)!;
    expect(heatranImm.entries.some((e) => e.type === "火" && e.abilityTag === "引火")).toBe(true);

    const snorlax = computeMonDefenseGroups(["一般"], "Thick Fat");
    const snorlaxRes = snorlax.find((g) => g.mult === 0.5)!;
    expect(snorlaxRes.entries).toEqual([
      { type: "火", abilityTag: "厚脂肪" },
      { type: "冰", abilityTag: "厚脂肪" },
    ]);
  });

  it("支持太晶单属性预览（如太晶妖精烈咬陆鲨）", () => {
    const teraFairy = computeMonDefenseGroups(["妖精"], "roughskin");
    const byMult = new Map(teraFairy.map((g) => [g.mult, g.entries.map((e) => e.type)]));
    expect(byMult.get(4)).toBeUndefined();
    expect(byMult.get(2)?.sort()).toEqual(["毒", "钢"].sort());
    expect(byMult.get(0.5)?.sort()).toEqual(["恶", "格斗", "虫"].sort());
    expect(byMult.get(0)).toEqual(["龙"]);
  });
});
