/**
 * 回合分组日志（Showdown 式）：以 |turn|n 为锚点把协议日志切成回合块，
 * 回合头 + 阵营徽章 + 语义图标/配色渲染；BattleView 实时区与 RecordsPage/回放器共用。
 * renderLine/LogLine 系渲染函数自 BattleView 提取至此（唯一实现）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { zhLine, STATUS_ZH, TYPE_ZH } from "../data";
import { STAT_BOOST_ZH } from "./field";

export interface TurnGroup {
  /** 回合号；null = 开局段（回合 1 之前的换人提示/规则行） */
  turn: number | null;
  lines: string[];
}

/** 以 |turn|n 为锚点分组；保留原始行序，pre 段归第 0 组。纯函数可单测。 */
export function turnGroups(lines: string[]): TurnGroup[] {
  const out: TurnGroup[] = [];
  let cur: TurnGroup = { turn: null, lines: [] };
  for (const line of lines) {
    const m = /^\|turn\|(\d+)/.exec(line);
    if (m) {
      if (cur.lines.length || out.length === 0) out.push(cur);
      cur = { turn: Number(m[1]), lines: [] };
    } else {
      cur.lines.push(line);
    }
  }
  out.push(cur);
  // 末组可能为空（日志恰好以 |turn|n 结尾、行动尚未发生）——保留空组以显示回合头
  return out;
}

/** 日志不渲染的协议噪音（连接/元数据/动画同步行；裸 p1/p2 系 sideupdate 残行用正则） */
const LOG_HIDDEN = new Set([
  "player",
  "seed",
  "rated",
  "start",
  "clearpoke",
  "poke",
  "teampreview",
  "t:",
  "gametype",
  "gen",
  "format",
  "tier",
  "uptime",
  "upkeep",
  "split",
  "tee",
  "view",
  "c",
  "chat",
  "j",
  "l",
  "prompt",
  "inactiveoff",
  "-anim",
  "-nothing",
  "-combine",
  "-center",
  // 服务器 UI 注入指令（OTS 请求按钮等）：整段是 HTML，非战斗叙事，
  // 渲染出来即原始标签文本（曾把场地 ticker 撑到 1600px+）
  "uhtml",
  "uhtmlchange",
  "html",
]);
const LOG_HIDDEN_RE = /^p[12]( \d+)?$/;

export function LogLine(props: { line: string }): JSX.Element | null {
  const { line } = props;
  // 战斗事件行一律以 | 开头；无前缀的裸行是流帧残留（挑战按钮/帧头等），不渲染
  if (!line.startsWith("|")) return null;
  const parts = line.split("|");
  const kind = parts[1] ?? "";
  if (LOG_HIDDEN.has(kind) || LOG_HIDDEN_RE.test(kind)) return null;
  // raw 行里的服务端交互控件（OTS 请求按钮等）不进日志
  if (kind === "raw" && /<button|otsrequest/i.test(line)) return null;
  const text = zhLine(renderLine(kind, parts.slice(2)));
  if (!text) return null;
  return <div className={"log-line log-" + kind.replace(/[^a-z-]/g, "")}>{text}</div>;
}

/** 协议 ident（"p1a: Garchomp" / "p1: 阵营 A"）去掉槽位前缀，只留可读名（zhLine 再翻专名） */
function who(ident: string | undefined): string {
  return (ident ?? "").replace(/^p[12][ab]?: /, "");
}

/** 从协议 ident 提取阵营（p1 / p2） */
export function identSide(ident: string | undefined): "p1" | "p2" | undefined {
  if (!ident) return undefined;
  if (/^p1(?:[ab]?:|$| )/.test(ident)) return "p1";
  if (/^p2(?:[ab]?:|$| )/.test(ident)) return "p2";
  return undefined;
}

/** 最近一条可渲染日志的中文文本（场地 ticker 用，复用日志渲染规则） */
export function lastLogText(logTail: string[]): string {
  for (let i = logTail.length - 1; i >= 0; i--) {
    const line = logTail[i]!;
    if (!line.startsWith("|")) continue;
    const parts = line.split("|");
    const kind = parts[1] ?? "";
    if (LOG_HIDDEN.has(kind) || LOG_HIDDEN_RE.test(kind)) continue;
    if (kind === "raw" && /<button|otsrequest/i.test(line)) continue;
    const t = zhLine(renderLine(kind, parts.slice(2)));
    if (t) return t;
  }
  return "";
}

/** 解析协议附加段中的 `[from] ...` 来源文本（如 `[from] brn` / `[from] item: Leftovers`） */
function parseFromTag(extraParts: string[]): string {
  const fromSeg = extraParts.find((s) => s.startsWith("[from] "));
  if (!fromSeg) return "";
  const raw = fromSeg.slice("[from] ".length).trim();
  if (!raw) return "";
  if (FROM_ZH[raw]) return FROM_ZH[raw]!;
  if (raw.startsWith("item:")) {
    const name = raw.slice("item:".length).trim();
    return FROM_ZH[raw] ?? `道具「${name}」`;
  }
  if (raw.startsWith("ability:")) {
    const name = raw.slice("ability:".length).trim();
    return FROM_ZH[raw] ?? `特性「${name}」`;
  }
  if (raw.startsWith("move:")) {
    const name = raw.slice("move:".length).trim();
    return FROM_ZH[name] ?? EFFECT_ZH[name] ?? name;
  }
  return EFFECT_ZH[raw] ?? FIELD_ZH[raw] ?? raw;
}

