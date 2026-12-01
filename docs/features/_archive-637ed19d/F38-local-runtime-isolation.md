# F38 本地运行时与隔离

> 状态摘要: 服务器侧 Local Runtime 注册、心跳与 Worktree 挂载已以内存实现接入生产路由 `/api/v1/runtime`, 但 HTTP 层没有任何认证, 列表也不按租户过滤; `/local-runtime` 页面读取的 store 字段没有写入路径, 页面始终为空。进程组、Job Object、kill 树与任务授权 grant 等隔离代码存在于 `domain-local-runtime` 库中, 但无生产调用方, 文件系统范围、凭据代理、白名单命令、mTLS、吊销与远程停机均未实现。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

为开发机上的执行环境 (Local Runtime) 建立服务器侧登记与状态视图, 使 Worktree 挂载、Agent 或 Task Card CLI 的执行只能发生在已绑定的 tenant、用户与设备之内, 并在本地以进程组、会话与可选 OS 机制限制子进程的影响面。设计来源为 `docs/specs/domain-local-runtime-spec.md` 与 `docs/rfcs/rfc-019-local-runtime-security-model.md` (见 §8)。

### 1.2 范围内 / 范围外

| 范围 | 内容 | 依据 |
|---|---|---|
| 范围内 | `crates/domain-local-runtime`: 注册表聚合、服务端端口、进程与任务执行库 | `crates/domain-local-runtime/src/lib.rs:1-25`; `crates/domain-local-runtime/Cargo.toml` |
| 范围内 | `crates/star-api-rest/src/routes/runtime.rs` 的 `/api/v1/runtime` 门面 | `crates/star-api-rest/src/lib.rs:165-182`; `crates/star-api-rest/src/main.rs:164` |
| 范围内 | 前端 Runtime 数据层与展示: `/local-runtime` 页面、`runtimeApi.ts`、`TeamPanel` 实时区 | `frontend/src/app/local-runtime/page.tsx:10`; `frontend/src/components/team/runtimeApi.ts:49`; `frontend/src/components/team/TeamPanel.tsx:106` |
| 范围外 | `sandboxd` 守护进程与 `/sandbox` 页面 | 属 F13 沙盒, 见 `docs/features/F13-sandbox.md` |
| 范围外 | Multipass、K3s、Host/Cluster 容量与 Run 基础设施 | 属基础设施域 `crates/domain-infrastructure`; 参考 `docs/design/DD-LOCAL-INFRASTRUCTURE-001.md` §0 |
| 范围外 | 远程桌面、远程终端、远程文件 (`/remote/*`) | 页面依赖本功能的 `localRuntimes` 数据, 但功能归属远程控制域 |
| 范围外 | Worktree 状态机与 Git checkout 管理 | `docs/features/F03-worktree-domain.md` |

## 2. 用户与场景

| 角色 | 场景 | 现状 |
|---|---|---|
| 开发者 (Local Runtime 所在设备的用户) | 在团队面板注册本机为 Runtime, 发送心跳, 把 Worktree 挂载到该 Runtime | 🟡 REST 闭环可用; 团队面板的注册与心跳请求体与后端契约不一致 (§4.3, §6) |
| 租户管理员 | 查看租户下全部 Runtime 的状态、心跳与违规计数 | 🟡 `/local-runtime` 页面无数据源; REST 列表不按租户过滤 |
| 租户管理员 | 吊销 Runtime 或远程强制停机 | ⬜ 无端点与命令 |
| Task Card CLI / Agent 调用方 | 经服务端签发的授权 grant 在 Runtime 上启动受限 CLI | 🟡 授权与 PTY 库代码存在, 无调用方 |
| 安全审计人员 | 查询 Runtime 命令与观测的审计记录 | ⬜ 无审计写入与事件发布 |

## 3. 需求

