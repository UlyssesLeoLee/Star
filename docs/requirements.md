# Vibe Coding Work Management SaaS 要件定义书（统合扩展版 v7.09）

> **2026-11-24 专题要件整理**：现行产品树为 Project → Lane → Worktree → Branch；Lane 独立于远端 Branch，内部 Run 契约在迁移前保持兼容。Lane 应用与 Branch 下的任务卡、Backlog 子窗口、Worktree CLI 上下文按 [专题要件总索引](requirements/README.md) 执行。原生安全关键 Hook fail closed、Schedule run-as 逐次复验、跨 owner 容量预留、协作冲突草稿保护和授权推送等为目标契约；历史原型及测试不证明当前生产验收。本次为需求整理，未完成全部基本设计、详细设计与测试的逐项对账，也未运行产品或目标环境验收。

> **v7.09 9F4J 原生 BI 事件授权错误分类（2026-11-08）**：Native gRPC Unauthenticated / PermissionDenied 必须映射为 Unauthorized，其他状态映射为脱敏 Transport；应用适配器不得丢失此分类，授权失败必须使接收 worker fail closed 并停止，不能按瞬时传输故障重试或 ACK。该源码切片的定向测试、all-targets 编译、格式检查和独立审查已在来源 lane 完成；目标 PostgreSQL/RLS、真实 mTLS/RPC 与 commit-before-ACK 网络验收未运行，BI ingress 与执行仍保持关闭。详见 §50.8AX、基本设计 §16.79、专属详细设计和 Group WBS §23.21。

> **当前工具链基线（2026-11-05）**：Star 的最低支持 Rust 版本已提升为 **1.99.1**，与 Rust 官方 1.99.1 点版本发布保持一致。根 `Cargo.toml`、BFF、被纳入构建的独立 crate、`rust-toolchain.toml`、CI、Canvas/k3s 构建镜像及受支持的验收 runner 必须使用 1.99.1；历史阶段记录中的 1.99.0 仅作为当时证据保留，不能作为当前基线通过证明。当前版本切换本身不关闭 workspace、目标数据库、托管 CI、发布或执行门禁。

> **v7.08 Project Repository 解绑与语义重叠协作规则（2026-10-25）**：Project 可关联 0..N 个 Repository，默认项仅为界面偏好；解绑前先退役并迁移活动 Run/Worktree 引用，逐 owner 收齐幂等回执后才可移除授权关联。文本语义重叠无论 OT 是否可机械变换都形成持久冲突；OT 只可在用户显式解决时作为预览，不得自动写入 canonical revision。同步基本/详细设计、SRS/BD、协作 spec、数据与测试设计及 WBS；运行时和数据库验收仍 OPEN。

> **v7.07 WLD-7 同秒重叠编辑立即冲突（2026-10-25）**：明确语义重叠不依赖客户端时钟或固定一秒窗口；两份完整、摘要校验通过的重叠提案即使在服务端 1000 ms 内到达，也必须在第二份提案进入 owner 处理后立即通过同一 resource fence 建立冲突事实、固定双方草稿并触发持久提醒。测试设计增加 E2E-COLLAB-09。1 秒仍仅是 conflict commit 至双方提醒/首个有界差异页可读的 p99 目标；当前运行仍轮询，WLD-7 未实施/验收。

> **v7.06 WLD-7 引用唯一化（2026-10-24）**：基本设计的实时协作章节唯一编号为 §16.78（§16.56 保留给既有 Schedule D5）；同步需求、Group DD、协作 spec、owner-local 数据设计、测试设计与 WBS 的当前交叉引用。协作目标与实现状态不变：当前代码仍以轮询为主，WLD-7 实施和目标环境验收保持 OPEN。

> **v7.05 WLD-7 owner-local 数据与测试设计（2026-10-24）**：草稿头、不可变 sealed checkpoint、冲突/参与者未读/查看回执/解决事实分别由 Task 或 Canvas canonical owner 持有；owner-local schema、W/T/M、索引、RLS、retention 与预算见 `docs/data-design/WLD-7-COLLABORATION-DATA-DESIGN.md`；常态 delta coalesce 到 draft head，不逐键击追加 checkpoint；每 draft 单在途写入，待发输入合并到一个有界 delta。双 actor、双 gateway、目标 PostgreSQL 的验收计划见 `docs/test-design/TEST-DESIGN-WORKTREE-CANVAS-001.md` §4.8/§5.2/§6.2.5。此增量是逻辑模型及测试设计，未生成迁移、未部署、未验收；当前投影仍轮询。同步 Basic Design §16.56、Group DD §8.27、协作 spec v0.7、WBS v0.32。

> **v7.03 实时协作与冲突保全设计增量（2026-10-24）**：协作采用持久化 owner 事件驱动的推送，不采用定时轮询作为实时主链路。文档/任务/画布各自 owner 在一个事务内验证 base revision、保存 revision 或冲突双方草稿并写 Outbox；协作 Gateway 将受授权事件推送给相关资源的在线订阅者。重叠编辑绝不静默覆盖：双方草稿均可恢复、双方收到同一冲突 ID 的持久未读提醒，并可在权限复验后查看 base/当前/双方 patch 与显式解决。在线通知 p99 ≤ 1 秒是冲突提交到双方客户端显示提醒的送达目标，不是轮询间隔或冲突判定时间窗；冲突按 owner revision 与重叠范围判定。断线时依赖 owner 事实、持久游标回放及未读冲突视图恢复。当前浏览器 Group 投影仍会实例化 `CanvasOutboxPoller` 并周期调用 `pollOnce`；BFF WebSocket/SSE 仍是非持久化或占位路径，均须纳入 WLD-7 替换与验收，不能按目标设计描述为已实现。详见 §50.8AW、基本设计 §16.56、Group DD §8.27 与 WBS WLD-7。

> **v7.01 WLD-3 hostless occurrence 验证（2026-10-24）**：完整 `phase9f3_schedule.py` runner 使用 Rust/Cargo 1.99.0 与本地一次性 PostgreSQL，通过 47/47 steps；domain tests 31/31、两个 Schedule Rule API 授权聚焦测试各 1/1、Schedule PostgreSQL integration 6/6。验证覆盖 migration 重放、RLS、canonical identity 与 branchless/null Branch 幂等物化；修正 SQL `CHECK` 对 NULL 结果会放行的问题。Adapter Clippy 仅对本 lane 的 `schedule_postgres` target 通过，整 crate 检查仍受五项无关旧测试 lint 阻断。仅为本地隔离验收，不代表目标数据库、生产授权、worker/admission 或执行通过；Schedule execution 继续 fail closed。

> **v6.99 WLD-1 Rust 验证与连接身份闭环（2026-10-24）**：本轮以 Rust 1.99.0 通过 domain-scm 与 star-pg-adapter 的 locked all-targets check，以及两个目标包的 locked 测试；WLD1 ignored PostgreSQL test target 的 --no-run 编译通过，identity guard 的实际 endpoint address/port mismatch 负例通过。迁移显式 acquire 一个 PoolConnection，并从该同一物理连接开始事务；重新核验的 admin identity 与所有 migration DDL 使用同一事务连接，单连接 pool 只作资源上限。两个 PG drift/bootstrap 分支都聚合保留 probe/task 与 cleanup 双方错误。Cargo.lock 仅新增一条到既有 domain-scm package 的 direct edge，无 package closure 或无关改动。PostgreSQL runtime 因无一次性 DB fixture 未运行；workspace-wide、Clippy 与独立 lock/resolution gates 保持未验收。
> **v6.98 WLD-1 lockfile 与 manifest 对账（2026-10-24）**：当前 WLD1 lane 的 `Cargo.lock` diff 仅为 `star-pg-adapter` 增加到既有 `domain-scm` package 的一条 direct dependency edge；无新增 package entry，也无其他 lockfile 改动。WLD1 登记清单共 16 paths（含 Cargo.lock）。本轮未运行 Cargo lock/resolution、`--locked`、Rust 1.99、PostgreSQL 或 ignored test gates，因此不把锁文件差异记作通过验证。

> **9F4I 当前增量**：Rust 原生消息服务新增独立 `event` wire/delivery kind，并通过 15 个迁移/契约步骤（隔离 PostgreSQL runner 连续成功 3 次）、Rust 44/44 library tests 与 native-gRPC feature all-targets check。该切片只开放受独立 Profile 授权的传输类别；BI 认证 adapter、owner Inbox commit-before-ACK 网络联测、生产身份/目标 DB、恢复与性能仍未完成，BI 消费与任务执行继续 fail closed，详见 `PHASE-9F4I-NATIVE-EVENT-REPORT.md`。

> **v6.78 Task Outbox route-pin migration source status**：主导航固定为 Project → Engineering Run → Worktree → Branch；Engineering Run 可脱离远端宿主身份创建、授权、列出及打开。Run Task Cards 支持 hostless 列表、创建、生命周期与审查命令；同一 owner transaction 写入 schema v3 lifecycle Outbox。owner-local delivery Work queue 每 Run 最多 1024 个待处理事件，租约批次 1–8、租期 30–300 秒、最多 12 次退避重试；7 天期限从 Work 入队 `created_at` 起算，不因终态重置。终态回执先持久化再删除 Work；仍未终态的 Work 到期时记录 `retention_elapsed` 后删除。永久 Outbox 与不可变终态回执分离。新增的 2026-10-16 Task route-pin migration source 以 tenant/event 为不可变身份，复合绑定永久源事件，固定 sender/receiver、provider/Profile/endpoint/destination generation、schema、wire digest，并在固定函数中复验当前 worker/attempt/schema lease fence；该 source 已在 disposable PostgreSQL 18 synthetic-Outbox fixture 中双次应用，并通过选定的 schema/RLS/grant/WORM/lease/idempotency/事务回滚断言；此结果不证明目标 DB、并发或生产 owner identity。它仍未接入 Rust dispatcher。receiver Inbox writer、consumer stores/projections、目标 DB grants/RLS 与数据库验收仍开放；accepted settlement、Schedule、Agent/CLI 执行仍 fail closed。产品 UI 使用中性能力名称，真实启用的连接器可事实显示服务商名称，不使用第三方产品作对标或仿制文案。
> **v6.79 Rust Task delivery source slice status**：新增 Run-owner Rust delivery store，可按 1–8 有界 claim、从已认证 Transport Context 派生 sender/receiver，并要求 Transport Profile 独立授权 `event` kind；它从 Task 源事件构造确定性 envelope、执行当前 route pin 和 exact-wire digest 校验，并支持受 lease fence 保护的 retry。dead 仅接受由无效 source envelope 验证生成的私有 proof。源 Outbox 已有数据库 `octet_length(payload::text) <= 8192` 约束，因此 payload 在 PostgreSQL 返回 JSON 前已有硬上限；本阶段不重复添加约束迁移。此 Rust 切片没有网络发送、accepted settlement、receiver Inbox、consumer projection 或公平 Run 轮转；Cargo/Rust 工具链当前不可用，故代码尚未编译/格式化，目标 DB 与生产身份仍未验收。此前 route-pin fixture 的有限 PostgreSQL 断言不证明该 Rust store。
> **v6.80 Phase 9F4E BI Task Inbox source status**：新增独立 BI owner Inbox、不可变事件事实和身份冲突记录；Inbox 与事实在同一事务提交，exact replay 返回稳定回执，身份/内容冲突只追加受限元数据并不产生回执。envelope 限 16 KiB、payload 限 8 KiB；数据库 FORCE RLS、WORM、运行角色无直接表/CREATE 权限。隔离 PostgreSQL 18.6 runner 已双次应用 migration 并通过夹具。这个 Rust store 只接受 crate 内受信 receiver 才能构造的 principal；本 crate 尚无 transport/auth adapter，不能据此声称 sender 已在生产认证。无 BI materialized projection、Benchmark/其他 consumer fan-out、网络 dispatcher 或 accepted settlement；Rust 1.99 编译/格式、目标 DB/身份、并发/恢复与 payload 长期保留策略未验收。delivery 与任务执行继续 fail closed。
> **v6.85 Phase 9F4G BI Task receiver/query source status**：在 v6.83 的单条有界 receiver 与 metadata-only quarantine 基础上，新增 Run 授权的只读 Task-event 查询 API 与固定 BI owner 查询函数；默认 50、最大 100，采用稳定 keyset cursor，仅返回既有 allowlist 字段，coverage/freshness 明示 unknown。BI 数据库 URL 可选且使用最多 2 个连接；缺少 provider 时 API fail closed。新增查询 migration 双次应用、scope、权限、游标和输入校验通过隔离 PostgreSQL 18 runner。此 API 是源码与隔离 fixture，不是生产 BI UI/分析闭环；target DB/角色成员、生产 Auth/BI identity、Rust 1.99.0 fmt/build/test/Clippy、receiver composition、fan-out/recovery、Benchmark、RSS/latency/fairness 仍未验收，BI ingress 与执行保持 fail closed。

> **v6.87 WLD-0 Run-to-Worktree binding source status (2026-10-19)**：新增 Project/Run 授权的 Worktree 绑定、重绑和解绑 API 源码切片，使用 CAS、幂等、Worktree advisory lock、SCD2 历史、审计与同事务 Outbox；Run 可不带远端 repository/Branch 元数据，绑定仍保留本地 Worktree repository 身份。迁移尚未应用到目标数据库，应用角色 grants/RLS、认证写入、回滚、持久化幂等和并发验收未完成；`execution_admission_available` 保持 false，不能据此启用 CLI、Agent 或 Schedule 执行。
> **v6.90 WLD-0 owner-role source status (2026-10-20)**：新增专用 `NOLOGIN`、`NOBYPASSRLS`、`NOINHERIT` Engineering Directory mutation role；绑定 API 在事务内显式 `SET LOCAL ROLE`，并以最小列级 UPDATE 权限获取 `FOR SHARE` 行锁、由 restrictive RLS 拒绝修改 Project/Branch/Run revision/Worktree/Task 源事实。Disposable PostgreSQL 18.6 runner 使用非超级用户登录验证角色切换、RLS、锁权限和拒绝更新，并注入旧直接权限/数据库权限/向外成员关系后重放 migration，验证权限归一化和 schema fingerprint 稳定；另以 role-owned schema 负向夹具确认任意共享对象所有权会导致迁移失败关闭。部署时 API 登录角色 membership 仍需由实际身份配置；目标 DB、真实 API 登录/绑定写入、撤权、回滚、并发及历史 reconciliation 未验收，execution admission 仍关闭。
> **v6.91 WLD-1 Worktree archive/restore Outbox source slice (2026-10-21)**：Worktree 管理 owner 在确认逻辑归档或恢复时，把 Worktree version/state、append-only Audit、schema-v1 owner-local Outbox fact 与现有 plan `result_body` replay receipt 放进同一数据库事务；tenant/requester/idempotency-key 同键创建请求先由事务级 advisory lock 串行化，再按请求 hash 返回 exact receipt 或拒绝冲突。状态 no-op 保留 Worktree version、retention expiry 与 Hook/Outbox 状态，只确认并记录原操作回执。事件 payload 仅包含 Worktree/plan identity、transition 和连续 before/after archive/version；owner assignment 与 archive no-op 不发 archive/restore fact。真实 PostgreSQL 18.6 disposable fixture 已通过双次 migration、RLS/WORM、archive/restore、payload 与版本连续性断言。此源码增量不执行 Git checkout 删除/恢复，不代表应用角色 grants、目标 DB migration、Rust 1.99.0 或生产 Host provider 已验收；Task/Schedule execution 继续 fail closed。
> **v6.92 WLD-0 hostless Run authenticated HTTP acceptance (2026-10-23)**：Project 管理员可通过认证的 Project-scoped REST 创建不依赖宿主 Branch 的 Run；创建、同键 exact replay、Project Run 列表和 RunContext 解析，以及无 Run grant 的普通成员不可见，均在一次性 loopback PostgreSQL 18 集群中经真实 HTTP 路由验收。专用 Directory owner role 仅新增对 Run identity、初始 revision 和 creator grant 三张事实表的 INSERT；API 登录不继承这些 INSERT。完整 disposable runner 55/55 步通过，目标数据库未触碰且临时集群已停止删除。该证据不表示目标库部署、真实 API-login membership、线上撤权/并发或后续 Worktree/Task/CLI 执行已完成。
> **v6.93 WLD-1 Repository identity contract（2026-10-23，设计提案）**：SCM owner 持有稳定 Repository 主身份；Project owner 持有带版本/状态和审计的授权关联及默认选择；Engineering Run Directory 持有显式可空的 Run→Repository binding；可信 Host Infrastructure owner 持有按 HostEnvironment + RepositoryId + generation 管理的持久 root registration。候选可见不构成 Run binding；Run-scoped discovery 同时要求当前 Project membership 与 Run read grant；NULL binding 不得推断。Worktree create/import/CLI 还必须有显式 Run binding、新鲜 root registration 与已装配 lifecycle provider。此为设计补充，不代表相关 master、registry、writer 或 provider 已实现；缺项保持 fail closed。源码审计见 [`PHASE-WLD1-REPOSITORY-DIRECTORY-20261023.md`](reports/PHASE-WLD1-REPOSITORY-DIRECTORY-20261023.md)，设计决策见 [`PHASE-WLD1-REPOSITORY-IDENTITY-CONTRACT-20261023.md`](reports/PHASE-WLD1-REPOSITORY-IDENTITY-CONTRACT-20261023.md)。
> **v6.95 WLD-1 Repository master source slice（2026-10-24）**：新增 SCM 领域 `RepositoryMasterRevision` 与 PostgreSQL owner adapter/migration：`scm.repository_master` 为 tenant-owned M/SCD2，稳定 RepositoryId 与 Project/Branch 无关；`scm.repository_master_event` 为同事务 append-only T 审计。adapter 支持 owner-role RLS 下按租户读取、创建与 expected-version 修订，并以事务 advisory lock 串行化同一 identity。migration 只清理 `scm` schema 权限和当前目标 database 的 CONNECT/CREATE/TEMPORARY grants，并在 owner role 有其他 role membership 或对象所有权时 fail closed。disposable PostgreSQL acceptance test 工件已新增但标记 `#[ignore]`，本轮未执行；Cargo/MSRV、target database、应用登录角色 membership、PostgreSQL/RLS/权限/并发验收均未证明，`Cargo.lock` 按 MAGOS 冲突拒绝未修改。Project authorization link、Run binding、Host root registry、provider/API 与 checkout/CLI 仍未接通，执行继续 fail closed。详见 `PHASE-WLD1-REPOSITORY-MASTER-20261023.md`。

> **v6.96 WLD-1 persistence review remediation（2026-10-24）**：migration 在角色/授权变更前检查 star_scm_repository_owner 的跨 schema/database 直接 ACL、列/表/sequence/function/type/FDW/large-object/default/parameter ACL，以及向外角色继承与对象所有权；PUBLIC ACL 不作为该角色的直接授权。current partial unique index 保障最多一个，新增 DEFERRABLE INITIALLY DEFERRED 约束 trigger 在提交时要求至少一个 current revision，使单独关闭旧版回滚、关闭+连续 successor 同事务可提交。PG acceptance test 仅在两项显式 opt-in、精确 star_scm_test_ database 名、非同一实际登录角色、current_user/session_user 一致、相同 loopback endpoint 与预置 disposable fixture token 均通过后才执行 migration。Rust 1.99 目标包 cargo check --all-targets --locked -p domain-scm -p star-pg-adapter -j 4 与身份负例单测 1/1 已通过；PostgreSQL runtime 和 full workspace gates 仍未验收；目标 VM/cluster 是否可销毁由 fixture 操作者负责，代码只核对本地端点与 marker，不证明宿主/集群销毁能力；Cargo.lock 仍按 MAGOS 限制未改。详见 WLD1 remediation phase report。
> **v6.96 WLD-1 persistence review remediation（2026-10-24）**：migration 在角色/授权变更前检查 star_scm_repository_owner 的集群级数据库 ACL、其他 database 的 direct ACL dependency、当前 database 的 schema/object/column/function/type/language/tablespace/FDW/server/large-object/default ACL 与可用 parameter ACL，以及向外角色继承与对象所有权；当前 database 中的直接 ACL 使用实际 grantee OID，PUBLIC 不会误判。非当前 database 的对象 ACL 无法按 schema 分类，因此对该 owner role 一律拒绝，保持 fail closed。current partial unique index 保障最多一个，新增 DEFERRABLE INITIALLY DEFERRED 约束 trigger 在提交时要求至少一个 current revision，使单独关闭旧版回滚、关闭+连续 successor 同事务可提交。PG acceptance test 仅在两项显式 opt-in、精确 star_scm_test_ database 名、不同实际登录角色、current_user/session_user 一致、相同 loopback endpoint 与预置 disposable fixture token 均通过后才执行 migration；migration admin 必须是 superuser，并在每次 migration transaction 执行 DDL 前通过同一事务连接重新读取实际 admin identity，与预检的 admin/runtime identity、数据库名、loopback endpoint 及 fixture token 完整比对；pool 单连接上限仅控制资源，不固定物理连接。Rust 1.99 目标包 cargo check --all-targets --locked -p domain-scm -p star-pg-adapter -j 4 与身份负例单测 1/1 已通过；PostgreSQL runtime 和 full workspace gates 仍未验收；目标 VM/cluster 是否可销毁由 fixture 操作者负责，代码只核对本地端点与 marker，不证明宿主/集群销毁能力；Cargo.lock 仍按 MAGOS 限制未改。详见 WLD1 remediation phase report。
## 0. 文档说明与前提

本文档基于《Vibe Coding Work Management SaaS 要件定义提示词 — 整合增强版》生成，定位为：

```text
Kubernetes-native 工作管理 SaaS 要件定义（原文档）
        ↓ 扩展
Vibe Coding Work Management SaaS 要件定义书（本文档）
```

**重要前提说明**：本仓库（D:\Star）中未检索到被引用的原始《Kubernetes-native 工作管理 SaaS 要件定义》文档。因此本文档不是对原文档的"增量 diff"，而是一份**自包含（self-contained）的完整要件定义书**，按以下方式处理原文档依赖：

- 提示词中明确列出的架构原则（K8s-native / K3s、Rust Modular Monolith、PostgreSQL System of Record、Transactional Outbox、NATS JetStream、Worker、Service Promotion Model、低 K8s Tax）作为当前部署基线继承。用户后续明确要求为 Star 自有 Rust durable transport 做分阶段替换准备；NATS 继续作为兼容 provider，只有 D18–D21 的身份、Profile、owner delivery、BI/Benchmark、恢复、性能与回滚门全部通过后才可逐路切换，详见本文件 D18/D19 条目和基本设计 §1.6。
- 提示词中未展开、但原文档理应存在的基础章节（Tenant/Workspace/Project、Workflow、Board/Backlog/Sprint、Permission、Data Model 等，对应 §26、§54、§55、§58-61、§90-94），本文档在第 1-17 章中**重新完整编写**，以保证 §101 要求的"从 Business Goal 到 Traceability 全面审查"可以成立。
- 若用户持有原文档，后续应以原文档为准对第 1-17 章做一致性校对；本文档在这些章节中不臆造与提示词矛盾的内容。

文档结构遵循提示词 §95 的章节升级方案：第 18-28 章为 Vibe Coding 核心扩展章节，第 29 章起为顺延章节（Observability、MVP、PoC、ADR、Risk、Traceability 等）。

**度量类数值**：全文遵守 §36、§80 的规定，凡缺乏真实测量数据的目标值，一律标注 `TBD-MEASURE`，不臆造具体百分比或数字。

---

## 1. 概要与目的

本文档定义 **Star** 平台的产品需求与架构义务（Architecture Obligation）。Star 的最终产品定义（详见第 100 章原则，§100）：

> 一个能够与 GitHub / GitLab 互通、拥有 外部任务系统 核心工作管理能力，并以 Worktree 为 AI Coding 执行单元，将 Requirement、Agent Session、Context、Code Change、Structured Feedback、Validation 与 PR/MR 串联起来的 **Vibe Coding Development Control Plane**。

核心问题：

> 让一个人能够准确、高效、低认知负担地监督多个 Coding Agent，在多个独立 Worktree 中并行开发软件。

本文档的下游产出为《基本设计书》，因此本文档只定义 **要件（Requirement）与架构义务（Architecture Obligation）**，不输出数据库 DDL、API 具体实现或生产代码（§105）。

> **v2.2 补充（2026-09-28）**：导航明确采用“先选 Project → 查看/管理该项目 Worktree → 展开 Worktree → 进入同级 Group Apps”。Worktree 管理是项目开发的核心工作面；展开的 Worktree 下包含 任务管理、外部任务系统 类工作管理、Task Card、Infinite Canvas、Workflow/LangGraph 和插件入口。完整要件见第 50 章。
>
> **v2.3 补充（2026-09-29）**：Project Worktree Index 是可直接访问的产品入口；Project 页的 Worktrees 视图须能进入该管理面，Worktree 导航不能被通用任务列表路由替代。展开后的 Worktree Group 路由须保留 `worktree_id` 上下文。完整要件见第 50 章。
>
> **v2.4 补充（2026-09-29）**：Index 深链以 `/worktree?project_id={project_id}` 保留所选项目；项目 Worktrees 入口必须传递 `project_id`，无项目参数时要求先选 Project。Group 深链继续以 `worktree_id` 解析并校验 Project 归属。完整要件见第 50 章。
>
> **v3.6 补充（2026-09-29）**：任务管理 与 外部任务系统 / Task Card 在线视图可通过同一版本化生命周期命令更新 canonical WorkItem；界面按六态迁移和 review gate 提供合法操作，冲突后刷新授权投影。完整要件见第 50 章。
>
> **v4.1 补充（2026-09-29）**：Worktree Index 明确作为多 Agent Worktree 的核心管理面：授权服务端投影支持稳定游标读取；归档/恢复必须经过短时 plan 与用户二次确认；provider 或 API 不可用时不得用 seed 冒充生产结果。完整要件见第 50 章。
>
> **v4.2 补充（2026-09-29）**：Worktree Index 必须提供基于当前 Project membership 的受权成员目录，并支持通过版本化 plan-confirm 转派负责人；界面须明确新旧 owner、计划有效期和确认结果，成员目录失败时关闭转派入口。完整要件见第 50 章。
>
> **v4.3 补充（2026-09-29）**：Canvas Outbox 浏览器投影消费者须在授权投影刷新成功后持久化 Worktree/Canvas 复合游标，刷新失败时重放当前页；持久游标仅是可丢弃的刷新提示，不是授权凭据或 NATS consumer offset。完整要件见第 50 章。
>
> **v4.4 补充（2026-09-29）**：Task Card lifecycle review gate 提供版本化请求评审、通过与驳回命令；提交者必须是当前执行 claimant，评审者不得是该 claimant，拒绝须记录理由；只有评审通过才可由 `in_progress` 进入 `completed`。完整要件见第 50 章。
> **v4.5 补充（2026-09-29）**：Task CLI grant 使用 Ed25519 issuer 私钥签名和带 key id 的公钥轮换验证（旧公钥须至少保留至该 key 签发的 grant 全部过期，grant 最长五分钟）；Local Runtime 验签后仍须重验当前 ACL 与 Runtime health，再校验执行上下文并原子消费 nonce。此契约已实现独立签名/验证 helper，尚未接入 Session API 或启动链。完整要件见第 50.4 章。
>
> **v4.6 补充（2026-09-29）**：增加认证的 Task CLI Session start API 契约，要求在当前 Project membership、Worktree/Task Card 关联、claimant、lifecycle version、Runtime binding 与 scope 校验后才委托受信任 provisioner；请求须幂等且关联 correlation ID。Session 未实际启动或 provisioner 未装配时不得返回成功，attachment ticket 仅通过 no-store 响应交付且最长 60 秒。完整要件见第 50.4 章。
>
> **v4.7 补充（2026-09-29）**：Local Runtime 的 Task CLI 必须采用交互式 PTY 承载 stdin/stdout、resize 与退出状态，并从清空的进程环境中只注入已批准配置；PTY 只提供终端能力，不构成 OS sandbox。当前已增加底层 PTY adapter，但它尚未接入真实 Session provisioner、terminal-stack 或 OS 隔离执行器。完整要件见第 50.4 章。
>
> **v4.8 补充（2026-09-29）**：Task CLI 的 PTY 输出在进入终端 sink 前须由有界 FIFO 队列承载并施加背压，避免 attachment 尚未建立时静默丢弃输出；PTY manager 关闭时须终止其拥有的子进程。当前 adapter 仍为 Local Runtime 内部切片，未接真实 provisioner、sink、审计和 OS sandbox。完整要件见第 50.4 章。
>
> **v4.9 补充（2026-09-29）**：Task Card UI 增加认证 Session start、一次性 ticket 的页面内存持有与 ticket-first WebSocket attachment；xterm 只在 Hello 授权后接收输入并显示按 pane 输出。浏览器不复用已消费 ticket，也不自动重连，直到服务端提供签发新 ticket 的 reattach API。当前这只是可调用 UI/API 与传输显示切片，真实 Local Runtime provisioner、PTY sink、sandbox、审计和宿主 provider 尚未装配。完整要件见第 50.4 章。
>
> **v5.0 补充（2026-09-29）**：固定底栏 Chat 的提交请求携带显式 WORKTREE/GLOBAL 范围、目标 Worktree、实体引用、幂等键与 correlation；服务端先逐目标解析当前 GroupContext，再委托 L0 workflow。GLOBAL 必须显式选择 1–20 个目标；任一目标无权访问时整个请求不派发。当前只有 fail-closed workflow injection seam；没有持久 Transcript、LangGraph runtime/checkpoint、resume 再授权或流式 UI，未配置 workflow 时返回 503。完整要件见第 50.6 章。
>
> **v5.1 补充（2026-09-29）**：GLOBAL scope 提供 Bearer 授权的 Worktree 目标目录与底栏多选；目录只返回当前 actor 仍是有效 Project 成员的非归档 Worktree 最小信息，并分页，不包含 checkout 路径。目录结果不构成授权凭证，消息提交时仍逐目标重新校验；省略 correlation 时使用 Idempotency-Key 作为稳定默认值；宿主 provider 或 workflow 未接入时不得用 seed 目标或模拟发送。完整要件见第 50.6 章。
>
> **v5.2 补充（2026-09-29）**：Task CLI 增加受授权的 session status、cancel 与 reattach API 契约。各操作须重验当前 Project writer membership 和 canonical Task/Worktree 关联；Runtime provisioner 再核验完整 session binding 与当前 ACL/Runtime health。status 不返回终端数据；cancel 必须幂等；reattach 只能返回新签发的 ≤60 秒单次 ticket。UI 尚未接入恢复流程，缺少 provider 时 API 必须 fail closed。完整要件见第 50.4 章。
> **v5.3 补充（2026-09-29）**：Task Card 在页面仍持有 Session 关联时可刷新状态、显式取消 Session，并在连接失败/断开后先查询状态再请求新的 attachment ticket；只允许 `running` / `disconnected` 状态重新连接。Ticket 只保存在页面内存且每次连接单次使用；页面刷新后的 Session 恢复仍需要受授权的 Session 列表/恢复 API。完整要件见第 50.4 章。
> **v5.4 补充（2026-09-29）**：Task Card 增加 Worktree/Task-scoped Session 列表，默认返回最近 20 条、服务端上限 50 条的脱敏状态；列表不得返回 attachment ticket 或终端输出。页面刷新后可从列表重新发现会话，恢复时仍须重新查询状态并请求新 ticket。API 逐请求重验身份、Project membership 与 canonical Task/Worktree 绑定；真实 provisioner 未装配时 fail closed。完整要件见第 50.4 章。
> **v5.5 补充（2026-09-29）**：明确 LangGraph checkpoint/thread 只保存非敏感执行状态，不保存 JWT、可复用权限快照或 capability grant；thread ID 由服务端生成并与 Chat Session、Task Card、WorkItem、Agent Session 分离。恢复、interrupt 批准、节点 replay 与每次工具调用都重新解析 GroupContext/Plugin grant；可能产生副作用的节点必须通过带稳定幂等身份的领域命令/outbox，防止从 checkpoint 重放造成重复写入。完整要件见第 50.6 章。
>
> **v5.6 补充（2026-09-29）**：Group Chat PostgreSQL adapter 在单一事务内写入服务端 thread/session、user Transcript、Run intent、actor-scoped 幂等回执、dispatch outbox 与审计事件；同一有效幂等键重放返回原 receipt，不同 fingerprint 返回冲突。新增表逐表标注 W/T 分类并强制 RLS；当前尚无 outbox consumer/L0 worker、LangGraph/checkpointer、retention cleanup job、目标数据库部署或运行时 ACL/RLS 验收，因此发送仍保持禁用。完整要件见第 50.6 章。
> **v5.13 补充（2026-09-29）**：明确 PostgreSQL schema/table SQL 权限与 RLS 是独立门禁；部署必须显式 provision 最小权限应用角色，并以实际运行登录角色验证授权与 RLS，禁止 superuser/BYPASSRLS 运行 Group API。Phase 5/6 迁移和策略已在隔离 PostgreSQL 验证库实测、可重复执行；目标库和生产应用角色授权仍未配置。完整要件见第 50.8 章。

---

## 2. 产品重新定位

系统同时承担三种职责，且三者不得混为一个 Domain（§0）：

```text
1. planning/board Work Management
2. GitHub / GitLab Development Integration
3. AI Coding Worktree Control Plane
4. Worktree-first Group Experience（以 Worktree 为顶层索引，承载任务、画布、CLI、聊天与可插拔应用）
```

AI-native 的含义边界（§0）：

```text
Software Development Intent
        ↓
Requirement → WorkItem → Worktree → Agent Session → Code Change
        ↓
Feedback → Validation → Commit → PR / MR → Delivery
```

必须形成完整、可观察、可追踪、可审计的开发闭环。系统不是 "AI 外部任务系统"，也不是 "AI GitHub Clone"，而是 **Vibe Coding Worktree Orchestration Platform / AI Coding Development Control Plane**（§1）。

传统系统各自回答的问题（§1）：

| 系统 | 核心问题 |
|---|---|
| 外部任务系统 | 谁应该完成什么工作？ |
| GitHub / GitLab | 代码发生了什么变化？ |
| Coding Agent | AI 当前准备怎样修改代码？ |
| **Star（本系统）** | 见下方追踪链 |

Star 必须能回答的追踪链（§1）：

```text
WorkItem → Worktree → Agent → Agent 为什么这样修改 → 修改了哪些 Symbol → 产生了什么 Diff
   → 哪些 Requirement 已满足 → 哪些 Acceptance Criteria 未满足 → 哪些 Test 失败
   → 人类给出了什么 Feedback → AI 是否正确理解 Feedback → 下一次修改针对什么
   → 最终进入哪个 Commit / PR / MR
```

---

## 3. Persona

| Persona | 角色 | 核心诉求 |
|---|---|---|
| Product Owner / PM | 需求方 | 将 Business Goal 拆解为 WorkItem，跟踪交付进度 |
| Tech Lead / Architect | 架构守门人 | 定义 Architecture Constraint / Decision，审查 AI 修改是否越界 |
| Developer（人类） | 直接监督者 | 同时监督多个 Worktree/Agent，处理 Feedback Inbox 与 Intervention Queue |
| Coding Agent（Codex / Claude Code / Gemini CLI 等） | 执行者 | 在授权 Worktree 内，依据 Context Packet 完成代码修改 |
| Reviewer | 质量守门人 | 审查 PR/MR、Validation Evidence、Acceptance Coverage |
| Security / Compliance Officer | 安全合规 | 审计 AI Audit、Tenant Isolation、Local Runtime 安全边界 |
| Tenant Admin | 租户管理者 | 配置 Permission、Notification、Agent Policy、Provider Data Boundary |

非开发场景 Persona（保证 §85 的通用性）：

| Persona | 场景 |
|---|---|
| 设计 / 运营 / 文档协作者 | 使用 Board / Backlog / Sprint 管理非代码类 WorkItem，0 Repository / 0 Worktree |

---

## 4. 核心问题与产品目标

产品必须优先回答的问题清单（信息架构优先级，对应 §48、§82）：

```text
今天有哪些 WorkItem 正在开发？
哪些 Agent 正在运行？
哪些 Worktree 正在等待我的反馈？
哪些 Worktree Blocked？
哪些测试失败？
哪些 Worktree 互相冲突？
哪些反馈还没解决？
哪些代码已经 Ready for Review？
哪些 PR/MR 已经准备好？
哪个 Agent 最近偏离了需求？
```

UI 信息架构优先级（§82）：

```text
What needs my attention?
    > What is running?
    > What changed?
    > Why did it change?
    > What failed?
    > What should happen next?
    > Chat with AI
```

**AI Chat 不是系统架构中心，Worktree Control Center 才是**（§99）。

---

## 5. 用语定义（Glossary）

| 术语 | 定义 |
|---|---|
| WorkItem | planning/board 工作单元，包括 Epic/Story/Task/Bug/Subtask/AI Task |
| Requirement | 业务需求，可关联多个 WorkItem 与 AcceptanceCriteria |
| Worktree | Vibe Coding 并行执行的隔离边界，一级领域对象（第 22 章） |
| AgentSession | 一次 Coding Agent 在某 Worktree 上的执行会话（第 24 章） |
| ChangeSet | 一次 Agent 修改产生的文件/符号级变更集合（第 21 章） |
| Feedback | 结构化的人类修正指令，非普通 Comment（第 25 章） |
| ContextPacket | Context Compiler 为 Agent 生成的最小必要上下文（第 26 章） |
| ValidationResult / Evidence | 证明 AI 修改是否真正满足 Acceptance Criteria 的证据（第 27 章） |
| DevelopmentExecution | WorkItem 在真实代码环境中一次或多次执行过程的聚合（第 20-21 章） |
| Local Runtime | 运行于开发者机器/企业 Runner 上的安全代理进程（第 23 章） |
| SoR | System of Record，业务事实的唯一来源（PostgreSQL，第 14 章） |
| Observed State | 高频、非业务事实性质的本地运行时状态（第 14、22 章） |

---

## 6. Domain Boundary 总览

系统逻辑领域（Logical Domain / Module，非 Deployment，§54）：

```text
Identity
Tenant
Workspace
Project
Work Management
Workflow
Planning
Collaboration
Permission
Automation
Integration
SCM
Development Context
Development Execution
Worktree
Agent
Feedback
Context
Validation
Audit
Search
Notification
```

Domain 边界约束：

- Domain 层不得出现厂商特有对象（`GitHubPullRequestObject` 等，§24）。
- WorkItem ≠ Git Branch ≠ Worktree ≠ AgentSession（§85）。
- 一个 WorkItem 可以关联 0/1/N 个 Repository，可以关联 0/1/N 个 Worktree（§85）。这保证系统仍可服务非开发类项目管理场景。

---

## 7. Tenant / Workspace / Project 要求

沿用 planning/board 基础模型（§26）：

```text
Tenant
  ↓
Workspace
  ↓
Project
```

要求：

- REQ-TWP-001：系统必须支持多租户隔离，Tenant 为最高安全边界（详见第 16 章）。
- REQ-TWP-002：Workspace 用于组织多个 Project，Project 支持多种模板（软件开发、看板、Scrum 等）。
- REQ-TWP-003：Project 必须可独立配置 Workflow、Permission Scheme、Notification Scheme、Agent Policy（第 24 章）。

---

## 8. WorkItem / Workflow 要求

### 8.1 WorkItem 类型

```text
Epic
Story
Task
Bug
Subtask
AI Task（新增，第 27 节，§27）
```

**AI Task** 不是"由 AI 创建的 Task"，而是"预计主要由 Coding Agent 执行、但受人类需求和 Acceptance Criteria 控制的开发工作单元"（§27），可包含：

```text
Objective
Repository Scope
Allowed Files
Forbidden Files
Acceptance Criteria
Agent Policy
Validation Policy
Context Policy
```

- REQ-WI-001：WorkItem 支持自由文本分类属性 `Labels: Vec<String>` 与 `Components: Vec<String>`，两者均为可选、长度不限、按字符串精确匹配（不做标签层级、不做组件依赖推导）。Labels 用于跨 WorkItem 的横切分类（如 `bug`、`perf`、`regression`），Components 可选地对应 Repository / 模块 / 子系统（由 Project 决定语义约定）。Components 在 AI Task 场景下可作为 §8.1 AI Task "Repository Scope / Allowed Files" 的粗粒度前置（Repository Scope 的初步范围划定），但是否实际生效仍以 AgentPolicy / Worktree 授权边界为准（§24.3、§28）。**已实现**：`crates/domain-work-item/src/entity.rs:100, 103` 与 `src/lib.rs:116-117, 329` 定义 `labels: Vec<String>` 与 `components: Vec<String>` 字段；`src/service.rs:146-147` 在创建 WorkItem 时初始化为空 Vec。**已实现追溯，2026-08-26 补登记。**

### 8.2 Workflow

- REQ-WF-001：默认最简三态工作流（待办 / 进行中 / 完成），支持自定义状态扩展（前次对话结论：默认给出简化方案，不强制可视化工作流配置器，属于 MVP 精简范围，见第 30 章）。
- REQ-WF-002：Worktree Status 不等于 WorkItem Status（§4）。同一 WorkItem 下，Worktree A 可为 Agent Running，Worktree B 可为 Blocked，Worktree C 可为 Reviewing，系统必须允许该并存状态。
- REQ-WF-003：WorkItem 状态转换（transition）可配置 Guard，转换只有在 Guard 满足时才允许执行。Guard 类型至少包括：角色要求（RequireRole）、人工批准（RequireApproval）、Validation 通过（RequireValidation）。典型场景包括但不限于：（a）"Agent 未通过 Validation 不能自动流转到 Done"，对应 §27 AI Task 的 Validation Policy；（b）"需要人工 Approval 才能合并到 Done / Merged"，对应 §28 Agent Policy 的 Require Approval 授权级别。Guard 校验由 Application/Authorization 层强制执行（不得仅通过 Prompt 约束，§28，与 REQ-PERM-002 一致）。Guard 失败时返回可定位错误（哪个 Guard 不满足），便于 UI/CLI 给出可执行的下一步建议。**已实现**：`crates/domain-workflow/src/lib.rs:134-148` 定义 `enum Guard { RequireRole(String), RequireValidation(String), RequireApproval }`，第 618/626/634 行在状态转换执行时实际做校验；第 1384 行有使用示例。**已实现追溯，2026-08-26 补登记。**

### 8.3 Design Artifact（无对应原提示词章节编号 — 本节为线程 C 新增设计, P0：DSG-001/002 — brainstorming 线程 C，覆盖瀑布式 SIer 项目中"设计先行"的诉求）

前两个线程（A：核心开发闭环，B：Review）都假设代码已经在写。瀑布式项目在写代码之前有一个独立的、需要正式批准才能往下走的阶段——设计书。系统不得强迫所有 Project 都走瀑布流程，但必须支持"设计书是先于 ChangeSet 存在、且需要独立 Approval Gate 才能放行"的 Project。不新建平行的"设计管理系统"，而是把设计书表达为一种可挂接到既有 WorkItem 状态机（§8.2 REQ-WF-003）与既有 ReviewRecord（§27.4）机制上的工作产出物：

```text
DesignArtifact
├── ArtifactId / ProjectId / WorkItemId（关联 Epic/Story，非强制关联单个 Task）
├── Kind: BasicDesign | ExternalDesign | InternalDesign | APIDesign | DataDesign
       | SecurityDesign | RuntimeDesign | IntegrationDesign | AIAgentDesign
       | TestDesign | OperationDesign
      （枚举值取自本文档末尾"下一阶段清单"已列出的瀑布阶段名称，不新造分类体系）
├── Version（设计书可迭代，历史版本须可追溯，不得覆盖式修改已批准版本）
├── Status: DRAFT → IN_REVIEW → APPROVED / REJECTED / SUPERSEDED
├── Content: 不规定具体格式/模板（文档或结构化字段留给《基本设计书》阶段决定，本层只定义生命周期与关联关系）
└── ApprovalReviewId: ReviewRecord（§27.4，Target 从"仅 ChangeSet"泛化为"ChangeSet | DesignArtifact"，Kind 通常为 CrossReview）
```

**与既有对象的关系（不新增平行体系）**：
- DesignArtifact 的批准流程复用 §27.4 ReviewRecord，不新建"设计评审"专属状态机；ReviewRecord 的 `ChangeSetId` 字段泛化为可选，改为对 DesignArtifact 或 ChangeSet 二选一关联（同一时刻只挂一种 Target，Review 的 Kind/Decision/Findings 语义不变）。
- WorkItem 状态转换（§8.2 REQ-WF-003）可增加 Guard 前置条件"关联的 DesignArtifact 必须为 APPROVED"，用既有 `RequireApproval` Guard 类型表达，不新增 Guard 类型。典型场景："Epic 下的 Story 不得进入 In Progress，除非其 Basic/External/Internal Design 均已 APPROVED"——由 Project 自行配置是否启用该 Guard（非强制瀑布，敏捷 Project 可完全不用）。
- DesignArtifact 不属于 DevelopmentExecution（§20），它先于 ChangeSet/Worktree 存在；DesignArtifact APPROVED 之后才允许对应 Worktree 创建（如 Project 选择启用该约束），二者关系属于 Guard 前置，不是新的执行层对象。
- REQ-DSG-001：系统必须支持为 WorkItem（通常为 Epic/Story 级）关联 0..N 个 DesignArtifact，并跟踪每个 DesignArtifact 的独立 Status 与 Version 历史。
- REQ-DSG-002：系统必须支持将"关联 DesignArtifact 全部 APPROVED"设置为既有 WorkItem 状态转换 Guard（§8.2 REQ-WF-003）的前置条件，Guard 失败时明确指出哪些 DesignArtifact 未批准。

---

## 9. Planning 要求（敏捷规划）

沿用最小敏捷闭环（前次对话结论 + §26）：

```text
Backlog → Sprint 规划 → 看板执行（含甘特图排期视图）→ 燃尽图反馈 → 下一轮 Sprint
```

- REQ-PLAN-001：Backlog 统一待办池，支持排序与故事点估算。
- REQ-PLAN-002：Sprint 支持计划/开始/结束时间盒管理。
- REQ-PLAN-003：Board 同时支持 Kanban（持续流）与 Scrum 板视图，二者共享同一份 WorkItem 数据模型，不做成两套系统。
- REQ-PLAN-004：甘特图（Gantt）基于 WorkItem 的开始/截止日期与依赖关系生成，与 Sprint/看板共享同一份问题数据，是"看板"的排期视图变体，不是独立子系统。
- REQ-PLAN-005：燃尽图（Burndown）为 Sprint 内剩余工作量趋势展示，是敏捷闭环反馈的最小必需图表；速度图 / 累积流图 / 控制图为进阶分析，列入 V1（第 30 章）。
- REQ-PLAN-006（Agent-aware Planning，§35）：Backlog/Sprint 应研究提供 Agent Suitability、Parallelizable、Context Cost、Conflict Risk、Dependency Risk、Human Review Cost、Validation Cost 等规划辅助信息，属于 Planning Assistance，不构成 AI 强制调度。
- REQ-PLAN-007：Milestone（里程碑）用于对一组 WorkItem 打分组标签并设定共同 `due_date`，Roadmap 是基于 Milestone 的只读 Projection 视图（按时间线聚合 Milestone 及其下属 WorkItem 的进度）。Milestone 字段至少包括：`id / tenant_id / project_id / name / description / due_date / status / work_item_ids / created_at`，不携带发布/上线语义。**与 外部任务系统 Fix Version 的差异点**：当前 Milestone 不含 `release_date` / `released` 标记，不追踪"哪个 PR / Worktree 落地到了哪次发布"；如后续需做"agent 产出的 PR 属于哪次发布"这类追溯，需另开需求（如 REQ-PLAN-008），不在本条登记范围内。**已实现**：`crates/domain-planning/src/lib.rs:335-346` 定义 `struct Milestone`；`docs/api-design.md:429` 与 §3 端点暴露 `GET /v1/projects/{id}/roadmap`（R 投影），`/v1/projects/{id}/milestones` 系列端点由 `domain-planning` 提供 CRUD。**已实现追溯，2026-08-26 补登记。**

---

## 10. Collaboration 要求

- REQ-COLLAB-001：评论 + @提及 + 附件为问题详情页标配。
- REQ-COLLAB-002：问题关联（Relation）至少支持阻塞 / 被阻塞 / 关联，是甘特图依赖排期与 Worktree 冲突分析的数据基础。
- REQ-COLLAB-003：实时状态同步为多人协作基础体验（第 15 章 Realtime）。
- REQ-COLLAB-004：Agent Chat 必须关联 WorkItem / Worktree / AgentSession / Feedback / Context，不得形成孤立 Chat Thread（§83）。用户在 Chat 中表达的重要规则，系统应支持将其提升为 Structured Feedback 甚至 Decision / Constraint（§83、第 25-26 章）。

---

## 11. Permission & Automation 要求

- REQ-PERM-001：项目级、角色级细粒度权限控制（Permission Scheme）。
- REQ-PERM-002：Agent 相关操作（第 24、28 章 Agent Policy）必须由 Application / Authorization 层强制执行，不得仅通过 Prompt 约束（§28）。
- REQ-AUTO-001：自动化规则采用触发器-条件-动作模式，MVP 提供默认方案，不强制可视化配置器（第 30 章范围裁剪）。
- REQ-AUTO-002（V1 候选，参考竞品 任务管理「Autopilot」分析，2026-08-26 补充）：Trigger 除事件订阅（`event_type + filter`）外，须支持 Schedule/Cron 类型，用于定时 Standup / Audit / Report 等主动巡检场景，不得与事件触发混用同一执行路径（避免循环触发歧义，沿用 REQ-AUTO-001 的 Rule 聚合根，仅扩展 `Trigger` 枚举）。
- REQ-AUTO-003（V1 候选）：系统需支持对多个 WorkItem 的批量操作，至少包括**批量状态转换**（Bulk Transition）、**批量分配**（Bulk Assign）、**批量取消**（Bulk Cancel）。批量操作的输入为 WorkItem ID 列表（或 Filter 表达式结果集）+ 目标动作；输出为逐条结果（成功/失败/原因），整体操作是**部分成功**语义（不要求全成功才返回），调用方可基于结果列表做重试或回滚。**关键约束**：批量操作中的**每一条**仍须独立经过 REQ-WF-003 定义的 Guard 校验（角色 / Validation / Approval），**不得绕过**单条转换的授权检查（即使操作由 Automation Rule 触发）；同样，单条权限不足时该条失败但不影响其他条。典型 AI 开发管理场景：（a）一次性为某 Epic 拆出的 N 个 AI Task 批量分配 Agent Policy；（b）当某上游 Decision（§26.5）被否决时，批量取消该 Decision 下所有还在 Queued / In-Progress 状态的 Agent Task；（c）批量将一组已解决 WorkItem 标记为 Archived。**未实现**：当前 `crates/` 全代码库无 `bulk` / `batch` 关键字命中（`\bbulk\b|\bBulk\b|\bbatch\b|\bBatch\b` 零命中），属真实功能缺口，V1 候选。

---

## 12. Notification & Search 要求

- REQ-NOTIF-001：事件触发的邮件/站内通知，覆盖 WorkItem 状态变更、Feedback 请求、Validation 失败等（详见第 25、27 章事件源）。
- REQ-NOTIF-002（参考竞品 任务管理「Inbox 降噪」分析，2026-08-26 补充）：Notification/Inbox 默认策略是"仅在需要人类决策的节点触达"（如 WAITING_FEEDBACK、Validation 失败、Protected Action 待授权），而非 Agent 每一次工具调用/中间步骤都产生通知；中间过程仍需 100% 写入 AgentSession Transcript（INV-AGT-09 对应，见第 24 章）供按需查阅，二者不冲突。
- REQ-NOTIF-003：WorkItem 支持 Watcher（关注者）列表，**用户可自行加入/退出**对特定 WorkItem 的关注；Watcher 收到的通知**不受** REQ-NOTIF-002 全局降噪策略限制（即即使该 WorkItem 不满足"需要人类决策"触发条件，Watcher 仍会收到关键事件通知，如状态转换、Comment、Feedback 产生、Validation 失败、Merge / Close 等）。这是 REQ-NOTIF-002 默认行为之外的可选补充机制，**不改变** REQ-NOTIF-002 的默认行为：非 Watcher 用户仍只收到降噪后的关键通知。典型场景：人类想专门盯某个 Agent 正在处理的高风险 AI Task（即使其状态不满足降噪触发条件），或想关注某个 Project 关键路径上所有 WorkItem 的进度。实现位置在 `domain-notification`，与现有 Notification 通道（inbox / email / IM）共用投递通道；Watcher 列表变更本身应写 audit（谁在何时关注/取消关注了哪个 WorkItem）。
- REQ-SEARCH-001：Search 为 Projection，不得成为业务事实源（§90）。初期覆盖 WorkItem / Comment / Project，未来扩展 Repository / Worktree / AgentSession / Feedback / Decision / Symbol（§90）。
- REQ-SEARCH-002（精简范围）：MVP 不做 JQL 高级查询语言，以 Filter（状态/负责人/标签/Sprint）替代（前次对话结论），降低学习成本。

---

## 13. Architecture 总览

**不得推翻的既有架构原则**（提示词导言 + §56、§86）：

```text
Kubernetes-native / K3s
Rust Modular Monolith
PostgreSQL System of Record
Transactional Outbox
NATS JetStream
Worker
Service Promotion Model
低 K8s Tax
```

### 13.1 服务器端物理架构（§56，保持不变）

```text
                       Internet
                           │
                  Gateway API / Ingress
                           │
                        Gateway
                           │
              ┌────────────┴────────────┐
              │                         │
          Identity                  Work Core
                                        │
                             ┌──────────┴──────────┐
                             │                     │
                         PostgreSQL              Valkey
                             │
                    Transactional Outbox
                             │
                             ▼
                       NATS JetStream
                             │
                             ▼
                           Worker
```

可选 `realtime` 服务，仅在出现真实 Long Connection Scaling Boundary 时才拆出（§56）。

### 13.2 Development Runtime 不打破服务器架构（§57）

```text
GitHub / GitLab
       │ Integration
       ▼
┌─────────────────────────────┐
│        SaaS Control Plane   │
│ Work / Workflow / Feedback  │
│ Context / Agent Metadata    │
│ Worktree Observed State     │
└──────────────┬──────────────┘
               │ Secure Runtime Channel
┌──────────────▼──────────────┐
│        Local Runtime        │
│ Git / Worktree / Agent Process │
│ Build / Test / Symbol Analysis │
└──────────────┬──────────────┘
        ┌──────┼──────┐
        ▼      ▼      ▼
      WT-A   WT-B   WT-C
      Agent  Agent  Agent
```

### 13.3 Rust Modular Monolith 扩展（§55）

`work-core` 内部逻辑代码结构（16 crates ≠ 16 services ≠ 16 deployments）：

```text
crates/
├── domain-tenant
├── domain-workspace
├── domain-project
├── domain-work-item
├── domain-workflow
├── domain-board
├── domain-planning
├── domain-permission
├── domain-comment
├── domain-relation
│
├── domain-development
├── domain-worktree
├── domain-agent
├── domain-feedback
├── domain-context
├── domain-validation
├── domain-scm
│
├── application
├── infrastructure
└── api
```

### 13.4 Worker 扩展（§88）

```text
worker
├── notification
├── webhook
├── automation
├── projection
├── integration
├── maintenance
├── scm-sync
├── context-build
└── repository-analysis
```

第一阶段 `worker --role all`，未来按真实负载拆分独立 Scaling（如 `worker --role repository-analysis`）。

### 13.5 Serverless / KEDA 候选（§89）

适合 Scale-to-Zero 的任务：Repository Analysis、Large Context Build、PR Analysis、Static Analysis、Agent Session Post-processing、Diff Summarization、Dependency Scan。是否引入需比较 Resource Saving vs Operational Complexity，不因 Vibe Coding 提前部署（§89）。

---

## 14. Data Model 总览

- REQ-DATA-001：PostgreSQL 是 System of Record，保存 WorkItem、Requirement、AcceptanceCriteria、Worktree Registration、DevelopmentExecution、AgentSession Metadata、Feedback、Decision、ContextPacket Metadata、ValidationResult、SCM Link、Audit 等业务事实（§59）。
- REQ-DATA-002：大型 Raw Diff / Large Log / Build Artifact / Agent Transcript / Binary 需评估 PostgreSQL vs Object Storage 的合理边界，不得把无限 Agent Transcript 塞入 PostgreSQL 热表（§59）。
- REQ-DATA-003：Worktree Observed State（`dirty=true`、`agent=running`、`tests=41/44` 等）属于 Observed State，可保存在 Projection / Snapshot 中，不要求每个 filesystem event 进入核心事务历史，必须控制 Write Amplification / Event Volume / Database Growth / Observability Cardinality（§60）。

### 14.1 Event Architecture 扩展（§58）

```text
WorktreeCreated / WorktreeAssigned / WorktreeStatusObserved
WorktreeDirtyStateChanged / WorktreeConflictDetected
AgentSessionStarted / AgentSessionCompleted / AgentSessionFailed
ChangeSetObserved
FeedbackCreated / FeedbackAcknowledged / FeedbackApplied / FeedbackVerified
ValidationStarted / ValidationPassed / ValidationFailed
ContextPacketCreated
PullRequestLinked / MergeRequestLinked
```

原则：Event Bus 用于外围解耦，不得把核心业务事务拆成 Event Chain（§58）。

---

## 15. Realtime 要求

- REQ-RT-001：实时展示 Agent Status、Worktree Status、Test Result、Build Result、Feedback Request、Conflict Warning（§61）。
- REQ-RT-002：用户应能近实时看到 `Agent Running → Validation → Waiting Feedback → Running` 的状态流转。
- REQ-RT-003：高频 Token Stream 不一定需要进入 SaaS Server，须区分 Persistent Business Event 与 Ephemeral Realtime Signal（§61）。

---

## 16. Security & Tenant Isolation 要求

- REQ-SEC-001（Tenant Isolation 扩展，§91）：除原有 Tenant Isolation P0 外，必须额外覆盖 Repository Credential、Local Runtime、Worktree、AgentSession、ContextPacket、Feedback、AI Prompt、AI Response、Diff、Build Log、Test Log、PR Content、Symbol Index 的隔离边界，任何遗漏 `tenant_id` 或等效隔离边界都可能造成严重数据泄漏。
- REQ-SEC-002（企业私有代码要求，§92）：支持 Tenant / Project 级 Policy：`Cloud AI Allowed` / `Cloud AI Restricted` / `Local AI Only` / `Specific Provider Allowed` / `No Code Upload` / `Metadata Only`。Context Compiler 和 Agent Adapter 必须遵守这些 Policy。
- REQ-SEC-003（Provider Data Boundary，§93）：对每个 AI Provider 必须能表达 Provider / Model / Region / Data Sent / Retention Policy / Credential / Tenant Policy / Project Policy，AI 不得为了方便绕过企业数据边界。

详细威胁模型见第 34 章，详细 Local Runtime 安全边界见第 23 章。

---

## 17. Audit 要求（基线）

- REQ-AUDIT-001：Audit 记录覆盖创建 / 修改 / 权限变更 / 删除等基础操作。
- REQ-AUDIT-002（AI Audit 扩展，第 28 章详述）：Audit 必须能够回答"谁要求 AI 做什么、AI 使用了什么 Context、AI 修改了什么、哪个 Agent 执行、在哪个 Worktree、什么时间、哪些验证通过、哪些 Feedback 被消费、谁批准 Commit/PR/Merge"。敏感 Prompt/Code 不默认进入普通日志，需单独定义 AI Audit Metadata 与 AI Content Retention Policy（§40）。

---

## 18. Integration 要求

平台与外部系统的职责划分原则（§23）：

```text
Platform                          GitHub / GitLab
├── Development Intent            ├── Repository
├── WorkItem                      ├── Branch
├── Worktree                      ├── Commit
├── Agent Session                 ├── Pull Request / Merge Request
├── Feedback                      ├── CI
├── Context                       └── Review
└── Execution State
```

不得重新制造 GitHub / GitLab。平台必须能够：Repository Sync、Branch Sync、Commit Link、Issue Link、PR/MR Link、Review Sync、Build Status、Pipeline Status、Webhook、Merge Status（§23）。

### 18.1 Bidirectional Link 原则（§25）

必须明确区分四类关系，不得盲目双向同步：

| 关系类型 | 说明 |
|---|---|
| Link | 仅建立引用关系 |
| Mirror | 单向镜像 |
| Bidirectional Sync | 双向同步（需谨慎评估，防止 Infinite Sync Loop） |
| Platform-owned | 数据所有权归平台 |

必须定义：Source System、Ownership、Version、External ID、Sync Token、Last Synced、Conflict Strategy（§25）。例如 Platform WorkItem ↔ GitHub Issue 是否真的需要完全双向，必须逐一分析而非默认全部双向同步。

---

## 19. SCM / GitHub / GitLab 要求

### 19.1 SCM Adapter 模型（§24）

```text
SCM Port
      │
 ┌────┴────┐
GitHub   GitLab
```

未来扩展候选：Gitea、Forgejo、Bitbucket、Azure DevOps、Self-hosted Git（§24）。

- REQ-SCM-001（P0，§63）：GitHub / GitLab 必须通过统一 SCM Adapter 接入。
- REQ-SCM-002：Domain 层只允许出现 `Repository / Branch / Commit / PullRequest / Review / Pipeline`，不得出现 `GitHubPullRequestObject` / `GitLabMergeRequestEntity` 等厂商污染对象（§24）。
- REQ-SCM-003（V2 候选，解决 J-SCM-01 未决问题，参考竞品 任务管理「Any Git host / Self-hosted included」定位，2026-08-26 补充）：自建 Git（Gitea / Forgejo）企业场景优先于 Bitbucket / Azure DevOps 排期，理由是已有 ACL 层完成厂商对象隔离（REQ-SCM-002），新增 Adapter 边际成本低于新建领域模型；仍不改变 §47 "系统不承担完整 Git Server 职能"的边界。

### 19.2 Repository Ownership（§47）

必须区分：Connected Repository / Mirrored Repository / Managed Repository / Local-only Repository。初期系统不承担完整 Git Server 职能，GitHub/GitLab 继续作为远端 SCM 事实来源，避免项目范围膨胀为"自建 GitHub + GitLab + 外部任务系统 + IDE"（§47）。

---

## 20. Development Context 要求

Development Context 是 WorkItem 与真实代码环境之间的抽象层，进一步细化为 Development Execution（第 21 章）。

核心关系模型（§2）：

```text
WorkItem
   ├── Requirement
   ├── AcceptanceCriteria
   └── DevelopmentExecution
            ├── Repository
            ├── Branch
            ├── Worktree
            ├── AgentSession
            ├── ChangeSet
            ├── ValidationResult
            ├── Feedback
            ├── Commit
            └── PullRequest / MergeRequest
```

系统必须将以下对象提升为一级领域概念（§2）：`WorkItem, Worktree, AgentSession, ChangeSet, Feedback, ContextPacket, ValidationResult, PullRequest/MergeRequest`。

---

## 21. Development Execution 要求

Development Execution 表示"一个 WorkItem 在真实代码环境中的一次或多次执行过程"（§6）。

```text
DevelopmentExecution
├── WorkItem
├── Repository
├── Worktree
├── AgentSession[]
├── ChangeSet[]
├── Feedback[]
├── Validation[]
├── Commit[]
└── PullRequest / MergeRequest[]
```

- REQ-DEV-001：必须支持 `1 WorkItem → N Worktrees`。
- REQ-DEV-002：必须支持 `1 Worktree → N Agent Sessions`。
- REQ-DEV-003（默认约束）：`1 AgentSession → 1 Active Worktree`，除非未来出现明确的 Multi-Worktree Agent Use Case（§6）。

### 21.1 ChangeSet（§9）

不得只保存 Git Diff，必须建立 ChangeSet 概念：

```text
ChangeSet
├── Files
├── Symbols
├── DiffReference
├── AddedLines / DeletedLines / RenamedFiles / GeneratedFiles
├── DependencyChanges
├── SchemaChanges
├── ConfigChanges
├── TestChanges
└── RiskSignals
```

必要时可通过本地分析器获得 AST / Symbol / Call Graph / Dependency 信息，但 MVP 不因此强制引入 Graph Database（§9）。

### 21.2 Symbol-aware Development Context（§10）

逐步从 File-level Context 提升到 Symbol-level Context：

```text
Repository → Module → File → Symbol → Reference → Dependency
```

目标不是建立完整 IDE Compiler Database，而是支持 Feedback Targeting、Context Selection、Change Impact、Conflict Detection、Agent Guidance（§10）。

---

## 22. Worktree Orchestration 要求

### 22.1 Worktree 作为一级领域对象（§3，P0：WT-001~003）

不得仅设计为 Repository Metadata 或 Branch 的附属字段。字段至少包括：

```text
Worktree
├── WorktreeId / TenantId / WorkspaceId / ProjectId
├── RepositoryId / WorkItemId
├── Branch / BaseBranch
├── LocalPathReference
├── Machine / Runner
├── Owner / Agent / AgentSession
├── Status / Health / DirtyState
├── Ahead / Behind / ConflictState
├── ChangedFiles / ChangedSymbols
├── TestState / BuildState
├── ContextState / FeedbackState
├── LastActivity
└── SynchronizationState
```

`LocalPathReference` 不得意味着 SaaS Server 可直接读取用户任意本地文件，必须通过 Local Runtime / Local Daemon 安全代理（第 23 章）。

### 22.2 Worktree 生命周期（§4）

候选状态：

```text
CREATED → READY → ASSIGNED → AGENT_RUNNING → WAITING_FEEDBACK
→ FEEDBACK_RECEIVED → VALIDATING → BLOCKED / CONFLICTED
→ READY_FOR_REVIEW → REVIEWING → READY_FOR_COMMIT → COMMITTED
→ PR_OPEN → MERGED → ABANDONED → ARCHIVED
```

原则：**Worktree Status 不等于 WorkItem Status**。必须研究 Worktree Lifecycle 与 WorkItem Workflow 之间的映射关系，不得硬编码状态耦合（§4）。

### 22.3 Worktree Control Center（§5）

系统主页除 Board / Backlog / Sprint / Roadmap 外，必须新增 **Worktree Control Center**，至少可查看：Worktree、Task、Agent、Agent Session、Status、Branch、Changed Files、Changed Symbols、Diff Size、Tests、Build、Conflict、Context Usage、Feedback、PR/MR、Last Activity；必须支持 Filter / Sort / Group / Search / Saved View（如 Group by Agent / Project / WorkItem / Status / Repository）。

### 22.4 Worktree Conflict Intelligence（§32-34）

第一阶段 File-level Conflict（如 WT-A 与 WT-B 同时修改 `auth.rs` → Risk = High），逐步发展到 Symbol-level Conflict。Development Dependency Graph 第一阶段由 PostgreSQL Relation + Projection 实现，只有真实数据规模证明需要，才评估引入 Graph Database（§33）。**Worktree Heatmap** 展示 Repository/Module/File/Symbol 正被哪些 Worktree 修改，用于 Conflict Awareness、Parallel Planning、Worktree Scheduling、Human Oversight（§34）。

### 22.5 Worktree Isolation（§43）

多 Agent 同机运行时，必须隔离：Filesystem、Environment Variable、Build Artifact、Dependency Cache、Agent Memory、Context、Secret、Port、Process、Temporary File。

### 22.6 Worktree Reconciliation（§45）

Local Runtime reconnect 后必须支持 Desired State ↔ Observed State 的 Reconciliation，但第一阶段保持应用层状态同步即可，不建立 Kubernetes-style CRD/Controller 系统。

### 22.7 Worktree Completion 判定（§78）

允许进入 `READY_FOR_REVIEW` 前至少考虑：No Critical Feedback、Required Tests Pass、Required Build Pass、No Blocking Conflict、Acceptance Criteria Covered、Required Review Complete、Git State Known。具体策略由 Project Policy 定义。"Required Review Complete" 的实证来源见 §27.4 ReviewRecord（`Status=APPROVED` 且关联 `ValidationResult(Type=Review)` 存在）。

---

## 23. Local Runtime 要求

### 23.1 架构定位（§19）

```text
SaaS Control Plane
      │ HTTPS / WebSocket
   Gateway → Development Domain
      │ Secure Channel
Local Runtime / Daemon（候选实现：Rust Local Daemon）
      │
  ┌───┼───┐
 Git Worktree Agent
```

Local Runtime 不属于 Kubernetes Application Workload 数量，服务器端最小闭环（`gateway / identity / work-core / worker`）保持不变。

### 23.2 Local Runtime Security Boundary（§20，P0：LRT-001/002）

必须研究：Device Identity、Device Registration、User Binding、Tenant Binding、Project Binding、Repository Authorization、Short-lived Credential、Mutual Authentication、Command Authorization、Command Scope、Filesystem Scope、Process Scope、Secret Isolation、Agent Credential Isolation、Audit、Revocation、Remote Disable。

**默认禁止 `SaaS Server → Arbitrary Shell`**。必须建立有限能力接口，例如：

```text
GitStatus / CreateWorktree / ReadDiff / RunApprovedTest
QueryAgentStatus / SubmitFeedback / StartAuthorizedAgentSession
```

而不是 `execute(any_command)`（§20）。

### 23.3 Local-first State（§21）

区分 Server Truth（WorkItem/Feedback/Requirement/Permission）与 Local Observation（Dirty Files/Local Git Status/Running Agent PID/Current Worktree Path/Local Test Process），同步后形成 Observed Development State，不得将瞬时 Local State 当成永久业务事实。

### 23.4 State Synchronization（§22）

研究 Snapshot、Incremental Event、Heartbeat、Sequence、Version、Offline、Reconnect、Replay、Conflict、Idempotency、Stale State。UI 必须区分 Current / Possibly Stale / Offline / Unknown，不得显示虚假的实时状态。

### 23.5 Local Runtime Fault Model（§44）

必须考虑：Developer Machine Offline、Daemon Crash、Agent Crash、Git Lock、Worktree Deleted、Repository Moved、Branch Rebased、Force Push、Disk Full、Build Process Hung、Credential Expired、Network Interrupted、Version Mismatch。SaaS UI 禁止把最后一次状态永久显示成 "Running"。

### 23.6 Runtime 抽象扩展（§46）

未来允许 Developer Laptop / Self-hosted Runner / Enterprise Build Machine / Cloud Workspace / Ephemeral Coding Environment 作为 Development Runtime，Domain 层使用 `Runtime` 抽象（`LocalMachine / SelfHostedRunner / CloudWorkspace / FutureRuntime`），Worktree 运行于 Runtime 之上。

---

## 24. Agent Session 要求

### 24.1 AgentSession 字段（§7）

```text
AgentSession
├── SessionId / AgentType / AgentProvider / AgentVersion
├── WorktreeId / WorkItemId
├── StartedAt / EndedAt / Status
├── Intent / ContextPacket / Plan / Decisions
├── ToolActivitySummary
├── ChangeSet / ValidationResult / FeedbackConsumed
├── ResultSummary
├── TokenUsage / CostSummary（V1 候选，参考竞品 任务管理「per-run token 成本可见性」分析，2026-08-26 补充；对应第 30.3 章 Context Cost Analysis 扩展，非新增独立能力）
└── TraceReference
```

### 24.2 Agent Adapter 模型（§7）

不得绑定单一厂商，通过 Agent Port 接入：

```text
Agent Port
    ├── Codex Adapter
    ├── Claude Code Adapter
    ├── Gemini CLI Adapter
    ├── OpenAI Compatible Adapter
    ├── Local Agent Adapter
    └── Future Agent Adapter
```

Domain 层不得出现厂商特有对象。

### 24.3 AI Task 与 Agent Policy（§27-28）

AgentPolicy 至少研究：Allowed Repository、Allowed Worktree、Allowed Path、Allowed Tool、Allowed Command Category、Network Access、Secret Access、Max Runtime、Max Context、Max Change Scope、Require Review、Require Test、Require Approval。**Policy 必须由 Application / Authorization 层执行**，重要安全规则不能只靠 Prompt 告诉 Agent"不要修改 xxx"（§28）。`Require Review` 展开为 `ReviewerKind: SelfOnly | CrossHumanRequired | AgentAssistedAllowed` 与 `MinReviewers`，落地对象见 §27.4 ReviewRecord。

### 24.4 Human-in-the-loop 授权等级（§29）

| 动作 | 授权级别 |
|---|---|
| AI Analyze | Auto |
| AI Suggest | Auto |
| AI Modify Authorized Worktree | Policy Controlled |
| Commit | Policy Controlled |
| Push | User/Tenant Policy |
| PR Creation | User/Tenant Policy |
| Merge | Protected Action |
| Production Deployment | 单独授权 |

真正禁止的是：Unbounded Autonomous Modification、Cross-Worktree Modification、Unauthorized Repository Modification、Direct Database Modification、Uncontrolled Merge、Uncontrolled Production Deployment（§29）。系统核心场景就是"AI 在授权 Worktree 中修改代码"，不是"AI 完全不能写代码"。

### 24.5 Multi-Agent Control（§51-53）

允许 `Worktree A→Agent A / Worktree B→Agent B / Worktree C→Agent C` 并行，但 MVP 重点是 Visibility / Isolation / Feedback / Context / Validation / Conflict Awareness，不做 Agent Swarm / Agent Negotiation / Autonomous Planning Society（§51）。

**Agent Handoff**（§52）：接管同一 Worktree 时不得依赖发送全部聊天记录，应生成 Handoff Context Packet：`Objective / Current State / Completed Work / Open Work / Decisions / Open Feedback / Changed Symbols / Failed Tests / Constraints`。

**Agent Comparison**（§53）：同一 Task 由多个 Agent 并行产生 Worktree 对比 Diff/Tests/Complexity/Review Finding/Context Cost/Feedback Count，列为 V2 候选（第 32 章），不进入初始 MVP。

**Agent-Assisted Review**（§27.5 补充，与 Agent Comparison 明确区分）：一个 Agent 对另一 Agent 的 ChangeSet 执行只读审查、产出 Feedback/ValidationResult，属于既有 Auto 授权层级（§24.4），**不算** Agent Swarm / Agent Negotiation，因为 Reviewer 与 Author 之间零直接通信，且 ReviewRecord 的触发权始终在人类/Policy 手中（§24.7 同一边界）。

### 24.6 Skill / Playbook 复用（V2 候选，参考竞品 任务管理 分析，2026-08-26 补充）

任务管理 将"解决过一次的问题"沉淀为可复用 Playbook，供其他 Agent 复用。本系统目前仅有 `AgentPolicyTemplate`（权限模板），缺少"任务经验模板"维度。V2 候选方向：

- Skill/Playbook 是**只读**的 Context 素材（Instruction + 参考 Diff/Decision），挂载到 Context Compiler（第 26 章 Context Packet 生成流程），不是可执行代码，不获得独立权限。
- Skill/Playbook 与 Agent Policy 是正交概念：前者影响 Prompt/Context 内容，后者由 Application 层强制执行边界（§28），二者不得混淆，禁止通过 Playbook 绕过 REQ-PERM-002。
- 安全上须视为 Untrusted Content 同一优先级处理（§41，第 28.3 章 Prompt Injection 威胁），来源于 Repository 或第三方共享的 Playbook 不得高于 Trusted Human Policy 的 Instruction Priority。

### 24.7 Squad / 团队分组视图（Future 候选，参考竞品 任务管理 分析，2026-08-26 补充）

任务管理 提出"Squad"（Agent + 人类混编小队，Leader 路由任务）。本系统采纳其中**分组可见性**价值，明确排除其"自治协商"含义：

- Squad 仅作为 WorkItem/Worktree 维度的 Assignee 分组展示（谁负责、谁在跑哪个 Worktree），不引入 Agent 间自主任务分派或协商机制。
- 必须与 §51、INV-AGT-10 的既有边界一致：**禁止** Agent Swarm / Agent Negotiation / Autonomous Planning Society（第 30.6 章 Explicit Non-Goals 不变）。
- 若要落地，归入 Future（第 30.5 章），且实现方式是"人类或规则引擎指定 Assignee"，而非"Agent 自己决定谁来做"。

---

## 25. Feedback 要求

### 25.1 Feedback 作为一级领域对象（§11，P0：FBK-001/002）

禁止只设计成普通 Comment。字段：

```text
Feedback
├── FeedbackId / Target / Type / Severity / Intent / Reason
├── ExpectedBehavior / Preserve / Prohibit
├── AcceptanceCriteria
├── Author / Agent / Status
├── CreatedAt / ResolvedAt
```

Feedback Target 至少支持：WorkItem、Requirement、AcceptanceCriterion、Worktree、AgentSession、File、Symbol、Diff Hunk、Test、Build、Runtime Log、Architecture Decision、PullRequest、Review Finding。

Feedback Type 至少研究：Fix、Preserve、Refactor、Reject、Question、Constraint、Architecture、Security、Performance、Testing、Scope。

### 25.2 Precise Feedback（§12）

系统必须解决传统 Coding Agent Feedback"这里不对，重新做"信息密度不足的问题。示例：用户选中 `src/auth/service.rs::authenticate_user` 并提交 Type=Architecture Constraint / Expected=使用 AuthProvider abstraction / Preserve=Public API, Existing Error Model / Prohibit=Database Schema Change，系统生成结构化 Agent Instruction（Target/Required/Preserve/Do not/Acceptance）。需要研究"如何从结构化 Feedback 生成高密度、低歧义、低 Token 的 Agent Instruction"。

### 25.3 Feedback Loop 与状态机（§13）

```text
Agent Output → Human Review → Structured Feedback
→ Context Compiler → Agent Instruction → Agent Revision → Validation
```

Feedback 状态：`OPEN → ACKNOWLEDGED → APPLIED → VERIFIED / REJECTED / SUPERSEDED`。系统必须能判断哪些 Feedback 已被 AI 消费、哪些已修改、哪些通过验证、哪些仍未解决。

### 25.4 Feedback Inbox 与 Intervention Queue（§49-50）

**Feedback Inbox** 聚合：Agent Waiting Feedback、Failed Acceptance、Review Finding、Test Failure、Architecture Question、Conflict、Agent Clarification，用户不必进入每个 Agent Chat 才知道哪里需要介入。

**Intervention Queue（Needs Human 视图）** 按优先级展示，例如：

```text
P0  Security Decision
P1  Architecture Feedback
P1  Merge Conflict
P2  Test Failure
P2  Agent Question
P3  Optional Refactor
```

是人类同时管理多个 Coding Agent 的核心工作台。

---

## 26. Context Compiler 要求

### 26.1 定位（§14，P0：CTX-001/002）

Context Compiler 不是 LLM，而是"根据当前任务、代码状态、历史决策和反馈，为 Coding Agent 生成最小必要 Context Packet 的确定性/半确定性系统能力"。

输入：`WorkItem / Requirement / Acceptance Criteria / Worktree / Repository / Relevant Files / Relevant Symbols / Architecture Constraints / Previous Decisions / Previous Agent Sessions / Open Feedback / Failed Tests / Build Failure / Git Diff / PR Review / Agent Rules`。输出：`ContextPacket`。

### 26.2 Context Packet 字段（§15）

```text
ContextPacket
├── Intent / Objective / Scope
├── RelevantRequirements / AcceptanceCriteria
├── RelevantFiles / RelevantSymbols
├── ArchitectureConstraints / ExistingDecisions
├── CurrentChangeSet / OpenFeedback / FailedValidation
├── PreserveRules / ProhibitedChanges
├── ExpectedOutput / VerificationInstructions
```

目标是 Minimum Sufficient Context，而非 Maximum Context，须减少 Context Pollution、Repeated Prompt、Token Waste、Instruction Drift、Forgotten Constraint、Unrelated Modification。

### 26.3 Context Provenance（§16）

所有进入 AI 的重要 Context 必须可追溯来源（如 `Requirement REQ-102 / ADR-004 / Feedback FBK-221 / Test TEST-932 / File auth.rs / Symbol AuthService::login`）。AI 生成的重要 Decision 必须关联 Source Context、AgentSession、Timestamp、Worktree。不得形成无法解释来源的 "AI Memory Blob"。

### 26.4 Context Budget 与优先级（§17）

Context Compiler 须考虑 Token Budget、Priority、Freshness、Relevance、Authority、Duplication：

```text
P0  Explicit Human Constraint
P1  Acceptance Criteria / Security Requirement / Open Feedback
P2  Relevant Current Code / Failed Test
P3  Historical Discussion
P4  Low-confidence AI Summary
```

不得让历史 Agent 对话无限增长。

### 26.5 Decision Memory（§18）

与普通 Chat History 分开建立 Decision 对象（`Decision / Reason / Scope / Source / Status`），必须能够 Create / Supersede / Invalidate / Trace。Context Compiler 应优先使用 Active Decision，而不是重新发送完整聊天历史。

### 26.6 AI Memory 原则（§84）

禁止建立 Unlimited Chat Memory。推荐逻辑：`Conversation → Extract → Decision / Feedback / Constraint / Summary → Context Compiler`。原始聊天可保留作历史，但不默认重复发送。

---

## 27. Validation 要求

### 27.1 Validation Domain（§30，P0：VAL-001）

AI 修改不能以"Agent says done"作为完成条件。ValidationResult 须覆盖：Build、Unit Test、Integration Test、Lint、Format、Static Analysis、Security Check、Acceptance Check、Review、Custom Validation，并关联 WorkItem、Acceptance Criterion、Worktree、AgentSession、ChangeSet、Commit。

### 27.2 Acceptance Coverage（§31）

建立 `AcceptanceCriteria → ValidationEvidence` 映射（例：`AC-001` 关联 `TEST-201`、`Symbol Analysis SA-92`、`Human Review RV-12`）。目标是知道需求为什么可以判定为满足，而不仅是知道 Tests Passed。

### 27.3 AI Completion 判定（§77）

禁止 `Agent: Done → WorkItem Done` 的简单映射，必须经过：

```text
Agent Result → Validation → Acceptance Coverage → Feedback Resolution
→ Human / Policy Gate → Ready for Review
```

### 27.4 Review Record 领域对象（无对应原提示词章节编号 — 本节为线程 B 新增设计, P0：RVW-001/002 — brainstorming 线程 B，per Ulysses "自审交叉审核" 拍板）

`Review`（§27.1 既有 ValidationResult Type 之一）目前只是一个"通过/不通过"的校验类型值，缺少审核人身份、自审/交叉区分、结论追溯的第一级对象。禁止继续只用一个枚举值代表审核。字段至少包括：

```text
ReviewRecord
├── ReviewId / WorktreeId / WorkItemId
├── Target: ChangeSet | DesignArtifact（二选一关联，同一时刻只挂一种；DesignArtifact 分支为 §8.3，线程 C 泛化，ChangeSetId 不再是唯一挂接字段）
├── Kind: SelfReview | CrossReview | AgentAssistedReview
├── Author: HumanIdentity | AgentSession（被审对象的归属者：Target=ChangeSet 时为提交者，Target=DesignArtifact 时为起草者，§8.3）
├── Reviewer: HumanIdentity | AgentSession（审核执行者）
├── Checklist: ReviewChecklistItem[]（来自 Project 级 ReviewPolicy 模板，复用 §24.6 AgentPolicyTemplate 同类机制，不新发明模板概念）
├── Findings: ReviewFinding[]（每条可转化为 Feedback，Target=Review Finding，§25.1 既有类型，无需扩展）
├── Status: DRAFT → IN_PROGRESS → APPROVED / CHANGES_REQUESTED / REJECTED / SUPERSEDED
├── Decision: Approve | RequestChanges | Reject
├── Evidence: ValidationResult[]（Type=Review，关联本 ReviewRecord，§27.1）
├── StartedAt / CompletedAt
└── TriggeredBy: AgentPolicy.RequireReview | Project ReviewPolicy | Human Manual
```

**Kind 判定规则**：`Reviewer == Author` → 必须标记 `SelfReview`；`Reviewer != Author` 且 Reviewer 为人类 → `CrossReview`；`Reviewer != Author` 且 Reviewer 为 AgentSession → `AgentAssistedReview`（见 §27.5 边界约束，禁止与 §24.5/§24.7 既有边界冲突）。

**与既有对象的关系**（不新增平行体系，全部挂接既有闭环）：
- ReviewRecord 的每条 Finding → 走既有 Feedback 状态机（`OPEN → ACKNOWLEDGED → APPLIED → VERIFIED/REJECTED/SUPERSEDED`，§25.3），不新建 Finding 专属状态机
- ReviewRecord 完成后必须产生至少一条 `ValidationResult(Type=Review)`（§27.1），作为 §22.7 Worktree Completion 判定"Required Review Complete"条件的实证来源（§22.7 原文仅提及条件名，未定义来源对象，本节补齐）
- ReviewRecord 挂接 Acceptance Coverage（§27.2）：`AC-xxx → ValidationEvidence` 映射中，`Human Review RV-12` 类证据即为 ReviewRecord 实例，非独立编号体系

### 27.5 Self-Review / Cross-Review / Agent-Assisted Review 的边界（无对应原提示词章节编号 — 本节为线程 B 新增设计）

- **Self-Review**（自审）：Author 自己在提交前走一遍 Checklist，不引入第二身份，不受 §24.4/§24.5 授权约束影响，属于最轻量 Gate。
- **Cross-Review**（交叉审核）：Reviewer 必须是与 Author 不同的人类身份（Segregation of Duties），Reviewer 的 `Reject` 决策等价于 §24.4 表中的 "Require Approval" 级别，必须经 Human/Policy Gate 才能放行到 `READY_FOR_COMMIT`（呼应 §27.3 流程）。
- **Agent-Assisted Review**（原始诉求"Agent 之间 QA"的落地形态）：Reviewer 是一个独立 AgentSession，对另一 Worktree/ChangeSet 执行只读分析并产出 Findings/ValidationResult。**这不是新的授权层级**——Review 输出即 Feedback（§25.1）与 ValidationResult（§27.1），二者均已属于 §24.4 表中 "AI Analyze / AI Suggest = Auto" 层级，Agent-as-Reviewer 不需要修改任何 Worktree、不触碰 Commit/Push/Merge，因此不产生新的授权空缺。
- **禁止事项**（与 §24.5/§24.7/§30.6 既有边界保持一致，不得放宽）：
  - Reviewer AgentSession 不得与 Author AgentSession 直接通信协商结论；所有交互必须经过 Feedback 状态机，不构成 Agent Negotiation（§24.5 Non-Goal）
  - ReviewRecord 的创建时机与 Reviewer 指派，必须来自 AgentPolicy.RequireReview 或 Project ReviewPolicy 或人类手动触发，**不得由 Agent 自主发起对其他 Agent 的审查**（呼应 §24.7 "人类或规则引擎指定，而非 Agent 自己决定"）
  - Agent-Assisted Review 的 `Reject` 决策不得自动阻断 Worktree 生命周期；必须仍经过 §24.4 Human/Policy Gate 才能生效，避免"Agent 审核 Agent"形成无人类介入的自治闭环

### 27.6 Test Level（工程别テスト，无对应原提示词章节编号 — 本节为线程 C 新增设计, P0：TST-001 — brainstorming 线程 C）

§27.1 的 ValidationResult Type 列表（Unit Test / Integration Test / Acceptance Check）回答的是"验证了什么种类的东西"，瀑布式 SIer 项目还需要回答一个正交问题——"这次验证处于哪个测试工程"（単体/結合/総合/受入）。这是粒度不同的两个维度，不是要新建一套 TestPlan/TestCase 平行对象体系：

```text
ValidationResult（§27.1 既有对象，本节仅新增一个字段维度）
├── Type: Build | Unit Test | Integration Test | Lint | Format | Static Analysis
       | Security Check | Acceptance Check | Review | Custom Validation（既有，不变）
└── Level: UnitTestLevel | IntegrationTestLevel | SystemTestLevel | AcceptanceTestLevel
      （新增字段，对应単体テスト/結合テスト/総合テスト/受入テスト；
       与 Type 正交——例如 Type=Integration Test 的一次验证既可能属于
       IntegrationTestLevel，也可能是更大范围 SystemTestLevel 演练的一部分）
```

**与既有对象的关系（不新增平行体系）**：
- 不引入独立的 TestPlan/TestCase 对象；`Level` 是 ValidationResult 的字段，不是新实体。理由：ValidationResult 已经关联 WorkItem/AcceptanceCriterion/Worktree/AgentSession/ChangeSet/Commit（§27.1），新建 TestCase 会制造第二条平行的证据链，与 §27.4 line 924 "不新增平行体系，全部挂接既有闭环"的既定原则冲突。
- §27.2 Acceptance Coverage 的 `AcceptanceCriteria → ValidationEvidence` 映射须能按 Level 筛选（例：`AC-001` 要求必须同时存在 IntegrationTestLevel 与 AcceptanceTestLevel 两条证据，而不是任意一条 Validation Passed 即视为满足）——这是对既有映射表达能力的扩展，不是新增映射体系。
- SystemTestLevel（総合テスト）通常跨多个 WorkItem，其 ValidationResult 允许关联多个 WorkItem/ChangeSet（既有对象的多对多关联能力，非新语义）。
- REQ-TST-001：系统必须支持 ValidationResult 携带 Level 字段（単体/結合/総合/受入四档），并支持按 Level 聚合查看某 WorkItem/Project 的测试覆盖状态。
- REQ-TST-002：Acceptance Coverage 映射（§27.2）必须支持声明"某 AcceptanceCriteria 需要哪些 Level 的证据才算覆盖"，缺失特定 Level 时须在 UI/CLI 明确指出缺口，而非笼统显示"未覆盖"。

---

## 28. AI Extension 要求

### 28.1 AI Interaction Quality 指标（§36-39）

不能只监控 Token / Latency / Cost，还应研究（数值目标一律 `TBD-MEASURE`）：

```text
Feedback Iteration Count / First-pass Acceptance Rate / Rework Rate
Context Reuse Rate / Unrelated Change Rate / Constraint Violation Rate
Test Failure After Agent Change / Human Correction Count
Feedback Resolution Rate / Agent Session Success Rate / PR Review Finding Rate
Feedback Precision / Feedback-to-Fix Ratio / Feedback Repetition
Feedback Rejection / Feedback Reopen Rate
Input Context Tokens / Relevant Context Ratio / Repeated Context Ratio
Context Cache Hit / Session Count / Successful Completion
```

Agent Observability 指标（须谨慎处理高 Cardinality 标签，禁止把 Repository/Worktree/AgentSession/File/Symbol/Tenant 等 ID 直接作为 Prometheus Label，§39）：

```text
agent_session_duration / agent_session_success_rate / agent_feedback_count
agent_rework_count / agent_context_size / agent_change_files / agent_change_symbols
agent_validation_failure / worktree_active_count / worktree_conflict_count
worktree_stale_count / local_runtime_online / local_runtime_sync_lag
```

### 28.2 AI Audit（§40）

Audit 须回答第 17 章 REQ-AUDIT-002 列出的全部问题；敏感 Prompt/Code 需单独的 AI Audit Metadata 与 AI Content Retention Policy。

### 28.3 Prompt Injection / Repository Injection 威胁（§41）

新增威胁面：Malicious Repository/README/Issue/PR Comment/Test Output/Tool Output Instruction、Prompt Injection、Indirect Prompt Injection、Context Poisoning、Agent Tool Abuse、Secret Exfiltration、Cross-Worktree/Cross-Repository Data Leakage。**必须区分 Untrusted Repository Content 与 Trusted Human Policy，二者 Instruction Priority 不得相同**。

### 28.4 Agent Secret Boundary（§42）

不得把 GitHub/GitLab Token、Cloud Secret、Production Secret 无条件暴露给 Agent，须研究 Credential Broker、Scoped Token、Short-lived Token、Process Isolation、Environment Isolation、Secret Redaction。

### 28.5 Agent Chat 定位与 UX 原则（§82-83）

见第 4 章、第 10 章 REQ-COLLAB-004。AI Chat 是交互方式，不是系统架构中心（§99）。

---

## 29. Observability 要求

除基础设施可观测性（API / DB / NATS / Worker）外，产品层 Dashboard 须独立展示（§94，与基础设施监控区分）：

```text
Active Worktrees / Agent Sessions / Waiting Feedback / Blocked Worktrees
Conflict Risk / Validation Failure / Context Size / Agent Failure
Runtime Offline / SCM Sync Error
```

Agent Observability 具体指标见第 28.1 节，须遵守高 Cardinality 标签处理原则。

### 29.1 Incident Record（生产事件追溯，无对应原提示词章节编号 — 本节为线程 C 新增设计, P0：OPS-001 — brainstorming 线程 C）

**边界声明（先于对象定义，避免与 §30.6 冲突）**：本节只解决"生产事件如何被记录、追溯回是哪个 WorkItem/ChangeSet 造成、修复后如何验证"，这是 planning/board 闭环（§30.1）在时间轴上的延伸，不是新增能力。系统**不**监控生产环境、**不**接收/处理告警信号、**不**执行自动回滚或自动修复、**不**获得生产系统的运行时访问权限——这些如果做了就是在做 §30.6 明确排除的 `Autonomous Production Deployment` 类能力的邻接功能，必须避免。IncidentRecord 是人工登记的追溯对象，事件本身的探测/告警交给外部 Monitoring/Alerting 系统（不在本产品范围内，只接受人工或既有 Webhook 转发登记的既成事实）。

```text
IncidentRecord
├── IncidentId / ProjectId / Severity（Project 自定义分级，不规定具体档位）
├── DetectedAt / ReportedBy（人工登记，或外部系统通过受限 Webhook 转发的既成事实，非本产品主动探测）
├── Status: OPEN → INVESTIGATING → ROOT_CAUSE_IDENTIFIED → FIX_IN_PROGRESS
       → RESOLVED → POSTMORTEM_DONE / WONT_FIX
├── LinkedWorkItem: WorkItem（修复工作在既有 WorkItem/Worktree/ChangeSet 闭环内完成，不新建修复流程）
├── RootCauseChangeSet: ChangeSet[]（可选，指向被认为引入问题的历史 ChangeSet，§21.1）
├── ViolatedAcceptanceCriteria: AcceptanceCriteria[]（可选，指出事件暴露了哪条 AC 实际未被覆盖，§27.2）
├── ResolutionEvidence: ValidationResult[]（修复后的验证证据，复用 §27.1，不新建证据体系）
└── PostmortemNote：自由文本，不规定模板（模板留给后续团队按 SIer 惯例定义）
```

**与既有对象的关系（不新增平行体系）**：
- 事件的修复不走独立流程：一旦 IncidentRecord 关联了 LinkedWorkItem，后续修复完全走既有 WorkItem → Worktree → AgentSession → ChangeSet → ValidationResult → ReviewRecord 闭环（§20-27），IncidentRecord 只是这条闭环之前的"为什么要开这个 WorkItem"的追溯挂钩，类似 Feedback（§25.1）挂接到 WorkItem 的方式。
- ViolatedAcceptanceCriteria 字段回填 §27.2 Acceptance Coverage：如果事件证明某条 AC 的既有 ValidationEvidence 不足以真正保证质量，必须能在 Coverage 映射上看到"这条 AC 曾经被事件击穿过"，为后续补充 Level（§27.6）或 Review（§27.4）要求提供依据。
- REQ-OPS-001：系统必须支持登记 IncidentRecord 并关联到 0..N 个 WorkItem，用于追溯"生产问题 → 根因 ChangeSet → 修复 WorkItem → 验证证据"的完整链条。
- REQ-OPS-002：系统必须允许 IncidentRecord 反向标注哪些 AcceptanceCriteria 被证明覆盖不足，但不得自动修改历史 ValidationResult 或 Acceptance Coverage 的既有判定（保留历史事实，新增标注而非覆写）。
- REQ-OPS-003（边界，与 §30.6 对齐）：系统不得实现生产环境探测、告警接收处理、自动回滚、自动修复能力；IncidentRecord 的创建只能来自人工输入，或经既有 §18 Integration Webhook 机制转发的、明确声明来源的外部登记，不新增独立的入站接口。

---

## 30. MVP / Roadmap 要求

### 30.1 MVP 两个必须共存的闭环（§64）

**planning/board 闭环**：

```text
Tenant → Workspace → Project → WorkItem → Workflow → Board → Comment → Permission → History → Notification
```

**Vibe Coding 最小闭环**：

```text
WorkItem → Repository → Worktree → AgentSession → ChangeSet → Validation
→ Feedback → Agent Revision → Commit → PR/MR Link
```

两个闭环必须共同构成 MVP，缺一不可。

### 30.2 MVP Must Have（§65）

```text
GitHub Integration / GitLab Integration
Repository Link
Worktree Registration / Worktree Status / Worktree Dashboard
Agent Session Registration / Agent Status
File-level ChangeSet / Basic Symbol Detection
Structured Feedback / Feedback Inbox
Context Packet Generation
Build/Test Result
Basic Conflict Detection
Commit Link / PR/MR Link
Development Timeline
Local Runtime
Tenant-aware Security / Audit
Self-Review Gate / Cross-Review Assignment（REQ §27.4-27.5，per brainstorming 线程 B 拍板"自审交叉审核核心化"）
```

### 30.3 V1 Should Have（§66）

```text
Symbol-level Feedback / Symbol-level Conflict
Decision Memory
Agent Handoff
Acceptance Coverage
Advanced Context Selection
PR Review Feedback Import
Saved Worktree Views
Development Heatmap
Agent Policy Templates
Remote Runner
Context Cost Analysis（含 Agent Session Token/Cost 明细，§24.1 补充）
Scheduled Automation Trigger（Autopilot 型 Cron 触发，REQ-AUTO-002）
Agent-Assisted Review（Policy-Enforced Review Pass，REQ §27.4-27.5，仅只读分析 + Feedback/ValidationResult 输出，不引入新授权层级）
Design Artifact + Approval Guard（REQ-DSG-001/002，§8.3，非强制瀑布——由 Project 自行启用，敏捷 Project 可完全不用，故不列入 §30.2 Must Have）
Test Level 维度（単体/結合/総合/受入，REQ-TST-001/002，§27.6，ValidationResult 既有字段扩展，非新对象）
Incident Record 追溯（REQ-OPS-001/002，§29.1，仅追溯既有 WorkItem→Worktree→ChangeSet→ValidationResult 链，不含监控/告警/自动回滚，见 §30.6）
```

### 30.4 V2 Candidates（§67）

```text
Semantic Conflict Detection / Impact Analysis
Cross-Worktree Dependency Graph
AI Planning Assistance
Multi-Agent Comparison
Task Parallelization Recommendation
Agent Performance Analytics
Advanced Runtime Isolation
Cloud Development Runtime
Skill / Playbook Library（REQ §24.6）
Self-hosted SCM：Gitea / Forgejo（REQ-SCM-003）
```

### 30.5 Future（§68）

```text
Agent Swarm / Autonomous Task Decomposition / Autonomous Multi-Agent Scheduling
Graph Database / Vector Database / Semantic Repository Memory
Cloud IDE / Managed Git Hosting
Autonomous Merge / Autonomous Deployment
Squad / 团队分组视图（人类指定 Assignee，非自治协商，REQ §24.7）
```

只有验证价值后才研究。

### 30.6 Explicit Non-Goals（§69）

```text
GitHub Clone / GitLab Clone / Full 外部任务系统 Enterprise Clone
Full IDE / Cloud IDE / Git Hosting Platform
Agent Swarm / Autonomous Company / Autonomous Production Deployment
Service Mesh / 几十个微服务 / Database per Domain
Graph Database / Vector Database / OpenSearch Cluster
Full Event Sourcing / Complex CQRS
```

---

## 31. PoC 一览

原有 PoC-001~015（沿用原文档，本文档不重新枚举，因原文档未在本仓库中提供，留待与既有 PoC 清单核对）。新增 PoC（§70）：

| ID | 内容 |
|---|---|
| POC-016 | Local Runtime Secure Connection |
| POC-017 | Worktree State Synchronization |
| POC-018 | Worktree Offline / Reconnect |
| POC-019 | Multiple Worktree Observation |
| POC-020 | Agent Session Tracking |
| POC-021 | Structured Feedback → Agent Instruction |
| POC-022 | Context Compiler |
| POC-023 | Context Packet Size / Relevance |
| POC-024 | File-level Conflict Detection |
| POC-025 | Symbol-level Feedback |
| POC-026 | GitHub Adapter |
| POC-027 | GitLab Adapter |
| POC-028 | Agent Adapter |
| POC-029 | Agent Policy Enforcement |
| POC-030 | Cross-Worktree Isolation |

---

## 32. ADR Candidates

原有 ADR-001~015（沿用原文档编号空间，待与既有 ADR 清单核对）。新增 ADR（§71）：

| ID | 标题 |
|---|---|
| ADR-016 | Worktree as First-class Domain Entity |
| ADR-017 | Development Execution Domain |
| ADR-018 | Local Runtime Architecture |
| ADR-019 | Local Runtime Security Model |
| ADR-020 | Observed State vs Business State |
| ADR-021 | Agent Adapter Model |
| ADR-022 | SCM Adapter Model |
| ADR-023 | Structured Feedback Model |
| ADR-024 | Context Compiler |
| ADR-025 | Context Packet Persistence |
| ADR-026 | Agent Session Persistence |
| ADR-027 | ChangeSet Storage |
| ADR-028 | Symbol Analysis Strategy |
| ADR-029 | Worktree Conflict Detection |
| ADR-030 | Agent Policy Enforcement |

---

## 33. Risk Register

原有 RISK-001~015（沿用原文档编号空间，待核对）。新增 Risk（§72）：

| ID | 风险 |
|---|---|
| RISK-016 | Local Runtime Compromise |
| RISK-017 | Agent Escapes Worktree Scope |
| RISK-018 | Agent Secret Leakage |
| RISK-019 | Cross-Worktree Context Leakage |
| RISK-020 | Cross-Repository Context Leakage |
| RISK-021 | Prompt Injection from Repository |
| RISK-022 | Stale Worktree State |
| RISK-023 | Agent Session State Divergence |
| RISK-024 | Context Explosion |
| RISK-025 | Low-quality Context Selection |
| RISK-026 | Feedback Misinterpretation |
| RISK-027 | SCM Sync Loop |
| RISK-028 | Worktree Conflict Explosion |
| RISK-029 | Local Runtime Version Fragmentation |
| RISK-030 | Agent Vendor Lock-in |
| RISK-031 | Skill/Playbook Content Injection（第 24.6 章，参考竞品 任务管理 分析，2026-08-26 补充） |

---

## 34. Security Threat Model 扩展

至少输出以下威胁（§73）：

```text
Malicious Repository Prompt Injection
Agent Unauthorized File Access
Agent Unauthorized Command Execution
Agent Credential Exfiltration
Cross Worktree Leakage
Cross Repository Leakage
Cross Tenant AI Context Leakage
Malicious GitHub/GitLab Webhook
Compromised Local Runtime
Context Poisoning
Fake Validation Result
Runtime Impersonation
```

---

## 35. Architecture Obligation（架构义务）

新增 Development 相关义务（§74）：

```text
ARCH-OBL-DEV-001  Worktree Isolation
  → Agent Execution 必须限制在明确授权的 Runtime / Repository / Worktree Scope。

ARCH-OBL-DEV-002  Context Traceability
  → 进入 Coding Agent 的关键 Requirement、Constraint、Feedback 必须能够追溯来源。

ARCH-OBL-DEV-003  SCM Independence
  → GitHub / GitLab 必须通过统一 Adapter 接入，不得污染 Work Management Domain。

ARCH-OBL-DEV-004  Local Runtime Security
  → Server 不得拥有对 Developer Machine 的无界远程 Shell 权限。

ARCH-OBL-DEV-005  Validation Evidence
  → AI Coding Task 完成必须存在可验证 Evidence，不得仅依赖 Agent 自我报告。

ARCH-OBL-DEV-006  Observed State
  → Worktree 高频本地状态必须与核心业务事实区分。

ARCH-OBL-DEV-007  Review Segregation of Duties（无对应原提示词章节编号 — per §27.4-27.5 新增）
  → Cross-Review 的 Reviewer 不得等于 Author；Agent-Assisted Review 不得因"审核"身份获得超出既有 Feedback/ValidationResult（Auto 层级）以外的额外权限，Reject 决策不得绕过 Human/Policy Gate 自动阻断 Worktree 生命周期。

ARCH-OBL-GRP-001  Worktree Group Coherence（第 50 章新增）
  → 任务、Canvas、CLI、聊天、LangGraph 与插件必须在明确的 Worktree Group Context 中协作；任何跨 Worktree 操作必须显式列出目标 Worktree 并分别经过授权、审计与状态校验。
```

---

## 36. Use Case 一览

至少覆盖（§75）：

| ID | Use Case |
|---|---|
| UC-DEV-001 | Developer 从 WorkItem 创建 Worktree |
| UC-DEV-002 | Developer 将 Worktree 分配给 Coding Agent |
| UC-DEV-003 | Agent 在授权 Worktree 修改代码 |
| UC-DEV-004 | 系统展示 Agent / Worktree 实时状态 |
| UC-DEV-005 | Agent 修改后执行 Build / Test |
| UC-DEV-006 | Developer 对具体 Symbol 提交 Feedback |
| UC-DEV-007 | Context Compiler 生成 Feedback Revision Context |
| UC-DEV-008 | Agent 根据 Feedback 修改 |
| UC-DEV-009 | 系统验证 Feedback 是否解决 |
| UC-DEV-010 | 创建 Commit / PR / MR |
| UC-DEV-011 | 多个 Worktree 同时修改代码并产生 Conflict Warning |
| UC-DEV-012 | Agent A Handoff 给 Agent B |
| UC-DEV-013 | Project 配置 WorkItem 状态转换 Guard，要求关联 DesignArtifact 先 APPROVED（§8.3，线程 C） |
| UC-DEV-014 | Reviewer 对 DesignArtifact 执行 CrossReview 并 Approve/RequestChanges（§8.3、27.4，线程 C） |
| UC-DEV-015 | Developer 按 Level（単体/結合/総合/受入）查看某 WorkItem 的测试覆盖缺口（§27.6，线程 C） |
| UC-DEV-016 | 运维人员登记 IncidentRecord 并关联到修复 WorkItem，追溯根因 ChangeSet（§29.1，线程 C） |

---

## 37. Acceptance Criteria 示例

### AC 示例 1：Worktree 创建（§76）

```gherkin
Given  WorkItem DEV-100 已关联 Repository
And    用户拥有 Development Execute 权限
When   用户创建新的 Worktree
Then   系统生成唯一 Worktree ID
And    Worktree 与 WorkItem、Repository、Branch 建立关联
And    Local Runtime 返回真实 Worktree 状态
And    Audit 记录创建动作
And    其他 Tenant 不可访问该 Worktree
```

### AC 示例 2：结构化 Feedback（§76）

```gherkin
Given  Agent 已修改 AuthService::login
When   用户针对该 Symbol 创建 Architecture Feedback
Then   Feedback 必须关联对应 Symbol
And    Feedback 必须包含 Expected / Preserve / Prohibit
And    Context Compiler 下一次为该 Worktree 生成 ContextPacket 时包含该 Feedback
And    AgentSession 必须记录 Feedback 已被消费
And    系统不得因为 Feedback 自动修改未经授权的其他 Worktree
```

---

## 38. AI / Worktree Completion 判定基准

见第 27.3 节（AI Completion 判定）与第 22.7 节（Worktree Completion 判定）。核心原则：**AI 自我报告"完成"不构成完成的充分条件**，必须经过 Validation → Acceptance Coverage → Feedback Resolution → Human/Policy Gate。

---

## 39. Traceability Model

完整追踪链（§79，对应第 96 章 E 图）：

```text
Business Goal → Business Requirement → WorkItem → Acceptance Criteria
→ Worktree → Agent Session → Context Packet → ChangeSet → Feedback
→ Review Record → Validation Evidence → Commit → PR / MR → Acceptance
```

`Review Record`（§27.4，per 线程 B 拍板补入）插在 Feedback 与 Validation Evidence 之间：ReviewRecord 消费 ChangeSet + 已有 Feedback，产出新的 Finding（回流成 Feedback）与 `ValidationResult(Type=Review)`（汇入 Validation Evidence），不打断原有追踪链方向。

`Design Artifact`（§8.3，per 线程 C 拍板补入）挂在链条最前端，`Business Requirement → WorkItem` 之后、`Worktree` 之前：DesignArtifact APPROVED（经 §27.4 ReviewRecord 批准）可作为 WorkItem 状态转换 Guard（§8.2 REQ-WF-003）的前置条件，非强制串接，Project 可选择不启用。`Incident Record`（§29.1，per 线程 C 拍板补入）挂在链条末端 `Acceptance` 之后，反向指回 `WorkItem`/`ChangeSet`/`Acceptance Criteria`，形成"生产事件 → 根因 → 修复 → 再验证"的回溯支线，不改变原有正向链条方向。`Validation Evidence` 的 Level 维度（§27.6，per 线程 C 拍板补入）是对既有节点的字段扩展，不新增链条节点。

这条 Traceability Chain 是系统差异化核心（§79），也是第 105 章要求的《基本设计书》继承基础。

---

## 40. Product Success Criteria

除传统项目管理指标外（§80，数值目标一律 `TBD-MEASURE`，未获得真实测量数据前不得臆造）：

```text
更低 Feedback Iteration / 更低 AI Rework Rate / 更低 Context Waste
更低 Constraint Violation / 更低 Worktree Conflict
更高 First-pass Acceptance / 更高 Test Pass after Revision
更高 Feedback Resolution Rate / 更高 Requirement-to-Code Traceability
更高 Human-to-Agent Parallelism
```

### 40.1 Human-to-Agent Parallelism（§81）

目标不是无限增加并发 Agent 数量 N，而是"一个开发者能够在不过度增加认知负担的情况下，同时监督多个独立 Worktree"，须通过 Intervention Queue、Worktree Dashboard、Feedback Inbox、Conflict Alert、Agent Status、Validation Status 降低 Cognitive Load。

---

## 41. Requirement ID 一览与体系

### 41.1 ID 前缀体系（§62）

| 前缀 | 含义 |
|---|---|
| （原文档既有前缀，如 REQ-xxx） | 原有 Requirement（未在本仓库中提供，待与既有文档核对） |
| `DEV-xxx` | Development Execution Requirement |
| `WT-xxx` | Worktree Requirement |
| `AGT-xxx` | Agent Requirement |
| `FBK-xxx` | Feedback Requirement |
| `CTX-xxx` | Context Requirement |
| `VAL-xxx` | Validation Requirement |
| `SCM-xxx` | Source Control Integration Requirement |
| `LRT-xxx` | Local Runtime Requirement |
| `SEC-xxx` | 安全 / 隔离边界 Requirement（跨 Tenant/Repository/Worktree Leakage 防护，见第 16 章） |
| `WI-xxx` | WorkItem 属性 Requirement（Labels / Components 等 WorkItem 字段语义，§8.1） |
| `RVW-xxx` | Review Requirement（自审 / 交叉审核 / Agent-Assisted Review，第 27.4-27.5 章，per brainstorming 线程 B） |
| `DSG-xxx` | Design Artifact Requirement（设计书生命周期与批准 Guard，第 8.3 章，per brainstorming 线程 C） |
| `TST-xxx` | Test Level Requirement（単体/結合/総合/受入 Level 维度，第 27.6 章，per brainstorming 线程 C） |
| `OPS-xxx` | Incident Record Requirement（生产事件追溯，第 29.1 章，per brainstorming 线程 C） |
| `WTG-xxx` | 渡口 Worktree 群组 Requirement（Worktree 顶层索引、同级应用与群组上下文，第 50 章） |
| `TCI-xxx` | Task Card / CLI Requirement（任务卡、受控 CLI 会话与运行时绑定，第 50 章） |
| `CAN-xxx` | Worktree 群组 Canvas Requirement（Canvas 与任务、Agent、外部任务系统 类对象互操作，第 50 章） |
| `CHAT-xxx` | 范围化底栏聊天 Requirement（`GLOBAL` / `WORKTREE` 选择与审计，第 50 章） |
| `PLG-xxx` | Group App Plugin Requirement（插件声明、群组启用与热插拔，第 50 章） |
| `LGS-xxx` | LangGraph Scope Requirement（L0/L1 在群组范围内的编排边界，第 50 章） |

### 41.2 关键 P0 Requirement 登记表（§63）

| ID | 内容 | 对应章节 | 对应 Architecture Obligation |
|---|---|---|---|
| WT-001 | 系统必须能够注册并跟踪与 WorkItem 关联的 Worktree | 第 22.1 章 | ARCH-OBL-DEV-001 |
| WT-002 | 系统必须能够区分 Worktree Server Metadata 与 Local Observed State | 第 22.1、23.3 章 | ARCH-OBL-DEV-006 |
| WT-003 | 系统必须能够查看多个 Worktree 的开发状态 | 第 22.3 章 | ARCH-OBL-DEV-001 |
| AGT-001 | 系统必须将 AgentSession 与 Worktree 关联 | 第 24.1 章 | ARCH-OBL-DEV-001 |
| AGT-002 | 系统不得允许 Agent 越过授权 Worktree 执行受保护修改 | 第 24.3-24.4 章 | ARCH-OBL-DEV-001 |
| FBK-001 | 用户必须能够向 WorkItem/File/Symbol/Diff/Test 等目标发送结构化 Feedback | 第 25.1 章 | ARCH-OBL-DEV-002 |
| WF-003 | WorkItem 状态转换必须可配置 Guard（角色/Validation/Approval），由 Application/Authorization 层强制执行 | 第 8.2 章 | ARCH-OBL-DEV-001/002 |
| FBK-002 | 系统必须能够追踪 Feedback 是否被 Agent 消费、应用和验证 | 第 25.3 章 | ARCH-OBL-DEV-002 |
| CTX-001 | 系统必须能够根据任务自动生成 Context Packet | 第 26.1 章 | ARCH-OBL-DEV-002 |
| CTX-002 | Context Packet 必须保留来源追踪信息 | 第 26.3 章 | ARCH-OBL-DEV-002 |
| VAL-001 | Agent 完成状态不能仅以 Agent 自我报告作为依据 | 第 27.3 章 | ARCH-OBL-DEV-005 |
| RVW-001 | 系统必须在 Worktree 进入 `READY_FOR_REVIEW` 前提供 Self-Review Checklist Gate | 第 22.7、27.4-27.5 章 | ARCH-OBL-DEV-005/007 |
| RVW-002 | 系统必须支持 Reviewer ≠ Author 的 Cross-Review 指派与 Approve/RequestChanges/Reject 决策记录 | 第 27.4-27.5 章 | ARCH-OBL-DEV-007 |
| SCM-001 | GitHub / GitLab 必须通过统一 SCM Adapter 接入 | 第 19.1 章 | ARCH-OBL-DEV-003 |
| LRT-001 | Local Runtime 必须经过身份认证和设备授权 | 第 23.2 章 | ARCH-OBL-DEV-004 |
| LRT-002 | SaaS 不得获得任意本地 Shell 执行能力 | 第 23.2 章 | ARCH-OBL-DEV-004 |
| SEC-xxx | 必须防止 Cross-Tenant / Cross-Repository / Cross-Worktree Context Leakage | 第 16、28.3、34 章 | ARCH-OBL-DEV-001/002 |
| DSG-001 | 系统必须支持为 WorkItem 关联 0..N 个 DesignArtifact，并跟踪独立 Status 与 Version 历史 | 第 8.3 章 | ARCH-OBL-DEV-001 |
| DSG-002 | 系统必须支持将"关联 DesignArtifact 全部 APPROVED"设为既有 WorkItem 状态转换 Guard 的前置条件 | 第 8.2、8.3 章 | ARCH-OBL-DEV-001 |
| TST-001 | 系统必须支持 ValidationResult 携带 Level 字段（単体/結合/総合/受入），并按 Level 聚合测试覆盖 | 第 27.6 章 | ARCH-OBL-DEV-005 |
| OPS-001 | 系统必须支持登记 IncidentRecord 并关联到修复 WorkItem，追溯"生产问题 → 根因 ChangeSet → 修复 → 验证证据" | 第 29.1 章 | ARCH-OBL-DEV-002/005 |
| WTG-001 | 用户选择 Project 后，左侧依次展现 Engineering Run、其 Worktree 与 Worktree 下的本地 Branch 投影叶；见第 50.1-50.2 章 | ARCH-OBL-GRP-001 |
| WTG-002 | 点击 Run Worktree 后显示共享 Run Context 的 Inbox、Task Card、Canvas、Workflow、BI/Benchmark 与 Plugin Apps；见第 50.2-50.3 章 | ARCH-OBL-GRP-001/ARCH-OBL-DEV-001 |
| WTG-006 | Project Worktree Index 与 Engineering Run Shell 可分别访问；canonical Run deep link 为 `/projects/{project_id}/runs/{engineering_run_id}/worktrees/{worktree_id}?tab={app_id}`；旧含 `branch_id` 的路径仅作兼容重定向；忽略旧 Branch 路径参数，由目标 canonical 路由重解析并授权 Project/Run/Worktree/Branch grants；Index 不得被通用任务列表替代 | 第 50.1-50.2 章 | ARCH-OBL-GRP-001 |
| WTG-010 | Worktree Index 分开呈现当前 Git lock observation 与持久化 lock 标记；unknown 不得通过 cleanup guard | 第 50.1、50.3、50.8 章 | ARCH-OBL-GRP-001 |
| WTG-022 | Project Index 与 Run directory projection 禁止泄露主机 checkout path；解析只在受信任 Host/Repository capability 内进行 | 第 50.1、50.3、50.8 章 | ARCH-OBL-GRP-001 |
| WTG-026 | Repository master、Project 授权关联、可空 Run binding 与可信 Host root registration 分属明确 owner；候选可见不代表 Run 已绑定 | §50.3.4、§50.8AV | AC-WTG-013 |
| WTG-027 | Project 可关联 0..N 个 Repository；解绑前进入 retiring、冻结新增引用，Run/Worktree owners 各自迁移或显式退役并给出幂等回执，全部成功且活动引用对账为零后 Project owner 才能最终解绑 | §50.3.4 | AC-WTG-014 |
| WTG-011 | Project Worktree Index 必须以 `project:read` + 当前 membership 查询脱敏的已绑定 Repository 清单（仅 ID/name/default branch，不含 URL/路径），并提供授权候选发现、创建与导入；仅接受 Project 已绑定 repository_id、经过 Git ref 校验的 branch/base_ref 或可信 Host Runtime opaque candidate_id；拒绝客户端路径、仓库 URL 和 Git 命令；副作用前重验 membership 与 Project-Repository binding，以 Idempotency-Key/correlation_id 幂等持久化 operation、Worktree projection、Audit/Outbox 后返回 202；缺少 provider 返回 503；Index UI 不得回退本地 seed，须验证 Project/Repository/candidate/receipt 关联并在受理后刷新 Index | 第 50.3.1 章 | ARCH-OBL-GRP-001 |
| TCI-001 | 任务管理视图与 Engineering Run 下直接访问的 Task Card 必须共用 Run-scoped WorkItem 事实源；见第 50.3 章 | ARCH-OBL-GRP-001 |
| TCI-002 | 任务卡必须能够在已授权的关联 Worktree 中打开受控交互式 PTY CLI 会话，并将会话、命令结果与审计关联回任务卡 | 第 50.4 章 | ARCH-OBL-DEV-004/ARCH-OBL-GRP-001 |
| TCI-006 | Task Card review gate 必须使用版本化、幂等且可审计的请求/通过/驳回命令，只有非提交者评审通过后才可完成 | 第 50.3 章 | ARCH-OBL-GRP-001 |
| TCI-007 | Task CLI 执行 grant 必须由受信任 API 私钥签发并带 key id；Local Runtime 只配置 issuer 公钥、验签后仍需重验当前 ACL 与 Runtime 状态，再消费单次 nonce | 第 50.4 章 | ARCH-OBL-DEV-004/ARCH-OBL-GRP-001 |
| TCI-008 | Task CLI Session start 必须由 Bearer-authenticated Group API 验证当前 Project/Worktree/Task、claimant、lifecycle version、Runtime binding 与 `agent_session:start` scope，再委托具备实时授权复验、grant 与 sandbox spawn 能力的 Local Runtime provisioner；缺少 provisioner 时 fail closed | 第 50.4 章 | ARCH-OBL-DEV-004/ARCH-OBL-GRP-001 |
| TCI-009 | Task CLI 必须经交互 PTY 提供受限 stdin、resize、原始输出字节与退出状态；attachment 建立前输出由有界 FIFO 缓冲并以背压防止静默丢失；manager 关闭时终止所拥有的子进程；从空环境启动并仅注入获批配置；PTY 不能代替 OS sandbox | 第 50.4 章 | ARCH-OBL-DEV-004/ARCH-OBL-GRP-001 |
| TCI-010 | Task Card UI 必须通过当前 Bearer 会话发起版本化、幂等 Session start；ticket 仅保存在页面内存并单次用于首帧授权；Hello 前禁用终端输入；输出绑定 session pane；断线不得复用已消费 ticket，重连只能使用服务端新签发的 ticket | 第 50.4 章 | ARCH-OBL-DEV-004/ARCH-OBL-GRP-001 |
| TCI-012 | Task Card 必须能够在页面刷新后通过受授权的 Worktree/Task-scoped Session 列表重新发现最近会话；列表返回有界脱敏状态且不含旧 ticket/终端输出，每次列表与恢复操作都重验当前 membership、canonical Task/Worktree 和 Runtime 绑定 | 第 50.4 章 | ARCH-OBL-DEV-004/ARCH-OBL-GRP-001 |
| TCI-013 | Task Contract 必须按版本保存 goal、scope、dependencies 与 acceptance criteria；每次 TaskExecutionRun 固定引用该版本并保存创建时的 input/acceptance snapshot | 第 50.8 章 | ARCH-OBL-GRP-001 |
| TCI-014 | 每次真实 Task 执行尝试必须有独立 TaskExecutionRun；Task 可有多个 Run，Worktree 是可选历史执行上下文且不作为 Run 的父级或生命周期外键；不得与 `group_chat_run` 混用 | 第 50.8 章 | ARCH-OBL-GRP-001 |
| TCI-015 | TaskExecutionRun 必须分别记录执行器状态、Agent 声明、自动验证、人工接受/返工与集成状态；缺失数据为 unknown，actual/estimated cost 分开记录 | 第 50.8 章 | ARCH-OBL-GRP-001 |
| TCI-016 | Task Run Evidence 仅保存经过脱敏的 metadata/digest/受控 locator；禁止复制大日志、Secret、完整 transcript 或模型隐式推理，且读取须逐次经过 Project/Task ACL | 第 50.8 章 | ARCH-OBL-GRP-001 |
| CAN-001 | Canvas 必须作为 Worktree Group 内与 Task Management 同级的应用，并以实体链接关联 WorkItem、TaskCard、AgentSession 与 Worktree | 第 50.5 章 | ARCH-OBL-GRP-001/ARCH-OBL-DEV-002 |
| CAN-002 | Canvas 对任务状态、关系和自动化的写操作必须走领域命令及既有 Guard；Canvas 仅消费已提交结果 | 第 50.5 章 | ARCH-OBL-GRP-001 |
| CHAT-001 | 固定底栏聊天必须支持 `GLOBAL` 与单一 `WORKTREE` 两种范围，并将范围、目标、会话和命令写入审计与 checkpoint | 第 50.6 章 | ARCH-OBL-GRP-001 |
| CHAT-002 | `WORKTREE` 范围只能装载该群组上下文和授权工具；`GLOBAL` 写操作必须显式列出目标 Worktree | 第 50.6 章 | ARCH-OBL-GRP-001/ARCH-OBL-DEV-001 |
| CHAT-003 | 每次聊天提交必须经 Bearer actor 和 scope 授权，逐目标解析 GroupContext 与 EntityRef 范围；任何未授权目标整批拒绝，且不得向 L0 派发 | 第 50.6 章 | ARCH-OBL-GRP-001/ARCH-OBL-DEV-001 |
| CHAT-004 | GLOBAL scope 必须从当前 actor 的有效 Project membership 中发现非归档 Worktree，并以有界游标分页返回最小目标信息；发现结果不能替代提交时的实时授权 | 第 50.6 章 | ARCH-OBL-GRP-001/ARCH-OBL-DEV-001 |
| CHAT-005 | 接受的 Group Chat 请求必须原子持久化 Transcript metadata 与加密 payload、Run intent、稳定幂等 receipt、dispatch outbox 与 Audit；有效期内同 key 同 fingerprint 重放返回相同 receipt，不同 fingerprint 冲突 | 第 50.6 章 | ARCH-OBL-GRP-001/ARCH-OBL-DEV-001 |
| CHAT-006 | Chat Transcript 正文需加密、有限保留、可清理并具授权导出/删除路径，append-only metadata 不含正文 | 第 50.6 章 | REQ-SEC-001/Agent Policy |
| PLG-001 | 插件必须声明 UI surface、能力、事件订阅、权限、版本兼容性与支持范围，且只能通过稳定应用接口接入 | 第 50.7 章 | ARCH-OBL-GRP-001/ARCH-OBL-DEV-004 |
| PLG-002 | 插件必须支持可审计的注册、配置、启用、降级、排空和禁用生命周期；禁用后立即撤销能力而不删除既有业务事实 | 第 50.7 章 | ARCH-OBL-GRP-001 |
| PLG-003 | 插件产生的命令、事件和资源引用必须携带 Group Context、`correlation_id` 与 `schema_version` | 第 50.7 章 | ARCH-OBL-GRP-001 |
| PLG-004 | 插件导航只能使用当前 Worktree 的服务端授权 Registry projection | 第 50.7 章 | ARCH-OBL-GRP-001 |
| PLG-005 | Plugin Registry Master 记录必须按 tenant/worktree 隔离、保留 SCD Type 2 历史且禁止物理删除；Audit 作为 append-only Transaction | 第 50.7 章 | REQ-DATA-001/REQ-AUDIT-001 |
| LGS-001 | LangGraph L0 必须接收 `GLOBAL` / `WORKTREE` 范围；L1 TaskCard 的 checkpoint、工具调用与 Canvas/插件动作必须带 Worktree ID | 第 50.6、50.8 章 | ARCH-OBL-GRP-001 |
| LGS-002 | 跨任务、Canvas 或插件发起的编排必须经 L0、领域命令与事件执行；L1 之间不得直接通信 | 第 50.8 章 | ARCH-OBL-GRP-001 |
| LGS-003 | LangGraph checkpoint 不得成为授权凭证；服务端生成并映射 thread ID；resume、interrupt、replay 与每次 capability/tool call 重新授权，副作用命令须幂等且可审计 | 第 50.6 章 | ARCH-OBL-GRP-001/ARCH-OBL-DEV-001 |

本文档第 1-17 章新增的基础 Requirement（`REQ-TWP-xxx / REQ-WF-xxx / REQ-PLAN-xxx / REQ-COLLAB-xxx / REQ-PERM-xxx / REQ-AUTO-xxx / REQ-NOTIF-xxx / REQ-SEARCH-xxx / REQ-DATA-xxx / REQ-RT-xxx / REQ-SEC-xxx / REQ-AUDIT-xxx / REQ-WI-xxx`）与 Vibe Coding 扩展 P0 Requirement 共同构成完整 ID 登记表，下游《基本设计书》须逐项继承。

---

## 42. 核心模型图（§96）

### A. Work Management Model

```text
Tenant
↓
Workspace
↓
Project
↓
WorkItem
```

### B. Development Execution Model

```text
WorkItem
↓
DevelopmentExecution
↓
Worktree
↓
AgentSession
↓
ChangeSet
↓
Validation
↓
Feedback
```

### C. SCM Model

```text
Repository
↓
Branch
↓
Commit
↓
PR / MR
```

### D. Local Runtime Model

```text
Control Plane
↕
Runtime
↓
Repository
↓
Worktree
↓
Agent
```

### E. Traceability Model

（本图为主链简化版，完整链条含 Review Record / Design Artifact / Incident Record 分支，见 §39）

```text
(Design Artifact，可选前置，§8.3)
↓
Requirement
↓
WorkItem
↓
Worktree
↓
AgentSession
↓
Change
↓
Review Record（§27.4）
↓
Validation
↓
PR/MR
↓
(Incident Record，可选回溯分支，反向指回 WorkItem/Change/Validation，§29.1)
```

---

## 43. 系统事实优先级与冲突决策原则

### 43.1 事实来源区分（§97）

必须区分，不得混为一个 "giant status JSON"：

```text
Business Truth
Observed Runtime State
SCM Truth
AI Suggestion
Human Feedback
Validation Evidence
```

### 43.2 事实冲突优先级（§98）

发生冲突时按以下顺序处理：

```text
Business Requirement
    > Explicit Human Constraint
    > Security Policy
    > Acceptance Criteria
    > Approved Architecture Decision
    > Repository Reality
    > Validation Evidence
    > Current Worktree State
    > Agent Plan
    > Agent Suggestion
    > Historical AI Summary
```

**AI 不能因为自己的历史总结覆盖新的人工要求。**

### 43.3 最终冲突决策优先级（§104，覆盖并细化原有原则）

```text
Business Correctness
    > Tenant Isolation
    > Data Integrity
    > Security
    > Explicit Human Intent
    > Acceptance Correctness
    > Traceability
    > Availability
    > Maintainability
    > Developer Experience
    > AI Interaction Quality
    > Performance
    > Scalability
    > K8s Extensibility
    > Resource Efficiency
    > Microservices
    > Serverless
    > AI Autonomy
    > Technology Novelty
```

**AI Autonomy 永远不得凌驾于 Human Intent、Security、Data Integrity、Acceptance Criteria 之上。**

---

## 44. 架构原则总纲

### 44.1 最终架构原则（§99）

```text
WorkItem 管理 Intent。
Worktree 管理 Execution Isolation。
AgentSession 管理 AI Execution。
ChangeSet 管理代码变化。
Feedback 管理 Human Correction。
ContextPacket 管理 Agent Input。
ValidationEvidence 管理"是否真的完成"。
GitHub / GitLab 管理远端 SCM 事实。
PostgreSQL 管理平台业务事实。
Local Runtime 观察真实本地开发状态。
AI 可以修改授权 Worktree，但 AI 不得成为业务事实源。
AI Chat 是交互方式，不是系统架构中心。
Worktree Control Center 才是 Vibe Coding 的核心操作界面。
所有重要 AI Coding 行为必须能够从 Requirement 追踪到最终 Commit / PR / MR。
提高 AI Coding 品质的关键不是无限增加 Prompt，而是精准 Context + Structured Feedback + Validation。
```

### 44.2 Kubernetes Tax 纪律（§86-90，continuation of original architecture principles）

即使增加 Development / Worktree / Agent / Feedback / Context / Validation / SCM 等 Domain，它们首先仍然只是 **Domain Module**，禁止形成 `worktree-service / agent-service / feedback-service / context-service / validation-service / github-service / gitlab-service` 等七八个独立 Deployment。第一阶段继续在 `work-core` 内聚，只有出现 Scaling Boundary / Failure Boundary / Security Boundary / Runtime Boundary / Ownership Boundary 之后才拆分（§86）。

须重点观察（而非预设）以下候选是否率先形成真实拆分边界：Realtime、AI Heavy Processing、Repository Analysis、Runtime Connection、SCM Integration Worker（§87）。不得仅因名称不同就拆服务。

### 44.3 Development Context 与 Work Core 解耦原则（§85，重申）

```text
WorkItem ≠ Git Branch ≠ Worktree ≠ AgentSession
```

一个 WorkItem 可以关联 0/1/N 个 Repository 与 0/1/N 个 Worktree，保证系统仍可服务非开发项目、设计任务、运营任务、文档任务、普通项目管理。

---

## 45. 专项 Review 执行结论

按 §102 要求，Review 7-10 的发现已直接修正进入正文对应章节，不另设独立评审日志。执行摘要如下：

| Review | 检查重点 | 落实位置 |
|---|---|---|
| Review 7 — Vibe Coding Product Review | Worktree 一等公民、多 Agent 可观察性、Feedback Inbox、Feedback 精准绑定、AI Session 与 Worktree 强关联、"为什么这么改"可追溯、Intervention Queue | 第 22、24、25 章 |
| Review 8 — Context Engineering Review | 不依赖无限增长 Chat History、Context Provenance、Decision 独立管理、Feedback 进入下一次 Context、Token Budget、避免无关代码进入 Context | 第 26 章 |
| Review 9 — Agent Security Review | Agent 越权访问、跨 Worktree 修改、Secret 越权读取、Repository Prompt Injection、Local Runtime 是否形成 Remote Shell、AI Provider 数据边界 | 第 23.2、24.3-24.4、28.3-28.4、34 章 |
| Review 10 — Development Runtime Review | Runtime Offline、Worktree State Stale、Agent Crash、Git Rebase、Repository Move、Daemon Version 不一致、重新连接 Reconcile | 第 22.6、23.3-23.5 章 |

---

## 46. 决策表

### A. MVP Must Have — 见第 30.2 章
### B. V1 Should Have — 见第 30.3 章
### C. V2 Candidates — 见第 30.4 章
### D. Future Architecture — 见第 30.5 章
### E. Explicit Non-Goals — 见第 30.6 章
### F. Top 10 Product Decisions

| # | 决策 |
|---|---|
| 1 | Worktree 提升为一级领域对象，而非 Repository 附属字段 |
| 2 | Worktree Status 与 WorkItem Status 分离建模 |
| 3 | Feedback 结构化为一级领域对象，不做普通 Comment |
| 4 | Context Compiler 作为确定性/半确定性系统能力，独立于 LLM |
| 5 | AI Task 作为正式 WorkItem 类型，受 Acceptance Criteria 与 Agent Policy 约束 |
| 6 | Worktree Control Center 成为产品主入口之一，与 Board/Backlog/Sprint 并列 |
| 7 | Feedback Inbox + Intervention Queue 作为人机协作核心工作台 |
| 8 | Agent 完成判定必须经过 Validation Evidence，禁止自我报告 |
| 9 | 敏捷规划闭环精简为 Backlog → Sprint → Board(含 Gantt) → Burndown |
| 10 | 甘特图作为 Board 的排期视图变体接入，不建独立子系统 |

### G. Top 10 Architecture Decisions

| # | 决策 |
|---|---|
| 1 | 保持 Rust Modular Monolith，新增 Domain 以 crate 形式内聚于 work-core |
| 2 | Local Runtime 独立于 Kubernetes Application Workload 计数之外 |
| 3 | PostgreSQL 继续作为唯一 System of Record |
| 4 | Observed State 与 Business State 分离存储与治理 |
| 5 | SCM 通过统一 Adapter 接入，Domain 层禁止厂商对象 |
| 6 | Agent 通过统一 Agent Port/Adapter 接入，不绑定单一厂商 |
| 7 | Event Bus 仅用于外围解耦，不拆解核心业务事务 |
| 8 | 大型二进制/Transcript 数据评估 Object Storage 而非 PostgreSQL 热表 |
| 9 | Worktree Reconciliation 采用应用层同步，不引入 K8s-style Controller |
| 10 | Serverless/KEDA 仅在真实负载证明后引入 |

### H. Top 10 SaaS Risks — 见第 33 章 RISK-016~030 及原有 RISK-001~015（待核对）
### I. Top 10 Kubernetes Risks — 沿用原文档 Kubernetes Risk 登记表（未在本仓库中提供，待核对）
### J. Top 10 Open Issues

| # | Open Issue |
|---|---|
| 1 | 原《Kubernetes-native 工作管理 SaaS 要件定义》文档未能在本仓库定位，第 1-17、31-33、44.2 章部分内容为重新编写，需与原文档核对一致性 |
| 2 | Symbol-level Conflict Detection 的具体分析粒度与性能边界待 PoC 验证（POC-025） |
| 3 | Context Compiler 的 Token Budget 具体阈值待真实数据校准（TBD-MEASURE） |
| 4 | Local Runtime 与 SaaS Control Plane 之间的 Reconciliation 协议细节待 ADR-020 确定 |
| 5 | Agent Vendor 数量增长后 Agent Port 抽象是否足够，需在 V1 阶段复审 |

### K. Top 10 Vibe Coding Decisions

| # | 决策 |
|---|---|
| 1 | 系统同时承担 planning/board / SCM Integration / AI Worktree Control Plane 三种职责，且不合并 Domain |
| 2 | Development Execution 作为 WorkItem 与代码环境之间的聚合层 |
| 3 | 1 WorkItem → N Worktree，1 Worktree → N AgentSession，1 AgentSession → 1 Active Worktree（默认） |
| 4 | ChangeSet 不等于 Git Diff，需承载 Files/Symbols/Risk Signals 等结构化信息 |
| 5 | Symbol-level Context 逐步演进，MVP 不强制完整 IDE Compiler Database |
| 6 | AI Completion 判定必须经过 Validation → Acceptance Coverage → Feedback Resolution → Human/Policy Gate |
| 7 | Human-in-the-loop 按动作分级授权（Analyze/Suggest 自动，Commit/Push/Merge 受策略或保护控制） |
| 8 | Multi-Agent 并行以 Visibility/Isolation/Feedback/Context/Validation 为 MVP 边界，不做 Agent Swarm |
| 9 | Agent Handoff 依赖结构化 Handoff Context Packet，而非全量聊天记录 |
| 10 | Human-to-Agent Parallelism 以降低认知负担为目标，而非最大化并发 Agent 数量 |

### L. Top 10 Worktree Risks

| # | 风险 |
|---|---|
| 1 | Worktree Conflict Explosion（RISK-028） |
| 2 | Stale Worktree State（RISK-022） |
| 3 | Agent Escapes Worktree Scope（RISK-017） |
| 4 | Worktree Isolation 失效导致跨 Worktree 数据污染（第 22.5 章） |
| 5 | Local Runtime Compromise 导致 Worktree 被篡改（RISK-016） |
| 6 | Git Rebase / Force Push 导致 Worktree 与远端分叉（第 23.5 章） |
| 7 | Agent Session State Divergence（RISK-023） |
| 8 | Worktree Reconciliation 缺失导致 Desired/Observed State 永久不一致 |
| 9 | Worktree Heatmap 数据滞后导致冲突预警失效 |
| 10 | Local Runtime Version Fragmentation 导致 Worktree 行为不一致（RISK-029） |

### M. Top 10 Agent Security Risks

| # | 风险 |
|---|---|
| 1 | Malicious Repository Prompt Injection（第 34 章） |
| 2 | Agent Credential Exfiltration（RISK-018） |
| 3 | Cross-Worktree Context Leakage（RISK-019） |
| 4 | Cross-Repository Context Leakage（RISK-020） |
| 5 | Cross-Tenant AI Context Leakage（第 34 章） |
| 6 | Agent Unauthorized Command Execution（第 34 章） |
| 7 | Compromised Local Runtime 形成事实上的 Remote Shell（第 34 章） |
| 8 | Fake Validation Result 被 Agent 伪造或误报（第 34 章） |
| 9 | Malicious GitHub/GitLab Webhook 触发未授权操作（第 34 章） |
| 10 | Agent Vendor Lock-in 导致安全策略无法统一执行（RISK-030） |

### N. Top 10 Context Engineering Decisions

| # | 决策 |
|---|---|
| 1 | Context Packet 目标为 Minimum Sufficient Context，而非 Maximum Context |
| 2 | Context Provenance 强制要求，禁止 "AI Memory Blob" |
| 3 | Decision Memory 独立于 Chat History 管理，支持 Supersede/Invalidate |
| 4 | Context Priority 分级（P0 Explicit Human Constraint 最高） |
| 5 | Context Compiler 优先使用 Active Decision 而非完整聊天历史 |
| 6 | Handoff Context Packet 替代全量聊天记录传递给下一个 Agent |
| 7 | Symbol-level Context 逐步演进，不一次性引入 Graph Database |
| 8 | Context Cost 纳入 Planning Assistance 指标 |
| 9 | Context Efficiency 观测 Relevant Context Ratio / Repeated Context Ratio 而非单纯扩大 Context Window |
| 10 | 敏感 Context（Prompt/Code）遵循 AI Content Retention Policy，不默认进入普通日志 |

### O. Top 10 Human Feedback Design Decisions

| # | 决策 |
|---|---|
| 1 | Feedback Target 覆盖 WorkItem 到 Diff Hunk 的全粒度对象 |
| 2 | Feedback 必须包含 Expected/Preserve/Prohibit 结构化字段 |
| 3 | Feedback Type 覆盖 Fix/Preserve/Refactor/Reject/Question/Constraint 等语义 |
| 4 | Feedback 状态机（OPEN→ACKNOWLEDGED→APPLIED→VERIFIED/REJECTED/SUPERSEDED）强制追踪消费情况 |
| 5 | 从结构化 Feedback 生成高密度、低歧义、低 Token 的 Agent Instruction |
| 6 | Feedback Inbox 聚合多来源待处理项，避免用户逐个进入 Agent Chat |
| 7 | Intervention Queue 按 P0-P3 优先级呈现需要人工介入的事项 |
| 8 | Chat 中的重要规则可提升为 Structured Feedback / Decision，防止淹没在聊天历史中 |
| 9 | Feedback Efficiency Metric（Precision/Fix Ratio/Repetition/Rejection/Reopen）纳入产品度量 |
| 10 | Feedback Resolution Rate 作为 Product Success Criteria 之一 |

---

## 47. 下一阶段输入清单（《基本设计书》阶段建议输入）

本要件定义书完成后停止，**不进入生产代码编写，不将要求偷换为技术实现**（§105）。下一阶段《基本设计书（基本設計書）》必须继承以下产出：

```text
Requirement ID（第 41 章登记表，含 REQ-xxx / DEV-xxx / WT-xxx / AGT-xxx / FBK-xxx / CTX-xxx / VAL-xxx / SCM-xxx / LRT-xxx / SEC-xxx / RVW-xxx / DSG-xxx / TST-xxx / OPS-xxx）
Architecture Obligation（第 35 章 ARCH-OBL-DEV-001~007，及原有 ARCH-OBL 登记表）
ADR Candidate（第 32 章）
PoC Result（第 31 章，需在基本设计前实际执行并记录结果）
Risk（第 33 章）
Open Issue（第 46 章 决策表 J）
Security Boundary（第 16、23.2、34 章）
Domain Boundary（第 6 章）
Worktree Lifecycle（第 22.2 章）
Agent Policy（第 24.3 章）
Feedback Model（第 25 章）
Context Model（第 26 章）
Validation Model（第 27 章，含 Review Record 第 27.4-27.5 章、Test Level 第 27.6 章）
SCM Integration Contract（第 18-19 章）
Design Artifact Model（第 8.3 章，含批准 Guard 与 ReviewRecord 挂接关系）
Incident Record Model（第 29.1 章，须与 §30.6 Non-Goals 边界声明一并继承）
```

《基本设计书》阶段建议输入清单还应包括：Persona 与 Use Case 清单（第 3、36 章）、Acceptance Criteria 示例集（第 37 章）、Traceability Model（第 39 章）、决策表 A-O（第 46 章）、以及本文档第 0 章列出的与原文档待核对项。

---

*文档结束。本文档为要件定义阶段产出，后续团队据此继续制作基本設計 / 外部設計 / 内部設計 / API Design / Data Design / Security Design / Runtime Design / Integration Design / AI・Agent Design / Test Design / Operation Design。*


## 48. Architecture Agent Graph Viewer 要件 (per ADR-0041 v0.1, 2026-09-02 拍板)

> **追加日**: 2026-09-02
> **改訂人**: 架构师 (Mavis 接手 agent per DEC-008) — Mavis 接手代签
> **依据**: [ADR-0041-arch-agent-graph-viewer v0.1](../architecture/2026-08-26-upgrade/adr/0041-arch-agent-graph-viewer.md) + [ARCH-AGENT-GRAPH-001-REPORT v0.1](../reports/ARCH-AGENT-GRAPH-001-REPORT.md)
> **ステータス**: Phase 1 完了 (frontend 契約 + MSW mock 実裝), Phase 2/3 は token 拍板待ち

> **dual-use 提醒 (per AGENTS.md §5 + 2026-08-31 22:45 JST Q1-D 拍板)**: 本節で扱う "25 domain 節点" は Star 倉 22 `domain-*` crate DDD bounded context の投影, **RGS 5 域 (player/economy/match/social/admin) とは非対応**。5 域は RGS 倉歴史治理命名, 業務子域↔DDD マッピングは構築しない。

### 48.1 背景・動機 (per 2026-09-02 00:33 JST)

Star 倉 22 `domain-*` crate (per ADR-0040) + 25 MRU (per api-design.md §2.1) が複雑に連携し, 業務者が「ある WorkItem がシステム全体のアーキテクチャのどこに位置するか」を把握することが困難。Kanban カードから 1 クリックで cypher 図を表示し, 1-hop 隣人ノードとエッジを高亮, 2-hop code-side は 20% opacity で弱化する。

### 48.2 業務要件 (5 件)

#### REQ-ARCH-001: Kanban カードに Arch ボタン必須

- **業務価値**: 業務者がタスクから即座にシステム全体での位置関係を把握
- **要件**:
  - Kanban カードに 🕸 Arch icon ボタン (lucide Network) を第 4 行 (priority + assignee) 旁に配置
  - クリック → `e.stopPropagation()` で既存 onClick (router.push) を抑止, 父組件が ArchGraphModal を弹起
  - onArchClick prop を受け取った時のみボタン表示 (optional)
  - title="View architecture context (cypher graph)" 必須
- **AC**:
  - AC-1: アーキテクトが Kanban カードで 🕸 Arch 按钮を確認できる
  - AC-2: クリックで modal が弹起, 既存跳详情動作と干渉しない
  - AC-3: ボタン未传递 (no onArchClick) の場合, ボタン非表示
- **守門**: 守門 #1 禁回溯叙事 / 守門 #11 缺标比错标 / 守門 #12 文档治理

#### REQ-ARCH-002: ArchGraphModal 1-hop 高亮

- **業務価値**: 該当タスクがシステムのどこに位置するかを視覚的に把握
- **要件**:
  - Modal 80vw × 80vh, 中央, z-50
  - 3 endpoint 调用: `POST /api/graph/ensure-fresh` → 200/202 → `POST /api/graph/cypher` fallback
  - 描画 library: cytoscape.js 3.x + cose-bilkent 4.x レイアウト
  - **高亮规则 (per ADR-0041 §2.3.3)**:
    - 現 work_item ノード: cyan #00f0ff 64px 太枠 (主色)
    - 1-hop 隣人ノード: kind 別既定色 (11 種), 48px
    - 1-hop エッジ: cyan 2px solid
    - 2-hop code-side ノード: 20% opacity (cratemodule / symbol のみ)
    - 2-hop エッジ: gray #475569 1px dotted 30% opacity
- **AC**:
  - AC-1: Modal 表示後 1 秒以内に cytoscape 描画完了
  - AC-2: 現 work_item ノードが他ノードと視覚的に区別できる (cyan + 64px)
  - AC-3: 1-hop 隣人ノード (最大 11 種) が全て描画される
  - AC-4: 2-hop コード側 (cratemodule / symbol) は 20% opacity で弱化
- **守門**: 守門 #7 0 unsafe (TypeScript strict) / 守門 #14 tc-skip 不滥用

#### REQ-ARCH-003: 冪等 (idempotency) 必須

- **業務価値**: 同一 work_item への反復操作で DB に重複書込しない
- **要件**:
  - **fingerprint = sha256(work_item_id + worktree_branch + worktree_sha + source + project_id)** で冪等キー
  - fingerprint 命中 → agent 起動 skip, 既存 graph 返却 (200 fresh)
  - fingerprint 不一致 → agent 起動, 完了後 fingerprint 記録
  - LLM 出力 deterministic: `temperature=0`, `top_p=0.1`, `seed=work_item_id.hash()`
  - 書込は Cypher `MERGE ... ON MATCH SET ... ON CREATE SET ...` (重複書込防止)
- **AC**:
  - AC-1: 同一 fingerprint で 2 回連続 ensure-fresh → 2 回目 agent 起動 skip, < 200ms
  - AC-2: worktree_sha 変化 → fingerprint 変化 → agent 起動
  - AC-3: 同 work_item_id で 5 人同時クリック → 1 回 agent 起動, 残り 4 人は同じ結果
- **守門**: 守門 #5 環境変数安全 / 守門 #12 文档治理

#### REQ-ARCH-004: 排他 (mutex) 必須

- **業務価値**: 多人同時アクセスで memgraph の書込が衝突しない
- **要件**:
  - per-work_item_id advisory lock (Postgres `pg_try_advisory_xact_lock(work_item_id_hash)`) 5 分 TTL
  - 補完: Redis `SETNX graph:lock:{work_item_id} 1 EX 300` (任意, Phase 2+)
  - in-process coalesce: `pending[work_item_id] = oneshot::Receiver` で同期待ち
  - lock 取得失敗 → 202 Accepted + `Retry-After: 3s`, frontend 30s polling
  - agent 失敗 / cancelled → lock 即解放 (advisory_xact は transaction end)
- **AC**:
  - AC-1: 2 人が同時に同一 work_item を ensure-fresh → 1 人は 200 fresh, もう 1 人は 202 running + retry_after_ms=3000
  - AC-2: 30s 以内に 2 人目も 200 fresh 取得
  - AC-3: agent 失敗時 lock 解放確認 (advisory lock のトランザクション commit/rollback)
  - AC-4: 5 分 TTL 超過 → 自動解放, 別ユーザー取得可能
- **守門**: 守門 #9 子代理实证 / 守門 #10 代签規則

#### REQ-ARCH-005: データ源双支持 (local | git)

- **業務価値**: ローカル開発 + CI/マルチユーザー環境の両方で動作
- **要件**:
  - `source: "local"` | `"git"` 2 値
  - **local**: 当該 worktree の作業ディレクトリを直接走査 (Phase 2 で実装, Phase 1 mock のみ)
  - **git**: git remote URL + branch + commit SHA を libgit2 で clone, ephemeral directory で走査
  - フロントデフォルト: `ActorContext.local_runtime_id` 存在時 `"local"`, なければ `"git"`
- **AC**:
  - AC-1: source=local で 1 ワークツリー走査, AST 抽出, LLM 推断, memgraph 書込完了
  - AC-2: source=git で remote URL + branch + SHA 指定, clone + 走査 + 書込完了
  - AC-3: source 不正値 → 400 invalid_payload
- **守門**: 守門 #6 PowerShell only / 守門 #8 不沿用历史叙事

### 48.3 データ要件 (DB 三類横展開, per 2026-09-01 18:30 JST 拍板)

| 物理名 | 論理名 | 種別 | 概要 |
|---|---|---|---|
| `graph.graph_node` | グラフノード | **Master (M)** | SCD Type 2, 物理削除禁止, 25 kind union |
| `graph.graph_edge` | グラフエッジ | **Master (M)** | SCD Type 2, source/target 両 FK 必須, 24 kind union |
| `graph.graph_fingerprint` | 指紋監査ログ | **Transaction (T)** | append-only, 物理削除禁止, 90 日 TTL |

> Work (W) 類なし: 短 TTL データは `agent.agent_session` で扱う, 物理削除 + タイマー失効

詳細: [data-design/ipa-detail/tables/graph_graph_node.md](../data-design/ipa-detail/tables/graph_graph_node.md) (T-NEW-001) / `graph_graph_edge.md` (T-NEW-002) / `graph_graph_fingerprint.md` (T-NEW-003)

### 48.4 インターフェース要件

- `POST /api/graph/ensure-fresh`: 冪等+排他 trigger (per REQ-ARCH-003, REQ-ARCH-004)
- `POST /api/graph/cypher`: 1-hop 問合せ (max_hop=1 or 2)
- `GET /api/graph/health`: memgraph + agent_runtime 健全性

詳細: [architecture/2026-08-26-upgrade/spec/agent-api/arch-agent-graph-viewer.md §2](../architecture/2026-08-26-upgrade/spec/agent-api/arch-agent-graph-viewer.md) (詳細設計 11 段)

### 48.5 セキュリティ・テナント要件

- **13 類 tenant_id 必帯** (per REQ-SEC-001): 3 表全て RLS 13 類ポリシー強制
- **JWT 検証**: API Gateway (per ADR-0027 STAR IDE Gateway) で全 request 検証
- **LLM Secret**: Phase 2 で `agent.credential_broker` (per REQ-SEC-004)
- **PII 排除**: ノード properties に email 含めない, display_name のみ
- **AI Audit**: `graph_fingerprint` 記録全実行, per REQ-AUDIT-002 17 問遵守

### 48.6 非目標 (per 缺标比错标, 守門 #11)

| # | 非目標 | 理由 | 計画 |
|---|---|---|---|
| NG-001 | IDE ジャンプ (node click 遷移) | Phase 1 は in-modal 描画のみ | Phase 2+ |
| NG-002 | git push webhook 自動再生成 | webhook 統合は別途 work | Phase 3+ |
| NG-003 | マルチ monorepo 跨倉分析 | 単倉前提 | Phase 3+ |
| NG-004 | ノード/辺手動編集 (DB 書込) | Phase 1 read-only | Phase 2+ |
| NG-005 | export PNG / SVG / JSON | 単 modal 内表示のみ | Phase 2+ |
| NG-006 | 実 memgraph 接続 | Phase 1 MSW mock, Phase 2 advisory lock + fingerprint のみ, Phase 3 で Bolt/HTTP 接続 | Phase 3 |

### 48.7 既知の缺口 (per 缺标比错标, 守門 #11)

- 1% random 202 パス (mock 動作確認) — 確率低, 100 リクエスト中 1 回
- `useStore.actorContext` 不存在 → Phase 1 fallback で `workItem.tenant_id` 使用
- cytoscape-cose-bilkent 公式 d.ts なし → 自作 `cytoscape-ext.d.ts` 兜底
- Worktree 状態変化 webhook → Phase 3+ 自動再生成未実装
- Symbol 詳細 (file/line/snippet) → Phase 2+ 节点 click 遷移先未実装

### 48.8 段階計画 (per ADR-0041 §3)

| Phase | 内容 | token 予算 | 状態 |
|---|---|---|---|
| 1 | フロント契約 + MSW mock 実装 | 1.0M | **🟢 完了** (per ARCH-AGENT-GRAPH-001-REPORT v0.1) |
| 2 | backend LLM worker (`crates/star-graph-agent/`) + 冪等 advisory lock + agent-runtime 14 状態機統合 | 4.8M | ⏳ P3-B 拍板待ち |
| 3 | 実 memgraph 例 (Bolt/HTTP) + 25 domain schema + インデックス + バックアップ | 2.0M | ⏳ Phase 2 完了後 |
| **計** | | **7.8M** | (per STAR-OLU-001 v0.1 1 SRE·週 = 1.2M, 約 6.5 週) |

### 48.9 受け入れ基準 (Acceptance Criteria 集約)

- AC-ARCH-1: REQ-ARCH-001/002/003/004/005 全 5 件が unit test + integration test で pass
- AC-ARCH-2: tsc --noEmit 0 错, vitest 320+/320+ pass (per Phase 1 実續)
- AC-ARCH-3: 13 類 RLS 13 類ポリシー強制 (Phase 3 検証)
- AC-ARCH-4: 並走 100 work_item で lock 競合率 < 1% (Phase 2 k6 検証)
- AC-ARCH-5: P95 latency < 1s (fingerprint 命中), P95 < 60s (agent 起動含む)

### 48.10 トレーサビリティ

- 一次出典: ADR-0041 v0.1
- 詳細設計: spec/agent-api/arch-agent-graph-viewer.md v0.1 (11 段)
- データ設計: data-design/ipa-detail/tables/graph_*.md (3 表 T-NEW-001/002/003)
- Phase 1 報告: docs/reports/ARCH-AGENT-GRAPH-001-REPORT.md v0.1 (7 段)
- 関連要件: REQ-SEC-001 (13 類), REQ-AUDIT-002 (17 問), REQ-DATA-001/002/003
- 関連 ADR: ADR-0027 (STAR IDE Gateway), ADR-0030 (Lease+Heartbeat+Resume)

### 48.11 段階要件 (MVP / V1 / V2 / Future)

| 段階 | 含める | 除外 |
|---|---|---|
| MVP (Phase 1) | フロント契約 + MSW mock | 実 memgraph, LLM agent |
| V1 (Phase 2) | LLM worker + 冪等 + 排他 | 実 memgraph 接続, export, IDE ジャンプ |
| V2 (Phase 3) | 実 memgraph + 25 schema + バックアップ | git push webhook, 跨倉分析 |
| Future | webhook 自動再生成 + export + マルチ monorepo + 跨 tenant 共有 | (per NG-001~006 段階拡張) |

---

*本節 §48 は arch-agent-graph-viewer 機能追加 (2026-09-02 02:10 JST Ulysses "需求和基本设计, 詳細设计 補完" 発令) による。*


## 49. Onboarding (First-Run) 要件 (per ADR-0042 v0.1, 2026-09-02 08:01 JST 拍板)

> **追加日**: 2026-09-02
> **修订人**: 架构师 (Mavis 接手 agent per DEC-008) — Mavis 接手代签
> **依据**: [ADR-0042-onboarding-first-run v0.1](../architecture/2026-08-26-upgrade/adr/0042-onboarding-first-run.md) + [commit `a54c79d` OnboardingGuard 实现](../.git)
> **ステータス**: Phase 1 完了 (frontend contract + 3 探测器 + 5 retry mock, per 8/1 08:14 JST 11/11 vitest pass), Phase 2 等 P3-B 拍板

### 49.1 背景・動機 (per 2026-09-02 07:58 JST)

ユーザーは初回起動時, 既に存在する LLM API key 凭证 (localStorage / env-var-hint / IDE 残留) を **自動識別** したい。**手動で 1 つ 1 つ入力** するのは摩擦が高い。識別出来后, ユーザーエージェントを選んで **関連付け**, 失敗したら **自動 5 回リトライ**, 最終的に失敗したら **解决步骤をユーザーに提示** + **audit log 記録** すべき。

既存 `AgentSettingsModal` (per commit `cb2475e`) は **能動的な齿轮手動入力** のみで, **初回起動の自動オンボーディング** には対応していない。

### 49.2 業務要件 (5 件)

#### REQ-ONB-001: 初回起動で 3 探测を並列実行

- **業務価値**: ユーザーが既存凭证を再入力する手間を排除
- **要件**:
  - アプリ起動時 (SettingsProvider init / mount) に 3 探测を並列実行
  - localStorage `star:api-keys` (既存 /settings/api-keys 保存先) をスキャン
  - env-var-hint: `process.env.NEXT_PUBLIC_*_API_KEY_HINT` の存在性のみ (値は読み取らない, 守門 #5 遵守)
  - IDE-residual: `/.vscode/settings.json` 等 5 路径を fetch (Phase 1 mock, 4xx → 空配列)
  - 検出完后, 重複排除 (provider + label 一致で最初の 1 件を残し)
- **AC**:
  - AC-1: 初回起動後 1 秒以内に 3 探测が並列完走
  - AC-2: localStorage に 3 個のキー, 検出结果は 3 件 + 重複排除正しい
  - AC-3: env-var-hint は 存在性のみで, 実値はメモリ/ログに现れない (守門 #5)
- **守門**: 守門 #1 禁回溯叙事 / 守門 #5 環境変数安全 / 守門 #11 缺标比错标 / 守門 #12 文档治理

#### REQ-ONB-002: ユーザーがエージェントを選んで関連付け

- **業務価値**: 1 つの key を複数の agent で使う or 別々に使う, ユーザー選択で柔軟
- **要件**:
  - 検出キーの一覧 (provider / label / preview / source_label) を modal に表示
  - 各 key に agent select dropdown (existing CliTab list)
  - 「暂不关联」 (skip per key) を選択可能
  - 4 必备 provider (openai / claude / gemini / minimax) を cyan chip で強調表示
  - encrypted_rust モードで保存 (per 8/1 02:49 JST 拍板 storage_opt1)
- **AC**:
  - AC-1: 3 個の key 全部に agent select が表示され, 1 件も選ばず「确认关联」できる (0 件 = ボタン disabled)
  - AC-2: 4 必备 provider は chip に "必备" マーク表示
  - AC-3: 关联选择は `cli_profile_id` + `agent_kind` + `agent_id` 3 フィールドで保存
- **守門**: 守門 #7 0 unsafe / 守門 #14 tc-skip 不滥用

#### REQ-ONB-003: 失敗時の自動 5 回リトライ (3-6-12-24-48s 指数 backoff)

- **業務価値**: 1 過性のネットワークジッタで関連付け失敗しない
- **要件**:
  - 1 過性失敗時, 指数 backoff で 5 回まで自動リトライ (3s / 6s / 12s / 24s / 48s)
  - 1 回のテストは fetch タイムアウト 10 秒
  - リトライ中, UI に attempt 数 + 次の backoff 秒数を表示
  - 5 回すべて失敗 → 自動停止, 次の REQ-ONB-004 に遷移
- **AC**:
  - AC-1: 1 過性失敗 (e.g. timeout) → 3s 後 2 回目, 6s 後 3 回目 … 48s 後 5 回目
  - AC-2: 1 回目で成功 → 1 回で停止 (リトライしない)
  - AC-3: リトライ中 UI に `attempt 2/5 · 次回リトライ 6s 後` を表示
- **守門**: 守門 #5 環境変数安全 (timeout 中も preview のみ, 明文なし)

#### REQ-ONB-004: 失敗時の解决步骤提示

- **業務価値**: 5 回リトライ後も失敗, ユーザーが自力で解决できる
- **要件**:
  - 5 回失敗後, 各失敗 key ごとに error card 表示
  - error code 6 種類 (unauthorized 401 / forbidden 403 / rate_limited 429 / model_unavailable 404|503 / network_timeout / unknown) を分類
  - 各 error code ごとに 解决步骤 (1-3 steps) + doc URL + curl test command
  - 例: 401 の場合 → "API key が有效か確認" + platform.openai.com/account/api-keys リンク + `curl -H "Authorization: Bearer $KEY" ...`
- **AC**:
  - AC-1: 5 回失敗した key ごとに error card 表示
  - AC-2: 401 / 403 / 429 / 0 / 404 / 503 / 500 が正しい code に分類
  - AC-3: error card 内に "重试" ボタン表示, クリックすると 5 回リトライ再開
- **守門**: 守門 #5 環境変数安全 (error message に明文含まない)

#### REQ-ONB-005: audit log 記録 (per 守門 #9)

- **業務価値**: どの key がどのユーザーでいつ失敗したか追跡可能
- **要件**:
  - 5 回失敗時, `star:onboarding-audit` localStorage に append (Phase 1 mock)
  - 記録内容: `audit-{timestamp}-{provider}` ID + action `onboarding.test_key.failed` + provider + label + attempts (5) + status_code + error_message + timestamp
  - Phase 2 で `audit_audit_event` テーブルに真書き (per AGENTS.md §4 #9 監査必帯)
  - 13 類 tenant_id 必帯 (per REQ-SEC-001)
- **AC**:
  - AC-1: 5 回失敗後, `localStorage.getItem("star:onboarding-audit")` に 1 件以上の entry
  - AC-2: entry 内に provider / label / status_code / timestamp 全部含む
  - AC-3: Phase 2 で backend 監査ログに同期 (per #9 17 問遵守)
- **守門**: 守門 #9 子代理実証 (audit log 必須) / 守門 #10 代签規則

### 49.3 データ要件

- **localStorage 2 key**: `star:api-keys` (既存 /settings/api-keys 保存) + `star:onboarding-completed` (boolean "true" | "skipped")
- **audit log 1 key** (Phase 1 mock): `star:onboarding-audit` JSON 配列
- **DB 三類横展開** (per 2026-09-01 18:30 JST 拍板, Phase 2 で audit_audit_event):
  - `audit_audit_event` 走 Transaction (T) append-only (per 仓内 100 表実續)
  - 物理削除禁止 + 90 日 TTL (per AI Content Retention §6.8)

### 49.4 インターフェース要件

- 3 探测エンドポイント (Phase 1 mock, Phase 2 后端):
  - `GET /api/onboarding/env-hint` → 存在性 array
  - `POST /api/onboarding/test-key` → 单 key 测试 (1 attempt)
  - `POST /api/audit/onboarding-failed` → audit log 写入
- 客户端既存 `/api/api-keys` 沿用 (encrypted_rust 存储)

### 49.5 セキュリティ・テナント要件

- **13 類 tenant_id 必帯** (per REQ-SEC-001): `tenantId` prop で OnboardingGuard に注入, Phase 1 mock = `tenant-physis-corp`
- **JWT 検証**: 既存 /settings/api-keys 沿用
- **LLM Secret**: preview のみ, 永続化しない (守門 #5)
- **PII 排除**: audit log 内に preview ではなく status_code のみ
- **AI Audit**: REQ-AUDIT-002 17 問遵守 (Phase 2 真接 audit_audit_event テーブル)

### 49.6 非目標 (per 缺标比错标, 守門 #11)

| # | 非目標 | 理由 | 計画 |
|---|---|---|---|
| NG-001 | IDE-residual Phase 1 mock 返空 | service worker / fs API ブラウザ制約 | Phase 2+ 接 service worker |
| NG-002 | env-var-hint Phase 1 mock 返空 | process.env ブラウザ端不可 | Phase 2+ 接 /api/onboarding/env-hint |
| NG-003 | 真 fetch テスト (testKeyOnce) | Phase 1 mock ランダム | Phase 2 真接 fetch + ep.build_headers |
| NG-004 | 真 audit log テーブル | Phase 1 localStorage mock | Phase 2 audit_audit_event テーブル |
| NG-005 | 関連付け時 backend 真接 | Phase 1 mock 走 /api/api-keys | Phase 2 + KMS 統合 |

### 49.7 既知の缺口 (per 缺标比错标, 守門 #11)

- test retry 真等 3-6-12-24-48s (最大 48s, テスト時 45s 経過): Phase 1 mock 化, vi.useFakeTimers で高速化可能
- audit log 容量無制限 (append-only, 90 日後手動 cleanup 必要)
- 関連付け時 key の masking (preview = `sk-***xyz` 形式, 真値取得不可 → Phase 1 mock, Phase 2 真接時 backend で真値復号化必要)

### 49.8 段階計画 (per ADR-0042 §4)

| 段階 | 内容 | token 予算 | 状態 |
|---|---|---|---|
| 1 | 4 段設計 + 11 ファイル実装 (ADR + types + scanner + retry + Guide + Guard + layout + test) | 4-5M | **🟢 完了** (per commit `a54c79d`, tsc 0 + 337/337 vitest pass) |
| 2 | backend KmsAudit 真接 (audit_audit_event テーブル + KMS) | 0.8M | ⏳ P3-B 拍板待ち |
| 3 | 真 fetch + IDE-residual + env-var-hint 后端 API | 1.5M | ⏳ Phase 2 完了後 |

### 49.9 受け入れ基準 (Acceptance Criteria 集約)

- AC-ONB-1: REQ-ONB-001~005 全 5 件が vitest 11/11 + tsc --noEmit 0 错
- AC-ONB-2: 3 探测並列完走 + 重複排除正しい
- AC-ONB-3: 5 回リトライ (3-6-12-24-48s) 動作
- AC-ONB-4: 失敗時 6 error code に分類 + 解决步骤提示
- AC-ONB-5: 5 回失敗時 audit log 記録 (Phase 1 localStorage, Phase 2 audit_audit_event)

### 49.10 トレーサビリティ

- 一次出典: ADR-0042 v0.1
- 詳細設計: spec/agent-api/onboarding.md v0.1 (10 段, 別途)
- 基本設計: basic-design.md §12 (3 段, 別途)
- Phase 1 実装: frontend/src/{types,lib,components}/onboarding + app/layout.tsx (8 ファイル)
- Phase 1 報告: docs/reports/ARCH-AGENT-GRAPH-001-REPORT.md v0.1 (同 session, onboarding も包含予定)
- 関連要件: REQ-SEC-001 (13 類), REQ-AUDIT-002 (17 問), REQ-DATA-001/002/003
- 関連 ADR: ADR-0027 (STAR IDE Gateway), ADR-0030 (Lease+Heartbeat+Resume), ADR-0041 (arch-graph)

### 49.11 段階要件 (MVP / V1 / V2 / Future)

| 段階 | 含める | 除外 |
|---|---|---|
| MVP (Phase 1) | 3 探测 mock + 5 retry + audit log localStorage + 4 必备 provider | IDE-residual / 真 fetch / audit テーブル |
| V1 (Phase 2) | 真 fetch + IDE-residual + audit_audit_event テーブル | (per NG-001~005 段階拡張) |
| V2 (Phase 3+) | 関連付け時 backend 真接 + KMS 統合 | (per NG-005 段階拡張) |

---

*本节 §49 は onboarding 機能追加 (2026-09-02 08:01 JST Ulysses 4 拍板) による。*

---

## 50. 渡口 Project / Engineering Run / Worktree / Branch 管理与群组体验要求（v4.1）

### 50.1 目的与产品树

本节把 Star 的独特工作方式定义为 **Project → Engineering Run → Worktree → Branch**：用户先选择 Project，再展开其 Engineering Run；Run 下列出受管本地 Worktree；每个 Worktree 的 Branch 是本地 checkout branch 的投影与状态叶节点。远端 SCM/宿主关联是 Branch 的可选元数据，不决定主导航层级。点击 Worktree 后，右侧才呈现该 Run 的 Inbox、工作项、Task Card、Canvas、Workflow、BI/Benchmark 和 Plugin tabs。它要解决多 Agent 并行开发时 worktree 分散、归属不清、Agent 分配/状态不可见、合并冲突和生命周期清理不可控的问题。CLI 和 Agent Session 从任务卡内打开。

Tenant / Workspace / Project 继续承担归属、权限和安全边界。Engineering Run 是协作、任务、Canvas、Workflow 与分析的 canonical 工作区；Worktree 是其管理的本地 checkout 与可选焦点/执行位置。Branch 表示该 checkout 当前本地分支的投影和状态，不是 Run 的父实体；远端分支/宿主关联仅为可选元数据。Project Worktree Index 保留为跨 Run/Worktree 的汇总管理视图，不作为主导航的父层。每个 Engineering Run 可管理多个 Worktree，但一个活跃 checkout 同时只能属于一个 active Run。必须区分 `EngineeringRun` 与每次任务尝试的 `TaskExecutionRun`：前者承载 Run 工作区及跨 App 视图，后者是 Task Card 下的一次执行事实。

```text
Tenant → Workspace → Project（左侧第一级）
                                  └─ Engineering Run（Run 工作区 / engineering_run_id）
                                     └─ Worktree Set（Run 所管理的本地 checkout）
                                        └─ Worktree（点击后成为 focus_worktree_id）
                                           ├─ Branch（本地 checkout 分支投影 / 状态叶）
                                           └─ Run App tabs（由 engineering_run_id 标识；选中 Worktree 后展示）
                                              ├─ Inbox / Work Items（任务管理视图）
                                              ├─ Task Cards（与 Canvas 同级；卡内打开 CLI/Agent）
                                              ├─ Infinite Canvas（与 Task Cards 同级，可引用多个 Run Worktree）
                                              ├─ Workflow / LangGraph
                                              ├─ Run BI / Benchmark
                                              └─ 已启用的 Run Plugin Apps

Run Shell 底栏 Chat Bar：GLOBAL 范围 ｜ 当前 WORKTREE 范围（后者绑定焦点 checkout）
```

左侧主导航固定为 Project → Lane → Worktree → Branch。展开 Project/Lane/Worktree 时按层懒加载；Branch 只在 Worktree 下显示为本地 checkout 分支投影及状态叶。远端/宿主关联可以显示为可选元数据，但不能改变顺序，也不能因关联缺失而将 Branch 提到 Run 上方。选中 Worktree 后打开其所属 Run 的右侧 tabs；除 CLI/Git 操作和显式焦点筛选外，Inbox、WorkItem、Task Card、Canvas、Workflow、BI/Benchmark 与 Plugin 的 canonical scope 是 `engineering_run_id`。Project Worktree Index 是跨 Run/Worktree 的汇总管理视图。当前 `/worktree?.../group` 及 Worktree-scoped Group API 是迁移兼容路径；Project 范围的 Worktree Graph Overview 继续用于跨 Run/Worktree 冲突、依赖与全景查看，Run Infinite Canvas 用于跨该 Run 的协作，两类画布必须区分路由和数据范围。

左栏主体用于 Project。顶部在目录与 AI 更新之间切换，底部提供共用的任务状态标签。切换内容时保留目录展开和当前选择。Branch 下按工作流状态显示已授权任务。右边缘的按钮悬停时展开可配置的纵向应用导航，键盘和触屏可激活按钮。用户可添加和移除快捷入口。AI 更新只显示已授权的来源，来源未接入时显示未接入。

**实现状态与迁移缺口**：实现候选已增加 Project-scoped GET/POST /api/v1/projects/{project_id}/engineering-runs：列表复验当前 Project membership 和 Run grant；创建要求 Project 管理角色，并在同一 PostgreSQL 事务写入 host-independent Run、初始 Run grant、Audit、24 小时幂等回执和 owner Outbox。Run 的 repository_id/branch_id 可为空；旧 Branch/Run API 保留兼容。配套 migration 仅存在于源码候选，尚未应用到目标数据库、核验应用角色 grants/RLS 或完成历史数据 reconciliation。现有 Worktree binding 仍要求 Repository，Run 到 Worktree 的创建/绑定 API 尚未打通。源码候选新增 Run-scoped Task Card 有界分页读取与基础创建：canonical owner 为 (tenant, Project, Engineering Run)，Worktree focus 可选，repository/remote Branch 仅为可选上下文；无宿主且无 Worktree 的 Run 可创建与列出任务。旧 Task 行不推断或回填 owner。rebase 后 TypeScript 7.0.2 使用 `--singleThreaded` 检查通过；默认并行检查因本机虚拟内存不足退出。Vitest 因共享依赖缺少模块未启动（0 tests），Rust 命令当前环境不可用，数据库、部署角色 grants 与 RLS 未验证。Run-level lifecycle API、编辑、Schedule 和 CLI execution 仍未开放，依赖缺失时保持 fail closed。可信本地 Branch observation 未实现时显示 unknown，不伪造 checkout。不得据此宣称 hostless Run 的完整工作流或生产部署已验收，也不得绕过现有授权门。

Index 是管理面而非仅供跳转的清单：必须汇总 owner、Agent Session、Runtime、分支、生命周期、PR、dirty/ahead/behind、健康/风险和锁状态，帮助用户发现多 Agent Worktree 的归属漂移与执行冲突。`git_lock { state, source, observed_at }` 专指 Git Worktree retention lock（保护 Git 管理记录免遭 prune，并影响 Git 对该 Worktree 的移动/删除）；它不是 Agent 活跃状态、文件编辑互斥锁或独占租约，`unlocked` 不表示没有 Agent/Session 正在工作。缺少 Runtime/observer、读取失败、时间戳缺失或观测超过 30 秒时为 `unknown`，不得从持久化 `locked` 字段推断当前 Git 保留锁状态。Index 对每页观测最多并发 8 个请求、单个 provider 最长等待 2 秒、总等待最多 3 秒；未按时返回的项目显示 `unknown`。`unknown` 与 `unlocked` 均不能证明 Agent 已停止；物理清理还须读取独立的 Agent/Session/Runtime 活跃状态，在 drain 后重新观测 Git 保留锁，并由 Repository/Runtime 执行器确认。生产视图必须以当前用户授权的服务端投影为准；请求失败时显示错误且不回退到本地 seed。归档/恢复必须先生成有版本条件的短时计划，再由用户二次确认并写入审计；归档不得被解释为删除本地 Git checkout。创建/导入、停止执行和物理清理继续走各自的授权 Runtime / Repository 生命周期接口。

### 50.2 术语与共同上下文

| 术语 | 定义 | 事实来源 |
|---|---|---|
| Engineering Run | Project 下的跨 App 工作区，归属 Run Apps、Work Item 视图、Canvas 与 Run BI；可管理多个本地 Worktree | Run Domain / `engineering_run_id` |
| Worktree Branch | Worktree 当前本地 checkout 分支的名称、ref 与状态投影；是 Worktree 的状态叶，远端 SCM/宿主关联可选 | 受信任 Repository/Host observation；缺失时显示未知或不可用 |
| Remote Branch metadata | 可选的远端分支/合并目标及宿主关联，不参与主导航排序或 Project/Run 身份判定 | SCM provider metadata |
| Worktree Group | 选中某个 Run Worktree 后显示的 Run Shell；Run 是授权及 App 数据所有者，Worktree 是焦点与本地 checkout | EngineeringRun + 可选 `focus_worktree_id` |
| WorkItem | 业务任务，承载状态、负责人、Backlog、计划、关系和 Guard | `domain-work-item` |
| Task Card | Engineering Run 下的任务入口；由 Run Task Management 视图访问，并在卡内呈现 CLI 与 Agent/LangGraph 状态 | Run-scoped WorkItem / TaskExecutionRun / AgentSession 投影 |
| Canvas Element | Canvas 中的节点、连线、Frame 或绑定；可引用任务卡，但不成为第二套任务事实 | Canvas 聚合与实体链接 |
| Task CLI Session | 从任务卡发起、绑定具体 Worktree 的受控本地命令会话 | Local Runtime / Agent Policy / Audit |
| Run Context | `tenant_id / project_id / engineering_run_id / actor_id` 与独立 WorktreeFocus 的服务端授权上下文；Branch/远端引用为可选兼容元数据，checkout workspace 只属于 focus | Application Authorization Layer；现有 branch_id 必填属于迁移缺口 |

每个 Run App 必须先取得服务端解析的 Run Context，再读取 Run projection 或调用其事实所有者 API；Worktree/Git/CLI 命令还必须按选中 Worktree 单独授权。任一实体链接使用带类型的 `EntityRef`，至少支持 `branch`、`engineering_run`、`work_item`、`task_card`、`task_execution_run`、`agent_session`、`worktree`、`canvas_element`、`automation_flow`、`comment`、`relation` 和 `plugin_resource`。

### 50.3 同级应用、任务卡与单一任务事实源

每张 Task Card 均可打开关联的受控 CLI / Agent Session 面板；会话归属该 Task Card 和明确选定的 Worktree，不作为 Worktree 导航树中的独立同级入口。

Inbox、任务管理 Task Lifecycle、planning/board Work Management、Task Cards、Infinite Canvas、Workflow、Run BI/Benchmark 和 Run Plugin Apps 都是 Engineering Run 的同级 App 能力入口。**Task Cards 与 Infinite Canvas 必须在 Run tabs 同级显示**；Task Card 可从 Inbox、任务管理 生命周期或 外部任务系统 类 Board / Backlog / Sprint 打开，但不是其中任何 App 的私有子对象。点击 Worktree 只打开其所属 Run 并设置焦点；一个 Run Canvas 可引用该 Run 的多个 Worktree。任务管理 提供 claim / execution / review gate / failed / poisoned-session 等执行生命周期能力；外部任务系统 类提供 Board / Backlog / Sprint / Relation 管理能力；二者共用 Run-scoped WorkItem、Workflow、Planning、Relation 和 Audit 的事实来源。

在线 Group UI 必须从 canonical lifecycle 状态、版本和 review state 计算可用动作；任务管理、外部任务系统 和 Task Card 操作同一 WorkItem。命令必须携带当前 `expected_version`、`Idempotency-Key` 与 `correlation_id`，经服务端 lifecycle guard、writer ACL 与事务审计。客户端成功或发生冲突后刷新授权投影；`pending_review` 不得被客户端绕过而标记为 `completed`。

Canvas 可以创建任务链接、定位任务、展示状态、发起受权的任务命令和展示 Agent/CLI 进度。Canvas 不持久化 WorkItem 状态副本，也不直接修改其他 App 的前端状态。状态与关系变更必须经过 Application Command、既有 Workflow Guard、领域事务与 Outbox 事件，再投影回 Task Management、Canvas、Chat 和插件。

| ID | 要件 | 优先级 |
|---|---|---|
| WTG-001 | 用户选择 Project 后，左侧依次展开当前 actor 可访问的 Engineering Run、该 Run 管理的 Worktree、以及 Worktree 下的本地 Branch 投影叶 | P0 |
| WTG-002 | 点击 Run 内 Worktree 后才显示所属 Run 的 Inbox、任务管理、外部任务系统 类管理、Task Card、Infinite Canvas、Workflow/LangGraph、Run BI/Benchmark 与插件同级 tabs，并共享 Run Context | P0 |
| WTG-003 | Worktree 归档、删除观察或失联后，群组资源必须保留可追溯关系并按 Project Policy 转为只读、恢复或归档状态 | P1 |
| WTG-004 | Project Worktree Index 必须可跨 Branch/Run 比较 Worktree owner/Agent、绑定 branch、状态、Runtime、PR、冲突/锁和最近活动，并从同一处进入受权管理动作 | P0 |
| WTG-005 | Worktree 切换只更新当前 Engineering Run 的 focus/CLI checkout target；Run-owned App 数据仍按 `engineering_run_id` 查询；切换 Project/Branch/Run 时必须清除旧授权投影 | P0 |
| WTG-006 | canonical Run Worktree deep link 为 `/projects/{project_id}/runs/{engineering_run_id}/worktrees/{worktree_id}?tab={app_id}`；旧带 `branch_id` 的路径只重定向并忽略 URL 中的 branch 值。Run 目录与普通 Run App 重新解析 Project/Run 权限；Worktree 深链另验证当前 Worktree binding；Branch grant 只门控远端 SCM 操作，不能成为 Run 导航或普通 App 的前置条件。仅旧 Branch-scoped compatibility API 可在迁移期保留原服务端授权检查；Project Index 与旧 `/worktree/{id}/group` 可继续作为兼容路由 | P0 |
| WTG-007 | 已装配宿主认证时，Project Worktree Index 必须读取授权 API 投影并支持 owner/state/archive 筛选与稳定游标续页；响应不得暴露主机 checkout path；401/403/网络错误不得混入本地 seed 作为生产结果 | P0 |
| WTG-008 | Index 的归档/恢复操作必须使用当前 Worktree version 创建短时 plan 并二次确认；执行绑定未解除时归档必须失败；归档只改变平台可见状态，不删除 Git checkout | P0 |
| WTG-009 | Worktree owner 必须可由有权管理员转派给当前 Project 的有效成员；候选人只能来自当前认证成员目录，转派使用 Worktree version、短时 plan、二次确认、幂等与审计；成员目录不可用时不得开放自由文本或 seed 转派 | P0 |
| WTG-010 | Project Worktree Index 必须分开呈现持久化 `locked` 标记与 Host Runtime 实时 Git Worktree retention lock observation；该 Git 锁只保护 Git 管理记录，不能表示 Agent 活跃或文件编辑互斥；缺少 provider/runtime、失败、超时、无效或超过 30 秒的观测为 `unknown`；unknown/unlocked 均不能证明 Agent 已停止，物理清理须检查独立活跃状态并在 drain 后重新观测 | P0 |
| WTG-011 | Project Worktree Index 必须以 `project:read` + 当前 membership 查询脱敏的已绑定 Repository 清单（仅 ID/name/default branch，不含 URL/路径），并提供授权候选发现、创建与导入；仅接受 Project 已绑定 repository_id、经过 Git ref 校验的 branch/base_ref 或可信 Host Runtime opaque candidate_id；拒绝客户端路径、仓库 URL 和 Git 命令；副作用前重验 membership 与 Project-Repository binding，以 Idempotency-Key/correlation_id 幂等持久化 operation、Worktree projection、Audit/Outbox 后返回 202；缺少 provider 返回 503；Index UI 不得回退本地 seed，须验证 Project/Repository/candidate/receipt 关联并在受理后刷新 Index | P0 |
| WTG-012 | 生产 Project Selector 必须从当前 Bearer actor 在当前 tenant 下的有效 Project membership 目录加载 Project；返回最小 `project_id`/role 投影并稳定分页，禁止用本地 seed 冒充授权范围；当 Project 主数据源未接入时，标签仅能显示 ID，不得从非权威本地数据补名 | P0 |
| WTG-013 | Task Contract 必须版本化保存 goal、scope、dependencies 与 acceptance criteria；每次 Run 固定引用 contract version 与输入/验收快照，变更不改写已有 Run | P0 |
| WTG-014 | 每个真实执行尝试拥有独立 TaskExecutionRun；同一 Task 可有多个 Run；Worktree 为可选执行上下文快照，清理 Worktree 不得删除或级联删除 Task、Run、事件和证据；TaskExecutionRun 与 `group_chat_run` 身份及生命周期分离 | P0 |
| WTG-015 | Run 事件必须分别记录执行器状态、Agent 声明、验证、人工接受/返工和集成状态；Evidence 只存脱敏 metadata/digest/受控 locator，不复制大日志、Secret、原始 transcript 或模型隐式推理；缺失值保持 unknown，实际成本与估算成本分开 | P0 |
| WTG-016 | Project 级 Quality & Improvement 从 Run facts 派生 BI；每个指标记录公式、分子/分母、单位、时间窗、覆盖率和版本，并可下钻 Task/Run/Evidence；按类型/复杂度分层，禁止 LOC/commit/Agent 数作为生产力指标 | P1 |
| WTG-017 | Benchmark 使用固定且版本化的 Task、repo、环境、验收标准和评分口径，隔离 tuning/holdout 并记录不可复现条件；改进 proposal 必须可追溯、可回滚，候选策略不得降低验收标准 | P2 |
| WTG-018 | `EngineeringRun` 必须与 Task 的 `TaskExecutionRun` 区分；EngineeringRun 汇总协作范围/Worktree set/App tabs/Run BI，TaskExecutionRun 记录一次执行尝试并保留可空 Worktree snapshot | P0 |
| WTG-019 | 每个 Run App 必须声明 canonical owner scope、读写 API 和 capability；前端同级 App 不等于独立微服务；跨域写通过 owner API/领域事务/Outbox + 幂等 Inbox 投影，不共享表写入 | P0 |
| WTG-020 | Project 导航必须提供 Project Worktree Index 入口；客户端已选 `project_id` 仅是深链提示，目标页必须重新读取当前 actor 的 membership 并授权 Index；无有效项目时要求从服务端目录选择，禁止用固定 repository/worktree ID 或本地 seed 填充导航 | P0 |
| WTG-021 | Project → Engineering Run → Worktree → Branch 目录按层懒加载并有界；Project/Run grant 决定 Project 与 Run 可见性，缺少 Worktree binding 只能阻断 Worktree 子树/checkout 操作，不能隐藏或拒绝 Run；Branch 叶由受信任 Host/Repository 对选中 checkout 的本地状态生成，缺失/过期显示 unknown；远端 SCM grant 仅用于 SCM 操作，宿主关联缺失不得改变层级 | P0 |
| WTG-023 | Branch 是 Worktree 下本地 checkout 分支投影与状态叶，远端分支/宿主关联为可选元数据；Branch 无关联时仍保持在 Worktree 下，且不得将该状态误报为已完成的无宿主运行能力 | P0 |
| WTG-024 | `EngineeringRun.branch_id`、Branch/Run API 与 branch-role 授权门的迁移必须有版本化 schema/API 兼容、历史数据对账、授权负向验收；迁移期间旧 Branch-scoped compatibility API 可保留原检查，但 Project/Run 目录与普通 Run App 不得要求 Branch grant，远端 SCM 操作必须继续 fail closed | P0 |
| WTG-025 | Worktree owner 对逻辑 archive/restore 的成功状态转换必须在同一 owner transaction 中提交 versioned append-only Audit、schema-versioned owner-local Outbox fact 与可精确重放的操作回执；payload 限于脱敏 Worktree/plan identity、transition 与 before/after archive/version，纯 owner assignment 和状态 no-op 不得产生 archive/restore fact；Outbox 持久化不等于已 delivery、BI 投影或物理 checkout cleanup | P0 |
| WTG-026 | Repository identity 必须与宿主 Branch 分离：SCM owner 持有稳定 Repository master；Project owner 持有带版本/状态和审计的 Repository 授权关联及默认选择；Engineering Run Directory 持有显式可空 Run→Repository binding；可信 Host Infrastructure owner 持有 HostEnvironment + RepositoryId + generation 的持久 root registration。候选可见不构成 Run binding；Run-scoped discovery 同时要求当前 Project membership 与 Run read grant；NULL binding 不得推断，且缺授权、fresh root 或 lifecycle provider 时 Worktree create/import/CLI fail closed | P0 |
| WTG-027 | Project↔Repository 授权关联为 0..N 且默认项可空、只作 UI 偏好；解绑先转 retiring 并阻断新 Run binding/Worktree create/import，Run Directory 与 Worktree/Host owners 分别在本地事务迁移或退役引用并给出幂等完成回执；失败/未知保持 retiring，所有 owner 回执及零活动引用对账通过后 Project owner 才可解绑，禁止跨 owner 写表 | P0 |
| WTG-022 | Project Worktree Index 与 Run directory API 不得向浏览器返回主机绝对 checkout path 或可反推出主机目录的 locator；checkout 解析仅由受信任 Host/Repository capability 在服务端或受控 Runtime bridge 内完成 | P0 |
| TCI-001 | 任务生命周期和计划视图必须投影同一 Run-scoped WorkItem；Task Card 索引作为 Engineering Run 下的平级 App 访问该任务；不得产生并行任务状态机或第二个任务事实源 | P0 |
| TCI-005 | 任务管理、外部任务系统 与 Task Card 的生命周期动作必须调用同一个 Run-scoped WorkItem lifecycle command owner，并遵循合法状态迁移、review gate、writer ACL、版本冲突、幂等、correlation 与审计规则；owner 写事务必须在授权查询前设置不高于 5s 的 statement timeout 与不高于 1s 的 lock timeout | P0 |
| TCI-006 | `in_progress` claimant 可提交当前 WorkItem 进入 `pending_review`；仅当前 Worktree 的非 claimant `tenant_admin` / `project_admin` / `developer` 可通过或驳回；驳回必须有理由；三类命令均校验 `expected_version`、幂等键、scope 与审计；通过转为 `completed`，驳回转为 `failed` | P0 |
| CAN-001 | Canvas 必须作为 Engineering Run 内与 Task Card 同级 App，并能互动 Run 内 WorkItem、Task Card、AgentSession、多个 Worktree、Relation 与自动化流程 | P0 |
| CAN-002 | Canvas 发起的任务写操作必须经过 Task Domain Command 与 Guard；结果由事件回写所有订阅 App | P0 |

### 50.3.1 Project scoped Worktree 创建与导入

创建/导入是 Worktree Index 的受授权生命周期命令。浏览器仅选择当前 Project 已绑定的 repository，并在导入时引用 Host Runtime 返回的不透明候选 ID；路径和远端 URL 由服务端配置解析，不能由客户端指定。Host Runtime provider 必须在 Git 副作用前重新验证当前 actor membership、Project-Repository binding 与 Worktree 冲突，并幂等持久化 operation、归属投影、Audit 和 Outbox。provider 或受信任 repository binding 未配置时，请求失败关闭且不得生成“成功”Worktree。

### 50.3.2 Engineering Run Directory 数据库 owner role 与锁权限边界

绑定、重绑和解绑命令必须在同一数据库事务开始后立即切换到专用 `star_engineering_directory_owner`（`NOLOGIN`、`NOSUPERUSER`、`NOBYPASSRLS`、`NOINHERIT`），再设置 tenant/actor 上下文并执行任何 Run Directory 查询或写入。缺少部署侧 API-login → owner-role membership 时，`SET LOCAL ROLE` 失败并回滚；迁移不得把 membership 授予通用 API 登录或假定任一部署登录名。若专用 role 已存在，migration 必须清除其既有 schema/table/sequence/routine 直接权限与 role 向外的成员关系，发现该 role 拥有数据库对象则 fail closed；部署授予 API-login 成为 owner-role 成员的关系必须保留。

Owner role 只可读取当前 Project、Branch、Run、Worktree 与 Task 关联所需事实；仅对 Run Directory 自有 binding SCD2、actor-scoped idempotency、Audit append 与 Outbox insert 授予写权限。为在 PostgreSQL 上获取 `FOR SHARE` 锁所需的窄 `UPDATE(valid_to)` 或 `UPDATE(id)` 权限（包括 `multica.engineering_run_revision.valid_to`），不赋予跨域事实修改权：受影响源表必须有针对该 role 的 restrictive `FOR UPDATE USING(false) WITH CHECK(false)` policy；实际 mutation 仅可关闭自己的 Run/Worktree binding `valid_to`，idempotency 的 `expires_at` 只供受控过期清理。Run Outbox 对该 role 仅允许 INSERT，不允许 SELECT、UPDATE 或 DELETE；角色不得拥有受 RLS 保护的表。

hostless Run 的创建也由同一 Directory owner transaction 执行：`begin_read`/`begin_write` 在设置 tenant/actor GUC 前先 `SET LOCAL ROLE star_engineering_directory_owner`。向 owner role 仅授予 `multica.engineering_run`、`multica.engineering_run_revision`、`permission.engineering_run_role_binding` 的 INSERT，以便原子写入 Run identity、首个 revision 与创建者 grant；不授予 API login 直接 INSERT，也不放宽 API-login 的继承属性。该窄授权在本地临时 PostgreSQL 的 authenticated HTTP create/replay/list/context 与无 grant 可见性测试中验证，尚未证明生产部署身份 membership 或目标数据库状态。

WLD-0 role acceptance 必须在一次性 loopback PostgreSQL 集群里使用真实非超级用户登录验证 `SET LOCAL ROLE`、role attributes、列级 lock grants、所有锁源表 `FOR SHARE` 可执行、restrictive policy 存在、带 tenant 的 scoped read、缺失 tenant fail-closed，以及至少一条带事实记录的锁专用 UPDATE 被 RLS 拒绝。该夹具本身只证明 SQL role/RLS 行为，不证明部署角色 membership、真实 HTTP API 写入、目标 DB migration 或生产授权；另行的 2026-10-23 authenticated HTTP acceptance 覆盖其报告中列出的 hostless API 与 binding rollback/race 行为，但仍不证明目标 DB 或生产部署。任何生产执行门仍须独立验收。

### 50.3.3 Worktree archive/restore 操作事实

成功的逻辑 archive/restore 必须由 Worktree 管理 owner 在同一事务内更新 Worktree state/version、追加 immutable Audit、插入 schema-versioned owner-local Outbox fact，并保存当前 management plan 的精确 `result_body`。创建计划时先对 `(tenant, requester, idempotency key)` 取得事务级 advisory lock，再查找持久回执；同一请求并发到达也返回同一回执，身份相同但请求内容不同则冲突，不得重新执行状态变更或再写事件。目标 archived 状态与当前值一致时作为审计型 no-op 确认计划，不调用 archive Hook、不改 Worktree version/retention expiry，也不写 archive/restore fact。仅实际的 `false → true` 归档与 `true → false` 恢复生成事件；纯 owner assignment 不生成这两类事实。

事件 payload 仅含 `worktree_id`、`plan_id`、`transition` 与连续 before/after `{archived, version}`；数据库约束校验 allowlist、identity、transition、单步版本连续性和最大 payload 字节数；不得含主机路径、凭据、prompt、终端输出或 raw log。Outbox 是 Worktree owner 的持久事实，不与 Engineering Run Directory Outbox 合并，也不自行承诺 transport delivery、BI/Benchmark 投影、Git checkout 删除或宿主恢复成功。物理 cleanup/restore 仍要求独立的 fresh authorization、lease/claim/process drain、retention-lock observation 和 Host provider acceptance；任何未知信号 fail closed。

### 50.3.4 WLD-1 Repository 身份、授权关联与 Run binding

Repository 与其本地 checkout root 是两个不同事实。SCM owner 持有跨宿主稳定的 `RepositoryId` 主身份以及非敏感展示元数据；外部 provider/repository key、远端 URL 与默认分支只是可选的来源元数据。Project owner 持有 Project↔Repository 授权关联、当前状态、revision 和审计；Project 默认 Repository 只用于界面候选排序/初始选择，不自动写成 Run 的绑定。现有 `domain-project::ProjectRepository` 若只表达关联/查询端口，不得被当作 Repository master 或已持久化 SoR。

Engineering Run Directory owner 持有显式、可空且可版本化的 Run→Repository binding，并在写入时确认该 Repository 仍由 SCM master 识别且与当前 Project 有效关联。`repository_id IS NULL` 表示尚未绑定；不得从 Project default、远端 Branch 或既有 Worktree 反向推断。hostless Run 可以创建、授权、列出和使用不依赖 Repository 的 Run Apps；未绑定 Repository 只禁止 Worktree checkout 子树、Worktree lifecycle 与 CLI 准入，不得隐藏 Run。

Run 内候选发现必须在同一授权决策中确认当前 Project membership 与 Run read grant。返回候选只允许最小稳定 identity/display fields；候选可见不创建绑定、不授予 Worktree 权限。明确的绑定命令须由 Engineering Run Directory owner 以 CAS、幂等、Audit/Outbox 和当前 Project-Repository grant 复验完成。解绑或关联撤销后，已有 Worktree binding 不会被默默重绑；需要显式迁移/解绑并审计。

可信 Rust Host Infrastructure owner 单独持有持久 root registry，键至少包含 `HostEnvironmentId + RepositoryId + generation`，并记录注册状态、验证时间及所用授权来源。generation 必须单调且可撤销；registry 缺失、身份不匹配、失效或过期即视为不可解析。原始绝对路径只在可信 Host capability 内存取和解析，不得返回 API/UI，也不得交给 Agent、Plugin 或任务卡 CLI。Worktree checkout path、共享目录配置及进程内 `repo_id → PathBuf` map 均不能替代该注册。

Worktree create/import/CLI 的执行前置同时要求显式且当前的 Run→Repository binding、Project/Run grants、有效 Project↔Repository 授权、匹配且新鲜的 Host root generation、以及已安装并验证授权的生命周期/Runtime provider。任一事实缺失或 owner 不可用时 fail closed；候选查询不得触发 Git 副作用。当前源审计未找到 canonical PostgreSQL Repository master 或持久 Host root registry，Run binding 写 API 和 lifecycle provider 亦未闭合；这些是待实现的交付依赖，不得将本节当作实现或数据库验收。

**Project Repository 解绑流程（目标设计）**：Project↔Repository 关联采用 0..N；default_repository_id 可空且仅用于 UI 预选/排序。请求解除某关联时，Project owner 先以 CAS 将其标记为 retiring，并在同一事务阻止后续 Run 绑定及 Worktree 创建/导入使用该关联；再通过 owner-local Outbox 向 Run Directory 与 Worktree/Host lifecycle owner 发出带 operation_id、link_revision 和替代 Repository（如有）的迁移命令。每个 owner 在自己的事务内复验 Project/Run 权限与 link revision，完成逐项迁移或显式退役 checkout 引用，并以幂等回执报告完成 revision 与剩余活动引用数；替代 Repository 必须属于同一 Project 且仍有效，Worktree checkout 还须由受信 Host provider 验证身份。只有所有要求的 owner 回执成功、最终串行化核验确认活动引用为零后，Project owner 才能将 retiring 关联关闭并保留审计；历史只读事实保持原 Repository identity。失败、超时、来源不可用或引用数未知时保持 retiring，不得解除冻结或伪报完成。跨 owner 不共享事务、不直接写彼此数据表。

WLD-0 实现状态（2026-10-19）：Run-to-Worktree owner 已有绑定/重绑/解绑源码 API 和前向 migration；写入校验当前 Project/Run 授权、Project binding 版本、Worktree 所属与本地 repository、当前绑定 CAS 和唯一活动关系，并在 owner transaction 写入 SCD2 事实、Audit、幂等回执和 Outbox。迁移未在目标 DB 应用；target grants/RLS、真实认证写入、rollback、并发与部署后 reconciliation 仍是关闭门。该切片只建立归属事实，不表示 Host/cluster reservation、Runtime readiness 或任务执行可用。

### 50.4 任务卡内 CLI

任务卡允许打开 CLI，以便人或 Agent 在卡内完成实际工作。CLI 会话必须绑定 `work_item_id`、`worktree_id`、Runtime、Agent Policy 和已批准的启动配置；界面在任务卡中展示会话状态、输出流、取消入口与返回的验证结果。

CLI 由 Local Runtime 在目标 Worktree 中通过交互式 PTY 启动，并持续校验 Repository、Worktree、允许路径、工具类别、命令类别、Secret Scope 与运行时间限制。进程环境必须从空环境开始，只注入批准的静态变量和独立授予的 secret capability；终端输入、尺寸、输出字节流与退出状态由 session 明确关联。PTY 不是 sandbox，OS-enforced sandbox/path jail 未就绪时必须 fail closed。每次启动、输入、输出摘要、拒绝、取消和结果均关联 `task_card_id`、`work_item_id`、`worktree_id`、`agent_session_id`（如有）和 `correlation_id` 写入审计。卡片在多个 Worktree 中出现时，用户必须选择当前执行 Worktree，系统不得隐式跨 Worktree 启动会话。

| ID | 要件 | 优先级 |
|---|---|---|
| TCI-002 | 任务卡可在经授权的关联 Worktree 中打开受控交互式 PTY CLI Session，并将上下文、命令结果和审计关联回任务卡 | P0 |
| TCI-003 | CLI Session 被拒绝、断开、超时或 Runtime 失联时，任务卡必须显示可定位状态，且不得误写 WorkItem 完成状态 | P0 |
| TCI-004 | CLI 输出进入 Agent Context 前必须按 Untrusted Content 处理，并沿用 Prompt Injection、Secret Redaction 与 Content Retention 规则 | P0 |
| TCI-007 | 执行 grant 必须使用 Ed25519 私钥签名并包含 key id；Local Runtime 仅持有可轮换的受信公钥，并在轮换期间保留旧 key 至已签 grant 过期（最长五分钟）；必须先验签，再校验 scope/profile/checkout 并原子消费 nonce；签名不得替代实时 ACL 或 Runtime health 检查 | P0 |
| TCI-008 | Task Session start 必须验证 Bearer actor、`agent_session:start`、当前 Project writer membership、canonical WorkItem-Worktree association、`in_progress`/active claimant、expected lifecycle version、已分配 Runtime 与 server-approved profile；通过 Idempotency-Key 和 correlation ID 防止重复启动，request fingerprint 必须绑定 tenant/actor/project/repository/worktree/task/runtime/profile/lifecycle version；只有实际启动成功且签发 ≤60 秒 single-use attachment ticket 后才返回成功，未装配 provisioner / 不健康 Runtime / 不可用 sandbox 时 fail closed | P0 |
| TCI-009 | Task CLI 必须通过交互式 PTY 转发受限 stdin、输出字节、resize 与退出状态；attachment 前输出由有界 FIFO 以背压保留；manager 关闭时终止子进程；子进程从空环境启动并仅接收获批配置；PTY 不构成安全隔离，OS sandbox/path jail 未就绪时不得 spawn | P0 |
| TCI-010 | Task Card UI 通过当前 Bearer 用户会话发起 Session start，发送 lifecycle version、管理员批准的 profile UUID、correlation ID 和 Idempotency-Key；attachment ticket 仅保存在页面内存并作为 WebSocket 首帧单次提交；服务端 Hello 前不开放 stdin；断线不复用 ticket，只有获取新 ticket 后才可重新 attachment | P0 |
| TCI-011 | Task Card UI 必须支持状态刷新、显式取消和人工重连；重连前先查询当前 session，仅 `running` / `disconnected` 可申请新票据；每个操作使用新 correlation ID；页面刷新后不可凭旧 ticket 恢复，须由独立授权的 session listing/recovery 契约恢复 session 关联 | P0 |
| TCI-013 | Task Contract 必须以 Master/SCD2 保存 goal、scope、dependencies 和 acceptance criteria；每次 Run 固定版本与 input/acceptance snapshot，历史 Run 不随合同更新改变 | P0 |
| TCI-014 | 每个真实执行尝试拥有独立 TaskExecutionRun；Task 可有多次 Run；Run 对 Worktree/repository/runtime 只保存可空历史 ref，Worktree 清理不级联删除 Run/Event/Evidence；与 `group_chat_run` 分离 | P0 |
| TCI-015 | Run timeline 必须分别记录 execution、Agent declaration、verification、human acceptance/rework、integration、intervention、failure 和 cost；未知值保持 null，实际成本与估算成本及单位分列 | P0 |
| TCI-016 | Run Evidence 仅保存经过脱敏的类型/摘要/digest/受控 locator metadata；不复制大日志、Secret、完整 transcript 或模型隐式推理；Task/Run/Evidence 查询逐次执行当前 Project/Task ACL | P0 |

### 50.5 Canvas 与任务、外部任务系统 类能力的互动

Run Canvas 是 Engineering Run 的任务编排和协作表面。任务卡可拖入 Canvas、从 Canvas 跳回 Inbox/Board/Backlog/Sprint、在元素上显示任务状态和 Agent/CLI 摘要；Canvas 可通过实体链接显示该 Run 下 Worktree、Blocked、Dependency、Feedback、Review、Validation 与自动化 Flow。Project Worktree Overview Graph 是另一项 Project 级聚合视图，不能与 Run Canvas 共用 owner 或 layout。

Run Canvas 在 Engineering Run 范围内创建或关联 WorkItem，再建立 Canvas Element Link。用户可以把该 Run 中尚未关联的 Task Card、AgentSession 和多个 Worktree 放到 Canvas；所有实体只以带类型的引用呈现。Canvas 的 canonical owner/API scope 是 `engineering_run_id`，Element 可选关联 `worktree_id`；具体 CLI/Git 操作必须显式解析当前 Worktree。当前 `/api/v1/worktrees/{worktree_id}/canvases...`、Canvas-Worktree 外键和单 Worktree Element relation 是兼容实现切片，迁移到 Run-owned Canvas Master、Run membership ACL/API 前不得宣称目标模型已实现。迁移期间，当前已实现的 CAS、幂等、审计、Outbox 与 fail-closed 要件继续有效；新 Run API 必须保留版本控制、审计、授权投影刷新与不回退 seed 的同等守门。

| ID | 要件 | 优先级 |
|---|---|---|
| CAN-003 | 从 Run Canvas 创建或关联任务时，必须保留 `engineering_run_id`、`work_item_id`、`canvas_element_id` 与 `correlation_id`；可选 Worktree 引用不改变 Run owner | P0 |
| CAN-004 | Task Management 状态、Agent 进度、CLI 结果与 Validation 变化必须以实时投影更新 Canvas；Canvas 订阅失败后必须可重放 | P1 |
| CAN-005 | Canvas、Board、Backlog 和 Sprint 对同一 WorkItem 的跳转必须保持同一实体引用与同一权限判定 | P0 |
| CAN-006 | Canvas viewport、frames 与 visual connectors 必须作为 EngineeringRun-scoped 版本化文档持久化；更新携带 expected version 与 idempotency key，冲突不得覆盖新版本；Frame / connector 只能引用当前 Canvas 的元素 | P0 |
| CAN-007 | 多 Canvas 必须可在当前 Engineering Run 下列出、选择、新建和通过 `canvas_id` 分享深链；每次读取与写入仍须由服务端校验 actor、Run membership 与 Canvas 归属 | P0 |
| CAN-008 | 用户必须能把当前 Engineering Run 未关联的 canonical Task Card 放到选定 Canvas；Element 与 typed EntityRef 在同一认证幂等事务内写入，并过滤已关联任务 | P0 |
| CAN-009 | live Run Canvas 的元素位置可由用户拖动并通过 Run-scoped Element CAS 保存；请求使用 `update_mode=position` 且只允许提交坐标字段，服务端保留当前其它字段；携带 `expected_version`、`Idempotency-Key` 和 `correlation_id`；冲突不得覆盖新版本，且必须刷新授权投影 | P0 |
| CAN-010 | live Canvas 可编辑 Frame 标题/几何/演示标记、连接线展示样式及无实体绑定的文本/便笺内容；删除 Element 必须用 Worktree scope、版本和幂等键，且在同一事务移除 Frame/connector 悬空引用，不删除 canonical WorkItem；locked Element 不允许修改或删除 | P0 |
| CAN-011 | live Canvas 中未锁定 Element 的尺寸与旋转角度可单独编辑；请求使用 `update_mode=geometry` 且只允许提交宽、高、旋转字段，服务端保留位置、内容、实体引用及其它字段；携带 Element `expected_version`、幂等键和 `correlation_id`；冲突不得覆盖新版本，并须刷新授权投影 | P0 |
| CAN-012 | 点击某个 Run Worktree 后显示所属 Engineering Run 的 Canvas App；Canvas 数据/API 由 `engineering_run_id` 授权，可引用 Run 中多个 Worktree；旧 Worktree-scoped Canvas 路由仅作兼容且不得作为新的事实所有者 | P0 |

### 50.6 固定底栏聊天与 LangGraph 范围

App Shell 只提供一个固定底栏 Chat Bar。用户在发送前选择 `WORKTREE` 或 `GLOBAL` 范围，并可附加当前任务卡、Canvas Element 或其他 EntityRef。选择器必须始终可见，消息历史、checkpoint、工具调用和审计均记录范围。

- `WORKTREE`：L0 只加载当前 Run Context、当前 focus Worktree 的任务/画布/运行时摘要和该范围内已授权工具；由此创建的 L1 Task Card 归属当前 `engineering_run_id`，执行时显式绑定焦点 `worktree_id`。
- `GLOBAL`：L0 用于跨 Project/Branch/Run/Worktree 统筹、规划、合并、拆分、依赖、批量操作和汇总。任何会写入数据或启动执行的指令必须显式列出目标 Project/Run/Worktree，系统对每个目标独立解析授权、状态和审计校验。
- L1 Task Card Agent 保持任务卡级隔离。跨卡操作、Canvas 发起的编排和插件发起的任务操作由 L0 的 Task Operations Manager 协调，L1 之间不得直接通信。

LangGraph checkpointer 只保存非敏感 workflow state 和服务端 thread/run 关联；不保存可复用的 `GroupContext`、JWT、permission snapshot 或 Plugin capability grant。thread ID 由服务端生成，并映射到 Chat Session；不得复用 WorkItem、Task Card 或 Agent Session ID。每次 start、resume、interrupt approval、从 checkpoint replay 与 capability/tool call 都必须重新解析当前 GroupContext、目标集合及 Plugin grant。LangGraph 节点可从 checkpoint 边界重新执行，所有外部副作用必须调用带稳定幂等身份的领域命令/outbox；不能把 checkpoint replay 当成“只执行尚未发生的代码”。

Group Chat 的 PostgreSQL adapter 在同一个 tenant/actor-scoped transaction 中写入 session 与 server-generated thread ID、user Transcript metadata、加密 payload、queued Run intent、30 天幂等 receipt、append-only dispatch event 和 append-only Audit facts；提交成功后才返回 queued receipt。Session、Transcript metadata、dispatch 与 Audit 为 T（不可改写并保留审计事实）；正文 payload、Run 与幂等回执为 W。正文必须通过显式注入的 `TranscriptBodyProtector` 使用认证加密封套保护，密文与 wrapped data key 分开存入有期限 payload 表，默认最多 90 天并遵循适用 Project Policy；到期须物理清除密文或销毁专属数据密钥。Transcript 的 append-only 审计事实不授权永久保留正文。当前 adapter 已拒绝直接写明文并提供 protector seam，但尚无真实密钥服务、密钥轮换/销毁、正文清理 worker 或授权导出/删除流程，仍禁止部署到生产，须先完成实现与验收。Outbox 只包含 run 引用，不复制正文、JWT、授权快照或能力 grant。API 当前没有安装该 adapter；provider 缺失或数据库 schema 不可用时必须 fail closed，不能返回 202。

| ID | 要件 | 优先级 |
|---|---|---|
| CHAT-001 | 固定底栏提供 `GLOBAL` / `WORKTREE` 范围选择，并将范围和实体引用写入聊天、checkpoint、工具调用与 Audit | P0 |
| CHAT-002 | `WORKTREE` 范围只能读取并执行该群组已授权的上下文和工具；`GLOBAL` 写操作必须提供明确目标 Worktree | P0 |
| CHAT-003 | 每次聊天提交必须由 Bearer actor 提供显式范围和幂等身份；服务端逐目标解析当前授权 GroupContext，任何目标或实体引用越权时整批拒绝，且不得向 L0 派发；缺少 workflow provider 时 fail-closed 返回服务不可用；省略 correlation 时以幂等键作为稳定默认值 | P0 |
| CHAT-004 | GLOBAL scope 必须从当前 actor 的有效 Project membership 中发现非归档 Worktree，并以有界游标分页返回最小目标信息；发现结果不能替代提交时的实时授权 | P0 |
| CHAT-005 | workflow persistence adapter 必须在一个事务中写入 user Transcript metadata 与受保护 payload、queued Run、幂等 receipt、dispatch outbox 与 Audit；只在 commit 后返回 202；同 key 同 fingerprint 重放相同 receipt，不同 fingerprint 冲突 | P0 |
| CHAT-006 | Transcript 正文必须使用批准的 at-rest 加密与密钥轮换方案，并遵循 Agent Policy/Project Policy 的保留期限；到期必须物理删除密文或完成 crypto-erasure，append-only 审计只保留不含正文的事实；提供授权导出/删除流程；明文正文不得写入日志、outbox 或 checkpoint | P0 |
| LGS-001 | L0 与所有 L1 的状态、checkpoint、工具调用和流式事件必须携带适用的 Worktree Scope | P0 |
| LGS-002 | 所有跨任务、Canvas 或插件编排必须由 L0、领域命令和事件实现，保持 Task Card 的隔离边界 | P0 |
| LGS-003 | checkpoint 不保存授权凭据或可复用 permission snapshot；thread ID 由服务端生成并与业务 Session/Task ID 分离；resume、interrupt、replay、工具调用均实时重授权，副作用经幂等、可审计的领域命令/outbox 执行 | P0 |

### 50.7 Group App Plugin 热插拔

插件作为 Worktree Group 内的可选 App 或能力提供者接入。插件 Manifest 必须声明标识与版本、兼容范围、UI surface、路由、命令与工具能力、事件订阅、EntityRef 类型、所需权限、数据模式版本、迁移策略和资源限制。插件通过稳定 Application API / ACL 调用领域能力；不得直接连接数据库、读取其他 App 的前端状态或绕过 Group Context。

插件生命周期为：`registered → configuring → active → degraded → draining → disabled`。启用前校验来源、签名或可信发布策略、版本兼容性、权限授予和数据迁移；禁用时先停止新调用并排空活动会话，再撤销 UI 入口、命令和工具能力。业务事实、Canvas 链接、CLI 审计与历史事件在禁用后保持可读可追溯。

生产导航只能由服务端返回的当前 Worktree Group App Registry 投影生成：只有该 Worktree 已启用且授权有效的插件才作为同级入口出现；停用或撤权后入口必须随授权投影移除。存在 API provider 时，Group UI 必须消费该 Worktree 的授权投影，加载、错误或 provider/session 切换期间不得显示旧投影或回落本地预览；只有未安装 API provider 的原型环境才可显示本地预览开关。客户端本地开关不构成注册、启用、capability grant 或运行时热插拔。

`GET /api/v1/worktrees/{worktree_id}/group-apps` 是 Group Shell 的生产导航投影读取入口，要求当前 Bearer actor 有 `worktree:read` 且仍属于该 Project。Registry provider 必须在读取期间重新验证当前 Project membership、Worktree binding、插件兼容状态和 actor/Worktree capability grant；只返回当前 active 的最小导航信息（plugin ID、manifest version、label、sort order），不得返回 capability secrets、外部 URL 或原始授权快照。缺少 provider 时返回 503；UI 预览开关不得回退/合并进该生产投影。

Plugin Registry 持久化拆分为 manifest/version、Worktree Registry revision、Worktree binding、actor `group_app:open` grant 和 append-only Audit。Manifest 的 `verification_status=verified` 只能由受信任的签名/来源验证与注册流程写入；该状态值本身不是信任根。Registry read provider 只读，当前主程序使用 Host API version 1；生命周期命令与 manifest ingest 未实现前，不能注册、启用或授予新插件。迁移文件需先依序完成 Worktree/Project 主表及关联 migration，再由受控发布作业评审和部署。

| ID | 要件 | 优先级 |
|---|---|---|
| PLG-001 | Plugin Registry 必须声明 UI、能力、订阅、权限、版本兼容性与支持范围，并以群组级别启用 | P0 |
| PLG-002 | 插件必须支持注册、配置、启用、降级、排空和禁用的可审计热插拔生命周期 | P0 |
| PLG-003 | 插件产生的命令、事件和资源引用必须携带 Group Context、`correlation_id` 与 `schema_version` | P0 |
| PLG-004 | Group Shell 只能从服务端当前授权 Registry projection 渲染插件同级入口；projection 查询须重验 Project membership、Worktree binding、兼容状态与 capability grant；provider 已安装但读取中或失败时不得显示旧投影或预览兜底；provider 缺失时仅允许明确标记的本地原型预览 | P0 |
| PLG-005 | Plugin Manifest、Registry revision、Worktree binding 与 actor `group_app:open` grant 必须按 Master/SCD2 保存；Registry Audit 必须为 Transaction/append-only；五张表均须 tenant/worktree RLS 且禁止 Master 物理删除 | P0 |

### 50.8 跨 App 事件、审计与验收

跨 App 写操作统一遵循下列路径：

```text
Task Management / Canvas / Chat / Plugin
  → Group Context Resolver
  → Authorization + Policy Guard
  → Application Command
  → Domain Transaction + Transactional Outbox
  → Versioned Domain Event
  → Task / Canvas / Chat / Plugin / Search / Audit Projections
```

事件至少携带 `schema_version`、`tenant_id`、`project_id`、`worktree_id`（适用时）、`actor_id`、`event_id`、`causation_id`、`correlation_id` 和 `idempotency_key`。NATS JetStream 是领域事件权威；Canvas 或 App 的实时流只负责投影与分发，不建立第二份业务事件事实源。

Group UI 的 API 认证必须由宿主登录会话注入异步 access-token provider，客户端每次请求向 provider 取当前用户 JWT。API 适配层不得读取或持久化 token、使用共享 API key 伪装用户、将 token 放入 URL/WebSocket、或自行刷新 token；缺少 token 时必须在网络请求前 fail-closed。Bearer 只通过 HTTPS `Authorization` header 发送；仅允许 loopback 本地开发 API origin 使用 HTTP。API 请求禁用 cookie 凭据与缓存。401/403 返回宿主会话层处理，服务端独立解析 actor 并逐请求重验 scope、Project membership、Worktree 与实体权限。

#### Task Contract 与 Task Execution Run

`Task` 是跨尝试持续存在的目标与验收约定，保存 goal、scope、dependencies、acceptance criteria 及其版本。`TaskExecutionRun` 是一次独立执行尝试；一个 Task 可有多个 Run，重试必须生成新的 Run。Worktree 是某次 Run 的可选执行工作区绑定和历史快照，不是 Run 的父级容器。Run 保存 `worktree_id`、repository/ref 与 start/result commit 等当时可观测引用，但这些是快照标识，不建立阻止 Worktree 清理的外键；Worktree 清理后 Task、Run、事件与证据索引仍可查询。

目标模型中，每张 Task Card 的 canonical owner 是 `(tenant_id, project_id, engineering_run_id)`；repository/branch 不是 Task 或 Run 的所有权组成部分，Worktree 是可选的 checkout/focus 关系，且必须属于同一 Project/Run。远端 Branch grant 只保护 SCM 操作。当前数据库与 Task owner writer 仍使用含 repository/branch 的旧 tuple，并要求旧 Branch 授权；这属于未完成迁移，不得把它表述为 hostless Task 已可用。迁移前，无宿主 Run 的 Task Card 读写、Canvas 创建、CLI/Task Run 与 Schedule 必须 fail closed；历史未归属数据不按所在 Worktree 猜测回填，需经版本化 SCD2 reconciliation。Task owner 变化写新 metadata 版本；跨 Run Worktree 关联由数据库约束拒绝。

Task metadata 当前版本写入与 `task_run_outbox` 的 append-only Transaction event 同事务提交，事件仅含 typed owner、metadata version、actor、correlation 与 schema version 等有限字段，不携带标题、描述、凭据或执行输出。消费者使用有界页、复合游标与幂等 inbox；Outbox 尚未部署/验证时不能宣称跨 App 投影已闭环。

Run 至少记录 task/run ID、开始/结束时间、执行渠道、Agent/Model/Skill/Orchestrator 版本、repo/ref/commit、输入与 acceptance snapshot、验证事件、人工介入与返工、成本、失败类别及 acceptance 结果。状态维度必须分开记录：执行器状态、Agent 声明、验证结果、人工接受/返工、集成结果。`agent_declared_complete` 不等于验证通过、人工接受或已集成；空缺数据为 `null/unknown`，不得填零。`multica.group_chat_run` 是短期 Chat/LangGraph 工作队列，不是 TaskExecutionRun；可以通过引用关联，但不得共用身份或生命周期。

Run detail 采用简明摘要与按需展开：Task Card 的 Goal / Execution / Evidence / Feedback / Compare 页签显示目标、最近 Run、验收进度、人工介入、当前阻塞；原始 tool output 或完整 transcript 不复制进 Run/Tables，也不存模型隐式推理。Evidence 保存经过脱敏的类型、摘要、digest 与受控 artifact locator，禁止内嵌大日志、token、Secret 或原始模型思维过程。未提供的时间、token、成本或验证项保持 unknown；实际成本与估算成本分栏、分单位。

#### Project Quality & Improvement（BI / Benchmark）

BI/Benchmark 是以 Task/Run/Audit/Evidence 为来源的 Run App，在选择 Worktree 后通过该 Run workspace 右侧 App tabs 访问。Project Worktree Index 可以汇总跨 Run 的 Worktree 状态与指标摘要，但 BI/Benchmark 详情仍使用 RunContext 并从授权的 Run Worktree 进入；该入口不能改变 Project → Engineering Run → Worktree → Branch 顺序、插入导航层级或替代 Project Worktree Index。每个指标必须提供公式、分子/分母、单位、时间窗、样本范围、数据覆盖率、metric version，并可下钻到 Task、Run 和 Evidence。Acceptance rate、first-pass acceptance、rework、human intervention、cycle time 与 accepted-task cost 必须按任务类型/复杂度分层；不得把 LOC、commit 数或 Agent 数当生产力。

Benchmark 使用固定任务集、repo commit、环境与验收/评分版本，tuning 与 holdout 样本隔离；在隔离环境重放并记录不可复现条件。候选策略不能降低 acceptance criteria 或修改评分口径。改善流程为重复失败 → 版本化 proposal → 隔离测试 → 固定 benchmark 对比 → 有授权地采纳 → BI 复查；策略变更可追溯、可回滚，不能自行改写历史 Run 的评分标准。

| 验收 ID | 受入基准 |
|---|---|
| AC-WTG-001 | Project 是左侧首层；其下按 Engineering Run → Worktree → 本地 Branch 投影叶展开。Project Worktree Index 只汇总跨 Run/Worktree 状态；选中 Worktree 后才打开该 Run 的 App tabs。任务管理、Task Card、Infinite Canvas、Workflow/LangGraph、BI/Benchmark 和已启用 Plugin Apps 都归属同一 Run；Task Card 与 Canvas 是同级 App，CLI / Agent Session 从任务卡内打开 |
| AC-WTG-002 | 展开另一 Worktree 后，各 App、实体查询、底栏 Scope 和实时订阅同步切换；Project 切换后旧项目的 Worktree 不出现在列表和 Group Context 中 |
| AC-WTG-003 | Worktree 清单能显示 owner/Agent、branch、status、Runtime、PR、冲突/锁与最近活动；管理动作经权限、确认和幂等校验并写审计 |
| AC-WTG-004 | Project Worktrees 视图进入 `/worktree?project_id={project_id}`；直接访问、复制和刷新 Index / Group 深链后仍解析同一 Project 与 `worktree_id`；缺少或无效 Project 时不能静默切换到另一 Project；所有这些路由均不重定向到通用任务列表 |
| AC-WTG-005 | live Index 从授权 Project Worktree API 投影读取 owner/执行绑定/健康信号，按 owner/state/archive 筛选并按 cursor 续页；API 失败时显示错误且不显示本地 seed 结果；没有宿主 provider 时界面必须明确标为本地预览 |
| AC-WTG-006 | 归档/恢复必须先以当前 version 生成有期限 plan，再经用户二次确认；活动 Agent/Runtime 绑定阻止归档；确认后刷新授权 Index；此动作不得运行 `git worktree remove` 或删除 checkout |
| AC-WTG-007 | owner 候选只来自当前 Project 的认证成员目录；仅 `tenant_admin` / `project_admin` 可发起转派；用户选择候选后，系统以当前 Worktree version 创建 `assign_owner` plan，校验返回 Worktree / 操作 / 到期时间，并经二次确认；服务端在 plan / confirm 重验角色与候选成员状态；确认成功后重载授权 Index，失败、过期或成员目录读取异常时不乐观更新 owner |
| AC-WTG-008 | `GET /api/v1/projects/{project_id}/worktree-repositories` 必须使用当前 Bearer actor、`project:read` 与有效 Project membership，且只返回已绑定 Repository 的 ID/name/default branch；name 不得是 URL、主机路径或含控制字符。候选发现与 create/import 使用 `worktree:create`，仅 tenant_admin/project_admin/developer 可写。Index UI 只消费当前 Project 的服务端 Repository/候选投影，严格校验字段 allowlist、ID、分支、候选唯一性与回执的 Project/Repository/correlation 关联，不回退 seed；候选 ID 必须来自 Host Runtime。请求拒绝 path、repo_url 和命令；provider 在 Git 副作用前重验 membership/binding，并在返回 202 前幂等写入 operation、Worktree 归属、Audit/Outbox；缺少 provider 或 durable writer 时必须返回非成功响应且不产生成功投影；成功受理后刷新 Index。 |
| AC-WTG-009 | 生产 Project Selector 必须通过 `GET /api/v1/projects` 读取当前 Bearer actor 在当前 tenant 下的有效 Project membership；接口只返回 `project_id` 与允许的 role，使用稳定 UUID keyset cursor，单页不超过 200，并设置 `no-store`。客户端拒绝额外字段、无效/重复 ID、未知角色和不匹配游标；分页未完成时不得把未加载的深链判作无权，完整加载后未命中才显示不可访问；provider/请求失败时不得回退到本地 Project seed。API session/actor 切换时，Project directory、Worktree Index 与成员角色投影必须立即清除旧 session 数据，在当前 session 的授权数据重新返回前隐藏旧 Project 和管理入口。当前仓库没有持久 Project 名称 SoR，生产 selector 用明确的 `Project {UUID}` 标签，不借本地名称补齐。 |
| AC-TCI-001 | 从任务卡打开 CLI 后，工作目录、Runtime、允许路径和命令策略都与所选 Worktree 一致；越界请求被拒绝并审计 |
| AC-WTI-001 | Project Worktree Index 将 Git Worktree retention lock observation 与持久化 `locked` 字段分开；该 Git 锁只说明 Git 是否保护管理记录免遭 prune/移动/删除，不表示 Agent 活跃、编辑互斥或任务空闲；仅带可信来源且年龄不超过 30 秒的 `locked` / `unlocked` observation 可显示为确定状态；缺少 Runtime/provider、读取失败、缺少或过期时间戳、未来时间戳一律显示 `unknown`；unknown/unlocked 都不得视为 Agent 已停止，物理清理须检查独立活跃状态、完成 session/agent drain、重新观测并经受权 Repository/Runtime 执行 |
| AC-TCI-002 | 在线 任务管理、外部任务系统 与 Task Card 对同一任务显示相同 lifecycle version；只显示服务端允许的状态操作；领取/开始/完成/失败/取消/重试使用当前版本和幂等键；pending review 阻止完成；成功与冲突后刷新同一授权投影 |
| AC-TCI-003 | review submit 仅由当前 Worktree 的 active claimant 在 `in_progress` 发起；accept/reject 仅由非 claimant 的 `tenant_admin` / `project_admin` / `developer` 对 `pending_review` 决定；reject 必须给出理由；提交、通过和驳回都使用当前 lifecycle version、幂等键、correlation 与 append-only audit；accept 进入 `completed`，reject 进入 `failed`，跨 Worktree / stale version / 自我评审均拒绝 |
| AC-TCI-004 | 篡改 grant context、签名无效、issuer key id 未知或 payload 无效时，Local Runtime 必须 fail closed 且不得消费 nonce；有效 grant 必须绑定 key id、完整 `TaskExecutionContext` 与版本化签名域，验签后仍需重验当前 ACL / Runtime health；签名私钥只部署在受信任 grant issuer，Runtime 只配置公钥并至少保留旧 key 至在途 grant 过期（最长五分钟） |
| AC-TCI-005 | `POST /api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/cli-sessions` 必须使用真实 Bearer actor、`agent_session:start` scope、当前 Project writer membership 和 Worktree/WorkItem canonical link；仅 lifecycle version 匹配、任务为当前 Worktree 的 `in_progress` claimant、且 Worktree 有 Runtime binding 时才委托 provisioner；每个幂等请求最多启动一个 session，重试须比对覆盖 tenant/actor/project/repository/worktree/task/runtime/profile/lifecycle version 的 request fingerprint；响应必须关联 correlation ID、包含新鲜且有效期 ≤60 秒的 attachment ticket 并设 `Cache-Control: no-store`；状态过期返回 409，缺 Runtime/provisioner 返回明确非成功，未通过实时 ACL、grant 验签、nonce、Runtime health 或 OS sandbox 检查时不得 spawn |
| AC-TCI-006 | Task CLI PTY 必须只启动 server-approved executable/argv/cwd，清空宿主继承环境后注入获批变量；输入与 resize 必须有界，PTY output 保持字节流语义并带 session 序号；PTY 不能代替 OS sandbox，未接入隔离执行器、当前 ACL 与 TaskRun Audit 时，任何 REST provisioner 均不得启用该 adapter |
| AC-TCI-007 | Session status / cancel / reattach 必须使用 Bearer actor、专用 `agent_session:read` / `agent_session:cancel` / `agent_session:attach` scope、当前 Project writer membership、canonical Task/Worktree association 和非空 `X-Correlation-ID`；Runtime provisioner 必须再次核验 tenant/project/repository/worktree/task/actor/runtime/session 绑定及当前 ACL/Runtime health，并将操作关联 TaskRun Audit；status 仅返回有限 lifecycle state / exit code / updated_at，不返回终端内容或 ticket；cancel 幂等；reattach 只能为活跃 session 新签 ≤60 秒 single-use ticket 并使用 no-store 响应；归档 Worktree 禁止 reattach；缺少 provisioner 时返回非成功响应，前端不得重用旧 ticket 自动重连 |
| AC-TCI-008 | 页面内保留或由授权列表重新发现的 Task CLI Session 可调用状态刷新与幂等取消；断线或刷新恢复后的人工重连必须先读取当前状态，仅 `running` / `disconnected` 才请求新的一次性 ticket，校验 ticket/session/Worktree/Task 绑定和 ≤60 秒有效期后再重建终端；ticket 不得从浏览器缓存或 URL 还原 |
| AC-TCI-009 | `GET /api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/cli-sessions?limit=N` 必须验证 Bearer actor、`agent_session:read`、当前 Project membership 与 canonical Task/Worktree/Runtime 绑定；默认 limit 为 20、允许 1–50，响应仅含最近状态/exit code/updated_at 并设 `Cache-Control: no-store`，不得包含 ticket 或终端输出；缺少 provisioner 时 fail closed，恢复连接另行签发新 ticket |
| AC-TCI-010 | Task Card create/transition/review 与 Canvas 复合创建必须在任何授权查询、锁等待或写入前设置事务局部 statement_timeout 不高于 5000ms、lock_timeout 不高于 1000ms；超时使 owner 事务回滚，且不得留下业务写入、audit 或成功回执 |
| AC-CAN-001 | Canvas 中选中任务卡或 WorkItem 节点可打开其详情；任务状态变更实时反映到节点；从 Canvas 变更状态仍经过既有 Guard |
| AC-CAN-002 | Canvas Document 更新仅修改 viewport / frame / visual connector；需通过 Worktree ACL、writer role、expected version 和幂等校验；Frame / connector 越界引用被拒绝，connector 不作为 canonical WorkItem relation |
| AC-CAN-003 | 从 Canvas 新建任务卡时，WorkItem metadata、任务管理 lifecycle、Worktree association、Canvas Element、typed EntityRef、Audit 和 Outbox 在同一事务提交；相同 Idempotency-Key 的并发请求必须串行读取并返回同一组合回执，不得重复创建；失败不得留下部分任务或孤儿画布元素；操作通过 `work-item:write`、`canvas:write` 和同一 Worktree writer ACL，并以一个 `correlation_id` 串联 |
| AC-CAN-004 | Canvas 单画布兼容读取接口逐请求重验当前 actor、Project membership、Worktree 和 Canvas scope，继续使用完整 `(occurred_at,event_id)` 复合游标；新增 Worktree 级读取接口以非负有界 `stream_offset` 分页覆盖该 Worktree 的 Canvas 事件，offset 在每个 tenant/worktree 事务锁内分配并保持提交顺序，DB statement/lock deadline 分别不超过 5s/1s，limit 默认 50、上限 100，JSON 以十进制字符串表达 64 位 offset。两种接口均仅返回事件元数据，不暴露可能失效的 EntityRef 目标或 payload；客户端据元数据刷新已授权 projection。浏览器游标只是 Worktree-local resume hint；轮询 API 不得被视作服务端 durable consumer 或 NATS/SSE/WebSocket 实时推送 |
| AC-CAN-005 | live Canvas 元素移动必须通过当前 Worktree 授权的 Element update API，使用 `update_mode=position` 且只提交 x/y；服务端从当前锁定行保留其它字段，携带 Element `expected_version`、幂等键与 `correlation_id`；版本冲突后刷新投影，不得覆盖更新版本 |
| AC-CAN-006 | live Canvas 可暂存并创建/删除 Frame、将当前 Canvas 元素加入 Frame、创建/删除纯视觉连线；所有改动作为一个完整 Document draft 以固定 `expected_version` 和幂等键显式保存；引用必须属于当前 Canvas；视觉连线不得创建或暗示 canonical WorkItem/外部任务系统 relation；冲突不得自动重基覆盖新版本 |
| AC-CAN-007 | Frame 标题、坐标、尺寸和演示标记，以及 connector 颜色、线宽、路由、箭头与标签通过完整 Document CAS 保存；Text/Sticky Note 内容更新只允许无 typed/legacy EntityRef 且未锁定的当前 Canvas Element，使用 `update_mode=content` 且只提交 content，并使用 Element `expected_version`、幂等键和 correlation ID；Element 删除拒绝 locked Element，并在同一事务推进 Canvas Document version、移除 Frame membership/引用该元素的 connector、关闭 Element 与 EntityRef 版本并写 Audit/Outbox；删除仅影响 Canvas 表现，不删除 WorkItem；版本冲突不覆盖新版本 |
| AC-CAN-008 | 未锁定 Element 的宽、高、旋转值以 `update_mode=geometry` 单独更新且只接受 geometry 字段；服务端从当前锁定行保留其坐标、内容、locked/hidden、实体引用及 canonical 任务事实并校验数值范围；写入同一 Element Audit/Outbox correlation，成功或冲突后刷新授权投影；locked Element 不显示可编辑入口 |
| AC-CAN-009 | 浏览器 Canvas Outbox 投影消费者按 Worktree scope 恢复已校验的十进制 `stream_offset` 本地持久游标；每页仍逐请求重验授权，并且只有当前授权 projection 刷新成功后才保存下一 offset；损坏、无效、非单调或本地存储不可用时不前移游标并安全 at-least-once 重放。游标不授予访问权，不是 server-side consumer acknowledgement，不替代服务端 durable consumer checkpoint、NATS JetStream 或实时推送 |
| AC-GRP-AUTH-001 | Group API 客户端每次调用都通过宿主注入的 access-token provider 获取用户 JWT，并以 Bearer header 发请求；provider 同时带非敏感 session generation key，宿主必须在用户身份或登录会话切换时更新该 key，客户端立即清除旧身份的数据 projection 并重新加载；provider 缺失时不得调用网络，adapter 不持久化或记录 token/session key、不使用共享 API key、不把 token 放入 URL/WS，拒绝非 HTTPS 的远程 origin，401/403 不得退化为 seed 写入或模拟授权成功 |
| AC-CHAT-001 | 底栏切换 `WORKTREE` / `GLOBAL` 后，消息、checkpoint、工具调用与 Audit 均记录范围；`WORKTREE` 范围不可读取其他 Worktree 上下文 |
| AC-CHAT-002 | `GLOBAL` 发起跨 Worktree 编排时，L0 为每个目标创建明确归属的 L1 卡片，且不存在 L1 到 L1 的直接通信 |
| AC-CHAT-003 | `POST /api/v1/worktrees/{worktree_id}/chat/messages` 必须使用当前 Bearer actor、`chat:submit` scope、UUID `Idempotency-Key` 和显式 scope；WORKTREE 目标固定为路径 Worktree，GLOBAL 必须显式提供 1–20 个不重复目标；服务端先逐一解析当前 Project membership / GroupContext，再验证 EntityRef 所属目标，任何目标未授权时整个请求不得调用 L0；相同幂等键配不同 fingerprint 返回冲突；省略 `correlation_id` 时使用 `Idempotency-Key` 作为稳定 correlation；只在 workflow 接受后返回 202 run receipt，workflow 未配置时返回 503；执行器仍须在 resume 与每次 capability call 重验 ACL |
| AC-CHAT-004 | `GET /api/v1/worktrees/{worktree_id}/chat/targets` 必须要求当前 Bearer actor 的 `chat:submit` scope，并在同一 Tenant-scoped transaction 中锁定并授权路径 Worktree 与当前 Project membership；只返回当前 actor 仍有效成员所属的非归档 Worktree ID、Project ID 和名称，游标稳定且 limit 为 1–100；不得返回 checkout 路径或以目录结果授权写入；GLOBAL 提交仍须逐个重新解析 GroupContext，越权时整批不派发 |
| AC-CHAT-005 | 首次接受请求时 session/thread、user Transcript metadata 与受保护 payload、queued Run、幂等 receipt、dispatch event 与 Audit 必须同事务提交；同 actor/tenant/key 且 fingerprint 相同的 30 天内重放返回同 receipt 且不增加第二个 run/message/outbox；fingerprint 不同返回冲突且不写入；事务失败或 provider 未配置不得返回 202 |
| AC-CHAT-006 | Transcript 正文只允许经受信任 protector 加密后写入 W payload，T metadata 不含正文；Project Policy 保留期可配置且默认最多 90 天；到期清理可验证，crypto-erasure 或物理删除不能破坏不含正文的 append-only Audit；必须验证授权导出/删除、密钥轮换、RLS 与日志/outbox/checkpoint 无正文；当前 migration 虽已改为 ciphertext/wrapped-key schema，缺少真实密钥服务/清理 worker/导出删除路径时仍不得用于生产 |
| AC-PLG-001 | 当前 actor 可访问的 Engineering Run 中，服务端授权投影里的 active/compatible/authorized 插件作为 Run 同级 App 出现；撤权后移除入口并拒绝新 capability 调用，保留既有业务事实/引用；Worktree 只决定焦点和 CLI/Git 目标；本地预览开关不改变服务端状态 |
| AC-PLG-002 | 目标 `GET /api/v1/engineering-runs/{engineering_run_id}/apps?focus_worktree_id=...` 返回重新校验后的 active/compatible/authorized 最小 Run App 投影；要求 Bearer actor、当前 Project/Branch/Run membership 与必要的 Worktree grant，响应 no-store，不返回 secrets/grants/raw manifest；Registry ID 唯一稳定；UI 在加载/错误/身份变化时清除旧项且不 fallback。旧 `/api/v1/worktrees/{worktree_id}/group-apps` 仅为兼容路由，provider/schema/read 不可用时不得伪装成功 |
| AC-PLG-003 | Manifest、Registry revision、binding、grant 四类 Master 均有有效区间与 current-row 唯一约束；更新只允许关闭当前行并追加 successor，物理删除被数据库 trigger 拒绝；Registry Audit UPDATE/DELETE 被拒绝；五张表启用并 FORCE RLS。Migration 静态定义通过不代表已部署或真实 PostgreSQL RLS 已验收；manifest trust root/ingest、binding/grant lifecycle writes 与 capability gateway 仍须单独实现 |
| AC-GRP-DB-001 | Group PostgreSQL 生产部署必须分别配置 migration owner 与运行时 service role；运行时角色仅获得各 adapter 所需的 schema `USAGE` 与逐表最小 SQL 权限，不得为 superuser、BYPASSRLS 或表 owner；RLS policy 本身不授予 SQL 权限。必须使用目标环境实际登录身份验证权限、tenant/actor 隔离、拒绝越权读写及 append-only 约束。迁移不得假定未声明的全局应用角色；角色名、成员关系和 grants 由受控部署/bootstrap 清单显式提供 |
| AC-RUN-001 | 从 Task Card 发起的每次 CLI 执行都创建独立 `TaskExecutionRun`，启动幂等重放返回相同 Run；新的真实重试创建新 Run。Run 保存创建时的 Task/input/acceptance snapshot，并将 `run_id` 传给 Runtime；Worktree ID 是不阻止 Worktree 清理的历史快照 |
| AC-RUN-002 | Run 的执行器状态、Agent 声明、验证、人工接受/返工和集成结果独立呈现；只有明确的 verifier/human/integration 事件可以推进对应维度；缺失值保持 unknown，不能将 Agent 自报完成显示为验收通过 |
| AC-RUN-003 | Task Card 可按 Goal / Execution / Evidence / Feedback / Compare 浏览 Run 摘要与事件；每个 Evidence 只返回经过 ACL 校验的脱敏 metadata/digest/受控 locator，不返回 raw transcript、Secret、token 或完整 tool output |
| AC-RUN-004 | TaskExecutionRun 历史在 canonical Task Card 内读取，并与 EngineeringRun 导航/身份分离；目标 Run-scoped API 每次重验当前 actor、tenant、Project/Branch/EngineeringRun membership、WorkItem grant 和可选 Worktree 关联，使用有界稳定游标、no-store 与字段 allowlist。现有 `/api/v1/worktrees/{worktree_id}/work-items/{work_item_id}/runs` 仅是 Worktree compatibility endpoint；详情限制 100 Event/100 Evidence，禁止返回任意 details、locator、原文或大输出；状态维度各自取最新非空事件，认证 API 不可用时 fail closed |
| AC-WTG-010 | Project Worktree Index 可进入 Project 级 Quality & Improvement 视图；所有指标显示公式、分子/分母、单位、时间窗、coverage 与版本，并能下钻至授权 Task/Run/Evidence；unknown 数据不作为零计入分母，结果按 task type/complexity 分层 |
| AC-WTG-011 | 固定 Benchmark 重放使用版本化 task/repo/environment/acceptance/scoring snapshots，并分离 tuning/holdout；候选策略不得改标准；proposal 经过隔离对比和授权采纳后可回滚，历史分数保持原口径 |
| AC-WTG-012 | Project Worktree Index 与 Run/Worktree directory projection 只返回最小脱敏身份/状态字段，不包含主机绝对 checkout path 或可反推出主机目录的 locator；浏览器无法提交路径覆盖可信绑定；仅受信任 Host/Repository capability 或受控 Runtime bridge 可解析 checkout 位置 |
| AC-WTG-013 | 需求/设计与实现审计必须区分 SCM Repository master、Project 授权关联、候选目录、显式可空 Run→Repository binding、HostEnvironment+RepositoryId+generation root registration 和 Worktree checkout 路径。Run 候选列表需同时复验 Project membership 与 Run read grant，但不得隐式绑定；NULL binding、撤权/缺权、缺失或过期 root generation、缺失 lifecycle provider 时 Worktree create/import/CLI fail closed；任何面向浏览器/Agent/Plugin 的响应均不含原始宿主路径。当前仅为设计验收目标，直至 owner store、provider 与数据库/运行时验收齐备 |
| AC-WTG-014 | Project 授权关联支持 0..N 且 default 可空、仅用于界面偏好；解绑前置 retiring 冻结新引用，Run/Worktree owners 在本地事务迁移/退役引用并回幂等回执；失败或未知保持 retiring；新鲜 owner 回执及零活动引用复核通过后才可最终解绑 | WTG-027、§50.3.4 |
| AC-TRACE-001 | 一次从 Canvas 或底栏聊天发起的任务操作，可由同一 `correlation_id` 串起 Worktree、WorkItem、TaskCard、TaskExecutionRun、CLI Session、Canvas Element、Plugin 调用与 Audit |
| AC-ERUN-001 | Project → Engineering Run → Worktree → Branch 主导航保持身份与深链；canonical path 为 /projects/{project_id}/runs/{engineering_run_id}/worktrees/{worktree_id}?tab={app_id}；旧 branch 路径忽略 branch_id 并兼容重定向；canonical 目标重新解析并授权当前 Project/Run/Worktree membership/binding，Branch 授权仅用于需要远端 SCM 的操作；点击 Worktree 后才加载所属 Run tabs，Branch 为本地 checkout 投影叶，Worktree 只设 focus/CLI target；右侧 Task/Canvas/BI 数据按 Run 授权 | P0 |
| AC-ERUN-002 | Run Context/API 对每个实体域复验 membership 与 capability；跨域命令调用 owner API，同 owner DB 事务使用 Outbox，消费者经 Inbox 幂等去重；前端不能跨域表写入或直接使用 stored procedure | P0 |
| AC-ERUN-003 | 同一 Run 切换 Worktree 时 RunContext/context_version 保持 owner 与授权身份，workspace/checkout/binding version 在独立 focus/focus_version 中改变；撤销 Project 或 Run grant 后再次解析拒绝，Worktree 命令另验 Worktree capability；兼容旧 API 时仍复验 Branch grant；列表不泄露路径，不自动选择首个 checkout | P0 |
| AC-INFRA-001 | 增加 Rust-native Infrastructure Manager 与 versioned backend/profile/binding 契约，支持用户自有或远端 Linux 环境，并为 K3s 提供受控 discover/provision/readiness/start/stop/drain/upgrade。一个 HostEnvironment 可拥有多个 Multipass instance 与多个 K3s cluster，一个 K3s cluster 可由一个或多个受管 guest/node 组成；不预设“单共享 cluster”或“每 Run 独占 cluster”。Project/Run 的 placement 由版本化 Infrastructure Profile 显式指定 shared pool、Run dedicated 或 pinned cluster 策略，配置缺失/冲突时 fail closed。Provider 不得以商业用途、席位或用量计划限制核心能力；版本准入按具体许可履约路径及完整 SPDX/SBOM 检查，活跃社区以近期发布/维护及公开渠道核验。Multipass 是本地/CI Linux VM 与 K3s guest 的首选管理路径，其它 provider 是经 capability 协商的 fallback/远端路径；native Hook、租约/CAS、操作幂等和 BI 证据与现有体系一致。Namespace 不独自构成不可信 Agent sandbox，缺 execution capability 仍禁用；不得静默改变用户全局 WSL 配置或回收他人环境 | P0 |
| AC-INFRA-002 | Rust Host Infrastructure Manager 通过受限 Multipass adapter 管理本地/CI Linux guest 中的多个 K3s cluster；`MultipassInstance`、`HostEnvironment`、`K3sCluster` 与 Kubernetes node 是不同身份；Run binding 固定目标 cluster ID/generation，provider owner ledger 管理 cluster 到 instances/nodes 的精确映射。Admission 必须同时核算 Host 与目标 cluster 的可分配资源、保留量、非渡口负载和未过期 reservations，任一项未知/不足则拒绝创建/扩容。VM image、cloud-init、K3s 版本/digest、CPU/内存/磁盘、操作 owner 和状态版本必须固定并审计。只有可信 Manager 可调用 Multipass daemon；Task CLI、Agent 与 Plugin 不得获得 daemon/socket、任意 Multipass 子命令、任意宿主 shell 或未审核 host mount。Worktree 内容通过显式授权、路径校验和有界的 guest workspace bridge 暴露；Guest ready 不等同于 Agent sandbox ready；生产/远端集群保留独立 provider。设置在 Advanced Settings → Infrastructure；导航固定为 Project → Engineering Run → Worktree → Branch | P0 |
| AC-ERUN-004 | 目标 CLI TaskExecutionRun 由 Project/Run owner 授权，Worktree 与本地 ref/commit 是可选且独立复验的执行上下文；仅远端 SCM 工具调用需要 Branch grant。当前 CLI schema/API 仍依赖 repository/branch 与 Worktree binding，迁移完成前无宿主 Run 的 CLI 必须 fail closed。在准入短事务中复验当前权限、Run/Task 关联、可选 Worktree binding 和版本快照，绑定 V2 Runtime fence；旧无归属记录只读，不猜回填或重复启动。附件 ticket 签发、status/cancel/reattach 均复验已存身份；生产 provisioner/OS sandbox、取消恢复、独立验证及结果回写另行验收 | P0 |
| AC-ERUN-005 | 每张新 Task Card 写入 canonical `(tenant_id, project_id, engineering_run_id)` owner；Run 列表按该身份分页，Worktree 可选关联且必须属于同一 Run。Canvas 创建、CLI admission、Session attach 与 TaskExecutionRun list/detail 校验当前 Project/Run owner 和可选 Worktree binding；Branch 不参与 Task owner 身份，只有 SCM 操作要求 Branch grant。现有数据库/owner writer 仍使用 repository/branch tuple，必须经版本化 migration、历史对账、权限负向测试和目标 DB/RLS 验收后才能启用 hostless Task。旧无 owner 记录保持只读，不自动回填 | P0 |
| AC-ERUN-006 | Engineering Run 默认打开同级 Task Cards App；列表只消费带当前宿主 Bearer 会话的 canonical Run-scoped API，逐页最多 12 条、响应最多 2 MiB、当前仅驻留一页并限制最多浏览 100 页；服务端未授权/未开放时显示明确阻断或错误状态，不得回退 Worktree 旧列表、seed 或浏览器演示任务。卡内 CLI 在执行准入、Runtime sandbox、取消/恢复、独立验证与结果回写闭环验收前必须禁用 | P0 |
| AC-ERUN-007 | 目标 Task Card 写能力由当前 Project/Run grants 与 `work-item:write` 决定；如命令绑定 Worktree，则另行验证同 Run 的有效 Worktree binding。Branch grant 仅用于远端 SCM。当前 writer 仍通过 Worktree-scoped API 推导旧 repository/branch owner tuple，目标 DB migration/grants/RLS 与 hostless Task owner 切换未验收，因此 hostless Task 创建仍必须 fail closed；幂等、审计、Outbox 与本地恢复约束继续适用，Task CLI 不随 Task Card 创建自动开放 | P0 |
| AC-ERUN-008 | Run 的可见性、创建、列出、读取与授权仅由 Project/Run membership/grants 决定，不要求远端宿主 Branch 或 Worktree binding；固定主树 Project → Engineering Run → Worktree → Branch。Worktree binding 只控制该 Run 下的 checkout 子树与焦点操作，Branch 叶由可信本地 checkout observation 生成，缺失/过期显示 unknown，不能隐藏 Run 或伪造分支。仅远端 SCM 操作要求 Branch grant。认证 hostless create、exact idempotent replay、Project list、RunContext 和无 Run grant 的不可见性已通过 disposable PostgreSQL HTTP acceptance；目标库部署、实际 API-login membership、历史 reconciliation、完整 Worktree binding、hostless Task owner migration 与线上撤权/并发仍开放。Task/CLI/Schedule 不得借用空 Branch 或 mock 降级执行 | P0 |
| AC-ERUN-009 | 无 Worktree focus 的 hostless Run 必须能从 Run 目录入口打开 Run-owned Task Cards list/create；该页面不渲染 Worktree-bound App tabs，聊天 scope 为 GLOBAL。选中 Worktree 时才打开其 Run tabs，将 checkout 设为 WORKTREE focus；Run/Project 授权由服务端按当前 membership/grants 复验，URL 不构成权限事实 | P0 |
| AC-UI-NEUTRAL-001 | 所有面向用户的导航、标签、帮助、空态、错误与宣传文案使用 Star 的中性能力名称，不得使用第三方产品名进行对标或仿制；只允许对真实启用的连接器/服务配置事实性显示服务商名，内部 adapter ID 不得成为产品标签。中英日等支持语言须一致 | P1 |
| AC-TASK-DATA-001 | 所有历史演示 Task Card (`wi-001`..`wi-030`，以及独立桌面端 `wi-001`..`wi-004`) 与其演示专属关联必须从产品运行时移除；Runtime seed/MSW task history 不提供这些任务，Tauri MockDb 不生成 WorkItem，Tauri/browser-dev 无本地 mock fallback，缺少 canonical Run provider 时 fail closed。validation/comment mock endpoint 不得为这些 ID 返回历史数据。升级仅过滤精确已知 ID 的浏览器持久化数据并保留其他用户数据。不得用前缀清理数据库记录或把旧 ID 映射到 Canvas；隔离测试 fixture 仅能使用 `test-*` ID，不得进入产品 seed、MSW 任务历史或业务投影。服务器端旧行不按 mock 假设删除，未归属行保持 unknown/不可执行，直至显式 reconciliation | P0 |
| AC-EVENT-001 | 当前领域事件基线为 PostgreSQL SoR + Transactional Outbox + NATS JetStream；Kafka/Fluvio 不在运行依赖；新增 broker 前需经 ADR 和同 workload 的保留/回放/资源/恢复基准 | P1 |

**Phase 1 host-session 回归状态（2026-10-15）：** `frontend/src/lib/run/runDirectorySession.test.tsx` 增加四个测试案例，覆盖无 host session fail closed、有效 host session 可创建 client/焦点 Run、401 授权失效清理 client/focus，以及 session generation 变化时清除旧 focus 并 dispose/abort 旧 client。`npm run typecheck` 通过；Vitest 未启动，因缺少 `@csstools/css-parser-algorithms/index.js`。这些测试不证明生产 host authentication、trusted SCM ingest/grants writer、目标 DB/RLS、Run Apps migration 或真实执行闭环，Phase 1 保持开放；详见 [Phase 1 host-session 报告](reports/PHASE-ERUN-DIRECTORY-P1-HOST-SESSION-REPORT.md)。

### 50.8A 多 Agent 并行、资源预算与 Rust 桌面性能

Agent 执行核心采用小核心、可组合工具/扩展、明确生命周期事件、可分支持久历史及按需压缩上下文；渡口须自建 Rust 核心、并行调度、权限和插件运行边界，不得把 Pi/Node 运行时嵌入产品执行链。Agent 并行按 Project → Engineering Run → Worktree → Branch → Agent/Plugin 分层资源控制：内存、CPU 并发、子进程、文件描述符、磁盘/事件队列、模型请求并发和时间预算均须显式配置；未知预算不得按无限容量处理。

调度器按依赖 DAG 只派发已就绪任务，并在 Project/Worktree 间采用有界配额与公平调度；禁止无界 fan-out。队列必须有容量和背压，阻塞时延迟/拒绝新 Run 或降低并发；取消、deadline、插件撤权和 Worktree drain 必须传播到子 Agent/进程并完成回收。Agent lease、文件/资源 claim、Git retention lock 是不同信号；Git lock 不能代表 Agent 活跃、文件互斥或安全清理。Agent 间协作通过受授权、可重放的 coordinator/event 契约，不允许跨目标 L1 Agent 直接通信。事实事件须持久化且不可静默丢弃；可重建的高频进度投影可合并/节流，并携带稳定序号和 `correlation_id`。

Rust 桌面端以 Rust 为 UI 与执行控制的主要实现边界，尤其是 Worktree Index、Agent/Run 时间线、Canvas 大场景和卡内 CLI。界面只保留当前页/视口及有界缓存；Worktree/Run/Canvas 使用游标分页、虚拟列表/视口裁剪、增量投影、共享不可变快照与按需获取详情，终端输出和大证据写入有界 ring buffer 或磁盘 artifact，不复制进多个 UI store。不可见面板暂停轮询与重绘；CPU/IO 工作不在 UI 线程运行；异步队列、worker pool、Canvas 索引和资源缓存均须有容量/淘汰策略。插件采用隔离进程或受限 WASM 等运行时及版本化 capability manifest；撤权先拒绝新调用，再 drain/cancel 在途操作并回收资源；主进程不得加载任意 native 插件代码。

性能目标须以设备档位和实测 workload 建立，不臆造内存/延迟数值。基准记录设备、Worktree/Run/Canvas 数量、活跃 Agent 数、desktop 进程树 peak RSS、空闲/高峰 CPU、首屏与事件更新 p95 延迟、取消/drain 时间及测量覆盖率；预算阈值先标记 `TBD-MEASURE`，完成基线测量后才能作为 release gate。

Evaluator API v2 为每条 HookRule 提供 phase scope。旧的无 phase 规则继续只适用于 Worktree archive/cleanup；v1 policy 保持既有 canonical JSON 与 digest，并仅能在 archive/cleanup phase 使用。Run admission 规则只允许使用 actor authorization、lifecycle version 与 Runtime health typed facts；不支持的 phase/fact 组合必须在验证时拒绝并 fail closed。REST 已提供条件式 Run admission producer contract：锁外最多等待 2 秒取得 Runtime readiness/fence，等待期间不得持有 DB transaction/row lock；readiness 最多新鲜 5 秒，fence 必须至少留有 5 秒提交余量且 TTL 不超过 30 秒。随后在短事务内重授权、重读 Worktree/Task/lifecycle/有效策略并执行 Rust evaluator。Allow 事务必须原子写入不可变 HookSet snapshot、Run/start event、Hook ledger 与 Run `hook_evaluated` 镜像，两个事件共享 `tenant_id + event_id`；Deny 只写无 Task/Run FK 的 Hook ledger，不创建 Run。事务提交后，Runtime adapter 必须消费绑定完整 Task/Worktree/Runtime/profile/request fingerprint 的一次性 fence 并在 spawn 前再次校验。`TaskCliSessionProvisioner` 默认不声明 producer；当前仓库没有生产 adapter 装配，因此当前运行环境必须保持 publish/rollback 拒绝与 Builder 禁用，coverage 不得宣称 Run admission 已实际部署。无 producer 时 Project/Worktree policy publish/rollback 服务拒绝该 phase；Builder 依据服务端 capability 禁用该选项。
| 要求 ID | 要求 | 优先级 |
|---|---|---|
| PAR-001 | Run/Agent/Plugin 启动先通过分层 CPU/内存/进程/IO/时间预算 admission；实际值、估计值和未知值分开记录 | P0 |
| PAR-002 | scheduler 使用依赖就绪、Project/Worktree 配额与公平调度；有界队列支持背压、取消、deadline、进程回收与 drain；禁止无界 fan-out | P0 |
| PAR-003 | Agent 活跃 lease、文件 claim、Git retention lock 和 Git merge conflict 独立建模；冲突/观测过期显示 unknown 并阻止危险管理动作 | P0 |
| PAR-004 | 多 Agent 只能经 coordinator 交换受授权 command/event；Run 独立身份、事件序号与 `correlation_id`，GLOBAL 编排禁止 L1→L1 直接通信 | P0 |
| PERF-001 | Rust 桌面 UI 对 Worktree、Run、Canvas 和 CLI 输出使用分页/虚拟化/按需加载及有界缓存；不可见视图暂停订阅，事实事件不能因 UI 合并而删除 | P0 |
| PERF-002 | 性能基准记录设备档位、workload、desktop 进程树峰值内存、CPU、p95 呈现延迟与 coverage；目标先经测量定标，未定标值标记 `TBD-MEASURE` | P0 |
| PERF-003 | Rust UI 线程不得执行阻塞网络、磁盘或高开销图计算；后台 worker/queue、Canvas 索引与插件资源有明确上限、取消和淘汰策略 | P0 |
| PERF-004 | Plugin 按版本化 capability 与资源预算隔离；热插拔按“停止新调用 → drain/cancel → 回收 → 更新投影”执行；禁止主进程加载任意 native code | P0 |

| 验收 ID | 受入基准 |
|---|---|
| AC-PAR-001 | 所有 Run/Agent/Plugin 启动均经过分层预算 admission 与公平调度；并发上限、队列容量、拒绝/等待原因及 CPU/内存/进程实际值可观测；超限触发背压而非无界扩张 |
| AC-PAR-002 | 用户取消、deadline、撤权与 Worktree drain 可传递到所有子 Run/进程；完成或报告明确未能回收状态；持久化事实事件完整，不因进度合并丢失 |
| AC-PAR-003 | Agent lease / file claim / Git lock / merge conflict 分别显示来源与新鲜度；过期信号为 unknown；Git lock 不单独授权 archive/cleanup |
| AC-PERF-001 | 桌面基准使用版本化大列表/Canvas/Run/终端负载；只保留当前页/视口与有界缓存，确认列表虚拟化、Canvas 视口裁剪及不可见面板停更；设备内存/延迟阈值在测量后设定并记录版本 |
| AC-PERF-002 | Worktree/Run/Canvas/CLI 的网络、磁盘和图计算不阻塞 Rust UI 线程；队列与缓存达到上限时按背压/淘汰策略工作，UI 显示可解释的限流状态 |
| AC-PERF-003 | 插件更新先关闭新 capability 调用，在途调用按版本化 drain/cancel policy 收敛，资源释放后才切换 Registry projection；插件崩溃不能拖垮桌面主进程 |

### 50.8B Schedule Loop 与 Engineering Loop

渡口分别定义 **Schedule Loop**（何时/为何触发工作）和 **Engineering Loop**（一次 Run 如何逐轮推进工作）。二者共享授权、资源 admission、事件账本、cancel/deadline 和 drain 契约，但不得合并成单一“循环状态”。Schedule Loop definition 是带版本的配置事实；每次触发建立不可混淆的 `schedule_occurrence_id`，受租约、fencing token 与幂等键保护，只有 admission 成功后才创建独立 `TaskExecutionRun`。手动启动不伪装成 schedule occurrence。

Schedule Loop 必须复用现有 Automation/Workflow 架构边界：`domain-automation` 的 versioned Rule 是唯一 schedule definition/occurrence source；Phase 9F3 已有真实 recurrence parser、bounded materializer 与 PostgreSQL occurrence/lease adapter，但尚无生产 rule API/持久 worker 和 occurrence-to-Run admission，不能把本地 substrate 说成 production Schedule。Workflow/LangGraph 消费已接受的 occurrence 并编排 Run 内步骤；`star-scheduler` 只负责依赖 DAG 就绪，不负责计时；Canvas Workflow 的 Schedule Trigger 作为 Automation adapter，不另建竞争的 rule store、cron daemon 或 occurrence identity。实现和迁移状态必须区分事件自动化、源码/隔离 DB substrate 与已装配的生产 schedule worker。

Schedule Loop 必须定义时区/事件触发、目标 Task 与 scope、pause/disable、最大并发、重叠策略、misfire 策略（skip/coalesce/受限 catch-up）、重试预算、退避/jitter、deadline 和告警。重复调度以 occurrence ID 去重；worker lease 到期可被重新领取，但旧 worker 的 fencing token 失效后不能写入结果。暂停阻止新 occurrence；取消当前 schedule 可按 policy 继续或取消已接受 Run，但行为必须显式且可审计。DST、系统重启和队列过载不能导致无界补跑。

Engineering Loop 是单一 Run 内受限的 `Plan → Act → Observe → Verify/Evaluate → Continue / Request Review / Complete / Stop` 周期。每轮使用不可变 Task Contract / acceptance snapshot；每轮只追加结构化的决策、验证、证据引用与资源事件，不持久化 chain-of-thought 或大段日志。必须设 `max_iterations`、总时间/资源/模型请求预算、无进展与振荡检测、重试/backoff 和明确 stop reason。达到验收可结束；需人工评审时进入 review gate；预算耗尽、反复无进展、撤权或无法回收子进程时停止并显式标出失败/待处理，不得无限自我调用或降低验收标准。恢复 Run 前重新授权，并从最近已提交 loop boundary/checkpoint 接续。

Run detail 应能折叠查看每轮输入摘要、采取的工具/命令类别、外部可观测结果、自动验证、continue/stop 决策、迭代耗时/预算和证据链接；BI 可观察 loop completion、iteration-to-acceptance、no-progress/stall、重试与资源消耗，但不得优化“迭代数越多越好”或以模型调用数作为生产力。Workflow/LangGraph 是 Worktree 下既有同级 App，Schedule Loop 的管理入口留在 Workflow 或 Task Card，不新增 Worktree 树层级。

| 要求 ID | 要求 | 优先级 |
|---|---|---|
| LOOP-001 | Schedule Loop definition 必须版本化保存 trigger/timezone/目标 scope/并发与 overlap/misfire/retry/deadline/pause policy；修改不改写已创建的 occurrence/run | P0 |
| LOOP-002 | 每个触发创建稳定幂等 occurrence，使用带 fencing 的 worker lease 与 bounded dispatch；重启/过期 lease 可恢复，旧 worker 不得提交迟到结果 | P0 |
| LOOP-003 | Engineering Loop 仅在独立 TaskExecutionRun 内执行；每轮保留结构化 Plan/Act/Observe/Verify/Decision 边界，Task Contract/acceptance snapshot 不得在循环中被改写 | P0 |
| LOOP-004 | Engineering Loop 必须受迭代、时间、内存/CPU/process/provider 请求预算约束，并检测无进展/振荡；撤权/cancel/deadline/预算耗尽都要收敛到明确 stop reason 和 child drain 结果 | P0 |
| LOOP-005 | Loop 投影和 BI 由 occurrence/RunEvent/Evidence/Audit 派生；可重建进度可合并，durable occurrence/verification/review/stop facts 不得丢弃，loop 指标不得奖励迭代数或调用量本身 | P0 |
| LOOP-006 | A valid hostless Schedule Rule MAY deterministically materialize and durably persist an occurrence with remote Branch metadata absent. The occurrence snapshot MUST retain non-nil tenant/Project/Run/Repository/Worktree/Task/Profile identities and positive pinned Profile/HookSet versions with digests; nullable Branch replay MUST be idempotent. Materialization does not authorize admission or execution; the current Run binding and run-as authorization must be revalidated, and a binding that requires a remote Branch must reject a branchless occurrence. | P0 |

| 验收 ID | 受入基准 |
|---|---|
| AC-LOOP-001 | 相同 schedule occurrence 重放只创建一个 Run；schedule version、occurrence ID、target GroupContext 和 idempotency 可追溯；手动 Run 与 scheduled Run 的来源不同 |
| AC-LOOP-002 | 暂停/重启/DST/misfire/overlap/lease expiry/fencing/queue full 的场景遵循配置策略；catch-up 与并发有硬上限，取消行为可审计，过期 worker 不能写结果 |
| AC-LOOP-003 | 每次 Engineering Loop 只能在 acceptance snapshot 未变更时继续；完成须满足受信验证/人工 review；预算耗尽、stall、oscillation、撤权或取消均有明确终止原因和已回收/未回收 child 状态 |
| AC-LOOP-004 | Task Card Run Detail 可显示各 loop iteration 的结构化摘要、工具类别、可观测结果、验证、耗时/预算和 stop reason；不暴露 chain-of-thought、Secret 或未脱敏大日志 |
| AC-LOOP-005 | Resume 从 loop boundary/checkpoint 续做时重新校验当前 actor、GroupContext、Worktree、Plugin capability 和 Task Contract/version；重放副作用仍由幂等 Domain Command 收敛 |
| AC-LOOP-006 | BI 只按固定公式报告 scheduled success/misfire、loop acceptance、iteration-to-acceptance、stall/rework 与资源成本；unknown 有 coverage 标记且原始迭代数不是优化目标 |
| AC-LOOP-007 | Schedule rule Master/SCD2、append-only rule Audit/Occurrence/Event 和带 TTL 的 Work dispatch state 具备 tenant FORCE RLS；tenant/rule/version/UTC-slot 复合唯一键、target/Profile/HookSet snapshot、DST/timezone/policy version 与 monotonic lease generation 可被重复迁移及并发/replay 场景验证；只有 domain/schema/dispatch substrate 而未完成生产 rule API、Run writer/Auth/Outbox/BI 时不得声称 AC-LOOP-001/002 通过 |
| AC-LOOP-008 | 首版 Rule 的 `run_as_actor_id` 必须等于已授权创建者，所有后续版本和 occurrence snapshot 身份一致；数据库拒绝伪造初始主体、替换 successor run-as 或伪造 occurrence 身份；worker 每次触发读取实时 Project/Run 授权并记录拒绝原因，撤权、目录/权限服务不可用或身份不完整时 occurrence 不得产生 TaskExecutionRun |
| AC-LOOP-009 | Schedule→Run admission 必须按 Schedule、Run/Execution 两个 owner 的本地事务形成可恢复流程：Schedule owner claim occurrence 并通过自己的 Outbox 发出稳定幂等命令；Run owner 在自己的 Inbox/事务内复验当前 run-as ACL、target/profile/HookSet 与 Project/Run quota，至多创建一个 provisional non-executing TaskExecutionRun、reservation、RunEvents 和 admission-result Outbox；Schedule owner 消费结果并在自己的 Inbox/事务中重验当前 lease/fence/deadline，再写 admitted_run_id、occurrence event、schedule_run_outbox 与 confirmation command；Run owner 消费 confirmation 后才发布 Infrastructure demand。相同 occurrence/key/payload 重放返回同一 Run ID，payload 冲突、撤权、授权源不可用、target 漂移、配额不足或 stale fence 必须 fail closed；过期/取消通过 owner command 补偿。禁止跨 owner 直接写表或共享分布式事务；确认、容量、readiness 和独立 Runtime gates 通过前不得执行。仅有 schema/DB 关联约束不得判为通过 |
| AC-LOOP-010 | 每次 Schedule trigger/retry/resume 必须重新解析当前 RunInfrastructureBinding 与显式 Infrastructure Profile placement policy，并将 binding revision、HostEnvironment、精确 K3s cluster ID/generation、namespace/runtime identity 与预算引用固定进 TaskExecutionRun snapshot。Run/Execution owner 在 provisional-admission 本地事务中复验 Project/Run 执行预算并创建非执行态 Run/Reservation/RunEvents 与 admission-result Outbox；Schedule owner 确认当前 occurrence fence 后，Run owner 再通过自己的 Inbox/事务消费 confirmation 并写入版本化幂等 Infrastructure-capacity demand Outbox。Infrastructure owner 通过自己的 Inbox 与事务独立检查/预留 Host 与所选 cluster 两级容量，再异步交由 Rust Host Infrastructure Manager 管理所选 Multipass instances/K3s cluster。禁止跨 owner 直接写表或分布式数据库事务。任一层容量未确认、未知或不足时不得启动 executor；K3s API/node/CRI readiness 与独立 Agent Runtime sandbox readiness、当前授权及 binding revision 均复验通过后才能启动。旧 binding/cluster generation、撤权或 readiness 未知/失败均 fail closed；不按 Worktree/Agent 盲目复制 VM/control plane。类型化 V2 binding/demand/capacity contract 与 Host/cluster generation readiness validator 有 Rust focused tests；此门只校验值/证据，不授权 run-as 或启动进程；9F4D-3C1 已增加 Infrastructure owner Inbox receive adapter，完成同事件幂等接收与 terminal receipt replay 的隔离 PostgreSQL 集成验证，但该 adapter 不做容量预留且不实现授权解析；worker、placement resolver、owner stores/consumer、Run snapshot/reservation writer 与目标环境验证仍未完成，Schedule 继续 fail closed；不得以宿主 PoC 代替。当前测试阶段最多保留 2 个已登记 Multipass instance（含 Stopped/Deleted 记录），契约单测不创建 VM |
| AC-LOOP-011 | Verify branchful and branchless canonical snapshots, deterministic materialization, durable persistence and replay; reject absent/nil required local identities, malformed optional Branch, invalid Profile/HookSet versions or digests. Prove that an occurrence with no Branch cannot pass an admission contract requiring Branch scope; no Run starts without current authorization and later capacity/readiness gates. |

实施对账（2026-10-02）：Phase 9F1 已在 `domain-agent::engineering_loop` 提供 Run-local bounded controller 代码切片，固定 Profile/Task Contract/acceptance/HookSet/Validation identity，限制 iteration、wall-clock、CPU/RSS、child process、provider calls、output/event buffer 与 per-Run tool concurrency，并输出 digest-only receipt。验证通过只进入 AwaitingReview，不自动修改 Task 状态。该切片尚未接 Run admission/Auth recheck、CLI/OS process、durable checkpoint/Outbox、Schedule occurrence、BI 或跨 Run 公平调度；当前 Profile v1 没有累计成本预算字段，retry/backoff 也未实现，因此 LOOP-003/004/005 与 AC-LOOP-001..006 仍未整体通过。

实施对账（2026-10-02，Phase 9F2）：domain-automation::schedule 加入版本化 Rule、target/Profile/HookSet snapshot、UTC-slot key、DST/overlap/misfire/retry/deadline policy 与 lease-fence DTO；新增 automation schema 五表 W/T/M 与 SCD2、append-only、FORCE RLS、fencing、terminal TTL guards。该阶段仅交付 domain/schema substrate。

实施对账（2026-10-03，Phase 9F3）：加入固定版本的 `cron 0.17.0` + `chrono-tz 0.10.4` recurrence parser、DST gap/fold 与 misfire/cursor bounded materializer，以及 PostgreSQL current-rule reader、occurrence idempotent persistence、`SKIP LOCKED` claim/reclaim、heartbeat、retry/exhaustion、deadline finalization、terminal transition 与 Work TTL purge。disabled Rule 在 materializer 和 adapter 两层 fail closed；lease-expired audit event 记录被回收的旧 attempt 与旧 fencing generation。候选槽扫描与 DST 转换探测各有 32,768 次硬上限；窗口过宽时调用方必须拆分后续页。PostgreSQL 18.6 disposable loopback cluster 中 migration 重复应用两次、五张表 FORCE RLS catalog check 通过；非 superuser runtime role 实跑 4 个 integration tests（RLS/idempotency、并发 claim/fencing、retry/TTL/reclaim、deadline/exhausted lease），最终 domain release tests 26/26 通过。此为本地 disposable DB 证据，不是目标库部署/grants。生产 rule API、clock/worker、occurrence→Run/reservation/RunEvent/Outbox 原子 admission、BI/Auth/target DB 仍开放；production Schedule capability 继续关闭，AC-LOOP-001/002 未整体通过。

实施对账（2026-10-04，Phase 9F4A）：新增 Run-scoped Schedule Rule list/get/create/revise API；每次请求复验 Project binding 与 Run grant，写事务重新验证当前 Run-owned Worktree、Task link、Profile、Provider/Skill/Grant catalog 和有效 HookSet，并排除 future-dated facts。CAS successor revision 使用同一 transaction timestamp 收口 SCD2 边界；过期幂等 key 先精确删除再执行至多 64 条其他 stale cleanup；Outbox 的复合 FK 固定其 Run 与 Rule revision 一致。显式启用 `jsonwebtoken` RustCrypto，修复原依赖只含 PEM 解析、没有 RS256 crypto provider 的运行时配置缺口。Focused Rust check、6 个 Schedule Rule 模块测试和 PostgreSQL 18.6 disposable 重复迁移/RLS/约束场景已通过；production `build_group_router` 的四种未认证请求均返回 401，四种签名 JWT 缺少所需 scope 时均返回 403，携有效写 scope 的超限 body 返回 413，拒绝响应含 `private, no-store` / `Vary: Authorization`。scope/body-bound 请求用 lazy pool，不进入 PostgreSQL；仍未覆盖成功授权的 role/Project/Run ACL、target binding、page bounds、并发 CAS/replay 或目标 PostgreSQL/RLS/grants。worker、occurrence producer、TaskExecutionRun/reservation/RunEvent admission 与 BI consumer 仍开放，不得声称 Schedule Loop 已生产可用。逐项合同见 [SRS](requirements/SRS-AUTOMATION-SCHEDULE-API-001.md)、[基本设计](design/BD-AUTOMATION-SCHEDULE-API-001.md)、[详细设计](design/DD-AUTOMATION-SCHEDULE-API-001.md) 和阶段报告。

实施对账（2026-10-04，Phase 9F4B）：Rule 创建者作为 run-as principal 写入每个版本化 Schedule Rule revision；API 只从已授权创建者取得该主体，successor 复用第一版本身份，DB trigger 禁止伪造初始 creator、替换后续身份，并校验 occurrence 与精确 pinned Rule revision 身份一致；domain 与 PostgreSQL occurrence snapshot 均持久携带主体。Disposable PostgreSQL 18.6 fixture 用历史两版 Rule（首版创建者与 successor 编辑者不同）和旧 occurrence 验证历史回填；迁移在一个事务持有 DDL 表锁时由 schema owner 暂时越过自身 FORCE RLS、停用仅阻断回填的旧 guard，随后恢复所有 guard/FORCE RLS。验证通过 Domain 26/26、API 身份拒绝 1/1、五个 PostgreSQL adapter scenarios；目标 DB migration principal/grants 未验收。后续 worker 每次无人值守触发必须重新读取该主体当前 Project binding 与 Engineering Run grant；撤权或无法确认 ACL 时不得创建 Run。该 phase 尚未实现 worker/Run admission，故 AC-LOOP-008 尚未整体通过；Launch Profile 权威 resolver、目标数据库/RLS/grants、最终 quota/Auth/target recheck、Reservation/TaskExecutionRun/RunEvent、Outbox consumer 与 BI 仍开放。
实施对账（2026-10-24，WLD-3 hostless occurrence）：domain materializer now accepts a validated Rule without remote `branch_id`; the PostgreSQL contract adds forward-only nullable-Branch and required-canonical-identity checks, while the adapter uses null-safe Branch equality for idempotent replay. A branchless snapshot can persist but does not grant Schedule admission, authorize `run_as_actor_id`, reserve resources or enable execution. Rust/Cargo 1.99.0 plus the local disposable PostgreSQL runner passed 47/47; domain tests passed 31/31, two focused Schedule Rule API authorization tests passed 1/1 each, and Schedule PostgreSQL integration passed 6/6. worker/owner saga, target DB grants, Infrastructure binding/reservations, Runtime sandbox, native Hook, readiness and independent validation remain open.

实施对账（2026-10-05，Phase 9F4C-A）：新增 `occurrence_dispatch.admitted_run_id` 复合 tenant FK 和数据库状态迁移守卫，只允许 dispatch 从 `leased` 进入 `admitted` 时绑定 Run，且已绑定 Run 不可替换；DB trigger 不知道 worker 提交的当前 lease owner/generation，未来 writer 必须在条件更新中校验 owner、generation、lease expiry 与 occurrence deadline。Run 必须来自同一 tenant、Project、Run scope、原 occurrence、固定 run-as 和 schedule-origin agent channel。新增 tenant FORCE RLS、append-only `automation.schedule_run_outbox`，以复合 FK 固定 occurrence、Rule revision 与 TaskExecutionRun，insert trigger 校验主体/来源。Disposable PostgreSQL 18.6 runner 双次应用完整 migration chain，验证 8 张 Schedule 表 FORCE RLS、admission 正向关联、run-as 错配、已绑定 Run 替换与 Outbox UPDATE 拒绝，以及非 superuser tenant 隔离；runner 未单独测试其它 source/channel mismatch 或 DELETE/TRUNCATE 拒绝。既有五个 adapter 场景通过。此切片只建立数据库持久化约束；当前尚无生产 admission writer、触发时 Project/Run ACL 与 target/profile/quota 最终复验、Reservation/RunEvent 同事务写入、Outbox consumer 或 BI/Benchmark 投影。因此 AC-LOOP-009 未通过，Schedule production capability 继续关闭。

实施对账（2026-10-05，Phase 9F4C-B enable-time authorization）：API 写入身份与固定 run-as 身份分离；创建启用规则时在同一写事务复验创建者的当前 Project/Run writer grant 与 Run active 状态，启用 successor 时复验锁定 Rule 的原始 `run_as_actor_id`；停用只需仍有权限的规则管理员，可在创建者撤权后停止 Rule。当前 Branch binding 必须仍有效。除定向 `star-api-rest --all-targets` check、rustfmt 和纯角色策略 helper 单测 1/1 外，9F4C ACL runner 现在使用 disposable PostgreSQL 18.6 的 canonical Project/Branch/Run directory fixture 调用实际授权 helper：active grants 通过，Project/Branch/Run 各自撤权与 paused Run fail closed。runtime role 对 directory ACL 表只有 SELECT 权限。授权查询在 Rule 写事务中读取当前 ACL，但不锁定 grant 行，因此同时发生的撤权竞态未证明会严格串行；完整 REST 写事务回滚与生产目标数据库 grants 也未覆盖。该 gate 只保护 API 启用操作，不能替代 AC-LOOP-008 对每次触发、重试、恢复的复验；worker/admission writer、能力/目标/配额复验、原子 Run admission 与 BI 未完成，AC-LOOP-008/009 仍未通过。

#### Phase 9F4A Rule API acceptance gate

`SCHED-API-001..010` 的详细要求及验收证据由 `SRS-AUTOMATION-SCHEDULE-API-001` 维护。阶段关闭前须通过目标 Run/Project 授权正负例、Worktree/Task/Profile/HookSet 解绑与漂移拒绝、并发 CAS、相同/冲突幂等键、Audit/Outbox rollback、FORCE RLS 与 runtime grants 验证；代码存在或 source-text 检查不视为通过。API 子集通过也不等于 Schedule occurrence→Run 的 AC-LOOP-001/002 生产闭环通过。

#### Phase 9F4B immutable run-as identity acceptance gate

创建者由创建请求中已通过当前 Project/Run 写授权的 actor 确定；请求 body 不接受 `run_as_actor_id`。迁移按每个 Rule 最早 revision 的 `changed_by` 回填历史行，首版必须满足 run-as 等于 creator，之后数据库检查 successor 保持同一主体；每个 occurrence 将主体复制进专用快照列，并由数据库确认其与精确 pinned Rule revision 一致。occurrence worker 必须在每次新触发、重试与恢复前，以该主体复验有效 Project membership、Run grant 与当前执行 capability；撤权、身份目录不可用或 ACL 事实不能确认时，occurrence 记为拒绝且不得产生 TaskExecutionRun。当前仅实现身份存储和不变式，未启用 worker；Schedule execution 必须 fail closed。

#### Phase 9F4C-A Schedule Run admission persistence acceptance gate

数据库仅允许 `leased → admitted` 转换时绑定不可变的 `admitted_run_id`，并检查 dispatch 状态及 fencing/attempt 序列不变量；trigger 不验证 worker 提交的当前 lease owner/generation。Schedule owner 必须用条件更新校验当前 owner、generation、lease expiry 与 occurrence deadline。Run、occurrence、Rule revision、tenant/Project/Engineering Run、schedule 来源、agent channel 与 run-as 必须一致；Schedule Run Outbox 保持 append-only、tenant FORCE RLS 与复合关系约束。该 schema 是两个 owner 已提交事实间的持久化关联，不授权 Run owner 写 Schedule 表，也不要求把两侧事实塞进同一事务。AC-LOOP-009 关闭前，必须分别验收 Run-owner provisional admission/result、Schedule-owner fenced link/confirmation、Run-owner confirmation/Infrastructure demand、丢失响应重放与 owner-command 补偿；生产 DB grants、消费者幂等和 BI coverage 仍需验证。

#### Phase 9F4C-B Rule enable-time run-as authorization acceptance gate

创建启用 Rule 或将 disabled Rule 重新启用时，API 必须在写事务内读取并复验固定 run-as actor 的 current Project/Run writer grants 与 active Run；current Branch grant 必须存在。修改规则的编辑者仍单独通过当前 Project/Run 管理授权。目录 ACL runtime role 对授权表只取得 SELECT 权限，并可执行受 tenant/actor/scope 检查的授权锁 helper。停用 Rule 不依赖 run-as actor 仍有权限，使管理员在撤权后可以安全停止后续计划。Disposable PostgreSQL 18.6 canonical ACL fixture 覆盖 active developer authorization、Project/Branch/Run 任一撤权和 paused Run 拒绝；Phase 9F4C-C 验收这些 ACL 撤权与 Rule enable-time authorization 的项目级事务锁排序。完整 create/revise rollback 与生产 target grants 仍待验证。该 API gate 不满足无人值守的每次触发要求；新触发/retry/resume 仍须由 Run owner 在 provisional-admission 本地事务重验权限与 execution capability。

#### Phase 9F4C-C Schedule run-as ACL mutation serialization acceptance gate

启用 Rule 的 run-as 授权事务与该 Project 的 Project、Branch、Engineering Run grant 插入/更新/撤销必须持有同一项目范围事务 advisory lock。授权事务在确认当前租户、actor、Project、Run 与 ACL bindings 后先取锁，再用后续 SQL statement 读取当前授权；grant mutation trigger 也须先取得同一把锁。撤权先提交时，新授权必须读到已撤权并 fail closed；授权事务先取锁时，重叠撤权必须等待至 Rule 写事务提交，再对后续授权请求生效。锁按 Project 隔离，不应把不同 Project 的 Schedule 授权全局串行化；运行角色不得获得 canonical ACL 表 UPDATE 权限。Disposable PostgreSQL 18.6 双连接测试必须分别覆盖 Project、Branch、Run grant 撤权等待与撤权提交后的拒绝。此门只证明 Rule 写授权和 grant mutation 的竞态顺序，不代表无人值守 worker 已经接线；每次触发/retry/resume 的实时 run-as、target、Profile、HookSet、quota 重验以及原子 Run admission 仍须 fail closed 直至实现。

#### Phase 9F4D Schedule admission 与 Multipass multi-cluster Run binding acceptance gate

Schedule Rule 不固定 VM instance。每次 trigger/retry/resume 都使用已复验的 canonical Engineering Run 当前 `RunInfrastructureBinding` 与显式 placement policy；TaskExecutionRun 保存不可变 binding ID/revision、HostEnvironment、精确 K3s cluster ID/generation、provider/profile digest、namespace/runtime identity 和预算引用。Run owner 在自己的事务中创建非执行态 Run/Reservation/RunEvents/result Outbox；Schedule owner 消费 result 后在自己的 Inbox 事务复验当前 fence，再写 occurrence link/event/Schedule Run Outbox 与 confirmation；Run owner 收到 confirmation 后才在本 owner 事务写 versioned/idempotent Infrastructure demand。Infrastructure owner 通过自己的 Inbox/事务解析 placement 并检查/预留 Host 与所选 cluster 两级容量，不跨 owner 直接写表或等待 VM 操作。TaskExecutionRun 可在非执行态等待 readiness，但必须等到 Schedule confirmation、Host/cluster reservations、Manager receipt、所选 cluster 全部 owned guests aggregate readiness、K3s API/node/CRI 与独立 Agent Runtime sandbox 均有当前证据后才启动 executor。placement 缺失、未知/不足容量、stale binding/cluster generation、授权/ACL 不可读、stale occurrence fence 或 readiness 未达成时保持 fail closed。`domain-infrastructure` V2 Rust binding/demand/capacity/readiness contracts 已实现，Schedule/Run owner admission consumers、confirmation receipt、authoritative resolver、worker、Infrastructure owner stores/consumer、Run snapshot/reservation writer 与目标环境验证仍未完成；不得把既有宿主 Multipass/GitOps PoC 当作产品闭环证据。详见 [Schedule SRS](requirements/SRS-AUTOMATION-SCHEDULE-API-001.md) v0.31、[Schedule BD](design/BD-AUTOMATION-SCHEDULE-API-001.md) v0.30、[Schedule DD](design/DD-AUTOMATION-SCHEDULE-API-001.md) v0.30 与 [Infrastructure DD](design/DD-LOCAL-INFRASTRUCTURE-001.md)。

Phase 9F4D 的容量边界须保持两个独立 Infrastructure/Run owner：Run/Execution owner 在自己的 provisional-admission 事务内复验并预留 Project/Run 执行预算、创建非执行态 TaskExecutionRun 与 Run 事实及 admission-result Outbox；Schedule owner 复验 occurrence fence 并确认后，Run owner 才在后续本地事务消费 confirmation 并发出幂等 Infrastructure demand。Infrastructure owner 用自己的 Inbox/事务在同一 owner 边界内校验并预留 HostEnvironment 和精确 K3s cluster 两级容量。两项 Infrastructure reservations 必须一致受理/释放，但不得跨 owner 合并为分布式事务。Run 对象可以处于 awaiting_infrastructure，任何 executor start 都必须等待双层容量确认与 K3s/Agent Runtime readiness，并在启动前重验 ACL、placement 和 binding revision。已实现的 `domain-infrastructure` V2 contract 固定 cluster ID/generation 与容量快照输入，并提供 Host/cluster headroom 的纯函数候选评估；候选不是 reservation，digest 不代表授权，run-as 必须在每次 admission 重新授权。现有 Project/Run reservation 和计划中的双层 Infrastructure reservations 是不同 owner 的数据，见 Data Design v2.1 与 Infrastructure DD v0.33。

### 50.8I Run infrastructure binding 与双层 capacity demand 的领域契约
The v2 binding stores ClusterPlacementPolicyV1 as a typed field and includes its wire value in the deterministic binding digest. The Infrastructure acceptance carries separate host_capacity_reservation_id and cluster_capacity_reservation_id; readiness evidence echoes both and rejects either mismatch or nil value. The current test phase is capped at two registered Multipass instances in total, counting stopped and recoverable/deleted entries because their disk data may remain; Rust contract tests remain VM-free.


Rust workspace 必须以带显式 `schema_version=2` 的 provider-neutral 领域类型表达 RunInfrastructureBinding snapshot 与发往 Infrastructure owner 的 capacity demand；不支持的 wire version 必须 fail closed。snapshot 固定 Tenant/Project/Branch/Engineering Run、HostEnvironment、精确 K3s cluster ID/generation、placement result、provider/profile identity/revision/digest、Run namespace、Runtime profile identity/revision/digest 与资源预算；digest 必须确定性覆盖全部 pinned 字段及 schema version。Multipass-managed K3s cluster 与独立 remote K3s 是首批 provider kind，VM/instance 名称和 Multipass 命令不得进入 Run-facing contract。

Infrastructure demand 固定唯一 event/correlation、owner scope、TaskExecutionRun、Schedule Rule revision、occurrence、binding snapshot、预算与有效 deadline。消费者用 `(tenant_id, occurrence_id)` 作幂等 scope。容量合同分别携带 Host 与 cluster 的总量/allocatable、保留量、非渡口 commitment、未过期 reservations、freshness 与目标 generation；无法计算 Host 或 cluster 任一层时 fail closed。契约拒绝未知 schema version、nil identity、非正 revision、无效 Kubernetes 单段 RFC 1123 label、负预算、无正 runtime deadline、无效需求期限，以及与 snapshot 不一致的 tenant/project/branch/run/budget。SHA-256 摘要只提供不可变内容指纹，不提供授权或真实性证明；真实授权必须由 admission writer 每次 trigger/retry/resume 复验固定规则创建者 `run_as_actor_id` 的当前 Project/Run 权限，撤权或 ACL 不可读取时 fail closed。

该领域契约切片已实现并有定向 Rust 验证，但尚未连接 authoritative binding/placement resolver、SQL/Inbox/Outbox、Run writer、Host/cluster reservation stores 或 Rust Multipass Manager。它不得被视为 Schedule execution、VM provisioning 或 Agent sandbox 已可用。

### 50.8C 可扩展 Agent Execution Profile：Agent、Memory、Skill、Context、Validation

Agent 执行能力按稳定契约组合，不把某个 CLI、模型、记忆实现、Skill 格式、上下文算法或验证器写死进 Task/Worktree 身份模型。`AgentExecutionProfile` 是版本化 Master，引用具名且版本固定的 `AgentProvider`、`MemoryProvider`、`SkillRegistry`、`ContextAssembler`、`ValidationProvider`、`LoopPolicy` 与资源预算；Provider 可由内建 Rust 实现或通过隔离 Plugin capability 提供。新增实现应只注册兼容 provider/version/manifest，不改变 `work_item_id`、`run_id`、Worktree 关系或已有历史 Run 语义。未支持的 provider/capability 必须显式标为 unavailable，不得用 mock 或空成功冒充。

Phase 9E-1 Rust profile verifier 使用 ≤65,536 字节 serialized document、版本化 schema、固定字段顺序 JSON SHA-256、排序去重引用与明确上限；verified wrapper 只暴露不可变借用。Phase 9E-2 resolver 将 snapshot 与当前 bounded Provider/Skill catalog、grant、effective HookSet 和 Worktree lifecycle 逐项精确匹配，漂移 fail closed。Phase 9E-3 建立 Profile Master/SCD2 + append-only Audit，scope/schema/digest 一致且两表 FORCE RLS。Phase 9E-4A 增加 Run Profile snapshot all-or-none、Run/document tenant/project/可选 Worktree scope 与 digest CHECK，不建立 Profile 外键。Run、Profile、guard 三份 migration 在隔离 PostgreSQL 数据库执行，guard migration 重复应用通过；无 Profile 的旧 Run 与 Project/Worktree 两类完整快照插入成功，部分 tuple、tenant/project/Worktree scope 与 digest 不一致的 5 类负例均被拒绝，Profile FK 数为 0；临时数据库已清理。Phase 9E-4B2 已提供 Project/Worktree Profile 生命周期 publish/disable/reenable/rollback API 代码切片；当前 Provider/Skill/Grant catalog adapter、生产 Run writer、目标 DB 部署与资源 admission 仍开放，恢复或创建 Run 仍需外层完成 actor ACL/GroupContext 授权。

Phase 9E-4B3 将当前授权视图中的 verified effective Hook policy 映射为 Profile/Run admission 使用的 `HookSetSnapshot`：存在 Worktree restrictive overlay 时采用其 policy-set ID，否则采用 Project baseline ID；version 与 lowercase digest 取自经 Rust verify 的 effective snapshot。该切片只提供身份桥接，不解析 Provider/Skill/Grant catalogs、不创建 Run，也不预约资源；缺失或不一致的策略继续 fail closed。

Phase 9E-4B4 固定 Task Card CLI admission 的两类 profile identity：`approved_launch_profile_id` 只标识 Local Runtime 可启动的 executable/argv/environment policy，`execution_profile_id` 标识 Agent、Memory、Skill、Context、Validation、Loop、HookSet 与资源策略，不得相互代用。新 Run 必须绑定经过当前 Provider/Skill/Grant resolver 验证的 Profile ID/version/digest/document snapshot；request fingerprint、Run admission fence 和 Runtime spawn receipt 都分别绑定 Agent Execution Profile 与 Approved Launch Profile identity。Profile snapshot、Task/acceptance、effective HookSet、RunEvent/Hook ledger 与资源 reservation 必须在最终短事务按既定原子边界提交。旧 Run 的幂等重放保留旧指纹语义；新请求指纹引入显式版本，避免新增字段破坏历史 idempotency key。B4 阶段审计时 CLI API 尚无 `execution_profile_id` 输入；C1 后已补入独立选择与请求字段，C2 已实现 current catalog migration、bounded SQL reader、Arc snapshot 与最终 revision/HookSet recheck；C3 已增加条件式 Run/Profile/resource reservation writer 与跨 Worktree quota admission；C4 已交付双 Profile spawn-fence contract 与 Run identity projection；C5 已增加 shared DTO、signature v2 及 Local Runtime nonce/fence 原子 consume foundation。但 catalog publisher、生产数据装载、真实 Runtime lifecycle/production caller、目标 DB/Auth/RLS 与完整 BI 仍未完成，因此新 Run 继续 fail closed。Profile/catalog 预取不得在持有 DB row lock 时执行；锁内重新授权、锁定并重读 DB-owned Profile/HookSet 与版本事实，外部依赖必须通过短时有效且可校验的版本 fence 绑定。
Phase 9E-4C1 已增加与 Approved Launch Profile 分离的 AgentExecutionProfile 选择输入和 Task Card 选择器。选择器只读当前 Worktree 有界 Profile metadata，要求显式选择，不提供 seed/default 回退；列表超过单页上限时保持启动禁用。带 Profile ID 的新请求使用含版本标记的幂等指纹；缺少该字段的旧 Run 重放仍使用原序列化指纹。REST 新 Run 路径要求 provisioner 显式声明 Profile-bound admission 能力，该能力默认关闭；C1 只交付身份/选择 seam，不代表新的 Profile-bound Run 已可用。C2 已增加权威目录 schema、bounded read/recheck 与 Arc snapshot 代码切片，但 publisher、生产装载和生产 Run writer 尚未完成；C3 已交付条件式 Run/resource writer；C4 已增加双 Profile spawn-fence contract、Run identity columns 与 Run Detail 投影；C5 已增加本地 Runtime fence-consume foundation，但未接 production caller，因此仍不得创建或启动 Profile-bound Run。

Phase 9E-4C4 的一次性 `TaskRunSpawnFence` 绑定 tenant/actor/Project/repository/Worktree/Task/Runtime/lifecycle、原请求 fingerprint、当前 catalog revisions、effective HookSet、bounded ResourceBudget，以及分别解析得到的 Approved Launch Profile 与 AgentExecutionProfile ID/version/digest。版本化、domain-separated `spawn_fence_binding_digest` 覆盖完整绑定；Run 只保存 digest 和两个 Profile 身份，不保存可复用的 opaque fence ID。Run Detail 可追溯实际声明的两种 Profile。Runtime 必须在授予进程能力前原子消费一次 fence，重验 actor ACL、scope/lifecycle、两份 Profile 当前版本、catalog/HookSet revisions 与资源预算，并激活或拒绝 reservation；缺字段、错绑、过期、重放或消费失败均不得 spawn。原 `request_fingerprint` 继续承载客户端请求幂等身份，server-resolved versions 纳入独立 fence binding digest，避免不同 revision 导致相同请求幂等键产生多次执行。Local Runtime 现存 `domain-local-runtime::task_execution` 仅校验签名 grant、scope、Approved Launch Profile ID/字段、canonical checkout、有效期和一次性 nonce；签名 context 不含 Launch Profile version/digest、AgentExecutionProfile、catalog/HookSet/ResourceBudget 或 C4 fence，helper 也未接入生产 provisioner/OS spawn，不能视为 C4 Runtime consumer。

Phase 9E-4C2 的每次执行目录读取只包含已验证 Profile 引用的 Provider（最多 5 个）、Skill（最多 128 个）与当前 GrantSet，不复制 tenant-wide Provider/Skill catalog。Rust `CurrentExecutionCatalogSnapshot` 用不可变 Arc-backed slices 共享并行 admission 所需目录，估算快照载荷上限 1 MiB。Fence 绑定 Profile ID/version/digest、tenant/Project/Worktree scope、Provider/Skill revision、GrantSet ID/version 与观察/过期时点；TTL 最长 5 秒，最终 admission transaction 至少保留 1 秒并重读来源 revision。漂移、越界、失效或来源不可用都必须回滚且不创建 Run。读取 Skill capability labels 前先以数据库聚合预估 heap，超过 384 KiB 即拒绝，避免超限 labels 先进入 Rust heap。

Phase 9E-4C2 已增加 `db/migrations/2026-10-01-multica-agent-execution-catalog.sql`：Provider、Skill、GrantSet 是 Project-scoped Master/SCD2，能力关联规范化存储，Provider/Skill revision 为 M 投影，catalog audit 为 tenant-scoped append-only Transaction；迁移包含 FORCE RLS、parent/child same-transaction guard、deferred capability-count guard、SCD2 guard、revision bump 与脱敏审计。`star-api-rest::execution_catalogs` 只查询 Profile 引用 ID；preflight/final admission 使用短 REPEATABLE READ transaction，锁定 Profile、revision projection 和当前 GrantSet，并复核 current snapshot resolver、revision fence 与 effective HookSet。Arc snapshot 随 readiness command 传递，不逐条复制 catalog entries。

当前仍是 fail-closed 接入切片：catalog publisher/source mutation API、生产 Provider/Skill/Grant 数据装载、目标数据库/RLS grants、真实 Auth/Project ACL 与生产 Runtime reservation lifecycle 未完成；`supports_current_execution_catalogs()` 和 Profile-bound Run capability 保持默认关闭。C3 migration/Rust writer 在隔离环境增加了 Run Profile/ResourceBudget/Loop snapshot 与 Project-wide reservation 原子提交，但不代表目标环境部署或新 Run 已开放；待接 Runtime activation/release、过期 epoch/reservation maintenance、Outbox/Run outcome BI 和 C4 双身份 spawn fence 后才重新评估 capability gate。

每个 Run 创建时保存不可变的 `execution_profile_snapshot`：各 provider ID/API version/实现版本、Skill ID/version/content digest/capability grant、Memory policy 与引用摘要、Context assembler version/budget/source digest、Validation suite/version/命令标识与 toolchain digest、Engineering Loop policy、Schedule occurrence（若有）和资源预算。快照只保存复现与审计所需引用、版本、脱敏摘要和 digest，不保存 Secret、未脱敏提示正文、原始大日志或模型隐式推理。provider 更新不得回写历史快照；恢复 Run 时复核当前授权并明确记录使用原版本还是兼容的新版本。

MemoryProvider 必须实施 tenant/project/worktree/task scope、读写 ACL、来源/时间/置信度或审核状态、TTL/保留与删除策略；跨租户或未获批的 scope 不得被 ContextAssembler 读取。SkillRegistry 发布不可变 manifest，声明版本、内容 hash、输入输出契约、所需 capability、资源需求、兼容 API 与撤销状态；Run 固定本次实际采用的 Skill 集合，skill 更新/撤销不改变旧记录。ContextAssembler 按 Task Contract、当前 Worktree 授权可见的仓库资料、获批 memory 与 skill 说明构建有预算、可归因的 Context Packet；必须保留 source provenance 与 compaction 边界，超预算按策略压缩可恢复材料，不能丢掉 acceptance criteria、权限约束或作用域信息，且不能把 compaction 摘要冒充原始证据。

ValidationProvider 与 AgentProvider 解耦：验证 profile 独立定义固定命令/规则版本、环境与输入 digest、覆盖的 acceptance criterion、结果、耗时/资源和 Evidence 引用。Agent 的“完成声明”不能成为验证通过；未运行、不可复现或缺证据必须记为 unknown/blocked。Benchmark 固定 profile 与验证标准，改进提案可以比较 Agent/Model/Skill/Memory/Context/Loop/Validation provider，但不得自行修改验收或评分标准；BI 按 profile/version/任务类型/复杂度/数据覆盖率分析有效交付、人工投入、返工、质量、成本与资源，不能把 Agent 数、调用次数或迭代次数单独当产出。

第一期可通过 `AgentCliAdapter` 调用已有 CLI；适配器由 Rust 执行控制面托管，采用 typed request/response、直接 executable+argv（不拼接 shell）、允许列表环境变量、已授权的 canonical Worktree cwd、文件/网络/tool capability 显式授权、stdin/stdout/stderr 与事件队列上限、deadline/resource budget、取消 token 和子进程树回收。CLI 不能授予权限、扩大 scope、改变 Task Contract、选择未批准的 Validation 标准或直接提交“已验收”结论；adapter/provider 版本、退出状态和可审计 Evidence 必须进入 Run。该 Phase 1 接入只是一种可替换 provider，不把任意第三方 JavaScript runtime 作为产品执行核心，也不能妨碍未来 Rust-native Agent/Memory/Skill/Context/Validation 实现。

每个项目可选择性提供版本化 `ProjectEngineeringManifest`（脚手架/工程适配包）：任务模板、仓库内 Agent 指引、构建/测试/格式/静态检查命令 ID、验收夹具、环境要求、artifact 映射与 redaction 规则。manifest 与 repository commit/digest 绑定，命令仅引用服务端批准的 executable/profile，不执行仓库或 Agent 自带的任意脚本作为特权命令。第一期可适配已有项目 CLI、AGENTS/任务说明和验证入口；以后可生成/安装统一工程包，但不要求所有项目先重构。

| 要求 ID | 要求 | 优先级 |
|---|---|---|
| AEC-001 | Agent Execution Profile 及 Agent/Memory/Skill/ContextAssembler/Validation/LoopPolicy Provider 具有稳定、版本化 API/capability contract；每个 Run 固定实际 provider/version/hash/profile 与授权快照，升级不改历史 | P0 |
| AEC-002 | MemoryProvider 强制 scope/ACL/provenance/TTL/保留边界，ContextAssembler 不得读取越权或跨 tenant/project/worktree 的记忆 | P0 |
| AEC-003 | Skill manifest 固定 ID/version/hash/capability/resource/compatibility；授权和撤销在执行时复验，历史 Run 固定本次版本 | P0 |
| AEC-004 | ContextAssembler 提供预算、source provenance、压缩边界和可恢复引用；Task Contract、acceptance、permission 与 scope 不得被静默截断 | P0 |
| AEC-005 | ValidationProvider 独立于 Agent 完成声明，保存规则/toolchain/input digest、criterion coverage、结果和 Evidence；缺失值保留 unknown | P0 |
| AEC-006 | 第一阶段可通过 Rust-owned CLI adapter 接入现有 CLI；必须 direct argv、allowlisted env、canonical cwd、显式 capability、bounded I/O、deadline/cancel 与进程回收，不接受 CLI 自授权限或自判验收 | P0 |
| AEC-007 | ProjectEngineeringManifest 可按 repository commit/version 增加任务约定、验证入口、环境和证据映射，新增项目适配不改变 Task/Run 主身份模型 | P1 |
| AEC-008 | BI/Benchmark/Improvement 按 Execution Profile/Provider/Loop/Validation 版本切片并固定评分标准、coverage 与复现条件；改进可回滚且不得自改验收标准 | P0 |
| AEC-009 | Run admission 仅接受经 schema、scope、canonical SHA-256 与 bounded-value 校验的不可变 Profile snapshot；Agent/Memory/ContextAssembler/Validation/LoopPolicy/Skill capability 不得超出当前 grant，当前 Provider/Skill/HookSet/Worktree 状态必须与 snapshot 相符且不得静默回退 | P0 |
| AEC-010 | AgentExecutionProfile 持久化为 Project/Worktree scoped Master/SCD2；document、scope/schema/digest 一致；revision 单调，active/disabled 仅以 successor 表达，禁止历史覆写/删除；Audit append-only + FORCE RLS；Run Profile ID/version/digest/snapshot 全空或全有，snapshot scope/digest 与 Run envelope 一致，不依赖当前 Master 存活 | P0 |
| AEC-011 | Worktree current Profile 只读 API 每次验证 Bearer actor、`worktree:read`、tenant RLS 与 Project/Worktree binding；列表有界分页且只返回元数据，详情经 Rust verifier 校验 scope/schema/digest，响应 `no-store`；该读取不等价于 Run admission、Profile publish 或当前 Provider/Skill/Grant 解析 | P0 |
| AEC-012 | Profile 生命周期 API 只接受有界 typed document 与授权后的 Project/Worktree scope；expected-version CAS 下发布 successor、停用、恢复或回滚，Profile revision 与对应 append-only Audit 必须同事务提交；Rust 重验 schema/scope/digest，历史版本不可改写，响应 `no-store` 且不回传完整 document | P0 |
| AEC-013 | Task Card CLI Run 分别绑定 Approved Launch Profile 与 Agent Execution Profile；请求幂等 fingerprint 固定两个用户选择的 ID，server-resolved 的两份 ID/version/digest、scope、catalog revisions、HookSet 与 ResourceBudget 纳入版本化的一次性 Runtime fence binding digest 和 Run snapshot；缺少当前 catalogs、resolver、snapshot writer 或 fence consumer 时 fail closed，历史 Run replay 保持版本化指纹兼容 | P0 |
| AEC-014 | Task Card 只呈现当前授权范围内的 bounded Profile metadata，必须显式选择 AgentExecutionProfile；超出单页上限、列表无效或读取失败时禁用新 Run，不得回退到 seed/default；新增 Profile identity 使用版本化指纹且保留旧 Run replay 的原指纹 | P0 |
| AEC-015 | 当前 Provider/Skill/Grant 读取必须来自权威 store；只投影所选 Profile 引用的最多 5 个 Provider、128 个 Skill 与当前 GrantSet，以 ≤1 MiB 的 Arc-backed bounded snapshot 和 ≤5 秒 revision fence 绑定精确 scope/Profile；最终短事务至少保留 1 秒 fence 并重读来源 revision，漂移、过期或未装配 adapter 时 fail closed | P0 |
| AEC-018 | Runtime spawn fence 必须是有界、短 TTL、opaque 且一次消费；binding digest 覆盖 tenant/actor/Project/repository/Worktree/Task/Runtime/lifecycle、请求 fingerprint、两份 Profile 的 ID/version/digest、catalog revisions、effective HookSet 与 ResourceBudget。新 Run 保存 launch Profile identity 与 binding digest，Run Detail 返回脱敏身份；Runtime 在 process create 前复验当前授权/版本/预算并 consume once；缺失、错绑、漂移、超时、重复消费或 adapter 未安装均不建可运行 Run、不 spawn，capability 保持关闭 | P0 |

| 验收 ID | 受入基准 |
|---|---|
| AC-AEC-001 | 两种 Agent/Memory/Skill/ContextAssembler/Validation/LoopPolicy provider 能以不同版本挂入同一 Task/Worktree 契约；历史 Run 仍显示原版本与 digest，未知 capability 明确 unavailable |
| AC-AEC-002 | 尝试跨 tenant/project/worktree/task 读取 memory/skill/context 均被拒绝并审计；合法来源可追溯到 source ID/version/digest，TTL/撤销后不能新读取 |
| AC-AEC-003 | 超出 Context budget 时保留 Task Contract/验收/scope/permission，压缩来源可审计且 raw evidence 不被改写或伪造 |
| AC-AEC-004 | Agent 报告完成但 Validator 未运行/失败时 Run 仍分别呈现 declared/verified/accepted/integrated 状态；每项通过判定可下钻到 Evidence |
| AC-AEC-005 | CLI adapter 验收拒绝 shell 插值、未批准 executable/env/cwd/capability 和越界 I/O；超时/取消会结束子进程树或明确记录未回收，重放保留相同 Run/幂等语义 |
| AC-AEC-006 | ProjectEngineeringManifest 跟 repository commit/version 固定；换项目 manifest 可换验证命令与夹具而不改 WorkItem/Run 身份，未配置时按明确的项目 capability 缺口处理 |
| AC-AEC-007 | BI/Benchmark 对两个 profile 做同标准对比，能展示任务分层、人工介入、返工、验证结果、实际/估算成本和 coverage；proposal 经隔离验证、批准采纳与回滚，评分历史不变 |
| AC-AEC-008 | Profile 解码拒绝未知 schema/字段、非 canonical 列表、digest 篡改、越 scope、越 grant、Memory 缺失或超限、ContextAssembler/LoopPolicy capability 越权、Context 丢失关键约束及 Loop/资源预算越界；Project profile 只能在同 Project Worktree 使用，Worktree profile 必须精确匹配；每项负向边界拒绝，历史 digest 不因后续 profile 更新改变 |
| AC-AEC-009 | Provider/Skill 缺失、撤销、版本或 digest 不匹配、Grant 变更/过期、effective HookSet 改变、Worktree 进入 draining/archive 均拒绝 admission；目录超限、乱序、重复也拒绝；resolver 不复制 Profile snapshot，缺失版本不得选择兼容项替代 |
| AC-AEC-010 | Profile Master migration 重复应用、连续 revision/SCD2、append-only Audit 和 tenant RLS 正确；Run guard migration 可重复应用；兼容无 Profile 旧 Run，接受完整 Project/Worktree 快照，拒绝部分 tuple 与 tenant/project/Worktree scope 或 digest mismatch；Run 不设 Profile FK，历史 snapshot 在 successor 后仍可独立读取 |
| AC-AEC-011 | Profile list 默认 20、拒绝 0 或大于 50 的 limit、非法 UUID cursor 且不返回 document；detail 仅允许当前 Project profile 或当前 Worktree profile，拒绝 scope/schema/digest 不一致；两类 API 均带 `Cache-Control: no-store` |
| AC-AEC-012 | Profile publish/disable/reenable/rollback 都要求 `execution-profile:publish` 与当前 Project admin membership；并发旧版本写入冲突；创建与每次状态/内容变化都递增 revision 并在同事务写匹配 Audit；rollback 仅能引用同一 Profile 的历史版本并产生新的 active successor；越 scope、非法 typed document/digest、未知/当前 rollback target 均拒绝；请求 ≤67,584 bytes、响应无缓存且不回传全文 |
| AC-AEC-013 | Run admission 必须从同一已授权的当前策略视图冻结 effective HookSet ID/version/digest；Worktree overlay 存在时使用 overlay identity，否则使用 Project baseline identity；baseline/overlay 继承不一致、版本或 digest 校验失败时拒绝 admission | P0 |
| AC-AEC-014 | CLI 新 Run 分别提交 Approved Launch Profile 与 Agent Execution Profile identity；版本化 request fingerprint 固定两个用户选择的 ID，Run snapshot 与一次性 Runtime fence 固定服务端当前 ID/version/digest；缺少 Profile/current catalog/resolver/snapshot writer/fence consumer 时无新 Run、无 spawn；旧 Run replay 在新增指纹版本后仍返回原 Run，且不得把两个 profile ID 混用 |
| AC-AEC-015 | Task Card 的 Profile picker 只使用当前有界 metadata API，要求显式选择且不得 seed/default 回退；无效/超页响应禁用启动；新 Profile 请求指纹含版本标记与所选 ID，缺少 Profile 的旧请求保持原 fingerprint/replay；生产 provisioner 未显式启用 Profile-bound capability 时无新 Run、无 spawn |
| AC-AEC-016 | 目录快照只含所选 Profile 引用且满足 Provider ≤5、Skill ≤128、估算载荷 ≤1 MiB；Skill capability labels 载入 Rust heap 前执行 ≤384 KiB 数据库聚合预算；Fence 精确绑定 tenant/Project/Worktree、Profile ID/version/digest、Provider/Skill revision 与 GrantSet ID/version，TTL ≤5 秒；最终事务剩余 <1 秒、revision drift、Scope mismatch、失效或权威 adapter 缺失时拒绝 admission 且无 Run/spawn |
| AC-AEC-017 | C3 最终 REPEATABLE READ admission 必须先原子写入 Project allocation epoch，再读取配额和跨该 Project 全部 Worktree 的 pending/active reservation；并发写冲突必须 fail closed，不能以旧快照超额预留。每 Run 的 RSS/CPU/runtime/process/tool/provider/output/event-buffer maxima 与 Project 聚合的 active-run/RSS/process/tool/provider/output/event-buffer ceilings 均通过后，Run 的 Profile/ResourceBudget/Loop snapshot、pending reservation、reservation ledger 与共享 `event_id` 的 RunEvent 在同一事务提交；任何缺配额、过期 fence、revision/scope drift、容量不足或写入失败均不建 Run、不 spawn。相同 idempotency replay 不得重复 reservation；Runtime activate/release 与实时 BI 未接通前，producer capability 继续默认关闭 |
| AC-AEC-018 | C4 的 typed one-time Runtime fence 必须将用户请求 fingerprint 与 tenant/actor/Project/repository/Worktree/Task/Runtime/lifecycle、Approved Launch Profile 与 AgentExecutionProfile 的当前 ID/version/digest、catalog revisions、effective HookSet 和 ResourceBudget 绑定进 domain-separated digest；Run 保存两份 Profile identity 与绑定 digest，不持久化 opaque fence ID。Runtime 在 process create 前重验当前 ACL/scope/version/catalog/HookSet/budget 并原子消费一次，随后同步 reservation lifecycle；缺失/错绑/过期/重放或消费、reservation transition 失败均 fail closed。Run list/detail 投影两类 Profile identity；production consumer/部署未完成前 capability 保持关闭 |
| AC-AEC-019 | C5 Runtime consume foundation 必须在共享 `star-dto::task_run` 提供拒绝未知字段、定长 digest 校验的 bounded fence DTO；ERUN-P2 带 V2 directory fence 的 grant 使用签名 v3（C5 基线为 v2），在序列化/哈希前先校验字段与 digest 长度，legacy CLI consumer 必须拒绝携带 fence 的 grant，只有 dedicated profile-bound consumer 可继续。Runtime 在消费前将 grant/fence 与刚重读的当前完整双 Profile、scope/lifecycle、catalog、HookSet 和 ResourceBudget binding 逐字段比较并重算 digest；在同一个 durable transaction 中一次性消费 grant nonce 与 fence ID，重复、过期、错绑、容量耗尽或 store 故障均拒绝且不能 spawn。Fence receipt store 有界（最多保留 50,000 条，过期 5 分钟偏差窗口后清理），catalog entries 不复制入 fence。此基础 helper 不替代实时 ACL、reservation lifecycle、生产 Provider/OS spawn 与 BI；这些 adapter 安装并通过验收前 producer capability 保持关闭 | P0 |

Phase 9E-4B1 增加 Worktree-scoped current Profile 只读 API：列表默认 20、上限 50、使用 UUID keyset cursor 且只返回 profile metadata；详情重新运行 Rust decode/digest/schema/scope verifier；两类响应均 `no-store`。Phase 9E-4B2 增加 Project/Worktree Profile 生命周期写 API：采用有界 tagged typed request、`execution-profile:publish` 与当前 Project admin membership；expected-current-version CAS 后，以同一短事务关闭 current revision、插入新 SCD2 revision 和 append-only Audit。Publish、disable、reenable、rollback 均通过 successor 表达；rollback 重用已验证的历史 document 并创建新的 active revision。请求最多 67,584 bytes，响应仅返回小型 receipt 且禁止缓存。API 不解析当前 Provider/Skill/Grant、不创建 Run、不预约资源。目标 DB/RLS/grants、真实 Auth Provider、Run writer 和资源 admission 仍开放；恢复或创建 Run 仍需外层重新完成 actor ACL/GroupContext 授权。9E-4B4 另要求 CLI approved launch profile 与 AgentExecutionProfile 分开绑定，当前接口尚未承载 AgentExecutionProfile identity。验收以 AC-AEC-011/012/013/014/015/016 为准。ULYS-235 Hooks 仍为 Settings“高级设置”内容区与 Skills/MCP/Plugins 并列标签。

### 50.8D Rust 原生 Hook Engine 与高级设置可视化

Hook Engine 是 Agent/Run/Worktree 的原生控制点，用于在关键操作前后施加不可绕过的授权、安全和生命周期约束并留下可分析事实。它必须由渡口 Rust 核心实现，包含强制内置规则；不是可关闭的 Plugin provider，也不能被 CLI、Skill、仓库脚手架或用户 HookSet 替换。Project HookSet 是 Master/version，Worktree 继承 Project 基线并可追加更严格的规则；不可降低平台/tenant/project 安全基线。每次 Run 固定有效 HookSet、规则与 evaluator 的 version/hash；Worktree 管理命令也记录当时策略 provenance。

Hook 配置沿用既有 ULYS-235 导航：Settings 主导航中的“高级设置”是父入口，设置页路径为 `/settings/advanced`；Hooks 的规范路由为 `/settings/advanced/hooks`，它是该页面内容区的选项卡，与 Skills、MCP、Plugins 等并列，不是独立主导航项，也不得新增 Worktree 树层级。必须提供可视化规则列表、结构化编辑器、规则解释、草稿/发布版本 diff、继承与覆盖视图、冲突/不可覆盖提示、影响范围预览、dry-run/历史事件模拟、审批和 rollback。规则通过受限 typed condition/action schema 配置，不要求编写代码；拒绝任意脚本、shell、动态库和无限制表达式。高级设置负责策略定义和规则管理；Project Worktree Index 显示该 Worktree 生效的 HookSet/version/健康状态和常见阻断原因，Run detail 与 Quality & Improvement 提供可下钻执行记录和 BI 分析。

原生同步 Hook 至少覆盖 Run admission、工具调用前后、验证前后、review/complete、Worktree 创建/导入/归档/恢复/转派/binding 变更/清理。决策限定 `allow / deny / require_human / defer`；Hook 不能授予 capability、改变目标/argv、改写 Task Contract 或代替验证/人工接受。critical hook 使用受限、确定性的 Rust evaluator，无网络与任意代码装载，配置/引擎/审计不可用或超时则 fail closed。non-critical post-commit 通知/指标 enrich 通过有界 Outbox 异步执行、可重放且不回滚已提交事实。Plugin 可提供隔离的 advisory hook，但不能替代核心决策。

Worktree 的归档、解绑或物理清理前，Hook 与 Worktree domain command 必须重新校验 Project membership/role、lifecycle version、Runtime health、活跃 Run/Agent lease、file claim、PTY/process drain 和新鲜 Git retention-lock observation；任何 unknown/过期/冲突信号都阻断破坏性操作。Agent lease、file claim 和 Git lock 是独立信号。成功提交后写 append-only Audit/Outbox 并刷新 Worktree Index 授权投影。

每次 Hook 评估记录 HookSet/rule/evaluator version/hash、phase、decision/result class、duration、timeout/fail-closed/override、Project/Worktree/Run/Task/actor/correlation scope；不存 Secret、prompt、完整 stdout 或模型隐式推理。人工 override 限定可覆盖等级、角色、理由、期限并审计，核心安全规则不可 override。BI 从 Hook Event/Audit/Worktree/Run/Event 派生版本化 coverage、allow/deny/require-human、timeout/failure、override、阻断/恢复时间，并与 Worktree 冲突、lease/claim、drain/cleanup 故障、验证失败、返工与接受结果关联。unknown coverage 不等于零次触发或零风险；HookSet 改善提案经过独立审批和固定 Benchmark，不能由 Hook 自动降低自己的保护或评分标准。

Phase 9D 的有界摘要使用 metric v2 合并 Hook 执行账本与字段完整的 `hook_evaluated` RunEvent 投影，以 `(tenant_id,event_id)` 去重，并以 `(tenant_id,project_id,work_item_id,run_id)` 关联最新 Run 状态；不使用 correlation ID 作为事件身份。缺少 phase/decision/duration/timeout 的 RunEvent 计入排除数据质量计数。摘要窗口限制 1–90 天，coverage 仍按真实 producer 状态报告为 partial/unknown；状态 join 完整不等于 Hook 阶段 coverage 完整，也不等于所有 Run 已达到终态。

| 要求 ID | 要求 | 优先级 |
|---|---|---|
| HOOK-001 | Rust 核心原生提供版本化、fail-closed Hook Engine 与不可关闭的 builtin guard；HookSet/规则/evaluator version/hash 固定到 Run 和 Worktree command provenance | P0 |
| HOOK-002 | 高级设置 → Hooks 提供无代码的可视化规则管理、继承/覆盖、版本 diff、dry-run、冲突说明、审批与 rollback；拒绝 arbitrary code | P0 |
| HOOK-003 | Hook 覆盖 Run、tool、validation、review 及 Worktree lifecycle 关键点，只能 allow/deny/require_human/defer，不能授予权限或改写命令/验收事实 | P0 |
| HOOK-004 | Worktree destructive command 前复验 ACL、lifecycle version、Run/Agent/file/process drain 和 fresh Git lock；信号 unknown/过期/冲突 fail closed，并由 domain command 再原子校验 | P0 |
| HOOK-005 | Hook outcome/latency/failure/override 作为 scope/version/correlation 完整的 append-only event；敏感正文不进入 event；非关键 after-commit 采用有界可重放队列 | P0 |
| HOOK-006 | HookEvent 与 Worktree/Run/Evidence/Audit 联动进入 BI，支持规则版本/Project/Worktree/task cohort 下钻、coverage 与质量/冲突/人工介入关联，未知值保留 unknown | P0 |
| HOOK-007 | Plugin Hook 仅可在隔离运行时提供受 grant 的 advisory/post-commit capability，不得替代/关闭/减弱 Rust builtin guard | P0 |
| HOOK-008 | HookRule 按受支持的同步 phase 作用域执行；兼容旧 v1 archive policy 与 digest；Run admission 在 producer/readiness 尚未接入时不得启用或宣称覆盖 | P0 |
| HOOK-009 | 新 Run admission 在锁外完成有界 Runtime readiness/fencing，在短授权事务内重验并原子写入 HookSet snapshot、Run、Hook ledger 与共享 event_id 的 RunEvent；拒绝不创建 Run；缺少真实 Runtime adapter 时保持 fail closed | P0 |

| 验收 ID | 受入基准 |
|---|---|
| AC-HOOK-001 | Settings 主导航中的“高级设置”作为父入口，规范路由为 `/settings/advanced`；Hooks 规范路由为 `/settings/advanced/hooks`，位于该页内容区并与 Skills/MCP/Plugins 并列；可视化表单创建、比较、模拟、审批和回滚 typed rule，无须写代码。Run 深链中的 Project/Worktree 仅作 hint，必须经当前会话授权目录确认；pending/非法/越界/目录不完整/会话替换时关闭策略、事件读取和写操作，不静默切到其他项目；用户可显式清除 hint 后手动选择。深链不授予权限，不进入策略写 body |
| AC-HOOK-002 | Project 基线与 Worktree policy 合并后只能等强或更严格；Run 和 Worktree 命令可回看命中的版本、规则、decision 与理由 |
| AC-HOOK-003 | Hook 缺失、超时、版本不兼容或 audit 无法持久化时，关键 Run/tool/Worktree cleanup 命令阻断；非关键通知任务可按有界重试重放 |
| AC-HOOK-004 | 过期 lock observation、活跃 Run/Agent lease/file claim/子进程阻止 Worktree archive/cleanup；drain + 新鲜重检后才允许继续，重复请求不重复执行 |
| AC-HOOK-005 | BI 可下钻 Hook rule/version → HookRun/Event → Worktree/Run/Evidence/Audit，并报告 coverage、deny、timeout、override、运行成本、返工/接受关联；缺失数据为 unknown |
| AC-HOOK-006 | Hook Engine 队列、CPU、内存和运行时间有硬上限；配置、plugin 或 worker 故障不造成 UI 阻塞、无界缓存或绕开内置 guard |
| AC-HOOK-007 | Phase 9D summary v2 对 Hook ledger/RunEvent 镜像按 tenant+event_id 去重，Run state 按完整 tenant/project/task/run 键关联；缺字段记录显式计数，join 状态与 producer/phase coverage 分开呈现 |
| AC-HOOK-008 | Rust evaluator tests 验证 v1 policy 仅限 archive、未指定 phase 的 rule 不跨 phase 生效、Run admission 只接受允许的 typed facts；policy publish/rollback 在 producer 未就绪时拒绝该 phase，UI Builder 禁用配置 | 100% negative/compatibility cases pass；不可支持配置 fail closed |
| AC-HOOK-009 | REST/DB 验收验证 Runtime readiness 不持有数据库锁；fence scope/freshness/TTL 与 spawn 消费绑定；Allow 的 Run、Hook ledger、RunEvent 和 HookSet snapshot 原子提交且共享 event_id；Deny 只追加无 Run FK 的 ledger；事件列表/summary coverage 与已装配 producer capability 一致 | 正/负路径和并发/idempotency 场景通过；当前未装配的 production adapter 不得报告为已启用 |

### 50.8E 原子化领域边界与前后端服务拆分

每个右侧 Run App 是独立产品能力入口，不自动等同独立微服务。后端按事实所有权拆分 bounded context；前端 App 通过稳定、版本化 API 消费授权投影并提交命令。第一阶段采用 Rust modular monolith，维持同进程部署、模块级依赖和独立 schema owner；只有当吞吐、可用性、发布节奏、团队 ownership 或故障隔离数据证明必要时，才提升某个 bounded context 为独立服务，避免每个 UI tab 增加常驻进程、内存与运维面。

| 域 / 服务候选 | Canonical owner | 允许的职责 | 不允许 |
|---|---|---|---|
| Project / Branch / Worktree Control | Project、Branch binding、Worktree lifecycle、Git/Host Runtime projection | Project membership、远端 Branch 元数据、本地 checkout 绑定/锁/冲突、create/import/archive/cleanup commands | 写 WorkItem、Canvas 或 Run 业务事实 |
| Work Item / Planning | WorkItem、Task Contract、Board/Backlog/Sprint/Relation | Inbox、任务管理/外部任务系统 projections、版本化任务命令与 review gate | 私有化第二任务状态机或直接 spawn 进程 |
| Engineering Run / Agent Runtime / Scheduler | EngineeringRun、TaskExecutionRun admission、resource reservation、Agent/Loop lifecycle | 版本快照、调度、公平配额、取消/drain、受控 Runtime bridge | 把 TaskExecutionRun 当 EngineeringRun，或绕过 Task/Hook/ACL owner |
| Canvas | Run-owned Canvas、Document、Element、typed EntityRef | Run 范围布局与跨 Worktree 引用 | 复制 WorkItem 状态、直接写任务库 |
| BI / Benchmark | 版本化 metric、cohort、coverage、Benchmark receipt、proposal projection | 只读消费 Run/Event/Evidence/Audit，授权下钻 | 修改源领域事实或把缺失数据补零 |
| Plugin / Hook Control | Plugin Registry/capability 与 Rust-native Hook policy/evaluator | 校验、发布、撤权、调用隔离；安全 Hook fail-closed | 让插件覆盖或削弱原生 Hook |

每个 bounded context 拥有自己的 schema/table 写权限和版本化 API；跨域读优先使用授权 projection/API，跨域写调用事实所有者命令。PostgreSQL stored procedure/function 只封装同一 owner 内需要数据库原子性、行锁、CAS 或 RLS 的规则，并由该 owner API 调用；禁止把 procedure 当跨服务 RPC、让一个域直接写另一个域的表，或把存储过程暴露给浏览器。跨域工作流由显式 Saga/Run coordinator 驱动，每一步使用稳定 command ID、幂等键和 append-only audit/outbox；可补偿，但不宣称分布式 ACID。

异步事实采用 owner transaction 同写 Transactional Outbox；消费者在本地 Inbox/processed-event key 上幂等去重，再更新可重建 projection。NATS JetStream 是当前事件传输基线，Canvas realtime 或 BI read model 不能替代它。版本化事件至少携带 `event_id/schema_version/tenant_id/project_id/branch_id/engineering_run_id/可选 worktree_id/actor_id/correlation_id/causation_id`。前端只读取当前 Actor 有权看的最小字段并使用分页、虚拟化和 bounded cache；服务间授权、RLS、trace 和资源预算继续 fail closed。

### 50.8F 事件流平台现状与 Kafka / Fluvio 评估

截至 2026-10-01 的仓库架构/依赖检索，当前设计选择 PostgreSQL System of Record + Transactional Outbox + NATS JetStream；未发现 Kafka 或 Fluvio runtime dependency/部署配置。部分旧源文件注释把 Redis/Kafka 写作未来候选，Canvas 旧设计也存在 Redis Streams 选择；这些是需逐步统一的历史设计文本，不能解释为当前在用。当前不引入第二个 broker：业务事实继续由 PostgreSQL owner transaction 持有，NATS 承担版本化异步领域事件；BI/Benchmark 从受控 Outbox/RunEvent 构建可重放投影。只有实测保留、重放吞吐、connector 或查询隔离 SLO 无法满足时，才启动独立流平台 ADR。

| 候选 | 与本项目匹配点 | 成本/风险 | 判断 |
|---|---|---|---|
| NATS JetStream（当前基线） | 仓库已有事件契约与 Outbox 设计；适合当前跨域通知与消费解耦，不增加第二套集群 | 需验证长期留存、大规模历史重放/connector 是否满足未来 BI SLO | 继续使用，当前最少运行部件 |
| Apache Kafka | 官方 4.3 API 提供 Producer/Consumer/Streams/Connect/Admin；Connect 有预构建 connector，适合未来广泛 BI/数据系统集成、长期留存和独立分析消费者；非 Java client 由社区项目维护 | 引入会增加 broker/partition/replication/schema/consumer-group 与资源运维面；Streams 是 Java/Scala 应用库，4.3.0 曾披露 RocksDB native-memory leak，需使用修复版 4.3.1 并监控 RSS；Rust 桌面前端并不要求 broker 用 Rust | 若 NATS 无法满足经过量化的 connector、保留或回放 SLO，优先做 Kafka PoC/ADR；限定事件平台与 analytics consumer，不改变 PostgreSQL SoR |
| Fluvio | Rust 实现、Kubernetes/edge 取向，并有 Rust client；官方称小内存占用，适合列入资源敏感 BI/replay PoC | 低内存优势是供应方陈述，尚无 Star workload 对比；官方 GitHub release 页面最新非预发布版本为 v0.18.1（2025-07-04），页面同时可见 2026 dev prerelease；必须核实支持周期、稳定版节奏、connector/托管及故障恢复能力 | 仅在相同负载基准证明 RSS/CPU 优势且稳定性、连接器和运维需求都达标时采用 |

**选择结论**：Star 仓库当前没有 Kafka 或 Fluvio runtime dependency/deployment；当前方案是 PostgreSQL SoR + Transactional Outbox + NATS JetStream。现阶段继续用 NATS，不叠加第二套 broker。若未来经 SLO 与同负载基准确认必须在 Kafka/Fluvio 中选一个生产平台，优先选择 Kafka，理由是 Connect/Streams 与集成生态更贴合 Run BI/Benchmark 的外部数据接入和历史分析需求；接受其额外运维/内存成本，并只采用包含 Kafka 4.3.1 修复的版本。Fluvio 保留为资源敏感、Rust/Kubernetes 形态下的受限候选；只有 RSS/CPU/恢复实测明显占优且 release/support、connector 和托管能力达标才反转选择。基准须固定事件集、保留时长、吞吐、消费组数、consumer lag、故障恢复和部署资源，测峰值 RSS/CPU/存储与恢复时间，记录 workload/coverage。迁移只发生在 Outbox 后的 analytics/projection consumer，不改变 PostgreSQL SoR、owner API、Inbox 去重或事务写入边界。

资料（官方，核对日期 2026-10-01）：[Kafka 4.3 API 与 Connect/Streams](https://kafka.apache.org/43/apis/)、[Kafka Streams 4.3 升级说明及 4.3.1 native-memory 修复](https://kafka.apache.org/43/streams/upgrade-guide/)、[Fluvio 0.17.2 架构/资源说明](https://www.fluvio.io/docs/0.17.2/fluvio/overview/)、[Fluvio 官方 release 状态](https://github.com/fluvio-community/fluvio/releases)。

### 50.8G 商业开源基础设施与许可证标准

Rust Host Infrastructure Manager 与其所支持的开源组件不得因商业用途、行业、部署规模、席位、用量或付费 tier 设产品限制。GPL/AGPL/LGPL 允许商业使用和销售，copyleft 不构成用途限制；每种修改、链接、捆绑、安装与再分发形态须按实际组合履行对应源码、许可证、NOTICE、安装信息等义务。履约方式应支持上游分发、符合要求的受管安装/捆绑和独立 provider 交付；不得仅因 copyleft 强制用户手工自装。排除非商业、field-of-use、source-available 和实际禁止商业使用的组件。每个版本检查实际构建/交付闭包的 SPDX/SBOM，不能只凭上游仓库根许可证放行；按适用许可证保留版权、NOTICE 与专利声明。

社区活跃度以评估日前 12 个月的维护提交或正式发布、公开维护/安全渠道、明确维护者与升级策略复核。Multipass 是本地/CI Linux VM 与 K3s guest 的首选管理路径；Podman machine、Linux Incus、macOS/Linux Lima 与用户自有/远端 Linux K3s 是 capability-negotiated fallback 或独立环境 adapter。产品须支持发现既有 provider、引导安装和履行许可义务后的受管安装/捆绑；不得因 copyleft 把手工安装设为唯一入口，也不按席位、用量或用途收费封锁。Multipass GPL-3.0 允许商业使用；随产品分发时履行 GPL 义务。其官方定位是本地开发/测试，daemon 权限可管理实例和 host mounts，因此只由受限可信 Manager 操作，不得作为不可信 Agent sandbox。K3s 运行在 Linux 节点/guest，不原生支持 Windows。Windows、macOS 与 Linux backend 以每个已验收版本的 capability probe 判定；K3s stable channel 于 2026-10-05 复核为 v1.36.5+k3s1，部署仍须按产品批准的版本/digest 固定。宿主 PoC 与产品集成状态见 DD-LOCAL-INFRASTRUCTURE-001 v0.20。

### 50.8H Multipass 管理的本地 K3s VM

本地与 CI 开发环境以 Multipass 管理 Linux guest，并在 guest 内运行 K3s。Host/environment 允许共享按需 Multipass VM 与宿主资源；K3s cluster 数量和 Run 放置必须由版本化 Infrastructure Profile 显式选择 shared_pool、run_dedicated 或 pinned_cluster，不预设一个全局共享 cluster。Worktree、Agent 与 Task 绑定到 Run 工作空间；VM 与控制面不按 Worktree 复制。标准 profile 从单 server 节点开始，可在显式资源准入后增加 K3s agent 节点；本地开发 profile 不承诺 HA，生产控制面使用单独评审的远端/生产 provider。K3s 官方资源表来自特定硬件和 workload，且不含管理、日志、镜像和应用负载开销，因此产品不得将上游最低值直接当作桌面可承载并发数；必须先扣除宿主 reserve、Multipass 已分配实例和非渡口负载，实测后才制定 profile 上限。

当前宿主级验证记录在 [`PHASE-MULTIPASS-K3S-GITOPS-REPORT.md`](reports/PHASE-MULTIPASS-K3S-GITOPS-REPORT.md)：Windows 11 Home 的 Multipass 1.17.0-rc1/HCS VM 内运行 Ubuntu 24.04.5、K3s v1.36.5+k3s1，GitOps 基础设施组件共 19/19 Pod Running。它验证的是一次本机 host/bootstrap/GitOps PoC；Star 应用内 provider lifecycle、Run 绑定、workspace bridge、Agent sandbox、跨 OS driver 与桌面/RSS 性能仍须独立实现和验收。

Multipass daemon/CLI 按宿主高权限边界处理。Rust Infrastructure Manager 是唯一允许调用 Multipass 的产品组件，使用 argv 参数数组、有界 deadline/output、固定子命令 allowlist、版本化 instance ownership tag 与幂等 operation receipt；不通过 shell 拼接命令，不向插件、Task CLI、Agent 或 K3s workload 暴露 daemon 访问凭据。只允许依据 owner ledger 精确匹配 instance 的 start/stop；永久回收仅允许在 drain、租约释放、保留期及再次授权通过后对单一自有 instance 执行 `delete --purge <instance>`，禁止无参数全局 `purge`、`delete --all`、未归属实例操作、静默切换 Multipass driver 或改变全局宿主设置。cloud-init、guest image、K3s 与安装脚本固定版本/digest；若已安装版本声明支持 Multipass `wait-ready --timeout`，它仅判定 daemon 已初始化并可接受命令；VM 以单实例 `info/list` 状态另判，guest 与 K3s readiness 必须通过固定 profile probe、API 可达、节点 Ready 与 CRI 检查后分别记录，任一未知不得宣称可执行。

Worktree workspace 不默认使用可写 host mount。Worktree focus 由授权目录 resolver 生成窄路径映射，拒绝符号链接越界；首选受控文件同步/guest checkout bridge。确需挂载时必须是受 Hook 策略保护、范围最小且可审计的显式能力；不支持所需隔离能力的 Multipass driver 禁用挂载执行，不能降级为挂载整个用户目录。K3s namespace、Pod Security、NetworkPolicy 与 ResourceQuota 仍不等同于完整不可信代码隔离；Agent CLI 必须等待单独的 Runtime sandbox、Hook、取消/恢复与独立验证验收。管理 UI 在 Advanced Settings → Infrastructure，按 Run 投影展示绑定 VM、K3s readiness、预算和错误，不增加主导航层级。

| 验收 ID | 受入基准 |
|---|---|
| AC-INFRA-002-A | 首选 Multipass 的 host capability probe 能识别版本/driver/资源；固定 image/cloud-init/K3s digest 可重放；异常和未知输出 fail closed |
| AC-INFRA-002-B | 每个 Run binding 精确固定 K3s cluster ID/generation；一个 cluster 可映射多个受管 guest/node，HostEnvironment 可拥有多个 cluster；Project/Run quota 与 Host/cluster 两级 reservation 可观测，任一容量不足/未知时拒绝准入 |
| AC-INFRA-002-C | 仅可信 Infrastructure Manager 可执行受限、无 shell 的 Multipass lifecycle；仅可操作 owner ledger 精确匹配的 VM；全局 `purge`、`delete --all`、任意 guest `exec`、越权子命令、未经授权 mount 与静默宿主变更均被拒绝并产生审计证据；单实例永久删除须通过 drain、租约释放、保留期、Hook 与二次授权门 |
| AC-INFRA-002-D | Worktree guest workspace 映射绑定当前 Worktree/Run revision 并通过路径越界负例；daemon、VM、K3s API/node/CRI 与 Agent Runtime sandbox 就绪状态分层记录；无受控 bridge 或所需 sandbox 时 CLI 保持禁用 |
| AC-INFRA-002-E | Linux/macOS/Windows 按实际 Multipass driver capability 分别验收；固定负载记录桌面/VM/K3s/Agent 峰值 RSS、CPU、IO、冷启动、取消/drain 和并行公平性；无实测不宣称性能目标已达成 |
| AC-INFRA-002-F | 当前多集群测试阶段登记的 Multipass instance 总数不超过 2 个，Stopped/Deleted 记录也计入，防止关机实例仍占用磁盘；bootstrap 使用 host-local 独占锁串行化完整 inventory 检查与 launch，达到上限或无法解析时拒绝创建且不自动 purge；所有 live test launch 必须经此受控路径，契约单测不启动 VM。此为本阶段硬件/磁盘测试上限，不是产品运行时拓扑或客户环境配额 |
| AC-INFRA-002-G | Phase 9F4D-3A 的六张 Infrastructure owner Work/Transaction 表全部 tenant FORCE RLS，W 表只允许初态插入、受限状态迁移及 terminal 后 24–25 小时清理，T 表拒绝 UPDATE/DELETE/TRUNCATE；PostgreSQL 18.6 隔离库双次迁移、NOBYPASSRLS 跨 tenant 正反例及 W/T 约束通过。3C3 新增的 Provider Profile Master 与 revision-event Transaction 另由 AC-INFRA-002-K 覆盖，累计 8/8 FORCE RLS。此项仅验收 schema substrate；owner writer/consumer、生产 migration provisioning/grants、Manager/provider 和 Schedule 执行仍是独立门禁 |
| AC-INFRA-002-H | Infrastructure runtime grants MUST use a separate star_infrastructure_owner NOLOGIN/NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS/NOINHERIT privilege group. Grant only schema USAGE, W-table SELECT/INSERT/UPDATE/DELETE, Transaction-table SELECT/INSERT, and SELECT-only on the two Provider Profile tables; never grant schema CREATE, TRUNCATE, REFERENCES, or TRIGGER. The application login is a separately secret-provisioned principal with explicit membership and transaction-scoped role activation; credentials are not stored in migrations. Target DB migration loading, actual login membership/activation, and owner writer/consumer remain open and fail-closed. | The original 3B1 six-table privilege matrix passed 14/14 runner gates. The extended 3C3 disposable runner verifies all three migrations twice, the profile SELECT-only grants and cumulative 8-table FORCE RLS in 17/17 gates. | P0 |
| AC-INFRA-002-I | Infrastructure-owner demand Inbox receive MUST validate the typed V2 demand, positive Host generation, deadline, and binding digest supplied at the trusted owner-resolution boundary; in one PostgreSQL transaction it activates the restricted owner role, sets tenant RLS scope, returns Enqueued/DuplicatePending/AlreadyTerminal for exact idempotent replay, and rejects conflicting event/occurrence payloads. This acceptance covers receive only: it MUST NOT imply current authorization resolution, capacity admission/reservation, owner Outbox publication, worker delivery, Manager/provider readiness, or task execution. | Rust focused gates and a disposable PostgreSQL 18.6 integration case exercise role/RLS receipt, insert, same-content replay, payload conflict, and immutable terminal receipt replay. Production resolver, target DB grants, owner consumer/reservations, and Schedule execution remain fail-closed. | P0 |
| AC-INFRA-002-J | Infrastructure-owner admission MUST lock the tenant-scoped Host and exact K3s cluster in deterministic order, reload and validate the immutable Inbox demand, and recompute currently held, unexpired Host/cluster reservations inside the owner transaction. A fresh provider observation plus the exact persisted profile revision MUST derive the request inside this transaction; no caller-supplied resource vector is accepted. Acceptance atomically writes one paired bundle with distinct reservation IDs, append-only lifecycle and terminal receipt facts, Inbox terminal state, owner Outbox event, and delivery row. Unknown/stale/insufficient capacity is deferred with bounded backoff; invalid binding/generation or payload is terminally rejected; exact replay is idempotent. Because the current ledger uses tenant FORCE RLS, cross-tenant shared Host/cluster allocation is unsupported until a system-wide allocator ledger exists. This adapter does not wire a production provider resolver, consumer, worker, or task executor; Schedule remains fail-closed. | Disposable PostgreSQL 18.6 SQLx integration tests exercise concurrent competing demands (one paired reservation and one retry), exact accepted replay, stale provider generation rejection, expired-hold capacity reuse, and persisted profile-digest mismatch rejection without reservation. The 3C3 schema/grant runner passes 17/17 steps and 8/8 FORCE RLS; trusted current-profile resolver, cross-tenant accounting, target DB deployment, Outbox consumer, provider/Manager, and execution remain open. | P0 |
| AC-INFRA-002-K | Provider capacity inputs MUST be loaded from a tenant-scoped, versioned `infrastructure.provider_profile_revision` Master pinned by exact profile ID/revision and binding digest. Revisions are SCD2; content is immutable, a current row may be closed once by the tenant actor, and physical deletion is forbidden. Creation/supersession is recorded in append-only `provider_profile_revision_event`. Both tables MUST use tenant FORCE RLS; the Infrastructure owner has SELECT-only grants. Admission MUST recompute the deterministic digest from persisted profile fields, compare it to the stored digest and the Run binding digest, validate tenant/provider/placement, and derive both Host/cluster vectors from the stored profile. Missing, unsupported, malformed, or mismatched data MUST fail closed before reservation; a persisted digest mismatch produces a terminal rejection and no reservation. This does not establish a production profile editor/current resolver, target DB deployment, global allocator, provider, consumer, or execution. | PostgreSQL 18.6 repeats all three migrations, validates tenant RLS, owner read-only grants, one-time SCD2 closure, append-only events and 8/8 FORCE RLS; SQLx verifies profile mismatch rejection without reservation. All 17 runner steps and 5/5 SQLx cases passed in the disposable gate; no Multipass instance was started and the disk-based test cap remains two registered records total. | P0 |

### 50.8J Infrastructure owner 容量持久化边界

Run/Execution owner 仅在自身事务内复验 Project/Run 配额并向自己的 Outbox 发布版本化 Infrastructure demand；它不得直接写 Infrastructure 表或把自身 quota reservation 表述为 Host/K3s capacity reservation。Infrastructure owner 通过 tenant-scoped 幂等 Inbox 处理 demand，在单一 owner transaction 中写入 demand receipt、一个同时固定 Host 与目标 K3s cluster generation 的 reservation bundle、Reservation lifecycle fact 与 owner Outbox；Host 与 cluster 的 reservation ID 必须不同。Owner Outbox 是不可变事实，投递/重试状态单独保存在 Work 表。各 owner 之间仅通过 Outbox/Inbox 传播事实，无跨 owner 表写入或分布式事务。

3A additive PostgreSQL schema contains three Work tables (`capacity_demand_inbox`, `capacity_reservation_bundle`, `capacity_outbox_delivery`) and three Transaction tables (`capacity_demand_receipt`, `capacity_reservation_event`, `capacity_owner_outbox`). These six tables use tenant FORCE RLS; Work rows have guarded initial states and 24–25-hour terminal retention, while Transaction rows reject UPDATE/DELETE/TRUNCATE. Phase 9F4D-3C2 adds the Rust owner admission transaction adapter: under tenant-scoped Host/cluster advisory locks it recomputes unexpired reservations and atomically writes the paired reservations, terminal receipt, lifecycle event and owner Outbox. Isolated PostgreSQL cases verify competing admission, exact replay, generation mismatch rejection and capacity reuse after lease expiry. Cross-tenant sharing remains unsupported because tenant FORCE RLS limits the current ledger's visibility.

### 50.8K Infrastructure Provider Profile 持久化与 admission 资源来源

Infrastructure Provider Profile revisions are tenant-scoped Master data. Each revision fixes schema/version, tenant/profile/revision identity, provider, placement policy, Host and selected K3s cluster capacity, deterministic content digest, validity interval and actor. Successor revisions close the prior current row and append a new revision; old business fields are immutable and physical deletion is forbidden. `provider_profile_revision_event` is append-only Transaction data for created/superseded facts. The restricted Infrastructure-owner role has read-only grants; profile editing/current resolution belongs to a separate authorization boundary and is not implemented by this phase.

Infrastructure owner admission loads the exact profile revision pinned by immutable demand, recomputes its digest from persisted fields, compares it with the stored digest and the Run binding digest, validates tenant/provider/placement, then derives the Host/cluster request from the row. A caller cannot supply an arbitrary capacity vector. Missing, unsupported, malformed, or mismatched profile data must fail closed before reservation; a stored-digest mismatch produces a terminal receipt/Outbox result and no reservation. Both profile tables use tenant FORCE RLS.

The PostgreSQL 18.6 disposable runner applied schema, grant and profile migrations twice each, verified tenant isolation, owner read-only grants, SCD2 closure, append-only events and 8/8 FORCE RLS; all 17 runner steps and 5/5 SQLx cases passed. This gate used no Multipass instance. During the test phase the full registered Multipass inventory is limited to two records including Stopped/Deleted because of host disk capacity; a full or invalid inventory fails closed without automatic purge. Production profile editor/current resolver, trusted Run binding/provider observation, system-wide allocator, target DB identity/provisioning, owner delivery consumer, Manager/provider, readiness, sandbox/workspace bridge, BI/Benchmark and Schedule executor remain open.

### 50.8L Phase 9F4D-3D1 跨租户物理容量台账

共享物理 Host 与精确 K3s cluster 的容量必须由 Infrastructure owner 的全局物理容量台账串行化核算，不能依赖 tenant FORCE RLS 下的租户内 reservation 汇总。新增的 Work reservation 与 append-only Transaction event 均不存 `tenant_id`；两表启用 FORCE RLS，策略只允许受限 `star_infrastructure_owner` 角色访问。租户 Inbox、bundle、receipt、event 与 Outbox 继续保留 tenant scope。

准入事务同时取得 tenant 与物理 Host/cluster advisory locks，按 key 排序并去重后再逐一取得，避免跨租户竞争和锁 key 碰撞遗漏；它从全局台账聚合仍 held 且 lease 未过期的 reservation。接受时同一 Infrastructure owner 事务同时写全局物理 reservation/event 与既有租户 reservation/receipt/event/Outbox。全局 reservation 的 release/expiry 状态变化由数据库 trigger 同事务追加事件。并发验收分别覆盖跨租户共享 Host、跨 Host 共享 cluster，确保每种物理资源竞争均只接受一个 reservation。

该 slice 是可验证的数据库/owner-admission substrate，不等于生产全局 allocator 已部署。可信 Run binding/placement resolver、provider observation producer、目标 DB migration 与真实应用登录/role activation、Inbox/Outbox worker、双 ledger release/reaper/reconciliation、Manager/provider/readiness、sandbox 与 Schedule/Task Card CLI 执行仍须分别完成并 fail closed。验证只使用 Rust 与 disposable PostgreSQL；不创建 Multipass VM。测试阶段总登记 inventory 上限仍为 2 条记录（含 Stopped/Deleted），原因是宿主硬盘容量。

| 验收 ID | 受入基准 |
|---|---|
| AC-INFRA-002-L | 跨租户共享物理 Host/cluster 必须通过无 `tenant_id` 的全局 Infrastructure owner Work/T 台账核算；仅 `star_infrastructure_owner` 可通过 FORCE RLS 访问。锁按 tenant 与物理资源 key 全排序、去重后持有；接受事务原子写 tenant/global reservation facts。release/expiry transition 必须原子追加 global T event。PostgreSQL 18.6 runner 必须重复应用迁移，验证 10/10 FORCE RLS、全局表 tenant 字段缺失、owner-only policy、tenant role 不可见/不可写、WORM 与 transition event；SQLx 并发场景分别共享 Host 和共享 cluster，均只能接受一个 reservation。此 slice 不证明 production resolver、target DB provisioning、consumer/reaper/provider 或执行可用。测试不创建 VM；Multipass 测试阶段 inventory 总量最多 2 条（含 Stopped/Deleted）。 | P0 |

### 50.8M Phase 9F4D-3D2 有界过期 reservation 回收

Infrastructure owner 必须提供 tenant-scoped、有界的 admission-reservation 过期原语。每次调用最多处理 64 个候选，按 PostgreSQL 权威时钟与 lease 到期时间稳定扫描；admission deadline 判断与 expiry transition 使用相同数据库时钟。每个 Host/精确 K3s cluster reservation pair 独立提交，取得已排序去重的 tenant/physical locks 后重新读取并锁定双方台账，完整比对 reservation ID、resource identity、generation、capacity vector、digest、observation time、lease 与 state。只有两侧仍为同一 held pair 且 lease 已到期时才可转为 expired；状态已改变或 lease 延长时幂等跳过，台账不一致时 fail closed。

双台账状态转换、租户生命周期事实、由数据库 trigger 生成的全局物理 Transaction 事实、不可变 `capacity_expired` Infrastructure Outbox 与 pending delivery 必须在同一个 Infrastructure-owner 数据库事务内原子提交。重入不得重复产生生命周期事实。Schedule occurrence 与 Run/Execution 数据不由 Infrastructure owner 直接更新；Run/Execution owner 通过其 Inbox 消费事实并决定后续状态，Schedule 的 retry/resume 仍须经过既有 run-as、授权、occurrence fence 与新一轮 reservation 流程。

该原语仅回收已到期的 admission reservation，不是正在执行的 Agent Runtime lease renewal、VM 自动销毁或生产定时 worker。它不改变 Multipass 管理一个或多个 Linux guest、guest 内运行 K3s 的既定拓扑，也不引入 Docker Desktop 前置条件。目标 DB、跨 tenant 扫描调度、Outbox delivery consumer、Run/Execution outcome consumer、Manager/provider 与执行闭环仍未完成时，Schedule 与任务卡 CLI 保持 fail closed。测试阶段最多保留 2 条登记的 Multipass instance 记录（包括 Stopped/Deleted），本阶段不得为 PostgreSQL/Rust 验证创建 VM。

| 验收 ID | 受入基准 |
|---|---|
| AC-INFRA-002-M | expiry primitive 必须拒绝 nil tenant 和 1..64 之外的批大小；按数据库时钟读取至多指定数量的过期 held tenant bundles，并为每个 pair 独立获得全排序去重的 tenant/Host/cluster locks，重读与锁定 tenant/global rows，严格核对所有身份及容量事实。仅在双方均 held 且已到期时原子置为 expired，并写 tenant T event、triggered global T event、唯一 `capacity_expired` Outbox 和 pending delivery；重复调用不得产生重复事实，不一致数据不得被部分修改。必须有 disposable PostgreSQL 的 live-lease/expired-pair/replay/atomicity 覆盖和 Rust bound-validation 覆盖。该 primitive 不等同于生产 worker、active Runtime lease renewal、VM lifecycle 或 Schedule retry consumer；这些缺口保持 fail closed。验证期间 Multipass 登记总量上限为 2（含 Stopped/Deleted），Rust/DB runner 使用 0 VM。 | P0 |

### 50.8N Phase 9F4D-3D3 Infrastructure Outbox delivery state machine

Infrastructure owner 必须通过独立 Work delivery row 投递不可变 `capacity_owner_outbox` event。Rust PostgreSQL store 按 tenant scope 使用数据库时钟与 `FOR UPDATE SKIP LOCKED` 原子领取 due event；批次限制为 1..64、lease 限制为 1..300 秒，过期 lease 重领时 attempt fence 单调增加。领取结果包含 event/type/schema/idempotency/correlation 元数据和不超过 16 KiB 的原始 UTF-8 JSON 文本 `payload_json`；claim store 不把 JSON 解码为 `Value`，因此每批序列化 payload bytes 上限为 1 MiB（64 × 16 KiB）。这不是 Rust heap/RSS 上限；任何后续 consumer 都必须在自己的并行度与内存预算内进行有界解码。

Ack 与 failure transition 必须同时匹配 tenant、event、lease owner、attempt fence 和未过期数据库 lease；过期或重领后的旧 worker 必须 fail closed。Transient failure 使用有界指数退避（首次 1 秒、上限 3600 秒）；Permanent failure 或达到 12 次 delivery attempt 后转入 dead。若第 12 次 attempt 的 worker 崩溃，lease 到期后下一次 claim 调用须直接 dead-letter，不再发起第 13 次发送。Terminal Work row 保留 24–25 小时后才可清理，失败明文/secret 不写入 delivery row。

本阶段只实现 owner-side PostgreSQL state machine，不发布到 Kafka/Fluvio/NATS，不实现 broker publisher、Run/Execution Inbox consumer、生产 polling worker、target DB identity/provisioning 或 cleanup/reaper。故 Outbox state machine 可被后续 publisher 接入，但不代表事件已离开数据库或 TaskExecutionRun 可执行；Schedule、Agent、VM 与 Task Card CLI 保持 fail closed。验证使用 disposable PostgreSQL，不创建 VM；Multipass 测试 inventory 上限保持 2 条登记实例（含 Stopped/Deleted），禁止自动 purge。

| 验收 ID | 受入基准 |
|---|---|
| AC-INFRA-002-N | Rust store 必须提供 tenant-scoped bounded claim/ack/retry，使用 owner role、FORCE RLS 和数据库时钟；claim 通过 `SKIP LOCKED` 并发安全地领取 pending/retry 与可重领 lease，限制 64 条/批、300 秒 lease，expired exhausted lease 进入 dead。Ack/failure 以 owner+attempt+未过期 lease fence 更新，transient 按指数退避且上限 3600 秒，permanent 或第 12 次 attempt 进入 dead，终态 retention 满足数据库 24–25 小时 guard。SQLx 必须覆盖并发唯一领取、过期重领与 stale ack 拒绝、backoff 与 permanent dead、crashed final lease dead-letter。该 gate 不证明 broker 发布、consumer、worker 部署或生产目标 DB；运行期执行继续 fail closed。验证使用 0 VM，Multipass 登记总量最多 2。 | P0 |

### 50.8O Phase 9F4D-3D4 bounded JetStream Outbox publisher

Infrastructure Outbox delivery rows may be published to NATS JetStream only by an explicitly invoked Rust publisher receiving an already authenticated JetStream context and the tenant-scoped Infrastructure owner store. It MUST NOT discover tenants, start a polling worker, configure credentials or streams, or enable TaskExecutionRun execution. The publisher leases at most 8 rows per tenant, uses a 120..300 second lease, and serially waits for each PubAck.

Only capacity_accepted, capacity_rejected, and capacity_expired schema-version-2 facts may be published under the fixed star.infrastructure.v2 subject prefix. `capacity_released` MUST be rejected by the publisher until its typed payload, Run-owner consumer, durable conflict/quarantine behavior, and BI projection contract are implemented together. The publisher MUST reject malformed/non-object JSON and payloads over 16 KiB, bound the serialized envelope to 128 KiB, set Nats-Msg-Id to the immutable event UUID, and mark PostgreSQL delivery as delivered only after PubAck. A timeout is ambiguous and MUST be retried with the same message ID. The Run/Execution owner MUST deduplicate event_id in its durable Inbox beyond the broker duplicate window.

This slice verifies the Rust transport against loopback NATS Server 2.15.0 and the disposable PostgreSQL owner schema. It does not provision a production broker, add a poller, establish target DB roles, implement the Run/Execution consumer, or enable execution. It creates no Multipass VM; the test inventory remains capped at two registered records total, including stopped/deleted entries, with no automatic purge.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-INFRA-002-O | Given a bounded tenant-scoped Infrastructure Outbox claim, the Rust adapter MUST publish only allowlisted schema-v2 capacity events using immutable event_id as Nats-Msg-Id, wait for PubAck before marking delivered, record ambiguous failures through bounded retry/dead-letter, and preserve durable Run-owner Inbox dedupe. It MUST use an injected authenticated context, remain serial and bounded, and MUST NOT create a worker, tenant scheduler, production broker configuration, target DB identity, consumer, or execution path. |

### 50.8P Phase 9F4D-3D5 Run-owner capacity result consumer

Before appending a scheduled capacity demand to the Run-owner Outbox, the Run/Execution owner MUST verify in the caller-owned transaction that the referenced TaskExecutionRun has `run_origin='schedule'` and the same Schedule Rule ID/revision, occurrence ID, and correlation ID as the typed demand. A mismatch MUST abort the append; it MUST NOT create an Outbox fact.

The Run/Execution owner may consume Infrastructure capacity results only through an explicitly invoked Rust adapter supplied with an existing durable JetStream pull consumer using explicit acknowledgements. One fetch requests at most one message, configures `max_bytes=132 KiB` as the async-nats client-side buffering target, and expires after 2 seconds. This setting does not cap a message already received from the server. The parser rejects an envelope larger than 128 KiB only after the NATS message payload has been materialized. Before production enablement, deployment MUST configure and verify both NATS server `max_payload` and JetStream Stream `MaxMsgSize` to enforce an accepted message body no larger than 128 KiB, verify the selected NATS version's size semantics, and measure peak consumer RSS under the configured concurrency. The consumer validates the exact subject, envelope version, schema version, event identity, headers, payload contract, and event type; it derives Project/Branch/Engineering Run/Work Item/TaskExecutionRun/occurrence scope from the exact immutable demand Outbox row rather than trusting scope absent from the wire envelope.

The Run owner stores the accepted/rejected/expired result as an append-only Transaction Inbox fact under its own tenant-scoped owner transaction. The database commit completes before JetStream double-ack. A duplicate event is acknowledged only after its immutable scope and contents match the stored fact; a database or validation error never acknowledges the message. The released event remains fail-closed because the Infrastructure owner has no verified producer contract for it. Permanently malformed messages may be routed to the separate Platform Messaging quarantine owner, but production consumption remains disabled until trusted consumer provisioning, broker/stream size limits, key and operator controls, and bounded-memory/RSS gates are verified.

This slice does not mutate TaskExecutionRun, Schedule, RunEvent, BI, reservations, readiness, or execution state. It validates the Run demand scope but does not validate or persist the Schedule-owner confirmation receipt introduced by AC-SCHED-API-029; therefore it is not production Schedule admission authority and schedule-origin demand publication remains disabled until that gate is implemented. A stored capacity_accepted fact is not proof that both reservations remain current or that K3s/Agent Runtime is ready. Verification uses isolated PostgreSQL and loopback NATS only, creates zero Multipass VMs, and preserves the two-record inventory cap including stopped/deleted entries.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-INFRA-002-P | Before appending a scheduled demand, Run-owner Rust MUST verify in the caller-owned transaction that TaskExecutionRun is schedule-origin and its rule ID/revision, occurrence ID and correlation ID exactly match the typed demand; a mismatch MUST create no Outbox fact. The consumer MUST accept only an explicitly acknowledged durable PullConsumer and configure one-message, 132 KiB client-buffering, and 2-second fetch bounds. These client bounds MUST NOT be treated as a message-admission limit. Production provisioning MUST enforce and verify server `max_payload` and Stream `MaxMsgSize` at no more than the 128 KiB parser envelope limit and measure peak RSS at the planned concurrency. It MUST bind each event to the immutable Run demand row, write one append-only tenant-scoped Inbox fact, and acknowledge only after commit; exact duplicate replay is idempotent, conflicting replay and malformed scope fail closed, and database errors leave the message unacknowledged. Unproduced release events and unverified production consumer configuration MUST remain disabled. The consumer MUST NOT mutate Run/Schedule/readiness or enable execution. Tests MUST use disposable PostgreSQL and loopback NATS, create zero VMs, and preserve the two-record Multipass cap. |

### 50.8Q Phase 9F4D-3D6 Platform ingress poison quarantine (implementation status)

Malformed or permanently invalid JetStream capacity-result messages MUST be isolated by a Platform Messaging/Ingress quarantine owner with its own transaction and storage role. Run and Infrastructure owners MUST NOT write each other's tables or use an untrusted message tenant/Run claim as quarantine authority. The quarantine identity is the trusted configured JetStream deployment identity and stream generation together with server-provided stream name and stream sequence; `Nats-Msg-Id` and envelope IDs are diagnostic data, not the deduplication authority. A receipt records an allowlisted fault code, parser/schema version, bounded observed subject and broker metadata, exact wire length and SHA-256, and receipt time. It is append-only Transaction data. If raw bytes are retained, they belong in a separate encrypted, strictly size-bounded Work store with explicit TTL, quota, access policy and deletion evidence.

The consumer MAY issue `double_ack_with(AckKind::Term)` only after the quarantine receipt and the configured payload-retention action commit successfully. An exact duplicate trusted source identity is idempotent only when its digest and fault metadata match; a digest conflict, storage/DB/quota/key failure, or any error not classified as permanent by a versioned allowlist MUST remain unacknowledged and raise an operator-visible integrity/backpressure signal. `InvalidStoredDemand` is an owner-data integrity failure, not automatically a poison-message disposition; it remains unacknowledged. Deployments MUST explicitly configure metadata-only or encrypted 24-hour retention; there is no default.

Quarantine MUST NOT mutate TaskExecutionRun, Schedule occurrences, RunEvents/BI, either owner's reservations, readiness, or execution state. Validation MUST use disposable PostgreSQL and loopback NATS, create zero Multipass VMs, preserve the maximum of two registered Multipass inventory records including Stopped/Deleted entries, and demonstrate commit-before-Term, retry under storage failure, replay/conflict behavior, bounded memory, and absence of payloads or untrusted scope claims in logs.

The 9F4D-3D6 implementation now provides the Platform owner receipt/payload/purge-audit schema, FORCE RLS and dedicated least-privilege NOLOGIN roles, append-only guards, exact-wire digest, explicit retention policy, per-payload 200 KiB bound, per-deployment 4 MiB database-enforced quota, 24-hour TTL and audited purge primitive. For encrypted replay, copied `Nats-Msg-Id` diagnostics are capped at 16 values and 8 KiB total. The Run-owner consumer can route only the versioned permanent faults `invalid_capacity_result_event`, `malformed_capacity_result_json`, and `capacity_result_event_id_conflict` to the Platform owner and sends confirmed `double_ack_with(AckKind::Term)` only after its transaction commits. This substrate passed focused Rust and disposable PostgreSQL checks. Production consumer provisioning, actual login membership/role activation, trusted stream/deployment configuration, real KMS, operator replay/access UI, target database rollout, NATS failure integration and overall Schedule execution remain closed.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-INFRA-002-Q | Platform Messaging/Ingress MUST durably quarantine only explicitly classified permanent message faults using trusted broker identity `(deployment, stream_generation, stream, stream_sequence)` and an immutable receipt with exact-wire SHA-256. Tenant/Run claims and `Nats-Msg-Id` MUST NOT define authority or dedupe identity. When encrypted replay is selected, copied `Nats-Msg-Id` values MUST be bounded to at most 16 values and 8 KiB total. A confirmed `double_ack_with(AckKind::Term)` MUST follow receipt/payload-policy commit; any uncertain, conflicting, transient, quota, key, or database failure MUST leave the message pending. Metadata-only and encrypted 24-hour retention MUST be explicit deployment settings with no default. The implemented schema enforces a 200 KiB per-payload bound, 4 MiB per-deployment encrypted Work quota, 24-hour TTL, separate purge audit, FORCE RLS and owner-role separation. Focused Rust and disposable PostgreSQL gates passed; production login provisioning, trusted stream configuration, real KMS, target DB rollout, operator access/replay and full NATS failure integration remain open. Quarantine MUST remain separate from Run/Infrastructure owner facts and MUST NOT affect execution/readiness/BI. |

### 50.8R Phase INFRA-2A Rust read-only Multipass inventory adapter

The first product-code slice of INFRA-2 MUST run outside the Rust desktop UI process and expose only a read-only Multipass inventory observation. `multipass-adapter` MUST resolve a trusted absolute executable path and invoke exactly `list --format json` using an argv array, with stdin closed, stdout at most 128 KiB, stderr at most 4 KiB, at most one in-flight probe process-wide, and a fixed 5-second deadline. The parser MUST accept Multipass's name-keyed machine-readable object form (instance name → state-record array) and the explicit non-empty row-list compatibility form (`list: [{name, state}]`). Timeout, cancellation, spawn/read failure, non-zero exit, malformed schema, duplicate names or JSON object keys, empty state-record arrays or row lists, invalid labels, or output/row overflow MUST fail closed; errors MUST NOT retain raw stdout/stderr. The response MUST preserve every listed instance, including `Stopped` and recoverable `Deleted` records, when reporting `registered_count`.

The `list_instances` inventory entry point is not an owner ledger, capability/driver facts probe, HostEnvironment or cluster identity resolver, capacity observation/reservation, readiness producer, daemon-health proof, lifecycle manager, authorization decision, or VM operation. The separate observations in §50.8S do not change that boundary. It MUST NOT expose arbitrary argv, shell, `exec`, mount, launch, stop, delete, or purge. The test-only two-registered-instance limit remains enforced by the guarded test/bootstrap owner and counts Stopped/Deleted records; it MUST NOT become a customer topology limit. Parser tests MUST use fixture JSON and create zero VMs. No desktop RSS or provider execution claim may be inferred from this adapter.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-INFRA-002-R | A Rust 1.99.0 host-side adapter MUST execute only `multipass list --format json` with a trusted absolute executable path, one-flight concurrency, 128 KiB stdout/4 KiB stderr caps and a 5-second deadline; preserve stopped/deleted rows and count all inventory records. Malformed/ambiguous/oversized output and process failures fail closed without retaining raw output. Unit tests use fixtures and no VM. This is an observation-only slice: owner ledger, test-cap enforcement, capability probe, lifecycle operations, authorization, capacity, daemon/guest/K3s/runtime readiness and Schedule/Task CLI execution remain separate gates. |

### 50.8S Phase INFRA-2B Rust read-only Multipass capability facts

The capability probe MUST run outside the Rust desktop UI process through the same trusted absolute Multipass executable path and process-wide single-flight gate as inventory. It may invoke only the fixed, read-only argument arrays `version` and `get local.driver`; each command has a 5-second deadline, 4 KiB stdout limit, and 4 KiB stderr limit, so the sequential two-command probe has a maximum 10-second command budget. Concurrent probe requests MUST fail fast instead of accumulating in an unbounded queue. The version parser accepts exactly one `multipass <token>` line and one `multipassd <token>` line; it records client and daemon versions independently without deciding whether the pair is compatible. The driver parser accepts one bounded token and preserves unknown future driver names. The observation also records the Rust host target OS and architecture.

These values are observations for a later capability/profile resolver only. They MUST NOT establish Multipass daemon health, provider compatibility, VM ownership, capacity, guest/K3s/CRI readiness, Runtime sandbox readiness, authorization, or execution eligibility. The probe MUST NOT change host configuration or VM state and MUST NOT expose arbitrary argv, shell, lifecycle, mount, or guest execution. Malformed, duplicate, missing, oversized, non-UTF-8 or ambiguous output and process failures fail closed without retaining raw output. Fixture tests create zero VMs; the disk-constrained test inventory remains at most two registered records including Stopped/Deleted entries.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-INFRA-002-S | A Rust 1.99.0 Multipass capability probe MUST share the trusted absolute path and fail-fast single-flight boundary with inventory; invoke only `version` and `get local.driver`, bound each command to 5 seconds and each stdout/stderr stream to 4 KiB, and expose CLI version, daemon version, driver, host OS and architecture as observations. It MUST preserve unknown driver values without classifying readiness or compatibility. Malformed/ambiguous output and process errors fail closed; tests use fixtures, run no VM and preserve the two-record test cap. No capability result may enable lifecycle or Schedule/Task CLI execution. |

### 50.8T Phase INFRA-2C1 Host / Multipass / K3s resource identity catalog

The Infrastructure owner MUST persist distinct, generation-pinned identities for HostEnvironment, Multipass instance, K3s cluster, cluster-to-instance membership, and Kubernetes node. A K3s cluster MAY contain multiple registered guest instances/nodes, while each current Multipass guest MUST belong to at most one current cluster membership. Project, Branch, Engineering Run, Worktree, HostEnvironment, VM, cluster, and Kubernetes node identities MUST NOT be conflated. `RunInfrastructureBinding` continues to pin the exact cluster identity and generation; provider instance names and read-only CLI inventory are descriptive inputs, never ownership proof.

The five catalog tables are global Infrastructure-owner Master (M) rows with SCD2 generations. The append-only `resource_catalog_event` is Transaction (T) evidence for registration, active/draining transitions, and terminal retirement. Only the Infrastructure owner can read/write the global catalog through a NOLOGIN role, explicit least-privilege grants, ENABLE + FORCE RLS, and owner-only policies; tenants and Plugins cannot read it directly. Master insertion and its `registered/active` Transaction fact MUST commit atomically; a deferred constraint trigger MUST reject a Master generation committed without that registration fact. Master rows are immutable except for a one-time `valid_to` close after a retired Transaction fact. Event state transitions serialize by exact resource identity. Duplicate current guest membership and duplicate current node name within one cluster MUST be rejected.

This slice is persistence substrate only. It MUST NOT infer inventory ownership, capacity, daemon/guest/K3s/CRI/Runtime readiness, authorization, or execution eligibility; it MUST NOT call Multipass or start a VM. It does not implement inventory reconciliation, production owner commands/writer, provider resolver, target database provisioning, Manager/lifecycle, Run binding, BI/Benchmark, or Task Card CLI. The test environment remains capped at two registered Multipass records total (including Stopped/Deleted) by the controlled fail-closed launcher; this is not a customer topology limit, and no test auto-purges instances. Validation applies the current 16-table Infrastructure schema chain twice in disposable PostgreSQL, checks all 16 FORCE RLS tables and catalog owner grants/negative cases, and creates zero Multipass VMs.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-INFRA-002-T | Given the 9F4D Infrastructure owner schema and grants, migration MUST add exactly five global SCD2 Master tables and one append-only Transaction table, with no tenant identity or user-controlled host path/credential/raw provider output. It MUST enforce composite Host/cluster/instance/membership/node identity, at most one current cluster membership per Multipass instance, unique current node names per exact cluster generation, atomic Master plus `registered/active` Transaction commit via deferred constraint trigger, retired-event-before-SCD2-close, per-resource serialized event transitions, owner-only FORCE RLS, least-privilege table grants, and WORM Transaction facts. Migration reapplication MUST be safe. The disposable runner MUST apply the cumulative 16-table schema chain twice, reject orphan Master at commit and invalid scope/state/privilege/mutation cases, pass all 16 FORCE RLS checks, stop and clean only its own PostgreSQL data, and create zero VMs. This acceptance does not claim production target DB deployment, authorized owner writer/reconciliation, capacity/readiness/provider/Manager/lifecycle, BI, or execution. |

### 50.8U Phase INFRA-2C2 Signed Manager receipt-backed catalog writer

The Infrastructure owner MUST accept resource registration only through a typed, versioned Rust Infrastructure Manager operation receipt. The receipt MUST bind the Manager identity, trusted key identifier, operation/idempotency ID, receipt ID, correlation ID, actor, observation time, exact resource kind/identity/generation, and bounded resource facts. The Manager MUST sign a domain-separated canonical payload with Ed25519; the owner MUST resolve the public key from its trusted Manager/key allow-list and verify the signature before opening a database transaction. Unknown Manager/key pairs, malformed signatures, unsupported versions, invalid resource facts and conflicting operation replays MUST fail closed.

For one registration, the owner transaction MUST use `SET LOCAL ROLE star_infrastructure_owner` and atomically persist the append-only signed receipt, exactly one of the five existing resource Master generations, and the corresponding `registered/active` catalog event. An exact retry MUST return the committed result without duplicate facts; reuse of an operation ID with different receipt facts MUST be rejected. The event MUST reference the receipt and database triggers MUST bind the immutable event fields/digest to that receipt and reject a receipt that commits without its matching event. The migration MUST be re-applicable after valid signed facts exist and MUST refuse to silently adopt legacy unsigned Master/event rows.

The database stores public verification metadata, digest, and signature only; it MUST NOT store signing private keys, credentials, raw Multipass output, user-controlled paths, or tenant claims. Manager key provisioning and rotation remain trusted deployment responsibilities. This slice implements signed registration only: inventory-to-identity reconciliation and signed active/draining/retired lifecycle commands remain separate gates. Read-only Multipass inventory/name observations never establish ownership. The test-stage Multipass inventory remains capped at two records including Stopped/Deleted, with no automatic purge; this migration/fixture gate creates zero VMs. Schedule, Task Card CLI, BI/Benchmark and executor launch remain disabled until the complete Run binding, capacity, provider/readiness, sandbox, Hook and independent validation gates pass.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-INFRA-002-U | Rust 1.99.0 owner code verifies domain-separated Ed25519 Manager receipts before DB access; persist exact immutable replay facts plus one Master generation and matching registration event in one owner-local transaction; reject bad/untrusted/tampered/conflicting receipts; enforce receipt/event binding, deferred no-orphan commit, WORM, FORCE RLS, owner-only grants and safe migration reapplication. The disposable PG18.6 cumulative runner MUST invoke the Rust SQLx writer for all five resource identities and pass exact replay/conflict, pre-DB invalid-signature, FK rollback, mismatch, orphan, WORM, RLS and 17/17 FORCE RLS cases without a Multipass command or VM. No inventory reconciliation, lifecycle writer, production keys/login/target DB, Run execution, BI or Task CLI is implied. |

### 50.8V Phase INFRA-2C3 signed resource lifecycle writer

The Infrastructure owner MUST accept state changes only through a typed, versioned lifecycle operation signed by the trusted Rust Infrastructure Manager under a lifecycle-specific Ed25519 domain separator. The signed body MUST bind operation and receipt IDs, correlation ID, actor, Manager/key identity, observation time, exact resource kind/ID/generation and requested state. Signature and schema validation MUST complete before database access. The registration V1 signing contract MUST remain unchanged.

For one exact current generation, the owner MUST serialize transitions by resource identity and generation, then atomically persist the append-only signed receipt and matching catalog event. The only state transitions are `active → draining`, `draining → active`, `active → retired`, and `draining → retired`; duplicate same-state changes, stale/non-current generations, and any transition out of `retired` MUST fail closed. Exact operation replay MUST be idempotent after later transitions; reuse of an operation ID with changed signed facts MUST conflict. A retirement MUST close only that exact Master generation after appending its retired event, in the same owner transaction. A deferred database constraint MUST reject any transaction that commits a retired event without closing its matching Master generation.

This slice adds no table and does not reconcile provider inventory, provision production Manager keys/owner identity, deploy target DB changes, operate Multipass/K3s, establish readiness/capacity/Run binding, emit BI/Benchmark, or enable Schedule/Task Card execution. The Rust 1.99.0 disposable PostgreSQL 18.6 gate uses no VM and leaves the two-record Multipass test inventory cap (including Stopped/Deleted; no auto-purge) unchanged.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-INFRA-002-V | Rust 1.99.0 verifies a lifecycle-specific domain-separated Ed25519 command before DB access; serializes by exact resource generation; accepts only active↔draining and active/draining→retired; exact replay succeeds and conflicting replay fails; writes receipt/event and retired Master close atomically; deferred DB trigger rejects retired-without-close; all five Master types are exercised in PostgreSQL 18.6, including same-state races, stale generations, terminal retirement, WORM/RLS and 17/17 FORCE RLS. The isolated cumulative runner passed 28/28 steps and the SQLx test passed 1/1; zero VM and no inventory mutation. No production Manager/login/target DB, provider, BI or executor is implied. |

### 50.8W Phase INFRA-2C4 Multipass inventory reconciliation

MultipassInventorySnapshot::parse_json accepts a bounded, well-formed {"list":[]} response as a complete zero-instance observation. Malformed JSON, duplicate names/keys, invalid rows, oversized output, and row-limit violations remain fail-closed. The Infrastructure owner compares one snapshot only with current catalog rows for the exact HostEnvironment ID + generation, inside a read-only repeatable-read transaction scoped to star_infrastructure_owner.

The result classifies ManagedPresent, ManagedMissing, and ExternalObserved. A provider name is only a bounded lookup key within that exact Host generation; it is not durable identity or proof of ownership. An empty complete snapshot can report registered instances as missing, but MUST NOT register, retire, close, or otherwise mutate catalog/event facts. A stale or unknown Host generation, ambiguous catalog state, database failure, or incomplete/over-limit input yields no authoritative result and MUST NOT fall back to a cache or treat an error as an empty inventory.

Infrastructure control-plane PostgreSQL MUST run outside target K3s clusters and remain independently available for bootstrap and inventory management; placing it inside its own target cluster would create a startup dependency cycle. C4's disposable PostgreSQL verifies owner-scoped reads only, not production placement or availability. Multipass instance, HostEnvironment, K3s cluster, and Kubernetes node remain distinct identities. This phase adds no schema, event, BI, capacity, readiness, Run binding, provider lifecycle, or execution authority; it starts zero VMs and leaves the two-record test cap (including Stopped/Deleted) and no-auto-purge rule unchanged.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-INFRA-002-W | Rust 1.99.0 accepts a complete bounded empty inventory and rejects malformed, duplicate, ambiguous, or oversized observations and stale Host-generation requests; Infrastructure owner performs bounded REPEATABLE READ READ ONLY catalog comparison under star_infrastructure_owner and returns only present/missing/external findings. Empty inventory never retires facts; DB/event counts stay unchanged. Focused infrastructure/adapter tests pass 62/62 and 19/19; PostgreSQL 18.6 cumulative runner passes 28/28 with extended Rust SQLx test 1/1 and 17/17 FORCE RLS. No production control-plane topology, readiness, capacity, BI, Run binding, or executor is verified or enabled. |

### 50.8X Phase 9F4D-3D7 JetStream quarantine redelivery verification

The Phase 9F4D-3D7 gate runs the existing Run-owner result consumer against a disposable PostgreSQL 18.6 database and loopback NATS JetStream 2.15.0 server. It configures a trusted deployment/stream generation and explicit metadata-only retention. A deterministic receipt-insert failure must leave the malformed delivery pending with no receipt; after removing the fault, the actual redelivery must commit one receipt before a confirmed Term ACK and must not be redelivered again. A second case commits a receipt, then drops the unacknowledged Message and fetch handles to model consumer loss. The test does not kill or restart an OS process; it verifies exact JetStream redelivery is recognized as a duplicate, Term-acked, and not delivered again. Shared-subject tests run serially.

This is integration evidence for the existing Platform quarantine owner/Run-owner hook only. It creates no schema or migration, does not access Multipass, and does not create or modify VM inventory. It does not provision production database/NATS identities, KMS, operator replay, production consumers, Schedule/Task Card runs, reservations, readiness, Run BI, or Benchmark; production execution remains disabled and fail-closed.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-SCHED-API-028 | Disposable PostgreSQL/NATS integration verifies storage failure leaves the real delivery pending, successful redelivery commits one metadata-only receipt before confirmed Term ACK, the pre-ACK Message/fetch-handle-drop model replays as an exact duplicate (no OS process is killed or restarted) and receives confirmed Term ACK, and neither case is delivered again. Rust target passes 2/2; cumulative PostgreSQL/NATS runner passes 22/22 steps; zero VM and unchanged Multipass inventory. Production consumer and execution remain disabled. |

### 50.8Y Phase 9F4C-D owner-local Schedule→Run admission saga

Schedule admission spans independently owned Schedule, Run/Execution and Infrastructure facts. The Schedule owner controls occurrence claims, lease/fence state and `automation.schedule_run_outbox`; the Run/Execution owner controls TaskExecutionRun, Project/Run reservations, RunEvents and Infrastructure-demand Outbox; the Infrastructure owner controls its Inbox, physical Host/cluster reservations and provider lifecycle. A successful database commit in one owner does not imply a commit in another.

The command flow is recoverable and idempotent: each logical admission attempt has a stable `request_id` and positive `admission_attempt`; `occurrence_id` groups the attempts but is not the Inbox idempotency key. Transport redelivery MUST reuse the exact persisted command bytes and identity. A new logical attempt after a terminal result uses a fresh `request_id` and the next attempt ordinal; at most one logical attempt per occurrence may be active. Run creates at most one provisional, non-executing Run and publishes a result; Schedule rechecks its current lease/fence before linking the result and emits confirmation; Run consumes confirmation before publishing Infrastructure demand. Conflicting payloads, stale fences, revoked authorization, expired/cancelled occurrences or missing owner evidence fail closed; compensation uses owner commands and never cross-owner table writes. Existing same-PostgreSQL composite foreign keys may validate an already committed Run link but do not define a shared transaction; a physically separate store must use owner API/Inbox evidence instead of a cross-store FK.

No TaskExecutionRun may become executable until the Schedule confirmation, current run-as authorization/binding, both Infrastructure reservations, provider-specific K3s readiness, independent Agent Runtime sandbox, and scoped Worktree bridge are verified. This section corrects the transaction boundary only: the owner command/result/confirmation consumers, trusted message identity, target DB roles, worker, provider and execution remain unimplemented and fail closed.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-SCHED-API-029 | Each Schedule, Run/Execution and Infrastructure write MUST occur in that owner's transaction. The Schedule command and result/confirmation Inbox paths MUST be versioned, authenticated, bounded and idempotent. A repeated transport delivery for one `request_id` returns the same Run ID; changed scope/payload is rejected. Schedule linking requires a fresh owner/generation/lease/deadline CAS. Run-owner Infrastructure demand is emitted only after its Inbox consumes Schedule confirmation. Lost replies recover without duplicate Runs; stale/cancelled work uses idempotent owner-command compensation. Cross-owner table writes and distributed transactions are forbidden, and execution stays disabled until all readiness gates pass. |
| AC-SCHED-API-030 | Schedule→Run admission MUST use strict, versioned Command/Result/Resolution contracts with an explicit byte bound. A logical attempt has one stable `request_id` and attempt ordinal; transport redelivery reuses the exact persisted payload bytes, while a new logical attempt gets a fresh ID and incremented ordinal. Contracts MUST validate tenant/Project/Branch/Engineering Run and immutable binding digest consistency, reject unknown fields/oversized payloads, and require matching request/result/resolution identities. Envelope tenant claims are not proof of authorization: authenticated owner identity and tenant/RLS context are established out of band. | Domain tests cover command/result/resolution round-trip, binding/scope mismatch, wrong attempt or result linkage, malformed/unknown fields, byte-limit rejection and accepted/rejected/compensation shapes. Owner-consumer integration must separately prove authenticated identity mapping and exact-byte replay. These DTOs alone do not enable a consumer or executor. |

### 50.8Z Phase 9F4C-D1 Schedule admission attempt lifecycle

Schedule-originated TaskExecutionRun rows distinguish provisional admission from execution start. A logical attempt has a positive `automation_admission_attempt` ordinal unique within its tenant and occurrence; legacy null ordinals map to attempt 1 for uniqueness without rewriting immutable Run facts. Provisional rows receive `created_at` while `started_at` remains NULL. `started_at` is written only when execution actually starts. Non-Schedule Run creation continues to require an actual start timestamp.

Run list/detail projections expose the logical attempt ordinal, `created_at`, nullable `started_at`, and lifecycle state derived from append-only RunEvents: provisional, confirmed, compensated, or started. Confirmation requires the Run-owner `schedule_admission_confirmed` event; the Schedule-side `schedule_occurrence_linked` fact records a link and alone does not prove the confirmation was consumed. Pagination orders by `COALESCE(started_at, created_at)` and accepts the legacy `cursor_started_at` alias while returning the explicit `cursor_ordered_at` field. Confirmation and compensation events are separate from `run_started`.

This slice changes the persisted lifecycle model and read projection only. It does not implement the Schedule/Run Inbox consumer, confirmation writer, compensation consumer, Infrastructure-demand gate, production owner grants/identity, or an execution path. Schedule execution remains fail-closed until owner-local transactions and all authorization, reservations, Multipass/K3s readiness, sandbox, Hook and independent validation gates are verified.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-SCHED-API-031 | Each provisional Schedule Run MUST persist a positive attempt ordinal unique per tenant/occurrence, keep `started_at` NULL, and retain `created_at`; legacy NULL ordinal is interpreted as attempt 1 without rewriting old Run rows. Actual execution start is represented separately by `run_started`/`started_at`. The API MUST expose attempt, admission state and both timestamps, and paginate by `COALESCE(started_at, created_at)` with backward-compatible cursor parsing. Reapplying the migration and duplicate/missing/legacy attempt cases MUST be covered. No owner consumer, production execution, VM, or Multipass inventory mutation is implied. |

### 50.8AA Phase 9F4C-D2 Run Infrastructure Binding Master

The Run/Execution owner MUST persist the current infrastructure selection for each canonical Engineering Run as an immutable, versioned `RunInfrastructureBindingSnapshotV2`. The Master fixes tenant/Project/Branch/Engineering Run scope, stable binding identity and revision, HostEnvironment, exact K3s cluster identity/generation, provider and runtime profile revisions/digests, Kubernetes namespace/service account, placement policy and resource budget. Rust recomputes a canonical SHA-256 digest on every read; JSON scope, binding ID, schema version, revision or digest mismatch fails closed.

The Run owner changes the current binding with compare-and-swap: close exactly the expected current revision and append one successor in a single owner-local transaction. Master revisions use SCD2 and cannot be edited or physically deleted. Creation/supersession are append-only Transaction facts. Both tables require tenant FORCE RLS and restricted Run-owner privileges; Infrastructure/Automation owner roles cannot read or write them. Infrastructure-owned Provider Profile, Host and K3s catalog facts stay in the Infrastructure owner and are revalidated there before capacity acceptance. A persisted binding or digest is not authorization, current profile evidence, capacity reservation, readiness, or permission to start an executor.

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-SCHED-API-032 | Run owner MUST store one current bounded V2 binding per canonical Engineering Run, enforce stable binding ID and monotonic CAS revision, append create/supersede facts, and apply SCD2 immutability, tenant FORCE RLS and least-privilege role grants. Application role MUST NOT insert audit facts directly; only the guarded Master lifecycle trigger may append them. Resolution MUST strictly deserialize, validate scope/identity/revision and recompute the canonical digest; any missing, stale, malformed or mismatched record MUST fail closed. The Infrastructure owner MUST independently revalidate its Provider Profile and exact Host/K3s identities/generations in its own transaction. This Master/resolver does not add Schedule admission consumers, run-as authorization, owner-message trust, reservations, VM/K3s calls, BI/Benchmark events, readiness, or execution. | Partial D2 evidence: PostgreSQL 18.6 disposable schema-only runner 29/29, including repeated migration, scope/RLS/grant/WORM/lifecycle/direct-event-insert denial and cleanup; Rust 1.99.0 focused tests 12/12, package rustfmt and warnings-as-errors Clippy passed. Broader strict Clippy is blocked by two existing `star-context` lints. Disposable Rust SQLx save/resolve, concurrent CAS, rollback/retry and forged-digest rejection passed 1/1 (30/30 runner steps; §50.8AB). Production target DB/identity and all later admission/runtime gates remain open. |

### 50.9 追溯与后续专题同步

### 50.8AB Phase 9F4E BI Task event Inbox

BI 是首个有独立 durable subscriber Inbox 的 Task 事件消费者。`bi.task_event_inbox`、`bi.task_event_fact` 与 `bi.task_event_integrity_incident` 均为 BI owner 的 Transaction 表；固定 `bi.commit_task_event_v1` 在一个事务内写 Inbox 与不可变事件事实，精确重放复用回执，事件身份/内容冲突追加不含 payload 的 incident 且不返回回执。16 KiB exact wire / 8 KiB JSON payload 上限、tenant FORCE RLS、WORM、NOLOGIN owner/runtime 角色与 runtime 无直接表/CREATE 权限已在隔离 PostgreSQL 18.6 双次 migration + fixture 中验证。此处的事件事实还不是 BI 指标或 materialized projection。

BI Rust store 要求 crate 内可信接收器创建的 `AuthenticatedTaskEventPrincipal`；当前没有可创建该 principal 的认证 transport adapter 或生产 service identity，因此 receiver 尚不能作为已认证入口使用。当前新增的 Run-scoped 查询 API 是独立只读路径，不代表 receiver/dispatcher、跨 consumer fan-out、Benchmark/Run App/Schedule/Canvas stores 或 accepted settlement 已完成。BI 查询采用单独可选连接池和数据库函数，只读 allowlist projection；API 在查询前持有当前 Project/Run 授权事务，缺 provider 返回 503，目标登录角色 membership/grants 仍需部署验证。9F4F 将永久事实限制为 DB 生成的 v1 allowlist projection，不复制 raw/free-form Task payload；Source Task Outbox 的 retention 仍由 Task owner 管理。`bi-owner-runtime` 先前 9F4F focused Rust gates 通过；本次新增 query Rust 代码没有 Rust 1.99.0 fmt/build/test/Clippy 验证。workspace-wide gates、target DB、真实 app-role grants/RLS、备份/WAL retention、迁移回退/并发、认证 receiver、崩溃恢复与性能仍是门禁。

### 50.8AC Phase 9F4F BI Task event payload minimization

BI owner 的 `bi.commit_task_event_v2` 在数据库边界严格校验原始 event payload 并生成固定 `projection_version=1` allowlist，再在一个事务中调用 owner-only persistence v1 写 Inbox receipt 与 immutable fact。投影只含 Task/Project/Run identity、aggregate/schema version、event type、occurred_at、actor/correlation audit identity、owner-change boolean 或经过 allowlist 的 lifecycle/review 状态和状态转移；不保留标题、描述、labels、branch/worktree/claimant、任意扩展字段。数据库入口而非调用者负责投影，runtime 不可直接调用旧 v1 或访问表。

历史 raw facts 先写入新表的 allowlist 投影，保留 Inbox receipt、事件身份、route/wire digest、身份与时间，再于同一 migration transaction 原子替换旧表；unknown schema/state 使整笔迁移回滚并保留旧表。隔离 PG18.6 runner 对 legacy raw sentinel 回填、double-apply、v2 新写入/精确重放、自由文本丢弃、RLS/WORM 与 runtime function/table 权限通过；Rust 1.99.0 `bi-owner-runtime` rustfmt、all-target tests (4/4) 与 strict all-target Clippy `-D warnings` 通过。该事件事实仍不是报表 API/UI，也不证明认证 transport、accepted delivery、目标 DB、备份/WAL 保留清理、并发/恢复或 workspace-wide Rust gates；生产消费继续关闭。

本节为总要件基线。`SRS-MULTICA-TASK-001`、`SRS-MULTICA-HOOK-001`、`BD-MULTICA-HOOK-001`、`DD-MULTICA-HOOK-001` 与 `DD-MULTICA-TASK-001` 是现存专题文件的稳定标识；产品界面使用通用任务管理名称。它们定义任务生命周期、评审门、原生 Hook、可视编辑、Worktree enforcement、Task Contract、Run/BI/Benchmark、Execution Profile 与 Loop。`DD-WORKTREE-GROUP-001` 定义调度资源、扩展 Provider、Hook 与 CLI 边界；`DD-CANVAS-WORKFLOW-001` 定义唯一 Automation occurrence source；`SRS-CANVAS-001` / `SRS-CANVAS-WORKFLOW-001` 定义画布与 Flow；`architecture/2026-09-03-langgraph/01-requirements.md` 定义 L0/L1 编排。`basic-design.md` §16.14-16.17 固定跨专题基本设计。后续专题文档必须继承 GroupContext、单一任务事实源、范围化聊天、Project → Engineering Run → Worktree → Branch 导航、可扩展 Agent Profile、原生 Hook、Loop、资源与跨 App 事件约束。上述稳定文件标识暂不重命名。

| 版本 | 日期 | 修订人 | 修订内容 | 触发 |
|---|---|---|---|---|
| v6.80 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增首个 BI owner Task event Inbox + immutable fact + conflict incident；隔离 PostgreSQL 18.6 migration 双次 apply、exact replay/conflict/RLS/WORM/direct privilege fixture 通过；明确认证 principal 尚无 transport adapter、无 BI projection/fan-out/dispatcher/accepted，payload retention 与 Rust/target DB gates 未关闭 | Phase 9F4E 首个业务消费者的 owner-local durable Inbox 实现与验收 |
| v6.84 | 2026-10-17 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Run-scoped BI Task-event query API 要求：Run 授权事务持锁、独立最小权限查询函数、50/100 有界 keyset、unknown coverage/freshness；记录隔离 PostgreSQL query gates，并保留生产/Rust/UI blockers | Phase 9F4G 增加只读 BI read surface |
| v6.83 | 2026-10-17 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 对账 receiver core 与 durable BI quarantine adapter；新增 append-only T 表、固定 owner function、完整 route/cursor 幂等、message ID/digest/length/fault 精确比较；记录 PG18 隔离双次 migration、RLS/grants/WORM、非法输入和两种并发竞争通过，并明确 trusted-adapter/GUC 信任边界、Rust 1.99.0 与生产门禁仍开放 | durable metadata-only quarantine adapter 与并发 PostgreSQL gate 落地 |
| v6.82 | 2026-10-17 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 §50.8AS：单条有界 receiver、route/source revalidation、BI owner commit-before-ACK、exact replay、cancel/deadline-safe redelivery 与 metadata-only idempotent quarantine；记录本地缺少 Rust 工具链且未运行 fmt/build/test，生产 transport/identity/quarantine/target DB/query/fan-out/performance 仍开放 | 以 provider-neutral BI receiver core 推进 Task Outbox 消费链路，同时维持 fail-closed 生产边界 |
| v6.81 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 BI DB 端 versioned allowlist projection 与 legacy raw fact 原子替换；撤销 runtime 对 v1 raw persistence 的 EXECUTE，仅保留 v2；PG18.6 backfill/double-apply/exact replay/free-form sentinel/RLS/WORM/grants 与 Rust 1.99.0 `bi-owner-runtime` rustfmt/all-target tests (4/4)/strict Clippy 通过；认证 receiver、BI query/UI、target DB、备份/WAL retention、workspace-wide Rust gates 仍开放 | 9F4E 自审发现永久 raw payload duplication，无生产 retention policy，按最小数据原则交付可验证投影 |
| v6.79 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 对账 Run-owner Rust Task Outbox delivery store：有界 claim、已认证 context 派生路由身份、独立 Profile `event` 授权、exact-wire/route-pin 校验、lease-fenced retry 与 invalid-envelope proof dead-letter；确认源表现有 8 KiB 数据库约束先于 payload 返回。未有 Rust 工具链、dispatcher send、accepted、receiver/consumer、公平调度或目标 DB 验收，生产执行保持关闭 | ERUN-P3.3 Rust delivery substrate 实现与代码/需求对账 |
| v6.78 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 对账新增 Task route-pin migration source：固定首次外发身份、provider/Profile/endpoint/destination generation、schema 与 exact-wire digest，并由固定函数复验当前 lease；记录 disposable PostgreSQL 18 synthetic-Outbox fixture 的双次回放及选定 RLS/grant/WORM/lease/idempotency/事务回滚断言通过；目标 DB、并发及生产身份仍未验收，dispatcher/receiver/consumer 未接入，accepted 与执行继续关闭 | ERUN-P3.3 增加 Task Outbox route-pin DDL 与固定函数 source |
| v6.77 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确 Task delivery Work 的 7 天 `expires_at` 从 enqueue `created_at` 起算；提前终态时先追加永久 receipt 再删除 Work，未终态到期写入 `retention_elapsed` receipt 后删除；同步 AC-RUN-OUTBOX 保留期限验收 | 对照 2026-10-16 Task delivery migration 发现“终态后 7 天”与 DDL 固定 enqueue expiry 不一致 |
| v6.76 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加首次发送前不可变 route pin、exact-wire retry、接收 owner Inbox commit receipt 与每个下游 consumer 独立 Inbox/projection receipt 契约；明确 route pin/dispatcher/receiver/BI/Benchmark 与目标 DB 验收仍开放 | 审查发现 source delivery migration 缺少首次 route pin，且 ingress receipt 不足以证明每个消费投影已提交 |
| v6.75 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 修正 accepted 回执信任边界：DB 仅存回执身份，不独立证明跨 owner commit；要求可信 dispatcher 认证并关联消费者回执；delivery/receipt 增加 tenant+Run+event 复合外键；同步仍未启用 accepted/dispatcher 的验收门 | 自审发现迁移将外部 Inbox 回执 UUID 当作已验证事实，且 event FK 未校验冗余 tenant/Run scope |
| v6.74 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 定义 Task Run Outbox owner-local delivery Work 与不可变终态回执：每 Run 上限 1024、7 天期限、1–8 有界 claim、30–300 秒租约、最多 12 次退避；accepted 要求接收 owner Inbox commit receipt；记录无高水位 reconciliation 与 migration/runtime 未验收状态 | 用户要求为自有 Rust durable transport 做好替换 NATS 的边界，并继续完成 owner Outbox 与 BI 链路 |
| v6.73 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确 Outbox 事件身份/时间不代表提交顺序；要求下游持久去重、aggregate version fencing 与不会越过未提交行的安全回放/对账 | 并发事务可能以与开始时间或随机 UUID 不同的次序提交，普通高水位分页会漏事件 |
| v6.72 | 2026-10-16 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 Task lifecycle schema v3 owner-local Outbox 验收：独立 aggregate_type/version、audit-trigger 原子写入、bounded 隐私安全 payload；明确 schema/API source 不代表 migration 部署，BI/Benchmark consumer、目标 DB/RLS 与 outbox delivery 尚未验收 | Run Task Card 生命周期变更已写审计，但此前没有可靠的同事务下游事件源 |
| v6.71 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确生命周期审计在无明确焦点时仅选择唯一 current same-Run Task–Worktree relation，多重关联保留空值；修复无焦点 Run 操作丢失唯一 Worktree 审计归属，并消除会话错误提示中的宿主依赖措辞；三项 Rust 选择测试在 Rust 1.98.1 诊断工具链下通过，正式 1.99.0 门禁仍未完成 | 自审发现全局 Run 页面存在唯一 Worktree 关联时仍丢失审计归属，并发现会话失效提示暗示远端宿主依赖 |
| v6.70 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确无宿主 Engineering Run 的 Project-owned 创建、授权、列表与打开契约，Branch grant 仅保护显式 SCM 操作；补充中性产品能力命名及真实连接器服务商事实展示边界，并同步 lifecycle audit owner 与 claimant-aware UI 的验收边界 | 用户确认 Run 可脱离宿主 Branch，并要求产品文案不采用第三方对标/仿制表达 |
| v6.69 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 修复 Run 级任务命令将任意 UI Worktree 焦点写入审计的问题；审计 Worktree 仅从 Task Card 当前关联与 Run binding 中选取，执行关系缺失时 fail closed；任务列表投影补充领取所有者/期限，前端据此约束开始/提交、区分领域 403 与会话失效，并提供可访问的内联退回原因表单 | Run lifecycle/review 代码审查发现审计触发器要求 Task Card–Worktree 关系，且领取者/拒绝输入 UI 不完整 |
| v6.68 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 要求 Project/Run-owned Task Card 支持 Run-scoped lifecycle/review 命令；区分可无 Worktree 的取消/审查与必须绑定 Run Worktree 的领取、开始、提交；要求 reviewer 双重角色、CAS、幂等、审计及 legacy request-hash 兼容；明确仅形成源码/前端交互切片，目标 DB/RLS 与完整运行验收仍开放 | ERUN-P3.2 后续实现 Run Task Card lifecycle/review 入口并经自审发现旧写请求摘要兼容与 reviewer UI 权限需补齐 |
| v6.67 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补齐无 Worktree focus 的 Run Task Cards 可达入口；Run 行打开 Run-owned Task Cards 独立页面，完整 App tabs 仅在选择 Worktree 后显示；更新 rebase 后实际 TypeScript/Vitest/Rust 验证状态 | 自审发现 API 与面板支持 hostless Task Cards，但 Run Shell 仍在无 focus 时不渲染 |
| v6.66 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 定义 Project/Run-owned Task Card 的 hostless list/create、可选 Worktree focus、迁移后的 owner/outbox 模型与未验证边界；保持 lifecycle API、Schedule、CLI 与目标 DB/RLS 门禁 | 实现 ERUN-P3.2 Task Card owner 源码切片并逐项对照设计 |
| v6.65 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 进一步区分 Project/Run 导航授权与可选 Worktree binding；将目标 Task owner 固定为 Project/Run 且把当前 repository/branch tuple 明确为未迁移阻断；Branch grant 仅用于远端 SCM | 用户重申 Project → Run → Worktree → Branch 且 Run 必须脱离宿主 Branch |
| v6.64 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 Project → Run → Worktree → Branch 与 host-independent Run 固定为产品要求；加入中性产品命名与事实连接器名规则；保留 migration/DB/RLS/Worktree/Task/CLI 未验收声明 | 用户确认 Run 可脱离宿主 Branch 并要求彻查产品文案 |
| v6.63 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录 Project-scoped host-independent Run create/list/auth 源码与迁移候选；明确迁移未应用、Worktree binding/Task owner/执行仍未闭环；修正 hostless Task Card 前端 fail-closed 边界 | 用户明确 Run 可脱离宿主 Branch，并要求项目级导航独立于宿主 |
| v6.62 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 固定 Project → Run → Worktree → Branch 导航且不依赖远端宿主关联；新增 hostless Run 目录/授权验收，明确当前 branch_id、owner tuple 与 Run grants/API 的迁移缺口；产品 UI 与示例清除竞品命名 | 用户强调导航顺序不得随宿主关联变化，并要求彻底移除产品界面的竞品名称 |
| v6.61 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将主导航修订为 Project → Engineering Run → Worktree → Branch；定义 Branch 为 Worktree 本地分支投影叶、远端/宿主关联为可选元数据；新增 `branch_id` / Branch API / branch-role 迁移缺口、canonical deep link 与经授权兼容重定向验收；产品能力正文改用通用任务管理名称 | 用户明确纠正导航顺序并要求移除产品界面中的第三方品牌名 |
| v6.60 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 对齐 Task Card 写命令 owner 与 Canvas 复合创建并发幂等要求；所有 Task Card owner 写事务须设置 5s statement / 1s lock timeout；并发重放须先取得共享事务锁，再读取组合回执；生产部署、目标 DB/RLS 和 execution gate 仍未关闭 | Run Task Card owner command 与 Canvas composition 实现切片自审发现并补齐幂等竞态 |
| v2.1 | 2026-09-27 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 Worktree Group、任务卡 CLI、范围化聊天、Canvas 互操作、插件热插拔和 LangGraph 约束 | 用户提出 Worktree 顶层索引与群组 App 体系 |
| v2.2 | 2026-09-28 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 导航修订为先选 Project，再展示项目 Worktree 清单，展开 Worktree 后显示同级 Group Apps；补充多 Agent Worktree 可见性和受控管理要求 | 用户澄清产品核心是解决多 Agent Worktree 混乱与内部管理不可控 |
| v2.3 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 固定 Project Worktree Index / Group 的可访问入口与深链验收，禁止 Worktree Index 被通用任务列表路由替代 | 浏览器验收发现 `/worktree` 被重定向到 Sprint 树视图 |
| v2.4 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 规定 Project Index 深链必须携带 `project_id`，缺少/无效 Project 时不静默回退到另一项目，并将该路由行为纳入 AC-WTG-004 | Group 路由和实施计划复核发现项目入口需保留所选 Project，且无参数不应默认切换项目 |
| v2.5 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Canvas Document 版本化持久化要求：viewport、frames、visual connectors 受 Worktree scope、expected version、幂等与元素引用校验保护，并明确 Canvas connector 不代替 canonical WorkItem relation | Phase 3 Canvas 文档保存 API 切片实现后同步验收契约 |
| v2.6 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Canvas 新建 Task Card 原子受入标准：canonical WorkItem、Multica、Worktree association、Canvas Element / EntityRef、Audit / Outbox 必须同事务提交并共享 correlation ID | Phase 3D 实现 Canvas → WorkItem 原子创建命令后同步验收契约 |
| v2.7 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 Canvas Outbox 安全读取受入标准：当前 Worktree 授权重验、复合游标与限页、元数据响应不得泄露事件 payload 或过期实体引用；明确轮询 API 不等同于 Outbox consumer / realtime 完成 | Phase 3E 新增受保护 Canvas Outbox 读取端点后同步验收契约 |
| v2.8 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 冻结 Group API 的宿主 JWT provider 契约：逐请求取 token、Bearer header、缺 token fail-closed，远程 origin 强制 HTTPS，禁止客户端持久化/shared API key/URL 或 WebSocket 携带，并明确 401/403 不得回退到 seed 写入 | Phase 3E 前端 API adapter 实现后补齐真实登录会话接线边界 |
| v2.9 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 session generation key 与身份切换清除规则，避免认证回调函数引用稳定时保留旧 actor 的 Group projection；要求 key 非敏感、不作为授权凭据且不持久化 | Phase 3E UI 接线自审发现需显式定义切换账号/登录会话后的 projection 生命周期 |
| v3.0 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确真实认证 Canvas projection 上的创建任务入口必须调用受保护、幂等的 Canvas→WorkItem 命令，成功后刷新授权投影并跳转 canonical Task Card；seed 不得伪造创建成功，Document 布局编辑仍单独验收 | Phase 3E 把既有后端原子创建命令接入 Group Canvas 页面 |
| v3.1 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 Worktree 尚无 Canvas 时的认证幂等初始化入口；初始化成功后刷新授权投影，再开放 Canvas→Task Card 命令，失败时不得回退到 seed | Phase 3E 自审发现首次进入空 Worktree 无法启动 Canvas 与任务协作闭环 |
| v3.2 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确实时 Worktree Canvas 的 viewport 平移/缩放须可用 expected_version 与 idempotency key 显式保存；冲突不覆盖新版本，Frame/connector/element 编辑仍独立验收 | Phase 3E 接通现有 Canvas Document CAS API 后更新可用边界 |
| v3.3 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确一个 Worktree 可管理多个 Canvas，通过 `canvas_id` 选择/分享；创建后切换到新 Canvas，任何加载和变更仍由服务端校验当前 Worktree 归属 | Phase 3E 实现多 Canvas 投影选择与认证创建入口 |
| v3.4 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充将既有 Worktree Task Card 放入 Canvas 的 P0 验收：元素与 typed EntityRef 由一个认证幂等请求原子创建，服务端复验 Worktree 关联 | Phase 3E 使用同一 Canvas Element API 接通已有任务卡关联 |
| v3.5 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 live Canvas 元素拖动与 CAS 保存要求；移动只改变坐标，携带 Element 版本、幂等键和 correlation ID，冲突后刷新授权投影 | Phase 3E 接入已有 Element versioned update endpoint，开放安全的位置编辑 |
| v3.6 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 canonical WorkItem 生命周期命令的在线 UI 受入：Multica/Jira/Task Card 共享版本、合法状态操作、review gate、幂等、冲突刷新与审计 | Phase 3F 将现有服务端生命周期 API 接入 Worktree Group 视图 |
| v3.7 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确生产 Plugin App 同级入口只由当前 Worktree 的服务端 Registry/授权投影生成；客户端本地启用开关仅属原型预览，不代表注册、capability grant 或热插拔 | Phase 6 UI 切片将启用的预览插件展示为 Worktree 同级导航，并标明非生产能力 |
| v3.8 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 为 Task CLI 补充 Task Card 认证 Session start、一次性内存 ticket、Hello 后开放 xterm 输入与 pane output、禁止复用旧 ticket 自动重连的 UI 验收；明确宿主 provider、Runtime provisioner、PTY sink 和 sandbox 未装配时仍 fail closed | Phase 4B3 加入 Group Task Card → Session API → ticket-first terminal UI 接线切片 |
| v3.8 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 live Canvas Frame 创建/删除、元素归入 Frame、纯视觉连线创建/删除的验收；要求草稿以固定版本与幂等键显式 CAS 保存，并禁止连线冒充 canonical WorkItem relation | Phase 3E 复用 Canvas Document CAS 接通 Frame 与 visual connector 编辑 |
| v3.9 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 扩展 live Canvas 的 Frame 几何/演示属性和 connector 样式编辑；加入无实体绑定便笺内容 CAS 与 Element 原子删除契约，删除同时清理 Document 悬空引用且不删除 WorkItem | Phase 3E 补齐 Canvas 展示编辑与 Element 删除一致性边界 |
| v4.0 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加未锁定 Canvas Element 尺寸与旋转的独立版本化写入验收；要求保留其它字段、幂等与冲突刷新 | Phase 3E 将 Element 尺寸/旋转接入现有版本 CAS API |
| v4.1 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 强化 Worktree Index 的管理面责任；新增授权 API 投影、fail-closed seed 边界、游标续页和归档/恢复 plan-confirm 验收 | Phase 2D 将现有 Index 与管理计划 API 接入 Worktree 管理 UI |
| v4.2 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 Project ACL 保护的成员目录和负责人转派验收：仅使用当前 Project 有效成员，基于当前 Worktree version 经过短时 plan-confirm、幂等审计及投影刷新 | Phase 2D 补齐 owner SCD2/管理计划 API 已有但 Index 缺失的成员选择与转派 UI |
| v4.3 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Canvas Outbox 浏览器投影消费者的 Worktree/Canvas 复合游标持久化与恢复要求；明确本地游标仅为可丢弃刷新提示，不能替代服务端消费 offset 或 NATS JetStream | Phase 3E 将内存游标扩为浏览器本地可恢复游标，同时保持服务端逐请求授权 |
| v4.4 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 细化 Task Card review gate 命令：claimant 请求评审、不同 reviewer 通过或驳回、拒绝理由、version CAS、幂等及 append-only audit；通过转 `completed`、驳回转 `failed` | Phase 2C / 3F 增加受 Worktree scope 保护的 review command API 与 Group UI |
| v4.5 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Task CLI Ed25519 grant 要件：issuer 私钥与 Runtime 公钥分离、带 key id 轮换、完整 context 签名、验签先于 scope/checkout 校验与单次 nonce 消费；明确签名不替代当前 ACL / Runtime health，且 API / spawn 尚未接通 | Phase 4A 增加独立 grant signer/verifier 与 fail-closed 执行准备入口 |
| v4.6 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 authenticated Task CLI Session start API 的授权与委托契约：Project membership、Worktree/WorkItem 关联、claimant、lifecycle version、Runtime/profile、Idempotency-Key、correlation ID、single-use attachment ticket 与 no-store；明确 REST route 仅有 injection seam，未配置真实 provisioner 时返回服务不可用 | Phase 4B1 加入 Group REST Task Session API 接入边界，保持无 Runtime 环境 fail closed |
| v4.7 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确任务卡 CLI 的交互式 PTY、bounded input/resize、字节输出与退出状态、清空进程继承环境和 OS sandbox 独立约束；记录 Local Runtime 有 PTY adapter 代码切片但尚未接 provisioner / terminal-stack / OS sandbox | Phase 4B2 建立 Local Runtime PTY adapter，避免将 pipe 或 PTY 误当成受控生产终端 |
| v4.8 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 attachment 前输出须进入有界 FIFO 背压队列、不得静默丢失，并要求 Runtime manager 退出时终止所拥有的 PTY 子进程；记录当前仍是未接线的内部 adapter | Phase 4B2 自审发现 attachment 前无 receiver 会丢 PTY 首段输出，并补充 Runtime 进程回收语义 |
| v4.9 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确 Task Card 认证 Session start、ticket 只驻留内存、首帧 WebSocket 授权后才启用 xterm stdin/输出，以及无 reattach API 时禁止重用旧 ticket；记录当前只是条件式 UI/API 切片 | Phase 4B3 将受保护 Session API 接入卡内终端面板，并显式保持重连 fail closed |
| v5.0 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 scope-aware Group Chat 提交要件：显式 WORKTREE/GLOBAL 与目标集合、逐目标 GroupContext 授权、EntityRef scope、幂等指纹和 fail-closed L0 workflow seam；明确 LangGraph runtime、持久 transcript、checkpoint/resume 与流式 UI 未完成 | Phase 5 开始落地群组聊天服务端授权边界，避免把 UI scope selector 当成授权 |
| v5.1 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增当前成员可见的非归档 Worktree 目标目录、稳定 ID 游标分页与 GLOBAL 多选 UI 要件；目录只返回最小投影、不构成 grant，提交时逐目标实时重新授权 | Phase 5 补齐 GLOBAL scope 的受权目标选择入口并保留 fail-closed 发送边界 |
| v5.2 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Task CLI Session status/cancel/reattach 接口验收：每次操作重验 Project membership 与 canonical Task/Worktree scope，Runtime 重验完整 session binding；状态响应脱敏、cancel 幂等、reattach 新签短时单次 ticket；明确 UI 与真实 provisioner 尚未接通 | Phase 4B 增加 Task Session 生命周期控制面 API seam，并保持生产执行 fail closed |
| v5.3 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 Task Card Session 状态刷新、取消与断线后人工重连接入认证 API client；重连先查询状态并只接受 running/disconnected，再校验新 ticket 与 session scope；明确内存 Session 关联不支持页面刷新恢复，需后续受授权的 session listing/recovery API | Phase 4B3 完成生命周期 UI/API 调用切片并显式记录刷新恢复缺口 |
| v5.4 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Worktree/Task-scoped Session list REST seam 和 Task Card 刷新后 Session 发现/手动恢复 UI；列表最多 50 条、默认 20 条、仅脱敏状态且 no-store，不含旧 ticket/终端输出；恢复仍逐次查状态并签发新 ticket；真实 provisioner/provider 尚未装配时保持 503 | 继续推进全部 Phase，关闭 Task CLI 页面刷新后无法重新发现 Session 的设计与 UI 缺口 |
| v5.5 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 基于 LangGraph 当前官方 checkpoint/runtime 文档冻结 Group Chat 的安全契约：thread ID 服务端生成并与业务 ID 分离；checkpoint 不承载授权；resume、interrupt、replay、capability call 重新授权；副作用通过幂等领域命令/outbox；明确 LangGraph service、Transcript/checkpoint 存储与 stream UI 尚未接入 | 继续推进 Phase 5，先收紧 LangGraph checkpoint / replay 的授权与幂等边界 |
| v5.6 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Phase 5 PostgreSQL Transcript/Run/outbox persistence 要件；冻结六张表的逐表 W/T、30 天 W TTL、T append-only/Audit、tenant+actor RLS 与原子 receipt 幂等语义；记录 adapter/schema 有代码但未接 production main、outbox consumer/L0、cleanup job、目标 DB 与 ACL/RLS 验收仍缺 | 继续推进所有 Phase，建立提交请求的原子持久化边界 |
| v5.7 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 Group Chat 正文遵循 Agent Policy 的加密、默认 90 天可配置保留与到期清理；区分 append-only Audit 元数据和有限期正文；标记当前明文 `TEXT` migration 不可部署，并新增密钥轮换、crypto-erasure、导出/删除验收 | Phase 5 自审发现 Transcript 明文持久化与正文保留政策不兼容 |
| v5.8 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 Phase 5 Transcript 拆成 T 元数据与 W 加密 payload；`PgScopedChatWorkflow` 强制注入 `TranscriptBodyProtector`，migration 不再包含明文 body；真实密钥服务、轮换/销毁、清理与授权导出/删除仍是生产门禁 | 按 CHAT-006 将持久化代码与 schema 收紧为 fail-closed 加密边界 |
| v5.9 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 fail-closed `GET /group-apps` 导航投影要求和 AC-PLG-002；Registry provider 必须复验当前 membership、binding、兼容状态与能力授权，返回最小安全投影；runtime/enable-disable/grant provider 仍未实现 | 继续 Phase 6，先建立 Worktree Group App 导航的授权 Registry API 边界 |
| v5.10 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Plugin Registry 五表 Master/SCD2 与 append-only Audit 数据要件；`PgGroupAppRegistryProvider` 由生产 API 装配并在读取事务内复验 membership version、Worktree binding/archive、manifest verification/Host API compatibility 和 actor `group_app:open` grant；增加 AC-PLG-003，明确 migration 尚未部署且 trust root/lifecycle writer/runtime/UI consumer 未完成 | 继续 Phase 6，推进从导航 API seam 到只读 PostgreSQL Registry projection，并固定逐表 W/T/M 守则 |
| v5.11 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 AC-PLG-002 扩充至 Group UI live consumer：服务端授权 projection 成为同级插件入口唯一来源，校验 Worktree/version/entries，加载与错误不回退预览，仅无 provider 的原型环境显示本地预览；刷新和 provider/session 切换边界写入需求 | 继续 Phase 6，接入 PostgreSQL 授权导航并保持错误时 fail closed |
| v5.12 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 Group App 授权导航响应校验细化为 UUID correlation、非负安全整数 Registry version、最多 100 条、唯一 plugin ID、受限字段长度/控制字符与 int32 sort order；要求按 sort order 与 plugin ID 稳定排序；补充实现与聚焦测试证据 | 继续 Phase 6，验证服务端投影的客户端消费边界并扩充 WG-ACC-19 |
| v5.13 | 2026-09-29 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 Group PostgreSQL runtime SQL grants 与 RLS 分离验收；记录 Phase 5/6 迁移在隔离库幂等重放、12 表 FORCE RLS、租户/actor 策略和 append-only trigger 实测；目标 DB、实际应用角色与正式 grants 尚未确定 | Phase 5/6 隔离数据库验证发现 SQL role privilege 未由 RLS policy 或迁移自动提供 |
| v5.14 | 2026-09-30 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Project Worktree Index 的实时 Git Worktree retention lock observation 契约；明确该信号不是 Agent 活跃或编辑互斥状态，与持久化 `locked` 字段分离；缺少/失败/过期显示 unknown，unknown/unlocked 均不能通过清理前置检查，且清理前须检查独立活跃状态并在 drain 后复验；仅记录当前 observer 接口/UI 切片，宿主 Runtime observer 未装配 | 继续推进 Phase 2D，补齐 Worktree 管理面的锁可见性并明确安全清理前置条件 |
| v5.15 | 2026-09-30 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Worktree create/import 生命周期 API 要件：Project Repository binding、服务端路径解析、不透明候选 ID、严格拒绝客户端路径/URL、授权复核、幂等 operation 与 Audit/Outbox；缺少 Host Runtime provider 时 fail closed；明确本轮只增加条件式 API contract，不代表 production provider 或 UI 已接通 | 继续 Phase 2D，推进 Worktree Index 的安全创建与导入闭环 |
| v5.16 | 2026-09-30 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 Project Repository 脱敏发现 API 与 Index create/import UI 契约；要求服务端当前 Project projection、路径/URL 安全名称、客户端严格字段 allowlist/关联/回执复核、写后刷新和 provider 缺失 fail closed；实现仅为条件式 UI/API seam，生产 provider、binding 数据源和宿主认证仍未接通 | Phase 2D 将 Worktree 生命周期接口推进到 Project Index 可交互入口 |
| v5.17 | 2026-09-30 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增基于当前租户有效 membership 的 `GET /api/v1/projects` 与生产 Project Selector；限定 ID/role 投影、稳定 UUID cursor/200 条上限/no-store，前端拒绝未识别字段并支持分页/重试；API session 更换时清除旧 Project/Index/member-role projection；生产 Project 名称 SoR、宿主 provider、目标 DB/ACL/RLS 部署仍未接通，selector 不使用本地 seed 冒充 | 继续 Phase 2D，将 Project 选择源接到当前用户授权目录并关闭跨 session 旧投影窗口 |
| v5.18 | 2026-09-30 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 Task Contract/Run/Event/Evidence、Agent 声明与独立验证/人工接受/集成事实分开；增加 Project Quality BI、Benchmark 与可回滚 Improvement Proposal；Phase 8A Run schema/CLI start writer 状态标为条件式、未部署 | 用户引用“AI提升方向”对话，要求将 Run 和 BI 架构融入 Worktree-first 任务 |
| v5.19 | 2026-09-30 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 Rust 桌面多 Agent 资源预算、Schedule/Engineering Loop、版本化 Agent/Memory/Skill/Context/Validation/Profile contract 与 Rust CLI adapter；明确唯一 Automation occurrence source；新增 Rust-native fail-closed Hook、ULYS-235 Advanced Settings Hooks tab、无代码可视化策略、Worktree lifecycle enforcement 与 Run/BI correlation；本版仅定义架构，不把未实现引擎/provider/UI 标为完成 | 用户要求高性能 Rust 多代理、Loop、可扩展 AI 能力和原生/可视 Hook 与 Worktree/BI 联动 |
| v5.20 | 2026-09-30 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 Worktree/Task-scoped Run list/detail 的认证查询契约、稳定游标与 20/50/100 条硬上限；明确状态维度独立投影、响应脱敏边界和 Task Card 内历史 UI。代码切片与隔离 migration 验证不等同于目标数据库部署或生产 RLS 验收 | Phase 8B 已加入 Run read API 与 Task Card 历史面板，需求需同步到可审计的实际接口 |
| v5.21 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 Phase 9D summary v2 的 Hook ledger/RunEvent 双来源去重、完整 Run 状态关联键、缺失投影计数和 partial/unknown coverage 分离语义；Hooks 仍是 ULYS-235 Advanced Settings 并列 tab | 9D-4 建立双来源 Run-state summary read model，需求同步到可复算 BI contract |
| v5.22 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 phase-scoped HookRule evaluator API v2 契约、v1 archive policy digest 兼容、Run admission typed-fact allowlist 与 producer 未就绪时禁用 Builder 配置要求；保留 Hooks 在 ULYS-235 Advanced Settings 内容区并列标签中的导航位置 | Phase 9D-5a 扩展 Rust evaluator 的 Run admission phase contract，Run producer 与事务双写仍未接入 |
| v5.23 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充条件式 Run admission readiness/fence、短事务重授权/evaluator、Run/HookEvent/RunEvent 同 event_id 双写与动态 coverage contract；明确当前无生产 TaskCliSessionProvisioner adapter，UI/policy capability 因而默认关闭；Hooks 继续位于既有 Advanced Settings 并列标签 | Phase 9D-5b 接入 CLI Run admission REST/DB producer seam 并复核 BI 去重与 fence 边界 |

| v5.24 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 定义 9E-1 Rust immutable AgentExecutionProfile snapshot verifier、scope/digest/canonical list/capability 与 Memory/Context/Loop/RSS/queue hard ceilings；明确 profile resolver、Run persistence 与 Rust CLI adapter 仍未接通；Hooks 继续位于既有 Advanced Settings 并列标签 | 开始 Phase 9E 的类型化执行 profile 核心切片 |
| v5.25 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确 AgentExecutionProfile 必须固定 ContextAssembler 与 LoopPolicy provider/version/digest/grant，不能只记录 compaction digest 或 Loop 数值预算；Run occurrence 与 Task/Memory evidence 仍作为 Run admission snapshot 维度 | 9E-1 自审发现上下文与循环实现版本缺少可复现引用 |
| v5.26 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 9E-2 当前依赖 resolver 受入基准：bounded Provider/Skill catalog、grant expiry/version、HookSet 与 Worktree lifecycle 全部精确匹配且 fail closed；明确该 domain seam 不替代 ACL、DB writer 与原子资源预约 | Profile verifier 具备后推进当前注册表与 Run admission 的一致性检查 |
| v5.27 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 定义 Phase 9E-3 Profile Master/SCD2 与 append-only Audit 的数据库受入契约，要求 scope/schema/digest 一致、revision 单调、FORCE RLS；区分 additive migration 与尚未接通的 API、Run snapshot writer、目标 DB 和资源 reservation | 将 9E-2 域层 resolver 推进到 Profile 持久化基底 |
| v5.28 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Phase 9E-4A Run Profile 快照 all-or-none 与 tenant/project/Worktree scope/digest 数据库约束；保留无 Profile FK；注明 migration 尚未隔离库执行验收 | 修复 Run nullable Profile 字段可能形成不完整或跨 scope 快照的风险 |

| v5.29 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录 Phase 9E-4A Run/Profile guard 三迁移隔离 PostgreSQL 验收：重复应用成功，旧 Run 与 Project/Worktree 完整快照接受，5 类不完整/错 scope/digest 负例拒绝，零 Profile 外键，临时数据库清理 | 完成 Run Profile snapshot database invariants 验收 |
| v5.30 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 定义 Phase 9E-4B1 current Profile bounded list/detail API、actor/Worktree scope、metadata-only list、Rust read-time verifier 与 no-store；明确读 API 不等同于 Profile 发布或 Run admission；Hooks 继续是 ULYS-235 高级设置内容区并列 tab | Profile read API 代码切片与单测完成 |
| v5.31 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 定义 Phase 9E-4B2 Project/Worktree Profile 生命周期写 API：typed body 上限、管理员 scope、CAS、SCD2 successor、publish/disable/reenable/rollback Audit 原子事务与 no-store 小回执；明确此 API 不接 Run writer/current catalogs/resource reservation，保留 ULYS-235 高级设置 Hooks 并列 tab | Profile 管理写路径与一致性边界进入实现 |
| v5.32 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 Phase 9E-4B3 effective HookSet 身份桥接要求：Run/Profile admission 冻结当前 Project baseline 或 Worktree overlay 的 ID/version/digest，继承不一致或 verifier 失败时拒绝；Hooks 配置继续位于 Advanced Settings 内并列标签 | 将 verified Hook policy 与 AgentExecutionProfile admission snapshot 对齐 |
| v5.33 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 区分 Task Card CLI 的 Approved Launch Profile 与 AgentExecutionProfile；新增两种 identity 在 request fingerprint、Run snapshot 与 Runtime fence 中分别绑定的受入要求和缺少 Provider/Skill/Grant catalog、resolver 或 snapshot writer 时禁止创建/启动的 fail-closed 门禁；Hooks 继续是 Advanced Settings 内并列 tab | Run writer 审查发现当前 API 只有 launch profile ID，尚未选择或持久化 AgentExecutionProfile |
| v5.34 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 Phase 9E-4C1 的 Profile metadata picker 与显式选择要求、50 项 bounded 上限、无 default/seed fallback、profile-bound capability 默认关闭和 request fingerprint v2/legacy replay 兼容；明确 C1 不等于新 Run 可用，C2-C4 仍需完成；保留 ULYS-235 Advanced Settings Hooks tab 位置 | Task Card Profile 选择与 REST identity/fingerprint 代码切片落地 |
| v5.35 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 定义 Phase 9E-4C2 reference-scoped current catalog snapshot（Provider ≤5、Skill ≤128、≤1 MiB）、Arc sharing 与 5 秒 revision fence/1 秒 transaction margin；明确当前缺权威 Provider/Skill/Grant persistence adapter 时 capability 必须关闭；重申 ULYS-235 规范路由 `/settings/advanced/hooks` 为高级设置内容区并列 tab | 用户要求持续推进所有 Phase，并确认 Hooks 沿用既有高级设置导航需求 |
| v5.36 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 9E-4C2 同步为实际 migration、bounded PostgreSQL reader 与 final transaction fence recheck；记录 W/T/M、FORCE RLS、SCD2/audit/deferred count guard、隔离 PG18 迁移与 mutation 约束验证、133 domain tests、118 REST tests 及 `star-api-rest` cargo check 通过；明确 publish/source 管理、目标 DB/RLS grants、Runtime adapter 与 Run writer 未关闭，能力仍默认 false；Hooks 保持既有 Advanced Settings tab 路由 | 完成 Phase 9E-4C2 SQL/read/recheck 代码切片并验证 |


| v5.37 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 更正 9E-4B4/C1/C2 阶段状态：current catalog migration/read/recheck 已落地，但 catalog publisher、生产数据装载、Run writer 与 Runtime adapter 仍未完成；增加 Skill capability 载入前 ≤384 KiB 数据库聚合预算，降低并行 admission 瞬时 Rust heap 峰值；删除重复的 B4 状态段 | 自审发现 C2 完成状态描述过时且 B4 段重复 |
| v5.38 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 AC-AEC-017：C3 将 Run/Profile/Task/Hook/Event 与 Project-wide ResourceBudget reservation 原子提交；以 Project allocation epoch 序列化 REPEATABLE READ admissions，防止跨 Worktree 并发超额；幂等 replay 不重复预留；未接通 production catalog publisher、Runtime reservation lifecycle、目标 DB/Auth/RLS 与完整 BI 前仍 fail closed；Hooks 继续位于 ULYS-235 Advanced Settings 内容区并列标签 | 完成 Phase 9E-4C3 Run 与资源预留代码切片并修正并发快照风险 |
| v5.39 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 AC-AEC-018：一次性 Runtime fence 绑定双 Profile revision、scope、catalog revisions、HookSet、ResourceBudget 与用户请求；Run 持久化 Approved Launch Profile identity 和版本化 binding digest，Run Detail 可追溯；opaque fence ID 不进 Run snapshot；说明 adapter 未装配前继续 fail closed，并明确原请求幂等 fingerprint 与 server-resolved fence digest 的不同职责；Hooks 保持 ULYS-235 Advanced Settings 内容区并列 tab | 完成 Phase 9E-4C4 双 Profile spawn-fence 与 Run 投影代码切片 |
| v5.41 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 AC-AEC-019：共享 typed dual-Profile fence DTO、C4 signature v2、Runtime binding recheck 与 grant nonce/fence 的原子一次性消费；规定 receipt 上限与 TTL cleanup，并明确该基础设施不等于生产 ACL/reservation/OS spawn/BI consumer，capability 继续关闭 | 推进 Phase 9E-4C5 Runtime fence consume foundation |
| v5.42 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 固定 Project → Cloud Branch → Engineering Run → Worktree 主导航和 Run-owned tabs/BI/Benchmark；Project Worktree Index 限定为 aggregate 管理视图；补充 owner API、同域存储过程、Outbox/Inbox、Rust 桌面资源边界与 NATS/Kafka/Fluvio 选择门；新增 AC-ERUN-001/002、AC-EVENT-001；明确未迁移 Run schema/API 仍保持未完成 | 用户澄清 Branch/Run/Worktree 层级并要求服务原子解耦及 Kafka/Fluvio 评估 |
| v5.43 | 2026-10-01 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 WTG-020：Project 导航提供 Worktree Index 入口；本地 selected project 只能作为深链提示，目标页必须重新读取 membership 并授权，不能使用固定 Repository/Worktree ID 或 seed 填充导航；保留 Cloud Branch/Engineering Run 权威目录未实现的状态 | 移除 Project 侧栏中指向固定 repository ID 的旧 Worktree 卡片，并提供授权 Index 链接 |
| v5.44 | 2026-10-02 | Ulysses（一人公司12角色 per DEC-008）— Mavis接手审核 | WTG-021/AC-ERUN-003：可信Branch/Run目录、三层current grant、owner/focus版本分离与有界懒树；同步方向指引与实际未完成门 | canonical目录与导航基础实施、独立源码review改进 |
| v5.46 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 §50.8G 商用宽松许可和活跃社区准入门，明确 Incus/Lima/K3s/WSL2/Multipass 边界及实际分发依赖 SBOM/NOTICE 检查 | 用户明确要求不限用途商用且社区活跃的开源方案 |
| v5.47 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 按用户澄清重写基础设施商业开源准入：商业用途不按席位/用量/行业封锁，copyleft 不等同于禁止商用，加入独立 provider 履约交付路径；推荐 Multipass 本地 VM + Linux K3s，并保留 Podman machine/Incus/Lima 替换 adapter 和确切平台能力验证 | 用户明确不接受商业用途限制并要求活跃社区开源方案 |
| v5.48 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 移除“copyleft provider 只能手工自装”的隐性产品限制，要求发现、引导和合规受管安装/捆绑路径；澄清 unlimited commercial use 与 GPL 发行义务的区别，并纠正 K3s stable channel 版本；同步 basic design v5.45、Group DD v4.32、Infrastructure DD v0.4 | 用户再次明确拒绝商业用途限制，要求活跃社区开源方案 |
| v5.49 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 AC-ERUN-005 与 AC-TASK-DATA-001：为当前 Task Card 固定完整 Run owner tuple、Outbox 与同 Run 读写/CLI/Canvas 校验；移除 30 条旧 mock seed 及其本地历史引用，并明确精确 localStorage 清理、保留测试 fixture、禁止按前缀删除真实数据库行；目标 DB/RLS 验收仍未完成 | 用户授权清理全部旧 mock 任务，并要求把 Run 层级作为真实任务归属 |
| v5.50 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 AC-ERUN-006：Run 默认 Task Cards 投影、认证 Run-scoped bounded list、单页内存与页数上限、无旧 Worktree/mock 回退，以及 CLI 生产闭环前禁用；列清前端代码切片与当前宿主 Provider、服务端 capability、目标 DB/RLS 门禁 | 将实际 Run Task Cards UI 代码与认证/数据库未就绪事实对账 |
| v5.45 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 AC-ERUN-004：server-resolved directory identity、两事务重验、V2 fence/signature v3、严格完整快照与新 CLI NULL guard、attachment 再授权；扩展 AC-HOOK-001 的会话授权深链和有界查找 | 独立 worktree 并行实现 CLI 身份与 Hooks 深链、源码第二意见修正 |
| v5.51 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 扩展 AC-TASK-DATA-001：清除独立 Tauri 桌面端的四条运行时演示 WorkItem，移除 MockDb 任务记录和 browser-dev fallback；缺少 canonical Run provider 时 IPC fail closed，测试 fixture 统一使用 `test-*`；不删除服务器端未知归属行 | 全仓审查发现旧 Tauri 桌面端仍暴露演示 Task Card |
| v5.52 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 为 Schedule/Engineering Loop 增加 Phase 9F1 当前实现对账：Run-local Rust controller 已有 bounded iteration、Profile/Contract/Acceptance/Hook/Validation snapshot guard、预算 stop、进度检测、独立验证 gate、tool permit backpressure 与 drain receipt；明确成本预算字段、retry/backoff、Run admission/Auth、持久化、Schedule、BI 与公平调度仍缺，未将其写成生产闭环 | 实现受限 Engineering Loop 核心并同步验收范围 |
| v5.53 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 AC-LOOP-007 与 Phase 9F2 当前实现对账：versioned Automation rule/occurrence/lease fence domain contracts、five-table W/T/M + FORCE RLS migration substrate 和 20/20 domain tests；明确本机无 PostgreSQL/Docker daemon，SQL/RLS 未实证，parser/worker/API/Run admission/Outbox/BI/target DB 仍开放且 capability 关闭 | 推进 Schedule/Occurrence durable substrate 并对照需求和实现 |
| v5.54 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 加强 Phase 9F2 AC-LOOP-007 对账：occurrence key 明确为 tenant + rule ID + rule version + UTC slot；dispatch contract 记录 DB monotonic/contiguous fencing、active lease steal guard 与 terminal-based TTL；保持 DDL/target DB/runtime 验收未完成 | 自审发现 tenant 幂等键与 dispatch fencing/TTL 的 database invariant 需同步到需求 |
| v5.55 | 2026-10-02 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 同步 Phase 9F3 recurrence materializer、PostgreSQL occurrence/lease adapter 与 disposable PostgreSQL 18.6 的 migration/FORCE RLS/4 场景证据；说明生产 rule API、Run admission/Auth/Outbox/BI 与目标 DB 仍开放 | 实现 9F3 adapter 并完成需求/实现/数据库验证对账 |
| v5.56 | 2026-10-03 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 收紧 9F3 Schedule 验收：disabled Rule 必须在物化层 fail closed；lease-expired audit event 固定记录旧 attempt 与旧 fencing generation；候选槽及 DST 探测均受 32,768 上限约束，domain release tests 26/26；保持 9F4 生产闭环门开放 | 最终自审发现停用规则、lease 审计对应关系和 DST 转换扫描预算需明确入规 |
| v5.57 | 2026-10-03 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 在 §50.8B 记录 9F4A Run-scoped Rule API 的授权、目标快照、CAS/幂等、Audit/Outbox 原子性与验证边界；明确 worker/Run admission/BI 仍未实现 | 将 Rule API 切片及其开放验收门同步到正式需求 |
| v5.58 | 2026-10-04 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 对账 9F4A 独立审查与验证：future-dated currentness 过滤、Run-consistent Outbox FK、SCD2 transaction boundary、expired-key reuse 和私有响应缓存；记录 focused Rust/isolated PostgreSQL 证据，保持 route/target DB/worker/BI 门开放 | 修复实现后同步需求与验收证据 |
| v5.59 | 2026-10-04 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录通过生产 `build_group_router` 的四方法未认证请求覆盖及私有响应头断言；明确它只验证路由接线/认证拒绝路径，不关闭有效身份、scope/role、Run ACL、target、数据库、worker、admission 或 BI 验收门 | 补充 Schedule route-level 验证后对齐需求与实现状态 |
| v5.60 | 2026-10-04 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录确定性 RustCrypto RS256 后端及 production router 的签名 JWT scope 拒绝/body 上限测试；精确保留成功授权、DB ACL、分页、CAS/replay 和执行闭环为未验收 | 修复 JWT 测试发现的缺失 crypto provider 并同步实际 HTTP 证据 |
| v5.61 | 2026-10-04 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 AC-LOOP-008：固定 Schedule 创建者 run-as、数据库禁止 successor 更换主体，并要求每次触发复验 Project/Run 权限，撤权即拒绝创建 Run；明确当前实现不含 worker/Run admission | 用户选定规则创建者为 run-as 且撤权后 fail closed |
| v5.62 | 2026-10-04 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 加强 AC-LOOP-008：首版数据库写入必须证明 run-as 等于创建者，且 occurrence 必须匹配精确 Rule revision；登记 9F4B PostgreSQL 18.6 重复 migration、FORCE RLS 与 5 个真实 adapter 场景验证，同时保留 worker 实时授权与 Run admission 未实现门禁 | Rule/occurrence 身份 guard 与完整 Schedule phase runner 验证完成后对账 |
| v5.63 | 2026-10-04 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补充 9F4B 历史双 revision/不同编辑者与旧 occurrence 的 backfill fixture、schema-owner migration 事务边界和验证数量；明确目标 DB grants、worker ACL recheck、Run admission 与 BI 未验收 | 自审发现空库 migration 未覆盖已有 Rule/Occurrence 身份回填，补齐夹具并修复 guard/RLS 阻断 |
| v5.64 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 AC-LOOP-009 Schedule occurrence→Run admission 不变量；记录 9F4C-A 的不可变 admitted Run 关联、schedule Run Outbox、8 表 FORCE RLS 与 PostgreSQL 负例证据；明确 admission writer、实时授权/预算复验、Reservation/RunEvent、consumer 与 BI 未验收 | 用户确定 immutable run-as 撤权 fail-closed 后继续 Schedule Run admission persistence 阶段 |
| v5.65 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 9F4C-B Rule create/enable 的 run-as 当前 Project/Run writer 与 active Run 检查、撤权后可停用契约；明确这不替代每次触发授权，也不关闭 Schedule worker/admission/BI 门 | 用户确认 Schedule creator 固定 run-as、每次触发复验且撤权 fail closed，并继续落实 API enable gate |
| v5.66 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录 9F4C-B 的纯角色策略 helper 单测 1/1 通过，并把 SQL ACL fixture 缺失与 trigger/retry/resume worker 未实现作为独立缺口；保持 AC-LOOP-008/009 未通过 | 补充最终隔离 target 链接测试结果并复核文档不得将 enable-time gate 记作执行时授权 |
| v5.67 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录 9F4C-B canonical PostgreSQL ACL helper 在只读 directory runtime role 下的 active/revoked/paused 实测；明确并发撤权未串行化，保留完整写事务回滚、per-trigger worker、Run admission、目标 grants、BI 与 AC-LOOP-008/009 开放状态 | 完成 ACL runner 修复并通过 PostgreSQL 18.6 验证后对齐需求状态 |
| v5.68 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增 9F4C-C：Project/Branch/Run ACL mutation 与 Rule run-as 授权共用 Project-scoped transaction advisory lock；记录只读 runtime role 下三类并发撤权均等待授权事务提交、之后 fail closed；明确生产 grants、worker 每触发重授权、Run admission、consumer 和 BI 仍开放 | 完成授权/撤权竞态序列化 migration 与 PostgreSQL 18.6 双连接验收后对齐要求 |
| v5.69 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 Multipass 从本地 VM 首选候选提升为本地/CI Linux guest 与 K3s 的首选管理路径；新增 Host-shared VM/K3s、受限 Rust Manager、Worktree workspace bridge、资源预算、隔离边界与分平台验收要求；复核 K3s stable channel 为 v1.36.5+k3s1；同步基本设计与 Infrastructure DD | 用户明确后续将用 Multipass 管理虚拟机中的 K3s，要求反映重大架构调整 |
| v5.70 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 dev 已有 Multipass 1.17.0-rc1/HCS + Ubuntu/K3s + 19/19 GitOps Pod 实跑登记为宿主 PoC；明确它不等价于 Star provider、Run/workspace binding、Agent sandbox、跨平台 capability 或 RSS 验收；同步 basic v5.67 与 Infrastructure DD v0.6 | 代码/文档对账发现 dev 已有宿主层实跑记录，需要避免把“尚未实现”与“已有 PoC”混为一谈 |
| v5.71 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确 Multipass daemon wait-ready、单 VM、K3s 与 Agent Runtime sandbox readiness 分层；固定仅对精确 owner instance 执行 delete --purge，并禁止全局 purge/delete --all 与任意 exec；同步 basic v5.68、Infrastructure DD v0.7 与实施计划 v5.94 | 按官方 Multipass CLI 语义校准 provider 生命周期和安全验收契约 |
| v5.72 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 将 Multipass 商业开源与社区准入段的 Infrastructure DD 引用同步到现行 v0.8；同步 basic v5.69、实施计划 v5.95 和 Infrastructure DD v0.8 的版本指针；不改变实现状态或验收结论 | 文档一致性复核发现活动正文保留过期的 v0.6 引用 |
| v5.73 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 保留旧单 Canvas `(occurred_at,event_id)` API 并新增 Worktree 级提交有序十进制 offset 契约；为 DB event lock/read 设置 1s/5s deadline；收紧客户端 Worktree cursor/空页/单调性规则；明确本地 offset 不是服务端 acknowledgement、durable consumer 或 realtime | Phase 3C 增加跨 Canvas 的 Worktree Outbox cursor slice 并对齐实现与验收边界 |
| v5.74 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录 Worktree Canvas slice 与旧 3C shell lane 的 workspace all-targets 编译通过、Canvas cursor Rust 定向测试 3/3、定向 rustfmt 与前端测试/typecheck 通过；Data Design v1.5 补全五表 W/T/M 分类；明确 PostgreSQL migration/RLS/并发提交顺序仍未实测、全仓 fmt 受既有格式差异影响，未据此关闭 Phase 3 | Rust 工具链通过本机明确路径恢复后补跑编译门禁，并对账实际 phase 状态 |
| v5.75 | 2026-10-05 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补录 Canvas stream migration 在 disposable PostgreSQL 18.6 fixture 双次应用、既有 Outbox identity backfill、FORCE RLS scope 与 append-only 负例；记录双连接 advisory wait/offset 顺序和 1s lock timeout fail-closed 实测。目标数据库、正式 runtime grants、query plan 与完整实时消费者仍未验收，Phase 3 维持开放；同步 basic v5.72、Data Design v1.6、Group DD v4.49、实施计划 v5.98 与报告 v0.3 | 找到可用 PostgreSQL 18.6 本地二进制后完成隔离数据库验证并按证据更新文档 |
| v5.76 | 2026-10-06 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 修正 9F4D 双 owner 容量边界：Run owner 原子预留 Project/Run 预算并发出 demand，Infrastructure owner 在自己的事务内预留 Host 容量；补充 multica Reservation W/T 分类与现有清理缺口，Schedule 保持 fail closed | 自审发现将 Host reservation 写进 Run owner 事务会违反 owner 边界，且必须补齐现有预算表的数据分类 |
| v5.77 | 2026-10-06 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加 `domain-infrastructure` v1 Run binding/Host demand 领域契约及真实验证边界；区分确定性 digest 与授权，明确 run-as 每次触发复验仍待 admission writer | Phase 9F4D 首个 Rust 领域契约切片已实现，需要同步需求而不把 worker/provider 写成已完成 |
| v5.78 | 2026-10-06 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确 Project Worktree Index 与 Run directory projection 不暴露主机 checkout 路径，并要求路径解析只留在受信任 Host/Repository capability 或受控 Runtime bridge；同步 basic v5.75、Group DD v4.53 与 implementation plan v6.06 | 合并 Project Index cookie-backed BFF 切片并将已实现的路径脱敏提升为可验收需求 |
| v5.79 | 2026-10-06 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 同步基本设计 v5.76、Group DD v4.54、implementation plan v6.07 与 WTG phase report v0.8 的版本指针；不改变已确立的 Multipass/Linux guest/K3s 架构及功能验收结论 | 合并前完成阶段验证后统一跨层文档版本引用 |
| v5.80 | 2026-10-06 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录 Worktree Group Shell lane 本地 merge commit `f4430beb` 与 `05075980` 已在 dev 的祖先关系；同步 basic v5.77、Group DD v4.55、implementation plan v6.08 和 WTG report v0.9；Multipass/Linux guest/K3s 设计基线不变且无 push | 冲突解决并完成本地 dev 集成后同步阶段结果 |
| v5.81 | 2026-10-06 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 为 AC-LOOP-010 加入 typed Host reservation/Manager/Multipass guest/K3s/sandbox/workspace readiness gate；记录 Rust 1.98.1 focused gates 与 15/15 crate tests，短 target 路径复验 MSVC LNK1104；worker、owner store、provider producer、目标环境和执行能力继续 fail closed | Phase 9F4D-1 将 Multipass daemon、owned VM、K3s 与 Agent sandbox readiness 显式纳入执行前证据合同
| v5.82 | 2026-10-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 更正基础设施 topology：Multipass instance、HostEnvironment、K3s cluster 与 Kubernetes node 分层建模；Run 固定 cluster ID/generation，placement 由显式 Infrastructure Profile 决定，容量按 Host 与目标 cluster 双层校验；当前测试阶段同时存在的 Multipass instance 上限为 2，契约单测不创建 VM | 用户明确后续以多个 Multipass 管理的 K3s 为架构基线，并限制测试阶段实例数以控制磁盘占用 |
| v5.83 | 2026-10-07 | Mavis review | Pin typed cluster placement in the v2 binding digest; require exact separate Host/cluster reservation IDs in readiness evidence; synchronize the 27-test focused contract result and retain the temporary two-instance test cap. | Contract review found missing wire-level placement and reservation identity details. |
| v5.84 | 2026-10-07 | Mavis review | Clarify that the temporary test cap limits two registered Multipass instances in total, including stopped/recoverable entries; require the bootstrap launch guard to fail closed at the cap and keep contract tests VM-free. | User clarified that disk use depends on retained instances, not only currently running instances. |
| v5.85 | 2026-10-07 | Mavis review | Align active Schedule/Infrastructure references; require profile-controlled multi-cluster placement without a single-cluster default; record the verified offline two-instance launch-guard smoke and preserve open provider/owner-store gates. | Final cross-layer reference audit and mocked PowerShell guard verification. |
| v5.86 | 2026-10-07 | Mavis review | Align basic design v5.83, Group DD v4.60, Schedule contracts v0.18, Infrastructure DD v0.14, and implementation plan v6.14; preserve the two-instance test cap and fail-closed execution boundary. | Review found a current section still linked to an obsolete infrastructure-design snapshot. |
| v5.87 | 2026-10-07 | Mavis review | Add AC-INFRA-002-G and §50.8J for the six-table Infrastructure-owner PostgreSQL persistence substrate; classify three Work and three Transaction tables, specify 24–25-hour terminal retention and keep production writer/consumer, migration provisioning, grants, provider and execution gates open. | Phase 9F4D-3A passed isolated PostgreSQL 18.6 persistence-contract verification; the two-instance Multipass test cap remains unchanged. |
| v5.88 | 2026-10-07 | Mavis review | Synchronize active Schedule SRS/DD and Infrastructure DD references to v0.19/v0.15 after adding the Infrastructure-owner schema substrate; keep the two-instance registered Multipass test cap and all production execution gates explicit. | Final cross-document audit found current requirements sections still pointed to older design revisions. |
| v5.89 | 2026-10-07 | Mavis review | Add AC-INFRA-002-H for a restricted NOLOGIN Infrastructure-owner privilege group, W/T least-privilege matrix, and separate application login provisioning; record isolated PostgreSQL grants-migration evidence while keeping target DB deployment and owner writer/consumer open. Preserve the temporary two-instance Multipass test cap. | Phase 9F4D-3B1 implemented and passed the isolated role/privilege gate. |
| v5.90 | 2026-10-07 | Mavis review | Add AC-INFRA-002-I and reconcile AC-LOOP-010 with the 9F4D-3C1 PostgreSQL Inbox receive adapter; distinguish idempotent receipt from capacity admission, authorization resolution, Outbox delivery, provider readiness, and execution. Preserve the disk-bound two-instance test cap. | Rust and disposable PostgreSQL integration gates passed for Inbox receipt only; later owner/admission phases remain open. |
| v5.91 | 2026-10-07 | Mavis review | Add AC-INFRA-002-J for the Infrastructure-owner atomic Host/cluster capacity-admission adapter; specify resource lock order, unexpired-ledger aggregation, bounded capacity retry, immutable terminal facts, concurrency/idempotency evidence, and the current tenant-scoped allocator boundary. Keep trusted resolver, cross-tenant allocation, consumer/provider and execution open; preserve the disk-bound two-instance test cap. | Phase 9F4D-3C2 verified paired reservations and owner facts in an isolated PostgreSQL integration gate without starting Multipass. |
| v5.92 | 2026-10-07 | Mavis review | Add AC-INFRA-002-K and §50.8K for the tenant-scoped SCD2 Provider Profile Master, append-only revision facts, stored-digest checks and profile-derived admission; align Schedule SRS v0.23/BD v0.22/DD v0.23 and Infrastructure DD v0.19; record 17/17 disposable PostgreSQL steps and 5/5 SQLx cases. Keep the disk-based two-entry Multipass test cap and production resolver/allocator/target DB/provider/consumer/execution fail-closed. | Phase 9F4D-3C3 added and verified the persisted capacity-profile source without starting Multipass. |
| v5.93 | 2026-10-07 | Mavis review | Qualify AC-INFRA-002-G as the original 3A six-table scope, update AC-INFRA-002-H for read-only access to the two Provider Profile tables, and distinguish the 3B1 six-table historical grant result from the current 3C3 eight-table/17-step gate. Keep the two-record Multipass test cap and production fail-closed boundaries explicit. | Final consistency audit found the cumulative profile-table grants were not represented in the active grant acceptance wording. |
| v5.94 | 2026-10-07 | Mavis review | Add §50.8L and AC-INFRA-002-L for the global physical Host/exact-cluster capacity ledger, cross-tenant lock ordering, atomic tenant/global reservation facts, owner-only FORCE RLS, and lifecycle event trigger; record 21/21 isolated runner steps, 10/10 FORCE RLS, and 6/6 SQLx cases while keeping production integration fail-closed. Preserve the disk-bound two-record Multipass test cap. | Phase 9F4D-3D1 closes the tenant-scoped overbooking gap for the Infrastructure-owner admission substrate without creating a VM. |
| v5.95 | 2026-10-07 | Mavis review | Add §50.8M and AC-INFRA-002-M for a database-clock, bounded tenant-scoped expiry primitive over paired tenant/global reservations; specify strict pair revalidation, atomic lifecycle/Outbox facts, idempotent reentry and the Run/Execution-to-Schedule owner boundary. Keep active Runtime lease renewal, production worker/consumer, VM lifecycle and CLI execution open; preserve the two-record Multipass disk cap. | Phase 9F4D-3D2 implements and verifies the reservation expiry primitive without creating a VM. |
| v5.96 | 2026-10-07 | Mavis review | Add §50.8N / AC-INFRA-002-N for tenant-scoped PostgreSQL Outbox delivery claim, lease fencing, 12-attempt dead-letter, bounded exponential retry and 24–25-hour terminal retention; retain raw payload JSON with a 64 × 16-KiB serialized-byte cap and leave decoded heap/RSS to the future consumer budget. Distinguish the verified state machine from absent publisher, Run consumer, production worker, target DB identity and executor. Keep the two-instance disk cap and 0-VM test gate. | Phase 9F4D-3D3 adds the Infrastructure owner delivery-state persistence adapter without a broker or VM. |
| v5.97 | 2026-10-07 | Mavis review | Add section 50.8O and AC-INFRA-002-O for bounded Rust JetStream publication; pin immutable event_id as Nats-Msg-Id, require PubAck before PostgreSQL delivered state, serial claims and durable Run Inbox dedupe; record real loopback NATS/PostgreSQL integration and Rust 1.99.0, zero Multipass VMs and open production consumer/worker/provider/execution gates. | The Infrastructure Outbox state machine gained a bounded transport adapter. |
| v5.98 | 2026-10-07 | Mavis review | Add §50.8P and AC-INFRA-002-P for the bounded Run-owner JetStream result consumer and caller-transaction validation of scheduled demand against TaskExecutionRun rule/revision/occurrence/correlation; record immutable Inbox, commit-before-ack, fail-closed poison/release contracts, disposable PostgreSQL/NATS evidence, Rust 1.99.0, zero VMs, two-record cap and open production gates. | Phase 9F4D-3D5 adds the result-side owner Inbox without enabling execution. |
| v5.99 | 2026-10-08 | Mavis review | Add §50.8Q / AC-INFRA-002-Q for the separate Platform Messaging/Ingress quarantine owner, trusted JetStream source identity, immutable receipt and commit-before-Term boundary; classify receipt as Transaction and any retained raw body as separate TTL Work; leave payload retention selection, fault taxonomy implementation, migration, grants, consumer wiring and terminal acknowledgement open. Preserve Multipass multi-cluster topology and the two-record test cap. | Phase 9F4D-3D6 design audit found that untrusted envelope tenant claims cannot use the Run-owner Inbox/RLS boundary. |
| v6.00 | 2026-10-08 | Mavis review | Add §50.8R / AC-INFRA-002-R for the first Rust Host-side Multipass adapter slice: fixed read-only JSON inventory argv, absolute executable path, process-wide single-flight, bounded output/deadline, name-keyed state-record mapping plus row-list compatibility, duplicate-key and empty-record rejection, Deleted/Stopped-inclusive count, and explicit non-authority/non-lifecycle boundary. Preserve the temporary two-instance test cap and all owner/provider/execution gates. | INFRA-2 implementation begins with a bounded observation adapter; self-review aligns parsing and concurrency with implementation. |
| v6.01 | 2026-10-08 | Mavis review | Add §50.8S / AC-INFRA-002-S for fixed read-only Multipass CLI/daemon version and local-driver facts; carry the workspace Rust 1.99.0 baseline; bound sequential commands, output and concurrent admission, preserve unknown drivers as observations, and prohibit readiness/authorization inference. Preserve the two-record disk cap and all provider/Manager/execution gates. | User selected Rust 1.99.0 and INFRA-2B extends the read-only Multipass probe. |
| v6.02 | 2026-10-08 | Mavis review | Add §50.8T / AC-INFRA-002-T for the Infrastructure-owner Host/Multipass/K3s identity catalog; define five SCD2 Master rows, append-only event state facts, exact-generation relationships, owner-only FORCE RLS and least privilege; record the 16-table migration chain, 29/29 isolated PostgreSQL steps and zero VM use. Preserve the two-record live test cap, no-auto-purge policy and fail-closed production execution boundary. | INFRA-2C1 adds only trusted resource identity persistence, not provider/Run execution. |
| v6.03 | 2026-10-08 | Mavis review | Update §50.8Q / AC-INFRA-002-Q to the verified 9F4D-3D6 quarantine substrate: exact schema/owner roles/FORCE RLS, commit-before-confirmed-Term consumer hook, explicit retention configuration, 200 KiB item/4 MiB deployment caps, 16-value/8-KiB replay-header bounds, TTL/purge audit and focused Rust/PostgreSQL evidence. Keep real KMS, production identity/stream provisioning, operator access, target DB rollout and Schedule execution open; preserve the two-instance Multipass test limit. | 9F4D-3D6 implementation, bounded-memory review and schema/quota verification. |
| v6.04 | 2026-10-08 | Mavis review | Add §50.8U / AC-INFRA-002-U for Rust Ed25519 Manager receipt verification before DB access and atomic owner-local receipt/Master/event registration; specify idempotent exact replay, conflict rejection, immutable receipt/event binding, safe signed-only migration reapplication and remaining reconciliation/lifecycle/production gates. Preserve Rust 1.99.0 and the two-instance Multipass cap. | INFRA-2C2 introduces the first signed Manager-backed catalog writer without enabling VM or Run execution. |
| v6.05 | 2026-10-08 | Mavis review | Add §50.8V / AC-INFRA-002-V for the lifecycle-specific signed operation, per-generation serialized active/draining/retired transitions, exact replay/conflict rules, atomic retirement close and deferred database enforcement; keep the registration signature contract unchanged and preserve the Rust 1.99.0, two-record, zero-VM and execution-disabled boundaries. | INFRA-2C3 adds signed lifecycle persistence over the existing global catalog without starting a VM. |
| v6.06 | 2026-10-08 | Mavis review | Add §50.8W / AC-INFRA-002-W for bounded empty Multipass observations and exact-Host-generation, read-only Infrastructure catalog reconciliation; require the Infrastructure control-plane PostgreSQL to be independently available outside target K3s clusters; record C4 Rust/SQLx/PostgreSQL evidence with no schema/event/VM change and preserve the two-record/no-purge execution boundary. | INFRA-2C4 adds an observation projection without lifecycle or execution authority. |
| v6.07 | 2026-10-08 | Mavis review | Add §50.8X / AC-SCHED-API-028 for real JetStream quarantine failure/redelivery and exact duplicate after the explicit pre-ACK handle-drop consumer-loss model (no OS process restart); record confirmed commit-before-Term ordering, 22/22 disposable PostgreSQL/NATS runner steps, 2/2 Rust integration tests, zero VM and unchanged inventory. Keep production KMS, identities, consumer, operator access and execution fail-closed. | Phase 9F4D-3D7 closes the bounded broker redelivery evidence gap. |
| v6.08 | 2026-10-09 | Mavis review | Add AC-ERUN-007 for conditional Run Task Card creation, RunContext write scope, server-derived owner, transactional task/audit/idempotency/Outbox behavior and same-target retry; record host session, capability, target DB/RLS and CLI gates as open. No unrelated branch refactor is included. | Complete the Task Card create UI/client slice against the conversation's Project/Branch/Run/Worktree architecture. |
| v6.09 | 2026-10-09 | Mavis review | Extend AC-ERUN-007 with bounded IndexedDB pending recovery before POST, tenant/actor/Run isolation, binding/auth snapshot matching, 32-record cap, 29-day retry window, manual reconcile/clear, local storage loss/privacy limits and no exactly-once claim. Synchronize SRS/BD/DD, basic design, Group DD and plan; preserve fail-closed production and CLI gates. | Close the small Task Card remount/reload recovery gap without importing unrelated branch refactors. |
| v6.10 | 2026-10-09 | Mavis review | Add §50.8Y / AC-SCHED-API-029 and correct AC-LOOP-009 to split Schedule, Run/Execution and Infrastructure writes into owner-local transactions connected by idempotent Outbox/Inbox commands, result linking, confirmation and compensation. Align Schedule SRS/BD/DD v0.31/v0.30/v0.30 and Infrastructure DD v0.33; keep production admission and execution disabled pending owner consumers, trusted identity, target grants and readiness. | Architecture review found the current Schedule admission wording crossed owner transaction boundaries. |
| v6.11 | 2026-10-09 | Mavis review | Add AC-SCHED-API-030 and define strict owner-message DTOs, a 16 KiB contract bound, immutable binding-digest matching, logical-attempt versus transport-redelivery identity, exact-byte replay, and out-of-band authenticated tenant context. Update requirements/basic/Schedule detailed design pointers; owner consumers and execution remain disabled. | The 9F4C-D contract slice needs stable per-attempt idempotency and an explicit identity trust boundary before consumers are implemented. |
| v6.12 | 2026-10-09 | Mavis review | Add §50.8Z / AC-SCHED-API-031 for immutable logical Schedule admission attempts, provisional Run creation/start-time separation, lifecycle event projection and compatible ordered pagination. Record the disposable PostgreSQL 18.6 repeated migration/RLS/SQL invariant gate and focused Rust evidence; keep owner consumers, target grants and execution fail-closed. | The typed owner protocol requires persisted attempt identity without misreporting provisional Runs as started. |
| v6.13 | 2026-10-10 | Mavis review | Add §50.8AA / AC-SCHED-API-032 for the Run-owner SCD2 binding Master, canonical V2 digest verification, CAS revision and append-only lifecycle facts; record PostgreSQL 18.6 29/29 disposable schema evidence and Rust 1.98.1 12/12 diagnostic package tests; keep the required Rust 1.99.0 gate, Infrastructure source validation, owner consumers, production identity, reservations, readiness and execution separate. | The typed Schedule→Run contract had no authoritative persisted Run binding source. |
| v6.14 | 2026-10-10 | Mavis review | Refine AC-SCHED-API-032 so only guarded Master triggers can append binding audit facts; record the hardened event-table grants, direct-insert denial, PostgreSQL 18.6 29/29, Rust 1.99.0 package tests/rustfmt/targeted Clippy and the existing dependency Clippy blockers; retain target identity, currentness, consumers, reservations, readiness and execution as open gates. | Self-review found that direct event-table INSERT could forge lifecycle facts. |


### 50.8AB Phase 9F4C-D2 SQLx verification

D2 SQLx follow-up: Rust 1.99.0 real PostgreSQL 18.6 binding test passed 1/1; the disposable runner passed 30/30 steps. It uses a LOGIN role with NOINHERIT, NOSUPERUSER and NOBYPASSRLS, explicitly activates star_multica_run_owner, and proves save/resolve digest roundtrip, wrong-tenant NotFound, stale revision rejection, single-winner concurrent CAS, insert-failure rollback of Master closure and audit facts, successful retry, and forged-digest rejection. No NATS or Multipass instance was started. Audit: target/phase9f4d-run-owner-consumer/cf849f3d-c7e8-4ea1-b1bd-a813121088c5/audit.jsonl. Production target DB/login provisioning, current authorization and Infrastructure currentness, owner consumers, reservations, sandbox/readiness and execution remain open/fail-closed.

Run `scripts/automation/phase9f4d_run_owner_consumer.py --schema-only --binding-tests` with the PostgreSQL bin path and pinned Rust 1.99.0 toolchain. The new flag is opt-in; existing schema-only and NATS consumer modes retain their behavior. Canonical parent rows and insert fault are disposable test fixtures only; no production trigger is weakened.

| Version | Date | Reviewer | Change |
|---|---|---|---|
| v6.15 | 2026-10-10 | Ulysses — Mavis review | Close disposable SQLx binding verification gap; preserve every production admission/execution gate. |


### 50.8AC Phase 9F4C-D3 owner-local processed admission facts

Phase 9F4C-D3 adds Run-owned processed admission Inbox and immutable result Outbox persistence, not a production consumer. `PostgresScheduleAdmissionStore.begin` strict-decodes at most 16 KiB, checks injected tenant/service scope, takes a transaction advisory request lock with 5-second lock and 10-second statement bounds, and returns an exact persisted result before any new Run writes. Changed exact bytes, digest or authenticated source service identity conflict. A new transaction is exposed only for Run-owned authorization, currentness, quota, Run/reservation/event work; dropping it rolls back. `commit_result` validates the typed result and atomically commits the Inbox/result pair with those caller-owned facts. A deferred FK forbids committed orphan receipts; unique tenant/occurrence/attempt prevents different requests claiming one attempt. Acceptance requires a matching schedule-origin, run-as, Task/Worktree/rule/occurrence/ordinal/correlation Run with NULL started_at and no run_started or execution-state event. Both relations are append-only Transaction facts with FORCE tenant RLS, bounded immutable bytes and no physical deletion; no Work or Master table is added. The trusted service source is injected by composition, not deserialized from the body, and its type constructor is not authentication evidence.

Evidence: PostgreSQL 18.6 cumulative runner 33/33; binding SQLx 1/1 and admission SQLx 1/1 (0.52s), Rust 1.99.0 library regression 12/12 and focused strict package Clippy. Audit: `target/phase9f4d-run-owner-consumer/40a8dc35-d9a2-4a76-a944-bd39474d51ef/audit.jsonl`. Tests prove rollback/drop recovery, exact replay, altered-byte/scope/source rejection, concurrent new/replay serialization, different-request same-attempt rejection, result-insert rollback, missing paired-result commit rejection, accepted-result scope guard, prior-start rejection and append-only guard. The accepted Run is seeded only by the disposable admin to exercise storage: it does not prove a production Run writer, authorization or resource reservation. Initial verification exposed the deliberately narrow old grant assertion; it was extended only for four Run identity/start columns and four RunEvent identity/execution columns. An extracted fixture helper reference error was fixed; transient Windows LNK1104 occurred before the final successful isolated rerun. All owned PostgreSQL instances were stopped/removed; zero NATS and zero Multipass VMs were used.

Open gates: real Schedule service authentication and credential lifecycle; target DB/login provisioning; current creator/run-as ACL, Task/Profile/Hook/binding authorization in this transaction; atomic Project/Run quota and Run/reservation writer; Schedule command producer and Run/Schedule/result/confirmation consumers; durable delivery/compensation; Infrastructure currentness and paired physical reservations; Multipass/K3s provider, sandbox, readiness, native Hook/verification, cancellation, BI/Benchmark and execution. No production Run INSERT or event INSERT grant was added. No cross-owner tables are read/written by this new storage module. Execution stays fail-closed.

| Acceptance | Requirement | Status |
|---|---|---|
| AC-SCHED-API-033 | Run owner MUST commit bounded exact-byte command receipt and typed result in its own transaction; reject conflicting replay and scope, prohibit orphan receipts/duplicate attempt and direct mutation, and accept only matching non-executing Run facts. | Partial: persistence primitive verified; production authorization/reservation/consumer/confirmation gates remain open. |

Gate: `scripts/automation/phase9f4d_run_owner_consumer.py --schema-only --binding-tests --admission-tests` with explicit PostgreSQL bin and Rust toolchain arguments.

| Version | Date | Reviewer | Change |
|---|---|---|---|
| v6.16 | 2026-10-10 | Ulysses — Mavis review | Verify owner-local admission persistence; retain every production authorization/reservation/consumer/execution gate. |


### 50.8AD Phase 9F4C-D4 transactional directory/binding currentness

D4 adds `ScheduleAdmissionTransaction.revalidate_directory_and_binding` inside the already locked admission transaction. It sets the fixed occurrence creator as transaction-local actor, invokes the native fixed-path `multica.verify_schedule_run_as_current` capability, and reads the current binding through `resolve_current_binding_locked` with FOR SHARE. The native capability checks tenant/actor GUCs, reuses the canonical Project ACL advisory lock, requires current Project/Branch/Run grants and exact active Branch/Run/repository scope, and holds row locks on identities, revisions and grants. Project/Run writer roles follow the existing Schedule policy; Branch requires membership. The full pinned V2 binding and digest must equal the current locked Master. Missing authorization/paused scope yields RunAsUnauthorized, missing/drifted binding yields BindingUnavailable; storage/integrity errors remain errors and must not be treated as authorization.

The capability uses SECURITY DEFINER with search_path=pg_catalog and schema-qualified static SQL, PUBLIC execute revoked, and execute granted only to the Run owner. It grants no directory/ACL mutation to runtime. Explicit scope checks remain mandatory even when the migration owner bypasses RLS in a disposable test; target deployment must review function ownership, underlying read/row-lock permissions and policies. This capability is not broker identity authentication or complete admission authority. Current Task/Profile/HookSet, quota/reservation, Run writer, confirmation/delivery/compensation and execution remain open/fail-closed.

Evidence: cumulative PostgreSQL18.6/Rust1.99.0 runner 36/36, binding/admission SQLx targets 2/2; audit `target/phase9f4d-run-owner-consumer/e516c503-832e-40b8-8d5e-a02bebb44f75/audit.jsonl`. Admission assertions prove missing directory, current scope success, 55P03 timeout for concurrent ACL and binding closure while the transaction holds locks, revoked Project grant rejection, paused Run rejection and exact binding generation/revision drift rejection. Dedicated final schema run 34/34 checks fixed search_path, SECURITY DEFINER, no PUBLIC execute and no runtime directory/ACL write grants; audit `target/phase9f4d-run-owner-consumer/66c2abdb-8bbb-472d-a440-28ce7d2a55db/audit.jsonl`. Fixture seeding and mutation bypass lifecycle triggers only in disposable admin transactions; row-lock behavior remains real PostgreSQL. A transient MSVC LNK1104 occurred before the successful rerun, with no live matching test process observed; root cause is not proven. No NATS, VM or production database was changed.

| Acceptance | Requirement | Status |
|---|---|---|
| AC-SCHED-API-034 | Fresh admission MUST reauthorize the fixed creator against canonical active scope and hold authorization/binding currentness through the same Run-owner transaction; stale/revoked/mismatched facts MUST fail closed. | Partial: native capability and binding locking verified; remaining policy/resource/consumer/runtime gates open. |

| Version | Date | Reviewer | Change |
|---|---|---|---|
| v6.17 | 2026-10-10 | Ulysses — Mavis review | Add verified transactional directory/binding prerequisite; preserve remaining admission/execution gates. |


## 50.8AE AC-SCHED-API-035 — 当前任务与 checkout 归属

Schedule 新尝试必须在 Run-owner 同一事务内复验 Task/Worktree 的当前 canonical 归属：tenant、Project、repository、Branch、Engineering Run、Task、Worktree 精确一致；Worktree 未归档且有效，Project binding、Run binding、Task metadata、Task–Worktree relation 均为当前有效行。`revalidate_task_binding` 先复验固定创建者及锁定的 infrastructure binding，再调用固定路径 native SQL capability，持有五张目标表的 FOR SHARE 直到事务结束。缺失、归档或解绑返回 TargetUnavailable；权限/binding 拒绝保留原 typed code，数据库错误不得放行。

仅新增受限 EXECUTE 能力；SECURITY DEFINER 使用 search_path=pg_catalog、静态限定 schema，PUBLIC execute 撤销，runtime 无目标表写权限。目标环境 function owner/RLS/底层行锁权限仍须验收。Profile、原生 HookSet、任务生命周期可执行状态、预算/reservation、非执行态 Run writer、owner delivery/consumer、sandbox 与真正执行闭环仍未完成；primitive commit_result 不是完整准入入口，不启用执行。

验证：PostgreSQL18.6/Rust1.99.0 runner 40/40，SQLx binding/admission targets2/2；库12/12、包级 all-targets/no-deps Clippy -D warnings、格式/Python/图头/diff 通过。实际覆盖目标缺失、Task 身份不匹配、当前有效、Worktree 归档、关联关闭以及五类目标行并发关闭 SQLSTATE55P03。Audit：`target/phase9f4d-run-owner-consumer/857a6fbe-6bc7-4978-b070-bab871067cf7/audit.jsonl`。隔离 admin fixture 跳过生命周期触发器，不作为生产授权写入/审计证据。零 VM；生产数据库未变。CodeRabbit 因 /root/.local/bin/coderabbit: Permission denied 无独立通过结果。

关联脚本：`scripts/automation/phase9f4d_run_owner_consumer.py`；报告：[D5](reports/PHASE-9F4C-D5-TASK-CURRENTNESS-REPORT.md)。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.18 | 2026-10-10 | Ulysses — Mavis 接手审核 | 同步已验证的事务内任务归属门与剩余缺口。 | D5 实现与实测。 |


## 50.8AF AC-SCHED-API-036 — Profile/Hook/预算一致性

D6 为 Schedule 增加 `revalidate_profile_and_hooks` 与私有字段 `SchedulePolicySnapshot`：沿用 D4/D5 同事务授权、Binding 与任务归属门，原生固定路径 SQL reader 至多读取三份 72 KiB envelope；Rust 复用 domain-agent 的 Profile 校验和 domain-hook 的原生策略校验。精确核对 Profile ID/version/digest/schema/scope，Project baseline 与 Worktree overlay 的 ID、继承父版本和规则、有效 HookSet ID/version/digest，以及 Profile 与 RunInfrastructureBinding 的全部八项资源预算。缺失、版本/摘要/继承漂移或文档篡改返回 TargetUnavailable；预算与 binding 不一致返回 BindingUnavailable；存储异常不得放行。

Profile/Hook 当前事实保持 FOR SHARE 至事务结束；Project-scoped Hook 共享 advisory read fence 与 BEFORE publication 独占锁保护“当前没有 overlay”的读空隙，trigger 名称排序在现有继承 guard 之前。Native reader SECURITY DEFINER/search_path=pg_catalog，PUBLIC execute 撤销、仅 Run owner EXECUTE，不授予目录/任务/Profile/Hook 表写权限；目标部署须复核 function owner、RLS、底层读取/行锁权限与 migration 装配。此快照不是执行许可证：仍须当前 Provider/Skill/Grant catalog、任务生命周期、原生 Hook RunAdmission 求值与事实生产者、Project/Run quota/reservation、非执行态 Run writer、owner delivery/confirmation、Runtime sandbox 与独立验证。commit_result primitive 仍不是完整准入入口；执行保持关闭。

验证：Rust1.99.0 包级 all-targets check、库12/12、all-targets/no-deps Clippy -D warnings、fmt/Python/图头/diff；隔离 PostgreSQL18.6 runner44/44、SQLx binding/admission targets2/2。Audit `target/phase9f4d-run-owner-consumer/2a610d58-4b81-43d6-bc8a-4e8dc0c3e793/audit.jsonl`。实际验证 baseline 成功、缺失 overlay 的正常发布被 55P03 阻挡、事务结束后的 overlay 发布使旧 pin 失效、新 overlay pin 成功、Profile 版本漂移、预算 mismatch 和摘要篡改拒绝。Fixtures 的初始注册与 Profile 修订由隔离 admin/replica 完成，不证明生产授权 publisher；overlay 并发 INSERT 使用正常 publication trigger。未创建 VM、未改变 Multipass inventory/生产 DB。

复用既有 Rust 领域类型，仅增加 workspace path 依赖 domain-agent/domain-hook，无第三方版本变化；不创建 LLM session、Provider 或无界缓存，端到端 RSS/吞吐尚未实测。脚本 `scripts/automation/phase9f4d_run_owner_consumer.py`；[D6 report](reports/PHASE-9F4C-D6-POLICY-CURRENTNESS-REPORT.md)。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.19 | 2026-10-10 | Ulysses — Mavis 接手审核 | 同步已验证 Profile/Hook/budget 门与仍开放的执行门禁。 | D6 实现与隔离验证。 |


## 50.8AG AC-SCHED-API-037 — 当前执行目录与并行授权

D7 增加 `ScheduleAdmissionTransaction.revalidate_execution_catalogs` 与私有 `ScheduleExecutionSnapshot`。同一 Run-owner 事务先通过 D4–D6 门，再由 native reader 仅读取 Profile 引用的当前 Provider/Skill 和当前 GrantSet：Provider≤5、Skill≤128、每项 capability≤64，Skill capability 预聚合预算384 KiB、返回 envelope≤512 KiB；Rust 复用 CurrentExecutionCatalogSnapshot/ExecutionProfileResolver，核对当前版本、摘要、availability、capability、完整 GrantSet 身份/版本/标签/到期时间，持有5秒目录 fence并在使用时要求至少1秒剩余。SQL 使用 C collation 对齐 Rust 的标识符排序。缺失、漂移、计数不一致、Grant变化或过期、fence到期均返回 TargetUnavailable，数据库失败不放行。

Native read 与 Run-owner 授权复验使用共享 Project advisory locks；目录 parent publication 和 canonical ACL mutation 仍使用相同 scope 的独占写锁，并持有当前目录/Grant row locks直到事务结束。reader SECURITY DEFINER/search_path=pg_catalog、PUBLIC execute 撤销、仅 Run owner EXECUTE，无目录直接写权限。发布 trigger 排序早于既有 SCD2 guard；capability 保持既有 same-transaction birth/immutable/count 契约。Snapshot 的 lifetime 校验不能替代原 owner 事务存活或执行前重新读取。目标 DB/function owner/RLS/应用身份装配仍未验收；任务 lifecycle、Project/Run预算预留、非执行态Run writer、owner delivery/confirmation、Runtime sandbox与独立验证仍开放，执行保持关闭。

调用时点须遵守已批准的基础设施准备模型：先创建等待基础设施预留的非执行态 Run，结果接受只表示准备请求已登记；实际启动/恢复 executor 前，必须复验 Host/cluster reservations与binding、当前权限/目录/策略，并以可信 Runtime health/readiness 和任务生命周期事实执行 Rust-native BeforeRunAdmission Hook。不得默认 health=true，不得以 UI health、VM/K3s就绪或仅文档校验代替 native Hook求值，也不新增弱化原生安全守门的 phase。当前本阶段未实现或声称通过该实际执行门。

验证：隔离 PostgreSQL18.6/Rust1.99.0 runner47/47，SQLx binding/admission targets2/2；包级all-targets check、库12/12、all-targets/no-deps Clippy -D warnings、包级fmt/Python/图头/diff。Audit `target/phase9f4d-run-owner-consumer/ee331ea1-5cde-4005-8f86-80cc630c1dce/audit.jsonl`。实际覆盖缺失目录、精确4 Provider/1 Skill/Grant、同Project两个不同Task/Worktree预检并行、正常ACL和目录publication55P03、Provider unavailable、Skill digest drift、Grant expiry drift、capability count mismatch及真实5秒fence到期拒绝。仅验证预检并行，不证明Run/executor并行吞吐；未测最大负载RSS/延迟。Fixtures初始注册/变异为隔离admin/replica，不证明生产publisher授权。零VM与生产DB变更。

脚本 `scripts/automation/phase9f4d_run_owner_consumer.py`；[D7 report](reports/PHASE-9F4C-D7-CATALOG-CURRENTNESS-REPORT.md)。没有新增依赖或第三方版本。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.20 | 2026-10-10 | Ulysses — Mavis 接手审核 | 对账有界当前目录与同Project预检并行；明确准备/实际执行Hook时点。 | D7实现与隔离并发验证。 |


## 50.8AH AC-SCHED-API-038 — Schedule Project容量事务门

Schedule owner 必须在同一 owner 事务内完成固定 run-as 与 canonical Task/Worktree、Profile/Hook、Provider/Skill/Grant 及绑定复验，再比较当前 Project 配额与 Run 的全部八项 ResourceBudget 上限。不得以成功预检代替实际 reservation、非执行态 Run 创建或 executor 启动许可。缺失/禁用/未来生效配额、预算超限、计数/算术溢出与过期目录 fence 必须 fail closed。

`revalidate_project_capacity` 使用 native `read_schedule_project_capacity_current`，复用手动 Run 分配路径的 Project allocation epoch（UPSERT 实际写入），串行同 Project 的容量分配。读取当前有效 quota，持有 quota publication 同键共享 advisory lock及quota行锁；REPEATABLE READ 下过时 epoch 必须产生40001而不能用旧 reservation 视图放行。统计同 Project 所有 active reservation，以及 lease 未过期的 pending reservation；过期 active 仍计数，released与过期 pending不计数。CPU/运行时长按单Run ceiling核对，RSS/子进程/并行工具/provider calls/输出/event buffer 按共享剩余总量核对，另核对Run数量。SQL仅返回一个≤4KiB envelope，Rust checked-add核算且在等待容量锁后重验5秒目录fence；无整表载入Rust缓存。数据库SUM仍需扫描Project相关ledger，未声称已验证最大规模查询/RSS性能。

reader SECURITY DEFINER固定search_path=pg_catalog，PUBLIC execute撤销，仅Run owner受限EXECUTE；不授予runtime直接quota/epoch/reservation写权限。仅现有Work allocation epoch在本事务中变化，drop回滚；没有写入Run、reservation或容量审计事实，也不表示Project容量已预留。新增W/T/M表0/0/0；现有epoch保留30天TTL。未来Run/reservation writer必须在该仍存活事务内再次确认fence并原子写入Run、reservation及成对审计/Run事件和Infrastructure demand Outbox；Host/cluster容量仍由Infrastructure owner自己的事务预留。原生执行Hook、Runtime健康/沙箱、取消恢复与独立验证仍为实际executor门，不制造健康事实。

验证：隔离 PostgreSQL18.6/Rust1.99.0 runner49/49，binding/admission SQLx targets2/2、库15/15、包级all-targets check/Clippy与fmt、Python编译、图头和diff检查。Audit `target/phase9f4d-run-owner-consumer/d1e13219-1fbf-4f85-b7c1-e3604fa548d7/audit.jsonl`。实际覆盖缺失/禁用quota、精确预算匹配、同Project容量预检与正常手动epoch写入锁互斥（55P03）、quota关闭等待、drop回滚epoch、REPEATABLE READ过时allocation snapshot拒绝40001，以及未过期pending/过期pending/过期active/released计数。初始quota和reservation状态使用隔离admin/replica fixtures，不证明生产quota publisher、Run/reservation writer或真正executor并发。零VM/productionDB变更。

脚本 `scripts/automation/phase9f4d_run_owner_consumer.py`；[D8 report](reports/PHASE-9F4C-D8-PROJECT-CAPACITY-REPORT.md)。本阶段无新增第三方依赖。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.21 | 2026-10-10 | Ulysses — Mavis接手审核 | 接入Schedule当前Project容量核算，保留原子Run/reservation写入与执行缺口。 | D8实现与隔离容量验证。 |


## 50.8AI AC-SCHED-API-039 — Atomic Schedule preparation

Schedule owner的fresh admission须经D4–D8当前授权、绑定、策略、目录和容量复验后，在Run owner本地事务原子创建非执行态TaskExecutionRun、pending Project reservation、成对reservation审计/RunEvent及处理后Inbox/admission-result Outbox。必须从canonical Task metadata、lifecycle和当前非空TaskContract读取有界完整快照，不接受调用者伪造任务内容。`started_at`与execution_state保持空，不产生run_started、VM请求或Task lifecycle写入；accepted只表示准备已登记。

`ScheduleAdmissionTransaction.prepare_and_commit`消耗原事务，并复用`commit_result`的exact replay/pair持久化。当前准入拒绝可提交不可变rejected result；存储错误、写入后fence/deadline失效则整笔回滚，不把已暂存Run与rejected结果一起提交。受限native `prepare_schedule_execution_run`复验scope/当前Profile和binding、再次串行核算Project容量并拒绝同Task已有active/未过期pending reservation。Task eligibility与既有CLI一致：in_progress、固定run-as持有同Worktree且非pending_review；当前TaskContract必须存在且验收项非空。Task/验收快照各≤32KiB，描述≤16KiB、labels≤64、dependencies/验收项≤128；超限拒绝，不截断。完整typed Engineering Run snapshot保留全部25个identity/version/role/ref字段；Run另持久化不可变Infrastructure binding snapshot/digest和request关联。

准备阶段的Outbox是Run→Schedule admission-result，不提前发布Infrastructure demand。Schedule owner必须消费结果、复验本owner lease/generation/deadline/cancellation，提交链接及confirmation；Run owner在下一独立事务消费可信confirmation、复验当前授权/绑定/Project reservation后才发布自己的Infrastructure demand Outbox。Host/cluster容量由Infrastructure owner自己的事务预留。这维持DD §6.2既有两owner确认协议，并明确D8“原子Run/reservation与Outbox”中的Outbox时点，不能用准备accepted绕过confirmation。Task owner的自动分配/claim/in_progress生产者仍需接入，Schedule不可跨owner篡改lifecycle。

Project准备reservation的lease由数据库取min(occurrence deadline,当前时间+2分钟)，必须与目录5秒fence区分。等待确认期间预算已占用；超时/取消的补偿、release/expiry worker及后续激活仍开放，不把lease过期视作VM/Runtime已清理。新增W/T/M表0/0/0：现有reservation为W，Run/reservation events/RunEvent/Inbox/results为T，TaskContract与binding为M只读。新请求关联有deferred FK，native Run插入有deferred accepted-result/pending-reservation配对门，阻止孤立准备事实提交。SECURITY DEFINER固定search_path，PUBLIC execute撤销，仅可信Rust Run-owner角色EXECUTE，仍无直接Run/event/reservation/Task写权限。原生Hook实际求值、健康/sandbox/readiness、独立验证与executor门保持关闭；未把REST/UI或fixture作为生产闭环。

验证：隔离 PostgreSQL18.6/Rust1.99.0 runner 52/52，binding/admission SQLx targets 2/2，库测试15/15，包级all-targets check、Clippy、fmt、Python编译、Cypher图头及diff检查通过。Audit `target/phase9f4d-run-owner-consumer/00ff7b51-16c4-4a62-a776-121f6ef33a47/audit.jsonl`。实际覆盖受限owner角色写入、生命周期/TaskContract拒绝、deadline拒绝、延迟配对门拒绝孤立提交、写入后目录fence失效整笔回滚、结果持久化失败回滚及同命令重试、exact replay和容量占用；未产生execution事件或Infrastructure demand。隔离PostgreSQL已停止，零Multipass inventory和生产DB变更。未完成workspace/release/doc/bench、生产交付或性能验收。

脚本 `scripts/automation/phase9f4d_run_owner_consumer.py`；[D9 report](reports/PHASE-9F4C-D9-SCHEDULE-PREPARATION-REPORT.md)。本阶段无新增第三方依赖或VM操作。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.22 | 2026-10-10 | Ulysses — Mavis接手审核 | 对账真实Run-owner准备写入；保持Schedule确认后才发布Infrastructure demand。 | D9实现及隔离SQLx事务验证。 |


## 50.8AJ — AC-SCHED-API-040

Run owner提供`PostgresScheduleAdmissionStore.compensate_admission`，消费有界严格`ScheduleRunAdmissionResolutionV1`补偿命令。必须绑定原始Schedule service identity、tenant及不可变accepted result的request/attempt/result/correlation/occurrence/Run/binding digest；错误来源、跨租户、伪造digest、Confirm误投及冲突重放均拒绝。可信transport认证仍须由部署组合，调用者传入UUID不是认证证据。

Native `compensate_schedule_preparation`在自身事务中串行原request及Project allocation epoch，仅对未确认、未执行、未发布Infrastructure demand且reservation仍pending的D9准备Run释放Project预算。它原子写入released状态、配对reservation/Run release audit、schedule_admission_compensated及exact-byte不可变receipt。最后receipt写入失败须回滚释放与全部事件。清理以原始owner事实为依据，不要求已撤权run-as重新授权；此权限不能创建或启动工作。历史accepted replay不改变released reservation。

新`guard_prepared_schedule_demand`对带D9 preparation lineage的Run复用同Project epoch和Run行锁，要求确认事件、未补偿和有效pending reservation，避免低层Outbox primitive绕过确认或与补偿竞争；旧无preparation lineage的Run保持既有契约。REPEATABLE READ过时epoch必须由数据库拒绝，未以Rust无界缓存观察竞争状态。

W/T/M新增0/1/0：`multica.schedule_compensation_inbox`为T（不可变exact-wire、无TTL/物理删除、FORCE tenant RLS）；既有reservation和allocation epoch为W，release/Run events及receipt为T；M只读。仅受限SECURITY DEFINER固定search_path capability执行写入，Run role无直接receipt/reservation/Task mutation。新表索引为tenant/request主键与唯一resolution身份，wire≤16KiB；函数有5秒lock/10秒statement timeout。

验证：隔离PostgreSQL18.6/Rust1.99.0 runner 54/54，binding/admission SQLx targets 2/2，库15/15及包级all-targets check、strict Clippy、fmt、Python编译、Cypher图头与diff检查通过。Audit `target/phase9f4d-run-owner-consumer/67cccbc7-e28b-4984-bd14-920afbc329f5/audit.jsonl`。真实owner角色验证释放/配对审计/receipt、exact replay、冲突重放、来源/tenant/digest误配、Confirm误投、active/confirmed拒绝、最终receipt失败整笔回滚、跨tenant RLS与补偿前后demand拒绝。Active/confirmed输入为隔离admin/replica fixtures，不证明生产确认/激活producer；未验证新的跨进程并发/过时snapshot竞争或最大规模性能。隔离PostgreSQL已停止，零VM/生产DB操作。

Schedule result/link/confirmation producer、confirmation消费与Infrastructure demand真正发布、全量超时release worker、跨Infrastructure owner补偿、生产service身份/DB grants、native Hook求值、Host/cluster reservations、Manager/sandbox/readiness、取消恢复及独立验证仍开放；本阶段不可宣称Agent/CLI闭环可用。零新依赖、零VM/生产DB操作。

脚本 `scripts/automation/phase9f4d_run_owner_consumer.py`；阶段报告 `docs/reports/PHASE-9F4C-D10-SCHEDULE-COMPENSATION-REPORT.md`。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.23 | 2026-10-10 | Ulysses — Mavis接手审核 | 接入准备Run补偿和demand确认隔离门。 | D10实现与验证。 |


## 50.8AK — AC-SCHED-API-041

`PostgresScheduleAdmissionStore.confirm_admission`严格解码有界Schedule确认命令，核验原始Schedule service identity、tenant、accepted result及request/attempt/result/correlation/occurrence/Run/binding digest。它在同Run-owner事务复验当前Project/Branch/Run授权、Worktree/Task绑定、当前Infrastructure binding、Profile/Hook、Provider/Skill/Grant目录及5秒目录fence。确认不是executor许可证。部署必须独立认证service；注入UUID不是transport认证证据。

受限native `confirm_schedule_preparation`串行request和既有Project allocation epoch；复核当前quota及全Project已占用总量，准备reservation已在总量中，不能重复加算其预算。它锁定未确认、未补偿、未执行Run与有效pending reservation，检查Task lifecycle仍in_progress、run-as/Worktree一致、非pending_review，当前metadata/TaskContract版本与准备快照相同，以及当前binding/Profile版本与有效Hook文档不变。原生Hook的实际执行、Runtime健康/sandbox与独立验证仍为后续门。

确认RunEvent、typed V2 Infrastructure demand和不可变confirmation receipt在一个Run-owner事务提交。demand截止时间由DB钳制为min(occurrence deadline,Project reservation lease)，payload/receipt wire≤16KiB，Profile envelope≤72KiB；late fence/deadline或任何写入失败回滚全部事实。receipt引用其demand，tenant FORCE RLS且append-only，无直接receipt/Run/event/reservation写权限。请求精确重放返回同一历史demand/event identity，不重建demand或激活预算；不同resolution bytes拒绝。已确认/demand发布后不能再走D10本地补偿，后续必须通过跨owner释放协议处理。

新增W/T/M表0/1/0：`multica.schedule_confirmation_inbox`为T，无TTL/物理删除；既有Project allocation epoch/reservation为W，RunEvent/demand为T；当前Task/Profile/Hook/binding/catalog为M只读。单事务复用有界快照和数据库锁，无跨owner写事务，无VM创建或宿主shell权限扩展；Host/cluster容量由Infrastructure owner另行核验/预留。

验证：隔离PostgreSQL18.6/Rust1.99.0 runner 56/56，binding/admission SQLx targets 2/2，库15/15及包级all-targets check、strict Clippy、fmt、Python编译、Cypher图头和diff检查通过。Audit `target/phase9f4d-run-owner-consumer/b0a6e67a-47c9-4f05-86ce-aad4ae1292a8/audit.jsonl`。真实Run-owner路径验证当前授权撤销/预留过期/quota禁用拒绝、最后receipt失败整笔回滚、写入后目录fence失效回滚、成功确认及同一demand精确重放、冲突resolution拒绝、跨tenant RLS、确认后D10补偿拒绝，以及demand deadline钳制至reservation lease；只有一条demand且零执行事件。权限/quota/时钟失效来源仍为隔离admin/replica fixtures；未证明真实Schedule producer、认证transport、跨进程竞争或最大规模性能。隔离PostgreSQL已停止，零Multipass inventory/生产DB变更。

本阶段关闭Run-owner本地确认+demand写入，不关闭Schedule owner的result Inbox、lease/generation/deadline/cancellation复验与link/confirmation producer、生产认证/角色配置、可靠Outbox交付、过期/取消/跨owner补偿、Host Manager/sandbox/readiness/native Hook求值/独立验证、Agent/任务卡CLI完整闭环及BI/Benchmark。仍无生产executor、无完整workspace/release/doc/bench或规模性能验收。

脚本 `scripts/automation/phase9f4d_run_owner_consumer.py`；报告 `docs/reports/PHASE-9F4C-D11-SCHEDULE-CONFIRMATION-REPORT.md`。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.24 | 2026-10-10 | Ulysses — Mavis接手审核 | Run-owner确认及demand事务写入对账。 | D11实现及隔离数据库验证。 |


## 50.8AL — AC-SCHED-API-042

`PgAutomationScheduleRepository`沿用既有 occurrence/dispatch 和 lease 模型，增加 `persist_admission_request` 与 `resolve_admission_result`。请求固定原始 Schedule owner/generation、logical admission attempt、Run service identity 与精确有界 wire；提交前核验当前 canonical occurrence、完整 Rule snapshot 和未过期 lease/deadline。数据库 advisory lock 按 occurrence 串行请求与结果；重放相同字节恢复同一历史事实，不创建新 attempt。未处理请求或已经确认的请求阻断后续 logical attempt。

Run 的结果严格匹配 request/attempt/result/correlation/occurrence/tenant/binding digest 与配置的 Run service identity。Schedule 在自己的事务复验 lease owner/generation、deadline、取消及既有 link；仍持有原始有效 lease 时原子写入 admitted link、occurrence event、Schedule Run Outbox、result Inbox 和 confirm resolution Outbox。失效 lease、过期、取消或 link 冲突生成 compensate resolution，不写新 link。accepted Inbox 与 resolution 使用 deferred paired FK；最后 Outbox 失败或事务末尾 lease/deadline 过期必须整笔回滚。Rejected result 在原始 live fence 下按有界指数退避进入 retry_wait，达到 Rule 上限/deadline 后 failed，TTL 用同一 terminal timestamp；过时结果不能改写当前 worker 的 dispatch。

新增 W/T/M=0/3/0：`automation.run_admission_request_outbox`、`automation.run_admission_result_inbox`、`automation.run_admission_resolution_outbox`均为 T，append-only、tenant FORCE RLS、无 TTL/物理删除、wire≤16KiB。`star_automation_schedule_owner`只读 Rule/own receipts并执行两项受限 native capability，无 Run/Infrastructure mutation grants；Rust 事务设置 5秒 lock timeout、10秒 statement timeout，复用有界共享 pool。Schedule 只写 own facts，Run owner 单独消费 confirm/compensate 并复验其当前权限、策略和预算，Infrastructure owner 再独立预留 Host/cluster 容量。没有共享跨 owner 写事务、VM 操作或 executor 授权。

验证状态：隔离PostgreSQL18.6/Rust1.99.0 runner 62/62通过（audit `target/phase9f4d-run-owner-consumer/0dcfeed4-74a6-433d-bc7f-a4cb4aec8b5c/audit.jsonl`）；两个包all-targets check通过，Run-owner strict Clippy通过，库测试Run-owner15/15、star-pg-adapter35/35通过，owned-file fmt、Python编译、Cypher图头及diff检查通过。Star-pg-adapter独立strict Clippy未通过：lib150、lib-test152项诊断来自11个未改动文件，Schedule adapter没有诊断；详见`target/phase9f4d-run-owner-consumer/d12-pg-strict-clippy.log`，不宣称整个包/仓库quality gates全绿。CodeRabbit权限拒绝，不计为独立审核通过。。隔离测试使用 canonical Rule/occurrence fixtures，真实 Schedule claim/request/result/link/resolution 与 Run preparation/confirmation/compensation；拒绝结果与时钟失效输入为明确 fixtures，不证明真实 broker producer/authentication 或生产 identity/grants。验收需覆盖 exact replay、来源/digest/tenant拒绝、最终 resolution insert 失败回滚、lease 接管后的真实 Run 补偿、拒绝重试与耗尽、RLS 和 owner grants。

生产 Schedule request publisher/result receiver、认证 transport、durable Outbox delivery、全量取消/过期/release recovery、独立 DB owner receipts/projections、Infrastructure provider/reservations/readiness、native Hook 求值、Agent sandbox/独立验证、任务卡 CLI 执行闭环、BI/Benchmark 及规模性能仍开放。现有 shared-DB FK/trigger 的跨 owner只读约束不是物理数据库拆分实现；配置注入 UUID 不构成身份认证。Schedule materializer deadline 与 slot deadline 的策略对账仍需独立验收。不将 D12 局部验证写为所有 phase 完成。

脚本 `scripts/automation/phase9f4d_run_owner_consumer.py`；报告 `docs/reports/PHASE-9F4C-D12-SCHEDULE-HANDOFF-REPORT.md`。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.25 | 2026-10-10 | Ulysses — Mavis接手审核 | Schedule owner请求/结果/决议事务及验证对账。 | D12实现。 |


## 50.8AM — AC-SCHED-API-043

D13为Schedule request/resolution与Run result补充owner-local交付状态。每个owner分别拥有`admission_message_delivery`（W）和`admission_message_delivery_receipt`（T），schema分别为`automation`与`multica`，新增W/T/M=2/2/0。W无第二份payload，引用既有不可变Outbox source view；每owner/tenant最多1000条，7天hard retention，终结先写永久T凭据再删除W。T无TTL/物理删除，tenant FORCE RLS、WORM；PK按tenant/kind/message命名空间区分，不能仅使用裸UUID。新Outbox同事务入队，queue预算不足回滚；历史backlog由owner-local bounded reconciliation逐页恢复，永久delivered/dead凭据阻止复活。

Native procedures `claim_admission_delivery`、`settle_admission_delivery`、`reconcile_admission_delivery`只写本schema的队列/凭据，owner role仅有SELECT与特定EXECUTE，无raw INSERT/UPDATE/DELETE/TRUNCATE。Claim/reconcile每次1–8条，SKIP LOCKED、DB-clock lease和单调delivery attempt；delivery attempt与Schedule admission attempt独立。Lease30–300秒，最多12次transport尝试，指数退避上限300秒；失效fence不能settle，settlement末尾再次检查lease。过期/耗尽消息留下dead receipt，未投递终结必须纳入运维告警与恢复，不等同业务Run完成。

`platform-messaging-runtime::admission_delivery`是供各owner进程复用的适配器库：构造时固定owner和该owner pool/role，每笔事务仅调用其allowlisted native capability，不是持有两边写权限的中央Platform服务。`AdmissionJetStreamPublisher`只接收已建立的Context，serial batch≤8、lease120秒、PubAck timeout10秒；按owner/kind/tenant/message设置稳定Nats-Msg-Id，发布精确原wire（≤16KiB），固定expected stream/domain并检查正sequence后写owner receipt。Broker接收后进程退出/receipt失败会用同ID/字节重放；broker dedup window不能取代下游永久Inbox。Cancellation只停止新publish，未开始的claims等待lease恢复，不drain共享client。

D13验证：Rust 1.99.0 + PostgreSQL 18.6 + 经官方SHA-256校验的NATS Server 2.12.14，最终transport-port回归67/67步骤通过；其中两个实际Rust/PostgreSQL集成测试通过，覆盖request/result/resolution broker投递、稳定ID重放去重、错误stream重试、取消前不claim、旧worker拒绝、租户隔离、两侧原生保留期/耗尽清理、回执WORM与reconcile容量拒绝。证据：`target/phase9f4d-run-owner-consumer/ee749003-f308-4a2c-bba5-eb18ccf09e85/audit.jsonl`。两个包all-targets check、strict Clippy --no-deps通过，单元测试23/23通过；owned timeout子进程树回收探针通过。Schema-only ACK_FIXTURE不计作真实broker或身份认证证据。首次900秒编译超时和两次LNK1104失败均保留日志；独立重跑通过，未确定链接器故障根因，未清空缓存或降低安全策略。CodeRabbit Permission denied，未获得独立review通过；没有全workspace/release/doc/bench验收声明。

阶段仍开放：enqueue达到容量上限时原Outbox事务回滚、receipt插入故障回滚、并发争用、完整request/result/resolution consumer链、service身份/TLS/ACL/DB grants部署、source/subject/stream验证、commit-before-double-ack、poison隔离与受控恢复、delivery/Run取消过期release、全局公平调度和规模性能。Queue/receipt与PubAck均非executor许可证；Host/cluster容量、Runtime/sandbox/native Hook/独立验证及Agent/任务卡CLI闭环仍需后续门。Shared-DB source view只读本owner事实，不代替物理数据库拆分的API/receipt/projection契约。BI交付指标仍需受授权owner API/版本化事件接入，不能直接跨owner改表。

接口依据：[async-nats PublishMessage](https://docs.rs/async-nats/0.50.0/async_nats/jetstream/message/struct.PublishMessage.html)；测试工具来源：[NATS官方发布](https://github.com/nats-io/nats-server/releases/tag/v2.12.14)。报告：`docs/reports/PHASE-9F4C-D13-ADMISSION-DELIVERY-REPORT.md`。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.26 | 2026-10-10 | Ulysses — Mavis接手审核 | D13交付/transport port验证、Rust-native替换准备及剩余缺口对账。 | 新owner消息交付实现。 |

### Rust-native 消息服务器替换边界

用户自有Rust服务器为最终替代方向，NATS仅为过渡transport adapter。`AdmissionTransport`接收owner、tenant、recipient、kind、message/request identity和原始wire；`AdmissionPublisher<T>`以静态派发调用该port，统一处理有界batch、超时、租约、取消、重试和owner receipt，核心不调用NATS API且不为每条消息装箱future。`JetStreamAdmissionTransport`独占subject、Nats-Msg-Id、expected-stream/domain、PubAck映射；兼容别名`AdmissionJetStreamPublisher`不作为产品领域模型。

v1 transport proof为固定durable log identity和正的持久化cursor，既不是socket写入成功，也不是receiver Inbox提交。现有SQL `broker_stream`/`broker_sequence`列在v1 adapter中承载该通用proof；原生服务器采用不同回执协议时需版本化迁移/映射，不能被迫实现JetStream。切换时固定TransportProfile provider/version/digest和endpoint identity，不混用不同provider的cursor或继续使用NATS ACK。原生server的认证授权、重放/去重、接收事务后确认、poison/recovery、分页/背压、性能预算与故障验收须实现后才能放行；当前没有原生server adapter或生产配置，接入准备不等于Rust-native服务器已实现。后续receiver必须使用同样的transport port隔离原则，保持owner Inbox/Outbox事实和BI契约稳定。

Native替换剩余实施：`platform-messaging-runtime` 已提供默认启用的 `jetstream-adapter` feature 和 crate 级无默认 feature 构建缝隙；完整应用依赖闭包仍需按 provider 核验。现有 quarantine/capacity consumer 仍需抽出接收/确认/replay port，当前也不是已移除 NATS 的产品构建。

### 自有 Rust 服务端复用（v6.27）

原生 provider 按模块评估本机 Rust 服务端；RustGameServer 的 Apache-2.0 mTLS/client helper 是当前唯一直接适配候选，仍须移除明文 opt-out 并补齐 Star owner fencing/receipt deadline。AssetsLake AGPL-3.0 仅作事件字段参考，源码迁入前必须完成许可证兼容和义务审查；ROPE_CS proprietary/internal-use、Ada 附加书面同意条款、CATs manifest/LICENSE 冲突均阻止当前代码复用。准确源版本、工作区状态和实现差距见 [DD-RUST-SERVER-REUSE-001](design/DD-RUST-SERVER-REUSE-001.md)。稳定 typed identity、owner-local 事务、完整回执 deadline、有界队列/缓存与提交后确认仍是所有 provider 的要求；dry-run、Noop、stub、内存入队或测试 fixture 不得计作持久化成功。尚未迁移源码或实现 native provider，D14 poison/recovery、生产授权与执行门仍开放。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.27 | 2026-10-11 | Ulysses — Mavis接手审核 | 自有 Rust 服务模块复用、来源证据与验收边界 | 用户授权参考复用本机 Rust 服务器 |


### D14 admission receiver（v6.28）

接收端新增 broker-neutral AdmissionReceiveTransport/Delivery、显式授权 verifier 和 owner-local commit handler；Run request/resolution 与 Schedule result 接到已有幂等持久化方法。单 receiver 通过可变借用串行处理一条消息，整个 pull/commit/ACK 10 秒 deadline，取消或控制通道关闭停止处理；typed wire ≤16KiB，路由/身份/日志 cursor 有界校验，提交前与 ACK 前复验授权，未提交/未知提交结果、撤权或无有效 receipt 均不确认。JetStream 仅 adapter 持有精确 subject/filter、Nats-Msg-Id、stream/domain/consumer 与 double-ACK；每次 pull 刷新配置，durable explicit ACK、pending/waiting/batch=1、bytes≤20KiB、ack_wait 20–120秒、max_deliver≤12，拒绝额外 filter/headers-only。启用现有 async-nats server_2_10 feature 以显式检查多过滤器，不新增第三方版本。

本切片未接生产身份提供器/主进程装配；malformed/poison 暂保持不 ACK，durable quarantine、真正 ACK 丢失后的 receiver 恢复、native provider 和 Cargo provider 隔离仍开放。新增真实 DB/broker 测试覆盖新 request → accepted result → confirm demand 与事务故障不 ACK；最终验证状态由 docs/reports/PHASE-9F4C-D14-ADMISSION-RECEIVER-REPORT.md 记录。测试授权 fixture 不证明生产身份，仍不允许 executor 启动。新增 DB 表 W/T/M=0/0/0，沿用现有 owner-local 事实与 Outbox/Inbox。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.28 | 2026-10-11 | Ulysses — Mavis接手审核 | D14 接收/事务后确认实现和剩余缺口 | 推进全 phase 目标与自有 Rust server port |


### 本机 Rust 服务端复用审查增量（v6.29）

已核验本机多个 Rust 项目。RustGameServer 为 Apache-2.0 且工作区干净，适合按小模块评估 mTLS 通道；其 Outbox settle 缺 Star 所需 owner lease fence，publisher 对完整 ACK 的 deadline 不完整，不能原样接入。AssetsLake 为 AGPL-3.0，其 outbox relay 未连接 Kafka，dry-run 会标记完成；目前只参考 envelope 字段。ROPE_CS 明示 proprietary/internal-use，不复制或部署。Ada 的附加许可要求事先书面同意，CATs 根 LICENSE 与 workspace manifest 不一致且 Kafka 实现是 stub；两者当前排除。GitGit 与 Physis 不是适用的 durable message server。逐项来源与源文件哈希见 [DD-RUST-SERVER-REUSE-001](design/DD-RUST-SERVER-REUSE-001.md)。本次未修改来源项目、未迁移源码、未宣称 native server 已实现；NATS 仍只是可替换 adapter，Multipass/K3s 与测试最多两个实例的边界不变。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.29 | 2026-10-12 | Ulysses — Mavis接手审核 | 更新本机 Rust 服务端候选、许可限制与模块复用决策 | 用户授权参考和复用本机 Rust 服务端 |

### Provider Cargo 隔离增量（v6.30）

`platform-messaging-runtime` 将 JetStream publisher、receiver 与 JetStream 专用 quarantine 组件放入 `jetstream-adapter` Cargo feature；该 feature 暂为默认值以保持既有装配兼容。Rust 1.99.0 下，该 crate 的 default 与 `--no-default-features` 两种 `cargo check` 均通过；无默认 feature 的依赖树不含 `async-nats`，格式检查也通过。default 检查仍报告未修改 `domain-kms` 中 3 条弃用警告。这只证明此 crate 的 provider 依赖边界可编译，不证明完整应用不含 NATS，也不证明 native provider、通用 poison quarantine 或生产部署已完成。下一步仍需把 capacity-result 接收/quarantine/replay 从 JetStream Message API 抽出为共享端口，并由 Star 自有 Rust 服务实现持久化日志、认证、ACK/replay 和恢复验收。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.30 | 2026-10-12 | Ulysses — Mavis接手审核 | 为 platform-messaging-runtime 增加可选 JetStream provider feature 与无默认 feature 构建路径 | 用户要求为 Star 自有 Rust 消息服务器替代 NATS 做准备 |

### D16：持久化 admission poison quarantine 与可复用 Rust 模块边界（v6.31）

`PgAdmissionReceiveQuarantine` 实现 provider-neutral `AdmissionReceiveQuarantine`，按部署、provider identity、log generation、log ID 与正 cursor 建立不可变幂等身份；记录租户/发送方/接收方/消息种类、fault/parser/classifier 版本、原 wire 字节数与 SHA-256。新表 `platform_messaging.admission_receive_quarantine_receipt` 是 Transaction（W/T/M=0/1/0），部署与 tenant 双重 FORCE RLS、仅 ingress owner 可读写、WORM 禁止改删/截断。只保留精确 wire 摘要，不保存 payload body，也不声称可重放原始消息；无数据库提交、权限、大小或幂等冲突时 fail closed。

`durable-quarantine` Cargo feature 可独立于 `jetstream-adapter` 构建；本机依赖树没有 `async-nats`。Rust 1.98.1 `--ignore-rust-version` 下该 feature 的 16 个 package unit tests、all-targets check 及 Run-owner PostgreSQL test target 编译通过。PostgreSQL 18.6 disposable schema-only runner 已应用 migration chain，并通过 D16 FORCE RLS、ingress privileges、WORM/TRUNCATE 与 9-trigger assertions；D16 migrations 在本次 runner 中各应用一次，未单独验证重复应用幂等性。SQLx transaction cases 和目标库 credentials/grants 未验收。Rust 1.99.0、生产 source verifier/composition、terminal disposition/recovery 和 BI 事件发布仍开放。因此本阶段仅交付 receipt writer，不关闭 poison-consumer 或 native server 替换。

本机 `E:/AssetsLake` 与其它 Rust 服务端可以按模块直接参考、适配和复用，源仓只读。AGPL-3.0 不等于禁止商业使用；每个模块仍须核对权属、修改/链接/部署/网络提供方式、源码与 NOTICE 义务及传递依赖闭包。AssetsLake 当前 dry-run relay 未做真实 Kafka 投递，不能作为生产 transport；此判断不排除复用其独立 envelope 或其它经审查的模块。D16 没有复制其它项目源码，因为本阶段的 PostgreSQL receipt 需要精确实现 Star 已定义的 RLS、幂等与 WORM 契约。详情见 [DD-RUST-SERVER-REUSE-001](design/DD-RUST-SERVER-REUSE-001.md) 与 [D16 阶段报告](reports/PHASE-9F4C-D16-ADMISSION-QUARANTINE-REPORT.md)。

本段修订了早期评估中“AssetsLake 仅作字段参考”的适用范围：不适用的是当前未真实投递 Kafka 的 relay 作为生产实现；它不构成对 AssetsLake 其他模块的复用禁令。

| 版本 | 日期 | 修订人 | 内容 | 触发 |
|---|---|---|---|---|
| v6.31 | 2026-10-12 | Ulysses — Mavis接手审核 | 新增 D16 持久化 quarantine 契约、Cargo 隔离和本机 Rust 模块可复用/许可证边界；准确记录未运行的 DB 与 Rust 1.99.0 门禁 | 用户明确授权参考复用 E:/AssetsLake 与本机 Rust 服务端；D16 实施 |

### 本机 Rust 服务端候选扩展（v6.32）

除 AssetsLake 与 RustGameServer，本轮定向审查了 CATEST、OpenAIActixMCP、SandTree 与 CATLLM。CATEST 的真实 Kafka producer/consumer 可供事件 adapter 参考，但 producer 仅配置 acks=1，consumer 开启自动 offset commit 且 handler 失败只记日志，因此不能直接承接 Star 的 durable owner commit-before-ACK。SandTree 是本地 Windows IPC 候选；OpenAIActixMCP 是 MCP Streamable HTTP 示例；CATLLM 相关 Rust 文件尚未跟踪，不能作为可复现实现基线。当前未发现可直接替换 NATS 的 Star-compatible durable Rust message server；允许按模块复用仍以实际 source hash、工作区、权属/许可证和完整依赖闭包审查为前提。准确证据与选择见 [DD-RUST-SERVER-REUSE-001](design/DD-RUST-SERVER-REUSE-001.md)。源仓库未修改，本轮没有运行源项目测试或声明 native provider 已实现。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.32 | 2026-10-12 | Ulysses — Mavis接手审核 | 扩展本机 Rust 服务候选审查；区分事件、MCP、IPC 与 durable transport 能力 | 用户授权参考复用 E:/AssetsLake 与其它 Rust 服务端 |

### D16 PostgreSQL schema 验证补充（v6.33）

PostgreSQL 18.6 disposable `schema-only` runner 已应用完整 migration chain，并通过 D16 quarantine schema assertions：deployment/tenant FORCE RLS、ingress role 权限、WORM/截断保护与 9 个 quarantine integrity triggers。D16 两份 quarantine migrations 在本次 runner 中各应用一次；未单独验证其重复应用幂等性。SQLx 事务行为测试未运行；Rust 1.99.0、production database credentials/grants、source verifier/receiver composition、terminal recovery、BI/Benchmark 与 native provider 仍未验收。临时数据库已停止清理；audit 保存在 `target/phase9f4d-run-owner-consumer/3c264b37-fd6f-479d-99f0-f6a97387ee12/audit.jsonl`。不得将 disposable schema 结果表述为生产部署或完整 DB/runtime 验收。详细证据见 [D16 阶段报告](reports/PHASE-9F4C-D16-ADMISSION-QUARANTINE-REPORT.md)。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.33 | 2026-10-12 | Ulysses — Mavis接手审核 | 补记 D16 migration 与 PostgreSQL 18.6 disposable schema gate 通过；明确本次未重跑 D16 migrations、SQLx、Rust 1.99.0 和生产接线仍开放 | 修复 9F4D D16 quarantine trigger assertion 后重跑隔离 runner |

### D16 验证与 runner 依赖修正（v6.34）

首次执行 D16 SQLx admission 场景时，隔离数据库缺少定义 `automation.claim_admission_delivery_v2(...)` 的 D15 transport-profile migration，PostgreSQL 返回 SQLSTATE `42883`。runner 已纳入该 migration，并在 schema gate 后重跑两份 quarantine migration 及两次应用 D15 migration。修正后 PostgreSQL 18.6 disposable runner 68/68 steps 通过；SQLx `admission_receipt_replay_conflict_rollback_and_scope` 1/1 通过，D16 两份 migration 重跑与 D15 migration 双次应用均通过。首次失败审计为 `target/phase9f4d-run-owner-consumer/2856e5d7-6b77-4cbc-94f9-8591f04036c7/audit.jsonl`，最终审计为 `target/phase9f4d-run-owner-consumer/0f8b23cf-1901-4a76-804b-50123914320c/audit.jsonl`。

Cargo SQLx 运行使用本机 Rust 1.98.1 诊断 shim 注入 `--ignore-rust-version`，不替代 workspace 要求的 Rust 1.99.0 正式验收。临时 PostgreSQL 已停止且数据目录已移除；Multipass inventory 未创建或修改。生产身份/grants、source verifier/receiver composition、terminal recovery、BI/Benchmark、native Rust provider 与完整执行闭环仍未验收。可参考或复用 `E:/AssetsLake` 和其它本机 Rust 服务的适用独立模块；每次迁入仍核对源状态、精确 hash、权属/许可证、依赖闭包和 Star 语义边界，不能把当前 dry-run relay 当成生产投递实现。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.34 | 2026-10-12 | Ulysses — Mavis接手审核 | 记录 D16 SQLx runner 缺失 D15 prerequisite 的发现与修复、68/68 runner 和 1/1 SQLx 结果；保留 Rust 1.99.0 及生产集成缺口 | 首次 SQLx 执行发现 prerequisite migration 未加载，修复后重跑通过 |

### D16 receiver 验收与本机 Rust 模块复用补充（v6.35）

rebase 后使用含 D15 prerequisite、D16 quarantine migration 重放和 `--ignore-rust-version` 诊断开关的 runner 重跑 PostgreSQL 18.6 disposable gate：68/68 步骤通过，`schedule_admission_pg` SQLx integration 1/1（21.37s）。该用例使用真实 `AdmissionReceiver` 与 PostgreSQL quarantine writer，test-only transport/authorization/terminal doubles 验证 malformed poison 不进入 owner handler、source identity 在 receipt 前后复验、receipt commit 先于 terminal disposition、首次 terminal 失败后同源精确重放成功且 ACK 数为 0。审计文件：`target/phase9f4d-run-owner-consumer/047afcbd-8a6e-400b-9451-f80f9a16b651/audit.jsonl`；临时数据库已停止，没有创建或修改 Multipass inventory。

本机 Rust 服务模块继续纳入选择性参考/复用范围。补充审查 SandTree 有界 EventRouter、Multipass adapter 和 IDE1.0 CLI protocol：EventRouter 只适合已提交事实后的易失通知；Multipass adapter 的同步 `Command::output()` 忽略 timeout，须先补真实 deadline/取消/子进程回收；IDE1.0 的无界 Tokio subscriber 不满足桌面内存与背压要求。来源仓只读；每个模块迁入前固定精确 hash、源工作区、权属/许可证、NOTICE 与完整传递依赖，并保留 Star 的 owner/Run 授权、持久化确认、资源预算和两实例测试上限。AGPL-3.0 不构成商业用途禁令，按实际修改、链接、部署或网络提供方式履行适用义务。详见 [DD-RUST-SERVER-REUSE-001](design/DD-RUST-SERVER-REUSE-001.md)。

Rust 1.98.1 `--ignore-rust-version` 是诊断运行，不替代 Rust 1.99.0 正式门禁；本结果不证明 production source verifier/composition、目标库 credentials/grants、broker/native-server e2e、完整崩溃恢复、BI/Benchmark 或执行闭环通过。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.35 | 2026-10-12 | Ulysses — Mavis接手审核 | 记录真实 AdmissionReceiver→PostgreSQL quarantine SQLx 路径与 68/68 runner 复验；补充 SandTree/IDE1.0 模块级参考及超时、背压、授权与许可边界 | rebase 冲突收敛后重跑 D16；用户明确本机 Rust 服务可参考和选择性复用 |

### D17 Transport Profile Master 与模块复用边界（v6.36）

Platform Messaging owner 新增 deployment+tenant scope 的 Transport Profile revision Master、append-only Audit/Transactional Outbox 与 typed resolver seam。首片以 CAS revision、canonical digest、exact idempotency、service/route ACL、secret reference 隔离及 trigger 同事务事实为核心；Profile 后继只影响新 claim，旧 delivery 沿用固定的 provider/version/digest/endpoint binding。AssetsLake 的版本化 envelope metadata（schema version、trace、causation、idempotency）已映射到 Star Outbox；源项目保持只读，未复制其 dry-run relay，也不将其视作生产 durable transport。

PostgreSQL 18.6 disposable runner 71/71、Transport Profile SQLx 用例 1/1、诊断 package unit tests（default 27/27；`--no-default-features --features durable-quarantine` 21/21），以及 Rust 1.98.1 下 default/no-default `durable-quarantine` all-target checks 已通过。Rust 1.99.0 正式门禁、生产 service identity/credentials、目标库 runtime grants、实际 native transport、Outbox consumer/BI/Benchmark、RSS/并发压力、完整应用 NATS 去除和 Schedule/Run 执行仍未验收，执行保持 fail closed。自有 Rust 服务按模块可直接参考/复用，但每个文件仍需核对确切 hash、源工作区、权属/许可证/NOTICE、完整依赖闭包与 Star owner/Run 语义；见 [DD-RUST-SERVER-REUSE-001](design/DD-RUST-SERVER-REUSE-001.md) 和 [D17 report](reports/PHASE-9F4C-D17-TRANSPORT-PROFILE-REPORT.md)。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.36 | 2026-10-12 | Ulysses — Mavis接手审核 | 增加 D17 Transport Profile 首片与 AssetsLake metadata 适配证据；明确生产身份、transport、BI、性能和 Rust 1.99.0 未验收项 | D17 首片实现并完成隔离 PostgreSQL/SQLx 验证 |

### D18：Star 原生 durable transport 日志底座（v6.37）

Platform Messaging owner 新增受限的 PostgreSQL durable-log storage contract：按 deployment、tenant、log 与 generation 隔离；append 按 authenticated producer identity 获取事务 advisory lock，并永久保存 accepted receipt；同一 log/generation 且 SHA-256 相同才算 exact replay。原始 wire 上限 16 KiB；可信 Rust service 必须对原始 bytes 自算 SHA-256，数据库 routine 仅校验摘要长度。Pull 使用单条有界 lease、attempt cap 和 `SKIP LOCKED`；ACK 由 lease fence 保护；TTL 到期只删除终态 payload，永久 receipt 保留；同事务 Outbox 只携带元数据。所有表 FORCE RLS；runtime 只通过固定 search_path 的 SECURITY DEFINER capabilities 访问，无表级 DML 权限。

D18 isolated PostgreSQL 18.6 schema-only runner 77/77 通过，包含迁移重复应用、存储契约和两路 concurrent append。两路调用分别返回首次接受与 exact replay；断言确认只生成一条 Work、一份 accepted receipt、一个 Outbox event 和一次 cursor/byte accounting；临时 PostgreSQL 停止成功，Multipass inventory 未改。此阶段只验收 durable storage contract；没有 Rust gRPC server/client、生产 mTLS/service identity、Transport Profile→log provisioning、consumer/BI/Benchmark、target DB runtime grants、完整应用 NATS 迁移、崩溃恢复或规模性能验收，因此不宣称替代 NATS，Schedule/Run 执行仍保持 fail closed。`app.platform_*` session GUC 只是调用上下文，不构成身份认证；未来 Rust server 必须先验证 mTLS/credential 身份并绑定到已授权 service identity，目标库只允许该受信 server workload 使用对应数据库角色，Agent/Plugin/任务卡 CLI 不可直接访问 transport DB。后续自研 Rust transport 必须经版本化 provider/wire contract 可替换，不向业务 owner 泄漏 provider-specific cursor/lease；Run/Infrastructure owner 仍只通过各自事务和 Outbox/Inbox 管理业务事实。本机 `E:/AssetsLake` 和其他 Rust server 可按模块直接参考、适配或复用，逐文件核对 hash、权属、许可证/NOTICE、完整依赖闭包和 Star 语义；D18 未复制外部源码。审计：`target/phase9f4d-run-owner-consumer/245a8441-2924-4a7f-806b-1237215bec0c/audit.jsonl`。详见 [D18 阶段报告](reports/PHASE-9F4C-D18-NATIVE-TRANSPORT-LOG-REPORT.md)、[Rust 服务复用审查](design/DD-RUST-SERVER-REUSE-001.md) 与 [详细设计](design/DD-AUTOMATION-SCHEDULE-API-001.md)。

| v6.37 | 2026-10-12 | Ulysses — Mavis接手审核 | 增加 D18 durable PostgreSQL transport log、并行 exact-append 验收、Rust transport 可替换边界及 NATS 保留门槛；明确仍无原生服务 | D18 isolated PostgreSQL schema-only runner 通过 |

### D19：Rust native gRPC/mTLS provider 首片与本机模块复用（v6.39）

D19 在隔离 worktree `codex/native-transport-d19-20261012` 增加可选 `native-grpc-adapter`，以 Tonic 0.14.6 实现版本化 Proto unary Append/PullOne/AcknowledgeOne wire contract，并在 `AdmissionTransport` publisher 首片适配 TLS helper。PEM 读取通过 `Read::take` 在最多 1 MiB+1 字节内判定超限；client 强制 mTLS、HTTPS 与 server-domain 校验并要求 HTTPS URI 主机与 TLS 域名一致，连接 deadline ≤30s、请求 deadline ≤10s、原始 wire ≤16 KiB、gRPC envelope ≤32 KiB，每个 adapter 实例最多 8 个并行请求；provider receipt 校验 exact wire SHA-256、log generation 和正 sequence。Proto codegen crate 排除在 root workspace 之外，只有启用 native feature 才构建；Cargo.lock 仍记录完整 feature 依赖。

Rust 1.99.0 `cargo check -p platform-messaging-runtime --features native-grpc-adapter --all-targets -j 4`, 目标 crate all-targets Clippy、四个变更 Rust 文件的定向 rustfmt check 与 Cypher Graph Guardian 均通过；Clippy 未报告 D19 文件告警，仅报告未修改 crate 的既有警告。`cargo test -p platform-messaging-runtime --features native-grpc-adapter --lib native_grpc::tests -j 1` 通过 6/6。未过滤 package tests 在链接 `transport_profile_pg` integration 与 `platform_messaging_runtime` lib-test executable 时遇 Windows `LNK1104`；单独 integration target `--no-run` 随后成功，但完整 package tests 未通过/未完成。`cargo fmt --all -- --check` 仍被仓库中其他未改文件的既有格式差异阻断，本阶段不格式化无关代码。编译报告包含未修改 `domain-kms` 的 3 条弃用 API 警告。

本机服务端直接参考/模块复用已获用户明确授权；本轮只适配 RustGameServer 的 TLS helper，并在详细设计记录 AssetsLake、RustGameServer、OpenAIActixMCP、CATEST、SandTree、IDE1.0、DB_SERVER 与 actix-demo 的用途和不适配边界。源项目均保持只读；AssetsLake dry-run relay、无界事件通道、明文 TLS opt-out、硬编码连接配置均未作为 Star 生产实现复用。各模块进入产品前仍须逐文件锁定 source hash、审阅权属及许可证/NOTICE 和完整传递依赖闭包。

**D19 截至 v6.39 的阶段状态**：客户端首片落档时，尚无服务端处理器、证书身份登记或 Profile→log generation 授权。v6.40 已补入这些首片；仍未完成生产证书/绑定 provisioning API、endpoint identity→URI/TLS hostname 解析、target DB grants、完整 consumer commit-before-ACK、双 provider contract、production composition、BI/Benchmark、RSS/并发/恢复和 SBOM。Native provider 不可生产启用；NATS 保留，Run/Agent 执行 fail closed。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.38 | 2026-10-12 | Ulysses — Mavis接手审核 | 同步 D19 native gRPC/mTLS client 首片、Rust 1.99.0 定向编译与单测结果、本机 Rust 服务复用授权和未完成的生产迁移门槛；更新基本设计 §1.6 | 用户确认 AssetsLake 与其他本机 Rust server 可直接参考/模块复用，继续推进 Star native Rust 替换 NATS |
| v6.39 | 2026-10-12 | Ulysses — Mavis接手审核 | 记录 NativeGrpcClientConfig 类型化构造 API、定向 Clippy 通过、6/6 lib 测试、HTTPS URI/TLS 域名绑定与 Windows package-test 链接失败；保持 D19 未完成状态 | 收敛首片新增 Clippy 告警并复跑 Rust 1.99.0 目标门禁 |

#### D19 服务端身份授权与 durable-log 接线补充（v6.40）

D19 新增 Star 自有 Tonic gRPC 服务端，将 Append/PullOne/AcknowledgeOne 请求从 mTLS peer leaf certificate 的 SHA-256 指纹映射到 active service identity；再按 deployment/tenant 检查当前 Transport Profile digest、provider/version/endpoint identity、sender/recipient/kind 与精确 log generation。Rust handler 校验 UUID、消息种类、Profile digest、日志 ID、wire 摘要与 16 KiB payload，上下行 protobuf frame 限制 32 KiB；每个 server 共享并发上限为 8，数据库操作 deadline 为 10 秒。Runtime 数据库角色只能调用带身份/路由复验的 SECURITY DEFINER wrappers，不读写身份、Profile、log 或消息表，也不能直接调用底层 append/pull/ack capabilities。

新增证书注册/撤销与 Profile→log-generation 绑定 Master、append-only Audit，身份撤销和 Profile revision 使用事务锁与请求串行化，降低撤权/修订与正在授权的 RPC 竞态。绑定必须匹配 active Profile revision、方向性 service route 和 active log generation；pull/ack 仅允许 active/draining generation。配套 migration 及授权 SQL contract 在 disposable PostgreSQL 18.6 复验通过，D19 runner 80/80 steps，通过 migration 双次应用、身份授权、exact append replay、pull lease、ACK、未知/已撤销证书拒绝与审计事实断言。审计：`target/phase9f4d-run-owner-consumer/d19-server-auth-20261012-r3/audit.jsonl`。授权写入 fixture 使用与实际 wire 字节相符的 SHA-256。Rust 1.99.0 目标 crate all-targets check、Clippy 与 lib tests 35/35 通过；Clippy 仍显示未修改依赖 crate 的既有 warning。

这仍是部分实现：未验证真实 TLS 握手/客户端证书端到端、production certificate issuance/revocation control-plane API、Profile endpoint identity→URI/TLS domain resolver、target database deployment grants、Run owner commit-before-ACK consumer、BI/Benchmark parity、full NATS cutover、恢复/容量/RSS/吞吐或 SBOM。D19 完整 package tests 本轮未复跑；上一轮链接阶段出现 Windows `LNK1104`，不得记作通过。NATS 继续保留；native transport 与 Schedule/Run 执行保持 fail closed。外部 Rust server 可继续按模块复用，源文件 hash、权属/许可证、NOTICE、依赖闭包和 Star 授权语义逐项核查；本切片只适配已授权 RustGameServer TLS helper，没有复制 AssetsLake relay 源码。

| v6.40 | 2026-10-12 | Ulysses — Mavis接手审核 | 补录 D19 Star native gRPC/mTLS 服务端、Profile/证书身份授权与 exact-log binding、Rust/PostgreSQL 验证证据及仍开放的生产门禁；更正 SQL authorization fixture 使 wire 摘要匹配实际 bytes | 用户允许参考并按模块复用本机 Rust 服务后继续推进 D19 |

#### D19 endpoint resolver 与 live mTLS follow-up（v6.51）

新增部署级 TrustedEndpointResolver，将 Profile 的不可变 endpoint identity 解析到部署可信配置中的 HTTPS URI 与 TLS server name。解析器最多持有 64 个条目；URI ≤2048 bytes，TLS DNS name ≤253 bytes；仅接受无 wildcard、非 IP 的 ASCII DNS name，并要求 URI host 与 TLS name 完全一致。拒绝 userinfo、query、fragment、控制/空白字符、反斜杠和无效 path；日志 Debug 不输出 URI path 或 opaque secret reference。Profile 必须属于 resolver 固定的 deployment、处于 Active 且 revision/id 合法。此 resolver 接收不可变 revision 快照，不能自行观察后续撤权或禁用；调用方每次使用前必须重新读取并复验当前 revision。**截至 v6.51**，它尚未接入 production profile loader/native client；v6.53 follow-on 的 composition 状态见下文。

D19 新增 opt-in ignored 的真实 Tonic mTLS/PostgreSQL E2E：真实 NativeGrpcTransportServer 使用 runtime DB role；可信 client Append 成功；无 client certificate、错误 CA、错误 server name 均失败；在数据库撤销客户端证书后，同一已建立 channel 的下一 RPC 返回 PermissionDenied。该测试仅允许 loopback、非 5432 且 current_database() 精确为 star_d19_test 的 disposable 数据库。真实 isolated PostgreSQL 18.6 场景 1/1 通过，Rust 1.98.1 配合 --ignore-rust-version 的 target 编译和实跑证据不替代项目 Rust 1.99.0 正式门禁。rcgen、tempfile、tokio-stream 仅为 dev-dependencies；测试闭包为 MIT/Apache-2.0，不进入产品运行依赖。

D19 v6.51 时的开放状态见下方 follow-on 更新。生产启动配置仍未实例化 endpoint composition，也未将 native client 接入可启用的生产 route；Profile freshness 仍要求每次连接前刷新，redirect/no-follow 行为未通过 transport integration 验收。production 证书签发/撤销 API、目标环境 DB grants、完整 owner producer/consumer 与 BI/Benchmark、恢复/性能/RSS/公平性、SBOM 和 NATS cutover 均未关闭。native provider 与 Schedule/Run execution 继续 fail closed。

#### D19 current Profile 与 native client composition（v6.53）

新增 `TrustedProfileEndpointResolver`，将每次调用的 `PgTransportProfileResolver::resolve(session, profile_id, kind)` 与 deployment-trusted `TrustedEndpointResolver` 组合；Profile 从 PostgreSQL 按当前认证 session 重新读取，不缓存。请求不能提供 endpoint URI、TLS name 或 endpoint identity；解析失败统一映射为有界错误。native gRPC send/receive client config 现在必须接收 `ResolvedTransportEndpoint`，连接前校验 provider ID、Profile digest 与 endpoint identity，再从该受信对象读取 HTTPS URI 和 TLS server name。旧的任意 URI/hostname/identity 配置入口已移除。Run-owner 的 Result-route 负向测试改用可信 endpoint fixture，保持连接前拒绝该 route。

该实现完成了 Profile→deployment endpoint resolver 与 native client typed config 的代码级组合，不等于 production startup wiring：应用启动/route 尚未构造并调用 resolver，证书/secret provisioning 与目标库 grants 未验收。调用方必须在每次新建或重建 channel 前用当前受认证 session 重新 resolve；现有 channel 的自动刷新/撤销和 transport redirect/no-follow 行为仍须单独集成验证。Rust 1.98.1 加 `--ignore-rust-version` 的合并后诊断验证：联合 native-feature all-targets check 通过，`platform-messaging-runtime` library tests 53/53、`run-owner-runtime` 22/22 通过；结果不替代 Rust 1.99.0 正式门。Native traffic、NATS cutover 与 Schedule/Run execution 均保持关闭。

### D20：Native gRPC receiver 与来源证明首片（v6.52）

**Current D20 P2 status (2026-10-15):** commit `d15951f9d2c720127899ebdd03df868a205be968` adds a JetStream-side cross-provider diagnostic seam. It reports `Available` only when the feature is enabled and the caller supplies a matching-tenant route snapshot produced by the trusted resolver; missing/mismatched snapshots or a disabled feature return `Unavailable`, never a successful zero count. JetStream continues to exclude native-pinned events from publish claims. With the matching snapshot, stale native pins can be quarantined and surfaced through bounded diagnostics. This does not provide an operator API/UI or prove production wiring. D20 remains open for verified operator identity/permission and tenant resolution, operator API/UI, safe recovery and terminal disposition, production wiring/grants, BI/Benchmark, and performance. Infrastructure-owner W/T/M is classified as 20 authored tables = 4 W / 10 T / 6 M; this is not a rescan of the historical whole-repository 100-table index. Slice evidence: Rust 1.99 default lib check and feature-enabled test check passed; Infrastructure library tests 76/76; two disposable PostgreSQL 18.6 runner audits each passed 95/95 with the quarantine migration applied twice; the SQLx integration target passed 2/2 cases after each runner. Formatting, Guardian, and diff checks passed. Runner argv was not fully persisted in audit JSONL; documented command details are reconstructed from the recorded invocation and output directory. These are slice gates, not a comprehensive 20/20 migration gate or production deployment. CodeRabbit CLI was unavailable due to WSL permission denial; there is no CodeRabbit result.

**Historical D20 follow-on status (2026-10-14; prior two-table snapshot):** the PostgreSQL 18.6 disposable runner passed 93/93 steps, including the native route/receipt migration applied twice and a direct owner-store SQLx integration test (1/1). That test verifies the two-table route/wire pin and receipt store behavior with synthetic fixtures; it does not invoke a native server. Commit `2877821974ef0bec1dc3aec7f6fc831c113d34a5` subsequently added bounded quarantine diagnostics to the primary native claim/publisher batch outcome. The later `d15951f9d2c720127899ebdd03df868a205be968` slice adds bounded JetStream-side diagnostics when a matching-tenant, resolver-produced route snapshot is available; no/mismatched snapshot or disabled feature is `Unavailable`, and JetStream still does not claim or publish native-pinned events. Neither seam is an operator UI. Verified operator role provisioning/tenant binding, operator API/UI, recovery/terminal disposition, production grants/wiring, live TLS/identity, BI/Benchmark, performance and Schedule/Run execution remain open; execution and native cutover stay fail closed. The 93/93 result is historical and does not verify the quarantine migration or a comprehensive 20/20 chain. See [D20 receiver report](reports/PHASE-9F4C-D20-NATIVE-RECEIVER-REPORT.md), [publisher review](reports/PHASE-9F4C-D20-NATIVE-PUBLISHER-REVIEW.md), [PG report](reports/PHASE-9F4C-D20-NATIVE-PUBLISHER-PG-REPORT.md) and [D20 P2 cross-provider report](reports/PHASE-9F4C-D20-P2-CROSS-PROVIDER-REPORT.md).

`NativeGrpcAdmissionReceiveTransport` 实现现有 broker-neutral `AdmissionReceiveTransport`/`AdmissionReceivedDelivery` 契约，并通过版本化 `PullOne`/`AcknowledgeOne` 调用 Star 自有的 durable-log 服务。接收实例固定 Transport Profile、owner route 与 30–120 秒 lease；recipient service 由 mTLS 身份在服务端解析，不能从 wire 声明。每条 delivery 在进入 owner handler 前校验 sender/kind、log ID、generation、sequence、message ID、lease ID/attempt 和 exact wire SHA-256；payload ≤16 KiB，protobuf frame ≤32 KiB。公开的 `native_provider_identity()` 使用 domain-separated SHA-256 固定 provider ID/version、Profile digest 与 endpoint identity，供授权与 quarantine 实现共用 canonical 来源键；它不是认证凭据。每个 adapter 最多 8 个并行 RPC，另以 8 个 permit 限制尚未释放的 leased delivery handle；不建立无界预取队列。

Native ACK 仍由共享 `AdmissionReceiver` 在 owner transaction commit、commit 后 ACL 复验之后调用；永久 disposition 必须先写入独立 durable quarantine，再由相同 lease-fenced `AcknowledgeOne` 终结来源 delivery。此切片不把 transport receipt 作为 owner Inbox、BI 或 Run 事实。用户明确允许直接参考或模块级复用 `E:/AssetsLake` 与其他本机 Rust 服务；D20 没有复制新源码，因为 AssetsLake 当前 relay 在 dry-run/无 broker 时会误标 published，不能满足 durable transport 语义。此前逐模块审查并适配的 RustGameServer TLS helper 继续沿用；源仓保持只读，商业许可义务、NOTICE 与依赖闭包仍逐模块核验。

诊断验证使用本机 Rust 1.98.1 配合 `--ignore-rust-version`：native-feature all-targets check 通过，使用该工具链 `clippy-driver.exe` 的隔离 Clippy-driver check 退出码 0（只有未修改的 `star-context`、`domain-automation` 既有 warnings，目标 crate 无新增 warning），`native_grpc::tests` 12/12、目标 crate 完整 library tests 41/41 通过，三个 runtime 实现文件 rustfmt check 与 `git diff --check` 通过。`schedule_admission_pg.rs` 全文件 rustfmt check 有既有格式差异，本轮仅改动一个 trait 方法签名，没有批量格式化该测试文件。该环境没有 Rust 1.99.0，不能记作项目正式工具链门禁；没有运行真实 TLS/gRPC e2e、生产消费组合、quarantine replay、目标 DB grant、BI/Benchmark parity、恢复或性能/RSS 验收。Owner Outbox/Inbox consumer migration、通用 quarantine/replay 与 BI/Benchmark projections 仍是 D20 后续工作；NATS 保留，native provider 与 Schedule/Run execution 保持 fail closed。详见 [D20 阶段报告](reports/PHASE-9F4C-D20-NATIVE-RECEIVER-REPORT.md) 和 [Rust 服务端复用详细设计](design/DD-RUST-SERVER-REUSE-001.md)。

D20 来源证明增量：native receiver 对精确 wire bytes 计算 SHA-256，并通过 `VerifyOrigin` 请求 Star 服务核对当前 Profile/route、log generation/sequence/message ID、活动 lease 与 append 时记录的源证书指纹；历史 D18/D19 message row 的来源证书字段为 NULL 时拒绝授权。持久化 poison quarantine 前后都复验同一来源，authenticated ACK 在同一数据库事务内再次验证 exact delivery 与 lease 后才执行。此证明只建立 transport origin，不代替 owner Inbox commit、业务事件身份或 BI/Run 事实。

D20 Run-owner Schedule admission 接收组合采用 opt-in Cargo feature `run-owner-runtime/native-grpc-adapter`。它只接受 Request/Resolution route，Result route 必须在网络连接前拒绝，每次显式消费至多一条 delivery，并要求调用方提供 cancellation 与有界 deadline。另新增同 feature 下的 provider-neutral Result consumer：严格解析有界 Result envelope，核对原始 demand、固定 Run binding 与 transport 来源；Run owner 在自己的 Inbox 事务提交后重新验证来源，再 ACK。永久 poison 只有独立 durable quarantine 已提交才可 terminal-disposition。该 consumer 不直接投影 BI 事实，也不启动 Run executor。

Infrastructure owner 新增默认关闭的 `infrastructure/native-grpc-adapter` Request consumer。它只接受类型化 Infrastructure demand，解析可信的当前 Run binding/placement 与 exact Host/cluster generation，在 Infrastructure owner 自身事务提交 Inbox/处理事实后再次核验来源才 ACK。绑定不存在、generation/placement 不匹配、身份或存储不可用时 fail closed；permanent poison 必须先完成独立 durable quarantine。Schedule/Run owner 不跨边界写 Infrastructure 表，Infrastructure owner 也不代写 Run/Schedule 状态。两个 consumer 都不得暴露 Multipass daemon、任意宿主 shell、Kubernetes 凭证或 executor 启动权限。

这些仍是 opt-in、单条 receive 的 owner 接线切片，不代表所有 owner 的 Outbox/Inbox producer/consumer 已迁移、生产身份/Profile/grants 已部署、quarantine/replay 已完成，或 BI/Benchmark 已消费事实。NATS 保留；Schedule/Run execution 与 native provider cutover 继续 fail closed。

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-D20-RUN-RECEIVE-01 | Native Run-owner Schedule consumer MUST remain behind an explicit Cargo feature; MUST reject Result scope before opening a transport connection; MUST accept only Request/Resolution; each invocation MUST handle at most one delivery with caller-supplied cancellation and the shared bounded deadline; permanent poison disposition MUST require a durable quarantine provider; construction MUST NOT start a background loop, create an executor or authorize Run execution. |
| AC-D20-RUN-RESULT-RECEIVE-02 | Native Run-owner Result consumer MUST use strict bounded provider-neutral decoding, bind each result to the originating demand and current Run binding, commit its owner-local Inbox facts before ACK, revalidate transport origin before ACK, and require durable quarantine before permanent disposition. It MUST NOT write Infrastructure facts or launch execution. |
| AC-D20-INFRA-DEMAND-RECEIVE-03 | Native Infrastructure Request consumer MUST remain opt-in, validate typed demand against a trusted current binding and exact Host/cluster generation, commit Inbox/processing facts only in the Infrastructure owner transaction, and revalidate source before ACK. Missing/stale binding, identity, storage, or durable quarantine MUST fail closed; it MUST NOT write Run/Schedule state or expose host/cluster administration to agents. |
| AC-D20-RUN-RESULT-RECEIVE-04 | When a Result `event_id` already exists in the Run-owner Inbox with different immutable content, the consumer MUST classify the conflict as permanent poison and commit a durable quarantine receipt before terminal disposition. Missing/failed quarantine or source revalidation MUST leave the delivery unsettled; owner/storage consistency errors remain retryable and MUST NOT be downgraded to poison. |
| AC-D20-INFRA-RUN-RESULT-PUBLISH-05 | The D20 source slice includes the owner-neutral NativeAppendTransport / NativeGrpcAppendTransport exact-append client and an opt-in Infrastructure InfrastructureOwnerNativeResultPublisher with immutable provider route, exact-wire/SHA pin and durable native append receipt store. Route tenant, deployment, Profile ID/revision/digest and endpoint identity MUST derive from the resolver-produced ResolvedTransportEndpoint; the publisher MUST accept only a native transport bound to that endpoint and MUST NOT accept a separately supplied tenant. It MUST use Infrastructure-owned Outbox claims/delivery state, choose exactly one provider per event, append idempotently to the pinned log, and persist the receipt under the current lease fence before marking delivery complete. Ambiguous retries MUST reuse the same pinned identity and exact bytes. It MUST NOT reuse Run-owned claims/stores, write Run tables, infer readiness from a transport receipt, or silently retarget after Profile changes. The prior two-table snapshot passed a disposable PostgreSQL 18.6 runner (93/93) and owner-store SQLx test (1/1) using synthetic fixtures; this did not call the publisher or prove a remote append. Commit 2877821974ef0bec1dc3aec7f6fc831c113d34a5 added a third tenant Transaction table and bounded quarantine diagnostics to the primary native claim/publisher outcome; its Rust 1.99, Infrastructure 76/76, PostgreSQL 95/95, SQLx 1/1, formatting, Guardian and diff results are recorded in current D20 status above and are slice gates only. P2 is partially implemented but remains open: JetStream cross-provider observability, trusted operator API/UI and role/tenant binding, recovery and terminal disposition are absent. Production wiring, grants, live TLS/revocation, BI/Benchmark, recovery/replay, load/RSS/fairness and NATS rollback remain open; native production traffic and Schedule/Run execution MUST remain fail closed, and capacity_released remains disabled for both transports. |
| AC-D20-INFRA-ROUTE-PIN-OBS-06 | Batch outcome MUST distinguish no eligible event from events blocked by an immutable route-pin mismatch; zero claims MUST NOT be represented as a successful empty batch when mismatch-blocked events exist. Cross-provider diagnostics MUST inspect native-pinned events independently of which publisher is invoked, including events safely skipped by JetStream. A new Infrastructure operator API/UI MUST authenticate a trusted operator identity and derive permission from verified client/user role provisioning or a separately authenticated internal operator identity; a requested scope string alone MUST NOT grant access. Its tenant scope MUST come from verified user membership or registered client/service-identity tenant binding and MUST NOT trust caller-supplied tenant. Read, recover and dispose MUST use separately provisioned least-privilege capabilities. Current token issuance copies requested scope, and exact-token scope checking alone does not validate that provenance; current star-api-rest has no Infrastructure operator route/scope. The surface MUST expose bounded aggregate counters by tenant/provider/Profile revision or digest/opaque endpoint identity/result kind, plus tenant-scoped paginated event-status lookup. Event IDs MUST NOT be unbounded metric labels; payload, credentials, endpoint URI and secrets MUST NOT be exposed. Missing diagnostic state or query failure MUST fail closed and MUST NOT claim no blocked work. |
| AC-D20-INFRA-ROUTE-PIN-RECOVERY-07 | Route-mismatch evidence MUST be durable and append-only under Infrastructure-owner authorization, with idempotent operator commands, actor/audit identity, reason code, immutable event and route-pin identity, observation time and lease/attempt fence. Recovery MUST require a trusted operator identity and a separately provisioned least-privilege capability bound to that identity through verified permission provisioning, not merely a requested scope string; tenant scope MUST be resolved from verified user membership or registered client/service-identity tenant binding. Recovery MAY retry only after the originally pinned provider, Profile revision/digest and endpoint identity are restored and freshly authorized; it MUST reuse the original exact wire and message identity. The route pin MUST NOT be mutated or retargeted, and native/JetStream MUST NOT dual-publish or serve as fallback for one another. |
| AC-D20-INFRA-ROUTE-PIN-DISPOSITION-08 | If the original pinned route cannot be restored and revalidated, the event MUST remain visibly blocked until an explicitly authorized, idempotent, audited terminal disposition is committed as append-only evidence. Disposition MUST require a trusted operator identity and a separately provisioned least-privilege capability bound through verified permission provisioning, distinct from read/recover access; tenant scope MUST be resolved from verified user membership or registered client/service-identity tenant binding. Such a disposition MUST NOT mark the event delivered or change its route pin. Any replacement business outcome on a different route MUST be emitted by its owning domain as a new event identity with a new immutable route pin and explicit relation to the prior disposition. |

本轮新增的 Run Inbox event-ID 内容冲突回归在 Rust 1.98.1 --ignore-rust-version 下 Run-owner 23/23、Infrastructure 71/71 library tests 通过，联合 native-feature all-targets check 和目标 crate strict Clippy 通过；这是诊断结果，不替代 Rust 1.99.0 正式门。

合并到本地 `dev` 后，Rust 1.99.0 联合 all-targets check 通过；`infrastructure` library tests 71/71、`run-owner-runtime` library tests 22/22 通过，变更文件 rustfmt 与目标 crate 的 `clippy --no-deps -D warnings` 通过。依赖 crate 有既有 deprecation warnings。早期 origin-only runner 为 83/83；后续累计 restricted-role/RLS runner 为 89/89；`2026-10-12-platform-native-origin-verification.sql` 双次应用，`native-origin-verification-contract` 通过。Audit：`target/phase9f4c-d20-origin-wsl-20261014-final-83steps-v3/audit.jsonl`（SHA-256 `CE8FB01327E7BA181E22099399BD1C5FB20BB0D860204F3A8B7F6ED91BA69E80`）。Runner 仅监听 `127.0.0.1`，并通过 `-c unix_socket_directories=` 禁用 Unix-domain socket；SQL fixture 对精确 UTF-8 wire 样本使用固定 SHA-256，并在撤销事务中设置 scoped actor。本轮未启动 NATS，也未创建 Multipass 实例或修改 inventory。平台范围：本证据仅覆盖 WSL/Linux；未运行 Windows 原生 PostgreSQL `pg_ctl` 启动/运行，因此不证明 Windows runtime 对该 socket 参数的兼容性。 该证据只覆盖 schema/migration/SQL contract；不验证 SQLx integration target、生产数据库身份或部署 grants、live TLS/gRPC、全量 owner producer/consumer parity、durable recovery/replay、BI/Benchmark parity、性能/RSS/fairness、workspace-wide Rust 1.99.0 gates、NATS cutover 或 Schedule/Run execution。相关门禁仍开放，execution 继续 fail closed。 详见 [D20 阶段报告](reports/PHASE-9F4C-D20-NATIVE-RECEIVER-REPORT.md)。

| 版本 | 日期 | 修订人 | 改动 | 触发 |
|---|---|---|---|---|
| v6.60 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 对齐 Task Card 写命令 owner 与 Canvas 复合创建并发幂等要求；所有 Task Card owner 写事务须设置 5s statement / 1s lock timeout；并发重放须先取得共享事务锁，再读取组合回执；生产部署、目标 DB/RLS 和 execution gate 仍未关闭 | Run Task Card owner command 与 Canvas composition 实现切片自审发现并补齐幂等竞态 |
| v6.59 | 2026-10-15 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 同步 Phase 1 host-session 四项测试的实际覆盖和 typecheck/Vitest 状态；记录 D20 JetStream diagnostics 仅在 matching-tenant resolver-bound snapshot 下 Available、无 snapshot 为 Unavailable，以及两次 PG95/95 与 SQLx 每次2/2；明确 P2 和生产门禁未关闭 | 两个已合入 dev 的 Phase 1/D20 实现切片及其验证记录 |
| v6.58 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录 D20 第三张 tenant Transaction 表、Infrastructure-owner 20=4W/10T/6M 与 commit 2877821974ef0bec1dc3aec7f6fc831c113d34a5 的 Rust/PG 95/95/SQLx/格式/Guardian 切片证据；不宣称全量 20/20 或生产验收，P2 仍开放 | Native route-pin quarantine 合入 dev 并完成切片验证 |
| v6.57 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 为 D20 P2 增加 route-pin mismatch 的可观测状态、跨 provider 诊断、durable append-only 证据、原 route 恢复与 owner-governed 终态处置验收；实现仍开放且 fail closed | D20 P2 设计 lane 按当前 publisher source/review 证据补齐需求合同 |
| v6.56 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 更新 D20 route 的 tenant/deployment/Profile 绑定、P1 修复及 PG18.6 93/93 + owner-store SQLx 1/1 证据；明确合成 receipt 不证明 native append，并保留 P2 可观测性和生产门禁 | P1 review remediation 与 D20 disposable SQLx gate 合入本地 dev |
| v6.55 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 更新 AC-D20-INFRA-RUN-RESULT-PUBLISH-05，记录 exact-append client 与 opt-in Infrastructure publisher、immutable provider route/exact wire pin 和 receipt-store source slice 已存在；保留 production startup/Profile resolver、target DB migration/grants/RLS、TLS/recovery/BI/performance/NATS rollback 门禁，execution fail closed，且 `capacity_released` 两 transport 均 disabled | D20 native publisher source slice 增加后同步验收状态 |
| v6.54 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 要求 Run Inbox event-id 内容冲突先 durable quarantine；关闭无消费契约的 `capacity_released` 发布；定义未来 Infrastructure-owned native Result publisher 的 Profile/endpoint pin、同字节幂等重试与 receipt-before-delivered 边界，并标明仍未实现 | D20 native receiver review found terminal retry and unsupported result-event gaps |
| v6.53 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录 current PostgreSQL Profile resolver 与 trusted endpoint registry 的组合、原生 gRPC client 对 `ResolvedTransportEndpoint` 的强类型绑定及合并后诊断验证；明确 production startup wiring、1.99.0、证书/DB grants、redirect、BI/性能、NATS 与执行门槛仍开放 | 两条 D19 lane rebase 并快进合入本地 dev |
| v6.52 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 为 D20 SQLx origin test 增加 loopback/非默认端口/精确数据库名限制及写前完整 role/schema/function/FORCE RLS 预检；明确只完成编译、没有执行 SQL，并记录同名本机数据库残余边界 | 独立审查发现测试库误连及 fixture 部分准备风险；修订 rebase/快进合入本地 dev |
| v6.51 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 同步 D19 bounded endpoint resolver、真实 PostgreSQL-backed mTLS handshake/revocation E2E、测试库身份守门和未关闭的生产集成门槛；明确 Rust 1.98.1 诊断验证不等于 1.99.0 正式门 | D19 endpoint 与 TLS E2E worktree review 后 rebase 并合入本地 dev |
| v6.50 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补录 PostgreSQL 18.6 WSL ext4 D20 89/89 role/grants/RLS schema-only gate 与 SQLx target 编译状态；明确 harness 为 1 ignored、无真实 SQLx DB 执行，并保留生产身份/部署 grants、Rust 1.99.0、TLS、恢复、BI/性能及执行门 | D20 grants/RLS 与 SQLx 两条 worktree rebase 后快进合入本地 dev |
| v6.49 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 记录 D20 origin-verification migration 双次应用与 PostgreSQL 18.6 schema-only 83/83 contract 证据、audit SHA-256 及仅限 schema/SQL contract 的验证边界；保留 SQLx、生产身份/grants、TLS、全量 consumer、BI/Benchmark、性能和执行门禁 | WSL disposable PostgreSQL runner 修正 Unix socket 隔离并通过 D20 SQL contract |
| v6.48 | 2026-10-14 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补录 Infrastructure demand 与 Run-owner Result native consumer，明确 owner-local commit-before-ACK、来源复验、quarantine 和 fail-closed 边界；同步 dev 合并后的 Rust 1.99.0 联合验证与未关闭生产门 | D20 两条 consumer worktree rebase 并合入本地 dev |
| v6.47 | 2026-10-13 | Ulysses — Mavis接手审核 | 订正 JetStream `max_bytes` 仅为 client buffering target、128 KiB parser guard 在消息物化后执行；要求 server/stream 硬上限和 peak RSS 验收，并同步 quarantine 当前状态 | Run Owner 消费端 bounded-memory 文档复核 |
| v6.46 | 2026-10-13 | Ulysses — Mavis接手审核 | 记录 Run-owner native Schedule consumer 在 Rust 1.99.0 下的 all-targets check、17/17 library tests、Clippy 与定向格式验证；保持 PostgreSQL/TLS/全量 owner 与 BI 门禁开放 | 正式工具链验证完成并同步实施状态 |
| v6.45 | 2026-10-12 | Ulysses — Mavis接手审核 | 记录 opt-in native Run-owner Schedule admission consumer 的 route、单条处理、取消与 quarantine 边界；明确该组合不等于 production enablement 或完整 owner consumer migration | 新增 `NativeGrpcScheduleAdmissionConsumer` typed composition 与 feature gate |
| v6.44 | 2026-10-12 | Ulysses — Mavis接手审核 | 校正 D20 当前 native_grpc 定向测试为 12/12、完整 library tests 为 41/41；记录 Rust 1.98.1 Clippy-driver 隔离检查与现有格式差异；保持 PostgreSQL/正式 1.99.0 门禁未完成 | 新增 exact-wire 来源验证用例并完成隔离验证复核 |
| v6.43 | 2026-10-12 | Ulysses — Mavis接手审核 | 增加 append-time source certificate provenance、exact-wire `VerifyOrigin`、quarantine 前后复验与 ACK 同事务复验；接入 migration/SQL contract runner 并如实记录 PostgreSQL 缺失阻塞 | D20 实现 native 来源证明；Rust 诊断通过但本机没有 PostgreSQL server binaries |
| v6.42 | 2026-10-12 | Ulysses — Mavis接手审核 | 将 canonical provider identity helper 公开供授权/quarantine 复用；明确 AssetsLake 直接复用授权与当前 relay 不满足可靠投递语义的原因 | 用户再次确认本机 Rust 服务可直接复用；复核 provider identity 实现 |
| v6.41 | 2026-10-12 | Ulysses — Mavis接手审核 | 记录 D20 native receive adapter、来源身份/lease 背压约束与 1.98.1 诊断验证；保留 owner consumer、quarantine replay、BI、性能与 1.99.0 缺口 | D20 接通 Native gRPC Pull/Acknowledge 与共享 receiver port |


## 50.8AN AC-RUN-TASK-OWNER-001 — Project/Run-owned Task Cards

Task Card canonical owner is (tenant_id, project_id, engineering_run_id). Run-scoped list/create must work when the Run has no remote host Branch and no Worktree focus. A Run directory action opens Task Cards directly without rendering the full Run App tabs; selecting a Worktree opens its Run tabs and binds checkout focus. Create requests carry Project and Run identities that the server matches against the authorized route and current Project/Run grants; focus_worktree_id is optional and, when present, must be currently bound to the same Project and Run. Repository and remote Branch values are optional context only.

The additive owner migration preserves legacy unassigned rows without heuristic backfill. New lifecycle audit facts carry Run identity and may omit Worktree context; new Outbox events use schema v2 with optional repository/Branch context. The source migration and API are not evidence of deployment: target database application, app-role privileges, FORCE RLS behavior, Rust/HTTP tests and production readiness remain open. This slice provides bounded Run Task Card list/create only; Worktree lifecycle routes require explicit binding, Run-level lifecycle/edit APIs and CLI execution remain closed. Missing providers or database state must fail closed without mock/seed fallback.

## 50.8AO AC-RUN-TASK-LIFECYCLE-002 — Run Task Card lifecycle and review commands

Run-owned Task Cards MUST support lifecycle and review commands through Project/Engineering-Run-scoped routes that do not require a remote host Branch identity. The server MUST derive Project identity from the authorized Run, revalidate current Project/Run grants and writer/reviewer roles in the owner transaction, validate any optional `focus_worktree_id` against a current binding to that same Run, and return only a receipt whose Project/Run/Task identities match the command. Client context and route parameters are not authorization evidence.

Every mutation MUST carry an actor-scoped `Idempotency-Key`, `correlation_id`, and current `expected_version`; the owner transaction MUST apply lifecycle/review guards, CAS, durable idempotency receipt, and append-only audit atomically. Claiming or starting execution and submitting work for review MUST require the exact current active Run Worktree; a hostless pending task MAY be cancelled without a Worktree focus. Review acceptance/rejection MAY be performed at Run scope by a current reviewer who is not the claimant; rejection MUST include a bounded non-empty reason. A pending review MUST prevent direct completion. UI review controls MUST reflect both Project and Run reviewer roles while server authorization remains authoritative.

Existing Worktree-scoped lifecycle/review routes MUST remain compatible. Adding an optional focus field MUST NOT change the canonical serialized request fingerprint when an older client omits that field, so an already persisted idempotent request can replay. Route/body focus mismatch MUST fail before dispatch. Command/UI focus MUST NOT be written as task audit ownership unless the Task Card has a current explicit relation to that Worktree in the same Run. Audit MUST prefer the Task Card's active execution Worktree; a missing relation for an active execution Worktree MUST fail closed. Otherwise a matching focus may select an associated Worktree; absent a matching focus, exactly one current Task–Worktree relation in the Run MAY be used, while no relation or multiple relations MUST produce a null audit Worktree. An unrelated Run focus on an unassigned pending cancellation MUST produce a null audit Worktree. Run list projections MUST include the claimant and lease expiry needed to hide start/submit from non-claimants and expired claims. A domain 403 MUST NOT dispose the shared authenticated client; reject reason entry MUST be accessible inside the application and required before submit. These route, UI, and unit-test source changes do not establish deployed migration/grants/RLS, HTTP/PostgreSQL concurrency behavior, or production availability; those gates remain open. Task CLI, Schedule execution, and Agent execution remain disabled until their separate runtime admission and verification contracts pass.

## 50.8AP AC-ERUN-HOST-INDEPENDENT-001 — Project-owned Run without a remote host

An Engineering Run MUST be a Project-owned identity that can be created, granted, listed, and opened when no remote host, repository, or Branch is connected. Project membership and the current Run grant are the authorization boundary for Run directory operations and ordinary Run Apps; a Branch grant is required only for an explicitly invoked remote SCM capability. Creating or opening a Run MUST NOT synthesize a remote host/Branch identity, silently select a different Project, or depend on a Worktree. A Worktree is attached later through a current Project/Run binding; Branch is shown beneath that Worktree as its local checkout ref/state, while any remote SCM identity remains optional metadata.

The primary navigation MUST remain Project → Engineering Run → Worktree → Branch regardless of connector availability. Selecting a Run without a Worktree may show its authorized Run-level directory and permitted hostless Task Cards surface, but MUST NOT render checkout-dependent tabs or enable CLI execution. Selecting a Worktree revalidates its current Project/Run binding and establishes checkout focus before those tabs appear. Product-facing UI, help and current design copy MUST use neutral capability names and MUST NOT use third-party products as comparison or imitation language. A real enabled connector may factually display its provider name in connector settings/status; internal schema/provider identifiers and compatibility aliases MUST NOT be rendered as product labels.

Source/API/migration presence does not prove deployment. Target database migration, application-role grants, FORCE RLS, concurrent grant-revocation behavior, Worktree binding freshness, frontend navigation and production provider wiring remain separate acceptance gates and MUST be reported independently.

Current candidate validation (2026-10-15): `cgg_guard.py --changed --stamp` passed for six changed source files; `pnpm exec tsc --noEmit --incremental false --singleThreaded` passed. With Rust 1.98.1 and `--ignore-rust-version`, feature-enabled all-target checks passed and library tests passed (`infrastructure` 79/79; `star-api-rest` 137 passed, 1 ignored); scoped rustfmt passed. These are diagnostics, not the required Rust 1.99.0 gate. Focused Vitest could not start workers because the shared dependency tree is missing `@csstools/css-parser-algorithms/index.js` (zero tests ran). Target PostgreSQL/RLS validation was unavailable. The Orca-managed `dev` owner/activity query returned `runtime_access_denied (EPERM)`, so no target checkout write or merge is claimed.

## 50.8AQ AC-RUN-TASK-LIFECYCLE-OUTBOX-001 — Same-transaction lifecycle event source

Run Task Card lifecycle/review commands MUST append their lifecycle audit fact and a corresponding schema v3 row to the owner-local `multica.task_run_outbox` in the same PostgreSQL transaction. The database trigger on the append-only lifecycle audit is the authoritative event writer; a failed Outbox insert MUST roll back the task mutation and audit fact. Metadata and lifecycle are independent aggregates: the Outbox MUST identify `aggregate_type` and enforce uniqueness by `(tenant_id, work_item_id, aggregate_type, aggregate_version)` so independent version counters cannot collide. Existing metadata schema v1/v2 rows and hosted payload semantics MUST remain readable without rewrite.

Lifecycle v3 payloads MUST carry the canonical tenant/Project/Engineering Run owner, optional host context and audit Worktree context, lifecycle version and bounded current status/review/claim state, actor/correlation identity, and the audit event identity/type. They MUST NOT copy Task title/description, raw review rejection reasons, terminal output, credentials, or secrets. The Outbox remains append-only and tenant-RLS protected. Producers do not directly mutate BI, Benchmark, Inbox, or another owner's tables.

Consumers MUST NOT treat `(occurred_at, event_id)` or UUID order as commit order: a transaction can commit later with an earlier timestamp or an unrelated identifier. Cross-App delivery MUST use durable event-ID deduplication and per-aggregate version fencing, with replay/reconciliation that cannot advance a high-water mark past an invisible uncommitted row. This source migration does not prove target deployment, app-role grants/FORCE RLS, transaction rollback, concurrent replay, delivery, or projection parity. BI/Benchmark consumers, owner-local delivery/retry state, bounded-memory replay, and Schedule/Agent/CLI integrations remain separate acceptance gates; execution stays fail closed until their own contracts pass.

## 50.8AR AC-RUN-TASK-OUTBOX-DISPATCH-001 — 有界、可验证的 Task Outbox 投递与消费

Run Task Outbox dispatcher MUST 以 Project/Engineering Run 的当前授权上下文和 owner-local delivery lease 为入口；不得让 Worktree focus 或可选远端 Branch 改变事件 owner。事件信封保持 schema v1/v2 metadata 与 schema v3 lifecycle 的兼容身份，至少包含稳定 event_id、schema_version、event_type、tenant/Project/Run/Work Item owner、aggregate_type/version、actor/correlation、payload digest 与 source lineage。occurred_at 和 UUID 排序不得充当提交顺序或全局高水位。

首次向外发送之前，Task delivery owner MUST 持久化不可变 DeliveryRoutePin：固定 sender/receiver service identity、transport provider/version、Transport Profile revision/digest、endpoint identity、logical destination/log generation、schema version 和精确 wire SHA-256；不保存 credential、secret 或 payload 副本。所有 retry 必须复用相同 route pin 与相同 wire bytes。Profile 撤销、目标漂移、receiver identity 不匹配或 exact-wire digest 不一致时 fail closed，不得自动切换另一个 provider。route-pin migration source 与 Rust store 已存在；Rust store 要求已认证 transport context、Profile 对 `event` kind 的授权以及端点/profile revision/digest 一致，且从该 context 推导 sender/receiver。它仅 claim、固定 route 与 wire、retry 或对 contract-invalid event 使用 proof dead-letter，不执行网络发送。目标 DB、Profile/endpoint 每次发送前复验与并发租约仍是 dispatcher 的阻断门，accepted settlement 保持关闭。

Dispatcher 的 transport-neutral port 至少支持有界 claim、route resolution、exact append/replay、lease-fenced retry/settle、cancel/drain 和 receipt verification。传输 adapter 的 publish ACK、socket 写成功或 broker 持久化回执都不是业务 acceptance。接收 owner 必须在自己的事务中按 tenant + event_id + source scope + wire digest 做 append-if-absent，提交 Inbox/持久 receipt 后才返回；同 ID 同 digest 返回稳定的同一 receipt，不同 scope 或 digest 是 poison/conflict，必须隔离并保持 source delivery unsettled。Task delivery owner 仅在可信 Rust dispatcher 已认证 receiver service identity，并核对 receipt、source event、immutable route pin、lease generation 与 wire digest 完全匹配后，才能调用新增的受控 accepted-settlement 路径。不存在跨 owner 共享事务。

每个 Run App、订阅这些事件的 Schedule/Loop、Canvas 投影、BI/Benchmark consumer 各自拥有 Inbox 与投影事务，不共享一个全局已消费标记。Inbox 自然键为 tenant + consumer_id + event_id，并保存不可变 scope/schema/aggregate/version/digest 与处理结果；相同事件的精确 replay 返回既有结果，事件 ID 复用但内容变化时 quarantine。Inbox receipt 与本 owner projection/outcome 在同一事务提交。按 aggregate_type 分开的 version fence 保护迟到更新；state snapshot、需要完整事件的 BI 统计和副作用 consumer 必须分别声明 gap 处理策略。不能静默越过 missing aggregate version，也不能用 occurred_at/event_id 代替消费 checkpoint；consumer 恢复须从 durable log/source 做有界回放和 reconciliation，并公开 lag、gap、last durable receipt 与 projection freshness。Ingress acceptance 不代表所有 subscriber 已消费。

Resource budget 必须有限且可测：沿用每 Run 最多 1024 个待处理 Work、单次 claim 1–8、30–300 秒 lease、最多 12 次 retry 和从 enqueue `created_at` 起算的七天 Work expiry；终态 receipt 永久保留，Work 删除前必须先写 receipt。dispatcher 按 Run 公平轮转并限制全局 worker/in-flight bytes，不建立无界 payload channel。每个 transport wire 最大 16 KiB，序列化、解析与 TLS scratch 的额外峰值也计入 worker/Profile 预算；旧 v1/v2 payload 的兼容上限必须逐版本确认，超限不得截断或降级投递。取消时停止新 claim，drain 持久化 receipt 或让 lease 安全过期。桌面 UI 只分页/虚拟化消费投影，不驻留完整 Outbox。

| Acceptance ID | Acceptance criterion |
|---|---|
| AC-RUN-OUTBOX-01 | 每条首次外发前均有唯一不可变 route pin；retry 使用同一 Profile/endpoint/recipient 与 exact wire；Task event 必须由 Profile 独立授权 `event` kind，sender/receiver 从已认证 context 派生；route drift 时 fail closed。当前 Rust source store 只准备并 pin wire，不执行外发。 |
| AC-RUN-OUTBOX-02 | Task delivery owner accepted settlement 只接受可信 dispatcher 验证的接收 owner durable Inbox commit receipt，并绑定 event/scope/digest/route/lease；transport ACK 不够。 |
| AC-RUN-OUTBOX-03 | 接收 owner 在本地事务中幂等写 Inbox/receipt 后应答；精确重复回同一 receipt，身份或内容冲突进入 poison 流程且不 ACK。9F4E 仅有 BI owner 的 store/schema slice，未接认证入口或响应回执。 |
| AC-RUN-OUTBOX-04 | 每个订阅 consumer（包括订阅事件的 Schedule/Loop）在自己的事务中提交 Inbox receipt 与 projection/outcome，并按 consumer_id 去重、按 aggregate_type/version 防止倒退。9F4E 只持久化 BI Inbox 与 immutable event fact，不含报表 projection，也不代表其他 consumer 已提交。 |
| AC-RUN-OUTBOX-05 | replay/reconciliation 不以 event time/UUID 作为提交游标；缺失版本、消费 gap 和 projection lag 对 Run BI/Benchmark 明确可见。 |
| AC-RUN-OUTBOX-06 | 1–8 有界 claim、1024/Run backlog、16 KiB wire、有限 worker 与 bytes、Run 公平轮转、取消/drain 均可验证。Task delivery Work 的 7 天 expiry 从 enqueue `created_at` 起算且不在终态时重置；终态先写永久 receipt 再删除 Work，未终态到期写 `retention_elapsed` receipt 再删除。 |
| AC-RUN-OUTBOX-07 | Rust claim/route/wire store、route pin migration、Task dispatcher、认证 receiver API、各 consumer owner store、目标 DB/RLS/grants、并发/崩溃恢复及 BI parity 分别通过后才能启用；Rust store 未编译验证且不含网络发送/accepted/公平调度；除 BI Inbox/fact source slice 外的 consumer stores/projections 仍缺；Schedule/Agent/Task CLI execution 继续 fail closed。 |
| AC-RUN-OUTBOX-08 | 首个 BI consumer 在单一 BI owner transaction 写 durable Inbox 与 immutable Task event fact；exact replay 返回原 receipt，scope/route/wire/content 不一致追加不含 payload 的 conflict incident 且不回 receipt。16 KiB wire、8 KiB payload、FORCE RLS、WORM、runtime 无直接表/CREATE 权限、migration 双次 apply 必须通过 disposable PostgreSQL。9F4F 后事实 payload 列仅存数据库生成的 versioned allowlist projection，不含 raw/free-form 内容。Run-scoped query API 已有受控只读源码，但 UI、production role deployment、认证 receiver 与其他 consumer/fan-out 仍未完成。 |
| AC-RUN-OUTBOX-09 | BI event fact 必须由 owner DB function 生成版本化 allowlist projection；不得持久化原始事件 payload 或任意自由文本。projection 保留批准的 scope/version/time/状态维度，未知 lifecycle/review 值 fail closed。历史 raw fact 转换须原子保留 Inbox/receipt/event identity，任一不兼容 schema/state 整笔迁移回滚。Disposable PostgreSQL 验证 migration 重放、旧 raw sentinel 转换、新入口任意字段丢弃、exact replay、RLS/WORM/固定函数权限。9F4F 的 PostgreSQL 与 Rust 1.99.0 focused package gates 已通过；workspace-wide Rust gates、target DB、备份/WAL retention、认证 receiver 与并发/crash recovery 仍开放。 |
| AC-RUN-OUTBOX-10 | Run BI Task-event API MUST require current Project/Run read authorization before querying a separate least-privilege BI query port; its authorization transaction remains open through the page query, with a six-second wall-clock timeout on the query provider. Missing query provider MUST fail closed. The query MUST use the fixed owner function and tenant/project/run scope, expose no payload/actor/correlation/route/wire fields, default to 50 rows and cap at 100 with stable keyset cursor `(occurred_at DESC, event_id ASC)`. `coverage.completeness` and `coverage.freshness` MUST remain `unknown` until an authoritative checkpoint exists. Isolated PostgreSQL 18 MUST cover double-apply, function-only grants, scope, cursor order, partial cursor and limit rejection. This source slice does not enable production BI, aggregates, UI, Benchmark or execution; Rust 1.99.0 and target role membership remain open. |

## 50.8AS AC-RUN-BI-TASK-RECEIVE-001 — 有界 BI Task event 接收核心

BI owner 的 Task event receiver core MUST 每次只处理一条、最多 16 KiB 的 exact-wire delivery；transport adapter 必须在分配/缓冲 payload 前执行该上限，且不得以无界预取队列转移内存压力。一个 receiver 同时最多有一个 in-flight delivery。调用方提供取消令牌和绝对 deadline；取消或 deadline 可发生在 pull、commit、quarantine 或 ACK 任一阶段，因此 adapter 必须保证未返回或未确认的消息保持可重投，重复 ACK/terminal disposition 幂等，BI Inbox exact replay 返回原回执。

接收顺序固定为：按已绑定 tenant 与不可变 route pin 拉取；验证 provider/source origin、目的端 generation、当前 route 授权及 exact bytes；验证 bounded envelope、tenant 与 event/message identity；在 BI owner 事务提交 Inbox 与固定 allowlist fact；提交后重新验证来源/当前授权；最后 ACK。ACK/网络响应不得替代 owner transaction commit。提交结果不确定或取消时不推断失败/成功，由 source redelivery 与 exact replay 收敛。

Malformed envelope、tenant/event identity mismatch 与 Inbox content conflict 只能进入 metadata-only quarantine，记录 route、provider/log generation/log/sequence、wire SHA-256、长度和受限 fault，不复制 wire/payload。Quarantine 以 route + origin cursor 为幂等键；同键 digest/fault 不同必须 fail closed。只有 quarantine 返回非空 durable receipt、来源/当前授权再次验证成功后，才允许 provider terminal disposition；quarantine、身份验证或 terminal 能力缺失时保持未确认。

Phase 9F4G 新增 provider-neutral Rust 接收核心、`TaskEventQuarantineStore` 与固定 BI owner function。数据库只存 route/source cursor、message ID、SHA-256、长度和枚举 fault；不存 wire/payload。完整 route 与 source cursor 构成唯一键；相同键只有 message ID、digest、length、fault 全部一致才精确重放。隔离 PostgreSQL 18 runner 双次应用 migration，并通过 missing/mismatched tenant GUC、输入上限、runtime 无直接表权限、NOINHERIT/owner SET ROLE denial、FORCE RLS、SECURITY DEFINER 固定 search_path、PUBLIC execute 撤销、WORM、exact replay/conflict 及两独立会话确定性唯一键锁等待 race 检查。Same-cursor conflict 不另写 incident；append-only 表尚无 quota/partition/retention，运维告警与容量/隐私评审是 production gate。数据库函数不能独立验证 route pin 或 origin 认证；参数须来自可信 Rust adapter，`app.tenant_id` 不防御已失陷且可设置该 GUC 的 runtime。生产 transport/服务身份、可信 route-pin registry、生产组合入口、target DB/grants、crash/restart、备份/WAL、BI 查询 API/UI、fan-out/accepted settlement、RSS/latency/fairness 和 Rust 1.99.0 fmt/build/test/Clippy 仍未验收。BI ingress、fan-out、delivery acceptance 与 Task/Run execution 保持 fail closed。


## 50.8AT AC-RUN-OUTBOX-11 — Run BI 有界只读界面

Run 内选定 Worktree 后启用 BI App；BI 数据与授权仍归属当前 Project/Engineering Run，Worktree 仅决定焦点，不改变事实查询范围。`RunBiPanel` 通过 `RunDirectoryApiClient.listRunTaskEvents` 读取已授权的真实 API；不注入 seed 或 mock。验收映射：AC-RUN-OUTBOX-11 / Task AC-25 / BD §6.6 / DD §14.13.8。

客户端固定每页 50 条，沿用最多 2 个并发请求、16 个等待请求、15 秒请求超时与 512 KiB 响应上限；只保留当前页和最多 100 个游标，不轮询或累积历史页。检查响应 Project/Run、白名单字段、重复 event ID、稳定排序和游标进展；时间比较保留亚毫秒精度。切换 scope、翻页和卸载时取消旧请求，加载状态按 scope/cursor/client/retry 隔离，防止旧 scope 闪现。BI 专属 503 提示不暴露后端配置；Tab 与 `tabpanel` 关联。

`coverage.completeness` / `freshness` 继续显示 unknown；空结果仅表示尚未观察到事件，不能解释为完整零值。界面与客户端现有测试 11/11、完整 TypeScript 检查通过；这不是生产数据链路验收。Rust 1.99.0 已通过绝对路径定位，此前报告中的不可用是当时 PATH 探测局限；本次正式编译暴露并修复 receiver 公开 rustdoc 缺口，最终编译结果见阶段报告。生产身份/receiver 接线、target DB/grants、可靠消费 checkpoint、aggregate/Benchmark、恢复与资源性能验收仍开放，执行继续 fail closed。

本次修订：v6.85，2026-10-17，Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：9F4H 客户端/界面实现与并行审查。证据与缺口：`docs/reports/PHASE-9F4H-BI-READ-UI-REPORT.md`。


## 50.8AU AC-RUN-OUTBOX-12 — 原生事件传输授权

Native server 的 Append/Pull/VerifyOrigin/ACK 与 delivery 校验现在接受独立 `event` kind。新迁移 `2026-10-18-platform-native-event-kind.sql` 扩展绑定表 CHECK 和固定路径 SECURITY DEFINER 授权函数；保持当前 mTLS certificate registry、tenant、发送/接收服务、active Profile digest/revision、独立 allowed_message_kinds、immutable log binding/generation、锁与生命周期条件。必须先应用 `2026-10-16-platform-transport-profile-event-kind.sql`，旧的 request-only Profile 不获得 event 权限；未知 kind 继续拒绝。runtime 仅执行 authenticated wrappers，不能调用裸日志或授权 helper，不获得表权限。

W/T/M：无新表。`profile_log_binding`、`log_master`、`service_certificate_identity`、`transport_profile_revision` 仍为 Master；`message_work` 为 Work；永久 `delivery_receipt`、`receipt_outbox` 与审计为 Transaction。现有 retention、RLS/FORCE RLS、WORM 与预算边界不变。迁移仅变更类别与函数，不改变历史 Profile digest，也不回填无来源证明的旧 wire。

验收：`scripts/automation/phase9f4i_native_event.py --pg-bin D:\PostgreSQL\18\bin` 的 6 个迁移均双次应用，既有 server-auth、origin 和新增 event 契约共 15 步通过；覆盖 event append/replay/pull/source verification/ACK、changed-wire conflict、错误 generation、未知 kind/peer、两方向类别隔离与既有 runtime grants/RLS/WORM。Rust 1.99.0 native-only feature library 44/44 通过。首次 runner 顺序错误暴露 pre-attestation fixture 前提，已按真实历史升级顺序修复并重跑；不得回填原证据。

这是原生传输基础切片。BI 专用 Native client/route-pin verifier、可信组合入口、Task sender dispatcher、BI owner 提交后 ACK 的真实网络联测、目标身份/DB provisioning、recovery/checkpoint、Benchmark 与性能仍开放；不启动消费者或 execution，不声明端到端 BI 上线。AC-RUN-OUTBOX-12 / Task AC-26 / BD §6.7 / DD §14.13.9 对应本片；下一步明确为 BI native adapter 与真实 owner commit-before-ACK 联测。

修订 v6.86 · 2026-10-18 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：9F4I 原生 event 授权与 Rust/PG gates 完成、跨文档核对。详见 `PHASE-9F4I-NATIVE-EVENT-REPORT.md`。

修订 v6.87 · 2026-10-19 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD-0 Run-to-Worktree binding API source slice 完成；同步 hostless/local repository 语义、CAS/幂等/Outbox 不变量和未关闭的目标 DB/RLS/并发验收门。详见 `PHASE-WLD0-BINDING-API-IMPL-REPORT-20261019.md`。

修订 v6.90 · 2026-10-20 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：复验 owner-role migration 时注入历史直接/数据库权限和向外 role membership，并通过 migration 重放归一化；记录 PostgreSQL 18.6 34/34 步、权限漂移前后 fingerprint 稳定及 role-owned schema 导致 migration fail closed 的负向验收。目标 DB、真实 API、Rust 1.99.0 与生产 admission 继续未验收。详见 `PHASE-WLD0-DIRECTORY-OWNER-ROLE-20261020.md`。

修订 v6.91 · 2026-10-21 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD-1 logical archive/restore owner-local Outbox source slice；新增 WTG-025、串行化 exact replay、状态 no-op 不修改版本/retention 与连续最小事件 payload 约束；记录 isolated PostgreSQL 18.6 fixture 通过，并明确 Rust 1.99.0、应用角色 grants、目标 DB、consumer 与物理 Git cleanup 尚未验收。详见 `WLD1-LIFECYCLE-OP-OUTBOX-20261021.md`。

修订 v6.92 · 2026-10-23 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD-0 hostless Run authenticated HTTP acceptance；补充 Directory owner role 对 Run identity、初始 revision 与创建者 grant 的最小 INSERT 权限，并记录 55/55 disposable PostgreSQL runner、hostless create/replay/list/context 与不可见性验收。目标 DB、部署登录 membership、线上撤权/并发及后续 Task/CLI 执行门保持开放。详见 `PHASE-WLD0-HOSTLESS-RUN-HTTP-ACCEPTANCE-20261023.md`。

### 50.8AV WLD-1 Repository identity 与可信本地 root registration（设计 + source slice）

| 数据/授权事实 | owner | 目标契约 | 当前审计状态 |
|---|---|---|---|
| 稳定 Repository identity | SCM bounded context | `RepositoryId` 不依赖远端 Branch；provider key、URL、default branch 是 optional credential-free metadata。不得从 Branch registrations 推导完整目录 | 本分支新增 `RepositoryMasterRevision`、`PgScmRepositoryMasterRepository` 与 `scm.repository_master` migration source；旧 `domain_scm::Repository` 仍为兼容 Project 注册聚合。目标 DB/app-role membership 与 PostgreSQL 验收未证明 |
| Project↔Repository association | Project owner | 保存带 revision/current status 的授权 link 与审计；Project default 仅供候选排序，不自动绑定 Run。关联/查询端口不等于 Repository master | 未找到该授权关联的权威持久写入和运行时数据证据 |
| Run→Repository binding | Engineering Run Directory owner | 显式可空、版本化；bind/unbind 使用当前 Project/Run grants、Project link、SCM identity，CAS、幂等、Audit 与 owner-local Outbox | Run schema 可表达 nullable repository identity，但本次审计未证明专属 binding mutation/API 已闭合 |
| Local repository root | trusted Host Infrastructure owner | 按 HostEnvironment + RepositoryId + generation 持久注册并记录授权来源、验证/撤销状态、freshness；绝对路径只能由 Host capability 解析 | 没有持久 root registry；Worktree checkout path、shared-directory path 和进程内路径 map 都不满足 |

读取候选与执行授权严格分开。Run-scoped candidate discovery 必须同时复验当前 Project membership 与 Run read grant，仅返回脱敏 identity/display metadata；返回候选不写 Run binding，也不授予 Worktree 权限。`repository_id IS NULL` 明确表示未绑定，不得由 Project default、远端 Branch 或历史 Worktree 补值。hostless Run 可继续创建、授权、列出和使用不依赖 checkout 的 Apps。

现有 Project-scoped repository-list/create/import seam 只能作为迁移兼容接口。目标 Worktree create/import/CLI admission 必须另外确认显式 Run→Repository binding、当前 Project/Run grants、有效 Project↔Repository link、匹配且 fresh 的 Host root generation、provider readiness 与 Worktree 冲突。副作用前再次复验 binding/link/root revisions；缺失、撤权、generation 不匹配/过期或 provider 未安装时返回非成功，不创建成功投影。浏览器、Agent、Plugin 与任务卡 CLI 永不获得原始宿主路径、任意路径选择权或 Host shell capability。

`scm.repository_master` 是 M/SCD2（`(tenant_id, repository_id, version)`，current partial unique，禁止物理删除）；`scm.repository_master_event` 是 T/append-only（每次新 revision 由数据库 trigger 同一事务写入，不设置短期 retention）。两表均 tenant-scoped 并 FORCE RLS；`star_scm_repository_owner` 为 NOLOGIN/NOBYPASSRLS/NOINHERIT owner role，adapter transaction 显式 `SET LOCAL ROLE` 并设置 tenant/actor/correlation。migration 在任何 role/grant DDL 前，通过 `pg_shdepend` 拒绝其他 database 对象上的 owner-role ACL 依赖、检查集群 database ACL，并检查当前 database 的 schema/object/column/function/type/language/tablespace/FDW/server/large-object/default/parameter ACL；当前 database 仅清理 `scm` schema 和目标 database 的授权，其他 schema 权限不自动撤销。另拒绝向外 role membership 与对象所有权。应用登录角色 membership 由部署配置负责，不授予 Project/Run authorization。metadata URL 拒绝 userinfo、query、fragment 和不安全空白/控制字符；不存 credential。

本次仅实现上述 master domain/persistence source slice。disposable PostgreSQL 测试工件为 `#[ignore]`，要求显式双重 opt-in、superuser migration 身份与实际 target 检查；本轮未运行数据库 acceptance，因此没有 PostgreSQL/RLS/权限/并发/审计运行通过证据。Rust 1.99.0 的选定包 all-targets locked check、选定包测试、ignored PG target 编译和身份负例已通过；定向格式检查通过，package fmt 检查仍被四个未改文件阻断；full workspace、Clippy 与独立 Cargo lock/resolution gate 未运行。fixture marker/loopback 不能独立证明 VM/cluster 可销毁，需由操作者提供一次性隔离集群。当前 `Cargo.lock` diff 仅增加 `star-pg-adapter` 到既有 `domain-scm` package 的 direct dependency edge，无新增 package entry 或其他 lockfile 改动。Project association writer、Run binding writer/migration/API、Host-owned durable root registry/verification agent、真实生命周期 provider、实际应用登录角色 membership 与目标 DB migration 仍未闭合。任何候选、Worktree create/import/CLI admission 仍须满足前述完整授权与 root/provider gates；当前阶段报告 [`PHASE-WLD1-REPOSITORY-MASTER-20261023.md`](reports/PHASE-WLD1-REPOSITORY-MASTER-20261023.md) 记录精确证据与限制，不把源代码或 fixture 记作生产实现.

修订 v6.93 · 2026-10-23 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD-1 Repository identity contract docs-only slice；新增 WTG-026 / AC-WTG-013，分离 SCM Repository master、Project 授权关联、Run nullable binding 与 Host root registry owner，定义候选可见性与 Run binding 的差异及 create/import/CLI fail-closed 前置；源审计仍证明 master/root registry/provider 缺失，本次仅设计提案，不声称实现。详见 `PHASE-WLD1-REPOSITORY-IDENTITY-CONTRACT-20261023.md`。

修订 v6.94 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD-1 Repository master source slice；同步 tenant-owned `RepositoryMasterRevision`、PostgreSQL owner adapter、M/SCD2 master 与同事务 append-only audit 的实际源码契约；保留 target DB、登录角色 membership、migration/RLS/并发验收及 Project/Run/Host/provider lifecycle gates 未完成状态。详见 `PHASE-WLD1-REPOSITORY-MASTER-20261023.md`。

修订 v6.95 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD-1 adapter/migration review 与测试边界校准；将权限清理限制在 `scm` schema，其他 role membership/对象所有权改为 fail-closed 检查；记录 ignored PostgreSQL test 未运行、Cargo/MSRV/DB 验证未执行及 Cargo.lock 排除原因；同步 SRS v1.6、basic v6.98、BD v1.7、Group DD v5.20 与 Traceability v1.5。详见 `PHASE-WLD1-REPOSITORY-MASTER-20261023.md`。

修订 v6.96 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD-1 independent review remediation；补充提交时 current revision 约束、owner role 非 SCM ACL fail-closed preflight、PostgreSQL 双重 opt-in/实际身份/loopback/database/fixture-token 预检和目标 cluster 可销毁性的剩余限制；test 工件仍 ignored 且未运行，Cargo.lock 未更改；同步 SRS v1.7、basic v6.99、BD v1.8、Group DD v5.21、Traceability v1.6。
修订 v6.97 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD1 remediation 自检发现需覆盖跨 database object ACL dependency 并修正 ignored test 的数据库身份查询别名；改用 cluster-shared `pg_shdepend` 以拒绝其他 database 的 owner-role direct ACL dependency，并要求 superuser migration login；ignored test/Cargo/PostgreSQL 仍未运行。同步 SRS v1.8、basic v7.00、BD v1.9、Group DD v5.22、Traceability v1.7。
修订 v6.98 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD1 remediation 修正 PUBLIC-grant/privilege-drift probe 的清理失败诊断遮蔽；对账 Cargo.lock 仅新增 direct `domain-scm` edge、无新增 package entry/无关 lockfile 变更，并将 WLD1 manifest 固定为 16 paths。Cargo lock/resolution、Rust 1.99 与 PostgreSQL gates 仍未运行。同步 SRS v1.9、basic v7.01、BD v1.10、Group DD v5.23、Traceability v1.8。

修订 v6.99 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD1 TOCTOU/cleanup/锁文件复核完成；以显式 PoolConnection 证明 migration identity query 与全部 DDL 共享同一物理连接/事务，增加 endpoint address/port 负例，并确认两个 PG probe/task 分支保留 cleanup 错误。Rust 1.99 目标包 locked check/test 与 ignored test 编译通过；PostgreSQL runtime、full workspace、Clippy 与独立 lock/resolution 仍未验收。同步 SRS v1.10、basic v7.02、BD v1.11、Group DD v5.24、Traceability v1.9。
修订 v7.00 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：WLD-3 hostless occurrence source lane；新增 branchless occurrence materialization、durable canonical snapshot contract 与 null-safe replay，并对齐 Schedule SRS/basic/BD/DD/Group DD/WBS。Rust 1.99.0 与 PostgreSQL 验证待串行门禁；Schedule admission 与 execution 保持 fail closed。
修订 v7.01 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：完成 WLD-3 hostless occurrence 的 Rust 1.99.0 与 disposable PostgreSQL 串行验收；记录 runner 47/47、domain 31/31、两个 API 聚焦测试各 1/1、Schedule PostgreSQL integration 6/6，并修正 `CHECK` 的 NULL 放行语义。严格整 crate Clippy 的五项无关旧测试 lint 与生产授权/执行门仍开放；Schedule execution 继续 fail closed。同步 basic v7.04、SRS v0.67、Schedule BD v0.65、Schedule DD v0.79、Group DD v5.26。

### 50.8AW Worktree-scoped push collaboration、draft recovery 与 conflict resolution（设计）

**意图与范围**：Task Card、Canvas Document 以及其他支持协作编辑的 Run App 均按 canonical resource scope 工作。一次内容更新提交后，Star 应主动把版本变更通知同一 Project/Engineering Run/Worktree/资源内有权访问的协作者；“全局发送”指该资源的全部授权订阅者，不代表向全租户或无关 Run 广播。实时协作不得依赖固定周期客户端轮询或正常路径定时扫 Outbox。1 秒是冲突 owner transaction 提交后，两位在线参与者都显示同一持久未读提醒、并能从受保护读取 API 获取首个有界差异页的 p99 目标；它不是轮询节拍、冲突判定时间窗、提案仲裁延迟或分块上传期限。判定始终依据 owner base revision、服务端接受的完整提案和重叠范围；两份完整且摘要校验通过的重叠提案即使在服务端 1000 ms 内到达，也不得等待一秒聚合/仲裁窗口，第二份提案进入 owner 处理后应立即触发冲突事务。此规则不设语义时间上限：间隔更长但仍与有效草稿/版本重叠的编辑也必须检测。当前内存 WebSocket/SSE 广播只属于进程内低延迟扇出，不能作为业务事实、持久传输、跨实例广播、草稿存储或协作完成证据。

**Owner 与原子性**：Task、Canvas 等业务资源的 canonical owner 同时拥有该资源的 revision/CAS、Actor/Device-scoped draft、conflict/resolution fact、审计与 transactional Outbox；`domain-collaboration` 只拥有连接/订阅/presence 和受授权事件路由，不复制或直接修改 Task/Canvas 业务状态。同一资源的 draft checkpoint/seal 与 revision/resolve 命令必须使用同一短时 resource revision fence（或等价数据库锁）串行化“检查已提交 revision + 检查有效 draft + 更新 changed-path index”的临界区，避免一个提交扫描结束后并发 draft 才进入索引而漏报冲突；不同资源仍可并行，网络传输/大块组装不得持有该 fence。一次 owner transaction 中复验当前 actor 与 RunContext、比较 `base_revision`、判定 intervening changes、保存 draft 或新 revision、写 conflict fact/participant visibility 与 Outbox，然后提交。同一事务还产生小型 commit notification（例如 DB transactional NOTIFY 或等价机制）；在线 relay 以有界合并唤醒立即 claim Outbox，唤醒是提示而 Outbox 才是持久事实。进程内可用单一 pending latch 合并通知；listener 断开/重启时立即按 durable cursor/backlog 追赶。传输失败为具体事件安排有界 due retry；不靠客户端固定轮询，也不靠服务端正常路径周期扫表。事件只在 commit 成功后扇出，失败不回滚已提交事实。

**冲突语义**：客户端请求必须带 canonical resource identity、`base_revision`、`draft_id`、单调的 `draft_revision`、稳定 `operation_id`/幂等键、schema version 与受限 delta patch；actor、权限与 scope 由服务端会话派生，不信任客户端字段或时钟。Owner 按自 `base_revision` 后的版本历史做 path/field/span overlap 检查，并索引同一资源内仍有效的其他 Actor/Device draft。无重叠结构化字段/路径以新 CAS revision 自动合并；文本按语义重叠检测：任何重叠替换/删除或同一字段/路径的并发改动均立即成为持久冲突，即使 OT 可机械变换；OT 仅能在用户显式打开解决流程后作为预览建议，未获用户确认并通过 owner CAS 前不得自动写 canonical revision，不得猜测或 last-write-wins。Task 生命周期状态只能通过 owner command 转换；Canvas 以稳定 element/property ID 检查重叠，相对变换只有在明确声明可交换时才自动合并。检查范围由 resource + changed-path key 索引和每资源并发编辑预算限制，避免全量扫描。常态增量只合并更新每 actor/device 的 draft head，不能每个键击或 250 ms patch 都追加不可变快照。用户可请求持久化 checkpoint；若两个已完整接收且摘要验证通过的 draft head 出现重叠，owner 在同一 resource-fence transaction 中自动 seal 并 pin 双方当时的精确 revision，再写冲突事实，因此无需等待双方按最终 Save。用户可见冲突只能在两份精确提案均完整、摘要校验、seal 且可读后创建；不完整分块只令作者看到 `sync_pending`，不能通知“对方修改已可读”。此 seal 固定该 draft revision 而非最终 Save；后续输入更新 draft head 并产生下一单调 draft_revision，不会覆写已 pin 的 checkpoint。大 patch 以有序、有摘要的 16 KiB 以内 frame 分块，断点续传必须幂等。两名参与者都可恢复自己的 draft，并在当前授权复验后读取该 conflict 的 base/current/mine/theirs 差异；其他参与者的非冲突私有 draft 不因此公开。显式 resolve 必须基于最新 revision 重新 CAS；若期间有新修改，则保留当前双方 draft 并重新计算/产生后继冲突。

**推送、提醒与恢复**：Owner 在 conflict transaction 内产生一个只含 `conflict_id`、resource/ref revision、参与者、序号和轻量摘要的 `CollaborationConflictDetected` 事实；冲突内容不进入广播，客户端收到事件后重新授权并按 `conflict_id` 读取双方被 pin 提案的 base/current/mine/theirs 差异。Owner transaction 只能引用已 complete、digest-verified、sealed 且可读的两份提案，保证提醒出现时双方都能打开对方的精确修改。目标资源的全部授权在线订阅者应在冲突事实提交后 1 秒内显示同一持久未读提醒，且首个有界差异页在同一 p99 ≤ 1 s 目标内可读取；这是在线健康网络下的送达与读取 SLO，不是冲突窗口。断线或超过时限时，冲突事实和未读参与者状态仍持久化，并在重连后的 cursor catch-up / conflict inbox 恢复，禁止静默丢失。普通已提交变更同样经 owner Outbox 触发 resource-scoped fan-out，采用至少一次投递、`event_id + stream_id + sequence` 去重；用户通知不得代替 owner durable receipt。Outbox insert 与小型 commit notification 同事务提交，在线 relay 立即处理；通知可合并但不得由有界队列溢出静默丢弃，采用 pending latch/等价可合并唤醒。进程不可用期间的通知不假装持久送达，listener 恢复后必须先追赶 durable cursor；具体事件发布失败由其有界 due retry 计时器唤醒，不运行固定周期扫表。正常路径禁止客户端周期轮询和服务端周期扫表。

**草稿保全**：每次本地编辑先写入有界设备本地加密缓存；桌面端密钥由 OS secure store 保护，Web 端通过 profile-scoped secure-storage adapter 保存，未取得可用保护密钥时明确标为 `local_only` 并保持内存中的草稿而不宣称已持久化。仅在 draft 变脏时启动合并 debounce，活动编辑期间最迟每 250 ms 同步增量 patch，空闲时不发同步轮询，并在 blur、提交、关闭前立即 flush；每个 draft 同时最多一个网络写入在途，在途期间的新输入合并到一个按 Project/profile 限额的待发送 delta，前一写入得到回执或进入可见失败状态后再提交下一增量。不可无限排队；超过字节/时长预算时保留本地加密草稿并显示 `sync_pending`/延迟状态。每个事件传输/patch 不超过 16 KiB。服务器 draft 与 participant/device 隔离、加密存储并由所属业务 owner 控制；冲突未解决时受 retention lock 保护，不因 TTL 清理。解决/显式放弃后的草稿按 Project retention policy 到期清理；本地缓存只保留当前 scope 的有限草稿并设置容量/过期策略。未发生冲突的 draft 默认对其他用户不可读。

**低消耗与有界性**：桌面/Web 每个窗口只建立一个 multiplexed WebSocket subscription，最多 100 个授权资源订阅；只推送有界 delta/metadata，完整文档与冲突差异按需取数。事件发送队列同时限制条数与字节数；背压时向客户端发送 `resync_required` 并关闭连接，让客户端按 opaque cursor 增量恢复；不得静默跳过 durable event，也不得无限缓存日志/patch。Presence/光标等非事实状态按资源合并/节流并使用短 TTL，不进入 owner 事务事件历史。冷启动时 snapshot 与 cursor 必须来自一致的 owner 读视图；cursor replay 仅用于首次建流、断线重连或 gap recovery，不得定时轮询。Cursor 仅是恢复位置，不是授权凭据或 server-side consumer ACK。

**安全**：订阅建立、每次命令、cursor replay、conflict read/resolve、未读冲突恢复均按当前 Project/Run/Worktree 和资源权限复验；权限撤销后关闭订阅并拒绝回放/读取。事件只路由到授权资源订阅者；冲突内容仅向该 conflict 的参与者和显式授权的解决者可见。每个 owner 的 draft、revision、conflict/resolution 均落实 W/T/M 分类、tenant RLS、内容保留策略与审计；跨 owner 通过版本化 Outbox/Inbox 通信。

| Acceptance ID | 验收标准 |
|---|---|
| AC-COLLAB-01 | 常态连接下客户端无固定间隔轮询，Outbox 正常发布由 owner commit 后的有界 wake-up 驱动而非周期扫表；更新由 owner transaction + Outbox 触发资源 scoped push，重新连接只按 opaque cursor catch-up。 |
| AC-COLLAB-02 | 两个 actor 从相同 base revision 修改不同字段时都保留变更并生成新 revision；变更相同字段/重叠文本 span 时不得丢失任何一方内容；draft checkpoint/seal 与 revision CAS 并发时共用 resource fence，竞态测试不得漏报冲突。两份完整提案在 ≤1000 ms 内到达时不得等待窗口结束；不同到达间隔也不得绕过语义重叠检测。 |
| AC-COLLAB-03 | 冲突 transaction 原子固定双方精确 draft revision；冲突后双方可分别重载自己的 draft，并在重新授权后读取完整 base/current/mine/theirs；无关用户不能读私有 draft 或冲突 payload。 |
| AC-COLLAB-04 | 仅在两份冲突提案完整上传、摘要验证、seal 且可读后提交冲突事实；在线且授权的双方均显示同一 `conflict_id` 持久未读提醒并能读取首个有界 base/current/mine/theirs 差异页，owner conflict commit 到双方可见且可读 p99 ≤ 1 s；传输 ACK 不自动清除未读状态。≤1000 ms 内到达的重叠提案由 E2E-COLLAB-09 证明不会等待窗口结束。延迟/丢失推送须由 durable conflict inbox/cursor replay 恢复并标明迟到。1 秒不是轮询周期、冲突判定窗口、仲裁等待或大草稿上传期限。 |
| AC-COLLAB-05 | 断线重连、commit notification 遗失/监听器重启、重复乱序事件、cursor gap/过期、撤权及并发 resolve 均从 durable owner facts 恢复，无丢稿、无重复业务 effect；版本冲突采用 CAS/幂等而非 last-write-wins。 |
| AC-COLLAB-06 | 慢消费者触发有界背压和可恢复重连；同一 draft 最多一个在途写入，未发送输入合并为一个有界增量；压测报告连接/订阅规模、patch/queue 上限、事件延迟、内存 RSS 与 CPU，不以无界缓冲或每次全文档广播满足延迟。 |
| AC-COLLAB-07 | draft/conflict owner tables 落实 W/T/M 分类、tenant RLS、授权只读参与者边界、审计与 retention；目标 DB grants、迁移重放、备份恢复及 revoked-subscriber 拒绝读取须通过验收后才可生产启用。 |
| AC-COLLAB-08 | 任意语义重叠的文本 span/字段/path 都生成持久冲突并保留双方精确草稿，不因 OT 可机械变换而自动合并；不同字段/path 的非重叠编辑可按 owner CAS 安全重基。旧 base 超出压缩窗口时保留本地草稿并加载一致 snapshot。 |
| AC-COLLAB-09 | OT transform 仅可在用户显式进入冲突解决后作为无副作用预览；未明确选择且未通过 owner 当前 revision CAS 前，canonical revision、双方草稿与未读冲突事实均不改变。 |

**交付状态**：本节是需求/设计基线。当前已知 BFF `CollaborationWssHub` 是进程内 `tokio::broadcast` 占位且 lagged 事件会被跳过，Worktree SSE hub 尚无业务 event fan-in；当前 Canvas cursor/REST 读取不是 push delivery/consumer ACK。draft/conflict owner tables、Outbox relay、跨实例 gateway、participant inbox/replay 与端到端性能验收未实现，不能把现有 WebSocket endpoint/Canvas CAS 标为多人实时协作已完成。

修订 v7.03 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：明确 1 秒是双方可见冲突提醒的 p99 送达 SLO，而非轮询周期或冲突判定窗；要求双方持久未读提醒共享同一冲突 ID、各自草稿原子固定，传输 ACK 不清除未读状态。当前实现仍未通过 WLD-7。
修订 v7.04 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：把 1 秒 p99 SLO 扩展为双方同一持久冲突提醒及首个有界差异页可读取；用户可见冲突只引用双方 complete、digest-verified、sealed 提案；定义结构化字段自动合并与版本化有界文本 OT/不可变冲突边界，以及事务通知唤醒、断线 cursor catch-up 与事件级 due retry 的无周期轮询 relay。同步 basic v7.07、Group DD v5.29、collaboration spec v0.6 与 WBS v0.31。当前实现仍未通过 WLD-7。
修订 v7.05 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：为 WLD-7 补充 WorkItem/Canvas owner-local 草稿头、不可变 checkpoint、参与者未读/查看回执、冲突/解决事实的逻辑 W/T/M 数据映射，以及双 actor/双 gateway/目标 PostgreSQL 验收计划；明确常态 patch 只 coalesce draft head，冲突 owner transaction 自动 seal/pin 两侧完整 revision 而不依赖最终 Save；将每草稿单在途写入与有界合并待发量纳入低资源门；同步 Basic Design §16.56、Group DD §8.27、domain-collaboration spec v0.7、WBS v0.32。未生成数据库迁移或实现推送；现有 Group 路径仍轮询，WLD-7 保持开放。

修订 v7.06 · 2026-10-24 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：跨文档审查发现基本设计 §16.56 与旧 Schedule D5 重复，修复协作章节为唯一 §16.78，并同步当前要求说明与设计/测试引用；未改变协作范围或实现状态。

修订 v7.07 · 2026-10-25 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：补明确完整重叠提案在服务端一秒内到达时立即进入 owner 冲突事务，不等待时间窗；同时说明语义冲突检测不受一秒间隔限制，并新增 E2E-COLLAB-09。同步 basic v7.11、collaboration spec v1.1、数据设计 v0.3、测试设计 v1.6 与 WBS v0.39。当前实现仍为轮询，全部运行时验收保持 OPEN/NOT_RUN。
修订 v7.08 · 2026-10-25 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：确认 Project↔Repository 0..N 与迁移先于解绑；增加 retiring、owner-local migration/retire receipt、失败保持冻结及零活动引用复核门；同步实时协作“语义重叠必冲突、OT 仅显式 resolve 预览”的规则和 AC-COLLAB-09。同步 SRS v1.11、basic v7.12、Group DD v5.33、BD v1.12、spec v1.2、data v0.4、test v1.7、Traceability v2.0、WBS v0.45。owner writer、数据库、运行时均 OPEN/NOT_RUN。

### 50.8AX AC-RUN-OUTBOX-13 — Native BI event authorization error classification

本要求只规定事件接收链路的错误分类和处理，不改变 mTLS peer identity、当前 Profile / route pin、destination generation、BI owner 事务、delivery lease 或 exact-replay 身份契约。

1. Native gRPC adapter 必须将 Unauthenticated 与 PermissionDenied 映射为 typed Unauthorized；任何其他 gRPC status 必须映射为 sanitized Transport。Pull、origin verification 与 ACK 共用同一映射，禁止某一操作把授权拒绝降级成通用网络错误。
2. 应用组合适配器必须保留 Unauthorized。当前 Contract、Transport 与 Busy route error 映射为应用层 Transport；消费端继续使用既有有界 attempt / lease policy，不得引入无界重试。
3. Unauthorized 必须将消费者置为 Blocked 并停止处理；不得将其当作可重试传输错误，不得 ACK 或执行 terminal disposition。已领取但尚未确认的来源 delivery 保持未确认并依赖租约过期/重投；恢复前重新读取并验证当前身份、Profile、授权和 destination generation。若 owner Inbox 已提交而 ACK 未成功，重投必须通过 exact replay 返回原回执且不重复生成 fact。
4. 对外错误、日志和指标不得包含 gRPC status message/details、metadata、凭据、证书内容或事件 wire/payload。只允许使用有界的错误类别与操作阶段标签；禁止以 tenant、event 或 correlation ID 等高基数值作为 metric label。
5. 当前来源 lane 的验收证据包括 Rust 1.99.1 定向 native/app 测试各 1 项、star-api-rest all-targets 检查、变更文件 rustfmt、Cypher 关系检查及独立源码审查。该证据不证明本地 dev 重放后的构建，也不替代 Clippy、目标 PostgreSQL/RLS/grants、真实 mTLS/RPC、ACK 网络联测、部署身份或恢复验收；未完成这些门前 BI ingress 与 execution 必须 fail closed。

修订 v7.09 · 2026-11-08 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：9F4J 原生 BI 事件授权分类源码切片已选择性集成；新增 AC-RUN-OUTBOX-13，明确 Unauthorized 的停止/不 ACK 规则、有限传输重试与错误脱敏边界，并同步基本设计、专属详细设计和 Group WBS。目标 PostgreSQL/RLS、真实 mTLS/RPC、网络 ACK 与生产身份验收仍未运行。

## 51. 2026-12-20 多提供商中国版登录、PM/Swarm Harness 与原生 Rust Runtime 增补（Phase N8–N14）

### 51.1 多提供商账号隔离与加密凭据存储（FR-AUTH-CN-01..04）
1. **FR-AUTH-CN-01（多提供商统一登录入口）**：登录页须提供样式一致的 Google、豆包（中国版 / 飞书 OAuth + 火山方舟 Token）与 WorkBuddy（中国版 OAuth + Token）登录入口，支持云端同源与本地后端模式切换（含 `LocalBackendModal` 安装/启动引导及移动端 `360px..1440px` 无截断响应式适配）。
2. **FR-AUTH-CN-02（严格每用户凭据隔离）**：`DOUBAO_WORK_API_KEY`、`WORKBUDDY_API_KEY` 与 `GOOGLE_AI_API_KEY` 须绑定活跃 Star `ownerUserId`，以 AES-256-GCM 加密写入 `HttpOnly` Cookie；禁止明文回传、跨用户读取或无鉴权调用。
3. **FR-AUTH-CN-03（模型自动刷新与导入）**：已连接提供商须支持手动与焦点/定时自动刷新模型列表，并支持用户在前端导入/启停自定义模型。

### 51.2 PM / Swarm Agent Harness 与原生 Rust Runtime（FR-HARNESS-01..05）
1. **FR-HARNESS-01（阶段门控与写前审批）**：工具目录按 `planning`/`discovery`/`implementation`/`verification`/`release` 阶段裁剪，只读阶段禁止扩展破坏性工具；删除等高危操作须经 `ApprovalCheckpointStore` 签发一次性令牌（`appr_*`）并在执行前生成 `ShadowCheckpoint`。
2. **FR-HARNESS-02（双层智能压缩与归档）**：上下文超过触发水位时保留 PM 锚点并归档早期轮次至租户隔离的 `TranscriptArchive`，摘要注入前强制转义 `<`/`>` 防止标签注入。
3. **FR-HARNESS-03（蜂群租约与振荡熔断）**：并发 worker 文件租约强制执行同租户重叠互斥与 `..` 路径穿越拒绝；连续失败或重复指纹触发 `OscillationCircuitBreaker` 升级至协调者。
4. **FR-HARNESS-04（原生 Rust ECS Runtime 与恢复）**：`star-agent-runtime` 须提供线程安全协调器（`RuntimeCoordinator`）与有界租户隔离快照（`CheckpointStore`），并与 `star-api-rest` 正式联动。
5. **FR-HARNESS-05（诚实降级边界）**：纯云端预览模式下未挂载本地运行时或目标数据库时，`/agents`、`/sandbox`、`/inbox`、`/analytics`、`/ops`、`/memory` 须显示诚实降级状态并执行 Fail-Closed 鉴权，禁止以伪造成功数据冒充实时后端。

修订 v7.10 · 2026-12-20 · Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核。触发：Phase N8–N14 代码落地与线上 UAT 闭环完成，增补第 51 章以对齐 IPA 要件定義书基线。
