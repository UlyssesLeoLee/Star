# F37 远程桌面、文件与终端

> 状态摘要: 远程桌面、文件与终端的前端界面（`/remote` 及其三个子路由）只能在模拟模式下运行，真实模式依赖的 `/v1/remote/*` 中继在代码基线中没有服务端路由。终端栈的 REST pane 路由已挂载且有后端测试，但前端 hook 的请求与响应结构与之不一致，受 ticket 授权的 WebSocket 路由已实现却未挂载到生产 router。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

- 在手机或浏览器中，经 Star 中继访问已注册 local-runtime 设备的远程桌面（RFB）、交互式 shell 与文件目录，即「远程三件套」。设计依据为 PHASE-MOBILE-PWA-V0.2 报告的决策 "all-three + star-relay"（`docs/reports/PHASE-MOBILE-PWA-V0.2-REPORT.md:6`）。
- 提供终端栈：以 pane、分屏树与有界 scrollback 渲染终端输出，支持 ticket 授权后附着 WebSocket，并以 REST 创建 pane、增量拉取 scrollback（`crates/terminal-stack/src/lib.rs:1-16`；`docs/ecosystem-survey/orca-design-survey.md:497-513`）。
- 远程执行不形成无界 Shell：服务端不得拥有对开发机的无界远程 Shell 权限，远程操作受白名单命令与文件根范围约束（`docs/requirements.md:1349-1350`；`docs/basic-design.md:2107`）。

### 1.2 范围

范围内

- 远程三件套前端：`frontend/src/app/remote/`（首页与 `desktop`、`terminal`、`files` 子路由）、`frontend/src/components/remote/`、`frontend/src/lib/remote/wsClient.ts`。
- 终端栈：`crates/terminal-stack/`、`frontend/src/components/terminal/`、`frontend/src/hooks/useTerminalStackWs.ts`、`frontend/src/lib/terminal/`、`crates/star-api-rest/src/routes/terminal.rs`，以及演示页 `frontend/src/app/terminal-stack-demo/page.tsx`。
- 与上述能力直接相关的 local-runtime 侧能力（当前无实现，作为缺口记录）。

范围外

- Task Card CLI 会话的启动、attachment ticket 签发、列表与重连（`docs/requirements.md:1530` TCI-010；签发点 `crates/star-api-rest/src/group_api/cli_sessions.rs:944`、`:1997`）。归 CLI 功能，pin 中没有对应的 F 文档。本文只规定终端栈侧的附着授权与渲染。
- 任务看板抽屉对 `writeLine` 的调用（`frontend/src/components/board/WorkItemDetailDrawer.tsx:134`），归任务看板功能。
- 推送订阅的投递与 BFF 推送端点（`frontend/src/lib/pushClient.ts:63`），归通知功能。`/remote` 首页只展示其设置卡片。
- `/api/v1/workspace-files` 只读本地文件夹桥接（`crates/star-api-rest/src/workspace_files.rs:14-21`，挂载于 `crates/star-api-rest/src/main.rs:159-161`）。其调用方为本地文件夹浏览组件（`frontend/src/components/nema/LocalFolderBrowser.tsx:12`），协议与 `/v1/remote/files` 不同，不计作远程文件实现。
- 移动端 PWA 外壳：Service Worker、安装提示、底部导航。

## 2. 用户与场景

用户角色

- 设备持有者：runtime 的绑定用户（`frontend/src/types/ids.ts:614` `bound_user_id`），在手机上查看与操作自己的开发机。
- Worktree 参与者：在 Worktree 的 CLI 面板中附着任务卡会话，查看输出并输入命令。
- 运维与管理员：查看 runtime 的在线状态与策略违规计数（`frontend/src/types/ids.ts:618` `policy_violations`）。

主要场景

- S1 远程桌面：打开 `/remote`，选择在线 runtime，进入 Desktop，查看并操作桌面。
- S2 远程 shell：进入 Terminal，执行白名单内的命令，查看回显。
- S3 远程文件：进入 Files，逐级浏览目录，预览文本文件。
- S4 Worktree 终端附着：在任务卡 CLI 面板内经授权附着会话，输入输出；断线后由服务端重新签发 ticket 恢复。
- S5 刷新恢复：刷新页面后，从 REST scrollback 增量追平历史输出。

