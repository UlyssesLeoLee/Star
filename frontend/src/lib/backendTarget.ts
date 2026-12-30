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
  installPath?: string;
}

export const DEFAULT_LOCAL_BACKEND_ORIGIN = "http://127.0.0.1:8081";
export const EXPECTED_LOCAL_BACKEND_VERSION =
  (typeof process !== "undefined" &&
    process.env.NEXT_PUBLIC_LOCAL_BACKEND_MIN_VERSION?.trim()) ||
  "0.1.0";
const STORAGE_KEY = "star.backend.target.v1";
const TARGET_CHANGED_EVENT = "star.backend.target.changed";

/**
 * Compares two semantic version strings (e.g. "0.1.0", "v0.2.1-beta.1").
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (raw: string): [number, number, number] => {
    const cleaned = raw.trim().replace(/^v/i, "").split(/[-+]/)[0] ?? "";
    const parts = cleaned.split(".").map((p) => {
      const n = Number.parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
  };
  const [a0, a1, a2] = parse(a);
  const [b0, b1, b2] = parse(b);
  if (a0 !== b0) return a0 < b0 ? -1 : 1;
  if (a1 !== b1) return a1 < b1 ? -1 : 1;
  if (a2 !== b2) return a2 < b2 ? -1 : 1;
  return 0;
}

/**
 * Returns true when the reported local backend version is strictly older
 * than the expected minimum version.
 */
export function isLocalBackendOutdated(
  currentVersion?: string | null,
  expectedVersion: string = EXPECTED_LOCAL_BACKEND_VERSION,
): boolean {
  if (!currentVersion || !currentVersion.trim()) return false;
  if (!expectedVersion || !expectedVersion.trim()) return false;
  return compareSemver(currentVersion, expectedVersion) < 0;
}

/**
 * Attempts to wake or update an already-deployed local backend via the
 * registered `star-local://` custom protocol handler without navigating away.
 */
export function triggerLocalBackendProtocol(action: "start" | "update"): boolean {
  if (typeof window === "undefined") return false;
  if (action !== "start" && action !== "update") return false;
  const uri = `star-local://${action}`;
  try {
    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.setAttribute("aria-hidden", "true");
    iframe.src = uri;
    document.body?.appendChild(iframe);
    window.setTimeout(() => {
      try {
        iframe.remove();
      } catch {
        // Ignore cleanup errors
      }
    }, 1500);
    return true;
  } catch {
    try {
      window.location.href = uri;
      return true;
    } catch {
      return false;
    }
  }
}

export function normalizeInstallPath(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw
    .trim()
    .replace(/["'`$;|&<>{}()\r\n\0]/g, "");
  if (!trimmed) return undefined;
  // Reject UNC network paths and parent-directory traversal
  if (trimmed.startsWith("\\\\") || /(^|[\\/])\.\.([\\/]|$)/.test(trimmed)) {
    return undefined;
  }
  if (/^[A-Za-z]:\\?$/.test(trimmed)) {
    return `${trimmed[0].toUpperCase()}:\\StarBackend`;
  }
  return trimmed.replace(/[\\/]+$/, "");
}

/**
 * Safely quotes a literal value for Windows PowerShell single-quoted strings.
 */
export function quotePowerShellSingle(value: string): string {
  return `'${value.replace(/[\r\n\0]/g, "").replace(/'/g, "''")}'`;
}

export function buildInstallPathFromDrive(driveLetter: string): string {
  const clean = driveLetter.trim().replace(/[^A-Za-z]/g, "").slice(0, 1).toUpperCase();
  return `${clean || "D"}:\\StarBackend`;
}

export function subscribeToBackendTargetChanges(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea === window.localStorage && (event.key === STORAGE_KEY || event.key === null)) {
      listener();
    }
  };
  window.addEventListener(TARGET_CHANGED_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(TARGET_CHANGED_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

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
    const installPath = normalizeInstallPath(parsed.installPath);
    const result: BackendTargetConfig = {
      mode: parsed.mode === "local" ? "local" : "cloud",
      localOrigin: normalized ?? DEFAULT_LOCAL_BACKEND_ORIGIN,
    };
    if (installPath) result.installPath = installPath;
    return result;
  } catch {
    return fallback;
  }
}

export function setBackendTarget(next: BackendTargetConfig): BackendTargetConfig {
  const previous = getBackendTarget();
  const safeOrigin =
    normalizeBackendOrigin(next.localOrigin) ?? DEFAULT_LOCAL_BACKEND_ORIGIN;
  const hasExplicitInstallPath = "installPath" in next;
  const installPath = hasExplicitInstallPath
    ? normalizeInstallPath(next.installPath)
    : previous.installPath;
  const saved: BackendTargetConfig = {
    mode: next.mode === "local" ? "local" : "cloud",
    localOrigin: safeOrigin,
  };
  if (installPath) saved.installPath = installPath;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
      window.dispatchEvent(new Event(TARGET_CHANGED_EVENT));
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
  installRoot?: string;
  version?: string;
  outdated?: boolean;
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

  const url = origin ? `${origin}/api/v1/health` : "/api/v1/auth/me";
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
    let installRoot: string | undefined;
    let version: string | undefined;
    if (origin && res.ok) {
      try {
        const body = (await res.json()) as {
          install_root?: string | null;
          version?: string | null;
        };
        installRoot = normalizeInstallPath(body?.install_root);
        version =
          typeof body?.version === "string" && body.version.trim()
            ? body.version.trim()
            : undefined;
        if (installRoot && installRoot !== target.installPath) {
          setBackendTarget({
            mode: target.mode,
            localOrigin: target.localOrigin,
            installPath: installRoot,
          });
        }
      } catch {
        // Non-JSON health response is fine
      }
    }
    const outdated = origin ? isLocalBackendOutdated(version) : false;
    return {
      reachable: res.status > 0 && res.status < 502,
      status: res.status,
      latencyMs: Date.now() - started,
      origin: origin || "cloud (same-origin)",
      installRoot,
      version,
      outdated,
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
