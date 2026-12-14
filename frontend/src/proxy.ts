/*
@cypher schema=1 source_sha256=1307ede6b1e4839e28f0fc6517dec4fee7352266ed16967ce09a318f1b95e191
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

const MOBILE_UA =
  /Android|iPhone|iPad|iPod|Mobile Safari|Windows Phone|BlackBerry|Opera Mini|Kindle/i;

const SESSION_EXP_COOKIE = "star_auth_exp";
const PUBLIC_PATHS = new Set(["/login", "/invitations/accept", "/offline"]);

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/invitations/")) return true;
  return false;
}

export function hasValidSessionCookie(req: NextRequest, nowMs = Date.now()): boolean {
  const raw = req.cookies.get(SESSION_EXP_COOKIE)?.value;
  if (!raw) return false;
  const expMs = Number(raw);
  return Number.isFinite(expMs) && expMs > nowMs;
}

export function proxy(req: NextRequest) {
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
  const authed = hasValidSessionCookie(req);

  if (pathname === "/") {
    const dest = req.nextUrl.clone();
    dest.pathname = authed ? "/inbox" : "/login";
    dest.search = "";
    return NextResponse.redirect(dest, 307);
  }

  if (!isPublicPath(pathname) && !authed) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    const nextTarget = `${pathname}${req.nextUrl.search}`;
    loginUrl.search = "";
    loginUrl.searchParams.set("next", nextTarget);
    if (req.cookies.has(SESSION_EXP_COOKIE)) {
      loginUrl.searchParams.set("reason", "expired");
    }
    return NextResponse.redirect(loginUrl, 307);
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/((?!api|_next|static|physis|favicon.ico|sidebar-icon.png|.*\\..*).*)",
};
