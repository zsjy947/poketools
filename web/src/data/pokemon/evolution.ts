/* 进化家族树（支持完整形态区分、全中文触发条件、分支与同种多形态展开） */
import { table, index, uniqueIndex, type Row } from "../core";
import { TRIGGER_ZH, SUFFIX_REGION_ZH, decodeNatures, formBySuffix } from "./internal";

const TIME_ZH: Record<string, string> = {
  day: "白天",
  night: "夜晚",
  dusk: "黄昏",
  "full-moon": "满月夜晚",
};

const GAME_TO_VG: Record<string, number> = {
  "sword-shield": 20,
  "brilliant-diamond-shining-pearl": 23,
  "legends-arceus": 24,
  "scarlet-violet": 25,
  "legends-za": 30,
};

// ---- 进化条件文本（全 17 种 trigger + 4 种 time_of_day 全中文，无英文泄漏） ----
function evoCondition(row: Row, opts?: { includeChance?: boolean }): string {
  const trig = String(row.trigger || "");
  const parts: string[] = [];
  let skipMinMove = false;
  let skipMinDmg = false;

  if (trig === "level-up") {
    parts.push(row.min_level ? `Lv.${row.min_level}` : "升级");
  } else if (trig === "in-battle-level-up") {
    parts.push(row.min_level ? `对战中升至Lv.${row.min_level}` : "对战中升级");
  } else if (trig === "use-item") {
    parts.push(row.item ? `使用${row.item}` : "使用道具");
  } else if (trig === "trade") {
    parts.push(row.trade_species ? `与${row.trade_species}交换` : "连接交换");
  } else if (trig === "use-move") {
    const mv = row.used_move || row.known_move || "特定招式";
    const cnt = row.min_move_count || 20;
    parts.push(`使用「${mv}」${cnt}次后升级`);
    skipMinMove = true;
  } else if (trig === "agile-style-move") {
    const mv = row.used_move || row.known_move || "特定招式";
    const cnt = row.min_move_count || 20;
    parts.push(`以迅疾招式使用「${mv}」${cnt}次`);
    skipMinMove = true;
  } else if (trig === "strong-style-move") {
    const mv = row.used_move || row.known_move || "特定招式";
    const cnt = row.min_move_count || 20;
    parts.push(`以刚猛招式使用「${mv}」${cnt}次`);
    skipMinMove = true;
  } else if (trig === "take-damage") {
    parts.push(`单次累计受伤≥${row.min_damage_taken || 49}`);
    skipMinDmg = true;
  } else if (trig === "recoil-damage") {
    parts.push(`反动伤害累计≥${row.min_damage_taken || 294}后升级`);
    skipMinDmg = true;
  } else {
    parts.push(TRIGGER_ZH[trig] !== undefined ? TRIGGER_ZH[trig]! : trig);
  }

  if (row.held_item) parts.push(`携带${row.held_item}`);
  if (row.min_happiness) parts.push(`亲密度≥${row.min_happiness}`);
  if (row.min_affection) parts.push(`友好度≥${row.min_affection}`);
  if (row.known_move) parts.push(`学会${row.known_move}`);
  if (row.time_of_day) {
    parts.push(TIME_ZH[row.time_of_day] || row.time_of_day);
  }
  if (row.req_form === "rockruff-own-tempo") {
    parts.push("我行我素特性");
  }
  if (row.needs_overworld_rain) parts.push("下雨时");
  if (row.turn_upside_down) parts.push("倒置主机");
  if (row.location) {
    parts.push(trig === "take-damage" ? `在${row.location}石桥下走过` : `在${row.location}`);
  }
  if (row.region) parts.push(`在${row.region}地区`);
  if (row.gender) parts.push(`${row.gender}限定`);
  if (row.known_move_type) parts.push(`学会${row.known_move_type}属性招式`);
  if (row.relative_physical_stats !== null && row.relative_physical_stats !== undefined) {
    parts.push(
      ({ 1: "攻击>防御", 0: "攻击=防御", "-1": "攻击<防御" } as Record<string, string>)[
        String(row.relative_physical_stats)
      ] || "",
    );
  }
  if (row.party_species) parts.push(`队伍中有${row.party_species}`);
  if (row.party_type) parts.push(`队伍中有${row.party_type}属性宝可梦`);
  if (row.near_special_rock) {
    parts.push(row.to_species === 471 ? "在冰岩石附近" : "在苔藓岩石附近");
  }
  if (row.min_beauty) parts.push(`美丽≥${row.min_beauty}`);
  if (row.needs_multiplayer) parts.push("联机游玩时");
  if (row.min_move_count && !skipMinMove) {
    parts.push(`特定招式累计使用${row.min_move_count}次`);
  }
  if (row.min_steps) parts.push(`同行走${row.min_steps}步`);
  if (row.min_damage_taken && !skipMinDmg) parts.push(`累计受到伤害≥${row.min_damage_taken}`);
  if (row.nature_bitmask) parts.push("性格：" + decodeNatures(row.nature_bitmask).join("、"));
  let out = parts.filter(Boolean).join("，");
  if (opts?.includeChance && row.percentage_chance) {
    out += `（${row.percentage_chance}%）`;
  }
  return out;
}

