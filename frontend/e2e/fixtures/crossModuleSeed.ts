import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { BrowserContext } from "@playwright/test";

export const FRONTEND_URL = process.env.STAR_E2E_FRONTEND_URL ?? "http://127.0.0.1:3001";
export const BACKEND_URL = process.env.STAR_LOCAL_BACKEND_URL ?? "http://127.0.0.1:8081";

export const CROSS_MODULE_CONTEXT = {
  projectId: "prj-physis",
  laneId: "lane-002",
  worktreeId: "wt-integration-001",
  branch: "feat/cross-module-e2e",
};

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function loadDevPrivateKeyPem(): string {
  const candidates = [
    path.resolve(process.cwd(), "..", ".star-local", "jwt", "private.pem"),
    "D:\\StarBackend\\.star-local\\jwt\\private.pem",
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, "utf8");
    }
  }
  throw new Error("Missing dev private.pem for cross-module integration tests");
}

export function createCrossModuleJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64Url(
    JSON.stringify({
      sub: "usr-integration-e2e",
      iss: "https://api.star.local",
      aud: "star-api-rest",
      exp: now + 3600,
      iat: now,
      nbf: now - 5,
      jti: crypto.randomUUID(),
      tenant_id: "00000000-0000-0000-0000-000000000001",
      user_id: "usr-integration-e2e",
      roles: ["owner"],
      scope: "read write admin",
      email: "integration@star.local",
      auth_provider: "google",
    }),
  );
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  const sig = base64Url(signer.sign(loadDevPrivateKeyPem()));
  return `${header}.${payload}.${sig}`;
}

export async function seedCrossModuleSession(
  context: BrowserContext,
  url: string,
  options?: { useLocalBackend?: boolean; theme?: string },
): Promise<void> {
  const token = createCrossModuleJwt();
  const parsed = new URL(url);
  const expMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
  await context.addCookies([
    {
      name: "star_auth_exp",
      value: String(expMs),
      domain: parsed.hostname,
      path: "/",
      httpOnly: false,
      sameSite: "Lax",
    },
  ]);

  await context.addInitScript(
    ({ tok, exp, useLocal, theme, ctx }) => {
      window.localStorage.setItem("star:onboarding-completed", "true");
      window.localStorage.setItem("star.access_token", tok);
      window.localStorage.setItem(
        "star.auth.auto_login",
        JSON.stringify({ enabled: true, retentionDays: 7, expiresAtMs: exp }),
      );
      window.localStorage.setItem(
        "star.backend.target.v1",
        JSON.stringify({
          mode: useLocal ? "local" : "cloud",
          localOrigin: "http://127.0.0.1:8081",
          installPath: "D:\\StarBackend",
        }),
      );
      if (theme) {
        window.localStorage.setItem("star-theme", theme);
      }
      window.localStorage.setItem(
        "star-nav-store:v2",
        JSON.stringify({
          state: {
            selectedProjectId: ctx.projectId,
            selectedLaneId: ctx.laneId,
            selectedWorktreeId: ctx.worktreeId,
            selectedBranch: ctx.branch,
          },
          version: 10,
        }),
      );
    },
    {
      tok: token,
      exp: expMs,
      useLocal: Boolean(options?.useLocalBackend),
      theme: options?.theme ?? "",
      ctx: CROSS_MODULE_CONTEXT,
    },
  );

  await context.route("**/api/v1/admin/status", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        server_time: new Date().toISOString(),
        version: "0.1.0-e2e",
        admin: { is_platform_operator: true, google_client_configured: true },
        auth: { provider: "google", issuer: "https://api.star.local", audience: "star-api-rest", token_ttl_seconds: 3600 },
      }),
    }),
  );

  await context.route("**/api/v1/auth/memberships", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            membership_id: "mem-e2e-001",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            tenant_kind: "team",
            tenant_name: "Star Integration Team",
            user_id: "usr-integration-e2e",
            role: "owner",
            generation: 1,
            email: "integration@star.local",
            display_name: "Integration Owner",
          },
        ],
      }),
    }),
  );

  await context.route("**/api/v1/auth/tenants", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        team_creation_enabled: true,
        items: [
          {
            membership_id: "mem-e2e-001",
            tenant_id: "00000000-0000-0000-0000-000000000001",
            tenant_kind: "team",
            tenant_name: "Star Integration Team",
            user_id: "usr-integration-e2e",
            role: "owner",
            generation: 1,
            email: "integration@star.local",
            display_name: "Integration Owner",
          },
        ],
      }),
    }),
  );
}
