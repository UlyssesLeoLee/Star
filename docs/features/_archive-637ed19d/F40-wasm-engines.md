# F40 WASM 计算引擎

> 状态摘要: 三个 Rust 包装 crate（`layout-engine-wasm`、`query-engine-wasm`、`relationship-engine-wasm`）已加入 workspace，导出的布局算法选择、DSL 校验与 EdgeKind 字符串表有原生单元测试覆盖。浏览器侧未形成闭环：代码基线中不存在 `frontend/public/wasm/` 产物，加载器的 WASM 分支在合法输入下不可达，唯一消费者是 `/wasm-demo` 演示页，且页面展示的结果全部来自 JS fallback。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 把无 IO 的纯计算逻辑编译为 WASM 并暴露给浏览器：布局算法选择与 visualDistance 公式（`crates/layout-engine-wasm/src/lib.rs:55`、`:68`）、Search DSL 关键字校验与完整解析（`crates/query-engine-wasm/src/lib.rs:63`、`:116`）、DSL 到参数化 Cypher 的生成（`crates/query-engine-wasm/src/lib.rs:156`）、EdgeKind 校验与 1-3 跳邻域摘要（`crates/relationship-engine-wasm/src/lib.rs:117`、`:175`）。
- 包装层只做绑定，不改动被包装 crate 的业务逻辑（`Cargo.toml:185-190` 的注释）。
- 每项 WASM 能力必须保留 JS fallback，WASM 未加载时页面功能不中断（`frontend/src/lib/wasm/layout-engine.ts:181-183`、`frontend/src/lib/wasm/query-engine.ts:200-202`）。

### 1.2 范围内 / 范围外

范围内：三个 `crates/*-wasm` 包装 crate；`frontend/src/lib/wasm/`；`frontend/src/app/wasm-demo/`；`scripts/build-wasm.sh`；`.github/workflows/wasm-build.yml`；star-desktop 中两个 WASM hook 副本（仅记录为消费者）。

范围外：

- `physis-wasm`（`frontend/public/physis/`、`frontend/src/lib/physis/`）与 `nema-codec-wasm`（`frontend/src/lib/nema/wasm/`）属于各自功能；本文只引用其加载方式作对照（`frontend/src/components/effects/PhysisBackdrop.tsx:365`、`frontend/src/lib/nema/nema.ts:889-896`）。
- star-desktop Tauri 应用本体，只记录其 WASM hook 的消费关系。
- 研究文档提出的 Leptos/Yew 全栈重写未实施（见 §8）。Tauri 路线的实装属于 star-desktop（`crates/star-desktop/`），不在本功能范围内。

## 2. 用户与场景

| 角色 | 场景 | 当前可用性 |
|---|---|---|
| 前端开发者 | 在 React 组件中调用 `useLayoutEngine` / `useQueryEngine` 替代 JS 计算 | 无生产组件调用，仅演示页（见 §4.7） |
| 桌面开发者 | star-desktop 的看板 `BoardView` 与 `/viz` 页面使用 DSL 与布局 hook | hook 存在；只加载模块并设置 `ready`、`version`，计算走 JS（见 §4.4.2 F7） |
| 维护者 / CI | 运行 `scripts/build-wasm.sh` 或 `wasm-build.yml` 构建包 | 脚本与 CI 配置存在；产物不入库 |
| 访客 | 打开 `/wasm-demo` 查看布局算法、DSL 校验与 benchmark | 可访问，展示 JS fallback 结果 |

