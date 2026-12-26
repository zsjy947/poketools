/* 版本主题色、形态标签与文本格式化纯函数（自 components/shared.tsx 拆出） */

/* ---- 版本主题色 / 形态标签 ---- */
const VERSION_COLORS: Record<string, string> = {
  剑: "#3a6fd8",
  "剑·扩展票": "#3a6fd8",
  盾: "#d0392e",
  "盾·扩展票": "#d0392e",
  "剑/盾": "#4a5b82",
  "剑/盾·扩展票": "#4a5b82",
  晶灿钻石: "#1fa9a0",
  明亮珍珠: "#d76aa8",
  "晶灿钻石/明亮珍珠": "#7b8bb0",
  朱: "#e3342f",
  "朱·零之秘宝": "#e3342f",
  紫: "#8a3fd0",
  "紫·零之秘宝": "#8a3fd0",
  "朱/紫": "#a04d7a",
  "朱/紫·零之秘宝": "#a04d7a",
  洗翠: "#3f8f7d",
  "传说 阿尔宙斯": "#3f8f7d",
  "Z-A": "#c99a1e",
  "传说 Z-A": "#c99a1e",
  "Z-A·异次元": "#c99a1e",
  "晶钻/明珍": "#7b8bb0",
};
export function versionColor(label: string): string {
  if (!label) return "#909399";
  if (VERSION_COLORS[label]) return VERSION_COLORS[label]!;
  if (label.startsWith("剑")) return VERSION_COLORS["剑"]!;
  if (label.startsWith("盾")) return VERSION_COLORS["盾"]!;
  if (label.startsWith("朱")) return VERSION_COLORS["朱"]!;
  if (label.startsWith("紫")) return VERSION_COLORS["紫"]!;
  if (label.startsWith("晶灿") || label.startsWith("晶钻")) return VERSION_COLORS["晶灿钻石"]!;
  if (label.startsWith("明亮") || label.startsWith("明珍")) return VERSION_COLORS["明亮珍珠"]!;
  return "#909399";
}

const FORM_LABEL_ZH: Record<string, string> = {
  // 代欧奇希斯 / 结草贵妇 / 谢米 / 洛托姆 / 飘浮泡泡
  attack: "攻击形态",
  defense: "防御形态",
  speed: "速度形态",
  sky: "天空形态",
  heat: "加热",
  wash: "清洗",
  frost: "结冰",
  fan: "旋转",
  mow: "切割",
  sunny: "晴天",
  rainy: "雨水",
  snowy: "雪云",
  sandy: "砂土蓑衣",
  trash: "垃圾蓑衣",
  // 达摩狒狒 / 美洛耶塔 / 南瓜精 / 超能妙喵 / 野蛮鲈鱼 / 骑拉帝纳
  zen: "达摩模式",
  pirouette: "舞步形态",
  small: "小",
  large: "大",
  super: "特大",
  female: "雌性",
  male: "雄性",
  "blue-striped": "蓝条纹",
  "white-striped": "白条纹",
  origin: "起源形态",
  altered: "别种形态",
  // 霸主宝可梦
  totem: "霸主",
  "totem-alola": "霸主（阿罗拉）",
  "totem-disguised": "霸主（化形）",
  "totem-busted": "霸主（现形）",
  // 帽子/扮相皮卡丘（对照 52poke）
  "alola-cap": "阿罗拉帽子",
  "original-cap": "初代帽子",
  "hoenn-cap": "丰缘帽子",
  "sinnoh-cap": "神奥帽子",
  "unova-cap": "合众帽子",
  "kalos-cap": "卡洛斯帽子",
  "partner-cap": "搭档帽子",
  "world-cap": "世界帽子",
  cosplay: "扮相",
  "rock-star": "摇滚明星",
  belle: "贵妇",
  "pop-star": "流行明星",
  phd: "博士",
  libre: "摔跤手",
  "spiky-eared": "刺刺耳",
  // 基格尔德 / 玛机雅娜 / 岩狗狗 / 奈克洛兹玛
  "10-power-construct": "10%形态（群聚变形）",
  "50-power-construct": "50%形态（群聚变形）",
  original: "500年前的颜色",
  "own-tempo": "我行我素",
  dawn: "拂晓之翼",
  // 小陨星（流星/核心七色）
  "orange-meteor": "流星（橙）",
  "yellow-meteor": "流星（黄）",
  "green-meteor": "流星（绿）",
  "blue-meteor": "流星（浅蓝）",
  "indigo-meteor": "流星（蓝）",
  "violet-meteor": "流星（紫）",
  red: "核心（红）",
  orange: "核心（橙）",
  yellow: "核心（黄）",
  green: "核心（绿）",
  blue: "核心（浅蓝）",
  indigo: "核心（蓝）",
  violet: "核心（紫）",
  // 米立龙 / 怒鹦哥 / 故勒顿 / 太乐巴戈斯 / 斯魔茶 / 来悲粗茶 / 超能妙喵 Mega
  droopy: "下垂姿势",
  stretchy: "平挺姿势",
  "blue-plumage": "蓝羽毛",
  "yellow-plumage": "黄羽毛",
  "white-plumage": "白羽毛",
  "limited-build": "限制形态",
  "sprinting-build": "疾驰形态",
  "swimming-build": "游泳形态",
  "gliding-build": "滑翔形态",
  terastal: "太晶形态",
  stellar: "星晶形态",
  "mega-male": "超级进化（雄性）",
  "mega-female": "超级进化（雌性）",
  artisan: "高档货",
  masterpiece: "杰作之形",
  // 未知图腾 / 樱花儿 / 海兔兽 / 阿尔宙斯 / 盖诺赛克特
  exclamation: "！字形",
  sunshine: "晴天形态",
  east: "东海",
  unknown: "未知属性",
  douse: "水流卡带",
  shock: "闪电卡带",
  burn: "火焰卡带",
  chill: "冰冻卡带",
  // 多丽米亚 9 种造型
  heart: "心形造型",
  star: "星形造型",
  diamond: "菱形造型",
  debutante: "淑女造型",
  matron: "贵妇造型",
  dandy: "绅士造型",
  "la-reine": "女王造型",
  kabuki: "歌舞伎造型",
  pharaoh: "国王造型",
  // 银伴战兽属性形态
  fighting: "格斗属性",
  flying: "飞行属性",
  poison: "毒属性",
  ground: "地面属性",
  rock: "岩石属性",
  bug: "虫属性",
  ghost: "幽灵属性",
  steel: "钢属性",
  grass: "草属性",
  psychic: "超能力属性",
  dragon: "龙属性",
  dark: "恶属性",
  fairy: "妖精属性",
};
export function formDisplayName(f: any): string {
  if (!f) return "";
  const label = f.form_label || "";
  if (label && /[\u4e00-\u9fff]/.test(label)) return label;
  return FORM_LABEL_ZH[label] || label;
}

