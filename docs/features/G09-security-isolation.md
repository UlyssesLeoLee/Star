# G09 安全、沙盒与隔离

> 状态摘要: 沙盒守护进程的 gRPC 会话、超时回收、JSONL 与 PostgreSQL 审计、Windows Job Objects 限额与提权工具拦截已实现，降级路径已改为 fail-closed 阻断；网络与文件系统维在运行路径上仍只审计。身份侧 Google OIDC 登录、管理员门禁与业务接口 scope 鉴权可用，设备吊销检查与画布 SSE 撤销关闭已接入运行路径；设备注册与吊销端点未挂载到生产组合，租户、权限、统一审计与本地运行时的领域逻辑仍为内存实现且无生产调用方。

> 代码基线: 68ac4b8f; 核对方法: git reads at the baseline (paths and grep); 核对日期 2026-12-01.

## 1. 目标与边界

### 1.1 目标

为子代理、任务卡 CLI 与宿主侧子进程提供受控执行环境：限制内存、CPU、进程数，限制网络出站与文件系统访问，记录审计事实；为用户与设备提供统一的认证、租户边界与授权判定；使设备撤销即时生效，使本地运行时的 Worktree 挂载与任务执行只能发生在已绑定的租户、用户与设备之内。

### 1.2 范围内 / 范围外

| 范围 | 内容 | 基线证据 |
|---|---|---|
| 范围内 | sandboxd 守护进程：gRPC 服务、四维策略、三平台后端、审计、指标、健康检查、Rust 客户端与 fail-closed 阻断 | crates/sandboxd/src/lib.rs:1-40；crates/sandboxd/src/client.rs:36-37 |
| 范围内 | /sandbox 页面及 argo、sandtree 门面端点 | frontend/src/app/(app)/sandbox/page.tsx:105-106；crates/star-api-rest/src/lib.rs:283-286 |
| 范围内 | Python 子进程软约束包装器（SANDBOX-001），作为守护进程之外的子进程隔离层 | scripts/automation/guardian/sandbox.py:1-20；scripts/automation/dispatcher.py:75-85 |
| 范围内（相邻） | agent 工具 RunCmd 的命令 deny-list 执行器，与 sandboxd 无关联 | crates/agent-bridge/src/sandbox.rs:94-115 |
| 范围内 | 用户与设备身份、租户与权限的领域模型及 REST 入口：Google OIDC 登录、JWT、管理员门禁、设备绑定与吊销、scope 鉴权 | crates/star-api-rest/src/auth/google.rs:251、410-427；crates/star-api-rest/src/group_api.rs:779-788 |
| 范围内 | 统一审计领域 crate、各业务域 owner-local 审计表、onboarding 失败审计链路与 /audit 页面 | crates/domain-audit/src/lib.rs:799-819；frontend/src/app/audit/page.tsx:10-106 |
| 范围内 | 本地运行时注册、心跳、Worktree 挂载、进程与任务执行库、/local-runtime 页面 | crates/domain-local-runtime/src/lib.rs:166-335；crates/star-api-rest/src/routes/runtime.rs:102-111 |
| 范围内 | 设备 enrollment、撤销、授权码与 refresh 原子消费、撤权 Outbox、Collaboration Inbox、Canvas SSE 撤销关闭 | crates/star-api-rest/src/auth/oauth/device_enrollment.rs:83-88；crates/star-api-rest/src/group_api/canvas_event_stream.rs:72 |
| 范围外 | 运行时构建沙箱（direct、container、microvm） | 不属于 SRS-SANDBOX-001 与 SRS-SANDBOX-002 的范围 |
| 范围外 | 多租户下的 TLS 与 mTLS、K8s 部署、AI 行为审计、凭据保险库（本组只记录其缺口） | crates/sandboxd/src/server.rs（无拦截器） |
| 范围外 | API Key 与凭据管理页面、/settings 本身、Worktree 状态机、画布元素与版本历史、远程桌面与远程终端 | 归属各自功能文档，本组只记录其对安全边界的依赖 |
| 范围外 | 协作载荷加密与 KMS（crates/domain-kms 的 TranscriptEnvelopeProtector） | 本组不评估其状态 |

## 2. 用户与场景

| 角色 | 主要场景 | 现状 |
|---|---|---|
| 子代理与任务卡 CLI 调用方 | 在隔离 session 中执行命令，超时被终止，守护进程不可用时阻断而非降级 | 🟡 Rust 客户端可调用 gRPC（crates/sandboxd/src/client.rs:111-237）；dispatcher 默认仍经 SANDBOX-001 包装器（scripts/automation/dispatcher.py:205-206） |
| agent 工具调用方 | 通过 RunCmd 执行 shell，危险命令被拒绝 | 🟡 子串匹配 deny-list（crates/agent-bridge/src/sandbox.rs:94-115），无资源或网络隔离 |
| 宿主管理员 | 启动守护进程，查看 /healthz 与 /metrics | 🟡 启动入口与端点存在（crates/sandboxd/src/bin/sandboxd.rs；crates/sandboxd/src/health.rs:39-40）；仓库内无系统服务单元 |
| 项目负责人 | 在 /sandbox 查看资源、登记实体机、开设 Worktree | 🟡 资源为常量，登记为本地状态，开设 Worktree 已接入 store（frontend/src/app/(app)/sandbox/page.tsx:128-153） |
| 普通登录用户 | 使用 Google 账号登录并查看自身身份 | ✅ 登录可用，角色为 user（crates/star-api-rest/src/auth/google.rs:265-271） |
| 平台管理员 | 由配置邮箱获得 admin 角色，进入 /admin 查看认证服务状态 | ✅ 登录与门禁可用（crates/star-api-rest/src/auth/google.rs:410-427） |
| 设备（本地运行环境、CLI） | 调用共享写接口时携带设备上下文，被吊销后被拒绝 | 🟡 吊销检查已接入提取器（crates/star-api-rest/src/auth/oauth/middleware.rs:253-276）；注册与吊销端点未挂载到生产组合 |
| 租户管理员 | 查看租户列表、修改 SecurityPolicy、查看租户下全部本地运行时 | 🟡 领域服务存在，无 REST 路由；前端 store 为空数组 |
| 安全审计人员 | 查询审计事件、导出审计、查看 AI 代理会话的必答问题 | 🟡 领域层为内存实现；统一审计表与 REST 入口缺失 |
| 合规官 | 导出审计用于外部审计 | ⬜ 无导出 worker、无文件生成（crates/domain-audit/src/lib.rs:1199-1228 仅创建 Pending） |
| 系统（onboarding） | LLM key 连续测试失败后写入审计 | 🟡 前端写入与 localStorage 回落存在，后端端点缺失 |

## 3. 需求

优先级约定: P0 = 安全边界或门禁，缺失即整体无法成立；P1 = 主流程；P2 = 增强或后续。状态标记只表示基线现状。

