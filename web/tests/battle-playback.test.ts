/* battle-playback.test.ts —— 分阶段演出状态机（先出动画、再标状态 + 慢节奏 + 跨场特效 + 9 份官方回放终态收敛） */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BattleSession, parseLogLine } from "../src/engine-adapter";
import type { SessionSnapshot } from "../src/engine-adapter";
import { ANIM_BASE_MS, classifyMoveFx, eventsToSteps } from "../src/battle/anim";
import { importShowdown } from "../src/team/showdown";
import { fieldConditions } from "../src/battle/field";
import {
  applyEventToVisualState,
  buildPlaybackQueue,
  createTrackerFromVisual,
} from "../src/battle/playback";
import type { VisualBattleState } from "../src/battle/playback";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

function makeInitialVisual(): VisualBattleState {
  return {
    sides: {
      p1: {
        name: "阵营 A",
        active: ["p1: Charizard"],
        bench: [
          {
            ident: "p1: Charizard",
            details: "Charizard, L50, M",
            hp: 153,
            maxhp: 153,
            fainted: false,
            teraType: "Fire",
          },
          {
            ident: "p1: Milotic",
            details: "Milotic, L50, F",
            hp: 202,
            maxhp: 202,
            fainted: false,
          },
        ],
      },
      p2: {
        name: "阵营 B",
        active: ["p2: Scizor"],
        bench: [
          {
            ident: "p2: Scizor",
            details: "Scizor, L50, M",
            hp: 177,
            maxhp: 177,
            fainted: false,
            teraType: "Steel",
          },
          {
            ident: "p2: Garchomp",
            details: "Garchomp, L50, M",
            hp: 183,
            maxhp: 183,
            fainted: false,
          },
        ],
      },
    },
    boosts: {},
    field: {
      fieldMoves: [],
      sideStatus: { p1: [], p2: [] },
      sideLayers: { p1: {}, p2: {} },
    },
    turn: 1,
    finished: false,
    lastLine: "",
  };
}