export type NodeKey = number | string;

export interface EvolutionTree {
  root: NodeKey | null;
  nodes: Record<NodeKey, any>;
  children: Record<NodeKey, NodeKey[]>;
  conds: Record<string, string>;
  branched?: boolean;
}

/** 从形态 identifier 提取后缀（与 forms.identifier 规则一致，默认形态返回 ""）。 */
function formSuffixOf(form: Row | null): string {
  if (!form || form.is_default) return "";
  return String(form.identifier || "")
    .split("-")
    .slice(1)
    .join("-");
}

/** 将 PokeAPI pokemon_evolution 的 req_form / evo_form 归一化到本库形态后缀。 */
function matchFormRow(
  ident: string | undefined,
  speciesForms: Row[],
  wantSuffix: string,
): "exact" | "default" | "other" {
  const raw = (ident || "").trim();
  if (!raw) return wantSuffix === "" ? "default" : "other";
  if (wantSuffix) {
    if (raw.endsWith("-" + wantSuffix) || raw.includes("-" + wantSuffix + "-")) return "exact";
    return "other";
  }
  // wantSuffix === ""（默认/普通形态）：若 raw 不匹配任何非默认形态后缀，则视为匹配默认形态
  // （如 sinistea-phony / poltchageist-counterfeit / pikachu / eevee / darmanitan-standard）
  const nonDefaultSufs = speciesForms
    .filter((f) => !f.is_default)
    .map((f) =>
      String(f.identifier || "")
        .split("-")
        .slice(1)
        .join("-"),
    )
    .filter(Boolean);
  const hitsNonDefault = nonDefaultSufs.some(
    (s) => raw.endsWith("-" + s) || raw.includes("-" + s + "-"),
  );
  return hitsNonDefault ? "other" : "exact";
}

