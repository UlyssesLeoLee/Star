/*
@cypher schema=1 source_sha256=4088ec13f968b97c1645c266570c507c81d97ba633a95fa534f870b662508cd4
MERGE (self:File {path:"frontend/src/components/auth/AuthGate.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/auth/AuthGate.test.tsx::AuthGate",kind:"suite"})
MERGE (gate:File {path:"frontend/src/components/auth/AuthGate.tsx"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(gate)
MERGE (suite)-[:TESTS]->(gate)
@endcypher
*/

import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGate } from "./AuthGate";
import { clearSession, setSessionToken } from "@/lib/auth";

const navMocks = vi.hoisted(() => ({
  pathname: "/inbox",
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navMocks.pathname,
  useRouter: () => ({ replace: navMocks.replace }),
}));

function makeFutureJwt(): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = btoa(
    JSON.stringify({
      sub: "usr-1",
      iss: "star",
      aud: "star-web",
      exp: Math.floor((Date.now() + 3600_000) / 1000),
      iat: Math.floor(Date.now() / 1000),
      tenant_id: "ten-1",
      user_id: "usr-1",
      roles: ["member"],
      scope: "read write",
    }),
  );
  return `${header}.${payload}.sig`;
}

describe("AuthGate", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearSession();
    navMocks.pathname = "/inbox";
    navMocks.replace.mockReset();
  });

  it("blocks protected children and redirects to /login when unauthenticated", async () => {
    render(
      <AuthGate>
        <div data-testid="secret-app">Protected Content</div>
      </AuthGate>,
    );
    expect(screen.queryByTestId("secret-app")).toBeNull();
    expect(screen.getByTestId("auth-gate-checking")).toBeInTheDocument();
    await waitFor(() => {
      expect(navMocks.replace).toHaveBeenCalledWith("/login?next=%2Finbox");
    });
  });

  it("renders protected children when valid session exists", async () => {
    setSessionToken(makeFutureJwt(), { autoLogin: true, retentionDays: 7 });
    render(
      <AuthGate>
        <div data-testid="secret-app">Protected Content</div>
      </AuthGate>,
    );
    expect(await screen.findByTestId("secret-app")).toBeInTheDocument();
    expect(navMocks.replace).not.toHaveBeenCalled();
  });

  it("allows /login without redirecting", () => {
    navMocks.pathname = "/login";
    render(
      <AuthGate publicFallback={<div data-testid="login-view">Login</div>}>
        <div data-testid="secret-app">Protected Content</div>
      </AuthGate>,
    );
    expect(screen.getByTestId("login-view")).toBeInTheDocument();
    expect(navMocks.replace).not.toHaveBeenCalled();
  });
});