### 3.1 沙盒守护进程（sandboxd）

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-09-01 | 守护进程独立运行，支持 SIGTERM 与 ctrl_c 优雅停机 | P0 | 🟡 入口与停机存在；系统服务单元缺失 | crates/sandboxd/src/bin/sandboxd.rs；crates/sandboxd/src/orchestrator.rs:584-586（shutdown）；crates/sandboxd/src/server.rs:178-225；仓库内无 systemd、launchd 或 Windows Service 单元文件（docs/deployment/ULYS-156-NFR-ORCA-001-SYSTEMD-CGROUP.md 为说明文档） |
| FR-09-02 | YAML 配置加载与校验，文件缺失时回退默认值 | P0 | 🟡 加载与校验存在；随仓库的样例配置是否可解析 ❓；多数字段无读取点（见 FR-09-40） | crates/sandboxd/src/config.rs:282-284（校验）；crates/sandboxd/config/sandboxd.yaml |
| FR-09-03 | 健康检查 GET /healthz，返回 status、uptime_sec、sessions_active、sessions_total、version | P1 | ✅ 默认 HTTP 端口为 50052，与 SRS 文字中的 50051 不一致（见 §6） | crates/sandboxd/src/health.rs:8、39-40、56；crates/sandboxd/src/config.rs:173 |
| FR-09-04 | Prometheus 指标 GET /metrics | P1 | 🟡 指标族已注册；网络与文件系统违规计数无运行时来源 | crates/sandboxd/src/health.rs:40；crates/sandboxd/src/backend/mod.rs:379-387（仅 cwd 审计） |
| FR-09-05 | session 池，默认 100 并发，超限以容量错误拒绝 | P0 | 🟡 容量上限与拒绝错误存在；FIFO、LRU 回收与同策略复用未实现 | crates/sandboxd/src/config.rs:174、277-279；crates/sandboxd/src/error.rs:69、103（CapacityExceeded）；crates/sandboxd/src/orchestrator.rs:177 |
| FR-09-06 | 停机期间拒绝新 session，宽限期 30 秒，强制销毁残留 | P0 | 🟡 拒绝路径存在；拒绝以 Internal 错误返回并映射为 FAILED，而非 UNAVAILABLE；停机日志未持久化 | crates/sandboxd/src/orchestrator.rs:266（shutting_down 检查）、534、561、584-586；crates/sandboxd/src/server.rs:73-77 |
| FR-09-07 | session 默认 1800 秒超时，后台每 30 秒扫描并强制销毁 | P0 | ✅ | crates/sandboxd/src/orchestrator.rs:557（30 秒扫描间隔）、576（session_timeout 销毁）；crates/sandboxd/proto/sandboxd.proto:29（默认 1800s） |
| FR-09-08 | SandboxService 四个 RPC：CreateSession、RunCommand、DestroySession、StreamLogs | P0 | ✅ | crates/sandboxd/proto/sandboxd.proto:8-20；crates/sandboxd/src/server.rs:43、82、118、149 |
| FR-09-09 | CreateSession 失败以 FAILED 与 error 字段返回，不抛 gRPC 错误 | P0 | ✅ 延迟目标 p50、p99 未经基准验证 ❓ | crates/sandboxd/proto/sandboxd.proto:33-36；crates/sandboxd/src/server.rs:43-79 |
| FR-09-10 | RunCommand 拒绝空 argv；session 不存在时返回 NOT_FOUND | P0 | ✅ | crates/sandboxd/src/server.rs:97-99、112 |
| FR-09-11 | DestroySession 级联 kill 并回收隔离，返回 DESTROYED 或 NOT_FOUND | P0 | 🟡 Windows 经 Job 释放实现级联 kill；Linux 与 macOS 回收为 best-effort；销毁路径审计错误处理的行号 ❓ | crates/sandboxd/src/backend/windows.rs:208-219；crates/sandboxd/src/backend/linux.rs:284-298；crates/sandboxd/src/backend/macos.rs:220-223 |
| FR-09-12 | StreamLogs：1000 条环形缓冲、按 offset 重放、实时推送 | P1 | 🟡 运行时只推送 ProcessStart 与 ProcessExit；proto 定义的八类事件中六类无生产来源 | crates/sandboxd/src/orchestrator.rs:65-126（环形缓冲）、396、408、424、430；crates/sandboxd/proto/sandboxd.proto:117-125 |
| FR-09-13 | 监听 127.0.0.1，端口可配 | P1 | 🟡 地址固定为 127.0.0.1；端口冲突探测、UDS 与命名管道未实现 | crates/sandboxd/src/config.rs:172-173（端口默认值）；地址绑定行号 ❓ |
| FR-09-14 | TLS、mTLS 与 gRPC 鉴权 | P2 | ⬜ gRPC 无拦截器与鉴权代码，本机任一可连接 127.0.0.1 的进程可创建 session | crates/sandboxd/src/server.rs（全文无 interceptor 或 auth 代码） |
| FR-09-15 | 资源维：内存、CPU、进程数限额，父进程退出级联 | P0 | 🟡 Job 关闭时级联 kill 已实现；内存为 best-effort；CPU 仅映射为优先级类；进程数未设限；Linux 写入失败被忽略；macOS 仅审计 | crates/sandboxd/src/backend/windows.rs:49-65、73-79、130-139、210-217；crates/sandboxd/src/backend/linux.rs:313-326；crates/sandboxd/src/backend/macos.rs:165-171 |
| FR-09-16 | 网络维：域名与 IP allowlist 决策，命中非白名单时阻断、RST 与审计 | P0 | 🟡 决策函数存在，运行路径无调用；Linux 仅放行 CIDR；域名未解析为 IP；Windows 与 macOS 不做域名控制；RST 与违规审计未实现 | crates/sandboxd/src/policy/network.rs:101-142；crates/sandboxd/src/backend/linux.rs:57-65；crates/sandboxd/src/backend/macos.rs:40-58；crates/sandboxd/src/backend/windows.rs:161-165 |
| FR-09-17 | 文件系统维：路径 allowlist（glob，最长匹配）、越界阻断与审计 | P0 | 🟡 决策函数存在；运行路径只审计 cwd；Linux mount namespace 与 macOS subpath 规则存在；Windows AppContainer 未实现 | crates/sandboxd/src/policy/fs.rs:118-140；crates/sandboxd/src/backend/mod.rs:379-387；crates/sandboxd/src/backend/linux.rs:99-112、131-141；crates/sandboxd/src/backend/macos.rs:64-89；crates/sandboxd/src/backend/windows.rs:166-170 |
| FR-09-18 | 能力维：拦截提权工具（sudo、runas、psexec、gsudo、doas、su、setcap、getcap、regini） | P0 | ✅ 按可执行文件基名匹配，是名称匹配而非内核约束 | crates/sandboxd/src/backend/mod.rs:357-369；调用于 crates/sandboxd/src/backend/windows.rs:189-191、linux.rs:267-269、macos.rs:203-205 |
| FR-09-19 | 能力维（Linux）：capsh 的 DropAll、AllowNetBindService、Custom 三种模式 | P0 | 🟡 包装 argv 已生成；依赖目标主机安装 capsh；未在 Linux 验证 | crates/sandboxd/src/backend/linux.rs:67-93、142 |
| FR-09-20 | 能力维（Windows 与 macOS）：token 权限调整 | P0 | ⬜ 仅有 spawn 前拦截，无 token 调整代码 | crates/sandboxd/src/backend/windows.rs:171-175；crates/sandboxd/src/backend/macos.rs:182-186 |
| FR-09-21 | 后端工厂按编译目标选择 Windows、Linux 或 macOS 后端 | P0 | 🟡 工厂存在；Linux 与 macOS 模块只在对应平台编译 | crates/sandboxd/src/backend/mod.rs:26-31、187-211 |
| FR-09-22 | CreateSession 时策略校验 fail-fast 并冻结快照 | P0 | ✅ | crates/sandboxd/src/policy/mod.rs:99-125；crates/sandboxd/src/orchestrator.rs:272 |
| FR-09-23 | 五域策略模板：admin 放宽，其余四域标准默认 | P2 | 🟡 模板函数存在，无调用点 | crates/sandboxd/src/policy/mod.rs:49-91 |
| FR-09-24 | 命令超时终止子进程，返回码 124 | P1 | ✅ | crates/sandboxd/src/backend/mod.rs:255-297、339-343 |
| FR-09-25 | 策略命中以 hit_violations 返回，命中不阻断 | P0 | 🟡 超时与 cwd 审计进入 hit_violations；能力拦截以错误返回；网络违规不产生 | crates/sandboxd/src/server.rs:82-115；crates/sandboxd/src/backend/mod.rs:339-343、376-387；crates/sandboxd/src/backend/windows.rs:189-191 |
| FR-09-26 | 守护进程不可用时以 fail-closed 阻断，不降级执行 | P0 | ✅ 产品路径：连接、CreateSession、RunCommand 任一步失败即返回 blocked；降级结果字段保留但恒为 false | crates/sandboxd/src/client.rs:36-37（旧 fail-open 规格已废弃）、78-92、278-291（connect 失败 BLOCK）、293-300 |
| FR-09-27 | 配置字段 root_session_notify（降级事件 500 毫秒内通知 root session） | P1 | 🗑 随 fail-open 降级路径一并退役；字段仍定义但无读取点 | crates/sandboxd/src/config.rs:143（字段）；crates/sandboxd/src/client.rs:36-37（降级路径退役） |
| FR-09-28 | 审计 JSONL 追加写，11 个业务字段 | P0 | ✅ 写入可用；违规结构列恒为 NULL（PostgreSQL 侧） | crates/sandboxd/src/audit.rs:133-137、155-192；crates/sandboxd/migrations/003_sandbox_audit.sql:5-30 |
| FR-09-29 | 审计 PostgreSQL 写入 sandbox_session 与 sandbox_audit，写前注入 RLS 三元组 | P0 | 🟡 注入与插入存在；生命周期事件与主键的冲突未经 PG 验证 ❓ | crates/sandboxd/src/audit.rs:236-241（set_config）、246（INSERT sandbox_session）、265（INSERT sandbox_audit）；crates/sandboxd/migrations/001_sandbox_session.sql:12 |
| FR-09-30 | 审计写失败 fail-closed：创建与启动路径阻断，运行路径传播错误 | P0 | 🟡 创建路径（orchestrator.rs:291-303）与 ProcessStart、ProcessExit 路径（orchestrator.rs:405、432，以 `?` 传播）已 fail-closed；销毁路径审计错误处理 ❓（与 FR-09-11 同） | crates/sandboxd/src/orchestrator.rs:291-303、391-405、419-432；crates/sandboxd/src/bin/sandboxd.rs（启动路径） |
| FR-09-31 | 审计保留 90 天 | P2 | ⬜ 配置字段与校验存在，无清理代码 | crates/sandboxd/src/config.rs:128、238、282-284 |
| FR-09-32 | 环境变量只记录 KEY，不记录值 | P0 | ✅ | crates/sandboxd/src/backend/mod.rs:57-63（env_keys）、230-234；crates/sandboxd/src/orchestrator.rs:391-396（注释：env 仅 KEY 名） |
| FR-09-33 | 数据模型四表按 W/T/M 分类，RLS 必携列 | P0 | 🟡 四表迁移存在；sandbox_policy 与 sandbox_capability 无写入；RLS 只比较 tenant_id 与 workspace_id；无 REVOKE 与触发器约束 append-only | crates/sandboxd/migrations/005_rls_policies.sql:6-24 |
| FR-09-34 | 能力字典 52 项（Linux 41、Windows 8、macOS 3） | P2 | 🟡 字典在内存中，未写入 sandbox_capability 表 | crates/sandboxd/src/policy/capability.rs:100、389-441 |
| FR-09-35 | Python 子进程软约束包装器（SANDBOX-001）：Windows Job Objects 限额，不可用时 fail-open | P1 | 🟡 包装器与 dispatcher 集成存在；网络与文件系统维未实装 | scripts/automation/guardian/sandbox.py:61-191；scripts/automation/dispatcher.py:75-85、205-206（默认 use_sandbox 为 True） |
| FR-09-36 | dispatcher 切换为 sandboxd gRPC 客户端 | P0 | ⬜ dispatcher 无 grpc 引用，仍使用 SANDBOX-001 包装器 | scripts/automation/dispatcher.py（基线 grep 无 grpc 命中） |
| FR-09-37 | mavis desktop 与 star-mcp 作为 Rust 客户端接入 | P0 | ⬜ 仓库内无 crate 依赖 sandboxd | Cargo.toml:65（workspace 成员）；crates/*/Cargo.toml 中无 sandboxd 依赖 |
| FR-09-38 | session 的 actor 注入 ARG Edge | P2 | ⬜ actor 来自配置，注释标注为未来注入 | crates/sandboxd/src/orchestrator.rs:155-156；crates/sandboxd/src/config.rs:143-164 |
| FR-09-39 | 复用 star-telemetry、star-pg-adapter、star-eventbus | P2 | ⬜ 直接依赖 prometheus 与 sqlx | crates/sandboxd/Cargo.toml:42、56 |
| FR-09-40 | 配置 isolation、failover、observability 字段生效 | P1 | 🟡 server、actor、审计文件与 PG 地址有读取点；isolation、failover、prometheus_enabled、audit_log_retention_days 无读取点 | crates/sandboxd/src/config.rs:122、128、143（字段定义）；crates/sandboxd/src/bin/sandboxd.rs（基线 grep 未见上述字段） |
| FR-09-41 | 单元、集成与端到端测试 | P1 | 🟡 测试文件存在，未在本核对中执行 | §7（crates/sandboxd/tests/） |
| FR-09-42 | 性能基准 NFR-P-1 至 NFR-P-5 | P1 | ⬜ crates/sandboxd 中无 benches 目录 | crates/sandboxd（基线目录列表无 benches） |
| FR-09-43 | 实施报告 docs/reports/PHASE-SANDBOX-002-IMPL-REPORT.md | P1 | ⬜ 基线 docs/reports 中无该文件 | docs/reports（基线目录列表） |
| FR-09-44 | 命令 deny-list：子串匹配，拒绝危险命令（agent 工具路径） | P2 | ✅ 与 sandboxd 无关联 | crates/agent-bridge/src/sandbox.rs:94-115；crates/agent-bridge/src/tool.rs:125-132 |
| FR-09-45 | RunCmd 超时终止子进程 | P2 | ⬜ 超时分支不终止子进程，也未设置 kill_on_drop | crates/agent-bridge/src/sandbox.rs:154-184 |
| FR-09-46 | NEMA 解释器插件 worker 宿主：digest 校验后以受限 4 维 session 启动，请求与响应经文件摆渡，不经 shell | P0 | 🟡 digest 校验、受限策略与文件摆渡存在；v0.1 下 network、fs、capability 三维为 PolicyAuditOnly；插件运行入口与调用方 ❓ | crates/sandboxd/src/nema_worker.rs:1-40（模块说明与 worker 契约）、53（资源预算）；crates/sandboxd/src/lib.rs（pub mod nema_worker） |

### 3.2 身份、租户与权限

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-09-47 | Google ID token 经 JWKS 验签后换取 Star JWT，要求 email_verified 为 true | P0 | ✅ | crates/star-api-rest/src/auth/google.rs:251（email_verified 检查）；crates/star-api-rest/src/auth/google.rs:295-334（login_handler） |
| FR-09-48 | 当前身份回显 GET /api/v1/auth/me | P1 | ✅ | crates/star-api-rest/src/auth/google.rs:399-407（me_handler）、432-437（路由） |
| FR-09-49 | 管理后台状态 GET /api/v1/admin/status 仅 admin 角色可读 | P0 | ✅ | crates/star-api-rest/src/auth/google.rs:410-427；crates/star-api-rest/src/auth/google.rs:414（require_role） |
| FR-09-50 | 管理员由配置邮箱判定，比较不区分大小写 | P1 | ✅ | crates/star-api-rest/src/auth/google.rs:82、103-106、265-271 |
| FR-09-51 | Tenant 由 domain-tenant 颁发（UUIDv7），用户归属真实租户 | P0 | 🟡 Google 用户全部落到占位租户；domain-tenant 仅内存服务；UUIDv7 生成 ❓ | crates/star-api-rest/src/auth/google.rs:66、73-74、312；crates/domain-tenant/src/lib.rs |
| FR-09-52 | JWT 携带非空 tenant_id claim | P0 | ✅ | crates/star-api-rest/src/auth/google.rs:364；crates/star-api-rest/src/auth/oauth/middleware.rs:192、246 |
| FR-09-53 | 请求 X-Tenant-Id 与 JWT tenant_id 必须一致 | P0 | ⬜ 服务端无 X-Tenant-Id 引用 | crates/star-api-rest/src（基线 grep 无命中） |
| FR-09-54 | 设备注册：challenge 与 proof-of-possession enrollment | P1 | 🟡 端点定义存在；仅 build_oauth_router 挂载，生产组合 build_production_app 未挂载 | crates/star-api-rest/src/auth/oauth/device_enrollment.rs:83-88；crates/star-api-rest/src/lib.rs:386-402、403-404（build_router_with_oauth）、230-254（生产组合） |
| FR-09-55 | 设备绑定三重绑定 tenant、user、project | P0 | 🟡 持久化表无 project 列；领域 DeviceBinding 含 project_id，无持久化路径 | db/migrations/2026-10-28-w16-device-auth.sql（oauth_device_bindings）；crates/domain-identity/src/lib.rs |
| FR-09-56 | 吊销设备后，其设备上下文的请求立即被拒绝 | P0 | ✅ | crates/star-api-rest/src/auth/oauth/middleware.rs:253-276（is_active 为假时返回 device binding revoked，:274）；crates/star-pg-adapter/src/repository/device_bindings.rs:310-330（status='active' AND revoked_at IS NULL）；crates/star-api-rest/src/group_api.rs:791（resolve_worktree_context） |
| FR-09-57 | 设备吊销端点 POST /oauth/device/{device_id}/revoke | P0 | 🟡 路由与存储实现存在；生产组合未挂载 | crates/star-api-rest/src/auth/oauth/device_enrollment.rs:87、240-256；crates/star-pg-adapter/src/repository/device_bindings.rs:341-377 |
| FR-09-58 | Credential 不存明文，采用 Argon2id 哈希或 Credential Broker | P0 | ⬜ 无 argon2 引用；OAuth client secret 为占位比对 | crates/star-api-rest/src/auth/oauth/handlers.rs:314（注释：hash 比对 placeholder） |
| FR-09-59 | MFA：TOTP 验证，amr 含 mfa:* | P1 | ⬜ 仅有 mfa_enabled 字段，无验证逻辑 | crates/domain-identity/src/lib.rs:106（字段）、609（默认 false） |
| FR-09-60 | 密码登录、logout、受保护动作需要 2FA | P0 | ⬜ 生产登录路径仅 Google；OAuth token 端点未挂载 | crates/star-api-rest/src/lib.rs:230-254（生产组合） |
| FR-09-61 | 用户创建与邀请：新用户进入 Invited 状态 | P1 | 🟡 UserStatus::Invited 定义存在；无 REST 路由 | crates/domain-identity/src/lib.rs（UserStatus） |
| FR-09-62 | 短期 Session 实体 | P2 | ⬜ 会话为无状态 JWT，无 Session 实体 | crates/star-api-rest/src/auth/mod.rs（Claims） |
| FR-09-63 | Device 状态 Active、Revoked、Pending | P1 | 🟡 持久化只使用 active 与 revoked；Pending 无对应 | crates/star-pg-adapter/src/repository/device_bindings.rs:86、326、355 |
| FR-09-64 | Tenant 状态迁移，非法迁移拒绝 | P1 | 🟡 内存服务的 suspend、reactivate 命令存在；无 REST 路由；合法性校验 ❓ | crates/domain-tenant/src/lib.rs |
| FR-09-65 | SecurityPolicy 替换需 7 天冷却 | P1 | ⬜ 无冷却逻辑 | crates/domain-tenant/src/lib.rs（基线无冷却相关代码） |
| FR-09-66 | ProviderDataBoundary 在 no_code_upload=true 时拒绝 Code 类数据 | P1 | 🟡 字段与枚举存在；注册命令未调用校验 ❓ | crates/domain-tenant/src/lib.rs |
| FR-09-67 | TenantUsageReport | P2 | ⬜ 查询端口无 usage 方法 | crates/domain-tenant/src/lib.rs |
| FR-09-68 | 跨租户访问拒绝并写审计 | P0 | 🟡 CrossTenantDenied 在内存服务中产生；REST 层错误码映射 ❓ | crates/domain-identity/src/lib.rs；crates/domain-permission/src/lib.rs |
| FR-09-69 | 行级隔离（tenant_id，RLS） | P0 | 🟡 请求路径设置 app.tenant_id；逐表 RLS 策略核对未完成 | crates/star-api-rest/src/group_api.rs:734-744（set_tenant）；db/migrations/2026-09-29-worktree-group-phase-2b.sql；db/migrations/2026-10-28-w16-device-auth.sql |
| FR-09-70 | 系统 Role 固定集合，租户不可覆盖 | P0 | 🟡 固定枚举存在；无自定义 Role 命令 | crates/domain-permission/src/lib.rs（Role：TenantAdmin、ProjectAdmin、Developer、Viewer、Agent） |
| FR-09-71 | PermissionScheme 与角色绑定：创建方案、授予与撤销、配置规则 | P1 | 🟡 命令端口与内存实现存在；无 REST 路由 | crates/domain-permission/src/lib.rs |
| FR-09-72 | 授权判定 check 与 decide 在应用层执行 | P0 | 🟡 方法存在；仓库内无 crate 外调用方；REST 层实际授权方式见 FR-09-75 | crates/domain-permission/src/lib.rs |
| FR-09-73 | Agent 角色指派与启动校验 | P1 | ⬜ Role::Agent 存在；assign_agent_role 与启动校验无实现 | crates/domain-permission/src/lib.rs |
| FR-09-74 | 受保护动作（pr:merge 等）需要 2FA | P0 | ⬜ 无 MFA 逻辑（见 FR-09-59） | 基线无对应代码 |
| FR-09-75 | 业务接口按 JWT scope 做精确 token 匹配，不足返回 403 | P0 | ✅ | crates/star-api-rest/src/group_api.rs:779-788（require_scope）；crates/star-api-rest/src/group_api.rs:797（worktree:read） |
| FR-09-76 | Google 会话携带项目成员资格（projects claim） | P0 | 🟡 Claims 字段存在；Google 路径传入空集 | crates/star-api-rest/src/auth/mod.rs（Claims）；crates/star-api-rest/src/auth/google.rs:307-318（issue_provider_token） |
| FR-09-77 | 身份领域事件经 outbox 发布 | P2 | 🟡 identity_device_outbox 表 DDL 存在；生产者未接线 | db/migrations/2026-11-14-w17-device-outbox-inbox.sql；crates/star-api-rest/src/device_outbox/mod.rs（仅再导出） |
| FR-09-78 | 成员、租户、权限表格展示真实数据；未接通时显示未接入状态 | P1 | 🟡 store 初始为空，无写入方；页面无未接入提示 | frontend/src/lib/store.ts:404-411（tenants、identities、permissionSchemes、permissionRules 初始为空数组） |

### 3.3 审计与合规

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-09-79 | 审计事件实体：tenant_id、actor、action、resource、before/after、cross_tenant、immutable_hash、occurred_at；只追加 | P0 | 🟡 实体存在（12 字段）；FIELD_COUNT 常量为 11；仅内存存储；缺 trace_id | crates/domain-audit/src/lib.rs:261-288、292、907-911 |
| FR-09-80 | 写入端口：普通记录、跨租户尝试记录、AI 元数据记录 | P0 | 🟡 AuditRecorder 存在，唯一实现为内存；无生产调用方 | crates/domain-audit/src/lib.rs:799-819、984-1128；Cargo.toml 与 crates/*/Cargo.toml 中无其他 crate 依赖 domain-audit |
| FR-09-81 | INV-AU-01 只追加：领域层不暴露更新与删除；数据库角色 REVOKE UPDATE、DELETE | P0 | 🟡 领域端口无 update、delete；迁移中无 REVOKE | crates/domain-audit/src/lib.rs:799-819、873-900；见 FR-09-100 |
| FR-09-82 | INV-AU-02：AI 元数据覆盖 9 个必答问题并完整性校验 | P0 | 🟡 字段齐备；校验只检查 agent_session_id、agent_id、时间顺序与两个 64 位哈希；context_packet_id、change_set_id、approver_user_id 为 Option，与 spec 的必填不一致 | crates/domain-audit/src/lib.rs:296-340、344-358、305-321 |
| FR-09-83 | INV-AU-03：跨租户访问 100% 记录（包括被拒绝的读取） | P0 | 🟡 跨租户写入标记 cross_tenant=true；读取被拒绝时不写审计；自动触发的调用方缺失 | crates/domain-audit/src/lib.rs:1029-1078（标记 :1052）、1139-1141、1172-1174、1185-1187 |
| FR-09-84 | INV-AU-04：敏感 Prompt、Code 不进入普通审计，只存哈希与对象引用 | P0 | 🟡 AI 元数据只存哈希与引用；敏感性检查仅覆盖键名 prompt 且长度超 256 的值，未覆盖 response 与 code | crates/domain-audit/src/lib.rs:328-335、504-526 |
| FR-09-85 | INV-AU-05：审计保留 7 年，按月分区 | P1 | ⬜ retention 字段赋值后无读取方；分区 DDL 不在迁移目录中 | crates/domain-audit/src/lib.rs:913、926、978；db/migrations（基线无 audit_event CREATE TABLE） |
| FR-09-86 | INV-AU-06：AI 元数据默认保留 90 天，可由请求覆盖 | P1 | 🟡 默认 90 天计算存在；过期清理缺失（见 FR-09-95） | crates/domain-audit/src/lib.rs:1088-1092（测试 :1397） |
| FR-09-87 | INV-AU-07：查询与导出仅限授权角色，保证租户隔离 | P0 | 🟡 读取要求 audit_reader 或平台管理员；导出要求 audit_exporter；spec 中的 tenant_admin、compliance_officer、tenant_auditor 常量未被检查引用 | crates/domain-audit/src/lib.rs:951-962、201-208 |
| FR-09-88 | 审计事件列表与详情：租户过滤、分页、按 action 与时间范围过滤 | P0 | 🟡 领域查询存在（limit、offset、action、since、until）；无 HTTP 路由 | crates/domain-audit/src/lib.rs:700-727、1132-1176 |
| FR-09-89 | AI 审计列表与 AI 审计报告（回答 9 个问题） | P1 | 🟡 list_ai_audit 存在；get_ai_audit_report 未在端口中声明 | crates/domain-audit/src/lib.rs:1178-1197、873-900 |
| FR-09-90 | 导出为异步 Job（CSV、Parquet；Pending、Running、Completed、Failed；下载链接） | P1 | 🟡 只创建 Pending Job；无 worker、无文件生成、无通知；Running、Completed、Failed 无设置点 | crates/domain-audit/src/lib.rs:367-421、1199-1228 |
| FR-09-91 | 错误码与 HTTP 映射（SEC-001、SEC-007、AU-001 至 AU-004） | P1 | 🟡 AuditError 五个变体与 AUDIT_* 码字符串存在；无 HTTP 映射；AU-003、AU-004 无产生点 | crates/domain-audit/src/lib.rs:216-244 |
| FR-09-92 | 领域事件发布 star.events.audit.*.v1，经 NATS 分发 | P2 | 🟡 事件经进程内通道发送；NATS 发布与订阅未实现 | crates/domain-audit/src/lib.rs:653-658、911、1021、1070 |
| FR-09-93 | onboarding 连续 5 次测试失败后写入审计（action onboarding.test_key.failed，actor 为 system） | P1 | 🟡 前端在第 5 次失败时触发写入并回落 localStorage；后端持久化缺失 | frontend/src/lib/onboarding/retry.ts:186-189（触发）、199-226（写入）、228-254（回落）；crates/domain-audit/src/lib.rs:821-870（RecordOnboardingFailedCommand） |
| FR-09-94 | 审计页展示事件流，支持分类过滤与 AI 过滤，显示哈希链列 | P1 | 🟡 页面文件存在；路由被重定向遮蔽；数据源为空 | frontend/src/app/audit/page.tsx:10-106；frontend/src/lib/redirects.ts:111（/audit 重定向到 /inbox?type=audit）；frontend/src/lib/store.ts:449 |
| FR-09-95 | AI 内容保留期到期物理删除，并写入 ai_retention_purged 审计 | P2 | ⬜ 变体存在，无产生方；无清理 worker | crates/domain-audit/src/lib.rs:143-144 |
| FR-09-96 | 每条记录带不可篡改摘要 immutable_hash（64 位十六进制） | P1 | 🟡 摘要使用标准库 DefaultHasher 并填充为 64 位；代码注释自述为演示用，生产应使用 SHA-256 | crates/domain-audit/src/lib.rs:544-587、468-486 |
| FR-09-97 | 哈希链（prev_hash 串接，检测删除与篡改） | P2 | ⬜ 领域实体无 prev_hash；前端类型声明无数据源 | crates/domain-audit/src/lib.rs:261-288；frontend/src/types/ids.ts:978-979 |
| FR-09-98 | 业务域写操作的 owner-local 审计留痕（各域自有表） | P1 | ✅ 已在写路径落库，未汇入 domain-audit | crates/star-api-rest/src/group_api/worktrees.rs:709-716（multica.worktree_management_audit）；crates/star-api-rest/src/group_api/hook_policies.rs:2188-2202；crates/star-api-rest/src/group_api/scoped_chat_store.rs:319、405 |
| FR-09-99 | 请求级审计中间件，每个请求写入 T 类审计表 api_key_audit_log | P1 | 🟡 中间件挂载且为直通 stub；api_key_audit_log 无 DDL | crates/star-api-rest/src/middleware/audit.rs:18-26；crates/star-api-rest/src/lib.rs:143-148 |
| FR-09-100 | 审计持久化：审计表、月分区、RLS、REVOKE、索引 | P0 | ⬜ 迁移目录中无统一审计表 CREATE；2026-11-25-defect-domain-phase-a.sql 创建的 defect.audit_events 为缺陷域自有表 | db/migrations（基线目录列表）；db/migrations/2026-11-25-defect-domain-phase-a.sql:63 |
| FR-09-101 | onboarding 失败审计端点 POST /api/audit/onboarding-failed（201，返回 audit_event_id） | P1 | ⬜ 服务端路由不存在；前端 Mock 返回 201 | crates/star-api-rest/src（基线 grep 无命中）；frontend/src/mocks/handlers/audit.ts:32-54 |
| FR-09-102 | 审计 REST 接口 /v1/audit-events（列表、详情、导出） | P1 | ⬜ 基线路由表中无审计路径 | crates/star-api-rest/src/lib.rs:125-148、283-286（基线 grep 无 audit-events） |
| FR-09-103 | 审计字段 trace_id、request_id、client_ip、user_agent | P2 | ⬜ 仅 onboarding 命令含 client_ip、request_id，且转换时不写入事件 | crates/domain-audit/src/lib.rs:842-844、849-869 |

