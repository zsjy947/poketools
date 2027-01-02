/* 伤害计算器离线配置粘贴/队伍库转换器（纯静态分片，严禁导入 engine-adapter / team/showdown / battle/store / battle/anim）。 */
import { table, type Row } from "../../data/core";
import { NATURE_ZH, TYPE_ZH, ZH_NATURE_ID } from "../../data/constants";
import {
  pokeApiIdentifierToShowdownId,
  normalizeEvs,
  normalizeIvs,
  normalizeNatureForCalc,
} from "../../state/draft-bridge";
import type { PendingCalcDraft } from "../../state/workspace";

export interface CalcPasteCandidate {
  label: string;
  draft: Omit<PendingCalcDraft, "side" | "createdAt">;
  warnings: string[];
}

export interface CalcPasteParseResult {
  items: CalcPasteCandidate[];
  errors: string[];
}

interface ResolvedSpecies {
  speciesId: number;
  formId: number;
  nameZh: string;
  formLabel: string;
}

interface PasteIndex {
  byShowdownId: Map<string, ResolvedSpecies>;
  byNameZh: Map<string, ResolvedSpecies>;
  itemByKey: Map<string, string>;
  moveByKey: Map<string, { id: number; nameZh: string }>;
  abilityZhSet: Set<string>;
}

const REGION_ZH_PREFIXES: ReadonlyArray<[string, string]> = [
  ["阿罗拉的样子", "alola"],
  ["伽勒尔的样子", "galar"],
  ["洗翠的样子", "hisui"],
  ["帕底亚的样子", "paldea"],
  ["阿罗拉", "alola"],
  ["伽勒尔", "galar"],
  ["洗翠", "hisui"],
  ["帕底亚", "paldea"],
];

const STAT_TOKEN_MAP: Record<string, "hp" | "atk" | "def" | "spa" | "spd" | "spe"> = {
  hp: "hp",
  体力: "hp",
  atk: "atk",
  attack: "atk",
  攻击: "atk",
  物攻: "atk",
  def: "def",
  defense: "def",
  防御: "def",
  物防: "def",
  spa: "spa",
  spatk: "spa",
  specialattack: "spa",
  特攻: "spa",
  spd: "spd",
  spdef: "spd",
  specialdefense: "spd",
  特防: "spd",
  spe: "spe",
  speed: "spe",
  速度: "spe",
};

const REVERSE_TYPE_ZH: Record<string, string> = {};
const VALID_TYPE_ZH = new Set<string>();
for (const [en, zh] of Object.entries(TYPE_ZH)) {
  REVERSE_TYPE_ZH[stripKey(en)] = zh;
  VALID_TYPE_ZH.add(zh);
}
REVERSE_TYPE_ZH["stellar"] = "星晶";
VALID_TYPE_ZH.add("星晶");

