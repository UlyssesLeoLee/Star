# Star WBS

> **状态核对基线：** 本轮源码核对基线为本地 `dev@6a272d119a1287d876dfab6ab9d351385ae41dd6`（2026-12-07），部署 WBS lane 也由该 commit 创建；本轮覆盖 Vercel Preview 阶段和指定 UI / Project Owner lane 的状态，不构成全仓代码或目标环境重审。Project Owner lane 当前 HEAD `201d0996c9149f79f2cd3ac6c39cd82291fb20b8` 仍未集成，较当前 `dev` ahead 7 / behind 84，且保留 `Cargo.lock` 修改和未跟踪 brief；ProjectWrite 仍 fail closed / 503，目标数据库/RLS/grants、可信 bootstrap/backfill、OAuth 与 AC-GTA 门禁仍 OPEN。Memory source-management SRS/BD/DD/TD v0.5/v0.7/v0.6/v0.4 首次集成于 `70eb4dea`；Context SRS/BD/DD/TD v0.5 集成于 `2bb32bce`。Memory Phase 10 的 42 passed / 9 ignored adapter 测试是 `dev@25fd807f` 的历史 evidence，未在本轮源码基线上重跑。本轮文档修订不代表 CLI/GUI/Host/Runtime/Memory module 的实现或产品验收；已完成的前端局部修复也不代表相关 WBS 父项或全体验收通过。其他范围按各自行内和修订记录标注的 evidence baseline 核对。本表是项目级索引；行内“已完成”只代表该行列出的范围，不代表整体验收、生产运行或稳定版发布通过。关闭需保留对应需求、设计、代码、测试、环境与结果证据；未运行或环境未知时保持 OPEN / NOT_RUN（见 [需求索引](requirements/README.md)）。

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
| 1.2.7 | Memory Phase 10 SRS（v0.5，首次集成于 `dev@70eb4dea`，包含在当前基线 `dev@2bb32bce`；FR-MM-001..015 / AC-MM-01..12） | Ulysses |  |  | 2026-12-05 |  | 100 | 要件文档已集成；实现与 AC-MM-01..12 仍 OPEN / NOT_RUN；FR-MM-016..017 / AC-MM-13..14 为本轮 WBS 提案，尚待文档修订与评审 |
| 1.2.8 | Google 登录、多租户与成员授权 SRS（完整用户/租户生命周期 FR-GTA-001..018、AC-GTA-01..18） | Ulysses |  |  |  |  | 0 | PARTIAL / OPEN；`dev@6a272d11` 已集成 v0.2 / AC-GTA-01..13；新增账号、tenant lifecycle、membership/role、platform grants 与全 credential currentness 的 v0.3 规格仍在 OAuth 隔离候选 lane，尚未集成；AC-GTA-14..18 全 NOT_RUN |
| 1.2.9 | Agent Harness 组合 SRS（v0.4；FR-AHC-001..015、AC-AHC-01..13；Host/Runtime Broker、Windows Sandbox、Memory module consumer 与 Provider 优先矩阵） | Ulysses |  |  | 2026-12-05 |  | 100 | SRS 文档产物与独立评审完成；本轮同步 Context trace 与 current-baseline 事实；CLI/GUI/Runtime/Memory module/Host Broker 实现与全部 AC 仍 OPEN / NOT_RUN |
| 1.2.10 | Context 管理 SRS（v0.5；FR-CM-001..013 / AC-CM-01..13，含 owner、transfer fence、预算与 saga） | Ulysses |  |  | 2026-12-06 |  | 100 | 要件文档已集成于 `dev@2bb32bce`；Context Owner、Manager、Runtime/Task integration 与全部 AC 仍 OPEN / NOT_RUN |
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
| 2.2.5 | Memory Phase 10 基本设计（BD v0.7，首次集成于 `dev@70eb4dea`，包含在当前基线 `dev@2bb32bce`） | Ulysses |  |  | 2026-12-05 |  | 100 | 基本设计已集成；Memory Manager/Owner、存储、索引、provider 和目标验收未证明 |
| 2.2.6 | Google 登录、多租户与成员授权基本设计（含完整账号/tenant/membership 生命周期和当前授权边界） | Ulysses |  |  |  |  | 0 | PARTIAL / OPEN；`dev@6a272d11` 的 BD v0.2 只覆盖既有登录/邀请切片；生命周期 owner transaction、角色/owner transfer、关闭策略与全凭证 currentness 的扩展仍在 OAuth 隔离候选 lane，待跨文档评审/集成 |
| 2.2.7 | Agent Harness 组合基本设计（BD v0.5；独立 CLI/GUI/Runtime/Shared Memory tabs、Host Broker 与 canonical Memory module consumer） | Ulysses |  |  | 2026-12-05 |  | 100 | 设计产物与独立评审完成；Provider adapter、Host pairing、Runtime、Memory Management module/Owner 与目标环境接入 OPEN / NOT_RUN |
| 2.2.8 | Context 管理基本设计（BD v0.5；owner boundaries、bounded context assembly、transfer fencing、资源预算与 WorkItem projection） | Ulysses |  |  | 2026-12-06 |  | 100 | 基本设计已集成于 `dev@2bb32bce`；Context Owner/API、消费者授权、持久化与目标验收仍 OPEN / NOT_RUN |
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
| 3.1.6 | Memory Phase 10 详细设计（DD v0.6，首次集成于 `dev@70eb4dea`，包含在当前基线 `dev@2bb32bce`；FR-MM-001..015 / AC-MM-01..12；Phase 10.1–10.7 trace） | Ulysses |  |  | 2026-12-05 |  | 100 | 详细设计已集成；模块实现与运行验收仍 OPEN / NOT_RUN |
| 3.1.7 | Google 登录、多租户与成员授权详细设计及独立复核（Phase 11 完整生命周期） | Ulysses |  |  |  |  | 0 | PARTIAL / OPEN；既有 Phase 11 设计/code review 范围仍有效；新增生命周期 API/事务、generation/CAS、撤权与 owner 交互设计在隔离候选 lane，Project owner currentness 和所有 AC 仍 OPEN / NOT_RUN |
| 3.1.8 | Agent Harness 组合详细设计（DD v0.5；RuntimeProfileV1/RuntimeOperationGrantV1、owner currentness、CLI/GUI/Runtime、Memory module boundary、lifecycle） | Ulysses |  |  | 2026-12-05 |  | 100 | 契约文档与独立评审完成；Host pairing/channel、Windows Sandbox/paired Runtime、Memory module、数据库/RLS/OAuth/provider 与 AC 仍 OPEN / NOT_RUN |
| 3.1.9 | Context 管理详细设计（DD v0.5；owner currentness、commit fences、transfer state machine、W/T/M inventory） | Ulysses |  |  | 2026-12-06 |  | 100 | 详细设计已集成于 `dev@2bb32bce`；目标 owner/store、cross-owner receipts 与 AC 仍 OPEN / NOT_RUN |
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
| 4.6 | Memory Phase 10 测试设计（TD v0.4，首次集成于 `dev@70eb4dea`，包含在当前基线 `dev@2bb32bce`；FR-MM-001..015 → AC-MM-01..12，Phase 10.1–10.7 trace） | Ulysses |  |  | 2026-12-05 |  | 100 | 测试设计已集成；AC-MM-01..12、DB/RLS、质量/性能与目标验收全部 OPEN / NOT_RUN；AC-MM-13..14 为 WBS 提案，待 TD 修订 |
| 4.7 | Google 登录、多租户与成员授权测试设计（FR-GTA-001..018 → AC-GTA-01..18） | Ulysses |  |  |  |  | 0 | PARTIAL / OPEN；既有 AC-GTA-01..13 用例均 NOT_RUN；AC-GTA-14..18 的账号、tenant lifecycle、member role/owner transfer、credential currentness、platform grant 正负/并发用例在候选 lane 补充中，全部 NOT_RUN |
| 4.8 | Agent Harness 组合测试设计（TD v0.4；FR-AHC-001..015 → AC-AHC-01..13，16 个场景；Provider/version/GUI mode、Host/Runtime Broker、WSB 与 Memory module） | Ulysses |  |  | 2026-12-05 |  | 100 | TD 候选测试矩阵与独立追踪评审完成；功能、各 Provider/Host/Runtime、DB/RLS、GUI、Memory module 与目标验收全部 OPEN / NOT_RUN |
| 4.9 | Context 管理测试设计（TD v0.5；FR-CM-001..013 → AC-CM-01..13，含撤权竞态、五层预算、binding saga 与 W/T/M） | Ulysses |  |  | 2026-12-06 |  | 100 | 测试设计已集成于 `dev@2bb32bce`；所有 AC 与目标环境测试 OPEN / NOT_RUN |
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
| 5.3.5 | Google 多租户/多用户 Identity Owner：个人租户首次开户、邀请加入团队、完整 user/tenant/member/role 生命周期与所有 credential 请求级 currentness | Ulysses |  |  |  |  |  | PARTIAL / OPEN；现有 Google Owner 提供个人 tenant、membership 列表/选择、team create、邀请与 revoke，但缺 tenant rename/status、role-change、owner-transfer、account lifecycle 和平台 grant 管理操作；Google middleware 的 currentness 不覆盖全部 accepted credential。Project Owner lane 当前 HEAD `201d0996c9149f79f2cd3ac6c39cd82291fb20b8` 相对 `dev@6a272d11` 为 7 ahead / 84 behind，未集成且保留 dirty `Cargo.lock`/brief；ProjectWrite 仍 fail closed / 503，数据库/RLS/grants、可信 bootstrap/backfill、OAuth 与 AC-GTA 均 OPEN |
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
| 6.7 | Memory Phase 10 与多来源 Memory Manager/source management（Owner API、canonical manager、来源注册、授权检索、Run snapshot、全局 UI 与 Task/Canvas/CLI/GUI/Runtime consumers） | Ulysses |  |  |  |  |  | 当前集成基线 `dev@2bb32bce` 仍为已授权 / PARTIAL（相关代码首集成于 `dev@70eb4dea`）：已集成 versioned contract、IdentityHomeTenantAnchorV1、actor/home-tenant anchor、user-global preference append/storage slice，以及 Memory source-management SRS/BD/DD/TD v0.5/v0.7/v0.6/v0.4 文档；这些不构成 Memory Manager。历史 `dev@25fd807f` 上 `cargo test -p star-pg-adapter --all-targets --locked -j 4` 为 42 passed、9 个 DB/target tests ignored；未在 `dev@2bb32bce` 重跑，migration 未在目标 DB 应用。current authorization receipt/verifier、正式 retrieval/read API、scope allowlist/index、生产 RLS/grants、KMS/profile、Run snapshot、Memory Manager/UI 与各 source/consumer integration 仍 OPEN；AC-MM-01..12 全 NOT_RUN；新增 AC-MM-13..14 为本轮 WBS 提案，尚待设计/实现。home tenant 仅为 RLS 锚点，不授予访问权 |
| 6.7.1 | Memory Owner request-time authorization/currentness、授权读写 API、scope grants/RLS 与不可变 actor/tenant 锚点 | Ulysses |  |  |  |  |  | PARTIAL / OPEN；Phase 10 集成证据仅覆盖 contract/anchor/storage slice；没有 production Memory API：`lib.rs` 明确从 legacy/production router 排除 `routes::memory::router()`，而该模块内仍是共享进程内存与无 actor/scope handler；Pg repository 未连接可信 Owner verifier/public read path。retrieval/current authorization/RLS-grants 与 AC-MM-01..08 未验收，不能把 standalone handler 当成已授权接口 |
| 6.7.2 | Canonical Memory Manager/module（统一 Star 管理入口/API、scope 管理、source/target owner 编排、candidate/review/forget/writeback workflow；FR-MM-011、015 / AC-MM-09、12） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；SRS/BD/DD/TD v0.5/v0.7/v0.6/v0.4 首次集成于 `dev@70eb4dea`，包含在当前基线 `dev@2bb32bce`；不代表 manager、API、owner 或数据库已接通 |
| 6.7.3 | Multi-source Memory source registry（origin kind/adapter/provider/runtime/session identity、version/capability/digest、provenance/revision；FR-MM-006、011、012 / AC-MM-06、09） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；origin 是 provenance，不是 scope/owner/授权；须复用版本化 MemorySourceRef/MemoryRef 与 source-owner ACL；研究入口见 [Agent Memory Source Management](research/agent-memory-source-management-gbrain-20261205.md)，GBrain 仅 research reference |
| 6.7.4 | Memory source adapters 与 consent/cursor/reconcile lifecycle（Star/CLI/GUI/Runtime/provider/session origins；FR-MM-012、013 / AC-MM-09、10） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；双重 source ACL + Memory Owner capture consent，capture/sync consent 与 target promotion approval 分开；bounded cursor/replay/fence/恢复，不私建 Star durable memory 或复制 transcript/private memory/hidden reasoning |
| 6.7.5 | Auth-first multi-source retrieval/query/index、revision/currentness、lineage、scope filter、bounded cache/queue/backpressure（FR-MM-014 / AC-MM-11） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；先由 owner 校验 allowlist/currentness 再读取索引；freshness/citation/completeness/partial/unknown 都须有依据；未测前关闭生产检索 |
| 6.7.6 | Retrieval quality/performance/isolation/backpressure measurement（ranking、citation/answerability、freshness、tenant/scope non-leak、resource/fairness 与 p50/p95/p99；FR-MM-014、015 / AC-MM-11、12、PERF-MM-001） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；Star workload、data manifest、metrics 和阈值都 OPEN，须先固定工作负载并实测；无任何性能门禁可标 pass；不得继承 GBrain SLA/公开分数 |
| 6.7.7 | 全局可配置 App navigation 的 Memory Manager UI（独立于 Lane tabs；Task Card/Canvas 只提供当前 context consumer links；FR-MM-004、009、011、015 / AC-MM-04、05、09、12） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；不能把 Manager 放入 Lane tabs 或让 Task Card 拥有全局 source registry；scope selector 每次 reauth，UI 状态仅依据当前 owner receipts |
| 6.7.8 | Cross-surface consumers 与 lifecycle（Task Card/Canvas/CLI/GUI/Runtime consumers，经同一 Manager/Memory Owner；Run snapshot、forget、review/conflict/CAS restore、receipts、cancel/drain/recovery；FR-MM-003、004、005、008、009、010、013、015 / AC-MM-03..08、10、12） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；AC-MM-09..12 对 registry/consent/reconcile/retrieval/quality/UI 的追溯在 6.7.2–6.7.7 展开；本行闭合消费者与生命周期/Run 证据，不产生 per-origin store 或旁路授权 |
| 6.7.9 | Actor-global Memory scope 与显式 Task Card-exclusive narrowing（`user_global` 为默认 MemoryRef retrieval/context assembly scope；同 actor Task Card 经逐次 source-owner read auth 可消费被选中的 global refs，不做 whole-scope 自动注入；team scope 仍逐 owner 授权；选定 refs 仅能经新 target binding/revision、显式 consent/review 与 lineage 收窄为 Task Card-exclusive；FR-MM-016、FR-MM-017 / AC-MM-13、AC-MM-14） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；WBS 新增追溯提案，待 Memory SRS/BD/DD/TD 修订/评审与 Owner/API/RLS/receipt 实现；个人/home-tenant anchor 只用于 RLS，不授予访问权；见 6.8.1–6.8.5 |
| 6.8 | Transient Context Manager 与跨 Task Card/Runtime context transfer | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；Context 是有界、临时的授权上下文，不是 canonical Memory；见 6.8.1–6.8.8 |
| 6.8.1 | Context Manager/Context Owner contract 与 Memory 生命周期隔离（FR-CM-001 / AC-CM-01） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；Context 是 transient owner 管理的上下文；显式 MemoryRef 才进入 Memory Owner flow，管理器不接管 canonical owner/ACL。清洁提交基线 `dev@6a272d11` 将 `/api/v1/context` 挂在无 JWT 的 legacy mirror 中；主 checkout 的未提交改动增加 bearer JWT 验证，但 handler 仍构造默认 developer ActorContext/查询进程级索引，未按 actor/tenant scope 隔离。候选 `context-route-failclosed@3b933ed6` 让旧 route 固定返回有界 503，focused test 1/1、star-api-rest lib check、单文件 rustfmt、automation/CGG/diff-check 报告通过；候选未集成且不实现 Context Owner/current authorization/persistence/transfer；AC-CM-01 仍 NOT_RUN |
| 6.8.2 | Bounded context assembly、隐私最小化与来源 provenance（FR-CM-002、FR-CM-006 / AC-CM-02、AC-CM-06） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；版本化 `ContextBoundsV1`/`ContextBoundsPolicyV1` 已集成于 `dev@a8565abb`，提供有限 request/five-scope budgets、profile digest/revision 与 scope generation 校验；集成后定向测试 5/5、rustfmt、CypherGraph Guardian 与 diff-check 通过。该契约未实现 owner currentness、source allowlist/provenance、authorized assembly、budget reservations、Runtime/Task transfer 或 durable receipts，AC-CM-02/06 仍 OPEN / NOT_RUN。 |
| 6.8.3 | actor `user_global` 默认范围、个人 tenant RLS anchor 与逐次授权（FR-CM-002、FR-CM-003 / AC-CM-02、AC-CM-03；关联 FR-MM-016 / AC-MM-13 提案） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；scope 默认不构成授权；同 actor global refs 按需读取，team/private/sibling scopes 不自动放行；FR-MM-016/AC-MM-13 未被 Memory 文档 ratify |
| 6.8.4 | Task Card target binding 与 Task/Memory reference-binding saga（FR-CM-004、FR-CM-013 / AC-CM-04、AC-CM-13；关联 FR-MM-017 / AC-MM-14 提案） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；仅绑定所选 refs 到指定 Task revision；CAS、双 owner receipt、幂等恢复；不会写入 durable Memory 内容或覆盖更高 revision |
| 6.8.5 | Task/Runtime context transfer、双边授权与 commit fences（FR-CM-005、FR-CM-006、FR-CM-011、FR-CM-013 / AC-CM-05、AC-CM-06、AC-CM-11、AC-CM-13；Harness integration 7.8.5–7.8.6、7.8.11） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；source read 与 target write 分别授权；binding revision/generation、preview、一次性 grant、receiver commit 与 owner receipts 必须同一 operation lineage |
| 6.8.6 | 撤权/失效、恢复、资源预算、公平调度与 saga settlement（FR-CM-005、FR-CM-007、FR-CM-010、FR-CM-011、FR-CM-012、FR-CM-013 / AC-CM-05、AC-CM-07、AC-CM-10–13） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；Project/Worktree/Run/Agent/Plugin 预算、背压、cancel/drain、owner commit fence、unknown recovery 与精确 revision compensation 全未验收 |
| 6.8.7 | Canvas Task Card node 使用 canonical WorkItem reference/projection（FR-CM-008 / AC-CM-08；consumer 8.5.4） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；现有 link/reference slice 见 8.5.4，不创建授权、binding 或 scope grant；授权连续性与跨面验证仍 OPEN |
| 6.8.8 | Global Context Manager 与 Task Card Context consumer UI、性能和集成验证（FR-CM-009、FR-CM-010、FR-CM-012 / AC-CM-09、AC-CM-10、AC-CM-12；8.7.9、8.7.12–8.7.13、9.17） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；全局管理 UI、Task Card context surface、资源/性能基准及端到端权限/恢复验收未完成 |
| 7 | Worktree-first 平台（W0–W16） | Ulysses |  |  |  |  |  | 进行中 |
| 7.1 | W0 安全收敛基线（main / dev / worktree 收敛） | Ulysses |  |  |  |  |  | 进行中 |
| 7.2 | W1 设计基线对账（需求 / 基本 / 详细设计逐条追踪矩阵） | Ulysses |  |  |  |  |  | 进行中 |
| 7.3 | W2 Project / Run 身份与 hostless 目录 | Ulysses |  |  |  |  |  | 进行中 |
| 7.4 | W3 Worktree / Branch 生命周期 | Ulysses |  |  |  |  |  | 进行中 |
| 7.5 | W4 跨 App owner 契约 | Ulysses |  |  |  |  |  | 进行中 |
| 7.6 | W5 原生 Hook 与策略 UI（Rust 强制链） | Ulysses |  |  |  |  |  | 进行中 |
| 7.7 | W6 任务管理与 Task Card 生命周期 | Ulysses |  |  |  |  |  | 进行中 |
| 7.8 | W7 Provider-neutral Agent Harness 组合与执行闭环 | Ulysses |  |  |  |  |  | 进行中 |
| 7.8.1 | Versioned Provider / adapter / profile / capability registry、签名身份与可信 Star Host Broker（显式 pairing、Host identity/generation、认证 versioned channel、短期操作 grant 与每次 currentness 复验） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；transport/pairing protocol 尚待设计验证；禁止 browser arbitrary command/path/URL 与无认证 localhost 接口 |
| 7.8.2 | Task Card 外部 Agent 原生 CLI session（真实 provider、Task/Worktree 绑定、Runtime/sandbox、预算、cancel/drain；保留 provider 自身执行循环） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN |
| 7.8.3 | Task Card 外部 Agent GUI 独立 session（provider capability、平台选择、embedded 或 companion window、单独授权与关闭/撤销；不复用浏览器 Cookie） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN |
| 7.8.4 | Star canonical Memory fabric / Memory Owner 接入（task-card、canvas、worktree、lane、project、user-global scope 与逐 owner 当前授权；依赖 Phase 10 memory owner/API/currentness gates） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；Phase 10 与目标 RLS/authorization 未关闭，不得仅凭 Harness memory UI 建立共享记忆能力 |
| 7.8.5 | CLI/GUI/Runtime 跨 harness Memory exchange（只经 canonical Memory module + Star Memory Owner 授权 MemoryRef/摘要；`user_global` 同 actor refs 为默认候选且逐次复验 owner auth，team scope 仍需显式 owner grant；source origin/version/freshness/visibility/lineage 与 owner scope 正交；跨 Task Card/Runtime transfer 需 source read + target write；受控 egress、候选写回/evidence receipt、冲突固定/解决；禁止同步 provider 私有记忆或完整 transcript） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；依赖 6.7.2–6.7.9 与 6.8.5–6.8.8 |
| 7.8.6 | CLI/GUI/Runtime 撤权与 currentness 隔离、Memory 与 transient Context 分离、Context transfer operation grant / bounded visible preview / cancel-drain-recovery / durable receipts、有界资源/队列/egress、Star 独立 validator 与 owner result writeback；provider/runtime 自报成功不能关闭任务 | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；依赖 Context Manager 6.8.1–6.8.8 |
| 7.8.7 | 每个受支持 Provider/version 的端到端集成和目标环境验收（首批优先家族：Google、OpenAI Codex、Anthropic Claude、Hermes、MiniMax；CLI/GUI embedded/companion/Memory capability 分开固定与验收） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；用户指定优先范围不代表适配已实现，单一 provider 结果不可代替其他 provider |
| 7.8.8 | Runtime Broker 与 local/paired Host Runtime identity、Sandtree candidate discovery、RuntimeProfileV1/RuntimeOperationGrantV1、每次 owner currentness、nonce/expiry/replay 和受限操作 schema | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；依赖 7.8.1/owner authorization 与 6.8.1–6.8.8 Context/transfer contract；Sandtree capability/last_seen 与在线状态不授权；不暴露任意 shell/path/localhost |
| 7.8.9 | Windows Sandbox 本机 adapter/version capability probe、ephemeral close/recovery 与安全默认值；paired remote Runtime adapter/平台矩阵 | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；依赖 7.8.8；WSB host probe 当前 UNKNOWN；关闭后新 generation；不假设多实例/持久化，不把 Multipass/K3s Linux infrastructure 混作 Runtime |
| 7.8.10 | Task Card Shared Memory module consumer 与 CLI/GUI/Runtime source adapter integration（所有读/候选/审阅/forget/writeback 经过 canonical Memory Management module/Memory Owner） | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；依赖 Phase 10 `1.2.7/2.2.5/3.1.6/4.6/9.12` 与 Memory module `6.7.1–6.7.9`、Context transfer `6.8.1–6.8.8`；SRS/BD/DD/TD v0.5/v0.7/v0.6/v0.4 已集成于 `dev@70eb4dea`，但 owner/UI/runtime consumer 未接通，Harness memory access 仍 fail closed，GBrain 仅研究参考 |
| 7.8.11 | Context Manager integration across actual CLI/GUI/Runtime adapters and task/context grants（共享版本化 context packet、Task/Run/Worktree/Runtime binding、same-actor global refs 与 team owner grants；providers 不自建 Star memory/context owner） | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；依赖 7.8.2、7.8.3、7.8.8、6.7.9 与 6.8.1–6.8.8；真实 provider adapter、双边授权、撤权/回执和独立验证均未接通 |
| 7.9 | W8 事件传输与 owner settlement | Ulysses |  |  |  |  |  | 进行中 |
| 7.9.1 | W8 PostgreSQL 验收（grants / RLS / 并发 / 重放 / 持久回执） | Ulysses |  |  | 2026-11-09 |  | 100 | 已完成 |
| 7.9.2 | 9F4J 原生事件授权错误分类与 BI 接收适配器接线 | Ulysses |  |  | 2026-11-09 |  | 100 | 已完成 |
| 7.9.3 | mTLS 与服务身份供应、commit-before-ACK 恢复矩阵 (e2e 4 TLS 用例 + PG 撤销 opt-in; 恢复矩阵留 P3) | Ulysses |  |  | 2026-11-14 |  | 70 | 进行中 |
| 7.10 | W9 Schedule / Loop Worker | Ulysses |  |  |  |  |  | 进行中 |
| 7.11 | W10 BI / Benchmark 产品闭环 | Ulysses |  |  |  |  |  | 进行中 |
| 7.12 | W11 Multipass / K3s Infrastructure Manager | Ulysses |  |  |  |  |  | 进行中 |
| 7.13 | W12 Agent 扩展能力与插件热插拔 (第一阶段: capability profile 固定 + 插件生命周期状态机; 235 tests) | Ulysses |  |  | 2026-11-14 |  | 50 | 进行中 |
| 7.14 | W13 跨 App 导航与交互 | Ulysses |  |  |  |  |  | 进行中 |
| 7.14.1 | App Matrix 侧栏快捷方式与顶栏标签独立固定；分组控制支持 none/partial/all 状态、partial 可访问标记与补齐缺失标签 | Ulysses |  |  | 2026-12-06 |  | 100 | 本项实现已集成：独立导航目的地 `375b74a5`、分组固定状态 `8cad1372` / `43715d32`；当前回归测试 `c51d9d2f`；6 个聚焦 Vitest 文件 32/32、TypeScript typecheck、CGG 与 diff-check 通过。另有未集成测试候选 `codex/ui-app-matrix-crossbar-cards-20261206`（`31229260`、`c0f90aca`）：新增侧栏-only→顶栏及顶栏-only→侧栏卡片用例，focused Vitest 6/6、typecheck、brief check、重复运行保留 brief、CGG 与 diff-check 通过；独立 Standards review 0 hard findings、Spec review 0 findings。候选只增测试/brief/automation，不改生产组件；另有显式 pin 回归候选 `codex/ui-app-matrix-crossbar-tests-20261206@ea459906`（2 commits）：区分默认全局入口与显式 sidebar pin，并补齐 automation 的陈旧断言移除/拒绝守门；2 个 Vitest 文件 12/12、typecheck、automation apply/check + legacy fixture、CGG 与 diff-check 通过。Standards review 0 hard findings；Spec review 指出的脚本缺口已修复并经父级 diff 复核；CodeRabbit 未运行（CLI Permission denied）。仅测试/brief/script，尚未集成；不关闭 W13 整体或全量前端验收 |
| 7.14.2 | Prototype 导航与跨 App 路由完整性 | Ulysses |  |  |  |  | 40 | PARTIAL / OPEN；当前 `dev@6a272d11` 已集成 Prototype 页面未接入标注与生成源门禁（`73ebdc76`、`63af242f`、回归 `bd7ed212`），但最新候选均未集成。Truthfulness 候选 `codex/ui-prototype-truthfulness-fix-20261206@da606953` 的 lane 记录为 Vitest 5/5、typecheck、automation、CGG 与 diff-check 通过；UI 停止 POST 未授权生成、移除虚构任务/版本/仓库状态，Spec review 发现非 `not_connected` 的任意 HTTP 200 payload 会被映射为 `authorization_required`，旧健康响应可能造成授权误报；需修正后再集成。此 UI 仍 GET `/api/gemarc`，必须与 fail-closed 路由组合验收，避免旧路由探测本地/远端服务。GemArc API 候选 `codex/ui-gemarc-route-failclosed-20261207@91fd6f63` 将 GET/POST 固定返回 503 `GEMARC_NOT_CONNECTED`，不读凭证/请求体、不探测或调用上游；lane 报告 3/3 路由测试、typecheck、automation、CGG 与 diff-check 通过。Standards/Spec 双轴 review 无发现；该候选是 fail-closed 禁用，不是 Star 授权后的生成闭环。导航候选 `codex/context-memory-ui-20261205` 当前 HEAD `d54ae0a6`（含 `f975e8ef` / `294da13c`）：Prototype 已加入实际消费的 `home-personal` 组并补三语 Canvas 描述；Registry 5/5、typecheck、CGG 与 diff-check 通过。Sidebar suite 7/8 的失败来自旧断言要求取消显式 pin 后全局默认入口消失；该要求与 `AGENTS.md` 允许未 pin 项在目的地保持可用的语义冲突，独立 crossbar 候选 `codex/ui-app-matrix-crossbar-tests-20261206@ea459906` 已分别验证显式 `sidebarItemIds`/`headerTabIds` 与 Matrix 卡片可用性；2 个 Vitest 文件 12/12、typecheck、automation apply/check + legacy fixture、CGG、diff-check 通过；Spec 指出的自动化缺口已修复，候选未集成。候选仍未集成 `dev`；待状态映射误报修复、UI/路由组合验收、浏览器验收与选择性集成后再评估，MAGOS 登记保留 |
| 7.14.3 | Project 导航点击后保留 Project → Lane → Worktree → Branch 的层级选择与当前上下文 | Ulysses |  |  | 2026-12-07 |  |  | OPEN / NOT_RUN；选择 Project 后继续显示其合法 Lane/Worktree/Branch；切换父级时仅保留仍属该父级的后代选择，否则清空失效后代与旧 CLI checkout 焦点。Canvas lane 的 `AGENTS.md` 已保留该产品规则，但没有改动 UI 实现；实现与层级切换验收待执行 |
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
| 8.3.1 | Project → Run → Worktree → Branch 导航与 Run Apps 标签页 | Ulysses |  |  |  |  |  | 进行中；界面与安全边界修复按子项核对，Run owner/生产接线仍 OPEN |
| 8.3.1.1 | Worktree 与 Remote 文件视图的 IDE 内容来源/context boundary | Ulysses |  |  |  |  |  | PARTIAL / OPEN；当前 dev 源码复核未发现 Worktree 页面挂载全局 `nemaTasks`/`IdeFileWorkspace`，Remote 文件页以 `FileBrowser runtimeId={id}` 为主视图；`c208ebb4` 修复已集成。集成于 `dev@f0109494` 的 FileBrowser 在远程文件读取未接入时显示未接入状态，连接失败显示不可用而非实时，远程下载按钮禁用；这些不实现 read_req/download API。独立 IDE 文件工作流、真实 owner/API 与浏览器验收仍须逐项验证 |
| 8.3.1.2 | Project/Lane/App Matrix 等子窗口响应式尺寸与中心主区适配 | Ulysses |  |  |  |  |  | PARTIAL / OPEN；已集成 `a0b881af`、`f5b4c4ce`、`5b17a069`、`b19cf4a2`、Architecture Graph `9ab04afe`、Refactor dialogs `e67e3472`、Waterfall task `5792a029`、Sandbox/FileBrowser `f0109494` 与 Skills/NewTab `48800847`。在当前 `dev@6a272d11` 复核的 modal lane `codex/ui-team-and-modal-layout-20261205@4d60f5cd` 确认其七个非 MCP 面板已使用 AppShell 中心 portal、全区尺寸和有界滚动；源码无需改动。lane 只收窄 `ui_modal_layout.py` 到七文件以避免覆盖主工作区未提交的 `McpSettingsPanel.tsx`，并添加 brief；脚本 dry-run 0/7、scratch apply 两次无 diff、CGG 与 diff-check 通过；按 brief 未运行测试。`StartFromPicker` 由该 modal lane 覆盖；未触碰用户保留的 `codex/team-collaboration-ui-20261202` Team page、`frontend/src/app/(app)/settings/**` 或 `WorkItemDetailDrawer`。MCP panel 的 dirty 内容未在本轮审查；其他弹窗、Team 排版、全量 Vitest/构建、Playwright/真实视口仍 OPEN / NOT_RUN |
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
| 8.5.4 | Canvas Task Card node 使用 canonical WorkItem reference/projection（仅显示身份与当前授权状态；node placement 不授予读取、写入或 Memory/Context scope） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；`linkExistingCanvasWorkItem` UI 只选择同 Worktree 已授权任务并创建 typed `work_item_card` / `entity_ref`；backend `validate_entity_ref` 绑定当前 tenant/project/worktree 并要求 `work-item:read`，Canvas double-click 打开同一 WorkItem；另有 transactional create-new Task Card endpoint。跨面 currentness/revocation/receipt 验证与新增验收仍 OPEN；node placement 本身不授予 scope 或访问权。源码基线 `dev@2bb32bce` |
| 8.5.5 | 低代码 Automation Flow 归属 Canvas 无限画布；`/workflow` 仅保留状态流转并修正导航/页面命名 | Ulysses |  |  | 2026-12-07 |  |  | PARTIAL / OPEN；用户已裁定 Flow 编辑必须复用所属 Canvas 文档的同一无限 viewport、坐标/选择/授权上下文，`/workflow` 只表示 WorkItem 状态流转，不得显示为低代码编辑模块。`dev` 已将 `LangGraphCanvas` 与 `WorkflowBuilder` 整合于 Canvas `流程` 选项卡并支持 `?tab=flow&mode=` 切换，同时补齐 `IPA`、`游戏化` 图层与顶栏 `+` 可选页签（`验证`/`BI`/`Plugins`）；`WorkflowBuilder` 仍使用自有 SVG viewport 且执行 owner/API/持久化仍 OPEN |
| 8.5.6 | LangGraph 无限画布状态图可视化与服务端 CAS/SSE、`subgraph` 执行引擎（整合于 Canvas `流程` tab） | Ulysses |  |  | 2026-12-16 |  | 85 | PARTIAL / OPEN；已完成 `LangGraphCanvas`、`subgraph` 嵌套执行与中断传播（`langGraphModel.test.ts` 5/5）、以及服务端有界 CAS + SSE 同步端点（`/api/langgraph/[worktreeId]` + `/events`）；待接入生产持久化库与真实外部 LangGraph Runtime 流式事件 |
| 8.6 | Agent View 与工作流 | Ulysses |  |  |  |  |  | 进行中 |
| 8.6.1 | Low-code Automation Flow Builder UI（`/canvas/[id]` 流程 tab） | Ulysses |  |  | 2026-11-11 |  | 100 | UI 已挂载于 Canvas 的‘流程’tab；`WorkflowBuilder` 自有 SVG graph viewport、平移/缩放和节点连线，但当前 grid rect 为 `-4000..4000`，单凭 tab 入口不证明已满足无限 Canvas 语义。它不是独立 `/workflow` 低代码模块；8.5.5 跟踪无限画布归属/交互验收。仅 UI/本地模拟证据，不证明持久化后端或真实执行 |
| 8.6.2 | 工作流持久化 (命名保存/加载/删除, localStorage 持久) | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 8.6.3 | Architecture Agent Graph Viewer 前端（Phase 1，MSW mock 数据） | Ulysses |  |  | 2026-09-16 |  | 100 | 已完成 |
| 8.7 | 设置与管理 | Ulysses |  |  |  |  |  | 进行中 |
| 8.7.1 | Google 登录前端与管理员后台 | Ulysses |  |  | 2026-11-11 |  | 100 | 已完成 |
| 8.7.2 | Settings 能力管理（Skills / MCP / Plugins） | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.7.3 | Settings Hooks 可视化策略页 | Ulysses |  |  | 2026-10-01 |  | 100 | 已完成 |
| 8.7.4 | 开发者控制台与出站 Webhook 管理页 | Ulysses |  |  | 2026-11-12 |  | 100 | 已完成 |
| 8.7.5 | 首次启动 Onboarding 前端（API Key 探测、重试、解决步骤） | Ulysses |  |  | 2026-09-16 |  | 100 | 已完成 |
| 8.7.6 | Google 多租户界面（个人/团队 tenant、团队重命名、成员角色变更/移除与生命周期管理） | Ulysses |  |  | 2026-12-16 |  | 65 | PARTIAL / OPEN；已在 `star-api-rest` 与 `star-pg-adapter` 新增 `HttpOnly` `star_session` Cookie、`/api/v1/auth/logout`、`PATCH /api/v1/auth/tenant`（团队重命名）、`PATCH /api/v1/auth/memberships/{id}`（角色变更 + last-owner 保护），并接通 `GoogleTenantSwitcher` 重命名与 `/team` 真实成员角色/移除 UI；仍缺 account lifecycle、owner transfer、platform grant 与目标库非 superuser RLS / `AC-GTA` 验收 |
| 8.7.7 | Task Card Agent CLI 选项卡 UI 与真实 session/authorization 状态 | Ulysses |  |  |  |  |  | PARTIAL / OPEN；Task Card 提供跳转至 Star Worktree Task CLI 的入口，但 provider session、Runtime 和当前授权状态尚未由该抽屉接通；这不是外部 provider session，本地命令记录不算执行 |
| 8.7.8 | Task Card Agent GUI 独立选项卡 UI（embedded/companion capability 与平台状态） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；独立 Agent GUI tab 与禁用状态已实现；尚无经验证 Provider GUI capability，因此不能打开外部 GUI |
| 8.7.9 | Task Card Shared Memory 选项卡 UI（canonical Memory Management module consumer shell：scope allowlist、lineage/freshness/visibility、candidate/conflict/receipt） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；现有 tab 只是 fail-closed consumer shell，尚未接通 Memory module/Owner 授权读取与回执；dev 的 `star-memory` G.6 ring buffer/HashMap 与 REST 默认内存 MemoryStore 不是 canonical persistent module，Owner 仅有 user-global preference append 有限写路径；`user_global` 同 actor refs 作为默认来源须逐次复验 owner auth，team scope 需显式 owner grant，exclusive narrowing 依赖新 target binding/revision、consent/review/lineage；须先完成 Phase 10 owner/currentness/RLS/API 与独立 Memory Manager；source origin 与 owner scope 正交，依赖 6.7.1–6.7.9，AC/MM/DB gates 全 NOT_RUN |
| 8.7.10 | Task Card Host/Provider 选择与 Host Broker pairing/在线状态/授权能力 UI | Ulysses |  |  |  |  |  | OPEN / NOT_RUN；当前无经验证 Host pairing/Provider launch bridge；不得由 UI 自行拼接命令、路径、URL 或本机端点 |
| 8.7.11 | Task Card 独立 Runtime 选项卡 UI shell（本机 Windows Sandbox 与 paired remote Runtime 的候选/版本/授权/generation/status，显式 context/memory scope 与取消/恢复） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；Runtime tab shell 的原始集成 commit 为 `0707c3f0`，该代码包含于本轮源码核对基线 `dev@c51d9d2f`；Runtime Unknown/NotConnected 时保持 disabled，尚无 Host pairing、local/remote Runtime provider/adapter、操作 grant 或执行闭环 |
| 8.7.12 | 全局 Context Manager UI（可配置 App navigation，位于 Lane tabs 外；transient Context 与 canonical MemoryRef 管理、scope/owner 状态和 lineage/revision） | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；当前未证明全局 Context Manager UI；不得将入口放入 Lane tabs；依赖 6.8.1–6.8.8，未授权/owner 状态未知时 fail closed |
| 8.7.13 | Task Card Context tab（当前 scope/profile、Context 选择与 bounded visible preview、private/global 标记、Task Card/Runtime transfer 入口及 receipt） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；现有 Shared Memory tab 仅为 fail-closed consumer shell，不构成 transient Context tab；当前未接通 Context profile、source/target grants、preview/operation grant 或 transfer receipt；依赖 6.7.9、6.8.1–6.8.8、7.8.5–7.8.6、7.8.11 |
| 8.7.14 | Team 页面排版重设计（保留顶部导航；Runtime/Daemon 与 Worker/Router 管理分区适配主区域） | Ulysses |  |  | 2026-12-16 |  | 100 | 已完成（`/team` 保留 `AppShell` 顶栏，新增 Runtime/Daemon 实时探测分区与 Worker/Router 小队分区，并在 Google 会话下接通真实租户成员角色修改/移除 API；未接入的小队后端调度继续诚实标注） |
| 8.7.15 | Star Branch 工作区 10 画板对齐与严格登录门禁（`proxy.ts` + `AuthGate` + `/login` 自动登录有效期） | Ulysses |  |  | 2026-12-14 |  | 55 | PARTIAL / OPEN；`dev@b0fcd7d7` 已完成 `inbox`、`sandbox`、`analytics`、`settings`、`ops`、`nema`、`IpaSkillWorkflowBoard` 前端对齐与未接入禁用边界、`/` 默认跳转 `/login`、`AuthGate` 到期自动锁屏、自动登录 7/14/30 天保存期限及双栏登录页，并已部署至 Vercel 生产（`https://star-ca.vercel.app`）；仍待后端签发 `HttpOnly` 签名会话 Cookie、Vercel Production OAuth/API 联调，以及 `/prototype`、`/nema`、`/inbox`（`@我`/`审计`）、`/sandbox`、`/analytics`、`/ops` 真实后端/宿主机能力接入 |
| 8.7.16 | 云端 / 本地后端切换器、单命令本地安装、安装/启动自动弹窗与 Vercel Google 登录闭环（`BackendTargetCard` + `LocalBackendModal` + `install-local-backend.ps1` + PNA CORS） | Ulysses |  |  | 2026-12-15 |  | 100 | 已完成（`dev@5f6c5043` 已同步至 `main` 并部署 Vercel；支持 `/login` 与 `/settings` 模式持久化、未安装/未启动自动弹窗、网页端管理 `installPath`、本地 `star-api-rest` PNA CORS 与 `GOOGLE_CLIENT_ID` 自动配置；K3s 专用服务器按用户指令暂缓至 Phase N2） |
| 8.7.17 | 全主题顶部导航自适应（`full -> compact -> icons -> collapsed`）与全路由 `AppShell` 顶栏覆盖守门（`appShellCoverage.test.ts`） | Ulysses |  |  | 2026-12-15 |  | 100 | 已完成（`dev@e0381134`；修复 `/workflow` 等路由顶栏丢失，新增静态覆盖门禁与窄屏自动缩短/折叠单按钮菜单） |
| 8.7.18 | Physis 3D 空间模式 UI/UX 与子窗口人体工学优化（`AppShell` 窗口栏/铺满开关、`PhysisHud` 帮助图例/提示与 `globals.css` 视口扩大） | Ulysses |  |  | 2026-12-15 |  | 100 | 已完成（`dev@0b269031`；扩大 Stage/Split 子窗口尺寸并提高对比度，新增铺满工作区、`Esc` 返回及 `?` 操作指南） |
| 8.8 | 桌面应用（Tauri） | Ulysses |  |  |  |  |  | 进行中 |
| 8.8.1 | Tauri 桌面 PoC（前端、Rust IPC、三平台构建、签名 / 公证 / 自动更新代码） | Ulysses |  |  | 2026-10-01 |  | 100 | 已完成 |
| 8.8.2 | 稳定版桌面打包与 SBOM / attestation | Ulysses |  |  |  |  |  | 进行中 |
| 8.8.3 | 桌面签名密钥管理与更新通道验证 | Ulysses |  |  |  |  |  | 进行中 |
| 9 | 测试实施与质量保证 | Ulysses |  |  |  |  |  | 进行中 |
| 9.1 | Rust 单元测试（workspace --lib） | Ulysses |  |  | 2026-12-06 |  | 100 | 本地 Rust 1.99.1 `cargo test --workspace --lib -j 4` 通过：118 个 crate test suites，3555 passed / 0 failed / 10 ignored；`star-git-core` 44/44，含修复提交 `160f3c80`。测试改为在创建/checkout 新分支前捕获当前分支，不再依赖 `HEAD@{1}` reflog。共享 Cargo target 首轮遇到链接器 LNK1104；改用该 lane 独立 `CARGO_TARGET_DIR` 后完整 suite 通过。10 项 ignored 包含需独立 PostgreSQL 环境及显式忽略的性能样例。本行只关闭 workspace `--lib` 测试，不代表 all-targets、clippy、release、数据库/目标环境或产品验收通过；`cargo fmt -p star-git-core -- --check` 仍受该文件其他既有格式差异影响 |
| 9.2 | 前端 Vitest 单元测试 | Ulysses |  |  | 2026-11-12 |  | 100 | 全量 Vitest 已通过：186/186 文件、1677/1677 用例。首轮在 `dev@e442262b` 上发现 2 条 IdentityPanels 租户测试仍期待无 Google 会话时读取 local seed；测试修正提交 `8afecb01` 改为验证 owner-backed 会话门禁后全量通过。该证据不代表 Playwright、生产构建或目标环境验收 |
| 9.2.1 | AppMatrix/Sidebar/ProjectRunTree/WorktreePreview/registry/Lane settings 与响应式弹窗聚焦回归 | Ulysses |  |  | 2026-12-06 |  | 100 | 集成证据包括 `dev@5792a029` 的 9 个聚焦 Vitest 文件 41/41，以及 `dev@f0109494` 的 Sandbox/FileBrowser 两个聚焦文件 6/6；另有 `dev@48800847` 上 SkillsSettingsPanel/NewTabModal/agent-windows 页面 3 个聚焦测试文件 22/22；本轮 IdentityPanels TenantPanel fail-closed 回归（`8afecb01`）1 文件 13/13。当前全量 Vitest 186/186 文件、1677/1677 用例通过，`npm run typecheck` 与受影响测试文件 CGG 通过。生产构建、Playwright/真实视口仍未运行 |
| 9.3 | Playwright E2E 与 UAT 固定数据 | Ulysses |  |  | 2026-09-07 |  | 100 | 已完成 |
| 9.3.1 | 本地后端与自适应导航 Playwright E2E 回归套件（`local-backend.spec.ts` + 404/交互覆盖） | Ulysses |  |  | 2026-12-15 |  | 100 | 已完成（`dev@e0381134` 在本地 `star-api-rest` + Next.js Chromium 验证 9/9 通过；覆盖认证门禁、Vercel PNA 预检、安装/启动弹窗与顶栏自适应折叠） |
| 9.4 | star-flash-mock 回归与跨项目 mock 切换校验 | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 9.5 | 覆盖率基线（tarpaulin，advisory） | Ulysses |  |  | 2026-09-28 |  | 100 | 已完成 |
| 9.6 | 覆盖率提升至 90% (第一批: 6 crate +252 用例, 5138 行) | Ulysses |  |  | 2026-11-14 |  | 60 | PARTIAL / OPEN；本轮未取得当前 `dev@01b95510` 的 cobertura artifact 或 90% 实测结果。本地 `cargo tarpaulin --version` 显示工具未安装，`coverage/cobertura.xml` 不存在；现有 `.github/workflows/coverage.yml` 使用 `ubuntu-24.04` 与 Rust 1.99.1，覆盖率 job 为 advisory。`dev` 当前 ahead `origin/dev` 177 commits，当前 HEAD 尚无对应远端 CI 证据；须在 Linux coverage workflow 中产出当前基线结果，再按 6 crate /252 用例 scope 补足和复测。历史 60% 进度保留，不作为当前 90% 验收 |
| 9.7 | 安全测试执行（租户隔离 / RLS / 载荷安全） | Ulysses |  |  |  |  |  | 进行中 |
| 9.8 | UAT 实施（UAT-PLAN-OPS-001） |  |  |  |  |  | 0 | 未开始 |
| 9.9 | 性能测试执行 |  |  |  |  |  | 0 | 未开始 |
| 9.10 | star-api-rest workspace_files 的 2 个 Linux 失败用例修复 (CI 实证已解决: Rust workspace tests + 三平台 smoke 全绿) | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 9.11 | guardian 测试覆盖率达到 85% 并清零 pyflakes 告警 (实达 87%) | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 9.12 | Memory AC-MM-01..08 owner / PostgreSQL-RLS / Runtime / UI / E2E 验收执行 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN |
| 9.13 | 完整用户/租户管理系统与全产品隔离总发布门：AC-GTA-01..18、AC-VC-013..015、T-043..T-075；9.13.1–9.13.5 必须全部通过，100% 用户/租户生命周期、产品域、路由与数据面无未知或无 owner 项后才可审核启用 Production OAuth 与 tenant-backed API | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；Vercel OAuth 候选文档尚未集成 dev；验收矩阵与新增生命周期能力仍是设计，不是运行证据；缺少核心管理操作、授权/撤权、Owner/RLS 或隔离负向证据时总门保持关闭 |
| 9.13.1 | 用户、账号、租户、成员与角色管理闭环：Google identity、个人/home tenant 幂等开户；团队创建/改名/暂停/恢复/关闭/cancel-close 与 owner transfer；邀请；成员离开/移除、owner/admin/member 角色变化；账号 profile/link/suspend/reactivate/close/cancel-close | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；覆盖 FR-GTA-014..016、AC-GTA-14..16、既有 AC-GTA-01..06/11/13 与 T-057、T-058、T-068、T-071..073。必须交付真实服务端 owner transaction、授权 UI/API、幂等/并发/审计/currentness 与隔离验收；当前 `auth::google::router` 仅挂登录、profile 查询、membership 列表/选择、team create、成员/邀请与 membership revoke 路径，缺 tenant rename/status、role-change、owner-transfer、account lifecycle 管理路由，故不得以“隐藏并 fail closed”判定完整系统通过。account/tenant cancel-close 都需 fresh proof、当前 Owner 与 generation 复验及依赖 Owner receipt；成功后须重新认证且旧 credential/session 不复活。未知、冲突或不可逆处置保持关闭。硬删除需先有 retention/依赖资源结算政策；软关闭必须立即撤权并保留审计 |
| 9.13.2 | 请求级 currentness、撤权与平台授权：所有可接受 credential provider 的 active user/tenant/membership/generation 实时复验；Project/Repository/Lane/Run/Runtime Owner 独立授权；platform grant 的独立受控授予/撤销 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；覆盖 FR-GTA-017..018、AC-GTA-17..18、AC-GTA-07..09 与 T-059、T-061、T-074..075；`google_membership_currentness_middleware` 仅重验 Google session，`AuthenticatedUser::from_request_parts` 验 JWT 与可选 device binding 而不重验 tenant membership，故所有其他 accepted credential 的 currentness 未证明。不得将 JWT claims、邮箱域、tenant role 或 UI 状态当作授权事实；撤权、owner/grant 不可用或证据不完整必须 fail closed |
| 9.13.3 | 数据库与持久化隔离：actor/tenant 关联表/视图/函数/触发器/FK/索引/roles/grants/RLS 全量清单，最小权限 app role、可信事务 scope、FORCE RLS、连接池交替、历史身份迁移与回滚 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；覆盖 AC-GTA-10、AC-GTA-12 与 T-060、T-064；须在与目标 schema/migration fingerprint 一致的隔离验收 DB 以真实非 superuser/非 BYPASSRLS role 验证 CRUD/FK 与跨 actor/tenant 拒绝，并单独记录 Production 只读目录检查/无残留 rollback probe |
| 9.13.4 | 全产品数据面隔离：canonical owner、主体/scope、读写/枚举/查询/导出、W/T/M、对象键/索引/缓存/消息路径、撤权传播与留存；覆盖 Project 至 Runtime、Agent/GUI/VM、Memory/Context、Canvas/协作、插件/MCP/Integration、文件/日志/通知/搜索/异步/realtime/BI/备份恢复 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；覆盖 T-062、T-063、T-069；须完成源码/owner crate/路由/数据库目录与迁移/对象/索引/消费者/缓存/事件/备份的 100% reconciliation，逐项留负向证据；MCP HTTP/SSE、tool/session/context 传播须列入 route/provider inventory，若不接受 tenant actor，则须证明不能被外部访问且不读取/返回 tenant 数据；user-global Memory/Context 由 actor 拥有，home-tenant 仅是 RLS 锚点，转移须分别验证 source/target Owner 与 consent。清洁 `dev@6a272d11` 把 `/api/v1/context` 挂到无 JWT 的 legacy mirror；主 checkout 未提交改动虽增加 bearer 验签，handler 仍构造默认 developer ActorContext 并读取进程级 InMemorySearchService，故不构成隔离。候选 `context-route-failclosed@3b933ed6` 只固定返回 503 且尚未集成、不实现 Owner。Memory CRUD 则有意未挂载到 legacy/production router，模块内 standalone handler 不具 actor/scope；不得将其当成 production Memory API |
| 9.13.5 | 部署边界与真实路由门：Preview/Production 独立 identity、DB/branch、roles/credentials、Google client/JWT；实际 method/path→rewrite→function/upstream→Owner 分派、fail-closed、日志隐私、Preview 副作用与 Production promotion | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；覆盖 AC-VC-013..015、T-043..T-075；含 T-066 的日志/trace/error/audit 隐私检查、T-070 全路由 dispatch；须在真实 Preview 验证生命周期操作及 100% route dispatch/direct-upstream 对照、隔离副作用与 promotion 阻断，Production 仅做只读/回滚探针；auth function 开关不替代通用 Star API 的资源 Owner currentness 检查 |
| 9.14 | Agent Harness AC-AHC-01..09：真实 CLI/GUI、首批优先 Provider/version、paired Host Broker、各 scope Memory、冲突/revoke、目标 DB/RLS 与 owner evidence 验收 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN |
| 9.15 | Agent Harness AC-AHC-10..13：Runtime binding/grant/currentness、WSB version/ephemeral/安全默认值、Runtime context/memory bridge 与独立 canonical Memory Management module consumer/owner receipt 验收 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；目标 Host/Runtime/Windows Sandbox、module、RLS/grants、source/target owners、独立 validator 和 recovery evidence 未接入/运行 |
| 9.16 | Memory Management module FR-MM-011..015 / AC-MM-09..12：source registry/consent/adapters、auth-first retrieval/citations、quality/performance/isolation 与 global UI/consumer 验收 | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；分别追溯 6.7.2–6.7.8；Star workload、质量/性能阈值、目标 DB/RLS/source owners 与 E2E 仍未验收；不替代 Phase 10 AC-MM-01..08，也不以 Harness tests/mock 替代 module 验收 |
| 9.17 | Integrated Context/Memory scope and transfer acceptance（FR-CM-001..013 / AC-CM-01..13；FR-MM-016..017 / AC-MM-13..14 仍为 Memory 文档待批准提案；Canvas Task Card reference, same-actor global reads, team owner grants, TaskCard-exclusive narrowing, Runtime/TaskCard transfer, cancel/drain/receipts） | Ulysses |  |  |  |  | 0 | OPEN / NOT_RUN；Context FR/AC 已同步至 SRS/BD/DD/TD v0.5，Memory 新 ID 仍未批准；端到端 source read + target write auth、preview/grant、lineage/revision、Canvas non-grant、fence/recovery、预算和 tenant/scope isolation 均未实测 |
| 10 | CI/CD 与发布 | Ulysses |  |  |  |  |  | 进行中 |
| 10.1 | CI 流水线 | Ulysses |  |  |  |  |  | 进行中 |
| 10.1.1 | CI 基线（Rust / e2e / 跨平台 / 前端） | Ulysses |  |  | 2026-08-29 |  | 100 | 已完成 |
| 10.1.2 | CI 红灯清零（Linux 编译错误、桌面打包路径、全仓格式化、markdownlint） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.3 | CI 重构（路径过滤、聚合门禁、actionlint、Action SHA 固定、全 workspace 单测强制） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.4 | 分支保护 ruleset（main 需 PR 与必需检查，dev 禁删除与强推） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.5 | WASM Build 修复（graph-core 的 tokio / mio、uuid 随机源、relationship-engine-wasm 依赖） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.6 | p1e-integration clippy 修复（terminal-stack 文档注释缩进） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.1.7 | PreToolUse guard CI 通过（pytest 与 lint） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；2026-12-06 基于 `dev@825e85aa` 在隔离临时副本以 Windows / Python 3.11.15 运行 workflow pytest 命令：341 passed / 1 skipped，guardian 覆盖率 87.09%（门槛 85%）；T1 smoke 全部通过（p50 0.117 ms、p99 0.286 ms），pyflakes exit 0。smoke 写入的 audit log 留在临时副本。workflow 还要求 Ubuntu/macOS 与 Python 3.10/3.12 矩阵；当前 dev 未取得对应 hosted CI 证据，故不关闭 |
| 10.2 | 供应链门禁 | Ulysses |  |  |  |  |  | 进行中 |
| 10.2.1 | 许可门禁（cargo-deny licenses / bans / sources） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.2.2 | 漏洞门禁（cargo-audit 与 deny advisories） | Ulysses |  |  |  |  |  | PARTIAL / OPEN；2026-12-06 在 `dev@8b861517` 使用 RustSec DB（1617 advisories）运行 `cargo audit`，发现 `cookie 0.18.2`（RUSTSEC-2026-0594，需 >=0.18.3）、`curve25519-dalek 5.0.0`（RUSTSEC-2026-0620，需 >=5.1.0）、`url 2.5.8`（RUSTSEC-2026-0592，需 >=2.5.9）3 项漏洞；另有 6 项已允许 warning。`cargo deny check advisories` exit 1（advisories FAILED）。Cargo.lock remediation 尚未开始：MAGOS 拒绝 `Cargo.lock` lane，命中 `codex/memory-adapter-contract-dependency-20261204`、`codex/project-owner-currentness-20261204` 的未提交改动及 `origin/dependabot/cargo/rust-dependencies-6d508c54f5` 的已提交改动；未 override、释放或修改其工作。修复及复验仍 OPEN |
| 10.2.3 | 依赖漏洞处置（4 advisory audit.toml 显式处置 + followup 计划; rusqlite 升级被 sqlx links 锁死） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.3 | 发布编排 | Ulysses |  |  |  |  |  | 进行中 |
| 10.3.1 | 统一发布编排 release.yml（预检与 draft Release） | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.3.2 | release.yml 真实发布路径验证（preflight 组件级全过 + 旧 tag fail-closed 实证；v1.0.6 真实 tag 发布运行失败，见 2026-12-06 部署核对） | Ulysses |  |  | 2026-11-14 |  | 85 | 进行中 |
| 10.3.3 | star-stable-release GitHub environment 与 required reviewers (environment + UlyssesLeoLee reviewer + main branch policy) | Ulysses |  |  | 2026-11-14 |  | 100 | 已完成 |
| 10.3.4 | 桌面 SBOM 校验器与 cargo-sbom 输出格式适配 (validate_sbom.js 等价形态 DESCRIBES-A/B + 6 处内联 JS 替换) | Ulysses |  |  | 2026-11-13 |  | 100 | 已完成 |
| 10.4 | 稳定版发布闭环（v1.0.6，W0–W9） | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.1 | W0 发行矩阵与版本所有权 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.2 | W1 项目法律身份与 NOTICE（统一为 MIT） | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.3 | W2 Rust / JS 锁与目标依赖闭包 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.4 | W3 BOM、签名与 provenance | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.5 | W4 强制 CI 与 Action / 工具完整性 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.6 | W5 桌面发行闭环 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.7 | W6 Web / Vercel 发布闭环 | Ulysses |  |  |  |  |  | PARTIAL / OPEN；2026-12-07 从干净部署 lane `codex/deployment-wbs-status-20261206@910567b3` 发布 Vercel Preview，状态 READY；输入工作树基于 `dev@6a272d11`。Preview 已更新，生产未提升；W6 生产/来源映射、应用与消费者健康、Neon/Owner 集成及回滚验收仍 OPEN / NOT_RUN |
| 10.4.8 | W7 Star 容器与部署供应链 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.9 | W8 Multipass / K3s 测试文档与两实例验收 | Ulysses |  |  |  |  |  | 进行中 |
| 10.4.10 | W9 Release candidate 验证与审批门 |  |  |  |  |  | 0 | 未验收（外部 Release 已创建但无制品；W9 仍未闭合） |
| 11 | 部署与运维 | Ulysses |  |  |  |  |  | 进行中 |
| 11.1 | 本地 k3s 部署（star-api-rest、BFF、Envoy、kustomize） | Ulysses |  |  |  |  |  | 进行中（本机 Stage 0 受阻；见部署核对） |
| 11.2 | Helm chart（deploy/helm/star） | Ulysses |  |  |  |  |  | 进行中（本机当前 shell 找不到 Helm CLI；见部署核对） |
| 11.3 | GitOps（ArgoCD / Kargo / Rollouts） | Ulysses |  |  |  |  |  | 进行中（当前 K3s API 不可达；见部署核对） |
| 11.4 | Vercel 前端生产部署 | Ulysses |  |  | 2026-11-11 |  | 100 | 已完成（production deployment 仍 READY，最后核实为 2026-12-03、`main@9ae41736`；2026-12-07 新版仅部署至 Preview，未提升生产） |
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
| 1.2.7、2.2.5、3.1.6、4.6、6.7、9.12 Memory Phase 10 | [Lane Workspace WBS](architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)、[Memory SRS](requirements/SRS-MEMORY-MANAGEMENT-001.md)、[Memory BD](basic-design/BD-MEMORY-MANAGEMENT-001.md)、[Memory DD](detailed-design/DD-MEMORY-MANAGEMENT-001.md)、[Memory TD](test-design/TD-MEMORY-MANAGEMENT-001.md)、[独立设计复核](reviews/MEMORY-DESIGN-REMEDIATION-REVIEW-001.md)、[多来源 Memory research](research/agent-memory-source-management-gbrain-20261205.md) | Phase 10 的 SRS/BD/DD/TD v0.5/v0.7/v0.6/v0.4 与 10.7.1 独立设计复核首次集成于 `dev@70eb4dea` 并包含于当前基线 `dev@2bb32bce`；Phase 10 产品实现已授权且 PARTIAL，AC-MM-01..08 仍 NOT_RUN。FR-MM-011..015 / AC-MM-09..12 对应 6.7.1–6.7.8 的 Manager、registry/adapters、auth-first retrieval、quality/performance、global App navigation UI 与 consumers/lifecycle。FR-MM-016..017 / AC-MM-13..14 仍为 WBS 提案，等待 Memory SRS/BD/DD/TD owner 评审与同步；Context FR-CM-001..013 / AC-CM-01..13 已同步至 v0.5 并集成于 `dev@2bb32bce`。Star workload 与 PERF-MM-001 阈值 OPEN。不得以设计、合同或 identity anchor 完成替代 owner/API、持久化、Runtime、UI、目标环境或生产验收。 |
| 1.2.8、2.2.6、3.1.7、4.7、5.3.5、8.7.6、9.13 Google Tenant Auth Phase 11 | [Lane Workspace WBS Phase 11](architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)、[Google Tenant Auth SRS](requirements/SRS-GOOGLE-TENANT-AUTH-001.md)、[BD](basic-design/BD-GOOGLE-TENANT-AUTH-001.md)、[DD](detailed-design/DD-GOOGLE-TENANT-AUTH-001.md)、[TD](test-design/TD-GOOGLE-TENANT-AUTH-001.md) | 首次 Google 登录创建个人 tenant；团队通过邀请加入。新增 FR-GTA-014..018 / AC-GTA-14..18 生命周期与 currentness 规格、Google TD 用例及 Vercel T-071..075 仍处隔离候选 lane，尚未集成；Project owner currentness、目标 PostgreSQL/RLS/grants、真实 OAuth、browser/integration 与 AC-GTA-01..18 全 OPEN / NOT_RUN。Tenant membership/JWT tenant 不授权 Project；user-global Memory/Context 仍 actor-owned，home-tenant 仅 RLS 锚点。 |
| 1.2.9、2.2.7、3.1.8、4.8、1.2.10、2.2.8、3.1.9、4.9、6.7.1–6.7.9、6.8.1–6.8.8、7.8.1–7.8.11、8.5.4、8.7.7–8.7.13、9.14–9.17 Agent Harness / Context integration | [Harness SRS](requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md)、[Harness BD](basic-design/BD-AGENT-HARNESS-COMPOSITION-001.md)、[Harness DD](detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md)、[Harness TD](test-design/TD-AGENT-HARNESS-COMPOSITION-001.md)、[Context SRS](requirements/SRS-CONTEXT-MANAGEMENT-001.md)、[Context BD](basic-design/BD-CONTEXT-MANAGEMENT-001.md)、[Context DD](detailed-design/DD-CONTEXT-MANAGEMENT-001.md)、[Context TD](test-design/TD-CONTEXT-MANAGEMENT-001.md)、[研究](research/agent-harness-composition-20261204.md)、[Phase 10 Memory DD](detailed-design/DD-MEMORY-MANAGEMENT-001.md)、[Memory source-management research](research/agent-memory-source-management-gbrain-20261205.md) | Harness SRS/TD v0.4 与 BD/DD v0.5 与独立文档审查已完成；Context SRS/BD/DD/TD v0.5 已集成于 `dev@2bb32bce`。Task Card Runtime UI、authenticated Host/Runtime Broker、adapter contract、真实 Provider/Runtime 和 canonical Memory module 接通分别跟踪。CLI、独立 GUI/Runtime、Memory module consumer 与 Memory Owner 分阶段验收；AC-AHC-01..13、FR-CM-001..013 / AC-CM-01..13、目标 PostgreSQL/RLS/grants、OAuth、Host/Runtime pairing/channel、GUI、Windows Sandbox、冲突/revoke、source/target owner receipts、Context Manager 和各模块实现/AC 全部 OPEN / NOT_RUN。FR-MM-016..017 / AC-MM-13..14 仍是待批准提案。首批优先 Provider 家族是 Google、OpenAI Codex、Anthropic Claude、Hermes、MiniMax；每个版本/平台/capability 独立登记和验收。Runtime 每次操作逐 owner 复验并使用一次性 grant；WSB 版本、ephemeral lifecycle 与单实例限制须实测。Shared Memory 是独立 Memory Management module 的 consumer；Phase 10 与新 module WBS 是硬依赖，source adapter 不得私建 Star memory 或旁路 Memory Owner。GBrain 仅作能力/性能研究参考，不代表方案采纳或实现。 |
| 7.1–7.17 Worktree-first 平台 | [Worktree Group WBS](implementation-plans/WORKTREE-GROUP-NEXT-WBS-2026-10-18.md)、[Lane Workspace WBS](architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)、[运行时平台 WBS](implementation-plans/WBS-PLATFORM-RUNTIME-DELTA-20261018.md)、[Run Lifecycle WBS](implementation-plans/WBS-RUN-LIFECYCLE-DELTA-20261018.md) | 逐 owner/阶段检查当前 dev；目标数据库、真实网络、恢复、授权与性能门禁不能由局部测试替代 |
| 8.3–8.8 前端与桌面 | [UI 后续 WBS](implementation-plans/WBS-UI-PLAN-NEXT-20261022.md) | 已接入能力与预览/mock 区分；桌面发行、签名与辅助技术验收单独闭合 |
| 10.4 稳定版发布、11 部署运维 | [稳定版发布 WBS](implementation-plans/WBS-STAR-STABLE-RELEASE-20261031.md)、[交付清理 WBS](implementation-plans/WBS-STAR-DELIVERY-CLEANUP-20261030.md) | 当前 hosted CI、SBOM/attestation、安装/升级/回滚、目标环境与最终 gate |
| 12.7 RF-001 代码健康度 | [RF-001 WBS](refactor/WBS-001-refactor.md) | 逐子项核对当前分支的代码、设计同步和实际质量门结果 |