## 3. 需求

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-37-01 | 远程桌面经中继以 RFB 连接指定 runtime 的桌面 | P0 | 🟡 | 真实分支 `frontend/src/components/remote/NoVncViewer.tsx:59-93`（`new RFB` 在 `:71-73`）；服务端路由 ⬜（见 FR-37-05） |
| FR-37-02 | 远程 shell 交互会话：stdin、resize、输出字节流 | P0 | 🟡 | `frontend/src/components/remote/XtermViewer.tsx:125-158`；消息形状与 `crates/terminal-stack/src/ws/protocol.rs:39-54` 一致 |
| FR-37-03 | 远程文件：列目录、读文件、写文件（SFTP 风格 JSON 契约） | P0 | 🟡 | 列目录请求 `frontend/src/components/remote/FileBrowser.tsx:108-131`，但无 `onmessage` 接收（`:110-124`）；读写未实现（`:180-181`，`:284-295`） |
| FR-37-04 | `/remote` 首页列出 runtime 并提供三件套入口 | P0 | 🟡 | 渲染 `frontend/src/app/remote/page.tsx:41-97`；数据源 `frontend/src/lib/store.ts:417` 初始为空，pin 中无写入路径 |
| FR-37-05 | 中继按 kind 提供 `/v1/remote/{kind}/{runtimeId}` WebSocket，kind 取 desktop、terminal、files 之一 | P0 | ⬜ | 无服务端路由：`git grep` 仅命中注释 `crates/terminal-stack/src/ws/handler.rs:177`；`frontend/next.config.js:46-57` 只代理 `/api/v1/*` |
| FR-37-06 | 中继经 Star 生产 router 完成认证、限流与审计 | P0 | ⬜ | `crates/star-api-rest/src/lib.rs:165-183` 不附加任何 layer；认证层仅为透传桩 `crates/star-api-rest/src/middleware/auth.rs:23-31` |
| FR-37-07 | 真实与模拟模式由显式配置切换，缺省为模拟 | P1 | ✅ | `frontend/src/lib/remote/wsClient.ts:59-68`；调用方 `NoVncViewer.tsx:50`、`XtermViewer.tsx:43`、`FileBrowser.tsx:96` |
| FR-37-08 | 移动端触屏交互：缩放、单指拖动、软键盘 | P1 | 🟡 | 软键盘 `XtermViewer.tsx:220-338`；缩放与拖动只作用于模拟层 `NoVncViewer.tsx:140-153`、`:192-202`；修饰键按钮无处理 `:263-279` |
| FR-37-09 | 远程 shell 与文件操作限于白名单命令与文件根范围内 | P0 | ⬜ | 无执行器与范围校验；文件树为静态模拟 `frontend/src/components/remote/FileBrowser.tsx:41-71`；需求来源 `docs/requirements.md:1349-1350` |
| FR-37-10 | 远程会话的建立、操作与断开写入审计 | P1 | ⬜ | 审计层为空操作 `crates/star-api-rest/src/middleware/audit.rs:20`；终端处理器未写审计 |
| FR-37-11 | 离线 runtime 不发起远程连接 | P1 | 🟡 | 仅桌面入口有守卫 `frontend/src/app/remote/page.tsx:68-73`；终端与文件入口无守卫（`:78-94`） |
| FR-37-12 | 终端附着：首帧单次 ticket 授权后才注册 pane 并回放（TCI-010） | P0 | 🟡 | 授权与注册 `crates/terminal-stack/src/ws/authorized.rs:112-135`；路由未挂载（`router()` 无调用方）；无 `WsAttachmentAuthorizer` 具体实现（`:59-67`） |
| FR-37-13 | 终端 REST pane：创建、写入一行、拉取全量或增量 scrollback | P1 | 🟡 | 端点 `crates/star-api-rest/src/routes/terminal.rs:218-379`，挂载于 `crates/star-api-rest/src/lib.rs:171` 与 `crates/star-api-rest/src/main.rs:164`；前端契约不一致（§6 G6） |
| FR-37-14 | 终端输出跨重启持久化（FR-ORCA-036） | P1 | 🟡 | SQLite WAL 实现 `crates/terminal-stack/src/persistence.rs:6-12`、`:81`、`:99`；REST 路径使用内存实例 `crates/star-api-rest/src/routes/terminal.rs:225` |
| FR-37-15 | 分屏树结构同步与渲染 | P2 | 🟡 | `crates/terminal-stack/src/split_pane.rs:108-130`；`SplitUpdate` `crates/terminal-stack/src/ws/protocol.rs:113`；Task CLI 面板禁用分屏 `frontend/src/app/worktree/[id]/group/page.tsx:3016` |
| FR-37-16 | 文件上传、下载与文本预览 | P2 | ⬜ | 上传禁用 `frontend/src/components/remote/FileBrowser.tsx:284-295`；下载无处理器 `:296-302`；预览仅模拟 `:157-179` |
| FR-37-17 | 推送设置卡片显示于 `/remote` 首页 | P2 | 🟡 | `frontend/src/components/remote/PushSettings.tsx:16-141`；投递端点 ⬜，属通知功能（`frontend/src/lib/pushClient.ts:63`） |
| FR-37-18 | local-runtime 侧提供 VNC、shell exec 与 SFTP 能力 | P0 | ⬜ | `git grep -i -E "vnc|sftp|rfb|portable_pty|openpty|ssh2" 637ed19d -- crates` 仅命中 `crates/domain-local-runtime/src/task_pty.rs`，该文件是 Task CLI 的 PTY，不属于远程能力 |