/** 常见英文特性 → 简中官方名（已对拍 public/data/tables/abilities.json，零引擎依赖） */
const EN_ABILITY_ZH: Record<string, string> = {
  adaptability: "适应力",
  aerilate: "飞行皮肤",
  arenatrap: "沙穴",
  armortail: "尾甲",
  beadsofruin: "灾祸之玉",
  beastboost: "异兽提升",
  blaze: "猛火",
  bulletproof: "防弹",
  chillingneigh: "苍白嘶鸣",
  chlorophyll: "叶绿素",
  clearbody: "恒净之躯",
  commander: "发号施令",
  competitive: "好胜",
  compoundeyes: "复眼",
  contrary: "唱反调",
  cursedbody: "诅咒之躯",
  cutecharm: "迷人之躯",
  dazzling: "鲜艳之躯",
  defeatist: "软弱",
  defiant: "不服输",
  disguise: "画皮",
  download: "下载",
  drizzle: "降雨",
  drought: "日照",
  dryskin: "干燥皮肤",
  eartheater: "食土",
  electricsurge: "电气制造者",
  flamebody: "火焰之躯",
  flashfire: "引火",
  fluffy: "毛茸茸",
  friendguard: "友情防守",
  frisk: "察觉",
  galewings: "疾风之翼",
  galvanize: "电气皮肤",
  goodasgold: "黄金之躯",
  grassysurge: "青草制造者",
  grimneigh: "漆黑嘶鸣",
  guts: "毅力",
  hadronengine: "强子引擎",
  heatproof: "耐热",
  hugepower: "大力士",
  hustle: "活力",
  icescales: "冰鳞粉",
  infiltrator: "穿透",
  innerfocus: "精神力",
  insomnia: "不眠",
  intimidate: "威吓",
  ironbarbs: "铁刺",
  levitate: "飘浮",
  libero: "自由者",
  lightningrod: "避雷针",
  magicbounce: "魔法镜",
  magicguard: "魔法防守",
  marvelscale: "神奇鳞片",
  megalauncher: "超级发射器",
  mirrorarmor: "镜甲",
  mistysurge: "薄雾制造者",
  moldbreaker: "破格",
  moody: "心情不定",
  motordrive: "电气引擎",
  moxie: "自信过度",
  multiscale: "多重鳞片",
  naturalcure: "自然回复",
  noguard: "无防守",
  oblivious: "迟钝",
  orichalcumpulse: "绯红脉动",
  overcoat: "防尘",
  overgrow: "茂盛",
  owntempo: "我行我素",
  pixilate: "妖精皮肤",
  poisonheal: "毒疗",
  poisontouch: "毒手",
  prankster: "恶作剧之心",
  pressure: "压迫感",
  prismarmor: "棱镜装甲",
  protean: "变幻自如",
  protosynthesis: "古代活性",
  psychicsurge: "精神制造者",
  purepower: "瑜伽之力",
  purifyingsalt: "洁净之盐",
  quarkdrive: "夸克充能",
  queenlymajesty: "女王的威严",
  refrigerate: "冰冻皮肤",
  regenerator: "再生力",
  rockhead: "坚硬脑袋",
  roughskin: "粗糙皮肤",
  sandrush: "拨沙",
  sandstream: "扬沙",
  sandveil: "沙隐",
  sapsipper: "食草",
  scrappy: "胆量",
  serenegrace: "天恩",
  shadowtag: "踩影",
  sharpness: "锋锐",
  sheerforce: "强行",
  shielddust: "鳞粉",
  simple: "单纯",
  skilllink: "连续攻击",
  slowstart: "慢启动",
  slushrush: "拨雪",
  snowcloak: "雪隐",
  snowwarning: "降雪",
  solidrock: "坚硬岩石",
  soundproof: "隔音",
  speedboost: "加速",
  static: "静电",
  steadfast: "不屈之心",
  stormdrain: "引水",
  strongjaw: "强壮之颚",
  sturdy: "结实",
  supremeoverlord: "大将",
  swarm: "虫之预感",
  swiftswim: "悠游自如",
  swordofruin: "灾祸之剑",
  tabletsofruin: "灾祸之简",
  technician: "技术高手",
  teraformzero: "归零化境",
  terashell: "太晶甲壳",
  thermalexchange: "热交换",
  thickfat: "厚脂肪",
  tintedlens: "有色眼镜",
  torrent: "激流",
  toughclaws: "硬爪",
  trace: "复制",
  truant: "懒惰",
  unaware: "纯朴",
  unseenfist: "无形拳",
  vesselofruin: "灾祸之鼎",
  vitalspirit: "干劲",
  voltabsorb: "蓄电",
  waterabsorb: "储水",
  waterbubble: "水泡",
  wellbakedbody: "焦香之躯",
  windrider: "乘风",
  wonderguard: "神奇守护",
  zerotohero: "全能变身",
};

const MOVE_ZH_ALIASES: Record<string, string> = {
  鬼火: "磷火",
  祸不单行: "咒术",
  空气斩: "空气之刃",
  死缠烂打: "纠缠不休",
};

let cachedIndexPromise: Promise<PasteIndex> | null = null;

function stripKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function formatCandidateLabel(sp: ResolvedSpecies): string {
  const fl = sp.formLabel.trim();
  if (!fl || fl === "默认形态" || fl === sp.nameZh) return sp.nameZh;
  return `${sp.nameZh}·${fl}`;
}