### 3.4 本地运行时

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-09-104 | 注册 Local Runtime 并返回 runtime_id | P0 | 🟡 REST 注册与领域注册存在；路由已进入生产组合 | crates/star-api-rest/src/routes/runtime.rs:196-240；crates/domain-local-runtime/src/lib.rs:829-880；crates/star-api-rest/src/lib.rs:175（/api/v1/runtime 挂载于 build_supplemental_routers，由 build_production_app 并入，lib.rs:240） |
| FR-09-105 | 注册时绑定 tenant、user、project 三重身份 | P0 | 🟡 tenant、user、device 存在；无 project_id 字段；Cargo 无 domain-identity 依赖 | crates/domain-local-runtime/src/lib.rs:166-185、388-400 |
| FR-09-106 | tenant_id 必带，跨租户访问拒绝 | P0 | 🟡 服务层拒绝跨租户；REST 列表端点不过滤租户 | crates/domain-local-runtime/src/lib.rs:830-841、1060-1070；crates/star-api-rest/src/routes/runtime.rs:341-361 |
| FR-09-107 | 一个 Runtime 只属于一个用户，非所有者不可读 | P0 | 🟡 单个读取校验 owner；REST 列表无检查；去重键为 (tenant, user, device) | crates/domain-local-runtime/src/lib.rs:853-866、1082-1087、1098-1104；crates/star-api-rest/src/routes/runtime.rs:341-361 |
| FR-09-108 | 设备身份经 mTLS 颁发，证书 1 小时，Command Token 5 分钟 | P0 | ⬜ 无 TLS 或证书代码；REST 层注释声明不实装 mTLS | crates/domain-local-runtime（全目录）；crates/star-api-rest/src/lib.rs:65（注释） |
| FR-09-109 | 心跳更新在线状态，超过 300 秒判 Offline | P0 | 🟡 心跳写入存在；超时判定函数仅被测试调用，无后台扫描 | crates/domain-local-runtime/src/lib.rs:215-221、224-240、1294；crates/star-api-rest/src/routes/runtime.rs:248-291 |
| FR-09-110 | UI 区分 Current、Possibly Stale、Offline、Unknown | P1 | 🟡 页面仅以 60 秒阈值切换两种颜色；领域层为 Online、Offline、Degraded、Maintenance | frontend/src/app/local-runtime/page.tsx:52；crates/domain-local-runtime/src/lib.rs:110-137 |
| FR-09-111 | Runtime 状态机：注册后待激活、激活、吊销、停用 | P1 | 🟡 Degraded 与 Maintenance 无写入路径；无 Pending、Revoked、Disabled | crates/domain-local-runtime/src/lib.rs:110-137、233 |
| FR-09-112 | 吊销 Runtime 后立即拒绝后续连接 | P0 | ⬜ RuntimeCommandPort 无 revoke；REST 无吊销路由 | crates/domain-local-runtime/src/lib.rs:487-523；crates/star-api-rest/src/routes/runtime.rs:102-111 |
| FR-09-113 | 租户管理员远程强制停机（Remote Disable） | P0 | ⬜ 无命令与路由（同 FR-09-112） | crates/domain-local-runtime/src/lib.rs:487-523 |
| FR-09-114 | 白名单 RuntimeCommand 枚举（8 种） | P0 | ⬜ 基线中不存在该枚举 | crates/domain-local-runtime（基线 grep 无 enum RuntimeCommand） |
| FR-09-115 | 禁止任意 shell、任意文件读写与 * 范围命令 | P0 | ⬜ 进程端口接收任意命令字符串；白名单 profile 校验未接入调用方 | crates/domain-local-runtime/src/process.rs:91-101；crates/domain-local-runtime/src/task_execution.rs:699-727 |
| FR-09-116 | 命令必须带 Repository、Worktree、Path 范围 | P1 | 🟡 挂载请求带 worktree_id 与 local_path；Task 授权含范围字段与一致性校验，未接入 | crates/star-api-rest/src/routes/runtime.rs:165-175；crates/domain-local-runtime/src/task_execution.rs:45-70、658-698 |
| FR-09-117 | 同一 (runtime, worktree) 只允许一个 Active 挂载 | P1 | ✅ | crates/domain-local-runtime/src/lib.rs:953-967（测试 :1331） |
| FR-09-118 | 挂载路径仅作引用，不可信，必须落在 mount_root 白名单内 | P1 | 🟡 local_path 原样存储，无白名单校验；页面文案声称检查 | crates/domain-local-runtime/src/lib.rs:244-258；frontend/src/app/local-runtime/page.tsx:75 |
| FR-09-119 | 不响应的 Runtime 拒绝挂载与执行上下文创建 | P1 | ✅ | crates/domain-local-runtime/src/lib.rs:134、947、1037 |
| FR-09-120 | Agent 执行环境变量清洗 | P1 | ⬜ create_exec_context 原样保存 environment；无 REST 路由 | crates/domain-local-runtime/src/lib.rs:1011-1057 |
| FR-09-121 | 文件系统范围由 OS 强制（Landlock、Seatbelt；Windows 侧由 Job 或 ACL 承担） | P0 | ⬜ 基线中无 Landlock 或 Seatbelt 代码；子进程仅设置 current_dir | crates/domain-local-runtime/src/cli_spawn.rs:152 |
| FR-09-122 | 子进程以独立 session 或进程组启动，可整树终止 | P1 | 🟡 Linux setsid 包装、macOS setpgid、整树 kill 存在；无生产调用方 | crates/domain-local-runtime/src/spawn_linux.rs:187-199；crates/domain-local-runtime/src/spawn_macos.rs:83；crates/domain-local-runtime/src/kill.rs:154、250 |
| FR-09-123 | Windows 子进程绑定 Job Object，句柄关闭时终止整组 | P1 | 🟡 默认 kill_on_job_close 为 true；Job 在 spawn 之后赋值，赋值结果被丢弃；创建失败时回退为无 Job | crates/domain-local-runtime/src/spawn_windows.rs:83；crates/domain-local-runtime/src/cli_spawn.rs:223-245 |
| FR-09-124 | cgroup 或 systemd-run 资源限制 | P2 | 🟡 apply_linux_spawn 存在，生产路径不调用，仅测试调用 | crates/domain-local-runtime/src/spawn_linux.rs:220-245、355-400；crates/domain-local-runtime/src/cli_spawn.rs:188-191 |
| FR-09-125 | 凭据经 Credential Broker 代理，不交给 Agent | P0 | ⬜ 本运行时无 broker 代码；其他域的 broker 仅见注释 | crates/domain-local-runtime（全目录）；crates/domain-integration/src/invariants.rs:105 |
| FR-09-126 | Task CLI 授权 grant 经签名校验、一次性 nonce 消费与 profile 绑定后才能启动进程 | P0 | 🟡 签名校验（Ed25519）、nonce 存储与准备逻辑存在；无生产调用方，仅测试覆盖 | crates/domain-local-runtime/src/task_execution.rs:28、416、473-574、555-573 |
| FR-09-127 | 执行目录必须是 Runtime 挂载的 canonical checkout | P1 | 🟡 比较挂载路径与 checkout 路径；未接入 | crates/domain-local-runtime/src/task_execution.rs:488-496 |
| FR-09-128 | Task 进程仅使用 profile 声明的环境变量，清空继承环境 | P1 | 🟡 白名单键校验存在；PTY 路径 env_clear；该模块无调用方 | crates/domain-local-runtime/src/task_execution.rs:738-745；crates/domain-local-runtime/src/task_pty.rs:262 |
| FR-09-129 | 普通进程启动时清空继承环境 | P1 | ⬜ 仅 .envs(env)，无 env_clear，子进程继承宿主环境 | crates/domain-local-runtime/src/cli_spawn.rs:151 |
| FR-09-130 | Runtime 命令与观测全量审计，发布领域事件 | P0 | ⬜ 无 star.events.local_runtime 主题；运行时 crate 不依赖 domain-audit | crates/domain-local-runtime/Cargo.toml（基线依赖列表） |
| FR-09-131 | 聚合与日志持久化到 PostgreSQL local_runtime schema，启用 RLS | P0 | ⬜ 仓储仅内存实现；基线无 local_runtime 的 SQL 迁移 | crates/domain-local-runtime/src/lib.rs:673-700；db（基线 grep 无 local_runtime） |
| FR-09-132 | 期望态与观测态对账，偏差不静默吸收 | P2 | ⬜ reconcile_status 只处理心跳超时 | crates/domain-local-runtime/src/lib.rs:232-240 |
| FR-09-133 | Local Daemon 独立制品，不属于服务端 crate | P1 | ⬜ 基线中不存在 daemon 类 crate 目录 | crates（基线目录列表无 local-daemon） |
| FR-09-134 | /local-runtime 展示 Runtime 列表 | P1 | 🟡 页面渲染表格，数据来自从未写入的 store 字段；页面不调用 REST | frontend/src/app/local-runtime/page.tsx:12、34-52；frontend/src/lib/store.ts:420 |
| FR-09-135 | 页面的三重绑定检查清单反映真实校验结果 | P1 | ⬜ 清单为静态文本，对应的校验代码不存在 | frontend/src/app/local-runtime/page.tsx:70-76 |
| FR-09-136 | 团队面板实时列表与注册、心跳使用与后端一致的契约 | P1 | 🟡 列表解析可用；注册与心跳发送空 JSON 体，与后端必填字段不符 | frontend/src/components/team/runtimeApi.ts:128-146、163、173；crates/star-api-rest/src/routes/runtime.rs:134-163 |
| FR-09-137 | 数据不可用时诚实标注"未接入"并禁用写操作 | P1 | 🟡 团队面板有降级标注与禁用；/local-runtime 页面无此状态 | frontend/src/components/team/TeamPanel.tsx:202、214 |

