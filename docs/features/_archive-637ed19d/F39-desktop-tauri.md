# F39 Tauri 桌面端

> 状态摘要: 桌面端是 Tauri 2 宿主加 React 19 WebView 前端的参考壳，具备 8 个 IPC 命令、三条路由和三平台未签名安装包的 CI 定义；Task 数据因 provider 未接入而 fail closed，Worktree 与 Canvas 数据为夹具，签名、自动更新、CSP、虚拟化、有界队列与性能基准均未实现。
> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

桌面端承载 Star 的本机窗口入口，设计分为两层。

- 产品层: 目标是 Rust 原生桌面 UI，呈现 Project → Lane → Worktree → Branch 导航、Task Card、Canvas、BI、插件与 Hook 等投影。渲染器与绘制后端尚未选定；业务事实由各 owner 持久化与授权，桌面端缓存只用于呈现，不作为第二套事实来源。（依据 `docs/implementation-plans/UI0-RUST-DESKTOP-ADR-20261022.md` §0 与 `AGENTS.md:22`、`AGENTS.md:40`）
- 工程层: 当前实现为 Tauri 2 宿主加 React 19 WebView 前端。它提供 8 个 IPC 命令、三条路由、看板与 Worktree 图的参考实现，并由发布流水线产出未签名的 Linux（deb、AppImage）、Windows（MSI）与 macOS（universal DMG）安装包。

### 1.2 范围

| 范围内 | 范围外 |
|---|---|
| Tauri 宿主 `crates/star-desktop/src-tauri`：窗口、IPC 注册、适配器、capability、打包配置 | Web 前端（Next.js）的看板与导航，见 F04 与 F01 |
| 桌面前端 `crates/star-desktop/frontend`：路由、看板、Worktree 图、IPC hooks、WASM 回退 hooks | Worktree 领域模型与状态机，见 F03 |
| 桌面 CI：`.github/workflows/ci.yml` 的 `desktop-rust` job，以及 `.github/workflows/star-stable-desktop.yml` | Canvas 渲染与画布交互，见 F06 |
| 桌面脚本：`scripts/build-desktop.sh`、`scripts/generate-tauri-keys.sh`、`scripts/ui0_bench/capture_tauri_process.py` | Run 与 Task 的 owner provider 实现（当前未接入） |
| | `frontend/src/app/remote/desktop/[id]/page.tsx`（移动端 noVNC 远程桌面页，与 Tauri 无关，见 §8） |
| | 嵌入式 Rust 渲染器与插件运行时（UI0 未决策） |

## 2. 用户与场景

| 角色 | 场景 | 当前可达性 |
|---|---|---|
| 本机操作者（内部运维与管理） | 打开桌面窗口，在 `/worktree` 查看 Worktree 看板 | 🟡 页面可达，但 Task 数据因 provider 未接入只显示错误态（见 §4.7.2） |
| 本机操作者 | 在 `/viz` 查看 Worktree 关系图 | 🟡 页面可达，数据为客户端生成的夹具（见 §4.7.3） |
| 桌面开发者 | 通过 `beforeDevCommand`（`npm run dev`，端口 1420）启动开发服务 | ✅ `crates/star-desktop/src-tauri/tauri.conf.json:10`、`crates/star-desktop/frontend/package.json:10` |
| 维护者 | 在 `/` 查看 IPC 清单与版本 | 🟡 清单为静态文本；`get_app_version` 无界面消费（见 §4.7.1） |
| 发布审批人 | 以 `v*` tag 手动触发稳定发布，选择 `APPROVED` 授权证明与环境门控 | ✅ 定义存在；hosted 运行结果 ❓ |
| 安装包消费者 | 校验 SLSA 构建证明与 SPDX SBOM | ✅ 定义存在（`star-stable-desktop.yml:709-728`）；hosted 结果 ❓ |

## 3. 需求

