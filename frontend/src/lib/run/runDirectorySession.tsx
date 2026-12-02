/*
@cypher schema=1 source_sha256=f07b7cca41116f8512912a255c55abb4710c1ca95d4f2e889ae6144dc81a86a0
MERGE (self:File {path:"frontend/src/lib/run/runDirectorySession.tsx"})
MERGE (store:File {path:"frontend/src/lib/store.ts"})
MERGE (self)-[:DEPENDS_ON]->(store)
@endcypher
*/

/* CYPHER STRUCTURE MANIFEST
CREATE (f:File {name:"frontend/src/lib/run/runDirectorySession.tsx",type:"file",language:"tsx"}),
 (session:Class {name:"RunDirectoryHostSession",type:"class"}),(state:Class {name:"RunDirectorySessionState",type:"class"}),
 (provider:Function {name:"RunDirectoryProvider",type:"function"}),(hook:Function {name:"useRunDirectory",type:"function"}),
 (assemble:Function {name:"assembleRunDirectoryClient",type:"function"}),(focus:Function {name:"setRunFocus",type:"function"}),
 (clear:Function {name:"clearRunFocus",type:"function"}),(invalidate:Function {name:"invalidateRunSession",type:"function"}),
 (hold:Function {name:"holdRunSession",type:"function"}),(release:Function {name:"releaseRunSession",type:"function"}),
 (leases:Variable {name:"leases",type:"variable"}),(origins:Variable {name:"EMPTY_ORIGINS",type:"variable"}),
 (ctx:Variable {name:"RunDirectoryContext",type:"variable"}),(missing:Variable {name:"MISSING_SESSION",type:"variable"}),
 (client:Class {name:"RunDirectoryApiClient",type:"class"}),(dispose:Function {name:"RunDirectoryApiClient.dispose",type:"function"}),
 (memo:Function {name:"useMemo",type:"function"}),(effect:Function {name:"useEffect",type:"function"}),(callback:Function {name:"useCallback",type:"function"}),
 (context:Function {name:"useContext",type:"function"}),(reactState:Function {name:"useState",type:"function"}),(ref:Function {name:"useRef",type:"function"}),
 (f)-[:CONTAINS]->(session),(f)-[:CONTAINS]->(state),(f)-[:CONTAINS]->(provider),(f)-[:CONTAINS]->(hook),(f)-[:CONTAINS]->(ctx),(f)-[:CONTAINS]->(missing),
 (provider)-[:CONTAINS]->(assemble),(provider)-[:CONTAINS]->(focus),(provider)-[:CONTAINS]->(clear),(assemble)-[:CONTAINS]->(invalidate),
 (provider)-[:CONTAINS]->(hold),(hold)-[:CONTAINS]->(release),(provider)-[:CONTAINS]->(leases),(f)-[:CONTAINS]->(origins),
 (provider)-[:CALLS]->(ref),(hold)-[:USES]->(leases),(release)-[:USES]->(leases),(provider)-[:USES]->(origins),
 (provider)-[:CALLS]->(memo),(provider)-[:CALLS]->(effect),(provider)-[:CALLS]->(callback),(provider)-[:CALLS]->(reactState),(assemble)-[:CALLS]->(client),(release)-[:CALLS]->(dispose),
 (hook)-[:CALLS]->(context),(hook)-[:USES]->(ctx),(provider)-[:USES]->(ctx),(provider)-[:USES]->(missing);
*/

"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RunDirectoryApiClient, type RunAccessTokenProvider, type RunContextEnvelope } from "./runDirectoryApi";
import { useStore } from "@/lib/store";

/** A real host supplies this contract. No browser credential storage or token issuer is installed here. */
export interface RunDirectoryHostSession {
  /** Non-secret generation; replace on login/logout, actor, tenant, or authority change. */
  generation: string;
  getAccessToken: RunAccessTokenProvider;
  baseUrl?: string;
  trustedOrigins?: readonly string[];
  fetcher?: typeof fetch;
  /** Optional host-controlled invalidation flag for this generation. */
  invalidated?: boolean;
  /** Optional host callback notified when authorization invalidates this generation. */
  onInvalidate?: (generation: string, message?: string) => void;
}
export interface RunDirectoryExternalInvalidation {
  generation: string;
  message?: string;
}
export interface RunDirectorySessionState {
  status: "missing" | "ready" | "blocked";
  message?: string;
  client: RunDirectoryApiClient | null;
  focus: RunContextEnvelope | null;
  setFocus(context: RunContextEnvelope): void;
  clearFocus(): void;
}
const MISSING_SESSION: RunDirectorySessionState = {
  status: "missing", message: "宿主认证会话尚未装配。Project → LANE → Worktree → Branch 导航暂不可用。",
  client: null, focus: null, setFocus: () => undefined, clearFocus: () => undefined,
};
const RunDirectoryContext = createContext<RunDirectorySessionState>(MISSING_SESSION);
const EMPTY_ORIGINS: readonly string[] = [];
const BLOCKED_SESSION_MESSAGE = "会话或授权已失效。目录和 checkout 焦点已清除，请重新连接宿主会话。";

