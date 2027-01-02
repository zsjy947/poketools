/* 全局工作区偏好与跨页运行时草稿态（zustand + localStorage 持久化）。
 * 键名：pkt.workspace.v1（仅持久化 WorkspacePrefs，运行态 draft/battleActive/tick 不落盘）。
 * 主题应用通过 document.documentElement.dataset.{mode,game} 驱动双层静态 CSS token。 */
import { create } from "zustand";
import { readStorageJson, writeStorageJson } from "../lib/storage";

export const WORKSPACE_STORAGE_KEY = "pkt.workspace.v1";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedThemeMode = "light" | "dark";
export type CardDensity = "standard" | "compact";
export type ArenaSkin = "grass" | "stadium" | "paldea" | "lumiose";

export interface RecentPokemonItem {
  speciesId: number;
  nameZh: string;
  formId: number;
  gameId?: string | undefined;
  national?: boolean | undefined;
  visitedAt: number;
}

export interface PendingCalcDraft {
  side: "atk" | "dfd";
  speciesId: number;
  formId?: number | undefined;
  level?: number | undefined;
  nature?: string | undefined;
  evs?: Record<string, number> | undefined;
  ivs?: Record<string, number> | undefined;
  ability?: string | undefined;
  item?: string | undefined;
  teraType?: string | undefined;
  moves?: string[] | undefined;
  moveIds?: number[] | undefined;
  createdAt: number;
}

export interface PendingCalcPair {
  atk: PendingCalcDraft;
  dfd: PendingCalcDraft;
  createdAt: number;
}

export interface PendingBattleDraft {
  team: "A" | "B";
  speciesId: number;
  formSuffix?: string | undefined;
  formIdentifier?: string | undefined;
  speciesIdentifier?: string | undefined;
  nameZh?: string | undefined;
  level?: number | undefined;
  nature?: string | undefined;
  evs?: Record<string, number> | undefined;
  ivs?: Record<string, number> | undefined;
  createdAt: number;
}

export interface PendingBattleNav {
  page: "battle" | "replay" | "team";
  recordId?: string | undefined;
  createdAt: number;
}

export interface WorkspacePrefs {
  themeMode: ThemeMode;
  followGameTheme: boolean;
  sidebarCollapsed: boolean;
  autoCollapseInBattle: boolean;
  cardDensity: CardDensity;
  arenaSkin: ArenaSkin;
  recentPokemon: RecentPokemonItem[];
}

export const DEFAULT_WORKSPACE_PREFS: WorkspacePrefs = {
  themeMode: "system",
  followGameTheme: true,
  sidebarCollapsed: false,
  autoCollapseInBattle: true,
  cardDensity: "standard",
  arenaSkin: "grass",
  recentPokemon: [],
};

export const GAME_THEME_META: Record<string, { name: string; primary: string; secondary: string }> =
  {
    default: { name: "默认蓝红", primary: "#2f6fd8", secondary: "#e04848" },
    "sword-shield": { name: "剑 / 盾", primary: "#00a0e9", secondary: "#e5005a" },
    "brilliant-diamond-shining-pearl": {
      name: "晶灿钻石 / 明亮珍珠",
      primary: "#3b82f6",
      secondary: "#ec4899",
    },
    "legends-arceus": { name: "传说 阿尔宙斯", primary: "#c79a4b", secondary: "#3b5580" },
    "scarlet-violet": { name: "朱 / 紫", primary: "#ea580c", secondary: "#7c3aed" },
    "legends-za": { name: "传说 Z-A", primary: "#10b981", secondary: "#06b6d4" },
  };

const MAX_RECENT_POKEMON = 8;

function isThemeMode(v: unknown): v is ThemeMode {
  return v === "light" || v === "dark" || v === "system";
}

function isCardDensity(v: unknown): v is CardDensity {
  return v === "standard" || v === "compact";
}

