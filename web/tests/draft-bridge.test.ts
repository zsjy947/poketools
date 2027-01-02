import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { setLoader } from "../src/data/core";
import { dexEntries } from "../src/data/pokemon";
import {
  MAX_IVS,
  ZERO_EVS,
  buildBattleDraftFromDetail,
  buildCalcDraftFromDetail,
  normalizeEvs,
  normalizeIvs,
  normalizeNatureForBattle,
  normalizeNatureForCalc,
  pokeApiIdentifierToShowdownId,
} from "../src/state/draft-bridge";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "web", "public", "data");

beforeAll(() => {
  setLoader((rel) => Promise.resolve(JSON.parse(readFileSync(path.join(DATA, rel), "utf-8"))));
});

describe("draft-bridge 数值与性格归一", () => {
  it("normalizeEvs 钳制单项 0..252 并按规范顺序封顶 510", () => {
    expect(normalizeEvs()).toEqual(ZERO_EVS);
    expect(normalizeEvs({ hp: -10, atk: 300, def: Number.NaN, spa: 12.6 })).toEqual({
      hp: 0,
      atk: 252,
      def: 0,
      spa: 13,
      spd: 0,
      spe: 0,
    });
    // 252 + 252 + 252 -> 第三项封顶 6，总计 510
    const capped = normalizeEvs({ hp: 252, atk: 252, def: 252, spa: 252, spd: 252, spe: 252 });
    expect(capped).toEqual({
      hp: 252,
      atk: 252,
      def: 6,
      spa: 0,
      spd: 0,
      spe: 0,
    });
    const sum = Object.values(capped).reduce((a, b) => a + b, 0);
    expect(sum).toBe(510);
  });

  it("normalizeIvs 钳制 0..31 并默认补 31", () => {
    expect(normalizeIvs()).toEqual(MAX_IVS);
    expect(normalizeIvs({ atk: 0, spe: -5, spa: 99, def: Number.NaN })).toEqual({
      hp: 31,
      atk: 0,
      def: 31,
      spa: 31,
      spd: 31,
      spe: 0,
    });
  });

  it("normalizeNatureForCalc / Battle 支持大小写、简中名与安全回退", () => {
    expect(normalizeNatureForCalc("Adamant")).toBe("adamant");
    expect(normalizeNatureForCalc("TIMID")).toBe("timid");
    expect(normalizeNatureForCalc("固执")).toBe("adamant");
    expect(normalizeNatureForCalc("invalid")).toBe("hardy");
    expect(normalizeNatureForCalc("")).toBe("hardy");

    expect(normalizeNatureForBattle("modest")).toBe("Modest");
    expect(normalizeNatureForBattle("爽朗")).toBe("Jolly");
    expect(normalizeNatureForBattle("unknown")).toBe("Hardy");
    expect(normalizeNatureForBattle(undefined)).toBe("Hardy");
  });
});