### 3.5 设备授权与可靠投递

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-09-138 | 共享读写的身份（actor、tenant、device、generation）只来自已签名 JWT 声明与服务端查询；请求头与请求体中的 device、actor、tenant 不参与授权 | P0 | 🟡 设备上下文只读 claims；无设备声明的 GET、HEAD、OPTIONS 放行；local_only、sync_pending 状态不存在 | crates/star-api-rest/src/auth/oauth/middleware.rs:163-207、286-292；crates/star-api-rest/src/auth/oauth/device_enrollment.rs:52、58（deny_unknown_fields） |
| FR-09-139 | 设备撤销后，后续 API 读写与画布订阅即时拒绝；generation 不匹配、状态未知或授权目录不可用时 fail closed | P0 | 🟡 撤销映射与画布 generation 复验存在；group-context 对无设备声明令牌不做 generation 复验 | crates/star-api-rest/src/auth/oauth/middleware.rs:264-275；crates/star-api-rest/src/group_api/canvas.rs:1942-1981（FOR SHARE 复验；查询失败返回 feature unavailable，不匹配返回 forbidden）；crates/star-api-rest/src/group_api.rs:791-810 |
| FR-09-140 | 授权码与 refresh 令牌单次消费为一条条件更新，并发仅一个成功；刷新轮换保持 client、user、scope、device、generation 绑定 | P0 | ✅ | crates/star-pg-adapter/src/repository/oauth_authorization_codes.rs:180-183；crates/star-pg-adapter/src/repository/oauth_refresh_tokens.rs:192-198、276-292、326-332；crates/star-api-rest/src/auth/oauth/handlers.rs:523-534、545 |
| FR-09-141 | Enrollment：一次性 challenge（TTL 300 秒，每 actor 最多 3 个活跃）、Ed25519 持有证明、服务端分配 device_id | P0 | ✅ | crates/star-api-rest/src/auth/oauth/device_enrollment.rs:48、90、142、179、260-266；crates/star-pg-adapter/src/repository/device_bindings.rs:42、267、289-291 |
| FR-09-142 | 撤销在一个本地事务内推进 generation、撤销 refresh family 并追加审计 | P0 | ✅ | crates/star-pg-adapter/src/repository/device_bindings.rs:341-352、355、376、421；db/migrations/2026-10-28-w16-device-auth.sql:30-33（审计表 append-only 触发器） |
| FR-09-143 | 撤销在同一事务内追加 Identity Outbox 事件 | P1 | 🟡 revoke_and_publish 在同一事务写 binding、refresh、audit、outbox；生产撤销路径不写 outbox | crates/star-api-rest/src/device_outbox/identity_owner.rs:88-199；crates/star-pg-adapter/src/repository/device_bindings.rs:341 |
| FR-09-144 | READY 门禁：切换前 drain 旧 writer 与旧会话；READY 后每个授权 generation 变化与恰好一个同序号 Outbox 事件同事务提交 | P1 | ⬜ 基线无 event_contract、NOT_READY、READY 实现 | crates/star-api-rest/src/device_outbox/identity_owner.rs:115-183（无就绪判断） |
| FR-09-145 | 事件契约为 metadata-only：event_id、event_type、schema_version、tenant、opaque actor 与 device、generation、stream、source_sequence、occurred_at、correlation、规范 digest；未知 type 或 version fail closed | P1 | 🟡 字段与校验存在；无 status 与 idempotency 字段；仅有 device.revoked 事件 | crates/star-api-rest/src/device_outbox/contract.rs:51-76、87、151-187 |
| FR-09-146 | 流与序号：stream_id = device_id，source_sequence = device_generation；普通 refresh 轮换不产生设备事件 | P1 | 🟡 代码流键为 owner_stream_id，序号为 MAX+1，与设计的流键与序号规则不一致；refresh 路径不写 outbox | crates/star-api-rest/src/device_outbox/contract.rs:126；crates/star-api-rest/src/device_outbox/identity_owner.rs:105、183 |
| FR-09-147 | Collaboration Inbox 双唯一键：(tenant, event_id) 与 (tenant, producer, stream, sequence)；精确重放返回既有回执，异摘要隔离 | P1 | 🟡 比较函数存在；inbox 主键为六列，无 (tenant, event_id) 唯一约束；业务键冲突经 stale_cursor 或 sequence_gap 分类 | crates/star-api-rest/src/device_outbox/contract.rs:281-336；db/migrations/2026-11-14-w17-device-outbox-inbox.sql:53、93 |
| FR-09-148 | 隔离与告警：digest 冲突、双键错配、未知 schema 先 durable 记录隔离信息再确认；持久化失败不确认并有界重试 | P1 | 🟡 incident 表与隔离分支存在；无 ACK 路径；无告警 relay | db/migrations/2026-11-14-w17-device-outbox-inbox.sql:59、82、93；crates/star-api-rest/src/group_api/canvas_event_stream.rs:289-290（只监听设备与画布通道） |
| FR-09-149 | 接收事务在 Collaboration owner 内同时提交 Inbox、回执、投影与 checkpoint，提交后才确认 | P1 | 🟡 PgCollaborationInboxStore::apply 在事务内调用提交；无调用方，无 transport 确认路径 | crates/star-api-rest/src/device_outbox/collaboration_inbox.rs:123-160 |
| FR-09-150 | Relay：至少一次投递、有界退避、profile 切换前 drain | P1 | 🟡 退避与 drain 函数存在；状态仅在内存，无 Outbox 扫描与投递 | crates/star-api-rest/src/device_outbox/relay.rs:31-48、85、164-177 |
| FR-09-151 | 授权投影只用于加速失效，任何授权仍需权威复验 | P1 | 🟡 纯函数存在，无调用方；collaboration_device_projection 无写入方 | crates/star-api-rest/src/device_outbox/auth_policy.rs:77-121 |
| FR-09-152 | 版本化权威快照与有界重放：DeviceAuthorizationSnapshotV1、DeviceAuthorizationReplayPageV1、replay_floor、reset_required | P2 | ⬜ 基线中无上述类型、列与路由 | crates/star-api-rest（基线 grep 无命中）；db/migrations/2026-10-28-w16-device-auth.sql:28 |
| FR-09-153 | 服务身份与 identity.device_authorization.read capability；tenant 取自认证上下文 | P2 | ⬜ 基线中无 principal_kind 与该 capability | crates/star-api-rest/src/auth/mod.rs:100-103（设备声明只属于用户令牌） |
| FR-09-154 | 撤权 freshness lease 上限由 Identity 策略给出，Collaboration profile 只能缩短；到期且无法复核时关闭流 | P2 | 🟡 固定 60 秒租约与到期复验关闭流存在；无 Identity 策略来源 | crates/star-api-rest/src/group_api/canvas_event_stream.rs:75、188-200 |
| FR-09-155 | 连续 checkpoint：按 (tenant, producer, stream) 连续水位推进，gap 时暂停，cursor 绑定 transport profile | P2 | 🟡 cursor 绑定与 gap 分支存在；无运行时 consumer 更新 checkpoint；cursor_handle 为哈希而非 transport 句柄 | crates/star-api-rest/src/device_outbox/contract.rs:189-205、281-336；db/migrations/2026-11-14-w17-device-outbox-inbox.sql:57 |
| FR-09-156 | 资源 profile（事件大小、批量、在途、退避、保留期）版本化；profile 缺失时不启动消费者 | P2 | 🟡 默认常量存在；无 profile 版本与启动门 | crates/star-api-rest/src/device_outbox/relay.rs:36-41；crates/star-api-rest/src/device_outbox/contract.rs:46 |
| FR-09-157 | 表的 RLS 与角色分离：Identity 与 Collaboration 表分属各自 owner 角色；tenant 表 ENABLE 与 FORCE RLS | P1 | 🟡 W16 与 W17 DDL 含 RLS 与角色；W17 未被任何运行器应用；运行时 apply_migrations 无调用方 | db/migrations/2026-10-28-w16-device-auth.sql:38-47、72-73；db/migrations/2026-11-14-w17-device-outbox-inbox.sql:36、41-42、60-75、87；crates/star-pg-adapter/src/lib.rs:201 |
| FR-09-158 | Canvas SSE 在设备撤销后关闭已连接流 | P0 | ✅ | db/migrations/2026-10-28-w16-device-auth.sql:34-37（binding 变化触发唤醒）；crates/star-api-rest/src/group_api/canvas_event_stream.rs:72、98-118、154、171、226-238、289-290 |

### 3.6 沙盒页面

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-09-159 | 资源树按实体机、虚拟机、Docker 与观测四级展示 | P1 | 🟡 资源为页面常量；观测级别来自门面返回的常量数组 | frontend/src/app/(app)/sandbox/page.tsx:52-80（常量）、226-232（观测说明） |
| FR-09-160 | 沙盒详情展示类型、系统、资源、接入方式、网络出站；提供启动、停止、快照、销毁 | P1 | 🟡 有名称、系统与资源文字及四个按钮；无类型与网络出站字段；按钮无处理器 | frontend/src/app/(app)/sandbox/page.tsx:300-322、268 |
| FR-09-161 | 新建沙盒与接入实体机入口 | P1 | 🟡 接入对话框存在且写入本地状态；新建沙盒按钮无处理器 | frontend/src/app/(app)/sandbox/page.tsx:174、177、155-167、237-290 |
| FR-09-162 | 页面经 argo 与 sandtree 门面取数，失败时回退 | P1 | 🟡 请求与回退存在；门面返回演示常量；argo 的 supported_cli 未渲染 | frontend/src/app/(app)/sandbox/page.tsx:105-116；crates/star-api-rest/src/lib.rs:283-286；crates/star-api-rest/src/routes/integrations.rs:141-164、173-179 |
| FR-09-163 | Worker 心跳与任务租约展示 | P2 | ⬜ 页面无对应内容 | frontend/src/app/(app)/sandbox/page.tsx（基线无 heartbeat、lease 文字） |
| FR-09-164 | 已安装 Agent CLI 列表 | P2 | ⬜ 页面无对应内容 | frontend/src/app/(app)/sandbox/page.tsx（基线无对应文字） |
| FR-09-165 | 沙盒操作可用：启动、停止、快照、销毁、开设 Worktree、登录、同步 | P1 | 🟡 开设 Worktree 已接入 store 与服务端；其余按钮无处理器 | frontend/src/app/(app)/sandbox/page.tsx:128-153、445、313-322、379-380 |
| FR-09-166 | 页面标签：概览、Worktree、终端、Docker、观测各有内容 | P2 | 🟡 标签切换只改变样式；内容固定为 Worktree 表 | frontend/src/app/(app)/sandbox/page.tsx:42、335、345 |

## 4. 设计

### 4.1 概念模型

| 概念 | 定义 | 基线承载 |
|---|---|---|
| Session（沙盒） | 隔离执行单元，持有创建时冻结的 SessionSpec 与一个平台 BackendHandle；带 client_id、task_id、parent_session_id 及 tenant、workspace、actor 三元组 | crates/sandboxd/src/orchestrator.rs:130-163 |
| SessionSpec | 四维策略快照：resource、network、fs、capability | crates/sandboxd/src/policy/mod.rs:36-46 |
| Backend、BackendHandle、BackendFactory | 平台后端抽象：apply 生成 handle，handle 提供 run、destroy、health | crates/sandboxd/src/backend/mod.rs:151-185 |
| EnforcementLevel | 每维强制力声明：Kernel、ProcessWrapper、PolicyAuditOnly | crates/sandboxd/src/backend/mod.rs:129-138 |
| 审计事件与 sink | AuditEvent（目标表 Session 或 Audit）与 JSONL、PG、Composite 三种 sink | crates/sandboxd/src/audit.rs:31-76、149-153、294-314 |
| ActorIds | 服务端注入的 RLS 三元组，来自配置 | crates/sandboxd/src/policy/mod.rs:131-149；crates/sandboxd/src/config.rs:143-164 |
| NEMA worker 策略 | 插件 worker 的受限 4 维 SessionSpec 与资源预算 | crates/sandboxd/src/nema_worker.rs:53 |
| 用户主体与设备上下文 | Claims（sub、tenant_id、user_id、roles、scope、device_id、device_generation、email、projects）；AuthenticatedUser 与 AuthenticatedDeviceContext | crates/star-api-rest/src/auth/mod.rs:100-103；crates/star-api-rest/src/auth/oauth/middleware.rs:163-207 |
| 设备 binding | 主键 (tenant_id, device_id)；generation 从 1 开始单调递增；status 为 active 或 revoked | db/migrations/2026-10-28-w16-device-auth.sql:28；crates/star-pg-adapter/src/repository/device_bindings.rs:289-291 |
| 租户与权限 | Tenant、TenantPolicy、SecurityPolicy、ProviderDataBoundary；Role（五个固定值）、PermissionScheme、RoleBinding | crates/domain-tenant/src/lib.rs；crates/domain-permission/src/lib.rs |
| AuditEvent 与 AIAuditMetadata | 只追加的审计事件；与之并列的 AI 元数据实体，二者之间无外键，只以 agent_session_id 与 tenant_id 分组 | crates/domain-audit/src/lib.rs:261-288、296-340 |
| Local Runtime 聚合 | LocalRuntime，含 WorktreeMount、AgentExecutionContext、RuntimeHeartbeat | crates/domain-local-runtime/src/lib.rs:166-335 |
| 进程端口与任务授权 | 本地进程执行抽象 LocalRuntime trait（spawn_cli、cancel、subscribe）与服务端签发的单次任务授权 | crates/domain-local-runtime/src/process.rs:91-101；crates/domain-local-runtime/src/task_execution.rs:45、254、275 |
| 撤权事件 | metadata-only 信封，携带稳定身份与规范 digest | crates/star-api-rest/src/device_outbox/contract.rs:51-87 |

