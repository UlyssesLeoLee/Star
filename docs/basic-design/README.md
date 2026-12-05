# 基本设计总索引与去重规则

> 更新：2026-12-04（缺陷管理、Memory Phase 10 与 Google tenant Phase 11 状态同步）。本索引整理当前设计入口及上一轮 Vercel 对照发现的问题；需求和设计是目标，不能据此推定线上已部署或验收通过。线上部署提交及配置上轮查询失败，仍待核实。

## 设计文档职责

| 层级 | 入口 | 保留内容 |
|---|---|---|
| 需求 | [要件总索引](../requirements/README.md)、[统合需求](../requirements.md) | 业务目标、FR/NFR 与验收条件。 |
| 跨域基本设计 | [基本设计总册](../basic-design.md) | 产品上下文、owner、授权、事件和跨模块合同；只保留跨域概述及专题链接。 |
| 专题基本设计 | 下表各 BD | 该专题唯一的现行设计入口：界面、数据、接口、错误与验收映射。 |
| 详细设计、证据与实施 | `docs/detailed-design/`、`docs/design/DD-*`、测试及 WBS | 接口/状态/数据库细化、实测证据、变更范围和待办。历史报告与历史版本保留为证据，不当作当前状态。 |

同一决策在总册只摘要和链接，在专题基本设计中定义一次；其他专题只引用，不复制整套状态机或表结构。历史修订、版本记录与需要追溯的原文保留，并用现行条款明确替代关系；不以删除历史掩盖设计变更。

## 上轮差异与基本设计映射

