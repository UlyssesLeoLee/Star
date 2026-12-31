// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/lib/server/edgeStateStore.ts
//
// Durable JSON collection/KV adapter for Edge/Node API routes (N15.2).
// Automatically selects between:
//   1) Upstash / Vercel KV REST (`KV_REST_API_URL` + `KV_REST_API_TOKEN`)
//   2) Local Node JSON file persistence (`.star-local/edge-state/<namespace>.json`)
//   3) In-memory fallback (Vitest or read-only filesystem without KV env vars)

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  isPostgresConfigured,
  loadEdgeStatePg,
  saveEdgeStatePg,
} from "@/lib/security/neonDomainStores";

const saveQueues = new Map<string, Promise<void>>();

export type EdgeStoreMode = "postgres_rls" | "kv_rest" | "local_file" | "memory";

export interface EdgeStateStoreOptions {
  /** Override base directory for local_file mode. */
  baseDir?: string;
  /** Override fetch implementation (primarily for testing). */
  fetchImpl?: typeof fetch;
  /** Tenant scope for Postgres FORCE ROW LEVEL SECURITY isolation. */
  tenantId?: string;
}

const MAX_EDGE_STATE_BYTES = 2 * 1024 * 1024;
const memoryCollections = new Map<string, string>();

function sanitizeNamespace(namespace: string): string {
  const cleaned = namespace.trim().replace(/[^a-zA-Z0-9._-]/g, "_");
  return cleaned.length > 0 ? cleaned : "default";
}

function getKvConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL?.trim();
  const token = process.env.KV_REST_API_TOKEN?.trim();
  if (url && token) {
    return { url: url.replace(/\/+$/, ""), token };
  }
  return null;
}

function isNodeFsAvailable(): boolean {
  return (
    typeof process !== "undefined" &&
    typeof process.versions?.node === "string" &&
    typeof fs?.readFile === "function" &&
    typeof fs?.writeFile === "function"
  );
}

function isTestEnvironment(): boolean {
  return process.env.VITEST === "true" || process.env.NODE_ENV === "test";
}

/**
 * Detect which persistence backend is active for EdgeStateStore.
 */
export function detectEdgeStoreMode(): EdgeStoreMode {
  if (!isTestEnvironment() && isPostgresConfigured()) {
    return "postgres_rls";
  }

  if (getKvConfig()) {
    return "kv_rest";
  }

  const explicitDir = process.env.STAR_EDGE_STATE_DIR?.trim();
  if (explicitDir && isNodeFsAvailable()) {
    return "local_file";
  }

  if (!isTestEnvironment() && isNodeFsAvailable()) {
    return "local_file";
  }

  return "memory";
}

function resolveStateDir(overrideDir?: string): string {
  const configured = overrideDir?.trim() || process.env.STAR_EDGE_STATE_DIR?.trim();
  if (configured) {
    return configured;
  }
  return path.join(process.cwd(), ".star-local", "edge-state");
}

function cloneItems<T>(items: readonly T[]): T[] {
  return JSON.parse(JSON.stringify(items)) as T[];
}

