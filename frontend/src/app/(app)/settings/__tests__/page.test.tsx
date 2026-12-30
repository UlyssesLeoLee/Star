/*
@cypher schema=1 source_sha256=fec7c88cad5b5f9d66a25383a9c4ce709e62f11d46a4bb19567f2778b0499b5c
MERGE (self:File {path:"frontend/src/app/(app)/settings/__tests__/page.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/(app)/settings/__tests__/page.test.tsx::SettingsPage query tab routing",kind:"suite"})
MERGE (page:Symbol {id:"frontend/src/app/(app)/settings/page.tsx::SettingsPage",kind:"component"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (self)-[:IMPORTS]->(page)
MERGE (suite)-[:TESTS]->(page)
@endcypher
*/

import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import * as seed from "@/lib/seed";
import { useStore } from "@/lib/store";
import SettingsPage from "../page";

describe("SettingsPage query tab routing", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/settings");
    useStore.setState({
      identities: seed.identities,
      tenants: seed.tenants,
      projects: seed.projects,
      permissionRules: seed.permissionRules,
      permissionSchemes: seed.permissionSchemes,
      auditEvents: seed.auditEvents,
      notifications: seed.notifications,
      localRuntimes: seed.localRuntimes,
      savedSearches: seed.savedSearches,
      integrations: seed.integrations,
    });
  });

  it("defaults to MCP panel when no ?tab= query is provided", () => {
    render(<SettingsPage />);
    expect(screen.getByTestId("mcp-servers-panel")).toBeInTheDocument();
  });

  it("maps redirected ?tab=permissions to the permissions panel instead of MCP", async () => {
    window.history.replaceState({}, "", "/settings?tab=permissions");
    render(<SettingsPage />);
    await waitFor(() => {
      expect(screen.getByTestId("settings-permission-panel")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("mcp-servers-panel")).not.toBeInTheDocument();
    expect(screen.getByTestId("settings-nav-permission").className).toContain("text-accent");
  });

  it("maps redirected ?tab=members to the identity panel instead of MCP", async () => {
    window.history.replaceState({}, "", "/settings?tab=members");
    render(<SettingsPage />);
    await waitFor(() => {
      expect(screen.getByTestId("settings-identity-panel")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("mcp-servers-panel")).not.toBeInTheDocument();
    expect(screen.getByTestId("settings-nav-identity").className).toContain("text-accent");
  });

  it("maps redirected ?tab=workspace to the tenant panel instead of MCP", async () => {
    window.history.replaceState({}, "", "/settings?tab=workspace");
    render(<SettingsPage />);
    await waitFor(() => {
      expect(screen.getByTestId("settings-tenant-panel")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("mcp-servers-panel")).not.toBeInTheDocument();
    expect(screen.getByTestId("settings-nav-tenant").className).toContain("text-accent");
  });

  it("maps redirected ?tab=integrations to the integrations/plugins panel instead of MCP", async () => {
    window.history.replaceState({}, "", "/settings?tab=integrations");
    render(<SettingsPage />);
    await waitFor(() => {
      expect(screen.getByTestId("settings-integration-panels")).toBeInTheDocument();
      expect(screen.getByTestId("settings-plugins-panel")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("mcp-servers-panel")).not.toBeInTheDocument();
    expect(screen.getByTestId("settings-nav-plugins").className).toContain("text-accent");
  });

  it("maps ?tab=providers, ?tab=apikeys, and ?tab=credentials to the ProvidersSettingsPanel", async () => {
    for (const tab of ["providers", "apikeys", "credentials"]) {
      window.history.replaceState({}, "", `/settings?tab=${tab}`);
      const { unmount } = render(<SettingsPage />);
      await waitFor(() => {
        expect(screen.getByTestId("settings-providers-panel")).toBeInTheDocument();
      });
      expect(screen.getByTestId("settings-nav-providers").className).toContain("text-accent");
      unmount();
    }
  });
});
