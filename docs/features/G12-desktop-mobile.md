# G12 桌面、移动与远程

> 状态摘要: 远程桌面、远程终端与远程文件的前端入口只有模拟实现，中继 `/v1/remote/*` 与 local-runtime 侧能力未实现；终端栈的附着路由未挂载，REST pane 的前后端契约不一致。Tauri 桌面宿主为参考壳，任务数据因 provider 未接入而 fail closed，夹具数据、CSP、签名与自动更新未实现；移动 PWA 外壳、安装引导与离线页已落地，离线只覆盖访问过的页面 HTML，服务端 Web Push 未实现。

> 代码基线: 68ac4b8f; 核对方法: git reads at the baseline (paths and grep); 核对日期 2026-12-01.

## 1. 目标与边界

### 1.1 目标

本组统一三类客户端形态与其远程访问能力。

1. 远程访问：在手机或浏览器中经 Star 访问已注册 local-runtime 的远程桌面（RFB）、交互式 shell 与文件目录。终端栈以 pane、分屏树与有界 scrollback 渲染终端输出，并以 ticket 授权附着 WebSocket。远程操作受白名单命令与文件根范围约束，服务端不拥有无界远程 Shell（`docs/basic-design.md:2107`；`docs/requirements.md:1351`）。
2. 桌面端：Tauri 2 宿主加 React WebView 前端承载本机窗口。产品目标为 Rust 原生桌面 UI，渲染器尚未选定；业务事实由 owner 持久化，桌面端只做投影（`AGENTS.md:22`；`docs/implementation-plans/UI0-RUST-DESKTOP-ADR-20261022.md`）。
3. 移动与 PWA：窄屏视口外壳、可安装的 Web 应用、离线回退与浏览器推送的本地客户端形态。

### 1.2 范围

范围内:

- 远程三件套前端：`frontend/src/app/remote/`（首页与 `desktop/[id]`、`terminal/[id]`、`files/[id]` 子路由）、`frontend/src/components/remote/`、`frontend/src/lib/remote/wsClient.ts`。
- 终端栈：`crates/terminal-stack/`、`frontend/src/components/terminal/`、`frontend/src/hooks/useTerminalStackWs.ts`、`frontend/src/lib/terminal/`、`crates/star-api-rest/src/routes/terminal.rs`，以及演示页 `frontend/src/app/terminal-stack-demo/page.tsx`。
- 桌面宿主 `crates/star-desktop/src-tauri/`，桌面前端 `crates/star-desktop/frontend/`，桌面 CI 与发布流水线（`.github/workflows/ci.yml`、`.github/workflows/star-stable-desktop.yml`），桌面脚本 `scripts/build-desktop.sh`、`scripts/generate-tauri-keys.sh`、`scripts/ui0_bench/capture_tauri_process.py`。
- 移动外壳：`frontend/src/app/layout.tsx` 注入的 `MobileHeader`、`MobileBottomNav` 与 PWA 浮层。
- PWA：`frontend/public/manifest.json`、`frontend/public/sw.js`、`frontend/src/lib/pwaRegister.ts`、`frontend/src/components/PwaBoot.tsx`、`frontend/src/components/PwaInstallPrompt.tsx`、`frontend/src/components/PwaUpdateToast.tsx`、离线页 `frontend/src/app/offline/page.tsx`。
- 浏览器推送客户端 `frontend/src/lib/pushClient.ts` 与推送设置卡 `frontend/src/components/remote/PushSettings.tsx`（挂载于 `/remote`）。

范围外:

- Task Card CLI 会话的启动、attachment ticket 签发、列表与重连。本组只规定终端栈侧的附着授权与渲染（签发端见 FR-12-18）。
- 任务看板的业务与写回 owner；推送投递与服务端订阅（归通知功能，本组保留客户端与 `/remote` 推送设置卡）；底栏抽屉内的项目目录内容（归项目导航）。
- `/api/v1/workspace-files` 只读本地文件夹桥接。它挂载于 `crates/star-api-rest/src/lib.rs:242-244`，协议与远程文件不同，不计作远程文件实现。
- 画布在移动 Web 的触屏可用性（归画布功能）。
- 开发与 mock 用的 MSW worker（`frontend/public/mockServiceWorker.js`），与 PWA 的 `frontend/public/sw.js` 无关。

## 2. 用户与场景

| 角色 | 主要场景 |
|---|---|
| 设备持有者 | 在手机上查看与操作自己绑定的开发机（远程桌面、终端、文件）。绑定字段见 `frontend/src/types/ids.ts:628` |
| Worktree 参与者 | 在 Worktree 的 CLI 面板内附着任务卡会话，查看输出并输入命令，断线后重新授权恢复 |
| 桌面操作者 | 打开本机窗口，在 `/worktree` 查看看板，在 `/viz` 查看 Worktree 关系图 |
| 手机浏览器用户 | 窄屏浏览页面，用底栏打开项目目录 |
| 安装用户 | 添加到主屏，从快捷方式进入 Worktree、Agent、Feedback、通知或项目 |
| 网络不稳定用户 | 断网时打开已访问页面，或看到离线页 |
| 通知订阅用户 | 在 `/remote` 启用、测试或关闭浏览器推送 |
| 发布审批人 | 以 `v*` tag 手动触发稳定发布，选择 `APPROVED` 与环境门控 |

## 3. 需求

优先级取各需求的既定标注；未标注的需求记为 —。

### 3.1 远程访问

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-12-01 | 远程桌面经中继以 RFB 连接指定 runtime 的桌面 | P0 | 🟡 | 模拟层 `frontend/src/components/remote/NoVncViewer.tsx:53-56`；RFB 真实分支 `frontend/src/components/remote/NoVncViewer.tsx:71-73`，事件 `:75-83`。中继缺失见 FR-12-05 |
| FR-12-02 | 远程 shell 交互会话：stdin、resize、输出字节流 | P0 | 🟡 | `frontend/src/components/remote/XtermViewer.tsx:128-150`；消息形状与 `crates/terminal-stack/src/ws/protocol.rs:39-54` 一致。中继缺失见 FR-12-05 |
| FR-12-03 | 远程文件：列目录、读文件、写文件 | P0 | 🟡 | 列目录请求 `frontend/src/components/remote/FileBrowser.tsx:121-123`，待响应存入 `pendingReqs`（`frontend/src/components/remote/FileBrowser.tsx:91`、`:121`），但全文件无消息接收方，响应永不返回。读文件仅模拟（`frontend/src/components/remote/FileBrowser.tsx:169-175`，真实路径注释 `:180`）；写文件与上传禁用（`frontend/src/components/remote/FileBrowser.tsx:291-292`） |
| FR-12-04 | `/remote` 首页列出 runtime 并提供三件套入口 | P0 | 🟡 | 渲染 `frontend/src/app/remote/page.tsx:42-97`；数据源 `frontend/src/lib/store.ts:420` 初始为空数组，`store.ts:397-398` 声明不以 seed 兜底；`localRuntimes` 无写入路径 |
| FR-12-05 | 中继按 kind 提供 `/v1/remote/{kind}/{runtimeId}` WebSocket，kind 取 desktop、terminal、files 之一 | P0 | ⬜ | 客户端契约 `frontend/src/lib/remote/wsClient.ts:32-35`；服务端无路由，仅注释 `crates/terminal-stack/src/ws/handler.rs:177`；`frontend/next.config.js:53-54` 只代理 `/api/v1/:path*` |
| FR-12-06 | 中继经生产链路完成认证、限流与审计 | P0 | ⬜ | 生产组合 `crates/star-api-rest/src/lib.rs:230-251` 对 supplemental 路由不附加认证层；`crates/star-api-rest/src/middleware/auth.rs:23-31`、`audit.rs:20-28`、`crates/star-api-rest/src/middleware/rate_limit.rs:21-29` 为透传桩 |
| FR-12-07 | 真实与模拟模式由显式配置切换，缺省为模拟 | P1 | ✅ | `frontend/src/lib/remote/wsClient.ts:59-68`（`NEXT_PUBLIC_REMOTE_LIVE === "1"` 为真实模式，`:66` 缺省模拟） |
| FR-12-08 | 移动端触屏：缩放、单指拖动、软键盘 | P1 | 🟡 | 软键盘 `frontend/src/components/remote/XtermViewer.tsx:204-206`，定义 `:220`；缩放与拖动仅作用于模拟层 `frontend/src/components/remote/NoVncViewer.tsx:41`、`:140-147`、`:199`；修饰键按钮无处理 `frontend/src/components/remote/NoVncViewer.tsx:263-279` |
| FR-12-09 | 远程 shell 与文件操作限于白名单命令与文件根范围内 | P0 | ⬜ | 无执行器与范围校验；文件树为静态模拟 `frontend/src/components/remote/FileBrowser.tsx:41`；需求来源 `docs/basic-design.md:2107` |
| FR-12-10 | 远程会话的建立、操作与断开写入审计 | P1 | ⬜ | 审计层为透传 `crates/star-api-rest/src/middleware/audit.rs:20-28`；`crates/star-api-rest/src/routes/terminal.rs` 中无审计调用 |
| FR-12-11 | 离线 runtime 不发起远程连接 | P1 | 🟡 | 仅桌面入口有守卫 `frontend/src/app/remote/page.tsx:69-71`；终端与文件入口无守卫（`page.tsx:79`、`:87`），对应子页面只查找 runtime（`frontend/src/app/remote/terminal/[id]/page.tsx:20-31`、`frontend/src/app/remote/files/[id]/page.tsx:20-31`） |
| FR-12-12 | local-runtime 侧提供 VNC、shell exec 与 SFTP 能力 | P0 | ⬜ | `crates/` 目录检索 `vnc`、`sftp`、`rfb` 无实现；前端仅有模拟层（`frontend/src/components/remote/NoVncViewer.tsx`）；`crates/domain-local-runtime/src/task_pty.rs:24` 为 Task CLI 的 PTY，不属于远程能力 |
| FR-12-84 | 远程文件的文件上传、下载与文本预览 | P2 | ⬜ | 上传按钮禁用（`frontend/src/components/remote/FileBrowser.tsx:291-292`）；下载按钮无处理器（`:298`）；预览仅模拟（`:169-175`） |

### 3.2 终端栈

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-12-13 | 终端附着：首帧单次 ticket 授权通过后才注册 pane 并回放（TCI-010） | P0 | 🟡 | 授权与注册 `crates/terminal-stack/src/ws/authorized.rs:103-136`（注册在 `:129-130`）；首帧校验 `:156`；路由 `:89-90` 无调用方；`WsAttachmentAuthorizer` 仅有 trait（`:60`），无具体实现。TCI-010 编号见 `docs/requirements.md:1532` |
| FR-12-14 | 终端 REST pane：创建、写入一行、拉取全量或增量 scrollback | P1 | 🟡 | 路由 `crates/star-api-rest/src/routes/terminal.rs:131-134`，经 `crates/star-api-rest/src/lib.rs:176` 并入 `build_production_app`（`lib.rs:240`），生产入口 `crates/star-api-rest/src/main.rs:157`。后端测试 `crates/star-api-rest/tests/terminal_endpoints.rs:79-152`。前端契约不一致：`frontend/src/hooks/useTerminalStackWs.ts:310` 不发送请求体，后端 `CreatePaneRequest` 要求 `worktree_id` 与 `title`（`routes/terminal.rs:187-191`）；`frontend/src/hooks/useTerminalStackWs.ts:173-183` 只读顶层 `id`/`pane_id`/`paneId`，而后端响应包在 `data` 下（`crates/star-api-rest/src/response.rs:48-53`）；`frontend/src/hooks/useTerminalStackWs.ts:343` 发送 `text`，后端字段为 `line`（`routes/terminal.rs:196-198`） |
| FR-12-15 | 终端输出跨重启持久化 | P1 | 🟡 | SQLite WAL 实现 `crates/terminal-stack/src/persistence.rs:98-99`（`open`）；REST 路径使用内存实例 `crates/star-api-rest/src/routes/terminal.rs:225` |
| FR-12-16 | 分屏树结构同步与渲染 | P2 | 🟡 | 分屏树构造 `crates/terminal-stack/src/split_pane.rs:130`；`SplitUpdate` 广播 `crates/terminal-stack/src/ws/hub.rs:206-210`；Task CLI 面板禁用分屏 `frontend/src/app/worktree/[id]/group/page.tsx:2994`（`allowSplit={false}`） |
| FR-12-17 | 客户端按连接获取附着票据，并以首帧发送 authorize | P0 | ✅ | `frontend/src/lib/terminal/wsClient.ts:106-107`、`:117`（取票据）、`:145`（发送 authorize）、`:148`（置为已授权） |
| FR-12-18 | 附着票据签发（依赖：群组域 REST 返回 `attachment_ticket`） | P0 | ✅ | `crates/star-api-rest/src/group_api/cli_sessions.rs:944-945`、`:1997-1999` |
| FR-12-19 | 终端演示页 `/terminal-stack-demo` 提供模拟模式 | P2 | ✅ | `frontend/src/app/terminal-stack-demo/page.tsx:11`（无 sessionId 进入模拟模式）、`:63`、`:67` |

