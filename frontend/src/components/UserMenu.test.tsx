/*
@cypher schema=1 source_sha256=81ceb7fbbe645e5d18a0ef816ddbe8f276ce872942039c1ddc3f8d07e19381e3
MERGE (self:File {path:"frontend/src/components/UserMenu.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/components/UserMenu.test.tsx::UserMenu navigation tests",kind:"suite"})
MERGE (stayCase:Symbol {id:"frontend/src/components/UserMenu.test.tsx::keeps the menu open when dirty-draft navigation is canceled case",kind:"test"})
MERGE (draft:Symbol {id:"frontend/src/components/UserMenu.test.tsx::DirtyDraft",kind:"component"})
MERGE (menu:Symbol {id:"frontend/src/components/UserMenu.tsx::UserMenu",kind:"component"})
MERGE (guard:Symbol {id:"frontend/src/lib/navigation/UnsavedNavigationGuard.tsx::UnsavedNavigationGuardProvider",kind:"component"})
MERGE (i18n:Symbol {id:"frontend/src/lib/i18n/I18nProvider.tsx::I18nProvider",kind:"component"})
MERGE (guardHook:Symbol {id:"frontend/src/lib/navigation/UnsavedNavigationGuard.tsx::useUnsavedNavigationGuard",kind:"function"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(menu)
MERGE (self)-[:IMPORTS]->(guard)
MERGE (self)-[:IMPORTS]->(i18n)
MERGE (self)-[:IMPORTS]->(guardHook)
MERGE (suite)-[:DEFINES]->(stayCase)
MERGE (suite)-[:DEFINES]->(draft)
MERGE (stayCase)-[:TESTS]->(menu)
MERGE (draft)-[:CALLS]->(guardHook)
@endcypher
*/
import { useEffect } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserMenu } from "@/components/UserMenu";
import { clearSession, setSessionToken } from "@/lib/auth";
import { I18nProvider } from "@/lib/i18n";
import {
  UnsavedNavigationGuardProvider,
  useUnsavedNavigationGuard,
} from "@/lib/navigation/UnsavedNavigationGuard";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (...args: unknown[]) => navigation.push(...args) }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, onNavigate, onClick, ...props }: any) => (
    <a
      href="#"
      data-destination={String(href)}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;

        // Model Next.js Link's client navigation without letting jsdom perform
        // a document navigation for an anchor element.
        event.preventDefault();
        let canceled = false;
        onNavigate?.({
          preventDefault: () => {
            canceled = true;
          },
        });
        if (!canceled) navigation.push(String(href));
      }}
    >
      {children}
    </a>
  ),
}));

function DirtyDraft() {
  const { registerUnsavedNavigationGuard } = useUnsavedNavigationGuard();
  useEffect(
    () => registerUnsavedNavigationGuard("Unsaved Hook policy draft"),
    [registerUnsavedNavigationGuard],
  );
  return null;
}

describe("UserMenu guarded navigation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearSession();
    navigation.push.mockReset();
    vi.spyOn(window, "confirm").mockReturnValue(false);
  });

  afterEach(() => {
    clearSession();
    cleanup();
    vi.restoreAllMocks();
  });

  it("keeps the menu open when dirty-draft navigation is canceled", () => {
    const confirm = vi.mocked(window.confirm);
    render(
      <I18nProvider initialLanguage="en">
        <UnsavedNavigationGuardProvider>
          <DirtyDraft />
          <UserMenu />
        </UnsavedNavigationGuardProvider>
      </I18nProvider>,
    );

    fireEvent.click(screen.getByTestId("user-avatar"));
    const menu = screen.getByRole("menu");
    const profileLink = menu.querySelector<HTMLAnchorElement>(
      '[data-destination="/settings?tab=profile"]',
    );
    expect(profileLink).not.toBeNull();

    fireEvent.click(profileLink!);
    expect(confirm).toHaveBeenCalledOnce();
    expect(navigation.push).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBe(menu);

    confirm.mockReturnValue(true);
    fireEvent.click(profileLink!);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(navigation.push).toHaveBeenCalledWith("/settings?tab=profile");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("displays authenticated super-admin identity, SUPER ADMIN badge, and /ops + /qa links instead of hardcoded Ulysses", () => {
    const hdr = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const now = Math.floor(Date.now() / 1000);
    const body = btoa(
      JSON.stringify({
        sub: "usr-lidian",
        user_id: "usr-lidian",
        email: "lidian727@gmail.com",
        auth_provider: "google",
        iss: "https://api.star.local",
        roles: ["tenant_admin"],
        platform_operator: false,
        exp: now + 3600,
      }),
    );
    setSessionToken(`${hdr}.${body}.sig`, { autoLogin: true });

    render(
      <I18nProvider initialLanguage="zh-CN">
        <UnsavedNavigationGuardProvider>
          <UserMenu />
        </UnsavedNavigationGuardProvider>
      </I18nProvider>,
    );

    fireEvent.click(screen.getByTestId("user-avatar"));
    const menu = screen.getByRole("menu");
    expect(menu).not.toHaveTextContent("ulysses@mavis.local");
    expect(screen.getByTestId("user-menu-email")).toHaveTextContent("lidian727@gmail.com");
    expect(screen.getByTestId("user-menu-role-badge")).toHaveTextContent("SUPER ADMIN");
    expect(screen.getByTestId("user-menu-ops")).toHaveTextContent("超级管理员后台 (Ops)");
    expect(screen.getByTestId("user-menu-qa")).toHaveAttribute("data-destination", "/qa");
  });
});