2026-12-03 文件盘点仅确认 `db/migrations` 有 111 个 SQL 文件；这不是迁移已执行、所有表均有正确 RLS/角色授权或目标数据库验收通过的证据。

2026-12-04 CA-03 局部证据更新：`dev@4f8cc2c8` 已包含请求摘要绑定与缓存回执授权复核；`cargo test -p domain-defect --all-targets -j 4` 中 19 个单元测试和 18 个生命周期测试通过，4 个现有 PostgreSQL 用例因未配置 `STAR_DEFECT_TEST_DATABASE_URL` 而忽略。该证据不关闭 WBS-CA-03：请求重放/同键不同请求的 PostgreSQL 验收仍未运行，目标 PG/Neon、REST/浏览器 E2E 和生产验收仍为 NOT_RUN。旧版活动回执使用不同摘要算法且最长保留 24 小时；目标数据库中是否存在此类记录未知，发布前须调查，当前未证明迁移或向后兼容。

2026-12-06 Memory Phase 10 状态复核（当前集成基线 `dev@2bb32bce`；相关代码首集成于 `dev@70eb4dea`）：已授权实施且 PARTIAL。dev 包含 versioned Memory contract、`IdentityHomeTenantAnchorV1` actor-scope validation、不可变 personal/home-tenant anchor、user-global preference storage repository/migration 与 source-management 设计文档 v0.5/v0.7/v0.6/v0.4；user-global 逻辑 owner 仍是 actor，tenant anchor 只用于 RLS，不授权。历史验证仅来自 `dev@25fd807f`：adapter all-targets `--locked` 为 42 passed、9 个 DB/target tests ignored；该 migration 未在目标数据库应用，以上测试未在 `dev@2bb32bce` 重跑。当前仍缺 per-request authorization/currentness verifier、已授权 API/read/retrieval、其他 scope allowlist/index、生产 RLS/grants、KMS/profile、Run snapshot、Memory Manager/UI 接线和目标数据库证明；AC-MM-01..12 全部 NOT_RUN；FR-MM-016..017 / AC-MM-13..14 尚待设计文档同步。

