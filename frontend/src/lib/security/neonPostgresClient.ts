// SPDX-License-Identifier: MIT OR Apache-2.0
import { neon } from "@neondatabase/serverless";
import type { LeaseAcquireResult, OptimisticWriteResult } from "./concurrencyLock";

/**
 * Production Neon PostgreSQL Serverless adapter with PostgreSQL Row-Level Security (RLS).
 *
 * Sets both `app.current_tenant_id` (canonical repo migration GUC) and `app.tenant_id`
 * inside every transaction so policies enforce strict tenant isolation at the DB engine layer.
 */

let schemaBootstrapped = false;
let schemaBootstrapPromise: Promise<boolean> | null = null;
let cachedUrl: string | null = null;
let cachedSql: ReturnType<typeof neon<false, false>> | null = null;

export function getPostgresConnectionUrl(): string | null {
  const url = (process.env.DATABASE_URL || process.env.POSTGRES_URL || "").trim();
  if (!url || !/^postgres(ql)?:\/\//i.test(url)) return null;
  return url;
}

export function isPostgresConfigured(): boolean {
  return getPostgresConnectionUrl() !== null;
}

export function getNeonSql(): ReturnType<typeof neon<false, false>> | null {
  const url = getPostgresConnectionUrl();
  if (!url) return null;
  if (cachedUrl !== url || !cachedSql) {
    cachedUrl = url;
    cachedSql = neon(url);
  }
  return cachedSql;
}

async function ensureConcurrencySchema(): Promise<boolean> {
  if (schemaBootstrapped) return true;
  if (schemaBootstrapPromise) return schemaBootstrapPromise;
  const sql = getNeonSql();
  if (!sql) return false;
  schemaBootstrapPromise = (async () => {
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS star_concurrency_leases (
          tenant_id TEXT NOT NULL,
          resource_type TEXT NOT NULL,
          resource_id TEXT NOT NULL,
          holder_actor_id TEXT,
          fencing_token BIGINT NOT NULL DEFAULT 1,
          version BIGINT NOT NULL DEFAULT 1,
          acquired_at_ms BIGINT NOT NULL DEFAULT 0,
          expires_at_ms BIGINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (tenant_id, resource_type, resource_id)
        )
      `;
      await sql`ALTER TABLE star_concurrency_leases ENABLE ROW LEVEL SECURITY`;
      await sql`ALTER TABLE star_concurrency_leases FORCE ROW LEVEL SECURITY`;
      await sql`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_policies
            WHERE tablename = 'star_concurrency_leases'
              AND policyname = 'star_concurrency_leases_tenant_isolation'
          ) THEN
            CREATE POLICY star_concurrency_leases_tenant_isolation
              ON star_concurrency_leases
              USING (tenant_id = current_setting('app.current_tenant_id', true))
              WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true));
          END IF;
        END $$
      `;
      schemaBootstrapped = true;
      return true;
    } catch {
      return false;
    } finally {
      schemaBootstrapPromise = null;
    }
  })();
  return schemaBootstrapPromise;
}

export async function getVersionPg(
  tenantId: string,
  resourceType: string,
  resourceId: string,
): Promise<number | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureConcurrencySchema())) return null;
  try {
    const results = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true)`,
      sql`
        SELECT version
        FROM star_concurrency_leases
        WHERE tenant_id = ${tenantId}
          AND resource_type = ${resourceType}
          AND resource_id = ${resourceId}
        LIMIT 1
      `,
    ]);
    const rows = results[1] as Array<{ version?: string | number }> | undefined;
    return rows?.[0]?.version !== undefined ? Number(rows[0].version) : 1;
  } catch {
    return null;
  }
}