/** 剥离 `move: ` / `ability: ` / `item: ` 前缀并转中文 */
function zhEffect(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (EFFECT_ZH[trimmed]) return EFFECT_ZH[trimmed]!;
  if (FIELD_ZH[trimmed]) return FIELD_ZH[trimmed]!;
  const stripped = trimmed.replace(/^(?:move|ability|item):\s*/i, "");
  if (EFFECT_ZH[stripped]) return EFFECT_ZH[stripped]!;
  if (FIELD_ZH[stripped]) return FIELD_ZH[stripped]!;
  // 灭亡之歌倒数（perish3/perish2/perish1/perish0）
  const perish = /^perish(\d)$/i.exec(stripped);
  if (perish) return `灭亡倒数 ${perish[1]}`;
  return zhFieldText(stripped);
}

export function renderLine(kind: string, p: string[]): string {
  const clean = (s: string | undefined) =>
    (s ?? "").replace(/\\n/g, " ").replace(/\n/g, " ").trim();
  switch (kind) {
    case "turn":
      return `第 ${p[0]} 回合`;
    case "-ability":
      return `${who(p[0])} 的特性「${p[1] ?? ""}」发动了！`;
    case "move":
      return `${who(p[0])} 使用了 ${p[1]}！`;
    case "switch":
    case "drag":
      return kind === "drag"
        ? `${who(p[0])} 被强制换上场了！`
        : `${who(p[0])}，就决定是你了！（${p[1]}）`;
    case "replace":
      return `${who(p[0])} 的幻觉解除了！（真实形态：${(p[1] ?? "").split(",")[0]}）`;
    case "swap":
      return `${who(p[0])} 交换了场上的站位！`;
    case "damage":
    case "-damage": {
      const from = parseFromTag(p.slice(2));
      const suffix = from ? `（${from}）` : "";
      return p[1]
        ? `${who(p[0])} 受到了伤害（${p[1]}）${suffix}`
        : `${who(p[0])} 受到了伤害${suffix}。`;
    }
    case "heal":
    case "-heal": {
      const from = parseFromTag(p.slice(2));
      const suffix = from ? `（${from}）` : "";
      return p[1]
        ? `${who(p[0])} 回复了 HP（${p[1]}）${suffix}`
        : `${who(p[0])} 回复了 HP${suffix}。`;
    }
    case "-sethp":
      return `${who(p[0])} 的 HP 变为 ${p[1] ?? "?"}。`;
    case "faint":
      return `${who(p[0])} 倒下了！`;
    case "win":
      return `🎉 ${p[0]} 获胜！`;
    case "tie":
      return "平局。";
    case "mega":
    case "-mega":
      return `${who(p[0])} 超级进化成了 ${p[1]}！`;
    case "-primal":
      return `${who(p[0])} 原始回归了！`;
    case "terastallize":
    case "-terastallize": {
      const tZh = TYPE_ZH[p[1] ?? ""] ?? (p[1] === "Stellar" ? "星晶" : (p[1] ?? ""));
      return `${who(p[0])} 太晶化为「${tZh}」属性！`;
    }
    case "max":
    case "-max":
      return `${who(p[0])} 极巨化了！`;
    case "zpower":
    case "-zpower":
    case "zmove":
    case "-zmove":
      return `${who(p[0])} 汇聚了 Z 力量！`;
    case "weather":
    case "-weather": {
      if (p[0] === "none") return "天气恢复了平静。";
      const upkeep = p.includes("[upkeep]");
      const wZh = zhFieldText(p[0] ?? "");
      if (upkeep) return `${wZh}仍在持续。`;
      const from = parseFromTag(p.slice(1));
      return from ? `天气变为${wZh}！（${from}）` : `天气变为${wZh}！`;
    }
    case "-fieldstart":
    case "fieldstart": {
      const from = parseFromTag(p.slice(1));
      const fZh = zhEffect(p[0]);
      return from ? `场地变为${fZh}！（${from}）` : `场地效果展开：${fZh}！`;
    }
    case "-fieldend":
    case "fieldend":
      return `${zhEffect(p[0])}的效果结束了。`;
    case "-sidestart": {
      const sideName = who(p[0]);
      const prefix = !sideName
        ? ""
        : sideName.endsWith("方") || /^阵营\s*[AB]$/i.test(sideName)
          ? `${sideName} `
          : `${sideName}方`;
      return `${prefix}展开了${zhEffect(p[1])}！`;
    }
    case "-sideend": {
      const sideName = who(p[0]);
      const prefix = !sideName
        ? ""
        : sideName.endsWith("方") || /^阵营\s*[AB]$/i.test(sideName)
          ? `${sideName} 的`
          : `${sideName}方的`;
      return `${prefix}${zhEffect(p[1])}结束了。`;
    }
    case "-start": {
      const eff = p[1] ?? "";
      if (eff === "typechange" && p[2]) {
        const types = p[2]
          .split("/")
          .map((t) => TYPE_ZH[t.trim()] ?? t.trim())
          .join("/");
        return `${who(p[0])} 的属性变成了${types}！`;
      }
      if (eff === "Dynamax" || eff === "Gmax") {
        return `${who(p[0])} 极巨化了！`;
      }
      return `${who(p[0])} 获得了「${zhEffect(eff)}」状态！`;
    }
    case "-end": {
      const eff = p[1] ?? "";
      if (eff === "Dynamax" || eff === "Gmax") return `${who(p[0])} 的极巨化结束了。`;
      if (eff === "Substitute") return `${who(p[0])} 的替身消失了！`;
      return `${who(p[0])} 的「${zhEffect(eff)}」结束了。`;
    }
    case "-singleturn":
    case "-singlemove":
      return `${who(p[0])} 发动了「${zhEffect(p[1])}」！`;
    case "-activate": {
      const eff = p[1] ?? "";
      if (eff === "move: Protect") return `${who(p[0])} 守住了自己！`;
      if (eff === "confusion") return `${who(p[0])} 陷入了混乱…`;
      return `${who(p[0])} 触发了「${zhEffect(eff)}」！`;
    }
    case "-boost":
      return `${who(p[0])} 的${STAT_BOOST_ZH[p[1] ?? ""] ?? p[1] ?? "能力"}提升了！（+${p[2]}）`;
    case "-unboost":
      return `${who(p[0])} 的${STAT_BOOST_ZH[p[1] ?? ""] ?? p[1] ?? "能力"}下降了！（-${p[2]}）`;
    case "-setboost":
      return `${who(p[0])} 的${STAT_BOOST_ZH[p[1] ?? ""] ?? p[1] ?? "能力"}变化为 ${p[2] ?? ""} 级！`;
    case "-clearallboost":
      return "场上所有宝可梦的能力变化重置了！";
    case "-clearboost":
      return `${who(p[0])} 的能力变化重置了！`;
    case "-clearnegativeboost":
      return `${who(p[0])} 消除了能力下降！`;
    case "-copyboost":
      return `${who(p[0])} 复制了 ${who(p[1])} 的能力变化！`;
    case "-swapboost":
      return `${who(p[0])} 与 ${who(p[1])} 交换了能力变化！`;
    case "-invertboost":
      return `${who(p[0])} 的能力变化反转了！`;
    case "-item": {
      const from = parseFromTag(p.slice(2));
      return from
        ? `${who(p[0])} 获得了道具「${p[1] ?? ""}」（${from}）`
        : `${who(p[0])} 的道具「${p[1] ?? ""}」显现了！`;
    }
    case "-enditem": {
      if (p.includes("[eat]")) return `${who(p[0])} 吃掉了「${p[1] ?? ""}」！`;
      const from = parseFromTag(p.slice(2));
      return from
        ? `${who(p[0])} 失去了道具「${p[1] ?? ""}」（${from}）`
        : `${who(p[0])} 消耗了道具「${p[1] ?? ""}」！`;
    }
    case "-prepare":
      return `${who(p[0])} 正在积蓄力量…（${p[1] ?? ""}）`;
    case "-mustrecharge":
      return `${who(p[0])} 因反冲力下回合需要休息！`;
    case "-hits":
      return `命中了 ${p[1] ?? "?"} 次！`;
    case "-supereffective":
      return "效果绝佳！";
    case "-resisted":
      return "效果不太好…";
    case "-immune": {
      const from = parseFromTag(p.slice(1));
      return from
        ? `对 ${who(p[0])} 没有效果…（${from}）`
        : p[0]
          ? `对 ${who(p[0])} 没有效果…`
          : "没有效果…";
    }
    case "-miss":
      return p[1] ? `${who(p[1])} 避开了攻击！` : `${who(p[0])} 的攻击没有命中！`;
    case "-fail": {
      const reason = p[1] ? `（${zhEffect(p[1])}）` : "";
      return `${who(p[0])} 的招式没有生效${reason}…`;
    }
    case "-block":
      return `${who(p[0])} 抵挡了攻击！（${zhEffect(p[1])}）`;
    case "-notarget":
      return "没有可以攻击的目标…";
    case "-crit":
      return "击中了要害！";
    case "-status":
      return `${who(p[0])} 陷入了${STATUS_ZH[p[1] ?? ""] ?? p[1] ?? "异常"}状态。`;
    case "-curestatus":
      return `${who(p[0])} 的${STATUS_ZH[p[1] ?? ""] ?? p[1] ?? "状态"}解除了。`;
    case "-cureteam":
      return `${who(p[0])} 治愈了全队的异常状态！`;
    case "-transform":
      return `${who(p[0])} 变身成了 ${who(p[1])}！`;
    case "-formechange":
    case "detailschange":
      return `${who(p[0])} 形态变化为 ${(p[1] ?? "").split(",")[0]}！`;
    case "cant": {
      // 无法行动原因（slp/par/frz/flinch/recharge/ability: X 等）
      const reason = p[1] ?? "";
      if (reason.startsWith("ability:")) {
        return `${who(p[0])} 因特性「${zhLine(reason.slice("ability:".length).trim())}」无法行动！`;
      }
      const CANT_ZH: Record<string, string> = {
        slp: "睡着了，无法行动！",
        par: "麻痹了，无法行动！",
        frz: "被冻住了，无法行动！",
        flinch: "因畏缩无法出招！",
        recharge: "力竭，本回合需要冷却！",
        nopp: "PP 耗尽，无法出招！",
        truant: "正在偷懒，无法行动！",
        focuspunch: "失去了集中力，无法出招！",
        shelltrap: "没有触发陷阱，出招失败！",
      };
      return `${who(p[0])} ${CANT_ZH[reason] ?? `无法行动！（${zhEffect(reason)}）`}`;
    }
    case "rule":
      return `规则：${zhFieldText(p[0] ?? "")}`;
    case "-hint":
    case "hint":
      return `提示：${zhFieldText(clean(p.join(" ")))}`;
    case "-message":
      return zhFieldText(clean(p.join(" ")));
    case "error":
      return `⚠ ${clean(p.join(" "))}`;
    default: {
      // 未覆盖事件：剥 ident 槽位前缀（p1a: X）与常见协议标记后拼接，避免协议残留混入可读日志
      const joined = clean(p.filter((x) => x && !x.startsWith("[silent]")).join(" "));
      return zhFieldText(joined.replace(/^p[12][ab]?: /, "").replace(/ p[12][ab]?: /g, " "));
    }
  }
}

