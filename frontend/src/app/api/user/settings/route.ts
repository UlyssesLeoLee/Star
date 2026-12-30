// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/app/api/user/settings/route.ts
//
// Per-user profile settings API (GET / PUT).
// Fail-closed authentication via extractVerifiedActorClaims.
// Strictly isolated by (tenantId, userId), recursive prototype-key stripping,
// UTF-8 byte-size limit (128 KiB), and serialized read-modify-write queue.
// Backing Neon/PostgreSQL schema: db/migrations/2026-12-25-user-profile-settings.sql.

import { NextRequest, NextResponse } from "next/server";
import {
  extractVerifiedActorClaims,
  unauthorizedResponse,
} from "@/app/api/inbox/_store";
import { EdgeStateStore } from "@/lib/server/edgeStateStore";

export interface UserProfileSettingsRecord {
  tenantId: string;
  userId: string;
  schemaVersion: number;
  revision: number;
  settings: Record<string, unknown>;
  updatedAt: string;
}

const MAX_SETTINGS_BYTES = 128 * 1024;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const settingsStore = new EdgeStateStore<UserProfileSettingsRecord>(
  "user-profile-settings",
);

let writeQueue: Promise<void> = Promise.resolve();

function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.catch(() => undefined).then(fn);
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function sanitizeSettingsValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeSettingsValue);
  }
  if (value && typeof value === "object") {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      cleaned[key] = sanitizeSettingsValue(val);
    }
    return cleaned;
  }
  return value;
}

function sanitizeSettingsObject(
  raw: unknown,
): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const cleaned = sanitizeSettingsValue(raw) as Record<string, unknown>;
  const serialized = JSON.stringify(cleaned);
  if (Buffer.byteLength(serialized, "utf8") > MAX_SETTINGS_BYTES) {
    return null;
  }
  return cleaned;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  const tenantId = claims.tenantId || "default";
  const all = await settingsStore.load();
  const existing = all.find(
    (item) => item.tenantId === tenantId && item.userId === claims.actorId,
  );
  if (!existing) {
    // Clean initial state: empty settings object for first-time user
    return NextResponse.json(
      {
        tenantId,
        userId: claims.actorId,
        schemaVersion: 1,
        revision: 0,
        settings: {},
        updatedAt: null,
      },
      { status: 200 },
    );
  }

  return NextResponse.json(existing, { status: 200 });
}

export async function PUT(req: NextRequest): Promise<NextResponse> {
  const claims = extractVerifiedActorClaims(req);
  if (!claims) {
    return unauthorizedResponse();
  }

  let body: { settings?: unknown; schemaVersion?: unknown };
  try {
    body = (await req.json()) as { settings?: unknown; schemaVersion?: unknown };
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const settings = sanitizeSettingsObject(body?.settings);
  if (!settings) {
    return NextResponse.json(
      {
        error: "INVALID_SETTINGS",
        message: "settings must be a JSON object under 128 KiB (UTF-8).",
      },
      { status: 400 },
    );
  }

  const schemaVersion =
    typeof body.schemaVersion === "number" &&
    Number.isInteger(body.schemaVersion) &&
    body.schemaVersion > 0
      ? body.schemaVersion
      : 1;

  const tenantId = claims.tenantId || "default";
  const saved = await withWriteLock(async () => {
    const nowIso = new Date().toISOString();
    const current = await settingsStore.load();
    const idx = current.findIndex(
      (item) => item.tenantId === tenantId && item.userId === claims.actorId,
    );
    const prev = idx >= 0 ? current[idx] : null;
    const record: UserProfileSettingsRecord = {
      tenantId,
      userId: claims.actorId,
      schemaVersion,
      revision: (prev?.revision ?? 0) + 1,
      settings,
      updatedAt: nowIso,
    };
    const next =
      idx >= 0
        ? current.map((item, i) => (i === idx ? record : item))
        : [...current, record];
    await settingsStore.save(next);
    return record;
  });

  return NextResponse.json(saved, { status: 200 });
}
