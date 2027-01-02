/* 全局命令面板离线搜索索引与评分引擎（零网络，基于 data/core table() 单例缓存） */
import { onClearCache, table, type Row } from "../data/core";
import type { Route } from "../lib/router";

export type CommandSearchCategory = "pokemon" | "move" | "ability" | "item" | "command";

export type CommandActionId =
  | "game-swsh"
  | "game-bdsp"
  | "game-la"
  | "game-sv"
  | "game-za"
  | "national"
  | "calc"
  | "battle"
  | "settings"
  | "toggle-theme"
  | "theme-light"
  | "theme-dark"
  | "theme-system"
  | "toggle-sidebar";

export interface PokemonSearchEntry {
  kind: "pokemon";
  key: string;
  speciesId: number;
  formId: number;
  isDefault: boolean;
  isMega: boolean;
  dexNo: string;
  nameZh: string;
  nameEn: string;
  speciesIdentifier: string;
  formIdentifier: string;
  formLabel: string;
  formSuffix: string;
  types: string;
}

export interface MoveSearchEntry {
  kind: "move";
  key: string;
  id: number;
  identifier: string;
  nameZh: string;
  nameEn: string;
  typeZh: string;
  damageClass: string;
  power: number | null;
  accuracy: number | null;
  pp: number | null;
  priority: number;
  generation: number | null;
  effectZh: string;
  isSpread: boolean;
}

export interface AbilitySearchEntry {
  kind: "ability";
  key: string;
  abilityId: number;
  nameZh: string;
  intro: string;
  effect: string;
  extra: string[];
}

export interface ItemSearchEntry {
  kind: "item";
  key: string;
  id: number;
  identifier: string;
  nameZh: string;
}

export interface CommandActionEntry {
  kind: "command";
  key: string;
  id: CommandActionId;
  label: string;
  desc: string;
  icon: string;
  keywords: string[];
  href?: string | undefined;
}

export type CommandSearchEntry =
  PokemonSearchEntry | MoveSearchEntry | AbilitySearchEntry | ItemSearchEntry | CommandActionEntry;

export interface SearchLimits {
  pokemon?: number | undefined;
  move?: number | undefined;
  ability?: number | undefined;
  item?: number | undefined;
  command?: number | undefined;
}

export const DEFAULT_SEARCH_LIMITS = {
  pokemon: 12,
  move: 8,
  ability: 6,
  item: 6,
  command: 6,
} as const;

export interface CommandSearchIndex {
  pokemon: PokemonSearchEntry[];
  moves: MoveSearchEntry[];
  abilities: AbilitySearchEntry[];
  items: ItemSearchEntry[];
}

export interface CommandSearchResults {
  query: string;
  pokemon: PokemonSearchEntry[];
  moves: MoveSearchEntry[];
  abilities: AbilitySearchEntry[];
  items: ItemSearchEntry[];
  commands: CommandActionEntry[];
  total: number;
}

interface PokemonIndexed {
  entry: PokemonSearchEntry;
  nameZhLower: string;
  nameEnLower: string;
  spIdLower: string;
  formIdLower: string;
  formLabelLower: string;
  formSuffixLower: string;
  fullLabelZhLower: string;
  compactZhLower: string;
  compositeLower: string;
}

interface MoveIndexed {
  entry: MoveSearchEntry;
  nameZhLower: string;
  nameEnLower: string;
  identifierLower: string;
  typeZhLower: string;
  effectZhLower: string;
}

interface AbilityIndexed {
  entry: AbilitySearchEntry;
  nameZhLower: string;
  introLower: string;
  effectLower: string;
}

interface ItemIndexed {
  entry: ItemSearchEntry;
  nameZhLower: string;
  identifierLower: string;
}

interface InternalIndex extends CommandSearchIndex {
  pokemonIndexed: PokemonIndexed[];
  movesIndexed: MoveIndexed[];
  abilitiesIndexed: AbilityIndexed[];
  itemsIndexed: ItemIndexed[];
}

