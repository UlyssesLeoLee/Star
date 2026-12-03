/*
@cypher schema=1 source_sha256=16fcaed3c0ef215ec8b2e2b52ea12b1e8dca6b774b00e0c16f89033334929e09
MERGE (self:File {path:"frontend/src/lib/run/runDirectoryApi.ts"})
MERGE (create:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.createRunTaskCard",kind:"method"})
MERGE (createLegacy:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.createLegacyRunTaskCard",kind:"method"})
MERGE (transitionTask:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.transitionRunTaskCard",kind:"method"})
MERGE (reviewTask:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.reviewRunTaskCard",kind:"method"})
MERGE (projectRuns:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.listProjectRuns",kind:"method"})
MERGE (request:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.request",kind:"method"})
MERGE (mapTask:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::mapRunTaskCard",kind:"function"})
MERGE (validateTaskWrite:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::validateRunTaskCardWriteContext",kind:"function"})
MERGE (context:Type {id:"frontend/src/lib/run/runDirectoryApi.ts::RunContextEnvelope",kind:"type"})
MERGE (input:Type {id:"frontend/src/lib/run/runDirectoryApi.ts::CreateRunTaskCardInput",kind:"type"})
MERGE (lifecycleCommand:Type {id:"frontend/src/lib/run/runDirectoryApi.ts::RunTaskCardLifecycleCommand",kind:"type"})
MERGE (reviewCommand:Type {id:"frontend/src/lib/run/runDirectoryApi.ts::RunTaskCardReviewCommand",kind:"type"})
MERGE (runHref:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::canonicalRunHref",kind:"function"})
MERGE (self)-[:DEFINES]->(runHref)
MERGE (self)-[:DEFINES]->(create)
MERGE (self)-[:DEFINES]->(projectRuns)
MERGE (self)-[:DEFINES]->(request)
MERGE (self)-[:DEFINES]->(mapTask)
MERGE (self)-[:DEFINES]->(validateTaskWrite)
MERGE (create)-[:CALLS]->(request)
MERGE (create)-[:CALLS]->(mapTask)
MERGE (create)-[:USES_TYPE]->(context)
MERGE (create)-[:USES_TYPE]->(input)
MERGE (self)-[:DEFINES]->(createLegacy)
MERGE (self)-[:DEFINES]->(transitionTask)
MERGE (self)-[:DEFINES]->(reviewTask)
MERGE (createLegacy)-[:CALLS]->(request)
MERGE (createLegacy)-[:CALLS]->(mapTask)
MERGE (createLegacy)-[:USES_TYPE]->(context)
MERGE (createLegacy)-[:USES_TYPE]->(input)
MERGE (transitionTask)-[:CALLS]->(request)
MERGE (transitionTask)-[:CALLS]->(mapTask)
MERGE (transitionTask)-[:CALLS]->(validateTaskWrite)
MERGE (transitionTask)-[:USES_TYPE]->(context)
MERGE (transitionTask)-[:USES_TYPE]->(lifecycleCommand)
MERGE (reviewTask)-[:CALLS]->(request)
MERGE (reviewTask)-[:CALLS]->(mapTask)
MERGE (reviewTask)-[:CALLS]->(validateTaskWrite)
MERGE (reviewTask)-[:USES_TYPE]->(context)
MERGE (reviewTask)-[:USES_TYPE]->(reviewCommand)
MERGE (projectRuns)-[:CALLS]->(request)
MERGE (projectRuns)-[:CALLS]->(mapRun)
MERGE (biList:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.listRunTaskEvents",kind:"method"})
MERGE (biPage:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::mapRunBiTaskEventPage",kind:"function"})
MERGE (biItem:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::mapRunBiTaskEvent",kind:"function"})
MERGE (self)-[:DEFINES]->(biList)
MERGE (self)-[:DEFINES]->(biPage)
MERGE (self)-[:DEFINES]->(biItem)
MERGE (biList)-[:CALLS]->(request)
MERGE (biList)-[:CALLS]->(biPage)
MERGE (biPage)-[:CALLS]->(biItem)
// P0-lane: Lane 服务端实体方法
MERGE (listLanes:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.listLanes",kind:"method"})
MERGE (createLane:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.createLane",kind:"method"})
MERGE (listLaneWt:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.listLaneWorktrees",kind:"method"})
MERGE (attachWt:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::RunDirectoryApiClient.attachWorktreeToLane",kind:"method"})
MERGE (mapLane:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::mapLane",kind:"function"})
MERGE (mapLaneWt:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::mapLaneWorktree",kind:"function"})
MERGE (laneHref:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::canonicalLaneHref",kind:"function"})
MERGE (laneWtHref:Symbol {id:"frontend/src/lib/run/runDirectoryApi.ts::canonicalLaneWorktreeHref",kind:"function"})
MERGE (laneType:Type {id:"frontend/src/lib/run/runDirectoryApi.ts::AuthorizedRunLane",kind:"interface"})
MERGE (laneWtType:Type {id:"frontend/src/lib/run/runDirectoryApi.ts::LaneWorktree",kind:"interface"})
MERGE (self)-[:DEFINES]->(listLanes)
MERGE (self)-[:DEFINES]->(createLane)
MERGE (self)-[:DEFINES]->(listLaneWt)
MERGE (self)-[:DEFINES]->(attachWt)
MERGE (self)-[:DEFINES]->(mapLane)
MERGE (self)-[:DEFINES]->(mapLaneWt)
MERGE (self)-[:DEFINES]->(laneHref)
MERGE (self)-[:DEFINES]->(laneWtHref)
MERGE (self)-[:DEFINES]->(laneType)
MERGE (self)-[:DEFINES]->(laneWtType)
MERGE (listLanes)-[:CALLS]->(request)
MERGE (createLane)-[:CALLS]->(request)
MERGE (listLaneWt)-[:CALLS]->(request)
MERGE (attachWt)-[:CALLS]->(request)
MERGE (listLanes)-[:CALLS]->(mapLane)
MERGE (createLane)-[:CALLS]->(mapLane)
MERGE (listLaneWt)-[:CALLS]->(mapLaneWt)
@endcypher
*/
/* CYPHER STRUCTURE MANIFEST
CREATE (f:File {name:"frontend/src/lib/run/runDirectoryApi.ts",type:"file",language:"typescript"}),
 (error:Class {name:"RunDirectoryError",type:"class"}),(client:Class {name:"RunDirectoryApiClient",type:"class"}),
 (errorCtor:Function {name:"RunDirectoryError.constructor",type:"function"}),(token:Function {name:"readAccessToken",type:"function"}),
 (stage:Function {name:"awaitAbortable",type:"function"}),(stageCancel:Function {name:"cancelRequestStage",type:"function"}),(bodyCancel:Function {name:"cancelResponseBody",type:"function"}),(tokenProvider:Function {name:"RunAccessTokenProvider",type:"function"}),
 (expire:Function {name:"expireRunDirectoryRequest",type:"function"}),(setTimer:Function {name:"setTimeout",type:"function"}),(clearTimer:Function {name:"clearTimeout",type:"function"}),
 (controllerAbort:Function {name:"AbortController.abort",type:"function"}),(readerCancel:Function {name:"ReadableStreamDefaultReader.cancel",type:"function"}),(readerRead:Function {name:"ReadableStreamDefaultReader.read",type:"function"}),(readerRelease:Function {name:"ReadableStreamDefaultReader.releaseLock",type:"function"}),
 (deadline:Variable {name:"deadlineTimer",type:"variable"}),(timedOut:Variable {name:"timedOut",type:"variable"}),(timeout:Variable {name:"RUN_DIRECTORY_REQUEST_TIMEOUT_MS",type:"variable"}),
 (uuidPattern:Variable {name:"UUID",type:"variable"}),(responseLimit:Variable {name:"MAX_RESPONSE_BYTES",type:"variable"}),(pageSize:Variable {name:"RUN_DIRECTORY_PAGE_SIZE",type:"variable"}),
 (taskPageSize:Variable {name:"RUN_TASK_CARD_PAGE_SIZE",type:"variable"}),(taskResponseLimit:Variable {name:"MAX_RUN_TASK_CARD_RESPONSE_BYTES",type:"variable"}),
 (taskCreateTitleLimit:Variable {name:"RUN_TASK_CARD_CREATE_TITLE_MAX_CHARS",type:"variable"}),(taskCreateDescriptionLimit:Variable {name:"RUN_TASK_CARD_CREATE_DESCRIPTION_MAX_CHARS",type:"variable"}),(taskPriorities:Variable {name:"RUN_TASK_CARD_PRIORITIES",type:"variable"}),
 (project:Class {name:"AuthorizedRunProject",type:"class"}),(branch:Class {name:"CloudBranch",type:"class"}),
 (run:Class {name:"EngineeringRun",type:"class"}),(wt:Class {name:"RunWorktree",type:"class"}),
 (taskCard:Class {name:"RunTaskCard",type:"class"}),(taskPage:Class {name:"RunTaskCardPage",type:"class"}),(taskCreateInput:Class {name:"CreateRunTaskCardInput",type:"class"}),(taskPriority:Class {name:"RunTaskCardPriority",type:"class"}),
 (grant:Class {name:"RunAuthorization",type:"class"}),(context:Class {name:"RunContextEnvelope",type:"class"}),
 (page:Class {name:"DirectoryPage",type:"class"}),(options:Class {name:"RunDirectoryClientOptions",type:"class"}),
 (request:Function {name:"RunDirectoryApiClient.request",type:"function"}),
 (acquire:Function {name:"RunDirectoryApiClient.acquire",type:"function"}),(release:Function {name:"RunDirectoryApiClient.release",type:"function"}),
 (dispose:Function {name:"RunDirectoryApiClient.dispose",type:"function"}),(ctor:Function {name:"RunDirectoryApiClient.constructor",type:"function"}),
 (projects:Function {name:"RunDirectoryApiClient.listProjects",type:"function"}),(branches:Function {name:"RunDirectoryApiClient.listBranches",type:"function"}),(projectRuns:Function {name:"RunDirectoryApiClient.listProjectRuns",type:"function"}),
 (runs:Function {name:"RunDirectoryApiClient.listRuns",type:"function"}),(worktrees:Function {name:"RunDirectoryApiClient.listWorktrees",type:"function"}),
 (tasks:Function {name:"RunDirectoryApiClient.listRunWorkItems",type:"function"}),(createTaskCard:Function {name:"RunDirectoryApiClient.createRunTaskCard",type:"function"}),(createLegacyTaskCard:Function {name:"RunDirectoryApiClient.createLegacyRunTaskCard",type:"function"}),
 (resolve:Function {name:"RunDirectoryApiClient.getRunContext",type:"function"}),(compat:Function {name:"RunDirectoryApiClient.getWorktreeRunContext",type:"function"}),
 (record:Function {name:"record",type:"function"}),(text:Function {name:"boundedText",type:"function"}),(rawText:Function {name:"boundedString",type:"function"}),(id:Function {name:"uuid",type:"function"}),
 (nullable:Function {name:"nullableUuid",type:"function"}),(version:Function {name:"positiveVersion",type:"function"}),(boolean:Function {name:"boolean",type:"function"}),
 (projectMap:Function {name:"mapProject",type:"function"}),(branchMap:Function {name:"mapBranch",type:"function"}),(runMap:Function {name:"mapRun",type:"function"}),
 (wtMap:Function {name:"mapWorktree",type:"function"}),(grantMap:Function {name:"mapAuthorization",type:"function"}),(contextMap:Function {name:"mapRunContext",type:"function"}),
 (pageMap:Function {name:"mapPage",type:"function"}),(taskMap:Function {name:"mapRunTaskCard",type:"function"}),(taskBody:Function {name:"mapRunTaskCardBody",type:"function"}),(query:Function {name:"pageQuery",type:"function"}),(origin:Function {name:"trustedBaseUrl",type:"function"}),
 (json:Function {name:"readBoundedJson",type:"function"}),(abort:Function {name:"aborted",type:"function"}),(href:Function {name:"canonicalRunWorktreeHref",type:"function"}),
 (f)-[:CONTAINS]->(error),(error)-[:HAS_METHOD]->(errorCtor),(f)-[:CONTAINS]->(token),(f)-[:CONTAINS]->(stage),(stage)-[:CONTAINS]->(stageCancel),(json)-[:CONTAINS]->(bodyCancel),(stageCancel)-[:CALLS]->(abort),
 (token)-[:CALLS]->(stage),(token)-[:CALLS]->(tokenProvider),(json)-[:CALLS]->(stage),(json)-[:CALLS]->(bodyCancel),(request)-[:CALLS]->(stage),(request)-[:CALLS]->(token),
 (f)-[:CONTAINS]->(timeout),(request)-[:CONTAINS]->(deadline),(request)-[:CONTAINS]->(timedOut),(request)-[:CONTAINS]->(expire),
 (request)-[:CALLS]->(setTimer),(request)-[:CALLS]->(clearTimer),(request)-[:USES]->(deadline),(request)-[:USES]->(timedOut),(request)-[:USES]->(timeout),(expire)-[:USES]->(timedOut),
 (expire)-[:CALLS]->(controllerAbort),(dispose)-[:CALLS]->(controllerAbort),(bodyCancel)-[:CALLS]->(readerCancel),(json)-[:CALLS]->(readerRead),(json)-[:CALLS]->(readerRelease),
 (f)-[:CONTAINS]->(uuidPattern),(f)-[:CONTAINS]->(responseLimit),(f)-[:CONTAINS]->(pageSize),(f)-[:CONTAINS]->(taskPageSize),(f)-[:CONTAINS]->(taskResponseLimit),(id)-[:USES]->(uuidPattern),(json)-[:USES]->(responseLimit),(json)-[:USES]->(taskResponseLimit),(pageMap)-[:USES]->(pageSize),(taskMap)-[:USES]->(taskPageSize),(taskBody)-[:USES]->(taskPageSize),(query)-[:USES]->(pageSize),(tasks)-[:USES]->(taskResponseLimit),(tasks)-[:USES]->(taskPageSize),
 (f)-[:CONTAINS]->(client),(f)-[:CONTAINS]->(project),(f)-[:CONTAINS]->(branch),(f)-[:CONTAINS]->(run),(f)-[:CONTAINS]->(wt),(f)-[:CONTAINS]->(taskCard),(f)-[:CONTAINS]->(taskPage),(f)-[:CONTAINS]->(taskCreateInput),(f)-[:CONTAINS]->(taskPriority),(f)-[:CONTAINS]->(grant),(f)-[:CONTAINS]->(context),(f)-[:CONTAINS]->(page),(f)-[:CONTAINS]->(options),
 (f)-[:CONTAINS]->(taskCreateTitleLimit),(f)-[:CONTAINS]->(taskCreateDescriptionLimit),(f)-[:CONTAINS]->(taskPriorities),
 (f)-[:CONTAINS]->(record),(f)-[:CONTAINS]->(text),(f)-[:CONTAINS]->(rawText),(f)-[:CONTAINS]->(id),(f)-[:CONTAINS]->(nullable),(f)-[:CONTAINS]->(version),(f)-[:CONTAINS]->(boolean),(f)-[:CONTAINS]->(projectMap),(f)-[:CONTAINS]->(branchMap),(f)-[:CONTAINS]->(runMap),(f)-[:CONTAINS]->(wtMap),(f)-[:CONTAINS]->(taskMap),(f)-[:CONTAINS]->(taskBody),(f)-[:CONTAINS]->(grantMap),(f)-[:CONTAINS]->(contextMap),(f)-[:CONTAINS]->(pageMap),(f)-[:CONTAINS]->(query),(f)-[:CONTAINS]->(origin),(f)-[:CONTAINS]->(json),(f)-[:CONTAINS]->(abort),(f)-[:CONTAINS]->(href),
 (client)-[:HAS_METHOD]->(ctor),(client)-[:HAS_METHOD]->(request),(client)-[:HAS_METHOD]->(acquire),(client)-[:HAS_METHOD]->(release),(client)-[:HAS_METHOD]->(dispose),(client)-[:HAS_METHOD]->(projects),(client)-[:HAS_METHOD]->(branches),(client)-[:HAS_METHOD]->(projectRuns),(client)-[:HAS_METHOD]->(runs),(client)-[:HAS_METHOD]->(worktrees),(client)-[:HAS_METHOD]->(tasks),(client)-[:HAS_METHOD]->(createTaskCard),(client)-[:HAS_METHOD]->(createLegacyTaskCard),(client)-[:HAS_METHOD]->(resolve),(client)-[:HAS_METHOD]->(compat),
 (ctor)-[:CALLS]->(origin),(request)-[:CALLS]->(acquire),(request)-[:CALLS]->(release),(request)-[:CALLS]->(json),(request)-[:CALLS]->(dispose),(request)-[:CALLS]->(abort),(acquire)-[:CALLS]->(abort),
 (projects)-[:CALLS]->(request),(branches)-[:CALLS]->(request),(projectRuns)-[:CALLS]->(request),(projectRuns)-[:CALLS]->(record),(projectRuns)-[:CALLS]->(pageQuery),(projectRuns)-[:CALLS]->(pageMap),(projectRuns)-[:CALLS]->(runMap),(runs)-[:CALLS]->(request),(worktrees)-[:CALLS]->(request),(tasks)-[:CALLS]->(request),(tasks)-[:CALLS]->(taskBody),(createTaskCard)-[:CALLS]->(request),(createTaskCard)-[:CALLS]->(taskMap),(createTaskCard)-[:CALLS]->(record),(createTaskCard)-[:CALLS]->(text),(createTaskCard)-[:CALLS]->(rawText),(createTaskCard)-[:CALLS]->(id),(createTaskCard)-[:USES]->(taskCreateTitleLimit),(createTaskCard)-[:USES]->(taskCreateDescriptionLimit),(createTaskCard)-[:USES]->(taskPriorities),(createLegacyTaskCard)-[:CALLS]->(request),(createLegacyTaskCard)-[:CALLS]->(taskMap),(createLegacyTaskCard)-[:CALLS]->(record),(createLegacyTaskCard)-[:CALLS]->(text),(createLegacyTaskCard)-[:CALLS]->(rawText),(createLegacyTaskCard)-[:CALLS]->(id),(taskBody)-[:CALLS]->(taskMap),(resolve)-[:CALLS]->(request),(compat)-[:CALLS]->(request),
 (projects)-[:CALLS]->(pageMap),(branches)-[:CALLS]->(pageMap),(projectRuns)-[:CALLS]->(pageMap),(runs)-[:CALLS]->(pageMap),(worktrees)-[:CALLS]->(pageMap),(resolve)-[:CALLS]->(contextMap),(compat)-[:CALLS]->(contextMap),
 (pageMap)-[:CALLS]->(record),(pageMap)-[:CALLS]->(text),(branchMap)-[:CALLS]->(record),(branchMap)-[:CALLS]->(id),(runMap)-[:CALLS]->(record),(runMap)-[:CALLS]->(id),(wtMap)-[:CALLS]->(record),(wtMap)-[:CALLS]->(id),(taskMap)-[:CALLS]->(record),(taskMap)-[:CALLS]->(text),(taskMap)-[:CALLS]->(rawText),(taskMap)-[:CALLS]->(id),(taskMap)-[:CALLS]->(nullable),(taskMap)-[:CALLS]->(version),(taskBody)-[:CALLS]->(record),(taskBody)-[:CALLS]->(taskMap),(taskBody)-[:CALLS]->(id),(contextMap)-[:CALLS]->(branchMap),(contextMap)-[:CALLS]->(runMap),(contextMap)-[:CALLS]->(wtMap),(contextMap)-[:CALLS]->(grantMap),(nullable)-[:CALLS]->(id),(href)-[:CALLS]->(id);
*/

