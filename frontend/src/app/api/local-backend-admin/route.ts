import { NextRequest, NextResponse } from "next/server";
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type HealthState = "healthy" | "degraded" | "unhealthy" | "unknown";

interface DependencyCheck {
  key: string;
  label: string;
  status: HealthState;
  target: string | null;
  latencyMs: number | null;
  httpStatus?: number | null;
  error: string | null;
  optional?: boolean;
}

interface AdminAuditEntry {
  id: string;
  timestamp: string;
  action: string;
  result: "ok" | "error";
  detail: string;
}

export interface ManifestCheckResult {
  valid: boolean;
  version: string | null;
  sha256: string | null;
  artifactUrl: string | null;
  error?: string;
}

interface ManagedBackendState {
  child: ChildProcess | null;
  pid: number | null;
  startedAt: string | null;
  lastExitCode: number | null;
  logs: string[];
  auditLogs: AdminAuditEntry[];
}

const MAX_LOG_LINES = 200;
const MAX_AUDIT_ENTRIES = 100;

const globalForLocalAdmin = globalThis as unknown as {
  __starLocalBackendAdmin?: ManagedBackendState;
};

function getManagedState(): ManagedBackendState {
  if (!globalForLocalAdmin.__starLocalBackendAdmin) {
    globalForLocalAdmin.__starLocalBackendAdmin = {
      child: null,
      pid: null,
      startedAt: null,
      lastExitCode: null,
      logs: [],
      auditLogs: [],
    };
  }
  return globalForLocalAdmin.__starLocalBackendAdmin;
}

function appendLog(line: string): void {
  const state = getManagedState();
  const stamped = `[${new Date().toISOString().slice(11, 19)}] ${line}`;
  state.logs.push(stamped);
  if (state.logs.length > MAX_LOG_LINES) {
    state.logs.splice(0, state.logs.length - MAX_LOG_LINES);
  }
}

function appendAudit(action: string, result: "ok" | "error", detail: string): AdminAuditEntry {
  const state = getManagedState();
  const entry: AdminAuditEntry = {
    id: `adm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    action,
    result,
    detail,
  };
  state.auditLogs.unshift(entry);
  if (state.auditLogs.length > MAX_AUDIT_ENTRIES) {
    state.auditLogs.length = MAX_AUDIT_ENTRIES;
  }
  return entry;
}

function resolveInstallRoot(): string {
  const fromEnv = process.env.STAR_LOCAL_INSTALL_ROOT?.trim();
  if (fromEnv) return fromEnv;
  if (fs.existsSync("D:\\StarBackend")) return "D:\\StarBackend";
  return path.resolve(process.cwd(), "..");
}

function parseDotEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return out;
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([^#\s=]+)\s*=\s*(.+?)\s*$/);
      if (m) {
        const key = m[1].trim();
        const val = m[2].trim().replace(/^["']|["']$/g, "");
        out[key] = val;
      }
    }
  } catch {
    // ignore unreadable env file
  }
  return out;
}

export function maskDatabaseUrl(raw?: string | null): {
  masked: string | null;
  host: string | null;
  port: number | null;
  dbName: string | null;
} {
  if (!raw?.trim()) {
    return { masked: null, host: null, port: null, dbName: null };
  }
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname || null;
    const port = parsed.port ? Number(parsed.port) : 5432;
    const dbName = parsed.pathname.replace(/^\//, "") || null;
    const masked = `${parsed.protocol}//***@${host ?? "unknown"}:${port}/${dbName ?? ""}`;
    return { masked, host, port: Number.isFinite(port) ? port : 5432, dbName };
  } catch {
    return { masked: "invalid-url", host: null, port: null, dbName: null };
  }
}

async function probeTcp(host: string, port: number, timeoutMs = 2000): Promise<{ ok: boolean; latencyMs: number; error: string | null }> {
  const start = Date.now();
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok: boolean, error: string | null) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, latencyMs: Date.now() - start, error });
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true, null));
    socket.once("timeout", () => finish(false, `TCP timeout (${timeoutMs}ms)`));
    socket.once("error", (err) => finish(false, err.message));
    socket.connect(port, host);
  });
}

