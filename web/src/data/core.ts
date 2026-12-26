/* 本地数据访问层：紧凑列式 JSON 分片加载（浏览器 fetch / Node fs 注入两用）+
 * 并发去重（inflight）+ 表缓存与多键常驻索引。
 * 分片布局见 scripts/export_static_data.py（v2-compact，向后兼容 v1 对象行格式）。 */

export type Row = Record<string, any>;
export type Loader = (rel: string) => Promise<any>;

const cache = new Map<string, any>(); // 相对路径 → 解析后的原始 JSON
const inflight = new Map<string, Promise<any>>(); // 并发加载去重
const tableCache = new Map<string, Row[]>(); // 表名 / learnsets:vg → 已解包的行数组
const tableInflight = new Map<string, Promise<Row[]>>(); // 并发解包去重
const learnsetsByFormCache = new Map<number, Map<number, Row[]>>(); // vg → Map(form_id → rows[])
const idx = new Map<string, Map<any, Row[]>>(); // `${table}:${keyName}` → Map(k → rows[])
const uidx = new Map<string, Map<any, Row>>(); // `${table}:${keyName}` → Map(k → row)
const clearHooks = new Set<() => void>();

let baseDir = "data/"; // 浏览器：相对 index.html；Node 驱动可覆写
let loader: Loader | null = null; // 默认 fetch

export function setLoader(fn: Loader, dir?: string): void {
  loader = fn;
  if (dir !== undefined) baseDir = dir;
}

export function onClearCache(fn: () => void): void {
  clearHooks.add(fn);
}

async function load(rel: string): Promise<any> {
  if (cache.has(rel)) return cache.get(rel);
  const pending = inflight.get(rel);
  if (pending) return pending;
  if (!loader) {
    loader = (p: string) =>
      fetch(baseDir + p).then((r) => {
        if (!r.ok) throw new Error("本地数据缺失：" + p);
        return r.json();
      });
  }
  const p = Promise.resolve(loader(rel))
    .then((data) => {
      cache.set(rel, data);
      inflight.delete(rel);
      return data;
    })
    .catch((err) => {
      inflight.delete(rel);
      throw err;
    });
  inflight.set(rel, p);
  return p;
}

/** 列式 {cols, rows: [[...], ...]} 解包为对象行数组（同时兼容旧版对象行格式）。 */
function unpackTable(payload: any): Row[] {
  if (!payload || !Array.isArray(payload.rows)) return [];
  const cols: string[] | undefined = payload.cols;
  if (!Array.isArray(cols)) return payload.rows as Row[];
  const rows = payload.rows as any[][];
  const nCols = cols.length;
  const out = new Array<Row>(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const arr = rows[i]!;
    const obj: Row = {};
    for (let j = 0; j < nCols; j++) obj[cols[j]!] = arr[j];
    out[i] = obj;
  }
  return out;
}

function unpackLearnsets(payload: any): Row[] {
  if (!payload || !Array.isArray(payload.rows)) return [];
  if (!Array.isArray(payload.cols)) return payload.rows as Row[];
  const vg: number = payload.vg;
  const methods: Array<string | null> = payload.methods || [];
  const rows = payload.rows as any[][];
  const out = new Array<Row>(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    out[i] = {
      form_id: r[0],
      move_id: r[1],
      method: methods[r[2]] ?? null,
      vg,
      level: r[3],
      mastery: r[4],
    };
  }
  return out;
}

export async function table(name: string): Promise<Row[]> {
  const cached = tableCache.get(name);
  if (cached) return cached;
  const pending = tableInflight.get(name);
  if (pending) return pending;
  const p = load(`tables/${name}.json`)
    .then((payload) => {
      const rows = unpackTable(payload);
      tableCache.set(name, rows);
      tableInflight.delete(name);
      return rows;
    })
    .catch((err) => {
      tableInflight.delete(name);
      throw err;
    });
  tableInflight.set(name, p);
  return p;
}