优先级约定: P0 为发布门或安全门的前置条件；P1 为本功能主体能力；P2 为后续增强。优先级取自源设计的阶段划分与安全约束。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-39-01 | 桌面宿主以 Tauri 2 单主窗口运行并加载前端 | P0 | ✅ | `crates/star-desktop/src-tauri/tauri.conf.json:14-24`、`:8-9`；`src-tauri/src/lib.rs:304-318`；`src-tauri/src/main.rs:15-17` |
| FR-39-02 | 前端提供 `/`、`/worktree`、`/viz` 路由与顶部导航 | P1 | ✅ | `crates/star-desktop/frontend/src/main.tsx:18-28`；`frontend/src/App.tsx:15-19` |
| FR-39-03 | Rust 代码禁止 unsafe | P0 | ✅ | `src-tauri/src/lib.rs:91`；`src/main.rs:13`；`src/ipc_adapter.rs:35`；`src/db_adapter.rs:41`；`src-tauri/Cargo.toml:36-37` |
| FR-39-04 | Task 数据在 provider 缺失时 fail closed，不返回演示任务 | P0 | ✅ | `src-tauri/src/lib.rs:115-118`；`frontend/src/hooks/useTauriWorkItems.ts:33-35`（错误分支不回退到本地数据） |
| FR-39-05 | Run-scoped Task provider 接入与鉴权 | P0 | ⬜ | `src-tauri/Cargo.toml:26-34`（依赖中无 provider）；`src-tauri/src/lib.rs:117`（固定错误文本） |
| FR-39-06 | 未接入与未授权以类型化状态呈现，而非原始错误字符串 | P1 | 🟡 | `src-tauri/src/lib.rs:115`（返回 `Result<_, String>`）；`frontend/src/components/BoardView.tsx:102-109`（显示 `error.message`） |
| FR-39-07 | Worktree 与 Canvas 投影来自 owner 数据，而非夹具 | P1 | 🟡 | `src-tauri/src/lib.rs:164-195` 调用 `MockDb`；`src-tauri/src/db_adapter.rs:131-193`（固定四条数据） |
| FR-39-08 | IPC 类型契约在 Rust 与 TypeScript 之间一致 | P0 | 🟡 | `src-tauri/src/lib.rs:102-112`（`WorkItem` 4 个字段）与 `frontend/src/types/ids.ts:54-65`（`WorkItem` 含 `key`、`kind`、`priority` 等）字段不一致 |
| FR-39-09 | 版本号以发布 tag 为唯一来源，运行时与安装包一致 | P1 | ✅ | `src-tauri/src/lib.rs:198-212`（`option_env!("STAR_RELEASE_VERSION")` 优先）；`.github/workflows/star-stable-desktop.yml:100-104`、`:147-153` |
| FR-39-10 | 看板按 W/T/M 泳道与 6 个状态列呈现 | P1 | ✅ | `frontend/src/components/KanbanBoard.tsx:122-144`；`frontend/src/constants.ts:79-86`；`frontend/src/types/ids.ts:97-104` |
| FR-39-11 | 列超过 WIP 上限时给出提示 | P1 | ✅ | `frontend/src/components/KanbanBoard.tsx:146-147`、`:186-191`；`frontend/src/types/ids.ts:99-100`（`in_progress` 上限 5，`review` 上限 3） |
| FR-39-12 | 看板列可增删改名 | P2 | ⬜ | `frontend/src/components/KanbanBoard.tsx:144` 使用固定常量 `DEFAULT_KANBAN_COLUMNS`；无编辑入口 |
| FR-39-13 | 拖放迁移写回 owner 并返回回执，失败可见 | P0 | 🟡 | `frontend/src/components/BoardView.tsx:74-84` 仅更新本地覆盖；`BoardView.tsx:87-91` 刷新时清空；前端无写入型 `invoke` |
| FR-39-14 | DSL 过滤支持界面声明的关键词 | P2 | 🟡 | `frontend/src/components/BoardView.tsx:63-66`（仅 `show` 生效）；`frontend/src/hooks/useQueryEngine.ts:14`（关键词集合与 `WorkItemKind` 不相交）；`BoardView.tsx:133`（占位文本列出 `behind >5`） |
| FR-39-15 | 列表分页：游标、最大记录数与字节上限 | P0 | ⬜ | `src-tauri/src/lib.rs:164`、`:181` 返回完整 `Vec`；`frontend/src/components/KanbanBoard.tsx:194-204` 全量渲染 |
| FR-39-16 | 视口虚拟化：看板与 Worktree 图只渲染可见元素 | P0 | ⬜ | `frontend/src/components/KanbanBoard.tsx:194-204`；`frontend/src/pages/WorktreeVizPage.tsx:149-180`；测试断言 120 个节点全部出现在 DOM（`frontend/tests/WorktreeVizPage.test.tsx:44-55`） |
| FR-39-17 | 有界缓存与内存水位上报 | P0 | ⬜ | 无缓存实现；`frontend/src/pages/WorktreeVizPage.tsx:86-94` 仅为 `useMemo` 派生数据 |
| FR-39-18 | 有界队列、背压、取消与 drain | P0 | ⬜ | `src-tauri/src/lib.rs:115`、`:164`、`:181` 为同步命令函数，无队列、取消句柄或 drain 接口 |
| FR-39-19 | 桌面性能基准：RSS、CPU、p95，三轨对照，阈值由目标设备实测确定 | P1 | 🟡 | `scripts/ui0_bench/capture_tauri_process.py:128`（Windows `Win32_Process` 采集）；仓内无基准结果，阈值未定（UI0 §5、§7） |
| FR-39-20 | WASM 布局与查询加速，失败回退 JavaScript | P2 | 🟡 | `frontend/src/hooks/useLayoutEngine.ts:78`、`:90-94`；`frontend/src/hooks/useQueryEngine.ts:74`、`:85-88`；仓内无 `frontend/public/wasm` 目录 |
| FR-39-21 | Tauri capability 仅授予必要权限 | P0 | ✅ | `src-tauri/capabilities/default.json:5-8`（仅 `core:default`，窗口为 `main`） |
| FR-39-22 | 启用 Content-Security-Policy | P0 | ⬜ | `src-tauri/tauri.conf.json:25-27`（`"csp": null`） |
| FR-39-23 | 自动更新（签名更新包） | P2 | ⬜ | `src-tauri/tauri.conf.json:29-39`（无 `plugins` 段，`createUpdaterArtifacts` 为 false，`:32`）；`src-tauri/Cargo.toml:26-34` 无 updater 插件 |
| FR-39-24 | 安装包代码签名与公证 | P1 | ⬜ | `.github/workflows/star-stable-desktop.yml:214`、`:342`、`:464`（制品名以 `-unsigned` 结尾） |
| FR-39-25 | 稳定版三平台构建：deb、AppImage、MSI、universal DMG | P0 | ✅ | `.github/workflows/star-stable-desktop.yml:85`（linux）、`:224`（windows）、`:351`（macos）；构建命令 `:160`、`:165`、`:282`、`:287`、`:412`、`:417`；hosted 运行结果 ❓ |
| FR-39-26 | 为每个平台生成并校验 SPDX 2.3 SBOM（Rust 与前端各一份） | P1 | ✅ | `star-stable-desktop.yml:191-209`（linux，其余平台同构）；`scripts/ci/validate_sbom.js` 存在 |
| FR-39-27 | 构建证明与安装包消费端校验，受审批与环境门控 | P1 | ✅ | `star-stable-desktop.yml:62-71`（`release_confirmation` 输入）、`:473-475`（metadata gate）、`:509-520`（`star-stable-release` 环境）、`:709-728`（消费端 job）；hosted 结果 ❓ |
| FR-39-28 | 桌面 Rust 与前端测试进入 CI | P0 | ✅ | `.github/workflows/ci.yml:288-325`（`desktop-rust`，`if: needs.changes.outputs.desktop == 'true'`，`:291`）；`star-stable-desktop.yml:139-141`、`:262-264`（`npm test`） |
| FR-39-29 | 崩溃报告（Sentry） | P2 | ⬜ | `src-tauri/Cargo.toml:26-34` 无 sentry 依赖；`crates/star-desktop` 内无 sentry 引用 |
| FR-39-30 | 桌面端到端验证：Tauri 窗口与前端联调 | P1 | ⬜ | `frontend/vite.config.ts:27-31`（jsdom 单元测试配置）；仓内无 E2E 目录或脚本 |
| FR-39-31 | 导航遵循 Project → Lane → Worktree → Branch 层级 | P1 | ⬜ | `AGENTS.md:22`（硬约束）；`frontend/src/App.tsx:15-19`（导航为 Home、Worktree、Worktree Viz） |
| FR-39-32 | 底栏 WORKTREE/GLOBAL 聊天范围 | P2 | ⬜ | `frontend/src/App.tsx:24-27`（静态文本 "Scope: Global"，无聊天组件） |
| FR-39-33 | 键盘、读屏与输入法验收 | P2 | ⬜ | `frontend/src/components/KanbanCard.tsx:82`（`role="article"`）与 `:142`（仅架构按钮有 `aria-label`）；`WorktreeVizPage.tsx:142-181` 的 SVG 节点无可访问性属性；UI0 §5 |
| FR-39-34 | 插件与 Hook 运行时，安全 Hook 由 Rust 原生评估 | P2 | ⬜ | `src-tauri/src/` 中仅有 `db_adapter.rs`、`ipc_adapter.rs`、`lib.rs`、`main.rs`，无插件或 Hook 模块；UI0 §6 |
| FR-39-35 | 卡片点击进入详情时有对应路由 | P2 | ⬜ | `frontend/src/components/KanbanCard.tsx:65-72` 导航到 `/work-item/{id}`；`frontend/src/main.tsx:18-28` 无该路由 |
| FR-39-36 | Windows 本机可编译 `star-desktop` | P1 | ❓ | `crates/star-desktop/README.md:86`、`:108`（记录 STATUS_STACK_BUFFER_OVERRUN）；仓内无本机结果，CI 使用 Linux 运行器（`ci.yml:292`） |
| FR-39-37 | 旧 Linux 桌面构建流水线退役 | 不适用 | 🗑 | `.github/workflows/star-desktop-build.yml` 由提交 `32fa4a8c` 退役（提交信息 "retire star-desktop-build"）；README 仍在 `:107`、`:117` 引用该路径 |
| FR-39-38 | 五服务验证脚本退役，由三服务脚本替代 | 不适用 | 🗑 | `scripts/verify-5-services.sh` 由提交 `169f236f` 删除，替代为 `scripts/verify-star-services.sh`；P7 指南首部标注旧方案退役（`docs/architecture/2026-09-30-upgrade/star-desktop-p7-e2e-performance-guide.md:3`） |

## 4. 设计

### 4.1 概念模型

```
┌─ Tauri 宿主 (src-tauri) ──────────────────────────────────┐
│  窗口 · IPC 注册表（8 命令）· capability · 打包配置           │
│  适配器: BoardAdapter · WorktreeAdapter · CanvasAdapter     │
│  夹具:   DbAdapter trait · MockDb（Worktree 与 Canvas）      │
└──────────────────────▲─────────────────────────────────────┘
                       │ invoke（@tauri-apps/api/core）
┌──────────────────────┴─────────────────────────────────────┐
│ WebView 前端（React 19 + React Router 7）                     │
│  路由 / · /worktree · /viz；hooks；BoardView；看板；Worktree 图 │
└────────────────────────────────────────────────────────────┘
  owner provider（Project / Run / Worktree / Task / Canvas）：未接入
```

- 宿主只负责窗口、命令注册与投影转换，不持有业务事实。Task 数据缺少 provider 时返回错误（FR-39-04）。
- 前端只消费投影并在本地保存交互状态（展开、筛选、拖放覆盖）。拖放覆盖不写回 owner（FR-39-13）。
- 发布流水线是同一功能的交付部分：构建、SBOM、构建证明与消费端校验（FR-39-25 至 FR-39-27）。

### 4.2 数据模型

