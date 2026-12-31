import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import {
  extractVerifiedActorClaims,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import { resolveCanonicalTenantId } from "@/lib/security/requestAuth";
import { globalTenantConcurrency } from "@/lib/security/concurrencyLock";
import {
  acquireLeasePg,
  commitVersionedWritePg,
  releaseLeasePg,
} from "@/lib/security/neonPostgresClient";
import {
  isPostgresConfigured,
  listA2aTasksPg,
  upsertA2aTaskPg,
} from "@/lib/security/neonDomainStores";
import { validateOutboundHttpsUrl } from "@/app/api/providers/_shared/urlGuard";
import {
  executeLocalA2aOfficeSkill,
  type A2aTaskRecord,
} from "@/lib/a2a/a2aProtocol";

export const dynamic = "force-dynamic";

const a2aTasksByTenant = new Map<string, A2aTaskRecord[]>();
const MAX_TASKS_PER_TENANT = 100;
const MAX_TENANTS = 200;

function getTenantTasks(tenantId: string, create = true): A2aTaskRecord[] {
  let list = a2aTasksByTenant.get(tenantId);
  if (!list && create) {
    while (a2aTasksByTenant.size >= MAX_TENANTS) {
      const oldest = a2aTasksByTenant.keys().next().value;
      if (oldest === undefined) break;
      a2aTasksByTenant.delete(oldest);
    }
    list = [];
    a2aTasksByTenant.set(tenantId, list);
  }
  return list ?? [];
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const tenantId = resolveCanonicalTenantId(claims);
  const taskId = req.nextUrl.searchParams.get("id")?.trim();
  const pgList = isPostgresConfigured()
    ? await listA2aTasksPg(tenantId, taskId || undefined)
    : null;
  const list = pgList ?? getTenantTasks(tenantId, false);
  const storageMode = pgList !== null ? "postgres-rls" : "memory";
  if (taskId) {
    const found = list.find((t) => t.id === taskId);
    if (!found) {
      return NextResponse.json({ error: "A2A_TASK_NOT_FOUND" }, { status: 404 });
    }
    return NextResponse.json({ task: found, storageMode });
  }
  return NextResponse.json({ tasks: list, storageMode });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) return unauthorizedResponse();
  const tenantId = resolveCanonicalTenantId(claims);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const method = typeof body.method === "string" ? body.method : "tasks/send";
  const params = (
    body.params && typeof body.params === "object"
      ? body.params
      : body
  ) as Record<string, unknown>;

  if (method === "tasks/lease") {
    const resourceId = typeof params.id === "string" ? params.id.trim() : "";
    const resourceType =
      typeof params.resourceType === "string" && params.resourceType.trim()
        ? params.resourceType.trim()
        : "a2a_task";
    const ttlMs = typeof params.ttlMs === "number" ? params.ttlMs : undefined;
    if (!resourceId) {
      return NextResponse.json({ error: "RESOURCE_ID_REQUIRED" }, { status: 400 });
    }
    const pgLease = isPostgresConfigured()
      ? await acquireLeasePg({
          tenantId,
          resourceType,
          resourceId,
          actorId: claims.actorId,
          ttlMs,
        })
      : null;
    const result =
      pgLease ??
      globalTenantConcurrency.acquireLease({
        tenantId,
        resourceType,
        resourceId,
        actorId: claims.actorId,
        ttlMs,
      });
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.code,
          holderActorId: result.holderActorId,
          expiresAtMs: result.expiresAtMs,
          message: result.message,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({
      ok: true,
      lease: result.lease,
      storageMode: pgLease !== null ? "postgres-rls" : "memory",
    });
  }

  if (method === "tasks/release") {
    const resourceId = typeof params.id === "string" ? params.id.trim() : "";
    const resourceType =
      typeof params.resourceType === "string" && params.resourceType.trim()
        ? params.resourceType.trim()
        : "a2a_task";
    if (!resourceId) {
      return NextResponse.json({ error: "RESOURCE_ID_REQUIRED" }, { status: 400 });
    }
    const pgReleased = isPostgresConfigured()
      ? await releaseLeasePg({
          tenantId,
          resourceType,
          resourceId,
          actorId: claims.actorId,
        })
      : null;
    const released =
      pgReleased ??
      globalTenantConcurrency.releaseLease({
        tenantId,
        resourceType,
        resourceId,
        actorId: claims.actorId,
      });
    return NextResponse.json({
      ok: released,
      storageMode: pgReleased !== null ? "postgres-rls" : "memory",
    });
  }

  if (method === "tasks/cancel") {
    const taskId = typeof params.id === "string" ? params.id.trim() : "";
    const expectedVersion =
      typeof params.expectedVersion === "number" ? params.expectedVersion : undefined;
    const list = getTenantTasks(tenantId);
    let target = list.find((t) => t.id === taskId);
    if (!target && isPostgresConfigured()) {
      const pgFound = await listA2aTasksPg(tenantId, taskId);
      if (pgFound?.[0]) {
        target = pgFound[0];
        list.unshift(target);
      }
    }
    if (!target) {
      return NextResponse.json({ error: "A2A_TASK_NOT_FOUND" }, { status: 404 });
    }
    const pgWrite = isPostgresConfigured()
      ? await commitVersionedWritePg({
          tenantId,
          resourceType: "a2a_task",
          resourceId: taskId,
          actorId: claims.actorId,
          expectedVersion,
        })
      : null;
    const writeCheck =
      pgWrite ??
      globalTenantConcurrency.commitVersionedWrite({
        tenantId,
        resourceType: "a2a_task",
        resourceId: taskId,
        actorId: claims.actorId,
        expectedVersion,
      });
    if (!writeCheck.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: writeCheck.code,
          currentVersion: writeCheck.currentVersion,
          holderActorId: writeCheck.holderActorId,
          message: writeCheck.message,
        },
        { status: 409 },
      );
    }
    target.status = "canceled";
    target.updatedAt = new Date().toISOString();
    target.history.push({ at: target.updatedAt, status: "canceled", note: "任务已取消" });
    const persistedPg = isPostgresConfigured() ? await upsertA2aTaskPg(target) : false;
    return NextResponse.json({
      ok: true,
      task: target,
      version: writeCheck.nextVersion,
      fencingToken: writeCheck.fencingToken,
      storageMode: persistedPg ? "postgres-rls" : "memory",
    });
  }

  if (method !== "tasks/send") {
    return NextResponse.json({ error: "UNSUPPORTED_A2A_METHOD" }, { status: 400 });
  }

  const prompt = typeof params.prompt === "string" ? params.prompt.trim() : "";
  const skillId = typeof params.skillId === "string" ? params.skillId.trim() : "office_writer";
  const fromAgentId =
    typeof params.fromAgentId === "string" && params.fromAgentId.trim()
      ? params.fromAgentId.trim()
      : "planner-agent";
  const toAgentId =
    typeof params.toAgentId === "string" && params.toAgentId.trim()
      ? params.toAgentId.trim()
      : "writer-agent";
  const peerUrl = typeof params.peerUrl === "string" ? params.peerUrl.trim() : "";

  if (!prompt) {
    return NextResponse.json({ error: "PROMPT_REQUIRED" }, { status: 400 });
  }

  if (peerUrl) {
    const urlCheck = validateOutboundHttpsUrl(peerUrl);
    if (!urlCheck.ok) {
      return NextResponse.json(
        { error: urlCheck.error, message: urlCheck.message },
        { status: 400 },
      );
    }
  }

  const now = new Date().toISOString();
  const id = `a2a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const record: A2aTaskRecord = {
    id,
    tenantId,
    actorId: claims.actorId,
    fromAgentId,
    toAgentId,
    skillId,
    status: "working",
    prompt,
    artifacts: [],
    history: [
      { at: now, status: "submitted", note: `收到来自 ${fromAgentId} 的 A2A 请求` },
      { at: now, status: "working", note: `委派给 ${toAgentId} (${skillId})` },
    ],
    createdAt: now,
    updatedAt: now,
  };

  if (peerUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const peerRes = await fetch(peerUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "manual",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          method: "tasks/send",
          params: { skillId, prompt, fromAgentId, toAgentId },
        }),
        signal: controller.signal,
      });
      if (peerRes.status >= 300 && peerRes.status < 400) {
        record.status = "failed";
        record.updatedAt = new Date().toISOString();
        record.history.push({
          at: record.updatedAt,
          status: "failed",
          note: "外部 A2A Peer 返回重定向，出于防 SSRF 策略已阻断",
        });
        return NextResponse.json(
          { ok: false, error: "PEER_REDIRECT_BLOCKED", task: record },
          { status: 502 },
        );
      }
      if (!peerRes.ok) {
        record.status = "failed";
        record.updatedAt = new Date().toISOString();
        record.history.push({
          at: record.updatedAt,
          status: "failed",
          note: `外部 A2A Peer 返回 HTTP ${peerRes.status}`,
        });
      } else {
        const peerJson = (await peerRes.json().catch(() => null)) as Record<string, unknown> | null;
        record.status = "completed";
        record.updatedAt = new Date().toISOString();
        record.artifacts = [
          {
            name: `Peer (${toAgentId}) 响应产物`,
            description: `来自 ${peerUrl} 的 A2A 响应`,
            parts: [{ type: "data", data: peerJson ?? {} }],
          },
        ];
        record.history.push({
          at: record.updatedAt,
          status: "completed",
          note: `外部 A2A Peer 完成响应`,
        });
      }
    } catch (err) {
      record.status = "failed";
      record.updatedAt = new Date().toISOString();
      record.history.push({
        at: record.updatedAt,
        status: "failed",
        note: err instanceof Error ? err.message : "外部 A2A Peer 连接失败",
      });
    } finally {
      clearTimeout(timer);
    }
  } else {
    record.artifacts = executeLocalA2aOfficeSkill({
      skillId,
      prompt,
      fromAgentId,
      toAgentId,
    });
    record.status = "completed";
    record.updatedAt = new Date().toISOString();
    record.history.push({
      at: record.updatedAt,
      status: "completed",
      note: `${toAgentId} 已生成结构化 Office 产物`,
    });
  }

  const list = getTenantTasks(tenantId);
  list.unshift(record);
  if (list.length > MAX_TASKS_PER_TENANT) list.length = MAX_TASKS_PER_TENANT;
  const persistedPg = isPostgresConfigured() ? await upsertA2aTaskPg(record) : false;

  metric("star.a2a.task", 1, {
    outcome: record.status,
    mode: peerUrl ? "remote_peer" : "local_skill",
    storage_mode: persistedPg ? "postgres-rls" : "memory",
  });

  return NextResponse.json(
    { ok: true, task: record, storageMode: persistedPg ? "postgres-rls" : "memory" },
    { status: 201 },
  );
}
