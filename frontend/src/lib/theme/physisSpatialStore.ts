/*
@cypher schema=1 source_sha256=9448a5722f5e7c9b1e4bdf5c63ca1d781beec0c20e8b14e457e684a091de1c72
MERGE (self:File {path:"frontend/src/lib/theme/physisSpatialStore.ts"})
MERGE (graphTheory:File {path:"frontend/src/lib/graph3d/graphTheory.ts"})
MERGE (self)-[:IMPORTS]->(graphTheory)
@endcypher
*/
"use client";

import { create } from "zustand";
import type { SpatialViewMode, TopologyMode } from "@/lib/graph3d/graphTheory";

export type CameraSnapPreset = "iso" | "posX" | "posY" | "posZ" | "reset";

interface PhysisSpatialState {
  viewMode: SpatialViewMode;
  topologyMode: TopologyMode;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  lastClickedVector: string | null;
  autoOrbit: boolean;
  showModulesInGraph: boolean;
  cameraYaw: number;
  cameraPitch: number;
  cameraSnapRequest: { preset: CameraSnapPreset; nonce: number };
  commandFeedback: string | null;

  setViewMode: (mode: SpatialViewMode) => void;
  setTopologyMode: (mode: TopologyMode) => void;
  setSelectedNodeId: (id: string | null, vectorAddress?: string | null) => void;
  setHoveredNodeId: (id: string | null) => void;
  setAutoOrbit: (on: boolean) => void;
  toggleAutoOrbit: () => void;
  setShowModulesInGraph: (show: boolean) => void;
  syncCameraAngles: (yaw: number, pitch: number) => void;
  snapCamera: (preset: CameraSnapPreset) => void;
  setCommandFeedback: (msg: string | null) => void;
  resetSpatial: () => void;
}

export const usePhysisSpatialStore = create<PhysisSpatialState>((set) => ({
  viewMode: "stage",
  topologyMode: "strata",
  selectedNodeId: null,
  hoveredNodeId: null,
  lastClickedVector: null,
  autoOrbit: true,
  showModulesInGraph: true,
  cameraYaw: 0.42,
  cameraPitch: 0.28,
  cameraSnapRequest: { preset: "iso", nonce: 0 },
  commandFeedback: null,

  setViewMode: (viewMode) => set({ viewMode }),
  setTopologyMode: (topologyMode) => set({ topologyMode }),
  setSelectedNodeId: (selectedNodeId, vectorAddress) =>
    set((state) => ({
      selectedNodeId,
      lastClickedVector:
        vectorAddress !== undefined ? vectorAddress : state.lastClickedVector,
    })),
  setHoveredNodeId: (hoveredNodeId) => set({ hoveredNodeId }),
  setAutoOrbit: (autoOrbit) => set({ autoOrbit }),
  toggleAutoOrbit: () => set((s) => ({ autoOrbit: !s.autoOrbit })),
  setShowModulesInGraph: (showModulesInGraph) => set({ showModulesInGraph }),
  syncCameraAngles: (cameraYaw, cameraPitch) => set({ cameraYaw, cameraPitch }),
  snapCamera: (preset) =>
    set((s) => ({
      autoOrbit: preset === "reset" ? s.autoOrbit : false,
      cameraSnapRequest: { preset, nonce: s.cameraSnapRequest.nonce + 1 },
    })),
  setCommandFeedback: (commandFeedback) => set({ commandFeedback }),
  resetSpatial: () =>
    set((s) => ({
      viewMode: "stage",
      topologyMode: "strata",
      selectedNodeId: null,
      hoveredNodeId: null,
      autoOrbit: true,
      cameraSnapRequest: { preset: "reset", nonce: s.cameraSnapRequest.nonce + 1 },
      commandFeedback: null,
    })),
}));