基线中同名的 Runtime 概念有两套用途：聚合根是服务端登记的设备级实体，进程端口是本地进程执行抽象，二者无关。

### 4.2 数据模型

| 表或对象 | 分类 | 键与关键字段 | 写入方 | 基线证据 |
|---|---|---|---|---|
| sandbox_session | T | session_id 主键；status CHECK（Created、Running、Destroyed、Failed）；policy_snapshot JSONB；RLS 三列 | 每个生命周期事件一条 INSERT；destroyed_at、destroy_reason、resource_peak 不写入 | crates/sandboxd/migrations/001_sandbox_session.sql:6-22；crates/sandboxd/src/audit.rs:245-262 |
| sandbox_audit | T | audit_id BIGSERIAL；event_type CHECK（八值）；四个 JSONB 违规列；hit_violations TEXT[]；RLS 三列 | INSERT；事件类型实际只有 ProcessStart、ProcessExit；JSONB 违规列恒为 NULL | crates/sandboxd/migrations/003_sandbox_audit.sql:5-30；crates/sandboxd/src/audit.rs:264-283 |
| sandbox_policy | M | policy_id 主键；四维 JSONB；version；valid_from、valid_to；UNIQUE(policy_name, version, tenant_id) | 无写入 | crates/sandboxd/migrations/002_sandbox_policy.sql:5-23 |
| sandbox_capability | M | capability_id 主键；syscall_name；platform、risk_level、default_action 的 CHECK | 无写入，无种子数据；字典仅在内存 | crates/sandboxd/migrations/004_sandbox_capability.sql:5-20；crates/sandboxd/src/policy/capability.rs:100 |
| oauth_device_bindings | W16 主表 | (tenant_id, device_id) 主键；generation > 0；status；revoked_at；原位推进，无历史表 | 注册、吊销 | db/migrations/2026-10-28-w16-device-auth.sql:28 |
| oauth_device_binding_audit | T（append-only 触发器） | 撤销审计 | 撤销事务 | db/migrations/2026-10-28-w16-device-auth.sql:30-33；crates/star-pg-adapter/src/repository/device_bindings.rs:421 |
| oauth_refresh_tokens | W | 含 device_id、device_generation | 授权码兑换与轮换 | db/migrations/2026-10-28-w16-device-auth.sql:22；crates/star-pg-adapter/src/repository/oauth_refresh_tokens.rs:326-332 |
| oauth_device_enrollment_challenges | W | 一次性 challenge，TTL 300 秒 | enrollment | db/migrations/2026-10-28-w16-device-auth.sql:25 |
| identity_device_outbox | T | 主键 (stream_id, source_sequence)；event_id 全局唯一；无 (tenant_id, producer_id, stream_id, source_sequence) 唯一键 | identity_owner.rs 的 revoke_and_publish（生产撤销路径不调用） | db/migrations/2026-11-14-w17-device-outbox-inbox.sql:39；crates/star-api-rest/src/device_outbox/identity_owner.rs:88-199 |
| collaboration_device_inbox | T | 主键六列，无 (tenant, event_id) 唯一约束 | Collaboration 接收事务（无调用方） | db/migrations/2026-11-14-w17-device-outbox-inbox.sql:53 |
| collaboration_device_event_incident | T（WORM 触发器） | 按 reason_code 记录隔离信息 | 函数内写入 | db/migrations/2026-11-14-w17-device-outbox-inbox.sql:59、82 |
| collaboration_device_projection | W | 主键 (tenant_id, consumer_id, actor_id, device_id) | 无写入方 | db/migrations/2026-11-14-w17-device-outbox-inbox.sql:55 |
| collaboration_inbox_checkpoint | W | 主键含 transport_profile_id | 无运行时 consumer | db/migrations/2026-11-14-w17-device-outbox-inbox.sql:57 |
| multica.worktree_management_audit、multica.hook_policy_audit_event、multica.group_chat_audit_event、plugin.group_app_audit_event 等 | T（各域 owner-local） | 各域自有审计表 | 各域写路径 | db/migrations/2026-09-29-worktree-group-phase-2d.sql:65；db/migrations/2026-09-30-multica-hook-policy.sql:121；db/migrations/2026-09-29-worktree-group-phase-5-chat-store.sql:161 |
| defect.audit_events | T | id 主键；event_type；actor_user_id；tenant_id；payload JSONB | 缺陷域（写入路径 ❓） | db/migrations/2026-11-25-defect-domain-phase-a.sql:63 |
| audit.audit_event（统一审计表） | T（设计） | 16 列，按 occurred_at 月分区；基线无 CREATE TABLE | — | docs/data-design/ipa-detail/tables/audit_audit_event.md（设计文档）；基线 db/migrations 中无对应 DDL |
| local_runtime 四表（runtime、runtime_command、runtime_observation、reconciliation_report） | 设计 | 仅有表设计文档 | 无 | docs/data-design/ipa-detail/tables/local_runtime_runtime.md 等；基线 db 中无对应 SQL |
| tenant_pools | 不计入本功能 | 同名表未被本功能引用 | — | db/migrations/2026-09-10-tenant-pools.sql |

RLS 策略：sandbox 三表的策略只比较 tenant_id 与 workspace_id，actor_id 不参与（crates/sandboxd/migrations/005_rls_policies.sql:6-24）。W16 与 W17 的 tenant 表启用 ENABLE 与 FORCE RLS；Identity outbox 策略同时要求 app.actor_id。

### 4.3 接口（routes、APIs、ports）

**gRPC（sandboxd）**：SandboxService 四个 RPC（crates/sandboxd/proto/sandboxd.proto:8-20；crates/sandboxd/src/server.rs:43、82、118、149）。CreateSession 请求包含 client_id、task_id、parent_session_id、policy、timeout_sec，响应为 session_id 与 status（READY、FAILED）（proto:24-37）。RunCommand 返回 returncode、stdout、stderr、latency_ms、hit_violations（proto:91-97）。DestroySession 返回 DESTROYED 或 NOT_FOUND（proto:104-107）。StreamLogs 为服务端流（proto:109-130）。

**HTTP（sandboxd）**：监听 127.0.0.1，默认端口 50052（crates/sandboxd/src/config.rs:173）；GET /healthz（crates/sandboxd/src/health.rs:39）；GET /metrics（crates/sandboxd/src/health.rs:40）。

**Rust 客户端**：SandboxdClient 提供 connect、create_session、run_command、destroy_session、stream_logs、run_with_failover（crates/sandboxd/src/client.rs:111-300）。run_with_failover 在连接、CreateSession、RunCommand 任一步失败时返回 blocked（client.rs:278-300）；run_fallback 仅在测试路径存在，生产路径不调用（client.rs:364-372）。

**Python**：run_with_sandbox、make_default_sandbox_limits（scripts/automation/guardian/sandbox.py:133-141、193）；dispatcher.invoke 的 use_sandbox 与 sandbox_limits 参数（scripts/automation/dispatcher.py:205-206）。sandbox.py 无命令行入口。

**agent 工具**：ToolCall::RunCmd 调用 sandbox::run（crates/agent-bridge/src/tool.rs:125-132；crates/agent-bridge/src/sandbox.rs:117）。

**身份与认证 REST**：POST /api/v1/auth/google（crates/star-api-rest/src/auth/google.rs:295、434）；GET /api/v1/auth/me（google.rs:399、435）；GET /api/v1/admin/status（google.rs:410、436）；生产组合为 build_production_app（crates/star-api-rest/src/lib.rs:230-254）。

**设备 REST**：POST /oauth/device/challenges、POST /oauth/device/enrollments、POST /oauth/device/{device_id}/revoke（crates/star-api-rest/src/auth/oauth/device_enrollment.rs:83-88）。挂载于 build_oauth_router（crates/star-api-rest/src/lib.rs:386-402），仅 build_router_with_oauth 并入（lib.rs:403-404）；生产组合不调用该函数。

**OAuth 令牌端点**：GET /oauth/authorize、POST /oauth/token、POST /oauth/introspect、POST /oauth/revoke 定义于同一 OAuth 路由，生产组合未挂载。JWKS 公钥端点在基线中未检出。

**Canvas SSE**：GET /api/v1/worktrees/{worktree_id}/canvas-events/stream（crates/star-api-rest/src/group_api/canvas_event_stream.rs:149-154）。

**Runtime REST**：挂载于 /api/v1/runtime（crates/star-api-rest/src/lib.rs:175）。POST /register、POST /{runtime_id}/heartbeat、POST /{runtime_id}/mount、GET /（按 user_id 过滤）、GET /{runtime_id}/heartbeats（crates/star-api-rest/src/routes/runtime.rs:102-111）。响应统一为 RestResponse（crates/star-api-rest/src/response.rs:48-60）。

**审计端口**：AuditRecorder（record、record_cross_tenant_attempt、record_ai）与 AuditQueryPort（list_events、get_event、list_ai_audit、export）（crates/domain-audit/src/lib.rs:799-819、873-900）。star-mcp 的 audit://{id} 资源返回固定 mock 数据（crates/star-mcp/src/handlers/audit.rs:21-38）。

**领域端口（仅内存实现）**：IdentityCommandPort 与 IdentityQueryPort（crates/domain-identity/src/lib.rs）；TenantCommandPort 与 TenantQueryPort（crates/domain-tenant/src/lib.rs）；PermissionCommandPort 与 PermissionQueryPort（crates/domain-permission/src/lib.rs）；RuntimeCommandPort、RuntimeQueryPort、RuntimeRepository（crates/domain-local-runtime/src/lib.rs:487-604）。

**环境变量契约**：AUDIT_* 六个变量声明于 .env.example:64-84，代码中无读取。

### 4.4 状态机与关键流程

**沙盒 session 状态**（crates/sandboxd/src/orchestrator.rs:44-60）：创建后为 Created（orchestrator.rs:334-352）；首个 RunCommand 迁移为 Running（orchestrator.rs:379-390）；DestroySession 或超时迁移为 Destroyed（orchestrator.rs:440-486、550-579）。Created 到 Failed 时 session 不入池，只写 Failed 审计并返回错误（orchestrator.rs:311-333）。Running 到 Failed 无赋值点。Destroyed 与 Failed 为终态。

**CreateSession 流程**：停机检查（orchestrator.rs:266）→ 策略校验（:272）→ 容量检查（:274-282）→ 写 Created 审计，失败即拒绝（:291-303）→ backend.apply（:311）→ 失败时写 Failed 审计并返回错误（:315-331）→ 入池并计数（:334-358）。

**RunCommand 流程**：状态迁移（:379-390）→ ProcessStart 审计，失败即返回错误（:391-405）→ backend.run（:411）→ 违规分类为指标（:416）→ ProcessExit 审计，失败即返回错误（:419-432）。

**超时扫描**：每 30 秒（orchestrator.rs:557）销毁创建时间超过 timeout_sec 的 session，原因为 session_timeout（:576）。

**降级（fail-closed）**：run_with_failover 在连接失败时返回 blocked，不降级执行（client.rs:284-291）；CreateSession 与 RunCommand 失败同样返回 blocked（client.rs:293-300 之后）。旧 fail-open 规格的 FallbackSpec 仅保留配置结构（client.rs:34-45）。

**停机**：shutting_down 置位（orchestrator.rs:584-586）→ 等待在飞命令至宽限期结束 → 销毁剩余 session，错误只记录。

**Google 登录**：前端通过 Google Identity Services 取得 ID token（frontend/src/app/identity/page.tsx:130-141）；authApi.loginWithGoogleIdToken 向 /api/v1/auth/google 发送 id_token（frontend/src/lib/auth.ts:131-140）；服务端校验 JWKS 签名、aud 与 email_verified（google.rs:251、295-302）；roles_for_email 决定角色（google.rs:265-271）；issue_provider_token 以占位租户、固定 scope worktree:read worktree:write 与 email 签发 JWT（google.rs:307-318）。登出只清除本地 token（frontend/src/lib/auth.ts:81）；服务端 token 在过期前仍有效。

**设备吊销后的业务请求**：提取器读取 Bearer token、验签、校验 sub 与 user_id 一致及非空 tenant_id（crates/star-api-rest/src/auth/oauth/middleware.rs:217-258）；非安全方法且非设备引导路径必须携带设备上下文（middleware.rs:253-258、286）；携带设备上下文时调用 is_active(tenant_id, user_id, device_id, generation)，结果为假时返回 device binding revoked（middleware.rs:262-274）。

**设备绑定状态**：active 经 revoke 变为 revoked，generation 加一，refresh family 同族吊销（crates/star-pg-adapter/src/repository/device_bindings.rs:341-377）。撤销只作用于未撤销的 active 行，行不删除（device_bindings.rs:355）；对已撤销设备的重复撤销返回 InvalidGrant（device_enrollment.rs:252-256）。

**Enrollment 流程**：创建 challenge（每 actor 活跃上限 3，TTL 300 秒，device_bindings.rs:42、device_enrollment.rs:48）→ 验证 SHA-256 哈希与 Ed25519 签名（device_enrollment.rs:160-180）→ 单次消费 challenge（device_bindings.rs:267）→ 插入 binding（device_bindings.rs:289-291）→ 签发令牌；签发失败时撤销刚绑定的设备（device_enrollment.rs:203-222）。

**Refresh 轮换**：事务内读取快照，核对 client、user、scope、device、generation（oauth_refresh_tokens.rs:276-283）→ 设备 generation FOR SHARE 复验（:290-292）→ 条件 UPDATE 撤销旧令牌（:326-332）→ 插入后继与访问令牌（:403、:446）；失败时回滚并返回 invalid_grant（crates/star-api-rest/src/auth/oauth/handlers.rs:534）。

