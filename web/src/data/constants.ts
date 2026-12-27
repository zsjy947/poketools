/**
 * 领域常量单源（UI 面向的枚举/标签/配色/属性/性格表）：
 * 此前 data/api.ts、data/index.ts、team/showdown.ts、components/shared.tsx 多处各持副本，
 * 统一收敛于此；data/api.ts、data/index.ts、team/showdown.ts 转为 re-export 维持既有路径。
 */

export const TYPE_LIST = [
  "一般",
  "火",
  "水",
  "电",
  "草",
  "冰",
  "格斗",
  "毒",
  "地面",
  "飞行",
  "超能力",
  "虫",
  "岩石",
  "幽灵",
  "龙",
  "恶",
  "钢",
  "妖精",
];

export const TYPE_ZH: Record<string, string> = {
  Normal: "一般",
  Fire: "火",
  Water: "水",
  Electric: "电",
  Grass: "草",
  Ice: "冰",
  Fighting: "格斗",
  Poison: "毒",
  Ground: "地面",
  Flying: "飞行",
  Psychic: "超能力",
  Bug: "虫",
  Rock: "岩石",
  Ghost: "幽灵",
  Dragon: "龙",
  Dark: "恶",
  Steel: "钢",
  Fairy: "妖精",
};

export const STAT_KEYS = ["hp", "atk", "def", "spa", "spd", "spe"] as const;
export type StatKey = (typeof STAT_KEYS)[number];

export const STAT_ZH: Record<string, string> = {
  hp: "HP",
  atk: "攻击",
  def: "防御",
  spa: "特攻",
  spd: "特防",
  spe: "速度",
};

export const EV_NAMES: Record<string, string> = {
  hp: "HP",
  atk: "攻击",
  def: "防御",
  spa: "特攻",
  spd: "特防",
  spe: "速度",
};

/** 25 种性格官方简中名（严格对齐 public/data/tables/natures.json，单源权威） */
export const NATURE_ZH: Record<string, string> = {
  Adamant: "固执",
  Bashful: "害羞",
  Bold: "大胆",
  Brave: "勇敢",
  Calm: "温和",
  Careful: "慎重",
  Docile: "坦率",
  Gentle: "温顺",
  Hardy: "勤奋",
  Hasty: "急躁",
  Impish: "淘气",
  Jolly: "爽朗",
  Lax: "乐天",
  Lonely: "怕寂寞",
  Mild: "慢吞吞",
  Modest: "内敛",
  Naive: "天真",
  Naughty: "顽皮",
  Quiet: "冷静",
  Quirky: "浮躁",
  Rash: "马虎",
  Relaxed: "悠闲",
  Sassy: "自大",
  Serious: "认真",
  Timid: "胆小",
};

/** 性格简中名 → 小写 identifier（由 NATURE_ZH 派生，零手工重复） */
export const ZH_NATURE_ID: Record<string, string> = Object.fromEntries(
  Object.entries(NATURE_ZH).map(([en, zh]) => [zh, en.toLowerCase()]),
);

export const POWER_LIST = [
  "蛋蛋力",
  "遭遇力",
  "闪光力",
  "捕获力",
  "大大力",
  "小小力",
  "经验力",
  "掉物力",
  "团战力",
  "称号力",
];

export const POWER_COLORS: Record<string, string> = {
  蛋蛋力: "#f6a5c8",
  遭遇力: "#7bc86c",
  闪光力: "#f2d24b",
  捕获力: "#e8834a",
  大大力: "#e05a5a",
  小小力: "#6fc7e8",
  经验力: "#8f7ff0",
  掉物力: "#63b0a2",
  团战力: "#5a9be0",
  称号力: "#c8a2d8",
};