桌面端不持久化数据。`crates/star-desktop` 的依赖中没有数据库驱动（`src-tauri/Cargo.toml:26-34`），`DbAdapter` 只有 `MockDb` 一个实现（`src-tauri/src/db_adapter.rs:103-108`、`:130`）。

| 类型 | 位置 | 字段 | 说明 |
|---|---|---|---|
| Rust `WorkItem` | `src-tauri/src/lib.rs:102-112` | `id`、`title`、`status: String`、`w_t_m: String` | IPC #1 返回类型；provider 接入前不会返回数据 |
| TS `WorkItem` | `frontend/src/types/ids.ts:54-65` | `id`、`key`、`title`、`status`、`w_t_m`、`kind`、`priority`、`assignee?`、`story_points?`、`parent_id?` | 前端消费类型；与 Rust 类型字段不一致（FR-39-08） |
| TS `WorkItemStatus` | `ids.ts:16-22` | 6 个取值：`todo`、`in_progress`、`review`、`blocked`、`done`、`wontfix` | 与 `constants.ts:79-86` 一致 |
| TS `Wtm`、`WorkItemKind` | `ids.ts:27`、`:32-37` | `W`、`T`、`M`；`story`、`task`、`bug`、`epic`、`spike` | `WorkItemKind` 与 DSL 关键词不相交（FR-39-14） |
| TS `Identity` | `ids.ts:42-47` | `id`、`display_name`、`email?`、`avatar_url?` | 看板卡片的 assignee 显示 |
| TS `KanbanColumn`、`BoardCard` | `ids.ts:70-76`、`:81-87` | 列与卡片位置字段 | 仅定义，组件未引用 |
| Rust `WorktreeGroup` | `lib.rs:123-133` | `id`、`name`、`worktree_count`、`active` | IPC #2；无前端调用 |
| Rust `CanvasEntity` | `lib.rs:138-150` | `id`、`kind`、`title`、`x`、`y` | IPC #3；无前端调用 |
| Rust `KeyboardLayout` | `lib.rs:155-161` | `swimlanes`、`statuses` | IPC #5；前端 `useTauriKeyboardLayout.ts:23-26` |
| Rust `BoardInfo` | `lib.rs:274-282` | `board_kind_count`、`swimlane_group_by_count`、`default_column_count` | IPC #6；前端 `useTauriBoardInfo.ts:11-15` |
| Rust `WorktreeInfo` | `lib.rs:285-291` | `worktree_status_count`、`health_dimensions` | IPC #7；无前端调用 |
| Rust `CanvasInfo` | `lib.rs:294-300` | `route_prefix`、`phase_count` | IPC #8；无前端调用 |
| Rust `DbWorktree`、`DbCanvasEntity` | `db_adapter.rs:71-81`、`:84-96` | Worktree：`id`、`name`、`branch`、`status`；Canvas：`id`、`kind`、`title`、`x`、`y` | 仅 `MockDb` 来源 |
| TS Worktree 图节点 | `frontend/src/pages/WorktreeVizPage.tsx:30-35` | `id`、`label`、`depth`、`commitDistance` | 由 `makeMockNodes` 生成（`:38-51`） |

### 4.3 接口

IPC 命令通过 `invoke` 调用（`@tauri-apps/api/core`）。注册入口为 `src-tauri/src/lib.rs:306-315`。

| # | 命令 | 入参 | 出参 | 前端调用 | 现状 |
|---|---|---|---|---|---|
| 1 | `list_work_items` | 无 | `Result<Vec<WorkItem>, String>` | `useTauriWorkItems.ts:31`，由 `BoardView` 使用 | 🟡 始终返回错误（`lib.rs:115-118`）；fail closed 已实现，provider 未接入 |
| 2 | `list_worktree_groups` | 无 | `Vec<WorktreeGroup>` | 无 | 🟡 来自 `MockDb` 四条夹具（`lib.rs:164-178`） |
| 3 | `list_canvas_entities` | 无 | `Vec<CanvasEntity>` | 无 | 🟡 来自 `MockDb` 四条夹具（`lib.rs:181-195`） |
| 4 | `get_app_version` | 无 | `String` | 无 | ✅ 代码存在（`lib.rs:198-205`）；无界面消费 |
| 5 | `get_keyboard_layout` | 无 | `KeyboardLayout` | `useTauriKeyboardLayout.ts:49`；该 hook 无组件引用 | 🟡 返回字面量（`lib.rs:215-228`） |
| 6 | `get_board_info` | 无 | `BoardInfo` | `useTauriBoardInfo.ts:39`；该 hook 无组件引用 | 🟡 数值来自 `BoardAdapter` 字面量（`ipc_adapter.rs:52-85`） |
| 7 | `get_worktree_info` | 无 | `WorktreeInfo` | 无 | 🟡 数值来自 `WorktreeAdapter` 字面量（`ipc_adapter.rs:94-114`） |
| 8 | `get_canvas_info` | 无 | `CanvasInfo` | 无 | 🟡 数值来自 `CanvasAdapter` 字面量（`ipc_adapter.rs:123-130`） |

路由（`frontend/src/main.tsx:18-28`）:

| 路径 | 组件 | 说明 |
|---|---|---|
| `/` | `HomePage`（`pages/HomePage.tsx:19`） | 静态 IPC 清单与链接 |
| `/worktree` | `WorktreePage`（`pages/WorktreePage.tsx:8`） | 渲染 `BoardView` |
| `/viz` | `WorktreeVizPage`（`pages/WorktreeVizPage.tsx:81`） | 夹具图 |
| `/work-item/:id` | 无 | `KanbanCard` 点击时导航到此路径（`KanbanCard.tsx:70`），路由表中没有（FR-39-35） |

网络与端口:

- 前端不调用任何后端 HTTP 接口。仅有的 `fetch` 为 `/wasm/layout_engine_wasm_bg.wasm` 与 `/wasm/query_engine_wasm_bg.wasm`（`useLayoutEngine.ts:78`、`useQueryEngine.ts:74`）。
- 开发服务端口为 1420（`frontend/vite.config.ts:9`，`package.json:10`），HMR 端口为 1421（`vite.config.ts:15`）。
- 产品设计中 Star 服务的访问方式（例如 `star-api-rest`）不在桌面端代码中出现。

### 4.4 状态机与关键流程

BoardView 状态（`frontend/src/components/BoardView.tsx`）:

| 状态 | 进入条件 | 呈现 |
|---|---|---|
| 加载 | `loading` 为真且没有覆盖数据（`:94`） | 文本 "Loading work items via Tauri IPC..."（`:97`） |
| 错误 | `error` 非空（`:102`） | `Error: {message}` 与 Retry 按钮（`:104-106`） |
| 就绪 | 其余情况（`:111`） | 工具栏与看板（`:112-157`） |
| 覆盖 | 拖放后 `workItemsOverride` 非空（`:74-84`） | 看板使用覆盖数据；Refresh 清空覆盖（`:87-89`） |

Task 加载流程（`useTauriWorkItems.ts:26-39`）: 进入时 `loading=true`、清空错误；调用 `invoke("list_work_items")`；成功写入列表，失败写入错误并清空列表；结束时 `loading=false`。该 hook 不回退到本地数据（`:33-35`）。

拖放流程: 卡片 `dragstart` 写入 `text/issue-id`（`KanbanCard.tsx:60`）；列 `dragover` 调用 `preventDefault` 并记录 `dropTarget`（`KanbanBoard.tsx:89-96`）；`drop` 读取 `text/issue-id` 调用 `onTransition`（`:102-113`）；`BoardView` 在本地覆盖中修改 `status`（`BoardView.tsx:74-84`）。流程不调用 IPC，也不校验版本。

发布流程（`star-stable-desktop.yml`）:

1. 触发: `pull_request`、`push` 到 `dev`，或 `workflow_dispatch` 且 `release_confirmation` 默认 `NO`（`:45-71`）。
2. 三平台 job 各自: 精确 tag 解析（`:100-104`，linux）、Node 24.22.2（`:109`）、Rust `1.99.1`（`:81`）、`npm ci`、`npm test`、`npm run build`、带 `-- --locked` 的 `tauri build`（`:160`、`:165`）、非空制品检查、SBOM 生成与校验（`:191-209`）、上传 `-unsigned` 制品（`:211-222`）。
3. 仅当 `workflow_dispatch`、`release_confirmation == APPROVED` 且 ref 为 `v*` 时，运行 metadata gate（`:473-475`）与三个 attest job（`:509`、`:581`、`:645`），后者处于 `star-stable-release` 环境（`:514-515`）。
4. `verify_desktop_release_consumers`（`:709`）在三个 attest job 成功后独立下载制品并校验证明与 SBOM。

### 4.5 权限与安全

| 项 | 现状 | 证据 |
|---|---|---|
| Tauri capability | 仅 `core:default`，窗口为 `main` | ✅ `src-tauri/capabilities/default.json:5-8` |
| CSP | 关闭 | ⬜ `src-tauri/tauri.conf.json:25-27` |
| Rust unsafe | 各 crate 入口禁止 | ✅ `lib.rs:91`、`main.rs:13`、`ipc_adapter.rs:35`、`db_adapter.rs:41` |
| Task 数据 | fail closed；无演示数据回退 | ✅ `lib.rs:115-118`；`useTauriWorkItems.ts:33-35` |
| 常量回退（BoardInfo 与键盘布局） | `useTauriBoardInfo` 与 `useTauriKeyboardLayout` 在非 Tauri 环境回退到常量 | 🟡 `useTauriBoardInfo.ts:42-47`、`useTauriKeyboardLayout.ts:52-58`（仅当 `window.__TAURI_INTERNALS__` 不存在时） |
| 签名与密钥 | 安装包未签名；`generate-tauri-keys.sh` 生成密钥对但配置侧未接线 | ⬜ `star-stable-desktop.yml:214`；🟡 `scripts/generate-tauri-keys.sh:23`、`:65-66` |
| 密钥文件忽略规则 | `keys/`、`secrets/`、`*.pem`、`*.pfx`、`*.key` 被忽略 | ✅ `crates/star-desktop/.gitignore:18-24` |
| CI 权限 | 默认 `contents: read`；attest job 申请 `attestations: write`；消费端 job 仅 `attestations: read` | ✅ `star-stable-desktop.yml:73-74`、`:519`、`:727` |
| 凭据持久化 | checkout 关闭 `persist-credentials` | ✅ `ci.yml:297`；`star-stable-desktop.yml:96-98` |
| 发布门控 | 需 `APPROVED`、`v*` tag 与 `star-stable-release` 环境 | ✅ `star-stable-desktop.yml:511-516` |
| 插件与 Hook 安全评估 | 未实现 | ⬜ FR-39-34 |

### 4.6 依赖关系

- Rust（`crates/star-desktop/src-tauri/Cargo.toml`）: `tauri` 2（`:28`）；`serde`、`serde_json`、`thiserror`（workspace，`:29-31`）；`domain-board`、`domain-worktree`（path，`:33-34`，仅测试代码引用，见 §5）；构建依赖 `tauri-build`（`:23-24`）。依赖中没有 `canvas-engine`（`ipc_adapter.rs:27` 注释称复用，见 FR-39-07 与 §6）。
- 前端（`crates/star-desktop/frontend/package.json:16-33`）: `@tauri-apps/api` ^2.0.0、`react` ^19.0.0、`react-dom` ^19.0.0、`react-router-dom` ^7.0.0、`clsx`；开发依赖 `vite` ^7.3.5、`vitest` ^5.0.5、`jsdom` ^25.0.0、`@vitejs/plugin-react` ^5.1.4。未声明 Tailwind（`grep` 无匹配），样式仅有 `App.module.css`（`frontend/src/components/KanbanBoard.tsx:143` 的 `grid-cols-6` 等工具类无对应样式来源）。
- 仓库级: 根 `Cargo.toml:97` 将 `crates/star-desktop/src-tauri` 列为 workspace 成员；`ci.yml` 中其余 job 以 `--exclude star-desktop` 排除该 crate（`ci.yml:126`、`:136`、`:210`、`:467`、`:491`）；`.github/dependabot.yml:85-87` 监控 `crates/star-desktop/frontend` 的 npm 依赖。
- 相关功能: 导航层级见 F01；Worktree 状态与领域模型见 F03；看板 Web 版见 F04；Canvas 见 F06。本文件不重复这些功能的需求。

### 4.7 页面设计

本功能拥有三条路由。三者共用 `App` 外壳（`frontend/src/App.tsx:10-28`）：顶栏 `header`（`:13-20`，标题与三个链接）、主区 `main`（`:21-23`，`<Outlet />`）、底栏 `footer`（`:24-27`）。外壳没有左侧栏与右侧栏，底栏只显示静态文本 "Scope: Global"（`:25`）。顶部导航使用原生 `<a href>`（`:16-18`），不是路由链接。

### 4.7.1 /

文件: `crates/star-desktop/frontend/src/pages/HomePage.tsx`

布局: 外壳主区（`App.tsx:21-23`）。

组件树: `App`（`App.tsx:10`）→ `HomePage`（`HomePage.tsx:19`）→ 标题、IPC 清单 `ul`（`:26-32`）、指向 `/worktree` 的 `Link`（`:36`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 页面渲染 | 八条静态命令描述（`:8-17`） | ✅ |
| 加载 | 不适用 | 页面无异步数据 | 不适用 |
| 空 | 不适用 | 清单为常量 | 不适用 |
| 错误 | 不适用 | 页面无异步数据 | 不适用 |
| 未授权 | 不适用 | 页面不读取数据 | 不适用 |
| 未接入 | 描述 `list_work_items` 的文本 | 文本 "Run-scoped provider required; fails closed when unavailable"（`:9`） | 🟡 是静态说明，不反映运行时状态 |
| 禁用 | 不适用 | 无可交互控件 | 不适用 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 点击 "Go to Worktree page" | 无 | 路由到 `/worktree` | React Router `Link`（`HomePage.tsx:36`） | ✅ |
| 点击顶栏 Worktree 链接 | 无 | 原生导航到 `/worktree` | `<a href="/worktree">`（`App.tsx:17`） | ❓ 整页加载在 Tauri 资源协议下是否可用，仓内未验证 |

数据: 无运行时数据源。清单文本为常量（`HomePage.tsx:8-17`）。第 2 与第 3 条描述写明 "4 mock worktree groups" 与 "4 mock canvas entities"（`:10-11`），与 `MockDb` 夹具一致（`db_adapter.rs:131-193`），但都是静态文本。

与文档设计的差距:

- FR-39-06：未接入状态没有类型化呈现，仅为静态文字。
- FR-39-02：顶栏导航使用原生 `<a href>`（`App.tsx:16-18`），每次导航整页加载并绕过 React Router。
- FR-39-31：导航未按 Project → Lane → Worktree → Branch 层级组织。

### 4.7.2 /worktree

文件: `crates/star-desktop/frontend/src/pages/WorktreePage.tsx`；主体组件 `crates/star-desktop/frontend/src/components/BoardView.tsx`、`KanbanBoard.tsx`、`KanbanCard.tsx`。

布局: 外壳主区（`App.tsx:21-23`）。页面标题 `h2` 与 `BoardView`（`WorktreePage.tsx:10-14`）。`BoardView` 的工具栏为 `div`（`BoardView.tsx:113-150`），包含视图下拉、DSL 输入框、Refresh 按钮与状态文本。没有侧栏、右侧栏或底栏聊天。

