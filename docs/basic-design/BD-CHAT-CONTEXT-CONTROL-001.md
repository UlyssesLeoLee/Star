# BD-CHAT-CONTEXT-CONTROL-001 — 聊天撤回与 Agent 上下文控制基本设计

> 版本：v0.1，2026-11-24；状态：Draft / 目标设计，未表示实现、IM1.0 接入或生产验收完成。
> 上游：[聊天与上下文控制要件](../requirements/SRS-CHAT-CONTEXT-CONTROL-001.md)；关联：[Agent 核心](BD-AGENT-CORE-001.md)、[收件箱要件](../requirements/SRS-INBOX-001.md)、[协作总册 §16.78](../basic-design.md#1678-resource-scoped-push-collaboration-drafts-and-conflict-recovery)。

## §0 范围、事实来源与复用判断

Star 使用消息系统管理对话，Agent 使用受授权的消息、文档与工具结果组装上下文。目标是让消息撤回或局部排除能够传播到关联上下文，阻止旧内容继续影响后续生成，同时诚实呈现已经发生且无法直接撤销的动作。任务状态仍属于任务 owner；聊天记录、上下文与执行各属相应 owner，不跨 owner 写表。

本地只读盘点（2026-11-24）：`D:/IM1.0` 的 `dev@c1f0979` 工作区不干净；实际读取的 `crates/im-protocol/src/ws_frames.rs` 为未提交修改，SHA-256 `C5C09BF836B5CA1DB42AC0001D5FC1942E63111CB96E3E7D5F553609F76128EC`，其中声明 `RecallMessage(req_id, message_id)` 及 `MessageRecalled(message_id, conversation_id)`。`crates/im-gateway/src/ws/handler.rs` 工作文件 SHA-256 `A80B0108902B659EA2E7B69F431782A45CC84F365566A76B1E8CEC9564F325A0`，所读撤回路径查询 environment 策略、调用消息服务、返回 ack 并向会话广播。窗口由 IM 设置及消息服务判定，Star 不写死或绕过。以上只证明**该工作文件中的候选路径**，不证明目标部署、权属许可、持久事件、跨系统授权或故障恢复已验收；未复制源码。`frontend/src/lib/chat/imGateway.ts` 有对应客户端帧，发送成功仅代表本地发送接受，不能证明服务端持久提交。需在接入前核对 IM 源仓许可证/权属、HEAD/工作区 hash、完整依赖及适用部署/分发义务，并做协议兼容测试。

## §1 组件与 owner 边界

| 模块 | 职责与边界 | 输入/输出 |
|---|---|---|
| IM adapter | 版本化映射 IM 身份、会话和消息；发送撤回命令，接收/查询 IM owner 的权威结果及事件；保留 provider/profile/endpoint identity | 原始 req_id、conversation/message identity、回执、源 revision/游标（仅在来源实际支持时使用）；未知字段不可自行伪造。 |
| 消息 owner（IM） | 管理消息发送者、成员关系、内容、状态、窗口、权威版本和审计；提交撤回事实 | 授权后的撤回成功/拒绝/未知及版本化事实；是否支持可恢复事件和权威读取需验证。 |
| Context owner | 管理会话上下文 revision、排除规则、依赖索引及上下文版本；不修改 IM 事实 | 受权撤回事件或上下文排除命令 → 新 epoch/fence、失效范围、回执和 Outbox。 |
| Run/Agent owner | 管理 Run 状态、步骤、模型请求和工具动作；撤回触发安全停止和新 fence | 标记已使用版本、冻结/取消/对账回执、重建后的可恢复状态。 |
| 派生数据 owner | 管理摘要/记忆/检索/缓存/附件引用各自资源；按授权、依赖和保留策略隔离或重建 | 幂等失效/重建命令、receipt、源 revision；不直接改其他 owner 表。 |
| UI / BFF | 展示权限允许的动作、两个阶段状态、过期回答与副作用；不持有权威事实 | 明确 scope 与 request identity；按回执更新，断线按游标恢复。 |

`WORKTREE` 会话绑定当前授权的 Project/Lane/Worktree/Branch 与 Task（如有）；`GLOBAL` 会话有独立 scope，不能推断 Worktree。授权的消息可能被多个会话或子 Agent 引用，依赖关联以实际资源身份而非相同标题、路径或客户端时间判断。

## §2 两个动作与状态

| 动作 | 授权与影响 | 对其他人可见 |
|---|---|---|
| 消息撤回 | IM owner 决定发送者、状态、期限与会话授权；成功后该消息对所有有权参与者显示撤回占位，并触发所有已知依赖上下文失效。 | 依据当前会话权限显示占位；撤回理由不自动公开。 |
| 从当前上下文移除 | Context owner 按当前 actor 与目标 Agent 会话/分支授权，创建 scope 内排除规则；不改消息 owner 状态。 | 不改变别人的消息或独立会话；共享会话规则按该资源的权限与可见性显示。 |

状态分两条独立轨道：`message_pending → recalled | rejected | outcome_unknown` 与 `context_pending → fencing → rebuilding → clean | partial | failed | unknown`。只有 IM owner 的可靠回执或权威读取证明撤回才能显示“消息已撤回”；仅当声明范围内依赖清单完整、相关 owner 的 fence/失效及重建回执可验证时显示“后续上下文已清理”。IM 发送 ack、广播、隐藏 UI 或其中一个 owner 成功都不能推导另一轨完成。

## §3 端到端撤回与上下文失效

1. **提交**：客户端展示撤回策略和可能影响，发送 `request_id`、消息 identity 及预期版本（若 IM 协议支持）；IM 按服务端时间、发送者、会话成员及配置窗口校验。现有 `recall_message` 帧仅含 req_id/message_id，预期版本或去重保证需要 adapter/协议协商，不能写成已有。
2. **源事实与事件**：IM owner 在本地事务持久化撤回事实、审计和可恢复 Outbox；如果现有 IM 版本不能证明这些性质，接入任务必须补齐或提供等价的权威版本/快照与恢复协议，禁止把进程内广播或单次 WS ack 当 durable receipt。目标发送成功但响应丢失时按同一身份查询权威状态；无法判定显示 `outcome_unknown`。
3. **接收与 fence**：Context owner 通过其 Inbox 验证来源 identity、scope、事件 schema 和顺序，在自身事务幂等登记源 revision、提高上下文 epoch、标记受影响上下文不可使用，并提交失效 demand/Outbox。消息与 Context 两个 owner 不共享事务；两者之间存在传播窗口，界面持续显示清理中。
4. **执行防护**：进入每次模型请求、子 Agent 派发和带副作用的工具操作之前重新验证当前上下文版本、actor、资源权限、profile 和有效 fence；过期/未知则停止。接入层必须有可证明的新鲜性机制（如消息 owner 的权威一致性版本或等价屏障）；若仅有普通 WebSocket、无可靠事件/水位/权威读取，则无法证明未错过撤回，受影响执行不能宣称安全完成。
5. **跨 owner 竞态**：IM 提交、Context fence 与目标工具 owner commit 不能组成单一跨 owner 事务。对于已在途请求，尽力取消、停止继续派发，目标 owner 通过其自身策略和命令 fence 拒绝尚未提交的过期动作；若不能在其提交点可靠验证 fence，结果标 `unknown` 并对账，不作“已阻止”的保证。已发送模型请求或已提交副作用保留真实回执及可用补偿路径。
6. **清理与重建**：识别 raw message、引用、摘要、压缩块、向量/检索索引、记忆、缓存、checkpoint、下游模型输出和 child context 的来源版本。带来源血缘的派生物失效并隔离；重建从最后一个**证明未受影响**的 checkpoint 和目前授权的可见事实开始。血缘不完整或无法证明 checkpoint 无污染时，从安全边界保守重建并隔离可能受影响的后续内容；不删除其他人的独立消息或外部资源。
7. **完成与恢复**：各相关 owner 以 `request_id + target + source_revision` 幂等处理并返回 fence、失效或重建 receipt。聚合器核对声明范围内所有目标、在途执行和未知回执；未闭合则 `partial/unknown`。用户显式选择重新生成或恢复时重新授权、重验预算、Hook/sandbox，并使用新上下文快照；新请求产生新的 usage，不自动重放旧工具。

### 3.1 有限保证与用户文案

`context_clean` 只表示**所声明且已核实的 Star 后续上下文范围**不再使用撤回内容或受影响的派生内容。不能证明模型供应商已遗忘、无法回收的网络传输已消失、已展示给他人的内容从其记忆中消失，或文件/数据库/外部操作和费用被自动撤销。UI 需分别展示已传输/已执行/撤销状态及受影响对象，不作“彻底从所有地方抹除”的承诺。

## §4 可追踪派生与数据设计

| 逻辑事实 | W/T/M | Owner 与设计要点 |
|---|---|---|
| 消息、版本、撤回事实及源审计 | T | IM 消息 owner；事实不可由 Star 缓存或 UI 改写，内容访问与保留按 IM 策略。 |
| 上下文排除、失效请求、源版本映射、fence/回执、处理审计与 Outbox | T | Context 或各目标 owner；append-only/版本化，actor 与资源授权、RLS、幂等和 scope 唯一性。 |
| 消息/片段到摘要、记忆、检索、子 Agent、模型请求及工具结果的血缘 | T | 生成或派生 owner 持有来源引用、revision、digest、授权 scope；不复制撤回正文，未形成完整血缘即采用保守策略。 |
| 对话策略、撤回窗口映射、provider/profile 与保留策略版本 | M | 对应配置 owner；版本化生效，不把第三方默认值当固定产品政策。 |
| 临时缓冲、执行取消 lease、重建工作队列、短期草稿 | W | 对应 owner；有界数量/字节、TTL、到期恢复与清理；不代替持久事实或可恢复终态。 |

物理 schema、表覆盖、RLS、保留、排队顺序、索引与迁移须在对应 owner 的数据/详细设计中逐表落实 W/T/M 分类。IM 侧能力和权限由其 owner 实证，Star 不跨 owner 直接写表；检索/缓存可采用 tombstone、版本隔离或实际删除，但不得让旧索引在清理后被查询到。审计保留最小必要身份、版本和结果，不写撤回正文；附件由附件 owner 单独授权及管理。

## §5 IM 接入与事件契约

需要双方版本化 adapter 确认：稳定 source identity 与 tenant/actor/conversation 映射、IM 消息版本/顺序、权限复验、消息撤回时限、source transaction/Outbox、幂等命令/查询回执、可恢复游标和消费者 checkpoint、断线 gap/重投、错误分类以及源迁移/profile 固定。现有帧的 `conversation_id/message_id` 不自动提供完整 scope、事件 ID、修订号、durable cursor、认证映射或重放能力；它只能作为通知或候选接口，必须通过权威读取和可靠性验收确定其可承担的角色。

如果消息 owner 没有可靠的持久撤回事件：先评估在该 owner 内增加 transactional Outbox 与受限版本化读取，或选择提供等价可靠性与授权的集成接口；在达成前保持受影响功能未接入或执行关闭。禁止直接轮询当作在线实时同步，禁止以消费者自己的本地计数冒充源 revision。连接、重连及每次读取均重新授权；401 与 403 按既有会话边界区分。

## §6 页面、流与交互

1. 消息操作菜单根据服务端可用能力展示“撤回”；操作前说明将触发关联上下文清理，可能存在已执行操作。无权限/超时/未接入显示具体原因，不诱导用户以“移除上下文”冒充撤回。
2. 提供当前会话/分支的“从上下文移除”与“查看影响”，列出受权范围内的会话、运行、派生摘要、子 Agent 和已执行动作的数量或状态；无权限对象不暴露内容或身份。
3. 已受影响的回答标记为“基于已撤回内容，待重新生成”；原显示与共享历史按授权/保留策略处理，不自动覆盖。重新生成、从此处分支、编辑/重发均作为显式新操作，触发新 revision、授权和预算。
4. 生成中撤回时，先终止旧输出并显示停止中；对可取消任务显示取消进度，对结果未知的操作提供回执查询或人工处理。用户不能在未清理完成时误以为 Agent 已开始使用干净上下文。
5. 状态更新使用授权范围推送与持久游标；断网显示 pending/unknown，重连后重授权并对账。列表与影响页面分页、虚拟化、有界缓存；不将正文放入事件、浏览器持久缓存或通知作为清理依据。

## §7 验收与失败矩阵

| SRS / AC | 设计验证 | 证据与状态 |
|---|---|---|
| FR-CC-001/002、AC-CC-01 | 发送者、其他用户、窗口边界、状态变迁、重复 request 和撤权；IM 权威回执与 UI 占位一致 | NOT_RUN；真实 IM 协议、源 owner/DB、跨设备 |
| FR-CC-003/004、AC-CC-02/03 | 先于上下文组装、模型流中、工具提交前/中/后撤回；遍历 raw/summary/memory/index/cache/checkpoint，缺血缘时保守隔离 | NOT_RUN；模型请求捕获、故障注入、候选提交 |
| FR-CC-010/011/013/014、AC-CC-04/06/07 | 事件丢失/重复/乱序、IM commit 与 fence 间竞争、消费者重启、旧 generation 回调、外部副作用结果未知 | NOT_RUN；跨 owner DB/Outbox、双实例与真实认证 |
| FR-CC-006～009、AC-CC-05 | 个人排除不改共享事实；编辑、分支与显式重新生成；共享附件及未授权对象不被修改或泄露 | NOT_RUN；两身份、多会话、附件 owner |
| FR-CC-012、AC-CC-08 | 审计与事件不含正文、RLS/留存、授权读取、provider 保留限制与运行预算 | NOT_RUN；目标环境、脱敏及数据设计审核 |

测量清理与通知延迟时分别记录 IM 撤回 commit、Context fence commit、全部可证明的 target receipts 与可见状态时间；跨 owner 未完成或目标不可达时不能算清理成功。p95/p99 和规模在压测前待定，不承诺未测数字。

## §8 依赖、阶段与待决

P0 先确认消息 owner 的持久事实、授权、版本、恢复能力及 IM ↔ Star 身份映射，设计 Context fence 与运行中断/已执行动作对账；缺失则保持功能关闭。P1 建立血缘、摘要/记忆/检索失效和授权事件流，再接入子 Agent 和跨设备恢复。P2 完善编辑、分支、影响预览、可观测性及目标环境性能。每期分别按 AC 留证，不由 IM 单项 WebSocket 测试代替端到端验收。

待决：IM 实际持久事件/顺序与部署、个人上下文排除在共享对话中的可见范围、血缘存储 owner、provider 的保留/删除能力、补偿授权、清理延迟目标及离线策略。不可复制或分发 IM 模块前必须完成许可、权属、依赖和版本审查；本文只做接口和证据分析。

| 版本 | 日期 | 修订 | 触发 |
|---|---|---|---|
| v0.1 | 2026-11-24 | 设计 IM 撤回、范围内上下文失效、并发 fence、在途动作、审计与验证。 | 用户要求完善聊天撤回及对 Agent 上下文的影响控制。 |