## 4. 设计

### 4.1 概念模型

- Runtime：已注册的 local-runtime 设备，是远程访问的唯一目标。前端类型见 `frontend/src/types/ids.ts:608-619`。
- RemoteKind：远程通道类型，取值 desktop、terminal、files（`frontend/src/lib/remote/wsClient.ts:10`）。
- 中继（relay）：设计意图为「浏览器 → Star 中继 `/v1/remote/{kind}/{runtimeId}` → local-runtime 进程（VNC server、shell exec、SFTP subsystem）」（`frontend/src/lib/remote/wsClient.ts:3-5`）。代码基线中只有前端与注释，没有中继服务端，也没有 local-runtime 侧实现（FR-37-05、FR-37-18）。
- 终端栈：另一条终端链路，建模为 Pane（一个 PTY 输出窗口）、SplitTree（分屏树）与 ScrollbackLine（有序输出行）。
- 两条终端链路协议不同。远程终端直接连 `/v1/remote/terminal/{runtimeId}`，打开后不发送首帧授权（`frontend/src/components/remote/XtermViewer.tsx:127-135`）；终端栈连 `/v1/terminal/{session_id}/connect`，打开后首帧发送 `authorize`（`frontend/src/lib/terminal/wsClient.ts:143-146`；`crates/terminal-stack/src/ws/authorized.rs:138-160`）。

```
远程三件套  /remote/*
  浏览器 --wsClient--> Star 中继 /v1/remote/{kind}/{id}        （FR-37-05 ⬜）
                          --> local-runtime VNC / shell / SFTP  （FR-37-18 ⬜）
终端栈      Worktree 面板 TerminalStackContainer
  浏览器 --WS--> /v1/terminal/{session}/connect（首帧 authorize）  （FR-37-12 🟡，未挂载）
  浏览器 --REST--> /api/v1/terminal/pane...                       （FR-37-13 🟡，已挂载）
```

### 4.2 数据模型