组件树: `App`（`App.tsx:10`）→ `WorktreePage`（`WorktreePage.tsx:8`）→ `BoardView`（`BoardView.tsx:39`）→ 工具栏（`:113-150`）+ `KanbanBoard`（`KanbanBoard.tsx:50`，`BoardView.tsx:153-157`）→ 每列 `KanbanCard`（`KanbanCard.tsx:46`，`KanbanBoard.tsx:196-203`）。Hooks: `useTauriWorkItems`（`BoardView.tsx:45`）、`useLayoutEngine`（`:49`）、`useQueryEngine`（`:50`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `list_work_items` 返回非空列表 | 工具栏与三条泳道 | ✅ 代码路径存在（`BoardView.tsx:111-158`）；运行时因 provider 未接入不可达（FR-39-05） |
| 加载 | 首次挂载或 Refresh | "Loading work items via Tauri IPC..."（`BoardView.tsx:94-100`） | ✅ |
| 空 | 返回空列表 | 每列显示 "No items"（`KanbanBoard.tsx:208-212`），页面级无空态说明 | 🟡 |
| 错误 | `invoke` 失败 | `Error: {message}` 与 Retry（`BoardView.tsx:102-109`）；当前的 `message` 为 provider 未配置的原始文本（`lib.rs:117`） | 🟡 为通用错误分支，不是类型化的未接入状态（FR-39-06） |
| 未授权 | 无授权数据 | 无专门状态；Rust 侧无授权判定 | ⬜ |
| 未接入 | 当前运行时的真实情况 | 与错误分支相同，仅文字不同 | 🟡 |
| 禁用 | 加载中或拖放中 | Refresh 按钮没有 `disabled`（`BoardView.tsx:139-145`） | ⬜ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换视图下拉（tree、dependency、risk、agent、history） | 无 | 只更新 `viewMode`，并用于 `pickAlgorithm` 计算 "algo" 标签（`BoardView.tsx:53`、`:71`、`:148`） | 本地状态 | 🟡 看板渲染不随视图改变（`:153-157` 未传入视图参数） |
| DSL 输入 | 无 | 按关键词过滤，只有 `show` 生效（`:63-66`） | `useQueryEngine.parseKeywords`（本地） | 🟡（FR-39-14） |
| Refresh | 无 | 清空覆盖并重新调用 `list_work_items`（`:87-91`） | Tauri IPC | ✅ |
| Retry（错误分支） | 错误状态 | 同 Refresh（`:106`） | Tauri IPC | ✅ |
| 拖放卡片到其他列 | 卡片可拖动（`KanbanCard.tsx:85`） | 本地覆盖中状态改变，计数不变（`BoardView.tsx:74-84`） | 无（FR-39-13） | 🟡 |
| 点击卡片 | 无 | 导航到 `/work-item/{id}`（`KanbanCard.tsx:65-72`） | React Router `navigate` | ⬜ 路由不存在（FR-39-35） |
| 点击架构按钮 | 传入 `onArchClick` | 按钮只在传入回调时渲染（`KanbanCard.tsx:137`）；`KanbanBoard` 与 `BoardView` 都不传入 | 无 | ⬜ 未接线 |

数据: `list_work_items`（`useTauriWorkItems.ts:31`），字段为 `WorkItem`（`ids.ts:54-65`）。没有分页、缓存或取消。`board-meta` 显示算法标签、条目数与 WASM 就绪状态（`BoardView.tsx:147-149`）；WASM 当前为 `N`（回退）。

与文档设计的差距:

- FR-39-05：Task provider 未接入（`lib.rs:117`）。
- FR-39-06：错误与未接入未区分呈现（`BoardView.tsx:102-109`）。
- FR-39-13：拖放不写回 owner，也没有回执（`BoardView.tsx:74-84`）。
- FR-39-14：DSL 只有 `show` 生效（`BoardView.tsx:63-66`）；占位符示例 `behind >5`（`:133`）不可用。
- FR-39-15 与 FR-39-16：列表与卡片全量渲染（`KanbanBoard.tsx:194-204`）。
- FR-39-12：列编辑未移植（`KanbanBoard.tsx:144`）。
- FR-39-35：卡片点击的目标路由不存在（`KanbanCard.tsx:70`，`main.tsx:18-28`）。
- FR-39-31：页面没有 Project、Lane 或 Worktree 的选择。
- 样式：工具类（如 `flex`、`grid-cols-6`）没有样式来源（§4.6），看板的 WIP 与列布局视觉效果未经验证。

### 4.7.3 /viz

文件: `crates/star-desktop/frontend/src/pages/WorktreeVizPage.tsx`

布局: 外壳主区（`App.tsx:21-23`）。页面根为 `div[data-testid=worktree-viz-page]`（`WorktreeVizPage.tsx:97`），包含工具栏（`:99-139`）与 SVG 画布（`:142-181`，`viewBox` 为 `0 0 1200 800`，高度 800）。

组件树: `App` → `WorktreeVizPage`（`:81`）→ 工具栏（滑块 `:103-117`、视图下拉 `:119-134`、状态文本 `:136-138`）+ SVG（`:142-181`，每个节点一个 `g`，`:149-180`）。Hook: `useLayoutEngine`（`:84`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 默认 120 个节点（`:82`） | 120 个圆与标签 | ✅ 为夹具数据（FR-39-07） |
| 加载 | WASM 加载中 | 状态文本显示 `loading…`（`:137`） | 🟡 只在 `version` 为空时出现 |
| 空 | 节点数为 0 | 滑块下限为 10（`:107`），不会为空 | 不适用 |
| 错误 | WASM 加载失败 | 回退到 `0.1.0-js-fallback`（`useLayoutEngine.ts:90-94`），状态文本显示 `WASM: layout=N` | 🟡 降级为可见状态，无错误提示 |
| 未授权 | 不适用 | 无授权数据源 | 不适用 |
| 未接入 | 数据来自客户端夹具 | 无标识说明数据为示例（`makeMockNodes`，`:38-51`） | ⬜ |
| 禁用 | 不适用 | 无禁用控件 | 不适用 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 调整节点数滑块（10 至 500，步长 10） | 无 | 重新生成夹具并重新布局（`:86-94`） | 本地状态 | ✅ 布局为手写径向算法（`layoutNodes`，`:54-79`） |
| 切换视图下拉 | 无 | 只改变 "algo" 标签（`:87-90`、`:136`） | 本地状态 | 🟡 布局不随算法改变 |
| 点击或悬停节点 | 无 | 无交互 | 无 | ⬜ 未设计 |

数据: 客户端夹具 `makeMockNodes(count)`（`:38-51`），确定性生成 `id`、`label`、`depth`、`commitDistance`。不调用任何 IPC（`list_worktree_groups` 无前端调用，见 §4.3）。

与文档设计的差距:

- FR-39-16：所有节点渲染为 DOM 元素，没有视口裁剪（`:149-180`）；测试把此行为当作正确性断言（`frontend/tests/WorktreeVizPage.test.tsx:44-55`）。
- FR-39-07：数据为客户端夹具，未接 `list_worktree_groups`。
- FR-39-19 与 FR-39-20：布局为 JavaScript 手写算法；算法标签不对应实际布局；WASM 未打包（`useLayoutEngine.ts:78`）。
- FR-39-33：SVG 节点没有可访问性属性（`:142-181`）。
- 示例数据未标识为示例。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| Tauri 入口 | `crates/star-desktop/src-tauri/src/main.rs` | ✅ | `main.rs:12-17` |
| Tauri 库与 IPC 注册 | `crates/star-desktop/src-tauri/src/lib.rs` | ✅ 八个命令注册 | `lib.rs:304-318`，注册 `:306-315` |
| Task IPC（fail closed） | `src-tauri/src/lib.rs` | 🟡 fail closed 已实现，provider 未接入 | `lib.rs:115-118` |
| Worktree 与 Canvas 投影 | `src-tauri/src/lib.rs` | 🟡 夹具 | `lib.rs:164-195` |
| 适配器 | `src-tauri/src/ipc_adapter.rs` | 🟡 字面量，未与领域枚举绑定 | `ipc_adapter.rs:47-131`；测试 `:137-236` |
| DB 适配器 | `src-tauri/src/db_adapter.rs` | 🟡 trait 与 `MockDb` 夹具 | `db_adapter.rs:98-194`；测试 `:196-267` |
| 打包配置 | `src-tauri/tauri.conf.json` | 🟡 窗口与 bundle 已配置，CSP 与 updater 缺失 | `tauri.conf.json:14-39` |
| 能力声明 | `src-tauri/capabilities/default.json` | ✅ 最小权限 | `default.json:5-8` |
| 构建脚本 | `src-tauri/build.rs` | ✅ | `build.rs:12-14` |
| 前端入口与路由 | `frontend/src/main.tsx` | ✅ | `main.tsx:18-34` |
| 前端外壳 | `frontend/src/App.tsx` | 🟡 原生链接导航、静态底栏 | `App.tsx:10-28` |
| 首页 | `frontend/src/pages/HomePage.tsx` | ✅ 静态清单 | `HomePage.tsx:8-38` |
| Worktree 页面 | `frontend/src/pages/WorktreePage.tsx` | 🟡 依赖 BoardView 错误分支 | `WorktreePage.tsx:8-16` |
| Worktree 图页面 | `frontend/src/pages/WorktreeVizPage.tsx` | 🟡 夹具与全量渲染 | `WorktreeVizPage.tsx:38-181` |
| 看板 | `frontend/src/components/KanbanBoard.tsx` | 🟡 泳道与 WIP 已实现；无虚拟化；拖放不持久化 | `KanbanBoard.tsx:50-241` |
| 卡片 | `frontend/src/components/KanbanCard.tsx` | 🟡 跳转路由不存在；架构按钮未接线 | `KanbanCard.tsx:46-159` |
| BoardView | `frontend/src/components/BoardView.tsx` | 🟡 见 §4.7.2 | `BoardView.tsx:39-160` |
| Work item hook | `frontend/src/hooks/useTauriWorkItems.ts` | ✅ 错误分支，无回退 | `useTauriWorkItems.ts:21-46` |
| Board info hook | `frontend/src/hooks/useTauriBoardInfo.ts` | 🟡 无组件引用；非 Tauri 环境回退到常量 | `useTauriBoardInfo.ts:24-61` |
| Keyboard layout hook | `frontend/src/hooks/useTauriKeyboardLayout.ts` | 🟡 无组件引用；非 Tauri 环境回退到常量 | `useTauriKeyboardLayout.ts:35-71` |
| 布局 WASM hook | `frontend/src/hooks/useLayoutEngine.ts` | 🟡 回退 JavaScript，WASM 未打包 | `useLayoutEngine.ts:20-118` |
| 查询 WASM hook | `frontend/src/hooks/useQueryEngine.ts` | 🟡 回退 JavaScript，WASM 未打包 | `useQueryEngine.ts:14-111` |
| 类型与常量 | `frontend/src/types/ids.ts`、`frontend/src/constants.ts` | ✅ | `ids.ts:16-121`；`constants.ts:16-101` |
| 前端样式 | `frontend/src/App.module.css` | 🟡 仅外壳样式；看板类名无来源 | `App.tsx:8` |
| 桌面 CI | `.github/workflows/ci.yml` `desktop-rust` | ✅ | `ci.yml:288-325`；变化检测输出 `:60` |
| 稳定发布流水线 | `.github/workflows/star-stable-desktop.yml` | ✅ 定义；hosted 结果 ❓ | `star-stable-desktop.yml:45-896` |
| 构建脚本 | `scripts/build-desktop.sh` | ✅ | `build-desktop.sh:16-80`（Node 24 检查 `:70-74`） |
| 密钥生成脚本 | `scripts/generate-tauri-keys.sh` | 🟡 生成密钥；配置接线缺失 | `generate-tauri-keys.sh:23`、`:65-66` |
| 进程树采样器 | `scripts/ui0_bench/capture_tauri_process.py` | 🟡 仅 Windows，无基准结果 | `capture_tauri_process.py:128`、`:376`、`:432`、`:512` |
| 依赖监控 | `.github/dependabot.yml` | ✅ | `dependabot.yml:85-87` |
| 桌面 Vite 配置 | `frontend/vite.config.ts` | ✅ 端口 1420、jsdom 测试 | `vite.config.ts:5-31` |
| 旧 Linux 构建流水线 | `.github/workflows/star-desktop-build.yml` | 🗑 | 由提交 `32fa4a8c` 退役 |
| 五服务验证脚本 | `scripts/verify-5-services.sh` | 🗑 | 由提交 `169f236f` 删除 |
| Sentry 集成 | 无 | ⬜ | FR-39-29 |
| updater 插件 | 无 | ⬜ | FR-39-23 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| Run-scoped Task provider 未接入（FR-39-05，`lib.rs:117`） | 看板在运行时只显示错误，无法查看或操作任务 | 接入 owner provider 与鉴权，并让 `list_work_items` 返回带授权上下文的投影 |
| 未接入与未授权以原始字符串呈现（FR-39-06，`BoardView.tsx:102-109`） | 操作者无法区分原因，也无法得到可执行的下一步 | 定义类型化错误模型（状态码、可重试标志、所需门禁），前端按状态渲染 |
| Worktree 与 Canvas 投影为夹具（FR-39-07，`db_adapter.rs:131-193`） | 误导为生产数据；`list_worktree_groups` 与 `list_canvas_entities` 无前端消费 | 以 owner 投影替换 `MockDb`，并在界面标注夹具数据 |
| IPC 类型契约不一致（FR-39-08，`lib.rs:102-112` 与 `ids.ts:54-65`） | provider 接通后反序列化或渲染失败 | 以共享 schema 生成 Rust 与 TypeScript 类型，并增加契约测试 |
| 适配器字面量未与领域枚举绑定（`ipc_adapter.rs:52-54`、`:94-96`；测试 `:158-164` 只构造变体） | 领域枚举增删时测试无法发现漂移 | 通过枚举遍历或穷尽匹配计算计数；或直接依赖领域 crate 生成 |
| 注释称复用 `canvas-engine`，依赖中没有（`ipc_adapter.rs:27`、`:122`；`Cargo.toml:33-34`） | 文档与实现不符，维护者误判复用关系 | 增加依赖并使用其 router，或修正注释 |
| CSP 关闭（FR-39-22，`tauri.conf.json:25-27`） | webview 内容缺少注入防护 | 设置 CSP，并验证 WASM 与资源加载在其约束下可用 |
| 无自动更新、无签名（FR-39-23、FR-39-24） | 稳定版不能对外分发 | 按 P8 与 P9 设计接入 updater 插件与签名 secrets，并以发布门控 |
| 无 Sentry（FR-39-29） | 崩溃不可观测 | 按 P10 设计接入，或从文档中撤销 |
| 列表与节点全量渲染（FR-39-15、FR-39-16） | 数据量增大时 UI 阻塞；违反 AGENTS 的分页与虚拟化约束（`AGENTS.md:40`） | 增加游标分页 IPC、视口裁剪与有界缓存，并以 W14-A、W14-B 的验收标准验证 |
| 无性能基准结果，阈值未定（FR-39-19） | 无法判定 RSS、CPU、p95 是否达标 | 生成可复现夹具，按 UI0 §5 采集三轨数据，目标设备实测后确定阈值 |
| 渲染器未选定，Rust 原生目标未实现（UI0 §0） | 当前 React 壳只是参考基线 | 完成同语义的三轨对比，再以独立 ADR 决定渲染器 |
| 拖放不写回 owner（FR-39-13，`BoardView.tsx:74-84`） | 界面状态与 owner 状态可能分叉 | 在 owner 写入接口与回执契约完成后再开放写操作 |
| DSL 只有 `show` 生效（FR-39-14，`BoardView.tsx:63-66`） | 占位符示例不可用，用户误以为过滤有效 | 实现声明的关键词，或收窄占位文本 |
| 卡片跳转路由不存在（FR-39-35，`KanbanCard.tsx:70`） | 点击卡片落入错误页 | 增加路由，或移除默认导航 |
| 样式来源未定（§4.6） | 看板布局与 WIP 视觉效果未经验证 | 决定 CSS module 或 Tailwind 方案，并增加视觉验证 |
| 导航层级未实现（FR-39-31，`App.tsx:15-19`） | 与 AGENTS 的硬约束不符 | 按 Project → Lane → Worktree → Branch 重构导航（见 F01） |
| WASM 未打包（FR-39-20） | 布局与查询始终走 JavaScript 回退 | 打包 wasm-pack 产物到 `frontend/public/wasm`，或删除 WASM 声明 |
| 视图算法标签不驱动布局（§4.7.3，`WorktreeVizPage.tsx:87-94`；`BoardView.tsx:71`） | 界面标签与实际布局不一致 | 让布局使用 `pickAlgorithm` 结果，或改为说明性文本 |
| 无桌面 E2E（FR-39-30） | 窗口与前端的联调没有证据 | 建立 Tauri 驱动的 E2E 或截图基线 |
| README 测试数与计数不一致（`README.md:52`、`:106`） | 文档对测试覆盖的描述不可靠 | 以 CI 运行结果更新 README |
| Windows 本机编译未验证（FR-39-36） | 本地开发者无法在 Windows 上编译宿主 | 记录 Windows 工具链与 CI 结果，或明确仅支持 Linux 编译 |
| 桌面 Windows 进程采样仅限 Windows（`capture_tauri_process.py:128`） | Linux 与 macOS 上无法采集同口径数据 | 为其他平台提供采集实现，或在基准协议中注明平台范围 |