2026-12-04 Google Tenant Auth Phase 11 当前状态（基线 `dev@25fd807f`）：首次登录采用 personal tenant，team tenant 通过邀请加入；Google/Tenant Auth 的既有 Rust/PG/frontend 代码切片已在 dev。Project Owner currentness lane commit `19dca7e7` 尚未集成；独立复核发现 owner receipt 与后续 Lane/defect 事务之间无 fencing、owner 表初始化缺可信 backfill、成员分页不完整，且该 lane 的 lockfile 未随提交更新。此前 review 所述 `Cargo.lock` 脏状态是目标 lane 状态，不表示 dev 已有可锁定构建。Phase 11 仍缺 Project owner currentness 闭环、目标 PostgreSQL/RLS/grants、旧数据兼容、真实 Google OAuth、browser/integration/security tests；AC-GTA-01..13 全部 OPEN / NOT_RUN，Phase 11 未完成。

2026-12-06 Project Owner lane 复审状态（dev 基线 `879d1679`，lane HEAD `90c850f5`）：Standards 发现的 W/T/M 硬项已在 lane 内修正：`owner_bootstrap_event` 与 `project_identity_key` 改为不可变 T 事实；bootstrap 无合成种子，空表继续 fail closed；事件 generation 顺序受事务级 advisory lock 约束，身份键插入同事务追加 `project_created` 审计。复审未发现本次 RLS 绕过。`domain-project` 依赖同时由 Project Owner 与活动的 `memory-adapter-contract-dependency` lane 添加到 `crates/star-pg-adapter/Cargo.toml`；Project Owner lane 的 MAGOS manifest 未声明该路径，且其 Cargo.lock 仍是 lane-local dirty 状态。当前 dev 未含 Project Owner commits；先解决 manifest owner/依赖集成，再按 MAGOS 门禁集成。Rust 1.99.1 两组聚焦单测为 7/7、4/4；Rust CGG、SQL Cypher header validation 与 diff-check 通过。SQL parser/目标 PostgreSQL migration、RLS/grants、bootstrap/backfill、owner fencing、真实 OAuth/browser 与 AC-GTA-01..13 仍 OPEN / NOT_RUN。

