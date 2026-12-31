// SPDX-License-Identifier: MIT OR Apache-2.0
import type { InboxFilter, InboxItem, InboxItemType } from "@/app/api/inbox/_store";
import { ensureRlsPolicy, getNeonSql, runSchemaBootstrapOnce } from "./pgRlsExecutor";

async function ensureInboxSchema(): Promise<boolean> {
  return runSchemaBootstrapOnce("inbox_items", async () => {
    const sql = getNeonSql();
    if (!sql) return false;
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS star_app_inbox_items (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL,
          actor_id TEXT NOT NULL,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL DEFAULT '',
          source TEXT,
          read BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          created_at_ms BIGINT NOT NULL
        )
      `;
      await ensureRlsPolicy(
        sql,
        "star_app_inbox_items",
        "star_app_inbox_tenant_actor_isolation",
        "actor_id",
      );
      return true;
    } catch {
      return false;
    }
  });
}

function mapInboxRow(r: Record<string, unknown>): InboxItem {
  return {
    id: String(r.id),
    actorId: String(r.actor_id),
    type: String(r.type) as InboxItemType,
    title: String(r.title),
    body: String(r.body),
    ...(r.source ? { source: String(r.source) } : {}),
    read: Boolean(r.read),
    createdAt:
      r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    createdAtMs: Number(r.created_at_ms),
  };
}

export async function listInboxItemsPg(
  tenantId: string,
  actorId: string,
  filter: InboxFilter,
  limit: number,
): Promise<{
  items: InboxItem[];
  total: number;
  unreadCount: number;
  filter: InboxFilter;
  limit: number;
} | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const typeFilter = filter === "mentions" ? "mention" : filter === "audit" ? "audit" : null;
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${actorId}, true)`,
      sql`
        SELECT id, actor_id, type, title, body, source, read, created_at, created_at_ms
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId}
          AND actor_id = ${actorId}
          AND (${typeFilter}::text IS NULL OR type = ${typeFilter})
        ORDER BY created_at_ms DESC
        LIMIT ${limit}
      `,
      sql`
        SELECT
          COUNT(*) FILTER (WHERE ${typeFilter}::text IS NULL OR type = ${typeFilter})::int AS total,
          COUNT(*) FILTER (WHERE read = false)::int AS unread
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId}
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<Record<string, unknown>>;
    const counts = (tx[2] as Array<{ total?: number; unread?: number }>)?.[0];
    const items = rows.map(mapInboxRow);
    return {
      items,
      total: Number(counts?.total ?? items.length),
      unreadCount: Number(counts?.unread ?? 0),
      filter,
      limit,
    };
  } catch {
    return null;
  }
}

export async function createInboxItemPg(
  tenantId: string,
  item: InboxItem,
): Promise<{ item: InboxItem; unreadCount: number } | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${item.actorId}, true)`,
      sql`
        INSERT INTO star_app_inbox_items (
          id, tenant_id, actor_id, type, title, body, source, read, created_at, created_at_ms
        ) VALUES (
          ${item.id}, ${tenantId}, ${item.actorId}, ${item.type}, ${item.title},
          ${item.body}, ${item.source ?? null}, ${item.read},
          ${item.createdAt}::timestamptz, ${item.createdAtMs}
        )
      `,
      sql`
        SELECT COUNT(*)::int AS unread
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${item.actorId} AND read = false
      `,
    ]);
    const unread = Number((tx[2] as Array<{ unread?: number }>)?.[0]?.unread ?? 1);
    return { item, unreadCount: unread };
  } catch {
    return null;
  }
}

export async function updateInboxItemReadPg(
  tenantId: string,
  actorId: string,
  itemId: string,
  read: boolean,
): Promise<{ found: boolean; item?: InboxItem; unreadCount: number } | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${actorId}, true)`,
      sql`
        UPDATE star_app_inbox_items
        SET read = ${read}
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND id = ${itemId}
        RETURNING id, actor_id, type, title, body, source, read, created_at, created_at_ms
      `,
      sql`
        SELECT COUNT(*)::int AS unread
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND read = false
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<Record<string, unknown>>;
    const unread = Number((tx[2] as Array<{ unread?: number }>)?.[0]?.unread ?? 0);
    if (!rows[0]) return { found: false, unreadCount: unread };
    return {
      found: true,
      item: mapInboxRow(rows[0]),
      unreadCount: unread,
    };
  } catch {
    return null;
  }
}

export async function markAllInboxReadPg(
  tenantId: string,
  actorId: string,
): Promise<{ updatedCount: number; unreadCount: number } | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${actorId}, true)`,
      sql`
        UPDATE star_app_inbox_items
        SET read = true
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND read = false
        RETURNING id
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<{ id: string }>;
    return { updatedCount: rows.length, unreadCount: 0 };
  } catch {
    return null;
  }
}

export async function deleteInboxItemPg(
  tenantId: string,
  actorId: string,
  itemId: string,
): Promise<{ found: boolean; unreadCount: number } | null> {
  const sql = getNeonSql();
  if (!sql || !(await ensureInboxSchema())) return null;
  try {
    const tx = await sql.transaction([
      sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true), set_config('app.tenant_id', ${tenantId}, true), set_config('app.current_actor_id', ${actorId}, true)`,
      sql`
        DELETE FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND id = ${itemId}
        RETURNING id
      `,
      sql`
        SELECT COUNT(*)::int AS unread
        FROM star_app_inbox_items
        WHERE tenant_id = ${tenantId} AND actor_id = ${actorId} AND read = false
      `,
    ]);
    const rows = (tx[1] ?? []) as Array<{ id: string }>;
    const unread = Number((tx[2] as Array<{ unread?: number }>)?.[0]?.unread ?? 0);
    return { found: rows.length > 0, unreadCount: unread };
  } catch {
    return null;
  }
}