export const QUICK_COMMANDS: readonly CommandActionEntry[] = [
  {
    kind: "command",
    key: "c:game-swsh",
    id: "game-swsh",
    label: "剑／盾图鉴",
    desc: "前往伽勒尔地区图鉴与咖喱图鉴",
    icon: "dex",
    keywords: ["sword", "shield", "swsh", "剑盾", "剑", "盾", "伽勒尔", "galar"],
    href: "#/game/sword-shield/dex",
  },
  {
    kind: "command",
    key: "c:game-bdsp",
    id: "game-bdsp",
    label: "晶灿钻石／明亮珍珠图鉴",
    desc: "前往神奥地区图鉴与努力值查询",
    icon: "dex",
    keywords: ["bdsp", "diamond", "pearl", "珍钻", "晶灿钻石", "明亮珍珠", "神奥", "sinnoh"],
    href: "#/game/brilliant-diamond-shining-pearl/dex",
  },
  {
    kind: "command",
    key: "c:game-la",
    id: "game-la",
    label: "传说 阿尔宙斯图鉴",
    desc: "前往洗翠地区图鉴与捕捉方式",
    icon: "dex",
    keywords: ["la", "pla", "arceus", "阿尔宙斯", "洗翠", "hisui"],
    href: "#/game/legends-arceus/dex",
  },
  {
    kind: "command",
    key: "c:game-sv",
    id: "game-sv",
    label: "朱／紫图鉴",
    desc: "前往帕底亚地区图鉴与三明治食谱",
    icon: "dex",
    keywords: ["sv", "scarlet", "violet", "朱紫", "朱", "紫", "帕底亚", "paldea"],
    href: "#/game/scarlet-violet/dex",
  },
  {
    kind: "command",
    key: "c:game-za",
    id: "game-za",
    label: "传说 Z-A图鉴",
    desc: "前往密阿雷市图鉴与甜甜圈工房",
    icon: "dex",
    keywords: ["za", "legends-za", "z-a", "密阿雷", "lumiose", "卡洛斯", "kalos"],
    href: "#/game/legends-za/dex",
  },
  {
    kind: "command",
    key: "c:national",
    id: "national",
    label: "全国图鉴",
    desc: "浏览 1025 种宝可梦与全量形态收集",
    icon: "games",
    keywords: ["national", "pokedex", "全图鉴", "图鉴", "1025"],
    href: "#/national",
  },
  {
    kind: "command",
    key: "c:calc",
    id: "calc",
    label: "伤害计算器",
    desc: "打开离线双端伤害与 KO 概率计算器",
    icon: "calc",
    keywords: ["calc", "damage", "伤害", "计算器", "伤害计算"],
    href: "#/calc",
  },
  {
    kind: "command",
    key: "c:battle",
    id: "battle",
    label: "模拟对战",
    desc: "进入离线单打/双打模拟对战与队伍编辑",
    icon: "battle",
    keywords: ["battle", "showdown", "对战", "模拟对战", "组队"],
    href: "#/battle",
  },
  {
    kind: "command",
    key: "c:settings",
    id: "settings",
    label: "全局设置",
    desc: "外观主题、数据备份迁移与对战偏好",
    icon: "settings",
    keywords: ["settings", "config", "backup", "设置", "偏好", "备份", "导入", "导出", "主题"],
    href: "#/settings",
  },
  {
    kind: "command",
    key: "c:toggle-theme",
    id: "toggle-theme",
    label: "切换浅色 / 深色主题",
    desc: "在浅色与深色界面模式之间快速切换",
    icon: "theme",
    keywords: ["theme", "mode", "light", "dark", "主题", "浅色", "深色", "暗色", "夜间", "切换"],
  },
  {
    kind: "command",
    key: "c:theme-light",
    id: "theme-light",
    label: "设为浅色主题",
    desc: "强制使用明亮外观主题",
    icon: "theme",
    keywords: ["light", "浅色", "亮色", "日间", "主题"],
  },
  {
    kind: "command",
    key: "c:theme-dark",
    id: "theme-dark",
    label: "设为深色主题",
    desc: "强制使用深色外观主题",
    icon: "theme",
    keywords: ["dark", "深色", "暗色", "夜间", "主题"],
  },
  {
    kind: "command",
    key: "c:theme-system",
    id: "theme-system",
    label: "主题跟随系统",
    desc: "自动同步操作系统浅色/深色设置",
    icon: "theme",
    keywords: ["system", "auto", "跟随系统", "系统", "自动", "主题"],
  },
  {
    kind: "command",
    key: "c:toggle-sidebar",
    id: "toggle-sidebar",
    label: "折叠 / 展开侧栏",
    desc: "切换左侧导航栏的紧凑图标模式",
    icon: "sidebar",
    keywords: ["sidebar", "collapse", "expand", "侧栏", "导航", "折叠", "展开", "收起"],
  },
];

