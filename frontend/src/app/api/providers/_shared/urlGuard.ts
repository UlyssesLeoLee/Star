const BLOCKED_EXACT_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.goog",
  "metadata",
  "0.0.0.0",
]);

function isPrivateOrReservedIpv4(a: number, b: number): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function parseIpv4Octets(hostname: string): [number, number, number, number] | null {
  // Reject integer / hex / octal single-number or partial-dotted IPv4 literals
  if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname)) {
    const value = Number(hostname);
    if (!Number.isFinite(value) || value < 0 || value > 0xffffffff) return null;
    return [
      (value >>> 24) & 0xff,
      (value >>> 16) & 0xff,
      (value >>> 8) & 0xff,
      value & 0xff,
    ];
  }

  const parts = hostname.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(?:0x[0-9a-f]+|\d+)$/i.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    octets.push(n);
  }
  return [octets[0], octets[1], octets[2], octets[3]];
}

function isBlockedIpv6(rawHost: string): boolean {
  const host = rawHost.startsWith("[") && rawHost.endsWith("]")
    ? rawHost.slice(1, -1)
    : rawHost;
  if (!host.includes(":")) return false;

  const lower = host.toLowerCase();
  if (lower === "::" || lower === "::1" || lower === "0:0:0:0:0:0:0:1" || lower === "0:0:0:0:0:0:0:0") {
    return true;
  }
  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  const mappedPrefix = "::ffff:";
  if (lower.startsWith(mappedPrefix)) {
    const tail = lower.slice(mappedPrefix.length);
    const octets = parseIpv4Octets(tail);
    if (octets) return isPrivateOrReservedIpv4(octets[0], octets[1]);
    return true;
  }
  // Link-local fe80::/10 or Unique Local fc00::/7
  if (/^fe[89ab][0-9a-f]*:/i.test(lower)) return true;
  if (/^f[cd][0-9a-f]{0,2}:/i.test(lower)) return true;
  return false;
}

export type OutboundUrlValidation =
  | { ok: true; url: URL }
  | { ok: false; error: "INVALID_BASE_URL" | "BLOCKED_HOST"; message: string };

/**
 * Validates an outbound LLM/OAuth URL per docs/security-design.md §6.7:
 * - HTTPS only (rejects http:// and non-http schemes)
 * - Blocks localhost, loopback, private RFC1918, CGNAT, link-local/metadata,
 *   IPv6 private/loopback/mapped addresses, and obfuscated IPv4 literals.
 */
export function validateOutboundHttpsUrl(rawUrl: string | undefined | null): OutboundUrlValidation {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "INVALID_BASE_URL",
      message: "Base URL 不能为空且必须以 https:// 开头",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: "INVALID_BASE_URL",
      message: "Base URL 格式无效",
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "INVALID_BASE_URL",
      message: "出于安全策略，Base URL 必须使用 https:// 协议",
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_EXACT_HOSTS.has(host) ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return {
      ok: false,
      error: "BLOCKED_HOST",
      message: "不允许访问本地、内网或云元数据地址",
    };
  }

  if (isBlockedIpv6(host)) {
    return {
      ok: false,
      error: "BLOCKED_HOST",
      message: "不允许访问本地、内网或受限 IPv6 地址",
    };
  }

  const octets = parseIpv4Octets(host);
  if (octets && isPrivateOrReservedIpv4(octets[0], octets[1])) {
    return {
      ok: false,
      error: "BLOCKED_HOST",
      message: "不允许访问私有网络或云元数据 IP 地址",
    };
  }

  return { ok: true, url: parsed };
}