## 3. 需求

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-40-01 | `layout-engine-wasm` 导出布局算法选择（ViewMode 5 值到 LayoutAlgorithm 3 值）与 visualDistance 公式 | 高 | 🟡 | 导出存在且有原生测试，无运行时消费者（产物缺失，加载分支不可达）；`crates/layout-engine-wasm/src/lib.rs:55`、`:68`；原生测试 `:135-216` |
| FR-40-02 | 布局算法阈值与 `pick_algorithm` 一致：tree 小于 100 为 dagre；agent 大于 50 为 elk；dependency、risk、history 为 d3_force | 高 | ✅ | `crates/layout-engine/src/engine.rs:184-204`；`frontend/src/lib/wasm/layout-engine.ts:36-48` |
| FR-40-03 | 节点数超过 500 时强制使用 elk | 中 | ⬜ | `crates/layout-engine/src/engine.rs:178` 定义常量 `ELK_FORCE_GLOBAL`，`pick_algorithm`（`:184-204`）未引用；`crates/layout-engine-wasm/src/lib.rs:49` 文档行声明该规则，`:169-176` 测试注释说明无此规则 |
| FR-40-04 | 在 Rust 中执行 dagre、d3-force、elk 的实际布局计算 | 中 | ⬜ | `crates/layout-engine/src/engine.rs:206-209` 注释称当前为网格 MVP，真实算法计划在 P2 实装 |
| FR-40-05 | `query-engine-wasm` 导出 Search DSL 关键字计数、索引与校验 | 高 | 🟡 | 导出存在且有原生测试，无运行时消费者；`crates/query-engine-wasm/src/lib.rs:63-100`；原生测试 `:197-313` |
| FR-40-06 | 将 DSL 解析为结构化 Filter JSON | 高 | 🟡 | `parse_full_dsl` 存在（`crates/query-engine-wasm/src/lib.rs:116-122`）；`parse_dsl` 仅返回关键字列表（`:43-57`）；前端只绑定 `parse_dsl`（`frontend/src/lib/wasm/query-engine.ts:76`、`:246`） |
| FR-40-07 | DSL 生成参数化 Cypher（`$param` 绑定） | 高 | 🟡 | Rust 导出存在（`crates/query-engine-wasm/src/lib.rs:156-162`），参数绑定注释见 `crates/query-engine/src/engine.rs:39-40`；无前端消费者，见 §4.6 |
| FR-40-08 | `relationship-engine-wasm` 导出 13 个 EdgeKind 的字符串表与校验 | 中 | 🟡 | 导出存在，字符串与 `crates/graph-core/src/edge.rs:62-64` 的 snake_case 派生一致（`crates/relationship-engine-wasm/src/lib.rs:73-93`、`:117-127`）；无前端绑定，无运行时消费者 |
| FR-40-09 | EdgeKind 数量守门由枚举派生 | 低 | 🟡 | 数量硬编码为 13（`crates/relationship-engine-wasm/src/lib.rs:56-61`）；`edge_kind_count_by_validate`（`:134-157`）调用的 `validate_kind`（`crates/relationship-engine/src/edge_ops.rs:95-115`）为穷尽 match，结果恒真 |
| FR-40-10 | 1-3 跳邻域查询，输入 JSON 图，输出结果 | 中 | 🟡 | `bfs_n_hop_json`（`crates/relationship-engine-wasm/src/lib.rs:175-214`）只输出计数摘要（`:195-203`、`:212-214`）；`max_hop` 为 3（`:220-222`） |
| FR-40-11 | 三个包装 crate 为 workspace 成员并以 `cdylib` + `rlib` 构建 | 高 | ✅ | `Cargo.toml:186`、`:188`、`:190`；`crates/*-wasm/Cargo.toml:17` 的 `crate-type` |
| FR-40-12 | 三个包装 crate 可通过 `cargo check --target wasm32-unknown-unknown` | 高 | ❓ | CI 步骤 `.github/workflows/wasm-build.yml:66-71`；依赖修复见 `crates/graph-core/Cargo.toml:28-32`、`crates/relationship-engine/Cargo.toml:25-31`（提交 `dfc00cc0`）；无构建结果证据，需要一次 wasm32 `cargo check` 日志确认；`docs/ci-cd.md:157` 记录为失败 |
| FR-40-13 | 构建产物输出到 `frontend/public/wasm/` 并由 Next 静态提供 | 高 | 🟡 | 构建脚本复制产物（`scripts/build-wasm.sh:87`、`:101`）；基线 `frontend/public/` 无 wasm 目录；CI 配置仅上传 artifact（`.github/workflows/wasm-build.yml:101-105`） |
| FR-40-14 | 浏览器加载器懒加载、单例缓存、失败回退 JS | 高 | 🟡 | `frontend/src/lib/wasm/layout-engine.ts:88-121`、`:181-183`；`frontend/src/lib/wasm/query-engine.ts:97-124`、`:200-202`；回退路径存在，WASM 分支未产生效果（见 FR-40-15、§4.4） |
| FR-40-15 | 加载器与 wasm-bindgen 输出的 ABI 一致 | 高 | ❓ | 加载器直接 `WebAssembly.instantiate(bytes, { env: {} })`（`frontend/src/lib/wasm/layout-engine.ts:100-104`），并按裸指针读写字符串（`frontend/src/lib/wasm/query-engine.ts:130-143`）；同仓库的 physis、nema 使用 wasm-pack glue（`frontend/src/components/effects/PhysisBackdrop.tsx:365`、`frontend/src/lib/nema/nema.ts:889-896`）；需构建后验证 |
| FR-40-16 | JS fallback 与 Rust 语义一致并有测试 | 高 | 🟡 | `frontend/src/lib/wasm/layout-engine.test.ts`（17 个 `it`）、`query-engine.test.ts`（14 个 `it`）；但 web 端 `parseDslJS` 为大小写敏感子串匹配（`frontend/src/lib/wasm/query-engine.ts:60-62`），桌面端 `parseDslKeywords` 为小写分词（`crates/star-desktop/frontend/src/hooks/useQueryEngine.ts:27-36`） |
| FR-40-17 | `/wasm-demo` 展示布局算法选择、DSL 校验与 benchmark | 中 | 🟡 | `frontend/src/app/wasm-demo/page.tsx:40-289`；benchmark 的 WASM 分支测的是 JS 表（`page.tsx:99-106` 经 `frontend/src/lib/wasm/layout-engine.ts:205-206`） |
| FR-40-18 | 生产页面使用 WASM 布局或 DSL 解析 | 高 | ⬜ | 全仓检索无生产消费者（§4.6）；集成指南目标页 `/worktree-canvas` 在基线中不存在（`frontend/src/app/` 下无该目录） |
| FR-40-19 | 桌面端 hook 加载 WASM 并回退 JS | 中 | 🟡 | `crates/star-desktop/frontend/src/hooks/useLayoutEngine.ts:74-94`、`useQueryEngine.ts:69-94`；hook 只加载模块并设置 `ready`、`version`，计算不调用 WASM 导出（`useLayoutEngine.ts:102-110`、`useQueryEngine.ts:96-98`）；消费者 `crates/star-desktop/frontend/src/components/BoardView.tsx:49-50`、`crates/star-desktop/frontend/src/pages/WorktreeVizPage.tsx:84` |
| FR-40-20 | 大数据集（work items、relations）走 WASM 线性内存 | 低 | ⬜ | 研究文档 `docs/architecture/2026-09-28-upgrade/rust-to-wasm-frontend-memory-research.md` §3.2 PR-2；代码中无对应实现 |
| FR-40-21 | `graph-core-wasm` 包装 | 低 | ⬜ | 研究文档 §5 列为 P0 PoC；`Cargo.toml:185-190` 无该成员，基线无 `crates/graph-core-wasm` 目录 |
| FR-40-22 | CI 校验 `.wasm` 魔数、运行原生测试并上传产物 | 中 | 🟡 | `.github/workflows/wasm-build.yml:76-92`、`:94-99`、`:101-105`；CI 配置不执行 `wasm-bindgen-test` |
| FR-40-23 | 包装 crate 禁止 unsafe | 高 | ✅ | `crates/layout-engine-wasm/src/lib.rs:25`、`crates/query-engine-wasm/src/lib.rs:25`、`crates/relationship-engine-wasm/src/lib.rs:35` |
| FR-40-24 | 二进制体积预算 | 中 | ⬜ | `.github/workflows/wasm-build.yml:76-92` 只校验魔数，无体积检查 |
| FR-40-25 | 浏览器侧 WASM 开关 | 中 | 🟡 | `frontend/src/app/wasm-demo/page.tsx:229-237` 的复选框只作用于查询路径（`page.tsx:82-87`），布局路径始终经 JS 表（`page.tsx:52-56`） |
| FR-40-26 | WASM 不可用时页面功能继续工作 | 高 | ✅ | `frontend/src/app/wasm-demo/page.test.tsx:56-61`；`frontend/src/lib/wasm/query-engine.ts:233`、`:255`；`frontend/src/lib/wasm/layout-engine.ts:264-267` |

## 4. 设计

### 4.1 概念模型

```
Rust 纯函数 crate: layout-engine / query-engine / relationship-engine (+ graph-core)
   │  包装: #[wasm_bindgen]，字符串与 JSON 进出
   ▼
*-wasm crate: layout-engine-wasm / query-engine-wasm / relationship-engine-wasm
   │  wasm-pack build --target web   (scripts/build-wasm.sh)
   ▼
frontend/public/wasm/*.wasm + glue        ← 代码基线中不存在
   │  fetch + WebAssembly.instantiate    (frontend/src/lib/wasm/*.ts)
   ▼
React hook: useLayoutEngine / useQueryEngine ──► /wasm-demo
   │  未就绪
   ▼
JS fallback: VIEW_MODE_TO_ALGORITHM / validateDslJS / parseDslJS
```

设计原则：

- 纯计算进入 WASM；DOM、网络与存储留在 JS。包装 crate 中没有此类调用（见 §4.5）。
- JS fallback 与 WASM 语义并存；hook 返回 `ready` 与 `error`，供 UI 判断当前路径。

### 4.2 数据模型

本功能不拥有数据库表。包装 crate 注释写明“本期仅算法，不涉及 DB 表”（`crates/layout-engine-wasm/src/lib.rs:17`、`crates/query-engine-wasm/src/lib.rs:16`、`crates/relationship-engine-wasm/src/lib.rs:19`），W/T/M 分类不适用。

跨 JS 边界的数据是 JSON 字符串与枚举字符串：