async function loadPasteIndex(): Promise<PasteIndex> {
  if (cachedIndexPromise) return cachedIndexPromise;
  cachedIndexPromise = (async () => {
    const [speciesRows, formsRows, itemsRows, movesRows, abilityRows] = await Promise.all([
      table("species"),
      table("forms"),
      table("items"),
      table("moves"),
      table("abilities"),
    ]);

    const spById = new Map<number, Row>();
    for (const sp of speciesRows as Row[]) {
      spById.set(Number(sp.id), sp);
    }

    const byShowdownId = new Map<string, ResolvedSpecies>();
    const byNameZh = new Map<string, ResolvedSpecies>();

    // 先登记默认形态，再登记全部形态（保证基础物种键指向默认形态）
    const orderedForms = (formsRows as Row[])
      .slice()
      .sort(
        (a, b) =>
          Number(b.is_default || 0) - Number(a.is_default || 0) || Number(a.id) - Number(b.id),
      );

    for (const f of orderedForms) {
      const sid = Number(f.species_id);
      const sp = spById.get(sid);
      if (!sp) continue;
      const spIdent = String(sp.identifier || "");
      const fIdent = String(f.identifier || "");
      const nameZh = String(sp.name_zh || "");
      const formLabel = String(f.form_label || "").trim();
      const entry: ResolvedSpecies = {
        speciesId: sid,
        formId: Number(f.id),
        nameZh,
        formLabel,
      };

      const showdownId = pokeApiIdentifierToShowdownId(fIdent, spIdent);
      if (showdownId && !byShowdownId.has(showdownId)) {
        byShowdownId.set(showdownId, entry);
      }
      if (f.is_default) {
        const spKey = stripKey(spIdent);
        if (spKey && !byShowdownId.has(spKey)) byShowdownId.set(spKey, entry);
        if (nameZh && !byNameZh.has(nameZh)) byNameZh.set(nameZh, entry);
      }
      const rawFormKey = stripKey(fIdent);
      if (rawFormKey && !byShowdownId.has(rawFormKey)) {
        byShowdownId.set(rawFormKey, entry);
      }
      if (nameZh && formLabel && formLabel !== "默认形态") {
        const combo1 = `${nameZh}-${formLabel}`;
        const combo2 = `${formLabel}${nameZh}`;
        if (!byNameZh.has(combo1)) byNameZh.set(combo1, entry);
        if (!byNameZh.has(combo2)) byNameZh.set(combo2, entry);
      }
    }

    const itemByKey = new Map<string, string>();
    for (const it of itemsRows as Row[]) {
      const zh = String(it.name_zh || "").trim();
      const ident = String(it.identifier || "").trim();
      if (zh && !itemByKey.has(zh)) itemByKey.set(zh, zh);
      const k = stripKey(ident);
      if (k && zh && !itemByKey.has(k)) itemByKey.set(k, zh);
    }

    const moveByKey = new Map<string, { id: number; nameZh: string }>();
    for (const mv of movesRows as Row[]) {
      const id = Number(mv.id);
      const zh = String(mv.name_zh || "").trim();
      const en = String(mv.name_en || "").trim();
      const ident = String(mv.identifier || "").trim();
      const rec = { id, nameZh: zh };
      if (zh && !moveByKey.has(zh)) moveByKey.set(zh, rec);
      const ek = stripKey(en);
      if (ek && !moveByKey.has(ek)) moveByKey.set(ek, rec);
      const ik = stripKey(ident);
      if (ik && !moveByKey.has(ik)) moveByKey.set(ik, rec);
    }

    const abilityZhSet = new Set<string>();
    for (const ab of abilityRows as Row[]) {
      const zh = String(ab.name_zh || "").trim();
      if (zh) abilityZhSet.add(zh);
    }

    return { byShowdownId, byNameZh, itemByKey, moveByKey, abilityZhSet };
  })();
  return cachedIndexPromise;
}

/** 仅用于测试重置缓存（切换 loader 后调用）。 */
export function resetCalcPasteIndexCache(): void {
  cachedIndexPromise = null;
}

function resolveSpeciesToken(rawInput: string, idx: PasteIndex): ResolvedSpecies | null {
  let token = rawInput.trim();
  if (!token) return null;
  // 去末尾性别标记 (M)/(F)
  token = token.replace(/\s*\([MFmf]\)\s*$/, "").trim();
  // 处理括号昵称：Showdown 常见 `Nick (Species)`，中文也可出现 `皮卡丘 (Sparky)`
  const parenMatch = token.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch) {
    const inside = (parenMatch[2] || "").trim();
    const outside = (parenMatch[1] || "").trim();
    const insideHit = resolveSpeciesSimple(inside, idx);
    if (insideHit) return insideHit;
    const outsideHit = resolveSpeciesSimple(outside, idx);
    if (outsideHit) return outsideHit;
  }
  return resolveSpeciesSimple(token, idx);
}

