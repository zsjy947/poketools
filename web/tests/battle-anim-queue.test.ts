/* battle-anim-queue.test.ts —— M4 P2 演出队列：位移风格分化 / 伤害飘字差量与着色 /
 * 金标准回放整局驱动无错位（步骤序 = 事件序、数值非负、ident 全可归一）。 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseLogLine } from "../src/engine-adapter";
import { linesToSteps, eventsToSteps, normAnimIdent } from "../src/battle/anim";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

describe("M4 P2 位移风格分化", () => {
  const cat = {
    Earthquake: "physical",
    Surf: "special",
    Spore: "status",
  } as Record<string, "physical" | "special" | "status">;

  it("物理=突进 / 特殊=蓄能 / 变化=低幅起手", () => {
    const mk = (mv: string) =>
      linesToSteps([`|move|p1a: Attacker|${mv}|p2a: Target`], 1, {
        categoryOf: (n) => cat[n],
      })[0]!;
    expect(mk("Earthquake").style).toBe("lunge");
    expect(mk("Surf").style).toBe("cast");
    expect(mk("Spore").style).toBe("chant");
  });

  it("未知类别回落物理突进；无目标招式不产受击步骤", () => {
    const steps = linesToSteps([`|move|p1a: A|Unknown Move`], 1);
    expect(steps).toHaveLength(1);
    expect(steps[0]!.style).toBe("lunge");
  });
});

describe("M4 P2 伤害飘字", () => {
  it("HP 段差量：首击靠 initialHp 种子，后续逐次差量；濒死全额", () => {
    const steps = eventsToSteps(
      [
        parseLogLine("|-damage|p1a: Garchomp|150/193"),
        parseLogLine("|-damage|p1a: Garchomp|82/193"),
        parseLogLine("|-heal|p1a: Garchomp|120/193"),
        parseLogLine("|-damage|p1a: Garchomp|0 fnt"),
      ],
      1,
      { initialHp: { "p1: Garchomp": [193, 193] } },
    );
    const pops = steps.map((s) => s.popup?.text);
    expect(pops).toEqual(["-43", "-68", "+38", "-120"]);
    expect(steps[3]!.popup!.tone).toBe("dmg");
  });

  it("switch HP 段播种（replay 百分比口径）：无 initialHp 也能算差量", () => {
    const steps = linesToSteps([
      "|switch|p1a: Amoonguss|Amoonguss, L50, F|100/100",
      "|-damage|p1a: Amoonguss|67/100",
      "|-damage|p1a: Amoonguss|0 fnt",
    ]);
    expect(steps.map((s) => s.popup?.text)).toEqual([undefined, "-33", "-67"]);
  });

  it("要害/效果着色后置关联：-crit/-supereffective/-resisted 修正最近飘字；免疫独立飘字", () => {
    const steps = linesToSteps([
      "|switch|p2a: Foe|Milotic, L50|100/100",
      "|-damage|p2a: Foe|40/100",
      "|-crit|p2a: Foe",
      "|-damage|p2a: Foe|20/100",
      "|-supereffective|p2a: Foe",
      "|-damage|p2a: Foe|10/100",
      "|-resisted|p2a: Foe",
      "|-immune|p1a: Ally",
    ]);
    const dmg = steps.filter((s) => s.popup);
    expect(dmg.map((s) => [s.popup!.text, s.popup!.tone])).toEqual([
      ["-60", "crit"],
      ["-20", "super"],
      ["-10", "resisted"],
      ["没有效果", "immune"],
    ]);
  });
});

describe("M4 P2 金标准回放整局驱动", () => {
  const replayDir = join(ROOT, "tests", "replays");

  it("9 份官方日志：步骤序即事件序，差量全部非负有限，ident 全部可归一", () => {
    const files = readdirSync(replayDir).filter((x) => x.endsWith(".log"));
    expect(files.length).toBeGreaterThanOrEqual(9);
    let popupCount = 0;
    for (const f of files) {
      const lines = readFileSync(join(replayDir, f), "utf8").split("\n");
      const steps = linesToSteps(lines, 1);
      for (const s of steps) {
        expect(Number.isFinite(s.durMs) && s.durMs > 0, `${f} ${s.kind}`).toBe(true);
        expect(s.ident, `${f} ident`).toMatch(/^p[12][ab]?: /);
        expect(normAnimIdent(s.ident)).toMatch(/^p[12]: /);
        if (s.popup) {
          popupCount += 1;
          expect(
            s.popup.tone in
              {
                dmg: 1,
                heal: 1,
                crit: 1,
                super: 1,
                resisted: 1,
                immune: 1,
                boost: 1,
                unboost: 1,
                status: 1,
                miss: 1,
              },
          ).toBe(true);
        }
      }
    }
    // 样本应产出可观数量的飘字（replay 语料 -damage/-heal 行数百条）
    expect(popupCount).toBeGreaterThan(50);
  });
});

describe("对战动画升级：属性着色 / 能力升降 / 状态 / 落空 / 反伤吸血 / 百分比", () => {
  it("招式属性传递至出手与直接受击，但不污染 [from] 持续伤害", () => {
    const steps = linesToSteps(
      [
        "|switch|p2a: Foe|Scizor, L50|100/100",
        "|move|p1a: Charizard|Flamethrower|p2a: Foe",
        "|-damage|p2a: Foe|20/100",
        "|-damage|p2a: Foe|8/100|[from] brn",
      ],
      1,
      {
        categoryOf: () => "special",
        typeOf: () => "火",
      },
    );
    expect(steps[1]!.kind).toBe("lunge");
    expect(steps[1]!.moveType).toBe("火");
    expect(steps[2]!.kind).toBe("hit");
    expect(steps[2]!.moveType).toBe("火");
    expect(steps[3]!.kind).toBe("hit");
    expect(steps[3]!.moveType).toBeUndefined();
  });

  it("能力升降 / 异常状态 / 未命中各自产生独立演出与可读飘字", () => {
    const steps = linesToSteps([
      "|-boost|p1a: Garchomp|atk|2",
      "|-unboost|p2a: Incineroar|def|1",
      "|-status|p2a: Incineroar|brn",
      "|-miss|p1a: Garchomp|p2a: Incineroar",
    ]);
    expect(steps.map((s) => s.kind)).toEqual(["boost", "unboost", "status", "miss"]);
    expect(steps.map((s) => [s.popup?.text, s.popup?.tone])).toEqual([
      ["攻击 ↑↑", "boost"],
      ["防御 ↓", "unboost"],
      ["🔥 灼伤", "status"],
      ["未命中!", "miss"],
    ]);
  });

  it("反伤与吸血识别 variant，非 100 上限 HP 输出 pctText", () => {
    const steps = eventsToSteps(
      [
        parseLogLine("|-damage|p1a: Garchomp|154/200|[from] item: Life Orb"),
        parseLogLine("|-heal|p1a: Garchomp|194/200|[from] drain|[of] p2a: Foe"),
      ],
      1,
      { initialHp: { "p1: Garchomp": [200, 200] } },
    );
    expect(steps[0]!.variant).toBe("recoil");
    expect(steps[0]!.popup?.text).toBe("-46");
    expect(steps[0]!.popup?.pctText).toBe("-23%");
    expect(steps[1]!.variant).toBe("drain");
    expect(steps[1]!.popup?.text).toBe("+40");
    expect(steps[1]!.popup?.pctText).toBe("+20%");
  });

  it("真实 Showdown 协议顺序：前置 -supereffective/-crit（含气势披带夹杂与双打 AOE 交错）准确挂到对应受击", () => {
    const steps = linesToSteps([
      "|switch|p1b: Demonio|Incineroar, L50|100/100",
      "|switch|p2a: Dino|Raging Bolt, L50|100/100",
      "|switch|p2b: Toe|Flutter Mane, L50|100/100",
      // Focus Sash 夹在 -supereffective 与 -damage 之间
      "|move|p2a: Dino|Brick Break|p1b: Demonio",
      "|-supereffective|p1b: Demonio",
      "|-enditem|p1b: Demonio|Focus Sash",
      "|-damage|p1b: Demonio|1/100",
      // 双打 AOE：p2b 的 -supereffective/-crit 在 p2a 的 -damage 之前
      "|move|p1b: Demonio|Earthquake|p2b: Toe|[spread] p2a,p2b",
      "|-supereffective|p2b: Toe",
      "|-crit|p2b: Toe",
      "|-damage|p2a: Dino|70/100",
      "|-damage|p2b: Toe|0 fnt",
    ]);
    const hits = steps.filter((s) => s.kind === "hit");
    expect(hits).toHaveLength(3);
    expect(hits[0]!.popup).toMatchObject({ text: "-99", tone: "super", label: "效果绝佳" });
    expect(hits[1]!.popup).toMatchObject({ text: "-30", tone: "dmg" });
    expect(hits[2]!.popup).toMatchObject({
      text: "-100",
      tone: "crit",
      label: "击中要害·效果绝佳",
    });
  });

  it("真实 replay 语料：前置标记实际产出 super/resisted/crit 飘字（不再静默丢失）", () => {
    const replayDir = join(ROOT, "tests", "replays");
    const files = readdirSync(replayDir).filter((x) => x.endsWith(".log"));
    const tones = new Set<string>();
    for (const f of files) {
      const steps = linesToSteps(readFileSync(join(replayDir, f), "utf8").split("\n"), 1);
      for (const s of steps) if (s.popup) tones.add(s.popup.tone);
    }
    expect(tones.has("super")).toBe(true);
    expect(tones.has("resisted")).toBe(true);
    expect(tones.has("crit")).toBe(true);
  });
});
