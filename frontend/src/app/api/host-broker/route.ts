// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/host-broker/route.ts
//
// Authenticated Star Host Broker pairing & single-use RuntimeOperationGrantV1 API (N9.3 / N10.1).
// Enforces verified JWT actor isolation, strict operation allowlist (rejects arbitrary shell),
// host generation revocation invalidation, nonce redaction on GET, and single-use anti-replay.

import { NextRequest, NextResponse } from "next/server";
import { extractRequestActorId } from "@/app/api/providers/_shared/accountSession";
import {
  DEFAULT_GRANT_TTL_MS,
  MAX_GRANT_TTL_MS,
  constantTimeNonceEqual,
  generateGrantId,
  generateGrantNonce,
  generateHostId,
  grantsById,
  hostsById,
  isAllowedHostOperation,
  isAllowedRuntimeKind,
  pruneGrantsIfNeeded,
  pruneHostsIfNeeded,
  redactGrant,
  type PairedHostIdentity,
  type RedactedRuntimeOperationGrantV1,
  type RuntimeOperationGrantV1,
} from "./_store";

function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    {
      error: "UNAUTHORIZED",
      message:
        "Valid authenticated session (star_session cookie or Bearer JWT) is required.",
    },
    { status: 401 },
  );
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

  const hosts: PairedHostIdentity[] = [];
  for (const host of hostsById.values()) {
    if (host.tenantId !== actorId) continue;
    hosts.push(host);
  }

  const grants: RedactedRuntimeOperationGrantV1[] = [];
  for (const grant of grantsById.values()) {
    if (grant.tenantId !== actorId) continue;
    grants.push(redactGrant(grant));
  }

  hosts.sort((a, b) => b.pairedAtMs - a.pairedAtMs);
  grants.sort((a, b) => b.expiresAtMs - a.expiresAtMs);

  return NextResponse.json({ hosts, grants }, { status: 200 });
}

interface HostBrokerPostBody {
  action?: "pair" | "revoke" | "issue_grant" | "consume_grant";
  label?: string;
  runtimeKind?: string;
  hostId?: string;
  operation?: string;
  ttlMs?: number;
  grantId?: string;
  nonce?: string;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const actorId = extractRequestActorId(req);
  if (!actorId) {
    return unauthorizedResponse();
  }

  let body: HostBrokerPostBody;
  try {
    body = (await req.json()) as HostBrokerPostBody;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || typeof body.action !== "string") {
    return NextResponse.json(
      { error: "INVALID_ACTION", message: "Missing or invalid action." },
      { status: 400 },
    );
  }

  const nowMs = Date.now();

  switch (body.action) {
    case "pair": {
      const label = typeof body.label === "string" ? body.label.trim() : "";
      const runtimeKind =
        typeof body.runtimeKind === "string" ? body.runtimeKind.trim() : "";

      if (!label) {
        return NextResponse.json(
          { error: "MISSING_FIELDS", message: "label is required." },
          { status: 400 },
        );
      }

      if (!isAllowedRuntimeKind(runtimeKind)) {
        return NextResponse.json(
          {
            error: "INVALID_RUNTIME_KIND",
            message:
              "runtimeKind must be one of windows_sandbox, multipass, docker, or local_paired.",
          },
          { status: 400 },
        );
      }

      pruneHostsIfNeeded();
      const host: PairedHostIdentity = {
        hostId: generateHostId(),
        tenantId: actorId,
        label,
        runtimeKind,
        generation: 1,
        revoked: false,
        pairedAtMs: nowMs,
      };
      hostsById.set(host.hostId, host);

      return NextResponse.json({ host }, { status: 201 });
    }

    case "revoke": {
      const hostId = typeof body.hostId === "string" ? body.hostId.trim() : "";
      if (!hostId) {
        return NextResponse.json(
          { error: "MISSING_HOST_ID", message: "hostId is required." },
          { status: 400 },
        );
      }

      const existing = hostsById.get(hostId);
      if (!existing) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Paired host not found." },
          { status: 404 },
        );
      }