/** `[from]` 伤害/回复来源映射 */
const FROM_ZH: Record<string, string> = {
  brn: "灼伤伤害",
  psn: "中毒伤害",
  tox: "剧毒伤害",
  Sandstorm: "沙暴伤害",
  Hail: "冰雹伤害",
  Recoil: "反作用力",
  drain: "吸取体力",
  confusion: "混乱自伤",
  "Leech Seed": "寄生种子",
  "Salt Cure": "盐腌伤害",
  "Stealth Rock": "隐形岩",
  Spikes: "撒菱",
  Curse: "诅咒伤害",
  "High Jump Kick": "飞膝踢反伤",
  "Jump Kick": "飞踢反伤",
  "Grassy Terrain": "青草场地",
  "Aqua Ring": "水流环",
  Ingrain: "扎根",
  "item: Life Orb": "生命宝珠反伤",
  "item: Rocky Helmet": "凸凸头盔反伤",
  "item: Leftovers": "吃剩的东西",
  "item: Black Sludge": "黑色污泥",
  "item: Sitrus Berry": "文柚果",
  "item: Shell Bell": "贝壳之铃",
  "item: Sticky Barb": "附着针",
  "item: Jaboca Berry": "嘉珍果",
  "item: Rowap Berry": "雾莲果",
  "ability: Rough Skin": "粗糙皮肤",
  "ability: Iron Barbs": "铁刺",
  "ability: Solar Power": "太阳之力",
  "ability: Dry Skin": "干燥皮肤",
  "ability: Poison Heal": "毒疗",
  "ability: Rain Dish": "雨盘",
  "ability: Ice Body": "冰冻之躯",
  "ability: Regenerator": "再生力",
  "ability: Volt Absorb": "蓄电",
  "ability: Water Absorb": "储水",
  "ability: Earth Eater": "食土",
  "ability: Aftermath": "引爆",
  "ability: Bad Dreams": "梦魇",
};

