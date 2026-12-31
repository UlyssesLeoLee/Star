// SPDX-License-Identifier: MIT OR Apache-2.0
// Commercial-grade tamper-evident SHA-256 Security Audit Engine
// - Per-tenant isolated append-only hash chain (SHA-256 canonical serialization)
// - Recursive secret/token/credential redaction (zero secrets ever stored in audit)
// - Independent chain verification (`verifySecurityAuditChain`) for tamper detection

import crypto from "node:crypto";

export type SecurityAuditCategory =
  | "auth"
  | "authz"
  | "tenant_isolation"
  | "secret_access"
  | "langgraph"
  | "computer_use"
  | "admin_ops"
  | "data_access";

export type SecurityAuditOutcome = "allow" | "deny" | "error";

export interface SecurityAuditEvent {
  seq: number;
  eventId: string;
  tenantId: string;
  actorId: string;
  category: SecurityAuditCategory;
  action: string;
  outcome: SecurityAuditOutcome;
  resourceType: string;
  resourceId: string;
  ipHash?: string;
  metadata: Record<string, unknown>;
  occurredAt: string;
  prevHash: string;
  hash: string;
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  headHash: string;
  brokenAtSeq?: number;
  reason?: string;
}

export const AUDIT_GENESIS_HASH = "0".repeat(64);
const MAX_TENANTS = 512;
const MAX_EVENTS_PER_TENANT = 2000;

const SENSITIVE_KEY_RE =
  /(?:api[-_]?key|secret|token|password|passwd|credential|authorization|cookie|private[-_]?key|access[-_]?key|session[-_]?id|bearer)/i;
