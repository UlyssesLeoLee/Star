import type { NextRequest } from "next/server";
import {
  extractRequestActorId,
  sealAesGcmCookie,
  unsealAesGcmCookie,
} from "./accountSession";

export const CUSTOM_PROVIDER_VAULT_COOKIE = "star_custom_providers_vault";
const VAULT_ENV_PREFIX = "STAR_CUSTOM_PROVIDER_VAULT";
export const CUSTOM_PROVIDER_VAULT_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days
const MAX_COOKIE_BYTES = 3900;

export type CustomVaultProtocol = "openai_compatible" | "anthropic" | "gemini" | "custom";

export interface CustomProviderVaultEntry {
  baseUrl: string;
  protocol: CustomVaultProtocol;
  apiKey: string;
  updatedAt: number;
}

export interface CustomProviderVaultRecord {
  ownerUserId: string;
  entries: Record<string, CustomProviderVaultEntry>;
}

export function isValidCustomProviderId(raw: unknown): raw is string {
  return typeof raw === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(raw);
}

export function isValidVaultProtocol(raw: unknown): raw is CustomVaultProtocol {
  return (
    raw === "openai_compatible" ||
    raw === "anthropic" ||
    raw === "gemini" ||
    raw === "custom"
  );
}

export function readCustomProviderVault(
  req: NextRequest,
  expectedActorId?: string | null,
): CustomProviderVaultRecord | null {
  const actorId = expectedActorId ?? extractRequestActorId(req);
  if (!actorId) return null;
  const raw = req.cookies.get(CUSTOM_PROVIDER_VAULT_COOKIE)?.value;
  const parsed = unsealAesGcmCookie<CustomProviderVaultRecord>(raw, VAULT_ENV_PREFIX);
  if (
    !parsed ||
    typeof parsed.ownerUserId !== "string" ||
    parsed.ownerUserId !== actorId ||
    !parsed.entries ||
    typeof parsed.entries !== "object"
  ) {
    return null;
  }
  return parsed;
}

export function sealCustomProviderVault(
  record: CustomProviderVaultRecord,
): { ok: true; value: string } | { ok: false; message: string } {
  const sealed = sealAesGcmCookie(record, VAULT_ENV_PREFIX);
  if (Buffer.byteLength(sealed, "utf8") > MAX_COOKIE_BYTES) {
    return {
      ok: false,
      message: "已加密保存的自定义提供商密钥数量已达浏览器 Cookie 上限，请先删除不使用的供应商",
    };
  }
  return { ok: true, value: sealed };
}
