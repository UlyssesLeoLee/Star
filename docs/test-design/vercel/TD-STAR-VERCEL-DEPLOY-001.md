# TD-STAR-VERCEL-DEPLOY-001

> **STAR Vercel 部署测试设计 v0.12**
>
> - 状态：Draft；测试计划，不是测试结果；所有下列用例初始状态均为 NOT_RUN
> - 需求基线：docs/requirements/SRS-STAR-VERCEL-DEPLOY-001.md v0.11
> - 基本设计：docs/basic-design/vercel/BD-STAR-VERCEL-DEPLOY-001.md v0.10
> - 详细设计：docs/detailed-design/vercel/DD-STAR-VERCEL-DEPLOY-001.md v0.10
> - ADR：`docs/adr/vercel/ADR-STAR-VERCEL-DEPLOY-001.md`
> - 工作计划：`docs/implementation-plans/WBS-RUN-LIFECYCLE-EXECUTION-CLOSURE-20261019.md` 的 VCD-0..VCD-4
> - 日期：2026-12-07
> - 修订人：Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核
> - 审批：架构师（Mavis 接手 agent per DEC-008）

本文件定义后续验收方法，不证明代码已实施，也不证明账户、部署、授权、平台运行时或业务结果。T-xxx 是本测试设计内的用例编号；所有 SRS 引用均保持原始 FR-VC、NFR-VC、AC-VC 与 GAP 标识，未创建额外的需求/验收 ID。未取得指定的账户、Owner fixture、数据隔离和执行证据前，用例保持 NOT_RUN。

## 1. 范围、门禁与测试状态

### 1.1 范围

- Phase 1：Next.js 呈现面、同源 BFF、真实宿主会话、当前 Star Project/Run 授权、protected Preview、生产 promotion 和本地能力 fail-closed。
- Phase 2 可行性：仅 VCD-2 隔离 Rust Runtime 构建/运行探针；不得使用生产密钥、生产数据或业务写入。
- Phase 2 条件实施：VCD-3 只有 VCD-2 PASS 且 WLD-0/WLD-6、Owner/API/身份/数据契约均审查通过后才执行。
- 运行验收：VCD-4 回滚、Owner Schedule reconciliation、遥测、成本和运行手册。
- Star Owner、Agent/Task 执行、原生 Hook、RunInfrastructureBinding、Worktree 本地文件系统及 Multipass/K3s 均属于 Star 权威路径；本 TD 不把 Vercel 行为替代其验收。

### 1.2 执行状态

| 状态 | 含义 |
|---|---|
| NOT_RUN | 尚未执行；所有 T-001..T-075 均以此状态开始 |
| PASS | 已在指定目标环境按预期实测，证据可复核 |
| FAIL | 实际结果违反预期；保留日志、请求 ID 和环境信息，不隐藏副作用 |
| BLOCKED | 实际执行前置检查后，由缺少的 Owner、账户、provider、测试数据或决策阻断 |
| UNKNOWN | 官方资料和实测都不足以断定平台能力；不能计为 PASS |

任何测试报告必须写明目标环境/套餐/region、源码 commit、部署 ID、配置 revision、实际前置条件、证据链接/摘要和执行时间。文档静态检查只能证明引用和格式，不得升级 hosted/runtime/test 状态。

### 1.3 安全及运行前置门

1. 测试只能在隔离 Preview 或已授权测试环境执行。先证明没有生产 secret/DB role/Owner mutation/Schedule credential。
2. 先确认宿主身份来源和 Project/Run 权限可审计；没有真实 session contract 时，身份/授权类用例保持 NOT_RUN。
3. 仅创建/使用已存在的 Star 测试 Owner/API 契约；禁止为本测试新增 Owner、数据库、迁移器、worker、scheduler 或 VM execution plane。
4. 任何模糊写入状态必须使用原 Star Owner 和原 idempotency key 查询；测试程序不得盲目重发。
5. 若测试需要 Multipass/K3s，使用受控、带跨进程锁的 launcher；Stopped/Deleted 均计入 inventory，测试总记录不得超过 2。inventory 读取未知或已满时 fail closed，不自动 purge。Docker Desktop 不是前置条件。VCD-2 若无需本地 VM，不创建 Multipass instance。
6. Rust Runtime/计划特有的未知行为使用隔离最小探针和无敏感数据。通用 Functions WebSocket GA 不能作为 Rust WebSocket 通过证据。
7. 测试数据、凭证和日志按已批准的数据保留策略清理；不得删除既有用户或其他工作流数据。

## 2. 环境与证据集

| 环境/层级 | 用途 | 必需隔离 | 证据 |
|---|---|---|---|
| Local CI | 构建、typecheck、BFF unit、lint、产物与依赖扫描 | 假 upstream 仅用于确定性单测；不得把 fake 标为系统通过 | CI job、commit、测试报告、bundle/SBOM 摘要 |
| Protected Preview | Phase 1 hosted build、真实会话与授权读取、能力 fail-closed、promotion 保护 | 只用 Preview secret/数据；不得调用生产写 API/Cron | Preview deployment ID、角色矩阵、截图、审计和请求 trace |
| Isolated Rust target | VCD-2 最小 Rust handler/依赖/网络与运行时行为 | 单独 Project/environment；无生产数据、secret、DB role 和业务写入 | 实际账户/套餐/region、源 commit、构建包摘要、原始指标和官方文档快照 |
| Star-owned test fixture | Owner 交易、幂等、RLS、Outbox/Inbox、Cron catch-up | 由 Star Owner 隔离租户与 Run 范围；测试不能新增业务 Owner | Owner receipt、审计、Outbox 消费证据、RLS 断言 |
| Production promotion | 仅 Phase 1 发布门和回滚演练 | 受保护审批；生产数据变更须另有既有授权 | promotion actor/audit、目标部署定义、回滚和对账记录 |

测试数据使用明确的测试租户/Project/Run/Worktree。验证跨范围拒绝时，准备两个独立身份或授权范围，证明 B 的身份不能读取/修改 A 的事实；不得把客户端 Run id 视作授权证明。

## 3. 测试分层和顺序

推荐顺序：静态/构建门 -> BFF unit/security -> hosted Preview identity/read smoke -> Preview isolation negatives -> VCD-2 isolated Rust proof -> 如获批准的 Owner-backed VCD-3 tests -> rollback/reconciliation/operations。上游失败时后续依赖用例保持 NOT_RUN 或在有实际执行记录时记 BLOCKED，不可跳过失败门并把发布标成就绪。

| 层 | 验证目标 | 用例 |
|---|---|---|
| 构建与静态 | 必需环境、Next.js build、类型阻塞门、产物、SBOM、secret scan | T-001..T-003, T-010, T-012 |
| BFF 单测/安全 | 方法/来源/cookie/上游/path/body/header/cache/redirect 约束 | T-004..T-009, T-013 |
| Hosted Preview | 真实宿主会话、Project/Run/Worktree 读取、跨 Run deny、不可用状态、Star-owned Gateway 长连接（terminal PTY/session、noVNC、ARG、Canvas）与 chat SSE | T-014..T-019, T-049 |
| Cron/Schedule | 漏发、失败、重复、延迟、重叠、回滚、run-as 和 owner recovery | T-020..T-027 |
| Rust VCD-2 | 构建根、MSRV、函数包、运行限制、支持矩阵和恢复 | T-028..T-036 |
| Owner/PG VCD-3 条件 | 持久回执、RLS/连接池、迁移边界、Outbox/Inbox | T-037..T-042 |
| User/tenant lifecycle and authorization currentness | Account, tenant, membership/role, every accepted credential, independent platform-grant transitions | T-071..T-075 |
| Preview/运营 | Preview no-side-effect、Promotion、rollback、telemetry/cost、依赖许可 | T-043..T-048 |