### 3.3 桌面端（Tauri 宿主与 WebView 前端）

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-12-20 | 桌面宿主以 Tauri 2 单主窗口运行并加载前端 | P0 | ✅ | `crates/star-desktop/src-tauri/tauri.conf.json:9-16`（devUrl、窗口标题）；`crates/star-desktop/src-tauri/src/lib.rs:305-316`（Builder 与 run）；`crates/star-desktop/src-tauri/capabilities/default.json:5`（窗口 `main`） |
| FR-12-21 | 前端提供 `/`、`/worktree`、`/viz` 路由与顶部导航 | P1 | ✅ | `crates/star-desktop/frontend/src/main.tsx:18-25`；`crates/star-desktop/frontend/src/App.tsx:16-18` |
| FR-12-22 | 宿主 Rust 代码禁止 unsafe | P0 | ✅ | `crates/star-desktop/src-tauri/src/lib.rs:91`（`#![forbid(unsafe_code)]`） |
| FR-12-23 | Task 数据在 provider 缺失时 fail closed，不返回演示任务 | P0 | ✅ | `crates/star-desktop/src-tauri/src/lib.rs:116-117`；`crates/star-desktop/frontend/src/hooks/useTauriWorkItems.ts:31-33`（错误分支，不回退到本地数据） |
| FR-12-24 | Run-scoped Task provider 接入与鉴权 | P0 | ⬜ | `crates/star-desktop/src-tauri/src/lib.rs:116-117` 为固定错误文本；`crates/star-desktop/src-tauri/Cargo.toml:26-34` 依赖中无 provider |
| FR-12-25 | 未接入与未授权以类型化状态呈现，而非原始错误字符串 | P1 | 🟡 | `crates/star-desktop/src-tauri/src/lib.rs:116` 返回 `Result<_, String>`；`crates/star-desktop/frontend/src/components/BoardView.tsx:105` 显示原始 `error.message` |
| FR-12-26 | Worktree 与 Canvas 投影来自 owner 数据，而非夹具 | P1 | 🟡 | `crates/star-desktop/src-tauri/src/lib.rs:166`、`:183` 调用 `MockDb::new`；`crates/star-desktop/src-tauri/src/db_adapter.rs:130-131` 为 `MockDb` 实现 |
| FR-12-27 | IPC 类型契约在 Rust 与 TypeScript 之间一致 | P0 | 🟡 | `crates/star-desktop/src-tauri/src/lib.rs:103-112`（4 个字段）与 `crates/star-desktop/frontend/src/types/ids.ts:54-65`（10 个字段）不一致 |
| FR-12-28 | 版本号以发布 tag 为唯一来源，运行时与安装包一致 | P1 | ✅ | `crates/star-desktop/src-tauri/src/lib.rs:199-205`（`option_env!("STAR_RELEASE_VERSION")` 在 `:201`）；`.github/workflows/star-stable-desktop.yml:147-160` |
| FR-12-29 | 看板按 W/T/M 泳道与 6 个状态列呈现 | P1 | ✅ | `crates/star-desktop/frontend/src/components/KanbanBoard.tsx:143-144`；`crates/star-desktop/frontend/src/types/ids.ts:97-104` |
| FR-12-30 | 列超过 WIP 上限时给出提示 | P1 | ✅ | `crates/star-desktop/frontend/src/types/ids.ts:99-100`（`in_progress` 上限 5，`review` 上限 3）；`crates/star-desktop/frontend/src/components/KanbanBoard.tsx:146-147`、`:185-191` |
| FR-12-31 | 看板列可增删改名 | P2 | ⬜ | `crates/star-desktop/frontend/src/components/KanbanBoard.tsx:144` 使用固定 `DEFAULT_KANBAN_COLUMNS`；无编辑入口 |
| FR-12-32 | 拖放迁移写回 owner 并返回回执，失败可见 | P0 | 🟡 | `crates/star-desktop/frontend/src/components/BoardView.tsx:74-84` 只更新本地覆盖；`:87-89` 刷新清空覆盖；前端全部 IPC 调用中只有 `crates/star-desktop/frontend/src/hooks/useTauriWorkItems.ts:31` 读取，无写入型调用 |
| FR-12-33 | 过滤关键词按界面声明生效 | P2 | 🟡 | `crates/star-desktop/frontend/src/components/BoardView.tsx:61-66`，仅 `show` 关键词生效 |
| FR-12-34 | 列表分页：游标、最大记录数与字节上限 | P0 | ⬜ | `crates/star-desktop/src-tauri/src/lib.rs:165`、`:182` 返回完整 `Vec`；`KanbanBoard.tsx:143-144` 全量映射 |
| FR-12-35 | 视口虚拟化：看板与 Worktree 图只渲染可见元素 | P0 | ⬜ | `KanbanBoard.tsx:143-144` 全量渲染；`crates/star-desktop/frontend/tests/WorktreeVizPage.test.tsx:44-55` 断言 120 个节点全部存在于 DOM |
| FR-12-36 | 有界缓存与内存水位上报 | P0 | ⬜ | 无缓存模块；`crates/star-desktop/frontend/src/pages/WorktreeVizPage.tsx:86` 仅 `useMemo` 派生数据 |
| FR-12-37 | 有界队列、背压、取消与 drain | P0 | ⬜ | `crates/star-desktop/src-tauri/src/lib.rs:116`、`:165`、`:182` 为同步命令函数，无队列、取消句柄或 drain 接口 |
| FR-12-38 | 桌面性能基准：RSS、CPU、p95，三轨对照，阈值由目标设备实测确定 | P1 | 🟡 | 采样脚本 `scripts/ui0_bench/capture_tauri_process.py:128`（Windows `Win32_Process` 采集）；仓内无基准结果，阈值未定 |
| FR-12-39 | WASM 布局与查询加速，失败回退 JavaScript | P2 | 🟡 | 回退版本号 `crates/star-desktop/frontend/src/hooks/useLayoutEngine.ts:87`、`:90-92`；仓内无 WASM 产物目录（`crates/star-desktop/frontend/public/wasm` 不存在） |
| FR-12-40 | Tauri capability 仅授予必要权限 | P0 | ✅ | `crates/star-desktop/src-tauri/capabilities/default.json:5-7`（窗口 `main`，仅 `core:default`） |
| FR-12-41 | 启用 Content-Security-Policy | P0 | ⬜ | `crates/star-desktop/src-tauri/tauri.conf.json:26`（`"csp": null`） |
| FR-12-42 | 自动更新（签名更新包） | P2 | ⬜ | `crates/star-desktop/src-tauri/tauri.conf.json:32`（`createUpdaterArtifacts` 为 false），配置中无 `plugins` 段，Cargo 依赖无 updater 插件 |
| FR-12-43 | 安装包代码签名与公证 | P1 | ⬜ | `.github/workflows/star-stable-desktop.yml:214`（制品名以 `-unsigned` 结尾） |
| FR-12-44 | 稳定版三平台构建：deb、AppImage、MSI、universal DMG | P0 | ✅ | `.github/workflows/star-stable-desktop.yml:85`（linux）、`:160`、`:165`（deb、appimage）；`:224`（windows）、`:282`、`:287`（msi）；`:351`（macos）、`:412`、`:417`（dmg）。hosted 运行结果 ❓ |
| FR-12-45 | 为每个平台生成并校验 SPDX 2.3 SBOM（Rust 与前端各一份） | P1 | ✅ | `.github/workflows/star-stable-desktop.yml:193`、`:198`、`:204-209`；`scripts/ci/validate_sbom.js` |
| FR-12-46 | 构建证明与安装包消费端校验，受审批与环境门控 | P1 | ✅ | `.github/workflows/star-stable-desktop.yml:64-71`（`release_confirmation`，`APPROVED`）、`:514-515`（`star-stable-release` 环境）、`:709`（消费端 job）。hosted 结果 ❓ |
| FR-12-47 | 桌面 Rust 与前端测试进入 CI | P0 | ✅ | `.github/workflows/ci.yml:288-292`（`desktop-rust`，`if` 于 `:291`，`ubuntu-24.04` 于 `:292`）、`:322-325`（`cargo test -p star-desktop --lib`）；`.github/workflows/star-stable-desktop.yml:141`、`:264`（`npm test`） |
| FR-12-48 | 崩溃报告（Sentry） | P2 | ⬜ | `crates/star-desktop` 内无 Sentry 依赖与初始化；检索仅命中 `crates/star-desktop/README.md:7` 的历史记录 |
| FR-12-49 | 桌面端到端验证：Tauri 窗口与前端联调 | P1 | ⬜ | `crates/star-desktop` 下无 E2E 目录或脚本（文件清单检索） |
| FR-12-50 | 导航遵循 Project → Lane → Worktree → Branch 层级 | P1 | ⬜ | 导航仅三个链接 `crates/star-desktop/frontend/src/App.tsx:16-18`；层级硬约束见 `AGENTS.md:22` |
| FR-12-51 | 底栏显示 WORKTREE/GLOBAL 聊天范围 | P2 | ⬜ | `crates/star-desktop/frontend/src/App.tsx:24-27` 仅静态文本 `Scope: Global`，无聊天组件 |
| FR-12-52 | 键盘、读屏与输入法验收 | P2 | ⬜ | `crates/star-desktop/frontend/src/components/KanbanCard.tsx:82`（`role="article"`）与 `:142`（仅架构按钮有 `aria-label`）；无可访问性验证 |
| FR-12-53 | 插件与 Hook 运行时，安全 Hook 由 Rust 原生评估 | P2 | ⬜ | `crates/star-desktop/src-tauri/src` 仅含 `crates/star-desktop/src-tauri/src/db_adapter.rs`、`crates/star-desktop/src-tauri/src/ipc_adapter.rs`、`lib.rs`、`main.rs` |
| FR-12-54 | 卡片点击进入详情时有对应路由 | P2 | ⬜ | `crates/star-desktop/frontend/src/components/KanbanCard.tsx:69-70` 导航到 `/work-item/{id}`；`crates/star-desktop/frontend/src/main.tsx:18-25` 无该路由 |
| FR-12-55 | Windows 本机可编译 `star-desktop` | P1 | ❓ | `crates/star-desktop/README.md:86` 记录 STATUS_STACK_BUFFER_OVERRUN；CI 运行器为 Linux（`.github/workflows/ci.yml:292`）；Windows 本机结果未记录，需在 Windows 工具链上执行 `cargo check -p star-desktop` 确认 |
| FR-12-56 | 旧 Linux 桌面构建流水线退役 | — | 🗑 | 旧 Linux 桌面构建工作流已删除，提交 `32fa4a8c`（"retire star-desktop-build"）；`crates/star-desktop/README.md:107` 仍记录该工作流名 |
| FR-12-57 | 五服务验证脚本退役，由三服务脚本替代 | — | 🗑 | 五服务验证脚本已删除，提交 `169f236f` |

### 3.4 移动与 PWA

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-12-58 | 小于 768px 显示顶栏 MobileHeader；大于等于 768px 不显示 | — | ✅ | `frontend/src/components/MobileHeader.tsx:48`（`md:hidden`）；`frontend/src/app/layout.tsx:95` |
| FR-12-59 | 小于 768px 隐藏桌面侧栏；大于等于 768px 显示 | — | ✅ | `frontend/src/components/Sidebar.tsx:68`（`hidden … md:flex`）；`frontend/src/app/globals.css:63-66` |
| FR-12-60 | 窄屏底栏提供项目目录入口；Esc 与路由切换收起抽屉 | — | ✅ | `frontend/src/components/MobileBottomNav.tsx:87-91`（触发按钮）、`:53-55`（路由切换收起）、`:70-72`（Esc） |
| FR-12-61 | 底栏 5 域快捷入口与"更多"抽屉 | — | 🗑 | 提交 `4dcf567d` 为基线祖先；`frontend/src/components/__tests__/MobileBottomNav.test.tsx:90-97` 断言旧入口不存在 |
| FR-12-62 | PWA 清单包含 name、short_name、start_url、standalone、主题色与图标 | — | ✅ | `frontend/public/manifest.json:2-10`、`:14-35`；`frontend/src/app/layout.tsx:49` |
| FR-12-63 | 清单快捷方式直达 Worktree、Agent、Feedback、通知、项目 | — | 🟡 | `frontend/public/manifest.json:42`、`:51`、`:60`、`:69`、`:78`；`/feedback` 与 `/notification` 经重定向（`frontend/src/lib/redirects.ts:105`、`:113`） |
| FR-12-64 | production 注册 `/sw.js`（scope `/`），非 production 不注册 | — | ✅ | `frontend/src/lib/pwaRegister.ts:18`、`:23`；挂载 `frontend/src/app/layout.tsx:105` |
| FR-12-65 | Service Worker 安装时预缓存壳资源，激活时清理旧版本缓存 | — | ✅ | `frontend/public/sw.js:35`（`addAll`）、`:47-51`（删除不以 `SW_VERSION` 开头的缓存）、`:53`（`clients.claim`） |
| FR-12-66 | 导航请求网络优先；失败时回退到已缓存的 HTML，再回退到 `/offline` | — | ✅ | `frontend/public/sw.js:97-111` |
| FR-12-67 | 离线读关键页面，stale-while-revalidate 缓存 | — | 🟡 | `frontend/public/sw.js:19-26` 声明 `CORE_ROUTES`，全文件仅此一处出现；离线只命中访问过的 HTML（`frontend/public/sw.js:100-102`） |
| FR-12-68 | 静态资源（`/_next/static`、图标、字体）缓存优先 | — | ✅ | `frontend/public/sw.js:84-94`；`:115-126` |
| FR-12-69 | 业务 API 与 `/v1` 请求不经 SW 缓存 | — | ✅ | `frontend/public/sw.js:71-73` |
| FR-12-70 | 离线页提示离线，并提供重新加载与返回首页 | — | ✅ | `frontend/src/app/offline/page.tsx:17-22`、`:26-30`（重新加载）、`:36-41`（返回首页） |
| FR-12-71 | 新 SW 就绪时提示新版本，可立即刷新或稍后 | — | 🟡 | `frontend/src/lib/pwaRegister.ts:27-35`；`frontend/src/components/PwaUpdateToast.tsx:35-41`；`frontend/public/sw.js:38`（install 期调用 `skipWaiting`）。激活顺序见 §6 |
| FR-12-72 | Chrome/Edge 原生安装提示；安装或"暂不"后 24 小时内不再提示 | — | ✅ | `frontend/src/components/PwaInstallPrompt.tsx:52-57`（`beforeinstallprompt`）、`:40-44`（24 小时）、`:117-141`（安装与暂不） |
| FR-12-73 | iOS Safari 手动三步添加到主屏引导 | — | ✅ | `frontend/src/components/PwaInstallPrompt.tsx:49-50`（iOS 检测）、`:59-66`（3 秒后显示）、`:171-174`（三步提示文案） |
| FR-12-74 | 服务端 Web Push：VAPID 公钥、订阅与注销端点、推送发送 | — | ⬜ | 客户端注释指向未实现的 `/v1/push/subscribe` 端点 `frontend/src/lib/pushClient.ts:63-65`；全仓检索服务端 `v1/push`、`VAPID` 实现为空 |
| FR-12-75 | 浏览器推送订阅：请求通知权限，并在本地记录订阅 | — | 🟡 | `frontend/src/lib/pushClient.ts:45`（denied 直接返回）、`:47-49`（请求权限）、`:53-65`（订阅）、`:72`（本地启用标记）；无服务端登记 |
| FR-12-76 | 测试推送与关闭推送 | — | 🟡 | `frontend/src/components/remote/PushSettings.tsx:38-43`（关闭）、`:45-52`（测试）；`frontend/src/lib/pushClient.ts:77-94`、`:109`（等待 `serviceWorker.ready`，无超时） |
| FR-12-77 | SW 接收 push 事件并显示通知；点击通知聚焦已打开窗口或打开目标 URL | — | ✅ | `frontend/public/sw.js:152-177`（push）、`:180-195`（`notificationclick`，`openWindow` 在 `:192`） |
| FR-12-78 | 顶栏通知角标显示真实未读数 | — | 🟡 | `frontend/src/components/MobileHeader.tsx:41`（`useState(3)`）、`:89-91` 渲染；铃铛指向 `/notification`（`:82`） |
| FR-12-79 | 顶栏搜索与菜单按钮打开应用矩阵 | — | ✅ | `frontend/src/components/MobileHeader.tsx:40`、`:74`、`:96`（`openMatrix`）；`frontend/src/lib/nav/navStore.ts:217-218`；`frontend/src/app/layout.tsx:103`（根布局挂载 `AppMatrixDrawer`） |
| FR-12-80 | 视口与安全区适配：100dvh、safe-area 内边距、可缩放至 5 倍 | — | ✅ | `frontend/src/app/layout.tsx:59-64`（`maximumScale: 5`）、`:87`（`100dvh`）、`:89`（safe-area 内边距）；`frontend/src/components/MobileBottomNav.tsx:82` |
| FR-12-81 | 移动端与 PWA 文案支持 en、zh-CN、ja | — | 🟡 | 底栏与顶栏走 i18n（`frontend/src/components/MobileHeader.tsx:76`）；硬编码中文：`frontend/src/app/offline/page.tsx:18`、`:21`，`frontend/src/components/remote/PushSettings.tsx:56-58`，`frontend/src/components/PwaInstallPrompt.tsx:174` |
| FR-12-82 | iOS 真机上的后台挂起与通知权限行为 | — | ❓ | 报告记为未运行：`docs/reports/PHASE-MOBILE-PWA-V0.4-REPORT.md:106`；确认方式：iOS 真机依次执行安装、切后台、通知权限三项 |
| FR-12-83 | 原生移动 App（Flutter MVP，Android 为主） | — | ⬜ | 设计文档见 §8 来源表（mobile-flutter-mvp 目录 01 号文件）；代码中无 `pubspec.yaml` 与 `.dart` 文件 |