/** 常见 -start / -end / -singleturn / -activate 效果中文化 */
const EFFECT_ZH: Record<string, string> = {
  Substitute: "替身",
  confusion: "混乱",
  Taunt: "挑衅",
  Encore: "再来一次",
  Torment: "无理取闹",
  Disable: "定身法",
  "Leech Seed": "寄生种子",
  "Salt Cure": "盐腌",
  Protect: "守住",
  Detect: "看穿",
  "Wide Guard": "广域防守",
  "Quick Guard": "快速防守",
  "Crafty Shield": "戏法防守",
  "Mat Block": "掀榻榻米",
  "Max Guard": "极巨防壁",
  "Spiky Shield": "尖刺防守",
  "Baneful Bunker": "碉堡",
  "Burning Bulwark": "火焰守护",
  "Silk Trap": "线阱",
  "King's Shield": "王者盾牌",
  Obstruct: "拦堵",
  "Helping Hand": "帮助",
  "Follow Me": "看我嘛",
  "Rage Powder": "愤怒粉",
  "Focus Energy": "聚气",
  Endure: "挺住",
  Yawn: "哈欠",
  "Destiny Bond": "同命",
  Curse: "诅咒",
  "Aqua Ring": "水流环",
  Ingrain: "扎根",
  "Magnet Rise": "电磁飘浮",
  Stockpile: "蓄力",
  Charge: "充电",
  "Flash Fire": "引火",
  "Future Sight": "预知未来",
  "Doom Desire": "破灭之愿",
  Roost: "羽栖",
  Protosynthesis: "古代活性",
  "Quark Drive": "夸克充能",
  protosynthesisatk: "古代活性·攻击提升",
  protosynthesisdef: "古代活性·防御提升",
  protosynthesisspa: "古代活性·特攻提升",
  protosynthesisspd: "古代活性·特防提升",
  protosynthesisspe: "古代活性·速度提升",
  quarkdriveatk: "夸克充能·攻击提升",
  quarkdrivedef: "夸克充能·防御提升",
  quarkdrivespa: "夸克充能·特攻提升",
  quarkdrivespd: "夸克充能·特防提升",
  quarkdrivespe: "夸克充能·速度提升",
  "Perish Song": "灭亡之歌",
  "Zero to Hero": "全能变身",
  Commander: "发号施令",
  "Tera Shift": "太晶变形",
  "Tera Shell": "太晶甲壳",
  "Teraform Zero": "归零化境",
  "Orichalcum Pulse": "绯红脉动",
  "Hadron Engine": "强子引擎",
  "Sword of Ruin": "灾祸之剑",
  "Beads of Ruin": "灾祸之玉",
  "Tablets of Ruin": "灾祸之简",
  "Vessel of Ruin": "灾祸之鼎",
  "Good as Gold": "黄金之躯",
  "Supreme Overlord": "大将",
  "Gulp Missile": "一口导弹",
  Disguise: "画皮",
  "Ice Face": "结冻头",
  unboost: "能力下降",
  heal: "回复",
  slp: "睡眠",
  par: "麻痹",
  brn: "灼伤",
  psn: "中毒",
  tox: "剧毒",
  frz: "冰冻",
};