describe("分阶段演出：先出动画、再把状态/能力/濒死/场地标上", () => {
  it("攻击 → 受击扣血 → 灼伤动画后标状态 → 能力提升动画后标微章 → 濒死动画后标灰 → 终局横幅后置", () => {
    let visual = makeInitialVisual();
    const tracker = createTrackerFromVisual(visual);
    const lines = [
      "|move|p1a: Charizard|Flamethrower|p2a: Scizor",
      "|-supereffective|p2a: Scizor",
      "|-damage|p2a: Scizor|32/177",
      "|-status|p2a: Scizor|brn",
      "|-boost|p1a: Charizard|spa|2",
      "|-terastallize|p1a: Charizard|Fire",
      "|-damage|p2a: Scizor|0 fnt|[from] brn",
      "|faint|p2a: Scizor",
      "|win|阵营 A",
    ];
    const events = lines.map(parseLogLine);
    const queue = buildPlaybackQueue(events, 1, {
      tracker,
      categoryOf: (m) => (m === "Flamethrower" ? "special" : undefined),
      typeOf: (m) => (m === "Flamethrower" ? "火" : undefined),
    });

    // 1) move 步骤：播跨场光束特效，期间目标满血且无灼伤状态
    const moveItem = queue[0]!;
    expect(moveItem.step?.kind).toBe("lunge");
    expect(moveItem.projectile?.moveFx).toBe("beam");
    for (const ev of moveItem.commitBefore) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p2.bench[0]!.hp).toBe(177);
    expect(visual.sides.p2.bench[0]!.status).toBeUndefined();
    for (const ev of moveItem.commitAfter) visual = applyEventToVisualState(visual, ev);

    // 2) damage 步骤：受击闪红起播前仍满血，命中节点（commitAtImpact）才扣血
    const hitItem = queue[1]!;
    expect(hitItem.step?.kind).toBe("hit");
    expect(hitItem.step?.popup).toMatchObject({ text: "-145", pctText: "-82%", tone: "super" });
    for (const ev of hitItem.commitBefore) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p2.bench[0]!.hp).toBe(177); // 命中前不提前扣血
    for (const ev of hitItem.commitAtImpact) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p2.bench[0]!.hp).toBe(32); // 命中瞬间血条下降
    expect(visual.sides.p2.bench[0]!.status).toBeUndefined(); // 灼伤尚未演出

    // 3) status 步骤：动画播放期间状态图标仍未标上，commitAfter 才标上 brn！
    const statusItem = queue[2]!;
    expect(statusItem.step?.kind).toBe("status");
    expect(statusItem.step?.statusCode).toBe("brn");
    expect(statusItem.commitBefore.some((e) => e.kind === "status")).toBe(false);
    expect(statusItem.commitAtImpact).toHaveLength(0);
    for (const ev of statusItem.commitBefore) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p2.bench[0]!.status).toBeUndefined();
    for (const ev of statusItem.commitAfter) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p2.bench[0]!.status).toBe("brn");

    // 4) boost 步骤：动画播放期间无能力微章，commitAfter 才标上 spa +2！
    const boostItem = queue[3]!;
    expect(boostItem.step?.kind).toBe("boost");
    for (const ev of boostItem.commitBefore) visual = applyEventToVisualState(visual, ev);
    expect(visual.boosts["p1: Charizard"]).toBeUndefined();
    for (const ev of boostItem.commitAfter) visual = applyEventToVisualState(visual, ev);
    expect(visual.boosts["p1: Charizard"]).toEqual({ spa: 2 });

    // 5) tera 步骤：动画播放期间无太晶徽章，commitAfter 才标上！
    const teraItem = queue[4]!;
    expect(teraItem.step?.kind).toBe("tera");
    for (const ev of teraItem.commitBefore) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p1.bench[0]!.terastallized).toBeFalsy();
    for (const ev of teraItem.commitAfter) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p1.bench[0]!.terastallized).toBe(true);

    // 6) 致死伤害：命中时 HP 归零，但 fainted 仍为 false（留给 faint 坠落动画）
    const lethalHit = queue[5]!;
    for (const ev of lethalHit.commitBefore) visual = applyEventToVisualState(visual, ev);
    for (const ev of lethalHit.commitAtImpact) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p2.bench[0]!.hp).toBe(0);
    expect(visual.sides.p2.bench[0]!.fainted).toBe(false);
    expect(visual.finished).toBe(false);

    // 7) faint 步骤：播完坠落动画后才标 fainted=true，且胜利横幅尚未盖住舞台
    const faintItem = queue[6]!;
    expect(faintItem.step?.kind).toBe("faint");
    for (const ev of faintItem.commitBefore) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p2.bench[0]!.fainted).toBe(false);
    for (const ev of faintItem.commitAfter) visual = applyEventToVisualState(visual, ev);
    expect(visual.sides.p2.bench[0]!.fainted).toBe(true);
    expect(visual.finished).toBe(false);

    // 8) 尾部 win 收尾提交：最后才弹出胜利横幅
    const winItem = queue[7]!;
    for (const ev of winItem.commitAfter) visual = applyEventToVisualState(visual, ev);
    expect(visual.finished).toBe(true);
    expect(visual.winner).toBe("阵营 A");
  });

  it("天气/场地/障碍展开：先出场地横幅动画，commitAfter 才落地背景与 chip", () => {
    let visual = makeInitialVisual();
    const events = [
      parseLogLine("|-weather|SunnyDay|[from] ability: Drought"),
      parseLogLine("|-fieldstart|move: Electric Terrain"),
      parseLogLine("|-sidestart|p2: 阵营 B|move: Stealth Rock"),
      parseLogLine("|-weather|SunnyDay|[upkeep]"),
    ];
    const queue = buildPlaybackQueue(events, 1, { tracker: createTrackerFromVisual(visual) });
    // [upkeep] 不触发横幅，只生成 3 个横幅步骤 + 1 个尾部静默提交
    const banners = queue.filter((q) => q.fieldBanner);
    expect(banners).toHaveLength(3);
    expect(banners.map((b) => b.fieldBanner!.tone)).toEqual(["weather", "terrain", "hazard"]);

    // 逐个验证：动画前无天气/场地/钉子，动画后才落上
    expect(visual.field.weather).toBeUndefined();
    for (const ev of banners[0]!.commitAfter) visual = applyEventToVisualState(visual, ev);
    expect(visual.field.weather).toBe("sunnyday");

    expect(visual.field.terrain).toBeUndefined();
    for (const ev of banners[1]!.commitAfter) visual = applyEventToVisualState(visual, ev);
    expect(visual.field.terrain).toBe("electricterrain");

    expect(visual.field.sideStatus.p2).toEqual([]);
    for (const ev of banners[2]!.commitAfter) visual = applyEventToVisualState(visual, ev);
    expect(visual.field.sideStatus.p2).toEqual(["stealthrock"]);
  });

  it("主动换人先播 switch-out 收回再播 switch-in；濒死后补位直接 switch-in", () => {
    const visual = makeInitialVisual();
    const tracker = createTrackerFromVisual(visual);
    const events = [
      parseLogLine("|switch|p1a: Milotic|Milotic, L50, F|202/202"),
      parseLogLine("|faint|p2a: Scizor"),
      parseLogLine("|switch|p2a: Garchomp|Garchomp, L50, M|183/183"),
    ];
    const queue = buildPlaybackQueue(events, 1, { tracker });
    const kinds = queue.map((q) => q.step?.kind);
    expect(kinds).toEqual(["switch-out", "switch-in", "faint", "switch-in"]);
    expect(queue[0]!.step?.ident).toBe("p1: Charizard");
    expect(queue[1]!.step?.ident).toBe("p1a: Milotic");
  });

  it("节奏放慢且跨场特效原型归类清晰", () => {
    expect(ANIM_BASE_MS.lunge).toBeGreaterThanOrEqual(500);
    expect(ANIM_BASE_MS.hit).toBeGreaterThanOrEqual(550);
    expect(ANIM_BASE_MS.status).toBeGreaterThanOrEqual(600);
    expect(ANIM_BASE_MS.boost).toBeGreaterThanOrEqual(500);
    expect(ANIM_BASE_MS.faint).toBeGreaterThanOrEqual(800);

    expect(classifyMoveFx("Flamethrower", "special", false)).toBe("beam");
    expect(classifyMoveFx("Shadow Ball", "special", false)).toBe("orb");
    expect(classifyMoveFx("Earthquake", "physical", true)).toBe("wave");
    expect(classifyMoveFx("Dragon Claw", "physical", false)).toBe("slash");
    expect(classifyMoveFx("Close Combat", "physical", false)).toBe("impact");
    expect(classifyMoveFx("Swords Dance", "status", false)).toBe("aura");
  });

  it("9 份官方回放：全量按队列逐阶段提交后，场地状态与 fieldConditions 100% 一致且 HP 非负", () => {
    const replayDir = join(ROOT, "tests", "replays");
    const files = readdirSync(replayDir).filter((x) => x.endsWith(".log"));
    expect(files.length).toBeGreaterThanOrEqual(9);
    for (const f of files) {
      const lines = readFileSync(join(replayDir, f), "utf8").split("\n");
      const events = lines.map(parseLogLine);
      let visual: VisualBattleState = {
        sides: {
          p1: { name: "p1", active: [], bench: [] },
          p2: { name: "p2", active: [], bench: [] },
        },
        boosts: {},
        field: {
          fieldMoves: [],
          sideStatus: { p1: [], p2: [] },
          sideLayers: { p1: {}, p2: {} },
        },
        turn: 0,
        finished: false,
        lastLine: "",
      };
      const queue = buildPlaybackQueue(events, 1);
      for (const item of queue) {
        for (const ev of item.commitBefore) visual = applyEventToVisualState(visual, ev);
        for (const ev of item.commitAtImpact) visual = applyEventToVisualState(visual, ev);
        for (const ev of item.commitAfter) visual = applyEventToVisualState(visual, ev);
      }
      expect(visual.field, `${f} field mismatch`).toEqual(fieldConditions(events));
      for (const side of ["p1", "p2"] as const) {
        for (const m of visual.sides[side].bench) {
          expect(m.hp, `${f} ${m.ident} hp`).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it("omniscient 流 |split| 去重：不会对同一次受击/回复/换人产生第二次 -0/-1 幽灵闪烁", () => {
    const visual = makeInitialVisual();
    const lines = [
      "|split|p2",
      "|-damage|p2a: Scizor|134/177",
      "|-damage|p2a: Scizor|76/100",
      "|split|p2",
      "|-heal|p2a: Scizor|150/177",
      "|-heal|p2a: Scizor|85/100",
      "|split|p1",
      "|switch|p1a: Milotic|Milotic, L50, F|202/202",
      "|switch|p1a: Milotic|Milotic, L50, F|100/100",
    ];
    const events = lines.map(parseLogLine);
    const q = buildPlaybackQueue(events, 1, { tracker: createTrackerFromVisual(visual) });
    const hits = q.filter((x) => x.step?.kind === "hit");
    const heals = q.filter((x) => x.step?.kind === "heal");
    const ins = q.filter((x) => x.step?.kind === "switch-in");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.step?.popup?.text).toBe("-43");
    expect(heals).toHaveLength(1);
    expect(heals[0]!.step?.popup?.text).toBe("+16");
    expect(ins).toHaveLength(1);

    // anim.ts eventsToSteps 同样去重
    const steps = eventsToSteps(events, 1, { initialHp: { "p2: Scizor": [177, 177] } });
    expect(steps.filter((s) => s.kind === "hit")).toHaveLength(1);
    expect(steps.filter((s) => s.kind === "switch-in")).toHaveLength(1);
  });

  it("真实 BattleSession 单次受伤只产出一条 -damage 事件（彻底过滤 |split| 公开百分比副本）", async () => {
    const teamA = importShowdown(`Charizard
Ability: Blaze
Level: 50
- Flamethrower`)!;
    const teamB = importShowdown(`Milotic
Ability: Marvel Scale
Level: 50
- Splash`)!;
    const s = new BattleSession({
      formatid: "gen9ou",
      teams: { p1: teamA, p2: teamB },
      seed: [5, 6, 7, 8],
    });
    let snap: SessionSnapshot | null = null;
    s.subscribe((x) => {
      snap = x;
    });
    await s.start();
    await new Promise((r) => setTimeout(r, 200));
    await s.choose("p1", "team 1");
    await s.choose("p2", "team 1");
    await new Promise((r) => setTimeout(r, 200));
    const preLen = snap!.events.length;
    await s.choose("p1", "move 1");
    await s.choose("p2", "move 1");
    await new Promise((r) => setTimeout(r, 350));
    const turnEvs = snap!.events.slice(preLen);
    const dmgEvs = turnEvs.filter((e) => e.kind === "damage");
    expect(dmgEvs).toHaveLength(1);
    expect(dmgEvs[0]!.parts[3]).not.toMatch(/\/100$/);
    s.destroy();
  }, 15000);
});