| 差异/要求 | 当前设计入口与职责 | 验证出口与状态 |
|---|---|---|
| 缺陷创建身份、权威写入、部分失败、修复与独立验证 | [缺陷基本设计 v1.8 §3.4](BD-DEFECT-INTELLIGENCE-001.md#34-缺陷创建查询与验证的统一契约)；SRS v1.6、DD v1.7 与 WBS v1.7 登记当前源码/验收状态 | CA-01/05 OPEN、CA-02/03 PARTIAL、CA-04 文档 COMPLETE；4 个 PG 用例 ignored，AC-DI-01～08 NOT_RUN；目标 DB/Neon 尚未执行。 |
| 项目/Lane/Worktree/Branch 上下文，不能猜测首个 Lane | [总册 §16.2](../basic-design.md#162-project--run--worktree--branch-导航与-run-app-shell)；[Worktree Canvas](../design/BD-WORKTREE-CANVAS-001.md) 仅负责授权汇总视图 | 同名 Branch、无远端绑定、未知归属、切换与失权场景分别验证。 |
| Backlog、看板与缺陷使用统一授权事实 | [缺陷基本设计 §3.4](BD-DEFECT-INTELLIGENCE-001.md#34-缺陷创建查询与验证的统一契约)；[工作流模板](../design/BD-WORKFLOW-TEMPLATE-001.md) 仅定义模板列及任务列归属 | 同一 ID/版本、真实写入回执、刷新、冲突与部分失败，分别在各入口核验。 |
| 模板状态映射、并发草稿和授权实时推送 | [工作流模板基本设计](../design/BD-WORKFLOW-TEMPLATE-001.md)；跨域协作权威规则见总册 §16.78 | AC-WT-19、26、28、30～32；保留双方草稿，校验断线恢复、撤权和 CAS。 |
| 任务 Agent、Function Calling、ReAct、流、多 Agent、提问、思考模式和 token 统计 | [Agent 核心基本设计](BD-AGENT-CORE-001.md)；Hook、Sandbox、Schedule 与协作契约分别引用现有专题 | FR-ARC-01～08 / AC-ARC-01～08；详细设计和生产执行验收待完成。 |
| 聊天撤回、上下文排除与 IM1.0 接入 | [聊天与上下文控制基本设计](BD-CHAT-CONTEXT-CONTROL-001.md)，消息与 Context/Run owner 分别确认事实、fence 和回执 | FR-CC-001～014 / AC-CC-01～08；IM 可靠事件、跨 owner 竞态和真实部署均待验收。 |
| 记忆 scope、晋升与失效 | [记忆范围与生命周期基本设计 v0.6](BD-MEMORY-MANAGEMENT-001.md)，区分持久 scope 与 kind、source/Context/Run owner 责任、auth-first 检索、来源 lineage 和不可变 Run snapshot；user-global 逻辑 owner 为 actor，物理 RLS 锚点为 Identity owner 提供的不可变 personal/home tenant，team context 不授予访问权 | SRS/BD/DD/TD 设计产物及 WBS 10.7.1 独立复核已完成；用户已授权 Phase 10.7.2 实施。dev@e3204e55 的 Rust contract + actor/home-anchor validation `cargo test -p star-memory --all-targets -j 4` 10/10、clippy/fmt/CGG 通过；Identity resolver focused tests 7/7，adapter 42 unit + 1 non-DB integration passed/9 DB ignored。Migration 未 apply；trusted owner/API、持久化/RLS/grants、profile/KMS、Runtime/UI 实现仍 OPEN，AC-MM-01..08 全部 NOT_RUN。 |
| Hook 配置与安全执行 | [Hook 基本设计 §8.4](../design/BD-MULTICA-HOOK-001.md#84-安全关键-hook-故障关闭策略)；设置只展示和编辑有效 HookSet，原生执行由 Rust 核心负责 | 检查 Project/Worktree 继承、Run 快照、typed 编辑、故障阻断和审计；localStorage 配置不证明执行。 |
| Sandbox 不可降级、Agent/CLI 执行闭环 | [Sandbox 基本设计 §1.3](SANDBOX-BASIC-DESIGN-002.md#13-生产执行故障关闭与旧兼容路径)；总册 §16.16、16.17 | 无隔离/授权/预算/独立验证时执行关闭；故障注入、恢复及取消各自留证。 |
| 无人值守和 Host/cluster 容量 | [Schedule 基本设计](../design/BD-AUTOMATION-SCHEDULE-API-001.md)、总册 §16.49～16.63 | 不可变 run-as 每次复验；各 owner 本地事务和 Host/cluster 独立预留；准备成功不等于执行。 |
| BI/收件箱授权、持久数据、未接入状态 | [总册 §16.80](../basic-design.md#1680-vercel-界面差异与跨模块设计收敛)；具体指标/通知 owner 沿对应专题契约 | 每条数据的来源、权限、未知/断线态和下钻范围可验证；历史 seed 不是生产证据。 |
| Vercel 部署与 Web/BFF | [总册 §16.80](../basic-design.md#1680-vercel-界面差异与跨模块设计收敛)、[部署要件](../requirements/SRS-STAR-VERCEL-DEPLOY-001.md) | 部署提交、环境、身份、API、数据库、数据迁移和端到端结果分别记录，线上状态未核实。 |

## 未决和后续对账

1. defect.* migration 文件已有 15 表及 RLS 源码声明，但目标 PostgreSQL/Neon 未执行；Lane/Worktree owner 绑定（CA-01）、Project 授权 currentness（CA-05）仍 OPEN。CA-03 的 request digest、typed receipt replay 与重放授权修正已集成到 dev@4f8cc2c8；CA-03 保持 PARTIAL，4 个 PG 用例 ignored。旧活跃回执最长 24 小时可能保留旧摘要，目标数据库是否存在此类记录未知；需调查兼容/滚动策略，不预设迁移。
2. 本轮整理聚焦上一轮差异及冲突明确的专题。其余专题基本设计、所有详细设计和历史重复段落仍需按需求 ID 分批审计；不能把本索引视为全仓设计去重完成。
3. 本次未运行产品测试、目标数据库、Vercel 部署、协作性能或生产环境验收；历史基线、当前源码核对结果和验收状态分别记录。

## 新增专题设计入口

| 需求 | 基本设计与边界 | 状态 |
|---|---|---|
| [Google 登录、多租户与成员授权 SRS v0.2](../requirements/SRS-GOOGLE-TENANT-AUTH-001.md) | [BD-GOOGLE-TENANT-AUTH-001 v0.2](BD-GOOGLE-TENANT-AUTH-001.md)：外部身份以 issuer+sub 关联；首次登录创建个人 tenant；用户显式创建 team tenant，成员通过邀请加入；membership 与 Project ACL、平台操作员 grant 分离。 | Rust/PG/frontend 实现切片已建立，定向 library compile 通过；AC-GTA-01..13 与数据库/OAuth/browser 验收仍 NOT_RUN；细节见 [DD](../detailed-design/DD-GOOGLE-TENANT-AUTH-001.md)、[TD](../test-design/TD-GOOGLE-TENANT-AUTH-001.md) 与 [WBS](../architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md)。 |
