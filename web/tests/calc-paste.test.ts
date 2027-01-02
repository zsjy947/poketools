import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setLoader } from "../src/data/core";
import { storage } from "../src/battle/storage";
import {
  parseShowdownPasteForCalc,
  resetCalcPasteIndexCache,
  storedSetToCalcCandidate,
} from "../src/pages/calc/paste-import";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "web", "public", "data");

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => {
    mem.set(k, String(v));
  },
  removeItem: (k: string) => {
    mem.delete(k);
  },
  clear: () => {
    mem.clear();
  },
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() {
    return mem.size;
  },
};

beforeAll(() => {
  setLoader((rel) => Promise.resolve(JSON.parse(readFileSync(path.join(DATA, rel), "utf-8"))));
  resetCalcPasteIndexCache();
});

beforeEach(() => {
  mem.clear();
});

describe("parseShowdownPasteForCalc（静态分片实测）", () => {
  it("解析标准英文 Showdown PokePaste（道具/特性/太晶/努力值/性格/4招）", async () => {
    const paste = `
Garchomp @ Life Orb
Ability: Rough Skin
Level: 50
Tera Type: Ground
EVs: 252 Atk / 4 SpD / 252 Spe
Jolly Nature
- Earthquake
- Dragon Claw
- Protect
- Swords Dance
`.trim();
    const res = await parseShowdownPasteForCalc(paste);
    expect(res.errors).toEqual([]);
    expect(res.items).toHaveLength(1);
    const item = res.items[0]!;
    expect(item.warnings).toEqual([]);
    expect(item.label).toBe("烈咬陆鲨");
    expect(item.draft.speciesId).toBe(445);
    expect(item.draft.level).toBe(50);
    expect(item.draft.nature).toBe("jolly");
    expect(item.draft.item).toBe("生命宝珠");
    expect(item.draft.ability).toBe("粗糙皮肤");
    expect(item.draft.teraType).toBe("地面");
    expect(item.draft.evs).toEqual({ hp: 0, atk: 252, def: 0, spa: 0, spd: 4, spe: 252 });
    expect(item.draft.moveIds).toHaveLength(4);
    expect(item.draft.moves).toContain("地震");
    expect(item.draft.moves).toContain("守住");
  });

  it("解析简中 PokePaste（含地区形态、中文属性与性格）", async () => {
    const paste = `
阿罗拉六尾 @ 气势披带
特性：降雪
等级：50
太晶属性：幽灵
努力值：252特攻 / 4特防 / 252速度
性格：胆小
- 暴风雪
- 月亮之力
- 极光幕
- 守住
`.trim();
    const res = await parseShowdownPasteForCalc(paste);
    expect(res.errors).toEqual([]);
    expect(res.items).toHaveLength(1);
    const item = res.items[0]!;
    expect(item.draft.speciesId).toBe(37);
    expect(item.draft.item).toBe("气势披带");
    expect(item.draft.ability).toBe("降雪");
    expect(item.draft.teraType).toBe("幽灵");
    expect(item.draft.nature).toBe("timid");
    expect(item.draft.evs).toEqual({ hp: 0, atk: 0, def: 0, spa: 252, spd: 4, spe: 252 });
    expect(item.draft.moveIds).toHaveLength(4);
  });

  it("正确解析英文地区形态 Vulpix-Alola 并区别于基础六尾", async () => {
    const res = await parseShowdownPasteForCalc(`
Vulpix-Alola @ Light Clay
Ability: Snow Warning
- Blizzard
`);
    expect(res.errors).toEqual([]);
    expect(res.items).toHaveLength(1);
    const alola = res.items[0]!;
    expect(alola.draft.speciesId).toBe(37);

    const baseRes = await parseShowdownPasteForCalc("Vulpix");
    expect(baseRes.items[0]!.draft.formId).not.toBe(alola.draft.formId);
    expect(alola.draft.item).toBe("光之黏土");
    expect(alola.draft.ability).toBe("降雪");
  });

  it("未识别物种返回中文错误，不崩溃", async () => {
    const res = await parseShowdownPasteForCalc("NotARealMon @ Life Orb\n- Tackle");
    expect(res.items).toHaveLength(0);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0]).toContain("未识别宝可梦");
  });
});

describe("storedSetToCalcCandidate（对战队伍库转换）", () => {
  it("将 StoredTeamEntry.sets 条目转换为 CalcPasteCandidate", async () => {
    const cand = await storedSetToCalcCandidate({
      species: "urshifurapidstrike",
      item: "Choice Scarf",
      ability: "Unseen Fist",
      level: 50,
      nature: "Adamant",
      teraType: "Water",
      evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      moves: ["Surging Strikes", "Close Combat", "Aqua Jet", "U-turn"],
    });
    expect(cand).not.toBeNull();
    expect(cand!.draft.speciesId).toBe(892);
    expect(cand!.draft.item).toBe("讲究围巾");
    expect(cand!.draft.ability).toBe("无形拳");
    expect(cand!.draft.teraType).toBe("水");
    expect(cand!.draft.nature).toBe("adamant");
    expect(cand!.draft.moveIds).toHaveLength(4);
    expect(cand!.warnings).toEqual([]);
  });
});

describe("storage.loadRecentFormats / pushRecentFormat", () => {
  it("去重并置顶最新赛制，上限 6 条", () => {
    expect(storage.loadRecentFormats()).toEqual([]);
    for (let i = 1; i <= 8; i++) {
      storage.pushRecentFormat(`fmt-${i}`);
    }
    expect(storage.loadRecentFormats()).toEqual([
      "fmt-8",
      "fmt-7",
      "fmt-6",
      "fmt-5",
      "fmt-4",
      "fmt-3",
    ]);

    // 重复选择 fmt-5：移至首位，总数保持 6
    const updated = storage.pushRecentFormat("fmt-5");
    expect(updated).toEqual(["fmt-5", "fmt-8", "fmt-7", "fmt-6", "fmt-4", "fmt-3"]);
    expect(storage.loadRecentFormats()).toEqual(updated);
  });
});
