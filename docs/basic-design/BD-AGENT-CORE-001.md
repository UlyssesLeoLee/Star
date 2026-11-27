# BD-AGENT-CORE-001 — 任务管理 Agent 核心基本设计

> 版本：v0.1，2026-11-24；状态：Draft / 目标设计，未作为实现或上线验收证明。
> 上游：[Agent Runtime 要件](../requirements/SRS-STAR-AGENT-RUNTIME-001.md)、[Pi 借鉴要件](../requirements/SRS-PI-BORROW-001.md)、[总需求](../requirements.md)；本专题 FR/AC 映射见 §11。
> 相关设计：[跨域总册 §16.15～16.17](../basic-design.md#1615-多代理并行资源预算与-rust-桌面性能)、[Runtime 专题](../architecture/2026-09-03-agent-runtime/02-basic-design.md)、[Hook](../design/BD-MULTICA-HOOK-001.md)、[Sandbox](SANDBOX-BASIC-DESIGN-002.md)、[Schedule](../design/BD-AUTOMATION-SCHEDULE-API-001.md)、[协作 §16.78](../basic-design.md#1678-resource-scoped-push-collaboration-drafts-and-conflict-recovery)。这些专题分别拥有自己的安全、持久化和跨 owner 契约；本文件不复制其 DDL 或状态事实。
> 聊天撤回、上下文依赖失效和在途操作对账统一见 [BD-CHAT-CONTEXT-CONTROL-001](BD-CHAT-CONTEXT-CONTROL-001.md)；每次模型/工具执行还须检查当前上下文 fence。
> 未完成：对应详细设计、owner/现有 crate 映射、生产 provider、sandbox、跨 owner 接线、目标环境测试和性能基线均需逐项确认；本轮未执行产品验收。

## §0 目标、范围与产品语义

Agent 在已授权任务上下文中理解目标、获取必要上下文、提出计划与工具调用、处理工具观察、在需要时向用户提问，并交付可审查结果和独立验证证据。任务状态由 Task/WorkItem owner 管理；Agent 对话、步骤、工具结果和计划不是任务权威状态。用户可在任务卡中开启可关闭 Agent/CLI 会话，也可在底部选择 `WORKTREE` 或 `GLOBAL` 聊天。GLOBAL 讨论不隐式获得 Worktree 写权限；产生有副作用的操作前必须显式选择并验证目标。

管理导航为 Project → Lane → Worktree → Branch；Lane 可脱离远端 Branch 管理，Worktree 属于 Lane 的本地 checkout，Branch 为本地 ref/state。内部 Run API/ID/授权契约在兼容迁移前不因名称改变。对话、工具调用和子 Agent 均携带并校验对应的 tenant、actor、Project、内部 Run、Worktree、Task 和必要 Branch/revision；缺少执行必需绑定时只能讨论或展示未接入，不能运行任意 Shell。

## §1 模块、身份与接口

以下名称是**设计角色**，不是已确定的 crate 清单。实际实现先盘点仓内模块、契约、授权与测试，并按现有模块复用或适配；新 seam 只有在确有多种实现、兼容或隔离需求时引入。Rust 是执行核心；受控外部 CLI 可作为版本化 adapter，不让 Node/Python 工具替代核心授权、审计和验证。

| 设计模块 | 最小接口 / 输入输出 | 关键不变量 |
|---|---|---|
| Session / Run 入口 | `start(scope, task_ref, profile_ref, request_id)` → 非执行态 run；`resume(run_id, fence)`；`cancel(run_id, reason)` | 当前身份及 scope 复验；幂等、版本 fence；准备成功不等于启动。 |
| Context assembler | `assemble(run_snapshot, authorized_refs, token_budget)` → 有界上下文及来源清单 | 取源逐项授权、敏感信息最小化；外部材料不作为系统指令；可审计且不可泄漏撤权内容。 |
| Model adapter | `invoke(profile, messages, tool_schemas, budget)` → 版本化有序事件及 usage | 固定 provider/model/profile/version/digest/endpoint；声明能力并验证输出；provider 不得获取超过授权范围的工具。 |
| Agent loop | `advance(run, observation)` → 下一步计划、问题、工具提案或完成候选 | 决策、动作和观察分离；轮数、时间、上下文、token、并发均受预算；模型文本无执行权。 |
| Tool gateway | `propose(call_id, name, args, schema_version)` → 校验结果；`execute(approved_call, fence)` → 有界结果及回执 | 见 §3；同一逻辑动作幂等、审计，认证失败不自动重放变更。 |
| Hook / policy | `evaluate(lifecycle, effective_hookset, facts)` → allow/deny/必要确认及审计 | 关键 Hook 由 Rust 原生执行且 fail-closed；插件或模型不能放宽。 |
| Skill / MCP / Plugin | 发现、校验、固定版本、生成可用能力目录 | 内容来源及完整性、license、能力、预算与授权分别验证；插件隔离，禁止主进程加载任意 native code。 |
| Orchestrator | `delegate(parent, bounded_child_contract)` → child；`join(child_receipts)` | 子级权限、范围与预算只能收缩；独立验证不由执行者自证；见 §7。 |
| Interaction / stream | `subscribe(scope, cursor)`；`answer(question_id, revision, answer)` | 授权范围、有序事件、断线恢复；一次有效答复并发 CAS；无权不得续看。 |
| Usage / metrics | `record(attempt, usage_fact)`；`query(authorized_scope, filter)` | 区分预估与 provider 实报，去重、修正有据；金额与 token 不伪造、不重复计入。 |

### 1.1 不可变执行快照与可变授权

Run 创建时固定版本化 AgentExecutionProfile、模型与工具/Skill/HookSet 版本和 digest、思考模式、预算上限、任务合同与验收条件、目标资源身份以及适用 Infrastructure binding。能力快照提供可重复解释，**不能冻结当前授权**：启动、每次实际工具调用、恢复、问题答复和子任务派发前仍复验当前 actor、资源访问、撤权、scope 和策略有效性。profile 被撤销或缺失时 fail closed；显式创建新版本/新 Run，禁止悄悄替换。

## §2 生命周期与 ReAct 循环

状态为 `created → admission_pending → ready → running ↔ waiting_user / waiting_tool / paused → verifying → succeeded | failed | cancelled | incomplete`；具体持久化枚举须由 Run owner/DD 对齐。取消或超时可从非终态进入 `cancelling`，中断 provider/工具、停止派发子任务、回收资源并对已提交副作用对账，再进入 `cancelled` 或标记结果未知；已发生的业务事实不能假装回滚。

```text
用户/定时触发 → 当前身份与绑定 + profile/预算预检 → owner 本地事实及回执
 → Host/cluster 资源预留、当前授权、原生 Hook、sandbox readiness
 → Context 组装 → model step → 工具提案/问题/完成候选
 → 校验与授权 → 执行/回答 → observation → 下一步（受预算上限）
 → 独立验证 → Task owner 受权命令回写 → 可审计终态/用户可见结果
```

ReAct 是受控的“决策 → 行动 → 观察”编排方式，不要求输出模型内部推理。计划是可编辑草稿而非授权；工具返回、文件、网页、MCP 内容和子 Agent 输出都是不可信输入。若发生循环、重复错误或预算耗尽，停止并给出已完成工作、待决问题和证据；不得无限重试或把模型的“完成”直接映射为任务完成。

有副作用命令遵循 prepare/commit/receipt 或目标 owner 已定义的幂等协议。断线或超时导致结果未知时先按同一身份查询回执；无可靠回执能力则停在 `incomplete` 并要求显式处理。纯读取可按策略有界重试；认证失败、权限不足、策略拒绝和确定性参数错误不能作为普通传输故障重试。

## §3 Function Calling 与工具调用

工具注册项包含稳定名称、版本、JSON Schema 输入/输出、能力和资源 scope、读/写/不可逆副作用类别、幂等支持、超时、最大输入/输出字节、并发及审计要求。模型提出的 `tool_call_id` 是建议关联 ID，不能代替 Star 生成的 command identity 或授权。

调用流程：① 收齐并解析完整参数，校验 schema/大小/版本，拒绝未知字段策略由工具契约明确；② 绑定当前 Run/actor/Worktree 与工具 capability，核验路径、网络、策略版本和预算；③ 原生 `before_tool_call` Hook 与必要确认；④ 获取一次性执行 fence，在隔离 adapter 中运行；⑤ 记录有界脱敏输入摘要、结果摘要、幂等回执与耗用；⑥ `after_tool_call` 仅观测或提出新建议。修改参数意味着**新的命令和重新授权**，不得自动重放；Hooks 不可取消已提交副作用或伪造执行成功。

结果分类：`ok`、`invalid_arguments`、`denied`、`not_connected`、`timeout_unknown`、`cancelled`、`budget_exhausted`、`transport_error`、`provider_error`。每类对用户和 loop 返回稳定可理解原因，不回显密钥、未经授权的内容或无界堆栈。单次输出过大时提供带授权的有界摘要和分页证据引用，不能截断后声称完整。并行工具调用仅在 profile、任务依赖和资源预算允许时执行；有共享副作用或资源冲突的调用由 owner 序列化并核验 revision。

## §4 Hook、Skill、MCP 与扩展

| 能力 | 设计 | 禁止混淆 |
|---|---|---|
| Hook | 生命周期包括 session start、上下文组装、模型调用前后、工具调用前后、子任务派发、验证、取消与完成；敏感门使用有效 HookSet 快照和 Rust evaluator，事件、优先级、超时和失败策略版本化。配置在高级设置 → Hooks 的 typed 可视化编辑器，Project/Worktree 可按策略继承。 | 本地设置显示不等于有效策略；plugin/Python handler 不能减弱原生 gate。具体继承和 audit 契约以 Hook BD 为准。 |
| Skill | 元数据含稳定 ID、来源、版本/digest、说明、适用条件、所需能力、上下文预算与依赖；按固定 profile 显式选择或授权建议，加载前复验来源、版本和范围。 | 关键词命中不是授权；同名文件不得替换已固定版本；指令文本不授予工具权限。 |
| MCP | 每个 server/transport 使用版本化连接身份、scope、工具/资源/提示清单、超时和大小限制；网络/本地进程由受控 adapter 与 sandbox 承载。按实际协议能力协商，调用沿 §3 共同网关。 | 服务端可见清单不代表运行许可；provider 变更须重新固定身份，敏感凭据只由受控凭据层使用。 |
| Plugin | manifest 声明版本、来源、capability、资源、事件订阅和隔离运行时；启停、热更新影响未来 Run，既有 Run 按固定 profile 完成或经显式迁移。 | 插件不能越权访问 host、替换安全 Hook 或作为任务 owner 直接写他域。 |

## §5 流、事件与恢复

统一逻辑事件包括 `run_started`、`text_delta`、`tool_proposed`、`tool_started`、`tool_output_delta`、`tool_finished`、`question_requested`、`question_answered`、`usage_reported`、`validation_result`、`error`、`completed`、`cancelled`；允许版本化扩展。每项有 `schema_version`、scope、run/step/attempt、单调序列或 owner 定义的顺序、event_id、服务端时间、可选 correlation 和有界 payload/ref。provider 原始 chunk 经 adapter 重组 UTF-8、完整工具参数、结束原因和 usage；事件未知版本按兼容规则处理，不能静默丢失关键终态。

增量文本与 presence 可合并/限频；持久业务事实、命令回执、问题/答复、验证和终态先由相应 owner 提交及 Outbox 发布，再向当前有权订阅者推送。单个 token 不要求独立不可变快照或独立审计记录。队列按事件数与字节有界，慢消费者断线或降速后通过持久 cursor 或有界 checkpoint 补齐；分片顺序、重投去重和最终一致性须测试。连接存续时不依赖固定周期轮询；首次加载、断线恢复和 gap 补齐可读取游标。Outbox/Inbox、provider/profile identity、可靠回执及传输切换按总册消息契约，NATS 仅可为可替换 adapter。

流中断分为可恢复传输、provider 终止、授权撤销、用户取消与预算终止。UI 展示状态和已确认内容；无法恢复的生成不能伪称完整；中断期间不自动重复执行可能已提交的工具。订阅、重连和 evidence 读取每次重新授权。

## §6 思考模式、用户提问与人工介入

思考模式是版本化 profile 中的能力选项，如 `off`、`standard`、`deep` 或 provider 支持的等价配置；具体枚举由 adapter 能力声明，UI 仅展示实际可用选项。模式控制资源上限、延迟和质量取舍，但不保证某一模型提供指定内部推理或预算精确值。敏感的模型内部推理、隐藏草稿及 provider 未授权内容不作为默认展示或审计材料；对用户提供可审查的计划摘要、行动、依据、工具结果和验证，而不是依赖推理原文。模型配置或思考预算不可用时说明原因，不能静默宣称采用更高模式。

提问对象包含稳定 `question_id`、run/step、scope、版本、问题、可选互斥选项、截止/过期策略、发起原因及是否阻断；任意自由文本遵循用户输入限制。问题提交与等待状态由 Run owner 持久化，保留重连；回答时校验当前 actor/scope、版本、待答状态和限额，同一版本通过 CAS 只接受一个有效答案。重复请求返回既有回执，冲突、过期、撤权、取消及无人值守分别展示并记录；若执行需要用户决定，未答不得视为默认同意。回答只解决问题本身，不自动授予工具或资源权限；恢复前重验 profile、预算、Hook、授权与资源。

## §7 多 Agent、子 Agent 与并行

Parent 分配 child contract：明确目标、允许的资源引用/路径、输出与验收、actor 或代表身份、profile/version/digest、可用工具、deadline、token/费用/CPU/内存/进程/并发额度、取消和保留期限。child 使用独立 execution identity 与隔离上下文，获得 parent 与当前授权范围的交集；关系、同项目或共享工作区本身不构成授权。任务卡结果仍由相应 owner 写入，child 不跨 owner 写表。

并行开发使用已注册且独立的 Worktree/checkout 或经 owner 保护的资源；存在用户数据、活跃 owner 或 dirty 状态时保留，不覆盖。父级可以等待、收集或取消子级，但不能以 child 声称成功代替独立审查与测试。结果携带来源、固定输入 revision、产出引用、状态和消耗；父级 join 做身份/完整性/授权检查、冲突检测、并对未完成或重复回执显式标注。失败可局部重试，重试复验授权并重用逻辑幂等身份；副作用未知先对账。公平调度与全局/Project/Run/Agent 有界队列、背压和取消 drain 必须跨层生效，子级预算预留不能导致父级或租户超额。

## §8 Token、成本、统计与预算

### 8.1 Usage 事实与归属

按 `tenant_id / project_id / lane_or_internal_run_id / task_id? / execution_run_id / agent_id / step_id / provider_request_id / attempt` 关联 usage。每次 provider 实际请求单独记账，包括失败或重试中已计费的尝试；幂等键及 provider request identity 去重，缺失可用确定性内部 attempt ID 并标注来源。父子统计以**叶级实际请求**汇总；父级聚合引用子级事实，不重复加总同一调用。streaming 增量可以显示预估，最终 provider usage 到达后按版本修正；未返回时标 `unknown` 或 `estimated`，不能填 0 或自行宣称真实账单。

字段至少区分输入、输出、缓存读取、缓存写入、provider 报告的 reasoning 用量（若可得）、工具/上下文预估、币种、价格版本、成本和数据来源/完整性。各 provider 的 cache/reasoning 字段可能是 input/output 的子集或独立计量；adapter 保存原始归属与包含关系，**不得统一相加导致重复计数**。成本按 provider 的版本化价格与计量规则计算，使用十进制定点及明确舍入；供应商实账与估算分别展示。不同币种不直接相加，汇率缺失时分币种显示；定价未知显示 `unknown`。模型和工具日志不输出密钥、敏感提示或无权限内容。

### 8.2 预算、限流与可视化

预算包含 input/output token、上下文窗口、模型请求次数、成本、墙钟时长、并发工具、输出字节、子进程、CPU/RSS 和事件缓存；按 tenant/Project/Run/Agent 取最严格约束并预留并发额度。模型请求前预估并预留最大可用额度；实际 usage 抵扣、释放未用额度，超出或无法确认时保守阻断后续请求并对账。provider 一次调用若无法中途精确阻止费用超支，须在 UI 显示硬限制的适用范围及可能超额，不能声称绝对零超额。预算、价格和资源计量的单位、时区、重置周期、汇总范围和延迟明确展示。

统计区展示执行状态、步骤/工具次数、成功/失败/取消、耗时、token 分类、缓存、预估/实报费用、资源使用、预算余量与子任务贡献；过滤/导出/明细按相同授权范围且不暴露无权任务或模型输入。缺失 provider usage、部分失败、延迟到达和成本修正显示数据质量/更新时间；授权失效立即停止推送与读取。

## §9 事实、数据分类与接口边界

| 逻辑事实 | 主分类 | Owner / 持久与访问边界 |
|---|---|---|
| Agent/Skill/Tool/Hook/Model Profile 版本与预算策略 | M | 各配置 owner；版本化、SCD2、当前授权和审计；Run 保存不可变引用。 |
| Run/step 生命周期、命令、问题与答复、工具回执、验证结果、usage、审计、Outbox | T | 各自业务 owner 本地事务；append-only 或版本化事实、RLS 和有界 payload/ref；不跨 owner 写表。 |
| 运行 lease、临时流缓冲、限流预留、恢复游标、未提交草稿 | W | 对应 owner 的有界工作记录；配置 TTL/过期、清理与恢复；不能替代 T 类权威事实。 |

具体物理表、跨 owner Inbox/Outbox、索引、RLS、retention 和事务由各 owner 的基本/详细及数据设计分别列出，须做 W/T/M 100% 分类；上表为逻辑分类，不声明新增物理表或生产持久化已实现。Checkpoint 与事件游标归属不得跨 provider 比较或共用 dedupe 窗口。

## §10 失败、非功能和安全

授权目录/owner 不可用、sandbox/原生 Hook 失效、profile 不匹配、预算或容量未知、持久确认不可证明时 fail closed。401 使对应 host session generation 失效；403 仅表示当前资源拒绝，旧 generation 回调不得改变新会话；不在失败后自动重放写操作。每个队列、订阅、上下文、工具输出、外部并发与日志都有数目/字节/时间上限，按 profile 配置，慢消费者和崩溃可恢复。

权限、输入来源和提示注入分离；外部内容及模型输出不可修改系统 policy。敏感字段最小化、脱敏和授权后读取，按保留策略清理临时副本。支持按请求关联的脱敏追踪、持久审计与可撤销查询；错误和未知状态不伪装为成功。跨平台性能目标、并发规模、首次响应、恢复和资源占用均先在代表性环境测量，列明 p95/p99、硬件、样本和限额；没有实测结果时为待定，不以原型测试代替生产 SLO。

## §11 需求、接口与验收追踪

| 编号 | 用户要求 / 设计范围 | 必测场景与结果 | 当前状态 |
|---|---|---|---|
| AC-ARC-01 | scope、任务绑定、生命周期与 ReAct (§0～2) | 无 Worktree、撤权、绑定错配、预算耗尽、循环和重启；未具备执行条件不得启动 | NOT_RUN |
| AC-ARC-02 | Function Calling / 工具 (§3) | 分片参数、非法 schema、注入、越权、并发冲突、超时未知、回执重放及取消；无自动重放副作用 | NOT_RUN |
| AC-ARC-03 | 原生 Hook / Skill / MCP / Plugin (§4) | 版本篡改、降级、插件越权、server 断线、策略撤销及审计故障；安全关键操作 fail closed | NOT_RUN |
| AC-ARC-04 | 流与恢复 (§5) | 分片重组、乱序/重复、断线 gap、慢消费者、撤权和终态一致；不会重复调用工具 | NOT_RUN |
| AC-ARC-05 | 思考模式及用户提问 (§6) | provider 不支持、待答恢复、重复/竞争答复、过期/撤权/取消；不泄露隐藏推理 | NOT_RUN |
| AC-ARC-06 | 多 Agent / 子 Agent (§7) | 子级越权/超预算、并行冲突、部分失败、取消 drain、重复结果及独立验证 | NOT_RUN |
| AC-ARC-07 | token、价格、统计与预算 (§8) | 重试收费、parent/child 去重、缓存子集、缺失 usage、币种和费用修正、并发预算预留 | NOT_RUN |
| AC-ARC-08 | 权限、持久化与交付 (§9～10) | owner 事务/Outbox、跨实例恢复、RLS/隔离、真实 provider、目标环境性能及桌面/Web 展示 | NOT_RUN |

上述 ID 是本次新增设计验收追踪，须在详细设计中绑定可执行用例、命令/环境、结果和证据。现有 Runtime、PI、Hook、Schedule 与协作 SRS 的原 ID 继续保留；不同状态或测试不能相互替代。

## §12 已知缺口、实施顺序与修订

P0：确认 Task/Run/Worktree 身份及 owner、授权、一次性 fence、原生 Hook、sandbox、取消/恢复和独立验证；逐项将已有 Runtime/CLI adapter 的真实能力映射到接口。P1：打通工具调用、提问、事件恢复、并行 child 与 usage 事实；P2：接入多 provider、细粒度统计、性能与多端体验。每期仅在依赖齐全且对应 AC 有证据后开放，尚缺依赖时显示未接入。

待决定：现有 crate/接口归属、问题与 usage 的 owner、provider 特定能力与价格、存储/保留期限、目标规模和性能预算；这些必须在详细/数据设计中评审，不以猜测代替结论。

| 版本 | 日期 | 修订 | 触发 |
|---|---|---|---|
| v0.1 | 2026-11-24 | 建立 Agent 核心统一基本设计、边界和 AC 映射；复用现有 Hook、Sandbox、Schedule 和协作专题。 | 用户要求完善任务管理 Agent 核心能力。 |