2026-12-06 Task Card Agent Harness 当前源码证据（本轮核对基线 `dev@c51d9d2f`；Runtime shell 原始集成 commit 为 `0707c3f0`）：任务卡详情抽屉现有七个 tabs，包含独立 CLI、Agent GUI、Shared Memory 与 Runtime surfaces；CLI tab 仍是 Star Worktree Task CLI 跳转入口，并非外部 provider session。Runtime tab shell 由 `0707c3f0` 集成，Unknown/NotConnected 时禁用；GUI 与 Shared Memory 也因真实 provider capability / Memory Manager + Owner 未接入而 fail closed，不加载任意 URL、复用 Cookie 或读取未授权记忆。此前 UI lane 的两个 Vitest 文件 32 项、`npm run typecheck`、CGG 与 `git diff --check` 曾通过，本基线未重跑。UI 状态只支持 8.7.7–8.7.9、8.7.11 的 shell/partial，不关闭 7.8.1–7.8.11 或 9.14–9.17；现有 Canvas Task Card linking 仅为受限 source slice，Context Manager UI 与独立 Task Card Context tab 尚未闭环。不同 provider 的 transcript/native memory 不自动同步，Star 仅经当前授权的 canonical Memory Manager/Owner 引用与摘要交换。

2026-12-06 App Matrix / Project UI 当前源码与回归证据（`dev@c51d9d2f`）：App Matrix 侧栏与顶栏目的地独立管理、分组 none/partial/all 固定状态已在 `375b74a5`、`8cad1372`、`43715d32` 集成；本轮补齐旧 Sidebar 断言后，AppMatrixDrawer、Sidebar、ProjectRunTree、WorktreePreviewUnavailable、registry integrity、Lane settings 共 6 个 Vitest 文件 32/32 通过，前端 `typecheck` 通过，回归自动化 `--apply` 两次及 `--check` 两次通过，CGG 与 `git diff --check` 通过。此次不是全量 Vitest、生产构建或 Playwright 验收。Worktree/Remote 未授权本地 `nemaTasks` 注入修复为 `c208ebb4`；响应式弹窗已有 `a0b881af`、`f5b4c4ce`、`5b17a069`、`b19cf4a2` 等局部集成，但所有子窗口占满中心主区和 Team 页面重设计仍 OPEN。Prototype 导航候选 `2302c5d4` 未进入 dev；相关 MAGOS 登记按用户指示保留，故 W13 不关闭。