## 7. 验收与测试

### 7.1 现有测试

| 层 | 位置 | 数量（计数方法） | 运行入口 |
|---|---|---|---|
| Rust 宿主（lib） | `crates/star-desktop/src-tauri/src/lib.rs:324-410` | 10（`#[test]`） | `cargo test -p star-desktop --lib -j 4`（`.github/workflows/ci.yml:324-325`） |
| Rust 适配器 | `src-tauri/src/ipc_adapter.rs:137-236` | 13（`#[test]`） | 同上 |
| Rust DB 适配器 | `src-tauri/src/db_adapter.rs:196-267` | 7（`#[test]`） | 同上 |
| 前端单元（Vitest） | `crates/star-desktop/frontend/tests/*.test.ts(x)`，13 个文件 | 62（按 `it(`、`test(` 行计数；未运行） | `npm test`（`package.json:13`；`star-stable-desktop.yml:139-141`、`:262-264`） |

前端各文件用例数: BoardView 8、KanbanBoard 7、WorktreeVizPage 7、useLayoutEngine 7、useQueryEngine 6、constants 6、KanbanCard 5、ids 5、HomePage 3、useTauriWorkItems 3、useTauriBoardInfo 2、useTauriKeyboardLayout 2、WorktreePage 1。`setup.ts` 不含用例。

README 记录为 34 个 Rust 测试与 57 个 Vitest 测试（`crates/star-desktop/README.md:52`、`:106`），与上述计数不一致。

### 7.2 已验证的行为（静态核对）

- 命令注册与错误文本: `list_work_items` 返回固定错误（`lib.rs:328-332`）。
- 夹具数量与版本选择: `list_worktree_groups` 返回四条（`lib.rs:334-341`）；`app_version_for` 优先 release 版本（`lib.rs:367-376`）。
- 看板渲染: 六列、三泳道、WIP 提示（`KanbanBoard.test.tsx:49-99`）；受保护列（`:76`）。
- BoardView: 工具栏、元数据、三张卡片渲染（`BoardView.test.tsx:42-80`）；视图切换（`:82`）；`show` 过滤（`:98`）；Refresh（`:116`）；IPC 失败时进入错误分支（`:151`）。
- Task hook: 挂载时获取数据（`useTauriWorkItems.test.ts:23-28`）；非 Tauri 环境失败关闭（`:36-38`）。
- Worktree 图: 默认 120 个节点渲染为 DOM 元素（`WorktreeVizPage.test.tsx:44-55`）。
- 布局与查询 hook: 算法选择与 JavaScript 回退（`useLayoutEngine.test.ts:11-46`；`useQueryEngine.test.ts:11-43`）。

### 7.3 未验证的内容

