# Brief: memory-home-tenant-anchor-impl-20261204

**Agent**: worker
**Phase**: P10.7.2
**Created**: 2026-12-04 15:02:31

---

按 Phase 10.7.2 实现一个有界 Identity owner 纵切片。用户已确认：逻辑 `user-global` scope 仍是 actor 级；DB RLS anchor 必须是该 actor 不可变的 personal/home tenant；在 team tenant 上下文中访问仍需逐次 actor 授权。team session 的 claims.tenant_id 不能作为该 anchor 或授权事实。

只负责以下隔离 lane 文件：
- crates/star-pg-adapter/src/repository/google_tenant_auth.rs
- db/migrations/2026-12-05-google-home-tenant-anchor.sql

目标：为 Google Identity owner 增加按 actor 解析稳定 home-tenant anchor 的 typed repository operation；该 mapping 不是 read/write/review/forget 授权 receipt，也不能单独开放 Memory endpoint。为 identity_people.home_tenant_id 增加显式不可变 generation/fence（迁移必须兼容未知已有行），DB trigger 拒绝 home tenant/generation 变更。查询必须经 Identity owner 按 actor scope fail closed，不依赖 team tenant membership。保留 owner 事务边界与审计；不要直接访问该表的其他业务模块。目标 DB roles/grants 未知，不发明 runtime role 名称、不声称 RLS/部署已通过。若现有 PostgreSQL RLS context/owner contract 不足，报告阻断并保持实现 fail closed，不绕过 RLS。

验证：`py -3 scripts/automation/google_tenant_auth_implementation.py --preflight --migration-inventory`、受影响 Rust package 的定向 `cargo check` 与适配测试（若测试无匹配要明确写 0）、`git diff --check`、CypherGraph Guardian stamp/check。仅在本 lane 编辑上述两个文件。提交前报告确切差异、测试、migration 未应用状态与已知缺口；不推送。commit message 必须引用 `scripts/automation/google_tenant_auth_implementation.py` 和 brief 路径 `docs/briefs/memory-home-tenant-anchor-impl-20261204.md`。无证据的历史叙事禁止。

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
