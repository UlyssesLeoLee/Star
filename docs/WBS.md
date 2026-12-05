# Star WBS

> **状态核对基线：** 本轮 Task Card Agent Harness、Memory Phase 10 与 Google Phase 11 源码状态以本地 `dev@25fd807fd1fb1b37278cea5e3c3ef0cd4e3dc931`（2026-12-04）为基线；其他范围仍按各自行内和修订记录标注的 evidence baseline 核对。本表是项目级索引；行内“已完成”只代表该行列出的范围，不代表整体验收、生产运行或稳定版发布通过。关闭需保留对应需求、设计、代码、测试、环境与结果证据；未运行或环境未知时保持 OPEN / NOT_RUN（见 [需求索引](requirements/README.md)）。

| 编号 | 任务 | 负责人 | 预定开始 | 预定结束 | 实际结束 | 工数(人日) | 进度% | 状态 |
|---|---|---|---|---|---|---|---|---|
| 1 | 要件定义 | Ulysses |  |  | 2026-11-09 |  | 100 | 已完成 |
| 1.1 | 统合要件定义书（docs/requirements.md v7.09） | Ulysses |  |  | 2026-11-09 |  | 100 | 已完成 |
| 1.1.1 | §1–§47 产品定位、域边界、架构义务、MVP 与验收基线 | Ulysses |  |  | 2026-08-25 |  | 100 | 已完成 |
| 1.1.2 | §48 Architecture Agent Graph Viewer 要件 | Ulysses |  |  | 2026-09-16 |  | 100 | 已完成 |
| 1.1.3 | §49 Onboarding（首次启动）要件 | Ulysses |  |  | 2026-09-16 |  | 100 | 已完成 |
| 1.1.4 | §50 Project / Engineering Run / Worktree / Branch 管理与群组体验要件 | Ulysses |  |  | 2026-11-09 |  | 100 | 已完成 |
| 1.2 | 专项 SRS（现行基线与 Draft 候选，分别标注状态；精确目录见需求索引） | Ulysses |  |  | 2026-12-04 |  | 100 | 文档产物完成；候选要件和未验收功能按各自专项行追踪 |
| 1.2.1 | Canvas 系 SRS（7 份） | Ulysses |  |  | 2026-10-31 |  | 100 | 已完成 |
| 1.2.2 | Multica 系 SRS（6 份） | Ulysses |  |  | 2026-10-18 |  | 100 | 已完成 |
| 1.2.3 | Agent 系 SRS（4 份） | Ulysses |  |  | 2026-10-02 |  | 100 | 已完成 |
| 1.2.4 | PreToolUse 守门与 Sandbox SRS（2 份） | Ulysses |  |  | 2026-09-10 |  | 100 | 已完成 |
| 1.2.5 | CLI / 运维 / Vercel 部署 SRS（3 份） | Ulysses |  |  | 2026-11-05 |  | 100 | 已完成 |
| 1.2.6 | Schedule API / Workflow 模板 / W16 载荷安全 / WLD-1 仓库边界 SRS（4 份） | Ulysses |  |  | 2026-11-09 |  | 100 | 已完成 |
| 1.2.7 | Memory Phase 10 SRS（v0.4 Draft 候选；FR/AC 尚未验收） | Ulysses |  |  | 2026-12-04 |  | 100 | 文档产物完成；产品要件批准 OPEN |
| 1.2.8 | Google 登录、多租户与成员授权 SRS（v0.2 实施需求基线；AC-GTA-01..13 尚未运行） | Ulysses |  |  |  |  | 100 | 要件文档与 AC 追踪已建立；实现/环境验收 OPEN |
| 1.2.9 | Agent Harness 组合 SRS（FR-AHC-001..010、AC-AHC-01..08；候选基线） | Ulysses |  |  | 2026-12-04 |  | 100 | 用户已授权功能需求范围；SRS/AC 候选基线待文档评审，CLI/GUI/Memory 实现与全部 AC 仍 OPEN / NOT_RUN |
| 1.3 | 需求追溯模型与 Requirement ID 体系 | Ulysses |  |  | 2026-08-25 |  | 100 | 已完成 |
| 2 | 基本设计 | Ulysses |  |  | 2026-11-08 |  | 100 | 已完成 |
| 2.1 | 统合基本设计书（docs/basic-design.md） | Ulysses |  |  | 2026-11-08 |  | 100 | 已完成 |
| 2.1.1 | §1–§15 架构总览、Domain / Module 划分、Context Map、数据架构、安全边界、状态机、部署拓扑 | Ulysses |  |  | 2026-08-25 |  | 100 | 已完成 |
| 2.1.2 | §11–§12 Architecture Agent Graph Viewer 与 Onboarding 基本设计 | Ulysses |  |  | 2026-09-16 |  | 100 | 已完成 |
| 2.1.3 | §16 渡口 Worktree 群组基本设计（16.1–16.79） | Ulysses |  |  | 2026-11-08 |  | 100 | 已完成 |
| 2.2 | 专项基本设计（BD） | Ulysses |  |  | 2026-11-07 |  | 100 | 已完成 |
| 2.2.1 | Canvas 系 BD | Ulysses |  |  | 2026-10-31 |  | 100 | 已完成 |
| 2.2.2 | Multica / Agent 系 BD | Ulysses |  |  | 2026-10-18 |  | 100 | 已完成 |
| 2.2.3 | 守门 / CLI / Schedule API / W16 载荷安全 / Workflow 模板 BD | Ulysses |  |  | 2026-11-07 |  | 100 | 已完成 |
| 2.2.4 | 运维 / Sandbox / WLD-1 仓库边界 BD | Ulysses |  |  | 2026-11-05 |  | 100 | 已完成 |
| 2.2.5 | Memory Phase 10 基本设计（BD v0.6 Draft；目标设计候选） | Ulysses |  |  | 2026-12-04 |  | 100 | 文档产物完成；不代表产品要件批准或实现验收 |
| 2.2.6 | Google 登录、多租户与成员授权基本设计（BD v0.2） | Ulysses |  |  |  |  | 100 | 设计产物已建立；Project owner 与目标环境验收仍 OPEN |
| 2.2.7 | Agent Harness 组合基本设计（BD v0.1；CLI/GUI tabs 与 canonical Memory fabric） | Ulysses |  |  | 2026-12-04 |  | 100 | 候选设计产物完成；Provider adapter、Runtime、Memory Owner 与目标环境接入 OPEN / NOT_RUN |
| 2.3 | 架构决策与架构视图 | Ulysses |  |  | 2026-10-25 |  | 100 | 已完成 |
| 2.3.1 | ADR 基线（0021–0054 等） | Ulysses |  |  | 2026-10-13 |  | 100 | 已完成 |
| 2.3.2 | LangGraph TMO 架构视图（要件 / 基本 / 详细 + ADR-0046） | Ulysses |  |  | 2026-09-29 |  | 100 | 已完成 |
| 2.3.3 | Agent Runtime 架构视图（SRS / 基本 / 详细 + ADR-0044、0045） | Ulysses |  |  | 2026-09-03 |  | 100 | 已完成 |
| 2.3.4 | Sub-task Binding 架构（ADR-0052 + 3 份文档） | Ulysses |  |  | 2026-09-13 |  | 100 | 已完成 |
| 2.3.5 | CD 交付栈选型（ArgoCD / Kargo / Rollouts，ADR-0054） | Ulysses |  |  | 2026-10-04 |  | 100 | 已完成 |
| 2.3.6 | 渡口架构方向、RLS 策略、平台管理员角色设计 | Ulysses |  |  | 2026-10-25 |  | 100 | 已完成 |
| 2.4 | 设计总册 | Ulysses |  |  | 2026-10-07 |  | 100 | 已完成 |
| 2.4.1 | 外部 / 内部 / 安全 / 运维 / 集成 / AI Agent 设计总册 | Ulysses |  |  | 2026-09-01 |  | 100 | 已完成 |
| 2.4.2 | 运行时设计（runtime-design） | Ulysses |  |  | 2026-10-07 |  | 100 | 已完成 |
| 3 | 详细设计 | Ulysses |  |  |  |  |  | 进行中 |
| 3.1 | 专项详细设计（DD） | Ulysses |  |  | 2026-11-08 |  | 100 | 已完成 |
| 3.1.1 | Canvas 系 DD | Ulysses |  |  | 2026-10-31 |  | 100 | 已完成 |
| 3.1.2 | Multica 系 DD | Ulysses |  |  | 2026-10-18 |  | 100 | 已完成 |
| 3.1.3 | Worktree 群组 / 本地基础设施 / Rust 服务复用 / 共享任务 DD | Ulysses |  |  | 2026-11-05 |  | 100 | 已完成 |
| 3.1.4 | Agent 关系 / Schedule API / W16 载荷安全 / Workflow 模板 DD | Ulysses |  |  | 2026-11-07 |  | 100 | 已完成 |
| 3.1.5 | 守门 / Sandbox / WLD-1 / 运维 / 9F4J 授权分类 DD | Ulysses |  |  | 2026-11-08 |  | 100 | 已完成 |
| 3.1.6 | Memory Phase 10 详细设计与独立文档复核（候选基线；10.7.1） | Ulysses |  |  | 2026-12-04 |  | 100 | 复核完成；不代表产品批准或实现验收 |
| 3.1.7 | Google 登录、多租户与成员授权详细设计及独立复核（Phase 11） | Ulysses |  |  |  |  | 100 | 文档/code review 范围已核对；Project owner currentness 集成与 AC 验收 OPEN |
| 3.1.8 | Agent Harness 组合详细设计（DD v0.1；profile、authorization、CLI/GUI、Memory、lifecycle） | Ulysses |  |  | 2026-12-04 |  | 100 | 候选契约文档完成；未证明实现，数据库/RLS/OAuth/sandbox/provider 与 AC 仍 OPEN / NOT_RUN |
| 3.2 | 数据设计 | Ulysses |  |  |  |  |  | 进行中 |
| 3.2.1 | 数据设计总册（data-design） | Ulysses |  |  | 2026-10-18 |  | 100 | 已完成 |
| 3.2.2 | 100 表 IPA 表定义与 Work / Transaction / Master 三类分类 | Ulysses |  |  | 2026-10-25 |  | 100 | 已完成 |
| 3.2.3 | DB 迁移与角色 / RLS（`db/migrations` 当前 111 个 `.sql` 文件；逐迁移核对版本顺序、目标表 RLS/角色授权及目标库执行证据） | Ulysses |  |  |  |  |  | 进行中 |
| 3.3 | API 与前端设计 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 3.3.1 | REST / MCP API 设计 | Ulysses |  |  | 2026-09-08 |  | 100 | 已完成 |
| 3.3.2 | MCP 能力管理 API 设计 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 3.3.3 | 前端设计（总体、UI 重设计、三栏架构） | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 3.3.4 | Settings 能力管理设计 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 3.4 | 部署详细设计（docs/deployment） | Ulysses |  |  | 2026-11-04 |  | 100 | 已完成 |
| 4 | 测试设计 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 4.1 | 总体测试设计书（test-design v0.8） | Ulysses |  |  | 2026-09-10 |  | 100 | 已完成 |
| 4.2 | 专项测试设计（运维 / Sandbox / Worktree Canvas / WLD-1） | Ulysses |  |  | 2026-11-09 |  | 100 | 已完成 |
| 4.3 | UAT 设计与计划 | Ulysses |  |  | 2026-09-08 |  | 100 | 已完成 |
| 4.4 | 性能测试设计 | Ulysses |  |  | 2026-09-08 |  | 100 | 已完成 |
| 4.5 | Settings 能力管理测试设计 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 4.6 | Memory Phase 10 测试设计（FR-MM → AC-MM-01、AC-MM-02、AC-MM-03、AC-MM-04、AC-MM-05、AC-MM-06、AC-MM-07、AC-MM-08 追踪） | Ulysses |  |  | 2026-12-04 |  | 100 | 计划完成；全部 AC NOT_RUN |
| 4.7 | Google 登录、多租户与成员授权测试设计（FR-GTA → AC-GTA-01..13 追踪） | Ulysses |  |  |  |  | 100 | 测试设计已建立；AC-GTA-01..13 全部 NOT_RUN |
| 4.8 | Agent Harness 组合测试设计（FR-AHC → AC-AHC-01..08 追踪） | Ulysses |  |  | 2026-12-04 |  | 100 | 测试设计与 contract check 完成；功能、Provider、DB/RLS、GUI、Runtime 与目标验收全部 OPEN / NOT_RUN |
| 5 | 后端与基础服务实装 | Ulysses |  |  |  |  |  | 进行中 |
| 5.1 | 领域层 | Ulysses |  |  |  |  |  | 进行中 |
| 5.1.1 | 25 个 domain-* crate 骨架与领域逻辑（P3-A） | Ulysses |  |  | 2026-08-29 |  | 100 | 已完成 |
| 5.1.2 | domain-* 真实数据接入与跨域 Saga（P3-B） | Ulysses |  |  |  |  |  | 进行中 |
| 5.1.3 | workspace 全 target / 全 feature 编译基线（CI cargo check） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 5.2 | MCP 服务 | Ulysses |  |  |  |  |  | 进行中 |
| 5.2.1 | MCP stdio transport | Ulysses |  |  | 2026-08-27 |  | 100 | 已完成 |
| 5.2.2 | MCP Streamable HTTP（session 重连、server-push、Last-Event-ID、DELETE） | Ulysses |  |  | 2026-08-29 |  | 100 | 已完成 |
| 5.2.3 | 16 个 MCP tool 真实化 | Ulysses |  |  | 2026-09-05 |  | 100 | 已完成 |
| 5.2.4 | MCP Prompts 与 Resources 实际模板和资源类型 | Ulysses |  |  |  |  |  | 进行中 |
| 5.3 | REST API（star-api-rest） | Ulysses |  |  |  |  |  | 进行中 |
| 5.3.1 | REST 路由骨架（Phase L） | Ulysses |  |  | 2026-09-02 |  | 100 | 已完成 |
| 5.3.2 | REST 真实业务接入与非 mock 端到端部署 | Ulysses |  |  |  |  |  | 进行中 |
| 5.3.3 | Google OIDC 基础登录、/auth/me 与管理员状态端点（既有范围） | Ulysses |  |  | 2026-11-11 |  | 100 | 该行范围已完成；不代表多租户/多用户 Phase 11 验收 |
| 5.3.4 | 工作区本地文件只读桥接 API（白名单根与路径逃逸防护） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 5.3.5 | Google 多租户/多用户 Identity Owner：个人租户首次开户、邀请加入团队、membership 生命周期与请求级 currentness | Ulysses |  |  |  |  |  | PARTIAL；Project owner currentness API、数据库/RLS/grants 与 AC-GTA 门禁 OPEN |
| 5.4 | Star CLI（domain-cli / star-cli） | Ulysses |  |  | 2026-08-27 |  | 100 | 已完成 |
| 5.5 | 基础服务 | Ulysses |  |  |  |  |  | 进行中 |
| 5.5.1 | Saga / EventBus / TaskQueue / Cache / SSE / Webhook / Quota / Telemetry 等基础服务 crate | Ulysses |  |  | 2026-09-07 |  | 100 | 已完成 |
| 5.5.2 | 凭证管理 V2（star-credential / ai-vault / KMS） | Ulysses |  |  | 2026-09-04 |  | 100 | 已完成 |
| 5.5.3 | PostgreSQL adapter（star-pg-adapter） | Ulysses |  |  |  |  |  | 进行中 |
| 5.5.4 | BFF（bff） | Ulysses |  |  |  |  |  | 进行中 |
| 5.5.5 | 跨平台进程 spawn / kill（Linux setsid + cgroup、macOS setpgid、Windows Job Object） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 5.5.6 | Rust 原生消息传输 provider（platform-messaging，NATS 可替换 adapter） | Ulysses |  |  |  |  |  | 进行中 |
| 6 | Agent 与自动化能力实装 | Ulysses |  |  |  |  |  | 进行中 |
| 6.1 | LangGraph TMO 7 节点、SA-10 与 /api/tmo 端点 | Ulysses |  |  | 2026-09-05 |  | 100 | 已完成 |
| 6.2 | STAR Agent Runtime 双模式实装骨架 (Python LangGraph 语义 28 模块 3943 行 + Rust ECS 骨架 3390 行, 136+52 tests) | Ulysses |  |  | 2026-11-14 |  | 90 | 进行中 |
| 6.2.1 | Rust Scheduler 有界 Ready Queue（提供 RuntimeConfig 构造与 5 种溢出结果；Persist/Delay 明确交接调用方，不冒充已持久化；去重、优先级淘汰；7 unit + 52 integration tests、fmt、clippy 通过） | Ulysses |  |  | 2026-12-04 |  | 100 | 已完成 |
| 6.3 | Sub-task Binding 实装 (M-26..M-33 8 模块 + 3 DDL + UI modal/API, 71 tests) | Ulysses |  |  | 2026-11-14 |  | 90 | 进行中 |
| 6.4 | PreToolUse 安全拦截层（guardian） | Ulysses |  |  | 2026-09-10 |  | 100 | 已完成 |
| 6.5 | 子代理 Sandbox | Ulysses |  |  |  |  |  | 进行中 |
| 6.5.1 | Python 软约束 Sandbox（v37） | Ulysses |  |  | 2026-09-10 |  | 100 | 已完成 |
| 6.5.2 | sandboxd 独立 daemon 实装 (tonic 4 RPC + 4 维隔离 + 三平台 backend + 91 tests) | Ulysses |  |  | 2026-11-14 |  | 90 | 进行中 |
| 6.6 | 自动化 Python 脚本体系与调试控制台 | Ulysses |  |  | 2026-09-02 |  | 100 | 已完成 |
| 6.7 | Memory Phase 10 产品实现（owner API、持久存储、检索、Run snapshot 与 UI 接线） | Ulysses |  |  |  |  |  | 已授权 / PARTIAL；`dev@25fd807f` 已集成 versioned contract、IdentityHomeTenantAnchorV1、user-global actor/home-tenant anchor 与偏好记忆存储 repository/migration；`cargo test -p star-pg-adapter --all-targets --locked -j 4` 为 42 passed，9 个数据库/目标环境用例 ignored，migration 未在目标 DB 应用。仍缺 current authorization receipt/verifier、owner API/read/retrieval、scope allowlist/index、生产 RLS/grants、KMS/profile、Run snapshot、Runtime/UI 接线；AC-MM-01..08 NOT_RUN。home tenant 仅为 RLS 锚点，不授予访问权 |
| 7 | Worktree-first 平台（W0–W16） | Ulysses |  |  |  |  |  | 进行中 |
| 7.1 | W0 安全收敛基线（main / dev / worktree 收敛） | Ulysses |  |  |  |  |  | 进行中 |
| 7.2 | W1 设计基线对账（需求 / 基本 / 详细设计逐条追踪矩阵） | Ulysses |  |  |  |  |  | 进行中 |
| 7.3 | W2 Project / Run 身份与 hostless 目录 | Ulysses |  |  |  |  |  | 进行中 |
| 7.4 | W3 Worktree / Branch 生命周期 | Ulysses |  |  |  |  |  | 进行中 |
| 7.5 | W4 跨 App owner 契约 | Ulysses |  |  |  |  |  | 进行中 |
| 7.6 | W5 原生 Hook 与策略 UI（Rust 强制链） | Ulysses |  |  |  |  |  | 进行中 |
| 7.7 | W6 任务管理与 Task Card 生命周期 | Ulysses |  |  |  |  |  | 进行中 |
| 7.8 | W7 Provider-neutral Agent Harness 组合与执行闭环 | Ulysses |  |  |  |  |  | 进行中 |
| 7.8.1 | Versioned Provider / adapter / profile / capability registry 与签名身份核验 | Ulysses |  |  |  |  |  | OPEN / NOT_RUN |
| 7.8.2 | Task Card 外部 Agent 原生 CLI session（真实 provider、Task/Worktree 绑定、Runtime/sandbox、预算、cancel/drain；保留 provider 自身执行循环） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN |
| 7.8.3 | Task Card 外部 Agent GUI 独立 session（provider capability、平台选择、embedded 或 companion window、单独授权与关闭/撤销；不复用浏览器 Cookie） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN |
| 7.8.4 | Star canonical Memory fabric / Memory Owner 接入（task-card、canvas、worktree、lane、project、user-global scope 与逐 owner 当前授权） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN |
| 7.8.5 | CLI/GUI 跨 Provider 记忆交换（仅由 Star Memory Owner 授权的 MemoryRef/摘要；显式 scope allowlist、来源/版本/freshness/visibility/lineage、受控 egress、候选写回/evidence receipt、冲突固定/解决；禁止同步 provider 私有记忆或完整 transcript） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN |
| 7.8.6 | 撤权与 currentness 隔离、cancel/drain/recovery、有界资源/队列/egress、Star 独立 validator 与 owner result writeback；provider 自报成功不能关闭任务 | Ulysses |  |  |  |  |  | OPEN / NOT_RUN |
| 7.8.7 | 每个受支持 Provider/version 的端到端集成和目标环境验收 | Ulysses |  |  |  |  |  | OPEN / NOT_RUN |
| 7.9 | W8 事件传输与 owner settlement | Ulysses |  |  |  |  |  | 进行中 |
| 7.9.1 | W8 PostgreSQL 验收（grants / RLS / 并发 / 重放 / 持久回执） | Ulysses |  |  | 2026-11-09 |  | 100 | 已完成 |
| 7.9.2 | 9F4J 原生事件授权错误分类与 BI 接收适配器接线 | Ulysses |  |  | 2026-11-09 |  | 100 | 已完成 |
| 7.9.3 | mTLS 与服务身份供应、commit-before-ACK 恢复矩阵 (e2e 4 TLS 用例 + PG 撤销 opt-in; 恢复矩阵留 P3) | Ulysses |  |  | 2026-11-14 |  | 70 | 进行中 |
| 7.10 | W9 Schedule / Loop Worker | Ulysses |  |  |  |  |  | 进行中 |
| 7.11 | W10 BI / Benchmark 产品闭环 | Ulysses |  |  |  |  |  | 进行中 |
| 7.12 | W11 Multipass / K3s Infrastructure Manager | Ulysses |  |  |  |  |  | 进行中 |
| 7.13 | W12 Agent 扩展能力与插件热插拔 (第一阶段: capability profile 固定 + 插件生命周期状态机; 235 tests) | Ulysses |  |  | 2026-11-14 |  | 50 | 进行中 |
| 7.14 | W13 跨 App 导航与交互 | Ulysses |  |  |  |  |  | 进行中 |
| 7.15 | W14 Rust 桌面内存与并行验收 | Ulysses |  |  |  |  |  | 进行中 |
| 7.16 | W15 商业发布与系统验收 |  |  |  |  |  | 0 | 未开始 |
| 7.17 | W16 低消耗实时协作、草稿与冲突闭环 | Ulysses |  |  |  |  |  | 进行中 |
| 7.17.1 | W16-A 设备撤销 HTTP 的 PostgreSQL 验收 | Ulysses |  |  | 2026-10-31 |  | 100 | 已完成 |
| 7.17.2 | W16-C 载荷安全 envelope core | Ulysses |  |  |  |  |  | 进行中 |
| 7.17.3 | 持久 Outbox owner 契约核心 (Identity Outbox → Collaboration Inbox: 幂等/游标/gap fail-closed/有界重放/退避-drain; 31 tests; 跨实例恢复与 p99 验证留后续) | Ulysses |  |  | 2026-11-14 |  | 70 | 进行中 |
| 7.17.4 | W16-D 草稿与冲突闭环 |  |  |  |  |  | 0 | 未开始 |
| 8 | 前端与桌面实装 | Ulysses |  |  |  |  |  | 进行中 |
| 8.1 | 应用壳、导航、多语言与主题 | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 8.1.1 | AppShell / Sidebar / ⌘K 命令面板 / 五 tab 命名 | Ulysses |  |  | 2026-08-29 |  | 100 | 已完成 |
| 8.1.2 | PWA 与移动端导航 | Ulysses |  |  | 2026-09-01 |  | 100 | 已完成 |
| 8.1.3 | 导航分层重构与去重（Worktree 集中到 Project Worktree Index） | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.1.4 | 左侧导航 5 组结构重排 | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 8.1.5 | 导航完整性测试（registry 死链扫描） | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.1.6 | 三语 i18n 全覆盖（en / zh-CN / ja） | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.1.7 | 主题系统与弹层实色 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.2 | 看板、规划与任务卡 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.2.1 | Kanban 看板（列增删改名、拖拽、新增任务） | Ulysses |  |  | 2026-08-29 |  | 100 | 已完成 |
| 8.2.2 | Gantt 甘特（拖拽、缩放、依赖线、冲突检查） | Ulysses |  |  | 2026-08-29 |  | 100 | 已完成 |
| 8.2.3 | WorkItem 详情抽屉 | Ulysses |  |  | 2026-08-31 |  | 100 | 已完成 |
| 8.2.4 | 任务卡关联多文档 | Ulysses |  |  | 2026-11-11 |  | 100 | 已完成 |
| 8.2.5 | 子任务层级、文件子任务与 IPA 技能关联 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.2.6 | 任务卡实色卡片与卡内终端标签页 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.2.7 | 项目页上下两块标签页（Tabs + FilterBar） | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.3 | Project / Run / Worktree 页面 | Ulysses |  |  |  |  |  | 进行中 |
| 8.3.1 | Project → Run → Worktree → Branch 导航与 Run Apps 标签页 | Ulysses |  |  |  |  |  | 进行中 |
| 8.3.2 | Git 绑定面板与 Worktree 本地目录 / 远端 branch 自动识别 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.3.3 | 本地文件夹桥接前端（LocalFolderBrowser） | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.4 | IPA 技能体系与文件即任务 | Ulysses |  |  |  |  |  | 进行中 |
| 8.4.1 | IPA 技能目录（237 个技能、16 组） | Ulysses |  |  | 2026-11-11 |  | 100 | 已完成 |
| 8.4.2 | 项目页 IPA 技能标签页（237 个专属栏位 × 16 个 WBS 列） | Ulysses |  |  | 2026-11-11 |  | 100 | 已完成 |
| 8.4.3 | 文件即任务（.NEMA 侧车） | Ulysses |  |  | 2026-11-11 |  | 100 | 已完成 |
| 8.4.4 | .nema 文件系统监听与任务状态回写 (轮询 workspace-files 桥接 + 已绑定 WorkItem 自动回写) | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 8.4.5 | 站内 Markdown 预览器 | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 8.5 | Canvas | Ulysses |  |  |  |  |  | 进行中 |
| 8.5.1 | Canvas 输入 / 输出端点与连接线吸附 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.5.2 | Canvas 游戏化 P0（弹幕 Roguelike 像素风前端可玩版） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 8.5.3 | Canvas 游戏化其余设计范围（5 种弹幕模式、大招、Roguelike 升级） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 8.6 | Agent View 与工作流 | Ulysses |  |  |  |  |  | 进行中 |
| 8.6.1 | n8n 级工作流构建器 UI | Ulysses |  |  | 2026-11-11 |  | 100 | 已完成 |
| 8.6.2 | 工作流持久化 (命名保存/加载/删除, localStorage 持久) | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 8.6.3 | Architecture Agent Graph Viewer 前端（Phase 1，MSW mock 数据） | Ulysses |  |  | 2026-09-16 |  | 100 | 已完成 |
| 8.7 | 设置与管理 | Ulysses |  |  |  |  |  | 进行中 |
| 8.7.1 | Google 登录前端与管理员后台 | Ulysses |  |  | 2026-11-11 |  | 100 | 已完成 |
| 8.7.2 | Settings 能力管理（Skills / MCP / Plugins） | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.7.3 | Settings Hooks 可视化策略页 | Ulysses |  |  | 2026-10-01 |  | 100 | 已完成 |
| 8.7.4 | 开发者控制台与出站 Webhook 管理页 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.7.5 | 首次启动 Onboarding 前端（API Key 探测、重试、解决步骤） | Ulysses |  |  | 2026-09-16 |  | 100 | 已完成 |
| 8.7.6 | Google 多租户界面（tenant 切换、团队邀请与成员管理） | Ulysses |  |  |  |  |  | 前端代码切片已接入；typecheck/browser/OAuth 环境验收仍 OPEN / NOT_RUN |
| 8.7.7 | Task Card Agent CLI 选项卡 UI 与真实 session/authorization 状态 | Ulysses |  |  |  |  |  | PARTIAL / OPEN；Task Card 提供跳转至 Star Worktree Task CLI 的入口，但 provider session、Runtime 和当前授权状态尚未由该抽屉接通；这不是外部 provider session，本地命令记录不算执行 |
| 8.7.8 | Task Card Agent GUI 独立选项卡 UI（embedded/companion capability 与平台状态） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；独立 Agent GUI tab 与禁用状态已实现；尚无经验证 Provider GUI capability，因此不能打开外部 GUI |
| 8.7.9 | Task Card Shared Memory 选项卡 UI（scope allowlist、lineage/freshness/visibility、candidate/conflict/receipt） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；独立 tab 与 fail-closed 未接入状态已实现；dev 有限 user-global preference storage seam 尚未接到 Memory Owner read/current authorization、Task scope UI、allowlist、跨 provider 记忆交换与持久回执 |
| 8.8 | 桌面应用（Tauri） | Ulysses |  |  |  |  |  | 进行中 |
| 8.8.1 | Tauri 桌面 PoC（前端、Rust IPC、三平台构建、签名 / 公证 / 自动更新代码） | Ulysses |  |  | 2026-10-01 |  | 100 | 已完成 |
| 8.8.2 | 稳定版桌面打包与 SBOM / attestation | Ulysses |  |  |  |  |  | 进行中 |
| 8.8.3 | 桌面签名密钥管理与更新通道验证 | Ulysses |  |  |  |  |  | 进行中 |
| 9 | 测试实施与质量保证 | Ulysses |  |  |  |  |  | 进行中 |
| 9.1 | Rust 单元测试（workspace --lib） | Ulysses |  |  |  |  | 99 | 进行中 |
| 9.2 | 前端 Vitest 单元测试 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 9.3 | Playwright E2E 与 UAT 固定数据 | Ulysses |  |  | 2026-09-07 |  | 100 | 已完成 |
| 9.4 | star-flash-mock 回归与跨项目 mock 切换校验 | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 9.5 | 覆盖率基线（tarpaulin，advisory） | Ulysses |  |  | 2026-09-28 |  | 100 | 已完成 |
| 9.6 | 覆盖率提升至 90% (第一批: 6 crate +252 用例, 5138 行) | Ulysses |  |  | 2026-11-14 |  | 60 | 进行中 |
| 9.7 | 安全测试执行（租户隔离 / RLS / 载荷安全） | Ulysses |  |  |  |  |  | 进行中 |
| 9.8 | UAT 实施（UAT-PLAN-OPS-001） |  |  |  |  |  | 0 | 未开始 |
| 9.9 | 性能测试执行 |  |  |  |  |  | 0 | 未开始 |
| 9.10 | star-api-rest workspace_files 的 2 个 Linux 失败用例修复 (CI 实证已解决: Rust workspace tests + 三平台 smoke 全绿) | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 9.11 | guardian 测试覆盖率达到 85% 并清零 pyflakes 告警 (实达 87%) | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 9.12 | Memory AC-MM-01..08 owner / PostgreSQL-RLS / Runtime / UI / E2E 验收执行 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN |
| 9.13 | Google AC-GTA-01..13 PostgreSQL-RLS / OAuth / 撤权 / Project owner / browser 验收执行 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN |
| 9.14 | Agent Harness AC-AHC-01..08：真实 CLI/GUI、各 scope Memory、冲突/revoke、目标 DB/RLS 与 owner evidence 验收 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN |
| 10 | CI/CD 与发布 | Ulysses |  |  |  |  |  | 进行中 |
| 10.1 | CI 流水线 | Ulysses |  |  |  |  |  | 进行中 |
| 10.1.1 | CI 基线（Rust / e2e / 跨平台 / 前端） | Ulysses |  |  | 2026-08-29 |  | 100 | 已完成 |
| 10.1.2 | CI 红灯清零（Linux 编译错误、桌面打包路径、全仓格式化、markdownlint） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.3 | CI 重构（路径过滤、聚合门禁、actionlint、Action SHA 固定、全 workspace 单测强制） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.4 | 分支保护 ruleset（main 需 PR 与必需检查，dev 禁删除与强推） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.5 | WASM Build 修复（graph-core 的 tokio / mio、uuid 随机源、relationship-engine-wasm 依赖） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.6 | p1e-integration clippy 修复（terminal-stack 文档注释缩进） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.7 | PreToolUse guard CI 通过（pytest 与 lint） | Ulysses |  |  |  |  |  | 进行中 |
| 10.2 | 供应链门禁 | Ulysses |  |  |  |  |  | 进行中 |
| 10.2.1 | 许可门禁（cargo-deny licenses / bans / sources） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.2.2 | 漏洞门禁（cargo-audit 与 deny advisories） | Ulysses |  |  |  |  |  | 进行中 |
| 10.2.3 | 依赖漏洞处置（4 advisory audit.toml 显式处置 + followup 计划; rusqlite 升级被 sqlx links 锁死） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.3 | 发布编排 | Ulysses |  |  |  |  |  | 进行中 |
| 10.3.1 | 统一发布编排 release.yml（预检与 draft Release） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.3.2 | release.yml 真实发布路径验证 (preflight 组件级全过 + 旧 tag fail-closed 实证; 真实 tag e2e 留正式 release) | Ulysses |  |  | 2026-11-14 |  | 85 | 进行中 |
| 10.3.3 | star-stable-release GitHub environment 与 required reviewers (environment + UlyssesLeoLee reviewer + main branch policy) | Ulysses |  |  | 2026-11-14 |  | 100 | 已完成 |
| 10.3.4 | 桌面 SBOM 校验器与 cargo-sbom 输出格式适配 (validate_sbom.js 等价形态 DESCRIBES-A/B + 6 处内联 JS 替换) | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.4 | 稳定版发布闭环（v1.0.6，W0–W9） | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.1 | W0 发行矩阵与版本所有权 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.2 | W1 项目法律身份与 NOTICE（统一为 MIT） | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.3 | W2 Rust / JS 锁与目标依赖闭包 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.4 | W3 BOM、签名与 provenance | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.5 | W4 强制 CI 与 Action / 工具完整性 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.6 | W5 桌面发行闭环 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.7 | W6 Web / Vercel 发布闭环 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.8 | W7 Star 容器与部署供应链 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.9 | W8 Multipass / K3s 测试文档与两实例验收 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.10 | W9 Release candidate 验证与审批门 |  |  |  |  |  | 0 | 未开始 |
| 11 | 部署与运维 | Ulysses |  |  |  |  |  | 进行中 |
| 11.1 | 本地 k3s 部署（star-api-rest、BFF、Envoy、kustomize） | Ulysses |  |  |  |  |  | 进行中 |
| 11.2 | Helm chart（deploy/helm/star） | Ulysses |  |  |  |  |  | 进行中 |
| 11.3 | GitOps（ArgoCD / Kargo / Rollouts） | Ulysses |  |  |  |  |  | 进行中 |
| 11.4 | Vercel 前端生产部署 | Ulysses |  |  | 2026-11-11 |  | 100 | 已完成 |
| 11.5 | Vercel 预览部署失败修复（rootDirectory=frontend + .vercelignore） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 11.6 | Neon 数据库部署与运行证明 | Ulysses |  |  |  |  |  | 进行中 |
| 12 | 项目治理 | Ulysses |  |  |  |  |  | 进行中 |
| 12.1 | AGENTS.md 守门规则与修订历史体系 | Ulysses |  |  | 2026-11-05 |  | 100 | 已完成 |
| 12.2 | 审批与签字政策演进（代签 → Mavis 审核） | Ulysses |  |  | 2026-09-10 |  | 100 | 已完成 |
| 12.3 | 5 域 Lead 真人寻访与追溯签字 | Ulysses |  |  | 2026-09-10 |  |  | 已取消 |
| 12.4 | Rust 1.99.1 工具链基线对齐 | Ulysses |  |  | 2026-11-05 |  | 100 | 已完成 |
| 12.5 | 交付资产清理（退役 Canvas 游戏服务身份） | Ulysses |  |  |  |  |  | 进行中 |
| 12.6 | star-game 独立游戏后端服务 | Ulysses |  |  | 2026-10-30 |  |  | 已取消 |
| 12.7 | 代码健康度重构（RF-001 T1–T3） | Ulysses |  |  |  |  |  | 进行中 |