export type RunAccessTokenProvider = () => Promise<string | null>;
export interface AuthorizedRunProject { project_id: string; role: string }
export interface CloudBranch {
  branch_id: string; project_id: string; repository_id: string; name: string;
  full_ref: string; head_commit_id: string | null; state: string; version: number;
}
export interface EngineeringRun {
  engineering_run_id: string; project_id: string; repository_id: string | null; branch_id: string | null;
  title: string; state: string; owner_user_id: string | null; version: number;
}
export interface RunWorktree {
  worktree_id: string; engineering_run_id: string; project_id: string; repository_id: string;
  workspace_id: string; name: string; branch: string; human_state: string; machine_state: string;
  agent_id: string | null; agent_session_id: string | null; runtime_id: string | null;
  archived: boolean; version: number; binding_id: string; binding_version: number;
  project_binding_id: string; project_binding_version: number;
}
/** 服务端 Lane 实体 (P0-lane): 无远端关联也能存在, repository_binding/branch_binding 为 null = 未绑定 */
export interface AuthorizedRunLane {
  lane_id: string; project_id: string; name: string; description: string | null;
  created_by: string; lock_version: number; created_at: string; updated_at: string;
  repository_binding: string | null; branch_binding: string | null;
}
/** Lane 维度 Worktree (P0-lane): engineering_run_id 为 null = 未挂 Run (诚实标注, 不伪造) */
export interface LaneWorktree {
  worktree_id: string; lane_id: string; project_id: string; repository_id: string;
  name: string; branch: string; human_state: string; machine_state: string;
  runtime_id: string | null; agent_id: string | null; agent_session_id: string | null;
  archived: boolean; version: number; binding_id: string; binding_version: number;
  engineering_run_id: string | null;
}
export interface RunAuthorization { binding_id: string; role: string; version: number }
export interface RunContextEnvelope {
  run_context: {
    tenant_id: string; project_id: string; repository_id: string | null; branch_id: string | null;
    engineering_run_id: string; actor_id: string; actor_kind: string;
    authorization: { project: RunAuthorization; branch: RunAuthorization | null; engineering_run: RunAuthorization };
    granted_scopes: string[]; context_version: string; resolved_at: string; correlation_id: string;
  };
  branch: CloudBranch | null; engineering_run: EngineeringRun; focus: RunWorktree | null; focus_version: string | null;
  capabilities: { task_cards_available: boolean; run_owned_apps_available: boolean; execution_admission_available: boolean };
}
export interface DirectoryPage<T> { rows: T[]; limit: number; next_cursor: string | null }
export interface RunTaskCard {
  work_item_id: string;
  item_type: string;
  title: string;
  description: string;
  priority: string;
  labels: string[];
  lifecycle: {
    status: string;
    review_state: string;
    active_worktree_id: string | null;
    claimed_by_user_id: string | null;
    claim_expires_at: string | null;
    version: number;
    updated_at: string;
  };
  metadata_updated_at: string;
  // per 2026-11-21: branch 隔离 — 服务端下发 branch_id (UUID) + 当前分支名;
  // 旧服务端未下发时为 null (未绑定, 全局可见)
  branch_id: string | null;
  branch_name: string | null;
}
export interface RunTaskCardPage { rows: RunTaskCard[]; limit: number; next_after: string | null }
export type RunTaskCardPriority = "low" | "medium" | "high" | "urgent";
export interface CreateRunTaskCardInput {
  title: string;
  description: string;
  priority: RunTaskCardPriority;
  correlation_id: string;
}
export type RunTaskCardTargetStatus = "pending" | "claimed" | "in_progress" | "completed" | "failed" | "cancelled";
export type RunTaskCardReviewAction = "submit" | "accept" | "reject";
export interface RunTaskCardLifecycleCommand {
  target_status: RunTaskCardTargetStatus;
  expected_version: number;
  correlation_id: string;
  reason?: string;
}
export interface RunTaskCardReviewCommand {
  action: RunTaskCardReviewAction;
  expected_version: number;
  correlation_id: string;
  reason?: string;
}
export interface RunBiTaskEventCursor { before_occurred_at: string; before_event_id: string }
export interface RunBiTaskEventItem {
  event_id: string; work_item_id: string; aggregate_type: string; aggregate_version: number;
  event_type: string; schema_version: number; occurred_at: string;
  lifecycle_status: string | null; review_state: string | null; from_status: string | null;
  to_status: string | null; owner_changed: boolean;
}
export interface RunBiTaskEventPage {
  project_id: string; engineering_run_id: string; items: RunBiTaskEventItem[]; has_more: boolean;
  next_cursor: RunBiTaskEventCursor | null;
  coverage: { completeness: "unknown"; freshness: "unknown"; basis: string };
}
const RUN_BI_TASK_EVENT_PAGE_SIZE = 50;