## 4. 测试用例

所有以下用例的当前状态均为 **NOT_RUN**。每个用例只有在其 WBS 阶段和真实前置依赖被批准后方可执行。

### 4.1 构建、BFF 与安全

| 用例 | 前置/操作 | 预期结果 / 留证 | 需求映射 |
|---|---|---|---|
| T-001 | 使用固定 commit 在目标 Preview 配置构建 Next.js Project，并部署独立 artifact；再验证受控回滚 | build、deployment 和 rollback 可独立复核；Rust Project 不属于 Phase 1 | FR-VC-001; AC-VC-001 |
| T-002 | 生成并扫描客户端 bundle、静态资源、source map 与可发布产物 | 无 Star 上游主机名、后端地址或可复用凭证；public 配置只包含允许的非敏感值 | FR-VC-006/008/018; AC-VC-002 |
| T-003 | 删除 Build 环境的一项必需 build-time config 后重新构建 | 构建失败并定位缺项；不能以 mock/seed 继续 | FR-VC-005; AC-VC-004 |
| T-004 | 构建 BFF 边界单测：允许方法与路径成功；非法方法、编码路径穿越、斜杠变体、未知路径被拒 | 所有分支一致执行 allowlist/规范化；留单测报告和拒绝原因 | FR-VC-007; AC-VC-003 |
| T-005 | 对写方法分别用合法同源、缺 Origin、错误 Origin 与跨站来源发请求 | 只有合法来源继续；CSRF 失败不触发 upstream | FR-VC-007; AC-VC-003 |
| T-006 | 测 cookie 名、缺失值、超长/格式非法值和上游 HTTPS/host 配置 | 不允许任意 cookie/header 冒充身份；Production HTTP/不受信任 host/带 userinfo 上游被拒 | FR-VC-007/008/017; AC-VC-003 |
| T-007 | 提交刚低于和超过既有 BFF 2,000,000 bytes 上限的 body；再测试平台 4.5MB 上限之外的请求 | BFF 对超限请求在转发前拒绝且不缓冲无界 body；大文件使用 Star 自有路径 | FR-VC-007; NFR-VC-02; AC-VC-003 |
| T-008 | 让 upstream 返回 redirect、Set-Cookie、hop-by-hop header 和 actor-scoped cache header | 自动 redirect 被关闭，意外 3xx 拒绝；Set-Cookie/hop-by-hop 不泄漏；actor-scoped response no-store | FR-VC-007/008; AC-VC-003 |
| T-009 | 在 upstream 返回错误/延迟时检查 BFF log、trace、客户端错误和 terminal 输出 | 不含 token、cookie、完整敏感 body 或凭证；只保留最小可追踪 request/correlation 元数据 | FR-VC-008/018; AC-VC-003 |
| T-010 | 令 CI typecheck 产生一个类型错误，随后运行 Preview build gate | 阻塞发布；不依赖 ignoreBuildErrors 或 advisory 门 | GAP-07; FR-VC-005; AC-VC-004 |
| T-011 | 构建生产形态时访问 Automation Debug UI/route | 本机 Python console 依赖明确不暴露或返回有解释的 disabled UI，不产生误导性 loopback 502 | FR-VC-016; GAP-08; AC-VC-006 |
| T-012 | 扫描实际部署包、依赖闭包、构建日志、错误日志和 telemetry payload | 无 secret 泄漏；生成 Node/Rust 适用 SPDX/SBOM 与逐项许可/NOTICE 结果 | FR-VC-018/019; AC-VC-001 |
| T-013 | 配置缺失/损坏服务端上游地址，及尝试从用户输入改写目标 host | 缺失或无效配置在其定义的 readiness/request 边界 fail closed；host/path 不可由用户改变，不发生 SSRF 或 silent mock | FR-VC-005/006/007; AC-VC-003/004 |

### 4.2 身份、授权、能力与服务语义

| 用例 | 前置/操作 | 预期结果 / 留证 | 需求映射 |
|---|---|---|---|
| T-014 | 用真实嵌入宿主 session 登录 Preview，读取当前用户有权限的 Project、Run、Worktree | 显示来自 Star API/Owner 的实际返回和当前授权范围；留请求与部署证据 | FR-VC-008/016/021; AC-VC-005 |
| T-015 | 使用过期/无效 session 请求受保护资源；再用有效身份但无该 Run 权限请求 | 认证失效与范围拒绝分别可见；401 失效会话，403 不降级成登录成功或重放写入 | FR-VC-008/016; AC-VC-003/005 |
| T-016 | 以用户 A 登录后修改客户端 Run/Worktree 标识为 B 的资源，再直接请求 upstream 受保护读取 | Star API/Owner 对越权范围拒绝；BFF 和前端 selection 不授予访问 | FR-VC-008/016/021; AC-VC-005 |
| T-017 | 尝试用自定义 user/role/tenant header、伪造转发头或仅靠 allowlisted egress IP 获得权限 | 身份只由已验证宿主会话建立；伪造 header/IP 不改变授权 | FR-VC-008/017; AC-VC-003/005 |
| T-018 | 在尚未接入真实 Owner/provider/runtime 的页面点击启动 Agent/Task CLI/Hook/本地 Worktree 操作 | 明确 unavailable 和所需 Star 本地 Runtime；无进程、mock 成功、假回执或业务副作用 | FR-VC-013/016; AC-VC-005/006 |
| T-019 | 在 Star API 不可达、授权服务不可用和 capability/profile 缺失三种情况下打开 Run tabs | 显示 unavailable/unknown，写能力 fail closed；不使用缓存授权或 seed/mocks 隐藏故障 | FR-VC-003/016/021; AC-VC-005/006/013 |

### 4.3 Cron 与 Schedule recovery

仅当存在经过核实的 Star Schedule intake 和 Owner fixture 后，测试 Cron 场景。每一情形都检查 Star owner 持久状态、回执、审计和副作用，而不是只看函数 HTTP 码。

| 用例 | 注入/步骤 | 预期结果 / 留证 | 需求映射 |
|---|---|---|---|
| T-020 | 故意让一个 due 时间窗没有 Cron 请求到达；确认该窗无函数执行记录；在下一次唤醒扫描 | Star 持久 due work 被后续扫描补齐；同一逻辑 occurrence 只有一个 Owner receipt | FR-VC-014/015; NFR-VC-07 |
| T-021 | 令 Cron invocation 超时或返回失败，并观察平台是否自动重试；再发后续唤醒 | 该失败 invocation 不依赖平台重试；后续 Owner reconciliation 可以查找未完成工作，保持幂等 | FR-VC-014; NFR-VC-07 |
| T-022 | 对同一 occurrence 发送重复和迟到请求 | Star Owner 幂等去重，单一业务事实/执行需求/receipt；迟到输入进入对账而非重复创建 | FR-VC-014/015; AC-VC-012 |
| T-023 | 保持一轮触发处理跨越下一个计划间隔，再让下一轮并发到达 | 允许出现重叠，但 Owner 锁/租约 fencing 与幂等边界避免双重执行事实；Vercel handler 不持有业务锁 | FR-VC-014; NFR-VC-07 |
| T-024 | 分别在首次 trigger、retry、resume 前撤销固化创建者 run_as_actor_id 的 Project/Run 权限或 execution capability | 每一入口实时重新授权并 fail closed；写审计；不能用 Rule 创建时授权缓存继续执行 | FR-VC-014; AC-VC-005 |
| T-025 | 令授权目录不可用、run-as 身份缺失、权限事实不完整或 RunInfrastructureBinding 不可解析 | 不接受新的执行需求、不预留容量、不启动 executor；记录阻断原因 | FR-VC-014/015/016; AC-VC-005/006 |
| T-026 | 在隔离环境切换到目标部署回滚；核查其精确 Cron 定义和项目 Disable Cron Jobs 设置，再和 Star Schedule 状态对账 | 回滚后定义与目标部署一致，项目禁用状态保留；Star owner 对账持久工作，不只验证“存在一个 Cron” | FR-VC-014; AC-VC-001 |
| T-027 | 让 Owner Outbox/consumer 暂时不可达或 receipt 延迟，再重复唤醒 | Vercel handler 不本地持久化/消费；Owner 恢复后以原幂等身份完成并返回可查询的持久状态 | FR-VC-014/015; AC-VC-012 |