/** 选出同组多行进化条件中最贴合当前游戏的展示文案。 */
function pickBestCondition(rows: Row[], game: string, opts?: { includeChance?: boolean }): string {
  if (!rows.length) return "进化";
  const prefersLocation = game === "brilliant-diamond-shining-pearl";
  const vg = GAME_TO_VG[game] || 0;

  // 熊徒弟→武道熊师：同流派在剑盾=双塔、朱紫=挂轴、全国=两者并列
  if (rows[0]!.from_species === 891 && rows[0]!.to_species === 892) {
    const tower = rows.find(
      (r) => r.trigger === "tower-of-darkness" || r.trigger === "tower-of-waters",
    );
    const scroll = rows.find((r) => r.trigger === "use-item");
    if (game === "sword-shield" && tower) return evoCondition(tower);
    if (game === "scarlet-violet" && scroll) return evoCondition(scroll);
    if (tower && scroll) return `${evoCondition(tower)}，或${evoCondition(scroll)}`;
  }

  // 丑丑鱼→美纳斯：BDSP 支持美丽度或美丽鳞片，朱紫/剑盾主要靠美丽鳞片
  if (rows[0]!.from_species === 349 && rows[0]!.to_species === 350) {
    const beauty = rows.find((r) => r.min_beauty);
    const scale = rows.find((r) => r.held_item);
    if (beauty && scale) {
      return game === "brilliant-diamond-shining-pearl"
        ? `${evoCondition(beauty)}，或${evoCondition(scale)}`
        : `${evoCondition(scale)}（或${evoCondition(beauty)}）`;
    }
  }

  // 洗翠千针鱼→万针鱼：按游戏匹配 LA 刚猛 / SV 升级 / Z-A 累计使用
  if (rows[0]!.from_species === 211 && rows[0]!.to_species === 904) {
    const byGame =
      game === "legends-arceus"
        ? rows.find((r) => r.trigger === "strong-style-move")
        : game === "legends-za"
          ? rows.find((r) => r.trigger === "use-move")
          : rows.find((r) => r.trigger === "level-up");
    if (byGame) return evoCondition(byGame);
  }

  // 仙子伊布：现代作品均用亲密度≥160（过滤旧世代友好度≥2）
  if (rows[0]!.from_species === 133 && rows[0]!.to_species === 700) {
    const modern = rows.find((r) => r.min_happiness);
    if (modern) return evoCondition(modern);
  }

  // 精确匹配游戏版本组的行优先（无其他优先级干扰时），其次按道具/地点排序
  const score = (r: Row): number => {
    if (prefersLocation) {
      if (r.near_special_rock || r.location) return 0;
      if (r.trigger === "use-item") return 1;
      return 2;
    }
    if (r.trigger === "use-item") return 0;
    if (vg && r.vg === vg) return 1;
    if (r.location) return 3;
    return 2;
  };
  const sorted = rows
    .slice()
    .sort((a, b) => score(a) - score(b) || (b.vg || 0) - (a.vg || 0) || (a.id || 0) - (b.id || 0));
  let cond = evoCondition(sorted[0]!, opts);
  if (prefersLocation) {
    cond = cond
      .replace(/树荫丛林/g, "苔藓岩石")
      .replace(/拉纳基拉山/g, "冰岩石")
      .replace(/在苔藓岩石，在苔藓岩石附近/g, "在苔藓岩石附近")
      .replace(/在冰岩石，在冰岩石附近/g, "在冰岩石附近");
  }
  return cond;
}

/** 判断同一目标物种的多条进化行是否代表不同形态分支（如岩狗狗→3种鬃岩狼人、熊徒弟→2种武道熊师等）。 */
function distinctFormBranches(rows: Row[], targetForms: Row[]): Array<{ form: Row; rows: Row[] }> {
  const byFormId = new Map<number, { form: Row; rows: Row[] }>();
  for (const r of rows) {
    const ef = (r.evo_form || "").trim();
    if (!ef) return [];
    const matched =
      targetForms.find((f) => f.identifier === ef) ||
      targetForms.find((f) => {
        const suf = String(f.identifier || "")
          .split("-")
          .slice(1)
          .join("-");
        return suf && (ef.endsWith("-" + suf) || ef.includes("-" + suf + "-"));
      });
    if (!matched) return [];
    let entry = byFormId.get(matched.id);
    if (!entry) {
      entry = { form: matched, rows: [] };
      byFormId.set(matched.id, entry);
    }
    entry.rows.push(r);
  }
  if (byFormId.size <= 1) return [];
  // 若各形态进化条件完全一致（如南瓜精尺寸、四季鹿季节、花蓓蓓花色、无壳海兔），不拆冗余分支
  const condSet = new Set(
    [...byFormId.values()].map((e) =>
      evoCondition(e.rows[0]!, { includeChance: Boolean(e.rows[0]!.percentage_chance) }),
    ),
  );
  if (condSet.size <= 1) return [];
  return [...byFormId.values()].sort(
    (a, b) => b.form.is_default - a.form.is_default || a.form.id - b.form.id,
  );
}