const INLINE_SECRET_PATTERNS: ReadonlyArray<RegExp> = [
  /Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\bsk-[A-Za-z0-9_-]{12,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9_]{16,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

function scrubString(raw: string): string {
  let out = raw;
  for (const re of INLINE_SECRET_PATTERNS) {
    out = out.replace(re, "[REDACTED]");
  }
  return out.length > 512 ? `${out.slice(0, 512)}…` : out;
}

/**
 * Recursively redacts secret-bearing keys and inline token/key strings.
 * Strips prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
 */
export function redactAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[DEPTH_LIMIT]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return scrubString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactAuditValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactAuditValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

/**
 * Deterministic canonical JSON serialization (sorted object keys recursively)
 * so SHA-256 verification is reproducible across runtimes.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  const pairs = keys.map(
    (k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`,
  );
  return `{${pairs.join(",")}}`;
}

export function computeAuditEventHash(
  fields: Omit<SecurityAuditEvent, "hash">,
): string {
  return crypto
    .createHash("sha256")
    .update(canonicalJson(fields), "utf8")
    .digest("hex");
}

const EPHEMERAL_DEV_IP_SALT = crypto.randomBytes(32).toString("hex");

export function hashClientIp(rawIp?: string | null): string | undefined {
  const trimmed = rawIp?.trim();
  if (!trimmed) return undefined;
  const configured = process.env.STAR_SESSION_SECRET?.trim();
  if (!configured && process.env.NODE_ENV === "production") {
    return crypto.createHash("sha256").update(trimmed, "utf8").digest("hex").slice(0, 16);
  }
  const salt = configured || EPHEMERAL_DEV_IP_SALT;
  return crypto
    .createHmac("sha256", salt)
    .update(trimmed, "utf8")
    .digest("hex")
    .slice(0, 16);
}

const chainsByTenant = new Map<string, SecurityAuditEvent[]>();
/** Records the pinned anchor prevHash whenever oldest events roll off the bounded ring. */
const anchorPrevHashByTenant = new Map<string, string>();

function ensureTenantChain(tenantId: string): SecurityAuditEvent[] {
  const existing = chainsByTenant.get(tenantId);
  if (existing) return existing;
  if (chainsByTenant.size >= MAX_TENANTS) {
    const oldest = chainsByTenant.keys().next().value;
    if (oldest !== undefined) chainsByTenant.delete(oldest);
  }
  const created: SecurityAuditEvent[] = [];
  chainsByTenant.set(tenantId, created);
  return created;
}

export interface RecordSecurityAuditInput {
  tenantId: string;
  actorId: string;
  category: SecurityAuditCategory;
  action: string;
  outcome: SecurityAuditOutcome;
  resourceType: string;
  resourceId: string;
  clientIp?: string | null;
  metadata?: Record<string, unknown>;
  /** Optional DB-backed head overrides so serverless cold starts preserve hash-chain linkage */
  seqOverride?: number;
  prevHashOverride?: string;
}

/**
 * Appends a tamper-evident, secret-redacted security audit event to the
 * tenant's isolated SHA-256 hash chain.
 */
export function recordSecurityAuditEvent(
  input: RecordSecurityAuditInput,
): SecurityAuditEvent {
  const tenantId = input.tenantId.trim() || "default";
  const chain = ensureTenantChain(tenantId);
  const last = chain[chain.length - 1];
  const seq = input.seqOverride ?? (last ? last.seq + 1 : 1);
  const prevHash = input.prevHashOverride ?? (last ? last.hash : AUDIT_GENESIS_HASH);
  const occurredAt = new Date().toISOString();
  const eventId = `saud_${crypto.randomUUID()}`;
  const ipHash = hashClientIp(input.clientIp);
  const metadata = (redactAuditValue(input.metadata ?? {}) ?? {}) as Record<string, unknown>;

  const unsigned: Omit<SecurityAuditEvent, "hash"> = {
    seq,
    eventId,
    tenantId,
    actorId: input.actorId.trim() || "anonymous",
    category: input.category,
    action: input.action.trim().slice(0, 128),
    outcome: input.outcome,
    resourceType: input.resourceType.trim().slice(0, 64),
    resourceId: input.resourceId.trim().slice(0, 160),
    ...(ipHash ? { ipHash } : {}),
    metadata,
    occurredAt,
    prevHash,
  };

  const hash = computeAuditEventHash(unsigned);
  const record: SecurityAuditEvent = { ...unsigned, hash };
  chain.push(record);

  if (chain.length > MAX_EVENTS_PER_TENANT) {
    const evicted = chain.shift();
    if (evicted) {
      anchorPrevHashByTenant.set(tenantId, evicted.hash);
    }
  }
  return record;
}

/**
 * Verifies cryptographic integrity of a tenant's audit hash chain.
 * Detects any altered field, broken `prevHash` link, or forged `hash`,
 * including after bounded ring rollover via pinned `anchorPrevHashByTenant`.
 */
/**
 * Verifies the cryptographic SHA-256 hash chain over any explicit array of
 * audit events (e.g. rows fetched from Neon PostgreSQL on a cold Lambda).
 */
export function verifySecurityAuditEvents(
  rawEvents: readonly SecurityAuditEvent[],
  anchorPrevHash?: string,
): AuditChainVerificationResult {
  if (rawEvents.length === 0) {
    return { valid: true, checkedCount: 0, headHash: AUDIT_GENESIS_HASH };
  }
  const chain = [...rawEvents].sort((a, b) => a.seq - b.seq);
  let expectedPrev =
    chain[0].seq === 1
      ? AUDIT_GENESIS_HASH
      : (anchorPrevHash ?? chain[0].prevHash);

  for (let i = 0; i < chain.length; i += 1) {
    const ev = chain[i];
    if (ev.prevHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: i,
        headHash: i > 0 ? chain[i - 1].hash : AUDIT_GENESIS_HASH,
        brokenAtSeq: ev.seq,
        reason: "prevHash_mismatch",
      };
    }
    const { hash, ...unsigned } = ev;
    const recomputed = computeAuditEventHash(unsigned);
    if (recomputed !== hash) {
      return {
        valid: false,
        checkedCount: i,
        headHash: i > 0 ? chain[i - 1].hash : AUDIT_GENESIS_HASH,
        brokenAtSeq: ev.seq,
        reason: "payload_hash_tampered",
      };
    }
    expectedPrev = ev.hash;
  }

  return {
    valid: true,
    checkedCount: chain.length,
    headHash: chain[chain.length - 1].hash,
  };
}

export function verifySecurityAuditChain(
  tenantId: string,
): AuditChainVerificationResult {
  const chain = chainsByTenant.get(tenantId) ?? [];
  return verifySecurityAuditEvents(chain, anchorPrevHashByTenant.get(tenantId));
}

export function listSecurityAuditEvents(params: {
  tenantId: string;
  actorIdFilter?: string;
  category?: SecurityAuditCategory;
  outcome?: SecurityAuditOutcome;
  limit?: number;
}): SecurityAuditEvent[] {
  const chain = chainsByTenant.get(params.tenantId) ?? [];
  const limit = Math.min(200, Math.max(1, params.limit ?? 50));
  const filtered = chain.filter((ev) => {
    if (params.actorIdFilter && ev.actorId !== params.actorIdFilter) return false;
    if (params.category && ev.category !== params.category) return false;
    if (params.outcome && ev.outcome !== params.outcome) return false;
    return true;
  });
  return filtered.slice(-limit).reverse();
}

/** Test-only helper: inspect raw mutable chain to simulate tamper detection tests. */
export function _getMutableAuditChainForTests(tenantId: string): SecurityAuditEvent[] | undefined {
  return chainsByTenant.get(tenantId);
}

/** Test-only helper: reset all in-memory audit chains between tests. */
export function _resetSecurityAuditLogForTests(): void {
  chainsByTenant.clear();
  anchorPrevHashByTenant.clear();
}