## 4. 设计

### 4.1 概念模型

- Runtime：已注册的 local-runtime 设备，是远程访问的唯一目标。前端类型见 `frontend/src/types/ids.ts:620-630`。
- RemoteKind：远程通道类型，取值 desktop、terminal、files（`frontend/src/lib/remote/wsClient.ts:10`）。
- 中继（设计意图）：浏览器经 `/v1/remote/{kind}/{runtimeId}` 连接 local-runtime 进程（VNC server、shell exec、SFTP subsystem）（`frontend/src/lib/remote/wsClient.ts:3-5`）。基线中只有客户端与注释（FR-12-05、FR-12-12）。
- 终端栈：Pane（一个 PTY 输出窗口）、SplitTree（分屏树）与 ScrollbackLine（有序输出行）。
- 两条终端附着路径协议不同：远程终端直连 `/v1/remote/terminal/{runtimeId}`，打开后不发送首帧（`frontend/src/components/remote/XtermViewer.tsx:128-131`）；终端栈连 `/v1/terminal/{session_id}/connect`，打开后首帧发送 `authorize`（`frontend/src/lib/terminal/wsClient.ts:145`；`crates/terminal-stack/src/ws/authorized.rs:103-136`）。裁决见 §8。
- 桌面端：Tauri 宿主（窗口、IPC 注册、适配器、夹具）与 WebView 前端（路由、看板、Worktree 图）。owner provider 未接入（`crates/star-desktop/src-tauri/src/lib.rs:306-315`）。
- 移动外壳：根布局注入的顶栏、底栏、侧栏显隐与 PWA 浮层（`frontend/src/app/layout.tsx:81-109`）。
- PWA 壳：清单、Service Worker、两类缓存（静态资源与导航 HTML）与离线页。
- 安装状态：`PwaInstallPrompt` 的三态 `hidden`、`native`、`ios-instructions`（`frontend/src/components/PwaInstallPrompt.tsx:16-18`）。
- 更新事件：SW 进入 `installed` 且存在 controller 时派发 `star:pwa-updated`（`frontend/src/lib/pwaRegister.ts:31-33`）。
- 推送：浏览器 `Notification.permission` 加本地订阅记录。服务端订阅与发送未建模（FR-12-74）。

### 4.2 数据模型

本组不拥有数据库表。桌面端不持久化数据。

| 实体或存储 | 字段或结构 | 位置 | 持久化与来源 |
|---|---|---|---|
| LocalRuntime | id、hostname、status、bound_user_id、mount_root、policy_violations 等 | `frontend/src/types/ids.ts:620-630`（`bound_user_id` `:626`，`mount_root` `:628`，`policy_violations` `:630`） | 前端 store 字段 `frontend/src/lib/store.ts:161`，初始为空 `store.ts:420` |
| RemoteKind | desktop、terminal、files | `frontend/src/lib/remote/wsClient.ts:10` | 类型 |
| FileEntry、FilesMessage | name、path、is_dir、size、modified_at；list、read、write 请求与响应按 request_id 关联 | `frontend/src/lib/remote/wsClient.ts:101-107`、`:109-137` | 协议契约，无服务端实现 |
| PaneMeta | worktree_id、title、created_at_ms | `crates/star-api-rest/src/routes/terminal.rs:73-79`（字段 `:75`、`:77`） | API 层内存索引 |
| TerminalApiState | pane_id 到单 pane 持久化实例的映射，以及 meta 索引 | `crates/star-api-rest/src/routes/terminal.rs:89-90` | 进程内存，进程重启后丢失 |
| TerminalStackPersistence | 单 pane 的 SplitTree 与 ScrollbackBuffer | `crates/terminal-stack/src/persistence.rs:77`（结构）、`:87`（`in_memory`）、`:99`（`open`） | SQLite WAL（`crates/terminal-stack/src/persistence.rs:98`）；REST 路径只用内存实例 |
| ScrollbackLine | text、source（stdout、stderr、agent_injected）、seq、timestamp_ms | `crates/star-api-rest/src/routes/terminal.rs:333`（返回 `lines` 与 `max_seq`） | 有界环形缓冲 |
| Rust WorkItem | id、title、status、w_t_m（字符串） | `crates/star-desktop/src-tauri/src/lib.rs:103-112` | IPC 返回类型；provider 接入前不返回数据 |
| TS WorkItem | id、key、title、status、w_t_m、kind、priority、assignee、story_points、parent_id | `crates/star-desktop/frontend/src/types/ids.ts:54-65` | 前端消费类型；与 Rust 字段不一致（FR-12-27） |
| 桌面列定义 | 6 个状态列，`in_progress` 上限 5，`review` 上限 3 | `crates/star-desktop/frontend/src/types/ids.ts:97-104` | 常量 |
| 客户端存储 | `star:pwa-install-dismissed`、`star:push-enabled`、`star:push-subscription` | `frontend/src/components/PwaInstallPrompt.tsx:25`；`frontend/src/lib/pushClient.ts:17`、`:65` | localStorage |
| Cache Storage | `star-pwa-v1-static`、`star-pwa-v1-runtime` | `frontend/public/sw.js:14-15` | 壳资源与已访问页面的 HTML |
| 应用矩阵开关 | isMatrixOpen | `frontend/src/lib/nav/navStore.ts:68`、`:206`、`:217-218` | 内存 |

### 4.3 接口

路由与页面：

| 路径 | 类型 | 说明 | 证据 |
|---|---|---|---|
| `/remote` | Next 页面 | runtime 列表与三件套入口、推送设置卡 | `frontend/src/app/remote/page.tsx` |
| `/remote/desktop/[id]`、`/remote/terminal/[id]`、`/remote/files/[id]` | Next 页面 | 对应远程视图 | `frontend/src/app/remote/desktop/[id]/page.tsx`、`terminal/[id]/page.tsx`、`files/[id]/page.tsx` |
| `/terminal-stack-demo` | Next 页面 | 终端栈演示 | `frontend/src/app/terminal-stack-demo/page.tsx` |
| `/offline` | Next 页面 | 离线回退页 | `frontend/src/app/offline/page.tsx` |
| `/`、`/worktree`、`/viz` | Tauri WebView 路由 | 桌面端三条路由 | `crates/star-desktop/frontend/src/main.tsx:18-25` |
| `/sw.js` | 静态文件 | 响应头 `Service-Worker-Allowed: /`、`Cache-Control: no-cache` | `frontend/next.config.js:76-79` |
| `/manifest.json` | 静态文件 | 由根布局 metadata 引用 | `frontend/src/app/layout.tsx:49` |

WebSocket 与 REST：

| 接口 | 方向与协议 | 实现位置 | 挂载情况 | 状态 |
|---|---|---|---|---|
| `/v1/remote/{kind}/{runtimeId}` | 浏览器到中继，WebSocket | 客户端 `frontend/src/lib/remote/wsClient.ts:32-35` | 无服务端路由 | ⬜ |
| `/v1/terminal/{session_id}/connect` | 浏览器到后端，WebSocket，首帧 authorize | `crates/terminal-stack/src/ws/authorized.rs:89-90` | `router()` 无调用方，生产链路不包含 | 🟡 |
| `/v1/terminal/{runtime_id}/connect` | 演示二进制，WebSocket，模拟 PTY | `crates/terminal-stack/src/bin/demo_server.rs:124` | 仅演示二进制 | 🟡 |
| `POST /api/v1/terminal/pane` | REST，请求体为 `worktree_id`、`title` | `crates/star-api-rest/src/routes/terminal.rs:131`、`:187-191` | 经 `lib.rs:176` 并入生产链路 | 🟡 |
| `GET /api/v1/terminal/pane/{pane_id}` | REST，pane 元数据 | `routes/terminal.rs:132` | 同上 | 🟡 |
| `POST /api/v1/terminal/pane/{pane_id}/line` | REST，请求体 `line`，可选 `source` | `routes/terminal.rs:133`、`:196-198` | 同上 | 🟡 |
| `GET /api/v1/terminal/pane/{pane_id}/scrollback` | REST，`since_seq` 可选，返回 `lines` 与 `max_seq` | `routes/terminal.rs:134`、`:333-347` | 同上 | 🟡 |
| `GET /api/v1/runtime`、`POST /api/v1/runtime/register` | REST，runtime 列表与注册 | `crates/star-api-rest/src/routes/runtime.rs:104-105` | 经 `lib.rs:170-191` 并入 | 🟡（`/remote` 页面未调用） |
| 附着票据签发 | 群组域 REST，返回 `attachment_ticket` | `crates/star-api-rest/src/group_api/cli_sessions.rs:944-945`、`:1997-1999` | 生产挂载 | ✅ |

Tauri IPC 命令（8 个，注册于 `crates/star-desktop/src-tauri/src/lib.rs:306-315`）：

| # | 命令 | 返回 | 前端调用 | 现状 |
|---|---|---|---|---|
| 1 | `list_work_items` | `Result<Vec<WorkItem>, String>`（`lib.rs:116-117`） | `crates/star-desktop/frontend/src/hooks/useTauriWorkItems.ts:31` | 🟡 fail closed，provider 未接入 |
| 2 | `list_worktree_groups` | `Vec<WorktreeGroup>`（`lib.rs:165`） | 无 | 🟡 来自 `MockDb` 夹具（`lib.rs:166`） |
| 3 | `list_canvas_entities` | `Vec<CanvasEntity>`（`lib.rs:182`） | 无 | 🟡 来自 `MockDb` 夹具（`lib.rs:183`） |
| 4 | `get_app_version` | `String`（`lib.rs:199`） | 无 | ✅ 代码存在，界面无消费 |
| 5 | `get_keyboard_layout` | `KeyboardLayout` | `crates/star-desktop/frontend/src/hooks/useTauriKeyboardLayout.ts:49`（无组件引用） | 🟡 字面量 |
| 6 | `get_board_info` | `BoardInfo` | `crates/star-desktop/frontend/src/hooks/useTauriBoardInfo.ts:39`（无组件引用） | 🟡 字面量 |
| 7 | `get_worktree_info` | `WorktreeInfo` | 无 | 🟡 字面量 |
| 8 | `get_canvas_info` | `CanvasInfo` | 无 | 🟡 字面量 |

浏览器与 SW 通道：

