/* 强类型离线数据服务层（100% 本地分片 + localStorage，零网络请求）。
 * 直接封装 data/pokemon/*、data/lookup.ts、data/calc.ts、state/user.ts，
 * 统一向 window 派发 api-error 事件，淘汰原 FastAPI HTTP 探针与字符串路由壳。 */
import { handle as localHandle } from "./local-api";
import * as pokemonApi from "./pokemon";
import type { EvolutionTree, FormBadge } from "./pokemon";
import * as lookupApi from "./lookup";
import * as calcApi from "./calc";
import type { Stats } from "./damage";
import * as userState from "../state/user";

export function apiErrorEvent(e: unknown): void {
  console.error(e);
  try {
    window.dispatchEvent(
      new CustomEvent("api-error", { detail: String((e as Error).message || e) }),
    );
  } catch {
    /* 无 window（测试环境） */
  }
}

async function runService<T>(fn: () => T | Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    apiErrorEvent(e);
    throw e;
  }
}

/* ---- 强类型领域契约 ---- */

export interface GameDex {
  id: string;
  name_zh: string;
  name_en: string;
  total: number;
}

export interface GameRow {
  id: string;
  name_zh: string;
  name_en: string;
  generation: number;
  features: string[];
  dexes: GameDex[];
  [k: string]: unknown;
}

export interface TypeChartData {
  types: string[];
  chart: Record<string, Record<string, number>>;
}

export interface NatureRow {
  id: number;
  identifier: string;
  name_zh: string;
  up: string | null;
  down: string | null;
}

export interface DexEntryRow {
  ndex: number;
  species_id: number;
  name_zh: string;
  name_en: string;
  types: string;
  form_id: number;
  caught: boolean;
  bst?: number | undefined;
  get_hint?: string | undefined;
}

export interface DexResponse {
  id: string;
  name_zh: string;
  name_en: string;
  game_id: string;
  game_zh: string | null;
  total: number;
  entries: DexEntryRow[];
}

export interface NationalDexEntry {
  ndex: number;
  species_id: number;
  name_zh: string;
  name_en: string;
  types: string;
  form_id: number;
  form_count: number;
  generation: number;
  badges: FormBadge[];
  caught: boolean;
}

export interface NationalDexResponse {
  total: number;
  entries: NationalDexEntry[];
}

export interface AbilityInfo {
  name: string;
  hidden: boolean;
  desc?: string;
}

export interface SpeciesRow {
  id: number;
  identifier?: string;
  name_zh: string;
  name_en: string;
  genus_zh?: string;
  shape_zh?: string;
  egg_groups?: string;
  capture_rate?: number;
  gender_rate?: number;
  is_legendary?: number | boolean;
  is_mythical?: number | boolean;
  generation?: number;
  [k: string]: unknown;
}

export interface PokemonFormRow {
  id: number;
  species_id?: number;
  identifier?: string;
  form_label?: string;
  is_default?: number | boolean;
  is_mega?: number | boolean;
  types: string;
  abilities?: string;
  hidden_abilities?: string;
  ability_list?: AbilityInfo[];
  height: number;
  weight: number;
  hp?: number;
  atk?: number;
  def?: number;
  spa?: number;
  spd?: number;
  spe?: number;
  ev_hp?: number;
  ev_atk?: number;
  ev_def?: number;
  ev_spa?: number;
  ev_spd?: number;
  ev_spe?: number;
  [k: string]: unknown;
}

export interface FlavorRow {
  game: string;
  version_label: string;
  text: string;
}

export interface GetMethodRow {
  game: string;
  version_label: string;
  location: string;
  method: string;
  note: string;
  form: string;
}

export interface EncounterRow {
  game_id: string;
  vg: number;
  location_en: string;
  min_level: number;
  max_level: number;
  [k: string]: unknown;
}

export interface PokemonDexRef {
  dex_id: string;
  ndex: number;
  dex_zh: string;
  game_id: string;
  game_zh: string | null;
}

export interface PokemonDetailResponse {
  species: SpeciesRow;
  default_form: PokemonFormRow | null;
  forms: PokemonFormRow[];
  selected_suffix: string;
  ev: Record<string, number>;
  base_stats: Record<string, number>;
  flavor: FlavorRow[];
  form_flavor: Record<string, FlavorRow[]>;
  get_methods: GetMethodRow[];
  encounters_api: EncounterRow[];
  dex_list: PokemonDexRef[];
  evolution: EvolutionTree;
  game: string | null;
}

export interface TmInfo {
  number: number;
  kind: "TM" | "TR";
  how: string;
  materials: string;
}

