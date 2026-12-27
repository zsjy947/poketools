/**
 * 全局状态（zustand）：页面流、双队伍槽、对局会话桥、记录与设置。
 * 页面流（00 §4.6）：主页(赛制选择) → 队伍编辑(A/B 页签) → 预览上阵 → 对战 → 记录/设置。
 */
import { create } from "zustand";
import type { BattleSession, SessionSnapshot, SideSlot } from "../engine-adapter";
import type { PokemonSet } from "../engine-adapter";
import type { FormatMeta } from "../data/formats";
import { emptyTeam, exportShowdown, importShowdownDetailed } from "../team/showdown";
import { toast } from "../components/toast";
import { storage } from "./storage";
import type { StoredBattleRecord, StoredSettings } from "./storage";

export type Page = "home" | "team" | "preview" | "battle" | "records" | "replay" | "settings";

export interface TeamState {
  A: { name: string; sets: PokemonSet[] };
  B: { name: string; sets: PokemonSet[] };
}

interface AppState {
  page: Page;
  format: FormatMeta | null;
  teams: TeamState;
  session: BattleSession | null;
  snapshot: SessionSnapshot | null;
  /** 当前操作阵营（单人操控双方；另一侧呈锁定态，FR-07） */
  activeSide: SideSlot;
  /** 本局 AI 托管侧（用于在指令面板显示 AI 托管状态） */
  aiSide: { p1: boolean; p2: boolean };
  records: StoredBattleRecord[];
  /** 回放目标记录（回放页数据源；官方日志导入也组装成同构记录，choices 缺失走日志揭示模式） */
  replayRecord: StoredBattleRecord | null;
  settings: StoredSettings;
  /** 上阵预览选择（有序：单打第 1 只 = 首发、双打前 2 只 = 首发位；顺位末位存活者 = 幻觉伪装目标） */
  picks: { p1: number[]; p2: number[] };

  go: (page: Page) => void;
  /** 安卓返回键子页回退：非 home 子页按层级回退至上一级/主页并返回 true；home 返回 false */
  stepBack: () => boolean;
  setFormat: (f: FormatMeta) => void;
  setTeam: (key: "A" | "B", sets: PokemonSet[], name?: string) => void;
  importTeam: (key: "A" | "B", text: string) => boolean;
  teamText: (key: "A" | "B") => string;
  setActiveSide: (s: SideSlot) => void;
  attachSession: (s: BattleSession, aiSide?: { p1?: boolean; p2?: boolean }) => void;
  pushSnapshot: (snap: SessionSnapshot) => void;
  finishBattle: (record: StoredBattleRecord) => void;
  detachSession: () => void;
  loadRecords: () => void;
  removeRecord: (id: string) => void;
  openReplay: (record: StoredBattleRecord) => void;
  closeReplay: () => void;
  updateSettings: (patch: Partial<StoredSettings>) => void;
  togglePick: (side: "p1" | "p2", index: number, max: number) => void;
  /** 上阵顺位调整（index 为队伍槽位号；dir=-1 上移 / +1 下移） */
  movePick: (side: "p1" | "p2", index: number, dir: -1 | 1) => void;
  /** 批量设置某侧上阵顺位（如一键按序全选/清空） */
  setPicks: (side: "p1" | "p2", order: number[]) => void;
}