- window 事件 `star:pwa-updated`：派发 `frontend/src/lib/pwaRegister.ts:33`，监听 `frontend/src/components/PwaUpdateToast.tsx:29`。
- SW 消息 `SKIP_WAITING`：发送 `frontend/src/components/PwaUpdateToast.tsx:37`，处理 `frontend/public/sw.js:131-133`。
- SW 消息 `SIMULATE_PUSH`：发送 `frontend/src/lib/pushClient.ts:109-120`，处理 `frontend/public/sw.js:135-145`。
- SW 事件 `push`、`notificationclick`：`frontend/public/sw.js:152`、`:180`。
- 浏览器 API：`Notification`、`navigator.serviceWorker.register` 与 `ready`、`pushManager.subscribe`、`beforeinstallprompt`（`frontend/src/components/PwaInstallPrompt.tsx:57`）。

### 4.4 状态机与关键流程

- 远程桌面模拟：idle → connecting → connected（模拟模式 1500 毫秒后，`frontend/src/components/remote/NoVncViewer.tsx:53-56`）。真实模式在 RFB `connect` 事件后进入 connected（`:75`），`disconnect` 与 `securityfailure` 进入 error（`:76-83`）。卸载时断开 RFB（`:96-100`）。
- 远程终端：idle → connecting → connected（真实模式在 `onopen`，`frontend/src/components/remote/XtermViewer.tsx:131`）→ error（`onerror`、`onclose`，`:140-144`）。
- 远程文件：idle → loading。模拟模式 100 毫秒后 ready（`frontend/src/components/remote/FileBrowser.tsx:101-104`）。真实模式下列目录响应从未被接收，状态停留在 loading（FR-12-03）。
- 终端栈 WebSocket（`frontend/src/lib/terminal/wsClient.ts`）：connect 时若有 `getAttachmentTicket` 则先取票据（`:106-107`、`:117`），随后打开 socket（`:138`）；onopen 时发送 authorize（`:145`），随后置为已授权（`:148`）。
- 终端栈 REST pane（`frontend/src/hooks/useTerminalStackWs.ts:306-328`）：createPane 成功进入 real，失败进入 error 并保留本地缓冲；createPane 幂等复用已有 pane（`:307-308`）。
- Service Worker（仅 production，`frontend/src/lib/pwaRegister.ts:18`）：注册 `/sw.js`（`:23`），`reg.update()`（`:26`）；install 预缓存并调用 `skipWaiting`（`frontend/public/sw.js:35`、`:38`）；activate 删除旧缓存并 `clients.claim`（`:47-53`）。页面侧 `updatefound` 后新 worker 进入 installed 且存在 controller 时派发 `star:pwa-updated`（`frontend/src/lib/pwaRegister.ts:27-35`）；"立即刷新"发送 `SKIP_WAITING`，200 毫秒后 reload（`frontend/src/components/PwaUpdateToast.tsx:37-41`）。
- 导航请求回退（`frontend/public/sw.js:97-111`）：网络成功则写入 runtime 缓存并返回；网络失败则依次返回 runtime 缓存、static 缓存中的 `/offline`，最后返回 503 `Offline`。
- 安装提示（`frontend/src/components/PwaInstallPrompt.tsx:27-78`）：hidden 到 native（收到 `beforeinstallprompt`）；hidden 到 ios-instructions（iOS UA，延迟 3 秒，`:59-66`）。
- 推送：启用、关闭与测试见 FR-12-75、FR-12-76（`frontend/src/lib/pushClient.ts:41-121`）。
- 底栏目录：收起 → 点击底栏按钮 → 展开（`frontend/src/components/MobileBottomNav.tsx:83-91`）；展开时 Esc（`:70-72`）、路由变化（`:53-55`）或关闭按钮（`:124-125`）收起。
- 桌面看板：loading（`crates/star-desktop/frontend/src/components/BoardView.tsx:94-97`）→ error（`:102-106`）或就绪；拖放覆盖（`:74-84`）；Refresh 清空覆盖（`:87-89`）。

### 4.5 权限与安全

| 控制 | 设计依据 | 实现 | 状态 |
|---|---|---|---|
| 远程访问的 runtime 范围 | 远程只能访问 Worktree 与 runtime 范围内的设备 | 远程入口仅按 runtimeId 在前端 store 中查找（`frontend/src/app/remote/desktop/[id]/page.tsx:20`）；服务端无范围校验 | ⬜ |
| 远程 shell 白名单与文件根范围 | `docs/basic-design.md:2107` 风险缓解措施 | 无执行器与白名单；文件树为静态模拟（`frontend/src/components/remote/FileBrowser.tsx:41`） | ⬜ |
| 中继认证、限流与审计 | 中继经 BFF 做认证、审计与限流 | 无中继；中间件为透传桩（`crates/star-api-rest/src/middleware/auth.rs:23-31`、`audit.rs:20-28`、`crates/star-api-rest/src/middleware/rate_limit.rs:21-29`） | ⬜ |
| 终端附着 ticket | 首帧单次授权，授权失败不透出原因 | 首帧上限 2KB、5 秒超时、类型必须为 authorize、ticket 不超过 1024 字节（`crates/terminal-stack/src/ws/authorized.rs:156`）；授权通过后才注册 pane（`:129-130`）；路由未挂载，无具体授权器 | 🟡 |
| 终端 REST 认证与归属 | 终端 pane 只属于其 worktree 的参与者 | 生产链路对 `/api/v1/terminal` 不附加认证层（`crates/star-api-rest/src/lib.rs:170-191`、`:230-251`）；创建时 `worktree_id` 只写入 meta，不核验归属（`routes/terminal.rs:187-191`、`:218-225`） | ⬜ |
| 客户端凭据 | 中继以 Star cookie 认证 | 桌面客户端传入空密码（`frontend/src/components/remote/NoVncViewer.tsx:72`） | 🟡 |
| 推送订阅存储 | 订阅含端点与密钥 | 以 JSON 明文保存在 localStorage（`frontend/src/lib/pushClient.ts:65`），为 MVP 形态 | 🟡 |
| 通知点击跳转 | 目标 URL 应限同源 | `notificationclick` 直接以 payload 中的 `data.url` 调用 `openWindow`（`frontend/public/sw.js:180-195`），未校验同源；模拟推送的 url 同样未校验（`frontend/src/lib/pushClient.ts:117`） | 🟡 |
| Tauri capability | 仅授予必要权限 | 仅 `core:default`，窗口 `main`（`crates/star-desktop/src-tauri/capabilities/default.json:5-7`） | ✅ |
| Rust unsafe | 宿主禁止 unsafe | `crates/star-desktop/src-tauri/src/lib.rs:91` | ✅ |
| Task 数据 | 缺 provider 时 fail closed，无演示回退 | `crates/star-desktop/src-tauri/src/lib.rs:116-117`；`crates/star-desktop/frontend/src/hooks/useTauriWorkItems.ts:31-33` | ✅ |
| CSP | 启用内容安全策略 | `"csp": null`（`crates/star-desktop/src-tauri/tauri.conf.json:26`） | ⬜ |
| 发布门控 | 需 `APPROVED`、`v*` tag 与受保护环境 | `.github/workflows/star-stable-desktop.yml:71`、`:514-515` | ✅ |
| 签名密钥 | 密钥不入库 | `crates/star-desktop/.gitignore` 忽略 `keys/`、`secrets/`、`*.pem`、`*.pfx`、`*.key`；`scripts/generate-tauri-keys.sh` 生成密钥但配置侧未接线 | 🟡 |
| 插件与 Hook 安全 | 安全 Hook 由 Rust 原生评估 | 未实现（FR-12-53） | ⬜ |

### 4.6 依赖关系

- Next.js App Router：根布局、metadata 与 viewport 导出（`frontend/src/app/layout.tsx:49`、`:59-64`），headers 与 rewrites（`frontend/next.config.js:53-54`、`:76-79`）。
- 重定向表：`/notification`、`/feedback` 经 307 重定向（`frontend/src/lib/redirects.ts:105`、`:113`）。
- 生产组合：`crates/star-api-rest/src/main.rs:157` 调用 `build_production_app`（`crates/star-api-rest/src/lib.rs:230`），并入 `build_supplemental_routers`（`lib.rs:240`，其中含 `/api/v1/terminal` 于 `lib.rs:176`）。
- runtime 数据：`/remote` 页面只读前端 store（`frontend/src/app/remote/page.tsx:17`）。后端 `/api/v1/runtime` 已存在（`crates/star-api-rest/src/routes/runtime.rs:104-105`），由团队面板的 `frontend/src/components/team/runtimeApi.ts` 调用，`/remote` 未接入。
- 附着票据：终端栈真实附着依赖群组域签发的 `attachment_ticket`（`crates/star-api-rest/src/group_api/cli_sessions.rs:944-945`）与附着路由（未挂载，FR-12-13）。
- 前端库：`@novnc/novnc`、`@xterm/xterm`、`@xterm/addon-fit`（`frontend/package.json` 中的依赖声明）。
- 桌面 Rust：`tauri` 2（`crates/star-desktop/src-tauri/Cargo.toml:28`）；`domain-board`、`domain-worktree` 以 path 依赖声明（`Cargo.toml:33-34`），生产代码引用未逐行核对。
- 桌面前端：`@tauri-apps/api`（`invoke`）、React 19、React Router 7（`crates/star-desktop/frontend/src/main.tsx:12`）。
- 导航：远程模块在导航注册表中定义，但根布局的 Sidebar 与底栏均不提供 `/remote` 入口（`frontend/src/components/MobileBottomNav.tsx:87-131` 只含项目目录）。
- 通知收件箱（通知功能）：顶栏铃铛的目标（`frontend/src/components/MobileHeader.tsx:82`）与推送投递端点归通知功能。

### 4.7 页面设计

本组拥有以下页面路由：`/remote` 及其三个子路由、`/terminal-stack-demo`、`/offline`、桌面端三条路由（`/`、`/worktree`、`/viz`），并拥有根布局注入的移动外壳（非独立路由）。

本组未分配原型目录。以下各页的原型对照均为"无原型"；无原型的设计元素按文档设计在状态中标注。

### 4.7.1 /remote

- 文件: `frontend/src/app/remote/page.tsx`。
- 布局: 根布局提供侧栏 `frontend/src/app/layout.tsx:81`（窄屏隐藏）、顶栏 MobileHeader `:95`、主区 `:84-89`、底栏 MobileBottomNav `:102`。`/remote` 不在 `(app)` 路由组内，不挂载 AppShell，因此没有桌面顶栏（`frontend/src/components/AppShell.tsx:48-50` 为 AppShell 的挂载点）；无右侧栏。
- 组件树: `RemoteHomePage`（`page.tsx:15`）→ `PageHeader`（`:24-30`）→ `PushSettings`（`:38`，`frontend/src/components/remote/PushSettings.tsx`）→ runtime 卡片网格（`:42-97`，`StatusPill` `:55`）→ 三个 `Link`（`:65`、`:79`、`:87`）→ 空态（`:99-101`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中存在 runtime | 卡片网格与三件套入口 | 🟡 渲染存在，数据无写入路径（FR-12-04） |
| 空 | runtime 数组为空 | "暂无可连接的 local-runtime"（`page.tsx:99-101`） | 🟡 与未接入不可区分 |
| 未接入 | runtime 数据未接入后端 | 无标识 | ⬜ |
| 未授权 | 无身份检查 | 无 | ⬜ |
| 禁用 | 离线 runtime 的 Desktop 入口 | 弹出 alert 并阻止跳转（`page.tsx:69-71`） | 🟡 仅桌面入口 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 点击 Desktop | runtime 在线 | 跳转 `/remote/desktop/{id}`（`page.tsx:65`） | 无 | 🟡 |
| 点击 Desktop | runtime 离线 | alert 并阻止跳转（`page.tsx:69-71`） | 无 | ✅ |
| 点击 Terminal、Files | 无守卫 | 跳转子路由（`page.tsx:79`、`:87`） | 无 | 🟡（FR-12-11） |
| 启用推送 | 权限非 denied | 请求订阅，本地记录（`frontend/src/components/remote/PushSettings.tsx:26-36`） | Notification、localStorage | 🟡（FR-12-75） |
| 测试推送 | 已订阅 | 通过 SW 显示本地通知（`frontend/src/components/remote/PushSettings.tsx:45-52`） | SW postMessage | ✅ 本地 |
| 关闭推送 | 已订阅 | 取消浏览器订阅并清除本地键（`frontend/src/components/remote/PushSettings.tsx:38-43`） | Push API、localStorage | 🟡（FR-12-76） |

数据: `localRuntimes`（`page.tsx:17`），展示 id、hostname、status（`:45`、`:55`）；推送状态来自 `Notification.permission` 与本地记录（`frontend/src/components/remote/PushSettings.tsx:18-24`）。

原型对照: 无原型。

与文档设计的差距:
- FR-12-04：runtime 数据源未接入后端 `/api/v1/runtime`。
- FR-12-11：终端与文件入口无离线守卫。
- FR-12-74、FR-12-76：推送卡片文案"路上收 Worktree / Agent / Feedback 实时通知"（`frontend/src/components/remote/PushSettings.tsx:95`）承诺实时通知，服务端未实现。
- FR-12-81：推送卡片标题与状态为硬编码中文（`frontend/src/components/remote/PushSettings.tsx:56-58`）。

### 4.7.2 /remote/desktop/[id]