export interface PokemonMoveRow {
  method: string;
  level: number | null;
  mastery: number | null;
  move_id: number;
  name_zh: string;
  type_zh: string;
  damage_class: string;
  power: number | null;
  accuracy: number | null;
  pp: number;
  priority: number;
  flavor: string;
  tm?: TmInfo[];
  evolution?: boolean;
  recall?: boolean;
}

export interface MoveTab {
  key: string;
  label: string;
}

export interface PokemonMovesResponse {
  species: { id: number; name_zh: string };
  form: PokemonFormRow | null;
  game: string;
  vg: number;
  has_breeding: boolean;
  tabs: MoveTab[];
  groups: Record<string, PokemonMoveRow[]>;
}

export interface BreedChainNode {
  species_id: number;
  name: string;
  groups: string[];
  learn: string;
}

export interface BreedChainStep {
  from: BreedChainNode;
  to: BreedChainNode;
  shared_groups: string[];
}

export interface BreedChain {
  steps: BreedChainStep[];
  length: number;
}

export type BreedChainsResponse =
  | { ok: false; reason: string }
  | {
      ok: true;
      move: { id: number; name: string };
      target: { species_id: number; name: string; groups: string[] };
      min_length: number;
      chain_count: number;
      truncated: boolean;
      chains: BreedChain[];
      note: string;
    };

export interface EvLocation {
  location: string;
  method: string;
  version_label: string;
}

export interface EvRow {
  species_id: number;
  name_zh: string;
  name_en: string;
  form_id: number;
  types: string;
  ev: Record<string, number>;
  locations: EvLocation[];
  [k: string]: unknown;
}

export interface SandwichEffect {
  power: string;
  type: string;
  level: number;
}

export interface SandwichRow {
  no: number;
  name: string;
  effects: SandwichEffect[];
  ingredients: string;
  seasonings: string;
  how: string;
  _min_level: number;
  [k: string]: unknown;
}

export interface PicnicItemRow {
  no_rowid: number;
  kind: string;
  name: string;
  desc: string;
  how: string;
  price: number | string | null;
  [k: string]: unknown;
}

export interface DonutTypeRow {
  name: string;
  flavor: string;
  desc: string;
  [k: string]: unknown;
}

export interface SpecialDonutRow {
  name: string;
  sweet: number;
  spicy: number;
  sour: number;
  bitter: number;
  fresh: number;
  ingredients: string;
  power: string;
  target: string;
  rift: string;
  location: string;
  desc: string;
  [k: string]: unknown;
}

export interface BerryRow {
  name: string;
  sweet: number;
  spicy: number;
  sour: number;
  bitter: number;
  fresh: number;
  boost: number | string;
  energy: number;
  [k: string]: unknown;
}

export interface FlavorPowerRow {
  flavor: string;
  power: string;
  effect: string;
  lv1: string;
  lv2: string;
  lv3: string;
  prefix: string;
  [k: string]: unknown;
}

export interface DonutsResponse {
  intro?: string;
  types: DonutTypeRow[];
  special: SpecialDonutRow[];
  berries: BerryRow[];
  flavor_powers: FlavorPowerRow[];
}

export interface CurryRow {
  no: number;
  name: string;
  key_ingredient: string;
  desc: string;
  [k: string]: unknown;
}

export interface RecipeItemCounted {
  name: string;
  count: number;
}

export interface CustomRecipeEffect {
  power: string;
  type: string;
  level: number;
}

export interface CustomRecipeRow {
  id: number;
  profile_id?: number;
  game: string;
  name: string;
  effects: CustomRecipeEffect[];
  ingredients: RecipeItemCounted[] | string[];
  seasonings: RecipeItemCounted[] | string[];
  created_at?: string;
}

export interface CustomRecipeInput {
  profile_id?: number;
  game: string;
  name: string;
  effects: CustomRecipeEffect[];
  ingredients: RecipeItemCounted[];
  seasonings: RecipeItemCounted[];
}

export interface StateUpdateInput {
  profile_id?: number;
  dex_id: string;
  species_id: number;
  caught: boolean | number;
}

export interface StateUpdateResult {
  ok: boolean;
  synced_dexes: string[];
}

export interface StateBulkInput {
  profile_id?: number;
  dex_id: string;
  caught: boolean | number;
  species_ids: number[];
}

export interface StateBulkResult {
  ok: boolean;
  count: number;
}

export interface MetaSpeciesRow {
  id: number;
  name_zh: string;
  name_en: string;
}

export interface MetaItemRow {
  identifier: string;
  name_zh: string;
}

export interface ZGenericMeta {
  crystal_identifier: string;
  crystal_name: string;
  type: string;
  z_move_name: string;
}