优先级按上游 spec 的强制性标注裁定: 标为 INV 或强制项的为 P0, 其余按重要性为 P1 或 P2 (上游 spec 未给出优先级, 见 §8)。

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-38-01 | 注册 Local Runtime 并返回 runtime_id | P0 | 🟡 | `crates/star-api-rest/src/routes/runtime.rs:196-240`; `crates/domain-local-runtime/src/lib.rs:829-880`; `crates/star-api-rest/tests/runtime_endpoints.rs:77` |
| FR-38-02 | 注册时绑定 tenant + user + project 三重身份 (LRT-001) | P0 | 🟡 | tenant、user、device 存在 (`lib.rs:166-185`, `lib.rs:388-400`); 无 `project_id` 字段; `Cargo.toml` 无 domain-identity 依赖 |
| FR-38-03 | tenant_id 必带, 跨租户访问拒绝 (INV-RT-01) | P0 | 🟡 | 服务层拒绝跨租户 (`lib.rs:830-841`, `lib.rs:1060-1070`); 列表端点不过滤租户 (`routes/runtime.rs:341-361`) |
| FR-38-04 | 一个 Runtime 只属于一个用户, 非所有者不可读 (INV-RT-05) | P0 | 🟡 | 单个读取校验 owner (`lib.rs:1082-1087`); 列表与心跳读取的 owner 检查只在服务层 (`lib.rs:1098-1104`); REST 列表无检查 (`routes/runtime.rs:341-361`); 去重键为 (tenant, user, device) (`lib.rs:853-866`) |
| FR-38-05 | 设备身份经 mTLS 颁发, 证书 1h、Command Token 5min (INV-LR-06) | P0 | ⬜ | 无 TLS 或证书代码 (`crates/domain-local-runtime` 全目录); `crates/star-api-rest/src/lib.rs:65` 明确声明不实装 mTLS |
| FR-38-06 | 心跳更新在线状态, 超过 300s 判 Offline (INV-RT-04) | P0 | 🟡 | 心跳写入 (`lib.rs:215-221`, `routes/runtime.rs:248-291`); 超时判定函数 (`lib.rs:224-240`) 仅被测试调用 (`lib.rs:1294`), 无后台扫描 |
| FR-38-07 | UI 区分 Current / Possibly Stale / Offline / Unknown (INV-LR-10) | P1 | 🟡 | 页面仅以 60 秒阈值切换两种颜色 (`frontend/src/app/local-runtime/page.tsx:52`); 领域层只有 Online/Offline/Degraded/Maintenance (`lib.rs:110-137`) |
| FR-38-08 | Runtime 状态机: 注册后待激活、激活、吊销、停用 | P1 | 🟡 | 状态枚举 (`lib.rs:110-137`); Degraded 与 Maintenance 无写入路径 (仅 `lib.rs:233` 读取 Maintenance); 无 Pending、Revoked、Disabled |
| FR-38-09 | 吊销 Runtime 后立即拒绝后续连接 (INV-LR-07) | P0 | ⬜ | `RuntimeCommandPort` 无 revoke (`lib.rs:487-523`); REST 无吊销路由 (`routes/runtime.rs:102-111`) |
| FR-38-10 | 租户管理员远程强制停机 (Remote Disable) | P0 | ⬜ | 同 FR-38-09, 无命令与路由 |
| FR-38-11 | 白名单 RuntimeCommand 枚举 (8 种) | P0 | ⬜ | 代码中不存在该枚举 (全仓无 `enum RuntimeCommand`); REST 仅有注册、心跳、挂载与查询 |
| FR-38-12 | 禁止任意 shell、任意文件读写与 `*` 范围命令 (INV-LR-03) | P0 | ⬜ | 无命令入口; 进程端口接收任意 `command: &str` (`crates/domain-local-runtime/src/process.rs:91-101`; `cli_spawn.rs:122-127`); 白名单式的 profile 校验 (`task_execution.rs:699-727`) 未接入任何调用方 |
| FR-38-13 | 命令必须带 Repository、Worktree、Path 范围 | P1 | 🟡 | 挂载请求带 `worktree_id` 与 `local_path` (`routes/runtime.rs:165-175`); Task 授权含范围字段与一致性校验 (`task_execution.rs:45-70`, `task_execution.rs:658-698`), 未接入 |
| FR-38-14 | 同一 (runtime, worktree) 只允许一个 Active 挂载 (INV-RT-02) | P1 | ✅ | `lib.rs:953-967`; 测试 `lib.rs:1331`; 路由经 `error.rs:681-705` 映射 |
| FR-38-15 | 挂载路径仅作引用, 不可信, 必须落在 mount_root 白名单内 (INV-RT-03) | P1 | 🟡 | `local_path` 原样存储 (`lib.rs:244-258`), 无校验; 白名单检查只在页面文案中声称 (`page.tsx:75`) |
| FR-38-16 | 不响应的 Runtime 拒绝挂载与执行上下文创建 | P1 | ✅ | `is_responsive` (`lib.rs:134`); 挂载检查 (`lib.rs:947`); 执行上下文检查 (`lib.rs:1037`) |
| FR-38-17 | Agent 执行环境变量清洗 | P1 | ⬜ | `create_exec_context` 原样保存 environment (`lib.rs:1011-1057`); 同名测试只断言透传 (`lib.rs:1438-1482`); 无 REST 路由 |
| FR-38-18 | 文件系统范围由 OS 强制 (Landlock、Seatbelt, Windows 侧由 Job 或 ACL 承担) | P0 | ⬜ | 全仓无 Landlock 或 Seatbelt 代码; 子进程仅设置 `current_dir` (`cli_spawn.rs:152`) |
| FR-38-19 | 子进程以独立 session 或进程组启动, 可整树终止 | P1 | 🟡 | Linux `setsid` 包装 (`spawn_linux.rs:187-199`); macOS `setpgid` (`spawn_macos.rs:83`); 整树杀 (`kill.rs:154`, `kill.rs:250`); 无生产调用方 |
| FR-38-20 | Windows 子进程绑定 Job Object, 句柄关闭时终止整组 | P1 | 🟡 | 默认 `kill_on_job_close: true` (`spawn_windows.rs:83`); Job 在 spawn 之后创建并赋值, 赋值结果被丢弃 (`cli_spawn.rs:223-235`), 创建失败时回退为无 Job (`cli_spawn.rs:245`) |
| FR-38-21 | cgroup 或 systemd-run 资源限制 | P2 | 🟡 | `apply_linux_spawn` 存在 (`spawn_linux.rs:220-245`); 生产路径只调用 `wrap_linux_session` (`cli_spawn.rs:188-191`), 该函数只读取 `new_session` (`spawn_linux.rs:187-199`); `apply_linux_spawn` 仅被测试调用 (`spawn_linux.rs:355-400`) |
| FR-38-22 | 凭据经 Credential Broker 代理, 不交给 Agent | P0 | ⬜ | `crates/domain-local-runtime` 无 broker 代码; 其他域的 broker 仅出现在注释中 (`crates/domain-integration/src/invariants.rs:105`) |
| FR-38-23 | Task CLI 授权 grant 经签名校验、一次性 nonce 消费与 profile 绑定后才能启动进程 | P0 | 🟡 | 签名校验与准备 (`task_execution.rs:473-574`, Ed25519 见 `task_execution.rs:28`); nonce 存储 (`task_execution.rs:416`, `cli_session_registry.rs:220-227`); 无调用方, 测试见 `task_execution.rs:1047-1058` |
| FR-38-24 | 执行目录必须是 Runtime 挂载的 canonical checkout | P1 | 🟡 | `task_execution.rs:488-496` 比较挂载路径与 checkout 路径; 未接入 |
| FR-38-25 | Task 进程仅使用 profile 声明的环境变量, 清空继承环境 | P1 | 🟡 | 白名单键校验 (`task_execution.rs:738-745`); PTY 路径 `env_clear` (`task_pty.rs:262`); 该模块无测试且无调用方 |
| FR-38-26 | 普通进程启动时清空继承环境 | P1 | ⬜ | `cli_spawn.rs:151` 仅 `.envs(env)`, 无 `env_clear`, 子进程继承宿主环境 |
| FR-38-27 | Runtime 命令与观测全量审计, 发布领域事件 (LRT-002) | P0 | ⬜ | 全仓无 `star.events.local_runtime` 主题 (按字符串检索为 0); 运行时 crate 不依赖 domain-audit (`Cargo.toml`) |
| FR-38-28 | 聚合与日志持久化到 PostgreSQL `local_runtime` schema, 启用 RLS | P0 | ⬜ | 仓储只有内存实现 (`lib.rs:673-700`); 无 `local_runtime` 的 SQL 迁移; 仅 `cli_session_registry.rs` 使用本地 SQLite |
| FR-38-29 | 期望态与观测态对账, 偏差不静默合并 (INV-LR-09) | P2 | ⬜ | 无对账代码; `reconcile_status` 只处理心跳超时 (`lib.rs:232-240`) |
| FR-38-30 | Local Daemon 独立制品, 不属于服务端 crate (INV-LR-01) | P1 | ⬜ | 仓库中不存在 `crates/local-daemon` 目录 |
| FR-38-31 | `/local-runtime` 展示 Runtime 列表 | P1 | 🟡 | 页面渲染表格 (`page.tsx:34-52`), 数据来自从未写入的 store (`page.tsx:12`, `store.ts:417`); 页面不调用 REST |
| FR-38-32 | 页面的三重绑定检查清单反映真实校验结果 | P1 | ⬜ | 清单为静态文本 (`page.tsx:70-76`), 对应的校验代码不存在 |
| FR-38-33 | 团队面板实时列表与注册、心跳使用与后端一致的契约 | P1 | 🟡 | 列表解析可用 (`runtimeApi.ts:128-146`, 信封兼容 `RestResponse` 的 `data` 层, `response.rs:48-60`); 注册与心跳发送空 JSON 体 (`runtimeApi.ts:163`, `runtimeApi.ts:173`), 与必填字段不符 (`routes/runtime.rs:134-163`); 字段名不一致 (§4.2) |
| FR-38-34 | 数据不可用时诚实标注 "未接入" 并禁用写操作 | P1 | 🟡 | 团队面板有降级标注与禁用 (`TeamPanel.tsx:202`, `TeamPanel.tsx:214`); `/local-runtime` 页面没有此类状态 |

