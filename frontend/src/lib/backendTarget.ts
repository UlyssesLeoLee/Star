/*
@cypher schema=1 source_sha256=6b0c3238ff93ca5249761147bda6f629720d3ec43cae8cc7c61ef4adeba77a12
MERGE (self:File {path:"frontend/src/lib/backendTarget.ts"})
MERGE (getTarget:Symbol {id:"frontend/src/lib/backendTarget.ts::getBackendTarget",kind:"function"})
MERGE (setTarget:Symbol {id:"frontend/src/lib/backendTarget.ts::setBackendTarget",kind:"function"})
MERGE (resolveUrl:Symbol {id:"frontend/src/lib/backendTarget.ts::resolveBackendUrl",kind:"function"})
MERGE (probe:Symbol {id:"frontend/src/lib/backendTarget.ts::probeBackendHealth",kind:"function"})
MERGE (self)-[:DEFINES]->(getTarget)
MERGE (self)-[:DEFINES]->(setTarget)
MERGE (self)-[:DEFINES]->(resolveUrl)
MERGE (self)-[:DEFINES]->(probe)
@endcypher
*/

export type BackendTargetMode = "cloud" | "local";

export interface BackendTargetConfig {
  mode: BackendTargetMode;
  localOrigin: string;
}

export const DEFAULT_LOCAL_BACKEND_ORIGIN = "http://127.0.0.1:8081";
const STORAGE_KEY = "star.backend.target.v1";

export function normalizeBackendOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");
    const isHttps = parsed.protocol === "https:";
    if (!isLocalHttp && !isHttps) return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getBackendTarget(): BackendTargetConfig {
  const fallback: BackendTargetConfig = {
    mode: "cloud",
    localOrigin: DEFAULT_LOCAL_BACKEND_ORIGIN,
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BackendTargetConfig>;
    const normalized = parsed.localOrigin
      ? normalizeBackendOrigin(parsed.localOrigin)
      : DEFAULT_LOCAL_BACKEND_ORIGIN;
    return {
      mode: parsed.mode === "local" ? "local" : "cloud",
      localOrigin: normalized ?? DEFAULT_LOCAL_BACKEND_ORIGIN,
    };
  } catch {
    return fallback;
  }
}

export function setBackendTarget(next: BackendTargetConfig): BackendTargetConfig {
  const safeOrigin =
    normalizeBackendOrigin(next.localOrigin) ?? DEFAULT_LOCAL_BACKEND_ORIGIN;
  const saved: BackendTargetConfig = {
    mode: next.mode === "local" ? "local" : "cloud",
    localOrigin: safeOrigin,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Ignore storage errors
    }
  }
  return saved;
}

export function resolveBackendUrl(path: string): string {
  if (!path.startsWith("/")) return path;
  const target = getBackendTarget();
  if (target.mode !== "local") return path;
  return `${target.localOrigin}${path}`;
}

export interface BackendProbeResult {
  reachable: boolean;
  status: number;
  latencyMs: number;
  origin: string;
  error?: string;
}

export async function probeBackendHealth(
  modeOrOrigin?: BackendTargetMode | string,
): Promise<BackendProbeResult> {
  const target = getBackendTarget();
  const origin =
    modeOrOrigin === "cloud"
      ? ""
      : modeOrOrigin === "local"
        ? target.localOrigin
        : typeof modeOrOrigin === "string"
          ? (normalizeBackendOrigin(modeOrOrigin) ?? target.localOrigin)
          : target.mode === "local"
            ? target.localOrigin
            : "";

  const url = `${origin}/api/v1/auth/me`;
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal:
        typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
          ? AbortSignal.timeout(3_000)
          : undefined,
    });
    return {
      reachable: res.status > 0 && res.status < 502,
      status: res.status,
      latencyMs: Date.now() - started,
      origin: origin || "cloud (same-origin)",
    };
  } catch (err) {
    return {
      reachable: false,
      status: 0,
      latencyMs: Date.now() - started,
      origin: origin || "cloud (same-origin)",
      error: err instanceof Error ? err.message : "NETWORK_UNREACHABLE",
    };
  }
}