function readFromMemory<T>(key: string): T[] {
  const raw = memoryCollections.get(key);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeToMemory<T>(key: string, items: readonly T[]): void {
  memoryCollections.set(key, JSON.stringify(items));
}

/**
 * Test-only helper to clear the in-memory fallback store between tests.
 */
export function _resetEdgeStateMemoryStoreForTests(): void {
  memoryCollections.clear();
}

export class EdgeStateStore<T> {
  private readonly namespace: string;
  private readonly safeKey: string;
  private readonly baseDir?: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly tenantId: string;

  constructor(namespace: string, options: EdgeStateStoreOptions = {}) {
    this.namespace = namespace;
    this.safeKey = sanitizeNamespace(namespace);
    this.baseDir = options.baseDir;
    this.fetchImpl = options.fetchImpl;
    this.tenantId = options.tenantId?.trim() || "__global__";
  }

  getMode(): EdgeStoreMode {
    return detectEdgeStoreMode();
  }

  private getKvKey(): string {
    return `star:edge-state:${this.safeKey}`;
  }

  private getFilePath(): string {
    return path.join(resolveStateDir(this.baseDir), `${this.safeKey}.json`);
  }

  async load(): Promise<T[]> {
    const mode = this.getMode();

    if (mode === "postgres_rls") {
      const pgItems = await loadEdgeStatePg<T>(this.safeKey, this.tenantId);
      if (pgItems !== null) {
        writeToMemory(`${this.tenantId}::${this.safeKey}`, pgItems);
        return pgItems;
      }
      return readFromMemory<T>(`${this.tenantId}::${this.safeKey}`);
    }

    if (mode === "kv_rest") {
      const kv = getKvConfig();
      const fetchFn = this.fetchImpl ?? globalThis.fetch;
      if (kv && typeof fetchFn === "function") {
        try {
          const endpoint = `${kv.url}/get/${encodeURIComponent(this.getKvKey())}`;
          const signal =
            typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
              ? AbortSignal.timeout(4_000)
              : undefined;
          const res = await fetchFn(endpoint, {
            method: "GET",
            headers: {
              Authorization: `Bearer ${kv.token}`,
            },
            signal,
          });
          if (res.ok) {
            const payload = (await res.json()) as { result?: unknown };
            if (payload.result == null) {
              return [];
            }
            if (typeof payload.result === "string") {
              const parsed = JSON.parse(payload.result) as unknown;
              return Array.isArray(parsed) ? (parsed as T[]) : [];
            }
            if (Array.isArray(payload.result)) {
              return cloneItems(payload.result as T[]);
            }
            return [];
          }
        } catch {
          // Fall back to in-memory copy if KV REST is unreachable.
        }
      }
      return readFromMemory<T>(this.safeKey);
    }

    if (mode === "local_file") {
      try {
        const raw = await fs.readFile(this.getFilePath(), "utf8");
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          writeToMemory(this.safeKey, parsed);
          return parsed as T[];
        }
        return [];
      } catch (err: unknown) {
        const code = (err as { code?: string } | null)?.code;
        if (code === "ENOENT") {
          return readFromMemory<T>(this.safeKey);
        }
        // Gracefully fall back to in-memory store on EROFS, EACCES, EPERM, or parse error.
        return readFromMemory<T>(this.safeKey);
      }
    }

    return readFromMemory<T>(this.safeKey);
  }

  async save(items: readonly T[]): Promise<void> {
    const serialized = JSON.stringify(items);
    if (Buffer.byteLength(serialized, "utf8") > MAX_EDGE_STATE_BYTES) {
      throw new Error(`EDGE_STATE_TOO_LARGE: exceeds ${MAX_EDGE_STATE_BYTES} bytes`);
    }
    const prev = saveQueues.get(this.safeKey) ?? Promise.resolve();
    const next = prev
      .catch(() => undefined)
      .then(async () => {
        writeToMemory(this.safeKey, items);
        const mode = this.getMode();

        if (mode === "postgres_rls") {
          const ok = await saveEdgeStatePg(this.safeKey, items, this.tenantId);
          if (!ok) {
            throw new Error(`POSTGRES_EDGE_STATE_WRITE_FAILED:${this.safeKey}`);
          }
          return;
        }

        if (mode === "kv_rest") {
          const kv = getKvConfig();
          const fetchFn = this.fetchImpl ?? globalThis.fetch;
          if (kv && typeof fetchFn === "function") {
            try {
              const endpoint = `${kv.url}/set/${encodeURIComponent(this.getKvKey())}`;
              const signal =
                typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
                  ? AbortSignal.timeout(4_000)
                  : undefined;
              await fetchFn(endpoint, {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${kv.token}`,
                  "Content-Type": "application/json",
                },
                body: serialized,
                signal,
              });
            } catch {
              // Graceful fallback: in-memory copy is already updated.
            }
          }
          return;
        }

        if (mode === "local_file") {
          let tmpPath: string | null = null;
          try {
            const dir = resolveStateDir(this.baseDir);
            await fs.mkdir(dir, { recursive: true });
            const targetPath = this.getFilePath();
            tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${crypto.randomUUID()}.tmp`;
            await fs.writeFile(tmpPath, serialized, "utf8");
            await fs.rename(tmpPath, targetPath);
            tmpPath = null;
          } catch {
            if (tmpPath) {
              await fs.unlink(tmpPath).catch(() => undefined);
            }
          }
        }
      });
    saveQueues.set(this.safeKey, next);
    await next;
  }
}

export async function loadCollection<T>(
  namespace: string,
  options?: EdgeStateStoreOptions,
): Promise<T[]> {
  const store = new EdgeStateStore<T>(namespace, options);
  return store.load();
}

export async function saveCollection<T>(
  namespace: string,
  items: readonly T[],
  options?: EdgeStateStoreOptions,
): Promise<void> {
  const store = new EdgeStateStore<T>(namespace, options);
  await store.save(items);
}