## 开放项详细 WBS 入口

以下文件用于拆解主表开放范围；它们是计划/阶段证据入口，历史快照不能单独证明当前验收通过。集成代码或环境发生变化后，须按当前 `dev` 重新核对并更新对应阶段状态。

| 主表范围 | 详细 WBS / 证据入口 | 关闭核对重点 |
|---|---|---|
| 5.1.2（缺陷子域） | [缺陷管理 WBS](architecture/DEFECT-WBS-2026-11-23.md) | 此入口仅覆盖缺陷 CA01–CA05；其他 domain-* 与跨域 Saga 必须分别补充其证据入口。缺陷项按 owner/阶段闭合，并区分本地代码与测试、disposable PostgreSQL/Neon、当前授权、E2E 和生产证据 |
| 5.3.2 REST 后端接入 | [后端补全 WBS](architecture/2026-11-14-backend-support/WBS-BACKEND-SUPPORT-001.md) | 当前路由、owner 持久化、授权与真实端到端证据 |
| 1.2.7、2.2.5、3.1.6、4.6、6.7、9.12 Memory Phase 10 | [Lane Workspace WBS](architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)、[Memory SRS](requirements/SRS-MEMORY-MANAGEMENT-001.md)、[Memory BD](basic-design/BD-MEMORY-MANAGEMENT-001.md)、[Memory DD](detailed-design/DD-MEMORY-MANAGEMENT-001.md)、[Memory TD](test-design/TD-MEMORY-MANAGEMENT-001.md)、[独立设计复核](reviews/MEMORY-DESIGN-REMEDIATION-REVIEW-001.md) | SRS/BD/DD/TD 文档产物与 10.7.1 独立文档复核完成；FR 仍为 Draft 候选，产品实现已授权且 PARTIAL；AC-MM-01..08 仍 NOT_RUN。不得以设计、合同或 identity anchor 完成替代 owner/API、持久化、Runtime、UI、目标环境或生产验收 |
| 1.2.8、2.2.6、3.1.7、4.7、5.3.5、8.7.6、9.13 Google Tenant Auth Phase 11 | [Lane Workspace WBS Phase 11](architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)、[Google Tenant Auth SRS](requirements/SRS-GOOGLE-TENANT-AUTH-001.md)、[BD](basic-design/BD-GOOGLE-TENANT-AUTH-001.md)、[DD](detailed-design/DD-GOOGLE-TENANT-AUTH-001.md)、[TD](test-design/TD-GOOGLE-TENANT-AUTH-001.md) | 首次 Google 登录创建个人 tenant；团队通过邀请加入。代码切片不等于端到端验收；Project owner currentness、目标 PostgreSQL/RLS/grants、真实 OAuth、browser/integration 与 AC-GTA-01..13 仍 OPEN / NOT_RUN。Tenant membership/JWT tenant 不授权 Project。 |
| 1.2.9、2.2.7、3.1.8、4.8、7.8.1–7.8.7、8.7.7–8.7.9、9.14 Agent Harness Composition | [SRS](requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md)、[BD](basic-design/BD-AGENT-HARNESS-COMPOSITION-001.md)、[DD](detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md)、[TD](test-design/TD-AGENT-HARNESS-COMPOSITION-001.md)、[研究](research/agent-harness-composition-20261204.md) | SRS/BD/DD/TD 与契约追踪仅作为候选设计产物；UI 选项卡、adapter contract 与真实 Provider/Runtime/Memory Owner 接通是不同阶段。CLI、GUI 和 canonical Memory fabric 分别跟踪；AC-AHC-01..08、目标 PostgreSQL/RLS/grants、OAuth、GUI、安全 sandbox、冲突/revoke 与 owner receipts 全部 OPEN / NOT_RUN。多 scope 组合须逐项 allowlist 和 owner currentness；Task Card/Canvas 不隐式继承。 |
| 7.1–7.17 Worktree-first 平台 | [Worktree Group WBS](implementation-plans/WORKTREE-GROUP-NEXT-WBS-2026-10-18.md)、[Lane Workspace WBS](architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)、[运行时平台 WBS](implementation-plans/WBS-PLATFORM-RUNTIME-DELTA-20261018.md)、[Run Lifecycle WBS](implementation-plans/WBS-RUN-LIFECYCLE-DELTA-20261018.md) | 逐 owner/阶段检查当前 dev；目标数据库、真实网络、恢复、授权与性能门禁不能由局部测试替代 |
| 8.3–8.8 前端与桌面 | [UI 后续 WBS](implementation-plans/WBS-UI-PLAN-NEXT-20261022.md) | 已接入能力与预览/mock 区分；桌面发行、签名与辅助技术验收单独闭合 |
| 10.4 稳定版发布、11 部署运维 | [稳定版发布 WBS](implementation-plans/WBS-STAR-STABLE-RELEASE-20261031.md)、[交付清理 WBS](implementation-plans/WBS-STAR-DELIVERY-CLEANUP-20261030.md) | 当前 hosted CI、SBOM/attestation、安装/升级/回滚、目标环境与最终 gate |
| 12.7 RF-001 代码健康度 | [RF-001 WBS](refactor/WBS-001-refactor.md) | 逐子项核对当前分支的代码、设计同步和实际质量门结果 |