export async function learnsetsByVg(vg: number): Promise<Row[]> {
  const key = `ls:${vg}`;
  const cached = tableCache.get(key);
  if (cached) return cached;
  const pending = tableInflight.get(key);
  if (pending) return pending;
  const p = load(`learnsets/vg${vg}.json`)
    .catch(() => ({ rows: [] }))
    .then((payload) => {
      const rows = unpackLearnsets(payload);
      tableCache.set(key, rows);
      tableInflight.delete(key);
      return rows;
    });
  tableInflight.set(key, p);
  return p;
}

/** 按 form_id 建索引的 learnsets 切片（形态切换 / 招式表加载 O(1) 查表）。 */
export async function learnsetsByVgAndForm(vg: number): Promise<Map<number, Row[]>> {
  let m = learnsetsByFormCache.get(vg);
  if (m) return m;
  m = new Map<number, Row[]>();
  for (const r of await learnsetsByVg(vg)) {
    let arr = m.get(r.form_id);
    if (!arr) {
      arr = [];
      m.set(r.form_id, arr);
    }
    arr.push(r);
  }
  learnsetsByFormCache.set(vg, m);
  return m;
}

export interface CalcMoveSummary {
  move_id: number;
  gens: number[];
}

/** 伤害计算器全世代学习集摘要（读取预聚合单文件 learnsets_all.json，O(moves) 解码）。 */
export async function learnsetsAllSummaryOf(sid: number): Promise<CalcMoveSummary[]> {
  const data = await load("learnsets_all.json").catch(() => null);
  const flat: number[] | undefined = data?.by_species?.[String(sid)];
  if (!Array.isArray(flat) || !flat.length) return [];
  const out: CalcMoveSummary[] = [];
  for (let i = 0; i < flat.length; i += 2) {
    const moveId = flat[i]!;
    const mask = flat[i + 1]!;
    const gens: number[] = [];
    for (let g = 1; g <= 12; g++) {
      if (mask & (1 << g)) gens.push(g);
    }
    if (gens.length) out.push({ move_id: moveId, gens });
  }
  return out;
}

/** 野生遭遇去重紧凑视图（读取单文件 encounters.json，按物种 O(1) 取出）。 */
export async function encountersOf(sid: number): Promise<Row[]> {
  const data = await load("encounters.json").catch(() => null);
  if (!data || !data.by_species) return [];
  const items: number[][] | undefined = data.by_species[String(sid)];
  if (!Array.isArray(items) || !items.length) return [];
  const games: string[] = data.games || [];
  const locs: string[] = data.locs || [];
  return items.map((r) => ({
    vg: r[0],
    game_id: games[r[1]!] || "",
    species_id: sid,
    location_en: locs[r[2]!] || "",
    min_level: r[3],
    max_level: r[4],
  }));
}

export async function manifest(): Promise<any> {
  return load("manifest.json");
}

// ---- 常驻多键索引（懒建；复合键 `${table}:${keyName}` 彻底避免同表多索引碰撞） ----
export async function index(
  name: string,
  keyName: string,
  keyFn: (r: Row) => any,
): Promise<Map<any, Row[]>> {
  const ck = `${name}:${keyName}`;
  let m = idx.get(ck);
  if (!m) {
    m = new Map<any, Row[]>();
    for (const r of await table(name)) {
      const k = keyFn(r);
      let arr = m.get(k);
      if (!arr) {
        arr = [];
        m.set(k, arr);
      }
      arr.push(r);
    }
    idx.set(ck, m);
  }
  return m;
}

export async function uniqueIndex(
  name: string,
  keyName: string,
  keyFn: (r: Row) => any,
): Promise<Map<any, Row>> {
  const ck = `${name}:${keyName}`;
  let m = uidx.get(ck);
  if (!m) {
    m = new Map<any, Row>();
    for (const r of await table(name)) m.set(keyFn(r), r);
    uidx.set(ck, m);
  }
  return m;
}

export function clearCache(): void {
  cache.clear();
  inflight.clear();
  tableCache.clear();
  tableInflight.clear();
  learnsetsByFormCache.clear();
  idx.clear();
  uidx.clear();
  for (const fn of clearHooks) fn();
}