async function probeHttpHealth(origin: string, timeoutMs = 2500): Promise<{
  ok: boolean;
  httpStatus: number | null;
  latencyMs: number;
  error: string | null;
  payload: Record<string, unknown> | null;
}> {
  const start = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(`${origin}/api/v1/health`, {
      method: "GET",
      signal: ac.signal,
      cache: "no-store",
    });
    const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return {
      ok: res.ok,
      httpStatus: res.status,
      latencyMs: Date.now() - start,
      error: res.ok ? null : `HTTP ${res.status}`,
      payload,
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: null,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
      payload: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

function loadMergedEnv(installRoot: string): Record<string, string> {
  const envFromRoot = parseDotEnvFile(path.join(installRoot, ".env.local"));
  const envFromDotEnv = parseDotEnvFile(path.join(installRoot, ".env"));
  return { ...envFromDotEnv, ...envFromRoot };
}

function resolveBindTarget(envMap: Record<string, string>): { host: string; port: number; origin: string } {
  const bindRaw = (envMap.STAR_API_REST_BIND_ADDR || process.env.STAR_API_REST_BIND_ADDR || "127.0.0.1:8081").trim();
  const [rawHost, rawPort] = bindRaw.split(":");
  const host = rawHost === "0.0.0.0" || !rawHost ? "127.0.0.1" : rawHost;
  const port = Number(rawPort) > 0 ? Number(rawPort) : 8081;
  return { host, port, origin: `http://${host}:${port}` };
}

async function buildSnapshot() {
  const installRoot = resolveInstallRoot();
  const envMap = loadMergedEnv(installRoot);
  const bind = resolveBindTarget(envMap);
  const dbRaw = envMap.DATABASE_URL || process.env.DATABASE_URL || "";
  const dbInfo = maskDatabaseUrl(dbRaw);
  const googleConfigured = Boolean(
    (envMap.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "").trim(),
  );

  const binaryPath = path.join(installRoot, "star-api-rest.exe");
  let binaryExists = false;
  let binarySizeBytes: number | null = null;
  let binaryUpdatedAt: string | null = null;
  if (fs.existsSync(binaryPath)) {
    try {
      const stat = fs.statSync(binaryPath);
      binaryExists = stat.isFile();
      binarySizeBytes = stat.size;
      binaryUpdatedAt = stat.mtime.toISOString();
    } catch {
      // ignore stat failure
    }
  }

  const jwtPrivPath = path.join(installRoot, ".star-local", "jwt", "private.pem");
  const jwtPubPath = path.join(installRoot, ".star-local", "jwt", "public.pem");
  const jwtPrivateExists = fs.existsSync(jwtPrivPath);
  const jwtPublicExists = fs.existsSync(jwtPubPath);

  const [apiProbe, pgProbe] = await Promise.all([
    probeHttpHealth(bind.origin),
    dbInfo.host && dbInfo.port
      ? probeTcp(dbInfo.host, dbInfo.port)
      : Promise.resolve({ ok: false, latencyMs: 0, error: "DATABASE_URL 未配置" }),
  ]);

  const managed = getManagedState();
  const processRunning = Boolean(managed.child && managed.child.exitCode === null);

  const dependencies: DependencyCheck[] = [
    {
      key: "backendApi",
      label: "Star Local Backend API (star-api-rest)",
      status: apiProbe.ok ? "healthy" : "unhealthy",
      target: `${bind.origin}/api/v1/health`,
      latencyMs: apiProbe.latencyMs,
      httpStatus: apiProbe.httpStatus,
      error: apiProbe.error,
    },
    {
      key: "postgres",
      label: "PostgreSQL 数据库",
      status: pgProbe.ok ? "healthy" : "unhealthy",
      target: dbInfo.host && dbInfo.port ? `${dbInfo.host}:${dbInfo.port}` : null,
      latencyMs: pgProbe.latencyMs,
      error: pgProbe.error,
    },
    {
      key: "jwtKeys",
      label: "本地 RSA JWT 密钥对",
      status: jwtPrivateExists && jwtPublicExists ? "healthy" : "degraded",
      target: path.join(installRoot, ".star-local", "jwt"),
      latencyMs: null,
      error: jwtPrivateExists && jwtPublicExists ? null : "缺少 private.pem 或 public.pem（可一键生成）",
    },
    {
      key: "googleAuth",
      label: "Google OAuth 配置",
      status: googleConfigured ? "healthy" : "degraded",
      target: "GOOGLE_CLIENT_ID",
      latencyMs: null,
      error: googleConfigured ? null : "未配置 GOOGLE_CLIENT_ID（可选，未配置时 Google 登录返回 503）",
      optional: true,
    },
  ];

  const requiredDeps = dependencies.filter((d) => !d.optional);
  const overallStatus: HealthState = requiredDeps.every((d) => d.status === "healthy")
    ? "healthy"
    : apiProbe.ok || pgProbe.ok
      ? "degraded"
      : "unhealthy";

  return {
    overallStatus,
    checkedAt: new Date().toISOString(),
    installRoot,
    origin: bind.origin,
    bindHost: bind.host,
    port: bind.port,
    binary: {
      path: binaryPath,
      exists: binaryExists,
      sizeBytes: binarySizeBytes,
      updatedAt: binaryUpdatedAt,
    },
    process: {
      managedRunning: processRunning,
      pid: processRunning ? managed.pid : null,
      startedAt: managed.startedAt,
      lastExitCode: managed.lastExitCode,
    },
    dependencies,
    config: {
      installRoot,
      bindAddr: `${bind.host}:${bind.port}`,
      databaseMasked: dbInfo.masked,
      databaseHostPort: dbInfo.host && dbInfo.port ? `${dbInfo.host}:${dbInfo.port}` : null,
      hasDatabaseUrl: Boolean(dbRaw.trim()),
      hasGoogleClientId: googleConfigured,
      hasJwtKeys: jwtPrivateExists && jwtPublicExists,
    },
    logs: managed.logs.slice(-120),
    auditLogs: managed.auditLogs.slice(0, 50),
  };
}

const SEMVER_LIKE_RE = /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z._-]+)?(?:\+[0-9A-Za-z._-]+)?$/;
const SHA256_HEX_RE = /^[a-fA-F0-9]{64}$/;
const SAFE_ARTIFACT_NAME_RE = /^[A-Za-z0-9._-]+$/;