/** 天气/场地/侧状态/赛制规则段的中文渲染 */
const FIELD_ZH: Record<string, string> = {
  SunnyDay: "日照强烈",
  RainDance: "下雨",
  Sandstorm: "沙暴",
  Hail: "冰雹",
  Snow: "下雪",
  Snowscape: "下雪",
  ElectricTerrain: "电气场地",
  GrassyTerrain: "青草场地",
  MistyTerrain: "薄雾场地",
  PsychicTerrain: "精神场地",
  "Electric Terrain": "电气场地",
  "Grassy Terrain": "青草场地",
  "Misty Terrain": "薄雾场地",
  "Psychic Terrain": "精神场地",
  TrickRoom: "戏法空间",
  "Trick Room": "戏法空间",
  Gravity: "重力",
  "Magic Room": "魔法空间",
  "Wonder Room": "奇妙空间",
  Tailwind: "顺风",
  Reflect: "反射壁",
  LightScreen: "光墙",
  "Light Screen": "光墙",
  AuroraVeil: "极光幕",
  "Aurora Veil": "极光幕",
  Safeguard: "神秘守护",
  Mist: "白雾",
  "Stealth Rock": "隐形岩",
  Spikes: "撒菱",
  "Toxic Spikes": "毒菱",
  "Sticky Web": "黏黏网",
  "G-Max Steelsurge": "钢之阵",
  "move: Sunny Day": "日照强烈",
  "move: Rain Dance": "下雨",
  "move: Snowscape": "下雪",
  "move: Sandstorm": "沙暴",
  // 赛制规则行（|rule|）：引擎原文英文，逐条映射
  "Item Clause: Limit 1 of each item": "同一种道具限带 1 只",
  "Species Clause: Limit one of each Pokémon": "同一种宝可梦限带 1 只",
  "Open Team Sheets: Open Team Sheets": "明牌对战（双方阵容互见）",
  "Open Team Sheets": "明牌对战（双方阵容互见）",
  "Flat Rules: Sets level to 50, limits team size": "平级规则（等级统一为 50）",
  "Flat Rules": "平级规则",
  "Cancel Mod: Players can cancel their move selection": "允许在结算前取消选择",
  "HP Percentage Mod: HP is shown in percentages": "HP 以百分比显示",
  "Endless Battle Clause: Forcing endless battles is banned": "禁止无限回合死循环",
  "OHKO Clause: OHKO moves are banned": "禁止一击必杀招式",
  "Evasion Moves Clause: Evasion moves are banned": "禁止提升闪避率招式",
  "Sleep Clause Mod: Limit one foe put to sleep": "催眠条款（同时最多使对方 1 只睡眠）",
  "Terastal Clause: You cannot Terastallize": "禁止太晶化",
};

function zhFieldText(raw: string): string {
  let out = raw;
  // 长键优先（如 Snowscape 先于 Snow），避免短键把长词条截断替换
  const entries = Object.entries(FIELD_ZH).sort((a, b) => b[0].length - a[0].length);
  // split/join 等价字面量全量替换：String.replaceAll 需 Chromium 85，超出安卓下限 83
  for (const [en, zh] of entries) out = out.split(en).join(zh);
  out = out.replace(/\[upkeep\]/g, "（持续中）");
  out = out.replace(/\[from\] ability: ?/g, "（特性：");
  out = out.replace(/\[from\] ?move: ?/g, "（招式：");
  out = out.replace(/\[from\] ?item: ?/g, "（道具：");
  out = out.replace(/\[of\] ?/g, "——");
  if (
    (out.includes("（特性：") || out.includes("（招式：") || out.includes("（道具：")) &&
    !out.endsWith("）")
  ) {
    out += "）";
  }
  return out;
}

/* ===== Showdown 式整合日志（prose）：把逐行协议合并为人类可读的叙事句 =====
 * - 出招句 / 伤害句（损失百分比 + 剩余 + 会心/效果/连击/来源合并为句尾括注）；
 * - HP 百分比追踪跨行推进（switch 段与 damage/heal 段都含 cur/max，按段内比值算百分比，
 *   对绝对值（live "82/194"）与百分比（replay "82/100"）两种口径都不敏感）；
 * - 覆盖不到的事件逐行回落 renderLine（原"原始"视图的单行渲染）。 */

export type LogCategory =
  | "move"
  | "damage"
  | "super"
  | "resisted"
  | "immune"
  | "crit"
  | "heal"
  | "faint"
  | "switch"
  | "status"
  | "boost"
  | "unboost"
  | "field"
  | "ability"
  | "item"
  | "mech"
  | "miss"
  | "cant"
  | "rule"
  | "win"
  | "error"
  | "info";

export interface ProseLine {
  text: string;
  /** 复用 .log-line.* 配色类（move/damage/heal/faint/switch/-crit/…） */
  cls: string;
  /** 行动/受击归属阵营（用于在 UI 渲染我方蓝 / 对方红徽章） */
  side?: "p1" | "p2" | undefined;
  /** 语义分类（驱动图标与视觉强调） */
  category?: LogCategory | undefined;
}

export interface ProseTurn {
  turn: number | null;
  lines: ProseLine[];
}

/** "82/194" / "0 fnt" / "100/100" 段 → 剩余百分比（无法解析返回 null） */
function segPct(seg: string | undefined): number | null {
  const first = (seg ?? "").split(" ")[0] ?? "";
  const nums = first.split("/").map(Number);
  const a = nums[0];
  const b = nums[1];
  if (a !== undefined && Number.isFinite(a)) {
    if (b !== undefined && Number.isFinite(b) && b > 0) return Math.round((a / b) * 100);
    return Math.min(100, Math.max(0, Math.round(a)));
  }
  return null;
}

/** 阵营前缀：双打/双侧语境下标明归属（p1=A 阵营，p2=B 阵营） */
function sideTag(ident: string | undefined): string {
  const m = /^p([12])[ab]?: /.exec(ident ?? "");
  return m ? (m[1] === "1" ? "A·" : "B·") : "";
}
function zhWho(ident: string | undefined): string {
  return sideTag(ident) + who(ident);
}