| 类型 | 定义位置 | 线格式 | 使用方 |
|---|---|---|---|
| `ViewMode` | `crates/layout-engine/src/engine.rs:30-32` | snake_case，5 值：tree、dependency、risk、agent、history | `crates/layout-engine-wasm/src/lib.rs:95-107`；`frontend/src/lib/wasm/layout-engine.ts:30` |
| `LayoutAlgorithm` | `crates/layout-engine/src/engine.rs:46-48` | 包装层转为 `dagre`、`d3_force`、`elk`（`crates/layout-engine-wasm/src/lib.rs:122-128`） | `frontend/src/lib/wasm/layout-engine.ts:33` |
| `EdgeKind` | `crates/graph-core/src/edge.rs:62-64` | snake_case，13 值；`COUNT` 在 `:95`，`ALL` 在 `:98` | `crates/relationship-engine-wasm/src/lib.rs:74-88` |
| `EdgePayload` / `NodePayload` | `crates/graph-core/src/edge.rs:28-30`；`crates/graph-core/src/node.rs:32-34` | 以 `kind` 为判别字段 | `bfs_n_hop_json` 输入，`crates/relationship-engine-wasm/src/lib.rs:177-181` |
| `Keyword` | `crates/query-engine/src/keywords.rs:18-20` | snake_case，6 值；`KEYWORD_COUNT` 为 6（`:15`） | `crates/query-engine-wasm/src/lib.rs:43-57`、`:63-69`；`frontend/src/lib/wasm/query-engine.ts:29` |
| `Filter` | `crates/query-engine/src/dsl_parser.rs:73-75` | 以 `type` 为判别字段，变体为 snake_case | `parse_full_dsl` 输出，`crates/query-engine-wasm/src/lib.rs:116-122` |
| `CypherQuery` | `crates/query-engine/src/engine.rs:35-40` | `{cypher, params}`；参数走 `$param` 绑定 | `dsl_to_cypher_json`，`crates/query-engine-wasm/src/lib.rs:156-162` |
| `NHopResult` | `crates/relationship-engine/src/n_hop.rs:14-28` | 完整结果含 nodes 与 edges | `bfs_n_hop_json` 只输出摘要，`crates/relationship-engine-wasm/src/lib.rs:195-203`、`:212-214` |

状态：无持久化。加载器的 Promise 缓存为模块级变量（`frontend/src/lib/wasm/layout-engine.ts:88`、`frontend/src/lib/wasm/query-engine.ts:97`），只在页面生命周期内有效。

### 4.3 接口

#### 4.3.1 Rust WASM 导出（`#[wasm_bindgen]`）

| 导出 | Rust 签名 | 位置 | 前端消费 |
|---|---|---|---|
| `pick_algorithm_wasm` | `(view_mode: &str, node_count: usize) -> Result<String, JsError>` | `crates/layout-engine-wasm/src/lib.rs:55` | TS 中仅声明（`frontend/src/lib/wasm/layout-engine.ts:66`），调用分支不可达（`:208-225`） |
| `visual_distance` | `(commit_distance: u32) -> f64` | `crates/layout-engine-wasm/src/lib.rs:68` | `visualDistanceFn` 仅在 WASM 已加载时调用（`frontend/src/lib/wasm/layout-engine.ts:233-235`） |
| `algorithm_name_for_view` | 同 `pick_algorithm_wasm` 的别名 | `crates/layout-engine-wasm/src/lib.rs:76` | 无 |
| `version` | `() -> String` | `crates/layout-engine-wasm/src/lib.rs:84` | hook 读取版本串（`frontend/src/lib/wasm/layout-engine.ts:170-180`） |
| `parse_dsl` | `(input: &str) -> Result<JsValue, JsError>`，返回关键字 JSON 数组字符串 | `crates/query-engine-wasm/src/lib.rs:43` | `parseDsl`（`frontend/src/lib/wasm/query-engine.ts:246`） |
| `validate_dsl` | `(input: &str) -> bool` | `crates/query-engine-wasm/src/lib.rs:63` | `validateDsl`（`frontend/src/lib/wasm/query-engine.ts:226`） |
| `keyword_count`、`keyword_as_str`、`keyword_all` | 见位置 | `crates/query-engine-wasm/src/lib.rs:75`、`:84`、`:95` | 无；TS 的 `keyword_as_str` 声明与 Rust 签名不一致（见 §6） |
| `parse_full_dsl` | `(input: &str) -> Result<String, JsError>`，输出 Filter JSON 数组 | `crates/query-engine-wasm/src/lib.rs:116` | 无 |
| `operator_count`、`operator_at` | `() -> u32`、`(idx: u32) -> String` | `crates/query-engine-wasm/src/lib.rs:128`、`:138` | 无 |
| `dsl_to_cypher_json` | `(dsl: &str) -> Result<String, JsError>` | `crates/query-engine-wasm/src/lib.rs:156` | 无 |
| `cypher_param_count`、`keyword_from_filter` | 见位置 | `crates/query-engine-wasm/src/lib.rs:168`、`:183` | 无 |
| `version`（query） | `() -> String` | `crates/query-engine-wasm/src/lib.rs:104` | `query-engine.ts:195-196` 读取版本串 |
| `edge_kind_count`、`edge_kind_at`、`edge_kind_all` | 见位置 | `crates/relationship-engine-wasm/src/lib.rs:56`、`:73`、`:99` | 无 |
| `validate_edge_kind`、`edge_kind_count_by_validate` | 见位置 | `crates/relationship-engine-wasm/src/lib.rs:117`、`:134` | 无 |
| `bfs_n_hop_json` | `(input_json: &str, start_id_str: &str, hop: u8) -> Result<String, JsError>` | `crates/relationship-engine-wasm/src/lib.rs:175` | 无 |
| `max_hop`、`version`（relationship） | 见位置 | `crates/relationship-engine-wasm/src/lib.rs:220`、`:161` | 无 |

包装 crate 不导出任何 trait 或端口。`LayoutEngine`（`crates/layout-engine/src/engine.rs:157`）与 `QueryEngine`（`crates/query-engine/src/engine.rs:45`）只在 Rust 侧使用。

#### 4.3.2 TypeScript 导出（web）

| 导出 | 位置 | 说明 |
|---|---|---|
| `useLayoutEngine(): LayoutEngineHook` | `frontend/src/lib/wasm/layout-engine.ts:154` | 返回 `ready`、`error`、`pickAlgorithm`、`visualDistance`、`version` |
| `visualDistance(commitDistance)` | `frontend/src/lib/wasm/layout-engine.ts:51` | 纯 JS 公式 |
| `pickAlgorithmJS(viewMode, nodeCount)` | `frontend/src/lib/wasm/layout-engine.ts:264` | 纯 JS 阈值表 |
| `useQueryEngine(): QueryEngineHook` | `frontend/src/lib/wasm/query-engine.ts:178` | 返回 `ready`、`error`、`validateDsl`、`parseDsl`、`keywordAll`、`version` |
| `validateDslJS`、`parseDslJS`、`keywordAtJS`、`KEYWORDS`、`KEYWORD_COUNT` | `frontend/src/lib/wasm/query-engine.ts:51`、`:60`、`:67`、`:32`、`:42` | JS fallback 与常量 |

#### 4.3.3 star-desktop 副本

| 导出 | 位置 | 说明 |
|---|---|---|
| `useLayoutEngine()` | `crates/star-desktop/frontend/src/hooks/useLayoutEngine.ts:67` | 返回 `ready`、`pickAlgorithm`、`visualDistance`、`version` |
| `useQueryEngine()` | `crates/star-desktop/frontend/src/hooks/useQueryEngine.ts:65` | 返回 `ready`、`parseKeywords`、`getKeywordName`、`allKeywords`、`version` |
| `parseDslKeywords(input)` | `crates/star-desktop/frontend/src/hooks/useQueryEngine.ts:27` | 小写分词后匹配关键字 |

#### 4.3.4 路由、静态资源与构建入口