2026-12-05 历史源码与环境快照（源代码基线 `dev@70eb4dea`；2026-12-06 文档复核基线 `dev@2bb32bce`）：Task Card Runtime tab 在 Unknown/NotConnected 时 disabled；CLI 不是外部 Provider session，GUI/Shared Memory 为 fail-closed UI shell。Sandbox 页 `RESOURCES`/`WORKTREES_MOCK`/`OP_TASKS_MOCK` 与 fetch fallback，以及 Sandtree `ResourceNode` capability/state/last_seen 字段，不证明真实 Host pairing、Runtime adapter 或执行。本机 WSB query 曾返回 COMException、`wsb.exe`/`vmms` 未检出，状态只能记为当时 UNKNOWN；此环境探测未在本轮重跑。Windows Sandbox 的版本、网络/映射目录边界、ephemeral 生命周期和 Multipass/K3s 的独立 InfrastructureOwner 要求仍须按目标环境验收。Memory source-management 文档首次集成于 `dev@70eb4dea`；Manager/Owner/API/consumer 仍未接通。Context SRS/BD/DD/TD v0.5 已于 `dev@2bb32bce` 同步 FR-CM-001..013 / AC-CM-01..13 至 WBS；实现验收仍 OPEN。FR-MM-016..017 / AC-MM-13..14 仍为待批准 WBS 提案。GBrain 仅作能力/性能研究参考。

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
| 2026-12-04 | `dev@0e74769c` | Agent Harness 文档升至 v0.2；加入用户指定的中美首批 Provider 优先家族、可信 Host Broker/HostOperationGrantV1、GUI mode 不回退约束、AC-AHC-09 与 Host pairing UI WBS；所有适配和目标验收仍 OPEN / NOT_RUN。 |
| 2026-12-05 | `dev@0e74769c2a31886dcae0a03f0a8b2aebbf973b74` | Agent Harness 文档升至 v0.4：新增 RuntimeProfile/RuntimeOperationGrant、Sandtree 候选发现与每次 owner currentness、Windows Sandbox 版本/临时态门、Memory Management module consumer/依赖与 FR/AC/TC/WBS 追溯；当前 Runtime UI/module/provider/Host/环境实现与 AC-AHC-10..13 均 OPEN / NOT_RUN，保留 Phase 10/Google 独立基线证据。 |
| 2026-12-05 | `dev@c2c4e5d6` | 同步 Memory source-management SRS/BD/DD/TD 候选版本 v0.5/v0.7/v0.6/v0.4 与 FR-MM-011..015 / AC-MM-09..12 至 6.7.1–6.7.8；记录 Runtime tab shell 已集成为 PARTIAL/OPEN，并更新七-tab 当前源码快照；目标 provider、Memory Manager、Host/Runtime 与目标环境验收仍 OPEN / NOT_RUN。 |
| 2026-12-05 | 核对基线 `dev@70eb4dea` | 更新当前源码/文档状态：Memory source-management SRS/BD/DD/TD v0.5/v0.7/v0.6/v0.4 已集成，Phase 10 tests 保留为 `dev@25fd807f` 历史证据。新增 user_global 默认范围、Task Card/Canvas WorkItem 引用、transient Context 与跨 Runtime/Task Card transfer 的 FR/AC/WBS 提案；本 WBS 与 Harness 文档仍未集成，未同步的 Context UI、Owner authorization 与目标验收仍 OPEN / NOT_RUN。 |
| 2026-12-06 | 核对基线 dev@2bb32bce | 集成 Context 文档 v0.5 与 WBS trace；FR-CM-001..013 / AC-CM-01..13 追踪已同步，Context Owner/Manager/Runtime/Task acceptance 仍 OPEN / NOT_RUN。更新 Harness WBS 基线及历史证据标签；FR-MM-016..017 / AC-MM-13..14 仍为 Memory 文档待批准提案。 |
| 2026-12-06 | 核对源码基线 `dev@c51d9d2f` | 更新 AppMatrix/Sidebar 定向回归证据与 UI 子项状态；6 个聚焦 Vitest 文件 32/32、typecheck 与 CGG 通过；记录 Prototype 导航登记保留、Team 排版重设计和全视口弹窗覆盖仍 OPEN。 |
| 2026-12-06 | 核对集成基线 `dev@5792a029` | 集成 Architecture Graph、Refactor、Waterfall 三类弹窗至 AppShell 中心主区；集成后 3 个新测试文件 9/9 通过，TypeScript typecheck 通过；9.2.1 累计 9 个聚焦文件 41/41。全体弹窗覆盖、全量 Vitest/构建/Playwright、Prototype 导航、Team 重设计与目标环境验收仍 OPEN / NOT_RUN。 |
| 2026-12-06 | 审核复核源码基线 `dev@879d1679` | 对照用户 Standards/Spec 反馈核验当前源码：Worktree/Remote 的全局 `nemaTasks` 注入与错误默认视图已由 `c208ebb4` 修复；App Matrix 独立目的地状态已集成；Prototype 页面明确标注示例与未接入操作，但 Matrix/侧栏/i18n 导航仍不完整；Team 版式及部分弹窗仍 OPEN。Skills/New Tab 修复提交 `042ba23c` 在 lane 中通过 20/20 聚焦测试、typecheck、CGG、diff-check，尚未集成 dev。保留用户要求保留的 MAGOS 登记；未运行全量前端或目标环境验收。 |
| 2026-12-06 | 核对 `dev@879d1679` 与 Project Owner lane `90c850f5` | 记录 W/T/M 审查修订及 7/7、4/4 聚焦单测；该 lane 尚未集成，且与活动 `memory-adapter-contract-dependency` lane 共享 manifest 依赖边，故 5.3.5/9.13 保持 PARTIAL/OPEN。目标 PostgreSQL、RLS/grants、OAuth/browser、fencing 与 AC-GTA 仍 NOT_RUN。 |

| 2026-12-06 | 复核 dev@879d1679 与 UI/Project Owner lanes | Worktree/Remote 全局本地任务挂载、App Matrix 目的地集合混用、ACME Studio/未使用 ChevronDown 与 Prototype 示例未标注等审核发现，经当前源码核对均已修复或不再复现；Prototype 当前在 App Matrix 可达且示例/未接入操作有明确标记，侧栏入口仍由保留中的 Context/Memory lane 声明。Team 排版仍 OPEN 且登记保留。Remote/Sandbox 候选 HEAD `e1291a74` 本轮独立测试 6/6、typecheck 与 diff-check 通过；Skills/NewTab 候选 `042ba23c` 的 20/20 为 lane 报告，本轮独立重跑在测试收集前因依赖缺失失败。候选 UI 提交未集成 dev。Project Owner lane 当前 HEAD `9bcf7c15`、6 ahead / 64 behind，仍有 manifest 重叠、dirty Cargo.lock/brief、fail-closed ProjectWrite 及数据库/RLS/OAuth/AC-GTA 门禁。全量弹窗/浏览器和目标环境验收仍 OPEN / NOT_RUN。 |
| 2026-12-06 | 候选 lane `codex/context-bounds-contract-20261206@a8565abb` | 将 6.8.2 标记 PARTIAL / OPEN：新增版本化有界预算契约与五层 scope generation 校验；workspace lib baseline 在改动前通过，lane 定向测试 5/5、rustfmt、CGG 与 diff-check 通过。lane 未集成；Context Owner/API/currentness、来源授权/allowlist、assembly、reservations、Runtime/Task transfer、receipts 与 AC-CM-01..13 继续 OPEN / NOT_RUN。 |
| 2026-12-06 | 集成 `codex/context-bounds-contract-20261206` 于 `dev@a8565abb` | Context Bounds 五层有限预算 DTO/校验与 `scripts/automation/context_bounds_contract.py` 经 MAGOS 预检允许后 fast-forward 到 dev；集成后定向测试 5/5、rustfmt、`git show --check` 通过。6.8.2 保持 PARTIAL / OPEN；Owner/API/currentness、来源授权、assembly、reservations、transfer、durable receipts 与 AC-CM-01..13 仍 OPEN / NOT_RUN。 |
| 2026-12-06 | 集成 `codex/ui-runtime-file-modals-main-area-20261206` 于 `dev@f0109494` | Sandbox/Remote 两个弹窗在 AppShell 中心主区展示；Remote read/download 继续明确为未接入且下载禁用。集成后 Sandbox 与 FileBrowser 聚焦测试 6/6、typecheck、5 个文件的 CypherGraph Guardian、`scripts/automation/ui_runtime_file_truthfulness_20261206.py --check` 与 `git show --check` 通过。8.3.1.1/8.3.1.2 仍为 PARTIAL / OPEN；全量 Vitest、生产构建、Playwright/视口、其余弹窗、Team 排版及真实 Runtime API 保持 OPEN / NOT_RUN。 |
| 2026-12-06 | 集成 `codex/ui-dialog-main-area-followup-20261206` 于 `dev@48800847` | SkillsSettingsPanel 的新增/配置/卸载弹窗与 Agent NewTabModal 采用 AppShell 中心主区布局；3 个聚焦测试文件 22/22、typecheck、4 个文件 CGG 与 `git show --check` 通过。Standards/Spec 双轴复核未发现布局硬违规，但确认真实视口与其他弹窗尚未覆盖；NewTab provider 列表仍未接通真实 CLI。8.3.1.2 保持 PARTIAL / OPEN，9.2.1 仅追加聚焦证据；全量 Vitest、生产构建、Playwright、Team 排版和 Harness provider 接入仍 OPEN / NOT_RUN。 |
| 2026-12-06 | 集成 `codex/identity-panel-auth-gate-test-20261206`，测试提交 `8afecb01` | 移除 IdentityPanels 租户测试对本地 seed 租户统计和未授权邀请输入的旧预期，改为验证无 Google 会话时不显示 owner 数据与成员操作；首轮全量 185/186 文件、1675/1677 用例，更新后 186/186 文件、1677/1677 通过；TenantPanel 定向测试 13/13、typecheck 与 CGG 通过。仅调整测试，不代表 Google OAuth、PostgreSQL/RLS、owner currentness 或 AC-GTA 验收；生产构建、Playwright 与目标环境仍 OPEN / NOT_RUN。 |
| 2026-12-06 | Rust workspace lib 测试修复 `160f3c80` / WBS 集成候选 | 移除 `star-git-core` 分支生命周期测试对 reflog 的依赖，并完成 Rust 1.99.1 workspace `--lib` 测试（118 suites、3555 passed、0 failed、10 ignored）。完整测试使用隔离 Cargo target 以避免多 worktree 共用产物目录导致的 LNK1104；格式检查仍因文件中未改动的既有格式差异未通过。all-targets、clippy、release、独立 PostgreSQL、平台矩阵与产品验收仍按各自 WBS 行 OPEN / NOT_RUN。 |
| 2026-12-06 | RustSec `10.2.2` 审计 / remediation 门禁 | `cargo audit` 在 `dev@8b861517` 检出 3 个可升级漏洞；`cargo deny check advisories` 失败。MAGOS 因两个活动 worktree 的未提交 Cargo.lock 和远端 Dependabot Cargo.lock 提交拒绝 lockfile lane；保护状态保留，未实施版本更新。10.2.2 维持 PARTIAL / OPEN，待这些锁文件变更集成/协调后升级并重新运行两个门禁。 |
| 2026-12-06 | ULYS-154 `9.6` 当前覆盖率证据复核 | 本地 Windows 无 `cargo-tarpaulin`，无 `coverage/cobertura.xml`；已核对当前 workflow 仅运行在 `ubuntu-24.04`，而 `dev@01b95510` 比 `origin/dev` ahead 177 commits，未发现当前 HEAD 的 Linux artifact。9.6 保持 PARTIAL / OPEN 与表内 60% 历史进度；需在可访问 Linux runner 上测得当前基线后继续补到目标。 |
| 2026-12-07 | 核对源码基线 `dev@6a272d11` | 将 Project Owner lane 状态更新为当前 HEAD `201d0996`（7 ahead / 84 behind，保留 dirty Cargo.lock 与 brief），并将 App Matrix card-level cross-pin 测试候选 `31229260` / `c0f90aca` 的双轴复核及 6/6 focused evidence 记入 7.14.1；候选尚未集成，WBS 和整体验收仍保持 OPEN/PARTIAL。 |
| 2026-12-07 | 候选 lane `codex/tenant-ui-session-isolation-20261207@2b41215d` | 记录 Google tenant UI 的会话/数据隔离切片：清空账户切换后的成员、邀请、一次性链接与邀请表单草稿；忽略过期异步响应；Owner 读取失败或当前角色非 owner/admin 时禁用管理操作；相同会话 focus 刷新保留有效的一次性链接。聚焦 Vitest 6/6、frontend typecheck、CypherGraph Guardian 与 diff-check 通过；代码 review 的 Standards/Spec 发现已修复。候选尚未集成，8.7.6 保持 PARTIAL/OPEN；Owner API currentness、数据库/RLS/grants、Google OAuth/browser 与 AC-GTA/全产品隔离门仍 OPEN / NOT_RUN。 |
| 2026-12-16 | `dev@e0381134`（已同步 `main@e0381134`） | 同步 2026-12-14~15 已交付闭环（`8.7.16`–`8.7.18`、`9.3.1`：本地后端单命令安装/启动/安装弹窗、Vercel Google 登录 PNA CORS、全路由顶栏覆盖、全主题顶栏四段式自适应折叠、Physis 子窗口放大与 UX 优化，Vercel 生产 `dpl_12hR3JsXdKPWhHpqqxzvSRvfKcsT` READY），并规划下一阶段 Phase N1–N4 任务路线。 |
| 2026-12-16 | 本轮 `/goal` 闭环推进 | 落地 Phase N1（`HttpOnly` `star_session` Cookie、`/api/v1/auth/logout`、团队重命名、成员角色变更与 last-owner 守门）、Phase N3（`LangGraph` `subgraph` 嵌套执行与服务端 CAS + SSE 同步端点）、Phase N4（`/team` Runtime/Daemon × Worker/Router 分区及真实成员操作接入）；如实保留外部基础设施/多 worktree 阻塞项（K3s 专用服务器待部署、目标库非 superuser RLS 实测、MAGOS 占用的 `Cargo.lock` advisory 升级）为 OPEN。 |
| 2026-12-20 | `dev@88d7f1c8` 后继推进 | 完成 `dev` 分支汇总与 `d806cebf`（GitHub Actions 依赖升级）合入；推进 Phase N1 剩余项：新增团队所有权原子转移（`POST /api/v1/auth/tenant/owner-transfer` + 重签会话/Cookie）、团队状态 SCD2 切换（`PATCH /api/v1/auth/tenant/status` + 停用回退个人租户会话）、账号资料 SCD2 更新（`PATCH /api/v1/auth/account`）与账号停用（`POST /api/v1/auth/account/deactivate` + last-owner 守门与 Cookie 清理）；前端补齐 `GoogleTenantManagement` 角色调整/所有权转移/停用团队及 `GoogleTenantSwitcher` 跨会话隔离。`star-api-rest` `auth::google` 11/11、前端 `tsc --noEmit` 0 错误、认证/租户 Vitest 29/29 通过；目标 PostgreSQL 非 superuser RLS 与 AC-GTA 端到端验收保持 OPEN / NOT_RUN。 |
| 2026-12-20 | `dev@69a1958d` Phase N3 推进 | 落地 WBS `8.5.5` / `AC-W1.3-VIEWPORT-SHARED` 共享无限视口与坐标/授权上下文统一：在 `frontend/src/lib/canvas/coords.ts` 抽离单一真源 `CANVAS_VIEWBOX`、`viewportTransformAttr`、`panViewportByClientDelta`、`zoomViewportAtClient`；改造 `WorkflowBuilder` 支持受控/非受控共享世界坐标视口、滚轮锚点缩放、只读授权守门与共享视口 HUD；在 `/canvas/[id]` 打通 `CanvasView` 与 `WorkflowBuilder` 双向共享视口和 `readOnly`/scope 上下文。前端 `tsc --noEmit` 0 错误，Canvas/Workflow 8 个测试文件 73/73 通过；浏览器端 Playwright 实视口验收保持 OPEN / NOT_RUN。 |

### 2026-12-06 部署阶段核对

- **稳定版 Release 实况：** GitHub 已有非 draft、非 prerelease 的 v1.0.6 Release，发布于 2026-11-16，tag 指向 80830732a016be8c87d467bcd6dc12d12c597990，但 Release 资产数为 0。该 tag 的 Publish Star Canvas services workflow 在 “Check and test the three Canvas crates” 失败，后续 build/publish 与 digest-pinned manifest jobs 均 skipped；tag commit 的 hosted CI、WASM Build、License & Advisory Gate 也记录为 failure，11-23 的 License & Advisory scheduled run 仍失败。Release 记录不等同于完成 W0–W9；W9 与稳定版验收保持 OPEN。详细稳定版 WBS 中“尚未创建 tag/release”的旧快照需后续同步，本记录只陈述已核实的外部状态。
- **Vercel：** 只读 vercel list 显示最近 production deployment 为 READY（2026-12-03，main@9ae4173698920468ec8f121cec9f95560e26c91a）；当前远端 dev@2cd7b5819be321c062fe6d070d5c59a13347a99f 的 preview 在 2026-11-30 为 READY。它们不证明本地 dev@6a272d11、v1.0.6 的版本映射、应用健康、Neon 连接或数据库迁移已验收。
- **本机 K3s：** Multipass 为 1.16.4+win、local.driver=hyperv，受控脚本要求 >=1.17.0 与 hcs，且该版本没有 wait-ready 命令；Stage 0 因此失败。Multipass inventory 仅有 informed-impala 一台 Stopped 实例、无 IPv4（按两实例上限尚有一个记录名额）。kubectl 的 default context 对 172.28.176.169:6443 收到 connection refused；本机当前 shell 找不到 Helm CLI。没有创建或启动 VM，也没有部署 workload。
- **Neon 与发布集成：** 本轮未取得目标数据库连接、迁移、RLS/grants 或运行验收证据，11.6 继续 OPEN。当前 dev 工作树含未提交的其他改动；本次部署核对未构建、挂载或部署该脏工作树，也未 push/tag/修改远端 Release。

### 2026-12-07 Vercel 阶段更新

- **Stage Preview：** 使用 `vercel deploy . --project prj_JwakhvVKrF3LcUzCzG30RhGicrHe --scope lidian727 --environment=preview --yes --json` 从干净 lane `codex/deployment-wbs-status-20261206@910567b34b1b8e3d087fe805657c94fe067a8070` 发布。Vercel 返回 deployment `dpl_6b6S5b9p7aVE4YYUi7tcp65QW14N`，`readyState=READY`，target=preview，URL 为 https://star-fuieyaag6-lidian727.vercel.app。该提交的应用代码基线是 `dev@6a272d119a1287d876dfab6ab9d351385ae41dd6`；主 `D:\Star` 未提交改动不在部署输入中。
- **打包检查：** `vercel deploy --dry --json` 解析到 760 个文件、22 个忽略项；路径检查未见 `.env`、`.vercel`、`.git` 或私钥文件。命中的 `credentials.*` 是仓库源码/测试路径；本检查只看路径，不声称扫描了文件内容或证明无 secret。此次使用 Vercel CLI 65.11.0。Vercel inspect 的 gitSource/meta 为空，因此将本地 lane commit 作为输入快照记录，不声称平台端独立确认了 source SHA。
- **验收边界：** 只确认 Vercel build/deployment 达到 READY；未执行页面/API/auth/租户数据健康检查，未运行数据库迁移或 Neon/RLS/grants 验收，未改动生产域名且未执行 promote、`--prod`、push、tag 或 Release 操作。现有 production deployment 保持不变；v1.0.6、W6 与 W9 继续 OPEN / NO-GO。

### 2026-12-07 Preview 运行可达性复核

- **Preview URL：** 对记录的 `https://star-fuieyaag6-lidian727.vercel.app` 发起只读 GET，Vercel 返回 HTTP 200；响应头 `server=Vercel`，HTML title 为 `Star — Vibe Coding Work Management`。这只证明页面入口当前可达并返回 HTML，不证明客户端水合、API、Google 登录、租户隔离、Neon/RLS、数据迁移或业务流程健康；本轮未刷新 Vercel 控制面 deployment 状态。
- **Production / 发布动作：** 本轮未触发部署或 promote，未改环境变量、push、tag 或 Release。Production 最近一次平台状态证据仍是 2026-12-03 的 READY `main@9ae4173698920468ec8f121cec9f95560e26c91a`；本轮没有重新读取平台列表，因此该记录是最后核实快照，不代表当前实时状态。
- **验收边界：** 此次只增加 Preview 页面可达性证据，不关闭 W6/W9 或 11.6；Neon/RLS/grants、认证、多租户 API、目标环境部署、完整 E2E 与生产健康验收仍 OPEN / NOT_RUN。

### 2026-12-07 Canvas flow 与 Project 导航架构修订

- 用户明确要求低代码自动化流程通过 Canvas 无限画布流程界面实现，不作为独立低代码模块；`/workflow` 保留 WorkItem 状态流转语义。用户同时要求 Project 导航保留 Project → Lane → Worktree → Branch 的层级选择与上下文设计。
- `codex/canvas-infinite-flow-design-20261207` 文档候选新增共享 viewport 验收 `AC-W1.3-VIEWPORT-SHARED`，扩展 DD `TST-WF-003` 并同步 SRS/BD/G03；候选未集成，UI 实现和浏览器验收未完成。7.14.3 与 8.5.5 继续 OPEN/PARTIAL；Project 导航硬约束、Canvas 规格和验收设计均不冒充实现。