## 4. 设计

### 4.1 概念模型

本功能的代码里有两套不同用途的 "Runtime" 概念, 需要分开理解。

| 概念 | 形态 | 位置 | 说明 |
|---|---|---|---|
| 注册 Runtime (聚合根) | `LocalRuntime`, 含 `WorktreeMount`、`AgentExecutionContext`、`RuntimeHeartbeat` | `crates/domain-local-runtime/src/lib.rs:166-335` | 服务端登记的设备级实体; 目前只有内存实现 |
| 进程端口 | trait `LocalRuntime` (`spawn_cli`、`invoke_http`、`cancel`、`subscribe`) | `crates/domain-local-runtime/src/process.rs:91-101` | 本地进程执行抽象; 与聚合根同名但无关; 仅库内使用 |
| 任务执行授权 | `TaskExecutionContext`、`RuntimeWorktreeBinding`、`ApprovedTaskLaunchProfile`、`PreparedTaskCliExecution`、`SignedTaskExecutionGrant` | `task_execution.rs:45`, `task_execution.rs:254`, `task_execution.rs:275` | 服务端签发的单次启动授权; 库内未接入 |

上游 spec 的概念 (`Runtime`、`RuntimeCommand`、`RuntimeObservation`、`RuntimePort`) 只有 `Runtime` 的名称在代码中出现, 其余不存在, 见 §4.3 与 §8。

### 4.2 数据模型

**注册 Runtime (`LocalRuntime`, `lib.rs:166-185`)**

| 字段 | 上游 spec | 代码 | 状态 |
|---|---|---|---|
| id | runtime_id | `id: LocalRuntimeId` | 🟡 命名不同 |
| tenant_id | 必带 | `tenant_id: TenantId` | ✅ |
| user_id | 1 Runtime → 1 User | `user_id: UserId` | 🟡 无数据库约束 |
| project_id | 必带 | 无 | ⬜ |
| device_id | 引用 domain-identity | `device_id: DeviceId`, 不校验存在性 | 🟡 |
| kind | LocalLaptop / SelfHostedRunner / CloudWorkspace | 无 | ⬜ |
| status | Pending / Active / Revoked / Disabled | `RuntimeStatus` 四值 Online / Offline / Degraded / Maintenance (`lib.rs:110-137`) | 🟡 词汇不同 |
| version | Daemon 版本 | `version: String` | ✅ |
| capabilities | 能力清单 | `capabilities: Vec<String>` | ✅ |
| last_heartbeat_at | 心跳时间 | `last_heartbeat: DateTime<Utc>` | 🟡 命名不同 |
| current_state | 四态展示 | 无 (展示层计算缺失) | ⬜ |
| display_name | 展示名 | 无字段, 约定放入 `metadata["host_name"]` (`routes/runtime.rs:137-141`) | 🟡 |
| metadata | 设备信息 | `metadata: HashMap<String, String>` | ✅ |

**其他实体**

| 实体 | 代码位置 | 状态 |
|---|---|---|
| `WorktreeMount` (runtime_id、worktree_id、local_path、mounted_at、status) | `lib.rs:243-270` | 🟡 status 只有 Active 与 Unmounted 会被写入, Stale 无写入路径 |
| `AgentExecutionContext` (runtime_id、agent_session_id、working_dir、environment) | `lib.rs:274-300` | 🟡 无 REST 入口; environment 未清洗 |
| `RuntimeHeartbeat` (load_average、memory_used_bytes) | `lib.rs:310-335` | ✅ 追加写入, 由服务层写入 |
| RuntimeCommand (8 种) 与 RuntimeObservation (7 种) | 无 | ⬜ |

**本地 SQLite 表 (`cli_session_registry.rs`)**: `cli_session` (`:191`)、`task_cli_grant_nonce_ledger` (`:220`)、`task_run_spawn_fence_ledger` (`:228`)、`task_run_spawn_fence_receipt_count` (`:238`)、`task_cli_attachment_ticket` (`:254`); PID 锁表 `cli_session_lock` (`cli_session_lock.rs:167`); setsid 记录表 `cli_session_setsid` (`unix_session.rs:330`)。这些表服务于库内的进程与授权路径, 与服务端 PostgreSQL schema 不是同一层。

**PostgreSQL schema**: `docs/data-design/ipa-detail/tables/local_runtime_runtime.md`、`local_runtime_runtime_command.md`、`local_runtime_runtime_observation.md`、`local_runtime_reconciliation_report.md` 四份表设计存在, 但仓库中没有对应的 SQL 迁移 (按 `*.sql` 检索为 0), 状态 ⬜。

### 4.3 接口 (routes, APIs, ports)

**REST 门面 (`routes/runtime.rs:102-111` 挂载于 `/api/v1/runtime`)**

| 方法与路径 | 处理函数 | 请求 | 鉴权 | 现状 |
|---|---|---|---|---|
| `POST /api/v1/runtime/register` | `register_runtime` (`routes/runtime.rs:196`) | `RegisterRuntimeRequest` (`:134-150`), 必填 tenant_id、user_id、device_id、version | 🟡 actor 由请求体自行声明 (`:219`) | ✅ 已挂载, 🟡 认证缺失 |
| `POST /api/v1/runtime/{runtime_id}/heartbeat` | `heartbeat` (`:248`) | `HeartbeatRequest` (`:153-163`) 必填 tenant_id | 🟡 actor 取自已存储的 owner (`:259-266`) | 🟡 任何知道 runtime_id 的调用方均可心跳 |
| `POST /api/v1/runtime/{runtime_id}/mount` | `mount_worktree` (`:294`) | `MountWorktreeRequest` (`:165-175`) | 🟡 同上 (`:311-318`) | 🟡 |
| `GET /api/v1/runtime?user_id=` | `list_runtimes` (`:341`) | `ListRuntimesParams` | 🟡 无 actor, 无租户过滤 (`:341-361`) | 🟡 跨租户可见 |
| `GET /api/v1/runtime/{runtime_id}/heartbeats?limit=` | `list_heartbeats` (`:364`) | `ListHeartbeatsParams` | 🟡 actor 取自 owner (`:369-376`) | 🟡 |