function isArenaSkin(v: unknown): v is ArenaSkin {
  return v === "grass" || v === "stadium" || v === "paldea" || v === "lumiose";
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function sanitizeRecentPokemon(raw: unknown): RecentPokemonItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: RecentPokemonItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<RecentPokemonItem>;
    if (
      typeof rec.speciesId !== "number" ||
      !Number.isFinite(rec.speciesId) ||
      typeof rec.nameZh !== "string" ||
      !rec.nameZh.trim() ||
      typeof rec.formId !== "number" ||
      !Number.isFinite(rec.formId) ||
      typeof rec.visitedAt !== "number" ||
      !Number.isFinite(rec.visitedAt)
    ) {
      continue;
    }
    if (seen.has(rec.speciesId)) continue;
    seen.add(rec.speciesId);
    out.push({
      speciesId: rec.speciesId,
      nameZh: rec.nameZh,
      formId: rec.formId,
      gameId: typeof rec.gameId === "string" ? rec.gameId : undefined,
      national: typeof rec.national === "boolean" ? rec.national : undefined,
      visitedAt: rec.visitedAt,
    });
    if (out.length >= MAX_RECENT_POKEMON) break;
  }
  return out;
}

function cloneDefaultPrefs(): WorkspacePrefs {
  return {
    themeMode: DEFAULT_WORKSPACE_PREFS.themeMode,
    followGameTheme: DEFAULT_WORKSPACE_PREFS.followGameTheme,
    sidebarCollapsed: DEFAULT_WORKSPACE_PREFS.sidebarCollapsed,
    autoCollapseInBattle: DEFAULT_WORKSPACE_PREFS.autoCollapseInBattle,
    cardDensity: DEFAULT_WORKSPACE_PREFS.cardDensity,
    arenaSkin: DEFAULT_WORKSPACE_PREFS.arenaSkin,
    recentPokemon: [],
  };
}

function loadWorkspacePrefs(): WorkspacePrefs {
  const raw = readStorageJson<unknown>(WORKSPACE_STORAGE_KEY, null);
  if (!raw || typeof raw !== "object") return cloneDefaultPrefs();
  const obj = raw as Partial<WorkspacePrefs>;
  return {
    themeMode: isThemeMode(obj.themeMode) ? obj.themeMode : DEFAULT_WORKSPACE_PREFS.themeMode,
    followGameTheme:
      typeof obj.followGameTheme === "boolean"
        ? obj.followGameTheme
        : DEFAULT_WORKSPACE_PREFS.followGameTheme,
    sidebarCollapsed:
      typeof obj.sidebarCollapsed === "boolean"
        ? obj.sidebarCollapsed
        : DEFAULT_WORKSPACE_PREFS.sidebarCollapsed,
    autoCollapseInBattle:
      typeof obj.autoCollapseInBattle === "boolean"
        ? obj.autoCollapseInBattle
        : DEFAULT_WORKSPACE_PREFS.autoCollapseInBattle,
    cardDensity: isCardDensity(obj.cardDensity)
      ? obj.cardDensity
      : DEFAULT_WORKSPACE_PREFS.cardDensity,
    arenaSkin: isArenaSkin(obj.arenaSkin) ? obj.arenaSkin : DEFAULT_WORKSPACE_PREFS.arenaSkin,
    recentPokemon: sanitizeRecentPokemon(obj.recentPokemon),
  };
}

function pickPrefs(s: WorkspacePrefs): WorkspacePrefs {
  return {
    themeMode: s.themeMode,
    followGameTheme: s.followGameTheme,
    sidebarCollapsed: s.sidebarCollapsed,
    autoCollapseInBattle: s.autoCollapseInBattle,
    cardDensity: s.cardDensity,
    arenaSkin: s.arenaSkin,
    recentPokemon: s.recentPokemon,
  };
}

function persistPrefs(prefs: WorkspacePrefs): void {
  writeStorageJson(WORKSPACE_STORAGE_KEY, prefs);
}

/** 将 ThemeMode 解析为最终亮/暗模式；system 在无 matchMedia 环境默认回退 light。 */
export function resolveThemeMode(mode: ThemeMode): ResolvedThemeMode {
  if (mode === "light" || mode === "dark") return mode;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

/** 将主题模式与当前游戏强调色写入 <html> 的 data-mode / data-game 属性。 */
export function applyDocumentTheme(
  mode: ThemeMode,
  gameId: string | null | undefined,
  followGameTheme: boolean,
): ResolvedThemeMode {
  const resolved = resolveThemeMode(mode);
  const activeGame =
    followGameTheme && gameId && hasOwn(GAME_THEME_META, gameId) ? gameId : "default";
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.mode = resolved;
    document.documentElement.dataset.game = activeGame;
  }
  return resolved;
}