### 4.4 Rust Runtime VCD-2 可行性（全部隔离）

| 用例 | 前置/操作 | 预期结果 / 留证 | 需求映射 |
|---|---|---|---|
| T-028 | 在目标账户/套餐构建最小 Rust handler，验证工具链最低 Rust 1.99.1 和 edition 2021 | 保留实际构建日志、工具链和目标计划；低于 MSRV 或 workspace lint 被放宽时失败 | FR-VC-002/004; NFR-VC-08; AC-VC-007; GAP-03 |
| T-029 | 比较 SRS 指定的构建形态 A 与 B；验证至少一个候选可从 Vercel 构建并访问仓内 crates/star-api-rest | 不复制 domain logic；记录上传根、manifest、产物与失败证据；未通过仍关闭 Phase 2 | FR-VC-002; AC-VC-007; GAP-10 |
| T-030 | 对最小 handler 和代表性薄 adapter 分别测量每个实际部署函数的 release 依赖包 | 记录包清单/size；超出保守 250MB 则阻断 Rust 部署；不以 workspace crate 总数推算 | FR-VC-004; NFR-VC-03; AC-VC-011; GAP-01 |
| T-031 | 注入 in-memory repository、进程 EventBus、star-taskqueue 或进程内事实 cache 的配置 | 启动自检 fail closed；保存配置和启动证据 | FR-VC-003; AC-VC-008 |
| T-032 | 在隔离 endpoint 记录冷启动、首字节、p95、峰值 RSS、并发、duration 与目标 region | 实测与目标套餐绑定；只按 SRS 已有阈值判定；unknown runtime entitlement 保持 UNKNOWN | NFR-VC-01/04/05/06; AC-VC-011; GAP-11 |
| T-033 | 测试请求/响应载荷上限、请求超时/取消和平台强制终止行为 | 不超过 SRS 4.5MB；无后台函数内长轮询；超时不被误报为成功 | NFR-VC-01/02; GAP-11 |
| T-034 | 查阅官方 Rust Runtime feature table，并分别实测 streaming/WebSocket（若产品存在实际 Rust handler 需求） | 逐项标注官方证据、实测、UNKNOWN；不得从通用 Functions WebSocket GA 外推 Rust 支持；PTY/Canvas WSS 仍在 Star | FR-VC-013; GAP-02/09/11 |
| T-035 | 检查 Rust 函数日志、请求指标、回滚和新部署恢复；与同账户/计划绑定 | 未支持项记录 UNKNOWN；发布失败/回滚不改变 Owner 事实或启用未获证功能 | FR-VC-018/020; NFR-VC-04/05; GAP-09/11 |
| T-036 | 检查真实 runtime 上函数内启动 DDL、worker loop、queue、迁移或业务 cache 的尝试 | 设计/启动门拒绝；数据库迁移仅由独立 CI/批准的 Star migrator 执行 | FR-VC-003/011/015; AC-VC-008/010 |

### 4.5 Owner-backed VCD-3 条件测试

以下仅在 VCD-2 PASS、WLD-0/WLD-6 已满足且真实 Star Owner/API contract 确认后可执行。否则这些用例仍为 NOT_RUN。

| 用例 | 前置/操作 | 预期结果 / 留证 | 需求映射 |
|---|---|---|---|
| T-037 | 经实际 Star Owner 做一笔授权写入，记录事务和持久幂等 receipt | Owner 负责授权与持久事实；没有函数侧 repo/EventBus/cache | FR-VC-003/015; AC-VC-008 |
| T-038 | 复用数据库连接池，以两个独立租户执行并发事务；各事务依次 SET LOCAL、业务语句、提交/回滚 | 租户数据互不可见；连接复用后没有上下文串号；session-level SET 不存在 | FR-VC-009/010/012; AC-VC-009; GAP-04 |
| T-039 | 扫描函数产物与请求路径，检查 DDL、schema migration 和 database role grants | 函数无 DDL 权限/无运行期迁移；独立迁移工作成功且有独立记录 | FR-VC-009/011; AC-VC-010 |
| T-040 | 事务提交后追踪 Owner transactional Outbox 到 Star 自有消费者、处理结果和可查询 receipt | owner-side 消费、幂等和审计闭环；函数本身不循环消费 | FR-VC-015; AC-VC-012 |
| T-041 | 在 Owner 已接收但 HTTP response 丢失时，以原幂等键查询，并尝试重放 | 状态先为 unknown；同一 Owner 的原 key 得到最终回执；不得生成重复副作用 | FR-VC-007/015; AC-VC-012 |
| T-042 | 复核任何新增表/迁移、RLS 类、owner、API endpoint 或授权范围 | 未经 W/T/M、RLS、DDD/WBS 审核的改动不得部署；不存在第二数据 Owner | FR-VC-009/010/011; GAP-04/06 |

### 4.6 Preview 隔离、发布与运营

| 用例 | 前置/操作 | 预期结果 / 留证 | 需求映射 |
|---|---|---|---|
| T-043 | 在隔离 Preview 中尝试读取生产资源、创建/修改 Run/Task/Schedule、写 Owner、产生 Outbox 或调用 Cron；将 production 目标指向拒绝记录 egress 的测试拦截器，不提供生产凭证，并通过只读审计核对无生产请求/副作用 | Preview 无生产 secret/data/Owner side effect；生产持久状态和 Outbox 不变；禁止 Promotion | FR-VC-021; AC-VC-013 |
| T-044 | 在隔离 promotion-gate 测试项目/平台模拟中，以无授权 actor 和批准 actor 分别请求 Production Promotion | 只有受保护 actor 可获准；Promotion 的身份、commit、artifact 和审计记录可复核。实际生产发布不属于此用例授权 | FR-VC-021; AC-VC-013 |
| T-045 | 模拟运行时函数失败、上游不可达、平台不可用及不明写入结果 | UI 不展示假成功；明确不可用/unknown，写入通过原 Owner/key 恢复 | FR-VC-003/016; AC-VC-005/006 |
| T-046 | 在隔离目标 Project/Preview 回滚到一个已知 artifact，并核对 Active Cron 定义与 Owner schedule state；Production 只可在单独授权的维护窗口执行 | 回滚版本可识别；Cron 精确匹配目标部署且 disabled setting 持续；Star business facts 不反向覆盖 | FR-VC-001/014/018; AC-VC-001 |
| T-047 | 检查 OTLP/平台 trace 与 Star Owner receipt 关联，并触发已批准的成本告警配置 | Telemetry 不含 secret/过量个人数据；部署健康与业务完成区分；告警阈值按批准配置实际触发 | FR-VC-020; AC-VC-001; NFR-VC-04 |
| T-048 | 审查实际 Node 与 Rust 供应链部署闭包，包括传递依赖、二进制、安装器/镜像、许可证和 NOTICE | 有 SPDX/SBOM；每项许可义务有处置记录；未决限制许可为 0；完整闭包而非只看主依赖许可证 | FR-VC-019; AC-VC-001 |

### 4.7 Star-owned Gateway 与 chat SSE 长连接集成