export interface RunDirectoryClientOptions {
  getAccessToken: RunAccessTokenProvider;
  baseUrl?: string;
  /** Supplied by the trusted host, never by route/query input. */
  trustedOrigins?: readonly string[];
  fetcher?: typeof fetch;
  onAuthorizationError?: () => void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_RESPONSE_BYTES = 512 * 1024;
export const RUN_DIRECTORY_PAGE_SIZE = 50;
export const RUN_TASK_CARD_PAGE_SIZE = 12;
const MAX_RUN_TASK_CARD_RESPONSE_BYTES = 2 * 1024 * 1024;
export const RUN_TASK_CARD_CREATE_TITLE_MAX_CHARS = 500;
export const RUN_TASK_CARD_CREATE_DESCRIPTION_MAX_CHARS = 20_000;
export const RUN_TASK_CARD_PRIORITIES: readonly RunTaskCardPriority[] = ["low", "medium", "high", "urgent"];
export const RUN_DIRECTORY_REQUEST_TIMEOUT_MS = 15_000;

export class RunDirectoryError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = "RunDirectoryError";
  }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new RunDirectoryError(0, "invalid_projection", "服务端目录响应无效。");
  return value as Record<string, unknown>;
}
function boundedText(value: unknown, max = 256): string {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new RunDirectoryError(0, "invalid_projection", "服务端目录字段无效。");
  }
  return value;
}
function boundedString(value: unknown, max: number): string {
  if (typeof value !== "string" || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw new RunDirectoryError(0, "invalid_projection", "服务端任务字段无效。");
  }
  return value;
}
function uuid(value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new RunDirectoryError(0, "invalid_identity", "目录身份无效。");
  return value.toLowerCase();
}
function biProjectionError(): never {
  throw new RunDirectoryError(0, "invalid_projection", "LANE 分析事件响应无效。");
}
function biKeys(row: Record<string, unknown>, keys: string[]): void {
  if (Object.keys(row).length !== keys.length || Object.keys(row).some((key) => !keys.includes(key))) biProjectionError();
}
function biTimestamp(value: unknown): string {
  const text = boundedText(value, 64);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(text) || !Number.isFinite(Date.parse(text))) biProjectionError();
  return text;
}
function biCompareTime(left: string, right: string): number {
  const millis = Date.parse(left) - Date.parse(right);
  if (millis) return millis;
  const tail = (text: string) => Number((/\.(\d+)(?:Z|[+-])/.exec(text)?.[1] ?? "").padEnd(9, "0").slice(3));
  return tail(left) - tail(right);
}
function biAfter(item: RunBiTaskEventItem, cursor: RunBiTaskEventCursor): boolean {
  const time = biCompareTime(item.occurred_at, cursor.before_occurred_at);
  return time < 0 || (time === 0 && item.event_id > cursor.before_event_id);
}
function mapRunBiTaskEvent(value: unknown): RunBiTaskEventItem {
  const row = record(value);
  biKeys(row, ["event_id", "work_item_id", "aggregate_type", "aggregate_version", "event_type", "schema_version", "occurred_at", "lifecycle_status", "review_state", "from_status", "to_status", "owner_changed"]);
  const nullable = (field: unknown) => field === null ? null : boundedText(field, 128);
  return {
    event_id: uuid(row.event_id), work_item_id: uuid(row.work_item_id),
    aggregate_type: boundedText(row.aggregate_type, 128), aggregate_version: positiveVersion(row.aggregate_version),
    event_type: boundedText(row.event_type, 128), schema_version: positiveVersion(row.schema_version),
    occurred_at: biTimestamp(row.occurred_at), lifecycle_status: nullable(row.lifecycle_status),
    review_state: nullable(row.review_state), from_status: nullable(row.from_status), to_status: nullable(row.to_status),
    owner_changed: boolean(row.owner_changed),
  };
}
function mapRunBiTaskEventPage(value: unknown, run: EngineeringRun, cursor?: RunBiTaskEventCursor): RunBiTaskEventPage {
  const row = record(value);
  biKeys(row, ["project_id", "engineering_run_id", "items", "has_more", "next_cursor", "coverage"]);
  if (uuid(row.project_id) !== uuid(run.project_id) || uuid(row.engineering_run_id) !== uuid(run.engineering_run_id)) {
    throw new RunDirectoryError(0, "scope_mismatch", "分析事件不属于当前 Project 或 LANE。");
  }
  if (!Array.isArray(row.items) || row.items.length > RUN_BI_TASK_EVENT_PAGE_SIZE) biProjectionError();
  const items = row.items.map(mapRunBiTaskEvent);
  if (new Set(items.map((item) => item.event_id)).size !== items.length) biProjectionError();
  items.forEach((item, index) => {
    const previous = index ? { before_occurred_at: items[index - 1].occurred_at, before_event_id: items[index - 1].event_id } : cursor;
    if (previous && !biAfter(item, previous)) biProjectionError();
  });
  const hasMore = boolean(row.has_more);
  let next: RunBiTaskEventCursor | null = null;
  if (hasMore) {
    if (!items.length) biProjectionError();
    const raw = record(row.next_cursor);
    biKeys(raw, ["before_occurred_at", "before_event_id"]);
    next = { before_occurred_at: biTimestamp(raw.before_occurred_at), before_event_id: uuid(raw.before_event_id) };
    const last = items[items.length - 1];
    if (next.before_event_id !== last.event_id || biCompareTime(next.before_occurred_at, last.occurred_at) !== 0) biProjectionError();
  } else if (row.next_cursor !== null) biProjectionError();
  const coverage = record(row.coverage);
  biKeys(coverage, ["completeness", "freshness", "basis"]);
  if (coverage.completeness !== "unknown" || coverage.freshness !== "unknown") biProjectionError();
  return { project_id: uuid(row.project_id), engineering_run_id: uuid(row.engineering_run_id), items, has_more: hasMore,
    next_cursor: next, coverage: { completeness: "unknown", freshness: "unknown", basis: boundedText(coverage.basis, 512) } };
}
function nullableUuid(value: unknown): string | null { return value === null ? null : uuid(value); }
function positiveVersion(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) throw new RunDirectoryError(0, "invalid_projection", "目录版本无效。");
  return value as number;
}
function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new RunDirectoryError(0, "invalid_projection", "目录能力字段无效。");
  return value;
}
function mapProject(value: unknown): AuthorizedRunProject {
  const row = record(value);
  return { project_id: uuid(row.project_id), role: boundedText(row.role, 64) };
}
function mapBranch(value: unknown): CloudBranch {
  const row = record(value);
  return {
    branch_id: uuid(row.branch_id), project_id: uuid(row.project_id), repository_id: uuid(row.repository_id),
    name: boundedText(row.name), full_ref: boundedText(row.full_ref, 512),
    head_commit_id: row.head_commit_id === null ? null : boundedText(row.head_commit_id, 128),
    state: boundedText(row.state, 64), version: positiveVersion(row.version),
  };
}
function mapRun(value: unknown): EngineeringRun {
  const row = record(value);
  return {
    engineering_run_id: uuid(row.engineering_run_id), project_id: uuid(row.project_id),
    repository_id: nullableUuid(row.repository_id), branch_id: nullableUuid(row.branch_id), title: boundedText(row.title, 500),
    state: boundedText(row.state, 64), owner_user_id: nullableUuid(row.owner_user_id), version: positiveVersion(row.version),
  };
}
function mapWorktree(value: unknown): RunWorktree {
  const row = record(value);
  return {
    worktree_id: uuid(row.worktree_id), engineering_run_id: uuid(row.engineering_run_id),
    project_id: uuid(row.project_id), repository_id: uuid(row.repository_id), workspace_id: uuid(row.workspace_id),
    name: boundedText(row.name), branch: boundedString(row.branch, 512), human_state: boundedText(row.human_state, 64),
    machine_state: boundedText(row.machine_state, 64), agent_id: nullableUuid(row.agent_id),
    agent_session_id: nullableUuid(row.agent_session_id), runtime_id: nullableUuid(row.runtime_id),
    archived: boolean(row.archived), version: positiveVersion(row.version), binding_id: uuid(row.binding_id),
    binding_version: positiveVersion(row.binding_version), project_binding_id: uuid(row.project_binding_id),
    project_binding_version: positiveVersion(row.project_binding_version),
  };
}
function laneTimestamp(value: unknown): string {
  const text = boundedText(value, 64);
  if (!Number.isFinite(Date.parse(text))) throw new RunDirectoryError(0, "invalid_projection", "Lane 时间字段无效。");
  return text;
}
function mapLane(value: unknown): AuthorizedRunLane {
  const row = record(value);
  return {
    lane_id: uuid(row.lane_id), project_id: uuid(row.project_id),
    name: boundedText(row.name, 128),
    description: row.description === null ? null : boundedString(row.description, 2000),
    created_by: uuid(row.created_by), lock_version: positiveVersion(row.lock_version),
    created_at: laneTimestamp(row.created_at), updated_at: laneTimestamp(row.updated_at),
    repository_binding: nullableUuid(row.repository_binding),
    branch_binding: nullableUuid(row.branch_binding),
  };
}
function mapLaneWorktree(value: unknown): LaneWorktree {
  const row = record(value);
  return {
    worktree_id: uuid(row.worktree_id), lane_id: uuid(row.lane_id),
    project_id: uuid(row.project_id), repository_id: uuid(row.repository_id),
    name: boundedText(row.name), branch: boundedString(row.branch, 512),
    human_state: boundedText(row.human_state, 64), machine_state: boundedText(row.machine_state, 64),
    runtime_id: nullableUuid(row.runtime_id), agent_id: nullableUuid(row.agent_id),
    agent_session_id: nullableUuid(row.agent_session_id), archived: boolean(row.archived),
    version: positiveVersion(row.version), binding_id: uuid(row.binding_id),
    binding_version: positiveVersion(row.binding_version),
    engineering_run_id: nullableUuid(row.engineering_run_id),
  };
}
function mapAuthorization(value: unknown): RunAuthorization {
  const row = record(value);
  return { binding_id: uuid(row.binding_id), role: boundedText(row.role, 64), version: positiveVersion(row.version) };
}
function mapRunContext(value: unknown): RunContextEnvelope {
  const envelope = record(value);
  const raw = record(envelope.run_context);
  const authorization = record(raw.authorization);
  const capabilities = record(envelope.capabilities);
  const branch = envelope.branch === null ? null : mapBranch(envelope.branch);
  const run = mapRun(envelope.engineering_run);
  const focus = envelope.focus === null ? null : mapWorktree(envelope.focus);
  if (!Array.isArray(raw.granted_scopes) || raw.granted_scopes.length > 128) throw new RunDirectoryError(0, "invalid_projection", "授权范围响应无效。");
  const context = {
    tenant_id: uuid(raw.tenant_id), project_id: uuid(raw.project_id), repository_id: nullableUuid(raw.repository_id),
    branch_id: nullableUuid(raw.branch_id), engineering_run_id: uuid(raw.engineering_run_id),
    actor_id: uuid(raw.actor_id), actor_kind: boundedText(raw.actor_kind, 32),
    authorization: {
      project: mapAuthorization(authorization.project),
      branch: authorization.branch === null ? null : mapAuthorization(authorization.branch),
      engineering_run: mapAuthorization(authorization.engineering_run),
    },
    granted_scopes: raw.granted_scopes.map((scope) => boundedText(scope, 128)),
    context_version: boundedText(raw.context_version, 1024), resolved_at: boundedText(raw.resolved_at, 64), correlation_id: uuid(raw.correlation_id),
  };
  if (!Number.isFinite(Date.parse(context.resolved_at)) || context.project_id !== run.project_id ||
    context.repository_id !== run.repository_id || context.branch_id !== run.branch_id ||
    context.engineering_run_id !== run.engineering_run_id ||
    ((context.branch_id === null) !== (branch === null)) ||
    (branch && (branch.project_id !== context.project_id || branch.repository_id !== context.repository_id || branch.branch_id !== context.branch_id)) ||
    (focus && (focus.project_id !== context.project_id ||
      (context.repository_id !== null && focus.repository_id !== context.repository_id) ||
      focus.engineering_run_id !== context.engineering_run_id))) {
    throw new RunDirectoryError(0, "scope_mismatch", "RunContext 的 Project、Branch、LANE 或 Worktree 关联不一致。");
  }
  const focusVersion = envelope.focus_version === null ? null : boundedText(envelope.focus_version, 1024);
  if ((focus === null) !== (focusVersion === null)) throw new RunDirectoryError(0, "scope_mismatch", "Checkout 焦点版本与 Worktree 不一致。");
  return { run_context: context, branch, engineering_run: run, focus, focus_version: focusVersion, capabilities: {
    task_cards_available: boolean(capabilities.task_cards_available),
    run_owned_apps_available: boolean(capabilities.run_owned_apps_available), execution_admission_available: boolean(capabilities.execution_admission_available),
  } };
}
function mapPage<T>(value: unknown, field: string, map: (row: unknown) => T, identity: (row: T) => string): DirectoryPage<T> {
  const envelope = record(value);
  if (!Number.isSafeInteger(envelope.limit) || (envelope.limit as number) < 1 || (envelope.limit as number) > RUN_DIRECTORY_PAGE_SIZE ||
    !Array.isArray(envelope[field]) || (envelope[field] as unknown[]).length > (envelope.limit as number)) {
    throw new RunDirectoryError(0, "invalid_page", "服务端目录页超过请求上限或格式无效。");
  }
  const rows = (envelope[field] as unknown[]).map(map);
  if (new Set(rows.map(identity)).size !== rows.length) throw new RunDirectoryError(0, "duplicate_identity", "服务端目录页包含重复身份。");
  const nextCursor = envelope.next_cursor === null ? null : boundedText(envelope.next_cursor, 1024);
  if (nextCursor !== null && rows.length === 0) throw new RunDirectoryError(0, "invalid_page", "空目录页返回了无效游标。");
  return { rows, limit: envelope.limit as number, next_cursor: nextCursor };
}
function mapRunTaskCard(value: unknown): RunTaskCard {
  const row = record(value);
  const lifecycle = record(row.lifecycle);
  if (!Array.isArray(row.labels) || row.labels.length > 100) throw new RunDirectoryError(0, "invalid_projection", "任务标签列表无效。");
  const labels: string[] = [];
  for (const label of row.labels) labels.push(boundedText(label, 128));
  const claimExpiresAt = lifecycle.claim_expires_at === undefined || lifecycle.claim_expires_at === null
    ? null
    : boundedText(lifecycle.claim_expires_at, 64);
  if (claimExpiresAt !== null && !Number.isFinite(Date.parse(claimExpiresAt))) {
    throw new RunDirectoryError(0, "invalid_projection", "任务领取有效期无效。");
  }
  const task = {
    work_item_id: uuid(row.work_item_id),
    item_type: boundedText(row.item_type, 64),
    title: boundedText(row.title, 500),
    description: boundedString(row.description, 100_000),
    priority: boundedText(row.priority, 32),
    labels,
    lifecycle: {
      status: boundedText(lifecycle.status, 64),
      review_state: boundedText(lifecycle.review_state, 64),
      active_worktree_id: nullableUuid(lifecycle.active_worktree_id),
      claimed_by_user_id: lifecycle.claimed_by_user_id === undefined
        ? null
        : nullableUuid(lifecycle.claimed_by_user_id),
      claim_expires_at: claimExpiresAt,
      version: positiveVersion(lifecycle.version),
      updated_at: boundedText(lifecycle.updated_at, 64),
    },
    metadata_updated_at: boundedText(row.metadata_updated_at, 64),
    // per 2026-11-21: branch 隔离投影 (旧服务端无此字段 → null, 向后兼容)
    branch_id: row.branch_id === undefined || row.branch_id === null ? null : uuid(row.branch_id),
    branch_name: row.branch_name === undefined || row.branch_name === null ? null : boundedText(row.branch_name, 255),
  };
  if (!Number.isFinite(Date.parse(task.lifecycle.updated_at)) || !Number.isFinite(Date.parse(task.metadata_updated_at))) {
    throw new RunDirectoryError(0, "invalid_projection", "Task Card 时间字段无效。");
  }
  return task;
}
function validateRunTaskCardWriteContext(context: RunContextEnvelope): {
  runId: string;
  projectId: string;
  focusWorktreeId: string | null;
} {
  const run = context.engineering_run;
  const runId = uuid(run.engineering_run_id);
  const projectId = uuid(run.project_id);
  const repositoryId = run.repository_id === null ? null : uuid(run.repository_id);
  const branchId = run.branch_id === null ? null : uuid(run.branch_id);
  const focus = context.focus;
  if (uuid(context.run_context.project_id) !== projectId ||
    uuid(context.run_context.engineering_run_id) !== runId ||
    context.run_context.repository_id !== repositoryId || context.run_context.branch_id !== branchId ||
    (branchId === null) !== (context.branch === null) ||
    (context.branch !== null && (uuid(context.branch.branch_id) !== branchId ||
      uuid(context.branch.project_id) !== projectId || uuid(context.branch.repository_id) !== repositoryId)) ||
    (focus !== null && (focus.archived || uuid(focus.engineering_run_id) !== runId ||
      uuid(focus.project_id) !== projectId ||
      (repositoryId !== null && uuid(focus.repository_id) !== repositoryId)))) {
    throw new RunDirectoryError(0, "scope_mismatch", "当前 LANE、Branch 或 Worktree 焦点关联不一致，不能更新任务卡。");
  }
  if (!context.run_context.granted_scopes.includes("work-item:write")) {
    throw new RunDirectoryError(403, "insufficient_scope", "当前 LANE 会话没有更新任务卡的授权。");
  }
  if (!context.capabilities.task_cards_available) {
    throw new RunDirectoryError(403, "task_cards_unavailable", "当前 LANE 尚未开放 Task Cards。");
  }
  return { runId, projectId, focusWorktreeId: focus ? uuid(focus.worktree_id) : null };
}

