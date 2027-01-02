/* command-search.test.ts —— 命令面板离线搜索索引与排序测试（真实静态分片数据） */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { setLoader } from "../src/data/core";
import { parseHash, routeQuery } from "../src/lib/router";
import {
  buildPokemonHref,
  DEFAULT_SEARCH_LIMITS,
  deriveFormSuffix,
  loadCommandSearchIndex,
  parseAbilityExtra,
  QUICK_COMMANDS,
  resetCommandSearchCache,
  resolvePokemonTargetGame,
  searchCommandIndex,
  type CommandSearchIndex,
} from "../src/components/command-search";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "web", "public", "data");

let idx: CommandSearchIndex;

beforeAll(async () => {
  resetCommandSearchCache();
  setLoader((rel) => Promise.resolve(JSON.parse(readFileSync(path.join(DATA, rel), "utf-8"))));
  idx = await loadCommandSearchIndex();
});

describe("command-search 工具函数", () => {
  it("deriveFormSuffix 正确推导默认/地区/特殊形态后缀", () => {
    expect(deriveFormSuffix("pikachu", "pikachu", true)).toBe("");
    expect(deriveFormSuffix("vulpix-alola", "vulpix", false)).toBe("alola");
    expect(deriveFormSuffix("venusaur-mega", "venusaur", false)).toBe("mega");
    expect(deriveFormSuffix("tauros-paldea-combat-breed", "tauros", false)).toBe(
      "paldea-combat-breed",
    );
    expect(deriveFormSuffix("custom-form", "other", false)).toBe("form");
  });

  it("buildPokemonHref 正确生成 game/national 与 form 查询参数", () => {
    expect(buildPokemonHref(25, "scarlet-violet")).toBe("#/pokemon/25?game=scarlet-violet");
    expect(buildPokemonHref(25, "")).toBe("#/pokemon/25?national=1");
    expect(buildPokemonHref(25, undefined)).toBe("#/pokemon/25?national=1");
    expect(buildPokemonHref(37, "legends-arceus", "alola")).toBe(
      "#/pokemon/37?game=legends-arceus&form=alola",
    );
    expect(buildPokemonHref(3, undefined, "mega")).toBe("#/pokemon/3?national=1&form=mega");
  });

  it("resolvePokemonTargetGame 按当前路由区分全国图鉴与地区图鉴跳转目标", () => {
    const resolveHash = (hash: string, lastGame?: string | undefined) =>
      resolvePokemonTargetGame(parseHash(hash), routeQuery(hash), lastGame);

    expect(resolveHash("#/national", "scarlet-violet")).toBeUndefined();
    expect(resolveHash("#/pokemon/25?national=1", "scarlet-violet")).toBeUndefined();
    expect(resolveHash("#/home", "scarlet-violet")).toBeUndefined();
    expect(resolveHash("#/calc", "scarlet-violet")).toBeUndefined();
    expect(resolveHash("#/battle", "scarlet-violet")).toBeUndefined();
    expect(resolveHash("#/settings", "scarlet-violet")).toBeUndefined();
    expect(resolveHash("#/game/scarlet-violet/dex", "sword-shield")).toBe("scarlet-violet");
    expect(resolveHash("#/pokemon/25?game=sword-shield", "scarlet-violet")).toBe("sword-shield");
    expect(resolveHash("#/pokemon/25", "scarlet-violet")).toBe("scarlet-violet");
    expect(resolveHash("#/pokemon/25", "")).toBeUndefined();
  });

  it("parseAbilityExtra 安全解析 JSON 数组与异常输入", () => {
    expect(parseAbilityExtra('["说明1","说明2"]')).toEqual(["说明1", "说明2"]);
    expect(parseAbilityExtra("[]")).toEqual([]);
    expect(parseAbilityExtra("{invalid")).toEqual([]);
    expect(parseAbilityExtra(null)).toEqual([]);
  });
});