响应统一为 `RestResponse { data, meta }` (`crates/star-api-rest/src/response.rs:48-60`)。错误映射为 `RUNTIME_NOT_FOUND`、`RUNTIME_PERMISSION_DENIED`、`RUNTIME_CROSS_TENANT_DENIED`、`RUNTIME_INVALID_STATE`、`RUNTIME_CONFLICT`、`RUNTIME_INTERNAL` (`crates/star-api-rest/src/error.rs:681-705`)。上游 spec 第 8 节的 `LR-*` 与 `SEC-*` 错误码在代码中不存在。

未暴露的能力: 挂载解除 (`unmount_worktree` 在服务层存在, `lib.rs:970-1009`, 无路由)、执行上下文 (`create_exec_context`, `lib.rs:1011-1057`, 无路由)、单个 Runtime 读取 (`RuntimeQueryPort::get`, `lib.rs:527-533`, 无路由)、吊销、远程停机、对账、命令执行与观测上报。

**服务端端口 (`crates/domain-local-runtime/src/lib.rs`)**

| 端口 | 方法 | 代码位置 | 上游 spec 对应 |
|---|---|---|---|
| `RuntimeCommandPort` | register_runtime、heartbeat、mount_worktree、unmount_worktree、create_exec_context | `lib.rs:487-523` | 对应 LocalRuntimeCommandPort 的 register; 无 revoke、remote_disable、reconcile |
| `RuntimeQueryPort` | get、list_by_user、get_heartbeats | `lib.rs:526-549` | 对应 LocalRuntimeQueryPort; 无 list_all、get_reconciliation |
| `RuntimeRepository` | 插入与读取 Runtime、挂载、执行上下文、心跳 | `lib.rs:551-604` | 无上游对应; 仅 `InMemoryRuntimeRepository` 实现 (`lib.rs:673-700`) |
| `RuntimePort` (execute_command、report_observation、fetch_desired_state) | 无 | 无 | ⬜ |

**进程与任务执行库 (不对外暴露)**

| 接口 | 位置 | 调用方 |
|---|---|---|
| `LocalRuntime::spawn_cli` / `cancel` / `subscribe` | `process.rs:91-101`; 实现 `cli_spawn.rs:121`, `subscribe_integration.rs:84`, `http_client.rs:346` | 无生产调用方; 仅测试与库内引用 |
| `prepare_task_cli_execution`、`prepare_and_consume_task_cli_execution`、`prepare_and_consume_verified_task_cli_execution`、`prepare_and_consume_verified_task_run_spawn_fence` | `task_execution.rs:473`, `:533`, `:555`, `:574` | 无调用方; 测试 `task_execution.rs:1047-1058` |
| `TaskPtyManager` / `build_command` | `task_pty.rs:257-270` (`task_execution.rs:40` 声明为 `pty` 模块) | 无调用方, 无测试 |
| `kill_tree` | `kill.rs:154` (Unix)、`kill.rs:250` | 无生产调用方 |

### 4.4 状态机与关键流程

**Runtime 状态 (代码现状)**

| 迁移 | 触发 | 代码 | 现状 |
|---|---|---|---|
| (新建) → Online | 注册 | `LocalRuntime::new` 设置 Online (`lib.rs:190-208`) | ✅ |
| Offline → Online | 收到心跳 | `record_heartbeat` (`lib.rs:215-221`) | 🟡 Offline 从未被写入 (见下) |
| Online → Offline | 心跳超过 300s | `reconcile_status` (`lib.rs:232-240`) | 🟡 仅测试调用 (`lib.rs:1294`) |
| Online ↔ Degraded、Maintenance | 人工或能力降级 | 无写入路径 | ⬜ |
| → Revoked、Disabled、Pending | 吊销、停用、待审批 | 无 | ⬜ |

**挂载状态**: Active (`lib.rs:260-270`) → Unmounted (`lib.rs:970-1009`); Stale 无写入路径。挂载前要求 Runtime 可响应 (`lib.rs:947`) 且同一 (runtime, worktree) 无 Active 挂载 (`lib.rs:953-967`)。

**关键流程 A: 注册、心跳、挂载 (REST 闭环, 已测试)**: 注册写入内存服务与索引 (`routes/runtime.rs:196-240`) → 心跳更新最后心跳时间并追加心跳流 (`:248-291`) → 挂载写入挂载记录 (`:294-338`)。端到端测试见 `crates/star-api-rest/tests/runtime_endpoints.rs:77`。

**关键流程 B: 进程启动 (库内)**: 构造 `tokio::process::Command` (`cli_spawn.rs:146-160`, 含 `current_dir` 与 `.envs`) → 平台包装 (Linux `ProcessSession` `spawn_linux.rs:187-199`; macOS `setpgid` `cli_spawn.rs:167-170`; Windows 创建标志与 Job `cli_spawn.rs:176-245`) → spawn 后捕获 stdout 与 stderr (`cli_spawn.rs:254-262`)。spawn 失败时返回状态为 Failed 的 `ProcessHandle` 而非错误 (`cli_spawn.rs:198-212`)。mock 回退模式直接返回 Completed 且 exit_code 为 0 (`cli_spawn.rs:132-146`)。

**关键流程 C: 任务授权 (库内)**: Ed25519 验签 (`task_execution.rs:555-573`) → 范围、profile 与时效校验 (`validate_context` `:658-698`, `validate_profile` `:699-727`) → 挂载路径与 checkout 比对 (`:488-496`) → 一次性 nonce 消费 (`:533-553`, 存储 `task_execution.rs:416`) → PTY 启动 (`task_pty.rs:257-270`)。`task_execution.rs:467-472` 的文档注释明确要求调用方另行完成当前 ACL 复核、Runtime 健康复核、进程监督、审计写入与输出脱敏; 这些步骤在代码中没有实现, 且没有调用方。

### 4.5 权限与安全