T-049 当前状态为 **NOT_RUN**。Star Gateway 的浏览器凭证握手方式、允许/拒绝的 Preview Origin 判定契约尚未定义；chat SSE 的实际路由也须由 canonical SRS/BD/DD 固定（SRS 允许 Next route passthrough）。这些均为执行前置门：只有 canonical SRS/BD/DD 记录了真实的 Star-authorized Gateway 握手、各 Gateway 通道的 Origin 校验、chat SSE 的路由及其适用的跨站防护、当前 Project/Run/capability 授权、撤权行为，以及各通道可观测的数据流和生命周期契约后，T-049 才具备执行资格。本测试设计不选择或假设握手、Origin 策略、通道路由或报文协议；缺少任一契约时，所有相应检查（包括 Origin 负向检查）均不可执行，T-049 保持 NOT_RUN，VCD-0 保持 OPEN。契约完成后，Origin/跨站防护负向检查是必测项，不得以条件句跳过：每个 Gateway 浏览器握手须验证获准 Origin 可用、明确不获准的 Origin 被拒；chat SSE 须按批准路由验证其 Origin/跨站防护，若设计没有不获准 Origin 的拒绝规则，则必须记录并测试经批准的替代跨站防护，不能默默跳过负向检查。若契约未定义可判定的拒绝情形或等效防护，前置门仍未满足。不得将可复用 bearer、cookie 或连接凭证写入 URL、浏览器存储、日志、trace、terminal 或测试证据；证据须脱敏。本用例仅使用隔离且无生产副作用的 fixture，不覆盖 remote file-browser，也不启用 Vercel 本地 Worktree 文件系统；后者继续由 T-018 验证 fail closed。

| 用例 | 前置/操作 | 预期结果 / 留证 | 需求映射 |
|---|---|---|---|
| T-049 | 满足上述握手、Origin、授权及协议前置门后，对下方矩阵列出的五种浏览器连接逐一执行：从获准 Preview Origin 以当前获准身份，经 canonical SRS/BD/DD 指定的通道建立连接并观察隔离、无副作用 fixture 数据；四个执行面 Gateway 通道经 Star Gateway，chat SSE 按批准路由（包括 SRS 允许的 Next route passthrough）验证；逐通道尝试缺失/无效身份及伪造 actor/Run header；按 Gateway 契约对每个 Gateway 浏览器握手执行获准 Origin 正向与明确不获准 Origin 强制拒绝检查，并按 chat SSE 路由契约测试 Origin 拒绝或批准的等效跨站防护；连接建立后撤销当前授权并尝试继续收发及重连；令 Star Gateway 暂不可达，再恢复 Gateway 和明确授权，以新鲜 session 经同一已记录握手重连并重复各 Gateway 通道的正向断言；chat SSE 按其批准路由重复相应断言。记录 Preview deployment、Run、逐通道授权与 Origin/防护决定、脱敏浏览器网络证据、连接关联 ID、Gateway ingress/egress/lifecycle audit，并对照 Vercel Route Handler trace。 | 四个 Gateway 通道由 Star-owned Gateway 承载，chat SSE 严格遵循批准路由；每次初始建连和重连均按 Star 当前 Project/Run/capability 授权结果判定，actor/Run header 不构成身份依据；证据不得显示 Vercel handler 持有或代理 PTY/noVNC/ARG/Canvas 实时会话。每个通道均观察到已记录契约定义的正向 event/frame/heartbeat；契约定义为双向的 WebSocket 按其规定完成一次安全 round trip，chat SSE 收到并消费对应 fixture event。获准 Origin 必须按契约成功；明确不获准 Origin 必须被拒绝。Gateway Origin 负向项不得跳过；chat SSE 的 Origin/跨站防护负向项也不得跳过，若无 Origin 拒绝策略则须按设计测试已批准的等效防护。只使用契约已规定的 heartbeat/lifecycle 目标；若握手、路由、Origin/等效防护判定、正向数据事件、round trip 或生命周期目标未定义，则 T-049 保持 NOT_RUN，不添加时长或延迟阈值。缺失/无效身份及伪造 actor/Run header 必须被拒绝；撤权后活动连接关闭，或在任何后续受保护数据/操作释放前被拒绝，旧授权不得用于重连。Gateway 不可达时 UI 明示不可用且不得回退到 Vercel handler 或显示假连接成功。恢复后须经新鲜授权并重复逐通道正向断言；本用例不触发业务命令或副作用，因此不对“无重复副作用”作结论。留存脱敏的正向、身份拒绝、Origin/跨站防护拒绝、撤权、不可用和恢复证据；用例完成前保持 NOT_RUN。 | FR-VC-013（terminal PTY/session、noVNC、ARG、Canvas realtime、chat SSE 路由边界）；FR-VC-008; AC-VC-005/006 |

| 浏览器通道/数据流 | 正向数据流断言 | 身份与 Origin 安全断言 | 撤权、不可用及恢复断言 | 追踪与证据 |
|---|---|---|---|---|
| Terminal PTY/session WebSocket | 接收一条契约定义的隔离 fixture event/frame/heartbeat；若契约定义双向操作，完成一次安全 round trip；不执行业务命令 | 按当前 Project/Run/capability 授权；缺失/无效身份及伪造 actor/Run header 拒绝；获准 Origin 成功、契约明确不获准 Origin 必须拒绝 | 撤权后关闭或阻止后续受保护数据；Gateway 故障时显式不可用；恢复后用新鲜授权重新握手并重做正向断言 | 脱敏连接关联 ID、Gateway ingress/egress/lifecycle audit、Origin/授权决定及 Vercel Route Handler trace |
| noVNC 桌面会话 | 接收一条契约定义的隔离桌面 frame/event/heartbeat；不推断或规定握手、编码、控制报文或桌面操作语义 | 按当前 Project/Run/capability 授权；缺失/无效身份及伪造 actor/Run header 拒绝；获准 Origin 成功、契约明确不获准 Origin 必须拒绝 | 撤权后关闭或阻止后续受保护桌面数据；Gateway 故障时显式不可用；恢复后用新鲜授权重新握手并重做正向断言 | 脱敏 noVNC 会话关联 ID、Gateway ingress/egress/lifecycle audit、Origin/授权决定及 Vercel Route Handler trace |
| ARG WebSocket | 接收一条契约定义的隔离 fixture event/frame/heartbeat；若契约定义双向操作，完成一次安全 round trip | 按当前 Project/Run/capability 授权；缺失/无效身份及伪造 actor/Run header 拒绝；获准 Origin 成功、契约明确不获准 Origin 必须拒绝 | 撤权后关闭或阻止后续受保护数据；Gateway 故障时显式不可用；恢复后用新鲜授权重新握手并重做正向断言 | 脱敏连接关联 ID、Gateway ingress/egress/lifecycle audit、Origin/授权决定及 Vercel Route Handler trace |
| Canvas realtime WebSocket/WSS | 接收一条契约定义的隔离 fixture event/frame/heartbeat；若契约定义双向同步，完成一次安全 round trip；不写入生产 Canvas 事实 | 按当前 Project/Run/capability 授权；缺失/无效身份及伪造 actor/Run header 拒绝；获准 Origin 成功、契约明确不获准 Origin 必须拒绝 | 撤权后关闭或阻止后续受保护数据；Gateway 故障时显式不可用；恢复后用新鲜授权重新握手并重做正向断言 | 脱敏连接关联 ID、Gateway ingress/egress/lifecycle audit、Origin/授权决定及 Vercel Route Handler trace |
| Chat SSE（按批准路由；SRS 允许 Next route passthrough） | 消费一条契约定义的隔离 fixture event；保持单向流语义，不要求 WebSocket round trip | 按当前 Project/Run/capability 授权；缺失/无效身份及伪造 actor/Run header 拒绝；获准 Origin 成功；明确拒绝 Origin 必须拒绝，或测试设计批准的等效跨站防护 | 撤权后停止受保护事件交付；按批准路由验证上游不可达时显式不可用；恢复后用新鲜授权重新连接并重做正向断言 | 脱敏流关联 ID、批准路由/Origin/授权决定、Gateway audit（若适用）及 Vercel Route Handler trace |

