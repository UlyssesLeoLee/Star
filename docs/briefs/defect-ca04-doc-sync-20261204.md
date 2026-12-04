# Brief: defect-ca04-doc-sync-20261204

**Agent**: codex-doc-sync
**Phase**: WBS-CA04
**Created**: 2026-12-04 00:40:35

---

目标：完成 WBS-CA-04 的缺陷模块文档对账，所有结论以本 worktree 可直接核验的当前 `dev` 源码为准。

授权与范围：用户已授权继续完成剩余 WBS，并授权子代理与隔离 worktree。你独占本 lane：codex/defect-ca04-doc-sync-20261204，D:\\Star\\.worktrees\\defect-ca04-doc-sync-20261204。仅可修改本 lane manifest 中的缺陷 SRS/BD/DD/WBS 和对应索引/本 brief/dispatch 输出；不得修改代码，不得触碰 docs/implementation-plans/**（用户要求保留该目录的 lane 登记），不得释放/覆盖其他 lane。你不是单独在仓库中工作；不要回滚、覆盖或清理其他 lane 的更改。请仅提交经核验的改动。

唯一目标文件范围：
- docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md
- docs/basic-design/BD-DEFECT-INTELLIGENCE-001.md
- docs/detailed-design/DD-DEFECT-INTELLIGENCE-001.md
- docs/architecture/DEFECT-WBS-2026-11-23.md
- docs/requirements/README.md
- docs/basic-design/README.md
- docs/detailed-design/README.md
- docs/briefs/defect-ca04-doc-sync-20261204.md 及 dispatcher 为本任务生成的 status/output/dispatch JSON 文件

当前基线：dev HEAD 为 `35e7e7225b2f80cc110eb1076c438a9c4973505d`。缺陷 CAS 实现提交 `744b5b63b63b3312ca927b78c0c38428084499bc` 是该 HEAD 的祖先。

已在父任务核实的代码/验收事实（你仍需针对文档中要改的主张直接核验源码；不能将摘要当作全部证据）：
1. `crates/domain-defect/src/pg_service.rs::transition_status_on_connection` 现在先拒绝缺失 `expected_version`，再执行幂等查找；非回执重放路径比较当前 `lifecycle_version`，使用 `i32::try_from` 拒绝溢出。四个新单测覆盖缺失、过期、匹配和溢出。
2. 当前 Rust 1.99.1 下，`cargo test -p domain-defect --all-targets -j 4` 实际结果：17 单元 +18 生命周期测试通过；4 个 PG 测试因缺少 `STAR_DEFECT_TEST_DATABASE_URL` 而 ignored。`rustfmt --edition 2021 --check crates/domain-defect/src/pg_service.rs` 通过。目标 PG/Neon、REST 契约、浏览器 E2E/生产仍未验收。整 crate fmt 检查被未改动测试文件的格式差异阻塞；clippy 被既有依赖/包内 lint 阻塞。
3. defect migration `db/migrations/2026-11-25-defect-domain-phase-a.sql` 当前存在，含 15 表及 ENABLE/FORCE RLS 声明；这不证明在目标 PG/Neon 已应用。
4. `crates/star-api-rest/src/routes/defects.rs::actor_from_session` 从已验签 `AuthUser` 拷贝 roles/projects 构建 `ActorContext`。WBS-CA-05（撤权后实时复验）仍 OPEN；不要把 JWT 验签或 issuer-verified 登录快照说成实时授权。WBS-CA-01（Lane/Worktree owner 绑定）和 WBS-CA-03（命令摘要/原样幂等回执）也仍 OPEN。
5. 最新缺陷 WBS v1.6 已把 WBS-CA-02 标为 PARTIAL：代码与单测完成，PG 集成未运行；真实 PG/Neon/E2E/发布门保持 NOT_RUN/NO-GO。

具体工作：
- 对照三个主设计文档中的当前实现状态表、追溯矩阵、验收描述和历史快照，只改写被当前源码证明过期的现在时主张；历史快照需保留日期并明确为历史，不得抹掉。
- 将缺陷要求、基本设计、详细设计与 DEFECT-WBS v1.6 的 WBS-CA-01..05 / AC-DI 状态与术语对齐。若某项没有源码或运行证据，保持 OPEN/PARTIAL/NOT_RUN，不得把草案写成已批准、已实现或已验收。
- 统一版本号、日期、索引中的链接/标题；只依据当前内容形成修订历史。禁止编造旧版本形态或没有 `git log -p --follow <file>` 证据的回溯叙事。
- 保持明确界线：实现源码、测试文件存在、测试执行通过、数据库真实执行、浏览器/生产验收是不同证据层级。

本 lane 的图证据说明：父代理在 D-Star Tier 2 对 `AuthUser`, `Claims`, `to_auth_user`, `actor_from_session`, `transition_status_on_connection` 做了 CodeGraph 结构查询。Codebase Memory MCP 的 `list_projects` 与 `check_index_coverage` 两次返回 `Transport closed`；coverage 未确认。父代理已对缺陷 CAS DTO、PG 实现及相关 WBS 段做直接文件读取。请把图索引/coverage 限制作为本轮已知限制，不要称覆盖完整；对你编辑文档引用的其他源码直接读取。

验证与提交：仅需 `git diff --check`、链接目标检查和 FR/AC/WBS ID 对照；本 lane 不运行测试。显式 `git add --` 本任务文件列表。commit author 用 `Ulysses <ulysses@mavis.local>`。commit subject/body 必须引用 `docs/briefs/defect-ca04-doc-sync-20261204.md` 与 `scripts/automation/dispatcher.py`。提交前检查 diff；提交后确认 branch 的提交和工作树状态。不要 rebase/merge 到 dev，也不要删除 worktree；父代理审核后集成。无证据则保留 OPEN，并在输出中列具体路径/缺口。


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