| 实体 | 字段或结构 | 位置 | 持久化与来源 |
|---|---|---|---|
| LocalRuntime | id、tenant_id、device_id、hostname、status（RuntimeStatus）、bound_user_id、bound_tenant_id、mount_root、last_heartbeat_at、policy_violations | `frontend/src/types/ids.ts:608-619`；状态枚举 `:605-606` | 前端 store 字段（`frontend/src/lib/store.ts:161`）；持久化键 `star-store:v1`（`:13`）；pin 中无写入路径（`:417`） |
| RemoteKind | desktop、terminal、files | `frontend/src/lib/remote/wsClient.ts:10` | 类型 |
| RemoteSession | id、kind、runtimeId、status、startedAt、lastError | `frontend/src/lib/remote/wsClient.ts:20-27` | 类型声明；连接状态在组件内以局部 state 维护（`NoVncViewer.tsx:38`、`XtermViewer.tsx:33`、`FileBrowser.tsx:87`） |
| FileEntry | name、path、is_dir、size、modified_at | `wsClient.ts:101-107` | 协议 JSON；无服务端实现 |
| FilesMessage | list_req、read_req、write_req 及其响应，按 request_id 关联 | `wsClient.ts:137-144` | 协议契约；无服务端实现 |
| PaneMeta | worktree_id、title、created_at_ms | `crates/star-api-rest/src/routes/terminal.rs:73-79` | API 层内存索引，由 `TerminalApiState.meta`（`:89-94`）持有 |
| TerminalApiState | panes（Uuid 到 TerminalStackPersistence 的映射）、meta | `crates/star-api-rest/src/routes/terminal.rs:89-94` | 进程内存；创建时使用 `in_memory`（`:225`），进程重启后丢失 |
| TerminalStackPersistence | 单 pane 的 SplitTree 与 ScrollbackBuffer 持久化 | `crates/terminal-stack/src/persistence.rs:81`、`:87`（in_memory）、`:99`（open） | SQLite WAL（`:6-12`）；REST 路径只使用内存实例 |
| ScrollbackLine、ScrollbackSource | text、source（stdout、stderr、agent_injected）、timestamp、seq | `crates/terminal-stack/src/scrollback_buffer.rs:38`、`:52`；REST 输出字段 `crates/star-api-rest/src/routes/terminal.rs:364-371` | 有界环形缓冲 `crates/terminal-stack/src/scrollback_buffer.rs:76` |
| SplitTree、PaneNode、SplitNode | 分屏树，`new_single` 构造单 pane 树 | `crates/terminal-stack/src/split_pane.rs:35`、`:61`、`:108`、`:130` | 随 persistence 落盘（启用持久化时） |
| 客户端镜像 | ScrollbackLine、PaneNodeView、ClientMessage、ServerMessage | `frontend/src/lib/terminal/wsProtocol.ts:41`、`:57`、`:71-74`、`:107-160`；类型镜像 `frontend/src/components/terminal/types.ts:4` | 与 `crates/terminal-stack/src/ws/protocol.rs` 的 ClientMessage（`:39-54`）与 ServerMessage（`:70-138`）变体对应 |

### 4.3 接口