- 文件: `frontend/src/app/remote/desktop/[id]/page.tsx`。
- 布局: 根布局（同 4.7.1）。页面自身容器高度为 `h-[calc(100vh-3.5rem)] md:h-[calc(100vh-4rem)]`（`page.tsx:34`）。
- 组件树: 页面（`page.tsx:20` 查找 runtime）→ 未找到分支（`:22-31`）→ 标题栏（`:35-44`，"远程桌面 · {hostname}"）→ `NoVncViewer`（`:47`，`frontend/src/components/remote/NoVncViewer.tsx`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | runtime 存在 | 视图区 | 🟡 |
| 未找到 | store 中无该 id | "Runtime {id} not found" 与返回链接（`page.tsx:22-31`） | 🟡 |
| 加载 | 模拟模式 | connecting，1500 毫秒后 connected（`frontend/src/components/remote/NoVncViewer.tsx:53-56`） | 🟡 仅模拟 |
| 错误 | RFB `disconnect` 或 `securityfailure` | 错误状态（`frontend/src/components/remote/NoVncViewer.tsx:76-83`） | ✅ 真实分支 |
| 离线 | runtime 为 offline | 页面本身无守卫（守卫在 `/remote` 首页） | ⬜（FR-12-11） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 缩放 | 视图可见 | 缩放 0.5 至 3 倍（`frontend/src/components/remote/NoVncViewer.tsx:41`、`:199`） | 本地 state | 🟡 仅模拟层 |
| 单指拖动 | 视图可见 | 指针拖动（`frontend/src/components/remote/NoVncViewer.tsx:140-147`） | 本地 state | 🟡 仅模拟层 |
| 修饰键按钮（Ctrl、Alt、Shift、Tab、Esc） | 视图可见 | 无处理（`frontend/src/components/remote/NoVncViewer.tsx:263-279`） | 无 | ⬜ |
| 卸载 | — | 断开 RFB（`frontend/src/components/remote/NoVncViewer.tsx:96-100`） | RFB | ✅ |

数据: store 中按 id 查找的 runtime（`page.tsx:20`）；真实路径的 WebSocket URL 由 `buildRemoteUrl` 生成（`frontend/src/lib/remote/wsClient.ts:32-35` 契约）。

原型对照: 无原型。

与文档设计的差距:
- FR-12-01、FR-12-05：真实 RFB 连接依赖中继，中继缺失。
- FR-12-06：中继认证、限流与审计缺失。
- FR-12-08：修饰键与触屏手势未接线。
- FR-12-11：页面无离线守卫。

### 4.7.3 /remote/terminal/[id]

- 文件: `frontend/src/app/remote/terminal/[id]/page.tsx`。
- 布局: 根布局（同 4.7.1），页面容器与 4.7.2 同高。
- 组件树: 页面（`page.tsx:20`）→ 未找到分支（`:22-31`）→ 标题栏（`:44`，"远程终端 · {hostname}"）→ `XtermViewer`（`:47`，`frontend/src/components/remote/XtermViewer.tsx`）。`XtermViewer` 内含 `SoftKeyboard`（`frontend/src/components/remote/XtermViewer.tsx:204-206`，定义 `:220`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | socket 打开 | 终端输出与输入 | 🟡（中继缺失） |
| 连接中 | 挂载 | 连接中 | 🟡 |
| 错误 | `onerror` 或 `onclose` | error 状态（`frontend/src/components/remote/XtermViewer.tsx:140-144`） | ✅ |
| 未找到 | store 中无该 id | 同 4.7.2 | 🟡 |
| 离线 | runtime 为 offline | 页面无守卫 | ⬜（FR-12-11） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 输入 | socket 打开 | 发送 `{type: "stdin", data}`（`frontend/src/components/remote/XtermViewer.tsx:149`） | WebSocket | 🟡（中继缺失） |
| 窗口尺寸变化 | socket 打开 | 发送 `{type: "resize", cols, rows}`（`frontend/src/components/remote/XtermViewer.tsx:134`、`:150`） | WebSocket | 🟡 |
| 软键盘切换 | 视图可见 | `alpha`、`symbol`、`ctrl` 三种模式（`frontend/src/components/remote/XtermViewer.tsx:35`） | 本地 state | 🟡 |

数据: store 中按 id 查找的 runtime（`page.tsx:20`）；终端输出为 WebSocket 文本帧。

原型对照: 无原型。

与文档设计的差距:
- FR-12-02：远程 shell 中继缺失。
- FR-12-08：软键盘可用，但与中继联调无证据。
- FR-12-09：白名单命令执行未实现。

### 4.7.4 /remote/files/[id]

- 文件: `frontend/src/app/remote/files/[id]/page.tsx`。
- 布局: 根布局（同 4.7.1）。
- 组件树: 页面（`page.tsx:20`）→ 未找到分支（`:22-31`）→ 标题栏（`:44`，"远程文件 · {hostname}"）→ `FileBrowser`（`:47`，`frontend/src/components/remote/FileBrowser.tsx`）。`FileBrowser` 初始 cwd 为 `/home/user/dev`（`frontend/src/components/remote/FileBrowser.tsx:85`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 列目录 ready | 列表（`frontend/src/components/remote/FileBrowser.tsx:187`） | 🟡 仅模拟数据（`frontend/src/components/remote/FileBrowser.tsx:41`） |
| 加载 | 列目录开始 | `setStatus("loading")`（`frontend/src/components/remote/FileBrowser.tsx:95`） | 🟡 真实路径在此永久停留（FR-12-03） |
| 空 | ready 且无条目 | 空态（`frontend/src/components/remote/FileBrowser.tsx:244`） | 🟡 |
| 错误 | 连接失败或超时 | `setStatus("error")`（`frontend/src/components/remote/FileBrowser.tsx:92-136` 的 catch 分支） | 🟡 真实路径不可达 |
| 未找到 | store 中无该 id | 同 4.7.2 | 🟡 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 进入目录 | 列表可见 | 模拟模式取 `MOCK_TREE`（`frontend/src/components/remote/FileBrowser.tsx:102`）；真实模式发送 `list_req`（`:123`） | 模拟数据或 WebSocket | 🟡 |
| 预览文本 | 条目为文件 | 模拟预览文本（`frontend/src/components/remote/FileBrowser.tsx:169`） | 本地 state | 🟡 仅模拟 |
| 预览二进制 | 条目为二进制 | 提示不支持（`frontend/src/components/remote/FileBrowser.tsx:175`） | 本地 state | 🟡 仅模拟 |
| 上传 | — | 按钮禁用，提示待后端实装（`frontend/src/components/remote/FileBrowser.tsx:291-292`） | 无 | ⬜ |
| 下载 | — | 按钮无处理器（`frontend/src/components/remote/FileBrowser.tsx:298`） | 无 | ⬜ |

数据: 模拟目录树 `MOCK_TREE`（`frontend/src/components/remote/FileBrowser.tsx:41`）；真实协议 `FileEntry`（`frontend/src/lib/remote/wsClient.ts:101-107`）。

原型对照: 无原型。

与文档设计的差距:
- FR-12-03：列目录响应无接收方，读写未实现。
- FR-12-09：文件根范围校验缺失。
- FR-12-84：文件上传、下载与文本预览缺失；读写见 FR-12-03。

### 4.7.5 /terminal-stack-demo

- 文件: `frontend/src/app/terminal-stack-demo/page.tsx`。
- 布局: 根布局；页面容器 `min-h-screen p-4`（`page.tsx:46-47`）。无侧栏或底栏内容。
- 组件树: `TerminalStackDemoPage`（`page.tsx:31`）→ `Suspense`（`:33`，fallback 为加载提示）→ 容器（`:46-47`）→ 模拟模式标记（`:63`）→ `TerminalStackContainer`（`:67`，`frontend/src/components/terminal/TerminalStackContainer.tsx`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（模拟） | 无 sessionId（`page.tsx:11`） | 模拟模式 | ✅ |
| 加载 | Suspense 挂起 | 加载提示（`page.tsx:33`） | ✅ |
| 正常（真实） | 带 sessionId | 连接 `/v1/terminal/{session}/connect` | 🟡 路由未挂载（FR-12-13） |

交互: 页面本身无交互，输入与输出由 `TerminalStackContainer` 提供。

数据: URL 参数 `sessionId`（模拟模式下不使用）。

原型对照: 无原型。

与文档设计的差距:
- FR-12-13：真实附着路由未挂载，带 sessionId 访问无法完成连接。

### 4.7.6 /offline

- 文件: `frontend/src/app/offline/page.tsx`。
- 布局: 根布局（侧栏 `layout.tsx:81`、顶栏 MobileHeader `:95`、底栏 MobileBottomNav `:102`）。页面本身 `min-h-[60vh]` 居中（`offline/page.tsx:12`）。
- 组件树: `OfflinePage`（`offline/page.tsx:8`）→ 图标 `CloudOff`（`:15`）→ `h1`（`:17-19`）→ 说明（`:20-22`）→ 重新加载按钮（`:24-35`）→ 返回首页 `Link`（`:36-41`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | SW 导航回退到预缓存的 `/offline`（`frontend/public/sw.js:109-110`），或直接访问 | 离线说明与两个按钮 | ✅ |
| 错误 | 安装时离线，`/offline` 未进入 static 缓存 | SW 返回纯文本 503 `Offline`（`frontend/public/sw.js:111`），不显示本页 | 🟡（预缓存依赖安装时网络可达，`frontend/public/sw.js:35`） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 重新加载 | 无 | `window.location.reload()`（`offline/page.tsx:28`） | 浏览器导航 | ✅（仍离线时由 SW 再次回退） |
| 返回首页 | 无 | `Link` 到 `/`（`offline/page.tsx:36-41`） | 客户端路由 | 🟡（离线时 `/` 能否由缓存提供未验证，`frontend/public/sw.js:35` 预缓存了 `/`） |

数据: 无数据来源，全部为静态文案（`offline/page.tsx:17-22`）。

原型对照: 无原型。

与文档设计的差距:
- 页面文案承诺"继续使用上次看过的页面"（`offline/page.tsx:21`）。实际只有 URL 与 HTML 缓存命中的页面可用，业务数据不缓存（`frontend/public/sw.js:71-73`），对应 FR-12-67。
- 文案为硬编码中文（`offline/page.tsx:18`、`:21`），对应 FR-12-81。

### 4.7.7 移动外壳（根布局注入，非独立路由）

- 文件: `frontend/src/app/layout.tsx`；`frontend/src/components/MobileHeader.tsx`；`frontend/src/components/MobileBottomNav.tsx`；`frontend/src/components/PwaUpdateToast.tsx`；`frontend/src/components/PwaInstallPrompt.tsx`。
- 布局: 顶栏 MobileHeader sticky、高 56 像素，窄屏显示（`frontend/src/components/MobileHeader.tsx:48`；`layout.tsx:95`）。侧栏 Sidebar 窄屏隐藏（`frontend/src/components/Sidebar.tsx:68`；`layout.tsx:81`）。主区高度 `100dvh`，内联底部内边距 `calc(4rem + env(safe-area-inset-bottom))`（`layout.tsx:87`、`:89`），`md:pb-0` 与其在同一容器（`:84`），内联样式覆盖了 `md:pb-0`。底栏 MobileBottomNav fixed、z-index 9999（`frontend/src/components/MobileBottomNav.tsx:81-82`；`layout.tsx:102`）。浮层：PwaUpdateToast（`layout.tsx:107`，移动端 `bottom-20`，`frontend/src/components/PwaUpdateToast.tsx:54-56`）、PwaInstallPrompt（`layout.tsx:109`）、Toaster（`:117`）、CommandBar（`:132`）。无右侧栏。桌面顶栏由 AppShell 挂载（`frontend/src/components/AppShell.tsx:48-50`），不在根布局中。
- 组件树: 根布局 → `I18nProvider`（`layout.tsx:77`）→ `Sidebar`（`:81`）→ 主区 → `MobileHeader`（`:95`）→ 子页面 → `MobileBottomNav`（`:102`）→ `AppMatrixDrawer`（`:103`）→ `PwaBoot`（`:105`）→ `PwaUpdateToast`（`:107`）→ `PwaInstallPrompt`（`:109`）→ `OnboardingGuard`（`:111`，不属于本组）→ `Toaster`（`:117`）→ `CommandBar`（`:132`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 窄屏 | 视口小于 768 像素 | 顶栏与底栏可见，侧栏隐藏 | ✅ |
| 宽屏 | 视口大于等于 768 像素 | 侧栏可见，顶栏与底栏隐藏 | ✅ |
| 目录展开 | 点击底栏项目目录 | 抽屉展开，渲染 `SidebarShortcuts`（`frontend/src/components/MobileBottomNav.tsx:120`）与 `ProjectNavigation`（`:131`） | ✅ |
| 目录收起 | Esc、路由变化或关闭按钮 | 抽屉隐藏（`:70-72`、`:53-55`、`:124-125`） | ✅ |
| 更新待刷新 | 收到 `star:pwa-updated` | 底部 toast | 🟡（FR-12-71） |
| 安装提示 | 收到 `beforeinstallprompt`，或 iOS UA | 底部卡片 | ✅ |
| 离线 | 导航失败 | 回退到 `/offline` | 🟡（FR-12-67） |
| 未接入 | 通知角标 | 固定显示 3（`frontend/src/components/MobileHeader.tsx:41`） | 🟡（FR-12-78） |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 点击底栏项目目录 | 窄屏 | 切换 `aria-expanded`，渲染抽屉（`frontend/src/components/MobileBottomNav.tsx:89-91`） | 本地 state | ✅ |
| 顶栏搜索 | 任意路由 | `openMatrix()`（`frontend/src/components/MobileHeader.tsx:74`），根布局的 `AppMatrixDrawer` 响应（`layout.tsx:103`） | navStore | ✅ |
| 顶栏菜单 | 窄屏 | `openMatrix()`（`frontend/src/components/MobileHeader.tsx:96`） | navStore | ✅ |
| 顶栏铃铛 | 任意 | 链接到 `/notification`（`frontend/src/components/MobileHeader.tsx:82`），经重定向到收件箱 | 路由重定向 | 🟡（角标固定） |
| 立即刷新 | 更新 toast 显示 | `postMessage(SKIP_WAITING)`，200 毫秒后 reload（`frontend/src/components/PwaUpdateToast.tsx:37-41`） | SW message | 🟡（FR-12-71） |
| 稍后或 × | 更新 toast 显示 | 仅隐藏，不持久化（`frontend/src/components/PwaUpdateToast.tsx:54-56` 所在组件的关闭逻辑） | 无 | ✅ 下次 `updatefound` 时重新出现 |
| 安装 | native 态 | 调用 `prompt()`，accepted 则持久关闭（`frontend/src/components/PwaInstallPrompt.tsx:117-133`） | localStorage | ✅ |
| 暂不 | native 态 | 持久关闭 24 小时（`frontend/src/components/PwaInstallPrompt.tsx:134-141`） | localStorage | ✅ |
| 我知道了 | iOS 态 | 持久关闭（`frontend/src/components/PwaInstallPrompt.tsx:206-213`） | localStorage | ✅ |

