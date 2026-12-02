/*
@cypher schema=1 source_sha256=11f81a78329e44ad054279d682fe1cadb77d470a6ac732c2ce7cf1e7d1dc42ff
MERGE (self:File {path:"frontend/src/lib/group/worktreeGroupApi.ts"})
MERGE (client:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient",kind:"class"})
MERGE (authFailure:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.invalidateAuthorization",kind:"method"})
MERGE (authInvalidated:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.authorizationInvalidated",kind:"state"})
MERGE (request:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.request",kind:"method"})
MERGE (list:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.listWorktreeCanvasEvents",kind:"method"})
MERGE (catchUp:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::CanvasOutboxCatchUp",kind:"class"})
MERGE (catchUpRun:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::CanvasOutboxCatchUp.catchUp",kind:"method"})
MERGE (wakeSubscriber:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::CanvasOutboxWakeSubscriber",kind:"class"})
MERGE (wakeSubscribe:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::CanvasOutboxWakeSubscriber.subscribe",kind:"method"})
MERGE (wakeMux:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeCanvasWakeMultiplexer",kind:"class"})
MERGE (wakeMuxRun:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeCanvasWakeMultiplexer.run",kind:"method"})
MERGE (openWake:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.openWorktreeCanvasWakeStream",kind:"method"})
MERGE (subscribeWake:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.subscribeWorktreeCanvasWake",kind:"method"})
MERGE (readWake:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::readWorktreeCanvasWakeStream",kind:"function"})
MERGE (wakeMap:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.canvasWakeMultiplexers",kind:"state"})
MERGE (wakeEvent:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeCanvasWakeEvent",kind:"type"})
MERGE (cursorStore:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::CanvasEventCursorStore",kind:"interface"})
MERGE (browserStore:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::BrowserCanvasEventCursorStore",kind:"class"})
MERGE (loadCursor:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::CanvasEventCursorStore.load",kind:"method"})
MERGE (saveCursor:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::CanvasEventCursorStore.save",kind:"method"})
MERGE (validCursor:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::isWorktreeCanvasEventCursor",kind:"function"})
MERGE (cursor:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeCanvasEventCursor",kind:"interface"})
MERGE (event:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeCanvasOutboxEvent",kind:"interface"})
MERGE (page:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeCanvasOutboxEventPage",kind:"interface"})
MERGE (validateOffset:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::isValidStreamOffset",kind:"function"})
MERGE (validateEvent:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::isWorktreeCanvasOutboxEvent",kind:"function"})
MERGE (compareOffset:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::compareStreamOffsets",kind:"function"})
MERGE (refresh:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::CanvasOutboxCatchUp.refreshProjection",kind:"field"})
MERGE (self)-[:DEFINES]->(client)
MERGE (self)-[:DEFINES]->(authFailure)
MERGE (self)-[:DEFINES]->(authInvalidated)
MERGE (self)-[:DEFINES]->(catchUp)
MERGE (self)-[:DEFINES]->(catchUpRun)
MERGE (self)-[:DEFINES]->(wakeSubscriber)
MERGE (self)-[:DEFINES]->(wakeSubscribe)
MERGE (self)-[:DEFINES]->(wakeMux)
MERGE (self)-[:DEFINES]->(wakeMuxRun)
MERGE (self)-[:DEFINES]->(openWake)
MERGE (self)-[:DEFINES]->(subscribeWake)
MERGE (self)-[:DEFINES]->(readWake)
MERGE (self)-[:DEFINES]->(wakeMap)
MERGE (self)-[:DEFINES]->(wakeEvent)
MERGE (self)-[:DEFINES]->(cursorStore)
MERGE (self)-[:DEFINES]->(browserStore)
MERGE (self)-[:DEFINES]->(loadCursor)
MERGE (self)-[:DEFINES]->(saveCursor)
MERGE (self)-[:DEFINES]->(validCursor)
MERGE (self)-[:DEFINES]->(cursor)
MERGE (self)-[:DEFINES]->(event)
MERGE (self)-[:DEFINES]->(page)
MERGE (self)-[:DEFINES]->(list)
MERGE (self)-[:DEFINES]->(validateOffset)
MERGE (self)-[:DEFINES]->(validateEvent)
MERGE (self)-[:DEFINES]->(compareOffset)
MERGE (client)-[:CALLS]->(request)
MERGE (request)-[:CALLS]->(authFailure)
MERGE (request)-[:READS]->(authInvalidated)
MERGE (authFailure)-[:WRITES]->(authInvalidated)
MERGE (list)-[:CALLS]->(request)
MERGE (client)-[:CALLS]->(openWake)
MERGE (client)-[:CALLS]->(subscribeWake)
MERGE (client)-[:READS]->(wakeMap)
MERGE (subscribeWake)-[:CREATES]->(wakeMux)
MERGE (wakeMuxRun)-[:CALLS]->(openWake)
MERGE (wakeMuxRun)-[:CALLS]->(readWake)
MERGE (wakeSubscribe)-[:CALLS]->(subscribeWake)
MERGE (wakeSubscribe)-[:CREATES]->(catchUp)
MERGE (catchUpRun)-[:CALLS]->(list)
MERGE (catchUpRun)-[:USES_TYPE]->(page)
MERGE (catchUpRun)-[:CALLS]->(validateOffset)
MERGE (catchUpRun)-[:CALLS]->(validateEvent)
MERGE (catchUpRun)-[:CALLS]->(compareOffset)
MERGE (catchUpRun)-[:CALLS]->(refresh)
MERGE (catchUpRun)-[:CALLS]->(loadCursor)
MERGE (catchUpRun)-[:CALLS]->(saveCursor)
MERGE (browserStore)-[:IMPLEMENTS]->(cursorStore)
MERGE (loadCursor)-[:CALLS]->(validCursor)
MERGE (validCursor)-[:CALLS]->(validateOffset)
MERGE (validateEvent)-[:CALLS]->(validateOffset)
MERGE (run_summary:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::TaskRunSummary",kind:"interface"})
MERGE (run_admission_state:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::TaskRunAdmissionState",kind:"type"})
MERGE (list_runs:Symbol {id:"frontend/src/lib/group/worktreeGroupApi.ts::WorktreeGroupApiClient.listTaskRuns",kind:"method"})
MERGE (run_summary)-[:USES_TYPE]->(run_admission_state)
MERGE (client)-[:CALLS]->(list_runs)
MERGE (self)-[:DEFINES]->(run_summary)
MERGE (self)-[:DEFINES]->(run_admission_state)
MERGE (self)-[:DEFINES]->(list_runs)
@endcypher
*/
/*
CYPHER STRUCTURE MANIFEST
CREATE
  (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts",type:"file",language:"typescript"}),
  (token:Class {name:"GroupAccessTokenProvider",type:"class",signature:"() => Promise<string | null>",visibility:"public"}),
  (cursor:Class {name:"CanvasEventCursor",type:"class",signature:"{ cursor_at: string; cursor_event_id: string }",visibility:"public"}),
  (event:Class {name:"CanvasOutboxEventMetadata",type:"class",visibility:"public"}),
  (eventPage:Class {name:"CanvasOutboxEventPage",type:"class",visibility:"public"}),
  (indexQuery:Class {name:"WorktreeIndexQuery",type:"class",visibility:"public"}),
  (projectsQuery:Class {name:"AuthorizedProjectsQuery",type:"interface",visibility:"public"}),
  (authorizedProject:Class {name:"AuthorizedProjectAccess",type:"interface",visibility:"public"}),
  (repository:Class {name:"ProjectWorktreeRepository",type:"interface",visibility:"public"}),
  (candidate:Class {name:"WorktreeImportCandidate",type:"interface",visibility:"public"}),
  (lifecycleReceipt:Class {name:"ProjectWorktreeLifecycleReceipt",type:"interface",visibility:"public"}),
  (error:Class {name:"GroupApiError",type:"class",visibility:"public"}),
  (errorCtor:Function {name:"GroupApiError.constructor",type:"function",signature:"constructor(status: number, code: string, message: string)",visibility:"public",complexity:"simple"}),
  (client:Class {name:"WorktreeGroupApiClient",type:"class",visibility:"public"}),
  (ctor:Function {name:"WorktreeGroupApiClient.constructor",type:"function",signature:"constructor(getAccessToken: GroupAccessTokenProvider, fetcher?: typeof fetch, baseUrl?: string)",visibility:"public",complexity:"simple"}),
  (request:Function {name:"WorktreeGroupApiClient.request",type:"function",signature:"request<T>(path: string, init?: RequestInit): Promise<T>",visibility:"private",complexity:"moderate"}),
  (groupContext:Function {name:"WorktreeGroupApiClient.getGroupContext",type:"function",signature:"getGroupContext<T>(worktreeId: string, signal?: AbortSignal): Promise<T>",visibility:"public",complexity:"simple"}),
  (index:Function {name:"WorktreeGroupApiClient.listProjectWorktrees",type:"function",signature:"listProjectWorktrees<T>(projectId: string, query?: WorktreeIndexQuery): Promise<T>",visibility:"public",complexity:"moderate"}),
  (listAuthorizedProjects:Function {name:"WorktreeGroupApiClient.listAuthorizedProjects",type:"function",signature:"listAuthorizedProjects<T>(query?: AuthorizedProjectsQuery): Promise<T>",visibility:"public",complexity:"moderate"}),
  (projectRepositories:Function {name:"WorktreeGroupApiClient.listProjectWorktreeRepositories",type:"function",signature:"listProjectWorktreeRepositories<T>(projectId: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (importCandidates:Function {name:"WorktreeGroupApiClient.listWorktreeImportCandidates",type:"function",signature:"listWorktreeImportCandidates<T>(projectId: string, repositoryId: string, limit?: number): Promise<T>",visibility:"public",complexity:"simple"}),
  (createWorktree:Function {name:"WorktreeGroupApiClient.createProjectWorktree",type:"function",signature:"createProjectWorktree<T>(projectId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (importWorktree:Function {name:"WorktreeGroupApiClient.importProjectWorktree",type:"function",signature:"importProjectWorktree<T>(projectId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (projectMembers:Function {name:"WorktreeGroupApiClient.listProjectMembers",type:"function",signature:"listProjectMembers<T>(projectId: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (managementPlan:Function {name:"WorktreeGroupApiClient.createManagementPlan",type:"function",signature:"createManagementPlan<T>(worktreeId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (managementConfirm:Function {name:"WorktreeGroupApiClient.confirmManagementPlan",type:"function",signature:"confirmManagementPlan<T>(worktreeId: string, planId: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (workItems:Function {name:"WorktreeGroupApiClient.listWorkItems",type:"function",signature:"listWorkItems<T>(worktreeId: string, signal?: AbortSignal): Promise<T>",visibility:"public",complexity:"simple"}),
  (transitionWorkItem:Function {name:"WorktreeGroupApiClient.transitionWorkItem",type:"function",signature:"transitionWorkItem<T>(worktreeId: string, workItemId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (canvases:Function {name:"WorktreeGroupApiClient.listCanvases",type:"function",signature:"listCanvases<T>(worktreeId: string, signal?: AbortSignal): Promise<T>",visibility:"public",complexity:"simple"}),
  (createCanvas:Function {name:"WorktreeGroupApiClient.createCanvas",type:"function",signature:"createCanvas<T>(worktreeId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (createCanvasElement:Function {name:"WorktreeGroupApiClient.createCanvasElement",type:"function",signature:"createCanvasElement<T>(worktreeId: string, canvasId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (updateCanvasElement:Function {name:"WorktreeGroupApiClient.updateCanvasElement",type:"function",signature:"updateCanvasElement<T>(worktreeId: string, canvasId: string, elementId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (deleteCanvasElement:Function {name:"WorktreeGroupApiClient.deleteCanvasElement",type:"function",signature:"deleteCanvasElement<T>(worktreeId: string, canvasId: string, elementId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (updateCanvasDocument:Function {name:"WorktreeGroupApiClient.updateCanvasDocument",type:"function",signature:"updateCanvasDocument<T>(worktreeId: string, canvasId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (elements:Function {name:"WorktreeGroupApiClient.listCanvasElements",type:"function",signature:"listCanvasElements<T>(worktreeId: string, canvasId: string, signal?: AbortSignal): Promise<T>",visibility:"public",complexity:"simple"}),
  (events:Function {name:"WorktreeGroupApiClient.listCanvasEvents",type:"function",signature:"listCanvasEvents<T>(worktreeId: string, canvasId: string, cursor?: CanvasEventCursor, limit?: number): Promise<T>",visibility:"public",complexity:"moderate"}),
  (createItem:Function {name:"WorktreeGroupApiClient.createWorkItemOnCanvas",type:"function",signature:"createWorkItemOnCanvas<T>(worktreeId: string, canvasId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T>",visibility:"public",complexity:"simple"}),
  (catchUp:Class {name:"CanvasOutboxCatchUp",type:"class",visibility:"public"}),
  (catchUpRun:Function {name:"CanvasOutboxCatchUp.catchUp",type:"function",signature:"catchUp(signal: AbortSignal): Promise<number>",visibility:"public",complexity:"complex"}),
  (wakeSubscriber:Class {name:"CanvasOutboxWakeSubscriber",type:"class",visibility:"public"}),
  (wakeSubscribe:Function {name:"CanvasOutboxWakeSubscriber.subscribe",type:"function",signature:"subscribe(signal: AbortSignal, onError?): () => void",visibility:"public",complexity:"complex"}),
  (wakeMux:Class {name:"WorktreeCanvasWakeMultiplexer",type:"class",visibility:"private"}),
  (wakeMuxRun:Function {name:"WorktreeCanvasWakeMultiplexer.run",type:"function",signature:"run(signal: AbortSignal): Promise<void>",visibility:"private",complexity:"complex"}),
  (openWake:Function {name:"WorktreeGroupApiClient.openWorktreeCanvasWakeStream",type:"function",signature:"openWorktreeCanvasWakeStream(worktreeId, signal): Promise<ReadableStream<Uint8Array>>",visibility:"public",complexity:"moderate"}),
  (subscribeWake:Function {name:"WorktreeGroupApiClient.subscribeWorktreeCanvasWake",type:"function",signature:"subscribeWorktreeCanvasWake(worktreeId, listener): () => void",visibility:"public",complexity:"moderate"}),
  (readWake:Function {name:"readWorktreeCanvasWakeStream",type:"function",signature:"readWorktreeCanvasWakeStream(stream, signal, onEvent)",visibility:"private",complexity:"complex"}),
  (waitReconnect:Function {name:"waitForReconnect",type:"function",signature:"waitForReconnect(ms, signal)",visibility:"private",complexity:"simple"}),
  (readError:Function {name:"readApiError",type:"function",signature:"readApiError(response: Response): Promise<GroupApiError>",visibility:"private",complexity:"simple"}),
  (normalizeBaseUrl:Function {name:"normalizeBaseUrl",type:"function",signature:"normalizeBaseUrl(baseUrl: string): string",visibility:"private",complexity:"moderate"}),
  (waitReconnect:Function {name:"waitForReconnect",type:"function",signature:"waitForReconnect(ms: number, signal: AbortSignal): Promise<void>",visibility:"private",complexity:"simple"}),
  (file)-[:CONTAINS]->(token),(file)-[:CONTAINS]->(cursor),(file)-[:CONTAINS]->(event),(file)-[:CONTAINS]->(eventPage),(file)-[:CONTAINS]->(indexQuery),(file)-[:CONTAINS]->(projectsQuery),(file)-[:CONTAINS]->(authorizedProject),(file)-[:CONTAINS]->(repository),(file)-[:CONTAINS]->(candidate),(file)-[:CONTAINS]->(lifecycleReceipt),(file)-[:CONTAINS]->(error),(file)-[:CONTAINS]->(client),(file)-[:CONTAINS]->(projectMembers),(file)-[:CONTAINS]->(listWorktreeEvents),(file)-[:CONTAINS]->(worktreeEventPage),(file)-[:CONTAINS]->(catchUp),(file)-[:CONTAINS]->(wakeSubscriber),(file)-[:CONTAINS]->(wakeMux),(file)-[:CONTAINS]->(openWake),(file)-[:CONTAINS]->(subscribeWake),(file)-[:CONTAINS]->(readWake),(file)-[:CONTAINS]->(waitReconnect),(file)-[:CONTAINS]->(readError),
  (error)-[:HAS_METHOD]->(errorCtor),
  (client)-[:HAS_METHOD]->(ctor),(client)-[:HAS_METHOD]->(request),(client)-[:HAS_METHOD]->(groupContext),(client)-[:HAS_METHOD]->(index),(client)-[:HAS_METHOD]->(listAuthorizedProjects),(client)-[:HAS_METHOD]->(projectRepositories),(client)-[:HAS_METHOD]->(importCandidates),(client)-[:HAS_METHOD]->(createWorktree),(client)-[:HAS_METHOD]->(importWorktree),(client)-[:HAS_METHOD]->(projectMembers),(client)-[:HAS_METHOD]->(managementPlan),(client)-[:HAS_METHOD]->(managementConfirm),(client)-[:HAS_METHOD]->(workItems),(client)-[:HAS_METHOD]->(transitionWorkItem),(client)-[:HAS_METHOD]->(canvases),(client)-[:HAS_METHOD]->(createCanvas),(client)-[:HAS_METHOD]->(createCanvasElement),(client)-[:HAS_METHOD]->(updateCanvasElement),(client)-[:HAS_METHOD]->(deleteCanvasElement),(client)-[:HAS_METHOD]->(updateCanvasDocument),(client)-[:HAS_METHOD]->(elements),(client)-[:HAS_METHOD]->(events),(client)-[:HAS_METHOD]->(listWorktreeEvents),(client)-[:HAS_METHOD]->(createItem),(client)-[:HAS_METHOD]->(openWake),(client)-[:HAS_METHOD]->(subscribeWake),
  (catchUp)-[:HAS_METHOD]->(catchUpRun),(wakeSubscriber)-[:HAS_METHOD]->(wakeSubscribe),(wakeMux)-[:HAS_METHOD]->(wakeMuxRun),
  (ctor)-[:CALLS]->(normalizeBaseUrl),(request)-[:CALLS]->(readError),(groupContext)-[:CALLS]->(request),(index)-[:CALLS]->(request),(index)-[:USES]->(indexQuery),(listAuthorizedProjects)-[:CALLS]->(request),(listAuthorizedProjects)-[:USES]->(projectsQuery),(projectRepositories)-[:CALLS]->(request),(importCandidates)-[:CALLS]->(request),(createWorktree)-[:CALLS]->(request),(importWorktree)-[:CALLS]->(request),(projectMembers)-[:CALLS]->(request),(managementPlan)-[:CALLS]->(request),(managementConfirm)-[:CALLS]->(request),(workItems)-[:CALLS]->(request),(transitionWorkItem)-[:CALLS]->(request),(canvases)-[:CALLS]->(request),(createCanvas)-[:CALLS]->(request),(createCanvasElement)-[:CALLS]->(request),(updateCanvasElement)-[:CALLS]->(request),(updateCanvasDocument)-[:CALLS]->(request),(elements)-[:CALLS]->(request),(events)-[:CALLS]->(request),(listWorktreeEvents)-[:CALLS]->(request),(createItem)-[:CALLS]->(request),(catchUpRun)-[:CALLS]->(listWorktreeEvents),(catchUpRun)-[:USES]->(worktreeEventPage),(wakeSubscribe)-[:CALLS]->(subscribeWake),(wakeSubscribe)-[:CREATES]->(catchUp),(wakeMuxRun)-[:CALLS]->(openWake),(wakeMuxRun)-[:CALLS]->(readWake),(wakeMuxRun)-[:CALLS]->(waitReconnect);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (summary:Class {name:"TaskRunSummary",type:"interface"});
CREATE (launchId:Variable {name:"approved_launch_profile_id",type:"variable",language:"typescript"}),
       (launchVersion:Variable {name:"approved_launch_profile_version",type:"variable",language:"typescript"}),
       (launchDigest:Variable {name:"approved_launch_profile_digest",type:"variable",language:"typescript"}),
       (fenceDigest:Variable {name:"spawn_fence_binding_digest",type:"variable",language:"typescript"});
CREATE (summary)-[:USES]->(launchId),(summary)-[:USES]->(launchVersion),(summary)-[:USES]->(launchDigest),(summary)-[:USES]->(fenceDigest);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (groupApp:Class {name:"GroupAppNavigationEntry",type:"interface",language:"typescript",visibility:"public"}),
       (groupAppProjection:Class {name:"GroupAppRegistryProjection",type:"interface",language:"typescript",visibility:"public"}),
       (listGroupApps:Function {name:"WorktreeGroupApiClient.listGroupApps",type:"function",language:"typescript",visibility:"public",complexity:"simple"});
CREATE (file)-[:CONTAINS]->(groupApp),(file)-[:CONTAINS]->(groupAppProjection),
       (client)-[:HAS_METHOD]->(listGroupApps),(listGroupApps)-[:CALLS]->(request),
       (groupAppProjection)-[:CONTAINS]->(groupApp);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (deleteElement:Function {name:"WorktreeGroupApiClient.deleteCanvasElement"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (deleteElement)-[:CALLS]->(request);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (review:Function {name:"WorktreeGroupApiClient.reviewWorkItem"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (review)-[:CALLS]->(request);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (startCli:Function {name:"WorktreeGroupApiClient.startTaskCliSession",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (receipt:Class {name:"TaskCliSessionReceipt",type:"interface",language:"typescript",visibility:"public"});
CREATE (file)-[:CONTAINS]->(startCli),
       (file)-[:CONTAINS]->(receipt),
       (client)-[:HAS_METHOD]->(startCli),
       (startCli)-[:CALLS]->(request);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (catchUp:Class {name:"CanvasOutboxCatchUp"}),
      (cursorStore:Class {name:"BrowserCanvasEventCursorStore"}),
      (loadCursor:Function {name:"BrowserCanvasEventCursorStore.load"}),
      (saveCursor:Function {name:"BrowserCanvasEventCursorStore.save"}),
      (validCursor:Function {name:"isWorktreeCanvasEventCursor"});
CREATE (catchUp)-[:USES]->(cursorStore),
       (cursorStore)-[:HAS_METHOD]->(loadCursor),
       (cursorStore)-[:HAS_METHOD]->(saveCursor),
       (loadCursor)-[:CALLS]->(validCursor);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (chatScope:Class {name:"ScopedChatScope",type:"class",language:"typescript",visibility:"public"}),
       (chatRef:Class {name:"ScopedChatEntityRef",type:"interface",language:"typescript",visibility:"public"}),
       (chatBody:Class {name:"ScopedChatMessageBody",type:"interface",language:"typescript",visibility:"public"}),
       (chatReceipt:Class {name:"ScopedChatReceipt",type:"interface",language:"typescript",visibility:"public"}),
       (submitChat:Function {name:"WorktreeGroupApiClient.submitScopedChatMessage",type:"function",language:"typescript",visibility:"public",complexity:"simple"});
CREATE (file)-[:CONTAINS]->(chatScope),(file)-[:CONTAINS]->(chatRef),(file)-[:CONTAINS]->(chatBody),(file)-[:CONTAINS]->(chatReceipt),
       (client)-[:HAS_METHOD]->(submitChat),(submitChat)-[:CALLS]->(request);
 */

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (cliState:Class {name:"TaskCliSessionState",type:"class",language:"typescript",visibility:"public"}),
       (cliStatus:Class {name:"TaskCliSessionStatus",type:"interface",language:"typescript",visibility:"public"}),
       (cliAttachment:Class {name:"TaskCliSessionAttachmentReceipt",type:"class",language:"typescript",visibility:"public"}),
       (cliPage:Class {name:"TaskCliSessionPage",type:"class",language:"typescript",visibility:"public"}),
       (listCliSessions:Function {name:"WorktreeGroupApiClient.listTaskCliSessions",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (getCliStatus:Function {name:"WorktreeGroupApiClient.getTaskCliSessionStatus",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (cancelCli:Function {name:"WorktreeGroupApiClient.cancelTaskCliSession",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (reattachCli:Function {name:"WorktreeGroupApiClient.reattachTaskCliSession",type:"function",language:"typescript",visibility:"public",complexity:"simple"});
CREATE (file)-[:CONTAINS]->(cliState),(file)-[:CONTAINS]->(cliStatus),(file)-[:CONTAINS]->(cliAttachment),(file)-[:CONTAINS]->(cliPage),
       (client)-[:HAS_METHOD]->(getCliStatus),(client)-[:HAS_METHOD]->(cancelCli),(client)-[:HAS_METHOD]->(reattachCli),(client)-[:HAS_METHOD]->(listCliSessions),
       (getCliStatus)-[:CALLS]->(request),(cancelCli)-[:CALLS]->(request),(reattachCli)-[:CALLS]->(request),(listCliSessions)-[:CALLS]->(request);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (chatTarget:Class {name:"ScopedChatTarget",type:"interface",language:"typescript",visibility:"public"}),
       (chatTargetPage:Class {name:"ScopedChatTargetPage",type:"interface",language:"typescript",visibility:"public"}),
       (listChatTargets:Function {name:"WorktreeGroupApiClient.listGlobalChatTargets",type:"function",language:"typescript",visibility:"public",complexity:"simple"});
CREATE (file)-[:CONTAINS]->(chatTarget),(file)-[:CONTAINS]->(chatTargetPage),
       (client)-[:HAS_METHOD]->(listChatTargets),(listChatTargets)-[:CALLS]->(request);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"}),
      (catchUp:Class {name:"CanvasOutboxCatchUp"}),
      (catchUpRun:Function {name:"CanvasOutboxCatchUp.catchUp"}),
      (refresh:Function {name:"projection refresh callback"}),
      (cursorStore:Class {name:"BrowserCanvasEventCursorStore"});
CREATE (worktreeEventCursor:Class {name:"WorktreeCanvasEventCursor",type:"interface",language:"typescript",visibility:"public"}),
       (worktreeEvent:Class {name:"WorktreeCanvasOutboxEvent",type:"interface",language:"typescript",visibility:"public"}),
       (worktreeEventPage:Class {name:"WorktreeCanvasOutboxEventPage",type:"interface",language:"typescript",visibility:"public"}),
       (listWorktreeEvents:Function {name:"WorktreeGroupApiClient.listWorktreeCanvasEvents",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (validOffset:Function {name:"isValidStreamOffset",type:"function",language:"typescript",visibility:"private",complexity:"simple"}),
       (validEvent:Function {name:"isWorktreeCanvasOutboxEvent",type:"function",language:"typescript",visibility:"private",complexity:"moderate"}),
       (compareOffset:Function {name:"compareStreamOffsets",type:"function",language:"typescript",visibility:"private",complexity:"simple"});
CREATE (file)-[:CONTAINS]->(worktreeEventCursor),(file)-[:CONTAINS]->(worktreeEvent),(file)-[:CONTAINS]->(worktreeEventPage),
       (client)-[:HAS_METHOD]->(listWorktreeEvents),(listWorktreeEvents)-[:CALLS]->(request),
       (catchUp)-[:USES]->(worktreeEventPage),(catchUpRun)-[:CALLS]->(listWorktreeEvents),
       (catchUpRun)-[:USES]->(validOffset),(catchUpRun)-[:USES]->(validEvent),(catchUpRun)-[:USES]->(compareOffset),
       (catchUpRun)-[:USES]->(cursorStore),(catchUpRun)-[:CALLS]->(refresh);
*/

export type GroupAccessTokenProvider = () => Promise<string | null>;

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"});
CREATE (gitLockState:Class {name:"GitLockState",type:"class",language:"typescript",visibility:"public"}),
       (gitLockView:Class {name:"WorktreeGitLockView",type:"class",language:"typescript",visibility:"public"}),
       (normalizeGitLock:Function {name:"normalizeWorktreeGitLock",type:"function",language:"typescript",visibility:"public",complexity:"moderate"});
CREATE (file)-[:CONTAINS]->(gitLockState),(file)-[:CONTAINS]->(gitLockView),(file)-[:CONTAINS]->(normalizeGitLock);
*/

export type GitLockState = "locked" | "unlocked" | "unknown";

export interface WorktreeGitLockView {
  state: GitLockState;
  observedAt: string | null;
}

export function normalizeWorktreeGitLock(value: unknown, nowMs = Date.now()): WorktreeGitLockView {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { state: "unknown", observedAt: null };
  }

  const observation = value as Record<string, unknown>;
  const observedAt = typeof observation.observed_at === "string"
    && Number.isFinite(Date.parse(observation.observed_at))
    ? observation.observed_at
    : null;
  if (observation.source !== "host_runtime" || observedAt === null) {
    return { state: "unknown", observedAt };
  }

  const ageMs = nowMs - Date.parse(observedAt);
  if (ageMs < 0 || ageMs > 30_000) return { state: "unknown", observedAt };
  if (observation.state !== "locked" && observation.state !== "unlocked") {
    return { state: "unknown", observedAt };
  }

  return { state: observation.state, observedAt };
}

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (runSummary:Class {name:"TaskRunSummary",type:"interface",language:"typescript",visibility:"public"}),
       (runPage:Class {name:"TaskRunPage",type:"interface",language:"typescript",visibility:"public"}),
       (runEvent:Class {name:"TaskRunEvent",type:"interface",language:"typescript",visibility:"public"}),
       (runEvidence:Class {name:"TaskRunEvidence",type:"interface",language:"typescript",visibility:"public"}),
       (runDetail:Class {name:"TaskRunDetail",type:"interface",language:"typescript",visibility:"public"}),
       (listRuns:Function {name:"WorktreeGroupApiClient.listTaskRuns",type:"function",language:"typescript",visibility:"public",complexity:"moderate"}),
       (getRun:Function {name:"WorktreeGroupApiClient.getTaskRunDetail",type:"function",language:"typescript",visibility:"public",complexity:"simple"});
CREATE (file)-[:CONTAINS]->(runSummary),(file)-[:CONTAINS]->(runPage),(file)-[:CONTAINS]->(runEvent),(file)-[:CONTAINS]->(runEvidence),(file)-[:CONTAINS]->(runDetail),
       (client)-[:HAS_METHOD]->(listRuns),(client)-[:HAS_METHOD]->(getRun),(listRuns)-[:CALLS]->(request),(getRun)-[:CALLS]->(request);
CREATE (admissionAttempt:Variable {name:"TaskRunSummary.admission_attempt",type:"variable",language:"typescript"}),
       (admissionState:Variable {name:"TaskRunSummary.admission_state",type:"variable",language:"typescript"}),
       (createdAt:Variable {name:"TaskRunSummary.created_at",type:"variable",language:"typescript"}),
       (startedAt:Variable {name:"TaskRunSummary.started_at",type:"variable",language:"typescript"});
CREATE (runSummary)-[:USES]->(admissionAttempt),(runSummary)-[:USES]->(admissionState),
       (runSummary)-[:USES]->(createdAt),(runSummary)-[:USES]->(startedAt);
*/

export type ScopedChatScope = "WORKTREE" | "GLOBAL";

export interface ScopedChatEntityRef {
  ref_type: string;
  ref_id: string;
  worktree_id: string;
}

export interface ScopedChatMessageBody {
  scope: ScopedChatScope;
  target_worktree_ids?: string[];
  session_id?: string | null;
  message: string;
  entity_refs?: ScopedChatEntityRef[];
  correlation_id?: string;
}

export interface ScopedChatReceipt {
  session_id: string;
  run_id: string;
  scope: ScopedChatScope;
  target_worktree_ids: string[];
  correlation_id: string;
  status: "accepted";
}

export interface ScopedChatTarget {
  worktree_id: string;
  project_id: string;
  name: string;
}

export interface ScopedChatTargetPage {
  targets: ScopedChatTarget[];
  limit: number;
  next_cursor: string | null;
}

export interface GroupAppNavigationEntry {
  plugin_id: string;
  manifest_version: string;
  label: string;
  sort_order: number;
}

export interface GroupAppRegistryProjection {
  worktree_id: string;
  registry_version: number;
  correlation_id: string;
  apps: GroupAppNavigationEntry[];
}

export interface CanvasEventCursor {
  cursor_at: string;
  cursor_event_id: string;
}

export interface WorktreeCanvasEventCursor {
  after_offset: string;
}

export type WorktreeCanvasWakeEvent =
  | { type: "canvas-wake" }
  | { type: "resync_required" }
  | { type: "error"; error: unknown };

export type WorktreeCanvasWakeListener = (event: WorktreeCanvasWakeEvent) => void;

export interface CanvasOutboxEventMetadata {
  event_id: string;
  occurred_at: string;
}

export interface CanvasOutboxEventPage {
  events: CanvasOutboxEventMetadata[];
  next_cursor: CanvasEventCursor | null;
}

export interface WorktreeCanvasOutboxEvent {
  stream_offset: string;
  event_id: string;
  canvas_id: string;
  event_type: string;
  occurred_at: string;
}

export interface WorktreeCanvasOutboxEventPage {
  events: WorktreeCanvasOutboxEvent[];
  has_more: boolean;
  next_offset: string;
}

export interface WorktreeIndexQuery {
  limit?: number;
  cursor?: string;
  owner_user_id?: string;
  human_state?: string;
  include_archived?: boolean;
}

export interface AuthorizedProjectsQuery {
  limit?: number;
  cursor?: string;
}

export type HookDecision = "Allow" | "Deny" | "RequireHuman" | "Defer";
export type HookPhase = "BeforeRunAdmission" | "BeforeWorktreeArchiveCleanup";
export type HookReasonCode =
  | "AllowedByBuiltinBaseline"
  | "IncompleteScope"
  | "EventSchemaUnsupported"
  | "ActorNotAuthorized"
  | "LifecycleVersionStale"
  | "RuntimeUnhealthyOrUnknown"
  | "RetentionLockUnusable"
  | "ExecutionNotDrained"
  | "PolicyUnavailable"
  | "PolicyInvalid"
  | "RuleDenied"
  | "HumanApprovalRequired"
  | "ExternalConditionPending";
export type HookFactField =
  | "ActorAuthorized"
  | "LifecycleVersionMatches"
  | "RuntimeHealthy"
  | "RetentionLock"
  | "ActiveRunCount"
  | "ActiveAgentLeaseCount"
  | "FileClaimCount"
  | "OwnedProcessCount";
export type HookOperator =
  | "Equal"
  | "NotEqual"
  | "GreaterThan"
  | "GreaterThanOrEqual"
  | "LessThan"
  | "LessThanOrEqual";
export type HookRetentionLockState = "Fresh" | "Missing" | "Stale" | "Conflict" | "Unknown";
export type HookValue =
  | { Boolean: boolean }
  | { Count: number }
  | { RetentionLock: HookRetentionLockState };

export interface HookCondition {
  field: HookFactField;
  operator: HookOperator;
  expected: HookValue;
}

export interface HookRule {
  rule_id: number[];
  phase?: HookPhase;
  priority: number;
  enabled: boolean;
  decision: Exclude<HookDecision, "Allow">;
  reason_code: Extract<HookReasonCode, "RuleDenied" | "HumanApprovalRequired" | "ExternalConditionPending">;
  conditions: HookCondition[];
}

export interface HookPolicyDocument {
  schema_version: number;
  evaluator_api_version: number;
  tenant_id: number[];
  project_id: number[];
  worktree_id: number[] | null;
  project_version: number;
  worktree_version: number | null;
  digest: number[];
  project_rules: HookRule[];
  worktree_rules: HookRule[];
}

export interface HookPolicyAuditEvent {
  event_id: string;
  event_type: string;
  policy_set_id: string | null;
  draft_id: string | null;
  policy_version: number | null;
  correlation_id: string;
  details: unknown;
  occurred_at: string;
}

export interface HookPolicyDraftView {
  draft_id: string;
  draft_version: number;
  base_policy_set_id: string | null;
  inherited_project_policy_set_id: string | null;
  expires_at: string;
  is_stale: boolean;
  policy_document: HookPolicyDocument;
}

export interface HookPolicyResponse {
  scope: { kind: "project" | "worktree"; project_id: string; worktree_id: string | null };
  producer_capabilities: { run_admission: boolean };
  policy_set_id: string | null;
  policy_document: HookPolicyDocument | null;
  effective_policy_document: HookPolicyDocument | null;
  inherited_project_policy_set_id: string | null;
  draft: HookPolicyDraftView | null;
  audit: HookPolicyAuditEvent[];
}

export interface HookExecutionEvent {
  event_id: string;
  worktree_id: string | null;
  work_item_id: string | null;
  run_id: string | null;
  actor_id: string;
  correlation_id: string;
  source_kind: string;
  hook_phase: string;
  hook_decision: string;
  hook_reason_code: string;
  matched_rule_id: string | null;
  project_policy_version: number | null;
  worktree_policy_version: number | null;
  evaluator_api_version: number;
  policy_digest: string | null;
  evaluated_condition_count: number;
  duration_ms: number;
  timed_out: boolean;
  occurred_at: string;
}

export interface HookEventCoverage {
  scope: "hook_execution_event_ledger";
  status: "partial" | "unknown" | "complete";
  reported_percentage: number | null;
  instrumented_phases: string[];
  not_yet_instrumented_phases: string[];
  note: string;
}

export interface HookExecutionEventPage {
  events: HookExecutionEvent[];
  next_cursor: string | null;
  coverage: HookEventCoverage;
}

export interface HookExecutionSummaryGroup {
  hook_phase: string;
  hook_decision: string;
  event_count: number;
  run_linked_event_count: number;
  run_state_joined_event_count: number;
  run_state_counts: Record<string, number>;
  timeout_count: number;
  duration_total_ms: number;
  average_duration_ms: number;
  latest_occurred_at: string;
}

export interface HookExecutionSummaryCoverage {
  scope: "hook_execution_event_and_task_execution_run_event";
  status: "partial" | "unknown" | "complete";
  reported_percentage: number | null;
  instrumented_phases: string[];
  not_yet_instrumented_phases: string[];
  run_state_join: "no_samples" | "partial" | "complete";
  note: string;
}

export interface HookExecutionSummary {
  metric_version: "hook_execution_summary_v2";
  window: { days: number; from: string; to: string };
  observed_event_count: number;
  run_linked_event_count: number;
  run_state_joined_event_count: number;
  excluded_incomplete_run_event_count: number;
  timeout_count: number;
  duration_total_ms: number;
  groups: HookExecutionSummaryGroup[];
  coverage: HookExecutionSummaryCoverage;
  formulas: Record<string, string | string[]>;
}

export interface HookPolicyDraftBody {
  expected_draft_version: number;
  expected_current_policy_set_id: string | null;
  correlation_id: string;
  policy_document: HookPolicyDocument;
}

export interface AuthorizedProjectAccess {
  project_id: string;
  role: string;
}

export interface ProjectWorktreeRepository {
  repository_id: string;
  name: string;
  default_branch: string;
}

export interface WorktreeImportCandidate {
  candidate_id: string;
  repository_id: string;
  name: string;
  branch: string;
  head_commit: string;
  dirty: boolean;
  observed_at: string;
}

export interface ProjectWorktreeLifecycleReceipt {
  operation_id: string;
  worktree_id: string;
  project_id: string;
  repository_id: string;
  branch: string;
  state: "provisioning" | "ready";
  accepted_at: string;
  correlation_id: string;
}

export interface TaskCliSessionReceipt {
  session_id: string;
  worktree_id: string;
  work_item_id: string;
  runtime_id: string;
  status: "running";
  attachment_ticket: string;
  attachment_ticket_expires_at: string;
  correlation_id: string;
}

export type TaskCliSessionState =
  | "starting"
  | "running"
  | "disconnected"
  | "cancelling"
  | "completed"
  | "failed"
  | "cancelled"
  | "timed_out"
  | "lost";

export interface TaskCliSessionStatus {
  session_id: string;
  state: TaskCliSessionState;
  exit_code: number | null;
  updated_at: string;
}

export interface TaskCliSessionPage {
  sessions: TaskCliSessionStatus[];
}

export interface WorktreeExecutionProfileSummary {
  profile_id: string;
  scope_kind: "project" | "worktree";
  worktree_id: string | null;
  profile_version: number;
  schema_version: number;
  content_digest: string;
}

export interface WorktreeExecutionProfilePage {
  profiles: WorktreeExecutionProfileSummary[];
  next_cursor: string | null;
}

export type TaskRunAdmissionState = "provisional" | "confirmed" | "compensated" | "started";

export interface TaskRunSummary {
  run_id: string;
  worktree_id: string | null;
  repository_id: string | null;
  work_item_id: string;
  initiated_by: string;
  execution_channel: string;
  run_origin: string;
  start_ref: string | null;
  start_commit_ref: string | null;
  task_contract_version: number | null;
  agent_id: string | null;
  model_version: string | null;
  skill_version: string | null;
  orchestrator_version: string | null;
  strategy_version: string | null;
  execution_profile_id: string | null;
  execution_profile_version: number | null;
  execution_profile_digest: string | null;
  approved_launch_profile_id: string | null;
  approved_launch_profile_version: number | null;
  approved_launch_profile_digest: string | null;
  spawn_fence_binding_digest: string | null;
  execution_state: string | null;
  verification_state: string | null;
  human_acceptance_state: string | null;
  admission_attempt: number | null;
  admission_state: TaskRunAdmissionState;
  created_at: string | null;
  started_at: string | null;
  correlation_id: string;
}

export interface TaskRunPage {
  project_id: string;
  repository_id: string;
  worktree_id: string;
  work_item_id: string;
  permission_snapshot_ref: string;
  limit: number;
  runs: TaskRunSummary[];
  next_cursor: { cursor_started_at: string; cursor_ordered_at?: string; cursor_run_id: string } | null;
}

export interface TaskRunEvent {
  event_id: string;
  event_type: string;
  execution_state: string | null;
  verification_state: string | null;
  human_acceptance_state: string | null;
  failure_category: string | null;
  loop_iteration_no: number | null;
  loop_phase: string | null;
  loop_decision: string | null;
  hook_phase: string | null;
  hook_decision: string | null;
  hook_reason_class: string | null;
  peak_rss_bytes: number | null;
  cpu_time_ms: number | null;
  occurred_at: string;
}

export interface TaskRunEvidence {
  evidence_id: string;
  evidence_kind: string;
  summary: string | null;
  sha256_digest: string | null;
  media_type: string | null;
  byte_length: number | null;
  sensitivity: string;
  captured_at: string;
}

export interface TaskRunDetail {
  project_id: string;
  worktree_id: string;
  work_item_id: string;
  permission_snapshot_ref: string;
  run: TaskRunSummary;
  events: TaskRunEvent[];
  events_truncated: boolean;
  evidence: TaskRunEvidence[];
  evidence_truncated: boolean;
}

export type TaskCliSessionAttachmentReceipt = Omit<TaskCliSessionReceipt, "status"> & {
  status: "attachment_ticket_issued";
};

export class GroupApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "GroupApiError";
  }
}

export class WorktreeGroupApiClient {
  private readonly baseUrl: string;
  private authorizationInvalidated = false;
  private readonly canvasWakeMultiplexers = new Map<string, WorktreeCanvasWakeMultiplexer>();

  constructor(
    private readonly getAccessToken: GroupAccessTokenProvider,
    private readonly fetcher: typeof fetch = fetch,
    baseUrl = "",
    private readonly onAuthorizationError?: (error: GroupApiError) => void,
  ) {
    this.baseUrl = normalizeBaseUrl(baseUrl);
  }

  private invalidateAuthorization(error: GroupApiError): void {
    if (this.authorizationInvalidated || error.status !== 401) return;
    this.authorizationInvalidated = true;
    for (const multiplexer of [...this.canvasWakeMultiplexers.values()]) {
      multiplexer.stop(error);
    }
    this.onAuthorizationError?.(error);
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (this.authorizationInvalidated) {
      throw new GroupApiError(401, "session_invalidated", "Group API session has been invalidated.");
    }
    const token = (await this.getAccessToken())?.trim();
    if (init.signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
    if (!token) {
      const error = new GroupApiError(401, "session_required", "Group API requires an authenticated user session.");
      this.invalidateAuthorization(error);
      throw error;
    }

    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    headers.set("Authorization", `Bearer ${token}`);
    if (init.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      ...init,
      headers,
      credentials: "omit",
      cache: "no-store",
    });

    if (!response.ok) {
      const error = await readApiError(response);
      this.invalidateAuthorization(error);
      throw error;
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  getGroupContext<T>(worktreeId: string, signal?: AbortSignal): Promise<T> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/group-context`, { signal });
  }

  listGroupApps(worktreeId: string): Promise<GroupAppRegistryProjection> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/group-apps`);
  }

  listProjectWorktrees<T>(projectId: string, filters: WorktreeIndexQuery = {}): Promise<T> {
    const query = new URLSearchParams();
    if (filters.limit !== undefined) query.set("limit", String(filters.limit));
    if (filters.cursor) query.set("cursor", filters.cursor);
    if (filters.owner_user_id) query.set("owner_user_id", filters.owner_user_id);
    if (filters.human_state) query.set("human_state", filters.human_state);
    if (filters.include_archived !== undefined) query.set("include_archived", String(filters.include_archived));
    const serialized = query.toString();
    const suffix = serialized ? `?${serialized}` : "";
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/worktrees${suffix}`);
  }

  getProjectHookPolicy(projectId: string): Promise<HookPolicyResponse> {
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/hook-policy`);
  }

  listHookEvents(projectId: string, options: { limit?: number; cursor?: string } = {}): Promise<HookExecutionEventPage> {
    const query = new URLSearchParams();
    if (options.limit !== undefined) query.set("limit", String(options.limit));
    if (options.cursor) query.set("cursor", options.cursor);
    const serialized = query.toString();
    const suffix = serialized ? `?${serialized}` : "";
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/hook-events${suffix}`);
  }

  getHookExecutionSummary(projectId: string, windowDays = 30): Promise<HookExecutionSummary> {
    const query = new URLSearchParams({ window_days: String(windowDays) });
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/hook-events/summary?${query.toString()}`);
  }

  getWorktreeHookPolicy(worktreeId: string): Promise<HookPolicyResponse> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/hook-policy/effective`);
  }

  saveProjectHookDraft(projectId: string, body: HookPolicyDraftBody): Promise<{ draft_id: string; draft_version: number }> {
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/hook-policy/draft`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  }

  saveWorktreeHookDraft(worktreeId: string, body: HookPolicyDraftBody): Promise<{ draft_id: string; draft_version: number }> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/hook-policy/draft`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  }

  publishProjectHookDraft(projectId: string, body: { expected_draft_version: number; correlation_id: string }): Promise<{ policy_set_id: string }> {
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/hook-policy/publish`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  publishWorktreeHookDraft(worktreeId: string, body: { expected_draft_version: number; correlation_id: string }): Promise<{ policy_set_id: string }> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/hook-policy/publish`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  rollbackProjectHookPolicy(projectId: string, body: { target_policy_set_id: string; expected_current_policy_set_id: string; correlation_id: string }): Promise<{ policy_set_id: string; rolled_back_from: string }> {
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/hook-policy/rollback`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  rollbackWorktreeHookPolicy(worktreeId: string, body: { target_policy_set_id: string; expected_current_policy_set_id: string; correlation_id: string }): Promise<{ policy_set_id: string; rolled_back_from: string }> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/hook-policy/rollback`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  listAuthorizedProjects<T>(query: AuthorizedProjectsQuery = {}): Promise<T> {
    const params = new URLSearchParams();
    if (query.limit !== undefined) params.set("limit", String(query.limit));
    if (query.cursor) params.set("cursor", query.cursor);
    const serialized = params.toString();
    const suffix = serialized ? `?${serialized}` : "";
    return this.request(`/api/v1/projects${suffix}`);
  }

  listProjectWorktreeRepositories<T>(projectId: string): Promise<T> {
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/worktree-repositories`);
  }

  listWorktreeImportCandidates<T>(projectId: string, repositoryId: string, limit = 25): Promise<T> {
    const query = new URLSearchParams({ repository_id: repositoryId, limit: String(limit) });
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/worktree-import-candidates?${query.toString()}`);
  }

  createProjectWorktree<T>(projectId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T> {
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/worktrees`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
    });
  }

  importProjectWorktree<T>(projectId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T> {
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/worktrees/import`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
    });
  }

  listProjectMembers<T>(projectId: string): Promise<T> {
    return this.request(`/api/v1/projects/${encodeURIComponent(projectId)}/members`);
  }

  createManagementPlan<T>(
    worktreeId: string,
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<T> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/management-plans`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
    });
  }

  confirmManagementPlan<T>(worktreeId: string, planId: string): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/management-plans/${encodeURIComponent(planId)}/confirm`,
      { method: "POST" },
    );
  }

  listWorkItems<T>(worktreeId: string, signal?: AbortSignal): Promise<T> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items`, { signal });
  }

  listTaskRuns(
    worktreeId: string,
    workItemId: string,
    query: {
      limit?: number;
      cursor?: { cursor_started_at: string; cursor_ordered_at?: string; cursor_run_id: string };
    } = {},
  ): Promise<TaskRunPage> {
    if (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > 50)) {
      throw new GroupApiError(400, "invalid_request", "Task Run list limit must be between 1 and 50.");
    }
    const params = new URLSearchParams();
    if (query.limit !== undefined) params.set("limit", String(query.limit));
    if (query.cursor) {
      params.set("cursor_started_at", query.cursor.cursor_started_at);
      if (query.cursor.cursor_ordered_at) {
        params.set("cursor_ordered_at", query.cursor.cursor_ordered_at);
      }
      params.set("cursor_run_id", query.cursor.cursor_run_id);
    }
    const serialized = params.toString();
    const suffix = serialized ? `?${serialized}` : "";
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/runs${suffix}`,
    );
  }

  getTaskRunDetail(worktreeId: string, workItemId: string, runId: string): Promise<TaskRunDetail> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/runs/${encodeURIComponent(runId)}`,
    );
  }

  transitionWorkItem<T>(
    worktreeId: string,
    workItemId: string,
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/lifecycle`,
      {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  /** 跨 branch 显式互传 (handoff): 任务卡从源 worktree 转移到目标 branch。
   *  每个 branch 独立一套数据; 不发起 handoff 时任务卡留在自己的 branch。
   *  服务端走 task_metadata SCD2 关旧插新 + 解绑源 worktree + 审计 + 幂等。 */
  handoffWorkItem<T>(
    worktreeId: string,
    workItemId: string,
    body: { target_branch_id: string; expected_version: number; correlation_id?: string; reason?: string },
    idempotencyKey: string,
  ): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/handoff`,
      {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  startTaskCliSession(
    worktreeId: string,
    workItemId: string,
    body: {
      expected_lifecycle_version: number;
      approved_launch_profile_id: string;
      correlation_id: string;
      execution_profile_id: string;
    },
    idempotencyKey: string,
  ): Promise<TaskCliSessionReceipt> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/cli-sessions`,
      {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  listExecutionProfiles(worktreeId: string, limit = 50): Promise<WorktreeExecutionProfilePage> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw new GroupApiError(400, "invalid_request", "Execution Profile list limit must be between 1 and 50.");
    }
    const query = new URLSearchParams({ limit: String(limit) });
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/execution-profiles?${query.toString()}`,
      { cache: "no-store" },
    );
  }

  listTaskCliSessions(
    worktreeId: string,
    workItemId: string,
    correlationId: string,
    limit = 20,
  ): Promise<TaskCliSessionPage> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw new GroupApiError(400, "invalid_request", "Task CLI session list limit must be between 1 and 50.");
    }
    const query = new URLSearchParams({ limit: String(limit) });
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/cli-sessions?${query}`,
      { headers: { "X-Correlation-ID": correlationId } },
    );
  }

  getTaskCliSessionStatus(
    worktreeId: string,
    workItemId: string,
    sessionId: string,
    correlationId: string,
  ): Promise<TaskCliSessionStatus> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/cli-sessions/${encodeURIComponent(sessionId)}`,
      { headers: { "X-Correlation-ID": correlationId } },
    );
  }

  cancelTaskCliSession(
    worktreeId: string,
    workItemId: string,
    sessionId: string,
    correlationId: string,
  ): Promise<TaskCliSessionStatus> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/cli-sessions/${encodeURIComponent(sessionId)}`,
      { method: "DELETE", headers: { "X-Correlation-ID": correlationId } },
    );
  }

  reattachTaskCliSession(
    worktreeId: string,
    workItemId: string,
    sessionId: string,
    correlationId: string,
  ): Promise<TaskCliSessionAttachmentReceipt> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/cli-sessions/${encodeURIComponent(sessionId)}/attachment-tickets`,
      { method: "POST", headers: { "X-Correlation-ID": correlationId } },
    );
  }

  submitScopedChatMessage(
    worktreeId: string,
    body: ScopedChatMessageBody,
    idempotencyKey: string,
  ): Promise<ScopedChatReceipt> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/chat/messages`,
      {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  listGlobalChatTargets(
    worktreeId: string,
    query: { limit?: number; cursor?: string } = {},
  ): Promise<ScopedChatTargetPage> {
    const params = new URLSearchParams();
    if (query.limit !== undefined) params.set("limit", String(query.limit));
    if (query.cursor) params.set("cursor", query.cursor);
    const serialized = params.toString();
    const suffix = serialized ? `?${serialized}` : "";
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/chat/targets${suffix}`,
    );
  }

  reviewWorkItem<T>(
    worktreeId: string,
    workItemId: string,
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/work-items/${encodeURIComponent(workItemId)}/review`,
      {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  listCanvases<T>(worktreeId: string, signal?: AbortSignal): Promise<T> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvases`, { signal });
  }

  createCanvas<T>(worktreeId: string, body: Record<string, unknown>, idempotencyKey: string): Promise<T> {
    return this.request(`/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvases`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(body),
    });
  }

  createCanvasElement<T>(
    worktreeId: string,
    canvasId: string,
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvases/${encodeURIComponent(canvasId)}/elements`,
      {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  updateCanvasElement<T>(
    worktreeId: string,
    canvasId: string,
    elementId: string,
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvases/${encodeURIComponent(canvasId)}/elements/${encodeURIComponent(elementId)}`,
      {
        method: "PUT",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  deleteCanvasElement<T>(
    worktreeId: string,
    canvasId: string,
    elementId: string,
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvases/${encodeURIComponent(canvasId)}/elements/${encodeURIComponent(elementId)}`,
      {
        method: "DELETE",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  updateCanvasDocument<T>(
    worktreeId: string,
    canvasId: string,
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvases/${encodeURIComponent(canvasId)}/document`,
      {
        method: "PUT",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  listCanvasElements<T>(worktreeId: string, canvasId: string, signal?: AbortSignal): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvases/${encodeURIComponent(canvasId)}/elements`,
      { signal },
    );
  }

  listCanvasEvents<T>(
    worktreeId: string,
    canvasId: string,
    cursor?: CanvasEventCursor,
    limit = 100,
  ): Promise<T> {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) {
      query.set("cursor_at", cursor.cursor_at);
      query.set("cursor_event_id", cursor.cursor_event_id);
    }
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvases/${encodeURIComponent(canvasId)}/events?${query}`,
    );
  }

  listWorktreeCanvasEvents<T>(worktreeId: string, afterOffset: string, limit = 50, signal?: AbortSignal): Promise<T> {
    const query = new URLSearchParams({ after_offset: afterOffset, limit: String(limit) });
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvas-events?${query}`,
      { signal },
    );
  }

  async openWorktreeCanvasWakeStream(worktreeId: string, signal: AbortSignal): Promise<ReadableStream<Uint8Array>> {
    if (this.authorizationInvalidated) {
      throw new GroupApiError(401, "session_invalidated", "Group API session has been invalidated.");
    }
    const token = (await this.getAccessToken())?.trim();
    if (signal.aborted) throw new DOMException("The operation was aborted.", "AbortError");
    if (!token) {
      const error = new GroupApiError(401, "session_required", "Group API requires an authenticated user session.");
      this.invalidateAuthorization(error);
      throw error;
    }

    const response = await this.fetcher(
      `${this.baseUrl}/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvas-events/stream`,
      {
        method: "GET",
        headers: {
          Accept: "text/event-stream",
          Authorization: `Bearer ${token}`,
        },
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal,
      },
    );
    if (!response.ok) {
      const error = await readApiError(response);
      this.invalidateAuthorization(error);
      throw error;
    }
    const contentType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (contentType !== "text/event-stream" || !response.body) {
      throw new GroupApiError(502, "invalid_event_stream", "Canvas wake endpoint did not return an SSE stream.");
    }
    return response.body;
  }

  subscribeWorktreeCanvasWake(worktreeId: string, listener: WorktreeCanvasWakeListener): () => void {
    let multiplexer = this.canvasWakeMultiplexers.get(worktreeId);
    if (!multiplexer) {
      multiplexer = new WorktreeCanvasWakeMultiplexer(
        (signal) => this.openWorktreeCanvasWakeStream(worktreeId, signal),
        () => {
          if (this.canvasWakeMultiplexers.get(worktreeId) === multiplexer) {
            this.canvasWakeMultiplexers.delete(worktreeId);
          }
        },
      );
      this.canvasWakeMultiplexers.set(worktreeId, multiplexer);
    }
    return multiplexer.subscribe(listener);
  }

  createWorkItemOnCanvas<T>(
    worktreeId: string,
    canvasId: string,
    body: Record<string, unknown>,
    idempotencyKey: string,
  ): Promise<T> {
    return this.request(
      `/api/v1/worktrees/${encodeURIComponent(worktreeId)}/canvases/${encodeURIComponent(canvasId)}/work-items`,
      {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      },
    );
  }

  async listScheduleRules(
    projectId: string,
    engineeringRunId: string,
    query: ScheduleRuleListQuery = {},
    signal?: AbortSignal,
  ): Promise<ScheduleRulePage> {
    if (!SCHEDULE_UUID_RE.test(projectId) || !SCHEDULE_UUID_RE.test(engineeringRunId)) {
      throw new GroupApiError(400, "invalid_request", "Schedule rules require valid project and engineering run UUIDs.");
    }
    const limit = query.limit ?? DEFAULT_SCHEDULE_RULE_PAGE_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_SCHEDULE_RULE_PAGE_LIMIT) {
      throw new GroupApiError(400, "invalid_schedule_rule_page", "Schedule rule page limit must be between 1 and 100.");
    }
    const params = new URLSearchParams({ limit: String(limit) });
    if (query.after_rule_id !== undefined) {
      if (!SCHEDULE_UUID_RE.test(query.after_rule_id) || query.after_rule_id === NIL_UUID) {
        throw new GroupApiError(400, "invalid_schedule_rule_page", "Schedule rule pagination cursor must be a non-nil UUID.");
      }
      params.set("after_rule_id", query.after_rule_id);
    }
    const payload: unknown = await this.request(
      `/api/v1/projects/${encodeURIComponent(projectId)}/engineering-runs/${encodeURIComponent(engineeringRunId)}/automation/schedule-rules?${params.toString()}`,
      { signal },
    );
    return validateScheduleRulePage(payload, projectId, engineeringRunId, query.after_rule_id);
  }

  listBiTaskEvents<T>(path: string, signal?: AbortSignal): Promise<T> {
    if (!/^\/api\/v1\/engineering-runs\/[0-9a-f-]{36}\/bi\/task-events(?:\?.*)?$/i.test(path)) {
      throw new GroupApiError(400, "invalid_request", "Invalid BI task-events route.");
    }
    return this.request(path, { signal });
  }

  getBiTaskSummary<T>(runId: string, signal?: AbortSignal): Promise<T> {
    if (!SCHEDULE_UUID_RE.test(runId)) {
      throw new GroupApiError(400, "invalid_request", "Invalid BI engineering run UUID.");
    }
    return this.request(`/api/v1/engineering-runs/${encodeURIComponent(runId)}/bi/task-summary`, { signal });
  }
}

const SCHEDULE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_UUID = "00000000-0000-0000-0000-000000000000";
const DEFAULT_SCHEDULE_RULE_PAGE_LIMIT = 50;
const MAX_SCHEDULE_RULE_PAGE_LIMIT = 100;

export interface ScheduleRuleListQuery {
  limit?: number;
  after_rule_id?: string;
}

export interface ScheduleRuleRecord {
  rule_id: string;
  rule_version: number;
  display_name: string;
  enabled: boolean;
  cron_expression: string;
  time_zone: string;
  project_id: string;
  engineering_run_id: string;
  worktree_id: string;
  work_item_id: string;
  run_as_actor_id: string;
  changed_by?: string;
  overlap_policy?: string;
  misfire_policy?: string;
  pause_policy?: string;
  deadline_seconds?: number;
  updated_at?: string;
  created_at?: string;
}

export interface ScheduleRulePage {
  project_id: string;
  engineering_run_id: string;
  rules: ScheduleRuleRecord[];
  limit: number;
  next_after_rule_id: string | null;
}

function validateScheduleRuleRecord(
  raw: unknown,
  expectedProjectId: string,
  expectedRunId: string,
): ScheduleRuleRecord {
  if (!raw || typeof raw !== "object") {
    throw new GroupApiError(502, "invalid_schedule_rule_response", "Schedule rule entry is not an object.");
  }
  const r = raw as Record<string, unknown>;
  if (
    typeof r.rule_id !== "string" || !SCHEDULE_UUID_RE.test(r.rule_id) || r.rule_id === NIL_UUID ||
    typeof r.rule_version !== "number" || !Number.isInteger(r.rule_version) || r.rule_version <= 0 ||
    typeof r.display_name !== "string" || !r.display_name.trim() ||
    typeof r.enabled !== "boolean" ||
    typeof r.cron_expression !== "string" || !r.cron_expression.trim() ||
    typeof r.time_zone !== "string" || !r.time_zone.trim() ||
    typeof r.project_id !== "string" || r.project_id.toLowerCase() !== expectedProjectId.toLowerCase() ||
    typeof r.engineering_run_id !== "string" || r.engineering_run_id.toLowerCase() !== expectedRunId.toLowerCase() ||
    typeof r.worktree_id !== "string" || !SCHEDULE_UUID_RE.test(r.worktree_id) ||
    typeof r.work_item_id !== "string" || !SCHEDULE_UUID_RE.test(r.work_item_id) ||
    typeof r.run_as_actor_id !== "string" || !SCHEDULE_UUID_RE.test(r.run_as_actor_id)
  ) {
    throw new GroupApiError(502, "invalid_schedule_rule_response", "Schedule rule payload failed contract validation.");
  }
  return r as unknown as ScheduleRuleRecord;
}

function validateScheduleRulePage(
  raw: unknown,
  expectedProjectId: string,
  expectedRunId: string,
  requestedAfterRuleId?: string,
): ScheduleRulePage {
  if (!raw || typeof raw !== "object") {
    throw new GroupApiError(502, "invalid_schedule_rule_response", "Schedule rule page payload is not an object.");
  }
  const page = raw as Record<string, unknown>;
  if (
    typeof page.project_id !== "string" ||
    page.project_id.toLowerCase() !== expectedProjectId.toLowerCase() ||
    typeof page.engineering_run_id !== "string" ||
    page.engineering_run_id.toLowerCase() !== expectedRunId.toLowerCase() ||
    !Array.isArray(page.rules) ||
    typeof page.limit !== "number" ||
    !Number.isInteger(page.limit) ||
    page.limit < 1 ||
    page.limit > MAX_SCHEDULE_RULE_PAGE_LIMIT
  ) {
    throw new GroupApiError(502, "invalid_schedule_rule_response", "Schedule rule page metadata failed contract validation.");
  }
  if (page.rules.length > page.limit) {
    throw new GroupApiError(502, "invalid_schedule_rule_response", "Schedule rule page exceeded declared limit.");
  }
  const rules = page.rules.map((item) => validateScheduleRuleRecord(item, expectedProjectId, expectedRunId));
  let nextAfter: string | null = null;
  if (page.next_after_rule_id !== null && page.next_after_rule_id !== undefined) {
    if (
      typeof page.next_after_rule_id !== "string" ||
      !SCHEDULE_UUID_RE.test(page.next_after_rule_id) ||
      page.next_after_rule_id === NIL_UUID
    ) {
      throw new GroupApiError(502, "invalid_schedule_rule_response", "Invalid next_after_rule_id cursor in response.");
    }
    if (
      requestedAfterRuleId &&
      page.next_after_rule_id.toLowerCase() === requestedAfterRuleId.toLowerCase()
    ) {
      throw new GroupApiError(502, "invalid_schedule_rule_response", "Schedule rule cursor did not advance.");
    }
    nextAfter = page.next_after_rule_id;
  }
  return {
    project_id: page.project_id,
    engineering_run_id: page.engineering_run_id,
    rules,
    limit: page.limit,
    next_after_rule_id: nextAfter,
  };
}

export interface CanvasOutboxCatchUpOptions {
  initialCursor?: WorktreeCanvasEventCursor;
  pageSize?: number;
  cursorStore?: CanvasEventCursorStore;
}

export interface CanvasEventCursorStore {
  load(scopeKey: string): WorktreeCanvasEventCursor | undefined;
  save(scopeKey: string, cursor: WorktreeCanvasEventCursor): void;
}

/** Stores an untrusted resume hint; every catch-up page is authorized by the API. */
export class BrowserCanvasEventCursorStore implements CanvasEventCursorStore {
  load(scopeKey: string): WorktreeCanvasEventCursor | undefined {
    try {
      const raw = globalThis.localStorage?.getItem(cursorStorageKey(scopeKey));
      if (!raw) return undefined;
      const parsed: unknown = JSON.parse(raw);
      return isWorktreeCanvasEventCursor(parsed) ? parsed : undefined;
    } catch {
      return undefined;
    }
  }

  save(scopeKey: string, cursor: WorktreeCanvasEventCursor): void {
    try {
      globalThis.localStorage?.setItem(cursorStorageKey(scopeKey), JSON.stringify(cursor));
    } catch {
      // Storage can be unavailable; the in-memory cursor still works this session.
    }
  }
}

const browserCanvasEventCursorStore = new BrowserCanvasEventCursorStore();

export class CanvasOutboxCatchUp {
  private cursor?: WorktreeCanvasEventCursor;
  private cursorLoaded: boolean;
  private readonly pageSize: number;
  private readonly cursorStore: CanvasEventCursorStore;
  private readonly cursorScopeKey: string;

  constructor(
    private readonly client: WorktreeGroupApiClient,
    private readonly worktreeId: string,
    private readonly refreshProjection: (signal: AbortSignal) => Promise<void>,
    options: CanvasOutboxCatchUpOptions = {},
  ) {
    this.cursor = isWorktreeCanvasEventCursor(options.initialCursor) ? options.initialCursor : undefined;
    this.cursorLoaded = this.cursor !== undefined;
    this.pageSize = options.pageSize ?? 100;
    this.cursorStore = options.cursorStore ?? browserCanvasEventCursorStore;
    this.cursorScopeKey = worktreeId;
    if (this.pageSize < 1 || this.pageSize > 100) {
      throw new RangeError("Canvas Outbox catch-up page size is outside the supported bounds.");
    }
  }

  async catchUp(signal: AbortSignal): Promise<number> {
    if (!this.cursorLoaded) {
      const storedCursor = this.cursorStore.load(this.cursorScopeKey);
      this.cursor = isWorktreeCanvasEventCursor(storedCursor) ? storedCursor : undefined;
      this.cursorLoaded = true;
    }
    let totalEvents = 0;
    while (!signal.aborted) {
      const currentOffset = this.cursor?.after_offset ?? "0";
      const page = await this.client.listWorktreeCanvasEvents<WorktreeCanvasOutboxEventPage>(
        this.worktreeId,
        currentOffset,
        this.pageSize,
        signal,
      );
      if (signal.aborted) return totalEvents;
      if (
        !page
        || !Array.isArray(page.events)
        || page.events.length > this.pageSize
        || typeof page.has_more !== "boolean"
        || !isValidStreamOffset(page.next_offset)
      ) {
        throw new Error("Canvas Outbox page has an invalid shape.");
      }
      if (page.events.length === 0) {
        if (page.has_more || page.next_offset !== currentOffset) {
          throw new Error("Empty Canvas Outbox page returned an inconsistent cursor.");
        }
        return totalEvents;
      }
      if (page.has_more && page.events.length < this.pageSize) {
        throw new Error("Canvas Outbox page has an inconsistent continuation flag.");
      }

      let previousOffset = currentOffset;
      for (const event of page.events) {
        if (
          !isWorktreeCanvasOutboxEvent(event)
          || compareStreamOffsets(event.stream_offset, previousOffset) <= 0
        ) {
          throw new Error("Canvas Outbox page contains a non-monotonic stream offset.");
        }
        previousOffset = event.stream_offset;
      }
      if (!isValidStreamOffset(page.next_offset) || page.next_offset !== previousOffset) {
        throw new Error("Canvas Outbox page returned an invalid next offset.");
      }

      // Refresh authorized content before advancing the untrusted resume hint.
      await this.refreshProjection(signal);
      if (signal.aborted) return totalEvents;
      const nextCursor = { after_offset: page.next_offset };
      this.cursorStore.save(this.cursorScopeKey, nextCursor);
      this.cursor = nextCursor;
      totalEvents += page.events.length;
      if (!page.has_more) return totalEvents;
    }
    return totalEvents;
  }
}

const INITIAL_CANVAS_WAKE_RETRY_MS = 500;
const MAX_CANVAS_WAKE_RETRY_MS = 30_000;
const STABLE_CANVAS_WAKE_CONNECTION_MS = 30_000;
const MAX_CANVAS_WAKE_FRAME_CHARS = 4_096;

class WorktreeCanvasWakeMultiplexer {
  private readonly listeners = new Set<WorktreeCanvasWakeListener>();
  private lifecycle?: AbortController;
  private terminalError?: unknown;
  private connected = false;

  constructor(
    private readonly openStream: (signal: AbortSignal) => Promise<ReadableStream<Uint8Array>>,
    private readonly onEmpty: () => void,
  ) {}

  subscribe(listener: WorktreeCanvasWakeListener): () => void {
    if (this.terminalError !== undefined) {
      this.notifyOne(listener, { type: "error", error: this.terminalError });
      return () => undefined;
    }
    this.listeners.add(listener);
    if (this.listeners.size === 1) {
      this.lifecycle = new AbortController();
      void this.run(this.lifecycle.signal);
    } else if (this.connected) {
      this.notifyOne(listener, { type: "resync_required" });
    }
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.lifecycle?.abort();
        this.lifecycle = undefined;
        this.connected = false;
        this.onEmpty();
      }
    };
  }

  stop(error?: unknown): void {
    if (error !== undefined) this.terminalError = error;
    if (error !== undefined) this.notify({ type: "error", error });
    this.lifecycle?.abort();
    this.connected = false;
  }

  private async run(signal: AbortSignal): Promise<void> {
    let retryMs = INITIAL_CANVAS_WAKE_RETRY_MS;
    while (!signal.aborted && this.listeners.size > 0 && this.terminalError === undefined) {
      const connectedAt = Date.now();
      try {
        const stream = await this.openStream(signal);
        if (signal.aborted) return;
        this.connected = true;
        this.notify({ type: "resync_required" });
        await readWorktreeCanvasWakeStream(stream, signal, (type) => {
          this.notify({ type });
        });
        this.connected = false;
        if (signal.aborted) return;
      } catch (error) {
        this.connected = false;
        if (signal.aborted || this.terminalError !== undefined) return;
        this.notify({ type: "error", error });
        if (error instanceof GroupApiError && (error.status === 401 || error.status === 403)) {
          this.terminalError = error;
          return;
        }
      }
      if (signal.aborted || this.listeners.size === 0 || this.terminalError !== undefined) return;
      if (Date.now() - connectedAt >= STABLE_CANVAS_WAKE_CONNECTION_MS) {
        retryMs = INITIAL_CANVAS_WAKE_RETRY_MS;
      }
      await waitForReconnect(retryMs, signal);
      retryMs = Math.min(retryMs * 2, MAX_CANVAS_WAKE_RETRY_MS);
    }
  }

  private notify(event: WorktreeCanvasWakeEvent): void {
    for (const listener of [...this.listeners]) this.notifyOne(listener, event);
  }

  private notifyOne(listener: WorktreeCanvasWakeListener, event: WorktreeCanvasWakeEvent): void {
    try {
      listener(event);
    } catch {
      // Subscriber failures must not interrupt other listeners or reconnect behavior.
    }
  }
}

export class CanvasOutboxWakeSubscriber {
  constructor(
    private readonly client: WorktreeGroupApiClient,
    private readonly worktreeId: string,
    private readonly refreshProjection: (signal: AbortSignal) => Promise<void>,
    private readonly options: CanvasOutboxCatchUpOptions = {},
  ) {}

  subscribe(signal: AbortSignal, onError: (error: unknown) => void = () => undefined): () => void {
    const catchUp = new CanvasOutboxCatchUp(this.client, this.worktreeId, this.refreshProjection, this.options);
    const subscription = new AbortController();
    const subscriptionSignal = subscription.signal;
    let active = true;
    let requested = false;
    let running: Promise<void> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryMs = INITIAL_CANVAS_WAKE_RETRY_MS;
    let unsubscribe: () => void = () => undefined;
    const stop = () => {
      if (!active) return;
      active = false;
      subscription.abort();
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      retryTimer = undefined;
      signal.removeEventListener("abort", stop);
      unsubscribe();
    };
    const report = (error: unknown) => {
      if (!active) return;
      try {
        onError(error);
      } catch {
        // Observer failures must not alter delivery or retry behavior.
      }
    };
    const requestCatchUp = () => {
      if (!active || subscriptionSignal.aborted) return;
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      requested = true;
      if (running) return;
      running = (async () => {
        // Batch wake frames that arrive in the same stream turn.
        await Promise.resolve();
        while (requested && active && !subscriptionSignal.aborted) {
          requested = false;
          await catchUp.catchUp(subscriptionSignal);
          retryMs = INITIAL_CANVAS_WAKE_RETRY_MS;
        }
      })().catch((error: unknown) => {
        if (!active || subscriptionSignal.aborted) return;
        report(error);
        if (error instanceof GroupApiError && (error.status === 401 || error.status === 403)) {
          stop();
          return;
        }
        if (retryTimer === undefined) {
          const delay = retryMs;
          retryMs = Math.min(retryMs * 2, MAX_CANVAS_WAKE_RETRY_MS);
          retryTimer = setTimeout(() => {
            retryTimer = undefined;
            requestCatchUp();
          }, delay);
        }
      }).finally(() => {
        running = undefined;
        if (requested && active && !subscriptionSignal.aborted) requestCatchUp();
      });
    };

    if (signal.aborted) {
      active = false;
      subscription.abort();
      return () => undefined;
    }
    signal.addEventListener("abort", stop, { once: true });
    unsubscribe = this.client.subscribeWorktreeCanvasWake(this.worktreeId, (event) => {
      if (event.type === "canvas-wake" || event.type === "resync_required") {
        requestCatchUp();
      } else {
        report(event.error);
        if (event.error instanceof GroupApiError && (event.error.status === 401 || event.error.status === 403)) {
          stop();
        }
      }
    });
    return stop;
  }
}

function cursorStorageKey(scopeKey: string): string {
  return `star:worktree-group:canvas-outbox:v2:${encodeURIComponent(scopeKey)}`;
}

function isWorktreeCanvasEventCursor(value: unknown): value is WorktreeCanvasEventCursor {
  if (!value || typeof value !== "object") return false;
  const cursor = value as Partial<WorktreeCanvasEventCursor>;
  return typeof cursor.after_offset === "string" && isValidStreamOffset(cursor.after_offset);
}

function isValidStreamOffset(value: unknown): value is string {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(value)) return false;
  return value.length < 19 || value <= "9223372036854775807";
}

function isWorktreeCanvasOutboxEvent(value: unknown): value is WorktreeCanvasOutboxEvent {
  if (!value || typeof value !== "object") return false;
  const event = value as Partial<WorktreeCanvasOutboxEvent>;
  return isValidStreamOffset(event.stream_offset)
    && typeof event.event_id === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(event.event_id)
    && typeof event.canvas_id === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(event.canvas_id)
    && typeof event.event_type === "string"
    && event.event_type.length > 0
    && event.event_type.length <= 128
    && typeof event.occurred_at === "string"
    && Number.isFinite(Date.parse(event.occurred_at));
}

function compareStreamOffsets(left: string, right: string): number {
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  return left === right ? 0 : left < right ? -1 : 1;
}

async function readApiError(response: Response): Promise<GroupApiError> {
  const payload = (await response.json().catch(() => null)) as
    | { error?: { code?: unknown; message?: unknown } }
    | null;
  const code = typeof payload?.error?.code === "string" ? payload.error.code : "group_api_error";
  const message = typeof payload?.error?.message === "string" ? payload.error.message : "Group API request failed.";
  return new GroupApiError(response.status, code, message);
}

function normalizeBaseUrl(baseUrl: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, "");
  if (!normalized) return "";
  if (normalized.startsWith("/") && !normalized.startsWith("//")) {
    if (normalized.includes("?") || normalized.includes("#")) {
      throw new GroupApiError(0, "invalid_api_origin", "Group API base path cannot include query or fragment.");
    }
    return normalized;
  }
  if (!/^https?:\/\//i.test(normalized)) {
    throw new GroupApiError(0, "invalid_api_origin", "Group API base URL must be a same-origin path or HTTP(S) URL.");
  }

  const url = new URL(normalized);
  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !isLoopback) {
    throw new GroupApiError(0, "insecure_api_origin", "Group API must use HTTPS outside localhost development.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new GroupApiError(0, "invalid_api_origin", "Group API base URL cannot include credentials, query, or fragment.");
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

function waitForReconnect(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

async function readWorktreeCanvasWakeStream(
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  onEvent: (type: "canvas-wake" | "resync_required") => void,
): Promise<"closed" | "resync_required" | "aborted"> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let eventName = "";
  let frameChars = 0;
  let streamDone = false;
  const cancelOnAbort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", cancelOnAbort, { once: true });

  const processLine = (line: string): boolean => {
    frameChars += line.length + 1;
    if (frameChars > MAX_CANVAS_WAKE_FRAME_CHARS) {
      throw new Error("Canvas wake SSE frame exceeds its bounded size.");
    }
    if (line === "") {
      const completedEvent = eventName;
      eventName = "";
      frameChars = 0;
      if (completedEvent === "canvas-wake" || completedEvent === "resync_required") {
        onEvent(completedEvent);
        return completedEvent === "resync_required";
      }
      return false;
    }
    if (line.startsWith(":")) return false;
    const separator = line.indexOf(":");
    const field = separator < 0 ? line : line.slice(0, separator);
    if (field === "event") {
      const value = separator < 0 ? "" : line.slice(separator + 1).replace(/^ /, "");
      if (value.length > 128) throw new Error("Canvas wake SSE event name is too long.");
      eventName = value;
    }
    return false;
  };

  const consumeLines = (final: boolean): "resync_required" | undefined => {
    let start = 0;
    for (let index = 0; index < buffer.length; index += 1) {
      const char = buffer[index];
      if (char !== "\n" && char !== "\r") continue;
      if (char === "\r" && index + 1 === buffer.length && !final) break;
      const line = buffer.slice(start, index);
      if (line.length > MAX_CANVAS_WAKE_FRAME_CHARS) throw new Error("Canvas wake SSE line exceeds its bounded size.");
      const next = buffer[index + 1];
      const end = char === "\r" && next === "\n" ? index + 2 : index + 1;
      if (processLine(line)) return "resync_required";
      start = end;
      index = end - 1;
    }
    buffer = buffer.slice(start);
    if (buffer.length > MAX_CANVAS_WAKE_FRAME_CHARS) throw new Error("Canvas wake SSE frame exceeds its bounded size.");
    if (final && buffer.length > 0) {
      const line = buffer;
      buffer = "";
      if (processLine(line)) return "resync_required";
    }
    return undefined;
  };

  try {
    while (!signal.aborted) {
      const result = await reader.read();
      if (result.done) {
        streamDone = true;
        buffer += decoder.decode();
        return consumeLines(true) ?? "closed";
      }
      buffer += decoder.decode(result.value, { stream: true });
      const outcome = consumeLines(false);
      if (outcome) return outcome;
    }
    return "aborted";
  } finally {
    signal.removeEventListener("abort", cancelOnAbort);
    if (!streamDone) void reader.cancel().catch(() => undefined);
    try {
      reader.releaseLock();
    } catch {
      // The fetch may already have released its stream after abort.
    }
  }
}

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (invalidateAuthorization:Function {name:"WorktreeGroupApiClient.invalidateAuthorization",type:"function",language:"typescript",visibility:"private",complexity:"simple"}),
       (authorizationErrorHandler:Variable {name:"onAuthorizationError",type:"variable",language:"typescript"}),
       (authorizationInvalidated:Variable {name:"authorizationInvalidated",type:"variable",language:"typescript"});
CREATE (client)-[:HAS_METHOD]->(invalidateAuthorization),
       (request)-[:CALLS]->(invalidateAuthorization),
       (invalidateAuthorization)-[:USES]->(authorizationErrorHandler),
       (request)-[:READS]->(authorizationInvalidated),
       (invalidateAuthorization)-[:WRITES]->(authorizationInvalidated);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (hookDecision:Class {name:"HookDecision",type:"class",language:"typescript",visibility:"public"}),
       (hookPhase:Class {name:"HookPhase",type:"class",language:"typescript",visibility:"public"}),
       (hookReason:Class {name:"HookReasonCode",type:"class",language:"typescript",visibility:"public"}),
       (hookFact:Class {name:"HookFactField",type:"class",language:"typescript",visibility:"public"}),
       (hookOperator:Class {name:"HookOperator",type:"class",language:"typescript",visibility:"public"}),
       (hookValue:Class {name:"HookValue",type:"class",language:"typescript",visibility:"public"}),
       (hookCondition:Class {name:"HookCondition",type:"interface",language:"typescript",visibility:"public"}),
       (hookRule:Class {name:"HookRule",type:"interface",language:"typescript",visibility:"public"}),
       (hookDocument:Class {name:"HookPolicyDocument",type:"interface",language:"typescript",visibility:"public"}),
       (hookAudit:Class {name:"HookPolicyAuditEvent",type:"interface",language:"typescript",visibility:"public"}),
       (hookDraft:Class {name:"HookPolicyDraftView",type:"interface",language:"typescript",visibility:"public"}),
       (hookResponse:Class {name:"HookPolicyResponse",type:"interface",language:"typescript",visibility:"public"}),
       (hookDraftBody:Class {name:"HookPolicyDraftBody",type:"interface",language:"typescript",visibility:"public"}),
       (getProjectPolicy:Function {name:"WorktreeGroupApiClient.getProjectHookPolicy",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (getWorktreePolicy:Function {name:"WorktreeGroupApiClient.getWorktreeHookPolicy",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (saveProjectDraft:Function {name:"WorktreeGroupApiClient.saveProjectHookDraft",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (saveWorktreeDraft:Function {name:"WorktreeGroupApiClient.saveWorktreeHookDraft",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (publishProject:Function {name:"WorktreeGroupApiClient.publishProjectHookDraft",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (publishWorktree:Function {name:"WorktreeGroupApiClient.publishWorktreeHookDraft",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (rollbackProject:Function {name:"WorktreeGroupApiClient.rollbackProjectHookPolicy",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (rollbackWorktree:Function {name:"WorktreeGroupApiClient.rollbackWorktreeHookPolicy",type:"function",language:"typescript",visibility:"public",complexity:"simple"});
CREATE (file)-[:CONTAINS]->(hookDecision),(file)-[:CONTAINS]->(hookReason),
       (file)-[:CONTAINS]->(hookPhase),
       (file)-[:CONTAINS]->(hookFact),(file)-[:CONTAINS]->(hookOperator),(file)-[:CONTAINS]->(hookValue),
       (file)-[:CONTAINS]->(hookCondition),(file)-[:CONTAINS]->(hookRule),(file)-[:CONTAINS]->(hookDocument),
       (file)-[:CONTAINS]->(hookAudit),(file)-[:CONTAINS]->(hookDraft),(file)-[:CONTAINS]->(hookResponse),
       (file)-[:CONTAINS]->(hookDraftBody),
       (client)-[:HAS_METHOD]->(getProjectPolicy),(client)-[:HAS_METHOD]->(getWorktreePolicy),
       (client)-[:HAS_METHOD]->(saveProjectDraft),(client)-[:HAS_METHOD]->(saveWorktreeDraft),
       (client)-[:HAS_METHOD]->(publishProject),(client)-[:HAS_METHOD]->(publishWorktree),
       (client)-[:HAS_METHOD]->(rollbackProject),(client)-[:HAS_METHOD]->(rollbackWorktree),
       (getProjectPolicy)-[:CALLS]->(request),
       (getWorktreePolicy)-[:CALLS]->(request),(saveProjectDraft)-[:CALLS]->(request),
       (saveWorktreeDraft)-[:CALLS]->(request),(publishProject)-[:CALLS]->(request),
       (publishWorktree)-[:CALLS]->(request),(rollbackProject)-[:CALLS]->(request),
       (rollbackWorktree)-[:CALLS]->(request),(hookDraft)-[:CONTAINS]->(hookDocument),
       (hookResponse)-[:CONTAINS]->(hookDraft),(hookResponse)-[:CONTAINS]->(hookAudit),
       (hookRule)-[:CONTAINS]->(hookCondition),(hookCondition)-[:USES]->(hookValue);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"});
CREATE (hookEvent:Class {name:"HookExecutionEvent",type:"interface",language:"typescript",visibility:"public"}),
       (hookCoverage:Class {name:"HookEventCoverage",type:"interface",language:"typescript",visibility:"public"}),
       (hookEventPage:Class {name:"HookExecutionEventPage",type:"interface",language:"typescript",visibility:"public"}),
       (listHookEvents:Function {name:"WorktreeGroupApiClient.listHookEvents",type:"function",language:"typescript",visibility:"public",complexity:"moderate"});
CREATE (file)-[:CONTAINS]->(hookEvent),(file)-[:CONTAINS]->(hookCoverage),(file)-[:CONTAINS]->(hookEventPage),
       (client)-[:HAS_METHOD]->(listHookEvents),(listHookEvents)-[:CALLS]->(request),
       (hookEventPage)-[:CONTAINS]->(hookEvent),(hookEventPage)-[:CONTAINS]->(hookCoverage);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"}),
      (coverage:Class {name:"HookEventCoverage"});
CREATE (summaryGroup:Class {name:"HookExecutionSummaryGroup",type:"interface",language:"typescript",visibility:"public"}),
       (summary:Class {name:"HookExecutionSummary",type:"interface",language:"typescript",visibility:"public"}),
       (summaryCoverage:Class {name:"HookExecutionSummaryCoverage",type:"interface",language:"typescript",visibility:"public"}),
       (getSummary:Function {name:"WorktreeGroupApiClient.getHookExecutionSummary",type:"function",language:"typescript",visibility:"public",complexity:"simple"});
CREATE (file)-[:CONTAINS]->(summaryGroup),(file)-[:CONTAINS]->(summary),
       (client)-[:HAS_METHOD]->(getSummary),(getSummary)-[:CALLS]->(request),
       (summary)-[:CONTAINS]->(summaryGroup),(summary)-[:CONTAINS]->(summaryCoverage);
*/

/* CYPHER STRUCTURE MANIFEST ADDENDUM
MATCH (file:File {name:"frontend/src/lib/group/worktreeGroupApi.ts"}),
      (client:Class {name:"WorktreeGroupApiClient"}),
      (request:Function {name:"WorktreeGroupApiClient.request"}),
      (startCli:Function {name:"WorktreeGroupApiClient.startTaskCliSession"});
CREATE (profileSummary:Class {name:"WorktreeExecutionProfileSummary",type:"interface",language:"typescript",visibility:"public"}),
       (profilePage:Class {name:"WorktreeExecutionProfilePage",type:"interface",language:"typescript",visibility:"public"}),
       (listProfiles:Function {name:"WorktreeGroupApiClient.listExecutionProfiles",type:"function",language:"typescript",visibility:"public",complexity:"simple"}),
       (executionProfileId:Variable {name:"execution_profile_id",type:"variable",language:"typescript"});
CREATE (file)-[:CONTAINS]->(profileSummary),(file)-[:CONTAINS]->(profilePage),
       (client)-[:HAS_METHOD]->(listProfiles),(listProfiles)-[:CALLS]->(request),
       (profilePage)-[:CONTAINS]->(profileSummary),(startCli)-[:USES]->(executionProfileId);
*/