- 页面路由：`/wasm-demo`（`frontend/src/app/wasm-demo/page.tsx:40`）。
- 静态资源：加载器按顺序请求 `/wasm/layout_engine_wasm_bg.wasm`、`/_next/static/wasm/layout_engine_wasm_bg.wasm`（`frontend/src/lib/wasm/layout-engine.ts:82-85`），query 同理（`frontend/src/lib/wasm/query-engine.ts:92-95`）。桌面端只请求 `/wasm/*_bg.wasm`（`crates/star-desktop/frontend/src/hooks/useLayoutEngine.ts:78`、`useQueryEngine.ts:74`）。基线中这些文件均不存在。
- 无 REST 端点。
- 构建入口：`bash scripts/build-wasm.sh [crate] [--debug]`（`scripts/build-wasm.sh:9-11`）。无参数时构建所有含 `cdylib` 的 `crates/*-wasm`（`:69-74`），使用 `wasm-pack build --target web --release`（`:96`）。
- CI 入口：`.github/workflows/wasm-build.yml` 在 push 到 `dev`、`main` 且路径命中时运行，PR 仅针对 `dev`（`:20-30`）。

### 4.4 状态机与关键流程

#### 4.4.1 加载器状态（layout 与 query 结构相同）

| 状态 | 进入条件 | 结果 | 代码 |
|---|---|---|---|
| 未加载 | 模块变量 `wasmModulePromise` 为 null | hook 初值 `ready=false`、`error=null` | `frontend/src/lib/wasm/layout-engine.ts:88`、`:155-156` |
| 加载中 | hook effect 调用 `loadWasmModule()` | 返回缓存 Promise | `frontend/src/lib/wasm/layout-engine.ts:90-91`、`:165` |
| 就绪 | 某个路径 `fetch` 成功、`instantiate` 成功且存在 `memory` 导出 | `setWasm`、`setReady(true)`，读取版本串 | `frontend/src/lib/wasm/layout-engine.ts:99-111`、`:167-180` |
| 不可用 | 所有路径失败，或缺少 `memory` 导出 | Promise 解析为 null；hook 设置 error 文本 | `frontend/src/lib/wasm/layout-engine.ts:113-117`、`:181-183` |
| 异常 | effect 抛出错误 | `setError(err)` | `frontend/src/lib/wasm/layout-engine.ts:184-188` |

失败结果被模块级缓存：Promise 解析为 null 后不会清除（`frontend/src/lib/wasm/layout-engine.ts:91`、`:120`；`frontend/src/lib/wasm/query-engine.ts:97`、`:123`），同一页面会话内后续挂载不再重试。

#### 4.4.2 关键流程

- F1 布局算法选择（`pickAlgorithm`）：先查 `VIEW_MODE_TO_ALGORITHM`，对合法 ViewMode 直接返回 JS 结果（`frontend/src/lib/wasm/layout-engine.ts:205-206`）。WASM 分支（`:208-225`）只在 ViewMode 不在表中时执行；合法值都在表中，因此该分支不可达。
- F2 visualDistance：hook 版本在 WASM 已加载时调用 `visual_distance`，否则返回 `null`（`frontend/src/lib/wasm/layout-engine.ts:233-241`）。演示页绕过 hook，直接用内联公式（`frontend/src/app/wasm-demo/page.tsx:59-62`）。
- F3 DSL 校验：WASM 已加载时调用 `validate_dsl`，异常时打印并回退 JS（`frontend/src/lib/wasm/query-engine.ts:223-234`）。分配内存按 UTF-8 字节（`:139-141`），但传入的长度为 `input.length`，即 UTF-16 码元数（`:226-227`）。
- F4 DSL 解析：WASM 调用 `parse_dsl`，`readWasmString` 读取后 `JSON.parse`（`frontend/src/lib/wasm/query-engine.ts:246-250`）；异常回退 `parseDslJS`（`:255`）。
- F5 N-hop：Rust 流程为解析 JSON 图、解析起点 UUID、调用 `NHopQuery::bfs_local`（`crates/relationship-engine-wasm/src/lib.rs:182-192`；`crates/relationship-engine/src/n_hop.rs:56`），输出计数摘要（`:195-214`）。前端无调用。
- F6 构建：`scripts/build-wasm.sh` 检查 wasm-pack 与 target（`:27-38`），逐 crate 构建（`:89-97`），复制到 `frontend/public/wasm/`（`:101`）。CI 对每个 `crates/*-wasm` 执行 `cargo check --target wasm32-unknown-unknown`（`.github/workflows/wasm-build.yml:66-71`），执行构建（`:73-74`），校验 `.wasm` 魔数（`:76-92`），执行原生 `cargo test --lib`（`:94-99`），上传 artifact 并保留 7 天（`:101-105`）。
- F7 桌面：`useLayoutEngine` 在 `window` 存在时 `fetch` 产物并 `WebAssembly.instantiateStreaming`，成功则 `ready=true`，version 写为固定字符串（`crates/star-desktop/frontend/src/hooks/useLayoutEngine.ts:74-89`）；失败时 version 为 `0.1.0-js-fallback`（`:92-93`）。两个 hook 的计算函数只执行 JS：`pickAlgorithm` 使用静态表（`useLayoutEngine.ts:102-110`），`parseKeywords` 为 `parseDslKeywords`（`useQueryEngine.ts:96-98`），均不调用任何 WASM 导出。

### 4.5 权限与安全

- 鉴权：`/wasm-demo` 没有页面级鉴权代码。`frontend/` 下未找到 middleware 文件（`git ls-tree` 核对）。是否存在部署层或 `frontend/src/app/providers.tsx` 中的统一鉴权为 ❓，需核对该文件与部署层的鉴权配置。页面只展示纯函数结果，不读取用户数据。
- 数据流：DSL 输入来自页面本地 state（`frontend/src/app/wasm-demo/page.tsx:72`、`:219-226`）。三个包装 crate 的源码中没有文件系统、网络或 unsafe 调用（`git grep` 检索 `std::fs`、`reqwest`、`std::net`、`tokio::net`、`fetch(`、`unsafe ` 无命中）。
- Cypher 注入：`dsl_to_cypher_json` 以 `$param` 绑定生成参数（`crates/query-engine/src/engine.rs:39-40` 注释）。前端没有执行该 Cypher 的路径，当前无注入面。若将来在前端执行，需在服务端执行并校验。
- unsafe：三个包装 crate 均声明 `#![forbid(unsafe_code)]`（`crates/layout-engine-wasm/src/lib.rs:25`、`crates/query-engine-wasm/src/lib.rs:25`、`crates/relationship-engine-wasm/src/lib.rs:35`）。
- 供应链：`wasm-bindgen`、`wasm-bindgen-test` 由 workspace 声明（`Cargo.toml:310`、`:312`）。`serde-wasm-bindgen` 在 workspace 声明（`Cargo.toml:316`），但三个包装 crate 未引用，注释称“本期未用”（`Cargo.toml:315`）。
- 产物：CI 配置只上传 artifact，不提交产物（`.github/workflows/wasm-build.yml:101-105`）。根 `.gitignore` 中没有 `wasm`、`public/wasm` 或 `pkg` 规则（`git grep` 无命中）。
- 部署边界：WASM 制品不由 k3s 承载（`docs/architecture/2026-08-26-upgrade/adr/0054-cd-delivery-stack-argocd-kargo-rollouts.md:214`）。

### 4.6 依赖关系