export async function acquireLeasePg(params: {
  tenantId: string;
  resourceType: string;
  resourceId: string;
  actorId: string;
  ttlMs?: number;
}): Promise<LeaseAcquireResult | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureConcurrencySchema())) return null;

  const nowMs = Date.now();
  const ttlMs = Math.max(1_000, Math.min(300_000, params.ttlMs ?? 60_000));
  const expiresAtMs = nowMs + ttlMs;

  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${params.tenantId}, true), set_config('app.tenant_id', ${params.tenantId}, true)`,
      sql`
        INSERT INTO star_concurrency_leases (
          tenant_id, resource_type, resource_id, holder_actor_id,
          fencing_token, version, acquired_at_ms, expires_at_ms, updated_at
        )
        VALUES (
          ${params.tenantId}, ${params.resourceType}, ${params.resourceId}, ${params.actorId},
          1, 1, ${nowMs}, ${expiresAtMs}, now()
        )
        ON CONFLICT (tenant_id, resource_type, resource_id) DO UPDATE
        SET
          holder_actor_id = EXCLUDED.holder_actor_id,
          fencing_token = CASE
            WHEN star_concurrency_leases.holder_actor_id = EXCLUDED.holder_actor_id
              AND star_concurrency_leases.expires_at_ms > ${nowMs}
            THEN star_concurrency_leases.fencing_token
            ELSE star_concurrency_leases.fencing_token + 1
          END,
          acquired_at_ms = CASE
            WHEN star_concurrency_leases.holder_actor_id = EXCLUDED.holder_actor_id
              AND star_concurrency_leases.expires_at_ms > ${nowMs}
            THEN star_concurrency_leases.acquired_at_ms
            ELSE ${nowMs}
          END,
          expires_at_ms = ${expiresAtMs},
          updated_at = now()
        WHERE
          star_concurrency_leases.holder_actor_id IS NULL
          OR star_concurrency_leases.expires_at_ms <= ${nowMs}
          OR star_concurrency_leases.holder_actor_id = ${params.actorId}
        RETURNING holder_actor_id, fencing_token, version, acquired_at_ms, expires_at_ms
      `,
      sql`
        SELECT holder_actor_id, expires_at_ms
        FROM star_concurrency_leases
        WHERE tenant_id = ${params.tenantId}
          AND resource_type = ${params.resourceType}
          AND resource_id = ${params.resourceId}
        LIMIT 1
      `,
    ]);

    const acquiredRows = tx[1] as Array<{
      holder_actor_id: string;
      fencing_token: string | number;
      version: string | number;
      acquired_at_ms: string | number;
      expires_at_ms: string | number;
    }>;

    if (acquiredRows && acquiredRows.length > 0) {
      const row = acquiredRows[0];
      return {
        ok: true,
        lease: {
          key: `${params.tenantId}::${params.resourceType}::${params.resourceId}`,
          tenantId: params.tenantId,
          resourceType: params.resourceType,
          resourceId: params.resourceId,
          holderActorId: row.holder_actor_id,
          fencingToken: Number(row.fencing_token),
          version: Number(row.version),
          acquiredAtMs: Number(row.acquired_at_ms),
          expiresAtMs: Number(row.expires_at_ms),
        },
      };
    }

    const existingRows = tx[2] as Array<{
      holder_actor_id: string | null;
      expires_at_ms: string | number;
    }>;
    const holder = existingRows?.[0]?.holder_actor_id ?? "unknown";
    const exp = Number(existingRows?.[0]?.expires_at_ms ?? expiresAtMs);
    return {
      ok: false,
      code: "LEASE_CONFLICT",
      holderActorId: holder,
      expiresAtMs: exp,
      message: `资源已被 ${holder} 独占锁定，请稍后再试`,
    };
  } catch {
    return null;
  }
}

export async function commitVersionedWritePg(params: {
  tenantId: string;
  resourceType: string;
  resourceId: string;
  actorId: string;
  expectedVersion?: number;
}): Promise<OptimisticWriteResult | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureConcurrencySchema())) return null;
  const nowMs = Date.now();

  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${params.tenantId}, true), set_config('app.tenant_id', ${params.tenantId}, true)`,
      sql`
        INSERT INTO star_concurrency_leases (
          tenant_id, resource_type, resource_id, holder_actor_id,
          fencing_token, version, acquired_at_ms, expires_at_ms, updated_at
        )
        VALUES (
          ${params.tenantId}, ${params.resourceType}, ${params.resourceId}, NULL,
          1, 1, 0, 0, now()
        )
        ON CONFLICT (tenant_id, resource_type, resource_id) DO NOTHING
      `,
      sql`
        UPDATE star_concurrency_leases
        SET
          version = version + 1,
          fencing_token = fencing_token + 1,
          updated_at = now()
        WHERE tenant_id = ${params.tenantId}
          AND resource_type = ${params.resourceType}
          AND resource_id = ${params.resourceId}
          AND (
            holder_actor_id IS NULL
            OR expires_at_ms <= ${nowMs}
            OR holder_actor_id = ${params.actorId}
          )
          AND (
            ${params.expectedVersion ?? null}::BIGINT IS NULL
            OR version = ${params.expectedVersion ?? null}::BIGINT
          )
        RETURNING version, fencing_token
      `,
      sql`
        SELECT holder_actor_id, expires_at_ms, version
        FROM star_concurrency_leases
        WHERE tenant_id = ${params.tenantId}
          AND resource_type = ${params.resourceType}
          AND resource_id = ${params.resourceId}
        LIMIT 1
      `,
    ]);

    const updated = tx[2] as Array<{ version: string | number; fencing_token: string | number }>;
    if (updated && updated.length > 0) {
      return {
        ok: true,
        nextVersion: Number(updated[0].version),
        fencingToken: Number(updated[0].fencing_token),
      };
    }

    const currentRows = tx[3] as Array<{
      holder_actor_id: string | null;
      expires_at_ms: string | number;
      version: string | number;
    }>;
    const current = currentRows?.[0];
    const currentVersion = Number(current?.version ?? 1);
    if (
      current?.holder_actor_id &&
      Number(current.expires_at_ms) > nowMs &&
      current.holder_actor_id !== params.actorId
    ) {
      return {
        ok: false,
        code: "LEASE_CONFLICT",
        currentVersion,
        holderActorId: current.holder_actor_id,
        message: `写入被拒：资源正由 ${current.holder_actor_id} 独占编辑`,
      };
    }
    return {
      ok: false,
      code: "VERSION_CONFLICT",
      currentVersion,
      message: `版本冲突：期望 v${params.expectedVersion ?? "?"}，当前已更新至 v${currentVersion}`,
    };
  } catch {
    return null;
  }
}

export async function releaseLeasePg(params: {
  tenantId: string;
  resourceType: string;
  resourceId: string;
  actorId: string;
}): Promise<boolean | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureConcurrencySchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${params.tenantId}, true), set_config('app.tenant_id', ${params.tenantId}, true)`,
      sql`
        UPDATE star_concurrency_leases
        SET holder_actor_id = NULL, expires_at_ms = 0, updated_at = now()
        WHERE tenant_id = ${params.tenantId}
          AND resource_type = ${params.resourceType}
          AND resource_id = ${params.resourceId}
          AND holder_actor_id = ${params.actorId}
        RETURNING resource_id
      `,
    ]);
    const rows = tx[1] as Array<{ resource_id: string }>;
    return Boolean(rows && rows.length > 0);
  } catch {
    return null;
  }
}