function hasControlOrWhitespace(value: string): boolean {
  return /[\s\x00-\x1f\x7f]/.test(value);
}

function normalizeHost(rawHostname: string): string {
  const lower = rawHostname.trim().toLowerCase();
  const unbracketed = lower.startsWith("[") && lower.endsWith("]") ? lower.slice(1, -1) : lower;
  return unbracketed.replace(/\.+$/, "");
}

function isPrivateOrLoopbackIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrLoopbackHost(rawHostname: string): boolean {
  const host = normalizeHost(rawHostname);
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "ip6-localhost" ||
    host === "ip6-loopback"
  ) {
    return true;
  }
  if (net.isIPv4(host)) {
    return isPrivateOrLoopbackIpv4(host);
  }
  if (net.isIPv6(host)) {
    const noZone = host.split("%")[0];
    if (noZone === "::" || noZone === "::1") return true;
    if (noZone.startsWith("::ffff:")) {
      const mapped = noZone.slice("::ffff:".length);
      if (net.isIPv4(mapped)) return isPrivateOrLoopbackIpv4(mapped);
      const hexParts = mapped.split(":");
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateOrLoopbackIpv4(ipv4);
        }
      }
      return true;
    }
    const firstGroupHex = noZone.split(":")[0] || "0";
    const firstGroup = parseInt(firstGroupHex, 16);
    if (!Number.isFinite(firstGroup)) return true;
    if ((firstGroup & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((firstGroup & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstGroup & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (firstGroup === 0 && noZone.endsWith(":1")) return true;
  }
  return false;
}

function validateManifestUrl(rawUrl: unknown): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof rawUrl !== "string" || !rawUrl) {
    return { ok: false, error: "manifestUrl 必须为非空字符串" };
  }
  if (hasControlOrWhitespace(rawUrl)) {
    return { ok: false, error: "manifestUrl 不得包含空白或控制字符" };
  }
  if (!rawUrl.startsWith("https://")) {
    return { ok: false, error: "manifestUrl 必须使用 https:// 协议" };
  }
  if (rawUrl.includes("..")) {
    return { ok: false, error: "manifestUrl 不得包含 .. 路径遍历" };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: "manifestUrl 格式非法" };
  }
  if (parsed.protocol !== "https:" || !parsed.hostname) {
    return { ok: false, error: "manifestUrl 必须包含合法 https:// 主机名" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "manifestUrl 不得包含内嵌凭证" };
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return { ok: false, error: "manifestUrl 禁止指向回环、本地或内网地址" };
  }
  return { ok: true, url: parsed.toString() };
}

function validateHttpsArtifactUrl(rawUrl: unknown): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof rawUrl !== "string" || !rawUrl) {
    return { ok: false, error: "artifactUrl 必须为非空 https:// URL" };
  }
  if (hasControlOrWhitespace(rawUrl) || rawUrl.includes("..")) {
    return { ok: false, error: "artifactUrl 不得包含空白、控制字符或 .." };
  }
  if (!rawUrl.startsWith("https://")) {
    return { ok: false, error: "artifactUrl 必须使用 https:// 协议" };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: "artifactUrl 格式非法" };
  }
  if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) {
    return { ok: false, error: "artifactUrl 必须为不含内嵌凭证的合法 https:// URL" };
  }
  return { ok: true, url: rawUrl };
}

