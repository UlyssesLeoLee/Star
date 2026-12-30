import { describe, expect, it, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MATRIX_MODULES } from "@/lib/nav/registry";
import { SwarmOfficeCoEditPanel } from "./SwarmOfficeCoEditPanel";
import { useOfficeStore } from "@/lib/office/officeEngine";
import { useNemaStore } from "@/lib/nema/nemaStore";
import { useStore } from "@/lib/store";

describe("SwarmOfficeCoEditPanel & Office Matrix Entry", () => {
  beforeEach(() => {
    useNemaStore.setState({ nemaTasks: [] });
    useStore.setState({ workItems: [] });
    useOfficeStore.setState({ documents: [], activeDocId: "" });
    const proj = useStore.getState().addProject({ name: "A2A Office Swarm Test", key: "AOS" });
    useOfficeStore.getState().createDocument("writer", "蜂群协同测试文档", proj.id);
  });

  it("exposes 'office' as an addable navigation item in MATRIX_MODULES", () => {
    const officeMod = MATRIX_MODULES.find((m) => m.id === "office");
    expect(officeMod).toBeDefined();
    expect(officeMod?.href).toBe("/office");
  });

  it("allows swarm agents to co-edit an Office document and open a task card", async () => {
    render(<SwarmOfficeCoEditPanel compact />);

    const initialDoc = useOfficeStore.getState().documents[0];
    expect(initialDoc).toBeDefined();

    fireEvent.click(screen.getByTestId("swarm-office-coedit-btn"));

    await waitFor(() => {
      const updatedDoc = useOfficeStore
        .getState()
        .documents.find((d) => d.id === initialDoc.id);
      expect(updatedDoc?.content).toContain("Swarm ·");
    });

    fireEvent.click(screen.getByTestId("swarm-office-create-task-btn"));

    await waitFor(() => {
      const items = useStore.getState().workItems;
      expect(items.length).toBeGreaterThanOrEqual(1);
    });
  });
});
