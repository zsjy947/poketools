/* backup.test.ts —— 全量备份导出、合并/覆盖导入、老版 userstate 迁移、校验与分模块重置 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  applyBackupImport,
  exportFullBackup,
  getLocalDataStats,
  parseBackupJson,
  previewBackupDiff,
  resetDataModule,
  syncNationalCaught,
  type FullBackupPayload,
} from "../src/state/backup";
import { WORKSPACE_STORAGE_KEY, useWorkspace } from "../src/state/workspace";

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  get length() {
    return mem.size;
  },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
};

function seedFullLocal(): void {
  mem.set(
    "pkt.caught_state.v1",
    JSON.stringify({
      paldea: { "906": 1, "907": 0 },
      galar: { "810": 1 },
    }),
  );
  mem.set(
    "pkt.custom_recipes.v1",
    JSON.stringify([
      {
        id: 1,
        game: "scarlet-violet",
        name: "龙之三明治",
        effects: [{ power: "龙之力", type: "龙", level: 2 }],
        ingredients: [{ name: "辣香肠", count: 1 }],
        seasonings: [{ name: "盐", count: 1 }],
      },
    ]),
  );
  mem.set(
    "psb.teams.v1",
    JSON.stringify({
      A: { name: "阵营 A", sets: [{ species: "garchomp" }] },
      B: { name: "阵营 B", sets: [] },
    }),
  );
  mem.set(
    "psb.teamLibrary.v1",
    JSON.stringify([
      { id: "lib-1", name: "沙暴队", savedAt: 1000, sets: [{ species: "tyranitar" }] },
    ]),
  );
  mem.set(
    "psb.records.v1",
    JSON.stringify([
      {
        id: "rec-1",
        formatid: "gen9vgc2026",
        playedAt: new Date("2026-11-01T12:00:00").getTime(),
        winner: "阵营 A",
        p1Name: "阵营 A",
        p2Name: "阵营 B",
        p1Team: "Garchomp",
        p2Team: "Rillaboom",
        turns: 6,
        log: ["|win|p1"],
      },
    ]),
  );
  mem.set(
    "psb.settings.v1",
    JSON.stringify({
      animation: true,
      animationSpeed: 280,
      spriteDexSize: true,
      timers: true,
    }),
  );
  mem.set(
    WORKSPACE_STORAGE_KEY,
    JSON.stringify({
      themeMode: "dark",
      followGameTheme: false,
      sidebarCollapsed: true,
      autoCollapseInBattle: false,
      cardDensity: "compact",
      arenaSkin: "lumiose",
      recentPokemon: [],
    }),
  );
}

beforeEach(() => {
  mem.clear();
  useWorkspace.getState().reloadWorkspaceFromStorage();
});

describe("全量备份导出与覆盖恢复", () => {
  it("export → 部分清空 → replace import 完整恢复全部模块", () => {
    seedFullLocal();
    const exported = exportFullBackup("1.0.4");
    expect(exported.format).toBe(BACKUP_FORMAT);
    expect(exported.version).toBe(BACKUP_VERSION);
    expect(exported.caught_state.national).toEqual({ "906": 1, "810": 1 });

    // 部分清空
    resetDataModule("caught");
    resetDataModule("recipes");
    resetDataModule("battle_teams");
    resetDataModule("battle_records");
    expect(getLocalDataStats().caughtCount).toBe(0);
    expect(getLocalDataStats().recipesCount).toBe(0);
    expect(getLocalDataStats().teamLibraryCount).toBe(0);
    expect(getLocalDataStats().battleRecordsCount).toBe(0);

    const parsed = parseBackupJson(JSON.stringify(exported));
    expect(parsed.kind).toBe("v2");
    const res = applyBackupImport(parsed.payload, "replace");
    expect(res.ok).toBe(true);
    expect(res.stats.caughtCount).toBe(2);
    expect(res.stats.dexCount).toBe(2);
    expect(res.stats.recipesCount).toBe(1);
    expect(res.stats.teamLibraryCount).toBe(1);
    expect(res.stats.battleRecordsCount).toBe(1);
    expect(res.stats.hasBattleTeams).toBe(true);
    expect(res.stats.hasBattleSettings).toBe(true);
    expect(res.stats.hasWorkspacePrefs).toBe(true);
    expect(useWorkspace.getState().themeMode).toBe("dark");
    expect(useWorkspace.getState().arenaSkin).toBe("lumiose");
  });
});

describe("merge 合并导入（并集与去重）", () => {
  it("捕捉并集、食谱去重重编、队伍库上限 30、记录上限 100、仅补空槽位", () => {
    seedFullLocal();
    const incoming: FullBackupPayload = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exported_at: new Date().toISOString(),
      app_version: "1.0.4",
      caught_state: {
        paldea: { "906": 0, "908": 1 }, // 906 本地为 1 应保留，908 新增
        hisui: { "157": 1 },
      },
      custom_recipes: [
        {
          // 与本地完全重复，应去重
          id: 99,
          game: "scarlet-violet",
          name: "龙之三明治",
          effects: [{ power: "龙之力", type: "龙", level: 2 }],
          ingredients: [{ name: "辣香肠", count: 1 }],
          seasonings: [{ name: "盐", count: 1 }],
        },
        {
          id: 100,
          game: "legends-za",
          name: "甜甜甜圈",
          effects: [{ power: "闪耀力", type: "火", level: 1 }],
          ingredients: [{ name: "欧蔓果", count: 3 }],
          seasonings: [],
        },
      ],
      battle_teams: {
        A: { name: "覆盖尝试 A", sets: [{ species: "pikachu" }] }, // 本地非空，应保留
        B: { name: "补充 B", sets: [{ species: "rillaboom" }] }, // 本地为空，应补入
      },
      battle_team_library: Array.from({ length: 32 }, (_, i) => ({
        id: i === 0 ? "lib-1" : `lib-in-${i}`,
        name: i === 0 ? "沙暴队-新版" : `队伍-${i}`,
        savedAt: 2000 + i,
        sets: [],
      })),
      battle_records: Array.from({ length: 105 }, (_, i) => ({
        id: i === 0 ? "rec-1" : `rec-in-${i}`,
        formatid: "gen9vgc2026",
        playedAt: new Date("2026-11-02T00:00:00").getTime() + i * 1000,
        winner: "阵营 A",
        p1Name: "阵营 A",
        p2Name: "阵营 B",
        p1Team: "A",
        p2Team: "B",
        turns: 3,
        log: ["|win|p1"],
      })),
      battle_settings: {
        animation: false,
        animationSpeed: 210,
        spriteDexSize: false,
        timers: false,
      },
      workspace_prefs: {
        cardDensity: "standard",
      },
    };

    const preview = previewBackupDiff(incoming);
    expect(preview.merged.caughtCount).toBe(4); // 906, 810, 908, 157
    expect(preview.merged.recipesCount).toBe(2);
    expect(preview.merged.teamLibraryCount).toBe(30);
    expect(preview.merged.battleRecordsCount).toBe(100);

    const res = applyBackupImport(incoming, "merge");
    expect(res.ok).toBe(true);

    const caught = JSON.parse(mem.get("pkt.caught_state.v1")!);
    expect(caught.paldea["906"]).toBe(1);
    expect(caught.paldea["908"]).toBe(1);
    expect(caught.national).toEqual({ "906": 1, "810": 1, "908": 1, "157": 1 });

    const recipes = JSON.parse(mem.get("pkt.custom_recipes.v1")!) as Array<{
      id: number;
      name: string;
    }>;
    expect(recipes.map((r) => r.id)).toEqual([1, 2]);
    expect(recipes.map((r) => r.name)).toEqual(["龙之三明治", "甜甜甜圈"]);

    const teams = JSON.parse(mem.get("psb.teams.v1")!);
    expect(teams.A.sets[0].species).toBe("garchomp"); // 未被覆盖
    expect(teams.B.sets[0].species).toBe("rillaboom"); // 空槽位已补入

    const lib = JSON.parse(mem.get("psb.teamLibrary.v1")!) as Array<{
      id: string;
      name: string;
      savedAt: number;
    }>;
    expect(lib).toHaveLength(30);
    expect(lib[0]!.savedAt).toBeGreaterThanOrEqual(lib[1]!.savedAt);

    const recs = JSON.parse(mem.get("psb.records.v1")!) as Array<{ id: string; playedAt: number }>;
    expect(recs).toHaveLength(100);
    expect(recs[0]!.playedAt).toBeGreaterThanOrEqual(recs[1]!.playedAt);

    // 浅合并工作区偏好：未传入字段保持本地
    const ws = JSON.parse(mem.get(WORKSPACE_STORAGE_KEY)!);
    expect(ws.cardDensity).toBe("standard");
    expect(ws.themeMode).toBe("dark");
  });
});

describe("老版 userstate.db 导出迁移", () => {
  it("自动同步 national 且不覆盖本地对战数据", () => {
    seedFullLocal();
    const legacyJson = JSON.stringify({
      _comment: "poketools 桌面版用户数据一次性导出",
      caught_state: {
        sinnoh: { "445": 1, "448": 1 },
      },
      custom_recipes: [
        {
          id: 5,
          game: "scarlet-violet",
          name: "旧版三明治",
          effects: [{ power: "遭遇力", type: "龙", level: 3 }],
          ingredients: ["辣香肠"],
          seasonings: "秘传：甜味料",
        },
      ],
    });

    const parsed = parseBackupJson(legacyJson);
    expect(parsed.kind).toBe("legacy");
    expect(parsed.presentSections).toEqual(["caught_state", "custom_recipes"]);

    const diff = previewBackupDiff(parsed.payload);
    expect(diff.incoming.caughtCount).toBe(2);
    expect(diff.incoming.recipesCount).toBe(1);

    // 即使用 replace 模式，老版不含对战字段也不应抹掉对战数据
    const res = applyBackupImport(parsed.payload, "replace");
    expect(res.ok).toBe(true);
    const caught = JSON.parse(mem.get("pkt.caught_state.v1")!);
    expect(caught.national).toEqual({ "445": 1, "448": 1 });
    expect(res.stats.teamLibraryCount).toBe(1);
    expect(res.stats.battleRecordsCount).toBe(1);
    expect(res.stats.hasBattleTeams).toBe(true);
    expect(res.stats.hasBattleSettings).toBe(true);
  });

  it("syncNationalCaught 正确聚合多个地区图鉴并归一化布尔值", () => {
    const out = syncNationalCaught({
      paldea: { "906": 1, "907": 0 },
      kitakami: { "1017": 1 },
    });
    expect(out.national).toEqual({ "906": 1, "1017": 1 });
  });
});

describe("异常输入校验", () => {
  it("拒绝空内容、坏 JSON、未知结构与不支持的版本", () => {
    expect(() => parseBackupJson("   ")).toThrow("为空");
    expect(() => parseBackupJson("{not-json")).toThrow("JSON 格式无效");
    expect(() => parseBackupJson("[]")).toThrow("对象");
    expect(() => parseBackupJson(JSON.stringify({ hello: "world" }))).toThrow("无法识别");
    expect(() => parseBackupJson(JSON.stringify({ format: BACKUP_FORMAT, version: 99 }))).toThrow(
      "不支持的备份版本",
    );
    expect(() =>
      parseBackupJson(JSON.stringify({ format: BACKUP_FORMAT, version: 2, caught_state: [] })),
    ).toThrow("caught_state");
    expect(() =>
      parseBackupJson(JSON.stringify({ caught_state: {}, custom_recipes: "bad" })),
    ).toThrow("custom_recipes");
  });
});

describe("分模块重置", () => {
  it("各模块独立清空且 workspace/all 触发 store 刷新", () => {
    seedFullLocal();
    const beforeTick = useWorkspace.getState().dataVersionTick;
    const listener = vi.fn();
    if (typeof window !== "undefined") {
      window.addEventListener("pkt-data-changed", listener);
    }

    resetDataModule("caught");
    expect(mem.has("pkt.caught_state.v1")).toBe(false);
    expect(mem.has("pkt.custom_recipes.v1")).toBe(true);

    resetDataModule("recipes");
    expect(mem.has("pkt.custom_recipes.v1")).toBe(false);
    expect(mem.has("psb.teamLibrary.v1")).toBe(true);

    resetDataModule("battle_teams");
    expect(mem.has("psb.teams.v1")).toBe(false);
    expect(mem.has("psb.teamLibrary.v1")).toBe(false);
    expect(mem.has("psb.records.v1")).toBe(true);

    resetDataModule("battle_records");
    expect(mem.has("psb.records.v1")).toBe(false);
    expect(mem.has(WORKSPACE_STORAGE_KEY)).toBe(true);

    resetDataModule("workspace");
    expect(mem.has(WORKSPACE_STORAGE_KEY)).toBe(false);
    expect(useWorkspace.getState().themeMode).toBe("system");

    seedFullLocal();
    resetDataModule("all");
    expect(mem.size).toBe(0);
    expect(useWorkspace.getState().dataVersionTick).toBeGreaterThan(beforeTick);

    if (typeof window !== "undefined") {
      window.removeEventListener("pkt-data-changed", listener);
    }
  });
});