- 本文档未运行任何测试、构建或桌面程序。
- Tauri 窗口与 WebView 运行时未被任何测试覆盖。
- 拖放测试的断言是 `board-meta` 的条目数（`BoardView.test.tsx:145-148`）。拖放不改变总数，因此该断言不能证明状态迁移成功。
- 测试 setup 中 `list_work_items` 默认返回空数组（`tests/setup.ts:28-29`）。BoardView 与 Task hook 的测试各自注入 IPC 模拟（`BoardView.test.tsx:37`；`useTauriWorkItems.test.ts:18-19`），因此绿色测试不代表运行时的 provider 行为。
- 没有针对 provider 或授权的测试（provider 不存在）。
- 没有性能、内存或 RSS 测量结果（FR-39-19）。
- 没有 CSP、updater、签名或 Sentry 的测试。
- 发布流水线的 hosted 运行、构建证明与消费端校验结果未在仓内记录（FR-39-25、FR-39-27）。
- 无障碍与键盘操作未被验证（FR-39-33）。
- W14 性能验收门仍未关闭（`docs/reviews/WBS-W14-DESKTOP-PERFORMANCE-AUDIT-20261025.md` §4-§5，来源声明）。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `crates/star-desktop/README.md`（种子） | 目录结构、IPC 清单、复用说明、"不做"清单 | README 记录 34 个 Rust 测试与 57 个 Vitest 测试（`:52`、`:106`），计数为 30 个与 62 个；`plugins.updater` 在 pin 中不存在（`:22`）；`star-desktop-build.yml` 已退役（`:107`、`:117`）；Windows 编译失败记录（`:86`、`:108`） | 结构与 IPC 清单以代码为准；测试数以计数为准；updater 标 ⬜；退役文件标 🗑；Windows 编译标 ❓ |
| `docs/architecture/2026-09-30-upgrade/star-desktop-p0p3-impl-summary.md`（种子） | P0 至 P3 阶段、IPC 累计、守门记录 | 称 P4 将接 `domain-board`，代码中未实现（`lib.rs:244-251` 为字面量） | 历史记录；功能状态以代码为准 |
| `docs/architecture/2026-09-30-upgrade/star-desktop-p5-frontend-impl-plan.md`（种子） | 五阶段落地状态 §3.0；集成挑战；未完成项 §7 | 设计目标为整体复用 580 行看板并支持列编辑；实现为 243 行适配版且无列编辑（`KanbanBoard.tsx:144`） | 采纳 §3.0 与 §7 的未完成项清单，逐项以代码复核；列编辑列为 FR-39-12 |
| `docs/architecture/2026-09-30-upgrade/star-desktop-p7-e2e-performance-guide.md`（种子） | 验收场景、截图清单、启动与内存估算 | 首部标注五服务方案退役（`:3`）；性能倍数与包体积为估算，无实测依据 | 五服务部分标 🗑；估算数字不采信；性能阈值由 UI0 §5 决定 |
| `docs/reviews/WBS-W14-DESKTOP-PERFORMANCE-AUDIT-20261025.md`（种子） | 证据矩阵；夹具与全量渲染现状；W14-A、W14-B、W14-C 切片；阈值待定 | 审计基线为较早提交 | 采纳现状判断，并逐项以 `637ed19d` 代码复核；阈值保持待定 |
| `docs/architecture/2026-09-29-upgrade/rust-app-end-research.md` | 四条路径对比；§3.1 推荐 Tauri 桌面加 WASM 双轨；P0 节奏 | §3.1 以 Tauri 为桌面主路径，与较新的 UI0 设计冲突；§7 状态为待拍板 | 采纳 UI0 设计：Rust 原生为产品目标，Tauri 为参考基线；§3.1 的路径选择不作为当前决策 |
| `docs/implementation-plans/UI0-RUST-DESKTOP-ADR-20261022.md`（v0.2） | §0 决策摘要；§3 IPC 与状态模型；§5 性能协议；§6 插件与 Hook；§7 未决策表 | 与 `AGENTS.md:40` 一致；与 P0 至 P10 文档中 "Tauri 为产品路径" 的叙述不一致 | 采纳为当前设计依据；渲染器未定，阈值待测 |
| `docs/briefs/UI0-RUST-DESKTOP-ADR-20261022.md` | ADR 的范围说明 | 仅为范围说明，不含决策 | 只用于确认范围，不作为事实来源 |
| `docs/reviews/WBS-W14-RUST-DESKTOP-UI-OPTIONS-20261026.md` | 框架候选研究（egui/eframe、Slint）；双轨建议 | 研究结论未形成选型；UI0 §0 不锁定 crate | 作为背景参考；不采纳为选型结论 |
| `docs/briefs/WBS-W14-DESKTOP-UI-OPTIONS-20261026.md` | 研究任务范围 | 仅为范围说明 | 只用于确认范围 |
| `docs/briefs/w14-desktop-performance-audit-20261025.md` | 审计任务范围 | 仅为范围说明 | 只用于确认范围 |
| `docs/architecture/2026-09-30-upgrade/star-desktop-p6-distribution-guide.md` | 三平台目标与构建脚本 | 包体积为估算；稳定流水线覆盖 deb、AppImage、MSI、universal DMG | 目标列表采纳；体积不采信 |
| `docs/architecture/2026-09-30-upgrade/star-desktop-p8-signing-updater-guide.md` | 签名、公证与 updater 设计 | pin 中无 updater 插件与签名步骤 | 设计意图，相关需求标 ⬜ |
| `docs/architecture/2026-09-30-upgrade/tauri-p9-ci-secrets-setup-guide.md` | secret 名称清单与密钥生成步骤 | 稳定流水线不引用这些 secret（pin 中 `star-stable-desktop.yml` 无 `secrets.` 引用）；`generate-tauri-keys.sh` 存在 | 密钥脚本标 🟡；secret 接线标 ⬜ |
| `docs/architecture/2026-09-30-upgrade/tauri-p10-sentry-release-guide.md` | Sentry 集成设计与 release 步骤 | pin 中无 sentry 依赖或初始化 | FR-39-29 标 ⬜ |
| `docs/architecture/2026-09-30-upgrade/star-desktop-p0p10-final-impl-summary.md` | 24 个 PR 时间线 | 称 "ALL DONE"，但 updater、Sentry、E2E、签名均不在代码中 | 时间线采纳；完成标签不采信 |
| `docs/architecture/2026-10-01-upgrade/tauri-poc-index.md` | 文档索引与阅读路径 | 无新事实 | 仅作索引；本文档不引用其结论 |
| `docs/reports/PHASE-UI0-TAURI-PROCESS-SAMPLER-20261023.md` | 进程树采样器的范围；"决策仍 OPEN" 声明 | 与 `capture_tauri_process.py:128` 一致 | 采纳为 🟡 测量工具事实（FR-39-19） |
| `docs/briefs/UI0-TAURI-PROCESS-SAMPLER-20261023.md` | 采样器任务范围 | 仅为范围说明 | 只用于确认范围 |
| `docs/reports/PHASE-STAR-STABLE-W0-DESKTOP-VERSION-20261101.md` | tag 解析与版本绑定；制品身份 | 报告称编译受 Rust 1.99.0 阻断；流水线 `RUSTUP_TOOLCHAIN` 为 `1.99.1`（`star-stable-desktop.yml:81`） | 版本绑定采纳（与 `lib.rs:201`、`:147-160` 一致）；工具链以流水线文件为准 |
| `docs/briefs/STAR-STABLE-W0-DESKTOP-VERSION-20261101.md` | 范围说明 | 仅为范围说明 | 只用于确认范围 |
| `docs/reports/PHASE-STAR-STABLE-W2-DESKTOP-ATTEST-20261031.md` | SPDX 拆分、构建证明、门控设计 | 与流水线一致（`:191-209`、`:509-709`） | 采纳；hosted 结果标 ❓ |
| `docs/reports/PHASE-STAR-STABLE-W3-DESKTOP-CONSUMER-VERIFY-20261103.md` | 消费端校验 job 设计 | 报告明确 hosted 未运行，W3 为 OPEN/BLOCKED | 采纳为定义；状态标 ❓ |
| `docs/reviews/STAR-STABLE-W3-DESKTOP-CONSUMER-VERIFY-20261103.md` | 审查结论：部分接受，W3 仍 OPEN/BLOCKED | 与上一条一致 | 作为 FR-39-27 状态为 ❓ 的依据 |
| `docs/reports/PHASE-STAR-STABLE-W5-DESKTOP-LOCK-20261101.md` | 三条 Tauri build 命令加 `-- --locked` | 与流水线一致（`:160`、`:165`、`:282`、`:287`、`:412`、`:417`） | 采纳为 ✅ |
| `docs/reports/PHASE-STABLE-HARDENING-DESKTOP-PACKAGING-20261031.md` | Vitest 前置；Node 24.22.2；制品缺失即失败；unsigned | 报告写 Rust 1.99.0，流水线写 1.99.1（`:81`） | 采纳 Node 版本与 unsigned；工具链以流水线文件为准 |
| `docs/briefs/STABLE-DESKTOP-CI-HARDENING-20261031.md` | 列出 CSP、签名、公证等待定门 | 与 `tauri.conf.json:25-27` 一致 | 作为 FR-39-22 与 FR-39-24 状态为 ⬜ 的依据 |
| `AGENTS.md`（pin，第 22 行与第 40 行） | 导航层级 Project → Lane → Worktree → Branch；Rust 桌面分页、虚拟化与有界缓存约束 | 与 UI0 文档使用的 "Engineering Run" 术语不同 | 术语采用 Lane；约束转为 FR-39-15、FR-39-16、FR-39-17、FR-39-31 |
| `.github/workflows/star-stable-desktop.yml` | 三平台构建、SBOM、构建证明、消费端校验 | — | 代码事实；定义存在，结果为 ❓ |
| `.github/workflows/ci.yml`（`desktop-rust` job，`:288-325`；`:60`） | 桌面 check 与 test；变化检测 | — | 代码事实 |
| `scripts/build-desktop.sh` | 构建入口、Node 24 检查、目标选择 | 仅 bash | 采纳 |
| `scripts/generate-tauri-keys.sh` | 密钥对生成 | 提示编辑 `plugins.updater.pubkey`（`:66`），pin 中不存在该字段 | 脚本存在性采纳；配置接线标 ⬜ |
| `scripts/ui0_bench/capture_tauri_process.py` | Windows 进程树采集（`:128` CIM 查询） | 仅采集，无基准结果 | 🟡（FR-39-19） |
| `.github/dependabot.yml`（`:85-87`） | 桌面 npm 依赖监控 | — | 仅作证据 |
| `crates/star-desktop/.gitignore`（`:18-24`） | 密钥文件忽略规则 | — | 采纳（§4.5） |
| `scripts/verify-star-services.sh` | 存在 | 内容未读取；P5 计划 §7 将其描述为三服务健康检查 | 仅确认存在，不作为事实 |
| `docs/features/F01-nav-project-lane.md`、`F03-worktree-domain.md`、`F04-task-board.md`、`F06-unified-canvas.md` | 仅核对存在与标题 | 本文档不重复其需求 | 交叉引用，不采信内容 |
| `frontend/src/app/remote/desktop/[id]/page.tsx` | 页头：移动端远程桌面（noVNC）页 | 与 Tauri 无关，`frontend/src` 中无 tauri 引用 | 排除，不在范围内 |
| `crates/star-desktop/src-tauri/**`、`crates/star-desktop/frontend/**`（源码与测试） | 全部实现事实 | — | 代码为权威来源 |