function kindOf(line: string): string {
  return line.startsWith("|") ? (line.split("|")[1] ?? "") : "";
}

/** 按协议 kind 映射语义分类 */
function categoryOfKind(kind: string): LogCategory {
  switch (kind) {
    case "move":
      return "move";
    case "switch":
    case "drag":
    case "replace":
    case "swap":
      return "switch";
    case "damage":
    case "-damage":
      return "damage";
    case "heal":
    case "-heal":
    case "-sethp":
      return "heal";
    case "faint":
      return "faint";
    case "-supereffective":
      return "super";
    case "-resisted":
      return "resisted";
    case "-immune":
      return "immune";
    case "-crit":
      return "crit";
    case "-status":
    case "-curestatus":
    case "-cureteam":
      return "status";
    case "-boost":
    case "-setboost":
    case "-copyboost":
    case "-clearnegativeboost":
      return "boost";
    case "-unboost":
    case "-clearboost":
    case "-clearallboost":
    case "-invertboost":
    case "-swapboost":
      return "unboost";
    case "weather":
    case "-weather":
    case "fieldstart":
    case "-fieldstart":
    case "fieldend":
    case "-fieldend":
    case "-sidestart":
    case "-sideend":
      return "field";
    case "-ability":
      return "ability";
    case "-item":
    case "-enditem":
      return "item";
    case "mega":
    case "-mega":
    case "-primal":
    case "terastallize":
    case "-terastallize":
    case "max":
    case "-max":
    case "zpower":
    case "-zpower":
    case "zmove":
    case "-zmove":
      return "mech";
    case "-miss":
    case "-fail":
    case "-notarget":
      return "miss";
    case "cant":
      return "cant";
    case "rule":
      return "rule";
    case "win":
    case "tie":
      return "win";
    case "error":
      return "error";
    default:
      return "info";
  }
}

/** 整合视图：turnGroups 分组后逐组合并叙事；hp 百分比跨回合持续追踪 */
export function proseTurns(lines: string[]): ProseTurn[] {
  const hp = new Map<string, number>();
  return turnGroups(lines).map((g) => ({ turn: g.turn, lines: proseLines(g.lines, hp) }));
}