function validateHotUpdateManifestPayload(
  raw: unknown,
  baseManifestUrl?: string,
): ManifestCheckResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      valid: false,
      version: null,
      sha256: null,
      artifactUrl: null,
      error: "manifest 必须为 JSON 对象",
    };
  }
  const obj = raw as Record<string, unknown>;
  const rawVersion = typeof obj.version === "string" ? obj.version : null;
  const rawSha256 = typeof obj.sha256 === "string" ? obj.sha256 : null;

  let rawArtifactUrl: string | null = null;
  if (obj.artifactUrl !== undefined) {
    rawArtifactUrl = typeof obj.artifactUrl === "string" ? obj.artifactUrl : null;
  } else if (obj.artifact_url !== undefined) {
    rawArtifactUrl = typeof obj.artifact_url === "string" ? obj.artifact_url : null;
  } else if (
    typeof obj.artifact_name === "string" &&
    baseManifestUrl &&
    obj.artifact_name !== "." &&
    SAFE_ARTIFACT_NAME_RE.test(obj.artifact_name) &&
    !obj.artifact_name.includes("..")
  ) {
    try {
      rawArtifactUrl = new URL(obj.artifact_name, baseManifestUrl).toString();
    } catch {
      rawArtifactUrl = null;
    }
  }

  if (
    !rawVersion ||
    rawVersion.length > 64 ||
    hasControlOrWhitespace(rawVersion) ||
    rawVersion.includes("..") ||
    !SEMVER_LIKE_RE.test(rawVersion)
  ) {
    return {
      valid: false,
      version: rawVersion,
      sha256: rawSha256,
      artifactUrl: rawArtifactUrl,
      error: "manifest.version 必须为合法 semver 版本号",
    };
  }

  if (!rawSha256 || !SHA256_HEX_RE.test(rawSha256)) {
    return {
      valid: false,
      version: rawVersion,
      sha256: rawSha256,
      artifactUrl: rawArtifactUrl,
      error: "manifest.sha256 必须为 64 位 hex 摘要",
    };
  }

  const artifactCheck = validateHttpsArtifactUrl(rawArtifactUrl);
  if (!artifactCheck.ok) {
    return {
      valid: false,
      version: rawVersion,
      sha256: rawSha256.toLowerCase(),
      artifactUrl: rawArtifactUrl,
      error: artifactCheck.error,
    };
  }

  return {
    valid: true,
    version: rawVersion,
    sha256: rawSha256.toLowerCase(),
    artifactUrl: artifactCheck.url,
  };
}