describe("pokeApiIdentifierToShowdownId 形态映射", () => {
  it("映射地区形态、性别形态、肯泰罗/武道熊师/厄诡椪与默认形态", () => {
    expect(pokeApiIdentifierToShowdownId("vulpix-alola", "vulpix")).toBe("vulpixalola");
    expect(pokeApiIdentifierToShowdownId("slowking-galar", "slowking")).toBe("slowkinggalar");
    expect(pokeApiIdentifierToShowdownId("growlithe-hisui", "growlithe")).toBe("growlithehisui");
    expect(pokeApiIdentifierToShowdownId("wooper-paldea", "wooper")).toBe("wooperpaldea");

    expect(pokeApiIdentifierToShowdownId("indeedee-male", "indeedee")).toBe("indeedee");
    expect(pokeApiIdentifierToShowdownId("indeedee-female", "indeedee")).toBe("indeedeef");
    expect(pokeApiIdentifierToShowdownId("basculegion-female", "basculegion")).toBe("basculegionf");
    expect(pokeApiIdentifierToShowdownId("meowstic-female", "meowstic")).toBe("meowsticf");
    expect(pokeApiIdentifierToShowdownId("oinkologne-female", "oinkologne")).toBe("oinkolognef");

    expect(pokeApiIdentifierToShowdownId("tauros-paldea-combat-breed", "tauros")).toBe(
      "taurospaldeacombat",
    );
    expect(pokeApiIdentifierToShowdownId("tauros-paldea-blaze-breed", "tauros")).toBe(
      "taurospaldeablaze",
    );
    expect(pokeApiIdentifierToShowdownId("tauros-paldea-aqua-breed", "tauros")).toBe(
      "taurospaldeaaqua",
    );

    expect(pokeApiIdentifierToShowdownId("urshifu-single-strike", "urshifu")).toBe("urshifu");
    expect(pokeApiIdentifierToShowdownId("urshifu-rapid-strike", "urshifu")).toBe(
      "urshifurapidstrike",
    );

    expect(pokeApiIdentifierToShowdownId("ogerpon-wellspring-mask", "ogerpon")).toBe(
      "ogerponwellspring",
    );
    expect(pokeApiIdentifierToShowdownId("ogerpon-hearthflame-mask", "ogerpon")).toBe(
      "ogerponhearthflame",
    );
    expect(pokeApiIdentifierToShowdownId("ogerpon-cornerstone-mask", "ogerpon")).toBe(
      "ogerponcornerstone",
    );
    expect(pokeApiIdentifierToShowdownId("ogerpon-teal-mask", "ogerpon")).toBe("ogerpon");

    expect(pokeApiIdentifierToShowdownId("", "mr-mime")).toBe("mrmime");
    expect(pokeApiIdentifierToShowdownId("garchomp", "garchomp")).toBe("garchomp");
  });
});

describe("buildCalcDraftFromDetail / buildBattleDraftFromDetail", () => {
  it("构建带归一数值与时间戳的草稿对象", () => {
    const calcDraft = buildCalcDraftFromDetail({
      side: "atk",
      speciesId: 445,
      formId: 445,
      level: 120,
      nature: "Jolly",
      evs: { atk: 252, spe: 252, hp: 10 },
      ivs: { spa: 0 },
      ability: "粗糙皮肤",
      item: "生命宝珠",
    });
    expect(calcDraft.side).toBe("atk");
    expect(calcDraft.speciesId).toBe(445);
    expect(calcDraft.formId).toBe(445);
    expect(calcDraft.level).toBe(100);
    expect(calcDraft.nature).toBe("jolly");
    // hp 10 + atk 252 + spe 252 = 514，封顶 510 -> spe 248
    expect(calcDraft.evs).toEqual({ hp: 10, atk: 252, def: 0, spa: 0, spd: 0, spe: 248 });
    expect(calcDraft.ivs).toEqual({ hp: 31, atk: 31, def: 31, spa: 0, spd: 31, spe: 31 });
    expect(typeof calcDraft.createdAt).toBe("number");

    const battleDraft = buildBattleDraftFromDetail({
      team: "B",
      speciesId: 892,
      formSuffix: "rapid-strike",
      formIdentifier: "urshifu-rapid-strike",
      speciesIdentifier: "urshifu",
      nameZh: "武道熊师",
      level: 0,
      nature: "adamant",
      evs: { atk: 252, spe: 252, def: 4 },
      ivs: { hp: 31, atk: 31, def: 31, spa: 0, spd: 31, spe: 31 },
    });
    expect(battleDraft.team).toBe("B");
    expect(battleDraft.level).toBe(1);
    expect(battleDraft.nature).toBe("Adamant");
    expect(battleDraft.formIdentifier).toBe("urshifu-rapid-strike");
    expect(battleDraft.nameZh).toBe("武道熊师");
    expect(typeof battleDraft.createdAt).toBe("number");
  });
});

describe("dexEntries 扩展字段 bst / get_hint（静态分片实测）", () => {
  it("帕底亚图鉴返回有效 bst 与紧凑 get_hint（≤32 字）", async () => {
    const res = await dexEntries("paldea");
    expect(res.entries.length).toBeGreaterThan(300);
    const sprigatito = res.entries.find((e) => e.species_id === 906);
    expect(sprigatito).toBeTruthy();
    expect(sprigatito!.bst).toBe(310);

    const withHint = res.entries.filter((e) => e.get_hint);
    expect(withHint.length).toBeGreaterThan(100);
    for (const e of withHint) {
      expect(e.get_hint!.length).toBeLessThanOrEqual(32);
    }
  });
});