let indexPromise: Promise<InternalIndex> | null = null;

onClearCache(() => {
  indexPromise = null;
});

export function resetCommandSearchCache(): void {
  indexPromise = null;
}

function asStr(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function asNum(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function asNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** 从形态 identifier 安全推导详情页 query 参数 `form` 后缀。 */
export function deriveFormSuffix(
  formIdentifier: string,
  speciesIdentifier: string,
  isDefault: boolean,
): string {
  if (isDefault) return "";
  const fi = formIdentifier.trim();
  const si = speciesIdentifier.trim();
  if (!fi) return "";
  const prefix = si ? si + "-" : "";
  if (prefix && fi.startsWith(prefix)) {
    return fi.slice(prefix.length);
  }
  const dashIdx = fi.indexOf("-");
  return dashIdx >= 0 ? fi.slice(dashIdx + 1) : fi;
}

/** 根据当前路由与查询参数推导命令面板跳转宝可梦详情页时的目标游戏上下文（undefined 表示全国图鉴）。 */
export function resolvePokemonTargetGame(
  route: Route,
  query: URLSearchParams,
  lastGame?: string | undefined,
): string | undefined {
  if (route.name === "game") return route.gameId || undefined;
  if (route.name === "pokemon" && query.get("national") !== "1") {
    return query.get("game") || lastGame || undefined;
  }
  return undefined;
}

/** 构造宝可梦详情页 hash 链接（保留当前游戏语境或全国图鉴语境）。 */
export function buildPokemonHref(
  speciesId: number,
  gameId: string | undefined,
  formSuffix?: string | undefined,
): string {
  const parts: string[] = [];
  if (gameId) {
    parts.push(`game=${encodeURIComponent(gameId)}`);
  } else {
    parts.push("national=1");
  }
  if (formSuffix) {
    parts.push(`form=${encodeURIComponent(formSuffix)}`);
  }
  return `#/pokemon/${speciesId}?${parts.join("&")}`;
}

/** 安全解析 abilities.extra JSON 字符串为字符串数组。 */
export function parseAbilityExtra(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => asStr(item).trim()).filter(Boolean);
  }
  if (typeof raw !== "string") return [];
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "[]") return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => asStr(item).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function buildInternalIndex(
  speciesRows: Row[],
  formRows: Row[],
  moveRows: Row[],
  abilityRows: Row[],
  itemRows: Row[],
): InternalIndex {
  const speciesMap = new Map<
    number,
    { id: number; identifier: string; nameZh: string; nameEn: string }
  >();
  for (const r of speciesRows) {
    const id = asNum(r.id);
    if (!id) continue;
    speciesMap.set(id, {
      id,
      identifier: asStr(r.identifier),
      nameZh: asStr(r.name_zh),
      nameEn: asStr(r.name_en),
    });
  }

  const pokemon: PokemonSearchEntry[] = [];
  const pokemonIndexed: PokemonIndexed[] = [];
  const seenSpeciesDefault = new Set<number>();

  for (const f of formRows) {
    const formId = asNum(f.id);
    const speciesId = asNum(f.species_id);
    const sp = speciesMap.get(speciesId);
    if (!formId || !sp) continue;

    const isDefault = Boolean(asNum(f.is_default));
    const isMega = Boolean(asNum(f.is_mega));
    const formIdentifier = asStr(f.identifier);
    const formLabel = asStr(f.form_label);
    const formSuffix = deriveFormSuffix(formIdentifier, sp.identifier, isDefault);
    if (isDefault) seenSpeciesDefault.add(speciesId);

    const entry: PokemonSearchEntry = {
      kind: "pokemon",
      key: `p:${formId}`,
      speciesId,
      formId,
      isDefault,
      isMega,
      dexNo: String(speciesId).padStart(4, "0"),
      nameZh: sp.nameZh,
      nameEn: sp.nameEn,
      speciesIdentifier: sp.identifier,
      formIdentifier,
      formLabel,
      formSuffix,
      types: asStr(f.types),
    };
    const nameZhLower = entry.nameZh.toLowerCase();
    const nameEnLower = entry.nameEn.toLowerCase();
    const spIdLower = entry.speciesIdentifier.toLowerCase();
    const formIdLower = entry.formIdentifier.toLowerCase();
    const formLabelLower = entry.formLabel.toLowerCase();
    const formSuffixLower = entry.formSuffix.toLowerCase();
    const fullLabelZhLower = formLabelLower ? `${nameZhLower} ${formLabelLower}` : nameZhLower;
    const compactZhLower = formLabelLower ? `${nameZhLower}${formLabelLower}` : nameZhLower;
    const megaAlias = isMega ? " mega 超级 超级进化" : "";

    pokemon.push(entry);
    pokemonIndexed.push({
      entry,
      nameZhLower,
      nameEnLower,
      spIdLower,
      formIdLower,
      formLabelLower,
      formSuffixLower,
      fullLabelZhLower,
      compactZhLower,
      compositeLower: `${nameZhLower} ${formLabelLower} ${nameEnLower} ${formIdLower}${megaAlias}`,
    });
  }

  // 若存在无 default form 行的极少数物种，补一条安全占位索引避免漏搜
  for (const sp of speciesMap.values()) {
    if (seenSpeciesDefault.has(sp.id)) continue;
    const entry: PokemonSearchEntry = {
      kind: "pokemon",
      key: `p:s-${sp.id}`,
      speciesId: sp.id,
      formId: sp.id,
      isDefault: true,
      isMega: false,
      dexNo: String(sp.id).padStart(4, "0"),
      nameZh: sp.nameZh,
      nameEn: sp.nameEn,
      speciesIdentifier: sp.identifier,
      formIdentifier: sp.identifier,
      formLabel: "",
      formSuffix: "",
      types: "",
    };
    const nameZhLower = entry.nameZh.toLowerCase();
    const nameEnLower = entry.nameEn.toLowerCase();
    const spIdLower = entry.speciesIdentifier.toLowerCase();
    pokemon.push(entry);
    pokemonIndexed.push({
      entry,
      nameZhLower,
      nameEnLower,
      spIdLower,
      formIdLower: spIdLower,
      formLabelLower: "",
      formSuffixLower: "",
      fullLabelZhLower: nameZhLower,
      compactZhLower: nameZhLower,
      compositeLower: `${nameZhLower} ${nameEnLower} ${spIdLower}`,
    });
  }

  const moves: MoveSearchEntry[] = [];
  const movesIndexed: MoveIndexed[] = [];
  for (const r of moveRows) {
    const id = asNum(r.id);
    if (!id) continue;
    const entry: MoveSearchEntry = {
      kind: "move",
      key: `m:${id}`,
      id,
      identifier: asStr(r.identifier),
      nameZh: asStr(r.name_zh),
      nameEn: asStr(r.name_en),
      typeZh: asStr(r.type_zh),
      damageClass: asStr(r.damage_class),
      power: asNullableNum(r.power),
      accuracy: asNullableNum(r.accuracy),
      pp: asNullableNum(r.pp),
      priority: asNum(r.priority),
      generation: asNullableNum(r.generation),
      effectZh: asStr(r.effect_zh),
      isSpread: Boolean(asNum(r.is_spread)),
    };
    moves.push(entry);
    movesIndexed.push({
      entry,
      nameZhLower: entry.nameZh.toLowerCase(),
      nameEnLower: entry.nameEn.toLowerCase(),
      identifierLower: entry.identifier.toLowerCase(),
      typeZhLower: entry.typeZh.toLowerCase(),
      effectZhLower: entry.effectZh.toLowerCase(),
    });
  }

  const abilities: AbilitySearchEntry[] = [];
  const abilitiesIndexed: AbilityIndexed[] = [];
  for (const r of abilityRows) {
    const abilityId = asNum(r.ability_id);
    if (!abilityId) continue;
    const entry: AbilitySearchEntry = {
      kind: "ability",
      key: `a:${abilityId}`,
      abilityId,
      nameZh: asStr(r.name_zh),
      intro: asStr(r.intro),
      effect: asStr(r.effect),
      extra: parseAbilityExtra(r.extra),
    };
    abilities.push(entry);
    abilitiesIndexed.push({
      entry,
      nameZhLower: entry.nameZh.toLowerCase(),
      introLower: entry.intro.toLowerCase(),
      effectLower: entry.effect.toLowerCase(),
    });
  }

  const items: ItemSearchEntry[] = [];
  const itemsIndexed: ItemIndexed[] = [];
  for (const r of itemRows) {
    const id = asNum(r.id);
    if (!id) continue;
    const entry: ItemSearchEntry = {
      kind: "item",
      key: `i:${id}`,
      id,
      identifier: asStr(r.identifier),
      nameZh: asStr(r.name_zh),
    };
    items.push(entry);
    itemsIndexed.push({
      entry,
      nameZhLower: entry.nameZh.toLowerCase(),
      identifierLower: entry.identifier.toLowerCase(),
    });
  }

  return {
    pokemon,
    moves,
    abilities,
    items,
    pokemonIndexed,
    movesIndexed,
    abilitiesIndexed,
    itemsIndexed,
  };
}

