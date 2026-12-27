/* battle-quick-check.test.ts —— DamageQuickCheck 回归：
 * Showdown 去连字符非默认形态 id（calyrexshadow/urshifurapidstrike/ogerponwellspring/indeedeef…）
 * 精确命中对应 PokeAPI form_id（不回退基础默认形态），且英文特性/道具/招式准确翻译为中文口径。 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { setLoader, table } from "../src/data/core";
import { dexFor } from "../src/data";
import { setToCalcSide } from "../src/battle/DamageQuickCheck";
import type { PokemonSet } from "../src/engine-adapter";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "web", "public", "data");

beforeAll(() => {
  setLoader((rel) => Promise.resolve(JSON.parse(readFileSync(path.join(DATA, rel), "utf-8"))));
});

const mkSet = (species: string, ability: string, item: string, moves: string[]): PokemonSet => ({
  name: "",
  species,
  ability,
  item,
  nature: "Timid",
  evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 },
  ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
  moves,
  level: 50,
  gender: "",
});

describe("DamageQuickCheck 跨引擎映射（setToCalcSide）", () => {
  const dex = dexFor("gen9");

  it("Showdown 非默认形态 id 精确映射到对应 PokeAPI form_id（不回退默认形态）", async () => {
    const forms = await table("forms");
    const idOfForm = (ident: string) => forms.find((f) => f.identifier === ident)?.id;

    const cases: Array<[string, string]> = [
      ["calyrexshadow", "calyrex-shadow"],
      ["urshifurapidstrike", "urshifu-rapid-strike"],
      ["landorustherian", "landorus-therian"],
      ["garchompmega", "garchomp-mega"],
      ["raichualola", "raichu-alola"],
      ["ogerponwellspring", "ogerpon-wellspring-mask"],
      ["indeedeef", "indeedee-female"],
      ["necrozmaduskmane", "necrozma-dusk"],
    ];

    for (const [showdownId, pokeapiForm] of cases) {
      const expectedFormId = idOfForm(pokeapiForm);
      expect(expectedFormId, `forms 表应含 ${pokeapiForm}`).toBeDefined();
      const res = await setToCalcSide(mkSet(showdownId, "", "", []), dex);
      expect(res.payload.form_id, `${showdownId} 应命中 ${pokeapiForm}`).toBe(expectedFormId);
    }
  });

  it("英文特性/道具/去连字符招式名准确转为中文并解析 moveIds", async () => {
    const res = await setToCalcSide(
      mkSet("urshifurapidstrike", "Unseen Fist", "Choice Scarf", [
        "Surging Strikes",
        "closecombat",
        "Aqua Jet",
        "U-turn",
      ]),
      dex,
    );
    expect(res.payload.ability).toBe("无形拳");
    expect(res.payload.item).toBe("讲究围巾");
    expect(res.moveIds.every((id) => typeof id === "number" && id > 0)).toBe(true);
    expect(res.moveNamesZh).toEqual(["水流连打", "近身战", "水流喷射", "急速折返"]);
  });
});