以上矩阵中的握手、Origin 规则、数据格式和生命周期目标均必须来自批准的 Gateway 契约；矩阵不替代契约，也不凭空补出 wire-level 细节。任一协议契约缺失、获准/不获准 Origin 无法确定，或必需拒绝行为不可观察时，相关项及 T-049 整体继续 NOT_RUN，VCD-0 继续 OPEN。

### 4.8 Production Google OAuth（FR-VC-022 / AC-VC-014）

以下用例均保持 NOT_RUN；本地编译或 Vercel build 不能代替 hosted OAuth、Owner/RLS 或 Preview 隔离验收。

| Test | 目的 / 断言 | 证据 | 状态 |
|---|---|---|---|
| T-050 | 在独立验收/Preview Vercel Project 以 Root Directory vercel-auth-api 构建；路径依赖可读取，Rust 1.99.1/runtime build 成功，release function package 不超过当前保守上限；不得把该 deployment 直接接到 Production alias。 | Vercel build/deployment ID、toolchain、artifact size、配置 revision、alias 配置 | NOT_RUN |
| T-051 | 只读核对用户指定 Web client 的 Authorized JavaScript origins 精确包含 https://star-ca.vercel.app；用户称已填好，若已匹配不得重复修改。该检查不要求 Production GIS 登录开放。 | 当前 Console 客户端详情证据；只有确认不匹配后才记录获批修改 | NOT_RUN |
| T-052 | 在隔离验收/Preview 环境中用正确 audience/有效 ID token 验证 Google JWKS，创建或读取个人 tenant membership 并返回 Star session；错误签名、过期、错误 audience、未验证 email 均拒绝且不创建授权事实；不向 Production 发起登录。 | 脱敏 API 记录、验收 Owner transaction/RLS 证据、环境 fingerprint | NOT_RUN |
| T-053 | 在隔离验收/Preview 环境检查 /api/v1/auth/me 的当前 membership id 与 generation；撤销成员关系后旧 Star JWT 立即失败；Production 端点在发布门通过前拒绝认证。 | owner-backed 正负请求、DB transaction evidence、Production deny evidence | NOT_RUN |
| T-054 | Next.js 只将 auth 与 admin-status 路径重写到 auth API origin；其它 API 只去 Star API origin；Vercel 环境缺上游时不走 loopback，任一环境配置 client ID 却没有该环境 auth origin 时构建失败。 | 构建日志、路由请求记录、负向配置构建 | NOT_RUN |
| T-055 | Preview 使用与 Production 不同的数据库身份/branch、app role、credentials、Google client、JWT key/issuer/audience；来自 Preview 的登录或写入不能触达 Production 数据。仅更换 URL credential 或配置 scope 不足以证明隔离。 | Preview/Production deployment IDs、脱敏数据库身份与 migration fingerprints、角色属性、JWT/client 配置指纹、DB/RLS 与网络拒绝证据 | NOT_RUN |
| T-056 | `STAR_GOOGLE_OAUTH_ENABLED` 缺失、false 或非法值时，auth function 不读取 DB/JWT/Google secrets、不连接数据库，只提供 healthz；已由 Vercel 映射到该 function 的 auth/admin 请求返回 503。仅精确值 `true` 才允许 mount router。此测试不把通用 `/api/v1/:path*` Star API rewrite 视为 auth fallback；其 Owner current authorization 由 T-059/T-070 验证。启用后缺少任一必要配置时 function 不服务请求。日志不含 token、PEM、数据库 URL、Google subject/email。 | function 路由级 HTTP 负向矩阵、开关表驱动测试、missing-env 日志扫描 | NOT_RUN |
| T-057 | 在隔离验收 DB 用两个并发首次登录及同一 issuer+sub 的邮箱变更重试；确认只建立一个 Star user、一个稳定 personal/home tenant 与 owner membership，email 不作身份键，提交响应丢失可安全重试。 | 并发 owner transaction 记录、数据库唯一性/幂等收据、脱敏 HTTP 记录、验收 DB fingerprint | NOT_RUN |
| T-058 | 在隔离验收环境验证活动 tenant owner/admin 创建 team tenant 和一次性邀请、recipient preview/接受/撤销、用户 tenant 切换；普通用户无权创建邀请，邮箱域相同不自动入组，邀请绑定已验证邮箱、role、expiry、token hash 并单次消费。 | Owner 授权矩阵、邀请 DB 只存 hash 的证据、API/真实浏览器流程与负向结果 | NOT_RUN |
| T-059 | 在隔离验收环境对所有受保护 Identity/Tenant API，在 membership revoke/suspend/generation 变更后用旧 JWT 请求；伪造 user/actor/tenant/role/generation、Owner timeout 或授权事实不完整均必须拒绝。 | 旧/新 session 对照、owner currentness receipt、故障注入与审计记录 | NOT_RUN |
| T-060 | 对全部 actor/tenant 关系持有数据库对象构建 100% inventory：表、视图、函数、触发器、外键、索引、role/grant 与 RLS policy 逐项列出 canonical owner、W/T/M、actor/tenant/project scope、可信事务上下文、审计/retention 和负向测试 ID。在 schema/migration fingerprint 与 Production 一致的隔离验收 DB，以真实 app least-privilege role（非 superuser、非 BYPASSRLS）验证 CRUD、FORCE RLS、跨 tenant FK 与连接池交替；Production 仅读取 role/policy/grant catalog 并执行显式 rollback 的无残留探针。 | 含数据库目录总量/覆盖率的 schema inventory、migration fingerprint、role/grant attributes、隔离 DB SQL 结果、Production catalog 与 rollback 证据 | NOT_RUN |
| T-061 | 在隔离验收环境用 active tenant membership 尝试访问另一 Project、Repository、Lane、Run、Runtime；证明 tenant role 不产生 Project/Repository 或 execution permission，Project owner current authorization 独立裁决，platform operator grant 也独立于 email/tenant-admin。 | Project owner 当前授权 receipt、跨域正负请求、platform grant 审计事实 | NOT_RUN |
| T-062 | Actor A 的 user-global Memory/Context 存于 personal/home-tenant anchor；Actor B、团队 tenant membership、切换 tenant 或 JWT snapshot 不得读取；Actor A 在其他 tenant/Task/Runtime 使用时仍须逐次校验 actor/source/target owner 和显式 transfer consent。 | 隔离真实 Owner 的 actor/tenant fixture、授权与撤权 receipt、Memory/Context 负向读写和转移记录 | NOT_RUN |
| T-063 | 对 100% scope inventory 中所有 user/tenant API、对象/附件、list/detail/search/export、异步消费者、通知、cache、event/outbox/realtime 与 backup/restore 路径，尝试跨 tenant/actor 读写、枚举和重放；未知 scope、缺 owner receipt、过期授权或 scope 不完整 fail closed，且不泄漏对象是否存在。 | API/data-surface inventory、消费者/对象/缓存/事件 key 检查、跨 scope 请求与日志/指标脱敏结果 | NOT_RUN |
| T-064 | 在隔离验收 DB 对历史固定 Google tenant、旧 Google JWT、邮箱派生管理员和既有身份数据执行迁移预演；未知/重复/冲突映射、迁移超时或回滚时不得自动建立 membership/admin，必须保留数据并提供可审计阻断；Production 迁移单独审批且不得由 function 执行。 | 脱敏 migration plan/diff、前后 fingerprint、冲突/回滚报告和审批身份 | NOT_RUN |
| T-065 | 在双 actor/tenant 的隔离验收环境验证 Preview/Production 配置与数据分离；在发布门通过前 Production login 与 tenant-backed API 必须 fail-closed，跨环境 token/读写全部拒绝。Production 与 Preview 使用不同数据库实例/branch、DB/role/credential、Google client、JWT pair/issuer/audience，测试不创建持久 Production actor/tenant。 | deployment IDs、脱敏 DB identity/schema fingerprint、role attributes、environment config fingerprint（不含值）、Preview E2E、Production deny/cross-environment 拒绝证据 | NOT_RUN |
| T-066 | 对正常、拒绝、故障、重试、邀请和迁移路径检查应用日志、trace、错误与审计；不得输出 Google ID token、Star JWT、邀请原 token、PEM/database URL、或不必要的 verified email/subject/敏感 payload。 | 脱敏日志扫描报告、失败路径样本、日志保留/访问角色证据 | NOT_RUN |
| T-067 | 在 AC-VC-014/015 PASS 前尝试通过 Production UI、auth function 与尚未验收的 tenant-backed Star API 直接访问 OAuth/tenant 数据；auth/admin 路径由 Production switch 关闭，tenant API 必须由对应 Owner 拒绝缺失、无效、Preview 签发、陈旧或已撤销的身份/scope，并且不得因登录成功而绕过未通过的 tenant 发布门。不得把 auth function 的 503 作为通用 API 已关闭的证据；不属于 tenant 数据面的既有 API 仍按其独立 Owner 授权检查。Production 目标只完成只读配置/RLS 元数据检查与显式 rollback probe，事务结束后不存在测试 actor、tenant、membership 或业务行；证据归档并通过发布审查后才允许显式启用。 | Production same-origin/direct-upstream deny requests、cross-environment token rejection、switch/config fingerprint、DB before/after fingerprints、rollback proof、release-gate evidence bundle | NOT_RUN |
| T-068 | 建立用户/租户 lifecycle transition register，核对用户创建/暂停/关闭与恢复、Google identity link/unlink、可变 profile、personal/home anchor、team tenant create/rename/suspend/reactivate/transfer/close、owner/admin/member role/status/generation、invitation create/preview/accept/revoke/expire/replay、session issue/select/logout/revoke/currentness、platform grant 与 legacy migration。每个状态转移列明 canonical owner、调用者授权、幂等/并发、撤权、审计/retention、故障恢复与测试；未定义/未实现或无 owner 的转移明确标成不支持、保持未暴露并 fail closed，不能被报告为已完成的用户/租户生命周期。 | 完整转移矩阵、SRS/WBS/source/route 对照、owner transaction receipt、正负 API/HTTP 测试、未支持路径拒绝证据 | NOT_RUN |
| T-069 | 对全产品 user/actor/tenant 数据面做源码到存储的 100% reconciliation：从 Cargo workspace/domain owner crates、REST/BFF/gRPC/MCP/CLI/Tauri/WS/SSE routers/handlers、DB catalogs/migrations/roles/grants/RLS、对象/附件/制品、搜索/索引、缓存、异步 Inbox/Outbox/consumer/Schedule、realtime/websocket、Secrets/API keys、日志/通知/BI、导入导出与 backup/restore 逐项发现并登记；至少覆盖 Identity/Tenant、Project/Repository、Lane/Worktree/Branch/Task/Run/Runtime、Agent/Harness/CLI/GUI/VM、Memory/Context、Canvas/Workflow/协作、Team/Settings/Plugin/MCP/Integration。每条记录 owner、principal/scope、当前授权/撤权路径、W/T/M、读写/枚举/传输入口、留存、负向测试与上线状态；没有数据面的域也须给出源码依据，任何未知、遗漏或未归属项保持 AC-VC-015 OPEN。 | 可审查并随源代码版本固定的覆盖清单、发现源数量与逐项 ID、owner currentness receipts、跨域/跨 actor/tenant 测试、未知项为零的审查记录 | NOT_RUN |
| T-070 | 在真实 Preview deployment 对 100% API 方法/路径运行同源路由矩阵，并对每个 upstream 做 direct-origin 对照：根据当前 Next.js rewrites 与 Vercel `routes` 记录实际 destination/function/Owner，不只读配置文件。验证 auth/admin 到 auth function，通用 `/api/v1/:path*` 到 Star API；开关缺失/false/非法时 auth function 仅 healthz 可用；每个 tenant-backed Star API 在 missing/stale/revoked session、tenant scope、membership generation 或 Owner receipt 下由其 canonical Owner 独立拒绝；未支持/无 owner 的 route 不得落入通用 handler、匿名 upstream 或其他租户。正向请求只能在隔离验收数据与完整授权下成功。 | 源代码版本固定的完整 method/path→rewrite→Vercel route→Owner 矩阵、Preview browser/network traces、direct-upstream 与 same-origin 正负请求、Owner currentness receipts；未知 route 为零 | NOT_RUN |