数据: navStore 的 `isMatrixOpen`（`frontend/src/lib/nav/navStore.ts:68`、`:217-218`）；`usePathname`（`frontend/src/components/MobileBottomNav.tsx:46`）；i18n 字典键；`ROUTE_TITLES` 常量（`frontend/src/components/MobileHeader.tsx:23-34`）；铃铛计数常量（`frontend/src/components/MobileHeader.tsx:41`）。

原型对照: 无原型。

与文档设计的差距:
- FR-12-78：顶栏角标固定为 3（`frontend/src/components/MobileHeader.tsx:41`），与未接通数据须显示未接入状态的规则不符。
- 顶栏搜索按钮的 aria-label 为 `searchCmdK`（`frontend/src/components/MobileHeader.tsx:76`），打开的是应用矩阵，而 CommandBar 挂载于根布局（`layout.tsx:132`）却未与该按钮连接。
- 桌面 `AppHeader` 根节点无 `md:hidden`（`frontend/src/components/AppHeader.tsx:62-66`），而 AppShell 无条件挂载它（`frontend/src/components/AppShell.tsx:48-50`）；窄屏下 AppShell 页面可能同时出现两个顶栏，需在 390 像素视口核实（见 §6）。
- 内联底部内边距覆盖了 `md:pb-0`（`layout.tsx:84`、`:89`），桌面端也保留 4rem 底部空白。

### 4.7.8 /（star-desktop 窗口）

- 文件: `crates/star-desktop/frontend/src/pages/HomePage.tsx`；路由注册 `crates/star-desktop/frontend/src/main.tsx:20-23`。
- 布局: 外壳 `App`（`crates/star-desktop/frontend/src/App.tsx`）：顶栏 `header`（`:13-20`，标题与三个原生链接 `:16-18`）、主区 `main`（`:21-23`，`<Outlet />`）、底栏 `footer`（`:24-27`，静态文本 `Scope: Global`，`:25`）。无侧栏与右侧栏。
- 组件树: `App` → `HomePage`（`crates/star-desktop/frontend/src/pages/HomePage.tsx`）→ 标题、IPC 清单（`:9-11`）、指向 `/worktree` 的 `Link`（`:36`）。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 页面渲染 | 静态 IPC 清单与链接 | ✅ |
| 未接入 | 描述 `list_work_items` | 文本 "Run-scoped provider required; fails closed when unavailable"（`crates/star-desktop/frontend/src/pages/HomePage.tsx:9`） | 🟡 静态说明，不反映运行时状态 |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 点击 "Go to Worktree page" | 无 | 路由到 `/worktree`（`crates/star-desktop/frontend/src/pages/HomePage.tsx:36`） | React Router `Link` | ✅ |
| 点击顶栏 Worktree 链接 | 无 | 原生导航到 `/worktree`（`App.tsx:17`） | `<a href>` | 🟡 每次整页加载，绕过 React Router |

数据: 无运行时数据；清单为常量（`crates/star-desktop/frontend/src/pages/HomePage.tsx:8-17`）。第 2、3 条描述写明 "4 mock worktree groups" 与 "4 mock canvas entities"（`:10-11`），与夹具一致但为静态文本。

原型对照: 无原型。

与文档设计的差距:
- FR-12-25：未接入状态仅为静态文字（`crates/star-desktop/frontend/src/pages/HomePage.tsx:9`）。
- FR-12-50：顶栏为三个扁平链接，未按 Project → Lane → Worktree → Branch 组织（`App.tsx:16-18`）。

### 4.7.9 /worktree（star-desktop 窗口）

- 文件: 路由注册 `crates/star-desktop/frontend/src/main.tsx:24`；主体组件 `crates/star-desktop/frontend/src/components/BoardView.tsx`、`KanbanBoard.tsx`、`KanbanCard.tsx`。
- 布局: 外壳 `App`（同 4.7.8）。`BoardView` 工具栏包含视图下拉（`crates/star-desktop/frontend/src/components/BoardView.tsx:115`）、DSL 输入框（`:129`）与 Refresh 按钮（`:140-144`）。无侧栏、右侧栏或底栏聊天。
- 组件树: `BoardView` → 工具栏（`:113-150`）→ `KanbanBoard`（`:152-157`）→ 每列 `KanbanCard`。Hook：`useTauriWorkItems`（`crates/star-desktop/frontend/src/hooks/useTauriWorkItems.ts:31`）、`useLayoutEngine`、`useQueryEngine`。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | `list_work_items` 返回列表 | 工具栏与三条泳道（`crates/star-desktop/frontend/src/components/BoardView.tsx:111-158`） | 🟡 代码路径存在，运行时因 provider 未接入不可达（FR-12-24） |
| 加载 | 首次挂载或 Refresh | "Loading work items via Tauri IPC..."（`crates/star-desktop/frontend/src/components/BoardView.tsx:94-97`） | ✅ |
| 空 | 返回空列表 | 每列显示 "No items"（`KanbanBoard.tsx:210`） | 🟡 页面级无空态说明 |
| 错误 | `invoke` 失败 | `Error: {error.message}` 与 Retry（`crates/star-desktop/frontend/src/components/BoardView.tsx:105-106`） | 🟡 通用错误分支，未做类型化 |
| 未接入 | 运行时实际情况 | 与错误分支相同，仅文字不同 | 🟡 |
| 禁用 | 加载中或拖放中 | Refresh 按钮无 `disabled`（`crates/star-desktop/frontend/src/components/BoardView.tsx:140-144`） | ⬜ |
| 未授权 | 无授权数据 | 无专门状态；Rust 侧无授权判定 | ⬜ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 切换视图下拉 | 无 | 只更新视图状态（`crates/star-desktop/frontend/src/components/BoardView.tsx:115`） | 本地 state | 🟡 看板渲染不随视图改变 |
| DSL 输入 | 无 | 按关键词过滤，仅 `show` 生效（`crates/star-desktop/frontend/src/components/BoardView.tsx:61-66`） | 本地 | 🟡（FR-12-33） |
| Refresh | 无 | 清空覆盖并重新调用 `list_work_items`（`crates/star-desktop/frontend/src/components/BoardView.tsx:87-89`） | Tauri IPC | ✅ |
| 拖放卡片到其他列 | 卡片可拖动 | 本地覆盖中状态改变（`crates/star-desktop/frontend/src/components/BoardView.tsx:74-84`） | 无 | 🟡（FR-12-32） |
| 点击卡片 | 无 | 导航到 `/work-item/{id}`（`KanbanCard.tsx:69-70`） | React Router `navigate` | ⬜ 路由不存在（FR-12-54） |

数据: `list_work_items`（`crates/star-desktop/frontend/src/hooks/useTauriWorkItems.ts:31`），字段为 `WorkItem`（`ids.ts:54-65`）。没有分页、缓存或取消。

原型对照: 无原型。

与文档设计的差距:
- FR-12-24：Task provider 未接入（`lib.rs:116-117`）。
- FR-12-25：错误与未接入未区分呈现（`crates/star-desktop/frontend/src/components/BoardView.tsx:105`）。
- FR-12-32：拖放不写回 owner，也没有回执。
- FR-12-33：DSL 只有 `show` 生效。
- FR-12-34、FR-12-35：列表与卡片全量渲染（`KanbanBoard.tsx:143-144`）。
- FR-12-31：列编辑未实现（`KanbanBoard.tsx:144`）。
- FR-12-54：卡片跳转路由不存在。

### 4.7.10 /viz（star-desktop 窗口）

- 文件: `crates/star-desktop/frontend/src/pages/WorktreeVizPage.tsx`；路由注册 `crates/star-desktop/frontend/src/main.tsx:25`。
- 布局: 外壳 `App`（同 4.7.8）。根节点 `div[data-testid=worktree-viz-page]`（`crates/star-desktop/frontend/src/pages/WorktreeVizPage.tsx:97`），包含工具栏（`:101`）与 SVG 画布（`:142`）。
- 组件树: `WorktreeVizPage`（`:82` 节点数状态，默认 120）→ 工具栏（滑块 `:107-108`，范围 10 至 500；节点数 `:112`；算法标签 `:136`）→ SVG（`:142`）。Hook：`useLayoutEngine`。

状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 默认 120 个节点（`crates/star-desktop/frontend/src/pages/WorktreeVizPage.tsx:82`） | 120 个节点与标签 | 🟡 数据为客户端夹具 |
| 加载 | WASM 加载中 | 状态文本 `WASM: layout=N (loading…)`（`:137`） | 🟡 WASM 未打包（FR-12-39） |
| 错误 | WASM 加载失败 | 回退到 `0.1.0-js-fallback`（`crates/star-desktop/frontend/src/hooks/useLayoutEngine.ts:90-92`） | 🟡 降级为可见状态，无错误提示 |
| 未接入 | 数据来自客户端夹具 | 无标识说明数据为示例（`makeMockNodes`，`:38-51`） | ⬜ |

交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 调整节点数滑块（10 至 500） | 无 | 重新生成夹具并重新计算布局（`:86-93`） | 本地 state | ✅ 布局为手写径向算法（`:54-79`） |
| 切换视图下拉 | 无 | 只改变 "algo" 标签（`:136`） | 本地 state | ❓ 算法计算（`:87-90`）与布局（`:91-93`）的关联需核对 |
| 点击或悬停节点 | 无 | 无交互 | 无 | ⬜ 未设计 |

数据: 客户端夹具 `makeMockNodes(count)`（`crates/star-desktop/frontend/src/pages/WorktreeVizPage.tsx:38-51`），确定性生成 `id`、`label`、`depth`、`commitDistance`。本页不调用任何 IPC（全部 `invoke` 调用见 4.3）。

原型对照: 无原型。