2026-12-03 文件盘点仅确认 `db/migrations` 有 111 个 SQL 文件；这不是迁移已执行、所有表均有正确 RLS/角色授权或目标数据库验收通过的证据。

2026-12-04 CA-03 局部证据更新：`dev@4f8cc2c8` 已包含请求摘要绑定与缓存回执授权复核；`cargo test -p domain-defect --all-targets -j 4` 中 19 个单元测试和 18 个生命周期测试通过，4 个现有 PostgreSQL 用例因未配置 `STAR_DEFECT_TEST_DATABASE_URL` 而忽略。该证据不关闭 WBS-CA-03：请求重放/同键不同请求的 PostgreSQL 验收仍未运行，目标 PG/Neon、REST/浏览器 E2E 和生产验收仍为 NOT_RUN。旧版活动回执使用不同摘要算法且最长保留 24 小时；目标数据库中是否存在此类记录未知，发布前须调查，当前未证明迁移或向后兼容。

2026-12-04 Memory Phase 10 当前状态（基线 `dev@25fd807f`）：已授权实施且 PARTIAL。dev 包含 versioned Memory contract、`IdentityHomeTenantAnchorV1` actor-scope validation、不可变 personal/home-tenant anchor，以及 user-global preference storage repository/migration；user-global 逻辑 owner 仍是 actor，tenant anchor 只用于 RLS，不授权。适配器 all-targets `--locked` 测试 42 passed，9 个数据库/目标环境用例 ignored；migration 仅静态检查、未应用。仍缺 per-request authorization/currentness verifier、已授权 API/read/retrieval、其他 scope allowlist/index、生产 RLS/grants、KMS/profile、Run snapshot、Runtime/UI 接线和目标数据库证明；AC-MM-01..08 全部 NOT_RUN。