describe("command-search 真实分片检索", () => {
  it("单例缓存返回同一索引实例且全表非空", async () => {
    const second = await loadCommandSearchIndex();
    expect(second).toBe(idx);
    expect(idx.pokemon.length).toBeGreaterThanOrEqual(1025);
    expect(idx.moves.length).toBeGreaterThan(500);
    expect(idx.abilities.length).toBeGreaterThan(200);
    expect(idx.items.length).toBeGreaterThan(500);
  });

  it("按中文名/英文名/图鉴编号精准匹配并把默认形态排在首位", () => {
    const byZh = searchCommandIndex(idx, "皮卡丘");
    expect(byZh.pokemon[0]?.speciesId).toBe(25);
    expect(byZh.pokemon[0]?.isDefault).toBe(true);
    expect(byZh.pokemon.length).toBeLessThanOrEqual(DEFAULT_SEARCH_LIMITS.pokemon);

    const byEn = searchCommandIndex(idx, "pikachu");
    expect(byEn.pokemon[0]?.speciesId).toBe(25);
    expect(byEn.pokemon[0]?.isDefault).toBe(true);

    for (const q of ["25", "0025", "#0025"]) {
      const byId = searchCommandIndex(idx, q);
      expect(byId.pokemon[0]?.speciesId).toBe(25);
      expect(byId.pokemon[0]?.isDefault).toBe(true);
      expect(byId.moves.length).toBe(0);
    }
  });

  it("非默认地区形态与超级进化形态可检索且带 formSuffix", () => {
    const alola = searchCommandIndex(idx, "阿罗拉");
    expect(alola.pokemon.length).toBeGreaterThan(0);
    expect(alola.pokemon.some((p) => !p.isDefault && p.formLabel.includes("阿罗拉"))).toBe(true);
    expect(alola.pokemon.every((p) => p.formSuffix.length > 0 || p.isDefault)).toBe(true);

    const combo = searchCommandIndex(idx, "阿罗拉 六尾");
    expect(combo.pokemon[0]?.speciesId).toBe(37);
    expect(combo.pokemon[0]?.formSuffix).toBe("alola");

    const mega = searchCommandIndex(idx, "mega");
    expect(mega.pokemon.length).toBeGreaterThan(0);
    expect(mega.pokemon.some((p) => p.isMega && p.formSuffix.includes("mega"))).toBe(true);
  });

  it("招式/特性/道具检索准确且遵循分类上限", () => {
    const moveRes = searchCommandIndex(idx, "十万伏特");
    expect(moveRes.moves[0]?.nameZh).toBe("十万伏特");
    expect(moveRes.moves[0]?.typeZh).toBe("电");
    expect(moveRes.moves[0]?.power).toBe(90);
    expect(moveRes.moves.length).toBeLessThanOrEqual(DEFAULT_SEARCH_LIMITS.move);

    const moveEn = searchCommandIndex(idx, "thunderbolt");
    expect(moveEn.moves[0]?.nameZh).toBe("十万伏特");

    const abRes = searchCommandIndex(idx, "恶臭");
    expect(abRes.abilities[0]?.nameZh).toBe("恶臭");
    expect(abRes.abilities[0]?.extra.length).toBeGreaterThan(0);
    expect(abRes.abilities.length).toBeLessThanOrEqual(DEFAULT_SEARCH_LIMITS.ability);

    const itemRes = searchCommandIndex(idx, "大师球");
    expect(itemRes.items[0]?.nameZh).toBe("大师球");
    expect(itemRes.items[0]?.identifier).toBe("master-ball");
    expect(itemRes.items.length).toBeLessThanOrEqual(DEFAULT_SEARCH_LIMITS.item);
  });

  it("精确匹配优先于前缀匹配，前缀匹配优先于子串匹配", () => {
    const res = searchCommandIndex(idx, "雷电");
    expect(res.moves.length).toBeGreaterThan(0);
    const exactOrPrefix = res.moves.findIndex((m) => m.nameZh.startsWith("雷电"));
    const subOnly = res.moves.findIndex((m) => !m.nameZh.startsWith("雷电"));
    if (exactOrPrefix >= 0 && subOnly >= 0) {
      expect(exactOrPrefix).toBeLessThan(subOnly);
    }

    const ball = searchCommandIndex(idx, "大师球");
    expect(ball.items[0]?.nameZh).toBe("大师球");

    const sp = searchCommandIndex(idx, "喷火龙");
    expect(sp.pokemon[0]?.nameZh).toBe("喷火龙");
    expect(sp.pokemon[0]?.isDefault).toBe(true);
  });

  it("快捷指令包含五作/全国图鉴/计算器/模拟对战/全局设置/主题/侧栏且空查询可返回", () => {
    const hrefs = new Set(QUICK_COMMANDS.map((c) => c.href).filter(Boolean));
    expect(hrefs.has("#/game/sword-shield/dex")).toBe(true);
    expect(hrefs.has("#/game/brilliant-diamond-shining-pearl/dex")).toBe(true);
    expect(hrefs.has("#/game/legends-arceus/dex")).toBe(true);
    expect(hrefs.has("#/game/scarlet-violet/dex")).toBe(true);
    expect(hrefs.has("#/game/legends-za/dex")).toBe(true);
    expect(hrefs.has("#/national")).toBe(true);
    expect(hrefs.has("#/calc")).toBe(true);
    expect(hrefs.has("#/battle")).toBe(true);
    expect(hrefs.has("#/settings")).toBe(true);

    const empty = searchCommandIndex(idx, "");
    expect(empty.pokemon.length).toBe(0);
    expect(empty.commands.length).toBe(DEFAULT_SEARCH_LIMITS.command);

    const theme = searchCommandIndex(idx, "深色");
    expect(theme.commands.some((c) => c.id === "theme-dark" || c.id === "toggle-theme")).toBe(true);

    const sidebar = searchCommandIndex(idx, "侧栏");
    expect(sidebar.commands.some((c) => c.id === "toggle-sidebar")).toBe(true);
  });
});