// ---- 进化家族树 ----
export async function evolutionChain(
  speciesId: number,
  formSuffix: string,
  game = "",
): Promise<EvolutionTree> {
  const [byId, formsBySp, evolutions] = await Promise.all([
    uniqueIndex("species", "id", (s) => s.id),
    index("forms", "species_id", (f) => f.species_id),
    table("evolutions"),
  ]);
  const sp = byId.get(speciesId);
  if (!sp) return { root: null, nodes: {}, children: {}, conds: {} };
  const seen = new Set([speciesId]);
  let cur = sp;
  while (cur.evolves_from) {
    if (seen.has(cur.evolves_from)) break;
    seen.add(cur.evolves_from);
    const next = byId.get(cur.evolves_from);
    if (!next) break;
    cur = next;
  }
  const root = cur.id;

  const formsOf = (sid: number) =>
    (formsBySp.get(sid) || []).slice().sort((a, b) => b.is_default - a.is_default || a.id - b.id);

  /* 家族全集（含根及其全部后代） */
  const family = new Set<number>([root]);
  const queue = [root];
  while (queue.length) {
    const sid = queue.pop()!;
    for (const r of evolutions) {
      if (r.from_species === sid && !family.has(r.to_species)) {
        family.add(r.to_species);
        queue.push(r.to_species);
      }
    }
  }

  // ---- 1. 形态配对 / 地区形态分支（curated evo_branches） ----
  const branches = new Map<string, Array<[number, string]>>();
  for (const r of await table("evo_branches")) {
    if (!family.has(Number(r.family_key))) continue;
    if (!branches.has(r.branch)) branches.set(r.branch, []);
    branches.get(r.branch)!.push([r.species_id, r.form_suffix]);
  }
  if (branches.size) {
    const selSuf = formSuffix || "";
    const allBranchList = [...branches.values()];
    let matchedBranches = allBranchList.filter((toks) =>
      toks.some((t) => t[0] === speciesId && t[1] === selSuf),
    );
    if (!matchedBranches.length) {
      const def = allBranchList.find((toks) => toks.length && toks[0]![1] === "");
      if (def) matchedBranches = [def];
    }
    if (matchedBranches.length) {
      // 若多条分支共享同一起点（如呆呆兽→呆壳兽/呆呆王），合并同构分支（不合并同物种不同形态的地区分支如雷丘/阿罗拉雷丘）
      const primary = matchedBranches[0]!;
      const mergedBranches: Array<Array<[number, string]>> = [primary];
      const usedSpeciesForm = new Map<number, string>(primary.map(([sid, suf]) => [sid, suf]));
      for (const toks of matchedBranches.slice(1)) {
        const sameRoot = toks[0]![0] === primary[0]![0] && toks[0]![1] === primary[0]![1];
        const conflicts = toks.some(
          ([sid, suf]) => usedSpeciesForm.has(sid) && usedSpeciesForm.get(sid) !== suf,
        );
        if (sameRoot && !conflicts) {
          mergedBranches.push(toks);
          for (const [sid, suf] of toks) usedSpeciesForm.set(sid, suf);
        }
      }

      const nodes: Record<NodeKey, any> = {};
      const children: Record<NodeKey, NodeKey[]> = {};
      const conds: Record<string, string> = {};

      for (const chosen of mergedBranches) {
        let prev: [number, string] | null = null;
        const baseSuf = chosen[0]![1];
        for (const [sid, suf] of chosen) {
          const spForms = formsOf(sid);
          const f = formBySuffix(spForms, suf);
          if (!nodes[sid]) {
            nodes[sid] = {
              species_id: sid,
              name: (byId.get(sid) || { name_zh: String(sid) }).name_zh,
              form_id: f ? f.id : 0,
              types: f ? f.types || "" : "",
              form_suffix: suf,
              form_label: f && !f.is_default ? f.form_label || "" : "",
              is_current: sid === speciesId && suf === selSuf,
            };
          }
          if (prev !== null) {
            const prevSid: number = prev[0];
            const prevSuf: string = prev[1];
            const prevForms = formsOf(prevSid);
            const cand = evolutions.filter(
              (e) => e.from_species === prevSid && e.to_species === sid,
            );
            // 先检查目标是否有同种多形态分支（如白条纹野蛮鲈鱼→幽尾玄鱼雄/雌）
            const filteredByReq = cand.filter(
              (e) => matchFormRow(e.req_form, prevForms, prevSuf) !== "other",
            );
            const formSubBranches =
              !suf && filteredByReq.length > 1 ? distinctFormBranches(filteredByReq, spForms) : [];
            if (formSubBranches.length > 1) {
              delete nodes[sid];
              children[prevSid] = children[prevSid] || [];
              const wantCurSuf = speciesId === sid ? selSuf : "";
              const primaryIdx = Math.max(
                0,
                formSubBranches.findIndex((b) => formSuffixOf(b.form) === wantCurSuf),
              );
              formSubBranches.forEach((b, idx) => {
                const bsuf = formSuffixOf(b.form);
                const nKey: NodeKey = idx === primaryIdx ? sid : `${sid}:${bsuf || b.form.id}`;
                nodes[nKey] = {
                  species_id: sid,
                  name: (byId.get(sid) || { name_zh: String(sid) }).name_zh,
                  form_id: b.form.id,
                  types: b.form.types || "",
                  form_suffix: bsuf,
                  form_label: b.form.form_label || "",
                  is_current: sid === speciesId && idx === primaryIdx,
                };
                if (!children[prevSid]!.includes(nKey)) children[prevSid]!.push(nKey);
                conds[`${prevSid}|${nKey}`] = pickBestCondition(b.rows, game, {
                  includeChance: b.rows.some((r) => Boolean(r.percentage_chance)),
                });
              });
            } else {
              children[prevSid] = children[prevSid] || [];
              if (!children[prevSid]!.includes(sid)) children[prevSid]!.push(sid);
              const sufRegion = SUFFIX_REGION_ZH[suf];
              // 按 req_form + evo_form 精确匹配对应形态行（彻底解决普通六尾误用冰之石、阿罗拉穿山鼠误用Lv.22、斯魔茶双形态道具混淆）
              const exactMatches = cand.filter((e) => {
                const reqM = matchFormRow(e.req_form, prevForms, prevSuf);
                const evoM = matchFormRow(e.evo_form, spForms, suf);
                if (reqM === "other" || evoM === "other") return false;
                if (sufRegion) return !e.region || e.region === sufRegion;
                return !e.region;
              });
              const pool = exactMatches.length
                ? exactMatches
                : sufRegion
                  ? cand.filter((e) => e.region === sufRegion || !e.region)
                  : cand.filter((e) => !e.region);
              let cond = pickBestCondition(pool.length ? pool : cand, game);
              if (!sufRegion) {
                cond = cond.replace(/，?在[\u4e00-\u9fa5]+地区/g, "");
              }
              const regionSuf = SUFFIX_REGION_ZH[suf]
                ? suf
                : SUFFIX_REGION_ZH[baseSuf]
                  ? baseSuf
                  : "";
              const hasRegionInPool = pool.some((e) => e.region);
              if (regionSuf && !hasRegionInPool && !cond.includes(SUFFIX_REGION_ZH[regionSuf]!)) {
                const prefix = `在${SUFFIX_REGION_ZH[regionSuf]!}地区`;
                cond = cond && cond !== "进化" ? `${prefix}，${cond}` : `${prefix}进化`;
              }
              conds[`${prevSid}|${sid}`] = cond;
            }
          }
          prev = [sid, suf];
        }
      }
      return { root: primary[0]![0], nodes, children, conds, branched: true };
    }
  }

  // ---- 2. 常规家族：根向下构建树（支持同种多形态自动分叉展开） ----
  const nodes: Record<NodeKey, any> = {};
  const children: Record<NodeKey, NodeKey[]> = {};
  const conds: Record<string, string> = {};

  // 先建立根节点
  const rootForms = formsOf(root);
  const rootCurForm = root === speciesId && formSuffix ? formBySuffix(rootForms, formSuffix) : null;
  const rootForm = rootCurForm || rootForms.find((x) => x.is_default) || rootForms[0] || null;
  const rootSp = byId.get(root);
  nodes[root] = {
    species_id: root,
    name: rootSp ? rootSp.name_zh : String(root),
    form_id: rootForm ? rootForm.id : 0,
    types: rootForm ? rootForm.types || "" : "",
    form_suffix: formSuffixOf(rootForm),
    form_label: rootForm && !rootForm.is_default ? rootForm.form_label || "" : "",
    is_current: root === speciesId,
  };

  // 按 (from_species, to_species) 分组全部进化边
  const edgesByPair = new Map<string, Row[]>();
  const childSpeciesByParent = new Map<number, number[]>();
  for (const r of evolutions) {
    if (!family.has(r.from_species) || !family.has(r.to_species)) continue;
    const pk = `${r.from_species}|${r.to_species}`;
    let arr = edgesByPair.get(pk);
    if (!arr) {
      arr = [];
      edgesByPair.set(pk, arr);
    }
    arr.push(r);
    let kids = childSpeciesByParent.get(r.from_species);
    if (!kids) {
      kids = [];
      childSpeciesByParent.set(r.from_species, kids);
    }
    if (!kids.includes(r.to_species)) kids.push(r.to_species);
  }

  // BFS 展开子节点
  const bfs: number[] = [root];
  const visited = new Set<number>([root]);
  while (bfs.length) {
    const parentSid = bfs.shift()!;
    const kidSids = childSpeciesByParent.get(parentSid) || [];
    for (const kidSid of kidSids) {
      const pairRows = edgesByPair.get(`${parentSid}|${kidSid}`) || [];
      const kidForms = formsOf(kidSid);
      const kidSp = byId.get(kidSid);
      const formBranches = distinctFormBranches(pairRows, kidForms);

      children[parentSid] = children[parentSid] || [];

      if (formBranches.length > 1) {
        // 同种多形态分支（如岩狗狗→3种鬃岩狼人、熊徒弟→2种武道熊师、电音婴→2种颤弦蝾螈、
        // 妙喵→2种超能妙喵、爱吃豚→2种飘香豚、一对鼠→2种一家鼠、土龙弟弟→2种土龙节节）
        const wantCurSuf = speciesId === kidSid ? formSuffix || "" : "";
        const primaryIdx = Math.max(
          0,
          formBranches.findIndex((b) => formSuffixOf(b.form) === wantCurSuf),
        );
        const hasChance = pairRows.some((r) => Boolean(r.percentage_chance));
        formBranches.forEach((b, idx) => {
          const bsuf = formSuffixOf(b.form);
          const nKey: NodeKey = idx === primaryIdx ? kidSid : `${kidSid}:${bsuf || b.form.id}`;
          nodes[nKey] = {
            species_id: kidSid,
            name: kidSp ? kidSp.name_zh : String(kidSid),
            form_id: b.form.id,
            types: b.form.types || "",
            form_suffix: bsuf,
            form_label: b.form.form_label || "",
            is_current: kidSid === speciesId && idx === primaryIdx,
          };
          if (!children[parentSid]!.includes(nKey)) children[parentSid]!.push(nKey);
          conds[`${parentSid}|${nKey}`] = pickBestCondition(b.rows, game, {
            includeChance: hasChance,
          });
        });
      } else {
        const pickedForm =
          kidSid === speciesId && formSuffix
            ? formBySuffix(kidForms, formSuffix) || kidForms.find((x) => x.is_default) || null
            : kidForms.find((x) => x.is_default) || kidForms[0] || null;
        nodes[kidSid] = {
          species_id: kidSid,
          name: kidSp ? kidSp.name_zh : String(kidSid),
          form_id: pickedForm ? pickedForm.id : 0,
          types: pickedForm ? pickedForm.types || "" : "",
          form_suffix: formSuffixOf(pickedForm),
          form_label: pickedForm && !pickedForm.is_default ? pickedForm.form_label || "" : "",
          is_current: kidSid === speciesId,
        };
        if (!children[parentSid]!.includes(kidSid)) children[parentSid]!.push(kidSid);
        conds[`${parentSid}|${kidSid}`] = pickBestCondition(pairRows, game, {
          includeChance: pairRows.some((r) => Boolean(r.percentage_chance)),
        });
      }

      if (!visited.has(kidSid)) {
        visited.add(kidSid);
        bfs.push(kidSid);
      }
    }
  }

  /* U25：传说阿尔宙斯的叶/冰伊布双途径（道具或洗翠定点岩石） */
  if (game === "legends-arceus") {
    if (conds["133|470"]) conds["133|470"] = "使用叶之石，或在苔藓岩石附近升级";
    if (conds["133|471"]) conds["133|471"] = "使用冰之石，或在冰岩石附近升级";
  }

  return { root, nodes, children, conds };
}