### 2026-12-07 用户/租户全产品隔离门禁同步

- `codex/vercel-google-oauth-prod-20261207@ef54e23c` 的 SRS/测试设计候选将发布门扩展为 AC-VC-015 与 T-068..T-070：覆盖用户、租户、成员、邀请、会话与平台授权的生命周期；对全部产品域和所有路由、Owner、持久化及传输面做源码到存储 100% reconciliation；在隔离验收环境验证真实 route dispatch、least-privilege app role、RLS 与跨 actor/tenant 负向路径。
- 候选文档尚未集成到 `dev`，AC-GTA、AC-VC-014/015 与 T-057..T-070 均仍为 `NOT_RUN`。Production OAuth 与 tenant-backed API 继续受发布门约束；本记录不表示真实租户系统、数据库/RLS/grants 或环境验收已完成。
- 按用户补充要求，将 WBS 9.13 拆分为 5 个阻断子门：用户/租户生命周期、请求级 currentness 与资源 Owner 分权、PostgreSQL/RLS/迁移、全产品 actor/tenant 数据面、Preview/Production 与真实路由分派；每项都映射到既有 AC/T case，全部维持 OPEN / NOT_RUN，父门仅在五项全通过且未知/无 owner 面清零后开放人工发布审核。
- 对照独立复核补入 AC-VC-013 / T-043..T-044 的 Preview 无生产副作用与 Production promotion 授权门，并将 Vercel TD 状态图例修正为 T-001..T-070 均从 NOT_RUN 开始。源码核对同时确认清洁 `dev@6a272d11` 将 `/api/v1/context` 挂到无 JWT 的 legacy mirror；主 checkout 的未提交补丁只增加 bearer 验签，仍未把 actor 传入 handler/建立数据 scope；fail-closed 候选尚未集成。Memory CRUD 未挂载生产路由；其 standalone memory handler 不代表已授权 API。9.13.4 记录这些边界，完整 Owner/storage/route 验收保持 OPEN / NOT_RUN。
- 按用户补充要求将“完整用户/租户管理”提升为总发布门的必交闭环：新增 9.13.1 对 user/account、tenant、membership/role 与 owner transfer 的真实管理工作流，9.13.2 对所有受支持 credential 的 currentness 与独立 platform grant 生命周期；规划 FR/AC-GTA-014..018、AC-GTA-14..18、Vercel T-071..075。源码审查发现对应 tenant rename/status、role-change、owner-transfer、account lifecycle 路由缺失，Google middleware 之外的全 provider currentness 与部署 app-role/RLS 也未证明；所有新增验收保持 OPEN / NOT_RUN。

### 2026-12-14 Star Branch 工作区对齐、LangGraph 画布与登录门禁更新（剩余开发清单）

- **当前代码与部署基线：** `dev@b0fcd7d7`（已同步至 `main@b0fcd7d7`），Vercel 生产环境已更新至 `dpl_7ixMqJnAsdmZz7aaGJ6Vzvi3pJBT`（`https://star-ca.vercel.app`，`READY`）；`frontend` 12 个测试文件（77 passed）、`tsc --noEmit`、`next build`（56/56 路由）与 CypherGraph Guardian 均通过。
- **剩余开发内容（OPEN / NOT_RUN，对应 `8.5.5`、`8.5.6`、`8.7.15` 与 `9.13`）：**
  1. **认证与多租户后端闭环（P0）：** 由后端 `/api/v1/auth/google` 下发 `HttpOnly; Secure; SameSite=Lax` 签名会话 Cookie，替换 `proxy.ts` 当前基于前端写入 `star_auth_exp` 的分流标记；完成 Vercel Production `NEXT_PUBLIC_GOOGLE_CLIENT_ID`、Neon/PostgreSQL RLS/grants 与 `9.13.1`–`9.13.2` 租户/角色/owner 生命周期接口。
  2. **LangGraph 服务端协同与实时运行时（P1）：** 将 `langGraphSync.ts` 的 `localStorage` 互斥租约与乐观 CAS 升级为服务端 Owner Outbox + SSE 推送，接入真实 LangGraph Runtime 流式事件并补齐 `subgraph` 执行语义。
  3. **Canvas Spec 剩余视图对齐（P1）：** 补齐 `Canvas.dc.html` 中的顶栏 `+` 快捷添加（`验证 · BI · 插件`）、Canvas 内嵌 `IPA` V 模型层与 `游戏化` 层，以及 `WorkflowBuilder` 与 `CanvasView` 共享同一无限 viewport（`8.5.5`）。
  4. **各业务域后端 / 宿主机真实能力接入（P1/P2）：**
     - `/prototype`（`2d · 原型`）：AI 原型生成、交互预览、导出与分享后端接入。
     - `/nema`：多 Agent 实时协同 presence、语义合并内核、CLI 直连与验收证书签发。
     - `/inbox`：`@我` 与 `审计` 后端事件流接入（并按 `Inbox.dc.html` 核定 `未读` 开关策略）。
     - `/sandbox`：Rust Host Infrastructure Manager / Multipass / Docker 宿主机执行闭环。
     - `/analytics` & `/ops`：真实后端遥测 KPI/图表/排行、集群/节点写操作与审计流接入。

### 2026-12-16 WBS 进度同步与下一阶段任务规划（Phase N1–N4）

- **当前基线：** `dev@e0381134`（已同步 `main@e0381134`），Vercel 生产环境 `https://star-ca.vercel.app`（`dpl_12hR3JsXdKPWhHpqqxzvSRvfKcsT`，`READY`）。本周期已完成云端/本地后端切换与安装/启动弹窗、Vercel 网页对接本地后端 Google 登录（PNA CORS + `GOOGLE_CLIENT_ID` 自动配置）、全路由 `AppShell` 顶栏覆盖与四段式自适应折叠、以及 Physis 子窗口尺寸/对比度优化（`8.7.16`–`8.7.18`、`9.3.1`）。
- **下一阶段任务规划（按优先级推进）：**
  1. **Phase N1（P0 · 安全会话与多租户/Owner 闭环）**：对应 `5.3.5`、`8.7.6`、`9.13.1`–`9.13.5`。
     - 后端 `/api/v1/auth/google` 下发 `HttpOnly; Secure; SameSite=Lax` 签名会话 Cookie，替换前端 `proxy.ts` 基于 `star_auth_exp` 的分流标记。
     - 补齐团队改名/状态切换、成员角色变更/Owner 转移与账号生命周期接口；收敛并集成挂起的 Project Owner / Tenant UI 会话隔离候选变更；在隔离验收库完成非 superuser RLS/grants 与 `AC-GTA-01..18` 验证。
  2. **Phase N2（P1 · 专用云端后端部署与发布供应链收口）**：对应 `10.2.2`、`10.3.2`、`10.4`（W0–W9）、`11.1`–`11.3`、`11.6`。
     - 待专用后端 / K3s 节点就绪后，打通 `STAR_API_BACKEND_ORIGIN` 与 `STAR_GOOGLE_AUTH_API_ORIGIN` 生产链路并完成 Neon 迁移实证。
     - 协调升级 `Cargo.lock` 中 3 项 RustSec advisory（`cookie`、`curve25519-dalek`、`url`），使 `cargo audit` 与 `cargo deny check advisories` 转绿；修复 `release.yml` Canvas crate 检查并完成真实 tag 制品发布与 SBOM 验签。
  3. **Phase N3（P1 · LangGraph 实时运行时与 Canvas/Workflow 统一视口）**：对应 `8.5.5`、`8.5.6`。
     - 将 `langGraphSync.ts` 本地租约/CAS 升级为服务端 Owner Outbox + SSE 实时推送，接入真实 LangGraph Runtime 流式事件与 `subgraph` 执行语义。
     - 将 `WorkflowBuilder` 与 `CanvasView` 统一到同一无限 viewport 与坐标/授权上下文。
  4. **Phase N4（P1/P2 · 业务域真实后端/宿主机接入与 UI 收尾）**：对应 `6.7`、`7.8`、`8.7.7`–`8.7.15`。
     - 逐步接通 `/prototype`、`/nema`、`/inbox`（`@我`/`审计`）、`/sandbox`（Rust Host Infrastructure Manager / Multipass）、`/analytics`、`/ops` 的真实后端与宿主机能力，替换当前禁用/占位边界。
     - 完成 `Team` 页面排版重设计（`8.7.14`）与 `Memory`/`Context` Owner 鉴权读取及 Task Card Runtime 真实能力接入（`6.7`、`8.7.7`–`8.7.13`）。

### 2026-12-20 下一阶段 WBS 规划（Phase N4–N7）

- **当前基线：** `dev@f528dc06`（已汇集 `main`、两处 worktree 独有内容及 `d806cebf` GitHub Actions 升级）。Phase N1 核心代码（`HttpOnly` Cookie、团队改名/状态切换、成员角色变更、原子所有权转移、账号资料与停用及 Tenant UI 会话隔离）与 Phase N3 核心代码（`LangGraph` `subgraph` + CAS/SSE、`CanvasView` 与 `WorkflowBuilder` 共享无限视口及授权守门）已落地并通过定向单测。
- **排期原则：** 先打通可本地闭环的高价值业务域与安全核心（Phase N4 → N5 → N6），再结合外部目标环境（Neon / K3s / Linux CI）统一收口供应链与总发布门（Phase N7）。

| WBS 编号 | 阶段 / 任务 | 对应主表 | 优先级 | 前置依赖 | 交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|---|
| **N4** | **业务域真实能力接入与新汇入模块收口** | `5.3.2`、`8.7.15` | **P0/P1** | `dev@f528dc06` | 替换核心页面占位/禁用边界，跑通本地前后端闭环 | 8 | 待开始 |
| N4.1 | `/inbox`（`@我`/`审计`）、`/analytics`、`/ops` 真实后端接口接入与鉴权收口 | `5.3.2`、`8.7.15` | P0 | N1 代码基线 | 后端提供分页/筛选/审计流与只读/写角色校验；前端移除 mock fallback；单测 + API 集成测试全绿 | 2.5 | 待开始 |
| N4.2 | LLM Providers（豆包 / WorkBuddy / 自定义模型）服务端安全代理与 `Local Backend Admin` 控制闭环 | `8.7.15`、`8.7.16` | P1 | `42f07a8f`、`be07a10c` | 模型探测/对话经服务端代理不泄露凭据；本地管理后台支持健康检查、日志与启停受控操作；Vitest 全绿 | 2 | 待开始 |
| N4.3 | `/prototype` 与 `/nema` 真实后端/协同能力接入 | `7.14.2`、`8.7.15` | P1 | N1 代码基线 | `/prototype` 接入授权生成/导出；`/nema` 接入协同 presence 与验收证书后端接口；消除静默占位 | 2 | 待开始 |
| N4.4 | `/sandbox` 接通 Rust Host Infrastructure Manager（`sandboxd` / Multipass / Docker） | `6.5.2`、`7.12` | P1 | 本地后端运行态 | 真实环境探测、受控启停与 fail-closed 错误回传；禁止前端拼接任意 shell 命令 | 1.5 | 待开始 |
| **N5** | **Memory Owner 与 Transient Context 鉴权闭环** | `6.7`、`6.8`、`9.12`、`9.13.4` | **P0** | N1 代码基线 | 关闭 `/api/v1/context` 与 `routes::memory` 的隔离缺口，建立 canonical Owner 授权链路 | 9 | 待开始 |
| N5.1 | Memory Owner 请求级 currentness 校验与生产路由接入 | `6.7.1`、`6.7.2`、`9.12` | P0 | `25fd807f` | 替换进程内 `routes::memory`；接入 `PgMemoryRepository` + `actor/home-tenant` 锚点校验与授权回执；`AC-MM-01..08` 本地单测覆盖 | 3 | 待开始 |
| N5.2 | `/api/v1/context` 迁移至受保护路由并接入 Context Owner 有界组装 | `6.8.1`、`6.8.2`、`9.13.4` | P0 | `a8565abb` | 脱离无 JWT legacy mirror；强制 actor/tenant scope 隔离与 `ContextBoundsV1` 五层预算预留；跨租户负向用例通过 | 3 | 待开始 |
| N5.3 | 全局 Memory / Context Manager UI 与 Task Card 实接 | `6.7.7`、`6.8.8`、`8.7.9`、`8.7.12`、`8.7.13` | P1 | N5.1、N5.2 | App Navigation 独立入口（位于 Lane tabs 外）+ Task Card Shared Memory / Context tab 消费真实 Owner 回执；未授权 fail closed | 3 | 待开始 |
| **N6** | **Agent Harness & Host/Runtime Broker 真实接入** | `7.8`、`8.7.7`–`8.7.11`、`9.14`–`9.15` | **P1/P2** | N5.1、N5.2 | 建立受控 Host Broker pairing 与首批 Provider 真实执行闭环 | 8 | 待开始 |
| N6.1 | 可信 Star Host Broker pairing、签名能力注册表与一次性 `RuntimeOperationGrantV1` | `7.8.1`、`7.8.8`、`8.7.10` | P1 | N5.2 | 显式配对、generation/nonce 防重放与每次 owner currentness 复验；拒绝无认证 localhost 旁路 | 3 | 待开始 |
| N6.2 | 首批 Provider 原生 CLI session 接入（Google / Codex / Claude / Hermes / MiniMax） | `7.8.2`、`7.8.7`、`8.7.7` | P1 | N6.1 | Task Card CLI tab 绑定真实 Provider session、预算与 cancel/drain；每个 Provider 独立登记验收 | 3 | 待开始 |
| N6.3 | Windows Sandbox 本机 capability probe 与独立 Agent GUI / Runtime tab 实接 | `7.8.3`、`7.8.9`、`8.7.8`、`8.7.11` | P2 | N6.1 | WSB 版本/临时态实测与安全默认值；GUI 独立授权且不复用浏览器 Cookie | 2 | 待开始 |
| **N7** | **供应链安全、目标库 RLS 与生产发布总门收口** | `9.13`、`10.2.2`、`10.3.2`、`10.4`、`11` | **P0** | N4–N5 + 外部目标环境 | 清零 RustSec 漏洞、完成非 superuser RLS 实证与真实 tag 制品发布 | 6 | 待开始（部分受外部环境约束） |
| N7.1 | 升级 `Cargo.lock` 3 项 RustSec advisory（`cookie`、`curve25519-dalek`、`url`）及 Dependabot 依赖 | `10.2.2`、`10.4.3` | P0 | 无外部依赖 | `cargo audit` 与 `cargo deny check advisories` 全绿；全 workspace `--lib` 测试无回归 | 1 | 待开始 |
| N7.2 | 隔离目标 PostgreSQL / Neon 非 superuser RLS/grants 与全 credential currentness 实测 | `3.2.3`、`9.13.1`–`9.13.5` | P0 | 目标 DB / Vercel Preview | 111+ 迁移实跑、FORCE RLS 跨 actor/tenant 拒绝证据、全路由 dispatch 核对（`AC-GTA-01..18`、`T-057..075`） | 3 | 受目标环境约束 |
| N7.3 | Playwright 真实视口回归、Linux `tarpaulin` 覆盖率与 `release.yml` 真实 tag 发布 | `8.5.5`、`9.3`、`9.6`、`10.3.2`、`10.4` | P1 | N7.1、N7.2 | 补齐共享 Canvas/Workflow 视口与多租户 E2E；产出 Linux 覆盖率基线；完成真实 tag 制品与 SBOM 验签（`W0–W9`） | 2 | 受 CI/发布环境约束 |

- **建议立即启动顺序（无外部环境阻塞）：** `N7.1`（1 人日，快速清零 RustSec 漏洞门禁） → `N4.1`（`/inbox`/`/analytics`/`/ops` 真实后端接线） → `N5.1` + `N5.2`（Memory/Context Owner 生产路由与隔离闭环）。

### 2026-12-21 后续开发 WBS（基线 `dev@387ab0e9` · Phase N8–N11）

- **已完成基线同步（`dev@f528dc06` → `dev@387ab0e9`，Vercel 生产 `dpl_GaGCdWVtLPwqMP3QZwr2jF2LARrY` `READY`）：**
  - **多提供商身份与加密隔离**：完成 Google Gemini、豆包（中国版 / 飞书 OIDC v2）、WorkBuddy（中国版）统一登录与个人 API Key 的 AES-256-GCM 加密存储 + `ownerUserId` 严格隔离；补齐 Next.js `HS256`/`RS256` 强制验签 + `HttpOnly star_session` 优先，以及 Rust `POST /api/v1/auth/feishu` 统一 RS256 签发。
  - **项目管理型 Agent & 蜂群 Harness（含 P0 并行落地与对抗式加固）**：完成 `RuntimeConfig::project_management_swarm`、`AgentPolicy::project_manager` / `swarm_worker`、`DeleteGuardHook`（含 Shell 绕过与路径穿越拦截）、智能上下文压缩、Todo 重连重开、Token 预算与分级路由、Multica 专属提示词、跨会话事实中枢、XML 标签防逃逸，以及 P0 三大组件（`StageToolGate`、`ApprovalCheckpointStore` + `ApprovalCard`、`SwarmFileLeaseRegistry`/`SwarmFileLeaseHook`/`VerificationReport`/`OscillationCircuitBreaker`）。对抗式审核 7 项漏洞全部清零，Rust `domain-agent` 178/178、`star-agent-runtime` 4/4、前端 74/74 Vitest 及线上红绿探针全部通过。