| 依赖 | 类型 | 位置 | 说明 |
|---|---|---|---|
| `layout-engine` | Rust path | `crates/layout-engine-wasm/Cargo.toml:25` | 算法选择 |
| `query-engine` | Rust path | `crates/query-engine-wasm/Cargo.toml:27` | DSL 解析与 Cypher |
| `relationship-engine`、`graph-core` | Rust path | `crates/relationship-engine-wasm/Cargo.toml:27-28` | EdgeKind 与 BFS |
| `tokio`（仅 sync）、`uuid`（wasm32 下 `js`） | Rust | `crates/graph-core/Cargo.toml:28`、`:31-32`；`crates/relationship-engine/Cargo.toml:25`、`:30-31` | wasm32 依赖修复，提交 `dfc00cc0` |
| `wasm-bindgen`、`wasm-bindgen-test` | workspace | `Cargo.toml:310`、`:312` | 绑定与测试 |
| wasm-pack | 外部工具 | `scripts/build-wasm.sh:27-32`；`.github/workflows/wasm-build.yml:61-64` | 构建 |
| Rust 1.99.1 与 `wasm32-unknown-unknown` | 工具链 | `.github/workflows/wasm-build.yml:44-48` | CI |
| Next 16.4.6、vitest | 前端 | `frontend/package.json:39`、`:68` | 运行与测试 |
| 桌面 hook | 消费者 | `crates/star-desktop/frontend/src/components/BoardView.tsx:49-50`；`crates/star-desktop/frontend/src/pages/WorktreeVizPage.tsx:84`；`crates/star-desktop/frontend/src/main.tsx:24-25` | `/worktree` 经 `WorktreePage.tsx:13` 使用 `BoardView`；`/viz` 直接使用 |

star-desktop 的 `Cargo.toml` 与 `src-tauri` 中没有 `*-wasm` crate 依赖（三个包装 crate 名检索无命中）。

### 4.7 页面设计

本功能拥有一个页面路由：`/wasm-demo`。star-desktop 的 `/worktree` 与 `/viz` 属于 star-desktop 功能，已在 §4.6 记录为消费者。

### 4.7.1 /wasm-demo

- 文件：`frontend/src/app/wasm-demo/page.tsx`（`"use client"` 在 `:18`，默认导出在 `:40`）。
- 布局：页面位于根 `frontend/src/app/` 下，不在 `(app)` 分组内，只继承根布局。根布局提供侧栏 `Sidebar`（`frontend/src/app/layout.tsx:77-79`，宽屏显示）、主区 `children`（`:80-94`）、移动端顶栏 `MobileHeader`（`:92`）、底部导航 `MobileBottomNav`（`:99`）、全局 `OnboardingGuard`（`:107`）、`Toaster`（`:113-126`）与 `CommandBar`（`:128`）。页面不挂载 `AppShell`，因此没有 AppHeader 顶栏和右侧聊天栏（`frontend/src/app/layout.tsx:89-91` 注释说明桌面顶栏由各页面 AppShell 提供）。页面自带 `max-w-4xl` 容器（`page.tsx:119`）。侧栏导航注册表中无此页面入口（`git grep` 的 `wasm-demo` 仅命中页面与测试）。
- 组件树（均在 `frontend/src/app/wasm-demo/page.tsx`）：
  - `WasmDemoPage`（`:40`）
    - 页头与状态行（`:118-135`）
    - 布局区块（`:138-211`）：视图模式选择（`:144-155`）、节点数滑块（`:158-169`）、算法结果（`:172-186`）、commitDistance 滑块（`:193-202`）、公式结果（`:203-209`）
    - 查询区块（`:213-262`）：DSL 输入（`:217-227`）、WASM 复选框（`:229-237`）、校验结果（`:239-246`）、关键字结果（`:248-256`）、全部关键字（`:258-261`）
    - benchmark 区块（`:265-285`）：按钮（`:268-275`）、结果（`:277-284`）
    - 页脚（`:287-289`）

状态矩阵：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（WASM 就绪） | loader 返回模块 | 状态行显示就绪标记与版本串（`page.tsx:127-128`） | ⬜ 基线不可达，因为产物不存在 |
| 加载 | 首屏渲染到 effect 完成前 | 状态行直接显示 "JS fallback"（`page.tsx:127-128`，初值见 `layout-engine.ts:155`）；无加载指示 | 🟡 |
| 空 | DSL 为空或只含空白 | 校验结果为无效态（`page.tsx:239-246`），关键字列表显示 "(none)"（`:252-256`） | ✅ |
| 错误 | loader 返回 null（`layout-engine.ts:182`）或抛错（`:184-188`；`query-engine.ts:200-202`） | 页头错误行显示 `error.message`（`page.tsx:129-133`） | ✅ 呈现存在；基线会触发 |
| 未授权 | 页面无鉴权分支 | 无 | ❓（见 §4.5） |
| 未接入 | WASM 产物缺失 | 状态行显示 "JS fallback"，所有数值来自 JS（`page.tsx:52-56`） | ✅ 呈现；基线即为此状态 |
| 禁用 | 取消 "Use WASM" 复选框（`page.tsx:229-237`） | 查询路径强制 JS（`page.tsx:82-87`） | ✅，仅作用于查询 |

交互：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换视图模式 | 无 | 重新计算算法名（`page.tsx:52-56`） | `pickAlgorithm`，实际走 JS 表（`layout-engine.ts:205-206`） | 🟡 WASM 不参与 |
| 拖动节点数滑块 | 无 | 同上 | 同上 | 🟡 |
| 拖动 commitDistance 滑块 | 无 | 公式结果（`page.tsx:59-62`） | 内联 JS 公式，不经 hook | 🟡 |
| 编辑 DSL 输入 | 无 | 校验与关键字列表（`page.tsx:75-87`） | WASM 已就绪且复选框开启时调用 `validate_dsl`、`parse_dsl`；否则 JS | 🟡 |
| 勾选或取消 "Use WASM" | 无 | 切换查询路径（`page.tsx:229-237`） | 无 | ✅ 仅查询路径生效 |
| 点击 "Run benchmark" | 无 | 1000 次 `pickAlgorithmJS`；若 `layoutReady`，再 1000 次 `pickAlgorithm` 并计算倍数（`page.tsx:91-116`） | 无 | 🟡 WASM 分支测的是 JS 表（`layout-engine.ts:205-206`） |

数据：来源为页面本地 React state（`page.tsx:48-50`、`:72-73`、`:90`）和两个 hook 的返回值（`page.tsx:42-47`、`:65-71`）。无 REST，无共享 store。WASM 二进制从 `/wasm/*.wasm` 静态资源读取，基线缺失。

与文档设计的差距：