| 接口 | 方向与协议 | 实现位置 | 挂载情况 | 状态 |
|---|---|---|---|---|
| `/v1/remote/{kind}/{runtimeId}` | 浏览器到中继，WebSocket | 客户端 `frontend/src/lib/remote/wsClient.ts:32-35`、`:37-48` | 无服务端路由；注释称路由注册留待后续（`crates/terminal-stack/src/ws/handler.rs:177-185`） | ⬜ |
| `/v1/terminal/{session_id}/connect` | 浏览器到后端，WebSocket，首帧 authorize | `crates/terminal-stack/src/ws/authorized.rs:89-91`、`:93-101`、`:103-136` | `router()` 无调用方，生产 router 不包含 | 🟡 |
| `/v1/terminal/{runtime_id}/connect` | 演示二进制，WebSocket，模拟 PTY | `crates/terminal-stack/src/bin/demo_server.rs:122-140` | 仅演示二进制 | 🟡 |
| `POST /api/v1/terminal/pane` | REST，请求体为 worktree_id 与 title | `crates/star-api-rest/src/routes/terminal.rs:218-246`；请求体 `:185-192` | `crates/star-api-rest/src/lib.rs:171`、`crates/star-api-rest/src/main.rs:164` | 🟡（前端契约不一致，§6 G6） |
| `GET /api/v1/terminal/pane/{pane_id}` | REST，pane 元数据 | `crates/star-api-rest/src/routes/terminal.rs:251` | 同上 | 🟡 |
| `POST /api/v1/terminal/pane/{pane_id}/line` | REST，请求体为 line，可选 source | `crates/star-api-rest/src/routes/terminal.rs:288-300`；请求体 `:196-201` | 同上 | 🟡 |
| `GET /api/v1/terminal/pane/{pane_id}/scrollback` | REST，`since_seq` 可选，返回 data.lines 与 max_seq | `crates/star-api-rest/src/routes/terminal.rs:339-378` | 同上 | 🟡 |
| 端口 TerminalEventSink | 终端输入、resize、断开事件 | `crates/terminal-stack/src/ws/handler.rs:82-90`；`NoopTerminalEventSink` `:99-112` | 仅测试与演示 | 🟡（PTY 实现 ⬜） |
| 端口 WsAttachmentAuthorizer | 校验会话、当前授权与 ticket，单次消费 | `crates/terminal-stack/src/ws/authorized.rs:59-67` | 无具体实现 | ⬜ |
| 签发点 attachment ticket（外部依赖） | 群组域 REST 返回 attachment_ticket | `crates/star-api-rest/src/group_api/cli_sessions.rs:944`、`:1997`；群组 router 合并于 `crates/star-api-rest/src/group_api.rs:817` | 生产挂载 | ✅ |
| `/api/v1/workspace-files`、`/read`（相邻，非本功能） | 只读本地文件夹 | `crates/star-api-rest/src/workspace_files.rs:125-135` | `crates/star-api-rest/src/main.rs:159-161` | ✅ |

### 4.4 状态机与关键流程

- 远程桌面：idle → connecting。模拟模式 1500 毫秒后进入 connected（`frontend/src/components/remote/NoVncViewer.tsx:53-56`）；真实模式在 RFB 的 `connect` 事件后进入 connected（`:75`），`disconnect` 与 `securityfailure` 进入 error（`:76-83`）。卸载时断开 RFB（`:97-102`）。
- 远程终端：idle → connecting → connected（真实模式在 `onopen`，`XtermViewer.tsx:131-135`）→ error（`onerror`、`onclose`，`:140-147`）。connect 返回的清理函数未被调用，卸载时不释放终端与 socket（§6 G9）。
- 远程文件：idle → loading。模拟模式 100 毫秒后 ready（`FileBrowser.tsx:99-105`）；真实模式在列目录响应处应进入 ready，但该响应未被接收，状态停留在 loading（§6 G8）。
- 终端栈 WebSocket（`frontend/src/lib/terminal/wsClient.ts`）：connect 时若有 getAttachmentTicket 则先取 ticket（`:106-107`，`:114-122`），否则直接打开（`:111`）；onopen 且有 ticket 时发送 authorize（`:143-146`），随后 authorized 置为 true（`:148`）；断开后若 autoReconnect 则按默认 1000 毫秒重连（`:97`，`:176-189`）。
- 终端栈 REST pane（`frontend/src/hooks/useTerminalStackWs.ts:235-237`，`:306-328`）：preview 状态下调用 createPane，成功则进入 real；任一请求失败则进入 error，并保留本地缓冲。createPane 幂等复用已有 pane（`:307-308`）。
- Task CLI 附着（外部流程）：群组页取得会话 id 与 ticket 后渲染 `TerminalStackContainer`（`frontend/src/app/worktree/[id]/group/page.tsx:3010-3017`），随后连接 `/v1/terminal/{id}/connect`。该路由未挂载，连接无法完成。

### 4.5 权限与安全

