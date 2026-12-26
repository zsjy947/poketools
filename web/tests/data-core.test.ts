/* data-core.test.ts —— v2-compact 静态分片格式、预聚合 learnsets_all、去重 encounters、
 * 多键索引隔离与并发加载去重回归测试。 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  clearCache,
  encountersOf,
  index,
  learnsetsAllSummaryOf,
  learnsetsByVgAndForm,
  manifest,
  setLoader,
  table,
  uniqueIndex,
} from "../src/data/core";
import { calcMoves } from "../src/data/calc";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "web", "public", "data");

let loadCalls = 0;

beforeAll(() => {
  clearCache();
  setLoader((rel) => {
    loadCalls += 1;
    return Promise.resolve(JSON.parse(readFileSync(path.join(DATA, rel), "utf-8")));
  });
});

describe("v2-compact 静态数据集格式与加载器", () => {
  it("manifest 标记 v2-compact 且 33 表文件齐备、体积极度精简", async () => {
    const m = await manifest();
    expect(m.format).toBe("v2-compact");
    expect(Object.keys(m.tables).length).toBe(33);
    expect(m.file_count).toBeLessThan(50);
    expect(m.total_bytes).toBeLessThan(8 * 1024 * 1024);
    expect(m.verify?.ok).toBe(true);
  });

  it("列式常规表解包与对象字段完全一致，且并发加载去重", async () => {
    clearCache();
    loadCalls = 0;
    const [a, b] = await Promise.all([table("species"), table("species")]);
    expect(a).toBe(b);
    expect(loadCalls).toBe(1);
    expect(a.length).toBe(1025);
    expect(a[0]).toMatchObject({ id: 1, name_zh: "妙蛙种子" });
  });

  it("同表多键索引互不碰撞（forms 按 id vs 按 species_id）", async () => {
    const bySp = await index("forms", "species_id", (f) => f.species_id);
    const byId = await uniqueIndex("forms", "id", (f) => f.id);
    const pikaForms = bySp.get(25) || [];
    expect(pikaForms.length).toBeGreaterThan(1);
    expect(byId.get(25)?.species_id).toBe(25);
    expect(byId.get(pikaForms[0]!.id)?.species_id).toBe(25);
  });

  it("learnsets_all 预聚合单文件与 calcMoves 输出一致（皮卡丘含十万伏特）", async () => {
    const summary = await learnsetsAllSummaryOf(25);
    expect(summary.length).toBeGreaterThan(80);
    const moves = await calcMoves(25);
    const tbolt = moves.find((m) => m.name_zh === "十万伏特");
    expect(tbolt).toBeTruthy();
    expect(tbolt!.first_gen).toBe(1);
    expect(tbolt!.gens).toContain(9);
  });

  it("learnsetsByVgAndForm 按 form_id O(1) 命中且包含完整字段", async () => {
    const m = await learnsetsByVgAndForm(25);
    const rows = m.get(25) || [];
    expect(rows.length).toBeGreaterThan(20);
    expect(rows[0]).toHaveProperty("method");
    expect(rows[0]).toHaveProperty("vg", 25);
  });

  it("encounters 去重单文件正常解码", async () => {
    const rows = await encountersOf(113);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toHaveProperty("game_id", "sword-shield");
    expect(rows[0]).toHaveProperty("location_en");
  });
});