function resolveSpeciesSimple(token: string, idx: PasteIndex): ResolvedSpecies | null {
  const clean = token.trim();
  if (!clean) return null;

  // 1. 直接中文全名匹配
  const directZh = idx.byNameZh.get(clean);
  if (directZh) return directZh;

  // 2. 中文「六尾（阿罗拉）」/「六尾-阿罗拉」/「阿罗拉六尾」
  const zhNorm = clean
    .replace(/[（）]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const normZhHit = idx.byNameZh.get(zhNorm);
  if (normZhHit) return normZhHit;

  for (const [zhRegion, enSuffix] of REGION_ZH_PREFIXES) {
    if (zhNorm.startsWith(zhRegion)) {
      const rest = zhNorm.slice(zhRegion.length).replace(/^[-·\s]+/, "");
      const base = idx.byNameZh.get(rest);
      if (base) {
        const regHit = findRegionalFormBySpecies(base, enSuffix, idx);
        if (regHit) return regHit;
      }
    }
    if (zhNorm.endsWith(zhRegion)) {
      const rest = zhNorm.slice(0, zhNorm.length - zhRegion.length).replace(/[-·\s]+$/, "");
      const base = idx.byNameZh.get(rest);
      if (base) {
        const regHit = findRegionalFormBySpecies(base, enSuffix, idx);
        if (regHit) return regHit;
      }
    }
  }

  // 3. Showdown ID（支持 Vulpix-Alola / Urshifu-Rapid-Strike / Ogerpon-Wellspring / Tauros-Paldea-Blaze / Indeedee-F）
  const sdKey = pokeApiIdentifierToShowdownId(clean);
  if (sdKey) {
    const hit = idx.byShowdownId.get(sdKey);
    if (hit) return hit;
  }
  const stripped = stripKey(clean);
  if (stripped) {
    const hit = idx.byShowdownId.get(stripped);
    if (hit) return hit;
  }
  return null;
}

function findRegionalFormBySpecies(
  base: ResolvedSpecies,
  enSuffix: string,
  idx: PasteIndex,
): ResolvedSpecies | null {
  for (const [key, val] of idx.byShowdownId.entries()) {
    if (val.speciesId === base.speciesId && key.endsWith(enSuffix)) {
      return val;
    }
  }
  return null;
}

function resolveItem(raw: string, idx: PasteIndex): string | null {
  const clean = raw.trim();
  if (!clean) return "";
  if (idx.itemByKey.has(clean)) return idx.itemByKey.get(clean)!;
  const k = stripKey(clean);
  if (k && idx.itemByKey.has(k)) return idx.itemByKey.get(k)!;
  return null;
}

function resolveAbility(raw: string, idx: PasteIndex): string | null {
  const clean = raw.trim();
  if (!clean) return "";
  if (idx.abilityZhSet.has(clean)) return clean;
  const k = stripKey(clean);
  if (k && hasOwn(EN_ABILITY_ZH, k)) {
    const zh = EN_ABILITY_ZH[k]!;
    if (idx.abilityZhSet.has(zh)) return zh;
  }
  return null;
}

function resolveMove(raw: string, idx: PasteIndex): { id: number; nameZh: string } | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (idx.moveByKey.has(clean)) return idx.moveByKey.get(clean)!;
  if (hasOwn(MOVE_ZH_ALIASES, clean)) {
    const aliased = MOVE_ZH_ALIASES[clean]!;
    if (idx.moveByKey.has(aliased)) return idx.moveByKey.get(aliased)!;
  }
  const k = stripKey(clean);
  if (k && idx.moveByKey.has(k)) return idx.moveByKey.get(k)!;
  return null;
}

function resolveTeraType(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (VALID_TYPE_ZH.has(clean)) return clean;
  const k = stripKey(clean);
  if (k && hasOwn(REVERSE_TYPE_ZH, k)) return REVERSE_TYPE_ZH[k]!;
  return null;
}