- FR-40-17：benchmark 的 "WASM" 分支测的是 JS 表（`page.tsx:99-106`），输出的倍数不反映 WASM 性能。
- FR-40-25：开关只作用于查询路径（`page.tsx:82-87`），布局路径始终走 JS 表（`page.tsx:52-56`）。
- FR-40-07、FR-40-10：DSL 转 Cypher 与 1-3 跳 BFS 在页面上没有对应区块。
- FR-40-18：研究文档与集成指南的目标页面（看板、`/worktree-canvas`、`agent-relationships`）未接入。本页注释称这些属于阶段 2 计划（`page.tsx:13-15`）。
- F07 文档称 relationship-engine-wasm 被本页使用（`docs/features/F07-worktree-canvas-relations.md:148`、`:180`），与页面导入不符（`page.tsx:21-34` 只导入 layout 与 query 包装）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| layout-engine-wasm 包装 | `crates/layout-engine-wasm/` | 🟡 | 导出存在且有原生测试，无运行时消费者（`src/lib.rs:55`、`:68`、`:76`、`:84`；`Cargo.toml:17`、`:25`；原生测试 `src/lib.rs:135-216`） |
| query-engine-wasm 包装 | `crates/query-engine-wasm/` | 🟡 | 导出存在（`src/lib.rs:43-192`）；无运行时消费者；完整语义与前端绑定不一致（见 §6）；原生测试 `src/lib.rs:197-313` |
| relationship-engine-wasm 包装 | `crates/relationship-engine-wasm/` | 🟡 | EdgeKind 导出存在（`src/lib.rs:56-127`）；BFS 只输出摘要（`src/lib.rs:175-214`）；无前端绑定；原生测试 `src/lib.rs:228-326` |
| 被包装的布局算法 | `crates/layout-engine/src/engine.rs` | ✅ 算法选择；⬜ 布局计算 | `:32-48`、`:184-204`；MVP 网格见 `:206-209` |
| 被包装的查询引擎 | `crates/query-engine/src/` | ✅ | `dsl_parser.rs:73-75`、`:133-146`；`keywords.rs:15-49`；`engine.rs:56-67` |
| 被包装的关系引擎与图模型 | `crates/graph-core/src/edge.rs`、`crates/relationship-engine/src/n_hop.rs` | ✅ | `edge.rs:62-95`；`n_hop.rs:56-168`（`bfs_local`，计时在 `:62`） |
| workspace 成员与 wasm 依赖 | `Cargo.toml` | ✅ | `:186`、`:188`、`:190`；`:310-316` |
| wasm32 依赖修复 | `crates/graph-core/Cargo.toml`、`crates/relationship-engine/Cargo.toml` | ✅（代码）；构建结果 ❓ | `graph-core/Cargo.toml:28-32`；`relationship-engine/Cargo.toml:25-31` |
| 布局加载器（web） | `frontend/src/lib/wasm/layout-engine.ts` | 🟡 | WASM 分支不可达（`:205-206`）；加载方式与 glue 不一致（`:100-104`） |
| 查询加载器（web） | `frontend/src/lib/wasm/query-engine.ts` | 🟡 | 参数长度按 `input.length`（`:226-227`、`:246`）；`keyword_as_str` 签名不一致（`:79`） |
| 加载器单元测试（web） | `frontend/src/lib/wasm/layout-engine.test.ts`（17 个 `it`）、`query-engine.test.ts`（14 个 `it`） | ✅（JS fallback） | 文件头注释说明只覆盖 JS fallback（`layout-engine.test.ts:4`、`query-engine.test.ts:4`） |
| 演示页 | `frontend/src/app/wasm-demo/page.tsx` | 🟡 | benchmark 的 WASM 分支测的是 JS 表（`page.tsx:99-106`；`frontend/src/lib/wasm/layout-engine.ts:205-206`）；其余见 §4.7.1 |
| 演示页测试 | `frontend/src/app/wasm-demo/page.test.tsx`（11 个 `it`） | ✅（JS fallback） | 已知缺口注释 `page.test.tsx:13-15` |
| 构建脚本 | `scripts/build-wasm.sh` | 🟡 | 脚本完整（`:69-101`）；产物不入库 |
| CI 配置 | `.github/workflows/wasm-build.yml` | ❓ | 步骤存在（`:66-105`）；需一次 `wasm-build.yml` 运行记录确认结果；头部注释陈旧（`:2-10`） |
| 产物目录 | `frontend/public/wasm/` | ⬜ | 基线不存在 |
| graph-core 包装 | `crates/graph-core-wasm/` | ⬜ | 基线不存在 |
| 桌面 hook 副本 | `crates/star-desktop/frontend/src/hooks/useLayoutEngine.ts`、`useQueryEngine.ts` | 🟡 | `useLayoutEngine.ts:74-94`；`useQueryEngine.ts:69-94` |
| 桌面消费者 | `crates/star-desktop/frontend/src/components/BoardView.tsx`、`src/pages/WorktreeVizPage.tsx` | 🟡 | `BoardView.tsx:49-50`；`WorktreeVizPage.tsx:84`；路由 `main.tsx:24-25` |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 产物未入库，`frontend/public/wasm/` 不存在（FR-40-13） | 浏览器路径永远走 fallback；研究文档的性能收益无法在页面上出现 | 运行 `scripts/build-wasm.sh`，确定产物策略（入库、CI 构建后部署，或部署前复制）；与 physis、nema 的 glue 提交策略对齐 |
| 加载器未使用 wasm-pack 生成的 glue，直接 `instantiate(bytes, { env: {} })` 并按裸指针读写（FR-40-15） | 构建后可能出现 import 缺失或字符串读取错误；基线无法确认 | 改用生成的 JS glue 的 `default` 初始化与导出函数；参照 `frontend/src/components/effects/PhysisBackdrop.tsx:365` |
| `keyword_as_str` 的 TS 声明为 `(ptr, len, idx)`（`frontend/src/lib/wasm/query-engine.ts:79`），Rust 签名为 `(idx: u32)`（`crates/query-engine-wasm/src/lib.rs:84`） | 类型声明与运行时签名不一致，调用会出错 | 修正声明，或删除未使用的声明 |
| 字符串分配按 UTF-8 字节，传参按 `input.length`（UTF-16 码元）（`frontend/src/lib/wasm/query-engine.ts:139-141` 对 `:226-227`、`:246-248`） | 非 ASCII DSL 输入的长度不一致，结果可能被截断；基线未验证 | 传入 `TextEncoder` 得到的字节长度；补充非 ASCII 测试 |
| `useLayoutEngine.pickAlgorithm` 的 WASM 分支不可达（`frontend/src/lib/wasm/layout-engine.ts:205-206`），benchmark 误测 JS（`frontend/src/app/wasm-demo/page.tsx:99-106`） | WASM 不生效，性能数据不可信 | 让 WASM 成为首选路径，去掉对合法值的 JS 表短路；benchmark 分别标记路径 |
| layout-engine-wasm 只做算法选择，布局计算仍为 JS 或网格 MVP（`crates/layout-engine/src/engine.rs:206-209`） | 研究文档中布局计算的加速结论无法由当前 crate 支撑（FR-40-04） | 明确 WASM 只提供选择与公式；若需要 WASM 布局，须在 Rust 实装 dagre、d3-force、elk 或保留 JS 计算 |
| `> 500 强制 elk` 未实现：常量 `ELK_FORCE_GLOBAL` 未被使用（`crates/layout-engine/src/engine.rs:178`），文档行与实现相反（`crates/layout-engine-wasm/src/lib.rs:49` 对 `:169-176`）（FR-40-03） | 文档与行为不符 | 在 `pick_algorithm` 中加入分支并补测试，或删除文档行与常量 |
| `keyword_from_filter` 读取 `keyword` 字段（`crates/query-engine-wasm/src/lib.rs:186`），而 `Filter` 以 `type` 标记（`crates/query-engine/src/dsl_parser.rs:74`） | `parse_full_dsl` 的真实输出会被该函数判为空字符串；测试 fixture 使用手写的 `keyword` JSON（`src/lib.rs:299`、`:305`、`:311`） | 改为读取 `type` 字段，或直接反序列化为 `Filter`；测试改用真实 `parse_full_dsl` 输出 |
| `parse_dsl` 返回关键字列表，文档注释称返回 AST（`crates/query-engine-wasm/src/lib.rs:19`、`:40-41`），实现在 `:44-56` | 注释误导；前端 `parseDsl` 实际是子串匹配 | 前端改用 `parse_full_dsl`，或修正注释 |
| `validate_dsl` 与 JS fallback 都是子串匹配，`showcase` 会被判为有效（`crates/query-engine-wasm/src/lib.rs:68`；`frontend/src/lib/wasm/query-engine.ts:53`），与 `DslParser` 语义不同（FR-40-16） | 校验过宽 | 以 `DslParser` 结果为准，或在文档中写明语义 |
| web 与桌面的 DSL 解析语义不同（`frontend/src/lib/wasm/query-engine.ts:60-62` 对 `crates/star-desktop/frontend/src/hooks/useQueryEngine.ts:27-36`） | 同一 DSL 在两端结果不同 | 统一以 Rust 语义为准 |
| web 与桌面 hook 的 `pickAlgorithm` 对非法 ViewMode 行为不同（桌面抛错，`useLayoutEngine.ts:104-106`；web 返回 null，`layout-engine.ts:203`、`:209`）；桌面 version 硬编码（`useLayoutEngine.ts:87`） | 两端契约分叉 | 统一 hook 契约，version 取自 WASM 导出 |
| relationship-engine-wasm 无前端包装（FR-40-10），`bfs_n_hop_json` 只输出计数（`crates/relationship-engine-wasm/src/lib.rs:195-214`） | 1-3 跳能力对前端不可用 | 新增 TS 包装（参照 `query-engine.ts`），并返回节点与边或分页结果 |
| `bfs_local` 使用 `std::time::Instant::now()`（`crates/relationship-engine/src/n_hop.rs:62`），在 `wasm32-unknown-unknown` 上是否可用未核实（FR-40-10） | `bfs_n_hop_json` 在浏览器中的运行时风险 | `wasm-pack test --node` 或浏览器内验证；必要时对 wasm32 去掉计时 |
| EdgeKind 字符串表硬编码 13 项（`crates/relationship-engine-wasm/src/lib.rs:73-93`），数量守门恒真（FR-40-09） | 枚举增删时字符串表静默漂移 | 由 `EdgeKind::ALL` 与 serde 派生字符串 |
| 注释中的 EdgeKind 名称与枚举不一致：`lib.rs:58` 列出 `UsedBy`、`Replaces`，枚举为 `UsesBranch`、`MergedInto`（`crates/graph-core/src/edge.rs:64-91`） | 文档误导 | 更新注释 |
| `wasm-build.yml` 头注释称 graph-core、uuid、relationship-engine-wasm 问题“尚未修复”（`:2-10`），`docs/ci-cd.md:157` 同样；代码中依赖修复已存在，relationship-engine-wasm 无 tokio（`crates/relationship-engine-wasm/Cargo.toml` 无 tokio 依赖） | 运维判断依据陈旧 | 以 wasm32 `cargo check` 结果更新头注释与 §7 |
| wasm32 构建结果无证据（FR-40-12） | 无法确认 CI 状态 | 在 CI 或本地运行 `cargo check --target wasm32-unknown-unknown` 并记录结果 |
| `wasm-bindgen-test` 共 17 个，CI 不执行（`.github/workflows/wasm-build.yml:94-99` 只跑原生 `--lib`）（FR-40-22） | wasm 路径没有自动验证 | 增加 `wasm-pack test --node` 步骤 |
| 构建产物无 ignore 规则（根 `.gitignore` 无相关规则） | 本地构建产物可能被误提交 | 决定入库或忽略，并在 `.gitignore` 中体现 |
| 无生产消费者（FR-40-18） | 研究目标（PR-2、PR-3）未达成 | 在 `/worktree-canvas` 或 `agent-relationships` 接入，先确认路由与数据源 |
| 性能数据未测量（研究文档 §2 与 §2.3 的倍数与内存节省） | 决策缺少依据（FR-40-17） | 修正后的 benchmark 与 e2e profiling 实测，结果作为性能基线记录 |
| 无二进制体积预算（FR-40-24） | 首屏加载风险 | CI 增加 `.wasm` 体积检查，并设定上限 |
| `docs/features/F07-worktree-canvas-relations.md:148`、`:180` 的消费者描述不符（§4.7.1） | 文档误导 | 修正 F07 |
| graph-core-wasm 与大数据集路径未实现（FR-40-20、FR-40-21） | 研究 PR-2 的内存收益无法验证 | 按研究 §3.2 拆分 PR，先完成 FR-40-13 与 FR-40-15 |

