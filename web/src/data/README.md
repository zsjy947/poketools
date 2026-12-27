# data（数据访问层·唯一实现）

一切 UI 查询的数据入口——图鉴/招式/学习表/赛制/伤害计算的领域逻辑收拢在本目录的 TS 单实现（运行时 100% 离线，零网络请求）。目录清晰划分为两个子域与共享桥接层：

## 1. 图鉴与计算器子域（v2-compact 静态分片引擎）

数据源为构建期 Python 管线（`scripts/build_db.py` + `export_static_data.py`）生成的 `web/public/data/` 静态分片（33 表 + manifest，带 `data_version`）：

- `core.ts`：静态分片加载器、列式解包、表级缓存与多键索引。
- `pokemon/`：`dex.ts`（游戏/地区图鉴/全国图鉴）、`detail.ts`（详情/形态过滤/招式表）、`evolution.ts`（进化链）、`internal.ts`（形态后缀与游戏配置）。
- `lookup.ts`：努力值查询、三明治/甜甜圈/咖喱/野餐道具、生蛋链（多源 BFS）、属性相性表。
- `damage.ts`：伤害计算内核（对齐 `@smogon/calc` gen9，公式与取整链锁定，门禁 `tools/calib` 51+41）。
- `calc.ts`：伤害计算器元信息、单招/双侧 4 招批量装配与机制互斥校验。
- `api.ts`：强类型离线服务门面（直接包装 `pokemon/`、`lookup.ts`、`calc.ts`、`state/user.ts`，统一派发 `api-error` 事件，无任何 HTTP 请求）。
- `local-api.ts`：路径路由兼容薄层（仅保留供遗留字符串路由调用方使用，UI 页面已全部直连 `api.ts` 强类型函数）。

## 2. 模拟对战子域（Showdown Dex 封装）

面向队伍编辑器与模拟对战引擎（`engine-adapter`）：

- `index.ts`：Showdown `Dex` 中文视图门面（`dexFor`、`speciesView`、`moveView`、`itemView`、`abilityView`、`learnableMoves`、`natureList`）。
- `formats.ts`：赛制目录（构建期与单测校验）。
- `names.ts` / `zh-patch.ts`（手工修订表）/ `zh-gen.ts`（管线生成表）：官方简中译名双源与补丁机制。
- `battle-items.ts`：对战可携带道具白名单。

## 3. 共享常量与跨子域桥接

- `constants.ts`：领域常量唯一权威源（`TYPE_LIST`、`TYPE_ZH`、`STAT_KEYS`、`STAT_ZH`、`EV_NAMES`、`NATURE_ZH`、`ZH_NATURE_ID`、`POWER_LIST`、`POWER_COLORS`），`NATURE_ZH` 严格对齐 `tables/natures.json`。
- `bridge.ts`：Showdown `PokemonSet` ↔ PokéTools v2-compact 伤害计算 payload 实体解析桥（`setToCalcSide`），供 `DamageQuickCheck` 等跨子域场景复用。

分层约束：UI 不直接触碰引擎 `Dex`（`engine-adapter` 亦经本层取数）。