| 控制 | 目标 (来源) | 代码现状 | 状态 |
|---|---|---|---|
| 设备身份与 mTLS | spec §4.6、RFC-019 方案 B | 无 | ⬜ |
| 调用方认证 | Command Token 5min (INV-LR-06) | HTTP 层无认证中间件; 中间件为直通桩 (`crates/star-api-rest/src/middleware/auth.rs:23-31`); 生产 supplemental 路由不叠加任何层 (`lib.rs:165-182`, `main.rs:164`) | ⬜ |
| 授权角色 | tenant_admin、is_local_runtime、owner | 服务层检查存在 (`lib.rs:844-846`, `lib.rs:895`, `lib.rs:932`, `lib.rs:975`, `lib.rs:1022`), 但 REST 层以自声明或存储的 owner 构造 actor, 检查恒通过 | 🟡 |
| 租户隔离 | RLS 与 tenant claim | 服务层跨租户检查存在; REST 列表无过滤 (`routes/runtime.rs:341-361`); 无 RLS | 🟡 |
| 设备注册冒充 | 设备身份校验 | 注册请求体声明 user_id 与 tenant_id, 服务端不校验 (`routes/runtime.rs:219`) | ⬜ |
| 吊销与远程停机 | INV-LR-07、§34 | 无 | ⬜ |
| 命令白名单与范围 | INV-LR-02、INV-LR-03 | 无命令入口; 任务 profile 白名单存在但未接入 | ⬜ |
| 子进程隔离 | Process Scope (RFC-019) | setsid、进程组、Job 存在但未接入生产路径 | 🟡 |
| 文件系统范围 | Filesystem Scope (RFC-019) | 无 OS 级强制; 挂载路径不校验 | ⬜ |
| 环境变量 | 清洗与白名单 | 普通进程继承宿主环境 (`cli_spawn.rs:151`); PTY 路径清空 (`task_pty.rs:262`) 但未接入 | 🟡 |
| 凭据 | Credential Broker (RFC-019 方案 B) | 无 | ⬜ |
| 授权 grant | 签名、单次、绑定 profile | 库内实现, 无调用方 | 🟡 |
| 审计 | LRT-002 全量审计 | 无 | ⬜ |
| 本地监听地址 | 服务端仅本机回环 | 默认绑定 `127.0.0.1:8081` (`crates/star-api-rest/src/main.rs:86-88`) | ✅ (但本机任意进程均可调用) |

### 4.6 依赖关系

| 依赖方 | 依赖 | 位置 | 现状 |
|---|---|---|---|
| domain-local-runtime | star-context、star-dto | `crates/domain-local-runtime/Cargo.toml` | ✅ |
| domain-local-runtime | domain-identity、domain-tenant、domain-worktree、domain-audit | 无 | ⬜ 上游 spec 要求的三个依赖均缺失 |
| star-api-rest | domain-local-runtime | `crates/star-api-rest/Cargo.toml:86`; `routes/runtime.rs:55-58` | ✅ |
| `/local-runtime` 页面 | Zustand store `localRuntimes` | `frontend/src/app/local-runtime/page.tsx:12` | 🟡 无写入路径 |
| 团队面板 | `runtimeApi.ts` 调用 `/api/v1/runtime` | `frontend/src/components/team/runtimeApi.ts:49-50` | 🟡 契约不一致 |
| 团队面板宿主 | Worktree 团队页 | `frontend/src/app/worktree/[id]/group/page.tsx:3377` | ✅ |
| `/remote/*`、`/worktree`、身份面板 | `localRuntimes` 只读 | `frontend/src/app/remote/page.tsx:17`; `frontend/src/app/worktree/page.tsx:565`; `frontend/src/components/settings/IdentityPanels.tsx:180` | 🟡 同源无数据 |

### 4.7 页面设计

本功能拥有一个页面路由 `/local-runtime`。团队面板是其中唯一读取真实 REST 数据的界面, 但它属于 Worktree 团队页 (`frontend/src/app/worktree/[id]/group/page.tsx:3377`), 不由本功能拥有, 下文只在 4.7.1 的差距中对比。

### 4.7.1 /local-runtime

- 文件: `frontend/src/app/local-runtime/page.tsx`
- 布局: 根布局提供侧栏 `<Sidebar />` (`frontend/src/app/layout.tsx:78`) 与移动端顶栏 `<MobileHeader />` (`:92`) 以及主列 `{children}` (`:93`)。该页面位于 `(app)` 分组之外, 不经过 `AppShell` (`frontend/src/app/(app)/layout.tsx:49`), 因此没有桌面顶栏 `AppHeader` 与右侧聊天栏 `RightChatRail`。导航入口为 `frontend/src/lib/nav/registry.ts:481-487`, 归于 `admin-ops` 分组 (`registry.ts:699`)。底栏不适用。
- 组件树: `LocalRuntimePage` (`page.tsx:10`) → `PageHeader` (`:25-31`) → 表格 `table.table` (`:34-52`), 其中状态使用 `StatusPill` (`:48`) → 静态清单卡片 (`:68-77`)。
- 状态矩阵:

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | store 中有 Runtime 行 | 表格逐行显示 ID、主机名、状态、绑定用户、挂载根、心跳时间、违规数 (`page.tsx:42-61`) | 🟡 只有 store 有数据时才会出现, 而 store 没有写入路径 (`store.ts:417`) |
| 加载 | 页面挂载并拉取数据 | 无 | ⬜ 页面不拉取数据 |
| 空 | store 为空数组 | 仅显示标题与计数 0 的空表头, 无空态文案 | 🟡 当前即为该状态 |
| 错误 | 数据拉取失败 | 无 | ⬜ |
| 未授权 | 访问者无 runtime 读取权限 | 无页面级检查 | ⬜ |
| 未接入 | 数据源未接通 | 无未接入标注 (团队面板有此标注, `TeamPanel.tsx:202`) | ⬜ 违反未接入须标注的项目约定 |
| 禁用 | 无可操作控件 | 页面无操作按钮 | 不适用 |

- 交互:

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 查看列表 | 无 | 渲染 store 数组 | `useStore` (`page.tsx:12`) | 🟡 |
| 心跳颜色刷新 | 挂载后 | 每秒更新 `now`, 心跳超过 60 秒的时间显示为告警色 (`page.tsx:17-22`, `:52`) | 本地计时 | ✅ 仅视觉 |
| 注册或心跳 | 无 | 本页无此操作, 相关操作在团队面板 | 无 | 不适用 |