## 7. 验收与测试

### 7.1 现有测试与位置

| 测试 | 位置 | 数量 | 覆盖内容 |
|---|---|---|---|
| Rust 原生单元测试（layout） | `crates/layout-engine-wasm/src/lib.rs:135-216` | 10 | 算法阈值（tree 99/100、agent 50/51）、visualDistance 公式与单调性、别名一致性、version |
| Rust 原生单元测试（query） | `crates/query-engine-wasm/src/lib.rs:197-313` | 15 | 6 个关键字、越界、validate 子串语义、5 个 operator、`cypher_param_count`、`keyword_from_filter`（手写 `keyword` JSON） |
| Rust 原生单元测试（relationship） | `crates/relationship-engine-wasm/src/lib.rs:228-326` | 11 | 13 个 EdgeKind 字符串表与校验、`max_hop` 为 3 |
| wasm-bindgen-test | 各 `src/lib.rs` 的 `cfg(wasm32)` 段：layout `:223-237`（2 个）、query `:320-392`（9 个）、relationship `:332-372`（6 个） | 17 | 需要 `wasm-pack test`，CI 不执行 |
| 前端 vitest（web） | `frontend/src/lib/wasm/layout-engine.test.ts`、`query-engine.test.ts`、`frontend/src/app/wasm-demo/page.test.tsx` | 42 | 仅 JS fallback 路径 |
| 桌面 vitest | `crates/star-desktop/frontend/tests/useLayoutEngine.test.ts`、`useQueryEngine.test.ts` | 未计数 | 桌面 hook 的 JS 路径 |

### 7.2 测试覆盖的行为

以下行为由现有测试断言覆盖（断言内容已由源码阅读确认）：

- 三个包装 crate 的导出名、参数与常量与 §4.3 表一致。
- EdgeKind 字符串表与 `crates/graph-core/src/edge.rs:62-64` 的 snake_case 派生一致。
- 布局 JS 表（`frontend/src/lib/wasm/layout-engine.ts:36-48`）与 Rust `pick_algorithm`（`crates/layout-engine/src/engine.rs:184-204`）阈值一致。
- 测试文件存在，断言内容与上述行为一致。

### 7.3 无测试覆盖或需运行时验证的行为

- wasm32 编译（FR-40-12）。
- wasm 产物加载、导出调用与返回值读取（FR-40-14、FR-40-15）。
- 非 ASCII DSL 下的 WASM 路径（§6 第 4 项）。
- `bfs_n_hop_json` 在 wasm32 下的运行（`crates/relationship-engine/src/n_hop.rs:62`）。
- `keyword_from_filter` 对真实 `parse_full_dsl` 输出的解析结果（§6 第 8 项）。
- benchmark 数字与研究文档中的加速倍数（研究文档 §2、§2.3）。
- `/wasm-demo` 的端到端行为：`frontend/e2e/` 中没有相关用例（`git grep "wasm"` 只命中 Monaco 的 spec，`frontend/e2e/editor-sakura-parity.spec.ts:89-108`）。

