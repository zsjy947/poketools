/* battle-log-prose.test.ts —— Showdown 式整合日志：伤害句合并（%/剩余/要害/效果/连击）、
 * miss 并入出招、HP 百分比跨行追踪、未覆盖事件回落单行渲染。 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { setLoader } from "../src/data/core";
import { proseTurns, lastLogText } from "../src/battle/turnLog";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "web", "public", "data");

beforeAll(() => {
  setLoader((rel) => Promise.resolve(JSON.parse(readFileSync(path.join(DATA, rel), "utf-8"))));
});

/** 展平全部行（跨回合），便于断言语序、阵营与语义分类 */
function flat(lines: string[]) {
  const out: Array<{
    turn: number | null;
    text: string;
    cls: string;
    side?: "p1" | "p2" | undefined;
    category?: string | undefined;
  }> = [];
  for (const t of proseTurns(lines)) for (const l of t.lines) out.push({ turn: t.turn, ...l });
  return out;
}

describe("Showdown 式整合日志", () => {
  it("伤害句合并：出招句 + 损失%/剩余%（要害与效果并入句尾括注）", () => {
    const out = flat([
      "|switch|p2a: Testmon|Testmon, L50|100/100",
      "|move|p1a: Attacker|Earthquake|p2a: Testmon",
      "|-damage|p2a: Testmon|60/100",
      "|-crit|p2a: Testmon",
      "|-supereffective|p2a: Testmon",
    ]);
    expect(out.map((l) => l.text)).toEqual([
      "B·Testmon 上场了！",
      "A·Attacker 使用了 地震！",
      "B·Testmon 损失了 40% 的 HP（剩余 60%）（击中要害，效果绝佳）",
    ]);
    expect(out[2]!.cls).toBe("-supereffective");
  });

  it("HP 百分比跨行追踪：连续伤害各算各的差量", () => {
    const out = flat([
      "|switch|p2a: Testmon|Testmon, L50|100/100",
      "|-damage|p2a: Testmon|60/100",
      "|-damage|p2a: Testmon|30/100",
      "|-heal|p2a: Testmon|55/100",
    ]);
    expect(out.slice(1).map((l) => l.text)).toEqual([
      "B·Testmon 损失了 40% 的 HP（剩余 60%）",
      "B·Testmon 损失了 30% 的 HP（剩余 30%）",
      "B·Testmon 回复了 25% 的 HP（剩余 55%）",
    ]);
  });

  it("多段攻击：-hits 次数并入伤害句", () => {
    const out = flat([
      "|switch|p2a: Testmon|Testmon, L50|100/100",
      "|move|p1a: Attacker|Double Slap|p2a: Testmon",
      "|-damage|p2a: Testmon|80/100",
      "|-hits|p2a: Testmon|5",
    ]);
    expect(out[2]!.text).toBe("B·Testmon 损失了 20% 的 HP（剩余 80%）（连续命中 5 次）");
  });

  it("落空并入出招：move 后的 -miss 不单独成行", () => {
    const out = flat([
      "|move|p1a: Attacker|Hydro Pump|p2a: Testmon",
      "|-miss|p1a: Attacker|p2a: Testmon",
    ]);
    expect(out.map((l) => l.text)).toEqual(["A·Attacker 使用了 水炮！", "B·Testmon 避开了攻击！"]);
  });

  it("回合分组保留：|turn| 锚点切组，未覆盖事件回落单行渲染", () => {
    const out = flat(["|turn|2", "|-weather|RainDance|[upkeep]", "|faint|p2a: Testmon"]);
    expect(out.map((l) => l.turn)).toEqual([2, 2]);
    expect(out[1]!.text).toContain("Testmon");
    expect(out[1]!.text).toContain("倒下");
  });

  it("未知首段（无 switch 播种）也能给出剩余百分比", () => {
    const out = flat(["|-damage|p2a: Testmon|70/100"]);
    expect(out[0]!.text).toBe("B·Testmon 受到了伤害（剩余 70%）");
  });

  it("差值为 0 的重复 -damage 行（同一击二次结算）整行跳过", () => {
    const out = flat([
      "|switch|p2a: Testmon|Testmon, L50|100/100",
      "|-damage|p2a: Testmon|60/100",
      "|-damage|p2a: Testmon|60/100",
    ]);
    expect(out.map((l) => l.text)).toEqual([
      "B·Testmon 上场了！",
      "B·Testmon 损失了 40% 的 HP（剩余 60%）",
    ]);
  });

  it("cant 行中文化（睡眠/畏缩/特性）且不泄漏 p1b 协议前缀", () => {
    const out = flat([
      "|-status|p1b: Sleeper|slp",
      "|cant|p1b: Sleeper|slp",
      "|cant|p2a: Flincher|flinch",
      "|cant|p1a: Levitator|ability: Levitate",
    ]);
    expect(out.map((l) => l.text)).toEqual([
      "Sleeper 陷入了睡眠状态。",
      "Sleeper 睡着了，无法行动！",
      "Flincher 因畏缩无法出招！",
      "Levitator 因特性「飘浮」无法行动！",
    ]);
  });

  it("服务器 UI 注入行（uhtml/otsrequest 按钮）不进日志与 ticker", () => {
    const startup = [
      "|tier|[Gen 9] VGC 2025 Reg I",
      "|rule|Item Clause: Limit 1 of each item",
      "|teampreview|4",
      '|uhtml|otsrequest|<button name="send" value="/acceptopenteamsheets"><strong>Accept Open Team Sheets</strong></button>',
      "|uhtmlchange|otsrequest|",
    ];
    // 整合视图：uhtml/uhtmlchange 整行丢弃，回退渲染也不落 HTML 文本；
    // rule 行走 FIELD_ZH 映射（UI 文案一律简体中文）
    const out = flat(startup);
    expect(out.some((l) => l.text.includes("<button"))).toBe(false);
    expect(out.map((l) => l.text)).toEqual(["规则：同一种道具限带 1 只"]);
    // ticker（lastLogText）取最后一条可渲染行而非 otsrequest HTML
    expect(lastLogText(startup)).toBe("规则：同一种道具限带 1 只");
  });

  it("阵营归属与语义分类：p1/p2 区分清晰，覆盖伤害来源/场地/道具/太晶/状态", () => {
    const out = flat([
      "|turn|1",
      "|switch|p1a: Garchomp|Garchomp, L50|100/100",
      "|switch|p2a: Incineroar|Incineroar, L50|100/100",
      "|-terastallize|p1a: Garchomp|Fire",
      "|-sidestart|p2: 阵营 B|move: Stealth Rock",
      "|-singleturn|p2a: Incineroar|Protect",
      "|-damage|p1a: Garchomp|88/100|[from] brn",
      "|-heal|p2a: Incineroar|100/100|[from] item: Leftovers",
      "|-enditem|p1a: Garchomp|Sitrus Berry|[eat]",
      "|upkeep",
    ]);
    // upkeep 协议噪音被过滤；不残存 move: / [from] / [eat] 等原始英文协议片段
    expect(out.some((l) => l.text.includes("move:") || l.text.includes("[from]"))).toBe(false);
    expect(out.some((l) => l.text.includes("upkeep"))).toBe(false);
    expect(out[0]!.side).toBe("p1");
    expect(out[1]!.side).toBe("p2");
    expect(out[2]!.category).toBe("mech");
    expect(out[2]!.text).toContain("太晶化");
    expect(out[2]!.text).toContain("火");
    expect(out[3]!.category).toBe("field");
    expect(out[3]!.text).toBe("阵营 B 展开了隐形岩！");
    expect(out[4]!.text).toContain("守住");
    expect(out[5]!.text).toContain("灼伤伤害");
    expect(out[6]!.category).toBe("item");
    expect(out[6]!.text).toContain("吃掉了");
  });

  it("能力变化/古代活性/替身等 -start/-end 均翻译为自然中文", () => {
    const out = flat([
      "|-start|p1a: Flutter Mane|protosynthesisspe",
      "|-start|p2a: Garchomp|Substitute",
      "|-end|p2a: Garchomp|Substitute",
      "|-boost|p1a: Flutter Mane|spa|1",
      "|-unboost|p2a: Garchomp|atk|1",
    ]);
    expect(out[0]!.text).toContain("古代活性·速度提升");
    expect(out[1]!.text).toContain("替身");
    expect(out[2]!.text).toContain("替身消失");
    expect(out[3]!.category).toBe("boost");
    expect(out[4]!.category).toBe("unboost");
  });

  it("真实 Showdown 协议顺序：前置 -supereffective/-crit/-resisted 并入伤害句（含披带与双打交错）", () => {
    const out = flat([
      "|switch|p1b: Demonio|Incineroar, L50|100/100",
      "|switch|p2a: Dino|Raging Bolt, L50|100/100",
      "|switch|p2b: Toe|Flutter Mane, L50|100/100",
      "|move|p2a: Dino|Brick Break|p1b: Demonio",
      "|-supereffective|p1b: Demonio",
      "|-enditem|p1b: Demonio|Focus Sash",
      "|-damage|p1b: Demonio|1/100",
      "|move|p1b: Demonio|Earthquake|p2b: Toe|[spread] p2a,p2b",
      "|-supereffective|p2b: Toe",
      "|-crit|p2b: Toe",
      "|-damage|p2a: Dino|70/100",
      "|-damage|p2b: Toe|0 fnt",
    ]);
    // 不产出孤立的「效果绝佳！」「击中了要害！」行
    expect(out.some((l) => l.text === "效果绝佳！" || l.text === "击中了要害！")).toBe(false);
    const dmgLines = out.filter((l) => l.text.includes("损失了"));
    expect(dmgLines).toHaveLength(3);
    expect(dmgLines[0]!.text).toContain("效果绝佳");
    expect(dmgLines[0]!.category).toBe("super");
    expect(dmgLines[1]!.category).toBe("damage");
    expect(dmgLines[2]!.text).toContain("击中要害，效果绝佳");
    expect(dmgLines[2]!.category).toBe("super");
  });

  it("真实官方 replay 日志：-supereffective/-crit/-resisted 均合并入伤害句", () => {
    const replayPath = path.join(ROOT, "web", "tests", "replays", "gen9doublesou-2690593180.log");
    const lines = readFileSync(replayPath, "utf-8").split("\n");
    const out = flat(lines);
    expect(out.some((l) => l.text === "效果绝佳！" || l.text === "击中了要害！")).toBe(false);
    expect(out.some((l) => l.category === "super" && l.text.includes("效果绝佳"))).toBe(true);
  });
});