2026-12-04 Google Tenant Auth Phase 11 当前状态（基线 `dev@25fd807f`）：首次登录采用 personal tenant，team tenant 通过邀请加入；Google/Tenant Auth 的既有 Rust/PG/frontend 代码切片已在 dev。Project Owner currentness lane commit `19dca7e7` 尚未集成；独立复核发现 owner receipt 与后续 Lane/defect 事务之间无 fencing、owner 表初始化缺可信 backfill、成员分页不完整，且该 lane 的 lockfile 未随提交更新。此前 review 所述 `Cargo.lock` 脏状态是目标 lane 状态，不表示 dev 已有可锁定构建。Phase 11 仍缺 Project owner currentness 闭环、目标 PostgreSQL/RLS/grants、旧数据兼容、真实 Google OAuth、browser/integration/security tests；AC-GTA-01..13 全部 OPEN / NOT_RUN，Phase 11 未完成。

2026-12-04 Task Card Agent Harness 当前源码证据（基线 `dev@25fd807f`）：任务卡详情抽屉有 CLI、Agent GUI、共享记忆三个独立选项卡；CLI tab 跳转至 Star Worktree Task CLI，并非外部 provider session；GUI 与共享记忆 tab 在 Provider GUI capability / Memory Owner 未接入时保持禁用，不加载任意 URL、复用 Cookie 或读取未授权记忆。Task Card UI 聚焦 Vitest 两个文件 32 项、`npm run typecheck`、CGG 与 `git diff --check` 曾在本地 lane 通过；本次未重跑。该证据只支持 8.7.7–8.7.9 为 UI shell partial，不关闭 7.8.1–7.8.7 或 9.14。用户目标是组合外部 Agent 原生 CLI 与 GUI，由 Star 管理任务绑定、授权、受控上下文 egress 与 Memory Owner 跨 harness 记忆交换；不同 provider 的 transcript/native memory 不自动同步，provider 与目标环境接入/验收仍未完成。