      if (existing.tenantId !== actorId) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Cross-actor host revocation is forbidden." },
          { status: 403 },
        );
      }

      const revoked: PairedHostIdentity = {
        ...existing,
        generation: existing.generation + 1,
        revoked: true,
      };
      hostsById.set(hostId, revoked);

      return NextResponse.json({ host: revoked }, { status: 200 });
    }

    case "issue_grant": {
      const hostId = typeof body.hostId === "string" ? body.hostId.trim() : "";
      const operation =
        typeof body.operation === "string" ? body.operation.trim() : "";

      if (!hostId || !operation) {
        return NextResponse.json(
          {
            error: "MISSING_FIELDS",
            message: "hostId and operation are required.",
          },
          { status: 400 },
        );
      }

      if (!isAllowedHostOperation(operation)) {
        return NextResponse.json(
          {
            error: "OPERATION_NOT_ALLOWED",
            message: `Operation '${operation}' is not permitted by host broker allowlist.`,
          },
          { status: 400 },
        );
      }

      const host = hostsById.get(hostId);
      if (!host) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Paired host not found." },
          { status: 404 },
        );
      }

      if (host.tenantId !== actorId) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Cross-actor grant issuance is forbidden." },
          { status: 403 },
        );
      }

      if (host.revoked) {
        return NextResponse.json(
          {
            error: "HOST_REVOKED",
            message: "Cannot issue an operation grant for a revoked host.",
          },
          { status: 403 },
        );
      }

      const ttlMs =
        typeof body.ttlMs === "number" &&
        Number.isFinite(body.ttlMs) &&
        body.ttlMs >= 0
          ? Math.min(body.ttlMs, MAX_GRANT_TTL_MS)
          : DEFAULT_GRANT_TTL_MS;

      pruneGrantsIfNeeded(nowMs);
      const grant: RuntimeOperationGrantV1 = {
        grantId: generateGrantId(),
        tenantId: actorId,
        hostId: host.hostId,
        hostGeneration: host.generation,
        operation,
        nonce: generateGrantNonce(),
        expiresAtMs: nowMs + ttlMs,
        consumed: false,
      };
      grantsById.set(grant.grantId, grant);

      return NextResponse.json({ grant }, { status: 201 });
    }

    case "consume_grant": {
      const hostId = typeof body.hostId === "string" ? body.hostId.trim() : "";
      const grantId = typeof body.grantId === "string" ? body.grantId.trim() : "";
      const nonce = typeof body.nonce === "string" ? body.nonce.trim() : "";

      if (!hostId || !grantId || !nonce) {
        return NextResponse.json(
          {
            error: "MISSING_FIELDS",
            message: "hostId, grantId, and nonce are required.",
          },
          { status: 400 },
        );
      }

      const grant = grantsById.get(grantId);
      if (!grant) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Operation grant not found." },
          { status: 404 },
        );
      }

      const host = hostsById.get(hostId);
      if (!host) {
        return NextResponse.json(
          { error: "NOT_FOUND", message: "Paired host not found." },
          { status: 404 },
        );
      }

      if (grant.tenantId !== actorId || host.tenantId !== actorId) {
        return NextResponse.json(
          {
            error: "FORBIDDEN",
            message: "Cross-actor grant consumption is forbidden.",
          },
          { status: 403 },
        );
      }

      if (grant.hostId !== hostId) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Grant hostId mismatch." },
          { status: 403 },
        );
      }

      if (host.revoked || host.generation !== grant.hostGeneration) {
        return NextResponse.json(
          {
            error: "HOST_REVOKED",
            message: "Host has been revoked or generation mismatch; grant is invalid.",
          },
          { status: 403 },
        );
      }

      if (grant.consumed) {
        return NextResponse.json(
          {
            error: "GRANT_ALREADY_CONSUMED",
            message: "Grant has already been consumed (replay rejected).",
          },
          { status: 409 },
        );
      }

      if (nowMs >= grant.expiresAtMs) {
        return NextResponse.json(
          { error: "GRANT_EXPIRED", message: "Operation grant has expired." },
          { status: 409 },
        );
      }

      if (!constantTimeNonceEqual(grant.nonce, nonce)) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Invalid grant nonce." },
          { status: 403 },
        );
      }

      const consumedGrant: RuntimeOperationGrantV1 = {
        ...grant,
        consumed: true,
      };
      grantsById.set(grantId, consumedGrant);

      return NextResponse.json(
        { consumed: true, grant: redactGrant(consumedGrant) },
        { status: 200 },
      );
    }

    default:
      return NextResponse.json(
        {
          error: "INVALID_ACTION",
          message: `Unsupported action: ${String(body.action)}`,
        },
        { status: 400 },
      );
  }
}