- 数据: 数据源为 `store.localRuntimes` (`frontend/src/lib/store.ts:161`), 类型 `LocalRuntime` (`frontend/src/types/ids.ts:608-619`)。页面使用的字段为 `id`、`hostname`、`status`、`bound_user_id`、`mount_root`、`last_heartbeat_at`、`policy_violations`。store 通过 zustand `persist` 写入 localStorage (`store.ts:1675-1681`, 仅排除 `canvasElements`), 迁移函数不清理该字段, 因此旧版本写入的行可能仍残留在浏览器中; 是否存在残留未经浏览器验证 (❓)。
- 与文档设计的差距:
  - FR-38-31: 页面没有真实数据源, 始终为空。
  - FR-38-32: 页面副标题声称 "policy_violations 触发审计事件" (`page.tsx:27`) 并列出四项检查 (`:70-76`), 对应代码均不存在。
  - FR-38-07: 只有两种颜色, 没有 Current、Possibly Stale、Unknown 的区分。
  - FR-38-34: 没有未接入、空态与错误态的诚实标注。
  - 上游 spec 的吊销与远程停机操作在页面中没有入口。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| 注册聚合与服务实现 | `crates/domain-local-runtime/src/lib.rs` | 🟡 内存实现, 无持久化 | `lib.rs:618-700` (服务与仓储), `lib.rs:829-1145` (端口实现) |
| 单元测试 | 同上 | 🟡 12 个测试, 见 §7 | `lib.rs:1149-1600` |
| REST 门面 | `crates/star-api-rest/src/routes/runtime.rs` | 🟡 已挂载、无认证 | `routes/runtime.rs:102-111`; `crates/star-api-rest/src/lib.rs:170`; `crates/star-api-rest/src/main.rs:164` |
| 错误映射 | `crates/star-api-rest/src/error.rs` | ✅ 被路由使用 | `error.rs:681-705` |
| REST 测试 | `crates/star-api-rest/tests/runtime_endpoints.rs` | 🟡 6 个测试, 不含认证与租户过滤 | `runtime_endpoints.rs:77, 180, 221, 237, 257, 278` |
| 路由存在性测试 | `crates/star-api-rest/tests/production_router.rs` | 🟡 只断言非 404 | `production_router.rs:82` |
| 类型定义 | `frontend/src/types/ids.ts` | ✅ | `ids.ts:605-619` |
| 团队面板数据层 | `frontend/src/components/team/runtimeApi.ts` | 🟡 列表可解析, 注册与心跳契约不一致 | `runtimeApi.ts:49-175` |
| 团队面板 | `frontend/src/components/team/TeamPanel.tsx` | 🟡 降级标注完整, 字段映射不完整 | `TeamPanel.tsx:106-220` |
| `/local-runtime` 页面 | `frontend/src/app/local-runtime/page.tsx` | 🟡 渲染可用, 无数据 | `page.tsx:10-81` |
| 全局 store 字段 | `frontend/src/lib/store.ts` | 🟡 初始为空, 无写入路径 | `store.ts:161, 417, 1675-1681` |
| 进程端口与默认 mock | `crates/domain-local-runtime/src/process.rs` | 🟡 库内, 无生产调用方 | `process.rs:91-101, 153-185` |
| 真实 CLI 启动 | `crates/domain-local-runtime/src/cli_spawn.rs` | 🟡 库内 | `cli_spawn.rs:72-260` |
| Linux 会话与 cgroup | `crates/domain-local-runtime/src/spawn_linux.rs` | 🟡 setsid 生效路径未接入; cgroup 仅测试调用 | `spawn_linux.rs:187-199, 220-245` |
| macOS 进程组 | `crates/domain-local-runtime/src/spawn_macos.rs` | 🟡 库内 | `spawn_macos.rs:83` |
| Windows Job Object | `crates/domain-local-runtime/src/spawn_windows.rs` | 🟡 赋值结果被丢弃 | `spawn_windows.rs:83, 143-200`; `cli_spawn.rs:223-245` |
| Unix 会话与持久化 | `crates/domain-local-runtime/src/unix_session.rs` | 🟡 库内 | `unix_session.rs:129, 296, 330` |
| 整树终止 | `crates/domain-local-runtime/src/kill.rs` | 🟡 库内 | `kill.rs:154, 231, 250` |
| 会话注册与 nonce 账本 | `crates/domain-local-runtime/src/cli_session_registry.rs` | 🟡 SQLite, 库内 | `cli_session_registry.rs:143-254` |
| PID 锁 | `crates/domain-local-runtime/src/cli_session_lock.rs` | 🟡 只校验 epoch, 不做系统级存活探测 | `cli_session_lock.rs:1-22, 167` |
| 任务授权 | `crates/domain-local-runtime/src/task_execution.rs` | 🟡 库内, 无调用方 | `task_execution.rs:45-745` |
| 任务 PTY | `crates/domain-local-runtime/src/task_pty.rs` | 🟡 库内, 无调用方, 无测试 | `task_pty.rs:257-270` |
| 进程监督、优雅停机、健康自检 | `process_supervisor.rs`、`graceful_shutdown.rs`、`health_self_test.rs` | 🟡 库内, 仅测试调用 | `process_supervisor.rs:130`; `graceful_shutdown.rs:170-175` |
| HTTP 流式与 SSE 解析、输出分发、上传集成 | `http_client.rs`、`sse_parser.rs`、`subscribe_*.rs`、`spawn_upload_*.rs`、`e2e_integration.rs` | 🟡 库内, 无 crate 外引用 | 按类型名检索全仓为 0 个 crate 外引用 |
| Local Daemon 制品 | `crates/local-daemon` | ⬜ 目录不存在 | 检索 `crates` 一级目录为空 |
| PostgreSQL schema 与迁移 | `docs/data-design/ipa-detail/tables/local_runtime_*.md` | ⬜ 仅有设计文档 | `*.sql` 检索为 0 |
| 领域事件 | 无 | ⬜ | `star.events.local_runtime` 检索为 0 |
| mTLS 与 Command Token | 无 | ⬜ | `crates/star-api-rest/src/lib.rs:65` 声明不实装 |
| 凭据代理 | 无 | ⬜ | 无代码 |
| Landlock、Seatbelt 范围 | 无 | ⬜ | 无代码 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| REST 无认证, 注册以请求体声明身份 (FR-38-01, FR-38-03, FR-38-04) | 任何能访问 8081 端口的本机进程可以以任意 tenant 与 user 注册, 或心跳、挂载任意已知 runtime_id | 接入 `star-api-rest` 的 JWT 中间件; 注册改为由已认证设备身份产生 actor; 心跳与挂载改为校验调用方与 owner 一致 |
| 列表不做租户过滤 (`routes/runtime.rs:341-361`) | 跨租户泄露 Runtime 的 ID、主机名、挂载路径 | 以认证得到的 tenant 过滤; 增加跨租户测试 |
| 团队面板注册与心跳发送空 JSON (`runtimeApi.ts:163, 173`) | 与必填字段不符, 按契约会被拒绝; 测试未校验请求体, 故未被发现 | 按 `RegisterRuntimeRequest` 与 `HeartbeatRequest` 发送完整字段; 测试断言请求体 |
| 列表字段映射不一致 (`runtimeApi.ts:128-146` 与 `lib.rs:166-185`) | 主机名、绑定用户、最后心跳、违规数显示为空; 最后心跳显示为 Invalid Date | 后端输出 `hostname`、`bound_user_id`、`last_heartbeat_at`, 或前端按真实字段映射; 统一一份 DTO 契约 |
| 状态词汇三方不一致 (spec 四态, 后端 Online/Offline/Degraded/Maintenance, 前端 registered/online/offline/compromised/revoked) | Degraded 与 Maintenance 在前端被映射为 registered (`runtimeApi.ts:109-125`); 吊销与合规状态无来源 | 由 owner 决定权威词汇 (见 §8 open_items) 并同步三层 |
| `/local-runtime` 无数据源 (FR-38-31) | 页面始终为空, 且无未接入标注 | 页面改为读取同一 REST 数据源, 并补齐加载、空、错误与未接入状态 |
| 三重绑定清单为静态文案 (FR-38-32) | UI 呈现已校验的假象 | 清单改为真实检查结果, 或删除并标注为未接入 |
| 心跳超时没有后台判定 (FR-38-06) | Offline 永远不会出现, 陈旧 Runtime 显示为在线 | 增加定时扫描或读取时计算; 增加跨时间测试 |
| 无吊销、远程停机与对账 (FR-38-09, FR-38-10, FR-38-29) | 设备丢失或被攻破后无法即时切断 | 设计并实现 revoke 与 remote_disable 命令, 写入审计与事件 |
| 无白名单命令与命令范围 (FR-38-11 至 FR-38-13) | 进程端口接受任意命令; 将来接入时存在任意执行风险 | 在接入任何执行路径前, 先引入命令枚举与范围校验, 并以 task_execution 的授权门为唯一入口 |
| 进程与授权库无调用方 (§4.3) | 隔离机制只存在于测试中, 无法保证生产行为 | 由 owner 决定接入路径; 接入时以集成测试覆盖 setsid、Job 与 grant 的完整流程 |
| Windows Job 赋值结果被丢弃, 且在 spawn 之后创建 (`cli_spawn.rs:223-245`) | 子进程可能逃逸 Job 限制; 赋值失败不可见 | 处理赋值返回值; 评估挂起创建后恢复的方式 (设计文档 `spawn_windows.rs:190-192` 已记录该竞态) |
| 普通进程继承宿主环境 (FR-38-26) | 宿主敏感变量泄露给子进程 | 普通路径改为 `env_clear` 加白名单, 与 PTY 路径一致 |
| spawn 路径 cgroup 未生效 (FR-38-21) | 资源限制声明与实际不符 | 将 `apply_linux_spawn` 接入 `cli_spawn`, 或删除未用配置字段 |
| 无事件、无审计、无 PostgreSQL 持久化 (FR-38-27, FR-38-28) | 不可追溯; 重启后 Runtime 全部丢失 | 实现 `local_runtime` 迁移与 RLS, 写入审计与事件, 替换内存仓储 |
| 无 Local Daemon 制品 (FR-38-30) | 无法验证端到端设备侧行为 | 在 spec 允许的范围内建立独立制品; 在此之前明确标注设备侧能力未接入 |
| 无 Filesystem 与凭据隔离 (FR-38-18, FR-38-22) | Agent 可访问 Worktree 之外的文件与凭据 | 设计 OS 级范围强制与 broker 方案, 作为接入执行路径的前置条件 |