function mapRunTaskCardBody(value: unknown, run: EngineeringRun, after?: string): RunTaskCardPage {
  const envelope = record(value);
  if (uuid(envelope.engineering_run_id) !== run.engineering_run_id || uuid(envelope.project_id) !== run.project_id ||
    nullableUuid(envelope.repository_id) !== run.repository_id || nullableUuid(envelope.branch_id) !== run.branch_id ||
    envelope.limit !== RUN_TASK_CARD_PAGE_SIZE || !Array.isArray(envelope.work_items) || envelope.work_items.length > RUN_TASK_CARD_PAGE_SIZE) {
    throw new RunDirectoryError(0, "scope_mismatch", "Task Card 返回页不属于请求的 LANE 或超过分页上限。");
  }
  const rows: RunTaskCard[] = [];
  for (const item of envelope.work_items) {
    const row = mapRunTaskCard(item);
    if (uuid(record(item).task_card_id) !== row.work_item_id) throw new RunDirectoryError(0, "scope_mismatch", "Task Card 标识与 Work Item 不一致。");
    rows.push(row);
  }
  const identities = new Set<string>();
  for (const row of rows) {
    if (identities.has(row.work_item_id)) throw new RunDirectoryError(0, "duplicate_identity", "Task Card 页面包含重复任务身份。");
    identities.add(row.work_item_id);
  }
  const nextAfter = envelope.next_after === null ? null : uuid(envelope.next_after);
  const lastRow = rows[rows.length - 1];
  if (nextAfter !== null && (rows.length !== RUN_TASK_CARD_PAGE_SIZE || lastRow?.work_item_id !== nextAfter || nextAfter === after)) {
    throw new RunDirectoryError(0, "invalid_page", "Task Card 页面返回了无效游标。");
  }
  return { rows, limit: RUN_TASK_CARD_PAGE_SIZE, next_after: nextAfter };
}
function pageQuery(cursor?: string): string {
  const query = new URLSearchParams({ limit: String(RUN_DIRECTORY_PAGE_SIZE) });
  if (cursor) query.set("cursor", boundedText(cursor, 1024));
  return query.toString();
}
function trustedBaseUrl(baseUrl: string, trustedOrigins: readonly string[]): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!base) return "";
  if (base.startsWith("/") && !base.startsWith("//") && !/[?#\\]/.test(base)) return base;
  let url: URL;
  try { url = new URL(base); } catch { throw new RunDirectoryError(0, "invalid_origin", "LANE Directory API 地址无效。"); }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) || url.username || url.password || url.search || url.hash || !trustedOrigins.includes(url.origin)) {
    throw new RunDirectoryError(0, "untrusted_origin", "LANE Directory API 必须使用宿主授权的地址。");
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}
async function readBoundedJson(response: Response, signal: AbortSignal, maxBytes = MAX_RESPONSE_BYTES): Promise<unknown> {
  if (!response.body) throw new RunDirectoryError(0, "invalid_projection", "目录响应为空。");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  let complete = false;
  const cancel = function cancelResponseBody() { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      const chunk = await awaitAbortable(() => reader.read(), signal);
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) throw new RunDirectoryError(0, "response_limit", "目录响应超过资源上限。");
      text += decoder.decode(chunk.value, { stream: true });
    }
    complete = true;
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!complete) cancel();
    reader.releaseLock();
  }
}
function aborted(): DOMException { return new DOMException("LANE Directory request cancelled", "AbortError"); }
/** Release the request slot even if a trusted host operation ignores AbortSignal. */
function awaitAbortable<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(aborted());
  return new Promise((resolve, reject) => {
    const cancel = function cancelRequestStage() { signal.removeEventListener("abort", cancel); reject(aborted()); };
    signal.addEventListener("abort", cancel, { once: true });
    Promise.resolve().then(() => {
      if (signal.aborted) throw aborted();
      return operation();
    }).then((result) => {
      signal.removeEventListener("abort", cancel);
      if (signal.aborted) reject(aborted()); else resolve(result);
    }, (error: unknown) => { signal.removeEventListener("abort", cancel); reject(error); });
  });
}
function readAccessToken(provider: RunAccessTokenProvider, signal: AbortSignal): Promise<string | null> { return awaitAbortable(provider, signal); }