| 控制 | 设计依据 | 实现 | 状态 |
|---|---|---|---|
| Worktree 与 runtime 范围内执行 | ARCH-OBL-DEV-001（`docs/requirements.md:1340-1341`） | 远程入口仅按 runtimeId 在前端 store 中查找 runtime（`frontend/src/app/remote/desktop/[id]/page.tsx:20`）；服务端无范围校验 | ⬜ |
| 远程 shell 白名单与文件根范围 | ARCH-OBL-DEV-004（`docs/requirements.md:1349-1350`）；风险表缓解措施（`docs/basic-design.md:2107`）；方案选择 C（`docs/basic-design.md:3174-3179`） | 无执行器、无白名单；文件树为静态模拟（`FileBrowser.tsx:41-71`） | ⬜ |
| 中继身份认证 | PWA 报告的 BFF auth 设计（`frontend/src/app/remote/page.tsx:33` 文案） | 无中继；桌面客户端注释称「走 Star cookie」，但不发送任何凭证（`NoVncViewer.tsx:71-73`） | ⬜ |
| 终端 REST 认证与归属 | TCI-010（`docs/requirements.md:1530`） | 生产 supplemental 路由不附加任何 layer（`crates/star-api-rest/src/lib.rs:165-183`；`crates/star-api-rest/src/main.rs:164`）；创建 pane 不核验 worktree 归属，worktree_id 只写入 meta（`crates/star-api-rest/src/routes/terminal.rs:235`） | ⬜ |
| 首帧单次 ticket 授权 | TCI-010 | 首帧上限 2KB（`crates/terminal-stack/src/ws/authorized.rs:31`）；5 秒超时（`:33`）；类型必须为 authorize，ticket 不超过 1024 字节（`:156`）；授权通过后才注册 pane（`:129-130`）；失败不透出原因（`:69-77`） | 🟡（路由未挂载，无具体授权器） |
| 客户端按连接获取 ticket | TCI-010 | 每次连接调用 `getAttachmentTicket`（`frontend/src/lib/terminal/wsClient.ts:114-122`） | ✅ |
| 无 ticket 直连 | TCI-010 的首帧授权要求 | 无 provider 时直接打开且不发送 authorize（`frontend/src/lib/terminal/wsClient.ts:106-111`）；生产授权路由会关闭此类连接（`crates/terminal-stack/src/ws/authorized.rs:112-118`） | 🟡（仅演示路径成立） |
| 凭据传输 | — | 桌面客户端传入空密码（`NoVncViewer.tsx:72`） | 🟡 |
| 审计 | ARCH-OBL-DEV-004 配套 | 审计层为空操作（`crates/star-api-rest/src/middleware/audit.rs:20`） | ⬜ |
| 限流 | PWA 报告的 BFF rate-limit 设计 | 限流层为空操作（`crates/star-api-rest/src/middleware/rate_limit.rs:21`） | ⬜ |

### 4.6 依赖关系

- 上游数据：runtime 注册、心跳与列表由 `/api/v1/runtime` 提供（`crates/star-api-rest/src/routes/runtime.rs:104-108`，挂载于 `crates/star-api-rest/src/lib.rs:127`、`:170`）。`/remote` 首页当前只读前端 store，不调用该接口（`frontend/src/app/remote/page.tsx:17`）。
- 中继：`/v1/remote/*`，缺失（FR-37-05）。
- local-runtime 能力：VNC、shell exec、SFTP 在 pin 中无实现（FR-37-18）。
- Task CLI 会话：终端栈的真实附着依赖群组域签发的 attachment ticket（`crates/star-api-rest/src/group_api/cli_sessions.rs:944`、`:1997`）与 WS 路由（缺失）。
- 前端库：`@novnc/novnc ^1.7.0`、`@xterm/xterm ^6.0.0`、`@xterm/addon-fit ^0.11.0`（`frontend/package.json:22`、`:27`、`:28`）；ESM 包的 ambient 声明见 `frontend/src/types/remote-modules.d.ts:7-20`；动态导入见 `NoVncViewer.tsx:66-68` 与 `XtermViewer.tsx:50-51`。
- 导航：`frontend/src/lib/nav/registry.ts:254-265` 定义 remote 模块（href `/remote`，category system）；admin-ops 分组含 remote（`:699`）；agents 标签含 remote（`:788`）。
- 布局：根布局 `frontend/src/app/layout.tsx:74-107`。`(app)` 路由组的 AppShell 不作用于 `/remote`。
- 同源代理：Next.js 只把 `/api/v1/*` 重写到后端（`frontend/next.config.js:46-57`），`/v1/*` 不被代理。
- 终端栈 REST 使用绝对基址：`NEXT_PUBLIC_API_BASE`，缺省 `http://localhost:8081`（`frontend/src/hooks/useTerminalStackWs.ts:151-159`），绕过上述同源重写。