function parseStatSpread(line: string, fallback: number): Record<string, number> {
  const out: Record<string, number> = {
    hp: fallback,
    atk: fallback,
    def: fallback,
    spa: fallback,
    spd: fallback,
    spe: fallback,
  };
  const parts = line.split(/[/、,，]/);
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    // 兼容 "252 Atk" 与 "Atk 252" / "252物攻"
    const m1 = trimmed.match(/^(\d+)\s*([A-Za-z一-鿿.]+)$/);
    const m2 = trimmed.match(/^([A-Za-z一-鿿.]+)\s*(\d+)$/);
    let numStr: string;
    let statStr: string;
    if (m1) {
      numStr = m1[1] || "";
      statStr = m1[2] || "";
    } else if (m2) {
      statStr = m2[1] || "";
      numStr = m2[2] || "";
    } else {
      continue;
    }
    const statKeyRaw = statStr.trim().toLowerCase().replace(/\./g, "");
    const mapped = STAT_TOKEN_MAP[statKeyRaw];
    const num = parseInt(numStr, 10);
    if (mapped && Number.isFinite(num)) {
      out[mapped] = num;
    }
  }
  return out;
}

function resolveNatureToken(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  for (const key of Object.keys(NATURE_ZH)) {
    if (key.toLowerCase() === lower) return key.toLowerCase();
  }
  if (hasOwn(ZH_NATURE_ID, clean)) return ZH_NATURE_ID[clean]!;
  return null;
}

function parseSingleBlock(
  block: string,
  idx: PasteIndex,
): {
  candidate: CalcPasteCandidate | null;
  error: string | null;
} {
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { candidate: null, error: null };

  const header = lines[0]!;
  const atIdx = header.indexOf("@");
  const speciesPart = (atIdx >= 0 ? header.slice(0, atIdx) : header).trim();
  const itemPart = (atIdx >= 0 ? header.slice(atIdx + 1) : "").trim();

  const sp = resolveSpeciesToken(speciesPart, idx);
  if (!sp) {
    return { candidate: null, error: `未识别宝可梦：「${speciesPart || header}」` };
  }

  const warnings: string[] = [];
  let item: string | undefined;
  if (itemPart) {
    const resolvedItem = resolveItem(itemPart, idx);
    if (resolvedItem !== null) {
      item = resolvedItem;
    } else {
      warnings.push(`未识别道具：${itemPart}`);
    }
  }

  let ability: string | undefined;
  let level: number | undefined;
  let teraType: string | undefined;
  let nature: string | undefined;
  let evs: Record<string, number> | undefined;
  let ivs: Record<string, number> | undefined;
  const moveNames: string[] = [];
  const moveIds: number[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^[-•]\s*/.test(line)) {
      if (moveIds.length >= 4) continue;
      const moveRaw = line.replace(/^[-•]\s*/, "").trim();
      const mv = resolveMove(moveRaw, idx);
      if (mv) {
        moveNames.push(mv.nameZh);
        moveIds.push(mv.id);
      } else if (moveRaw) {
        warnings.push(`未识别招式：${moveRaw}`);
      }
      continue;
    }

    const colonMatch = line.match(/^([^:：]+)[:：]\s*(.*)$/);
    if (colonMatch) {
      const k = (colonMatch[1] || "").trim().toLowerCase();
      const v = (colonMatch[2] || "").trim();
      if (k === "ability" || k === "特性") {
        const ab = resolveAbility(v, idx);
        if (ab !== null) ability = ab;
        else if (v) warnings.push(`未识别特性：${v}`);
      } else if (k === "level" || k === "等级") {
        const n = parseInt(v, 10);
        if (Number.isFinite(n)) level = Math.max(1, Math.min(100, n));
      } else if (k === "tera type" || k === "太晶属性" || k === "太晶") {
        const tt = resolveTeraType(v);
        if (tt) teraType = tt;
        else if (v) warnings.push(`未识别太晶属性：${v}`);
      } else if (k === "evs" || k === "努力值") {
        evs = normalizeEvs(parseStatSpread(v, 0));
      } else if (k === "ivs" || k === "个体值") {
        ivs = normalizeIvs(parseStatSpread(v, 31));
      } else if (k === "nature" || k === "性格") {
        const nat = resolveNatureToken(v);
        if (nat) nature = nat;
        else if (v) warnings.push(`未识别性格：${v}`);
      }
      continue;
    }

    const natLine = line.match(/^([A-Za-z]+)\s+Nature$/i);
    if (natLine) {
      const nat = resolveNatureToken(natLine[1] || "");
      if (nat) nature = nat;
      else warnings.push(`未识别性格：${line}`);
    }
  }

  const draft: Omit<PendingCalcDraft, "side" | "createdAt"> = {
    speciesId: sp.speciesId,
    formId: sp.formId,
    level: level ?? 50,
    nature: nature ?? "hardy",
    evs: evs ?? normalizeEvs(),
    ivs: ivs ?? normalizeIvs(),
    ability,
    item,
    teraType,
    moves: moveNames.length > 0 ? moveNames : undefined,
    moveIds: moveIds.length > 0 ? moveIds : undefined,
  };

  return {
    candidate: {
      label: formatCandidateLabel(sp),
      draft,
      warnings,
    },
    error: null,
  };
}