export interface WorkspaceState extends WorkspacePrefs {
  battleActive: boolean;
  pendingCalcDraft: PendingCalcDraft | null;
  pendingCalcPair: PendingCalcPair | null;
  pendingBattleDraft: PendingBattleDraft | null;
  pendingBattleNav: PendingBattleNav | null;
  dataVersionTick: number;

  setThemeMode: (mode: ThemeMode) => void;
  toggleLightDark: () => ResolvedThemeMode;
  setFollowGameTheme: (follow: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setAutoCollapseInBattle: (auto: boolean) => void;
  setCardDensity: (density: CardDensity) => void;
  setArenaSkin: (skin: ArenaSkin) => void;
  pushRecentPokemon: (
    item: Omit<RecentPokemonItem, "visitedAt"> & { visitedAt?: number | undefined },
  ) => void;
  clearRecentPokemon: () => void;
  setPendingCalcDraft: (draft: PendingCalcDraft | null) => void;
  setPendingCalcPair: (pair: PendingCalcPair | null) => void;
  setPendingBattleDraft: (draft: PendingBattleDraft | null) => void;
  setPendingBattleNav: (nav: PendingBattleNav | null) => void;
  setBattleActive: (active: boolean) => void;
  bumpDataVersion: () => void;
  reloadWorkspaceFromStorage: () => void;
  resetWorkspacePrefs: () => void;
}

export const useWorkspace = create<WorkspaceState>((set, get) => {
  const updatePrefs = (patch: Partial<WorkspacePrefs>): void => {
    const next = { ...pickPrefs(get()), ...patch };
    persistPrefs(next);
    set(patch);
  };

  return {
    ...loadWorkspacePrefs(),
    battleActive: false,
    pendingCalcDraft: null,
    pendingCalcPair: null,
    pendingBattleDraft: null,
    pendingBattleNav: null,
    dataVersionTick: 0,

    setThemeMode: (mode) => updatePrefs({ themeMode: mode }),

    toggleLightDark: () => {
      const current = resolveThemeMode(get().themeMode);
      const next: ResolvedThemeMode = current === "dark" ? "light" : "dark";
      updatePrefs({ themeMode: next });
      return next;
    },

    setFollowGameTheme: (follow) => updatePrefs({ followGameTheme: follow }),

    setSidebarCollapsed: (collapsed) => updatePrefs({ sidebarCollapsed: collapsed }),

    toggleSidebar: () => updatePrefs({ sidebarCollapsed: !get().sidebarCollapsed }),

    setAutoCollapseInBattle: (auto) => updatePrefs({ autoCollapseInBattle: auto }),

    setCardDensity: (density) => updatePrefs({ cardDensity: density }),

    setArenaSkin: (skin) => updatePrefs({ arenaSkin: skin }),

    pushRecentPokemon: (item) => {
      const entry: RecentPokemonItem = {
        speciesId: item.speciesId,
        nameZh: item.nameZh,
        formId: item.formId,
        gameId: item.gameId,
        national: item.national,
        visitedAt: item.visitedAt ?? Date.now(),
      };
      const filtered = get().recentPokemon.filter((r) => r.speciesId !== entry.speciesId);
      const recentPokemon = [entry, ...filtered].slice(0, MAX_RECENT_POKEMON);
      updatePrefs({ recentPokemon });
    },

    clearRecentPokemon: () => updatePrefs({ recentPokemon: [] }),

    setPendingCalcDraft: (draft) => set({ pendingCalcDraft: draft }),

    setPendingCalcPair: (pair) => set({ pendingCalcPair: pair }),

    setPendingBattleDraft: (draft) => set({ pendingBattleDraft: draft }),

    setPendingBattleNav: (nav) => set({ pendingBattleNav: nav }),

    setBattleActive: (active) => set({ battleActive: active }),

    bumpDataVersion: () => set((s) => ({ dataVersionTick: s.dataVersionTick + 1 })),

    reloadWorkspaceFromStorage: () => set(loadWorkspacePrefs()),

    resetWorkspacePrefs: () => {
      const fresh = cloneDefaultPrefs();
      persistPrefs(fresh);
      set(fresh);
    },
  };
});