| WBS 编号 | 阶段 / 任务 | 对应主表 | 优先级 | 可并行 Worktree Lane | 交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|---|
| **N8** | **Harness 生产端到端接线与观测评测闭环** | `6.2`、`7.6`、`7.8` | **P0** | 可拆 3 条独立 Lane 并行 | 将已验证的领域 Harness 原语接通 REST/SSE/UI 与评测回归 | 4.5 | PARTIAL（核心领域原语、Next.js 边缘 API 与 15 场景 Eval 已落地；Rust 持久化/LLM 摘要/观测 UI 待收口） |
| N8.1 | 审批闭环与写前 Shadow Git Snapshot 真实接线 | `7.6`、`8.7.6` | P0 | `lane/n8-approval-live` | `star-api-rest` 暴露 `/api/v1/approvals/{request,approve,reject}` 与 `/api/v1/checkpoints/{snapshot,rollback}`；`ApprovalCard` 挂载至 `RightChatRail`；审批通过后下发一次性 `appr_*` 令牌自动续跑；含重放与跨租户红灯测试 | 1.5 | PARTIAL（已落地 `domain-agent::approval_checkpoint`、Next.js `/api/agent/approvals` 与 `RightChatRail` 挂载；`star-api-rest` 路由与真实 Git Snapshot/自动续跑待接通） |
| N8.2 | 双层智能上下文压缩（Fast-Tier 增量语义摘要 + Transcript 归档回查） | `6.8.2`、`8.7.12` | P0 | `lane/n8-smart-compact` | 在 `ProjectManagementLoopBoundary` 规则折叠之上接入 Fast-Tier LLM 增量摘要与 `transcript_archive` 按需检索；保留精确报错行号与决策链路；长会话压缩比 ≥ 60% 且锚点零丢失 | 1.5 | PARTIAL（已落地 `TranscriptArchive` + `compact_context_two_tier` 并接入 `ProjectManagementLoopBoundary`；真实 Fast-Tier LLM 摘要调用待接通） |
| N8.3 | Harness 观测面板与 PM 离线回归评测集（Eval Suite） | `9.14`、`10.1` | P1 | `lane/n8-harness-evals` | 录制 Prompt Cache 命中率、压缩节省 Token、单任务 USD 成本、熔断/拦截轨迹；建立 15 个项目管理与红队场景自动评测集并接入 CI | 1.5 | PARTIAL（15 场景 `harnessEvals.test.ts` 已全绿；观测面板 UI 与独立 CI Eval Job 待补齐） |
| **N9** | **业务域真实后端接线与 Memory/Context Owner 闭环** | `5.3.2`、`6.7`、`6.8` | **P0/P1** | 可拆 3 条独立 Lane 并行 | 清除核心页面 mock/占位边界，关闭 `/api/v1/context` 与 `routes::memory` 隔离缺口 | 7.0 | PARTIAL（Next.js 鉴权边缘 API 与红绿测试已落地；Rust 持久化与既有前端页切流待收口） |
| N9.1 | `/inbox`（`@我`/`审计`）、`/analytics`、`/ops` 真实后端接口与 RBAC 校验 | `5.3.2`、`8.7.15` | P0 | `lane/n9-core-apis` | 后端提供分页/筛选/审计事件流与只读/写角色门禁；前端移除 mock fallback；前后端集成测试全绿 | 2.0 | PARTIAL（已落地鉴权 `/api/inbox`、`/api/analytics`、RBAC `/api/ops` 内存边缘路由；数据库持久化与移除前端 mock fallback 待收口） |
| N9.2 | `routes::memory` 与 `/api/v1/context` 生产路由鉴权替换 | `6.7.1`、`6.8.1`、`9.13.4` | P0 | `lane/n9-memory-context` | 接入 `PgMemoryRepository`、`actor/home-tenant` 锚点校验与 `ContextBoundsV1` 五层预算；脱离无 JWT legacy mirror；跨租户负向测试全绿 | 3.0 | PARTIAL（已落地鉴权 `/api/memory` 与有界 `/api/context` 边缘层，Rust `/api/v1/context` 保持 fail-closed 503；`PgMemoryRepository` 实库接线待收口） |
| N9.3 | `/prototype`、`/nema`、`/sandbox`（`sandboxd`/Multipass/Docker）宿主机闭环 | `6.5.2`、`7.12`、`7.14.2` | P1 | `lane/n9-host-apps` | 接通原型授权生成、Nema 协同 presence 与宿主机真实探测/受控启停；禁止前端拼接任意 shell | 2.0 | PARTIAL（已落地 `HostOperation` 白名单与 `/api/host-broker` 鉴权门禁；`/prototype`/`/nema`/`/sandbox` 真实宿主机运行时接线待收口） |
| **N10** | **Host Broker Pairing 与真实模型/CLI 流式执行闭环** | `7.8.1`–`7.8.9` | **P1** | 可拆 2 条独立 Lane 并行 | 打通聊天栏真实大模型流式对话与本地/配对 Runtime 执行 | 5.0 | PARTIAL（`host_broker.rs` 与多 Provider SSE 代理已落地；WSB 实机探针与原生 CLI 子进程待收口） |
| N10.1 | Star Host Broker 显式配对、`RuntimeOperationGrantV1` 与 Windows Sandbox 探针 | `7.8.1`、`7.8.8`、`7.8.9` | P1 | `lane/n10-host-broker` | 显式配对、generation/nonce 防重放与每次 owner currentness 复验；WSB 本机能力实测与安全默认值 | 2.5 | PARTIAL（已落地 `host_broker.rs` + `/api/host-broker` 防重放与撤权失效；WSB 本机能力实测待收口） |
| N10.2 | 多 Provider 真实流式对话代理与原生 CLI Session 接入 | `7.8.2`、`7.8.7` | P1 | `lane/n10-live-chat` | 聊天栏通过服务端加密代理直连 Google Gemini / 豆包 Ark / WorkBuddy / Codex / Claude 流式推理（SSE），串联 `ProjectManagementLoopBoundary`、Todo 检查点与工具裁剪 | 2.5 | PARTIAL（已落地 `/api/agent/chat` 5 Provider + SSE 流式代理与 fail-closed 鉴权；原生 CLI 子进程与 `SideChatPanel` 聊天流接线待收口） |
| **N11** | **供应链安全、目标库 RLS 与生产发布总门收口** | `9.13`、`10.2.2`、`11` | **P0** | 顺序执行（依赖目标环境） | 清零 RustSec 漏洞、完成非 superuser RLS 实证与真实 Tag 制品发布 | 4.0 | PARTIAL（N11.1 已完成；N11.2/N11.3 目标环境与发布门禁待收口） |
| N11.1 | 升级 `Cargo.lock` 3 项 RustSec advisory（`cookie`、`curve25519-dalek`、`url`） | `10.2.2`、`10.4.3` | P0 | `lane/n11-rustsec` | `cargo audit` 与 `cargo deny check advisories` 全绿；全 workspace `--lib` 测试无回归 | 0.5 | 已完成 |
| N11.2 | Vercel Production 补齐 `JWT_PUBLIC_KEY_PEM` + 目标 PostgreSQL/Neon 非 superuser RLS 实测 | `3.2.3`、`9.13.1`–`9.13.5` | P0 | 目标环境验证 | 111+ 迁移实跑、`FORCE RLS` 跨 actor/tenant 拒绝证据、全路由 dispatch 与 `AC-GTA-01..18` 实测通过 | 2.0 | 受外部目标环境约束（需配置 Vercel JWT_PUBLIC_KEY_PEM 与 Neon 非 superuser 实库迁移） |
| N11.3 | Playwright 多视口 E2E 回归 + `release.yml` 真实 Tag 与 SBOM 验签 | `8.5.5`、`9.3`、`10.4` | P1 | CI/发布环境 | 覆盖登录、Canvas/Workflow 共享视口、ApprovalCard 审批、多租户隔离 E2E；产出签名制品与 SBOM | 1.5 | PARTIAL（已落地 `/login` 双视口与 8 个 API 401 Playwright 规范；Canvas/Workflow/ApprovalCard 交互 E2E 与真实 Tag/SBOM 签发待收口） |

- **推荐并行推进节奏（下一波立即可开 3 条 Worktree 并行）：**
  1. **Wave 1（立即启动 · 无外部环境依赖，约 3.5 人日）**：`N11.1`（清零 RustSec 漏洞） + `N8.1`（审批弹窗 & Shadow Snapshot 端到端接线） + `N10.2`（聊天栏直连豆包/Gemini/WorkBuddy 真流式对话与 Harness 串联）。
  2. **Wave 2（核心数据面收口，约 5 人日）**：`N9.1`（`/inbox`/`/analytics`/`/ops` 真接口） + `N9.2`（Memory/Context Owner 生产路由） + `N8.2`（双层智能压缩与归档回查）。
  3. **Wave 3（观测评测与发布总门，约 5 人日）**：`N8.3`（Harness 观测与 Eval Suite） + `N11.2`（Neon RLS + `JWT_PUBLIC_KEY_PEM`） + `N11.3`（Playwright E2E + Tag/SBOM 发布）。

### 2026-12-20 Phase N12 WBS 规划（UAT 异常闭环、UI/UX 精修与 E2E 稳定性收口）

- **触发来源：** [UAT 实测执行报告（2026-12-20）](reports/UAT-EXECUTION-REPORT-20261220.md) 归档的 `UAT-ANO-01` ~ `UAT-ANO-07` 及代码审查遗留项。
- **并行拆解（3 条零文件冲突独立 Worktree Lane，完成后逐一 Rebase & Merge 回 `dev`）：**

| WBS 编号 | 阶段 / 任务 | 对应 Lane | 优先级 | 交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|
| **N12** | **UAT 异常闭环、UI/UX 精修与 E2E 稳定性收口** | 3 条并行 Worktree | **P0/P1/P2** | 清零 UAT 实测留存的界面遮挡、对比度、401/403/404 降级与 E2E 超时问题 | 2.0 | 已完成（`dev@779bafb8`） |
| N12.1 | P0 核心接线与运行时降级收口（`RightChatRail` 双层压缩 & 移动端首尾避让、`admin/status` 按需探测、`/agents` 云端降级与徽标换行） | `lane/n12-p0-wiring` | P0 | `RightChatRail` 接入 `compactContextTwoTier` 且移动端浮层避让底栏；非管理员不再轮询 `admin/status` 403；`/agents` 展示优雅降级且徽标不裁切 | 0.75 | 已完成（`8a7797d9`） |
| N12.2 | P1 UI 遮挡、按钮对比度与用户向文案精修（`AppMatrixDrawer` 快捷入口避让、`ProvidersSettingsPanel` 亮黄按钮深色高对比度、`/inbox` & `/analytics` 去除开发者术语） | `lane/n12-p1-ui-polish` | P1 | 悬浮「应用快捷导航」不再遮挡左上角标题；`/settings?tab=providers` 按钮对比度达标且不折行；空态文案无 `localStorage`/env 等开发术语 | 0.75 | 已完成（`9a3831f4`） |
| N12.3 | P2 Playwright E2E 外链去阻塞加固（`domcontentloaded` 替代 `load` + `/settings?tab=providers` 对比度/不折行断言） | `lane/n12-p2-e2e-stability` | P2 | `geometric-invariants-e2e.spec.ts`、`harness-security-e2e.spec.ts`、`uat-business-acceptance.spec.ts` 不再受外部 Google GSI CDN 波动超时，全量稳定通过 | 0.5 | 已完成（`779bafb8`） |

### 2026-12-20 Phase N13 WBS 规划（原生 Rust Runtime 落地与宿主机/本地闭环收口）

- **触发来源：** 对原生 Rust Runtime 与剩余未完善功能盘点（`star-agent-runtime` 未接入 `star-api-rest`、缺少线程安全协调与 Crash Checkpoint、`/api/v1/runtime` 缺严格租户门禁、`/sandbox` 与 Host Broker 前端客户端未收口）。
- **并行拆解（3 条零文件冲突独立 Worktree Lane，完成后逐一 Rebase & Merge 回 `dev`）：**

| WBS 编号 | 阶段 / 任务 | 对应 Lane | 优先级 | 交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|
| **N13** | **原生 Rust Runtime 落地与宿主机/本地闭环收口** | 3 条并行 Worktree | **P0/P1** | 打通 `star-agent-runtime` 协调与恢复能力、接入 `star-api-rest` 并收口前端 Host Broker / Sandbox | 3.0 | 已完成（`dev@715a6e8c`） |
| N13.1 | `star-agent-runtime` 线程安全协调器（`RuntimeCoordinator`）与 Crash Recovery `CheckpointStore` | `lane/n13-ecs-runtime-bridge` | P0 | `async_bridge.rs` + `checkpoint.rs` 落地，覆盖 Hybrid 模式切换、租户限流/反压、Checkpoint 保存/恢复与跨租户隔离单测全绿（0 `unsafe`） | 1.0 | 已完成（`314d4ac0`） |
| N13.2 | `star-api-rest` 正式接入 `star-agent-runtime` 并收口 `routes/runtime.rs` 租户隔离门禁 | `lane/n13-api-runtime-wiring` | P0 | `star-api-rest` 暴露 `/api/v1/runtime/ecs/status` 与 `/api/v1/runtime/ecs/agents`；`register/heartbeat/mount` 强制 `ActorContext` 租户校验 | 1.0 | 已完成（`d4569c2d`） |
| N13.3 | 前端 `hostBrokerClient.ts` 类型化客户端与 `/sandbox` 云端/配对降级体验收口 | `lane/n13-host-sandbox-closure` | P1 | 落地 `hostBrokerClient.ts` + 单测；`/sandbox` 消除裸露 404/开发术语并接入清晰配对状态；`tsc` + Vitest 全绿 | 1.0 | 已完成（`715a6e8c`） |

### 2026-12-20 Phase N14 WBS 规划（剩余全链路功能收口：Scheduler 修复、SSE 流式推理与边缘 API 接线）

- **触发来源：** 全面收口 `star-agent-runtime` 既有单测失败、`N10.2` SSE 流式客户端增量渲染、`N9.1`/`N9.2` 前端页面与真实边缘 API 客户端接线。
- **并行拆解（3 条零文件冲突独立 Worktree Lane，完成后逐一 Rebase & Merge 回 `dev`）：**

| WBS 编号 | 阶段 / 任务 | 对应 Lane | 优先级 | 交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|
| **N14** | **剩余全链路功能收口（Scheduler / SSE 流式 / 边缘 API 接线）** | 3 条并行 Worktree | **P0/P1** | 清零 Rust `star-agent-runtime` 失败用例、打通聊天 SSE 增量流式渲染并补齐 `/ops`/`/memory` 鉴权客户端 | 2.5 | 已完成（`dev@b8177d4e`） |
| N14.1 | 修复 `star-agent-runtime` `scheduler::tests` 5 项既有配置冲突，实现 crate 100% 全绿 | `lane/n14-runtime-scheduler-fix` | P0 | `cargo test -p star-agent-runtime --lib` 16/16 全部通过（0 失败） | 0.5 | 已完成（`861c8ad0`） |
| N14.2 | `liveChatClient.ts` + `SideChatPanel.tsx` 真 SSE 流式增量推理与单测 | `lane/n14-live-sse-streaming` | P0 | 新增 `streamLiveAgentChat`（解析 `text/event-stream` + JSON 回退），聊天栏实时增量更新回复内容；单测全绿 | 1.0 | 已完成（`28443491`） |
| N14.3 | `coreEdgeClients.ts` 鉴权客户端及 `/ops`、`/memory` 真实边缘 API 状态接线 | `lane/n14-core-pages-wiring` | P1 | 覆盖 `/api/inbox`、`/api/analytics`、`/api/ops`、`/api/memory`、`/api/context` 的类型化客户端与单测，并接入 `/ops` 与 `/memory` 页面 | 1.0 | 已完成（`b8177d4e`） |

### 2026-12-20 Phase N15 WBS 规划（跨端审批路由闭环、边缘持久化适配器与云端 404 清零）

- **触发来源：** 解决剩余可代码收口缺口：本地会话访问云端审批 `401`（`UAT-ANO-01`）、边缘 Serverless 路由内存易失、以及 `/agents` 纯云端模式初始 `404` 探针噪音（`UAT-ANO-02`）。
- **并行拆解（3 条零文件冲突独立 Worktree Lane，完成后逐一 Rebase & Merge 回 `dev`）：**

| WBS 编号 | 阶段 / 任务 | 对应 Lane | 优先级 | 交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|
| **N15** | **跨端审批路由闭环、边缘持久化适配器与云端 404 清零** | 3 条并行 Worktree | **P0/P1** | 打通本地 Rust 审批代理、边缘路由可插拔持久层，并清零 `/agents` 云端 `404` 探针 | 2.5 | 已完成（`dev@774b7040`） |
| N15.1 | Rust `star-api-rest` 补齐 `/api/v1/runtime/approvals` + `RightChatRail` 本地/云端自动路由 | `lane/n15-local-approvals-proxy` | P0 | 本地后端接入 `ApprovalCheckpointStore` 与租户校验；`RightChatRail` 按 `BackendTarget` 自动切流，消除本地模式 `401` | 1.0 | 已完成（`b691d632`） |
| N15.2 | `edgeStateStore.ts` 持久层适配器（Upstash REST / 本地 JSON / 内存）接入审批与记忆边缘 API | `lane/n15-edge-durable-store` | P0 | 支持环境变量自动切流至 Vercel KV/Upstash REST 或本地持久化文件；单测覆盖跨重启读写与 mock REST 往返 | 1.0 | 已完成（`e152c6f8`） |
| N15.3 | `/agents` 纯云端模式清零初始 `404` 探针噪音 + 清理 `domain-kms` 编译警告 | `lane/n15-agents-cloud-probe-fix` | P1 | `/agents` 在云端未挂载本地后端时不发起注定 `404` 的初始请求（支持显式刷新/本地模式探测）；`domain-kms` 0 unused import warning | 0.5 | 已完成（`774b7040`） |

### 2026-12-21 Phase N16 WBS 规划（N8–N10 终态代码收口：Harness 观测与 CI、Git Snapshot 实执行、Tokio 原生 CLI/沙箱执行器）

- **触发来源：** 对 `N8`–`N10` 剩余代码可收口项做最终闭环（观测面板 UI & CI Eval Workflow、真实 Git worktree `ShadowCheckpoint` 执行器、以及 `tokio` 受控 CLI 子进程与 Windows Sandbox/容器探针）。
- **并行拆解（3 条零文件冲突独立 Worktree Lane，完成后逐一 Rebase & Merge 回 `dev`）：**

| WBS 编号 | 阶段 / 任务 | 对应 Lane | 优先级 | 交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|
| **N16** | **N8–N10 终态代码收口（观测与 CI / Git 快照 / 原生 CLI 执行器）** | 3 条并行 Worktree | **P0/P1** | 补齐所有无外部密钥阻塞的剩余代码闭环并全绿验收 | 3.0 | 已完成（`dev@31ed3f38`） |
| N16.1 | `HarnessMetricsPanel` 观测面板挂载 `/analytics` + `.github/workflows/harness-evals.yml` CI 评测流水线 | `lane/n16-harness-observability-ui` | P0 | 展示 Cache 命中/压缩节省/工具裁剪/15 场景评测摘要；单测 + CI workflow 落地 | 1.0 | 已完成（`049a387d`） |
| N16.2 | `domain-agent::git_snapshot` 真实 Git `ShadowCheckpoint` 执行器并接入 `star-api-rest` | `lane/n16-git-snapshot-executor` | P0 | 校验安全 worktree 路径执行真实 Git 快照创建与回滚，无仓库时安全回退；单测全绿 | 1.0 | 已完成（`65cb3efa`） |
| N16.3 | `domain-local-runtime::cli_runner` `tokio` 受控原生 CLI 子进程执行器与 WSB/容器探针 | `lane/n16-native-cli-tokio-runner` | P1 | 白名单二进制（`codex`/`claude`/`gemini`/`git`/`cargo`）有界超时/取消与 Windows Sandbox/Docker/Multipass 能力探测；单测全绿 | 1.0 | 已完成（`31ed3f38`） |

### 2026-12-22 Phase N17–N18 WBS 规划（脚本加固、热更新发布分发、CLI/Host 执行与团队重设计）

- **触发来源：** 对接本地一键安装 Docker PG 脚本审定、热更新 Manifest 发布闭环、Native CLI / Host Broker 端到端链路、Fast-Tier 实时增量摘要、以及 Team 页面 UI/UX 收口。
- **并行拆解（4 条零文件冲突独立 Worktree Lane，完成后逐一 Rebase & Merge 回 `dev`）：**

