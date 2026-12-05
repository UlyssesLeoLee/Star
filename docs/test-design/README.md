# 专题测试设计索引

> 更新：2026-12-04。测试设计文档定义执行计划，不表示测试已经运行或通过。

| 专题 | 测试设计 | 要件/WBS | 当前状态 |
|---|---|---|---|
| 记忆范围与生命周期 | [TD-MEMORY-MANAGEMENT-001 v0.3](TD-MEMORY-MANAGEMENT-001.md) | [SRS](../requirements/SRS-MEMORY-MANAGEMENT-001.md) / [Lane Workspace Phase 10](../architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md) | contract slice 10/10；Identity home-anchor focused tests 7/7；adapter 42 unit + 1 non-DB integration passed，9 DB tests ignored；migration not applied；complete owner authorization/storage/RLS/KMS/Runtime/UI and AC-MM-01..08 OPEN/NOT_RUN |
| Google 登录、多租户与成员授权 | [TD-GOOGLE-TENANT-AUTH-001 v0.2](TD-GOOGLE-TENANT-AUTH-001.md) | [SRS](../requirements/SRS-GOOGLE-TENANT-AUTH-001.md) / [Lane Workspace Phase 11](../architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md) | verifier tests 6/6；Project owner API/currentness and project listing authorization are not connected; PG adapter database tests, target DB/RLS/OAuth/browser/integration tests and AC-GTA-01..13 NOT_RUN |

根级 [test-design.md](../test-design.md) 保留历史总册；新增专题的逐条追踪以本目录链接的专题文档为准。
