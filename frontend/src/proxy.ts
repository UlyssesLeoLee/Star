/*
@cypher schema=1 source_sha256=68c7d05cbd613c123e6f9ee927109a4b786dc2f5d51e56c2892f7a3808118c6a
MERGE (self:File {path:"frontend/src/proxy.ts"})
MERGE (proxy:Symbol {id:"frontend/src/proxy.ts::proxy",kind:"function"})
MERGE (self)-[:DEFINES]->(proxy)
@endcypher
*/
// =====================================================================
// proxy.ts (Next 16 middleware) — 移动端 UA 检测 (per 2026-11-14 用户发令:
//   "手机访问时应该打开 flutter 版本的页面; flutter 版将来也用于小程序和 app")
//
//   移动 UA (Android/iPhone/iPad) → 301 到 Flutter Web 版
//   目标地址: 环境变量 STAR_FLUTTER_WEB_URL (未配置时放行, 继续 PWA 布局)
//   豁免: 显式 ?web=1 参数 (手机用户强制看 Web 版)
// =====================================================================

import { NextRequest, NextResponse } from "next/server";
import {
  hasValidSessionExp,
  isPublicAuthPath,
  SESSION_EXP_COOKIE,
} from "@/lib/authCookie";

const MOBILE_UA =
  /Android|iPhone|iPad|iPod|Mobile Safari|Windows Phone|BlackBerry|Opera Mini|Kindle/i;

function decodeBase64UrlBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodePemSpkiBytes(pem: string): Uint8Array {
  const b64 = pem
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, "")
    .replace(/-----END [A-Z0-9 ]+-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function verifyEdgeSessionJwt(
  rawJwt: string | undefined,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!rawJwt || rawJwt.length > 8192) return false;
  const parts = rawJwt.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return false;
  try {
    const header = JSON.parse(
      new TextDecoder().decode(decodeBase64UrlBytes(parts[0])),
    ) as { alg?: string };
    if (header.alg !== "HS256" && header.alg !== "RS256") return false;

    const payload = JSON.parse(
      new TextDecoder().decode(decodeBase64UrlBytes(parts[1])),
    ) as {
      exp?: number;
      nbf?: number;
      sub?: string;
      user_id?: string;
    };
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return false;
    if (payload.exp * 1000 <= nowMs) return false;
    if (typeof payload.nbf === "number" && payload.nbf * 1000 > nowMs + 30_000) return false;
    if (!(payload.user_id || payload.sub)) return false;

    // Cryptographically verify HS256 / RS256 JWT signatures at the Edge using Web Crypto SubtleCrypto
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
      const sigBytes = decodeBase64UrlBytes(parts[2]);

      if (header.alg === "HS256") {
        const secret = process.env.STAR_SESSION_SECRET?.trim();
        if (secret) {
          const key = await crypto.subtle.importKey(
            "raw",
            new TextEncoder().encode(secret),
            { name: "HMAC", hash: "SHA-256" },
            false,
            ["verify"],
          );
          const valid = await crypto.subtle.verify(
            "HMAC",
            key,
            sigBytes.buffer as ArrayBuffer,
            signingInput,
          );
          if (!valid) return false;
        } else if (process.env.NODE_ENV === "production") {
          return false;
        }
      } else if (header.alg === "RS256") {
        const pem = process.env.JWT_PUBLIC_KEY_PEM?.trim();
        if (pem) {
          const spki = decodePemSpkiBytes(pem);
          const key = await crypto.subtle.importKey(
            "spki",
            spki.buffer as ArrayBuffer,
            { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
            false,
            ["verify"],
          );
          const valid = await crypto.subtle.verify(
            "RSASSA-PKCS1-v1_5",
            key,
            sigBytes.buffer as ArrayBuffer,
            signingInput,
          );
          if (!valid) return false;
        } else if (process.env.NODE_ENV === "production") {
          return false;
        }
      }
    }

    return true;
  } catch {
    return false;
  }
}

export async function proxy(req: NextRequest) {
  const ua = req.headers.get("user-agent") ?? "";
  const flutterUrl = process.env.STAR_FLUTTER_WEB_URL;
  const forceWeb = req.nextUrl.searchParams.get("web") === "1";

  if (flutterUrl && !forceWeb && MOBILE_UA.test(ua)) {
    // 保留当前路径 (Flutter 版按同路由渲染)
    const target = new URL(flutterUrl);
    const path = req.nextUrl.pathname;
    if (path !== "/") target.pathname = path;
    target.search = req.nextUrl.search;
    return NextResponse.redirect(target, 301);
  }

  const pathname = req.nextUrl.pathname;
  const sessionCookie = req.cookies.get("star_session")?.value?.trim();
  const strictEdgeAuth = process.env.STAR_STRICT_EDGE_AUTH === "1";
  // If HttpOnly star_session is present, cryptographically verify it (cannot be bypassed by client-writable star_auth_exp).
  const authed = sessionCookie
    ? await verifyEdgeSessionJwt(sessionCookie)
    : strictEdgeAuth
      ? false
      : hasValidSessionExp(req.cookies.get(SESSION_EXP_COOKIE)?.value);

  if (pathname === "/") {
    const dest = req.nextUrl.clone();
    dest.pathname = authed ? "/inbox" : "/login";
    dest.search = "";
    return NextResponse.redirect(dest, 307);
  }

  if (/^\/scripts\/[A-Za-z0-9_.-]+\.(?:ps1|sh)$/.test(pathname)) {
    return NextResponse.next();
  }

  if (!isPublicAuthPath(pathname) && !authed) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    const nextTarget = `${pathname}${req.nextUrl.search}`;
    loginUrl.search = "";
    loginUrl.searchParams.set("next", nextTarget);
    if (req.cookies.has(SESSION_EXP_COOKIE) || Boolean(sessionCookie)) {
      loginUrl.searchParams.set("reason", "expired");
    }
    return NextResponse.redirect(loginUrl, 307);
  }

  const res = NextResponse.next();
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  return res;
}

export const config = {
  matcher:
    "/((?!api|_next|static|scripts|physis|favicon\\.ico|sidebar-icon\\.png|[^/]+\\.(?:css|js|map|png|jpg|jpeg|gif|svg|ico|webp|woff2?|json|webmanifest)$).*)",
};