与文档设计的差距:
- FR-12-35：所有节点渲染为 DOM 元素，测试把全量渲染当作正确性断言（`crates/star-desktop/frontend/tests/WorktreeVizPage.test.tsx:44-55`）。
- FR-12-28：数据为夹具，未接 `list_worktree_groups`。
- FR-12-39：布局为手写 JavaScript 算法，WASM 未打包。
- FR-12-52：SVG 节点无可访问性属性。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 远程三件套首页与子页面 | `frontend/src/app/remote/` | 🟡 | `frontend/src/app/remote/page.tsx:17`、子页面 `:20-47` |
| 远程视图组件 | `frontend/src/components/remote/NoVncViewer.tsx`、`frontend/src/components/remote/XtermViewer.tsx`、`frontend/src/components/remote/FileBrowser.tsx` | 🟡 模拟为主，真实路径依赖中继 | `frontend/src/components/remote/NoVncViewer.tsx:53-56`、`frontend/src/components/remote/XtermViewer.tsx:128`、`frontend/src/components/remote/FileBrowser.tsx:91` |
| 远程 WebSocket 客户端 | `frontend/src/lib/remote/wsClient.ts` | 🟡 默认模拟 | `frontend/src/lib/remote/wsClient.ts:59-68` |
| 推送设置卡 | `frontend/src/components/remote/PushSettings.tsx` | 🟡 本地 MVP | `frontend/src/components/remote/PushSettings.tsx:26-52` |
| 中继服务端 | 无 | ⬜ | `frontend/src/lib/remote/wsClient.ts:32-35` 为唯一契约 |
| 终端栈服务端（附着） | `crates/terminal-stack/src/ws/authorized.rs` | 🟡 路由未挂载 | `crates/terminal-stack/src/ws/authorized.rs:89-90` |
| 终端栈 pane、分屏与持久化 | `crates/terminal-stack/src/` | 🟡 | `crates/terminal-stack/src/persistence.rs:98-99`、`crates/terminal-stack/src/split_pane.rs:130`、`ws/hub.rs:206-210` |
| 终端 REST pane | `crates/star-api-rest/src/routes/terminal.rs` | 🟡 已挂载，契约不一致 | `routes/terminal.rs:131-134`；`lib.rs:176` |
| 终端栈前端 | `frontend/src/components/terminal/`、`frontend/src/lib/terminal/wsClient.ts`、`frontend/src/hooks/useTerminalStackWs.ts` | 🟡 | `frontend/src/hooks/useTerminalStackWs.ts:310`、`:343` |
| 终端栈演示页 | `frontend/src/app/terminal-stack-demo/page.tsx` | ✅ 模拟模式 | `page.tsx:11`、`:67` |
| 生产链路 | `crates/star-api-rest/src/lib.rs:170-191`、`:230-251`；`main.rs:157` | 🟡 挂载完整，认证缺失 | `lib.rs:176`、`:240` |
| 认证、审计、限流中间件 | `crates/star-api-rest/src/middleware/` | ⬜ 透传桩 | `crates/star-api-rest/src/middleware/auth.rs:23-31`、`audit.rs:20-28`、`crates/star-api-rest/src/middleware/rate_limit.rs:21-29` |
| 附着票据签发 | `crates/star-api-rest/src/group_api/cli_sessions.rs` | ✅ | `crates/star-api-rest/src/group_api/cli_sessions.rs:944-945` |
| 桌面宿主 | `crates/star-desktop/src-tauri/src/` | 🟡 fail closed 已实现，夹具与 provider 缺失 | `lib.rs:116-117`、`:165`、`:182` |
| 桌面适配器与 DB 适配器 | `crates/star-desktop/src-tauri/src/ipc_adapter.rs`、`crates/star-desktop/src-tauri/src/db_adapter.rs` | 🟡 字面量与 MockDb 夹具 | `crates/star-desktop/src-tauri/src/db_adapter.rs:130-131` |
| 桌面打包与权限 | `crates/star-desktop/src-tauri/tauri.conf.json`、`capabilities/default.json` | 🟡 窗口与 bundle 已配置，CSP 与 updater 缺失 | `crates/star-desktop/src-tauri/tauri.conf.json:26`、`crates/star-desktop/src-tauri/capabilities/default.json:5-7` |
| 桌面前端 | `crates/star-desktop/frontend/src/` | 🟡 路由与看板可用，数据为夹具或错误 | `crates/star-desktop/frontend/src/main.tsx:18-25`；`crates/star-desktop/frontend/src/components/BoardView.tsx:94-106` |
| 桌面 CI | `.github/workflows/ci.yml` 的 `desktop-rust` | ✅ | `ci.yml:288-292`、`:322-325` |
| 稳定发布流水线 | `.github/workflows/star-stable-desktop.yml` | ✅ 定义存在，hosted 结果 ❓ | `.github/workflows/star-stable-desktop.yml:64-71`、`:85`、`:224`、`:351` |
| 构建与密钥脚本 | `scripts/build-desktop.sh`、`scripts/generate-tauri-keys.sh`、`scripts/ui0_bench/capture_tauri_process.py` | 🟡 采样器仅 Windows，无基准结果 | `capture_tauri_process.py:128` |
| 旧 Linux 构建流水线 | 旧 Linux 桌面构建工作流 | — | 🗑 | 提交 `32fa4a8c` |
| 五服务验证脚本 | 五服务验证脚本 | — | 🗑 | 提交 `169f236f` |
| PWA 清单 | `frontend/public/manifest.json` | ✅ | `manifest.json:2-35` |
| Service Worker | `frontend/public/sw.js` | 🟡 导航与静态缓存已实现，SWR 未实现 | `frontend/public/sw.js:19-26`、`:97-126` |
| SW 注册 | `frontend/src/lib/pwaRegister.ts`、`frontend/src/components/PwaBoot.tsx` | ✅ | `frontend/src/lib/pwaRegister.ts:18-47` |
| 更新提示 | `frontend/src/components/PwaUpdateToast.tsx` | 🟡 激活顺序未核实 | `frontend/src/components/PwaUpdateToast.tsx:35-41` |
| 安装提示 | `frontend/src/components/PwaInstallPrompt.tsx` | ✅ native 与 iOS 两路 | `frontend/src/components/PwaInstallPrompt.tsx:52-66`、`:156-215` |
| 离线页 | `frontend/src/app/offline/page.tsx` | ✅ | `offline/page.tsx:8-41` |
| 移动外壳 | `frontend/src/app/layout.tsx`、`frontend/src/components/MobileHeader.tsx`、`frontend/src/components/MobileBottomNav.tsx` | ✅ 底栏单一项目目录入口，顶栏角标固定 | `frontend/src/components/MobileBottomNav.tsx:81-131`；`frontend/src/components/MobileHeader.tsx:41` |
| Web Push 客户端 | `frontend/src/lib/pushClient.ts` | 🟡 本地 MVP，无服务端登记 | `frontend/src/lib/pushClient.ts:41-121` |
| 服务端 Web Push | 无 | ⬜ | FR-12-74 |
| Flutter 原生 App | 无 | ⬜ | FR-12-83 |
| 移动端 e2e | `frontend/e2e/remote-mobile.spec.ts` | 🟡 断言已删除的测试 ID | `frontend/e2e/remote-mobile.spec.ts:34-38`、`:84` |
| 底栏单元测试 | `frontend/src/components/__tests__/MobileBottomNav.test.tsx` | ✅ 5 个用例 | `frontend/src/components/__tests__/MobileBottomNav.test.tsx:78`、`:90`、`:99`、`:114`、`:125` |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 中继 `/v1/remote/*` 未实现（FR-12-05） | 远程桌面、终端与文件只能模拟，真实连接不可用 | 在生产链路增加 kind 路由，并以 `NEXT_PUBLIC_REMOTE_LIVE` 切换 |
| 中继与生产链路无认证、限流与审计（FR-12-06、FR-12-10） | 远程入口一旦启用即无访问控制 | 在生产链路为远程与 `/api/v1/terminal` 挂载 JWT 验签（与 defects 路由相同形态）、限流与审计写入 |
| 远程文件列表响应未接收（FR-12-03） | 真实模式下文件页永久加载 | 为 `pendingReqs` 增加 `onmessage` 分发，并补齐 read、write 契约 |
| `/remote` 运行时列表无数据源（FR-12-04） | 首页永远为空，与"未接入"不可区分 | 接入 `GET /api/v1/runtime`，并加未接入状态标识 |
| 终端 REST 前后端契约不一致（FR-12-14） | 前端创建 pane 必然失败并进入 error 模式 | 前端发送 `worktree_id`、`title` 与 `line`，并解析 `data.pane_id`；以 `terminal_endpoints.rs` 作为契约测试 |
| 终端附着路由未挂载，无授权器实现（FR-12-13） | 任务卡附着无法完成连接 | 实现 `WsAttachmentAuthorizer`（校验 ACL 并单次消费 ticket），并把 `authorized::router()` 挂入生产链路 |
| 终端 REST 仅内存持久化（FR-12-15） | 进程重启后 pane 与 scrollback 丢失 | 将 REST 路径切换为 `TerminalStackPersistence::open` |
| local-runtime 侧 VNC、SFTP、exec 缺失（FR-12-12） | 远程三件套没有设备端实现 | 按设计在 local-runtime 实现 VNC server、shell exec 与 SFTP subsystem，并以白名单约束 |
| 离线守卫只在桌面入口（FR-12-11） | 终端与文件入口可对离线设备发起连接 | 将守卫下沉到三个子页面 |
| 远程审计缺失（FR-12-10） | 远程操作不可追溯 | 在中继与终端处理器写入 T 类审计 |
| 桌面 Task provider 未接入（FR-12-24） | 看板在运行时只显示错误 | 接入 owner provider 与鉴权，并让 `list_work_items` 返回带授权上下文的投影 |
| Rust 与 TS `WorkItem` 契约不一致（FR-12-27） | provider 接通后反序列化或渲染失败 | 以共享 schema 生成两侧类型，并增加契约测试 |
| 夹具数据未标识（FR-12-26、FR-12-28） | 误导为生产数据 | 以 owner 投影替换 `MockDb`，并在界面标注夹具 |
| 拖放不写回 owner（FR-12-32） | 界面状态与 owner 状态可能分叉 | 在 owner 写入接口与回执契约完成后开放写操作 |
| 列表与节点全量渲染，无分页、虚拟化、缓存与背压（FR-12-34 至 FR-12-37） | 数据量增大时 UI 阻塞，违反分页与虚拟化约束（`AGENTS.md:40`） | 增加游标分页、视口裁剪与有界缓存，并建立性能验收 |
| CSP 关闭（FR-12-41） | webview 内容缺少注入防护 | 设置 CSP，并验证 WASM 与资源加载在约束下可用 |
| 无自动更新与签名（FR-12-42、FR-12-43） | 稳定版不能对外分发 | 接入 updater 插件与签名 secrets，并以发布门控 |
| 无桌面 E2E（FR-12-49） | 窗口与前端联调没有证据 | 建立 Tauri 驱动的 E2E 或截图基线 |
| Windows 本机编译未验证（FR-12-55） | 本地开发者无法在 Windows 上编译宿主 | 在 Windows 工具链上记录结果，或明确仅支持 Linux 编译 |
| 桌面卡片跳转路由不存在（FR-12-54） | 点击卡片落入错误页 | 增加路由，或移除默认导航 |
| 桌面端导航与底栏未按层级组织（FR-12-50、FR-12-51） | 与导航硬约束不符 | 按 Project → Lane → Worktree → Branch 重构导航 |
| 离线只覆盖访问过的 HTML（FR-12-67） | 离线数据不可读，页面文案承诺超出实际 | 为关键页面实现 `CORE_ROUTES` 的 SWR 或删除死代码并修正头部注释；为离线数据设计 IndexedDB 缓存 |
| 更新提示与 install 期 `skipWaiting` 的顺序未核实（FR-12-71） | 提示可能不出现，或 reload 时没有新版本 | 在 production 构建中实测新版本发布流程；决定保留握手或去掉 install 期的 `skipWaiting` |
| 服务端 Web Push 缺失（FR-12-74） | 卡片与安装提示承诺的实时通知不存在 | 增加 subscribe、unsubscribe、send 端点与 VAPID 环境变量，客户端改为登记服务端 |
| 推送等待 `serviceWorker.ready` 无超时（FR-12-76） | 非 production 下关闭与测试推送可能挂起 | 为 ready 等待加超时，无注册时显示不可用状态 |
| 通知角标固定为 3（FR-12-78） | 显示虚假未读数 | 接入通知未读数，未接入时显示未接入状态或隐藏角标 |
| 硬编码中文（FR-12-81） | 三语要求未满足 | 迁移到 i18n 字典；SW 通知动作文案改由页面经消息传入 |
| 移动 e2e 断言已删除的测试 ID（§5） | 移动 e2e 套件无法通过 | 改写为 `mobile-nav-project` 与 `mobile-project-directory`，去掉 `/issues` 相关期望 |
| 桌面 `AppHeader` 与移动顶栏可能同时出现（§4.7.7） | 窄屏下双顶栏 | 在 390 像素视口核实；确认后为 `AppHeader` 增加 `md:flex`，或隐藏 MobileHeader |
| 内联底部内边距覆盖 `md:pb-0`（§4.7.7） | 桌面端保留底部空白 | 把底部内边距改为仅小于 768 像素生效的类 |
| 顶栏搜索按钮标签与行为不符（§4.7.7） | 无障碍名称与实际打开的面板不一致 | 调整 aria-label，或让按钮打开 CommandBar |
| 白名单与文件根范围未实现（FR-12-09） | 远程 shell 与文件无安全边界 | 在 local-runtime 实现白名单执行器与文件根校验 |
| 插件与 Hook 运行时未实现（FR-12-53） | 安全 Hook 无 Rust 原生评估 | 按 UI0 §6 设计实现，或从需求中撤销 |
| 原生 Flutter App 只有设计（FR-12-83） | 原生移动端无交付物 | 决定该轨道是否继续，若继续则按实现规格建立工程骨架 |
| iOS 真机行为未验证（FR-12-82） | iOS 后台与通知行为未知 | 按真机清单执行 |

原型差异: 本组未分配原型目录，原型差异为零项。

## 7. 验收与测试

### 7.1 现有测试

| 层 | 位置 | 覆盖 | 状态 |
|---|---|---|---|
| 终端栈附着授权 | `crates/terminal-stack/src/ws/authorized.rs:162-163`（`mod tests`） | 有效授权帧被接受；错误或超长授权帧被拒绝 | 🟡 测试存在，运行结果 ❓ |
| 终端持久化 | `crates/terminal-stack/src/persistence.rs:414-415`（`mod tests`） | SQLite 持久化读写 | 🟡 运行结果 ❓ |
| 终端 REST 端点 | `crates/star-api-rest/tests/terminal_endpoints.rs` | 创建、写入、拉取与 meta 往返（`:92`）；`since_seq` 增量拉取 | 🟡 运行结果 ❓ |
| 生产路由组合 | `crates/star-api-rest/tests/production_router.rs` | 生产路由组合 | 🟡 运行结果 ❓ |
| 终端栈前端 | `frontend/src/hooks/useTerminalStackWs.test.tsx`、`frontend/src/lib/terminal/wsClient.test.ts`、`wsProtocol.test.ts`、`frontend/src/components/terminal/TerminalSplitPane.test.tsx`、`terminalStackStore.test.ts` | 终端栈 hook、客户端与协议 | 🟡 运行结果 ❓ |
| 远程视图组件 | 无测试文件（`frontend/src/components/remote/` 下无 test） | — | ⬜ |
| 移动底栏 | `frontend/src/components/__tests__/MobileBottomNav.test.tsx:78`、`:90`、`:99`、`:114`、`:125` | 项目目录树、旧入口不存在、app shortcuts、Esc 恢复焦点、路由变化收起 | ✅ 用例与组件对应；运行结果 ❓ |
| 移动 e2e | `frontend/e2e/remote-mobile.spec.ts:24-105` | iPhone 13 视口布局、远程三件套、底栏、iOS 安装引导 | 🟡 `:34-38`、`:84` 断言的测试 ID 已不存在；运行结果 ❓ |
| PWA 行为 | 无（Service Worker、安装提示、更新提示、推送客户端、离线页无单元测试） | — | ⬜ |
| 桌面 Rust 宿主 | `crates/star-desktop/src-tauri/src/lib.rs`（10 个 `#[test]`）、`crates/star-desktop/src-tauri/src/ipc_adapter.rs`（13 个）、`crates/star-desktop/src-tauri/src/db_adapter.rs`（7 个） | fail closed、版本选择、夹具数量、适配器字面量 | ✅ CI 运行 `ci.yml:322-325`；本核对未运行 |
| 桌面前端 | `crates/star-desktop/frontend/tests/`（13 个测试文件） | 看板、BoardView、Worktree 图、布局与查询 hook、Task hook | 🟡 CI 运行 `.github/workflows/star-stable-desktop.yml:141`；本核对未运行 |

### 7.2 已验证的行为（静态核对）

