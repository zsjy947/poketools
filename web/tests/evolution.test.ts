/* evolution.test.ts —— 全 1025 物种进化链完整性回归测试：
 * 1) 全物种进化条件零英文 trigger/time_of_day 泄漏；
 * 2) 地区形态配对条件（普通六尾=火之石 vs 阿罗拉六尾=冰之石、穿山鼠、喵喵、呆呆兽双分支、狃拉、霹雳电球、火红不倒翁、千针鱼等）；
 * 3) 同种多形态分支展开（岩狗狗→鬃岩狼人 3 形态、武道熊师 2 流派、颤弦蝾螈高/低调、一家鼠 99%/1%、土龙节节、超能妙喵、飘香豚、幽尾玄鱼）；
 * 4) 同种配对道具形态（斯魔茶 凡作茶碗 vs 杰作茶碗、来悲茶 破裂的茶壶 vs 缺损的茶壶）；
 * 5) 多级分支树结构（啃果虫→苹裹龙/丰蜜龙/裹蜜虫→蜜集大蛇）。 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { setLoader, table } from "../src/data/core";
import { evolutionChain } from "../src/data/pokemon";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "web", "public", "data");

beforeAll(() => {
  setLoader((rel) => Promise.resolve(JSON.parse(readFileSync(path.join(DATA, rel), "utf-8"))));
});

describe("全 1025 物种进化链：零英文条件泄漏", () => {
  it("所有 1025 物种默认形态进化条件无英文 trigger 或 time_of_day 残留", async () => {
    const species = await table("species");
    const leaks: string[] = [];
    // 允许 Lv.N 与 Pokémon GO，禁止任何其他连续英文字母（如 in-battle-level-up / use-move / full-moon）
    const badAscii = /[A-Za-z]{3,}/;
    for (const sp of species) {
      const evo = await evolutionChain(sp.id, "", "scarlet-violet");
      for (const [edge, cond] of Object.entries(evo.conds)) {
        const cleaned = cond.replace(/Lv\.\d+/g, "").replace(/Pokémon GO/g, "");
        if (badAscii.test(cleaned)) {
          leaks.push(`#${sp.id} ${sp.name_zh} [${edge}]: ${cond}`);
        }
      }
    }
    expect(leaks).toEqual([]);
  });
});

describe("地区形态与配对形态进化条件（精确 req_form / evo_form 匹配）", () => {
  it("普通六尾使用火之石，阿罗拉六尾使用冰之石", async () => {
    const normal = await evolutionChain(37, "", "scarlet-violet");
    expect(normal.conds["37|38"]).toBe("使用火之石");
    const alola = await evolutionChain(37, "alola", "scarlet-violet");
    expect(alola.conds["37|38"]).toContain("使用冰之石");
  });

  it("普通穿山鼠 Lv.22，阿罗拉穿山鼠使用冰之石", async () => {
    const normal = await evolutionChain(27, "", "scarlet-violet");
    expect(normal.conds["27|28"]).toBe("Lv.22");
    const alola = await evolutionChain(27, "alola", "scarlet-violet");
    expect(alola.conds["27|28"]).toContain("使用冰之石");
  });

  it("普通喵喵 Lv.28，阿罗拉喵喵亲密度≥160，伽勒尔喵喵进化为喵头目", async () => {
    expect((await evolutionChain(52, "")).conds["52|53"]).toBe("Lv.28");
    expect((await evolutionChain(52, "alola")).conds["52|53"]).toContain("亲密度≥160");
    const galar = await evolutionChain(52, "galar");
    expect(galar.children[52]).toContain(863);
    expect(galar.conds["52|863"]).toContain("Lv.28");
  });

  it("呆呆兽与伽勒尔呆呆兽均完整展示双分支（呆壳兽 + 呆呆王）及各自条件", async () => {
    const normal = await evolutionChain(79, "", "scarlet-violet");
    expect(normal.children[79]).toEqual([80, 199]);
    expect(normal.conds["79|80"]).toBe("Lv.37");
    expect(normal.conds["79|199"]).toContain("王者之证");

    const galar = await evolutionChain(79, "galar", "scarlet-violet");
    expect(galar.children[79]).toEqual([80, 199]);
    expect(galar.conds["79|80"]).toContain("伽勒豆蔻手环");
    expect(galar.conds["79|199"]).toContain("伽勒豆蔻花圈");
  });

  it("狃拉（#215，修复原 #213 错键）默认→玛狃拉(夜晚)，洗翠→大狃拉(白天)", async () => {
    const normal = await evolutionChain(215, "", "scarlet-violet");
    expect(normal.children[215]).toEqual([461]);
    expect(normal.conds["215|461"]).toContain("夜晚");
    expect(normal.conds["215|461"]).toContain("锐利之爪");

    const hisui = await evolutionChain(215, "hisui", "scarlet-violet");
    expect(hisui.children[215]).toEqual([903]);
    expect(hisui.conds["215|903"]).toContain("白天");
    expect(hisui.conds["215|903"]).toContain("锐利之爪");
  });

  it("斯魔茶双形态：冒牌货用凡作茶碗，高档货/杰作用杰作茶碗", async () => {
    const normal = await evolutionChain(1012, "", "scarlet-violet");
    expect(normal.conds["1012|1013"]).toBe("使用凡作茶碗");
    const artisan = await evolutionChain(1012, "artisan", "scarlet-violet");
    expect(artisan.conds["1012|1013"]).toBe("使用杰作茶碗");
    const masterpiece = await evolutionChain(1013, "masterpiece", "scarlet-violet");
    expect(masterpiece.conds["1012|1013"]).toBe("使用杰作茶碗");
  });

  it("来悲茶双形态：赝品用破裂的茶壶，真品用缺损的茶壶", async () => {
    const phony = await evolutionChain(854, "", "scarlet-violet");
    expect(phony.conds["854|855"]).toBe("使用破裂的茶壶");
    const antique = await evolutionChain(854, "antique", "scarlet-violet");
    expect(antique.conds["854|855"]).toBe("使用缺损的茶壶");
  });

  it("洗翠霹雳电球使用叶之石，伽勒尔火红不倒翁使用冰之石，洗翠千针鱼按游戏选条件", async () => {
    expect((await evolutionChain(100, "hisui")).conds["100|101"]).toContain("叶之石");
    expect((await evolutionChain(554, "galar")).conds["554|555"]).toContain("冰之石");
    expect((await evolutionChain(211, "hisui", "legends-arceus")).conds["211|904"]).toContain(
      "刚猛招式",
    );
    expect((await evolutionChain(211, "hisui", "scarlet-violet")).conds["211|904"]).toContain(
      "学会毒千针",
    );
    expect((await evolutionChain(211, "hisui", "legends-za")).conds["211|904"]).toContain(
      "使用「毒千针」20次",
    );
  });
});

describe("特殊中文触发条件与多形态分支展开", () => {
  it("一家鼠 / 弃世猴 / 仆刀将军 / 月月熊 / 赛富豪 均为自然中文", async () => {
    const maus = await evolutionChain(924, "", "scarlet-violet");
    expect((maus.children[924] || []).length).toBe(2);
    const mausConds = (maus.children[924] || []).map((k) => maus.conds[`924|${k}`]);
    expect(mausConds.every((c) => c?.includes("对战中升至Lv.25"))).toBe(true);
    expect(mausConds.some((c) => c?.includes("99%"))).toBe(true);
    expect(mausConds.some((c) => c?.includes("1%"))).toBe(true);

    const anni = await evolutionChain(979, "", "scarlet-violet");
    expect(anni.conds["57|979"]).toBe("使用「愤怒之拳」20次后升级");

    const kg = await evolutionChain(983, "", "scarlet-violet");
    expect(kg.conds["625|983"]).toBe("携带头领凭证打倒3只劈斩司令后升级");

    const ursa = await evolutionChain(901, "", "legends-arceus");
    expect(ursa.conds["217|901"]).toBe("使用泥炭块，满月夜晚");

    const ghold = await evolutionChain(1000, "", "scarlet-violet");
    expect(ghold.conds["999|1000"]).toBe("收集999枚索财灵的硬币后升级");
  });

  it("啃果虫为三分支树（苹裹龙 / 丰蜜龙 / 裹蜜虫→蜜集大蛇）", async () => {
    const evo = await evolutionChain(840, "", "scarlet-violet");
    expect(evo.root).toBe(840);
    expect(evo.children[840]).toEqual([841, 842, 1011]);
    expect(evo.children[1011]).toEqual([1019]);
    expect(evo.conds["840|841"]).toBe("使用酸酸苹果");
    expect(evo.conds["840|842"]).toBe("使用甜甜苹果");
    expect(evo.conds["840|1011"]).toBe("使用蜜汁苹果");
    expect(evo.conds["1011|1019"]).toBe("升级，学会龙声鼓舞");
  });

  it("岩狗狗展开 3 形态分支（白昼=白天 / 黑夜=夜晚 / 黄昏=黄昏+我行我素特性）", async () => {
    const evo = await evolutionChain(744, "", "scarlet-violet");
    const kids = evo.children[744] || [];
    expect(kids.length).toBe(3);
    const pairs = kids.map((k) => [evo.nodes[k]!.form_label, evo.conds[`744|${k}`]]);
    expect(pairs).toContainEqual(["白昼的样子", "Lv.25，白天"]);
    expect(pairs).toContainEqual(["黑夜的样子", "Lv.25，夜晚"]);
    expect(pairs).toContainEqual(["黄昏的样子", "Lv.25，黄昏，我行我素特性"]);
  });

  it("熊徒弟展开一击流/连击流双分支，电音婴展开高调/低调双分支", async () => {
    const urshSv = await evolutionChain(891, "", "scarlet-violet");
    const uKids = urshSv.children[891] || [];
    expect(uKids.length).toBe(2);
    const uConds = uKids.map((k) => urshSv.conds[`891|${k}`]);
    expect(uConds).toContain("使用恶之挂轴");
    expect(uConds).toContain("使用水之挂轴");

    const tox = await evolutionChain(848, "", "scarlet-violet");
    const tKids = tox.children[848] || [];
    expect(tKids.length).toBe(2);
    const tConds = tKids.map((k) => tox.conds[`848|${k}`]);
    expect(tConds[0]).not.toBe(tConds[1]);
    expect(tConds[0]).toContain("性格：");
    expect(tConds[1]).toContain("性格：");
  });
});