function getOrLoadInternalIndex(): Promise<InternalIndex> {
  if (!indexPromise) {
    indexPromise = Promise.all([
      table("species"),
      table("forms"),
      table("moves"),
      table("abilities"),
      table("items"),
    ])
      .then(([speciesRows, formRows, moveRows, abilityRows, itemRows]) =>
        buildInternalIndex(speciesRows, formRows, moveRows, abilityRows, itemRows),
      )
      .catch((err: unknown) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}

/** 加载并缓存离线搜索索引（首次读取 5 张静态分片表，后续毫秒级复用）。 */
export function loadCommandSearchIndex(): Promise<CommandSearchIndex> {
  return getOrLoadInternalIndex();
}

function scorePokemon(
  item: PokemonIndexed,
  q: string,
  tokens: string[],
  dexDigits: string | null,
  dexNum: number,
): number {
  const { entry } = item;

  if (dexDigits !== null) {
    if (entry.speciesId === dexNum) {
      return entry.isDefault ? 1000 : 920;
    }
    const idStr = String(entry.speciesId);
    if (entry.dexNo.startsWith(dexDigits) || idStr.startsWith(dexDigits)) {
      return entry.isDefault ? 680 : 640;
    }
    if (entry.dexNo.includes(dexDigits) || idStr.includes(dexDigits)) {
      return entry.isDefault ? 320 : 280;
    }
    return 0;
  }

  // 完全匹配
  if (item.nameZhLower === q || item.nameEnLower === q || item.spIdLower === q) {
    return entry.isDefault ? 1000 : 860;
  }
  if (item.formIdLower === q || item.compactZhLower === q || item.fullLabelZhLower === q) {
    return 980;
  }

  // 多词组合匹配（如 "阿罗拉 六尾" / "mega charizard"）
  if (tokens.length >= 2) {
    let allHit = true;
    let formHit = false;
    for (const tok of tokens) {
      if (!item.compositeLower.includes(tok)) {
        allHit = false;
        break;
      }
      if (
        (item.formLabelLower && item.formLabelLower.includes(tok)) ||
        (item.formSuffixLower && item.formSuffixLower.includes(tok)) ||
        (entry.isMega && (tok === "mega" || tok === "超级"))
      ) {
        formHit = true;
      }
    }
    if (allHit) {
      return formHit ? 840 : entry.isDefault ? 800 : 760;
    }
  }

  // 前缀匹配
  if (
    item.nameZhLower.startsWith(q) ||
    item.nameEnLower.startsWith(q) ||
    item.spIdLower.startsWith(q)
  ) {
    return entry.isDefault ? 760 : 700;
  }
  if (
    (item.formLabelLower && item.formLabelLower.startsWith(q)) ||
    (item.formSuffixLower && item.formSuffixLower.startsWith(q)) ||
    item.formIdLower.startsWith(q)
  ) {
    return 690;
  }
  if (entry.isMega && (q === "mega" || "mega".startsWith(q))) {
    return 690;
  }

  // 子串匹配
  if (item.nameZhLower.includes(q) || item.nameEnLower.includes(q) || item.spIdLower.includes(q)) {
    return entry.isDefault ? 460 : 410;
  }
  if (
    (item.formLabelLower && item.formLabelLower.includes(q)) ||
    (item.formSuffixLower && item.formSuffixLower.includes(q)) ||
    item.formIdLower.includes(q)
  ) {
    return 430;
  }
  if (entry.isMega && q.includes("mega")) {
    return 420;
  }

  return 0;
}

function scoreMove(item: MoveIndexed, q: string): number {
  if (item.nameZhLower === q || item.nameEnLower === q || item.identifierLower === q) {
    return 1000;
  }
  if (
    item.nameZhLower.startsWith(q) ||
    item.nameEnLower.startsWith(q) ||
    item.identifierLower.startsWith(q)
  ) {
    return 750;
  }
  if (
    item.nameZhLower.includes(q) ||
    item.nameEnLower.includes(q) ||
    item.identifierLower.includes(q)
  ) {
    return 450;
  }
  if (item.typeZhLower && item.typeZhLower === q) {
    return 300;
  }
  if (q.length >= 2 && item.effectZhLower.includes(q)) {
    return 200;
  }
  return 0;
}

function scoreAbility(item: AbilityIndexed, q: string): number {
  if (item.nameZhLower === q) return 1000;
  if (item.nameZhLower.startsWith(q)) return 750;
  if (item.nameZhLower.includes(q)) return 450;
  if (q.length >= 2 && (item.effectLower.includes(q) || item.introLower.includes(q))) {
    return 220;
  }
  return 0;
}

function scoreItem(item: ItemIndexed, q: string): number {
  if (item.nameZhLower === q || item.identifierLower === q) return 1000;
  if (item.nameZhLower.startsWith(q) || item.identifierLower.startsWith(q)) return 750;
  if (item.nameZhLower.includes(q) || item.identifierLower.includes(q)) return 450;
  return 0;
}

function scoreCommand(cmd: CommandActionEntry, q: string): number {
  const labelLower = cmd.label.toLowerCase();
  const descLower = cmd.desc.toLowerCase();
  if (labelLower === q) return 1000;
  for (const kw of cmd.keywords) {
    if (kw.toLowerCase() === q) return 960;
  }
  if (labelLower.startsWith(q)) return 750;
  for (const kw of cmd.keywords) {
    if (kw.toLowerCase().startsWith(q)) return 700;
  }
  if (labelLower.includes(q) || descLower.includes(q)) return 450;
  for (const kw of cmd.keywords) {
    if (kw.toLowerCase().includes(q)) return 420;
  }
  return 0;
}

interface Scored<T> {
  entry: T;
  score: number;
  order: number;
}

function pushTop<T>(list: Array<Scored<T>>, entry: T, score: number, order: number): void {
  if (score <= 0) return;
  list.push({ entry, score, order });
}

/** 独立搜索快捷指令（索引尚未加载完成时也能毫秒级响应）。 */
export function searchCommands(
  rawQuery: string,
  limit: number = DEFAULT_SEARCH_LIMITS.command,
): CommandActionEntry[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return QUICK_COMMANDS.slice(0, limit > 0 ? limit : QUICK_COMMANDS.length);
  const hits: Array<Scored<CommandActionEntry>> = [];
  for (let i = 0; i < QUICK_COMMANDS.length; i++) {
    const cmd = QUICK_COMMANDS[i]!;
    pushTop(hits, cmd, scoreCommand(cmd, q), i);
  }
  hits.sort((a, b) => b.score - a.score || a.order - b.order);
  return hits.slice(0, limit).map((h) => h.entry);
}

/**
 * 在已加载的离线索引中执行分类检索与相关性排序。
 * 优先级：精确 ID/名称 > 前缀匹配 > 子串匹配 > 说明/效果匹配。
 */
export function searchCommandIndex(
  index: CommandSearchIndex,
  rawQuery: string,
  limits?: SearchLimits | undefined,
): CommandSearchResults {
  const q = rawQuery.trim().toLowerCase();
  const maxPokemon = limits?.pokemon ?? DEFAULT_SEARCH_LIMITS.pokemon;
  const maxMove = limits?.move ?? DEFAULT_SEARCH_LIMITS.move;
  const maxAbility = limits?.ability ?? DEFAULT_SEARCH_LIMITS.ability;
  const maxItem = limits?.item ?? DEFAULT_SEARCH_LIMITS.item;
  const maxCommand = limits?.command ?? DEFAULT_SEARCH_LIMITS.command;

  if (!q) {
    return {
      query: rawQuery,
      pokemon: [],
      moves: [],
      abilities: [],
      items: [],
      commands: QUICK_COMMANDS.slice(0, maxCommand),
      total: Math.min(QUICK_COMMANDS.length, maxCommand),
    };
  }

  const internal = index as Partial<InternalIndex>;
  const dexMatch = /^#?(\d{1,4})$/.exec(q);
  const dexDigits = dexMatch ? dexMatch[1]! : null;
  const dexNum = dexDigits !== null ? Number(dexDigits) : -1;
  const tokens = q.split(/[\s\-_／/]+/).filter(Boolean);

  const pHits: Array<Scored<PokemonSearchEntry>> = [];
  if (maxPokemon > 0) {
    const list = internal.pokemonIndexed;
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const item = list[i]!;
        const s = scorePokemon(item, q, tokens, dexDigits, dexNum);
        pushTop(pHits, item.entry, s, i);
      }
    } else {
      for (let i = 0; i < index.pokemon.length; i++) {
        const entry = index.pokemon[i]!;
        const nameZhLower = entry.nameZh.toLowerCase();
        const nameEnLower = entry.nameEn.toLowerCase();
        const spIdLower = entry.speciesIdentifier.toLowerCase();
        const formIdLower = entry.formIdentifier.toLowerCase();
        const formLabelLower = entry.formLabel.toLowerCase();
        const formSuffixLower = entry.formSuffix.toLowerCase();
        const fullLabelZhLower = formLabelLower ? `${nameZhLower} ${formLabelLower}` : nameZhLower;
        const compactZhLower = formLabelLower ? `${nameZhLower}${formLabelLower}` : nameZhLower;
        const s = scorePokemon(
          {
            entry,
            nameZhLower,
            nameEnLower,
            spIdLower,
            formIdLower,
            formLabelLower,
            formSuffixLower,
            fullLabelZhLower,
            compactZhLower,
            compositeLower: `${nameZhLower} ${formLabelLower} ${nameEnLower} ${formIdLower}${
              entry.isMega ? " mega 超级 超级进化" : ""
            }`,
          },
          q,
          tokens,
          dexDigits,
          dexNum,
        );
        pushTop(pHits, entry, s, i);
      }
    }
    pHits.sort(
      (a, b) =>
        b.score - a.score ||
        (a.entry.isDefault === b.entry.isDefault ? 0 : a.entry.isDefault ? -1 : 1) ||
        a.entry.speciesId - b.entry.speciesId ||
        a.entry.formId - b.entry.formId,
    );
  }

  const mHits: Array<Scored<MoveSearchEntry>> = [];
  if (maxMove > 0 && dexDigits === null) {
    const list = internal.movesIndexed;
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const item = list[i]!;
        pushTop(mHits, item.entry, scoreMove(item, q), i);
      }
    } else {
      for (let i = 0; i < index.moves.length; i++) {
        const entry = index.moves[i]!;
        pushTop(
          mHits,
          entry,
          scoreMove(
            {
              entry,
              nameZhLower: entry.nameZh.toLowerCase(),
              nameEnLower: entry.nameEn.toLowerCase(),
              identifierLower: entry.identifier.toLowerCase(),
              typeZhLower: entry.typeZh.toLowerCase(),
              effectZhLower: entry.effectZh.toLowerCase(),
            },
            q,
          ),
          i,
        );
      }
    }
    mHits.sort((a, b) => b.score - a.score || a.entry.id - b.entry.id);
  }

  const aHits: Array<Scored<AbilitySearchEntry>> = [];
  if (maxAbility > 0 && dexDigits === null) {
    const list = internal.abilitiesIndexed;
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const item = list[i]!;
        pushTop(aHits, item.entry, scoreAbility(item, q), i);
      }
    } else {
      for (let i = 0; i < index.abilities.length; i++) {
        const entry = index.abilities[i]!;
        pushTop(
          aHits,
          entry,
          scoreAbility(
            {
              entry,
              nameZhLower: entry.nameZh.toLowerCase(),
              introLower: entry.intro.toLowerCase(),
              effectLower: entry.effect.toLowerCase(),
            },
            q,
          ),
          i,
        );
      }
    }
    aHits.sort((a, b) => b.score - a.score || a.entry.abilityId - b.entry.abilityId);
  }

  const iHits: Array<Scored<ItemSearchEntry>> = [];
  if (maxItem > 0 && dexDigits === null) {
    const list = internal.itemsIndexed;
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const item = list[i]!;
        pushTop(iHits, item.entry, scoreItem(item, q), i);
      }
    } else {
      for (let i = 0; i < index.items.length; i++) {
        const entry = index.items[i]!;
        pushTop(
          iHits,
          entry,
          scoreItem(
            {
              entry,
              nameZhLower: entry.nameZh.toLowerCase(),
              identifierLower: entry.identifier.toLowerCase(),
            },
            q,
          ),
          i,
        );
      }
    }
    iHits.sort((a, b) => b.score - a.score || a.entry.id - b.entry.id);
  }

  const commands = searchCommands(q, maxCommand);
  const pokemon = pHits.slice(0, maxPokemon).map((h) => h.entry);
  const moves = mHits.slice(0, maxMove).map((h) => h.entry);
  const abilities = aHits.slice(0, maxAbility).map((h) => h.entry);
  const items = iHits.slice(0, maxItem).map((h) => h.entry);

  return {
    query: rawQuery,
    pokemon,
    moves,
    abilities,
    items,
    commands,
    total: pokemon.length + moves.length + abilities.length + items.length + commands.length,
  };
}
