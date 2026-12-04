# 详细设计索引

> 更新：2026-12-04。本索引定位智能缺陷管理详细设计及其当前 WBS 状态；文档设计、源码实现、测试执行和目标环境验收是不同证据层级。

| 专题 | 要件 | 基本设计 | 详细设计 | WBS / 当前状态 |
|---|---|---|---|---|
| 智能缺陷管理 | [SRS v1.6](../requirements/SRS-DEFECT-INTELLIGENCE-001.md) | [BD v1.8](../basic-design/BD-DEFECT-INTELLIGENCE-001.md) | [DD v1.7](DD-DEFECT-INTELLIGENCE-001.md) | [WBS v1.7](../architecture/DEFECT-WBS-2026-11-23.md)；dev@4f8cc2c8：CA-01/05 OPEN，CA-02/03 PARTIAL，CA-04 文档工作 COMPLETE；AC-DI-01～08 NOT_RUN |

当前源码与定向测试基线为 dev@4f8cc2c8：19 个单元与 18 个生命周期测试通过，4 个 PostgreSQL 用例 ignored。migration 文件中的 15 表及 RLS 声明未在目标 PostgreSQL/Neon 执行；REST contract、浏览器 E2E、生产和稳定发布仍为 NOT_RUN/NO-GO.

CA03 的 schema 兼容、request digest、typed response replay 与授权后续修正已集成；4 个 PG 用例仍 ignored。旧活跃幂等回执最长 24 小时可能保留结果派生摘要；目标数据库是否存在此类记录未知，应先调查兼容/滚动策略，不预设迁移。