/** 性别比例文本：PokeAPI gender_rate 为雌性占 1/8 份数，-1 为无性别 */
export function genderRatioText(rate: number | null | undefined): string {
  if (rate == null) return "";
  if (rate < 0) return "无性别";
  if (rate === 0) return "♂ 100%";
  if (rate === 8) return "♀ 100%";
  const female = (rate / 8) * 100;
  const male = 100 - female;
  const fmt = (n: number) => (Number.isInteger(n) ? `${n}%` : `${n.toFixed(1)}%`);
  return `♂ ${fmt(male)} / ♀ ${fmt(female)}`;
}

/** 种族值条语义分档色（柔和易区分强弱项） */
export function statBarColor(v?: number): string {
  const n = v || 0;
  if (n < 60) return "#e57373";
  if (n < 90) return "#f0a44b";
  if (n < 120) return "#4cb87b";
  return "#4b8be8";
}

/* ---- 工具 ---- */
export function versionChip(label: string): string {
  if (!label) return "";
  if (label.includes("扩展票")) return "扩展票";
  if (label.includes("零之秘宝")) return "零之秘宝";
  if (label.includes("异次元")) return "异次元";
  if (["剑", "盾", "朱", "紫"].includes(label)) return label;
  return "";
}
export function chipClass(label: string): string {
  return label.includes("扩展票") || label.includes("零之秘宝") || label.includes("异次元")
    ? "dlc"
    : "ver";
}

export function koTextFromKo(ko: any): string {
  if (!ko) return "";
  const p = ko.probs || {};
  const p1 = p["1"] || 0,
    p2 = p["2"] || 0,
    p4 = p["4"] || 0;
  if (p1 >= 100) return "1 回合击倒（确定）";
  if (p1 > 0) return `${Math.round(p1)}% 1 回合击倒`;
  if (p2 >= 100) return "2 回合内击倒（确定）";
  if (p2 > 0) return `${Math.round(p2)}% 2 回合内击倒`;
  if (p4 >= 100) return "4 回合内击倒（确定）";
  if (p4 > 0) return `${Math.round(p4)}% 4 回合内击倒`;
  return "4 回合内无法击倒";
}