function proseLines(raw: string[], hp: Map<string, number>): ProseLine[] {
  const out: ProseLine[] = [];
  // 真实 Showdown 协议中 -crit/-supereffective/-resisted 先于 -damage（且可能夹杂
  // Focus Sash 等 -enditem 或双打 AOE 的其他槽位 -damage）；按 ident 暂存待合并至 -damage
  const pendingMarks = new Map<
    string,
    { crit?: boolean | undefined; eff?: "super" | "resisted" | undefined }
  >();
  const lastDmgByIdent = new Map<string, number>();
  let inMove = false;

  const hasUpcomingDamage = (fromIdx: number, targetIdent: string): boolean => {
    for (let j = fromIdx + 1; j < raw.length; j++) {
      const l = raw[j]!;
      if (!l.startsWith("|")) continue;
      const k = kindOf(l);
      if (k === "move" || k === "turn" || k === "switch" || k === "drag" || k === "faint") {
        return false;
      }
      if (k === "-damage" && l.split("|")[2] === targetIdent) return true;
    }
    return false;
  };

  let i = 0;
  while (i < raw.length) {
    const line = raw[i]!;
    if (!line.startsWith("|")) {
      i++;
      continue;
    }
    const parts = line.split("|");
    const kind = parts[1] ?? "";
    switch (kind) {
      case "move": {
        inMove = true;
        pendingMarks.clear();
        lastDmgByIdent.clear();
        out.push({
          text: zhLine(`${zhWho(parts[2])} 使用了 ${parts[3] ?? ""}！`),
          cls: "move",
          side: identSide(parts[2]),
          category: "move",
        });
        i++;
        // 紧随的落空并入出招（不单独成行）
        if (i < raw.length && kindOf(raw[i]!) === "-miss") {
          const mp = raw[i]!.split("|");
          const targetIdent = mp[3] || mp[2];
          out.push({
            text: zhLine(
              mp[3] ? `${zhWho(mp[3])} 避开了攻击！` : `${zhWho(mp[2])} 的攻击没有命中！`,
            ),
            cls: "-miss",
            side: identSide(targetIdent),
            category: "miss",
          });
          i++;
        }
        break;
      }
      case "switch":
      case "drag": {
        inMove = false;
        pendingMarks.clear();
        lastDmgByIdent.clear();
        const seg = segPct(parts[4]);
        if (parts[2] && seg != null) hp.set(parts[2]!, seg);
        const text = zhLine(
          kind === "drag" ? `${zhWho(parts[2])} 被强制换上场了！` : `${zhWho(parts[2])} 上场了！`,
        );
        // 引擎对同一次上场会输出两行相同 switch（主流直读重复），相邻重复只渲染一次
        const last = out[out.length - 1];
        if (!(last && last.cls === "switch" && last.text === text)) {
          out.push({ text, cls: "switch", side: identSide(parts[2]), category: "switch" });
        }
        i++;
        break;
      }
      case "-crit":
      case "-supereffective":
      case "-resisted": {
        const ident = parts[2] ?? "";
        if ((inMove || !lastDmgByIdent.has(ident)) && hasUpcomingDamage(i, ident)) {
          const cur = pendingMarks.get(ident) ?? {};
          if (kind === "-crit") cur.crit = true;
          else if (kind === "-supereffective") cur.eff = "super";
          else cur.eff = "resisted";
          pendingMarks.set(ident, cur);
        } else {
          const fb = fallbackProse(kind, line);
          if (fb) out.push(fb);
        }
        i++;
        break;
      }
      case "-damage":
      case "-heal": {
        const ident = parts[2];
        const pct = segPct(parts[3]);
        const prev = ident != null ? hp.get(ident) : undefined;
        if (ident != null && pct != null) hp.set(ident, pct);
        const fromReason = parseFromTag(parts.slice(4));
        // 先消费前置缓存（真实 Showdown 协议顺序），再吸收紧随后置标记（连击次数与兼容旧测试）
        const buffered = kind === "-damage" && ident ? pendingMarks.get(ident) : undefined;
        if (kind === "-damage" && ident) pendingMarks.delete(ident);
        let crit = !!buffered?.crit;
        let eff = buffered?.eff ?? "";
        let hits = "";
        let j = i + 1;
        while (j < raw.length) {
          const k = kindOf(raw[j]!);
          const nextIdent = raw[j]!.split("|")[2] ?? "";
          if (k === "-crit" || k === "-supereffective" || k === "-resisted") {
            if (nextIdent === ident && (!inMove || !hasUpcomingDamage(j, nextIdent))) {
              if (k === "-crit") crit = true;
              else if (k === "-supereffective") eff = "super";
              else eff = "resisted";
              j++;
              continue;
            }
            break;
          }
          if (k === "-hits") {
            hits = raw[j]!.split("|")[3] ?? "?";
            j++;
            continue;
          }
          break;
        }
        const bits: string[] = [];
        if (kind === "-damage") {
          if (prev != null && pct != null && prev - pct <= 0) {
            // 差值为 0 的重复 -damage 行（同一击的二次结算）：无信息量，整行跳过
            i = j;
            break;
          }
          let text: string;
          if (prev != null && pct != null) {
            const lost = Math.max(0, prev - pct);
            text = `${zhWho(ident)} 损失了 ${lost}% 的 HP（剩余 ${pct}%）`;
          } else {
            text = `${zhWho(ident)} 受到了伤害${pct != null ? `（剩余 ${pct}%）` : ""}`;
          }
          if (fromReason) bits.push(fromReason);
          if (hits) bits.push(`连续命中 ${hits} 次`);
          if (crit) bits.push("击中要害");
          if (eff === "super") bits.push("效果绝佳");
          if (eff === "resisted") bits.push("效果不好");
          const cls =
            eff === "super"
              ? "-supereffective"
              : eff === "resisted"
                ? "-resisted"
                : crit
                  ? "-crit"
                  : "damage";
          const category: LogCategory =
            eff === "super" ? "super" : eff === "resisted" ? "resisted" : crit ? "crit" : "damage";
          out.push({
            text: zhLine(bits.length ? `${text}（${bits.join("，")}）` : text),
            cls,
            side: identSide(ident),
            category,
          });
          if (ident) lastDmgByIdent.set(ident, out.length - 1);
        } else {
          if (prev != null && pct != null && pct - prev <= 0) {
            // 差值为 0 的重复 -heal 行（满血时回复/同一回复二次结算）：无信息量，整行跳过
            i = j;
            break;
          }
          let text: string;
          if (prev != null && pct != null) {
            const gain = Math.max(0, pct - prev);
            text = `${zhWho(ident)} 回复了 ${gain}% 的 HP（剩余 ${pct}%）`;
          } else {
            text = `${zhWho(ident)} 回复了 HP${pct != null ? `（剩余 ${pct}%）` : ""}`;
          }
          if (fromReason) text = `${text}（${fromReason}）`;
          out.push({ text: zhLine(text), cls: "heal", side: identSide(ident), category: "heal" });
        }
        i = j;
        break;
      }
      case "faint":
        pendingMarks.delete(parts[2] ?? "");
        out.push({
          text: zhLine(`${zhWho(parts[2])} 倒下了！`),
          cls: "faint",
          side: identSide(parts[2]),
          category: "faint",
        });
        i++;
        break;
      default: {
        const fb = fallbackProse(kind, line);
        if (fb) out.push(fb);
        i++;
        break;
      }
    }
  }
  return out;
}

/** 未整合事件回落单行渲染（与"原始"视图同一条 renderLine；噪音行返回 null 不渲染） */
function fallbackProse(kind: string, line: string): ProseLine | null {
  if (!line.startsWith("|")) return null; // 裸行（p1 4 等流帧残段）不渲染，与 LogLine 同规
  if (LOG_HIDDEN.has(kind) || LOG_HIDDEN_RE.test(kind)) return null;
  if (kind === "raw" && /<button|otsrequest/i.test(line)) return null;
  const parts = line.split("|");
  const text = zhLine(renderLine(kind, parts.slice(2)));
  if (!text) return null;
  return {
    text,
    cls: kind.replace(/[^a-z-]/g, ""),
    side: identSide(parts[2]),
    category: categoryOfKind(kind),
  };
}

/** 日志行语义图标（短小清晰，离线安全） */
const LOG_CAT_ICON: Record<LogCategory, string> = {
  move: "⚔",
  damage: "💥",
  super: "🔥",
  resisted: "🛡",
  immune: "🚫",
  crit: "⚡",
  heal: "💚",
  faint: "✕",
  switch: "↻",
  status: "✦",
  boost: "▲",
  unboost: "▼",
  field: "◈",
  ability: "★",
  item: "◆",
  mech: "❖",
  miss: "○",
  cant: "⊘",
  rule: "§",
  win: "🏆",
  error: "⚠",
  info: "·",
};