- 命令注册与错误文本：`list_work_items` 返回固定错误（`crates/star-desktop/src-tauri/src/lib.rs:116-117`）。
- 模拟与真实模式的切换默认值（`frontend/src/lib/remote/wsClient.ts:59-68`）。
- 终端栈附着的首帧顺序与授权后注册（`crates/terminal-stack/src/ws/authorized.rs:103-136`）。
- 终端 REST 端点的请求与响应形状（`crates/star-api-rest/src/routes/terminal.rs:187-198`、`crates/star-api-rest/src/response.rs:48-53`）与前端请求形状（`frontend/src/hooks/useTerminalStackWs.ts:310`、`:343`）的不一致。
- 远程文件列目录响应的接收缺口（`frontend/src/components/remote/FileBrowser.tsx:91`、`:121-136`）。
- SW 的缓存分支与消息处理（`frontend/public/sw.js:44-146`）。
- 安装提示三态与 24 小时持久化（`frontend/src/components/PwaInstallPrompt.tsx:40-78`）。
- 底栏的展开、收起与焦点规则（`frontend/src/components/MobileBottomNav.tsx:53-72`）。
- 桌面 Tauri 宿主的 unsafe 禁止、capability 与路由（`crates/star-desktop/src-tauri/src/lib.rs:91`、`capabilities/default.json:5-7`、`crates/star-desktop/frontend/src/main.tsx:18-25`）。

### 7.3 未验证的内容

- 本核对未运行任何测试、构建或桌面程序。
- 远程 RFB、终端与文件的真实连接未被任何测试覆盖（中继不存在）。
- 终端 REST 的运行结果未核实（FR-12-14）。
- SW 在 production 构建中的注册、预缓存、激活与更新，需浏览器运行。
- 离线导航回退的实际行为，需断网测试。
- 更新提示的 `SKIP_WAITING` 激活顺序（FR-12-71）。
- Chrome 原生安装提示与 iOS 真机行为（FR-12-82）。
- 推送订阅的端到端投递：服务端不存在，无法验证（FR-12-74）。
- 窄屏双顶栏与桌面底部空白的视觉表现（§4.7.7）。
- 桌面窗口与 WebView 运行时未被任何测试覆盖。
- 桌面看板拖放测试只断言 `board-meta` 的条目数（`crates/star-desktop/frontend/tests/BoardView.test.tsx:145-148`），不能证明状态迁移成功。
- 发布流水线的 hosted 运行、构建证明与消费端校验结果未在仓内记录（FR-12-44、FR-12-46）。
- 无障碍与键盘操作未被验证（FR-12-52）。
- 画布在移动 Web 的触屏可用性，归画布功能确认。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| F37-remote-terminal.md | 远程三件套需求、终端栈附着与 REST 契约、模拟与真实模式切换、安全边界 | 其挂载行号（`lib.rs:171`、`main.rs:164`）与基线不符：基线经 `build_production_app` 并入 `lib.rs:176`，`main.rs` 不直接挂载终端路由；其 §5 至 §8 缺失，§4.7 只有 `/remote` 一个子节，且其 §6 所引 G1 至 G15 在该文件中不存在；其核对提交早于 68ac4b8f | 需求与设计意图采纳；挂载位置与当前状态以 68ac4b8f 代码为准；远程相关的缺口在本文 §6 闭合 |
| F39-desktop-tauri.md | Tauri 宿主与 WebView 前端的 8 个 IPC 命令、三条路由、看板与 Worktree 图、三平台发布流水线、SBOM 与构建证明 | 其 §3 与 §4 的行号对应更早的提交，部分已漂移（例如 WorkItem 与 DEFAULT_KANBAN_COLUMNS 位置）；其 §4.7.1 至 §4.7.3 的文件路径与基线一致 | 采纳为桌面端设计依据；行号以 68ac4b8f 复核后为准 |
| F49-mobile-pwa.md | 视口分流、PWA 清单与 Service Worker、安装引导、更新提示、离线页、本地推送 MVP、底栏目录、移动外壳的页面设计 | 其 G2（应用矩阵挂载仅在 AppHeader）在当前代码中已解决：`AppMatrixDrawer` 挂于根布局（`layout.tsx:103`），`AppHeader` 不再挂载（FR-12-79）；其 §7 称底栏测试 7 个用例，基线为 5 个；其 G11 所述 e2e 失效仍成立 | 采纳其现状描述；已解决的 G2 以代码为准标为 ✅；测试用例数以基线为准 |
| PHASE-MOBILE-PWA-V0.2-REPORT.md | 远程三件套入口与底栏"更多"抽屉中的 Remote 入口 | 底栏"更多"抽屉与 Remote 入口在基线中不存在（`frontend/src/components/__tests__/MobileBottomNav.test.tsx:90-97`） | 底栏远程入口标 🗑（FR-12-61）；远程页面归本组 |
| PHASE-MOBILE-PWA-V0.3-REPORT.md | SW 更新提示、安装提示（含 iOS 三步）与更新流程 | 组件与描述一致；更新流程中 `SKIP_WAITING` 与 install 期 `skipWaiting` 的组合未核实（`frontend/public/sw.js:38`） | 采纳；更新流程标 🟡（FR-12-71） |
| PHASE-MOBILE-PWA-V0.4-REPORT.md | Web Push 客户端、SW push 处理、PushSettings、移动 e2e、缺口 G1 至 G8 | 其 e2e"8/8 通过"声明与基线 spec 断言的测试 ID 不一致（`frontend/e2e/remote-mobile.spec.ts:34-38`）；其 G5（iOS 真机未跑）仍成立（`:106`） | 采用缺口清单；e2e 通过声明不采纳；iOS 真机标 ❓（FR-12-82） |
| PHASE-MOBILE-PWA-IMPL-REPORT.md | 基础 PWA 范围：清单、SW、移动布局、离线页、底栏 | 底栏描述为 5 域快捷导航与更多抽屉；基线为单一项目目录入口（`frontend/src/components/MobileBottomNav.tsx:81-91`） | 采用代码现状；5 域底栏不作为当前设计 |
| WBS-UI1-PROJECT-FIRST-NAV-20261022.md | 以 Project 层级目录替代旧模块快捷栏 | 与基线一致（`frontend/src/components/MobileBottomNav.tsx:81-131`） | 采用为当前底栏设计 |
| WBS.md | 8.1.2 "PWA 与移动端导航" 标记为 100% 已完成 | 与本文 §6 差距不一致 | 不采纳 100%；以本文 §3 为准 |
| ui-3pane-arch.md | 自适应规则：小于 768 像素为移动布局（走 PWA 离线模式） | 离线仅 HTML 回退（`frontend/public/sw.js:97-111`） | 采用布局规则；离线按 FR-12-66、FR-12-67 标注 |
| frontend-design.md | V2 候选：关键页面离线读 | 基线未实现（`frontend/public/sw.js:19-26`） | 作为 V2 候选；FR-12-67 标 🟡 |
| ui-redesign-multica-style.md | 移动响应式与 PWA 为后续扩展 | 历史范围说明，与基线不符 | 作为历史范围说明，不作为当前限制 |
| dynamic-interaction-design.md | 离线编辑暂用 localStorage；真离线待后续；移动拖动待验证 | 基线 PWA 层未见离线编辑缓存 | 作为待办；离线编辑 ⬜；移动拖动 ❓ |
| internal-design.md | SW 用于静态资源缓存（V1）；是否上 PWA 为 V1 候选 | 基线实现静态与导航缓存（`frontend/public/sw.js:84-126`） | 采用；PWA V1 范围按已实现部分计 |
| SRS-STAR-CANVAS-001.md | 画布仅支持 Web 与 PWA；NFR-COMPAT-3 为 P1（`:1939`） | NFR-COMPAT-3 为画布功能的移动 Web 触屏要求 | 移出本组（归画布功能）；本组不接收该需求 |
| BD-STAR-CANVAS-001.md、SRS-CANVAS-AGENT-001.md | 画布设计侧记录；本期不含移动专属体验与离线编辑 | 与本组无直接冲突 | 设为范围外 |
| mobile-flutter-mvp 设计目录的 01 至 04 号文件 | 原生 Flutter MVP 的需求、设计与实现规格 | 基线无 Flutter 代码 | 采用为设计来源；FR-12-83 标 ⬜；不并入 PWA 状态 |
| 0042-onboarding-first-run.md | 提及 PwaBoot 与 OnboardingGuard 共同挂载 | OnboardingGuard 不属于本组 | 仅引用挂载位置 |
| 0052-file-session-management.md、file-session-management 的 01 与 README 文件 | z-index 分层 L7 包含 PWA toast 与底栏 | 基线 z-index：底栏 9999（`frontend/src/components/MobileBottomNav.tsx:82`）、安装提示与更新 toast 位于 9997 至 9998 | 采用为层级约束 |
| STAR-I18N-AUDIT-BASELINE.json、STAR-I18N-EXTRACT.json | 列出底栏与 PWA 组件中待 i18n 的文案 | 与硬编码现状一致 | 作为 FR-12-81 的证据 |
| AGENTS.md | 未接通授权数据的功能须显示未接入状态（`AGENTS.md:22`）；产品导航层级硬约束 | 角标固定为 3（`frontend/src/components/MobileHeader.tsx:41`）；桌面导航未按层级组织 | 作为 FR-12-78、FR-12-50 的依据 |
| star-desktop 的 README.md | 目录结构、IPC 清单、复用说明、不做清单 | 记录 34 个 Rust 测试与 57 个 Vitest 测试（`crates/star-desktop/README.md:52`、`:106`）；基线 Rust `#[test]` 计数为 30（`lib.rs` 10、`crates/star-desktop/src-tauri/src/ipc_adapter.rs` 13、`crates/star-desktop/src-tauri/src/db_adapter.rs` 7）；记录 `plugins.updater`（`:22`）与 Windows 编译失败（`:86`）；记录 `star-desktop-build.yml` 仍存在（`:107`） | 结构与 IPC 清单以代码为准；测试数以基线计数为准；updater 标 ⬜；退役文件标 🗑；Windows 编译标 ❓ |
| star-desktop-p0p3-impl-summary.md、star-desktop-p0p10-final-impl-summary.md | 阶段与 PR 时间线 | 称 "ALL DONE"，但 updater、Sentry、E2E、签名均不在代码中 | 时间线采纳；完成标签不采信 |
| star-desktop-p5-frontend-impl-plan.md | 五阶段落地状态与未完成项 | 设计目标为整体复用看板并支持列编辑；实现为适配版且无列编辑（`KanbanBoard.tsx:144`） | 采纳未完成项清单；列编辑列为 FR-12-31 |
| star-desktop-p6-distribution-guide.md | 三平台目标与构建脚本 | 包体积为估算 | 目标列表采纳；体积不采信 |
| star-desktop-p7-e2e-performance-guide.md | 验收场景与启动内存估算 | 首部标注五服务方案退役；性能数字为估算 | 五服务部分标 🗑；估算数字不采信 |
| star-desktop-p8-signing-updater-guide.md | 签名、公证与 updater 设计 | 基线无 updater 插件与签名步骤 | 设计意图，相关需求标 ⬜ |
| tauri-p9-ci-secrets-setup-guide.md | secret 名称清单与密钥生成步骤 | 稳定流水线不引用这些 secret（基线 `.github/workflows/star-stable-desktop.yml` 无 `secrets.` 引用） | 密钥脚本标 🟡；secret 接线标 ⬜ |
| tauri-p10-sentry-release-guide.md | Sentry 集成设计与 release 步骤 | 基线无 sentry 依赖或初始化 | FR-12-48 标 ⬜ |
| tauri-poc-index.md | 文档索引与阅读路径 | 无新事实 | 仅作索引，不引用其结论 |
| UI0-RUST-DESKTOP-ADR-20261022.md | §0 决策摘要；§3 IPC 与状态模型；§5 性能协议；§6 插件与 Hook；§7 未决策表 | 与 Tauri 为参考基线的当前实现一致；与 P0 至 P10 中"Tauri 为产品路径"的叙述不一致 | 采纳为当前设计依据；渲染器未定，阈值待测 |
| WBS-W14-DESKTOP-PERFORMANCE-AUDIT-20261025.md | 证据矩阵；夹具与全量渲染现状；阈值待定 | 其审计提交早于 68ac4b8f | 采纳现状判断，并以 68ac4b8f 代码逐项复核；阈值保持待定 |
| WBS-W14-RUST-DESKTOP-UI-OPTIONS-20261026.md | 框架候选研究（egui、Slint）；双轨建议 | 研究结论未形成选型 | 作为背景参考，不采纳为选型结论 |
| rust-app-end-research.md | 四条路径对比；§3.1 推荐 Tauri 双轨 | §3.1 与较新的 UI0 设计冲突；§7 状态为待拍板 | 采纳 UI0 设计；§3.1 的路径选择不作为当前决策 |
| PHASE-UI0-TAURI-PROCESS-SAMPLER-20261023.md | 进程树采样器范围与"决策仍 OPEN"声明 | 与采样脚本一致 | 采纳为 🟡 测量工具事实 |
| PHASE-STAR-STABLE-W0-DESKTOP-VERSION-20261101.md | tag 解析与版本绑定；制品身份 | 报告称编译受 Rust 1.99.0 阻断；流水线工具链为 1.99.1（`.github/workflows/star-stable-desktop.yml:81`） | 版本绑定采纳；工具链以流水线文件为准 |
| PHASE-STAR-STABLE-W2-DESKTOP-ATTEST-20261031.md | SPDX 拆分、构建证明与门控设计 | 与流水线一致 | 采纳；hosted 结果标 ❓ |
| 源文档中的 briefs 与索引类文件 | 范围说明 | 仅为范围说明，不含决策 | 只用于确认范围，不作为事实来源 |
| 原型目录 | 本组未分配 | — | 未读取，原型对照记为无原型 |
