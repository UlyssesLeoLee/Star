# Brief: memory-source-audit-20261203

**Agent**: worker
**Phase**: WBS-MEMORY-SOURCE-AUDIT-20261203
**Created**: 2026-12-03 18:08:15

---

独占文件：
- docs/reviews/MEMORY-MANAGEMENT-SOURCE-AUDIT-001.md
- 本 brief

任务：只做当前源码与资源 owner 接口审计，不改代码、SRS、基本设计或 WBS。核对 memory service/API、已有 owner APIs、数据库迁移和测试证据，形成可追溯的 source-of-truth 报告。不要凭接口名推断授权/持久化已接通，不编造历史；每项结论列文件与行号、正/反证据、验证状态和限制。

父上下文的 CodeGraph 证据（D:\Star 当前磁盘源码）：
- crates/star-memory/src/lib.rs:32-49 的 MemoryRecord 只有 record_id/tenant_id/agent_id/kind/content/created_at_ms/weight；不含 scope identity、source lineage、审批、revision、expiry。
- crates/star-memory/src/short_term.rs 与 long_term.rs 是进程内 HashMap/RwLock；短期按容量 eviction，长期 API 禁止物理删除但没有 DB 持久化。
- crates/star-api-rest/src/routes/memory.rs:52-100 使用内存 MemoryStore + OnceLock；router() 挂载 GET/POST/DELETE CRUD，无 actor extractor；create_record 于 184-190 将 tenant_id 设为 Uuid::nil()。
- crates/star-api-rest/src/lib.rs:170-190 将 /api/v1/memory 加入 production supplemental router；build_router() 还有 legacy mirror，外层是 auth stub。不要推断任一为真实授权。
- frontend/src/components/settings/MemorySettingsPanel.tsx:37-76 使用 localStorage，范围仅 global/project，不能作为 owner 或授权证据。
- crates/star-api-rest/tests/memory_endpoints.rs 是对内存 legacy endpoint 的功能测试，不证明当前 ActorContext、DB/RLS 或生产授权。
- MCP codebase-memory-mcp 本轮 transport closed；CodeGraph 可读当前源码但没有可用 coverage report。父任务用 rg 检查过相关 memory routes/files。必要时在 lane 内逐文件核验并将索引覆盖标为 unknown。
- E:\AssetsLake 在本机不存在；不要声称已复用/审核其中模块。仓库当前没有发现与这六个新 scope 对应的 memory schema。

审计范围：
1. 核验 Project/Lane、Worktree、Task Card、Canvas、Run/Agent 的 canonical identity/授权事实当前由谁拥有，分别是已实现 API、仅草案、还是未发现；具体查现有服务路由/DB migrations/测试。
2. 区分现有 star-memory 算法可复用部分与不符合 Memory Owner 的临时实现；确认用户全局 localStorage、legacy memory route、Agent Runtime MemoryRef 之间没有被误称同一存储。
3. 给 Phase 10 的 10.1-10.7 逐项列可确认事实、缺口、阻断和所需 owner receipt/API；不要用 review 报告把未批准设计变成实施授权。
4. 明确 production router 是否真的无授权及证据路径；若确认存在缺失，建议 fail-closed remediation，但本 lane 不改生产代码。
5. 仅提交本 lane 归属的审计报告与 brief。提交作者使用 Ulysses <ulysses@mavis.local>，commit subject/body 必须引用 docs/briefs/memory-source-audit-20261203.md 和 scripts/automation/dispatcher.py。不要运行测试。

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
