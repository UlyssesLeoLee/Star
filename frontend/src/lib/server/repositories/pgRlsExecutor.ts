// SPDX-License-Identifier: MIT OR Apache-2.0
import { getNeonSql, isPostgresConfigured } from "@/lib/security/neonPostgresClient";

/**
 * Shared atomic PostgreSQL / Neon Serverless RLS execution primitive.
 *
 * Single source of truth for:
 *  - Idempotent per-table schema bootstrap with in-flight deduplication
 *  - Strictly validated `ENABLE + FORCE ROW LEVEL SECURITY` policy installation
 *  - Transaction-scoped `app.current_tenant_id` / `app.tenant_id` / `app.current_actor_id` GUCs
 */

const SAFE_PG_IDENT_RE = /^[a-z_][a-z0-9_]{1,62}$/;
const bootstrappedTables = new Set<string>();
const bootstrapInFlight = new Map<string, Promise<boolean>>();

export { getNeonSql, isPostgresConfigured };

export async function runSchemaBootstrapOnce(
  key: string,
  fn: () => Promise<boolean>,
): Promise<boolean> {
  if (bootstrappedTables.has(key)) return true;
  const existing = bootstrapInFlight.get(key);
  if (existing) return existing;
  const promise = fn()
    .then((ok) => {
      if (ok) bootstrappedTables.add(key);
      return ok;
    })
    .finally(() => {
      bootstrapInFlight.delete(key);
    });
  bootstrapInFlight.set(key, promise);
  return promise;
}

export async function ensureRlsPolicy(
  sql: NonNullable<ReturnType<typeof getNeonSql>>,
  tableName: string,
  policyName: string,
  actorColumn?: string,
): Promise<void> {
  if (!SAFE_PG_IDENT_RE.test(tableName) || !SAFE_PG_IDENT_RE.test(policyName)) {
    throw new Error("INVALID_RLS_IDENTIFIER");
  }
  if (actorColumn && !SAFE_PG_IDENT_RE.test(actorColumn)) {
    throw new Error("INVALID_RLS_ACTOR_COLUMN");
  }
  const predicate = actorColumn
    ? `tenant_id = current_setting('app.current_tenant_id', true) AND ${actorColumn} = current_setting('app.current_actor_id', true)`
    : `tenant_id = current_setting('app.current_tenant_id', true)`;

  await sql.query(`ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY`);
  await sql.query(`ALTER TABLE ${tableName} FORCE ROW LEVEL SECURITY`);
  await sql.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE tablename = '${tableName}'
          AND policyname = '${policyName}'
      ) THEN
        CREATE POLICY ${policyName}
          ON ${tableName}
          USING (${predicate})
          WITH CHECK (${predicate});
      END IF;
    END $$
  `);
}
