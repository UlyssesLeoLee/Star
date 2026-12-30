// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/src/lib/settings/userProfileSettingsClient.ts
//
// Typed client for loading & persisting per-user profile settings across
// Cloud Mode (/api/user/settings) and Local Mode (<localOrigin>/api/v1/user/settings).

import { getSession } from "@/lib/auth";
import { getBackendTarget, resolveBackendUrl } from "@/lib/backendTarget";

export interface UserProfileSettingsResponse {
  userId: string;
  schemaVersion: number;
  revision: number;
  settings: Record<string, unknown>;
  updatedAt: string | null;
}

function resolveUserSettingsEndpoint(): string {
  const target = getBackendTarget();
  if (target.mode === "local") {
    return resolveBackendUrl("/api/v1/user/settings");
  }
  return "/api/user/settings";
}

function buildAuthHeaders(): HeadersInit {
  const session = getSession();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }
  return headers;
}

export async function fetchUserProfileSettings(): Promise<UserProfileSettingsResponse | null> {
  const session = getSession();
  if (!session?.token) return null;

  const url = resolveUserSettingsEndpoint();
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: buildAuthHeaders(),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<UserProfileSettingsResponse>;
    return {
      userId: typeof data.userId === "string" ? data.userId : session.payload.sub,
      schemaVersion: typeof data.schemaVersion === "number" ? data.schemaVersion : 1,
      revision: typeof data.revision === "number" ? data.revision : 0,
      settings:
        data.settings && typeof data.settings === "object" && !Array.isArray(data.settings)
          ? (data.settings as Record<string, unknown>)
          : {},
      updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : null,
    };
  } catch {
    return null;
  }
}

export async function saveUserProfileSettings(
  settings: Record<string, unknown>,
  schemaVersion = 1,
): Promise<UserProfileSettingsResponse | null> {
  const session = getSession();
  if (!session?.token) return null;

  const url = resolveUserSettingsEndpoint();
  try {
    const res = await fetch(url, {
      method: "PUT",
      headers: buildAuthHeaders(),
      body: JSON.stringify({ settings, schemaVersion }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as UserProfileSettingsResponse;
    return data;
  } catch {
    return null;
  }
}