## 7. 验收与测试

**已有测试与位置**

| 测试 | 位置 | 断言内容 | 备注 |
|---|---|---|---|
| 领域服务单元测试 (12 个) | `crates/domain-local-runtime/src/lib.rs:1197-1559` | 注册、去重、心跳、超时判定函数、挂载唯一性、卸载、执行上下文、列表过滤、跨租户注册拒绝、心跳读取 | `environment_sanitized` (`lib.rs:1438`) 的名称与断言不符: 只验证环境变量透传, 不验证清洗 |
| REST 端点测试 (6 个) | `crates/star-api-rest/tests/runtime_endpoints.rs:77-297` | 注册-心跳-列表-挂载-心跳流闭环; 按用户过滤; 未知 ID 返回 404; nil tenant 返回 400; 重复设备返回 409 | 使用隔离状态; 不含认证、跨租户与吊销 |
| 路由存在性 (1 项) | `crates/star-api-rest/tests/production_router.rs:82` | 生产组合路由对 `/api/v1/runtime` 返回非 404 | 只证明挂载, 不证明授权 |
| 进程与授权库测试 | `crates/domain-local-runtime/src/*.rs` | 源码中可见约 197 个测试标注 (`#[test]`、`#[tokio::test]`), 其中 Linux 门控 17 (`spawn_linux.rs`)、11 (`unix_session.rs`)、8 (`kill.rs`); macOS 门控 5 (`spawn_macos.rs`); Windows 门控 8 (`spawn_windows.rs`) | 这是源码标注计数, 未运行; 非 Linux 平台上的门控测试状态为 ❓ |
| 任务授权测试 | `crates/domain-local-runtime/src/task_execution.rs:1047-1058` 等 | profile 绑定 fence、签名覆盖 fence、拒绝篡改 | 只测库函数, 不覆盖调用链 |
| 团队面板测试 | `frontend/src/components/team/TeamPanel.test.tsx:89-220` | 以 fetch mock 覆盖降级、成功、注册路径; 降级时注入 seed 行 (`:92`) | 注册测试不校验请求体, 因此未发现 `{}` 契约问题 |
| `/local-runtime` 页面测试 | 无 | 无 | ⬜ |

**已验证的事实 (由测试或代码阅读支持)**: 服务层的 tenant 检查、owner 检查、挂载唯一性与响应状态检查存在于代码中, 其中挂载唯一性与跨租户注册有单测 (`lib.rs:1331`, `lib.rs:1544`); REST 闭环可以在内存中完成; 错误码映射与 HTTP 状态码对应关系有端到端测试覆盖。