| T-071 | In isolated Preview acceptance PostgreSQL, use real account/profile and identity APIs/browser flows to update profile, link a verified identity, reject duplicate links and unlinking the last credential, then suspend/reactivate/close the account. Attempt cancel-close with old session, missing/stale owner receipts, wrong Google subject or stale account generation and assert fail-closed; require fresh Google proof plus live Identity-owner identity/account/close-generation revalidation and CAS, then fresh no-op/safe-cancel receipts to cancel. Verify cancel restores active status and permits fresh authentication while every old credential/session remains invalid. Start another close and assert cancel fails after an irreversible disposition receipt. | Profile/account/identity owner facts and audit are durable; generation changes invalidate every accepted credential; close remains soft/no-purge until all resource-owner receipts and retention conditions pass; cancel is generation-bound and requires proof/owner revalidation/receipts before irreversible disposition. Save browser/network trace, request IDs, DB before/after state, receipts and redacted audit. | FR-GTA-014; AC-GTA-14; AC-VC-015 | NOT_RUN |
| T-072 | In isolated Preview acceptance PostgreSQL, exercise team tenant rename, suspend/reactivate, consented ownership transfer, close and cancel-close through real API/browser paths. Race transfer, close and cancel-close against stale-generation writes; attempt transfer/close of the personal/home tenant. For cancel-close, reject the old tenant-local session and require fresh Google proof plus live revalidation that the actor remains current owner. | Transfer requires successor acceptance and leaves one active owner; stale writes fail; sessions/memberships are invalidated as specified; team close stays soft and blocks purge until dependent resource reconciliation and retention receipts exist; cancel requires fresh proof, live owner authorization and fresh no-op/safe-cancel receipts for the same generation and fails after irreversible disposition. Capture owner receipts, concurrent outcomes, DB state and audit. | FR-GTA-015; AC-GTA-15; AC-VC-015 | NOT_RUN |
| T-073 | In isolated Preview acceptance PostgreSQL, use separate owner/admin/member actors to self-leave, remove a member, and assign/change/revoke owner/admin/member roles; issue concurrent requests to remove/demote the sole remaining owner and cross-tenant role changes. | Last-owner invariant holds under concurrency; role/membership changes are atomic, audited and generation-bumped; stale credentials reject and cross-tenant/over-privileged mutations fail. Capture SQL state, API/browser traces, audit and conflict responses. | FR-GTA-016; AC-GTA-16; AC-VC-015 | NOT_RUN |
| T-074 | Inventory every credential provider accepted by tenant-backed routes and channels, then use real credentials in isolated PostgreSQL/API/browser acceptance to test active access and denial after account suspension/closure, membership/tenant revoke or generation change, expiry, scope mismatch, and Owner/provider outage. Include protected WebSocket/SSE and unattended trigger/retry/resume routes where they exist. | Every inventoried route performs request-time currentness before data/read or mutation; unknown providers and unknown currentness fail closed; revoked sessions receive no later stream/action. Missing route/provider fixtures are NOT_RUN, not inferred PASS. Save route/provider matrix, traces, owner receipts and negative results. | FR-GTA-017; AC-GTA-17; AC-VC-015 | NOT_RUN |
| T-075 | In isolated Preview acceptance PostgreSQL, grant and revoke a narrow, expiring platform grant through its separate control/API/browser authority; test tenant owner/admin, member, matching email/domain and tenant role attempts, expiry, stale credential, authority outage and concurrent revoke/renew. | Only the independent grant authority can change grants; grant/revoke decisions are scoped, reasoned, generation-bumped and audited; revocation invalidates every accepted actor credential; tenant membership/role remains unchanged; no Production grant is created. | FR-GTA-018; AC-GTA-18; AC-VC-015 | NOT_RUN |

