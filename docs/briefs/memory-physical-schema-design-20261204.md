# Brief: memory-physical-schema-design-20261204

**Agent**: worker
**Phase**: P10.7.2-schema-design
**Created**: 2026-12-04 15:05:27

---

为 Phase 10.7.2 起草可审查的 Memory Owner 物理数据模型补充，仅修改当前隔离 worktree 中 `docs/detailed-design/DD-MEMORY-MANAGEMENT-001.md`。先读 SRS/BD/DD/TD、`docs/data-design/ipa-detail/00-CLASSIFICATION-RULES.md` 与 W/T/M 索引规则，遵守 AGENTS.md：每张表都必须单独归类 W/T/M，列出 13 类 tenant_id 必携对象审查、RLS/grants/audit/retention/SCD2/ON DELETE 约束；不得把所有实体塞入 JSONB、单一 policy/event 表或虚构向量扩展。

用户已决定：`user-global` 逻辑 scope 仍按 actor；其持久数据以该 actor 不可变 personal/home tenant 为 RLS partition anchor；在 team tenant context 读取仍须逐次 actor authorization，不能拿 team `claims.tenant_id` 作锚点。

请在 DD 新增单独小节描述可执行的第一垂直切片：仅用户亲自输入并逐项确认的通用偏好；Identity owner home-tenant mapping receipt、每请求 capability-specific actor authorization receipt、Memory Owner operation/commit receipt；明确 W/T/M 物理表、关系、唯一键/幂等、append-only、索引、RLS fence、候选 Work TTL 与清理责任。每个未有明确设计决策的 profile 数值、KMS/key erase/角色名、vector engine、外部 owner 连接须明确标 `OPEN/需决策`，不能编造。加一个表级 coverage matrix；没有证据的 owner adapter/DDL 不得写成已实现。

本审查背景：当前 star-memory 只有 versioned DTO，star-pg-adapter 未找到 Memory repository；user-global receipt 与 home tenant resolver 尚待实现，目标 DB grants/RLS 未验证；WBS 10.7.2 / AC-MM-01..08 仍开放。Codebase Memory MCP 的 graph/search/coverage 返回 Transport closed，CodeGraph CLI 搜索宽泛，使用直接 source/doc fallback，并在结论标明范围。只修改这一个 DD 文件，更新版本/修订历史；不改 WBS/其它索引，不提交，不推送。不得回滚其它 agent 产出；完成后报告 line references 和 open design decisions。


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