export const useApp = create<AppState>((set, get) => ({
  page: "home",
  format: null,
  teams: { A: { name: emptyTeam("A").name, sets: [] }, B: { name: emptyTeam("B").name, sets: [] } },
  session: null,
  snapshot: null,
  activeSide: "p1",
  aiSide: { p1: false, p2: false },
  records: [],
  replayRecord: null,
  settings: storage.loadSettings(),
  picks: { p1: [], p2: [] },

  go: (page) => set({ page }),
  stepBack: () => {
    const { page, closeReplay } = get();
    if (page === "home") return false;
    if (page === "replay") {
      closeReplay();
      return true;
    }
    if (page === "preview") {
      set({ page: "team" });
      return true;
    }
    set({ page: "home" });
    return true;
  },
  setFormat: (f) => set({ format: f, picks: { p1: [], p2: [] } }),
  setTeam: (key, sets, name) => {
    // 旧版本样例数据曾以大写种名作 species（"Garchomp"）——写入前统一归一为小写 id；
    // 昵称已随输入栏移除废弃，显示名恒为中文种名
    const norm = sets.map((s) => ({
      ...s,
      species: /^[a-z0-9-]+$/.test(s.species) ? s.species : s.species.toLowerCase(),
      name: "",
    }));
    const teams = { ...get().teams, [key]: { name: name ?? get().teams[key].name, sets: norm } };
    set({ teams });
    if (!storage.saveTeams(teams)) toast("存储失败（配额不足？）", "warning");
  },
  importTeam: (key, text) => {
    const r = importShowdownDetailed(text);
    if (!r || r.sets.length === 0) return false;
    const sets = r.sets;
    // 导入文本未标注等级时 PS 解析默认 100——低于 100 级的赛制（L50 系）归一为赛制默认等级；
    // 显式 L100 会被一并归一（PS 解析无法区分，50 级系赛制实际由引擎按 Flat Rules 强制 L50）
    const fmt = get().format;
    const leveled =
      fmt && fmt.level < 100
        ? sets.map((s) => (s.level === 100 ? { ...s, level: fmt.level } : s))
        : sets;
    get().setTeam(key, leveled);
    // 部分行未识别：保留合法成员入队，失败行显性提示（F-01）
    if (r.failedLines.length > 0)
      toast(`导入完成：${sets.length} 只成功，${r.failedLines.length} 行未识别已跳过`, "warning");
    return true;
  },
  teamText: (key) => exportShowdown(get().teams[key].sets),
  setActiveSide: (activeSide) => set({ activeSide }),
  attachSession: (session, aiSide) =>
    set({
      session,
      snapshot: null,
      aiSide: { p1: !!aiSide?.p1, p2: !!aiSide?.p2 },
      page: "battle",
    }),
  pushSnapshot: (snapshot) => set({ snapshot }),
  finishBattle: (record) => {
    const records = [record, ...get().records].slice(0, 100);
    storage.saveRecords(records);
    set({ records });
  },
  detachSession: () => {
    get().session?.destroy();
    set({ session: null, snapshot: null, aiSide: { p1: false, p2: false } });
  },
  loadRecords: () => set({ records: storage.loadRecords() }),
  removeRecord: (id) => set({ records: storage.deleteRecord(id) }),
  openReplay: (record) => set({ replayRecord: record, page: "replay" }),
  closeReplay: () => set({ replayRecord: null, page: "records" }),
  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    if (!storage.saveSettings(settings)) toast("存储失败（配额不足？）", "warning");
    set({ settings });
  },
  togglePick: (side, index, max) => {
    const picks = { ...get().picks };
    const cur = picks[side];
    // 有序：点击顺序即上阵顺位（不再按槽位号排序）
    const next = cur.includes(index)
      ? cur.filter((i) => i !== index)
      : cur.length >= max
        ? cur
        : [...cur, index];
    picks[side] = next;
    set({ picks });
  },
  movePick: (side, index, dir) => {
    const picks = { ...get().picks };
    const cur = [...picks[side]];
    const pos = cur.indexOf(index);
    const target = pos + dir;
    if (pos < 0 || target < 0 || target >= cur.length) return;
    [cur[pos], cur[target]] = [cur[target]!, cur[pos]!];
    picks[side] = cur;
    set({ picks });
  },
  setPicks: (side, order) => {
    const picks = { ...get().picks };
    picks[side] = order;
    set({ picks });
  },
}));

/** 启动时恢复持久化队伍。旧版本样例数据曾把 species 存成大写种名（如 "Garchomp"），
 *  导致选择框值对不上、列表显示英文名——装载时统一归一为小写 id 并清掉昵称（已移除） */
export function hydrateTeams(): void {
  const stored = storage.loadTeams<TeamState>();
  if (!stored?.A || !stored?.B) return;
  const fixSets = (slot: TeamState["A"]): TeamState["A"] => ({
    ...slot,
    sets: (slot.sets ?? []).map((s) => ({
      ...s,
      species: /^[a-z0-9-]+$/.test(s.species) ? s.species : s.species.toLowerCase(),
      name: "",
    })),
  });
  useApp.setState({ teams: { A: fixSets(stored.A), B: fixSets(stored.B) } });
}
