/**
 * 全量数据备份、导入合并、差异预览与分模块重置（离线纯本地）。
 *
 * 注意：严格禁止引入 battle/store、battle/anim、team/showdown 或 engine-adapter，
 * 避免把 ~8.5MB ps-engine.js 拉入主 chunk。
 */
import {
  BATTLE_SETTINGS_EVENT,
  notifyDataChanged,
  type StoredBattleRecord,
  type StoredSettings,
  type StoredTeamEntry,
} from "../battle/storage";
import { getStorage, readStorageJson, writeStorageJson } from "../lib/storage";
import { WORKSPACE_STORAGE_KEY, useWorkspace, type WorkspacePrefs } from "./workspace";

export const BACKUP_FORMAT = "poketools-backup" as const;
export const BACKUP_VERSION = 2 as const;
export const DEFAULT_APP_VERSION = "1.0.4";

const KEY_CAUGHT = "pkt.caught_state.v1";
const KEY_RECIPES = "pkt.custom_recipes.v1";
const KEY_BATTLE_TEAMS = "psb.teams.v1";
const KEY_BATTLE_LIBRARY = "psb.teamLibrary.v1";
const KEY_BATTLE_RECORDS = "psb.records.v1";
const KEY_BATTLE_SETTINGS = "psb.settings.v1";
const KEY_BATTLE_RECORDS_PRUNED = "psb.recordsPruned.v1";

const NATIONAL_DEX = "national";
const MAX_TEAM_LIBRARY = 30;
const MAX_BATTLE_RECORDS = 100;

export type CaughtStateMap = Record<string, Record<string, number>>;

export interface CustomRecipeRow {
  id?: number | undefined;
  profile_id?: number | undefined;
  game?: string | undefined;
  name?: string | undefined;
  effects?: unknown;
  ingredients?: unknown;
  seasonings?: unknown;
  created_at?: string | undefined;
  [k: string]: unknown;
}

interface BattleTeamSlot {
  name?: unknown;
  sets?: unknown;
  [k: string]: unknown;
}

export type BattleTeamsMap = Record<string, BattleTeamSlot | unknown>;

export interface FullBackupPayload {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exported_at: string;
  app_version: string;
  caught_state: CaughtStateMap;
  custom_recipes: CustomRecipeRow[];
  battle_teams: BattleTeamsMap | null;
  battle_team_library: StoredTeamEntry[];
  battle_records: StoredBattleRecord[];
  battle_settings: StoredSettings | null;
  workspace_prefs: Partial<WorkspacePrefs> | null;
}

export interface LegacyUserstatePayload {
  _comment?: string | undefined;
  caught_state?: CaughtStateMap | undefined;
  custom_recipes?: CustomRecipeRow[] | undefined;
  battle_teams?: BattleTeamsMap | null | undefined;
  battle_team_library?: StoredTeamEntry[] | undefined;
  battle_records?: StoredBattleRecord[] | undefined;
  battle_settings?: Partial<StoredSettings> | null | undefined;
  workspace_prefs?: Partial<WorkspacePrefs> | null | undefined;
}

export type BackupPayload = FullBackupPayload | LegacyUserstatePayload;

export type BackupSection =
  | "caught_state"
  | "custom_recipes"
  | "battle_teams"
  | "battle_team_library"
  | "battle_records"
  | "battle_settings"
  | "workspace_prefs";

export interface ParsedBackup {
  kind: "v2" | "legacy";
  payload: BackupPayload;
  presentSections: BackupSection[];
  exportedAt?: string | undefined;
  appVersion?: string | undefined;
  comment?: string | undefined;
}

export interface ModuleDataStats {
  caughtCount: number;
  dexCount: number;
  recipesCount: number;
  teamLibraryCount: number;
  battleRecordsCount: number;
  hasBattleTeams: boolean;
  hasBattleSettings: boolean;
  hasWorkspacePrefs: boolean;
}

export interface LocalDataStats extends ModuleDataStats {
  battleTeamSlotsCount: number;
}

export interface BackupDiffPreview {
  kind: "v2" | "legacy";
  presentSections: BackupSection[];
  current: ModuleDataStats;
  incoming: ModuleDataStats;
  merged: ModuleDataStats;
}

export type ResetModuleKey =
  "caught" | "recipes" | "battle_teams" | "battle_records" | "workspace" | "all";