export interface ZExclusiveMeta {
  crystal_identifier: string;
  crystal_name: string | null;
  species_id: number;
  form_suffix: string;
  base_move_id: number;
  z_move_name: string;
  power: number | null;
  damage_class: string;
  note: string;
}

export interface MetaZMoves {
  generic: ZGenericMeta[];
  exclusive: ZExclusiveMeta[];
}

export interface MetaMaxMoveRow {
  identifier: string;
  name_zh: string;
  type_zh: string;
  damage_class: string;
}

export interface MetaGmaxMoveRow {
  form_identifier: string;
  type_zh: string;
  gmax_move_name: string;
  power: number | null;
  [k: string]: unknown;
}

export interface CalcFormRow {
  id: number;
  form_label: string;
  identifier: string;
  types: string;
  abilities: string;
  ability_list: AbilityInfo[];
  is_mega: number;
  is_default?: number;
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
  [k: string]: unknown;
}

export interface CalcMoveRow {
  move_id: number;
  name_zh: string;
  type_zh: string;
  damage_class: string;
  power: number | null;
  accuracy: number | null;
  is_spread: number;
  first_gen: number;
  gens: number[];
}

export interface CalcSideInput {
  species_id: number | null;
  form_id: number | null;
  level: number;
  nature: string;
  evs: Record<string, number>;
  ivs: Record<string, number>;
  boosts?: Record<string, number>;
  ability: string;
  item: string;
  is_dynamax?: boolean;
  tera_type?: string;
}

export interface CalcSideFlagsInput {
  burn?: boolean;
  statuses?: string[];
  crit?: boolean;
  helping?: boolean;
  z_moves?: boolean[];
  screen?: string;
  sash?: boolean;
  friend_guard?: boolean;
  flower_gift?: boolean;
  steely?: boolean;
  battery?: boolean;
  power_spot?: boolean;
  foresight?: boolean;
  power_trick?: boolean;
  switching?: boolean;
  hazards?: {
    rocks: boolean;
    spikes: number;
    salt_cure: boolean;
    leech_seed: boolean;
  };
}

export interface CalcBatchRequest {
  attacker: CalcSideInput;
  defender: CalcSideInput;
  moves: {
    atk: Array<{ id: number; power?: number | undefined } | null>;
    dfd: Array<{ id: number; power?: number | undefined } | null>;
  };
  field?: {
    mode?: string | undefined;
    weather?: string | undefined;
    terrain?: string | undefined;
    auras?: { fairy: boolean; dark: boolean; break: boolean } | undefined;
    ruin?: { sword: boolean; beads: boolean; tablets: boolean; vessel: boolean } | undefined;
    gravity?: boolean | undefined;
    magic_room?: boolean | undefined;
    wonder_room?: boolean | undefined;
  };
  sides?: {
    atk?: CalcSideFlagsInput;
    dfd?: CalcSideFlagsInput;
  };
}

export interface CalcKoSummary {
  n?: number | null;
  guaranteed?: boolean;
  probs: Record<string, number>;
  [k: string]: unknown;
}

export interface CalcMoveResult {
  error?: string;
  rolls?: number[];
  min?: number;
  max?: number;
  pct_min?: number;
  pct_max?: number;
  hp?: number;
  hits?: number;
  ohko?: boolean;
  label?: string;
  ko?: CalcKoSummary;
  z_info?: {
    source: "exclusive" | "generic";
    name?: string;
    type?: string;
    power?: number | null;
    damage_class?: string;
    note?: string;
    no_damage?: boolean;
  };
  [k: string]: unknown;
}

export interface CalcBatchResponse {
  atk: { name: string; stats: Stats; results: Array<CalcMoveResult | null> };
  dfd: { name: string; stats: Stats; results: Array<CalcMoveResult | null> };
  hazard_hp: { atk: number; dfd: number };
}

/* ---- 直接强类型离线服务函数 ---- */

export function fetchGames(): Promise<GameRow[]> {
  return runService(() => pokemonApi.games() as Promise<GameRow[]>);
}

export function fetchTypeChart(): Promise<TypeChartData> {
  return runService(() => lookupApi.typechart());
}

export function fetchDex(
  dexId: string,
  params?: { filter?: string; type?: string; q?: string },
): Promise<DexResponse> {
  return runService(() => pokemonApi.dexEntries(dexId, params) as Promise<DexResponse>);
}

export function fetchNationalDex(): Promise<NationalDexResponse> {
  return runService(() => pokemonApi.nationalDex());
}

export function fetchPokemonDetail(
  speciesId: number,
  params?: { game?: string | undefined; form?: string | undefined; dex?: string | undefined },
): Promise<PokemonDetailResponse> {
  return runService(
    () => pokemonApi.pokemonDetail(speciesId, params) as Promise<PokemonDetailResponse>,
  );
}

