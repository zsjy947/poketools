# PokéTools 架构总纲（ARCHITECTURE）

> 本文是项目**当前实现**的唯一权威设计文档，由 DESIGN.md / PLAN.md（四期规范）/ SELF-ITERATION.md
> 与五期两份更新计划（UPDATE-PLAN / CALC-UPDATE-PLAN）合并而成，只保留仍在生效的方案；
> 已被推翻的内容压缩进 §10 变更历史。数据缺口见 `DATA-GAPS.md`，操作手册见 `USER-MANUAL.md`，
> 未完成/延后/否决事项见 `ROADMAP.md`。

## §1 技术栈与架构（终态，2026-10-03 统一化改造合入）

| 层 | 选型 | 说明 |
|---|---|---|
| 构建期管线 | Python 3.10 + SQLite | PokeAPI CSV + 52poke/PokemonDB 抓取 → `data/poketools.db` → 静态分片导出 |
| 唯一前端 | **web/**（React 18 + TS strict + Vite + zustand + vitest） | 控制台级统一壳（可折叠侧栏 `228px`/`68px` + `48px` 顶栏 + `Ctrl+K` 命令面板 + `#/settings` 设置中心）；hash 路由 `#/home #/games #/game/:id/:feature #/national #/pokemon/:id #/calc #/battle #/settings`；计算器/对战 keep-alive 常驻，设置页与命令面板按需懒加载 |
| 领域逻辑 | `web/src/data/*.ts` **TS 单实现** | damage/calc/pokemon/lookup/local-api + `state/{user,workspace,backup,draft-bridge}.ts`（伤害公式、数据访问、生蛋链与跨页草稿桥接唯一事实源） |
| 窗口壳 | Tauri 2 | `web/src-tauri`；custom-protocol 内嵌 `web/dist` 全部资产；NSIS 安装包 + 便携 exe |
| 存储 | 构建期 SQLite + 运行时 localStorage | `data/poketools.db`（静态源）→ `web/public/data` 分片（33 表+manifest+一致性门禁）；用户状态 `pkt.caught_state.v1`/`pkt.custom_recipes.v1`/`pkt.workspace.v1` + 模拟对战键（支持设置中心 GUI v2 全量与旧版 JSON 导入导出） |
| 运行时 | 完全离线 | 零 API、零网络请求；本地引擎即唯一数据通路 |

架构原则：

- 静态库由脚本重建，应用代码**绝不**改写管线产物；数据只经管线（build_db → export_static_data）。
- **单一实现**：Python 侧 damage/breeding/routers 已退役；公式层唯一对拍门禁 = `web/tests/calib.test.ts`（vitest 读 tools/ 基准）。
- 功能入口**按游戏组织**（`games.features`），伤害计算器与模拟对战为全局独立入口。
- 静态检查：web 侧 `tsc --noEmit + eslint + prettier`；python 侧 `ruff check scripts/ tests/`（零告警基线）。

## §2 数据管线与数据源

```bash
git clone --depth 1 https://github.com/PokeAPI/pokeapi data/raw/pokeapi   # 一次性
python scripts/build_db.py            # PokeAPI CSV -> data/poketools.db（可重复执行，重建）
python scripts/build_z_moves.py       # 52poke「Ｚ招式」页 -> data/curated/z_moves.json（需先跑一次 build_db）
python scripts/build_db.py            # 二次执行装入 Z 纯晶 items 与 z_exclusive
python scripts/scrape_52poke.py       # 52poke wiki -> data/curated/*.json + 合并入库
python scripts/fetch_sprites.py       # 官方绘图（三级回退）-> web/public/pkt/
python scripts/fetch_calc_assets.py   # 全量道具图标 + 机制图标（极巨/太晶19种）-> assets/items + assets/mechanism
python scripts/fetch_sprites_52poke.py # 52poke 兜底：残余形态图/道具图 -> curated/sprite_overrides_52poke.json + TODO.json
python scripts/fetch_feature_images.py / fetch_sandwich_images.py   # 特化页配图 -> dist/assets
python scripts/make_icon.py           # 精灵球应用图标
python scripts/export_static_data.py  # db 读侧 -> web/public/data/ JSON 分片（本地模式数据源；含全表 diff 硬门禁）
python scripts/check_web_assets.py    # web/public 资产清单核对（表行数 vs DB/绘图/精灵图/资产族）
python scripts/sync_zh_patches.py --check  # poketools.db ↔ web/src/data 中文补丁覆盖率/分歧审计（另支持 --report-json / --export-missing）
cd web && pnpm test                   # 公式对拍门禁：calib.test.ts 读 tools 基准（51 案例 + 41 威力表）
```

桌面瘦身构包（可选，~433 MB 体积缩减）：构建前设置环境变量 `POKETOOLS_LITE_SPRITES=1`（`web/vite.config.ts`
内 `liteSpritesPlugin` 在 `vite build` 收尾阶段剔除 `dist/sprites/{ani,ani-back,ani-shiny}`，运行时由
`battle/sprites.ts` 回退至 `sprites/dex` 静态图，与安卓端口径一致；默认未设置时保持全量动画）。配合
`python scripts/package_release.py --lite` 可在 `release/` 中与标准版共存归档为
`宝可梦工具助手_{ver}_x64-lite-setup.exe` / `_x64-lite-portable.exe` 并统一重算 `SHA256SUMS`。

build_db 重建采用**连接内就地 DROP 重建**：Windows 下直接删除 `poketools.db` 可能遇 unlink 幻影锁
（文件句柄未释放），就地 DROP 各表再建对句柄占用免疫——重建失败勿只想着删文件。

### 静态化管线（路线 B / APK 基座，v2-compact 紧凑存储）

- **导出**：`export_static_data.py` 33 表 → `web/public/data/`（gitignore 可重建，**~5.7MB / 37 文件**，较 v1 的 57MB / 1690 文件缩减 ~90%、APK/ZIP 压缩后 ~1.1MB）：
  - 常规 30 表：`tables/*.json` 列式紧凑格式 `{table, cols, rows: [[...], ...]}`（保持 rowid 序，100% 无损）；
  - `learnsets`：按 vg 分片 `learnsets/vg{id}.json`（5 文件），列式 + `methods` 字符串池（100% 无损）；
  - `learnsets_all`：预聚合单文件 `learnsets_all.json`（`{by_species: {sid: [move_id, gen_mask, ...]}}`，仅 ~0.6MB，原 1025 文件 33.3MB）；
  - `encounters`：去重紧凑单文件 `encounters.json`（`{games, locs, by_species}`，仅 ~0.2MB，原 629 文件 8.4MB）；
  - `manifest.json`（`format: "v2-compact"` + `data_version` 行数指纹 + 文件清单与体积）。
- **运行时加载与索引**（`web/src/data/core.ts`）：并发 `inflight` 去重、列式按需解包缓存、复合键常驻索引 `index()` / `uniqueIndex()` / `learnsetsByVgAndForm()`（避免频繁线性扫描）。
- **一致性硬门禁**（go/no-go）：① 脚本内置导出后全表回读逐行逐字段 diff 零差异；
  ② `scripts/check_web_assets.py` 资产清单核对（manifest 行数 vs DB、官方绘图/对战精灵图/资产族）。
  （历史上另有 524 调用 py↔js 等价终验与 calib-js.mjs，终态统一改造最后一次全绿后随双实现一起退役；
  公式对拍由 `web/tests/calib.test.ts` 以同基准继续锁定。）
- 语义对齐要点（移植时踩过的坑，勿回退）：Python `.get(key, True)` 的「键缺失 ≠ 键为 None」
  （多重鳞片满血判定用 undefined 哨兵区分）；生蛋链 chains 顺序源自 Python set 迭代序
  （等价性验证做序无关规范化）；字典整数键迭代序差异用 Map（插入序）规避；
  字符串排序是码点序（localeCompare 不等价）；表缓存行不可变异（detail 挂 ability_list 曾污染缓存）。

### 安卓端（WebView 壳 + apx 流水线，2026-11-03 恢复）

`android/` 目录 = 零 Gradle 的 WebView 壳工程，构建流水线由共享工具链
`<工作区>/archived/android-pack`（apx：aapt2 → javac → d8 → 合 dex → zipalign →
apksigner）提供；旧 Tauri 2 壳线（`apk/`）已于 2026-10-02 迁 `archived/android` 分支存档，
其 js/local 本地引擎架构已被现 TS 单实现取代，不再恢复。

- **构建**：`python android/build_apk.py`（首次先 `--selfcheck` 工具链自检、
  `--init-keystore` 生成签名密钥）。产物 `android/output/poketools_v{version}.apk`
  （v1.0.2 实测 114.2MB ≤120MB 门禁；资产 ~197MB，JSON 分片 deflate 收益大）。
- **壳实现**（`MainActivity.java`）：虚拟 https 域 `appassets.poketools` 经
  `shouldInterceptRequest` 从 `assets/www/` 服务——不用 file://（前端 fetch 分片
  在 file:// 被 WebView 拒绝）；fetch/localStorage/ES module（严格 MIME）全兼容。
  竖屏锁定、零权限（运行时完全离线）、返回键 = 前端弹层 → hash 历史 → 退出；
  JS 弹层（alert/confirm/prompt）经 WebChromeClient 以原生对话框落地（未设该
  client 时 Chromium 静默取消，前端确认框/命名输入会全部失效）；渲染进程崩溃
  时销毁并重建 WebView（onRenderProcessGone）。
- **资产钩子**（`prepare_assets.py`）：`pnpm build` → 拷贝 `web/dist` 到
  `assets/www/`，**排除** `sprites/{ani,ani-back,ani-shiny}`（对战动画 GIF ~445MB
  不进包；battle/sprites.ts 候选链自动回退 `sprites/dex` 静态像）；写 `meta.js`
  版本标记（pack.toml version_marker 守卫消费）。
- **版本单一来源** = `web/package.json`（`scripts/appversion.py` 构建期读取，
  与桌面 Tauri 同源）；versionCode = 主×10000+次×100+修订（apx 公式）。
- **共享工具链改造**（android-pack 24b9bf6）：资产合入由 aapt2 `-A` 改为
  zipfile 逐条目——Windows 版 aapt2 打不开非 ASCII 文件名（curry_咖喱 SWSH.png
  等 56 项中文名资产首撞）；条目名恒 UTF-8，压缩策略镜像原 `-A`。
- **移动端 UI（2026-11-03 重设计为原生分支）**：`useIsMobile()`（≤768）驱动页面级
  JSX 分支（`components/mobiledex.tsx` + `mobile-native.css`，`mx-` 前缀）——图鉴列表
  改列表行模式（吸顶搜索/pills/筛选抽屉/吸底批量条）、游戏中心全宽横幅卡；桌面渲染
  路径零改动。老内核兼容三件套：vite target es2020（Chromium 83 无 `??=`）、
  color-mix `@supports` 回退、导航互斥不依赖 `:has()`；实机（模拟器 WebView 83）
  全功能验证。mobile.css 保留为通用竖屏断点层（详情/特化页/计算器）。
- **模拟器冒烟**：AEHD 驱动安装（管理员跑一次
  `D:\Toolsndroid-sdk\extras\google\Android_Emulator_Hypervisor_Driver\silent_install.bat`）
  后 `emulator -avd test30`（1080×2340 竖屏 Pixel 5）即可 adb install 截图巡检。

### PokeAPI（离线整包 CSV）

- 来源 `data/v2/csv/*.csv`，简体中文语言 id=12（en=9）。
- **现行版本组（vg）映射**（唯一权威表）：

  | 游戏 | vg | 备注 |
  |---|---|---|
  | 剑盾 | 20/21/22 | 图鉴/学习集取 20；TR（100-199）在 machines vg20 |
  | 晶灿钻石·明亮珍珠 | 23 | 图鉴同 DP 神奥图鉴 151 只（original-sinnoh）；PokeAPI machines 仅 17 条，TM001-100 由 52poke 补全 |
  | 传说 阿尔宙斯 | 24 | 无 TM/生蛋/特性机制 |
  | 朱紫 | 25/26/27 | **machines 只导 vg25**（26/27 同号重复）；tutor 数据在 52poke 为「回忆」，与 level=0 一起进「进化&回忆」tab |
  | 传说 Z-A | 30/31 | 学习集：52poke 主源 + PokemonDB 兜底写入 vg30；machines 导 vg30+vg31（31=异次元 DLC TM108-160）。**vg32 是 Pokémon Champions 的 train 数据，与 Z-A 无关，勿导入** |

- learnsets **保留 level=0** 原语义（「进化时学会」，build_db 不再强制改 1）。
- 招式 `is_spread`：target_id ∈ {9,11,14}（all-other-pokemon/all-opponents/all-pokemon）→ 双打扩散 ×0.75。
- 已知坑：蛋组标识符 `ground/plant/humanshape/indeterminate/no-eggs`；natures.csv stat_id 顺序 1=hp..6=spe。

### 52poke 中文维基（MediaWiki API，补 PokeAPI 缺口）

- 提供：各游戏简中图鉴描述、捕捉方式（get_methods，**含形态标记行**：pos1 形如 `0037A` → form 列存标记字母）、
  特性文案（`{名}（特性）` 页的 特性效果/特性说明）、TM 获取与素材、BDSP 与 Z-A 学习集、
  三明治/甜甜圈/咖喱/食材调味料表、Ｚ招式泛用/专属表、风味力量（人工整理）。
- 抓取统一走 `scripts/wiki_client.py`：批量 wikitext（≤50 标题/批）+ `data/raw/52poke-cache/` 缓存 +
  imageinfo 直链下载（Special:FilePath 对脚本 403）；**API 把标题下划线规范化成空格**，查表键要统一。
  wikitext 写缓存前做 **OpenCC t2s 繁→简**（部分页面源码为繁体、API variant 不作用于 revisions 内容；
  缓存键 `.zhcn` 与旧繁体缓存隔离，2026-10-31 全量重抓清零，见 DATA-GAPS §一.7）。
- 解析失败条目一律落 `data/curated/TODO.json`，禁止静默丢弃；界面缺失数据标「待补充」。
- 招式/特性译名代差（磷火↔鬼火、飘浮↔漂浮 等）由 `MOVE_NAME_ALIASES` / 特性列表页两侧标题兜底映射。

## §3 数据库 Schema

### poketools.db（静态，构建期重建）

核心：`games`（features JSON）· `regional_dexes`+`dex_entries` · `species`（含 evolves_from、**shape_zh 体型**）·
`forms`（属性/种族值/努力值/形态标签/特性/隐藏特能，含 Z-A 异次元 `*-mega-z` 三形态；
烈咬陆鲨Ｚ补第二属性地面、波导防护补简中名——PokeAPI 缺漏见 DATA-GAPS §二.5）· `moves`（含 **is_spread**）·
`learnsets`（仅目标游戏，含 Z-A mastery 与 level=0 进化语义）· `learnsets_all`（全世代，计算器用）·
`machines` · `vgs` · `natures` · `evolutions`（进化条件 28 列，冷门机制已建模）

五期新增：

| 表 | 用途 |
|---|---|
| `abilities(ability_id, name_zh, intro, effect, extra)` | 特性文案（名称层来自 PokeAPI，文案由 scrape 抓 52poke 填充，310/374） |
| `items(id, identifier, name_zh)` | 全量道具 2127 + 注入 Z 纯晶 35（identifier 供图标路径） |
| `z_exclusive` | 专属 Z 映射（(species+原始招式)→专属 Z 招式/纯晶，22 行；form_suffix 支持逗号分隔多后缀——帽子皮卡丘 7 形态） |
| `z_generic(type, z_move_name, crystal_identifier, crystal_id)` | 泛用 Z 官方名（属性→Z 招式名+纯晶，18 行，CALC-FIX 起 z_move_name 入库下发） |
| `gmax_moves(species_id, form_identifier, gmax_move_name, type_zh, power)` | 超极巨专属招式（34 个 `*-gmax` 形态一一对应；power 仅存 160 特判三条，null=属性档位换算；52poke「极巨招式」页 curated） |
| `evo_branches(family_key, species_id, form_suffix, branch)` | 地区形态分支进化链（29 族 curated `evo_branches.json`） |
| `dex_default_forms(dex_id, species_id, form_id)` | 图鉴默认展示形态（curated 增补 + 按可用性自动派生 125 行） |
| `form_game_availability(form_id, game_id)` | 形态×游戏可用性（curated `form_game_availability.json`；`game='-'` 哨兵=全游戏隐藏；未收录形态默认全游戏可见） |

52poke 合并：`get_methods`（含 **form 标记列**）· `dex_flavor` · `form_flavor`（形态独立介绍 600 行）·
`tm_how` · `sandwiches`；特化：`picnic_items` · `donut_types` · `special_donuts` · `berries` ·
`flavor_powers` · `curries` · `encounters`（剑盾英文兜底）· `move_flavor`

### userstate.db（3 表，用户可写）

`profiles`（固定默认档案 id=1）· `caught_state(profile_id, dex_id, species_id, caught, note)` ·
`custom_recipes`（ingredients/seasonings 存 `[{name,count}]` JSON，读取兼容旧字符串数组/顿号文本）

> web 端等价实现为 localStorage（`web/src/state/user.ts`）：`pkt.caught_state.v1` 结构
> `{dexId: {speciesId: 0|1}}` 不变，新增 **`national` 伪 dexId 键**（零 schema 迁移）；
> 无地区图鉴归属的物种（如小拉达）仅落在 national 键。

## §4 端点映射（本地引擎 = `web/src/data/local-api.ts`，签名与原 FastAPI 一致）

> 原 REST 端点已随 FastAPI 退役；下表路径即 `localApi.handle(method, path, params)` 的调度键，
> 由 `web/src/data/api.ts` 直接调用（无 HTTP）。

| 方法与路径 | 说明 |
|---|---|
| `GET /api/games` | 游戏列表 + features + 各图鉴计数 |
| `GET /api/national` | 全国图鉴：全 1025 物种（默认一般形态图/属性/世代/形态类别标记/形态数，含 national 捕捉态） |
| `GET /api/dex/{dex_id}?profile&filter&type&q` | 图鉴条目（含捕捉状态；form 优先 dex_default_forms 覆盖） |
| `PUT /api/state` · `POST /api/state/bulk` | 捕捉标记 / 批量（**物种级全局传播**：所在全部图鉴跨游戏 + `national` 伪 dexId 同步，勾/取消一致；2026-10-17 起随全国图鉴上线，替代原「同游戏同步」） |
| `GET /api/state/counts?profile` | 全部图鉴已捕捉计数（一次返回） |
| `GET /api/pokemon/{id}?game=&form=&dex=` | 详情（介绍/获取方式/进化链/形态按游戏与形态裁剪；form=后缀驱动分支与过滤，dex=默认选中覆盖形态） |
| `GET /api/pokemon/{id}/moves?game=&form_id=` | 招式分组表（tab 随游戏；朱紫含「进化&回忆」；TM 展开 how/materials） |
| `GET /api/breed-chains?species_id&move_id&game` | 蛋招式最短生蛋链（多源 BFS） |
| `GET /api/ev?stat&value&game&q` | 努力值反筛（含图鉴默认形态覆盖 + locations 野外地点） |
| `GET /api/meta/typechart` · `natures` · `species` | 元数据 |
| `GET /api/meta/items` · `GET /api/meta/abilities` | **全量**道具（2127）/ 特性列表（计算器无游戏上下文） |
| `GET /api/meta/z-moves` | Z 纯晶表：泛用 18（**含 type 与 z_move_name 官方名**）+ 专属 22（含 species/招式映射） |
| `GET /api/meta/max-moves` | 极巨招式官方名 19 行（18 属性 + 极巨防壁，供前端 属性→极巨名 映射） |
| `GET /api/meta/gmax-moves` | 超极巨专属招式 34 行（form_identifier→官方名/属性/威力特判） |
| `GET /api/sandwiches` · `picnic-items` · `donuts` · `curries` | 特化功能数据 |
| `GET/POST/DELETE /api/custom-recipes` | 自定义食谱（数量版校验：Z-A 树果总数 3~8） |
| `GET /api/calc/forms?species_id=` | 计算器形态（含六项种族值，修复恒「—」） |
| `GET /api/calc/moves?species_id=` | 全世代招式并集（**含变化招式**，含 is_spread） |
| `POST /api/calc` | 单次伤害计算（支持 z_move 专属映射解析；`power_trick`/`defender_power_trick` 攻防实际值互换；`defender_switching_out` 防守方换下场=追打×2） |
| `POST /api/calc/batch` | **一次算双方×4招**（替代串行 8 POST；招式项可为 `{id, power}` 带威力覆盖；sides 支持 per-side `power_trick`/`switching`；gmax 形态+极巨自动装配专属招式威力） |
| `GET /api/version` | 应用版本（构建期注入；前端版本横幅/关于信息核对用） |

已删除：`/api/calc/compare-forms`（五期随 UI 移除）、`/api/profiles`（四期 P3-1 下线）。

## §5 伤害计算器

引擎 `web/src/data/damage.ts` + 装配校验 `web/src/data/calc.ts` + 界面 `web/src/pages/CalcPage.tsx`（页面装配与状态）+
`web/src/pages/calc/`（2026-10-08 自 CalcPage 纯位移拆出，行为零变更：`model.ts` 共享模型与缓存预热 +
`FilterSelect`/`SideEditor`/`SummaryCard`/`FieldPanel`/`SideStatusCol`/`MoveChip` 六组件）。
只保留现代公式（阿尔策斯/Z-A 公式已随四期 P4-1 移除）。对齐 `@smogon/calc` gen9 修正链全量扩展。

### 公式与取整语义（勿改顺序）

```
威力阶段 bpMods(帮助6144/场地5325·2048/气场5448·3072/蓄电池·能量点5325)
  → Z/极巨换算（以原始威力为输入；多段：2-5段取3段·Z固定2段用单段·极巨固定2段取2倍·
    水手里剑40档·三旋击120·气象球极巨130；gmax 专属固定威力特判三条=160）
  → 追打×换下场目标 威力×2（仅未换算路径；Z/极巨换名后该分支不生效，对齐 smogon）
  → base = floor(floor(floor(floor(2L/5+2)×P)×A/D)/50+2)
  → 双打扩散 3072 pokeRound → 天气 6144/2048 pokeRound → 会心 floor(×1.5)
  → random floor(base×(85+i)/100) → STAB 4096 分数 → pokeRound×相性 floor
  → 灼伤 floor/2 → finalMod 4096 链 → pokeRound, min 1
```

- 能力值阶段：等级升降分数 (2±k)/2 取整；**会心无视攻方负向/守方正向升降**；
  四灾兽 dfMods/atMods 3072；雪天冰系**防御**×1.5、沙暴岩石系特防×1.5（pokeRound，注意雪加的是防御不是特防）；
  突击背心/进化奇石 dfMods 6144（自 stats 层移入引擎对齐 smogon）；花之礼攻/防两侧 6144；钢之意志 6144（atMods）。
- 奇妙空间换 def/spd；魔法空间道具修正失效；重力：飞行不再免疫地面、全员接地。
- STAB：原属性 +2048；太晶同属性 +2048；适应力 +2048/+1024（太晶属性为本属性时）；
  **星晶**：本属性再 +2048（=×2），非本属性 4915（每属性当次视为首次，单次计算口径）。
- 防守方太晶：非星晶**替换**原属性相性（原弱点/免疫失效）；星晶保持原属性。
- 特性免疫类（引火/储水/引水/避雷针/蓄电/马达驱动/干燥皮肤/食草）→ 伤害 0；漂浮地面免疫（重力下失效）。
- 屏幕：单打 2048 / **双打 2732**；友情防守 3072；气势披带进 KO 判定（满血首击残留 1 HP）。
- KO 回合：16 rolls 独立同分布精确枚举 n=1..4（`ko.probs` 键为字符串"1".."4"）；隐形岩/撒菱/盐淹/寄生种子
  进场先扣（`hazard_damage`，岩石按属性弱点、撒菱接地判定），多鳞片/影甲满血判定随之失效。

### 机制归属（五期定案）

- **太晶化/极巨化** = 摘要卡顶部点亮标记（太晶图标随所选太晶属性切换，含星晶）；
- **Z 招式** = 每招一个纯晶图标标记（单选——一场一次 Z 力量；点亮自动装备对应纯晶：
  专属映射命中→专属纯晶+固定威力/分类，否则泛用属性纯晶+z_power 换算；手动改道具即解除）；
- **超级进化/超极巨化/原始回归** = 编辑面板**形态选择**派生（与 Z/太晶标记互斥；mega 形态自动锁进化石道具，
  烈空坐例外——校验携带画龙点睛；超极巨化形态自动点亮极巨化标记，HP 显示 ×2）。
  **超极巨化本质即极巨化：gmax 形态与极巨标记共存合法**（`is_gmax` 单列，仅与 Z/太晶互斥），
  招式属性命中专属属性时引擎注入 gmax 固定威力（狂擂乱打/破阵火球/狙击神射=160）。
- **Z/极巨/超极巨官方招式名**：显示层查表替换（对齐 @smogon/calc move.ts）——极巨=属性→`moves`
  表官方名（变化招=极巨防壁）、gmax 形态属性命中→`gmax_moves` 官方名、Z（伤害招）=专属命中→专属名
  否则泛用属性名（`z_generic`）；不改威力档位与取整链。
- **力量戏法** = 场地区两侧标记（静态语义：至切换者下次下场）：请求装配后
  `data/calc.ts` `swapAtkDef` 互换该侧 `stats.atk/def` 实际值（能力升降仍按能力名生效），
  **不触碰 damage.ts 公式与取整链**，calib 基准不受影响；batch 为 sides per-side flag
  （`power_trick`/`defender_power_trick`）。
- **「切换」= 换下场状态**（per-side `switching`，对齐参考站 switchingOut）：唯一计算效果为
  攻方对其**追打**威力 ×2（引擎 `is_switching_out` 分支）；单招端点对等字段 `defender_switching_out`。
- **气势披带 = 道具派生**（与参考站一致，场地区无此按钮）：`side.item === "气势披带"` 自动
  派生 defender_sash，KO 判定满血首击残留 1 HP 不变。
- **场地区完全复刻参考站**：左右状态列 8 行 × 中间场地 7 行逐行逐键一致（`SIDE_ROWS` 单源配置，
  `pages/calc/SideStatusCol.tsx` + `FieldPanel.tsx`）；无列标题/组名/说明文字/攻守标识——左右列固定绑定左右宝可梦，攻守由上方
  招式选择决定；原生 `fp-btn` 白底描边按钮（选中浅蓝）、撒菱连体分段、灾祸四件套两行按钮、
  三列 `space-between` 同高底边对齐；壁与撒菱为单选语义，其余多选；
  中毒/剧毒/冰冻/睡眠/麻痹/顺风为展示态（速度序不在伤害模型内）。
- **紧凑贴顶结果区与交互增强（v1.1.0）**：页头（标题/「载入配置」/「固定结果条」）与 `.battlefield` + `.result-bar` 统一包入 `.calc-sticky-top`，以 `top: -18px` 抵消 `.app-main` 顶部内边距，滚动时零缝隙紧贴 `48px` 顶栏（`1280×820` 下总高 `~260px`；窄屏或矮窗口自动解除固定）；摘要卡采用 `64×64` 绘图、单行头信息/能力值行及 2×2 单行招式芯片；「载入配置」弹窗支持零引擎依赖的静态 Showdown/中文 PokePaste 解析（`pages/calc/paste-import.ts`，含 verified 常用英文特性映射）与对战队伍库直接载入；支持消费来自详情页的单侧 `PendingCalcDraft` 及来自对战上阵预览的双侧 `PendingCalcPair`（含 `teraType`/`moveIds`）。
- **计算器视图常驻无痕切换**：分区首次进入后 keep-alive 常驻（`app/App.tsx` `visited` 标记，
  切走仅 `hidden`）——状态保留、零请求、图片不回源；meta/每物种 forms·moves 为模块级缓存
  （启动预热 + Promise 共享 + FIFO 24），两侧初始化 `Promise.all` 并行，机制图标 20 张预加载。

### 校准流程（改公式后必须重跑，AGENTS 铁律）

```bash
cd tools/calib && npm install          # @smogon/calc（仅再生成基准时需要）
node harness.mjs > smogon_baseline.json
cd web && pnpm test                    # calib.test.ts 对拍门禁（51 案例 + 41 威力表）
```

51 个基准案例逐 roll 比对 + 41 项 Z/极巨**威力表对拍**（zTable 输出自 smogon move data），全绿才可提交。

### 明确不做的

- 威力按重量/HP 变化类招式：威力输入框手动覆盖（仅变动威力招出现输入框）。
- 剧毒/灼伤/盐淹的**每回合**削血不进 KO 卷积（进场类一次性先扣）；吃剩的东西等回复不建模。
- 逐回合速度先手模拟（顺风/麻痹仅展示）。
- 热门构筑/剪贴板/保存队伍等 meta 功能。
- 超极巨招式的次要效果（灼烧/能力变化等）不建模——仅威力/属性档位生效（对齐参考站口径）。

## §6 前端架构（React + TS，web/）

```
web/
  index.html          入口 /src/main.tsx
  src/main.tsx        入口：双层静态主题样式装载 + ui.css + 计算器 meta 预热
  src/app/            统一壳：App.tsx(hash 分区分发 + calc/battle keep-alive + 命令面板/设置页懒加载)
                      Sidebar.tsx(228px/68px 可折叠侧栏 + 5 作进度切换器 + 对战中自动收起)
                      Topbar.tsx(48px 上下文顶栏 + 面包屑 + Ctrl+K 入口) + styles.css(亮/暗×5 作静态令牌)
  src/lib/router.ts   零依赖 hash 路由（useSyncExternalStore，含 #/settings）
  src/state/          game.ts(当前游戏上下文) / user.ts(caught_state/custom_recipes localStorage)
                      workspace.ts(主题/侧栏/密度/竞技场皮肤/最近浏览/跨页草稿与导航队列)
                      draft-bridge.ts(纯函数数值归一与 PokéAPI↔Showdown 形态 ID 转换)
                      backup.ts(v2 全量与旧版 userstate.db JSON 备份导出/解析/差异预览/合并或覆盖导入/分模块重置)
  src/components/     共享层：badges.tsx(重绘 Monoline SVG 图标体系) / CommandPalette.{tsx,css} + command-search.ts(懒加载全局搜索)
                      ui/(轻量原语：Button/SegmentedControl/Popover/Badge/Drawer + ui.css)
                      PageChrome.tsx / pokedex.tsx / mobiledex.tsx / FilterSelect.tsx / dialog.tsx / toast.tsx
                      widgets.css / base.css / dex.css / features.css / calc.css / mobile.css / mobile-native.css
  src/pages/          UnifiedHome(训练家指挥中心仪表盘)/Games/GameSection/Dex(DLC 胶囊/大进度环/排序/快标/预览抽屉)
                      National(Gen1-9 过滤/导出未收集清单)/Detail & NationalDetail(detail/GameContextBar 跨作切换 + 草稿直达)
                      Ev/Sandwiches/Donuts/Curry/Calc(calc/ 子组件含 paste-import.ts 离线粘贴解析)/GlobalSettingsPage(懒加载设置中心)
  src/data/           领域层 TS 单实现（见 §4/§5）+ api.ts(本地引擎直连，DexEntryRow 含 bst/get_hint) + constants.ts(领域常量单源)
  src/battle/         模拟对战自包含 feature：BattleApp/pages(置顶与搜索赛制/组队含 18 属性联防热力图与 EV 模板/首发后排卡槽预览/记录/设置)
                      data/coverage.ts(复用 damage.ts CHART)/components/TeamCoveragePanel.tsx
                      store/storage(含 recentFormats 持久化)/BattleView(4 套竞技场皮肤与非操作侧弱化)/anim/sprites/battle.css（见 docs/BATTLE.md）
  src/team/           Showdown 队伍文本导入/导出/合法性校验
  src/engine-adapter/ 引擎适配（vendor/ gitignore，scripts/build-engine.mjs 重建）
  public/data         静态分片（33 表 + learnsets/encounters 懒加载 + manifest 行数指纹）
  public/assets|pkt|sprites  配图/官方绘图/对战精灵图/竞技场背景（arenas/{grass,stadium,paldea,lumiose}.webp，合计 ~206 KB）
  src-tauri/          Tauri 2 壳（NSIS + 便携 exe）
```

分层约束（2026-10-12 目录标准化后）：`pages/` 与 `battle/` 为 feature 层——只向下依赖
`data/`（取数）、`components/`（UI 复用）、`lib/`+`state/`（通用件与全局态）；
`app/` 为壳层单向挂载 feature，不反向被依赖；`engine-adapter/` 不依赖任何上层。
领域常量（TYPE_LIST/STAT_ZH 等）单源 `data/constants.ts`，`api.ts`/`index.ts` re-export 维持路径。
严格懒加载边界：`app/`、`components/ui/`、`CommandPalette`、`GlobalSettingsPage`、`state/*`、`CalcPage`
与 `battle/storage.ts` 禁止导入 `battle/store`/`battle/anim`/`team/showdown`/`engine-adapter`。

约束：TS strict（含 `exactOptionalPropertyTypes` 与 `noUncheckedIndexedAccess`）+ 零 any 新增；
Chromium 83 兼容（`check-legacy-apis.mjs` 0 命中，新增/修改 CSS 禁用 `:has()`/`:focus-visible`/`:where()`/`color-mix()`）；
全量下拉（道具 2127/物种 1025）一律 `FilterSelect`（过滤 + 可见上限 80）；路由用 `location.hash`；请求/引擎异常经 toast 呈现。
导航：左侧可折叠桌面侧栏（`228px`/`68px`）+ `48px` 上下文顶栏 + `Ctrl+K` 全局命令面板；
进入 `#/battle` 且开启偏好时自动收起侧栏；对战/计算器分区首次进入后常驻挂载（状态跨分区保留）。
移动端（≤768px）保留底栏四 Tab（游戏/图鉴/计算/对战）与左侧抽屉菜单，配合原生列表行分支自适应。

## §7 设计决策记录（为什么这么做）

| 决策 | 理由 | 里程碑 |
|---|---|---|
| 已捕捉卡片**不变色**，仅右上角精灵球表达状态 | 用户拍板：视觉噪音最小化 | M1 |
| 图鉴捕捉标记**物种级全局传播**（任一地区 ⇔ 全国，跨游戏同步） | 全国图鉴 = 各地区图鉴并集；每只一个标记、勾/取消一致最符合收集直觉（2026-10-17 随全国图鉴上线，替代原「同游戏同步」） | 全国图鉴 |
| 全国图鉴独立页 `#/national`，详情页 national 模式裁剪（无图鉴介绍/获取方式/招式表，全量形态切换） | 全国语境无游戏归属，获取方式/招式表无意义；形态不做游戏可用性过滤 | 全国图鉴 |
| 朱紫「进化&回忆」独立 tab | 52poke 升级表 0 级=进化、tutor=回忆机，语义应显式呈现 | M6 |
| LA 图鉴 species 不删、改默认展示形态 | LA 无法外部传入，图鉴内 242 种均本作可获得 | M5 |
| 形态×游戏可用性用 **curated 配置**而非按图鉴成员推断 | 图鉴成员≠形态可用（洗翠图鉴含小拳石但无阿罗拉形态）；配置可随时调整 | M0 |
| **BDSP 无超极巨化/地区形态**（52poke 获得方式实证） | 计划文档原判「BDSP 有超级进化」与 52poke 数据不符，按「禁止编造数据」原则以数据为准 | M0 |
| mega 名单只含 Z-A（含异次元 DLC，按图鉴成员派生） | 现代五作中仅 Z-A 支持超级进化 | M0 |
| 机制归属：mega/极巨=形态派生，太晶/极巨=标记，Z=每招标记 | 对齐参考站交互；后端 `_validate_mechanisms` 为最终防线 | CALC |
| 多段招式 Z 用单段、极巨取 2 倍；2-5 段取 3 段 | 与 @smogon/calc data.zMove/maxMove 逐条对拍得出（52poke 文字规则与数据有出入，以引擎数据为准） | CALC |
| 防守方太晶相性按太晶后属性（不可回退项） | 官方规则；calib 含弱点变化/免疫消失两案例 | CALC |
| 雪天提升冰系**防御**（非特防） | 计划文档笔误「特防」，按官方规则与 smogon 实现修正 | CALC |
| KO 表述只说「能」不说「不能」（确定 N 回合/P% N 回合内） | 用户拍板：负面表述无信息量 | CALC |
| 全量展示哲学：无影响的道具/特性照常列出，不加「不参与计算」小字 | 用户拍板 | CALC |
| 树果/食材存 `[{name,count}]`，读取兼容旧格式 | Z-A 树果可同种多个（3≤Σcount≤8） | M7 |
| 测试样板收敛 conftest；ruff 零告警基线 | 五期 M8 审查要求 | M8 |
| 场地区改版为「左状态/场地全局/右状态」三栏，两侧状态 `SIDE_GROUPS` 单源配置 | 伤害计算相互，两侧均需完整对称列表（对齐参考站）；单源保证左右永不漂移 | 计算器改版 |
| 力量戏法在 router 层互换 stats，不动 damage.py | 钉子/盐淹/寄生种子只依赖 max HP 与属性相性，与互换先后无关；取整链与 calib 基准零影响 | 计算器改版 |
| 跨路由共享常量收编 `services/constants.py`；路由连接 Depends 注入；静态资源 no-cache | 全量审查 R1（P0-1/3/4）：消除 routers 隐式耦合、异常路径连接泄漏、忘 bump 版本号分发旧前端三类正确性隐患 | R1 |
| sqlite 连接 `check_same_thread=False` | 真实 uvicorn（anyio 线程池）下依赖 setup/端点体/teardown 分属不同线程，默认同线程校验导致计算器首载 500（Poketools.log 实证）；连接为请求级短生命周期，TestClient 单线程 portal 是测试盲区→补跨线程单测护栏 | CALC-FIX |
| Z/极巨/超极巨显示名查表替换（gmax curated 34 条、z_generic 18 条入库） | 对齐 @smogon/calc「官方名条目整体替换」做法；本地数据源 52poke，宁缺勿错 | CALC-FIX |
| gmax 形态与极巨标记互斥放行（`is_gmax` 单列） | 超极巨化本质即极巨化，形态+标记是唯一合法组合；此前误并入 is_mega 桶导致 gmax 形态全不可算 | CALC-FIX |
| 「切换」= 换下场状态（追打×2），非攻守交换 | 参考源码查证（radiantwf/vgc-damage-calc switchingOut + smogon gen789 isSwitching） | CALC-FIX |
| 气势披带移出场地区，改道具派生 | 披带是道具非场地状态（参考站即如此）；场地区与参考站逐键零偏差 | CALC-FIX |
| calc 视图 v-show 常驻 + 模块级缓存预热 | v-if 链切走即销毁全子树，重进重发 7 请求+白屏闪烁；常驻后零请求零重绘 | CALC-FIX |
| 导航重构：首页功能宫格 + 游戏中心 + 64px 图标窄栏；图标弃 emoji 改手写 Monoline SVG | 图鉴获得 +136px 横向空间；模拟对战入口预留；SVG 可版本管理/迭代，currentColor 天然适配高亮态 | CALC-FIX 批次三 |
| 模拟对战并入 main（battle/ 子目录独立工程，M0-M8 验证后合并） | 评测实测见 §7.1；battle 自成可发布项目（Windows NSIS + Android APK 双端产物），与主仓 Python 栈零耦合（Tauri 2 + React + TS monorepo 子目录） | battle M8 |
| poketools APK 走路线 B：数据静态化 + Tauri 壳（不用 sidecar） | APK 内无法运行 Python 进程（sidecar 仅桌面可行）；构建期把 poketools.db 读侧导出 JSON 分片，api.js 端点签名不变改本地实现，userstate 迁 localStorage；damage.py TS 移植以 calib 51+41 双语言对拍为硬门禁 | UPDATE §3/§4 |
| APK 独立壳 apk/（不复用 battle 壳做多入口） | 两应用发布节奏/图标/包名独立；资产互不膨胀（battle 精灵 454MB 与 poketools 136MB 分包）；构建链完全复用（.cargo linker/gradle 镜像/zipalign 签名同一套手动流程） | Track C A3 |
| api.js 后端探测降级（连接拒绝/非 JSON → 本地模式） | 同一 dist 双运行时复用：桌面 exe 走 FastAPI，APK 走本地引擎，零分支构建 | Track C A1 |
| routers→services 分层拆分（R2）**延后至 React 统一壳**，不先行单独拆 | A1 已把 routers 逐行镜像到 js/local 并以 524 调用等价门禁锁定双实现同构；先拆 Python 须同步改 JS 镜像并重过门禁，成本翻倍、漂移风险 > 收益；随统一壳 Python 退役/瘦身一并处理（ROADMAP RM-02） | Track D |
| damage 取整函数 `rnd_half_down`/`poke_round_ratio` 不更名不删除（P2-8 否决） | Python↔JS 双实现镜像的对照锚点，更名破坏同构；JS 版两函数均为核心链路 | Track D |
| `z_exclusive` 不加 crystal_id 列 | 列由 curated 生成，加列须改 build_z_moves 双端构建脚本，收益仅省一个 join | Track D |
| 架构五否决：不引入前端构建链 / 不上 ORM / 不状态机化 store / 不合并 routers 单文件类 / 不用 vitest | 免构建+产物入库是架构原则；SQL 已全参数化手写最直白；状态极少；FastAPI 函数式惯用法；免构建约束下 smoke.mjs 已覆盖同等风险 | 重构规划 |
| battle 应用壳 Tauri 2（落选 Electron+Capacitor、Flutter） | 一套代码双端产出（Windows NSIS exe + Android APK）；移动端官方支持与包体取舍 | battle M0 |

### §7.1 模拟对战并入评估报告（UPDATE-PLAN §3.4 指标实测，2026-10-02）

| 指标 | go 条件 | 实测 / 判定 |
|---|---|---|
| 性能 | 统一壳冷启动 ≤3s（桌面）；列表/详情操作无感延迟 | battle 壳 = Tauri 2 + WebView（前端单 chunk 8.6MB + 供应商化引擎 11MB）；M4-M6 浏览器实测完整单打/双打对局全程交互无感延迟（批量 emit 后回合结算秒级）。统一壳冷启动 ≤3s 由 Track C A3/A4 落地实测验收 |
| 包体 | 统一 exe ≤ 双 exe 之和 ×80%；APK ≤120MB | 数据点：poketools release 165MB（exe 54.7MB + data 110MB＝db 43.8MB + 精灵图 69MB）；battle exe 415.25MiB（454MB 精灵资产压缩内嵌）；battle APK 440MB（全量资产，docs/BATTLE.md §6.1 P2 决策保留）。统一 exe / poketools APK 体积随 Track C A1-A4 实测（素材面 69MB sprites + 13MB 前端 + 静态 JSON 分片，≤120MB 判定可行） |
| 维护成本 | B 路线完成后仅剩 TS 单栈 | **go**：运行时全 TS/JS（battle 栈已验证）；Python 仅保留构建期数据管线；damage 公式 TS 移植用 calib 既有 smogon 基准逐 roll 对拍护栏 |
| 数据一致性 | 静态导出与 SQLite 全表 diff 零 + 抽样 50 物种逐字段一致 | Track C A1 硬门禁（export 脚本构建期强制），结果随 A1 验收回填 |
| 功能对等 | 迁移清单逐页验收；测试折算 TS 等价用例 | Track C A2 按 UPDATE-PLAN §4.2 清单逐页验收；battle 侧已 56 用例 + 官方 replay 对拍 36 项 |

**结论：并入执行**——battle 分支 M8 合并回 main；统一壳以路线 B（数据静态化）推进，Track C A1-A4 即 UPDATE-PLAN §4 的 APK 落地；UI 迁移基线 = battle 的 React 18 + TS 组件体系（终态），过渡期 poketools 免构建 Vue 前端原样保留、竖屏化后入壳。

### §7.2 计算器 × 模拟对战共用审计（M5 终审，2026-10-17）

原则：**领域算法可共用**（battle 只读 `data/` 查询视图，禁止在 battle/ 内复制伤害算法）；
**UI 设计禁止共用**（calc 与 battle 之间不复用组件、同名 CSS 类须作用域化）。
`components/` 通用原子层（PokeImg/TypeBadge/FilterSelect 等）允许两侧使用。

审计结论（静态扫描 calc.css×battle.css 与双侧 TSX + 构建产物实机双向量化）：

| 命中项 | 判定 | 处置 |
|---|---|---|
| CSS 同名类交集 9：`move-btn`/`mech-icon`/`mech-row`/`hp-bar`/`hp-fill`/`on`/`st-head`/`st-base`/`grow` | `mech-*` 与 `move-btn.on` 双侧已前缀作用域（`.calc-page`/`.battle-section`，c410acb）；裸 `.move-btn`（cursor/圆角）为双方共享基样式；`hp-bar`/`hp-fill`＝calc 全局（图鉴条）×battle `.mon-stage` 特异度压制（历史白名单）；`on` 全为复合选择器组件态；`st-head`/`st-base` 各在 `.stat-table`/`.ed-stats` 作用域；`grow`＝battle 壳层承重全局工具（M2 遗留白名单） | 白名单保留 |
| TSX className 交集另 4：`acc-arrow`/`empty`/`warn`/`st-k` | `acc-arrow`＝mobile.css `.acc-head` 系 ×battle `.format-section-head` 各自作用域；`empty`＝组件库 `.fselect-opt.empty` ×battle `.mon-editor/.mon-stage` 局部；`warn`＝组件库 `.pkt-alert.warn` ×battle `.alert.warn`（基类不同）；`st-k` battle 无定义不外溢 | 白名单保留 |
| 组件引用交集 | battle↔pages/calc、calc→battle 双向零 import | 通过 |
| 领域共用面 | battle 仍只读 data 层视图（dexFor/moveView/speciesView/abilityView/itemView/TYPE_ZH/STATUS_ZH/zhLine），未引入 damage/calc 结算 | 通过 |
| 运行时量化（dist 实机） | calc：`.sum-moves .move-btn` 619px=卡内满宽（M2 指标保持）、flex/text-align 均非 battle 值（作用域未命中）；battle（回放驱动实局）：`.mon-stage .hp-fill` position=static（calc 全局 absolute 被压制）、倒计时 chip/悬浮卡/飘字/终局横幅均为 battle 样式 | 通过 |

维护约束：两侧新增样式一律各自作用域前缀（`.calc-page`/`.battle-section`）；引入组件库全局类时
不得为同名另写样式；battle 需要伤害预估时走 `data/damage.ts` 共用。

## §8 代码与测试规范

- commit：`类型: 摘要`（feat/fix/data/docs/test/chore），每个里程碑一次 commit。
- UI 文案一律简体中文；界面缺失数据一律标注「待补充」，禁止编造数据。
- 52poke 解析失败条目必须落 `data/curated/TODO.json`，不静默丢弃。
- 前端构建产物 `web/dist` 不入库；`data/raw|*.db`、`web/public/`、`node_modules/` 均不提交。
- curated 合并走 `guarded()`/`require_rows()` 行数护栏；管线脚本 BLE 豁免（网络容错按设计裸捕获）。
- 事件监听卸载时解绑；异步回填带 token 防竞态（React 侧同：stateRef 同步后再派生）。

测试分层（终态）：

1. **数据完整性**（tests/test_db）+ **解析器**（tests/test_parsers）：pytest；
2. **公式对拍**（web/tests/calib.test.ts，vitest）：51 案例 + 41 行 Z/极巨威力表，
   读 `tools/static-check/cases.json` + `tools/calib/smogon_baseline.json`；
   **改伤害公式后必须重跑**；基准再生成 `tools/calib/harness.mjs`；
3. **golden 用例**（web/tests/{damage,breeding,state}.golden.test.ts）：
   Bulbapedia 官方算例、生蛋链结构校验、用户状态端点行为；
4. **对战六域**（web/tests/{core,data,engine,anim,replay,showdown,zhpatch}.test.ts）；
5. **构建产物冒烟**（tools/smoke.mjs）：vite preview 静态托管逐资源断言；
6. **资产清单**（scripts/check_web_assets.py）：表行数 vs DB、绘图/精灵图/资产族核对；
7. **数据管线回归**：`build_db → build_z_moves → build_db → scrape_52poke → export_static_data →
   fetch_*` 重建后跑 pytest + check_web_assets。

最终回归 checklist：重建管线 → pytest → `pnpm test`（vitest 全量）→ `node tools/smoke.mjs` →
浏览器逐页走查（图鉴标记/批量/同步、详情各栏、EV 地点列、咖喱全图、三明治/甜甜圈数量、
计算器标记/单双打/KO/Z 纯晶锁定、对战完整一局含超级进化）→ `npx tauri build` 离线冒烟。

## §9 Roadmap（未完成项）

`plans/ROADMAP.md` 已于 2026-11-01 清算完毕并删除（本地维护文档，可执行项全部实现后收敛进本文档）：
battle 增强 T1-T8 与主应用工程债全部实现（见 §10 2026-11-01 条目），否决备查清单见 §7 与 BATTLE.md §6.1。

剩余未完成项（均阻塞于外部条件，无活跃计划；本地 UI 重设计计划已于 2027-01-02 全部落地并归档）：
- **APK 线**（安卓端）：2026-11-03 恢复并出包（`android/` apx 壳，见「安卓端」节）；余项 = 真机/模拟器实装冒烟（模拟器待 AEHD 驱动一次管理员安装）与对战动画精灵的移动端取舍复查。
- **Reg M-D 跟踪**：2026-12-02 Reg M-C 赛季结束后复查上游引擎（2026-10-31 枚举确认 M-D 尚未发布）。
- **数据类缺口**：以 `DATA-GAPS.md` 为准（无源待补与变体建模两项仍开放）。

## §10 变更历史
- **2027-01-02 v1.1.0 全局 UI 重设计（桌面控制台壳、跨页工作流、对战与计算器深度升级）**：
  - **壳层与主题系统**：重写桌面壳为可折叠左侧栏（`228px`/`68px`，进入 `#/battle` 自动收起并支持手动覆写恢复）+ `48px` 上下文顶栏（面包屑/历史前进后退/`Ctrl+K` 入口/移动端抽屉入口）；落地明/暗 × 5 作双层全静态 CSS 令牌（零无兜底 `color-mix()`/`:has()`/`:focus-visible`/`:where()`）；移除裸 `button`/`input` 暗色强覆盖避免压过组件类；新建 `components/ui/` 轻量原语（`Button`/`SegmentedControl`/`Popover`/`Badge`/`Drawer`）；重绘 `badges.tsx`/`Sidebar.tsx`/`CommandPalette.tsx` 核心单线 SVG 图标。
  - **命令面板与全局设置中心**：按需懒加载 `CommandPalette`（`Ctrl+K`/`Cmd+K`，基于静态分片毫秒级检索宝可梦/形态/招式/特性/道具/快捷指令，智能区分全国图鉴与地区图鉴跳转目标，支持招式/特性/道具内联预览）；按需懒加载 `GlobalSettingsPage`（`#/settings`，含外观主题/数据备份迁移/图鉴素材/对战演出四栏），内置 v2 全量与旧版 `userstate.db` JSON 备份导出、差异预览、合并/覆盖导入与分模块重置（取代原控制台 `importAll()`）。
  - **仪表盘、图鉴与详情枢纽**：升级 `UnifiedHomePage` 为训练家指挥中心（动态主题 Hero/全国进度/五作 100% 皇冠徽章进度矩阵/最近浏览宝可梦/最近对局与继续对战入口）；升级 `DexPage`（DLC 胶囊切换、`62px` 进度环、点击 `Popover` 批量菜单、种族值总和/未捕捉排序、密度切换、未捕捉获取提示、`M` 快标 + `Shift+点击` 区间标记、保滚动位置右侧预览 `Drawer`）与 `NationalDexPage`（Gen 1–9 过滤与未收集清单 `.txt` 导出）；详情页新增 `GameContextBar`（同物种跨作原地切换）、`←/→` 邻近导航、`draft-bridge.ts` 跨区带入计算器（左/右）与对战队伍（A/B）。
  - **模拟对战与伤害计算器**：模拟对战新增置顶常用/最近赛制与搜索、`18` 属性联防热力图（`battle/data/coverage.ts` 复用 `data/damage.ts` `CHART`，以 `N弱 / N四倍弱 / N抗 / N免` 直观呈现）与单只宝可梦属性抗击面卡片（`MonDefenseCard`，识别特性免疫/抗性并支持太晶后预览）、标准/冠军赛制 EV 模板与进度条、抽屉式队伍库/导入、预览页首发/后排可视化卡槽、伤害速查一键双侧展开至计算器（`PendingCalcPair`）、4 套 `1024×576` WebP 竞技场背景皮肤（`web/public/assets/arenas/{grass,stadium,paldea,lumiose}.webp`，合计 `~206 KB`，含天气辉光防覆盖与暗色可读性罩层）、非操作侧弱化及招式 `?` 详情弹层；伤害计算器统一标题栏/对战场/结果条至 `.calc-sticky-top`（`top: -18px` 零缝隙紧贴顶栏，`~260px` 高度）、`64×64` 绘图与 2×2 单行招式芯片、暗色结果条高对比度修复、太晶图标兜底及零引擎依赖的 Showdown/中文配置粘贴解析（`paste-import.ts`）与对战队伍库载入；同步完成特化四页（努力值/咖喱/三明治/甜甜圈）暗色令牌与 UI 原语统一，并归档本地 UI 重设计计划。
- **2026-12-27 样式令牌收敛、中文补丁审计与桌面瘦身构包**：
  `app/styles.css` `:root` 补齐语义/中性/深色顶栏令牌，全量收敛 `app/styles.css`、`components/*.css` 与
  `battle/battle.css` 重复硬编码十六进制色值（零 `:has()`、保留 `color-mix()` `@supports` 兜底、§7.2
  `calc.css ∩ battle.css` 白名单零新增），明确 `mobile.css`（共享桌面 DOM 竖屏断点）与
  `mobile-native.css`（`mx-`/`sif-` 原生手机分支）职责边界并去重工具类；新增 `scripts/sync_zh_patches.py`
  （`--check`/`--report-json`/`--export-missing`）从 `poketools.db` 驱动前端中文补丁审计；
  `web/vite.config.ts` 新增 `POKETOOLS_LITE_SPRITES=1` 瘦身构包插件及 `scripts/package_release.py --lite`
  精简版归档支持。
- **2026-11-03 手机端原生 UI 重设计（android 分支）**：图鉴列表/游戏中心换原生布局分支
  （列表行 + 吸顶工具 + 底部抽屉 + 批量操作条 / 全宽横幅卡，桌面零改动）；实机冒烟三修：
  vite es2020（老 WebView `??=` SyntaxError 致对战分区加载失败）、type-badge color-mix
  @supports 回退（老内核徽章失色）、Tab 聚焦框无条件 outline 重置（:focus-visible 老内核
  不识别致整条规则丢弃）；vitest 204 绿。
- **2026-11-03 安卓线恢复（android 分支）**：`android/` WebView 壳（虚拟 https 域
  shouldInterceptRequest / 竖屏锁定 / 零权限 / 返回键 hash 兼容）+ apx 流水线出包
  114.2MB ≤120MB 门禁（apksigner v2 验证）；android-pack 资产合入改 zipfile
  （修 Windows aapt2 非 ASCII 文件名失败）；移动端竖屏层重写对齐统一壳：App.tsx
  底部 Tab（游戏分区 JSX 互斥）、mobile.css 重写（底部 rail/三层吸顶/双列图鉴/
  EV 卡片流/筛选抽屉/计算器手风琴/pkt-modal 约束，.el-* Vue 残留清除）、
  **修复壳样式回归**（全局基线与 .app-* 壳规则原寄居 battle.css 随对战 chunk
  才加载 → 首屏与 post-battle 样式漂移，归位 app/styles.css 并瘦身 battle.css
  153 行）；浏览器 393×851 竖屏巡检六分区（首页/游戏中心/图鉴/详情/计算器/对战
  + 特化页探针全绿，中文名资产 URL 加载验证）；vitest 204 绿。
- **2026-11-01 ROADMAP 清算批（RM-04/05/06/07/08/09/12/13/16/19/21/22/23/24 全量执行）**：
  battle 分区懒加载（主 chunk 8.6MB→321KB，RM-13）；赛制选择吸底「下一步」（RM-22）；预览页
  伤害速查（RM-06，calcBatch 复用）；队伍库（RM-08）；VGC 计时训练（RM-05，指令超时自动待机）；
  随机 AI 对手（RM-04，engine-adapter/ai.ts + enableAI(side)，错误升级 pass→forceLose 兜底永不
  卡死，双 AI 全自动对局测试）；记录导出 Showdown Replay 文本（RM-07）；设置页数据版本
  （RM-09）；BattleView 拆分 stage/command-panel（RM-12，1107→138+405+582）；DetailPage 相性
  纯函数拆出（RM-19 第一步）；中文 PokePaste 导入（RM-21，loadTextData(zh-cn)+zh-gen 补名
  映射，行级预处理，英文名直通）；旧格式对局记录读取即丢弃（RM-23，用户决策）；Z-A 基础段
  图鉴回退展示（RM-24，标注形态名）；性能实测归档（RM-16，BATTLE.md 附录 A）。
  RM-10（多语言）维持延后；RM-11 结论=引擎内 Reg M-D 未发布（2026-10-31 枚举），2026-12-02
  后复查；RM-18/14/15 APK 线仍受真机阻塞。
- **2026-10-29/31 v1.0.2 实测修复批（release 便携版实机走查，4 commit）**：
- **2026-10-29/31 v1.0.2 实测修复批（release 便携版实机走查，4 commit）**：
  回放记录改存实局上阵子集（session.battleTeams——旧版存注册整队致重演错位，为回放确定性主修复）；
  对战整合日志噪音清零（`|cant|` 中文渲染、-status/curestatus 状态码、规则行 Item/Species Clause
  映射、0% 差值行跳过、传输帧 p1/p2 残行过滤、相邻 switch 去重）；三明治/甜甜圈自定义配方
  占位符灰显化（「选择食力/力量」+未选样式，修复"表单填满仍被拒"的交互误导）；首页宫格 2×2、
  顶栏增全国图鉴直达、全国图鉴页补返回键、皮卡丘帽形态中文名、对战招式面板单列（修两字截断）、
  努力值页「收起筛选」+一格多地点拆分归并、「结束本局」未分胜负弹确认；Tauri 设最小 CSP
  （RM-20 消解）并升版 1.0.2。测试：vitest 177、pytest 26、冒烟/资产清单全绿，实机复测
  含非前缀子集 10 回合确定性重演。详见 BATTLE.md §8。
- **2026-10-31 联网重跑数据管线（繁体债清零 + DATA-GAPS 三项收口）**：wiki_client 写缓存前 OpenCC t2s
  （缓存键 `.zhcn` 隔离旧繁体缓存，1880 页重抓，API variant 对 revisions 内容无效为探针实测结论）；
  连带解析修复编入脚本——build_z_moves `POKEMON_COL_MAP` 补「守护神」简体键（z_exclusive 22 行护栏恢复）、
  scrape `FORM_MARKERS` 补玛机雅娜「颜色」四标记并改挂真实形态后缀（旧 "eternal" 为死键静默丢弃；
  parse_flavor 支持空串后缀=默认形态标记）、parse_ability_page 缺「特性效果」标题时回退官方说明文本。
  数据收口：Z-A TM 获取地点 43→**160/160**、特性 effect **312/312**（ability_parse_failed 0）、
  玛机雅娜 Z-A 图鉴 4 行归位、zadex 基础段余 19 种（源站只写形态段，文本已按形态挂靠）、
  道具图标缺口 701→**19**（PokeAPI 上架 GO/LGPE 图标）。TODO.json 解析失败三类全零。详见 DATA-GAPS §一。
- **2026-10-17 模拟对战 Showdown 对照增强批（M3/M4/M5）**：悬浮状态框（三源合流+引擎窥视）、场地倒计时
  （引擎权威剩余回合）、回合分组日志（turnGroups/闪回/回到底部）、演出串播队列（位移风格/伤害飘字/方向化入场）、
  回放系统（seed+choices 确定性复现/播放器/官方日志导入）、舞台打磨（回合指示/日志内容补齐/终局横幅）；
  顺带修复事件 ident 与 request ident 失配导致的 HP 增量追踪/舞台演出类静默失效、濒死者 maxhp 丢失、
  animationSpeed 语义错用。详见 docs/BATTLE.md §8 2026-10-17 条目与 §7.2 审计表。
- **2026-10-17 全国图鉴上线（M1）**：`#/national` 独立入口（首页宫格 + 游戏中心卡片）；1025 物种收集网格
  （进度环/属性/形态类别/世代筛选 + 批量操作）；收集标记升级为**物种级全局传播**（任一地区 ⇔ 全国、跨游戏同步，
  `national` 伪 dexId 零迁移）；详情页 national 模式（`?national=1`）裁剪图鉴介绍/获取方式/招式表三区、
  形态切换全量不过滤；数据面新增 `GET /api/national` 与 `nationalDex()/nationalFormBadges()`；
  管线新增 `fetch_sprites_52poke.py` 52poke 兜底（霜奶仙 62 形态映射表、性别/古董茶具/骑乘形态 curated 标题、
  SV 道具图 `Bag {中文名} SV Sprite` 模式）。
- **2026-10-16 模拟对战 UI 迭代批（两轮实机走查反馈）**：濒死槽位错位修复（liveMoveSlots 按槽位对齐存活者，
  修复双打左槽阵亡时名字/招式错位）；队伍编辑器加性别选择并重构两列字段卡；指令面板目标行收敛为槽位级、
  机制按钮（mega/Z/极巨/太晶）独立于选招顺序；日志 Showdown 化（着色/剩余血量/ident 前缀剥离/Snowscape
  适配/噪音隐藏/ticker 中文化）；场地复刻 Showdown（官方截图视觉分析）+ 天气粒子动画层 + 异常状态纯图标 +
  侧壁呼吸图标。144 测试全绿；结论沉淀 docs/BATTLE.md §1/§5/§8 与 USER-MANUAL。
- **2026-10-15 模拟对战修复批（BATTLE-FIX-PLAN 全量 T1-T12）**：新增 `web/src/battle/data/roster.ts`
  选择数据基建（名册=引擎 isNonstandard / 临时形态=battleOnly 动态收集+永恒之花兜底 / 等值合并组白名单 /
  形态短后缀表+地区派生，展示名统一「种名-形态短名」）；`FilterSelect` 移至 components（battle 分层依赖合法）；
  招式分类修复（引擎 category 首字母大写，data 层 moveView 归一后三处同源）；校验消息补事件配信类参数化模板
  与 IV 消息主语（zhCapture 生成表优先）；昵称栏移除（全链路含导入导出）；等级默认=赛制等级+非受控输入
  （normalizeLevelInput 纯函数）；上阵直通（BattleSession previewOrder 自动代发 team 指令）；对战页一屏重布局
  （双侧指令面板同屏、血条头顶等宽、太晶/极巨机制图标、动画开关单源 settings.animation、1280×720 零页面滚动）；
  双打替补不足卡死修复（可交互槽=替补数、余位自动 pass，引擎 forcedPassesLeft 语义）；日志传输帧过滤。
  测试 137 全绿（battle-list-zh 扩 golden/battle-validate-zh 补事件与等级/engine 补直通与替补不足剧本）。
  详见 docs/BATTLE.md §8；中文 PokePaste 导入已于 2026-11-01 实现（RM-21 清算）。
- **2026-10-15 模拟对战走查反馈批（第二批）**：三栏全高布局（侧面板全列高+日志中列收窄，720p 零滚动）、
  side-panel overflow 修复（招式卡不再越框）、永恒之花恢复可选（champions 特殊形态，zh-gen 补花蓓蓓族名）、
  场地视觉（分层渐变背景+天气色调+站位平台、状态 chips 栏 battle/field.ts 推导、异常状态 emoji 徽章）、
  血条白轨绿条（.mon-stage 作用域避免 calc.css 同名覆盖）。battle-field 4 用例，141 全绿。
- **2026-10-04 模拟对战/计算器收尾三批（U23-U25）**：模拟对战——赛制大类分组头样式补齐（U23）、
  队伍新增默认与选择框一致（species 归一为小写 id，store 装载/写入双端清理同名昵称）、
  合规性校验消息全中文（清漏扫描 22 种消息逐条映射 + translateValidatorError 前置剥离
  「昵称 (英文真名)」括号 + 回归测试 battle-validate-zh）、宝可梦/道具选择列表全中文
  （zh-gen.ts 生成表：形态种 85 键 = toID(pokemon_forms.identifier)，值 = 52poke curated
  形态中文名 + 物种官方名 + 22 条手工补名；道具 44 键 = 本库 items 表；zhOf 链生成表优先于
  补丁表；回归测试 battle-list-zh）、昵称固定为中文种名随物种切换重置；
  计算器——Z 招式自动装备纯晶时道具框显示 🔒（mega 优先）、种族/实际值列宽加宽
  （44/64/1fr/44/64/76）修 3 位数贴边；伊布进化链——传说阿尔宙斯叶/冰伊布双途径
  （道具或洗翠定点岩石，条件级覆盖）。精灵图：fetch_sprites 增 jsdelivr 镜像兜底
  （代理拦 raw.githubusercontent 时可用），新形态 229 张待网络可用重跑（DATA-GAPS §一.6）。
- **2026-10-03 收尾二批（U20）**：图鉴——纯外观形态补齐（PokeAPI 新建模只存 pokemon_forms 的
  四季/花色/字母/花纹/蛋糕等 228 行，合成行 id=900000 段、属性继承基础行；form_meta 改取
  is_default 行修复 label 覆盖；FORM_MARKERS 补全中文形态名→后缀映射，276 段未挂靠清零；
  形态中文标签 PokeAPI 官方名+curated 公式映射）；进化链 children 去重（伊布系重复节点）+
  条件行按游戏选择（叶/冰伊布非珍钻=叶之石/冰之石，珍钻=苔藓/冰岩石并校正位置名）+8 分支网格折行；
  计算器——道具下拉只列对战相关可携带道具（battle-items.ts，UI 层剔除超级进化石/Z 纯晶/钥匙石，
  limit 600），完整表仍供自动装备查找；52poke 图鉴列表 rdex 形态标注核对 45 条（蓝莓椰蛋树=阿罗拉等
  已随 U19 修正）。精灵图缺 229 张待网络恢复重跑 fetch_sprites（DATA-GAPS §一.6）。
- **2026-10-03 收尾六项（U15-U19 之 U17-U19）**：图鉴（进化链分支按家族成员集匹配——修正雷丘系分支键≠真根
  导致分支永不生效；默认分支剥掉 PokeAPI 地区行带出的「在阿罗拉地区」；常规链当前物种节点按所选
  形态切图——一家鼠/土龙节节/鬃岩狼人；52poke 图鉴列表页 `rdex 形态=` 标注为权威核对 45 条，
  修蓝莓椰蛋树=阿罗拉/北上乌波=默认（derive 支持 base 哨兵，人工条目覆盖自动派生的去重顺序修正）/
  北上野蛮鲈鱼白条纹/花舞鸟两图鉴形态；爱管侍雌形态补 SV/Z-A 可用性、超能妙喵雌形态补 SV）；
  计算器（道具下拉 champions 合法可携带道具置前——静态清单 `data/battle-items.ts` 由 vendor dex
  一次性生成；mega 锁图标内嵌道具框右缘替代外部提示；种族/努力值/实际值单元格居中）；图鉴返回保持
  滚动位置（模块级记忆 + 懒加载期短周期重锚定，用户主动滚动即停）。
- **2026-10-03 十四项回归修复（U15/U16）**：壳层布局补齐（`.game-shell` flex + 84px 窄栏 +
  双版本商标竖排 + 游戏中心/游戏内/计算器层级返回键）；图鉴详情（攻击面改读 damage.ts 相性表、
  TM 编号 chip 点击展开独立行、删「还原默认形态」钮、form="base" 哨兵修形态切换死锁、
  获取方式形态标记三级解析防静默丢弃）；数据（mega-z 三形态入库 + PokeAPI 缺漏修正 +
  Z-A 新超进化石 45 颗 curated 译名 + 道具图标 52poke 兜底扩展 TM 圆盘/中文名 Bag）；计算器 UI
  （宝可梦/性格/特性/等级一行、形态/太晶/道具一行、特性自身/其他分组、能力值表表头对齐 +
  等级变化列移末、场地三列等高、按钮描边阴影加深）；图标路径 `/pkt/items` → `/assets/items`。
- **2026-10-03 终态统一改造（阶段 0-7，dev 合入 main）**：battle/ → web/ 统一壳；
  js/local 六模块 + userstate TS 化为唯一实现（524 端点等价终验全绿后 Python 运行时退役）；
  poketools 八页 React 迁移（U1-U14 全落地）；模拟对战 B1-B10 修复（有序上阵/冠军 4+4 开局/
  全中文化含 zh-patch 派生表）；Tauri 2 壳（NSIS 宝可梦工具助手_1.0.0）；门禁重建
  （calib=vitest 51+41、smoke=web 构建产物静态断言、pytest 缩域 test_db+test_parsers）。

| 阶段 | 里程碑 | 结果 |
|---|---|---|
| 一期 M0-M5 | 骨架/数据管线/图鉴追踪/招式+生蛋链/努力值+三明治/启动打包 | 交付（Vite→免构建为落地变更） |
| 二期 | 伤害计算器（现代公式 + 逐 roll 校准 + 全形态对比） | 交付；手动比对被 `tools/calib` 自动化取代 |
| 三期 U1-U8 | 按游戏入口/BDSP 图鉴/详情裁剪/特化页/计算器增强/UI 资产 | 交付 |
| 三期迭代 | 独立审查 26 项修复（灼伤契约 P0、Z-A 公式接入 P0 等后被四期推翻）+ 体验迭代 | 详见 git 历史（SELF-ITERATION 已并入） |
| 四期 P1-P5 | 文档合并/资产/详情两栏/档案移除/计算器重建（删阿尔宙斯·Z-A 公式）/release 打包 | 交付；38 测试绿 |
| 五期 M0-M7 | 特性文案/形态分支/图鉴默认形态/体型/进化招式语义/全量道具·特性·Z 纯晶/双引擎全量扩展/计算器 UI 对齐参考站/捕捉标记重制+同游戏同步/详情重设计/EV 地点/咖喱全图/进化&回忆/食谱数量 | 交付；本文档即产物 |
| 五期 M8 | 全量审查（ruff 零告警+node check）/conftest 收敛/四文档合并为本文档/DATA-GAPS 重写/AGENTS 同步 | 交付 |
| 计算器改版 | 场地区三栏对称（SIDE_GROUPS 单源）/力量戏法（router 层攻防互换）/按钮文字居中修复/单双打切换移入中栏 | 交付；60 测试绿 |
| 审查 R1 | 全量审查 P0 五项修复：常量收编 services/constants.py / damage.ko_summary 公开化 / 连接管理 Depends 注入（四路由全覆盖）/ 静态资源 no-cache 中间件 / build_db curated 装载护栏 require_rows；独立安全扫描无新增高危项 | 交付；60 测试绿 + ruff 零告警 + 冒烟通过 |
| CALC-FIX 批次一/二 | 跨线程 500 修复（check_same_thread）/ 计算器常驻无痕切换（v-show+模块缓存预热+并行初始化）/ Z·极巨·超极巨官方招式名（z_generic+gmax_moves 两表三端点，gmax 160 威力特判，皮卡丘 caps 脏行修复+多后缀）/ 场地区完全复刻参考站（8+7 行逐键一致、切换=追打×2、披带道具派生、gmax+极巨互斥放行）/ 新增 8 组用例 | 交付；68 测试绿 + calib 51+41 全绿 + uvicorn 并发冒烟（80 GET+30 POST 零 500） |
| CALC-FIX 批次三 | 全局导航重构（首页功能宫格/游戏中心 #/games/64px 图标窄栏/BackBtn 层级返回/calc 全画面常驻叠加）+ Monoline 图标体系（10 枚手写 SVG + MonoIcon/RailNav/BackBtn 组件 + tools/icon-preview.html）+ 功能图标 emoji 清零 | 交付；浏览器实测全过（首页三卡/五游戏可达/窄栏高亮/详情全屏/常驻零请求/三列同高逐键一致）；资产 bump v21 |
| battle M0-M8 | 模拟对战全栈：供应商化引擎/BattleSession 协议/数据层/队伍构建/信息流对战/动画演出/双端发布；56 用例 + 官方 replay 对拍 9 条 × 4 维 + 覆盖率 86.9%；Windows NSIS exe + Android 签名 APK + SHA256SUMS；并入评估报告（§7.1）结论=并入 | 交付；tag `battle-v1.0.0`；battle 分支合并回 main；功能说明 = docs/BATTLE.md |
| Track C A1 数据静态化 | export_static_data.py（33 表 83.2 万行分片导出 + 全表 diff 零门禁）+ js/local/* 本地引擎（routers 逐行移植，damage.py TS/JS 化）+ api.js 后端不可达自动切本地；等价性 524 调用逐字段一致；calib-js 51+41 全绿 | 交付；pytest 68 绿 + ruff 零告警 + 浏览器纯静态实测（首页/图鉴/详情/招式/计算器零 JS 错误） |
| Track C A2 竖屏 UI | mobile.css 统一 ≤768/≤480 竖屏层（底部 Tab/窄栏底部化/双列图鉴/详情分段锚点+三层吸顶/EV 卡片流/特化页筛选抽屉/计算器纵向堆叠+手风琴/弹窗全屏）+ viewport/theme-color meta；桌面 >768 零影响 | 交付；移动 390×844 与桌面 1280 双视口浏览器实测（导航/锚点滚动/抽屉/手风琴/卡片流/桌面回归全过） |
| Track C A3/A4 APK | apk/ 独立 Tauri 2 壳（竖屏锁定/零权限/图标全套）+ build_apk_assets.py 资产组装 + 手动构建链复用；产物 92.5MB ≤120MB 门禁、apksigner v2 验证、SHA256SUMS | 交付；安装演练环境受限记录（同 battle M7） |
| Track D D1-D3 | 全量复审（基线四绿+冒烟）+ OPTIMIZE-PLAN 执行：api.js 降级状态机修复（P0）/js/utils 抽取+50 处内联样式收敛+toast 去重/test_api 域拆分（dex/pokemon/calc/features 4 文件，recipes 并入 features 域）/smoke+state 单测固化/build_db 五函数化+derive_dex_defaults 外移/scrape parsers 拆分/abilities 中文过滤+get_methods 索引+版本横幅；R2 延后至 React 统一壳、P2-8 否决（双实现镜像） | 交付；管线重跑全表 diff 仅预期 -63 abilities；四绿+524 等价+10 state+冒烟全绿 |
| 文档归档（2026-10-02） | plans/ 历史计划（00/UPDATE-PLAN/MASTER-PLAN/PROGRESS/CALC-FIX-PLAN/REFACTOR-PLAN/OPTIMIZE-PLAN）实现结论核对沉淀（本文档补录 R2/P2-8/crystal_id/架构五否决/Tauri 落选决策、/api/version 端点、build_db DROP 重建坑、scrollIntoView instant 坑、gmax 次要效果不做；BATTLE.md 补合规立场权威段并修 NOTICE 悬空引用；DATA-GAPS 修 build_z_moves 重跑矛盾），未完成项迁 plans/ROADMAP.md（本地维护，RM-01..RM-17）；plans/ 仅留活动计划与 KEYSTORE | 交付 |
| 安卓端迁移（2026-10-02） | apk/ 壳与 build_apk_assets.py、battle/src-tauri 双端壳（含 rust-toolchain.toml）自 main 移除，完整工作区迁 dev/android 分支；ARCHITECTURE/BATTLE/USER-MANUAL 同步（发布历史保留），安卓开发待桌面 exe 完善后恢复 | 交付 |
| 目录架构标准化（2026-10-12，v1.0.1 后，自重构分支 fast-forward 并入 main，分支已清理） | web/src：pkt/→components/（pkt 一名三义收敛）、对战分区自包含（app/{BattleApp,store,storage,pages}→battle/，消除 feature→壳反向依赖）、app/router→lib/router、app/pktStore→state/game、app/main.tsx→src/main.tsx、styles.css 972 行按段拆分（909 对战→battle/battle.css）、领域常量三源→data/constants.ts 单源；管线：build_z_moves 直连 parsers.wikitext、z_moves 人工修复编入脚本（重跑幂等）、requirements-dev 拆分、.gitignore 去重清遗留、pyproject 版本对齐+pytest 配置；文档失效引用全量清理（ARCHITECTURE/README/AGENTS/USER-MANUAL/BATTLE） | 交付；tsc 零错/vitest 123 绿/build+lint 零告警/pytest 26 绿/浏览器实测五分区渲染无损；桌面 exe（NSIS+便携）打包并启动验证；ROADMAP RM-17 随此消解（编号退役），余项核对均未实现维持待办 |