**撤销后的共享读写**：画布读写经 authorize_group_scope，以 FOR SHARE 复验 generation（crates/star-api-rest/src/group_api/canvas.rs:1968-1981）；Run 与 Worktree 绑定写入同样复验（crates/star-api-rest/src/group_api/run_worktree_bindings.rs:466）。

**Canvas SSE**：打开时复验；循环等待唤醒或 60 秒租约到期；工作唤醒、设备绑定唤醒与租约到期都先复验，失败即结束流（canvas_event_stream.rs:171、188-240）。

**本地运行时注册、心跳、挂载**：注册写入内存服务与索引（crates/star-api-rest/src/routes/runtime.rs:196-240）→ 心跳更新最后心跳时间并追加心跳流（routes/runtime.rs:248-291）→ 挂载写入挂载记录（routes/runtime.rs:294-338）。挂载前要求 Runtime 可响应（crates/domain-local-runtime/src/lib.rs:947）且同一 (runtime, worktree) 无 Active 挂载（lib.rs:953-967）。Runtime 状态：Online 注册即设置（lib.rs:190-208）；心跳超过 300 秒的 Offline 判定仅被测试调用（lib.rs:232-240、1294）。

**任务授权（库内，无调用方）**：Ed25519 验签（task_execution.rs:555-573）→ 范围、profile 与时效校验（task_execution.rs:658-727）→ 挂载路径与 checkout 比对（:488-496）→ 一次性 nonce 消费（:533-553）→ PTY 启动（task_pty.rs:257-270）。文档注释要求调用方另行完成 ACL 复核、Runtime 健康复核、进程监督、审计写入与输出脱敏（task_execution.rs:467-472），这些步骤在代码中没有实现。

**统一审计普通记录**（InMemoryAuditService::record，crates/domain-audit/src/lib.rs:985-1027）：生成 id 与 immutable_hash → 依次执行不变量 ALL_INVARIANT_CHECKS（lib.rs:529-534）→ 写入 HashMap 并发送 AuditRecorded。跨租户尝试（lib.rs:1029-1078）与 AI 元数据（lib.rs:1080-1128）流程类似，AI 元数据默认计算 90 天 retention_until（lib.rs:1088-1092）。导出 Job 仅 Pending 被设置（lib.rs:1218）。

**onboarding 失败审计**：第 5 次失败时触发（frontend/src/lib/onboarding/retry.ts:186-189）→ writeAuditLog 组装 payload，不含密钥值（retry.ts:201-209）并 fetch 到 /api/audit/onboarding-failed（retry.ts:212-216）；请求失败时回落 localStorage（retry.ts:221-225）；getTenantId 返回固定字符串（retry.ts:260-264）。

### 4.5 权限与安全

| 控制 | 目标（来源） | 基线现状 | 状态 |
|---|---|---|---|
| 进程隔离边界（sandboxd） | 四维策略与 OS 强制 | Windows 资源维由 Job Objects 强制；提权工具按基名拦截；网络与文件系统维只审计或未接入 | 🟡 |
| 守护进程 gRPC 鉴权 | 本机调用方认证 | 无 TLS、无鉴权，绑定 127.0.0.1（crates/sandboxd/src/config.rs:300-303；server.rs 无拦截器）；本机任一进程可创建 session 并执行命令 | ⬜ |
| fail-closed | 守护进程不可用时阻断 | 产品路径阻断，不降级（client.rs:278-291） | ✅ |
| 审计 fail-closed | 审计写失败阻断 | 创建与 ProcessStart、ProcessExit 路径传播错误（orchestrator.rs:291-303、405、432）；销毁路径 ❓ | 🟡 |
| 环境变量 | 只记录 KEY，不记录值 | 审计与日志只记录 KEY（backend/mod.rs:57-63；orchestrator.rs:391-396） | ✅ |
| 设备身份 | JWT 声明经签名验证 | 设备上下文只读 claims（middleware.rs:163-207）；请求头伪造被忽略（canvas_device_auth_pg.rs:101-147） | 🟡 |
| 撤销复验 | 撤销即时生效，fail closed | is_active 撤销映射（middleware.rs:264-275）；画布 FOR SHARE 复验（canvas.rs:1968-1981）；group-context 对无设备声明令牌不复验 | 🟡 |
| 设备注册冒充 | 设备身份校验 | 注册请求体声明 user_id 与 tenant_id，服务端不校验（routes/runtime.rs:219）；OAuth 设备端点按 deny_unknown_fields 拒绝多余字段 | ⬜ |
| 管理员门禁 | 双重门禁 | 服务端 require_role admin（google.rs:414）；客户端 isAdmin 仅控制显示（frontend/src/lib/auth.ts:70） | ✅ |
| scope 鉴权 | 精确匹配 | require_scope 按空白切分后精确比较（group_api.rs:779-788）；Google 会话 scope 为固定字符串（google.rs:308） | ✅ |
| 租户隔离 | RLS 与 tenant claim | 请求路径设置 app.tenant_id（group_api.rs:734-744）；Google 用户共享占位租户（google.rs:66、312）；逐表 RLS 核对未完成 | 🟡 |
| 统一审计查询 | 授权角色 | 读取要求 audit_reader 或平台管理员（domain-audit lib.rs:951-956）；页面无角色检查（frontend/src/app/audit/page.tsx 全文无 role 判断） | 🟡 |
| 审计防篡改 | 哈希链与 REVOKE | immutable_hash 为非密码学摘要（lib.rs:546-587）；无哈希链；数据库 REVOKE 未落地 | ⬜ |
| 本地运行时 | 命令白名单、mTLS、凭据代理 | 无 mTLS、无 broker、无白名单命令入口 | ⬜ |
| 本地运行时环境变量 | 普通进程清空继承环境 | 普通进程继承宿主环境（cli_spawn.rs:151）；PTY 路径清空但未接入 | ⬜ |
| agent deny-list | 危险命令拦截 | 大小写不敏感子串匹配（agent-bridge/src/sandbox.rs:110-115）；等价写法不在覆盖范围内 | 🟡 |
| macOS seatbelt | 路径注入防护 | profile 直接插入路径文本，未转义（backend/macos.rs:70-72、80-83） | ⬜ |
| 控制台文案 | 宿主 Docker 与虚拟机控制权 | 页面声称 Agent、插件与任务卡 CLI 拿不到宿主 Docker 或虚拟机控制权（sandbox/page.tsx:476）；代码中无对应授权执行路径，该陈述为 ❓ | ❓ |

### 4.6 依赖关系

| 依赖方 | 依赖 | 基线证据 | 状态 |
|---|---|---|---|
| sandboxd | tonic 0.12、prost 0.13（gRPC） | crates/sandboxd/Cargo.toml:34-35 | ✅ |
| sandboxd | axum（workspace，/healthz、/metrics） | crates/sandboxd/Cargo.toml:38 | ✅ |
| sandboxd | prometheus 0.14（指标） | crates/sandboxd/Cargo.toml:42 | ✅ |
| sandboxd | sqlx（PG 审计） | crates/sandboxd/Cargo.toml:56 | ✅ |
| sandboxd | win32job（仅 Windows，Job Objects） | crates/sandboxd/Cargo.toml:59-61 | ✅ |
| sandboxd | 复用 star-telemetry、star-pg-adapter、star-eventbus | 未依赖 | ⬜ |
| sandboxd | 其他 crate | 仓库内无 crate 依赖 sandboxd（Cargo.toml:65 仅为 workspace 成员） | ⬜ |
| 沙盒页 | argo-core、sandtree-core 常量来源 | crates/star-api-rest/src/routes/integrations.rs:141-164、173-179 | 🟡 |
| 降级程序 | scripts/automation/guardian/sandbox.py | 无命令行入口；产品路径不调用 | 🟡 |
| domain-local-runtime | star-context、star-dto | crates/domain-local-runtime/Cargo.toml | ✅ |
| domain-local-runtime | domain-identity、domain-tenant、domain-worktree、domain-audit | 上游 spec 要求的依赖均缺失 | ⬜ |
| star-api-rest | domain-local-runtime | crates/star-api-rest/Cargo.toml:86；routes/runtime.rs:55-58 | ✅ |
| 团队面板 | runtimeApi.ts 调用 /api/v1/runtime | frontend/src/components/team/runtimeApi.ts:49-50 | 🟡 |
| 统一审计 | 其他 crate 对 domain-audit 的依赖 | 仓库内无 Cargo 依赖；源码引用仅为注释或 TODO（crates/star-mcp/src/handlers/audit.rs:7；crates/domain-feedback/src/invariants.rs:23） | ⬜ |
| 身份领域 | ActorContext 权威定义 | crates/star-context/src/actor.rs | ✅ |
| 身份 REST | Google JWKS | GOOGLE_JWKS_URL，默认 https://www.googleapis.com/oauth2/v3/certs（crates/star-api-rest/src/auth/google.rs:81、110-113） | ✅ |
| 设备 REST | star-pg-adapter 的 DeviceBindingRepository | crates/star-api-rest/src/group_api.rs:359、385-386 | ✅ |
| 设备 outbox | Identity 与 Collaboration owner 的 DeviceRevocationOwnerStore、CollaborationInboxStore | crates/star-api-rest/src/device_outbox/identity_owner.rs:58-70；collaboration_inbox.rs:81-100；均无生产调用方 | 🟡 |
| 数据库迁移 | W16 与 W17 迁移的应用 | 运行时 apply_migrations 无调用方（crates/star-pg-adapter/src/lib.rs:201）；W17 无运行器引用（scripts 中无 w17 命中） | ⬜ |
| Canvas SSE | 画布功能文档 | 见 F06（统一画布） | 🟡 |

### 4.7 页面设计

本组拥有 7 个页面路由，逐一列出。布局区域与全局壳的证据均取自 frontend/src/components/AppShell.tsx 与 frontend/src/app/(app)/layout.tsx（基线未改动）。

### 4.7.1 /sandbox

**文件**：frontend/src/app/(app)/sandbox/page.tsx（默认导出 SandboxPage，:93）。

**布局**：顶栏由 AppShell 提供（AppShell.tsx:46-50）；应用级侧栏不渲染，页面左侧为资源树 aside，宽 w-72（page.tsx:172）；主区为 AppShell main，/sandbox 走 fullBleed 样式（AppShell.tsx:57-73；frontend/src/app/(app)/layout.tsx:28-31、45-47）；右侧栏 RightChatRail 全局挂载（AppShell.tsx:77）；页面无底栏（AppShell.tsx:31-79）。

**组件树**：
- SandboxPage（page.tsx:93）
  - aside sandbox-resource-tree（page.tsx:172-226）：新建沙盒按钮（:174）、接入实体机按钮（:177）、已接入列表（:184）、RESOURCES 三组（:198-224）、观测说明（:226-232）
  - 接入实体机对话框（page.tsx:237-290）；完成提示（:292-296）
  - main（page.tsx:298 起）
    - 沙盒头部 sandbox-detail（:300-323）：标题与副标题为常量（:306-307）、状态为常量"在线"（:309-311）、四个操作按钮（:313-322）
    - 标签栏（:326-340）
    - Worktree 表 sandbox-worktree-table（:345-390）
    - 开设 Worktree 表单 sandbox-open-worktree（:393-449）
    - 操作任务列表 sandbox-op-tasks（:456-466）
    - 安全说明 sandbox-security-note（:474-476）

**状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | 页面加载 | 常量资源树、Worktree 表、操作任务 | 🟡 数据为常量（page.tsx:42-92） |
| 加载 | 门面请求进行中 | 无加载指示；观测说明在 backendInfo 为 null 时不显示级别 | 🟡（page.tsx:104-116、228-229） |
| 空 | 无已接入实体机 | 已接入列表不渲染（page.tsx:184） | ✅ |
| 错误 | 门面请求失败或返回非 2xx | 保留常量数据，无错误提示 | 🟡（page.tsx:104-116） |
| 未授权 | 无权限用户 | 无鉴权检查 | ⬜ |
| 未接入 | 后端未接入 | 接入对话框显示"当前登记本地记录"（page.tsx:281） | 🟡 |
| 禁用 | 操作不可用 | 只有接入提交在主机为空时禁用（page.tsx:286） | 🟡 |

**交互**：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| 新建沙盒（page.tsx:174） | 无 | 无处理器 | 无 | ⬜ |
| 接入实体机（page.tsx:177） | 无 | 打开对话框 | 本地 state（:155） | ✅ |
| 取消或点击遮罩（:285、239） | 对话框打开 | 关闭 | 本地 state | ✅ |
| 接入（:286） | 主机地址非空 | 追加到已接入列表，状态"验证中"，4 秒后隐藏提示（:160-167） | 本地 state；不写后端 | 🟡 "验证中"不会转换 |
| 标签切换（:331） | 无 | 只切换样式（:335） | 本地 state（:118） | 🟡 内容固定为 Worktree（:345） |
| 启动、停止、快照、销毁（:313-322） | 无 | 无处理器 | 无 | ⬜ |
| 开设 Worktree（:445） | 名称与分支非空 | 调用 storeApi.createWorktree 与 worktreeGroupApi.createProjectWorktree（:128-153） | store 与 /api 服务端 | 🟡 项目 id 写死为 physis-project-default（:133） |
| 登录、同步（page.tsx:379-380） | 无 | 无处理器 | 无 | ⬜ |

**数据**：

| 来源 | 字段 | 用途 | 基线证据 |
|---|---|---|---|
| 页面常量 | RESOURCES（实体机、虚拟机、Docker 三组）、WORKTREES_MOCK、OP_TASKS | 资源树、Worktree 表、操作任务 | page.tsx:52-91 |
| REST /api/v1/argo/nodes | supported_cli | 保存在状态中，未渲染 | page.tsx:105、112 |
| REST /api/v1/sandtree/resources | observation_levels | 观测说明行 | page.tsx:106、229；crates/star-api-rest/src/routes/integrations.rs:173-179 |
| store 与 worktreeGroupApi | 新建 Worktree 的 id、名称、分支 | 开设 Worktree 写入 | page.tsx:128-153 |
| 本地 state | attachForm、attachedHosts | 接入表单与登记列表，刷新后丢失 | page.tsx:155-158 |

**原型对照**（原型文件 docs/prototypes/2c · 沙盒-html/Sandbox.dc.html 与 README.md）：