export interface ApplyBackupResult {
  ok: boolean;
  errors: string[];
  stats: LocalDataStats;
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function removeStorageKey(key: string): boolean {
  const s = getStorage();
  if (!s) return false;
  try {
    s.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function notifyAllStores(battleSettingsTouched = false): void {
  notifyDataChanged();
  if (
    battleSettingsTouched &&
    typeof window !== "undefined" &&
    typeof window.dispatchEvent === "function"
  ) {
    window.dispatchEvent(new CustomEvent(BATTLE_SETTINGS_EVENT));
  }
  useWorkspace.getState().reloadWorkspaceFromStorage();
  useWorkspace.getState().bumpDataVersion();
}

function isCaughtFlag(val: unknown): boolean {
  return val === 1 || val === true;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatBackupFilename(date = new Date()): string {
  return `poketools-backup-${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}.json`;
}

/** 归一化并同步 national 全国图鉴并集：任一地区图鉴为 1 则 national 置为 1。 */
export function syncNationalCaught(caughtState: CaughtStateMap): CaughtStateMap {
  const out: CaughtStateMap = {};
  const national: Record<string, number> = {};

  for (const [dexId, bySp] of Object.entries(caughtState)) {
    if (!isPlainObject(bySp)) continue;
    if (dexId === NATIONAL_DEX) {
      for (const [sid, val] of Object.entries(bySp)) {
        if (isCaughtFlag(val)) {
          national[sid] = 1;
        }
      }
      continue;
    }
    const cleanDex: Record<string, number> = {};
    for (const [sid, val] of Object.entries(bySp)) {
      if (isCaughtFlag(val)) {
        cleanDex[sid] = 1;
        national[sid] = 1;
      } else if (val === 0 || (val as unknown) === false) {
        cleanDex[sid] = 0;
      }
    }
    out[dexId] = cleanDex;
  }

  if (Object.keys(national).length > 0) {
    out[NATIONAL_DEX] = national;
  }
  return out;
}

function mergeCaughtStates(local: CaughtStateMap, incoming: CaughtStateMap): CaughtStateMap {
  const merged: CaughtStateMap = {};
  const apply = (src: CaughtStateMap): void => {
    for (const [dexId, bySp] of Object.entries(src)) {
      if (!isPlainObject(bySp)) continue;
      let target = merged[dexId];
      if (!target) {
        target = {};
        merged[dexId] = target;
      }
      for (const [sid, val] of Object.entries(bySp)) {
        const num = isCaughtFlag(val) ? 1 : 0;
        if (target[sid] === 1 || num === 1) {
          target[sid] = 1;
        } else {
          target[sid] = 0;
        }
      }
    }
  };
  apply(local);
  apply(incoming);
  return syncNationalCaught(merged);
}

function countCaughtStats(caughtState: CaughtStateMap): { caughtCount: number; dexCount: number } {
  const synced = syncNationalCaught(caughtState);
  const national = synced[NATIONAL_DEX] ?? {};
  let caughtCount = 0;
  for (const v of Object.values(national)) {
    if (v === 1) caughtCount += 1;
  }
  let dexCount = 0;
  for (const [dexId, bySp] of Object.entries(synced)) {
    if (dexId === NATIONAL_DEX) continue;
    if (Object.values(bySp).some((v) => v === 1)) dexCount += 1;
  }
  return { caughtCount, dexCount };
}

function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const obj = v as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}

function recipeDedupKey(r: CustomRecipeRow): string {
  const game = String(r.game ?? "").trim();
  const name = String(r.name ?? "").trim();
  return [
    game,
    name,
    stableStringify(r.effects ?? []),
    stableStringify(r.ingredients ?? []),
    stableStringify(r.seasonings ?? []),
  ].join("|");
}

function mergeRecipes(local: CustomRecipeRow[], incoming: CustomRecipeRow[]): CustomRecipeRow[] {
  const seen = new Set<string>();
  const combined: CustomRecipeRow[] = [];
  for (const item of [...local, ...incoming]) {
    if (!isPlainObject(item)) continue;
    const key = recipeDedupKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push({ ...item });
  }
  return combined.map((row, i) => ({ ...row, id: i + 1 }));
}

function mergeTeamLibrary(
  local: StoredTeamEntry[],
  incoming: StoredTeamEntry[],
): StoredTeamEntry[] {
  const byId = new Map<string, StoredTeamEntry>();
  for (const entry of [...local, ...incoming]) {
    if (!isPlainObject(entry) || typeof entry.id !== "string" || !entry.id) continue;
    const cur = byId.get(entry.id);
    const savedAt =
      typeof entry.savedAt === "number" && Number.isFinite(entry.savedAt) ? entry.savedAt : 0;
    const normalized: StoredTeamEntry = {
      id: entry.id,
      name: typeof entry.name === "string" ? entry.name : "未命名队伍",
      savedAt,
      sets: Array.isArray(entry.sets) ? entry.sets : [],
    };
    if (!cur || normalized.savedAt >= cur.savedAt) {
      byId.set(entry.id, normalized);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_TEAM_LIBRARY);
}

function mergeBattleRecords(
  local: StoredBattleRecord[],
  incoming: StoredBattleRecord[],
): StoredBattleRecord[] {
  const byId = new Map<string, StoredBattleRecord>();
  for (const rec of [...local, ...incoming]) {
    if (!isPlainObject(rec) || typeof rec.id !== "string" || !rec.id) continue;
    const cur = byId.get(rec.id);
    const playedAt =
      typeof rec.playedAt === "number" && Number.isFinite(rec.playedAt) ? rec.playedAt : 0;
    if (!cur || playedAt >= (cur.playedAt ?? 0)) {
      byId.set(rec.id, rec);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.playedAt ?? 0) - (a.playedAt ?? 0))
    .slice(0, MAX_BATTLE_RECORDS);
}

function getSlotSetsCount(teams: unknown, slot: "A" | "B"): number {
  if (!isPlainObject(teams)) return 0;
  const s = teams[slot];
  if (!isPlainObject(s)) return 0;
  return Array.isArray(s.sets) ? s.sets.length : 0;
}

function hasAnyBattleTeams(teams: unknown): boolean {
  return getSlotSetsCount(teams, "A") > 0 || getSlotSetsCount(teams, "B") > 0;
}

function mergeBattleTeams(
  local: BattleTeamsMap | null,
  incoming: BattleTeamsMap | null,
): BattleTeamsMap | null {
  if (!incoming || !isPlainObject(incoming)) return local;
  if (!local || !isPlainObject(local)) return { ...incoming };
  const next: BattleTeamsMap = { ...local };
  for (const slot of ["A", "B"] as const) {
    const localCount = getSlotSetsCount(local, slot);
    const incomingCount = getSlotSetsCount(incoming, slot);
    if (localCount === 0 && incomingCount > 0) {
      next[slot] = incoming[slot];
    }
  }
  return next;
}

function readLocalState(): {
  caught: CaughtStateMap;
  recipes: CustomRecipeRow[];
  teams: BattleTeamsMap | null;
  library: StoredTeamEntry[];
  records: StoredBattleRecord[];
  battleSettings: StoredSettings | null;
  workspacePrefs: Partial<WorkspacePrefs> | null;
} {
  const caughtRaw = readStorageJson<unknown>(KEY_CAUGHT, {});
  const recipesRaw = readStorageJson<unknown>(KEY_RECIPES, []);
  const teamsRaw = readStorageJson<unknown>(KEY_BATTLE_TEAMS, null);
  const libRaw = readStorageJson<unknown>(KEY_BATTLE_LIBRARY, []);
  const recRaw = readStorageJson<unknown>(KEY_BATTLE_RECORDS, []);
  const settingsRaw = readStorageJson<unknown>(KEY_BATTLE_SETTINGS, null);
  const wsRaw = readStorageJson<unknown>(WORKSPACE_STORAGE_KEY, null);
  return {
    caught: isPlainObject(caughtRaw) ? (caughtRaw as CaughtStateMap) : {},
    recipes: Array.isArray(recipesRaw) ? (recipesRaw as CustomRecipeRow[]) : [],
    teams: isPlainObject(teamsRaw) ? (teamsRaw as BattleTeamsMap) : null,
    library: Array.isArray(libRaw) ? (libRaw as StoredTeamEntry[]) : [],
    records: Array.isArray(recRaw) ? (recRaw as StoredBattleRecord[]) : [],
    battleSettings: isPlainObject(settingsRaw) ? (settingsRaw as unknown as StoredSettings) : null,
    workspacePrefs: isPlainObject(wsRaw) ? (wsRaw as Partial<WorkspacePrefs>) : null,
  };
}

export function getLocalDataStats(): LocalDataStats {
  const local = readLocalState();
  const { caughtCount, dexCount } = countCaughtStats(local.caught);
  const slotA = getSlotSetsCount(local.teams, "A");
  const slotB = getSlotSetsCount(local.teams, "B");
  return {
    caughtCount,
    dexCount,
    recipesCount: local.recipes.length,
    teamLibraryCount: local.library.length,
    battleRecordsCount: local.records.length,
    battleTeamSlotsCount: (slotA > 0 ? 1 : 0) + (slotB > 0 ? 1 : 0),
    hasBattleTeams: slotA > 0 || slotB > 0,
    hasBattleSettings: local.battleSettings !== null,
    hasWorkspacePrefs: local.workspacePrefs !== null,
  };
}

/** 导出全量 JSON 备份对象（v2）。 */
export function exportFullBackup(appVersion = DEFAULT_APP_VERSION): FullBackupPayload {
  const local = readLocalState();
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: new Date().toISOString(),
    app_version: appVersion,
    caught_state: syncNationalCaught(local.caught),
    custom_recipes: local.recipes,
    battle_teams: local.teams,
    battle_team_library: local.library,
    battle_records: local.records,
    battle_settings: local.battleSettings,
    workspace_prefs: local.workspacePrefs,
  };
}

function detectPresentSections(payload: BackupPayload): BackupSection[] {
  const sections: BackupSection[] = [];
  const obj = payload as Record<string, unknown>;
  const keys: BackupSection[] = [
    "caught_state",
    "custom_recipes",
    "battle_teams",
    "battle_team_library",
    "battle_records",
    "battle_settings",
    "workspace_prefs",
  ];
  for (const k of keys) {
    if (hasOwn(obj, k) && obj[k] !== undefined) {
      sections.push(k);
    }
  }
  return sections;
}

/** 解析并校验备份 JSON 文本（支持 v2 全量备份与老版 export_userstate.py 导出）。 */
export function parseBackupJson(rawText: string): ParsedBackup {
  if (typeof rawText !== "string" || !rawText.trim()) {
    throw new Error("备份内容为空，请选择有效的 JSON 文件或粘贴备份文本。");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("JSON 格式无效，请检查文件内容是否完整且未被截断。");
  }
  if (!isPlainObject(parsed)) {
    throw new Error("备份结构无效：根节点必须是 JSON 对象。");
  }

  const isV2 = parsed.format === BACKUP_FORMAT;
  if (isV2) {
    const ver = parsed.version;
    if (ver !== BACKUP_VERSION) {
      throw new Error(`不支持的备份版本：${String(ver ?? "未知")}（当前仅支持 v2）。`);
    }
    if (
      hasOwn(parsed, "caught_state") &&
      parsed.caught_state !== undefined &&
      !isPlainObject(parsed.caught_state)
    ) {
      throw new Error("备份字段 caught_state 格式无效，应为对象映射。");
    }
    if (
      hasOwn(parsed, "custom_recipes") &&
      parsed.custom_recipes !== undefined &&
      !Array.isArray(parsed.custom_recipes)
    ) {
      throw new Error("备份字段 custom_recipes 格式无效，应为数组。");
    }
    if (
      hasOwn(parsed, "battle_team_library") &&
      parsed.battle_team_library !== undefined &&
      !Array.isArray(parsed.battle_team_library)
    ) {
      throw new Error("备份字段 battle_team_library 格式无效，应为数组。");
    }
    if (
      hasOwn(parsed, "battle_records") &&
      parsed.battle_records !== undefined &&
      !Array.isArray(parsed.battle_records)
    ) {
      throw new Error("备份字段 battle_records 格式无效，应为数组。");
    }
    if (
      hasOwn(parsed, "battle_teams") &&
      parsed.battle_teams !== null &&
      parsed.battle_teams !== undefined &&
      !isPlainObject(parsed.battle_teams)
    ) {
      throw new Error("备份字段 battle_teams 格式无效，应为对象或 null。");
    }
    if (
      hasOwn(parsed, "battle_settings") &&
      parsed.battle_settings !== null &&
      parsed.battle_settings !== undefined &&
      !isPlainObject(parsed.battle_settings)
    ) {
      throw new Error("备份字段 battle_settings 格式无效，应为对象或 null。");
    }
    if (
      hasOwn(parsed, "workspace_prefs") &&
      parsed.workspace_prefs !== null &&
      parsed.workspace_prefs !== undefined &&
      !isPlainObject(parsed.workspace_prefs)
    ) {
      throw new Error("备份字段 workspace_prefs 格式无效，应为对象或 null。");
    }

    const payload = parsed as unknown as FullBackupPayload;
    return {
      kind: "v2",
      payload,
      presentSections: detectPresentSections(payload),
      exportedAt: typeof parsed.exported_at === "string" ? parsed.exported_at : undefined,
      appVersion: typeof parsed.app_version === "string" ? parsed.app_version : undefined,
    };
  }

  // 老版桌面 userstate.db 导出（scripts/export_userstate.py）
  const hasCaught = hasOwn(parsed, "caught_state");
  const hasRecipes = hasOwn(parsed, "custom_recipes");
  if (!hasCaught && !hasRecipes) {
    throw new Error(
      "无法识别的备份文件：需要 poketools-backup v2 格式，或老版 userstate.db 导出（含 caught_state / custom_recipes）。",
    );
  }
  if (hasCaught && parsed.caught_state !== undefined && !isPlainObject(parsed.caught_state)) {
    throw new Error("老版备份字段 caught_state 格式无效，应为对象映射。");
  }
  if (hasRecipes && parsed.custom_recipes !== undefined && !Array.isArray(parsed.custom_recipes)) {
    throw new Error("老版备份字段 custom_recipes 格式无效，应为数组。");
  }

  const legacy: LegacyUserstatePayload = {};
  if (typeof parsed._comment === "string") legacy._comment = parsed._comment;
  if (hasCaught && isPlainObject(parsed.caught_state)) {
    legacy.caught_state = parsed.caught_state as CaughtStateMap;
  }
  if (hasRecipes && Array.isArray(parsed.custom_recipes)) {
    legacy.custom_recipes = parsed.custom_recipes as CustomRecipeRow[];
  }

  return {
    kind: "legacy",
    payload: legacy,
    presentSections: detectPresentSections(legacy),
    comment: legacy._comment,
  };
}

/** 计算当前本地数据与待导入备份的差异预览及合并预估。 */
export function previewBackupDiff(payload: BackupPayload): BackupDiffPreview {
  const local = readLocalState();
  const obj = payload as Record<string, unknown>;
  const kind: "v2" | "legacy" = obj.format === BACKUP_FORMAT ? "v2" : "legacy";
  const presentSections = detectPresentSections(payload);

  const incomingCaught =
    hasOwn(obj, "caught_state") && isPlainObject(obj.caught_state)
      ? (obj.caught_state as CaughtStateMap)
      : {};
  const incomingRecipes =
    hasOwn(obj, "custom_recipes") && Array.isArray(obj.custom_recipes)
      ? (obj.custom_recipes as CustomRecipeRow[])
      : [];
  const incomingTeams =
    hasOwn(obj, "battle_teams") && isPlainObject(obj.battle_teams)
      ? (obj.battle_teams as BattleTeamsMap)
      : null;
  const incomingLibrary =
    hasOwn(obj, "battle_team_library") && Array.isArray(obj.battle_team_library)
      ? (obj.battle_team_library as StoredTeamEntry[])
      : [];
  const incomingRecords =
    hasOwn(obj, "battle_records") && Array.isArray(obj.battle_records)
      ? (obj.battle_records as StoredBattleRecord[])
      : [];
  const incomingSettings =
    hasOwn(obj, "battle_settings") && isPlainObject(obj.battle_settings)
      ? (obj.battle_settings as Partial<StoredSettings>)
      : null;
  const incomingWorkspace =
    hasOwn(obj, "workspace_prefs") && isPlainObject(obj.workspace_prefs)
      ? (obj.workspace_prefs as Partial<WorkspacePrefs>)
      : null;

  const curCaught = countCaughtStats(local.caught);
  const incCaught = countCaughtStats(incomingCaught);
  const mergedCaught = countCaughtStats(mergeCaughtStates(local.caught, incomingCaught));
  const mergedRecipes = mergeRecipes(local.recipes, incomingRecipes);
  const mergedLibrary = mergeTeamLibrary(local.library, incomingLibrary);
  const mergedRecords = mergeBattleRecords(local.records, incomingRecords);
  const mergedTeams = mergeBattleTeams(local.teams, incomingTeams);

  return {
    kind,
    presentSections,
    current: {
      caughtCount: curCaught.caughtCount,
      dexCount: curCaught.dexCount,
      recipesCount: local.recipes.length,
      teamLibraryCount: local.library.length,
      battleRecordsCount: local.records.length,
      hasBattleTeams: hasAnyBattleTeams(local.teams),
      hasBattleSettings: local.battleSettings !== null,
      hasWorkspacePrefs: local.workspacePrefs !== null,
    },
    incoming: {
      caughtCount: incCaught.caughtCount,
      dexCount: incCaught.dexCount,
      recipesCount: incomingRecipes.length,
      teamLibraryCount: incomingLibrary.length,
      battleRecordsCount: incomingRecords.length,
      hasBattleTeams: hasAnyBattleTeams(incomingTeams),
      hasBattleSettings: incomingSettings !== null,
      hasWorkspacePrefs: incomingWorkspace !== null,
    },
    merged: {
      caughtCount: mergedCaught.caughtCount,
      dexCount: mergedCaught.dexCount,
      recipesCount: mergedRecipes.length,
      teamLibraryCount: mergedLibrary.length,
      battleRecordsCount: mergedRecords.length,
      hasBattleTeams: hasAnyBattleTeams(mergedTeams),
      hasBattleSettings: local.battleSettings !== null || incomingSettings !== null,
      hasWorkspacePrefs: local.workspacePrefs !== null || incomingWorkspace !== null,
    },
  };
}

/**
 * 执行导入：
 * - merge：捕捉并集 + national 同步、食谱去重重编、队伍库去重（上限 30）、
 *   记录去重（上限 100）、仅填充本地为空的对战队伍槽位、浅合并设置与偏好；
 * - replace：仅覆盖 payload 中存在的字段（老版 userstate 导入不会误删对战数据）。
 */
export function applyBackupImport(
  payload: BackupPayload,
  mode: "merge" | "replace",
): ApplyBackupResult {
  const local = readLocalState();
  const obj = payload as Record<string, unknown>;
  const errors: string[] = [];

  const checkWrite = (label: string, ok: boolean, quotaExceeded: boolean): void => {
    if (!ok) {
      errors.push(quotaExceeded ? `${label}写入失败：本地存储空间不足` : `${label}写入失败`);
    }
  };

  if (
    hasOwn(obj, "caught_state") &&
    obj.caught_state !== undefined &&
    isPlainObject(obj.caught_state)
  ) {
    const incomingCaught = obj.caught_state as CaughtStateMap;
    const nextCaught =
      mode === "merge"
        ? mergeCaughtStates(local.caught, incomingCaught)
        : syncNationalCaught(incomingCaught);
    const res = writeStorageJson(KEY_CAUGHT, nextCaught);
    checkWrite("捕捉进度", res.ok, res.quotaExceeded);
  }

  if (hasOwn(obj, "custom_recipes") && Array.isArray(obj.custom_recipes)) {
    const incomingRecipes = obj.custom_recipes as CustomRecipeRow[];
    const nextRecipes =
      mode === "merge"
        ? mergeRecipes(local.recipes, incomingRecipes)
        : incomingRecipes.filter(isPlainObject).map((r, i) => ({ ...r, id: i + 1 }));
    const res = writeStorageJson(KEY_RECIPES, nextRecipes);
    checkWrite("自定义食谱", res.ok, res.quotaExceeded);
  }

  if (hasOwn(obj, "battle_teams") && obj.battle_teams !== undefined) {
    if (obj.battle_teams === null) {
      if (mode === "replace") {
        removeStorageKey(KEY_BATTLE_TEAMS);
      }
    } else if (isPlainObject(obj.battle_teams)) {
      const incomingTeams = obj.battle_teams as BattleTeamsMap;
      const nextTeams =
        mode === "merge" ? mergeBattleTeams(local.teams, incomingTeams) : incomingTeams;
      if (nextTeams) {
        const res = writeStorageJson(KEY_BATTLE_TEAMS, nextTeams);
        checkWrite("对战队伍", res.ok, res.quotaExceeded);
      }
    }
  }

  if (hasOwn(obj, "battle_team_library") && Array.isArray(obj.battle_team_library)) {
    const incomingLib = obj.battle_team_library as StoredTeamEntry[];
    const nextLib =
      mode === "merge"
        ? mergeTeamLibrary(local.library, incomingLib)
        : mergeTeamLibrary([], incomingLib);
    const res = writeStorageJson(KEY_BATTLE_LIBRARY, nextLib);
    checkWrite("队伍库", res.ok, res.quotaExceeded);
  }

  if (hasOwn(obj, "battle_records") && Array.isArray(obj.battle_records)) {
    const incomingRecs = obj.battle_records as StoredBattleRecord[];
    const nextRecs =
      mode === "merge"
        ? mergeBattleRecords(local.records, incomingRecs)
        : mergeBattleRecords([], incomingRecs);
    const res = writeStorageJson(KEY_BATTLE_RECORDS, nextRecs, {
      evict: (list) => (list.length > 1 ? list.slice(0, list.length - 1) : undefined),
    });
    checkWrite("对局记录", res.ok, res.quotaExceeded);
  }

  let battleSettingsTouched = false;
  if (hasOwn(obj, "battle_settings") && obj.battle_settings !== undefined) {
    if (obj.battle_settings === null) {
      if (mode === "replace") {
        removeStorageKey(KEY_BATTLE_SETTINGS);
        battleSettingsTouched = true;
      }
    } else if (isPlainObject(obj.battle_settings)) {
      const incomingSettings = obj.battle_settings as Partial<StoredSettings>;
      const nextSettings =
        mode === "merge" && local.battleSettings
          ? { ...local.battleSettings, ...incomingSettings }
          : incomingSettings;
      const res = writeStorageJson(KEY_BATTLE_SETTINGS, nextSettings);
      checkWrite("对战设置", res.ok, res.quotaExceeded);
      if (res.ok) battleSettingsTouched = true;
    }
  }

  if (hasOwn(obj, "workspace_prefs") && obj.workspace_prefs !== undefined) {
    if (obj.workspace_prefs === null) {
      if (mode === "replace") {
        removeStorageKey(WORKSPACE_STORAGE_KEY);
      }
    } else if (isPlainObject(obj.workspace_prefs)) {
      const incomingWs = obj.workspace_prefs as Partial<WorkspacePrefs>;
      const nextWs =
        mode === "merge" && local.workspacePrefs
          ? { ...local.workspacePrefs, ...incomingWs }
          : incomingWs;
      const res = writeStorageJson(WORKSPACE_STORAGE_KEY, nextWs);
      checkWrite("外观与工作区偏好", res.ok, res.quotaExceeded);
    }
  }

  notifyAllStores(battleSettingsTouched);
  return { ok: errors.length === 0, errors, stats: getLocalDataStats() };
}

/** 分模块重置本地数据。 */
export function resetDataModule(module: ResetModuleKey): void {
  let battleSettingsTouched = false;
  switch (module) {
    case "caught":
      removeStorageKey(KEY_CAUGHT);
      break;
    case "recipes":
      removeStorageKey(KEY_RECIPES);
      break;
    case "battle_teams":
      removeStorageKey(KEY_BATTLE_TEAMS);
      removeStorageKey(KEY_BATTLE_LIBRARY);
      break;
    case "battle_records":
      removeStorageKey(KEY_BATTLE_RECORDS);
      break;
    case "workspace":
      removeStorageKey(WORKSPACE_STORAGE_KEY);
      break;
    case "all":
      removeStorageKey(KEY_CAUGHT);
      removeStorageKey(KEY_RECIPES);
      removeStorageKey(KEY_BATTLE_TEAMS);
      removeStorageKey(KEY_BATTLE_LIBRARY);
      removeStorageKey(KEY_BATTLE_RECORDS);
      removeStorageKey(KEY_BATTLE_RECORDS_PRUNED);
      removeStorageKey(KEY_BATTLE_SETTINGS);
      removeStorageKey(WORKSPACE_STORAGE_KEY);
      battleSettingsTouched = true;
      break;
  }
  notifyAllStores(battleSettingsTouched);
}
