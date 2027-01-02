import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_WORKSPACE_PREFS,
  GAME_THEME_META,
  WORKSPACE_STORAGE_KEY,
  applyDocumentTheme,
  useWorkspace,
} from "../src/state/workspace";

// Node 环境 localStorage / document 轻量 mock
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

const dataset: Record<string, string> = {};
(
  globalThis as unknown as { document: { documentElement: { dataset: Record<string, string> } } }
).document = {
  documentElement: { dataset },
};

function mockMatchMedia(matchesDark: boolean): void {
  (globalThis as unknown as { window: { matchMedia: typeof matchMedia } }).window = {
    matchMedia: vi.fn().mockImplementation(() => ({
      matches: matchesDark,
      media: "(prefers-color-scheme: dark)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  };
}

beforeEach(() => {
  mem.clear();
  for (const key of Object.keys(dataset)) delete dataset[key];
  mockMatchMedia(false);
  useWorkspace.getState().resetWorkspacePrefs();
  useWorkspace.getState().setBattleActive(false);
  useWorkspace.getState().setPendingCalcDraft(null);
  useWorkspace.getState().setPendingBattleDraft(null);
  mem.clear();
});

describe("workspace store 持久化与默认配置", () => {
  it("修改偏好后写入 pkt.workspace.v1，且 reloadWorkspaceFromStorage 能完整恢复", () => {
    const st = useWorkspace.getState();
    st.setThemeMode("dark");
    st.setFollowGameTheme(false);
    st.setSidebarCollapsed(true);
    st.setAutoCollapseInBattle(false);
    st.setCardDensity("compact");
    st.setArenaSkin("lumiose");

    const raw = mem.get(WORKSPACE_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const persisted = JSON.parse(raw!) as Record<string, unknown>;
    expect(persisted.themeMode).toBe("dark");
    expect(persisted.followGameTheme).toBe(false);
    expect(persisted.sidebarCollapsed).toBe(true);
    expect(persisted.autoCollapseInBattle).toBe(false);
    expect(persisted.cardDensity).toBe("compact");
    expect(persisted.arenaSkin).toBe("lumiose");
    // 运行态字段不应落盘
    expect("battleActive" in persisted).toBe(false);
    expect("pendingCalcDraft" in persisted).toBe(false);
    expect("pendingBattleDraft" in persisted).toBe(false);

    // 破坏内存态后从 storage 重载
    useWorkspace.setState({
      themeMode: "light",
      followGameTheme: true,
      sidebarCollapsed: false,
      cardDensity: "standard",
      arenaSkin: "grass",
    });
    useWorkspace.getState().reloadWorkspaceFromStorage();
    const after = useWorkspace.getState();
    expect(after.themeMode).toBe("dark");
    expect(after.followGameTheme).toBe(false);
    expect(after.sidebarCollapsed).toBe(true);
    expect(after.autoCollapseInBattle).toBe(false);
    expect(after.cardDensity).toBe("compact");
    expect(after.arenaSkin).toBe("lumiose");
  });

  it("损坏或非法枚举值时回退到 DEFAULT_WORKSPACE_PREFS", () => {
    mem.set(
      WORKSPACE_STORAGE_KEY,
      JSON.stringify({
        themeMode: "neon",
        cardDensity: "huge",
        arenaSkin: "volcano",
        followGameTheme: "yes",
        recentPokemon: [{ speciesId: "bad" }],
      }),
    );
    useWorkspace.getState().reloadWorkspaceFromStorage();
    const st = useWorkspace.getState();
    expect(st.themeMode).toBe(DEFAULT_WORKSPACE_PREFS.themeMode);
    expect(st.cardDensity).toBe(DEFAULT_WORKSPACE_PREFS.cardDensity);
    expect(st.arenaSkin).toBe(DEFAULT_WORKSPACE_PREFS.arenaSkin);
    expect(st.followGameTheme).toBe(DEFAULT_WORKSPACE_PREFS.followGameTheme);
    expect(st.recentPokemon).toEqual([]);
  });
});

describe("recentPokemon 去重与 8 条上限", () => {
  it("按 speciesId 去重并置顶最新记录，超过 8 条时淘汰最旧", () => {
    const st = useWorkspace.getState();
    for (let i = 1; i <= 10; i++) {
      st.pushRecentPokemon({
        speciesId: i,
        nameZh: `宝可梦${i}`,
        formId: i,
        gameId: "scarlet-violet",
        visitedAt: 1000 + i,
      });
    }
    let list = useWorkspace.getState().recentPokemon;
    expect(list).toHaveLength(8);
    expect(list.map((x) => x.speciesId)).toEqual([10, 9, 8, 7, 6, 5, 4, 3]);

    // 重复访问 #5：应移到队首且总数仍为 8
    st.pushRecentPokemon({
      speciesId: 5,
      nameZh: "宝可梦5-更新",
      formId: 50,
      national: true,
      visitedAt: 2000,
    });
    list = useWorkspace.getState().recentPokemon;
    expect(list).toHaveLength(8);
    expect(list[0]).toMatchObject({
      speciesId: 5,
      nameZh: "宝可梦5-更新",
      formId: 50,
      national: true,
      visitedAt: 2000,
    });
    expect(list.filter((x) => x.speciesId === 5)).toHaveLength(1);

    st.clearRecentPokemon();
    expect(useWorkspace.getState().recentPokemon).toEqual([]);
  });
});

describe("toggleLightDark 与 applyDocumentTheme", () => {
  it("toggleLightDark 基于当前解析主题在 light / dark 间切换并持久化", () => {
    mockMatchMedia(true); // system 解析为 dark
    useWorkspace.getState().setThemeMode("system");
    expect(useWorkspace.getState().toggleLightDark()).toBe("light");
    expect(useWorkspace.getState().themeMode).toBe("light");
    expect(useWorkspace.getState().toggleLightDark()).toBe("dark");
    expect(useWorkspace.getState().themeMode).toBe("dark");
    const persisted = JSON.parse(mem.get(WORKSPACE_STORAGE_KEY)!) as { themeMode: string };
    expect(persisted.themeMode).toBe("dark");
  });

  it("applyDocumentTheme 正确写入 data-mode 与 data-game（含 followGameTheme 开关）", () => {
    mockMatchMedia(true);
    expect(Object.keys(GAME_THEME_META)).toHaveLength(6);

    const resolved1 = applyDocumentTheme("system", "scarlet-violet", true);
    expect(resolved1).toBe("dark");
    expect(dataset.mode).toBe("dark");
    expect(dataset.game).toBe("scarlet-violet");

    // 关闭跟随游戏主题：强制回退 default
    const resolved2 = applyDocumentTheme("light", "legends-za", false);
    expect(resolved2).toBe("light");
    expect(dataset.mode).toBe("light");
    expect(dataset.game).toBe("default");

    // 未知 gameId 或原型键：回退 default
    applyDocumentTheme("dark", "unknown-game", true);
    expect(dataset.game).toBe("default");
    applyDocumentTheme("dark", "toString", true);
    expect(dataset.game).toBe("default");
  });
});

describe("resetWorkspacePrefs", () => {
  it("重置所有持久化偏好并写入 storage", () => {
    const st = useWorkspace.getState();
    st.setThemeMode("dark");
    st.setFollowGameTheme(false);
    st.setSidebarCollapsed(true);
    st.setAutoCollapseInBattle(false);
    st.setCardDensity("compact");
    st.setArenaSkin("paldea");
    st.pushRecentPokemon({ speciesId: 25, nameZh: "皮卡丘", formId: 25, visitedAt: 1234 });

    st.resetWorkspacePrefs();
    const after = useWorkspace.getState();
    expect(after.themeMode).toBe("system");
    expect(after.followGameTheme).toBe(true);
    expect(after.sidebarCollapsed).toBe(false);
    expect(after.autoCollapseInBattle).toBe(true);
    expect(after.cardDensity).toBe("standard");
    expect(after.arenaSkin).toBe("grass");
    expect(after.recentPokemon).toEqual([]);

    const persisted = JSON.parse(mem.get(WORKSPACE_STORAGE_KEY)!) as typeof DEFAULT_WORKSPACE_PREFS;
    expect(persisted).toEqual(DEFAULT_WORKSPACE_PREFS);
  });
});