| 原型元素 | 原型文件 | 代码状态 | 证据 |
|---|---|---|---|
| "+ 新建沙盒"按钮 | Sandbox.dc.html | 部分 | page.tsx:174（无 onClick） |
| "接入实体机"按钮与对话框 | Sandbox.dc.html | 部分 | page.tsx:177、237-290（本地登记） |
| 启动、停止、快照、销毁按钮 | Sandbox.dc.html | 部分 | page.tsx:313-322（无 handler） |
| 详情字段：类型、系统、资源、接入方式、网络出站 | Sandbox.dc.html | 部分 | page.tsx:307（系统与资源为常量）、268（接入方式仅在对话框）；类型、网络出站缺失 |
| "已安装的 Agent CLI" | Sandbox.dc.html | 缺失 | 页面无对应内容（基线 grep 未见） |
| 标签：概览、Worktree、终端、Docker、观测 | Sandbox.dc.html | 部分 | page.tsx:42（标签）、335（activeTab 只决定样式）、345（内容固定） |
| Worktree 表 | Sandbox.dc.html | 一致 | page.tsx:345-390 |
| Worktree 表行的登录、同步操作 | Sandbox.dc.html | 部分 | page.tsx:379-380（按钮存在，无 handler） |
| 开设 Worktree 表单（仓库、Branch、代码进入方式） | Sandbox.dc.html | 部分 | page.tsx:393-449（表单存在，代码进入方式为单选的默认值，无提交语义） |
| Docker 容器表（运行容器、容器、镜像、Compose 组） | Sandbox.dc.html | 缺失 | 页面无容器表；Docker 仅为资源树中的一行（page.tsx:75） |
| 观测项表（值、方式、可信度、更新于） | Sandbox.dc.html | 部分 | page.tsx:226-232（观测说明文字） |
| 操作任务列表 | Sandbox.dc.html | 部分 | page.tsx:456-466（常量） |
| 安全说明文案 | Sandbox.dc.html | 一致 | page.tsx:474-476 |

**与文档设计的差距**：
- 资源树为常量，观测级别只来自门面返回的常量数组（FR-09-159）。
- 详情缺类型与网络出站字段，接入方式只在对话框中（FR-09-160）。
- 新建沙盒没有动作；接入表单只做本地登记（FR-09-161）。
- 门面调用存在，但返回的是演示常量（FR-09-162）。
- 页面无心跳与租约内容（FR-09-163）。
- "已安装的 Agent CLI" 无对应内容（FR-09-164）。
- 操作按钮均无处理器（FR-09-165）。
- 导航描述与页面内容不符（frontend/src/lib/nav/registry.ts:600）。

### 4.7.2 /identity

**文件**：frontend/src/app/identity/page.tsx。

**布局**：全局应用壳 frontend/src/app/(app)/layout.tsx 与 frontend/src/components/AppShell.tsx 提供顶栏、侧栏与主区；本页只渲染主区内容。

**组件树**：
- initGoogleIdentity 脚本加载与 GSI 初始化（page.tsx:102-120、128-141）
- 会话卡（已登录：邮箱、管理员徽标、登出，:158-199）
- 登录区（未配置提示、GSI 按钮、错误，:201-215）
- 统计卡 Total Members、MFA Enforced、Active Tenants（:223-225）
- Tab：users（成员身份）、tenants（租户空间）（:238-240、:315-319）
- 管理员说明段（:297）

**状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常（已登录） | session 存在 | 会话卡与登出按钮（identity-logout） | ✅（page.tsx:185-199） |
| 加载 | GSI 脚本未就绪 | "加载 Google 登录组件…" | ✅（page.tsx:212） |
| 空 | identities、tenants 为空 | 统计为 0，列表为空 | 🟡 数据源为空（store.ts:404-407） |
| 错误 | 登录失败 | identity-login-error 显示错误码 | ✅（page.tsx:213-215） |
| 未配置 | NEXT_PUBLIC_GOOGLE_CLIENT_ID 为空 | 配置缺位提示 | ✅（page.tsx:203） |
| 未授权 | 未登录 | 显示登录入口 | ✅ |
| 未接入 | 成员、租户数据无后端 | 无未接入提示 | ⬜ |
| 禁用 | — | 未定义 | ❓ |

**交互**：

| 操作 | 前置条件 | 结果 | 接口或存储 | 现状 |
|---|---|---|---|---|
| Google 登录 | GSI 已初始化，client id 已配置 | 保存 token，刷新会话 | POST /api/v1/auth/google（frontend/src/lib/auth.ts:131-140） | ✅ |
| 退出登录 | 已登录 | 清除本地 token，刷新 | clearSession（frontend/src/lib/auth.ts:81） | ✅（仅客户端） |
| 打开后台管理 | 管理员 | 跳转 /admin | 路由 | ✅ |

**数据**：useStore 提供 identities（page.tsx:83）与 tenants（:84），两者初始为空（store.ts:404-407），无写入方。会话数据来自 GET /api/v1/auth/me 的回显与本地 token。页面 MFA 统计（:224）依赖 mfa_enabled，数据无来源。

**原型对照**：本组未分配原型，无对照。

**与文档设计的差距**：FR-09-78 缺未接入提示；FR-09-60 无密码登录与 2FA 入口（页面仅 Google）；FR-09-59 页面 MFA 统计无数据来源。

### 4.7.3 /admin

**文件**：frontend/src/app/admin/page.tsx。

**布局**：同 4.7.2，由 frontend/src/app/(app)/layout.tsx 提供全局壳。

**组件树**：未登录门禁 admin-unauth（page.tsx:54-72）；403 门禁 admin-forbidden（:76-100）；管理台 admin-console（:102 起），数据来自 GET /api/v1/admin/status。

**状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 未登录 | session 为空 | "未登录"与前往登录链接（admin-unauth） | ✅（page.tsx:62-64） |
| 未授权 | 已登录但 isAdmin 为假 | "403 无权限"（admin-forbidden） | ✅（page.tsx:76-87） |
| 加载 | load() 进行中 | 加载状态 | ✅（page.tsx:40-49） |
| 正常 | 管理员且状态请求成功 | 管理台 | ✅（page.tsx:102） |
| 错误 | 状态请求失败 | 显示 ADMIN_STATUS_FAILED 或服务端错误码 | ✅（page.tsx:40-46） |
| 空、未接入、禁用 | — | 未定义 | ❓ |

**交互**：前往登录（未登录，跳转 /identity，路由，✅）；返回身份页（无权限，跳转 /identity，路由，✅）。

**数据**：服务端 GET /api/v1/admin/status（crates/star-api-rest/src/auth/google.rs:410-427）；客户端 isAdmin 来自 frontend/src/lib/auth.ts:70。

**原型对照**：本组未分配原型，无对照。

**与文档设计的差距**：门禁已双重实现（FR-09-49），与设计一致；管理台未显示成员或租户真实数据（FR-09-78）。

### 4.7.4 /permission

**文件**：frontend/src/app/permission/page.tsx。

**布局**：同 4.7.2；页面使用 PageHeader 与 SectionTitle 组件（page.tsx:20-27）。

**组件树**：页头 PageHeader（page.tsx:20-27）；方案卡片网格（:29-44）；规则表（:46-69）。

**状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | permissionSchemes、permissionRules 非空 | 方案卡片与规则表 | 🟡 数据源永远为空 |
| 空 | store 初始为空 | 方案网格与规则表无行 | ✅ 呈现为空，但无空态文案 |
| 未接入 | 无后端写入 | 无未接入提示 | ⬜ |
| 加载、错误、未授权、禁用 | — | 页面无对应分支 | ❓ |

**交互**：无。页面为只读展示。

**数据**：useStore 的 permissionSchemes（page.tsx:9）与 permissionRules（:10），两者在 store.ts:410-411 初始为空，无写入方。

**原型对照**：本组未分配原型，无对照。

**与文档设计的差距**：FR-09-71 无方案创建、授予、撤销与规则配置的 UI 与接口；FR-09-78 无未接入提示；FR-09-70 副标题描述 rules-based RBAC，但无自定义 Role 的呈现与限制说明。

### 4.7.5 /tenant

**文件**：frontend/src/app/tenant/page.tsx。

**布局**：同 4.7.2；使用 ListPage 组件（frontend/src/lib/page-builders）。

**组件树**：ListPage，items 为 tenants，searchKeys 为 name、slug，7 列定义（frontend/src/app/tenant/page.tsx:9-27）。

**状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | tenants 非空 | 租户列表 | 🟡 数据源永远为空 |
| 空 | tenants 为空 | ListPage 默认空态 | ✅（实现位置 ❓） |
| 未接入 | 无后端 | 无未接入提示 | ⬜ |
| 加载、错误、未授权、禁用 | — | 页面无对应分支 | ❓ |

**交互**：搜索（由 ListPage 的 searchKeys 驱动，page.tsx:15）；无写入。

**数据**：useStore 的 tenants（page.tsx:7），初始为空（store.ts:404）。字段使用 id、name、slug、plan、status、seat_limit、created_at（page.tsx:12-18）。

**原型对照**：本组未分配原型，无对照。

**与文档设计的差距**：FR-09-64 无状态迁移（suspend、reactivate）的 UI 与接口；FR-09-51 无租户创建入口，租户来源未接通；FR-09-78 无未接入提示。

### 4.7.6 /audit

**文件**：frontend/src/app/audit/page.tsx（10-106 行）。

**布局**：同 4.7.2。该路由在 Next 配置与重定向表中被重定向到 /inbox?type=audit（frontend/src/lib/redirects.ts:111；frontend/src/lib/redirects.shim.cjs:56），页面文件存在但不可达。

**组件树**：页面组件读取 store 的 auditEvents（page.tsx:12），按分类与 AI 过滤渲染事件流，显示哈希链列（frontend/src/types/ids.ts:963-981 定义字段）。

**状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | auditEvents 非空 | 事件流 | ⬜ 不可达（重定向） |
| 空 | auditEvents 为空 | 列表为空 | 🟡 数据源为空（frontend/src/lib/store.ts:449） |
| 未授权 | 无角色 | 无角色检查 | ⬜（page.tsx 全文无 role 判断） |
| 未接入 | 无后端数据源 | 无未接入提示 | ⬜ |
| 加载、错误、禁用 | — | 页面无对应分支 | ❓ |

**交互**：分类过滤与 AI 过滤在页面中存在；无数据写入。

**数据**：store 的 auditEvents（store.ts:449）无写入路径；store.ts:1809 仅在持久化恢复时过滤该字段。

**原型对照**：本组未分配原型，无对照。

**与文档设计的差距**：FR-09-94 页面不可达且无数据源；FR-09-87 页面无角色门控；FR-09-100 无持久化来源。

### 4.7.7 /local-runtime

**文件**：frontend/src/app/local-runtime/page.tsx。

**布局**：同 4.7.2。

**组件树**：页面渲染 Runtime 表格（page.tsx:34-52）；三重绑定检查清单静态文本（page.tsx:70-76）；60 秒阈值的在线颜色（page.tsx:52）。

**状态矩阵**：

| 状态 | 触发 | 呈现 | 现状 |
|---|---|---|---|
| 正常 | localRuntimes 非空 | Runtime 表格 | 🟡 数据源从未写入（page.tsx:12；store.ts:420） |
| 空 | localRuntimes 为空 | 表格无行 | ✅ 呈现为空 |
| 未接入 | 无后端数据 | 无未接入提示 | ⬜ |
| 未授权、错误、加载、禁用 | — | 页面无对应分支 | ❓ |

**交互**：无写入控件；页面不调用 REST。

**数据**：store 的 localRuntimes（page.tsx:12），初始为空（store.ts:420），无写入方。

**原型对照**：本组未分配原型，无对照。