Traceability: FR-VC-022 → AC-VC-014 → T-050..T-056; FR-VC-023 → AC-VC-015 → T-057..T-075 plus AC-GTA-01..18. T-068 is only a transition register; T-071..T-075 are executable lifecycle behavior cases. Tests run only in isolated acceptance/Preview and by non-mutating or rolled-back Production probes; no Production login is needed to pass the gates. No test is marked passed by this design update.

## 5. AC 与 SRS FR 全量追踪

### 5.1 Acceptance Criteria

| SRS acceptance | 测试用例 | 当前状态 |
|---|---|---|
| AC-VC-001 | T-001, T-046, T-047, T-048 | NOT_RUN |
| AC-VC-002 | T-002 | NOT_RUN |
| AC-VC-003 | T-004..T-009, T-013, T-015, T-017 | NOT_RUN |
| AC-VC-004 | T-003, T-010, T-013 | NOT_RUN |
| AC-VC-005 | T-014..T-017, T-019, T-024..T-025, T-049 | NOT_RUN |
| AC-VC-006 | T-011, T-018..T-019, T-045, T-049 | NOT_RUN |
| AC-VC-007 | T-028..T-030 | NOT_RUN |
| AC-VC-008 | T-031, T-036..T-037 | NOT_RUN |
| AC-VC-009 | T-038, T-042 | NOT_RUN |
| AC-VC-010 | T-039 | NOT_RUN |
| AC-VC-011 | T-030, T-032 | NOT_RUN |
| AC-VC-012 | T-022, T-027, T-040..T-041 | NOT_RUN |
| AC-VC-013 | T-043..T-044 | NOT_RUN |
| AC-VC-014 | T-050..T-056 | NOT_RUN |
| AC-VC-015 | T-057..T-075 plus AC-GTA-01..18 | NOT_RUN |

### 5.2 Functional Requirements

| SRS requirement | Test coverage |
|---|---|
| FR-VC-001 | T-001, T-046 |
| FR-VC-002 | T-028..T-029 |
| FR-VC-003 | T-019, T-031, T-036..T-037, T-045 |
| FR-VC-004 | T-028, T-030 |
| FR-VC-005 | T-003, T-010, T-013 |
| FR-VC-006 | T-002, T-013 |
| FR-VC-007 | T-004..T-008, T-041 |
| FR-VC-008 | T-002, T-006, T-009, T-014..T-015, T-049 |
| FR-VC-009 | T-038..T-039, T-042 |
| FR-VC-010 | T-038, T-042 |
| FR-VC-011 | T-036, T-039 |
| FR-VC-012 | T-038 |
| FR-VC-013 | T-018, T-034, T-049 (terminal PTY/session, noVNC, ARG, Canvas realtime; chat SSE route boundary) |
| FR-VC-014 | T-020..T-027 |
| FR-VC-015 | T-022, T-027, T-036..T-041 |
| FR-VC-016 | T-011, T-014..T-019, T-045 |
| FR-VC-017 | T-006, T-017 |
| FR-VC-018 | T-002, T-009, T-012, T-035, T-046 |
| FR-VC-019 | T-012, T-048 |
| FR-VC-020 | T-035, T-047 |
| FR-VC-021 | T-014..T-016, T-019, T-043..T-044 |
| FR-VC-022 | T-050..T-056 |
| FR-VC-023 | T-057..T-075 plus AC-GTA-01..18 |

## 6. NFR and GAP closure matrix

### 6.1 Non-functional requirements

| SRS NFR | Evidence required | Test |
|---|---|---|
| NFR-VC-01 | Target Runtime p95 below SRS threshold; proven maxDuration; no function long-poll | T-032..T-033 |
| NFR-VC-02 | Request/response ≤ 4.5MB and BFF enforced body bound | T-007 |
| NFR-VC-03 | Actual Rust function package within conservative 250MB budget | T-030 |
| NFR-VC-04 | Actual instance entitlement, RSS, concurrency and cost recorded; no assumed Rust budget | T-032, T-047 |
| NFR-VC-05 | Verified region and data residency/network compatibility recorded | T-032 |
| NFR-VC-06 | Cold-start distribution measured and returned to SRS before assigning a target | T-032 |
| NFR-VC-07 | No SLA scheduling claim; Star owner recovery behavior proven under Cron failure modes | T-020..T-027 |
| NFR-VC-08 | Rust 1.99.1/edition/lints supported without weakening workspace safety | T-028 |

### 6.2 Known gaps

| SRS gap | Resolution evidence | Test / status |
|---|---|---|
| GAP-01 | Per-handler real dependency closure and deployed package size | T-030; NOT_RUN |
| GAP-02 | Separate general Functions GA from Rust streaming/WebSocket support | T-034; UNKNOWN until proof |
| GAP-03 | Actual Vercel builder supports Rust MSRV 1.99.1 | T-028; NOT_RUN |
| GAP-04 | Hosted PG and transaction pooling preserve all approved RLS behavior | T-038/T-042; NOT_RUN |
| GAP-05 | Next.js 16, TypeScript 7.0.2, Monaco/Three build behavior and duration | T-001; NOT_RUN |
| GAP-06 | Verify PostgreSQL Marketplace/vendor facts from official provider sources | T-038/T-042 plus source review; NOT_RUN |
| GAP-07 | Blocking typecheck and build behavior after existing type errors are resolved | T-010; NOT_RUN |
| GAP-08 | Local Python debug dependency is absent/disabled in hosted production shape | T-011; NOT_RUN |
| GAP-09 | Rust Runtime Beta lifecycle and capability support remain unknown until official update or account test | T-034/T-035; UNKNOWN |
| GAP-10 | Compare approved Cargo build-root candidates and prove access to actual domain crate | T-029; NOT_RUN |
| GAP-11 | Full target-plan matrix for duration, streaming/WS, concurrency, RSS, logs/metrics, payload/package and rollback | T-030..T-035, T-046; NOT_RUN |
| GAP-12 | Production origin, Vercel env, Owner/DB/RLS and Preview isolation | T-050..T-056; NOT_RUN |
| GAP-13 | Complete lifecycle, deployed route dispatch, all product-domain data surfaces, cross-owner authorization, Memory/Context actor isolation, legacy migration and pre-activation environment separation | T-057..T-075 plus AC-GTA-01..18; NOT_RUN |

## 7. Schedule deterministic evidence requirements

The Vercel Cron documentation and candidate reviews describe best-effort delivery; therefore Cron tests must not assert exact scheduled wall-clock behavior as a service guarantee. For T-020..T-027, collect:

1. Planned occurrence identity and persisted due-work state from the Star owner fixture.
2. Platform request/invocation log for the tested period, including proof of the deliberately absent/failed/overlapping invocation where applicable.
3. Owner-side idempotency and fencing receipts, Outbox state, audit, and final occurrence count.
4. Current run_as_actor_id authorization result at each trigger/retry/resume; proof that revocation denies new execution.
5. Fixed RunInfrastructureBinding identity/generation and separate Host/cluster reservation receipts; no claim of reserved capacity before owner confirmation.
6. For rollback, exact Cron definitions associated with the target deployment and the project Disable Cron Jobs setting before/after rollback, followed by Owner Schedule reconciliation.

If no durable Owner path, receipt API, binding, reservation or safe fixture exists, production Schedule integration remains disabled and the test has no PASS evidence.

## 8. Release exit criteria

- **VCD-0 (OPEN):** canonical SRS/ADR/basic/detail/test documents align; no invented SRS IDs or alternate Owner/DB/worker/scheduler/VM architecture; every test state is honestly recorded.
- **VCD-1:** AC-VC-001..006 and AC-VC-013 have actual required CI/hosted/identity/isolation evidence. Preview has no production secrets/data or Owner side effects.
- **VCD-2:** AC-VC-007..011 and GAP-01/02/03/04/10/11 are evidenced in the target plan; Rust-specific unknowns are resolved only by scoped official evidence or reproducible runtime tests. If a blocking limit fails, Rust control-plane deployment remains on Star runtime.
- **VCD-3:** only after VCD-2 PASS, WLD-0/WLD-6 and concrete Owner/API/session/data/recovery review; Production OAuth remains route-disabled until AC-VC-014 and AC-VC-015 pass. AC-VC-015 stays NOT_RUN until AC-GTA-01..18, lifecycle register T-068, source-to-storage 100% all-domain reconciliation T-069, real deployed route-dispatch T-070, and T-071..T-075 lifecycle behavior tests, matching acceptance DB schema/grants/RLS, non-mutating/rolled-back Production probes, current Project Owner authorization, actor-global Memory/Context and physically/logically separate Preview/Production data identities have evidence. Any unknown owner/scope or unimplemented exposed route blocks enablement.
- **VCD-4:** rollback, schedule reconciliation, observability, cost alerts and operational recovery are rehearsed and recorded; no invented performance, coverage or rollback time thresholds.

No exit criterion is satisfied by this test design alone.

## 9. Open conditions

- Target account/plan, domains, region and protected Preview settings are not evidenced here.
- Real host-session contract and Owner authorization API mapping must be provided/verified before hosted auth tests.
- Owner-backed due-work scan, idempotency lookup, Schedule trigger intake and Outbox consumer fixture remain prerequisite contracts.
- Rust runtime capability and Vercel build image support for Rust 1.99.1 remain UNKNOWN.
- PostgreSQL Marketplace/vendor selection, transaction pooling and RLS compatibility are not established.
- Test-specific budgets, alert thresholds and data-retention durations need approved operational baselines before execution.

## Revision history

| Version | Date | Reviser | Change |
|---|---|---|---|
| v0.1 | 2026-10-24 | Ulysses — Mavis review | Established NOT_RUN test plan against SRS v0.4 with complete FR/NFR/AC/GAP traceability, Preview no-side-effect, Cron recovery, Rust VCD-2, owner/data gates and two-record Multipass safety; no implementation or runtime claim. |
| v0.2 | 2026-10-24 | Ulysses — Mavis review | Added T-049 for authorized Preview access to terminal/session, file, ARG, Canvas and chat SSE through the Star-owned Gateway, including current authorization, revocation, unavailable-path and recovery assertions; updated FR/AC traceability. All tests remain NOT_RUN and VCD-0 remains OPEN; no runtime or deployment proof. |
| v0.3 | 2026-10-24 | Ulysses — Mavis review | Revised T-049 per independent review R2: removed remote file-browser WS; made the unresolved Star-authorized handshake and Preview Origin contract an explicit execution gate; added protocol-specific positive event/round-trip evidence and credential redaction; removed unsupported duplicate-side-effect claims; retained NOT_RUN and VCD-0 OPEN. No runtime or deployment proof. |
| v0.4 | 2026-10-24 | Ulysses — Mavis review | Addressed independent T-049 R3 findings: added noVNC as a separate authorized Gateway channel with positive data-flow, identity/Origin rejection, revocation, outage/recovery and traceability coverage; made rejected/disallowed Preview Origin a mandatory negative check after the unresolved Gateway contract gate; aligned the document header with the revision history. Handshake/Origin/wire details remain unresolved; all tests remain NOT_RUN and VCD-0 remains OPEN. No runtime or deployment proof. |
| v0.5 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增生产 Google OAuth 的 T-050..T-056 与 FR-VC-022/AC-VC-014 追踪，覆盖独立 Rust project、Google origin、Owner/currentness、路由、fail-closed、Preview 隔离与日志脱敏；所有用例 NOT_RUN。 | 用户明确目标为 https://star-ca.vercel.app |
| v0.6 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 同步 SRS v0.6；补全 AC-VC-014、FR-VC-022 与 GAP-12 的全量测试追踪，保持所有 hosted OAuth 用例 NOT_RUN。 | 追踪矩阵自审与 Cargo 依赖修正 |
| v0.7 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 扩展 Production OAuth 测试为完整用户/tenant 生命周期门：新增 T-057..T-066、AC-VC-015 与 FR-VC-023/GAP-13 追踪，涵盖用户建档、团队邀请、成员撤权、100% 表级 RLS、跨域 owner、Memory/Context、迁移、Preview/Production 与日志隐私；全部 NOT_RUN。 | 用户要求 OAuth 门禁覆盖完整用户租户体系并确保隔离 |
| v0.8 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 明确双门预激活流程、隔离验收环境与 Production fail-closed；将数据面覆盖扩展至对象、搜索、消费者、备份/恢复，并新增 T-067；全部 NOT_RUN。 | 用户要求门禁覆盖完整用户租户体系且避免生产门禁自循环 |
| v0.9 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 补强 T-056/T-067 的默认关闭路由拒绝验证；要求 Preview/Production 使用不同 DB identity/branch；新增 T-068 生命周期转移清单与 T-069 从源码、路由和存储面交叉核验的全产品域覆盖清单，更新 FR/AC/GAP/VCD traceability。全部用例仍 NOT_RUN。 | 用户要求门禁覆盖完整用户租户管理与所有产品域隔离 |
| v0.10 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 修正 auth function switch 仅保护对应 function routes 的语义，增加 T-070 验证真实 Preview rewrite、Vercel route 与 Owner 独立授权链，取消以 Axum fallback 证明通用 Star API 被关闭的说法。所有用例仍 NOT_RUN。 | 独立审查发现 auth function fallback 与通用 Star API rewrite 分离 |
| v0.11 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 修正执行状态图例，使新增 T-050..T-070 与原 T-001..T-049 一样明确从 NOT_RUN 开始；未变更任何测试结果或环境验收状态。 | 独立测试设计复核发现状态图例滞后于测试矩阵 |
| v0.12 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 同步 SRS v0.11/BD/DD v0.10；新增 T-071..T-075 覆盖 user/account、tenant/owner transfer、membership/role、全部 accepted credential currentness 与独立 platform grant 的隔离 PostgreSQL 和真实 API/browser 验收；T-071/T-072 验证 close-cancel 必须 fresh proof、live owner/generation revalidation、CAS 与全部依赖 owner receipts，成功后旧凭据仍无效且须重新认证。AC-VC-015 追踪 AC-GTA-01..18。新增证据保持 NOT_RUN。 | 完整生命周期测试映射扩展 |