async function fetchAndValidateManifest(initialUrl: string): Promise<ManifestCheckResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  let currentUrl = initialUrl;
  try {
    for (let hop = 0; hop < 4; hop += 1) {
      const res = await fetch(currentUrl, {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
        redirect: "manual",
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) {
          return {
            valid: false,
            version: null,
            sha256: null,
            artifactUrl: null,
            error: `拉取 manifest 重定向缺少 Location (HTTP ${res.status})`,
          };
        }
        let resolvedRedirect: string;
        try {
          resolvedRedirect = new URL(location, currentUrl).toString();
        } catch {
          return {
            valid: false,
            version: null,
            sha256: null,
            artifactUrl: null,
            error: "manifest 重定向目标 URL 非法",
          };
        }
        const redirectCheck = validateManifestUrl(resolvedRedirect);
        if (!redirectCheck.ok) {
          return {
            valid: false,
            version: null,
            sha256: null,
            artifactUrl: null,
            error: redirectCheck.error,
          };
        }
        currentUrl = redirectCheck.url;
        continue;
      }

      if (!res.ok) {
        return {
          valid: false,
          version: null,
          sha256: null,
          artifactUrl: null,
          error: `拉取 manifest 失败: HTTP ${res.status}`,
        };
      }

      const payload = (await res.json().catch(() => null)) as unknown;
      if (payload === null) {
        return {
          valid: false,
          version: null,
          sha256: null,
          artifactUrl: null,
          error: "manifest 响应不是合法 JSON",
        };
      }
      return validateHotUpdateManifestPayload(payload, currentUrl);
    }
    return {
      valid: false,
      version: null,
      sha256: null,
      artifactUrl: null,
      error: "manifest 重定向次数过多",
    };
  } catch (err) {
    return {
      valid: false,
      version: null,
      sha256: null,
      artifactUrl: null,
      error: `manifest 网络请求失败: ${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function probeRuntimeHotUpdate(origin: string): Promise<{
  probeOk: boolean;
  activeTasks: number;
  hotUpdate: Record<string, unknown> | null;
}> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const [ecsRes, huRes] = await Promise.all([
      fetch(`${origin}/api/v1/runtime/ecs/status`, {
        signal: controller.signal,
        cache: "no-store",
      }).catch(() => null),
      fetch(`${origin}/api/v1/runtime/hot-update`, {
        signal: controller.signal,
        cache: "no-store",
      }).catch(() => null),
    ]);
    clearTimeout(timer);

    let activeTasks = 0;
    let probeOk = false;
    if (ecsRes && ecsRes.ok) {
      probeOk = true;
      const ecsJson = (await ecsRes.json().catch(() => null)) as {
        data?: { agent_count?: number };
        agent_count?: number;
      } | null;
      activeTasks = ecsJson?.data?.agent_count ?? ecsJson?.agent_count ?? 0;
    }

    let hotUpdate: Record<string, unknown> | null = null;
    if (huRes && huRes.ok) {
      const huJson = (await huRes.json().catch(() => null)) as {
        data?: Record<string, unknown>;
      } | null;
      hotUpdate = huJson?.data ?? (huJson as Record<string, unknown> | null);
    }
    return { probeOk, activeTasks, hotUpdate };
  } catch {
    return { probeOk: false, activeTasks: 0, hotUpdate: null };
  }
}

function resolveBindOrigin(installRoot: string): string {
  const dotEnv = parseDotEnvFile(path.join(installRoot, ".env.local"));
  const bindAddr = dotEnv.STAR_API_REST_BIND_ADDR || process.env.STAR_API_REST_BIND_ADDR || "127.0.0.1:8081";
  const normalized = bindAddr.replace(/^0\.0\.0\.0(?=:)/, "127.0.0.1");
  return normalized.startsWith("http") ? normalized : `http://${normalized}`;
}

function isLocalAllowed(req?: NextRequest): boolean {
  if (process.env.VERCEL_ENV) return false;
  if (!req) return true;
  const host = req.headers.get("host")?.trim().toLowerCase() ?? "";
  if (host && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) {
    return false;
  }
  const origin = req.headers.get("origin")?.trim().toLowerCase();
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (!["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

function updateDotEnvKey(filePath: string, updates: Record<string, string>): void {
  for (const [k, v] of Object.entries(updates)) {
    if (/[\r\n\0]/.test(k) || /[\r\n\0]/.test(v)) {
      throw new Error("INVALID_ENV_CONTROL_CHAR");
    }
  }
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const existingLines = fs.existsSync(filePath)
    ? fs.readFileSync(filePath, "utf8").split(/\r?\n/)
    : [];
  const remaining = new Map(Object.entries(updates));
  const seenKeys = new Set<string>();
  const nextLines: string[] = [];
  for (const line of existingLines) {
    const m = line.match(/^\s*([^#\s=]+)\s*=/);
    if (m && Object.prototype.hasOwnProperty.call(updates, m[1])) {
      const key = m[1];
      if (seenKeys.has(key)) {
        continue; // Drop duplicate keys so later lines cannot override the update
      }
      seenKeys.add(key);
      nextLines.push(`${key}=${updates[key]}`);
      remaining.delete(key);
    } else {
      nextLines.push(line);
    }
  }
  for (const [k, v] of remaining.entries()) {
    nextLines.push(`${k}=${v}`);
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, `${nextLines.filter((l, i, arr) => i < arr.length - 1 || l !== "").join("\n")}\n`, "utf8");
  fs.renameSync(tmpPath, filePath);
}

let adminMutationQueue: Promise<void> = Promise.resolve();

function withAdminLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = adminMutationQueue.catch(() => undefined).then(fn);
  adminMutationQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function stopManagedBackend(): Promise<string> {
  const managed = getManagedState();
  const child = managed.child;
  if (child && child.exitCode === null) {
    const pid = managed.pid;
    const exited = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 2_000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    child.kill();
    await exited;
    if (managed.child === child) {
      managed.child = null;
      managed.pid = null;
    }
    appendLog(`已发送停止信号 (PID ${pid ?? "unknown"})`);
    return `已停止托管进程 (PID ${pid ?? "unknown"})`;
  }
  return "当前无运行中的托管后端进程";
}

async function startManagedBackend(installRoot: string): Promise<{ ok: boolean; detail: string }> {
  const managed = getManagedState();
  if (managed.child && managed.child.exitCode === null) {
    return { ok: true, detail: `本地后端已在运行 (PID ${managed.pid})` };
  }
  const launcher = path.join(installRoot, "start-local-backend.ps1");
  const binary = path.join(installRoot, "star-api-rest.exe");
  if (!fs.existsSync(launcher) && !fs.existsSync(binary)) {
    return { ok: false, detail: `未在 ${installRoot} 找到 start-local-backend.ps1 或 star-api-rest.exe` };
  }

  const envMap = loadMergedEnv(installRoot);
  const bind = resolveBindTarget(envMap);
  const child = fs.existsSync(launcher)
    ? spawn(
        "powershell",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          launcher,
          "-GenerateDevKeys",
          "-BindHost",
          bind.host,
          "-Port",
          String(bind.port),
        ],
        { cwd: installRoot, windowsHide: true },
      )
    : spawn(binary, [], {
        cwd: installRoot,
        windowsHide: true,
        env: { ...process.env, ...envMap, STAR_LOCAL_INSTALL_ROOT: installRoot },
      });

  managed.child = child;
  managed.pid = child.pid ?? null;
  managed.startedAt = new Date().toISOString();
  managed.lastExitCode = null;
  appendLog(`启动本地后端 (PID ${child.pid ?? "unknown"}, target=${bind.origin})`);

  child.stdout?.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString("utf8").split(/\r?\n/)) {
      if (line.trim()) appendLog(line.trim());
    }
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString("utf8").split(/\r?\n/)) {
      if (line.trim()) appendLog(`[stderr] ${line.trim()}`);
    }
  });
  child.on("exit", (code) => {
    if (managed.child === child) {
      managed.lastExitCode = code;
      managed.child = null;
      managed.pid = null;
    }
    appendLog(`本地后端进程退出 (exitCode=${code ?? "null"})`);
  });

  // 短暂等待 800ms 捕获快速失败（例如缺环境变量）
  await new Promise((r) => setTimeout(r, 800));
  if (managed.child === null && managed.lastExitCode && managed.lastExitCode !== 0) {
    return { ok: false, detail: `进程启动后立即退出 (exitCode=${managed.lastExitCode})，请查看实时日志` };
  }
  return { ok: true, detail: `已发起本地后端启动 (PID ${child.pid ?? "unknown"})` };
}

export async function GET(req?: NextRequest) {
  if (!isLocalAllowed(req)) {
    return NextResponse.json(
      { error: "LOCAL_ONLY", message: "本地后端管理后台仅限本地开发环境使用" },
      { status: 403 },
    );
  }
  const snapshot = await buildSnapshot();
  return NextResponse.json(snapshot, { status: 200 });
}

export async function POST(req: NextRequest) {
  if (!isLocalAllowed(req)) {
    return NextResponse.json(
      { error: "LOCAL_ONLY", message: "本地后端管理后台仅限本地开发环境使用" },
      { status: 403 },
    );
  }
  const ct = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (!ct.includes("application/json")) {
    return NextResponse.json(
      { error: "INVALID_CONTENT_TYPE", message: "Content-Type 必须为 application/json" },
      { status: 415 },
    );
  }

  const body = (await req.json().catch(() => null)) as {
    action?: string;
    databaseUrl?: string;
    googleClientId?: string;
    bindAddr?: string;
    force?: boolean;
    version?: string;
    sha256?: string;
    stagedPath?: string;
    manifestUrl?: unknown;
    manifest?: unknown;
  } | null;

  const action = body?.action?.trim();
  if (!action) {
    return NextResponse.json({ error: "INVALID_ACTION", message: "缺少 action 参数" }, { status: 400 });
  }

  const installRoot = resolveInstallRoot();

  return withAdminLock(async () => {
    if (action === "start") {
    const res = await startManagedBackend(installRoot);
    appendAudit("start", res.ok ? "ok" : "error", res.detail);
    const snapshot = await buildSnapshot();
    return NextResponse.json({ ok: res.ok, message: res.detail, snapshot }, { status: res.ok ? 200 : 500 });
  }

  if (action === "stop") {
    const detail = await stopManagedBackend();
    appendAudit("stop", "ok", detail);
    const snapshot = await buildSnapshot();
    return NextResponse.json({ ok: true, message: detail, snapshot }, { status: 200 });
  }

  if (action === "restart") {
    const origin = resolveBindOrigin(installRoot);
    const { activeTasks } = await probeRuntimeHotUpdate(origin);
    if (activeTasks > 0 && !body?.force) {
      appendAudit("restart", "error", `延迟重启：仍有 ${activeTasks} 个 Runtime 任务运行中`);
      const snapshot = await buildSnapshot();
      return NextResponse.json(
        {
          ok: false,
          deferred: true,
          error: "UPDATE_DEFERRED_ACTIVE_TASKS",
          activeTasks,
          message: `当前仍有 ${activeTasks} 个 Runtime 任务运行中，已延迟重启以免打断任务（可传入 force=true 强制优雅排空）`,
          snapshot,
        },
        { status: 409 },
      );
    }
    await stopManagedBackend();
    const res = await startManagedBackend(installRoot);
    appendAudit("restart", res.ok ? "ok" : "error", res.detail);
    const snapshot = await buildSnapshot();
    return NextResponse.json({ ok: res.ok, message: res.detail, snapshot }, { status: res.ok ? 200 : 500 });
  }

  if (action === "hot-update-check") {
    let manifestCheck: ManifestCheckResult | null = null;
    const hasManifestUrl = body?.manifestUrl !== undefined && body?.manifestUrl !== null;
    const hasInlineManifest = body?.manifest !== undefined && body?.manifest !== null;

    if (hasManifestUrl) {
      const urlValidation = validateManifestUrl(body?.manifestUrl);
      if (!urlValidation.ok) {
        appendAudit("hot-update-check", "error", urlValidation.error);
        return NextResponse.json(
          {
            ok: false,
            error: "INVALID_MANIFEST_URL",
            message: urlValidation.error,
            manifestCheck: {
              valid: false,
              version: null,
              sha256: null,
              artifactUrl: null,
              error: urlValidation.error,
            },
          },
          { status: 400 },
        );
      }
      manifestCheck = await fetchAndValidateManifest(urlValidation.url);
    } else if (hasInlineManifest) {
      manifestCheck = validateHotUpdateManifestPayload(body?.manifest);
    }

    const origin = resolveBindOrigin(installRoot);
    const { activeTasks, hotUpdate } = await probeRuntimeHotUpdate(origin);
    const snapshot = await buildSnapshot();
    return NextResponse.json(
      { ok: true, activeTasks, hotUpdate, manifestCheck, snapshot },
      { status: 200 },
    );
  }

  if (action === "hot-update-stage") {
    const version = body?.version?.trim() || "";
    const sha256 = body?.sha256?.trim() || "";
    const stagedPath = body?.stagedPath?.trim() || `.star-update-staging/star-${version}.exe`;
    if (!version || !/^[a-fA-F0-9]{64}$/.test(sha256)) {
      return NextResponse.json(
        { error: "INVALID_HOT_UPDATE_INPUT", message: "version 与 64 位 hex sha256 为必填项" },
        { status: 400 },
      );
    }
    const origin = resolveBindOrigin(installRoot);
    const res = await fetch(`${origin}/api/v1/runtime/hot-update/stage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version, sha256, staged_path: stagedPath }),
    }).catch(() => null);
    const payload = res ? await res.json().catch(() => null) : null;
    appendAudit("hot-update-stage", res?.ok ? "ok" : "error", `staged ${version}`);
    return NextResponse.json(
      { ok: Boolean(res?.ok), data: payload, message: `已暂存版本 ${version}` },
      { status: res?.status ?? 502 },
    );
  }

  if (action === "hot-update-apply") {
    const origin = resolveBindOrigin(installRoot);
    const { probeOk, activeTasks, hotUpdate } = await probeRuntimeHotUpdate(origin);
    const managed = getManagedState();
    const managedRunning = Boolean(managed.child && managed.child.exitCode === null);
    if (managedRunning && !probeOk && !body?.force) {
      return NextResponse.json(
        {
          ok: false,
          deferred: true,
          error: "RUNTIME_PROBE_UNAVAILABLE",
          message: "运行中后端任务状态探测失败，已拒绝无强制热更新以免打断任务",
        },
        { status: 503 },
      );
    }
    if (activeTasks > 0 && !body?.force) {
      appendAudit("hot-update-apply", "error", `延迟热更新：仍有 ${activeTasks} 个 Runtime 任务运行中`);
      return NextResponse.json(
        {
          ok: false,
          deferred: true,
          error: "UPDATE_DEFERRED_ACTIVE_TASKS",
          activeTasks,
          message: `热更新已暂存，当前仍有 ${activeTasks} 个 Runtime 任务运行中，将在任务完成后自动热更新`,
        },
        { status: 409 },
      );
    }

    // Atomic binary swap with .bak backup & health-verified rollback
    const exeName = process.platform === "win32" ? "star-api-rest.exe" : "star-api-rest";
    const rootBin = path.join(installRoot, exeName);
    const releaseBin = path.join(installRoot, "target", "release", exeName);
    const liveBin = fs.existsSync(rootBin) ? rootBin : releaseBin;
    const stagingDir = path.resolve(installRoot, ".star-update-staging");
    const candidateStaged = body?.stagedPath?.trim()
      ? path.resolve(installRoot, body.stagedPath.trim())
      : path.join(stagingDir, exeName);
    const relStaged = path.relative(stagingDir, candidateStaged);
    if (
      !relStaged ||
      relStaged.startsWith("..") ||
      path.isAbsolute(relStaged) ||
      candidateStaged.includes("\0")
    ) {
      return NextResponse.json(
        { error: "INVALID_STAGING_PATH", message: "stagedPath 必须为 .star-update-staging 目录内的文件" },
        { status: 400 },
      );
    }
    const stagedBin = candidateStaged;
    const backupBin = `${liveBin}.bak`;

    if (fs.existsSync(stagedBin) && !fs.lstatSync(stagedBin).isSymbolicLink() && fs.existsSync(liveBin)) {
      const stagedState = (hotUpdate as { state?: { sha256?: string } } | null)?.state;
      if (stagedState?.sha256 && /^[a-f0-9]{64}$/i.test(stagedState.sha256)) {
        const actualSha = crypto.createHash("sha256").update(fs.readFileSync(stagedBin)).digest("hex");
        if (actualSha.toLowerCase() !== stagedState.sha256.toLowerCase()) {
          return NextResponse.json(
            { error: "SHA256_MISMATCH", message: "暂存二进制文件 SHA-256 校验不匹配，已中止热更新" },
            { status: 400 },
          );
        }
      }
      fs.copyFileSync(liveBin, backupBin);
      await stopManagedBackend();
      fs.renameSync(stagedBin, liveBin);
    } else {
      await stopManagedBackend();
    }

    const started = await startManagedBackend(installRoot);
    if (!started.ok && fs.existsSync(backupBin)) {
      fs.renameSync(backupBin, liveBin);
      await startManagedBackend(installRoot);
      appendAudit("hot-update-rollback", "error", `热更新失败已自动回滚: ${started.detail}`);
      return NextResponse.json(
        { ok: false, rolledBack: true, message: `热更新启动失败，已回滚上一版本: ${started.detail}` },
        { status: 500 },
      );
    }
    appendAudit("hot-update-apply", started.ok ? "ok" : "error", started.detail);
    const snapshot = await buildSnapshot();
    return NextResponse.json({ ok: started.ok, message: started.detail, snapshot }, { status: started.ok ? 200 : 500 });
  }

  if (action === "update-config") {
    const updates: Record<string, string> = {};
    if (typeof body?.databaseUrl === "string" && body.databaseUrl.trim()) {
      const candidate = body.databaseUrl.trim();
      if (/[\r\n\0]/.test(candidate) || !/^postgres(ql)?:\/\//i.test(candidate)) {
        appendAudit("update-config", "error", "DATABASE_URL 格式非法");
        return NextResponse.json(
          { error: "INVALID_DATABASE_URL", message: "DATABASE_URL 必须为合法的 postgres:// 或 postgresql:// URL" },
          { status: 400 },
        );
      }
      updates.DATABASE_URL = candidate;
    }
    if (typeof body?.googleClientId === "string" && body.googleClientId.trim()) {
      const gid = body.googleClientId.trim();
      if (/[\r\n\0]/.test(gid)) {
        return NextResponse.json(
          { error: "INVALID_GOOGLE_CLIENT_ID", message: "GOOGLE_CLIENT_ID 不得包含控制字符" },
          { status: 400 },
        );
      }
      updates.GOOGLE_CLIENT_ID = gid;
    }
    if (typeof body?.bindAddr === "string" && body.bindAddr.trim()) {
      const candidate = body.bindAddr.trim();
      const portMatch = candidate.match(/^(?:127\.0\.0\.1|localhost):(\d{1,5})$/);
      const portNum = portMatch ? Number(portMatch[1]) : 0;
      if (!portMatch || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
        appendAudit("update-config", "error", "bindAddr 非法");
        return NextResponse.json(
          { error: "INVALID_BIND_ADDR", message: "绑定地址必须为 127.0.0.1:<port> 或 localhost:<port>" },
          { status: 400 },
        );
      }
      updates.STAR_API_REST_BIND_ADDR = candidate;
    }
    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "EMPTY_UPDATE", message: "请至少填写一项要更新的配置" },
        { status: 400 },
      );
    }
    const envPath = path.join(installRoot, ".env.local");
    updateDotEnvKey(envPath, updates);
    const updatedKeys = Object.keys(updates).join(", ");
    appendLog(`已更新 ${envPath} 配置项: ${updatedKeys}`);
    appendAudit("update-config", "ok", `已更新配置项: ${updatedKeys}`);
    const snapshot = await buildSnapshot();
    return NextResponse.json({ ok: true, message: `已保存配置 (${updatedKeys})`, snapshot }, { status: 200 });
  }

  return NextResponse.json({ error: "UNKNOWN_ACTION", message: `不支持的操作: ${action}` }, { status: 400 });
  });
}