export function RunDirectoryProvider({
  children,
  session = null,
  externalInvalidation = null,
  onAuthorizationError,
}: {
  children: ReactNode;
  session?: RunDirectoryHostSession | null;
  externalInvalidation?: RunDirectoryExternalInvalidation | null;
  onAuthorizationError?: (generation: string, message?: string) => void;
}) {
  const [invalidatedGeneration, setInvalidatedGeneration] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ generation: string; context: RunContextEnvelope } | null>(null);
  const leases = useRef(new Map<RunDirectoryApiClient, object>());
  const generation = session?.generation ?? null;
  const activeGenerationRef = useRef<string | null>(generation);
  const previousGenerationRef = useRef<string | null>(generation);
  const onAuthorizationErrorRef = useRef(onAuthorizationError);
  onAuthorizationErrorRef.current = onAuthorizationError;
  const sessionInvalidateRef = useRef(session?.onInvalidate);
  sessionInvalidateRef.current = session?.onInvalidate;
  const getAccessToken = session?.getAccessToken;
  const baseUrl = session?.baseUrl;
  const trustedOrigins = session?.trustedOrigins ?? EMPTY_ORIGINS;
  const fetcher = session?.fetcher;

  const externallyInvalidated = Boolean(
    generation !== null && (
      session?.invalidated ||
      (externalInvalidation && externalInvalidation.generation === generation)
    ),
  );
  const generationBlocked = generation !== null && (invalidatedGeneration === generation || externallyInvalidated);

  const bundle = useMemo(function assembleRunDirectoryClient() {
    if (!getAccessToken || generation === null) return { client: null, message: MISSING_SESSION.message, guard: null };
    if (!generation.trim() || generation.length > 256 || /[\u0000-\u001f\u007f]/.test(generation)) {
      return { client: null, message: "宿主会话 generation 无效，目录已禁用。", guard: null };
    }
    if (generationBlocked) {
      return { client: null, message: undefined, guard: null };
    }
    const guard = { generation, retired: false };
    try {
      const client = new RunDirectoryApiClient({
        getAccessToken, baseUrl, trustedOrigins, fetcher,
        onAuthorizationError: function invalidateRunSession() {
          if (guard.retired || activeGenerationRef.current !== guard.generation) return;
          guard.retired = true;
          setInvalidatedGeneration(guard.generation);
          setSelected((current) => current?.generation === guard.generation ? null : current);
          // 401: the cached directory is no longer authorized. Clear it so
          // no other view can render stale Projects/Lanes/Worktrees as current.
          useStore.setState({ projects: [], lanes: [], worktrees: [] });
          onAuthorizationErrorRef.current?.(guard.generation, BLOCKED_SESSION_MESSAGE);
          sessionInvalidateRef.current?.(guard.generation, BLOCKED_SESSION_MESSAGE);
        },
      });
      return { client, message: undefined, guard };
    } catch {
      return { client: null, message: "宿主目录 API 配置无效，目录已禁用。", guard: null };
    }
  }, [baseUrl, fetcher, generation, generationBlocked, getAccessToken, trustedOrigins]);
  const client = bundle.client;
  const guard = bundle.guard;
  const blocked = generationBlocked && Boolean(session && getAccessToken && generation && generation.trim() && generation.length <= 256 && !/[\u0000-\u001f\u007f]/.test(generation));

  useLayoutEffect(function syncGenerationLifecycle() {
    const previous = previousGenerationRef.current;
    activeGenerationRef.current = generation;
    if (previous !== null && previous !== generation) {
      setSelected(null);
      useStore.setState({ projects: [], lanes: [], worktrees: [] });
    }
    previousGenerationRef.current = generation;
  }, [generation]);

  useLayoutEffect(function clearDirectoryOnExternalInvalidation() {
    if (!blocked || generation === null) return;
    if (activeGenerationRef.current !== generation) return;
    setSelected((current) => current?.generation === generation ? null : current);
    useStore.setState({ projects: [], lanes: [], worktrees: [] });
  }, [blocked, generation]);

  useEffect(function holdRunSession() {
    setSelected((current) => (generation !== null && current?.generation === generation) ? current : null);
    if (!client) return;
    const lease = {};
    const activeLeases = leases.current;
    activeLeases.set(client, lease);
    // A replayed effect renews the same client; a new generation/blocked session disposes its old client.
    return () => queueMicrotask(function releaseRunSession() {
      if (guard) guard.retired = true;
      if (activeLeases.get(client) === lease) { activeLeases.delete(client); client.dispose(); }
    });
  }, [client, generation, guard]);
  const setFocus = useCallback(function setRunFocus(context: RunContextEnvelope) {
    if (client && !blocked && generation !== null && context.focus) setSelected({ generation, context });
  }, [blocked, client, generation]);
  const clearFocus = useCallback(function clearRunFocus() { setSelected(null); }, []);
  const externalMessage = externalInvalidation?.generation === generation ? externalInvalidation.message : undefined;
  const value = useMemo<RunDirectorySessionState>(() => ({
    status: blocked ? "blocked" : client ? "ready" : session ? "blocked" : "missing",
    message: blocked ? (externalMessage || BLOCKED_SESSION_MESSAGE) : bundle.message,
    client: blocked ? null : client,
    focus: !blocked && generation !== null && selected?.generation === generation ? selected.context : null,
    setFocus, clearFocus,
  }), [blocked, bundle.message, clearFocus, client, externalMessage, generation, selected, session, setFocus]);
  return <RunDirectoryContext.Provider value={value}>{children}</RunDirectoryContext.Provider>;
}

export function useRunDirectory(): RunDirectorySessionState { return useContext(RunDirectoryContext); }
