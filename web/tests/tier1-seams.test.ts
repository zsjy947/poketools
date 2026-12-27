/* tier1-seams.test.ts —— Tier 1 接缝清理回归测试：
 * 1. NATURE_ZH / ZH_NATURE_ID 与 tables/natures.json 25 项 100% 一致（修正 5 处误译，单源共享）；
 * 2. data/api.ts 离线强类型服务层零 fetch 网络探针；
 * 3. data/bridge.ts 跨引擎实体解析直调；
 * 4. lib/storage.ts 统一 JSON 持久化与配额淘汰重试；
 * 5. dialog.tsx + battle/store.ts 安卓返回键弹层优先与对战子页回退栈。 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLoader } from "../src/data/core";
import {
  NATURE_ZH as CANON_NATURE_ZH,
  ZH_NATURE_ID as CANON_ZH_NATURE_ID,
} from "../src/data/constants";
import { NATURE_ZH as DEX_NATURE_ZH, dexFor, natureList } from "../src/data";
import { ZH_NATURE_ID as SHOWDOWN_ZH_NATURE_ID } from "../src/team/showdown";
import { setToCalcSide as bridgeSetToCalcSide } from "../src/data/bridge";
import { setToCalcSide as quickCheckSetToCalcSide } from "../src/battle/DamageQuickCheck";
import {
  fetchCurries,
  fetchDonuts,
  fetchGames,
  fetchMetaNatures,
  fetchNationalDex,
  fetchTypeChart,
} from "../src/data/api";
import { isQuotaExceededError, readStorageJson, writeStorageJson } from "../src/lib/storage";
import { closeTopOverlay, registerBackHandler } from "../src/components/dialog";
import { useApp } from "../src/battle/store";
import { parseHash } from "../src/lib/router";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "web", "public", "data");

interface CompactTable {
  cols: string[];
  rows: Array<Array<string | number | null>>;
}

beforeAll(() => {
  setLoader((rel) => Promise.resolve(JSON.parse(readFileSync(path.join(DATA, rel), "utf-8"))));
});

describe("单源性格表（NATURE_ZH / ZH_NATURE_ID）与 natures.json 100% 对齐", () => {
  it("25 种性格与 web/public/data/tables/natures.json 逐项完全一致（含 5 处误译修复）", () => {
    const raw = JSON.parse(
      readFileSync(path.join(DATA, "tables", "natures.json"), "utf-8"),
    ) as CompactTable;
    const idIdx = raw.cols.indexOf("identifier");
    const zhIdx = raw.cols.indexOf("name_zh");
    expect(raw.rows).toHaveLength(25);
    expect(Object.keys(CANON_NATURE_ZH)).toHaveLength(25);
    expect(Object.keys(CANON_ZH_NATURE_ID)).toHaveLength(25);

    for (const row of raw.rows) {
      const ident = String(row[idIdx]);
      const zh = String(row[zhIdx]);
      const cap = ident.charAt(0).toUpperCase() + ident.slice(1);
      expect(CANON_NATURE_ZH[cap], `NATURE_ZH[${cap}] 应为 ${zh}`).toBe(zh);
      expect(CANON_ZH_NATURE_ID[zh], `ZH_NATURE_ID[${zh}] 应为 ${ident}`).toBe(ident);
    }

    // 显式锁定已修复的 5 处历史误译
    expect(CANON_NATURE_ZH.Bashful).toBe("害羞");
    expect(CANON_NATURE_ZH.Lonely).toBe("怕寂寞");
    expect(CANON_NATURE_ZH.Docile).toBe("坦率");
    expect(CANON_NATURE_ZH.Gentle).toBe("温顺");
    expect(CANON_NATURE_ZH.Calm).toBe("温和");
  });

  it("data/index.ts 与 team/showdown.ts 共享同一单源引用且 natureList() 一致", () => {
    expect(DEX_NATURE_ZH).toBe(CANON_NATURE_ZH);
    expect(SHOWDOWN_ZH_NATURE_ID).toBe(CANON_ZH_NATURE_ID);
    const list = natureList();
    expect(list).toHaveLength(25);
    for (const n of list) {
      expect(n.zhName).toBe(CANON_NATURE_ZH[n.name]);
    }
  });
});

describe("强类型离线服务层（data/api.ts）零网络探针", () => {
  it("调用核心服务函数绝不触发 fetch()", async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("禁止运行时发起 HTTP 请求");
    });
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    try {
      const [games, typeChart, natures, natDex, donuts, curries] = await Promise.all([
        fetchGames(),
        fetchTypeChart(),
        fetchMetaNatures(),
        fetchNationalDex(),
        fetchDonuts(),
        fetchCurries(),
      ]);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(games.length).toBeGreaterThanOrEqual(5);
      expect(typeChart.types).toHaveLength(18);
      expect(natures).toHaveLength(25);
      expect(natDex.total).toBe(1025);
      expect(donuts.berries.length).toBeGreaterThan(0);
      expect(curries.length).toBeGreaterThan(0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe("跨子域实体桥（data/bridge.ts）", () => {
  it("DamageQuickCheck 透传同一 setToCalcSide 实现且可独立解析", async () => {
    expect(quickCheckSetToCalcSide).toBe(bridgeSetToCalcSide);
    const dex = dexFor("gen9");
    const res = await bridgeSetToCalcSide(
      {
        name: "",
        species: "garchomp",
        ability: "Rough Skin",
        item: "Life Orb",
        nature: "Jolly",
        evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
        ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
        moves: ["Earthquake"],
        level: 50,
        gender: "",
      },
      dex,
    );
    expect(res.nameZh).toBe("烈咬陆鲨");
    expect(res.payload.species_id).toBe(445);
    expect(res.payload.ability).toBe("粗糙皮肤");
    expect(res.payload.item).toBe("生命宝珠");
    expect(res.moveNamesZh).toEqual(["地震"]);
  });
});

describe("统一本地存储工具（lib/storage.ts）", () => {
  const mem = new Map<string, string>();
  let failUntilMaxLen = Infinity;

  beforeEach(() => {
    mem.clear();
    failUntilMaxLen = Infinity;
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      length: 0,
      clear: () => mem.clear(),
      key: () => null,
      getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
      setItem: (k: string, v: string) => {
        if (String(v).length > failUntilMaxLen) {
          const e = new Error("quota");
          e.name = "QuotaExceededError";
          throw e;
        }
        mem.set(k, String(v));
      },
      removeItem: (k: string) => void mem.delete(k),
    };
  });

  it("损坏 JSON 回退默认值，QuotaExceededError 正确识别", () => {
    mem.set("k.bad", "{broken");
    expect(readStorageJson("k.bad", { a: 1 })).toEqual({ a: 1 });
    const qe = new Error("full");
    qe.name = "QuotaExceededError";
    expect(isQuotaExceededError(qe)).toBe(true);
    expect(isQuotaExceededError(new Error("other"))).toBe(false);
  });

  it("配额不足时通过 evict 回调逐步淘汰直到写入成功", () => {
    failUntilMaxLen = 12; // "[1,2,3,4,5]"=11 fits after dropping items
    const res = writeStorageJson("k.list", [1, 2, 3, 4, 5, 6, 7, 8], {
      evict: (arr) => (arr.length > 1 ? arr.slice(0, arr.length - 1) : undefined),
    });
    expect(res.ok).toBe(true);
    expect(res.value).toEqual([1, 2, 3, 4, 5]);
    expect(readStorageJson<number[]>("k.list", [])).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("安卓返回键协同：对战子页回退栈", () => {
  beforeEach(() => {
    useApp.setState({ page: "home", replayRecord: null });
  });

  it("全部非 home 对战子页经 stepBack() 干净回退至 home，home 返回 false", () => {
    // team / battle / records / settings → home
    for (const p of ["team", "battle", "records", "settings"] as const) {
      useApp.getState().go(p);
      expect(useApp.getState().stepBack()).toBe(true);
      expect(useApp.getState().page).toBe("home");
    }
    // preview → team → home
    useApp.getState().go("preview");
    expect(useApp.getState().stepBack()).toBe(true);
    expect(useApp.getState().page).toBe("team");
    expect(useApp.getState().stepBack()).toBe(true);
    expect(useApp.getState().page).toBe("home");

    // replay → records → home（且清空 replayRecord）
    useApp.setState({
      page: "replay",
      replayRecord: {
        id: "r1",
        formatid: "gen9ou",
        playedAt: Date.now(),
        winner: "p1",
        p1Name: "A",
        p2Name: "B",
        p1Team: "",
        p2Team: "",
        turns: 1,
        log: [],
      },
    });
    expect(useApp.getState().stepBack()).toBe(true);
    expect(useApp.getState().page).toBe("records");
    expect(useApp.getState().replayRecord).toBeNull();
    expect(useApp.getState().stepBack()).toBe(true);
    expect(useApp.getState().page).toBe("home");

    // home 返回 false（交壳继续 hash 后退或退出）
    expect(useApp.getState().stepBack()).toBe(false);
  });

  it("registerBackHandler 与 closeTopOverlay 联动，仅在 #/battle 激活时消费返回键", () => {
    let activeHash = "#/battle";
    const unregister = registerBackHandler(() => {
      if (parseHash(activeHash).name !== "battle") return false;
      return useApp.getState().stepBack();
    });
    try {
      useApp.getState().go("team");
      // 非 battle 分区（keep-alive 隐藏态）：不拦截返回键
      activeHash = "#/national";
      expect(closeTopOverlay()).toBe(false);
      expect(useApp.getState().page).toBe("team");

      // battle 分区激活：拦截并退回对战主页
      activeHash = "#/battle";
      expect(closeTopOverlay()).toBe(true);
      expect(useApp.getState().page).toBe("home");
      // 已在对战主页：返回 false 交由系统壳
      expect(closeTopOverlay()).toBe(false);
    } finally {
      unregister();
    }
  });
});
