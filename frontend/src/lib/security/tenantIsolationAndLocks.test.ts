import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hasValidSessionExp } from "@/lib/authCookie";
import { clearSession, setSessionToken } from "@/lib/auth";
import { resolveActiveStorageScope } from "./tenantScopedStorage";
import { TenantConcurrencyCoordinator } from "./concurrencyLock";
import { useDeliveryStore } from "@/lib/delivery/deliveryStore";
import { useOfficeStore } from "@/lib/office/officeEngine";
import { useChatStore } from "@/lib/chat/chatStore";

function makeFakeJwt(payload: Record<string, unknown>): string {
  const b64 = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.sig`;
}

describe("Multi-Tenant Auth, Storage Isolation & Concurrency Locks", () => {
  beforeEach(() => {
    clearSession();
    window.localStorage.clear();
  });

  afterEach(() => {
    clearSession();
    window.localStorage.clear();
  });

  it("rejects forged far-future star_auth_exp timestamps beyond 31-day retention", () => {
    const now = Date.now();
    expect(hasValidSessionExp(String(now + 7 * 86_400_000), now)).toBe(true);
    expect(hasValidSessionExp(String(now + 365 * 86_400_000), now)).toBe(false);
    expect(hasValidSessionExp("9999999999999", now)).toBe(false);
    expect(hasValidSessionExp(String(now - 1000), now)).toBe(false);
  });

  it("isolates persisted Zustand stores per (tenant_id, user_id) and preserves data on round-trip Alice -> Bob -> Alice switch", async () => {
    const expSec = Math.floor(Date.now() / 1000) + 3600;
    const aliceJwt = makeFakeJwt({ user_id: "user-alice", tenant_id: "tenant-alpha", exp: expSec });
    const bobJwt = makeFakeJwt({ user_id: "user-bob", tenant_id: "tenant-beta", exp: expSec });

    setSessionToken(aliceJwt);
    expect(resolveActiveStorageScope()).toBe("tenant-alpha::user-alice");

    useDeliveryStore.getState().recordDelivery({
      projectId: "proj-a",
      workItemId: "wi-a1",
      workItemKey: "ALPHA-1",
      title: "Alice Secret Delivery",
    });
    expect(useDeliveryStore.getState().records).toHaveLength(1);

    // Switch to User B in Tenant Beta -> Alice's records must NOT be visible
    setSessionToken(bobJwt);
    expect(resolveActiveStorageScope()).toBe("tenant-beta::user-bob");
    expect(useDeliveryStore.getState().records).toHaveLength(0);

    // Switch BACK to Alice -> Alice's saved data must be restored intact (NEVER wiped by resetToInitial)
    setSessionToken(aliceJwt);
    expect(resolveActiveStorageScope()).toBe("tenant-alpha::user-alice");
    expect(useDeliveryStore.getState().records).toHaveLength(1);
    expect(useDeliveryStore.getState().records[0]?.title).toBe("Alice Secret Delivery");
  });

  it("enforces exclusive edit leases and optimistic version locking across users", () => {
    const coord = new TenantConcurrencyCoordinator();
    const now = 1_700_000_000_000;

    // Alice acquires exclusive lease on doc-1
    const leaseA = coord.acquireLease({
      tenantId: "tenant-1",
      resourceType: "office_doc",
      resourceId: "doc-1",
      actorId: "alice",
      ttlMs: 30_000,
      nowMs: now,
    });
    expect(leaseA.ok).toBe(true);

    // Bob is blocked with LEASE_CONFLICT while Alice holds the lease
    const leaseB = coord.acquireLease({
      tenantId: "tenant-1",
      resourceType: "office_doc",
      resourceId: "doc-1",
      actorId: "bob",
      nowMs: now + 5_000,
    });
    expect(leaseB.ok).toBe(false);
    if (!leaseB.ok) {
      expect(leaseB.code).toBe("LEASE_CONFLICT");
      expect(leaseB.holderActorId).toBe("alice");
    }

    // Alice commits v1 -> v2
    const write1 = coord.commitVersionedWrite({
      tenantId: "tenant-1",
      resourceType: "office_doc",
      resourceId: "doc-1",
      actorId: "alice",
      expectedVersion: 1,
      nowMs: now + 6_000,
    });
    expect(write1.ok).toBe(true);
    if (write1.ok) expect(write1.nextVersion).toBe(2);

    // Alice releases lease; Bob tries stale write with expectedVersion: 1 -> VERSION_CONFLICT
    expect(
      coord.releaseLease({
        tenantId: "tenant-1",
        resourceType: "office_doc",
        resourceId: "doc-1",
        actorId: "alice",
        nowMs: now + 6_500,
      }),
    ).toBe(true);

    const staleWrite = coord.commitVersionedWrite({
      tenantId: "tenant-1",
      resourceType: "office_doc",
      resourceId: "doc-1",
      actorId: "bob",
      expectedVersion: 1,
      nowMs: now + 7_000,
    });
    expect(staleWrite.ok).toBe(false);
    if (!staleWrite.ok) {
      expect(staleWrite.code).toBe("VERSION_CONFLICT");
      expect(staleWrite.currentVersion).toBe(2);
    }

    // Bob writes with current expectedVersion: 2 -> succeeds (v3)
    const freshWrite = coord.commitVersionedWrite({
      tenantId: "tenant-1",
      resourceType: "office_doc",
      resourceId: "doc-1",
      actorId: "bob",
      expectedVersion: 2,
      nowMs: now + 8_000,
    });
    expect(freshWrite.ok).toBe(true);
    if (freshWrite.ok) expect(freshWrite.nextVersion).toBe(3);

    // Cross-tenant isolation: tenant-2 can independently lease doc-1 even if tenant-1 holds it
    const leaseT1 = coord.acquireLease({
      tenantId: "tenant-1",
      resourceType: "office_doc",
      resourceId: "doc-1",
      actorId: "alice",
      ttlMs: 10_000,
      nowMs: now + 9_000,
    });
    expect(leaseT1.ok).toBe(true);
    const leaseT2 = coord.acquireLease({
      tenantId: "tenant-2",
      resourceType: "office_doc",
      resourceId: "doc-1",
      actorId: "charlie",
      ttlMs: 10_000,
      nowMs: now + 9_500,
    });
    expect(leaseT2.ok).toBe(true);

    // TTL expiration allows handover in tenant-1
    const leaseAfterExpiry = coord.acquireLease({
      tenantId: "tenant-1",
      resourceType: "office_doc",
      resourceId: "doc-1",
      actorId: "bob",
      ttlMs: 10_000,
      nowMs: now + 20_000,
    });
    expect(leaseAfterExpiry.ok).toBe(true);
  });

  it("isolates Office documents (with monotonic version) and Chat store across tenant switches", () => {
    const expSec = Math.floor(Date.now() / 1000) + 3600;
    setSessionToken(
      makeFakeJwt({ user_id: "user-alice", tenant_id: "tenant-alpha", exp: expSec }),
    );
    const doc = useOfficeStore.getState().createDocument("writer", "Alpha Spec");
    expect(doc.version).toBe(1);
    useOfficeStore.getState().updateDocument(doc.id, { content: "Updated by Alice" });
    expect(useOfficeStore.getState().documents[0]?.version).toBe(2);

    useChatStore.getState().publishSharedFact("topic-1", "alice", "Alpha secret architecture");
    expect(useChatStore.getState().sharedFacts).toHaveLength(1);

    // Switch to Bob in Tenant Beta -> Alice's Office docs and Chat shared facts are wiped from memory
    setSessionToken(
      makeFakeJwt({ user_id: "user-bob", tenant_id: "tenant-beta", exp: expSec }),
    );
    expect(useOfficeStore.getState().documents).toHaveLength(0);
    expect(useChatStore.getState().sharedFacts).toHaveLength(0);
  });
});