### 4.7 页面设计

本功能拥有四条页面路由：`/remote`（含三个子路由）与 `/terminal-stack-demo`。

#### 4.7.1 /remote

- 文件: `frontend/src/app/remote/page.tsx`
- 布局: 根布局 `frontend/src/app/layout.tsx:74-107` 提供侧栏 `Sidebar`（`:77-79`，窄屏隐藏）、移动顶栏 `MobileHeader`（`:92`）、主区 `children`（`:93`）与移动底栏 `MobileBottomNav`（`:99`）。`/remote` 不在 `(app)` 路由组内，不挂载 AppShell（`frontend/src/app/(app)/layout.tsx:49`），因此没有顶栏与右侧栏。页面自带标题 `PageHeader`（`page.tsx:24-30`）。
- 组件树: `RemoteHomePage`（`page.tsx:15`）→ `PageHeader`（`:24`）→ `PushSettings`（`:38`，`frontend/src/components/remote/PushSettings.tsx:16`）→ runtime 卡片网格（`page.tsx:41-97`，含 `StatusPill` `:55`）→ 每个 runtime 三个 `Link`（`:64`、`:78`、`:86`）；空态卡片（`:99-103`）。

状态矩阵

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中存在 runtime | 卡片网格与三件套入口 | 🟡（渲染存在；pin 中无数据写入路径） |
| 加载 | 无 | 无加载态，store 同步无异步阶段 | ⬜ |
| 空 | runtime 数组为空 | 显示「暂无可连接的 local-runtime」（`page.tsx:99-103`） | 🟡（pin 中的实际状态，与未接入不可区分） |
| 错误 | 推送权限 denied 或 unsupported | 状态文字为红色（`PushSettings.tsx:56-57`、`:63`） | 🟡 |
| 未授权 | 无身份检查 | 无 | ⬜ |
| 未接入 | runtime 数据未接入后端 | 无标识 | ⬜ |
| 禁用 | 离线 runtime 的 Desktop 入口 | 弹出 alert 并阻止跳转（`page.tsx:68-73`） | 🟡 |

交互

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 点击 Desktop | runtime 为 online | 跳转 `/remote/desktop/{id}`（`page.tsx:65`） | 无 | 🟡 |
| 点击 Terminal、Files | 无守卫（`:78-94`） | 跳转对应子路由 | 无 | 🟡 |
| 启用推送 | 浏览器支持且权限非 denied（`PushSettings.tsx:125`） | 请求订阅（`:26-36`，`frontend/src/lib/pushClient.ts:41`） | 投递端点 ⬜（`pushClient.ts:63`） | 🟡 |
| 测试推送 | 已订阅（`PushSettings.tsx:101-109`） | 本地模拟通知（`:45-52`，`frontend/src/lib/pushClient.ts:100`） | 无服务端 | ✅ |
| 关闭推送 | 已订阅（`PushSettings.tsx:110-119`） | 取消订阅（`:38-43`，`pushClient.ts:77`） | 投递端点 ⬜ | 🟡 |

数据: runtime 列表来自 store `localRuntimes`，展示 id、hostname、status、mount_root（`page.tsx:17`、`:20`、`:42-59`）。推送状态来自浏览器权限与本地订阅（`PushSettings.tsx:21-24`）。

与文档设计的差距

- FR-37-04：runtime 数据源缺失（§6 G7）。
- FR-37-11：终端与文件入口无离线守卫（§6 G11）。
- FR-37-17：推送投递缺失，属通知功能（§6 G14）。
- FR-37-08 与 PWA 报告：移动底栏不含 `/remote` 入口，只有项目目录按钮（`frontend/src/components/MobileBottomNav.tsx:76-93`）（§6 G15）。