export class RunDirectoryApiClient {
  private readonly baseUrl: string;
  private readonly lifetime = new AbortController();
  private running = 0;
  private readonly waiters: Array<{ signal: AbortSignal; start: () => void; cancel: () => void }> = [];
  constructor(private readonly options: RunDirectoryClientOptions) {
    this.baseUrl = trustedBaseUrl(options.baseUrl ?? "", options.trustedOrigins ?? []);
  }
  dispose(): void { this.lifetime.abort(); }
  private acquire(signal: AbortSignal): Promise<void> {
    if (signal.aborted) return Promise.reject(aborted());
    if (this.running < 2) { this.running += 1; return Promise.resolve(); }
    if (this.waiters.length >= 16) return Promise.reject(new RunDirectoryError(0, "queue_limit", "目录请求队列已满，请稍后重试。"));
    return new Promise((resolve, reject) => {
      const waiter = {
        signal,
        start: () => { signal.removeEventListener("abort", waiter.cancel); this.running += 1; resolve(); },
        cancel: () => { const index = this.waiters.indexOf(waiter); if (index >= 0) this.waiters.splice(index, 1); reject(aborted()); },
      };
      this.waiters.push(waiter);
      signal.addEventListener("abort", waiter.cancel, { once: true });
    });
  }
  private release(): void {
    this.running -= 1;
    const next = this.waiters.shift();
    if (next) next.start();
  }
  private async request(
    path: string,
    signal?: AbortSignal,
    maxResponseBytes = MAX_RESPONSE_BYTES,
    mutation?: { method: "POST"; body: string; idempotencyKey: string },
  ): Promise<unknown> {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const signals = signal ? [signal, this.lifetime.signal] : [this.lifetime.signal];
    for (const source of signals) { source.addEventListener("abort", cancel, { once: true }); if (source.aborted) cancel(); }
    let timedOut = false;
    const deadlineTimer = setTimeout(function expireRunDirectoryRequest() {
      if (!controller.signal.aborted) { timedOut = true; controller.abort(); }
    }, RUN_DIRECTORY_REQUEST_TIMEOUT_MS);
    let acquired = false;
    try {
      await this.acquire(controller.signal);
      acquired = true;
      const token = (await readAccessToken(this.options.getAccessToken, controller.signal))?.trim();
      if (controller.signal.aborted) throw aborted();
      if (!token) {
        this.dispose(); this.options.onAuthorizationError?.();
        throw new RunDirectoryError(401, "session_required", "需要宿主提供已认证的用户会话。");
      }
      const response = await awaitAbortable(() => (this.options.fetcher ?? fetch)(`${this.baseUrl}${path}`, {
        ...(mutation ? { method: mutation.method, body: mutation.body } : {}),
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
          ...(mutation ? { "Content-Type": "application/json", "Idempotency-Key": mutation.idempotencyKey } : {}),
        },
        credentials: "omit", cache: "no-store", redirect: "error", signal: controller.signal,
      }), controller.signal);
      if (response.status === 401) {
        this.dispose(); this.options.onAuthorizationError?.();
        throw new RunDirectoryError(response.status, "session_expired", "用户会话已失效，请重新登录。");
      }
      if (response.status === 403) {
        throw new RunDirectoryError(response.status, "forbidden", "当前成员或角色无权执行此操作；会话仍有效。");
      }
      if (!response.ok) throw new RunDirectoryError(response.status, "directory_unavailable", "授权目录暂时不可用，请重试。");
      const result = await readBoundedJson(response, controller.signal, maxResponseBytes);
      if (controller.signal.aborted) throw aborted();
      return result;
    } catch (error) {
      if (timedOut) throw new RunDirectoryError(0, "request_timeout", "目录请求超过 15 秒，请重试。");
      throw error;
    } finally {
      clearTimeout(deadlineTimer);
      for (const source of signals) source.removeEventListener("abort", cancel);
      if (acquired) this.release();
    }
  }
  async listProjects(cursor?: string, signal?: AbortSignal): Promise<DirectoryPage<AuthorizedRunProject>> {
    return mapPage(await this.request(`/api/v1/projects?${pageQuery(cursor)}`, signal), "projects", mapProject, (row) => row.project_id);
  }
  async listProjectRuns(projectId: string, cursor?: string, signal?: AbortSignal): Promise<DirectoryPage<EngineeringRun>> {
    const id = uuid(projectId);
    const result = record(await this.request(`/api/v1/projects/${id}/engineering-runs?${pageQuery(cursor)}`, signal));
    const page = mapPage(result, "engineering_runs", mapRun, (row) => row.engineering_run_id);
    if (uuid(result.project_id) !== id || page.rows.some((row) => row.project_id !== id)) {
      throw new RunDirectoryError(0, "scope_mismatch", "LANE 目录不属于当前 Project。");
    }
    return page;
  }
  async createEngineeringRun(
    projectId: string,
    title: string,
    idempotencyKey: string,
    correlationId: string,
    signal?: AbortSignal,
  ): Promise<EngineeringRun> {
    const id = uuid(projectId);
    const normalizedTitle = boundedText(title.trim(), 500);
    const key = boundedText(idempotencyKey, 128);
    const correlation = uuid(correlationId);
    if (!normalizedTitle) throw new RunDirectoryError(0, "invalid_request", "LANE 名称不能为空。");
    const result = record(await this.request(
      `/api/v1/projects/${id}/engineering-runs`,
      signal,
      MAX_RESPONSE_BYTES,
      { method: "POST", idempotencyKey: key, body: JSON.stringify({ title: normalizedTitle, correlation_id: correlation }) },
    ));
    const run = mapRun(result.engineering_run);
    if (uuid(result.project_id) !== id || run.project_id !== id || run.repository_id !== null || run.branch_id !== null) {
      throw new RunDirectoryError(0, "invalid_projection", "新建 LANE 响应没有保持 Project 所属且无宿主 Branch 的目录身份。");
    }
    return run;
  }
  async listLanes(projectId: string, cursor?: string, signal?: AbortSignal): Promise<DirectoryPage<AuthorizedRunLane>> {
    const id = uuid(projectId);
    const result = record(await this.request(`/api/v1/projects/${id}/lanes?${pageQuery(cursor)}`, signal));
    const page = mapPage(result, "lanes", mapLane, (row) => row.lane_id);
    if (uuid(result.project_id) !== id || page.rows.some((row) => row.project_id !== id)) {
      throw new RunDirectoryError(0, "scope_mismatch", "Lane 目录不属于当前 Project。");
    }
    return page;
  }
  async createLane(
    projectId: string,
    name: string,
    idempotencyKey: string,
    correlationId: string,
    signal?: AbortSignal,
  ): Promise<AuthorizedRunLane> {
    const id = uuid(projectId);
    const normalizedName = boundedText(name.trim(), 128);
    const key = boundedText(idempotencyKey, 128);
    const correlation = uuid(correlationId);
    if (!normalizedName) throw new RunDirectoryError(0, "invalid_request", "Lane 名称不能为空。");
    const result = record(await this.request(
      `/api/v1/projects/${id}/lanes`,
      signal,
      MAX_RESPONSE_BYTES,
      { method: "POST", idempotencyKey: key, body: JSON.stringify({ name: normalizedName, correlation_id: correlation }) },
    ));
    const lane = mapLane(result.lane);
    if (uuid(result.project_id) !== id || lane.project_id !== id || lane.name !== normalizedName ||
      lane.repository_binding !== null || lane.branch_binding !== null) {
      throw new RunDirectoryError(0, "invalid_projection", "新建 Lane 响应与请求身份不一致或伪造了远端绑定。");
    }
    return lane;
  }
  async listBranches(projectId: string, cursor?: string, signal?: AbortSignal): Promise<DirectoryPage<CloudBranch>> {
    const id = uuid(projectId);
    const result = record(await this.request(`/api/v1/projects/${id}/branches?${pageQuery(cursor)}`, signal));
    const page = mapPage(result, "branches", mapBranch, (row) => row.branch_id);
    if (uuid(result.project_id) !== id || page.rows.some((row) => row.project_id !== id)) throw new RunDirectoryError(0, "scope_mismatch", "Branch 目录不属于当前 Project。");
    return page;
  }
  async listRuns(branch: CloudBranch, cursor?: string, signal?: AbortSignal): Promise<DirectoryPage<EngineeringRun>> {
    const result = record(await this.request(`/api/v1/branches/${uuid(branch.branch_id)}/engineering-runs?${pageQuery(cursor)}`, signal));
    const page = mapPage(result, "engineering_runs", mapRun, (row) => row.engineering_run_id);
    if (uuid(result.project_id) !== branch.project_id || uuid(result.branch_id) !== branch.branch_id || page.rows.some((row) => row.project_id !== branch.project_id || row.branch_id !== branch.branch_id || row.repository_id !== branch.repository_id)) {
      throw new RunDirectoryError(0, "scope_mismatch", "LANE 目录不属于当前 Branch。");
    }
    return page;
  }
  async listWorktrees(run: EngineeringRun, cursor?: string, signal?: AbortSignal): Promise<DirectoryPage<RunWorktree>> {
    const result = record(await this.request(`/api/v1/engineering-runs/${uuid(run.engineering_run_id)}/worktrees?${pageQuery(cursor)}`, signal));
    const page = mapPage(result, "worktrees", mapWorktree, (row) => row.worktree_id);
    if (uuid(result.project_id) !== run.project_id || nullableUuid(result.branch_id) !== run.branch_id || uuid(result.engineering_run_id) !== run.engineering_run_id || page.rows.some((row) => row.project_id !== run.project_id || row.engineering_run_id !== run.engineering_run_id || (run.repository_id !== null && row.repository_id !== run.repository_id))) {
      throw new RunDirectoryError(0, "scope_mismatch", "Worktree 目录不属于当前 LANE。");
    }
    return page;
  }
  async listLaneWorktrees(lane: AuthorizedRunLane, cursor?: string, signal?: AbortSignal): Promise<DirectoryPage<LaneWorktree>> {
    const projectId = uuid(lane.project_id);
    const laneId = uuid(lane.lane_id);
    const result = record(await this.request(`/api/v1/projects/${projectId}/lanes/${laneId}/worktrees?${pageQuery(cursor)}`, signal));
    const page = mapPage(result, "worktrees", mapLaneWorktree, (row) => row.worktree_id);
    if (uuid(result.project_id) !== projectId || uuid(result.lane_id) !== laneId ||
      page.rows.some((row) => row.project_id !== projectId || row.lane_id !== laneId)) {
      throw new RunDirectoryError(0, "scope_mismatch", "Worktree 目录不属于当前 Lane。");
    }
    return page;
  }
  async attachWorktreeToLane(
    projectId: string,
    laneId: string,
    worktreeId: string,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<{ binding_id: string }> {
    const project = uuid(projectId);
    const lane = uuid(laneId);
    const worktree = uuid(worktreeId);
    const key = boundedText(idempotencyKey, 128);
    const result = record(await this.request(
      `/api/v1/projects/${project}/lanes/${lane}/worktrees`,
      signal,
      MAX_RESPONSE_BYTES,
      { method: "POST", idempotencyKey: key, body: JSON.stringify({ worktree_id: worktree }) },
    ));
    if (uuid(result.project_id) !== project || uuid(result.lane_id) !== lane || uuid(result.worktree_id) !== worktree) {
      throw new RunDirectoryError(0, "invalid_projection", "Worktree 挂 Lane 响应与请求身份不一致。");
    }
    return { binding_id: uuid(result.binding_id) };
  }
  async listRunTaskEvents(run: EngineeringRun, cursor?: RunBiTaskEventCursor, signal?: AbortSignal): Promise<RunBiTaskEventPage> {
    const runId = uuid(run.engineering_run_id);
    uuid(run.project_id);
    const query = new URLSearchParams({ limit: String(RUN_BI_TASK_EVENT_PAGE_SIZE) });
    const before = cursor ? { before_occurred_at: biTimestamp(cursor.before_occurred_at), before_event_id: uuid(cursor.before_event_id) } : undefined;
    if (before) {
      query.set("before_occurred_at", before.before_occurred_at);
      query.set("before_event_id", before.before_event_id);
    }
    return mapRunBiTaskEventPage(await this.request(`/api/v1/engineering-runs/${runId}/bi/task-events?${query}`, signal, MAX_RESPONSE_BYTES), run, before);
  }
  async listRunWorkItems(run: EngineeringRun, after?: string, signal?: AbortSignal): Promise<RunTaskCardPage> {
    const query = new URLSearchParams({ limit: String(RUN_TASK_CARD_PAGE_SIZE) });
    const cursor = after ? uuid(after) : undefined;
    if (cursor) query.set("after", cursor);
    return mapRunTaskCardBody(
      await this.request(
        `/api/v1/engineering-runs/${uuid(run.engineering_run_id)}/work-items?${query}`,
        signal,
        MAX_RUN_TASK_CARD_RESPONSE_BYTES,
      ),
      run,
      cursor,
    );
  }
  async createRunTaskCard(
    context: RunContextEnvelope,
    input: CreateRunTaskCardInput,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<RunTaskCard> {
    const run = context.engineering_run;
    const focus = context.focus;
    const runId = uuid(run.engineering_run_id);
    const projectId = uuid(run.project_id);
    const repositoryId = run.repository_id === null ? null : uuid(run.repository_id);
    const branchId = run.branch_id === null ? null : uuid(run.branch_id);
    if (uuid(context.run_context.project_id) !== projectId ||
      uuid(context.run_context.engineering_run_id) !== runId ||
      context.run_context.repository_id !== repositoryId || context.run_context.branch_id !== branchId ||
      (branchId === null) !== (context.branch === null) ||
      (context.branch !== null && (uuid(context.branch.branch_id) !== branchId ||
        uuid(context.branch.project_id) !== projectId || uuid(context.branch.repository_id) !== repositoryId)) ||
      (focus !== null && (focus.archived ||
      uuid(context.run_context.project_id) !== projectId ||
      uuid(context.run_context.engineering_run_id) !== runId ||
      uuid(focus.engineering_run_id) !== runId || uuid(focus.project_id) !== projectId ||
      (repositoryId !== null && uuid(focus.repository_id) !== repositoryId)))) {
      throw new RunDirectoryError(0, "scope_mismatch", "当前 LANE、Branch 或 Worktree 焦点关联不一致，不能创建任务卡。");
    }
    if (!context.run_context.granted_scopes.includes("work-item:write")) {
      throw new RunDirectoryError(403, "insufficient_scope", "当前 LANE 会话没有创建任务卡的授权。");
    }
    if (!context.capabilities.task_cards_available) {
      throw new RunDirectoryError(403, "task_cards_unavailable", "当前 LANE 尚未开放 Task Cards。");
    }
    const title = boundedText(input.title.trim(), RUN_TASK_CARD_CREATE_TITLE_MAX_CHARS);
    const description = boundedString(input.description, RUN_TASK_CARD_CREATE_DESCRIPTION_MAX_CHARS);
    if (!RUN_TASK_CARD_PRIORITIES.includes(input.priority)) {
      throw new RunDirectoryError(0, "invalid_request", "Task Card 优先级无效。");
    }
    const correlationId = uuid(input.correlation_id);
    const key = boundedText(idempotencyKey, 128);
    const result = record(await this.request(
      `/api/v1/engineering-runs/${runId}/work-items`,
      signal,
      MAX_RUN_TASK_CARD_RESPONSE_BYTES,
      {
        method: "POST",
        idempotencyKey: key,
        body: JSON.stringify({
          project_id: projectId,
          engineering_run_id: runId,
          focus_worktree_id: focus ? uuid(focus.worktree_id) : null,
          task_card: {
            item_type: "task",
            title,
            description,
            priority: input.priority,
            labels: [],
            correlation_id: correlationId,
          },
        }),
      },
    ));
    const rawTaskCard = record(result.task_card);
    const card = mapRunTaskCard(rawTaskCard);
    if (uuid(result.project_id) !== projectId || uuid(result.engineering_run_id) !== runId ||
      uuid(rawTaskCard.task_card_id) !== card.work_item_id || card.item_type !== "task" || card.title !== title) {
      throw new RunDirectoryError(0, "invalid_projection", "创建结果与请求的 Task Card 身份不一致。");
    }
    return card;
  }
  async transitionRunTaskCard(
    context: RunContextEnvelope,
    card: RunTaskCard,
    input: RunTaskCardLifecycleCommand,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<RunTaskCard> {
    const { runId, projectId, focusWorktreeId } = validateRunTaskCardWriteContext(context);
    const workItemId = uuid(card.work_item_id);
    if (!Number.isSafeInteger(input.expected_version) || input.expected_version !== card.lifecycle.version ||
      !["pending", "claimed", "in_progress", "completed", "failed", "cancelled"].includes(input.target_status)) {
      throw new RunDirectoryError(0, "invalid_request", "Task Card 状态命令与当前版本不一致。");
    }
    if (["claimed", "in_progress"].includes(input.target_status) && !focusWorktreeId) {
      throw new RunDirectoryError(409, "task_worktree_required", "领取或开始任务前，请先选择当前 LANE 的 Worktree。");
    }
    if (["claimed", "in_progress"].includes(card.lifecycle.status) &&
      ["in_progress", "completed", "failed", "cancelled"].includes(input.target_status) &&
      focusWorktreeId !== card.lifecycle.active_worktree_id) {
      throw new RunDirectoryError(409, "active_worktree_conflict", "请切换到任务当前绑定的 Worktree 后再更新状态。");
    }
    const key = boundedText(idempotencyKey, 128);
    if (!key) throw new RunDirectoryError(0, "invalid_request", "状态命令需要幂等键。");
    const result = record(await this.request(
      `/api/v1/engineering-runs/${runId}/work-items/${workItemId}/lifecycle`,
      signal,
      MAX_RUN_TASK_CARD_RESPONSE_BYTES,
      {
        method: "POST",
        idempotencyKey: key,
        body: JSON.stringify({
          target_status: input.target_status,
          expected_version: input.expected_version,
          correlation_id: uuid(input.correlation_id),
          reason: input.reason === undefined ? null : boundedString(input.reason, 4_000),
          focus_worktree_id: focusWorktreeId,
        }),
      },
    ));
    const rawTaskCard = record(result.task_card);
    const updated = mapRunTaskCard(rawTaskCard);
    if (uuid(result.project_id) !== projectId || uuid(result.engineering_run_id) !== runId ||
      updated.work_item_id !== workItemId || uuid(rawTaskCard.task_card_id) !== workItemId) {
      throw new RunDirectoryError(0, "invalid_projection", "Task Card 状态更新响应不属于当前 Project、LANE 或任务。");
    }
    return updated;
  }
  async reviewRunTaskCard(
    context: RunContextEnvelope,
    card: RunTaskCard,
    input: RunTaskCardReviewCommand,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<RunTaskCard> {
    const { runId, projectId, focusWorktreeId } = validateRunTaskCardWriteContext(context);
    const workItemId = uuid(card.work_item_id);
    if (!Number.isSafeInteger(input.expected_version) || input.expected_version !== card.lifecycle.version ||
      !["submit", "accept", "reject"].includes(input.action)) {
      throw new RunDirectoryError(0, "invalid_request", "Task Card 审查命令与当前版本不一致。");
    }
    const reason = input.reason === undefined ? null : boundedString(input.reason, 4_000);
    if (input.action === "reject" && !reason?.trim()) {
      throw new RunDirectoryError(0, "invalid_request", "退回审查时必须填写原因。");
    }
    if (input.action === "submit" && focusWorktreeId !== card.lifecycle.active_worktree_id) {
      throw new RunDirectoryError(409, "review_worktree_conflict", "请在任务当前绑定的 Worktree 中提交审查。");
    }
    const key = boundedText(idempotencyKey, 128);
    if (!key) throw new RunDirectoryError(0, "invalid_request", "审查命令需要幂等键。");
    const result = record(await this.request(
      `/api/v1/engineering-runs/${runId}/work-items/${workItemId}/review`,
      signal,
      MAX_RUN_TASK_CARD_RESPONSE_BYTES,
      {
        method: "POST",
        idempotencyKey: key,
        body: JSON.stringify({
          action: input.action,
          expected_version: input.expected_version,
          correlation_id: uuid(input.correlation_id),
          reason,
          focus_worktree_id: focusWorktreeId,
        }),
      },
    ));
    const rawTaskCard = record(result.task_card);
    const updated = mapRunTaskCard(rawTaskCard);
    if (uuid(result.project_id) !== projectId || uuid(result.engineering_run_id) !== runId ||
      updated.work_item_id !== workItemId || uuid(rawTaskCard.task_card_id) !== workItemId) {
      throw new RunDirectoryError(0, "invalid_projection", "Task Card 审查响应不属于当前 Project、LANE 或任务。");
    }
    return updated;
  }
  async createLegacyRunTaskCard(
    context: RunContextEnvelope,
    input: CreateRunTaskCardInput,
    idempotencyKey: string,
    worktreeId: string,
    signal?: AbortSignal,
  ): Promise<RunTaskCard> {
    const run = context.engineering_run;
    const focus = context.focus;
    const branch = context.branch;
    const branchAuthorization = context.run_context.authorization.branch;
    const runId = uuid(run.engineering_run_id);
    const projectId = uuid(run.project_id);
    const repositoryId = run.repository_id === null ? null : uuid(run.repository_id);
    const branchId = run.branch_id === null ? null : uuid(run.branch_id);
    const targetId = uuid(worktreeId);
    if (!repositoryId || !branchId || !branch || !branchAuthorization || !focus || focus.archived ||
      uuid(context.run_context.project_id) !== projectId || uuid(context.run_context.engineering_run_id) !== runId ||
      context.run_context.repository_id !== repositoryId || context.run_context.branch_id !== branchId ||
      uuid(branch.branch_id) !== branchId || uuid(branch.project_id) !== projectId || uuid(branch.repository_id) !== repositoryId ||
      uuid(focus.worktree_id) !== targetId || uuid(focus.engineering_run_id) !== runId ||
      uuid(focus.project_id) !== projectId || uuid(focus.repository_id) !== repositoryId) {
      throw new RunDirectoryError(0, "scope_mismatch", "旧请求的 Worktree、Branch 或 LANE 身份已变化，已阻止重放。");
    }
    if (!context.run_context.granted_scopes.includes("work-item:write")) {
      throw new RunDirectoryError(403, "insufficient_scope", "当前 LANE 会话没有创建任务卡的授权。");
    }
    if (!context.capabilities.task_cards_available) {
      throw new RunDirectoryError(403, "task_cards_unavailable", "当前 LANE 尚未开放 Task Cards。");
    }
    const title = boundedText(input.title.trim(), RUN_TASK_CARD_CREATE_TITLE_MAX_CHARS);
    const description = boundedString(input.description, RUN_TASK_CARD_CREATE_DESCRIPTION_MAX_CHARS);
    if (!RUN_TASK_CARD_PRIORITIES.includes(input.priority)) throw new RunDirectoryError(0, "invalid_request", "Task Card 优先级无效。");
    const correlationId = uuid(input.correlation_id);
    const key = boundedText(idempotencyKey, 128);
    const result = record(await this.request(
      `/api/v1/worktrees/${targetId}/work-items`,
      signal,
      MAX_RUN_TASK_CARD_RESPONSE_BYTES,
      {
        method: "POST",
        idempotencyKey: key,
        body: JSON.stringify({
          item_type: "task", title, description, priority: input.priority, labels: [], correlation_id: correlationId,
        }),
      },
    ));
    const card = mapRunTaskCard(result);
    if (uuid(result.task_card_id) !== card.work_item_id || card.item_type !== "task" || card.title !== title) {
      throw new RunDirectoryError(0, "invalid_projection", "旧请求的创建结果与任务身份不一致。");
    }
    return card;
  }
  async getRunContext(runId: string, focusWorktreeId?: string, signal?: AbortSignal): Promise<RunContextEnvelope> {
    const run = uuid(runId);
    const focus = focusWorktreeId ? uuid(focusWorktreeId) : undefined;
    const query = focus ? `?${new URLSearchParams({ focus_worktree_id: focus })}` : "";
    const result = mapRunContext(await this.request(`/api/v1/engineering-runs/${run}/context${query}`, signal));
    if (result.run_context.engineering_run_id !== run || (focus ? result.focus?.worktree_id !== focus : result.focus !== null)) {
      throw new RunDirectoryError(0, "scope_mismatch", "RunContext 不属于请求的 LANE 或 Worktree。");
    }
    return result;
  }
  async getWorktreeRunContext(worktreeId: string, signal?: AbortSignal): Promise<RunContextEnvelope> {
      const id = uuid(worktreeId);
      const result = mapRunContext(await this.request(`/api/v1/worktrees/${id}/run-context`, signal));
      if (result.focus?.worktree_id !== id) throw new RunDirectoryError(0, "scope_mismatch", "兼容目录返回了其他 Worktree。");
      return result;
    }
    async listWorktreeBranches(worktreeId: string, signal?: AbortSignal): Promise<string[]> {
      const id = uuid(worktreeId);
      const result = record(await this.request(`/api/v1/worktrees/${id}/branches`, signal)) as { worktree_id: string; branches: string[] };
      if (uuid(result.worktree_id) !== id) {
        throw new RunDirectoryError(0, "scope_mismatch", "Branch 列表不属于请求的 Worktree。");
      }
      return result.branches;
    }

    async createWorktreeBranch(
      worktreeId: string,
      branch: string,
      baseBranch?: string,
      checkout = true,
      signal?: AbortSignal,
    ): Promise<{ worktree_id: string; branch: string; checked_out: boolean }> {
      const id = uuid(worktreeId);
      const normalizedBranch = boundedText(branch.trim(), 200);
      if (!normalizedBranch) {
        throw new RunDirectoryError(0, "invalid_request", "Branch 名称不能为空。");
      }
      const normalizedBase = baseBranch?.trim() ? boundedText(baseBranch.trim(), 200) : undefined;
      const result = record(await this.request(
        `/api/v1/worktrees/${id}/branches`,
        signal,
        MAX_RESPONSE_BYTES,
        {
          method: "POST",
          idempotencyKey: `branch-${id}-${normalizedBranch}-${Date.now()}`,
          body: JSON.stringify({
            branch: normalizedBranch,
            ...(normalizedBase ? { base_branch: normalizedBase } : {}),
            checkout,
          }),
        },
      )) as { worktree_id: string; branch: string; checked_out?: boolean };
      if (uuid(result.worktree_id) !== id || result.branch !== normalizedBranch) {
        throw new RunDirectoryError(0, "invalid_projection", "新建 Branch 响应与请求 Worktree 不一致。");
      }
      return {
        worktree_id: id,
        branch: result.branch,
        checked_out: Boolean(result.checked_out),
      };
    }
  }

export function canonicalRunHref(projectId: string, runId: string): string {
  return `/projects/${uuid(projectId)}/runs/${uuid(runId)}`;
}

/** Lane 管理页深链 (P0-lane): project 上下文经 query 传递, 刷新后可按 URL 恢复 */
export function canonicalLaneHref(projectId: string, laneId: string): string {
  return `/lane/${uuid(laneId)}?project_id=${uuid(projectId)}`;
}

/** Lane + Worktree 深链 (P0-lane): 刷新后恢复已授权的选择 */
export function canonicalLaneWorktreeHref(projectId: string, laneId: string, worktreeId: string): string {
  return `${canonicalLaneHref(projectId, laneId)}&worktree_id=${uuid(worktreeId)}`;
}

export function canonicalRunWorktreeHref(projectId: string, runId: string, worktreeId: string): string {
  return `${canonicalRunHref(projectId, runId)}/worktrees/${uuid(worktreeId)}`;
}