## 本索引修订记录

| 日期 | 核对基线 | 修订 |
|---|---|---|
| 2026-12-04 | `dev@3fd86d663e476ea27f2d155584bf5df2cb57da28` | 更新状态基线；纳入 Memory Phase 10 设计/独立复核交付，并将产品实现与 AC 执行明确保留为 OPEN / NOT_RUN。 |
| 2026-12-04 | `dev@a12786d2` | 将 Memory Phase 10 从“实施未授权”更新为已授权/PARTIAL，记录 actor-global home-tenant 选择与已集成代码证据；将 Google multi-tenant/multi-user Phase 11 加入要件、设计、实施与验收追踪，AC-MM/AC-GTA 与目标环境门禁继续 OPEN / NOT_RUN。 |
| 2026-12-04 | `dev@e3204e55` | 记录 `IdentityHomeTenantAnchorV1` 已集成及 10/10 contract、7/7 home-anchor 与 adapter all-targets 42 + 1 通过、9 个 DB 用例忽略；Cargo.lock 与数据库迁移仍未集成/应用，Memory Owner authorization/storage 和 Google Project owner/环境/AC 门禁继续 OPEN / NOT_RUN。 |
| 2026-12-04 | `dev@c5e1f997` | 同步 Memory SRS v0.4、BD v0.6、DD v0.4、TD v0.3 与 Phase 10/11 证据索引；user-global anchor 不授权、Project owner currentness 及所有目标环境/AC 门禁继续 OPEN / NOT_RUN。 |
| 2026-12-04 | `dev@0fc846aa43f1e2c69c794eed2dd01c6352999eb2` | 新增 Agent Harness Composition SRS/BD/DD/TD 与 WBS 跟踪；明确 CLI/GUI tabs、分开的 provider/runtime 接入、Star canonical Memory scope exchange、显式授权/lineage/freshness/visibility/conflict 与验收 OPEN / NOT_RUN。未修改被登记占用的 Lane Workspace WBS。 |
| 2026-12-04 | `dev@c98c374c` | 更新当前基线；将 Task Card CLI/Agent GUI/共享记忆三个 UI 壳层标为 PARTIAL，并分别保留 Provider、Runtime、Memory Owner、授权和 AC 验收开放项；同步 Phase 10/11 当前集成与未集成 lane 状态。 |
| 2026-12-04 | `dev@25fd807f` | 记录 Phase 10 user-global preference storage repository/migration 与 lockfile edge 已集成、适配器测试 42 passed / 9 数据库用例 ignored；明确 GUI 独立接入和 Memory Owner 授权 MemoryRef/摘要的跨 harness exchange；将含开放子项的 8.7 父项从 100% 改为进行中，保留 Memory/Agent/Google 全部未验收门禁。 |