| WBS 编号 | 阶段 / 任务 | 对应 Lane | 优先级 | 交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|
| **N17** | **本地安装脚本审定与桌面/服务热更新发行 Manifest 闭环** | 顺序先行 `.ps1` + 并行 Lane | **P0** | 完成 Docker PostgreSQL 安装/启动脚本安全加固与版本清单（manifest）验签分发机制 | 1.5 | 已完成（`dev@6eebc96d`） |
| N17.1 | 本地安装与启动脚本（`install-local-backend.ps1` / `start-local-backend.ps1`）安全加固、镜像同步与 Vercel 发布 | `dev` 主线先行落地 | P0 | 消除静态弱口令、转义迁移版本号、校验镜像/容器名、保留既有 `.env.local` 配置，PowerShell 语法校验通过并同步 `frontend/public/scripts/` | 0.5 | 已完成（`1f752bb3`） |
| N17.2 | 热更新版本清单（Manifest + SHA-256 校验）与 `release.yml` / `HotUpdateCoordinator` / `/api/local-backend-admin` 闭环 | `lane/n17-hotupdate-manifest` | P0 | `package_local_server.py` 与 `HotUpdateCoordinator` / `/api/local-backend-admin` 支持规范 JSON Manifest 检查与 SHA-256 门禁；Rust + Vitest + Python 单测全绿 | 1.0 | 已完成（`6eebc96d`） |
| **N18** | **CLI/Host 真执行、Fast-Tier 实时摘要与 Team 页面重设计** | 3 条并行 Worktree | **P0/P1** | 补齐核心开发工作流真执行、智能上下文压缩实时摘要与 Team 排版重构 | 3.0 | 已完成（`dev@b01b488a`） |
| N18.1 | `star-api-rest` `/api/v1/runtime/cli/exec`（`NativeCliRunner` + 宿主能力探针）+ `hostBrokerClient` & Task Card CLI 实接 | `lane/n18-cli-host-wiring` | P0 | 暴露租户隔离的原生 CLI 白名单执行与宿主探测接口；任务卡 CLI 面板与 `/sandbox` 支持一键触发与实时状态回显；Rust + Vitest 全绿 | 1.0 | 已完成（`32986dea`） |
| N18.2 | `TranscriptArchive` + `RightChatRail` 实时 Fast-Tier LLM 增量摘要与退避规则回退 | `lane/n18-fast-tier-compact` | P0 | 新增异步 Fast-Tier LLM 摘要调用链（在线走模型、离线/错误自动无损回退规则摘要且锚点零丢失）；`RightChatRail` 接入 `compactContextAsync` | 1.0 | 已完成（`43f9931a`） |
| N18.3 | `/team` 与 `TeamPanel` 响应式双栏/分层布局重设计 + 全视口 Playwright E2E | `lane/n18-team-redesign-e2e` | P1 | 优化 `/team` 身份/Provider/小队分区视觉层级与桌面/移动端响应式网格，保留全部受保护操作与既有 `testid`；新增 Playwright 视口与交互测试 | 1.0 | 已完成（`b01b488a`） |

### 2026-12-23 Phase N19–N21 WBS 规划（>=95% 全层覆盖测试体系、回归测试专用项目与 `/qa` 管理台、超级管理员 `lidian727@gmail.com` 运营后台）

- **触发来源：** 全面完善 UT/IT/ST/E2E 测试脚本并达成 **>= 95%** 真实代码覆盖率门禁，建立与生产数据严格隔离的**回归测试专用项目（含独立管理界面 `/qa`）**，并将**运营后台 `/ops`** 完善为面向超级管理员 **`lidian727@gmail.com`** 的全功能 Fail-Closed 运营治理台。
- **并行拆解（3 条零文件冲突独立 Worktree Lane，完成后逐一 Rebase & Merge 回 `dev`）：**

| WBS 编号 | 阶段 / 任务 | 对应 Lane | 优先级 | 交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|
| **N19** | **全栈测试脚本完善与 >=95% UT/IT/ST/E2E 覆盖率门禁** | `lane/n19-coverage-95-suite` (`9cfab9cf`) | **P0** | 集成 `@vitest/coverage-v8` 与统一测试编排脚本（`test:coverage:ut` / `test:coverage:it` / `test:coverage` / `test:e2e:regression` / `cargo llvm-cov` 门禁），补齐未覆盖分支/边界用例使核心域/API/安全/运营/回归模块覆盖率均 **>= 95%**，全量 Playwright E2E 通过 | 1.5 | 已完成 |
| **N20** | **回归测试专用项目（严格隔离 + `/qa` 独立管理台）** | `lane/n20-regression-project` (`4495f0f2`) | **P0** | 建立独立测试专案 `prj-regression-qa`（`ws-regression-qa` 隔离夹具边界 + `/api/regression-project/*` Fail-Closed API + `/qa` 5 页签管理台：覆盖率门禁总览/UT-IT-ST-E2E 用例台账/执行流水与报告/隔离夹具控制/回归缺陷联动），注册导航与三语 i18n，测试覆盖率 >= 95% | 1.5 | 已完成 |
| **N21** | **超级管理员 `lidian727@gmail.com` 专属运营后台 `/ops`** | `lane/n21-super-admin-ops` (`5c9c91a8`) | **P0** | 强化 `/api/ops/super-admin` 与前端 `hasSuperAdminAccess`（严格校验签发 JWT + `platform_operator` 或 OIDC 可信 `lidian727@gmail.com`，拒绝未登录与普通 `tenant_admin`/其他用户 `403`）；升级 `/ops` 去除占位“未接入”标签，实装租户配额/启停治理、超级管理员/Operator 授权防自锁保护、平台控制开关、App 灰度/回滚与回归门禁联动审计，修复 `UserMenu` 真实身份展示；测试覆盖率 >= 95% | 1.5 | 已完成 |

### 2026-12-26 Phase N22（本轮架构收口、模块整合与生产落地基线）

- **交付概览：** 在 `dev@bc59b4da` 之上完成 `STAR_UNIFIED` 契约治理内核、39 供应商加密 Vault、本地 CLI Agent 桥接与 Computer Use 策略门禁、独立 Git 专管模块、单一融合无限画布、双通道可操作收件箱、左侧导航 Branch 下级任务卡折叠树以及全站模块收口与 Mock 清理，并已部署至生产环境 `https://star-ca.vercel.app`。

| WBS 编号 | 阶段 / 任务 | 优先级 | 交付物与验证证据 | 当前状态 |
|---|---|---|---|---|
| **N22.1** | 契约编译与治理内核 + 蜂群并行治理 + VMIO 适配 | P0 | `domain-validation::contract`（18/18）、`executionContract.ts`（4/4）、`swarmGovernance.ts`（14/14）、`vmioSwarmAdapter.ts`（3/3） | 已完成 |
| **N22.2** | 双模式登录自愈、39 供应商加密 Vault 与本地 Runtime 桥接（含 Computer Use） | P0 | `backendTarget`、`customProviderVault`、`localRuntimeAgentChat`、`computerUse`（9/9）、`githubBridge`（5/5）；**遗留项**：本地 Windows `rustc` 缓存异常导致 `star-api-rest.exe` 尚未重新编译纳入最新 5 个端点（见 N26.1） | 部分完成（前端/测试已上线，本地二进制待重编） |
| **N22.3** | 单一融合无限画布、双通道收件箱、左侧 Branch 任务卡折叠树与模块收口 | P0 | 去除 10 割裂画布页签、修复 6 类节点渲染与只读/状态同步缺陷（24/24）、修复 `/inbox` 双通道与 7 分类操作（55/55）、左侧 Branch Level-5 可折叠任务卡（20/20）、收口设置/评审+QA/运维与导航去重（91/91） | 已完成（已上线 `https://star-ca.vercel.app`） |

---

### 2026-12-26 Phase N23–N27 WBS 规划（对标 Miro + Jira + Multica + Orca 全面加强路线图）

- **定位目标：** 以「低认知负荷 + 契约驱动 + 确定性验证」为核心护城河，在 **视觉画布与低代码编排（Miro + ComfyUI）**、**项目规划与交付治理（Jira）**、**多智能体蜂群自治（Multica）**、**本地运行时与开发闭环（Orca）** 及 **云/地多端真持久化底座** 五大维度补齐差距并形成代际优势。

| WBS 编号 | 阶段 / 任务 | 对标维度 | 优先级 | 核心交付物与验收标准（AC） | 预估工数(人日) | 当前状态 |
|---|---|---|---|---|---|---|
| **N23** | **单一无限画布深度强化（Miro 协作 + ComfyUI 级低代码执行）** | **Miro + ComfyUI** | **P0** | 在单一画布内达成多端口类型化编排、真实流式执行、持久化与全平台实时联动 | **6.0** | **PARTIAL（核心交付已落盘验证）** |
| N23.1 | 多端口类型化节点契约与全量节点配置编辑器（`if-else` / `switch` / `for-loop` / `merge` / `http` / `code` / `wait` / `ipa-skill` / `human_gate` + `flow_config` 读写 + 4步标准流水线模板） | ComfyUI / n8n | P0 | 已交付 `flowNodeRegistry.ts`（12 节点多端口注册表）、`CanvasView.tsx` 类型化多端口渲染、`UnifiedCanvasStudioPanels.tsx` 节点参数编辑器与模板插入（`CanvasView.test.tsx` + `UnifiedCanvasStudioPanels.test.tsx` 通过）；命名模板持久化库待接入数据库 | 2.0 | 部分完成（UI/注册表/单测已通） |
| N23.2 | 画布真实流式执行引擎与断点回放（替代静态预检） | ComfyUI / Harness | P0 | 已交付 `executeUnifiedCanvasFlow`（真实 `if-else` 求值、有界 `wait`、授权 Runtime Agent 真实调用、逐节点状态回调、失败诚实阻断、`startFromElementId` 断点续跑；`unifiedFlowRunner.test.ts` 5/5 通过） | 2.0 | 已完成（前端执行与单测通过） |
| N23.3 | Miro 级高级画布交互与持久化（`canvasElements` 落盘、框选多选、对齐辅助线、Frame 幻灯片模式、连线删改与多人实时光标） | Miro | P1 | 已交付本地模式连线删除（`deleteCanvasConnector` + 右键菜单）；Marquee 框选、对齐辅助线、Frame 演示与服务端持久化待后续迭代 | 1.0 | 部分完成（连线删除已交付） |
| N23.4 | 全平台 Digital Thread 双向增量联动 | Miro + Jira | P0 | 已升级 `syncProjectCanvas.ts`：增量原地更新、hash 稳定 ID、自动清理过期 `project->task` 冗余连线、新增 `agent->task` 连线、移除自动伪造 4 节点（改为用户显式插入模板）；`syncProjectCanvas.test.ts` 通过 | 1.0 | 已完成 |
| **N24** | **企业级项目规划、检索与代码级交付治理** | **Jira** | **P0/P1** | 补齐高效检索、批量治理、迭代度量与任务卡内嵌代码交付证据 | **5.5** | **PARTIAL（N24.1/N24.3 已交付）** |
| N24.1 | 全局 `Cmd+K` 命令面板、结构化查询语言（STAR-QL）与任务卡批量编辑 | Jira (JQL) | P0 | 已交付 `starQl.ts`（`project:/status:/assignee:/priority:/branch:` 组合查询，`starQl.test.ts` 2/2）与全局 `GlobalCommandPalette.tsx`（挂载于 `AppShell.tsx`，`Cmd+K`/`Ctrl+K` 跨项目/分支/任务/仓库/Bot/路由检索）；批量编辑与保存视图待后续迭代 | 1.5 | 部分完成（Cmd+K + STAR-QL 已上线） |
| N24.2 | Sprint 燃尽图 / 累积流图（CFD）、WIP 在制品上限与任务阻塞依赖链 | Jira Agile | P1 | `/kanban` 与 `/sprint` 共享同一筛选模型；展示真实燃尽/CFD 图表、列 WIP 预警与 `blocks / blocked_by` 环检测及关键路径高亮（`AC-BENCH-06`） | 1.5 | OPEN |
| N24.3 | 任务卡内嵌代码 Diff、提交历史、CI 验证证据包与字段级变更审计 | Jira + GitHub | P0 | 已交付 `WorkItemDeliveryEvidencePanel.tsx` 并挂载于 `/work-item/[id]`（关联仓库/分支/PR、风险分级 DoD 清单、状态快捷流转与一键派发自治 Agent） | 1.5 | 部分完成（详情面板与 DoD 已上线） |
| N24.4 | 风险分级验收门禁（DoD 模板）与 SLA 超时自动升级至 `/inbox` | Jira Governance | P1 | DoD 清单与禁止自批门禁已集成于 `WorkItemDeliveryEvidencePanel` + `issueToPrPipeline`；SLA 超时定时升级任务待服务端调度接入 | 1.0 | 部分完成 |
| **N25** | **多智能体蜂群自治工单闭环与可观测指挥台** | **Multica** | **P0** | 打通「指派给 Agent → 编码测试 → 提 PR → 交叉评审 → 人工合并」端到端自治闭环 | **6.0** | **PARTIAL（N25.1/N25.2 核心交付）** |
| N25.1 | Issue-to-PR 端到端自治流水线（Autonomous Agent Ticket Loop） | Multica | P0 | 已交付 `issueToPrPipeline.ts`（自动创建隔离 Worktree/分支、同步统一画布、调用本地 Runtime Agent、强制止步于 `review` 人工评审门禁且绝不自批 `done`，失败诚实置 `blocked`；`issueToPrPipeline.test.ts` 2/2 通过） | 2.0 | 已完成（前端编排与门禁单测通过） |
| N25.2 | 蜂群实时指挥台（Swarm Live Cockpit：并发状态、文件租约锁、流式日志、预算熔断与一键接管） | Multica | P0 | 已交付 `SwarmLiveCockpit.tsx` 并挂载于 `/agents`（展示活跃 Bot、资源租约锁、未裁决冲突告警、一键暂停/恢复与快捷定位画布） | 1.5 | 已完成（指挥台已上线） |
| N25.3 | 跨 Agent 协作路由（A2A Handoff：规划/编码/审查/验证分角色协同） | Multica | P1 | Orchestrator 按任务复杂度拆分并路由给不同本地 CLI（如 Claude 编码 + Codex 审查），严禁同一 Agent 自审自批（`AC-BENCH-11`） | 1.5 | OPEN |
| N25.4 | 经验证知识库（Verified KCS Memory）生命周期与按需注入 | Multica / KCS | P1 | 仅将经人工/测试验证的 ADR、排错模式与约束写入版本化知识库，按任务域自动去重注入并隔离过期/跨租户知识（`AC-BENCH-12`） | 1.0 | OPEN |
| **N26** | **本地宿主机运行时、交互式 PTY 与可视化 Git / Computer Use 闭环** | **Orca** | **P0** | 消除本地运行阻塞，打造稳定、流式、可视化的本地开发与桌面控制体验 | **5.5** | **PARTIAL（源码/CI/UI 均已交付，待 CI 触发制品）** |
| N26.1 | CI 自动构建签名发布 `star-api-rest.exe` 与一键热更新闭环 | Orca | P0 | 已交付 `.github/workflows/release-local-backend.yml`（`windows-latest` 构建 `star-api-rest-windows-x86_64.exe` + SHA-256 `manifest.json` 并发布 Artifact/Release）；待 push 后在 GitHub Actions 触发首轮制品构建（本机 Windows `rustc` 存在缓存崩溃外部阻塞） | 1.0 | 部分完成（Workflow 已就绪，待 CI 运行） |
| N26.2 | 本地 CLI Agent 桥接加固（宿主机代理继承、stdin 显式关闭、非交互环境与有界超时） | Orca | P0 | 已更新 `crates/star-api-rest/src/routes/runtime.rs` `chat_with_local_agent`（显式透传 `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`/`NO_PROXY`、`CI=1`/`NO_COLOR=1`、`drop(stdin)` 避免挂起）；全双工 PTY/SSE 流式传输留后续升级 | 2.0 | 部分完成（代理透传与挂起修复已入码） |
| N26.3 | 可视化本地 Git 工作区操作台（Status / Diff 预览 + 仓库/分支桥接） | Orca / Git | P1 | 已新增 `GET /api/v1/runtime/git/status` 与 `/api/v1/runtime/git/diff`（路径安全校验 + 64 KiB 上限）、`fetchLocalGitStatus`/`fetchLocalGitDiff`（`githubBridge.test.ts` 4/4）并在 `/git` 分支面板挂载「本地工作区状态与 Diff」实时视图 | 1.5 | 部分完成（只读 Status/Diff 已上线） |
| N26.4 | Computer Use 全局紧急急停（Kill Switch）与审计记录 | Orca / VMIO | P1 | 已交付 `useComputerUseStore.emergencyStop()`（立即关闭 `policy.enabled` 并写入 `vmio_kill_switch` 审计日志，`computerUse.test.ts` 7/7）与 `/local-runtime` Computer Use 选项卡红色「紧急急停」按钮；实时画面流待 VMIO 二进制流接口 | 1.0 | 部分完成（Kill Switch 与审计已上线） |
| **N27** | **多端云地持久化底座、实时事件总线与效能度量** | **Platform** | **P0/P1** | 彻底消除内存态与 4KB Cookie 限制，建立实时推送与可量化认知负荷度量 | **4.5** | **PARTIAL（RLS 迁移脚本已交付）** |
| N27.1 | Neon / PostgreSQL 全量落盘与 `FORCE RLS`（`/api/inbox`、加密凭据 Vault DDL） | Platform | P0 | 已交付幂等迁移脚本 `db/migrations/2026-12-26-inbox-and-vault.sql`（`star_inbox_items` + `star_encrypted_provider_vault`，均启用 `ENABLE/FORCE ROW LEVEL SECURITY`）；待连接目标 Neon/PostgreSQL 执行迁移并切换 API 读写层 | 2.0 | 部分完成（DDL 已就绪，待目标库应用） |
| N27.2 | 全站实时事件总线（Transactional Outbox + SSE 推送至 Inbox/Kanban/Canvas/Sidebar） | Platform | P1 | 任务状态变化、Agent 事件、PR/CI Webhook 2 秒内推送刷新前端视图，幂等消费不重复 | 1.5 | OPEN |
| N27.3 | 认知负荷与工程效能基线仪表盘（DORA + 上下文 Token 效率 + 交互步数实测） | Platform | P1 | 记录并对比优化前后 Agent 上下文 Token 降幅（目标 >=30%）、重复规则降幅（>=50%）、P50/P95/P99 延迟与任务首轮通过率 | 1.0 | OPEN |

- **推荐并行推进波次（每波 3 条零文件冲突 Worktree Lane）：**
  1. **Wave A（立即可破局 · 5.0 人日）**：`N26.1`（CI 发行最新本地 `star-api-rest.exe`） + `N26.2`（PTY 流式 Agent 桥接解决超时） + `N23.1`（统一画布多端口与节点配置面板）。
  2. **Wave B（核心竞争力闭环 · 5.5 人日）**：`N23.2`（画布真实流式执行） + `N25.1`（Issue-to-PR 自治流水线） + `N27.1`（Neon/PG 全量真持久化与跨设备加密凭据库）。
  3. **Wave C（效率与可视化跃升 · 5.5 人日）**：`N24.1`（`Cmd+K` + STAR-QL + 批量编辑） + `N24.3`（任务卡内嵌代码 Diff & 证据包） + `N26.3`（本地 Git 可视化 Diff/Commit/Graph）。
  4. **Wave D（蜂群规模化与度量收口 · 6.0 人日）**：`N25.2`（蜂群实时指挥台） + `N23.3`/`N23.4`（Miro 高级交互与全平台双向联动） + `N26.4`/`N27.2`/`N27.3`（Computer Use 画面回放、实时总线与认知负荷实测）。