export function fetchPokemonMoves(
  speciesId: number,
  params: { game: string; form_id?: number | undefined },
): Promise<PokemonMovesResponse> {
  return runService(
    () => pokemonApi.pokemonMoves(speciesId, params) as Promise<PokemonMovesResponse>,
  );
}

export function fetchBreedChains(
  speciesId: number,
  moveId: number,
  game: string,
): Promise<BreedChainsResponse> {
  return runService(
    () => lookupApi.breedChains(speciesId, moveId, game) as Promise<BreedChainsResponse>,
  );
}

export function fetchEvList(params: {
  stat: string;
  value?: number;
  game?: string;
  q?: string;
}): Promise<EvRow[]> {
  return runService(() => lookupApi.evFilter(params) as Promise<EvRow[]>);
}

export function fetchSandwiches(params?: {
  power?: string | undefined;
  ptype?: string | undefined;
  level?: number | undefined;
  sort?: string | undefined;
  q?: string | undefined;
}): Promise<SandwichRow[]> {
  return runService(() => lookupApi.sandwiches(params) as Promise<SandwichRow[]>);
}

export function fetchPicnicItems(params?: { kind?: string }): Promise<PicnicItemRow[]> {
  return runService(() => lookupApi.picnicItems(params) as Promise<PicnicItemRow[]>);
}

export function fetchDonuts(): Promise<DonutsResponse> {
  return runService(() => lookupApi.donuts() as Promise<DonutsResponse>);
}

export function fetchCurries(params?: {
  q?: string;
  key_ingredient?: string;
}): Promise<CurryRow[]> {
  return runService(() => lookupApi.curries(params) as Promise<CurryRow[]>);
}

export function fetchCustomRecipes(game?: string): Promise<CustomRecipeRow[]> {
  return runService(
    () => userState.listCustomRecipes(game ? { game } : undefined) as CustomRecipeRow[],
  );
}

export function createCustomRecipe(body: CustomRecipeInput): Promise<CustomRecipeRow> {
  return runService(() => userState.addCustomRecipe(body) as CustomRecipeRow);
}

export function deleteCustomRecipe(recipeId: number): Promise<{ ok: boolean }> {
  return runService(() => userState.delCustomRecipe(recipeId));
}

export function updateCaughtState(body: StateUpdateInput): Promise<StateUpdateResult> {
  return runService(() => userState.setState(body));
}

export function bulkUpdateCaughtState(body: StateBulkInput): Promise<StateBulkResult> {
  return runService(() => userState.setStateBulk(body));
}

export function fetchMetaSpecies(): Promise<MetaSpeciesRow[]> {
  return runService(() => calcApi.metaSpecies());
}

export function fetchMetaItems(): Promise<MetaItemRow[]> {
  return runService(() => calcApi.metaItems());
}

export function fetchMetaAbilities(): Promise<string[]> {
  return runService(() => calcApi.metaAbilities());
}

export function fetchMetaZMoves(): Promise<MetaZMoves> {
  return runService(() => calcApi.metaZMoves() as Promise<MetaZMoves>);
}

export function fetchMetaMaxMoves(): Promise<MetaMaxMoveRow[]> {
  return runService(() => calcApi.metaMaxMoves());
}

export function fetchMetaGmaxMoves(): Promise<MetaGmaxMoveRow[]> {
  return runService(() => calcApi.metaGmaxMoves() as Promise<MetaGmaxMoveRow[]>);
}

export function fetchMetaNatures(): Promise<NatureRow[]> {
  return runService(() => calcApi.metaNatures() as Promise<NatureRow[]>);
}

export function fetchCalcForms(speciesId: number): Promise<CalcFormRow[]> {
  return runService(() => calcApi.calcForms(speciesId));
}

export function fetchCalcMoves(speciesId: number): Promise<CalcMoveRow[]> {
  return runService(() => calcApi.calcMoves(speciesId));
}

export function runCalcBatch(body: CalcBatchRequest): Promise<CalcBatchResponse> {
  return runService(() => calcApi.calcBatch(body) as Promise<CalcBatchResponse>);
}

/* ---- 遗留路径路由兼容导出（恒走本地分片，零网络请求） ---- */
export function apiGet(url: string, params: Record<string, unknown> = {}): Promise<unknown> {
  return runService(() => localHandle("GET", url, params));
}

export function apiSend(method: string, url: string, body?: unknown): Promise<unknown> {
  return runService(() => localHandle(method, url, body));
}

/* UI 面向领域常量：单源在 ./constants（此处 re-export 维持既有 import 路径） */
export { TYPE_LIST, STAT_KEYS, STAT_ZH, EV_NAMES, POWER_LIST, POWER_COLORS } from "./constants";
