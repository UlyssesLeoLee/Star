// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Backward-compatible facade re-exporting all 7 atomic per-domain Neon Postgres
 * FORCE RLS repositories from `@/lib/server/repositories/*`.
 */

export { isPostgresConfigured } from "@/lib/server/repositories/pgRlsExecutor";
export { loadEdgeStatePg, saveEdgeStatePg } from "@/lib/server/repositories/edgeStateRepo";
export {
  getSecurityAuditHeadPg,
  insertSecurityAuditPg,
  listSecurityAuditPg,
} from "@/lib/server/repositories/securityAuditRepo";
export {
  cosineSimilarityVector,
  countVectorsPg,
  isPgVectorHnswActive,
  searchVectorsPg,
  upsertVectorPg,
} from "@/lib/server/repositories/vectorRagRepo";
export { listA2aTasksPg, upsertA2aTaskPg } from "@/lib/server/repositories/a2aTasksRepo";
export {
  getLangGraphRecordPg,
  putLangGraphRecordPg,
} from "@/lib/server/repositories/langGraphRepo";
export {
  createInboxItemPg,
  deleteInboxItemPg,
  listInboxItemsPg,
  markAllInboxReadPg,
  updateInboxItemReadPg,
} from "@/lib/server/repositories/inboxRepo";
export {
  listActivePresencePg,
  upsertPresencePg,
  type PresenceEntry,
} from "@/lib/server/repositories/presenceRepo";