/** 解析 1 只或多只 Showdown 英文 / 简中 PokePaste 配置块（纯离线，零引擎依赖）。 */
export async function parseShowdownPasteForCalc(text: string): Promise<CalcPasteParseResult> {
  const trimmed = (text || "").trim();
  if (!trimmed) {
    return { items: [], errors: ["请输入至少一只宝可梦的配置文本"] };
  }
  const idx = await loadPasteIndex();
  const blocks = trimmed
    .split(/\r?\n\s*\r?\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  const items: CalcPasteCandidate[] = [];
  const errors: string[] = [];
  for (const block of blocks) {
    const res = parseSingleBlock(block, idx);
    if (res.candidate) items.push(res.candidate);
    if (res.error) errors.push(res.error);
  }
  return { items, errors };
}

/** 将队伍库中保存的 PokemonSet（StoredTeamEntry.sets 元素）转为计算器草稿候选。 */
export async function storedSetToCalcCandidate(
  set: Record<string, unknown>,
): Promise<CalcPasteCandidate | null> {
  const speciesRaw = typeof set.species === "string" ? set.species.trim() : "";
  if (!speciesRaw) return null;
  const idx = await loadPasteIndex();
  const sp = resolveSpeciesToken(speciesRaw, idx);
  if (!sp) return null;

  const warnings: string[] = [];
  let item: string | undefined;
  if (typeof set.item === "string" && set.item.trim()) {
    const hit = resolveItem(set.item, idx);
    if (hit !== null) item = hit;
    else warnings.push(`未识别道具：${set.item}`);
  }

  let ability: string | undefined;
  if (typeof set.ability === "string" && set.ability.trim()) {
    const hit = resolveAbility(set.ability, idx);
    if (hit !== null) ability = hit;
    else warnings.push(`未识别特性：${set.ability}`);
  }

  let teraType: string | undefined;
  if (typeof set.teraType === "string" && set.teraType.trim()) {
    const hit = resolveTeraType(set.teraType);
    if (hit) teraType = hit;
    else warnings.push(`未识别太晶属性：${set.teraType}`);
  }

  const moveNames: string[] = [];
  const moveIds: number[] = [];
  if (Array.isArray(set.moves)) {
    for (const rawMove of set.moves.slice(0, 4)) {
      if (typeof rawMove !== "string" || !rawMove.trim()) continue;
      const mv = resolveMove(rawMove, idx);
      if (mv) {
        moveNames.push(mv.nameZh);
        moveIds.push(mv.id);
      } else {
        warnings.push(`未识别招式：${rawMove}`);
      }
    }
  }

  const levelRaw = typeof set.level === "number" ? set.level : Number(set.level);
  const level = Number.isFinite(levelRaw) ? Math.max(1, Math.min(100, Math.round(levelRaw))) : 50;
  const nature = typeof set.nature === "string" ? normalizeNatureForCalc(set.nature) : "hardy";
  const evs =
    set.evs && typeof set.evs === "object"
      ? normalizeEvs(set.evs as Record<string, number>)
      : normalizeEvs();
  const ivs =
    set.ivs && typeof set.ivs === "object"
      ? normalizeIvs(set.ivs as Record<string, number>)
      : normalizeIvs();

  return {
    label: formatCandidateLabel(sp),
    draft: {
      speciesId: sp.speciesId,
      formId: sp.formId,
      level,
      nature,
      evs,
      ivs,
      ability,
      item,
      teraType,
      moves: moveNames.length > 0 ? moveNames : undefined,
      moveIds: moveIds.length > 0 ? moveIds : undefined,
    },
    warnings,
  };
}