/** 展示侧去重：UI 已渲染蓝色/红色阵营徽章时，去掉行首重复的 "A·" / "B·" */
function stripSidePrefix(text: string, side: "p1" | "p2" | undefined): string {
  if (side === "p1" && text.startsWith("A·")) return text.slice(2);
  if (side === "p2" && text.startsWith("B·")) return text.slice(2);
  return text;
}

/**
 * 分组日志视图：回合容器（回合头 + 阵营徽章 + 语义图标/配色）+ 智能自动滚底
 * （贴底跟随新行，用户上翻查阅时暂停滚动并提示未读条数 + 「回到底部」浮标）。
 * 默认「整合」视图（Showdown 式叙事句，proseTurns），可切换「原始」逐行视图。
 * 滚动一律限制在日志容器内（scrollTo），不用 scrollIntoView。
 */
export function TurnLogView(props: {
  lines: string[];
  onTurnClick?: ((turn: number) => void) | undefined;
  /** 高亮回合（闪回定位时滚动至该回合块并高亮） */
  highlightTurn?: number | null | undefined;
}): JSX.Element {
  const { lines, onTurnClick, highlightTurn } = props;
  const [mode, setMode] = useState<"prose" | "raw">("prose");
  const groups = useMemo(() => turnGroups(lines), [lines]);
  const prose = useMemo(() => (mode === "prose" ? proseTurns(lines) : null), [lines, mode]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const atBottomRef = useRef(true);
  const [unread, setUnread] = useState(0);
  const prevCountRef = useRef(lines.length);

  /** 滚动限制在 .log-scroll 容器内（不惊动页面滚动） */
  const scrollToEnd = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    atBottomRef.current = true;
    setAtBottom(true);
    setUnread(0);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
      atBottomRef.current = bottom;
      setAtBottom(bottom);
      if (bottom) setUnread(0);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // 自动滚底：仅当用户本来就在底部（不强拉上翻用户）；上翻时累计未读条数
  useEffect(() => {
    const diff = lines.length - prevCountRef.current;
    prevCountRef.current = lines.length;
    if (diff <= 0) return;
    if (atBottomRef.current) {
      const raf = window.requestAnimationFrame(() => scrollToEnd(false));
      return () => window.cancelAnimationFrame(raf);
    }
    setUnread((u) => u + diff);
    return undefined;
  }, [lines.length, scrollToEnd]);

  // 高亮回合到达/变化：滚动到对应块（容器内相对位移，避免 scrollIntoView 连滚页面）
  const turnRefCallback = useRef<Record<number, HTMLDivElement | null>>({});
  useEffect(() => {
    if (highlightTurn == null) return;
    const el = scrollRef.current;
    const target = turnRefCallback.current[highlightTurn];
    if (!el || !target) return;
    const dy = target.getBoundingClientRect().top - el.getBoundingClientRect().top;
    el.scrollTo({ top: Math.max(0, el.scrollTop + dy - 6), behavior: "smooth" });
  }, [highlightTurn, mode]);

  const blocks = prose ?? groups;

  return (
    <div className="turn-log-wrap">
      <div className="log-toolbar">
        <span className="log-toolbar-title">战斗日志</span>
        <div className="log-mode-toggle" role="group" aria-label="日志视图">
          <button
            className={mode === "prose" ? "on" : ""}
            onClick={() => setMode("prose")}
            title="整合为自然中文叙事（Showdown 式）"
          >
            整合
          </button>
          <button
            className={mode === "raw" ? "on" : ""}
            onClick={() => setMode("raw")}
            title="逐行协议渲染"
          >
            原始
          </button>
        </div>
      </div>
      <div className="log-scroll" ref={scrollRef}>
        {blocks.map((g, gi) => {
          const isPreEmpty = g.turn === null && g.lines.length === 0;
          if (isPreEmpty) return null;
          return (
            <div
              key={g.turn ?? "pre" + gi}
              ref={(el) => {
                if (g.turn != null) turnRefCallback.current[g.turn] = el;
              }}
              className={
                "turn-block" + (g.turn != null && g.turn === highlightTurn ? " highlight" : "")
              }
            >
              <div
                className={"turn-head" + (g.turn != null && onTurnClick ? " clickable" : "")}
                onClick={g.turn != null ? () => onTurnClick?.(g.turn!) : undefined}
              >
                <span className="turn-head-line" aria-hidden="true" />
                <span className="turn-head-pill">
                  {g.turn != null ? `第 ${g.turn} 回合` : "开局阶段"}
                </span>
                <span className="turn-head-line" aria-hidden="true" />
              </div>
              <div className="turn-lines">
                {prose
                  ? (g as ProseTurn).lines.map((pl, li) => {
                      const cat = pl.category ?? "info";
                      return (
                        <div
                          key={li}
                          className={
                            "log-line log-" +
                            pl.cls +
                            " log-cat-" +
                            cat +
                            (pl.side ? " log-side-" + pl.side : "")
                          }
                        >
                          <span className="log-ic" aria-hidden="true">
                            {LOG_CAT_ICON[cat]}
                          </span>
                          {pl.side && (
                            <span className={"log-side-badge side-" + pl.side}>
                              {pl.side === "p1" ? "我方" : "对方"}
                            </span>
                          )}
                          <span className="log-text">{stripSidePrefix(pl.text, pl.side)}</span>
                        </div>
                      );
                    })
                  : (g as TurnGroup).lines.map((l, li) => <LogLine key={li} line={l} />)}
              </div>
            </div>
          );
        })}
      </div>
      {!atBottom && (
        <button className="log-back-bottom" onClick={() => scrollToEnd(true)}>
          {unread > 0 ? `↓ ${unread} 条新动态 · 回到底部` : "↓ 回到底部"}
        </button>
      )}
    </div>
  );
}