**未验证的事实**: 认证与授权在 HTTP 层的效果 (不存在该测试); 租户隔离在 REST 列表上的效果 (不存在该测试); 团队面板注册与心跳在真实后端下的行为 (测试全部 mock fetch); 进程隔离在真实 spawn 下的效果 (无集成测试, 且平台门控测试未运行); Windows Job 的赋值与终止行为 (❓); 任务授权调用链的端到端行为 (无调用方); `/local-runtime` 页面的渲染与空态 (无测试)。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| `docs/specs/domain-local-runtime-spec.md` (seed, 全文) | 职责边界、实体、INV-LR-01 至 INV-LR-10、端口与枚举、权限字符串、事件、RLS、验收场景、错误码表 | 端口名、路径 (`/v1/runtimes/...`)、错误码 (LR-*、SEC-*)、状态词汇、INV 编号均与代码不同; 8 种命令与 7 种观测在代码中不存在 | 以代码为当前状态, 差异逐条记入 §4、§5。设计意图未被代码否定的部分保留为 ⬜ |
| `docs/design/DD-LOCAL-INFRASTRUCTURE-001.md` (seed, §0、§2 与标题) | 隔离原则: 命名空间不构成强隔离; 不可信执行须有 Runtime sandbox, 否则禁用执行; Worktree 桥接须绑定 revision; 不把宿主 daemon 或 hostPath 交给 Agent | 主题为 Host、Multipass 与 K3s 基础设施, 与 Local Runtime 注册表不同; 其 §3 至 §8 未读取 | 功能范围外。仅采纳上述隔离原则作为本功能的约束, 不标记为 ✅ |
| `docs/architecture/domain-local-runtime.md` (概览与不变量) | 11 个模块清单、跨模块不变量 INV-CLI-SPAWN 等 | 声称 "所有 11 模块均已实装", 但模块只在库内、无生产调用方 | 作为库内模块说明采用; 实装状态以代码引用为准, 标 🟡 |
| `docs/rfcs/rfc-019-local-runtime-security-model.md` (状态与决策节) | 六层防御目标: mTLS、Device Identity、命令白名单、Filesystem Scope、Process Scope、Credential Broker | 状态为 Proposed; 代码仅实现 Process Scope 的一部分 | 作为安全设计目标采用, 未实现项标 ⬜ |
| `docs/rfcs/rfc-018-local-runtime-architecture.md` (摘要与决策节) | 方案 C: 独立 Local Daemon、mTLS 与白名单命令 | 无 Daemon 代码 | 作为架构目标采用; 标 ⬜ |
| `docs/plans/plan-018-local-runtime-architecture.md`、`plan-019-local-runtime-security-model.md` (仅标题) | 阶段划分与验收计划 | 正文未核对, 不作为现状依据 | 列入 open_items |
| `docs/poc/poc-016-local-runtime-secure-connection.md`、`poc-030-cross-worktree-isolation.md` (仅标题) | PoC 步骤: PKI 与 mTLS、Filesystem Scope、Env 隔离、Process 隔离、Port 隔离 | 正文未核对; 无 PoC 代码 | 不作为现状依据; 列入 open_items |
| `docs/basic-design.md` (grep 定位第 153、189、342、382、394 行) | 上游定位: 服务端 Port, Local Daemon 不属于本 crate, Local Runtime 不计入 K8s Workload | 与代码命名一致 | 采用 |
| `docs/data-design/ipa-detail/tables/local_runtime_*.md` (4 份, 仅确认存在) | 表结构设计 | 无 SQL 迁移 | 作为 ⬜ 的依据; 未逐表核对字段 |
| `docs/wiki/pgwiki/10-workspace/_crates/crate-domain-local-runtime.md` (仅标题) | 生成的 crate 页 | 派生文档 | 不采用 |
| `docs/features/F13-sandbox.md` (前 30 行) | 沙盒范围与 sandboxd 状态 | 与本功能的执行隔离相邻 | 范围外, 通过引用指向 F13, 不重述 |
| `docs/security-design.md`、`docs/runtime-design.md`、`docs/api-design.md`、`docs/requirements.md` (存在, 未核对) | 上游安全、运行时与接口章节 | 未核对 | 采用 RFC-019 与 spec §7 代替; 列入 open_items |
| `crates/domain-infrastructure`、`crates/infrastructure` (实现未核对) | Multipass 与 K3s 基础设施 | 另一功能域 | 范围外, 不标记状态 |
| `crates/sandboxd`、`/sandbox` 页面 | 沙盒守护进程 | F13 所有 | 范围外 |
| `frontend/src/lib/localFiles.ts`、`crates/star-api-rest/src/workspace_files.rs` | 本地文件夹关联 (只读白名单) | 与运行时无关, 属文件浏览功能 | 范围外 |
| `frontend/src/components/team/TeamPanel.tsx`、`runtimeApi.ts`、`TeamPanel.test.tsx` | 团队面板的实时与降级行为、注册与心跳调用 | 与后端契约存在不一致 (§6) | 作为代码证据采用 |
| `crates/star-api-rest/src/routes/runtime.rs`、`crates/domain-local-runtime/src/lib.rs` | 当前端点与领域实现 | 为当前状态的主要依据 | 采用 |

## open_items

- Runtime 状态词汇的权威来源需要 owner 决定: 上游 spec 的 Pending、Active、Revoked、Disabled, 后端的 Online、Offline、Degraded、Maintenance, 前端的 registered、online、offline、compromised、revoked 三者互不一致。
- 进程与授权库何时接入生产路径、由哪个功能负责接入, 以及 nonce 账本的持久化边界, 需要 owner 决定; 当前没有任何调用方。
- `docs/design/DD-LOCAL-INFRASTRUCTURE-001.md` 的 Multipass 与 K3s 内容在 pin 处没有对应的功能文档; 本文档只保留其隔离原则。
- `docs/security-design.md`、`docs/runtime-design.md`、`docs/api-design.md` 的 Local Runtime 章节未核对; 它们是否修改了 RFC-019 或 spec 所述的目标态, 当前依据无法判定。
- 平台门控测试 (Linux、macOS、Windows) 是否在 CI 中执行未核对 (CI 配置未纳入核对范围); Windows Job 的真实行为属 ❓。
- `/local-runtime` 页面与团队面板应共用哪个数据源, 以及 store 中旧 localStorage 行是否残留, 需要浏览器与产品侧确认。
- 团队面板注册与心跳的 `{}` 请求体是否会被后端拒绝, 目前仅按类型推断 (无运行验证), 需要运行时确认。