### 7.4 验收口径

- 产物：`scripts/build-wasm.sh` 产出的 `.wasm` 可从 `/wasm/*` 获取，加载后 `ready` 为 true，`version` 来自 WASM 导出。
- 语义：同一输入下 Rust 与 JS fallback 的算法选择、关键字列表和校验结果一致，包括非 ASCII 输入。
- CI：三个 crate 的 wasm32 `cargo check`、`wasm-pack test --node` 与产物校验同时通过。
- 性能：benchmark 分别报告 JS 与 WASM 路径，倍数只来自真实 WASM 调用。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/architecture/2026-09-28-upgrade/rust-to-wasm-frontend-memory-research.md` | 候选 crate 与优先级（§0.2、§5）；wasm-pack 与 wasm-bindgen 选型（§1.1）；React hook 形态（§1.3）；风险（§4）；3 个 PR 拆解（§3） | §1.2 假设 Vite 与 `vite-plugin-wasm`，代码为 Next（`frontend/package.json:39`；`frontend/src/lib/wasm/layout-engine.ts:7-8`）；§3.1 P0 计划 `graph-core-wasm`，代码中不存在（`Cargo.toml:185-190`）；§2 数字为估计 | 采纳选型与风险作为设计意图。Vite 方案否决，使用 Next 原生加载。`graph-core-wasm` 保留为 ⬜。§2 数字记为未测量目标 |
| `docs/architecture/2026-09-29-upgrade/rust-app-end-research.md` | 4 条路径对比（§1）；推荐 A+B（§3）；P0 到 P2 顺序（§3.2） | §2 矩阵数字为估计；路径 A 的桌面实装与 F40 的 WASM 路径是两条线（`crates/star-desktop/`） | 只采纳路径 B 作为 F40 范围。路径 A 在 §4.6 记录为消费者，归属 star-desktop。路径 C、D 未采纳（§4 “不做”） |
| `docs/architecture/2026-09-30-upgrade/rust-wasm-build-integration-guide.md` | wasm-pack 安装与构建（§1、§2）；复制到 `public/` 并由 Next 静态提供（§2.2 至 §2.3）；`/worktree-canvas` 集成（§3）；CI 草案（§4.1）；已知坑（§6） | §3 的 `/worktree-canvas` 页面不存在于基线；§4.1 草案包含提交产物的步骤，当前 CI 配置已移除（`.github/workflows/wasm-build.yml:9-10` 注释说明原因）；§6 Next Content-Type 与 COOP/COEP 未核实 | 采纳构建脚本与静态服务方式（已在 `scripts/build-wasm.sh` 实现）。`/worktree-canvas` 页面记为 ⬜。提交产物的方案否决，理由见 CI 配置注释。§6 的未核实项记为 ❓ |
| `docs/architecture/2026-09-29-upgrade/rust-wasm-p0p1-impl-summary.md` | PR 链（#216 至 #231）；“Star 用 Next.js，不用 Vite”的修正（§2）；P2 至 P4 计划（§5）；测试矩阵（§4） | §2 写 Next 14 与 `^16.3.5`（`:77`），`frontend/package.json:39` 为 `^16.4.6`；测试数（`:21`，52 与 57）与代码不符（原生 10、15、11；vitest 17、14、11） | 采纳 PR 历史作为线索，并用 `git log` 核对。版本与测试数以代码为准。§5 计划记为 ⬜ |
| `README.md`（`:50`、`:200`） | 三个 WASM crate 的声明 | 与 `Cargo.toml:186`、`:188`、`:190` 一致 | 采纳 |
| `docs/WBS.md:182`（10.1.5 “已完成”） | WASM Build 修复 | 与 `.github/workflows/wasm-build.yml:2-10` 和 `docs/ci-cd.md:157` 的“未修复”冲突 | 依赖修复判为 ✅（提交 `dfc00cc0` 与 Cargo.toml 为证）；CI 绿判为 ❓（需 `wasm-build.yml` 运行记录确认）；头注释与 `ci-cd.md` 第 7 节视为陈旧 |
| `.github/workflows/wasm-build.yml` | 触发条件、检查、构建、魔数校验、原生测试、artifact 上传 | 头注释陈旧（`:2-10`）；无 `wasm-bindgen-test` 步骤；不提交产物 | 采纳为 CI 设计事实，结果记为 ❓ |
| `docs/ci-cd.md`（`:37`、`:157`） | 将 wasm-build 列为已知问题 | 依赖修复已在代码中 | 标为陈旧，以代码为准 |
| `scripts/build-wasm.sh` | 构建脚本（`:9-11`、`:69-101`） | 与 CI 配置一致 | 采纳，判为 🟡（产物不入库） |
| `docs/features/F07-worktree-canvas-relations.md`（`:148`、`:180`） | relationship-engine-wasm 被 wasm-demo 使用 | `frontend/src/app/wasm-demo/page.tsx:21-34` 只导入 layout 与 query 包装 | 否决，以代码为准；F07 需修正 |
| `crates/star-desktop/README.md`（`:48-49`、`:75`） | 桌面 hook 存在；relationship-engine-wasm “供前端 WASM 调用” | 前端无 relationship 包装（`git grep` 无命中） | hook 存在采纳；调用声明否决 |
| `docs/architecture/2026-09-30-upgrade/star-desktop-p7-e2e-performance-guide.md`（`:128`） | WASM bundle 未打包，fetch 失败回退 JS | 与基线一致（无 `crates/star-desktop/frontend/public/wasm/`） | 作为 🟡 判定的佐证（文档陈述，非代码） |
| `docs/architecture/2026-09-30-upgrade/star-desktop-p0p3-impl-summary.md`（`:26`） | relationship-engine-wasm “P4+ 实战复用” | 无消费者 | 计划声明，判为 ⬜ |
| `docs/architecture/2026-08-26-upgrade/adr/0054-cd-delivery-stack-argocd-kargo-rollouts.md`（`:214`） | WASM 制品不由 k3s 承载 | 与构建流程一致 | 采纳为部署边界 |
| git 历史（grep “wasm”，42 个提交） | PR 链与提交 `dfc00cc0`（WBS 10.1.5 修复）、`cbea443d`（PR-233 构建管线）、`09c8ee2f`（PR-234 演示页）、`0a596d8e`（PR-251 桌面 hook） | 与代码一致 | 采纳为历史线索 |
| `docs/arch-live/01-crate-map.html`（`:56-63`） | 生成的 crate 地图，将三个 WASM crate 归为“WASM 桥” | 生成的可视页面，非权威来源 | 只核对计数，不作为证据 |
| `frontend/src/components/effects/PhysisBackdrop.tsx:365`；`frontend/src/lib/nema/nema.ts:889-896` | 同仓库另两个 WASM 消费者的加载方式（wasm-pack glue + 动态 import） | 不同于 F40 加载器 | 仅作对照，physis 与 nema 不在 F40 范围 |
| `crates/layout-engine/src/engine.rs:206-209` | 布局 MVP 与真实算法计划的注释 | 与 F40 的布局路径相关 | 采纳为 Rust 实现边界的证据（FR-40-04） |
| `crates/query-engine-wasm/src/lib.rs:19`、`:40-41` | `parse_dsl` 注释称返回 AST | 实现返回关键字列表（`:44-56`） | 注释以代码为准，列入 §6 |