**与文档设计的差距**：FR-09-134 数据不接通；FR-09-135 检查清单为静态文本；FR-09-110 颜色只区分两种状态；FR-09-137 无未接入标注。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| sandboxd 守护进程入口与停机 | crates/sandboxd/src/bin/sandboxd.rs；crates/sandboxd/src/orchestrator.rs:584-586 | 🟡 | 入口与停机存在；无系统服务单元 |
| sandboxd gRPC 服务 | crates/sandboxd/src/server.rs:43、82、118、149；crates/sandboxd/proto/sandboxd.proto:8-20 | ✅ | 四个 RPC 已实现 |
| sandboxd session 编排 | crates/sandboxd/src/orchestrator.rs:266-300、311-333、391-432、557-579 | 🟡 | 池化、超时回收、审计 fail-closed 路径存在；FIFO 与 LRU 未实现 |
| sandboxd 隔离后端 | crates/sandboxd/src/backend/mod.rs；backend/windows.rs；backend/linux.rs；backend/macos.rs | 🟡 | Windows Job 限额与提权拦截实装；Linux 与 macOS 仅在对应平台编译且未经目标平台验证 |
| sandboxd 策略 | crates/sandboxd/src/policy/mod.rs；policy/network.rs；policy/fs.rs；policy/capability.rs | 🟡 | 决策函数存在；网络与文件系统决策无运行路径调用 |
| sandboxd 审计 | crates/sandboxd/src/audit.rs:133-292 | ✅ | JSONL 与 PostgreSQL 写入存在；违规结构列恒为 NULL |
| sandboxd 健康与指标 | crates/sandboxd/src/health.rs:39-40；crates/sandboxd/src/metrics.rs | ✅ | /healthz 与 /metrics 端点存在 |
| sandboxd Rust 客户端 | crates/sandboxd/src/client.rs:111-300 | ✅ | 连接失败与执行失败均 fail-closed 阻断 |
| sandboxd NEMA 插件 worker 宿主 | crates/sandboxd/src/nema_worker.rs | 🟡 | digest 校验与文件摆渡存在；调用方 ❓ |
| SANDBOX-001 软约束包装器 | scripts/automation/guardian/sandbox.py:61-191 | 🟡 | 包装器存在；无命令行入口 |
| dispatcher 沙盒集成 | scripts/automation/dispatcher.py:75-85、205-206 | 🟡 | 默认经 SANDBOX-001 包装器；无 gRPC 引用 |
| agent 工具 deny-list | crates/agent-bridge/src/sandbox.rs:94-115 | ✅ | 子串匹配执行器 |
| Google 登录与管理员门禁 | crates/star-api-rest/src/auth/google.rs:251、265-271、295-334、410-427 | ✅ | 已进入生产组合 |
| 认证提取器与设备上下文 | crates/star-api-rest/src/auth/oauth/middleware.rs:163-276 | 🟡 | 撤销检查已接入；无设备声明的 GET 放行 |
| 设备 enrollment 与撤销端点 | crates/star-api-rest/src/auth/oauth/device_enrollment.rs:83-88、240-256 | 🟡 | 端点实现完整；生产组合未挂载 |
| OAuth 授权码与 refresh 仓储 | crates/star-pg-adapter/src/repository/oauth_authorization_codes.rs；oauth_refresh_tokens.rs | ✅ | 条件更新与绑定复验 |
| 设备 binding 仓储 | crates/star-pg-adapter/src/repository/device_bindings.rs:41-377 | ✅ | enrollment、撤销、is_active 查询 |
| 撤权 Outbox、Inbox、relay、授权投影 | crates/star-api-rest/src/device_outbox/*.rs | 🟡 | 库与单元测试存在；无生产调用方 |
| Canvas SSE 撤销关闭 | crates/star-api-rest/src/group_api/canvas_event_stream.rs:72-290 | ✅ | 打开、唤醒与租约到期复验 |
| 画布 generation 复验 | crates/star-api-rest/src/group_api/canvas.rs:1942-1981 | ✅ | FOR SHARE 复验 |
| domain-identity | crates/domain-identity/src/lib.rs | 🟡 | 内存服务；无 REST 路由 |
| domain-tenant | crates/domain-tenant/src/lib.rs | 🟡 | 内存服务；无 REST 路由 |
| domain-permission | crates/domain-permission/src/lib.rs | 🟡 | 内存服务；无生产调用方 |
| domain-audit | crates/domain-audit/src/lib.rs:261-1228 | 🟡 | 内存服务；无生产调用方、无持久化、无 REST 路由 |
| 审计中间件 stub | crates/star-api-rest/src/middleware/audit.rs:18-26 | 🟡 | 直通实现 |
| 业务域 owner-local 审计 | crates/star-api-rest/src/group_api/worktrees.rs:709-716；hook_policies.rs:2188-2202；scoped_chat_store.rs:319、405 | ✅ | 写路径落库，未汇入统一审计 |
| 本地运行时领域库 | crates/domain-local-runtime/src/lib.rs；spawn_*.rs；task_execution.rs；kill.rs | 🟡 | 注册、心跳、挂载可用；进程与任务授权库无调用方 |
| 本地运行时 REST | crates/star-api-rest/src/routes/runtime.rs:102-111 | 🟡 | 经 build_supplemental_routers 进入生产组合；无认证、列表不过滤租户 |
| 数据库 W16 设备认证 | db/migrations/2026-10-28-w16-device-auth.sql | ✅ | DDL 与 RLS |
| 数据库 W17 撤权 Outbox 与 Inbox | db/migrations/2026-11-14-w17-device-outbox-inbox.sql | 🟡 | DDL 存在；无运行器应用 |
| 数据库缺陷域审计表 | db/migrations/2026-11-25-defect-domain-phase-a.sql:63 | ✅ | 缺陷域自有表；写入路径 ❓ |
| 前端 /sandbox | frontend/src/app/(app)/sandbox/page.tsx | 🟡 | 资源与门面数据为常量；开设 Worktree 接入 store |
| 前端 /identity、/admin、/permission、/tenant | frontend/src/app/identity/page.tsx；admin/page.tsx；permission/page.tsx；tenant/page.tsx | 🟡 | 登录与门禁可用；成员、租户、权限数据为空 |
| 前端 /audit | frontend/src/app/audit/page.tsx:10-106 | ⬜ | 路由被重定向遮蔽，数据源为空 |
| 前端 /local-runtime | frontend/src/app/local-runtime/page.tsx | 🟡 | 数据源无写入路径 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| sandboxd 网络维与文件系统维未进入运行路径（FR-09-16、FR-09-17） | 子进程的网络出站与越界访问只被审计，不被阻断 | 将 policy/network.rs 与 policy/fs.rs 的决策接入 backend 的 run 路径，违规以 hit_violations 或错误返回，并补齐 Linux 与 macOS 的目标平台验证 |
| sandboxd gRPC 无鉴权（FR-09-14） | 本机任一进程可创建 session 并执行命令 | 增加 gRPC 拦截器与调用方身份（mTLS 或本地凭据），在 CreateSession 前校验 |
| 审计 fail-closed 语义与 spec 不一致（FR-09-30） | 设计要求运行与销毁路径 fail-closed，代码中销毁路径行为 ❓ | 复核销毁路径错误处理，统一为 fail-closed 或在 spec 中记录例外 |
| 停机拒绝错误映射为 FAILED（FR-09-06） | 客户端无法区分"停机中"与"创建失败" | 增加 UNAVAILABLE 映射并在客户端重试 |
| 系统服务单元缺失（FR-09-01） | 宿主无法按系统方式启停与限制资源 | 增加 systemd 与 Windows Service 单元并纳入部署文档 |
| 配置字段无读取点（FR-09-40） | isolation、failover、prometheus_enabled、audit_log_retention_days 的配置不生效 | 对每个字段接入读取点或从 schema 移除，并在 spec 中同步 |
| 统一审计模型未落地（FR-09-79 至 FR-09-103） | 各域审计分散；合规导出与 INV-AU 系列均无对应实现 | 在 crates/domain-audit 上接入持久化适配器与月分区表，并由各域写路径调用；补 REVOKE 与 RLS |
| onboarding 审计端点缺失（FR-09-101） | 前端失败记录只能回落 localStorage | 在 star-api-rest 实装 POST /api/audit/onboarding-failed 并接入 domain-audit |
| OAuth 设备注册与吊销端点未挂载（FR-09-54、FR-09-57） | 设备注册与吊销无生产入口；撤销即时生效的完整链路未闭合 | 将 build_oauth_router 并入 build_production_app，并补生产路由测试 |
| 撤销路径不写 Outbox（FR-09-143） | 撤销事件无法投递到 Collaboration owner | 让生产撤销路径调用 revoke_and_publish，并接入 relay 与 Inbox 消费者 |
| W17 迁移未被运行器应用（FR-09-157） | 撤权 Outbox 与 Inbox 表在生产库中不存在 | 增加迁移运行器与应用顺序，并在启动时校验 |
| 本地运行时 REST 无认证与租户过滤（FR-09-104、FR-09-106、FR-09-107） | 任何知道 runtime_id 的调用方可心跳与挂载；列表跨租户可见 | 在 routes/runtime.rs 接入 AuthenticatedUser 与 tenant 过滤，并检查 owner |
| 本地运行时无吊销与远程停机（FR-09-112、FR-09-113） | 设备吊销无法即时切断本地执行 | 增加 revoke 命令、路由与执行上下文的失效检查 |
| 本地运行时命令白名单与任务授权未接入（FR-09-115、FR-09-126） | 进程启动路径无白名单约束；签名授权不生效 | 将任务授权与 profile 校验接入唯一进程启动路径，并移除任意命令入口 |
| 租户与权限领域无 REST 与持久化（FR-09-64、FR-09-70 至 FR-09-73） | 租户、角色、权限方案不可管理 | 为 domain-tenant 与 domain-permission 增加持久化适配器与 REST 路由 |
| 2FA 与 MFA 未实现（FR-09-59、FR-09-60、FR-09-74） | 受保护动作无二次验证 | 实装 TOTP 验证并在 amr 中标记，接入受保护动作 |
| X-Tenant-Id 未校验（FR-09-53） | 请求头租户与令牌租户可能不一致 | 在认证提取器中比对 X-Tenant-Id 与 JWT tenant_id |
| Credential 无哈希（FR-09-58） | OAuth client secret 占位比对 | 接入 Argon2id 哈希并替换占位比对 |
| 原型差异：沙盒页操作按钮无处理器 | 页面呈现的启动、停止、快照、销毁不可用 | 为四个按钮接入 sandboxd 的 CreateSession 与 DestroySession 或标注为未接入 |
| 原型差异：沙盒页"已安装的 Agent CLI"与 Docker 容器表缺失（FR-09-164） | 页面功能少于原型 | 接入 Agent CLI 探测结果与 Docker 状态，或标注为未接入 |
| 原型差异：沙盒详情的类型与网络出站字段缺失（FR-09-160） | 无法看到沙盒的出站策略 | 由 sandboxd 策略快照提供网络出站字段 |
| 原型差异：标签页内容固定（FR-09-166） | 概览、终端、Docker、观测标签无内容 | 为各标签提供数据来源，或隐藏未接入标签 |
| 数据源为空的页面未显示未接入状态（FR-09-78、FR-09-134） | 用户误以为数据为空而非未接通 | 在 /identity、/permission、/tenant、/local-runtime 增加未接入状态 |
| 导航描述与沙盒页面内容不符（frontend/src/lib/nav/registry.ts:600） | 导航描述与页面不一致 | 同步导航描述与页面标题 |
| 审计页不可达（FR-09-94） | 审计页功能无入口 | 决定审计页的最终去向，并同步重定向表 |
| 系统文案与代码不一致（sandbox/page.tsx:476） | "拿不到宿主控制权"的陈述没有对应的强制路径 | 为该陈述提供授权执行路径的证据，或修改文案 |
| 设备绑定无 project 维度（FR-09-55） | 三重绑定只完成 tenant 与 user | 为 oauth_device_bindings 增加 project 列与校验 |
| 性能基准缺失（FR-09-42） | NFR-P 指标未验证 | 增加 crates/sandboxd/benches 并纳入测试 |

## 7. 验收与测试

**现有测试位置（基线路径存在）**：

| 范围 | 位置 | 覆盖内容 |
|---|---|---|
| sandboxd 单元测试 | crates/sandboxd/tests/unit/test_audit.rs、test_backend_linux.rs、test_backend_macos.rs、test_config.rs、test_metrics.rs、test_orchestrator.rs、test_policy_capability.rs、test_policy_fs.rs、test_policy_network.rs、test_policy_resource.rs | 审计、后端、配置、指标、编排与各策略维度 |
| sandboxd 集成测试 | crates/sandboxd/tests/integration/test_backend_smoke.rs、test_failover_v02_subprocess.rs、test_grpc_create_run_destroy.rs、test_pg_audit_persistence.rs | 后端冒烟、降级子进程、gRPC 生命周期、PG 审计持久化 |
| sandboxd 端到端测试 | crates/sandboxd/tests/e2e/test_dispatcher_integration.rs | dispatcher 集成 |
| sandboxd 客户端内联测试 | crates/sandboxd/src/client.rs:388-392 附近 | FallbackSpec 构造（旧降级规格） |
| 设备授权与画布内联测试 | crates/star-pg-adapter/src/repository/*.rs；crates/star-api-rest/src/device_outbox/auth_policy.rs:122-200 | 授权码、refresh、设备 binding 与撤权策略纯函数 |
| 统一审计内联测试 | crates/domain-audit/src/lib.rs:1293-1400 附近 | 记录、跨租户、AI 元数据、导出、不变量 |
| 本地运行时内联测试 | crates/domain-local-runtime/src/lib.rs:1294-1482 附近；task_execution.rs:1047-1058 | 注册、心跳、挂载、授权与环境透传 |
| agent deny-list | crates/agent-bridge/src/sandbox.rs | 子串匹配执行器 |
| Python 守门测试 | scripts/automation/guardian/tests/test_penetration.py、test_e2e_dispatcher.py 等 | 守门与 dispatcher 集成的脚本测试 |

**已验证（基线静态读取）**：sandboxd 的 fail-closed 产品路径、提权工具名单、环境变量 KEY 记录、JSONL 与 PG 审计写入的调用位置、撤销后的 is_active 检查、画布 generation 复验、scope 精确匹配、Google 管理员门禁、统一审计端口仅内存实现、W17 迁移无运行器引用、local_runtime 无 SQL 迁移、无 benches 与实施报告文件。

**未验证**：
- 本核对未运行任何测试或构建，因此不存在测试通过的结论。
- Linux 与 macOS 后端的隔离效果未在目标平台验证（FR-09-15、FR-09-19）。
- sandboxd 随仓库的样例配置是否可被解析（FR-09-02）。
- 销毁路径的审计错误处理（FR-09-11、FR-09-30）。
- NEMA 插件 worker 的运行入口与调用方（FR-09-46）。
- 缺陷域 defect.audit_events 的写入路径（§4.2）。
- UUIDv7 生成与 ProviderDataBoundary 注册校验（FR-09-51、FR-09-66）。
- 部分 REST 层错误码映射（FR-09-68）。
- 对未变更文件的行号引用沿用源文档，仅抽样复读；其余逐行核对待补。

## 8. 来源与裁决

| 源文档 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| F13-sandbox.md | 沙盒守护进程需求 FR-13-01 至 FR-13-53；/sandbox 页面 4.7.1；数据模型与状态机 | 源文档基线为 637ed19d；FR-13-26 的 fail-open 降级与基线 client.rs:36-37、278-291 的 fail-closed 阻断冲突；FR-13-30 称运行与销毁路径忽略审计错误，基线 orchestrator.rs:405、432 以 `?` 传播；端口 50052 与 SRS 写的 50051 不一致；sandbox 页面已接入开设 Worktree | 产品路径以基线代码为准：fail-closed 阻断（FR-09-26），fail-open 规格退役（FR-09-27）；审计传播以基线为准（FR-09-30）；端口以基线默认值 50052 为准并在 §6 标注与 SRS 的差异 |
| F30-identity-tenant-permission.md | 身份、租户、权限需求 FR-30-01 至 FR-30-34；/identity、/admin、/permission、/tenant 页面 | 源文档称生产 main.rs 使用 build_group_router 与 :155、:157；基线 main.rs:157 改为 build_production_app，并在 lib.rs:230-254 并入 Google 路由；源文档称设备端点未挂载，基线同样未挂载（lib.rs:386-404）；画布复验行号在基线已迁移（canvas.rs:1942-1981） | 生产组合以基线 build_production_app 为准；设备端点未挂载的结论保留（FR-09-54、FR-09-57）；行号以基线为准 |
| F31-audit-compliance.md | 统一审计需求 FR-31-01 至 FR-31-25；/audit 页面；owner-local 审计表清单 | 基线新增缺陷域迁移 2026-11-25-defect-domain-phase-a.sql，其中 defect.audit_events 是缺陷域自有表，不是统一审计表；源文档称 FR-31-25 的审计路由未检出，基线同样未检出 | 统一审计表仍为缺失（FR-09-100）；缺陷域表记为自有表，不计入统一审计 |
| F38-local-runtime-isolation.md | 本地运行时需求 FR-38-01 至 FR-38-34；/local-runtime 页面；领域库与进程库 | 源文档称 runtime 路由挂载于 lib.rs:165-182，基线挂载于 lib.rs:175 并经 build_supplemental_routers 进入生产组合；其余领域代码未变更 | 生产挂载以基线为准（FR-09-104）；其余状态沿用源文档，并已按基线复读 |
| F42-device-delivery.md | 设备授权与可靠投递 FR-42-01 至 FR-42-21；Canvas SSE 撤销关闭；撤权 Outbox 与 Inbox | 源文档称画布复验位于 canvas.rs:1793-1808，基线迁移到 canvas.rs:1942-1981；源文档称 W17 无运行器应用，基线同样无引用；其他设备代码未变更 | 行号以基线为准；状态沿用源文档并经基线 grep 复核（FR-09-139、FR-09-157） |
| 原型：docs/prototypes/2c · 沙盒-html（README.md、Sandbox.dc.html） | 沙盒页面的元素清单：新建沙盒、接入实体机、启动停止快照销毁、详情字段、标签、Worktree 表、开设 Worktree、操作任务、安全说明、Docker 容器表、观测项表、已安装的 Agent CLI | 原型为设计意图，不代表实现；基线页面已接入开设 Worktree，原型对照表按基线代码给出状态 | 原型作为设计来源记录差异（§4.7.1、§6）；实现状态以基线代码为准 |
| README-637ed19d.md | 未作为需求来源使用 | 索引性质，需求内容已由各功能源文档覆盖 | 不采用 |
| docs/prototypes/INDEX.md | 未读取 | 本组只分配 2c · 沙盒-html 原型 | 不采用 |
| 基线代码（68ac4b8f） | 全部现状判定与证据 | 与源文档有行号与状态差异（见上） | 现状以基线代码为准 |
