/*
@cypher schema=1 source_sha256=573078700e4e2609be98cb11ef145e38265c111900ca2321e2f4d30338081a23
MERGE (self:File {path:"frontend/src/components/effects/PhysisBackdrop.tsx"})
MERGE (backdrop:Symbol {id:"frontend/src/components/effects/PhysisBackdrop.tsx::PhysisBackdrop",kind:"component"})
MERGE (graphTheory:File {path:"frontend/src/lib/graph3d/graphTheory.ts"})
MERGE (spatialStore:File {path:"frontend/src/lib/theme/physisSpatialStore.ts"})
MERGE (self)-[:DEFINES]->(backdrop)
MERGE (self)-[:IMPORTS]->(graphTheory)
MERGE (self)-[:IMPORTS]->(spatialStore)
@endcypher
*/
"use client";

// =====================================================================
// PhysisBackdrop — 3D 立体图论构造视口 (参考 E:\GOSKernel k-scene/gos-visualize)
//   - 3 层视差星域背景 (GOS N.10.1) + 深海军蓝观测空间 (GOS N.12)
//   - PBR 分域金属/陶瓷/拉丝/哑光球体节点 + 子域环圈 + 点击高光 ping + 双脉冲选中准星
//   - 3D 悬链线/双轨线缆边 (Mount / Use / Depend / Signal / Link) + 端点撞色 + 桥张力脉冲
//   - 4 种确定性图论构造布局平滑插值 (STRATA / KCORE / TARJAN / BIPARTITE)
//   - 交互: 拖拽轨道旋转 / 滚轮缩放 / 射线悬停名牌 / 单击选中 / 双击直达功能页
// =====================================================================

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import {
  buildStarSpatialGraph,
  compute3DLayout,
  computeBfsDistances,
  type NodeSubDomain,
  type SpatialEdge,
  type SpatialEdgeKind,
  type SpatialNode,
} from "@/lib/graph3d/graphTheory";
import { usePhysisSpatialStore } from "@/lib/theme/physisSpatialStore";
import { readThemeRgb } from "@/lib/theme/themeTokens";

interface DomainMaterialSpec {
  metalness: number;
  roughness: number;
  emissiveBase: number;
}

/** 对应 E:\GOSKernel\crates\gos-kernel\src\main.rs::material_for_sub_domain */
const MATERIAL_BY_SUBDOMAIN: Record<NodeSubDomain, DomainMaterialSpec> = {
  Hardware: { metalness: 0.92, roughness: 0.16, emissiveBase: 0.36 },
  KernelDriver: { metalness: 0.88, roughness: 0.24, emissiveBase: 0.32 },
  Compute: { metalness: 0.85, roughness: 0.28, emissiveBase: 0.42 },
  Service: { metalness: 0.76, roughness: 0.36, emissiveBase: 0.28 },
  Routing: { metalness: 0.68, roughness: 0.38, emissiveBase: 0.30 },
  Vector: { metalness: 0.38, roughness: 0.56, emissiveBase: 0.26 },
};

const CATENARY_SEGMENTS = 14;
const STAR_COUNT = 180;

function hexFromRgb(rgb: readonly number[]): number {
  return (
    (Math.round(rgb[0] * 255) << 16) |
    (Math.round(rgb[1] * 255) << 8) |
    Math.round(rgb[2] * 255)
  );
}

function nodeRadiusFor(node: SpatialNode): number {
  const degBoost = Math.min(0.16, node.degree * 0.015);
  switch (node.kind) {
    case "project":
      return 0.56 + degBoost;
    case "category":
      return 0.44 + degBoost * 0.7;
    case "lane":
      return 0.40 + degBoost * 0.7;
    case "worktree":
      return 0.38 + degBoost * 0.7;
    case "agent":
      return 0.36 + degBoost * 0.6;
    case "module":
      return 0.29 + degBoost * 0.5;
    case "task":
    default:
      return 0.25 + degBoost * 0.4;
  }
}

function nodeBaseColor(node: SpatialNode, cyanHex: number, crimsonHex: number, goldHex: number, mintHex: number): number {
  if (node.status === "blocked" || node.status === "failed" || node.status === "conflict") {
    return crimsonHex;
  }
  switch (node.kind) {
    case "project":
      return cyanHex;
    case "lane":
    case "category":
      return goldHex;
    case "worktree":
      return mintHex;
    case "agent":
      return crimsonHex;
    case "module":
      if (node.category === "core") return cyanHex;
      if (node.category === "agent") return crimsonHex;
      if (node.category === "system") return goldHex;
      if (node.category === "integration") return 0x9c6bff;
      return 0x5ea2ff;
    case "task":
    default:
      return node.status === "done" ? mintHex : 0x7cc8ff;
  }
}

function sagForEdgeKind(kind: SpatialEdgeKind): number {
  switch (kind) {
    case "mount":
      return 0.08; // 刚性挂载双轨微垂
    case "use":
      return 0.28;
    case "depend":
      return 0.34;
    case "signal":
      return 0.42;
    case "link":
    default:
      return 0.48;
  }
}

export function PhysisBackdrop() {
  const { resolvedTheme } = useTheme();
  const router = useRouter();
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const projects = useStore((s) => s.projects);
  const lanes = useStore((s) => s.lanes);
  const worktrees = useStore((s) => s.worktrees);
  const workItems = useStore((s) => s.workItems);
  const agentSessions = useStore((s) => s.agentSessions);
  const relations = useStore((s) => s.relations);

  const topologyMode = usePhysisSpatialStore((s) => s.topologyMode);
  const viewMode = usePhysisSpatialStore((s) => s.viewMode);
  const selectedNodeId = usePhysisSpatialStore((s) => s.selectedNodeId);
  const hoveredNodeId = usePhysisSpatialStore((s) => s.hoveredNodeId);
  const selectedEdgeId = usePhysisSpatialStore((s) => s.selectedEdgeId);
  const hoveredEdgeId = usePhysisSpatialStore((s) => s.hoveredEdgeId);
  const autoOrbit = usePhysisSpatialStore((s) => s.autoOrbit);
  const showModulesInGraph = usePhysisSpatialStore((s) => s.showModulesInGraph);
  const cameraSnapRequest = usePhysisSpatialStore((s) => s.cameraSnapRequest);
  const setSelectedNodeId = usePhysisSpatialStore((s) => s.setSelectedNodeId);
  const setHoveredNodeId = usePhysisSpatialStore((s) => s.setHoveredNodeId);
  const setSelectedEdgeId = usePhysisSpatialStore((s) => s.setSelectedEdgeId);
  const setHoveredEdgeId = usePhysisSpatialStore((s) => s.setHoveredEdgeId);
  const openFeatureWindow = usePhysisSpatialStore((s) => s.openFeatureWindow);
  const closeFeatureWindow = usePhysisSpatialStore((s) => s.closeFeatureWindow);
  const setViewMode = usePhysisSpatialStore((s) => s.setViewMode);
  const syncCameraAngles = usePhysisSpatialStore((s) => s.syncCameraAngles);

  const graph = useMemo(
    () =>
      buildStarSpatialGraph({
        projects,
        lanes,
        worktrees,
        workItems,
        agentSessions,
        relations,
        includeModules: showModulesInGraph,
      }),
    [projects, lanes, worktrees, workItems, agentSessions, relations, showModulesInGraph],
  );

  const targetPositions = useMemo(
    () => compute3DLayout(graph, topologyMode),
    [graph, topologyMode],
  );

  // Refs 让 WebGL 循环实时响应选择、悬停、布局切换而无需销毁重连 Renderer
  const targetPosRef = useRef(targetPositions);
  targetPosRef.current = targetPositions;
  const topologyModeRef = useRef(topologyMode);
  topologyModeRef.current = topologyMode;
  const selectedNodeIdRef = useRef(selectedNodeId);
  selectedNodeIdRef.current = selectedNodeId;
  const hoveredNodeIdRef = useRef(hoveredNodeId);
  hoveredNodeIdRef.current = hoveredNodeId;
  const selectedEdgeIdRef = useRef(selectedEdgeId);
  selectedEdgeIdRef.current = selectedEdgeId;
  const hoveredEdgeIdRef = useRef(hoveredEdgeId);
  hoveredEdgeIdRef.current = hoveredEdgeId;
  const autoOrbitRef = useRef(autoOrbit);
  autoOrbitRef.current = autoOrbit;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const routerRef = useRef(router);
  routerRef.current = router;

  const cameraCtrlRef = useRef({
    yaw: 0.42,
    pitch: 0.28,
    radius: 23,
    targetYaw: 0.42,
    targetPitch: 0.28,
    targetRadius: 23,
  });

  // 响应 Axis Gizmo / Frame-All 相机预设切换
  useEffect(() => {
    if (cameraSnapRequest.nonce === 0) return;
    const cam = cameraCtrlRef.current;
    switch (cameraSnapRequest.preset) {
      case "posX":
        cam.targetYaw = Math.PI / 2;
        cam.targetPitch = 0.08;
        break;
      case "posY":
        cam.targetYaw = 0;
        cam.targetPitch = 1.28;
        break;
      case "posZ":
        cam.targetYaw = 0;
        cam.targetPitch = 0.06;
        break;
      case "reset":
      case "iso":
      default:
        cam.targetYaw = 0.42;
        cam.targetPitch = 0.28;
        cam.targetRadius = 23;
        break;
    }
  }, [cameraSnapRequest]);

  // Cursor hint state (node or edge)
  const [hoverScreenPos, setHoverScreenPos] = useState<{
    x: number;
    y: number;
    node: SpatialNode;
  } | null>(null);
  const [hoverEdgeScreenPos, setHoverEdgeScreenPos] = useState<{
    x: number;
    y: number;
    edge: SpatialEdge;
    source: SpatialNode;
    target: SpatialNode;
  } | null>(null);
  const [groupLabels, setGroupLabels] = useState<
    { id: string; shortCode: string; label: string; category?: string; x: number; y: number }[]
  >([]);

  useEffect(() => {
    if (resolvedTheme !== "physis") return;
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch {
      setWebglUnavailable(true);
      return;
    }
    setWebglUnavailable(false);

    let disposed = false;
    let raf = 0;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x060a18, 0.014);

    const camera = new THREE.PerspectiveCamera(50, 1, 0.2, 160);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    mount.appendChild(renderer.domElement);

    const cyanHex = hexFromRgb(readThemeRgb("--color-primary", [0.29, 0.82, 1.0]));
    const crimsonHex = hexFromRgb(readThemeRgb("--color-secondary", [1.0, 0.24, 0.55]));
    const goldHex = hexFromRgb(readThemeRgb("--warn-DEFAULT", [1.0, 0.63, 0.29]));
    const mintHex = hexFromRgb(readThemeRgb("--ok-DEFAULT", [0.29, 0.87, 0.58]));

    // 灯光系统: 暖白主光 + 冷青环境半球光 + 品红逆轮廓光 (GOS PBR 阅读感)
    scene.add(new THREE.AmbientLight(0x6e85c8, 0.45));
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
    keyLight.position.set(12, 18, 10);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(cyanHex, 0.95);
    rimLight.position.set(-14, -6, -12);
    scene.add(rimLight);
    const magentaFill = new THREE.PointLight(crimsonHex, 0.8, 48);
    magentaFill.position.set(-10, 6, 8);
    scene.add(magentaFill);

    // ── 1. 3 层视差星域 (参考 GOSKernel paint_starfield) ──
    const starPositions = new Float32Array(STAR_COUNT * 3);
    const starColors = new Float32Array(STAR_COUNT * 3);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let s = 0; s < STAR_COUNT; s++) {
      const layer = s % 3;
      const dist = 28 + layer * 14 + rand() * 10;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      starPositions[s * 3] = dist * Math.sin(phi) * Math.cos(theta);
      starPositions[s * 3 + 1] = dist * Math.cos(phi);
      starPositions[s * 3 + 2] = dist * Math.sin(phi) * Math.sin(theta);
      const tint = layer === 0 ? [0.45, 0.62, 0.95] : layer === 1 ? [0.72, 0.88, 1.0] : [1.0, 0.86, 0.72];
      starColors[s * 3] = tint[0];
      starColors[s * 3 + 1] = tint[1];
      starColors[s * 3 + 2] = tint[2];
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute("color", new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.24,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      sizeAttenuation: true,
    });
    const starField = new THREE.Points(starGeo, starMat);
    scene.add(starField);

    // ── 2. 构建 PBR 球体节点 & 子域光环 ──
    const currentPos: THREE.Vector3[] = graph.nodes.map((node, i) => {
      const t = targetPosRef.current[i] ?? [0, 0, 0];
      return new THREE.Vector3(t[0], t[1], t[2]);
    });
    const flashDecay = new Float32Array(graph.nodes.length);

    const sphereGeoShared = new THREE.SphereGeometry(1, 20, 14);
    const ringGeoShared = new THREE.TorusGeometry(1.42, 0.045, 8, 32);
    const reticleOuterGeo = new THREE.RingGeometry(1.65, 1.82, 32);
    const reticleInnerGeo = new THREE.RingGeometry(1.38, 1.50, 32);

    const nodeGroups: THREE.Group[] = [];
    const hitMeshes: THREE.Mesh[] = [];
    const nodeCoreMats: THREE.MeshStandardMaterial[] = [];
    const nodeBaseColors: THREE.Color[] = [];
    const nodeHalos: THREE.Mesh[] = [];
    const nodeReticles: { outer: THREE.Mesh; inner: THREE.Mesh }[] = [];

    graph.nodes.forEach((node, i) => {
      const matSpec = MATERIAL_BY_SUBDOMAIN[node.subDomain];
      const baseHex = nodeBaseColor(node, cyanHex, crimsonHex, goldHex, mintHex);
      const baseColor = new THREE.Color(baseHex);
      nodeBaseColors.push(baseColor);

      const group = new THREE.Group();
      group.position.copy(currentPos[i]);
      const r = nodeRadiusFor(node);
      group.scale.setScalar(r);
      scene.add(group);
      nodeGroups.push(group);

      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: matSpec.emissiveBase,
        metalness: matSpec.metalness,
        roughness: matSpec.roughness,
        transparent: true,
        opacity: 1,
      });
      nodeCoreMats.push(mat);

      const mesh = new THREE.Mesh(sphereGeoShared, mat);
      mesh.userData = { nodeIndex: i };
      group.add(mesh);
      hitMeshes.push(mesh);

      // Subdomain / Articulation Halo Ring
      const haloColor = node.isArticulation ? goldHex : baseHex;
      const haloMat = new THREE.MeshBasicMaterial({
        color: haloColor,
        transparent: true,
        opacity: node.isArticulation ? 0.72 : node.kind === "module" ? 0.16 : 0.42,
      });
      const halo = new THREE.Mesh(ringGeoShared, haloMat);
      halo.rotation.x = Math.PI * 0.42 + (i % 3) * 0.25;
      group.add(halo);
      nodeHalos.push(halo);

      // Double Targeting Reticle (Visible on selected/hovered)
      const rOuterMat = new THREE.MeshBasicMaterial({
        color: cyanHex,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      });
      const rInnerMat = new THREE.MeshBasicMaterial({
        color: goldHex,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
      });
      const outer = new THREE.Mesh(reticleOuterGeo, rOuterMat);
      const inner = new THREE.Mesh(reticleInnerGeo, rInnerMat);
      outer.visible = false;
      inner.visible = false;
      group.add(outer);
      group.add(inner);
      nodeReticles.push({ outer, inner });
    });

    // ── 3. 3D 悬链线 / 编织缆绳边 (参考 GOSKernel draw_rope_edge) ──
    interface EdgeVisual {
      geometry: THREE.BufferGeometry;
      material: THREE.LineBasicMaterial;
      line: THREE.Line;
      pulseGeom: THREE.BufferGeometry;
      pulsePoints: THREE.Points;
      progress: number;
      fromInvertedColor: THREE.Color;
      toInvertedColor: THREE.Color;
    }
    const edgeVisuals: EdgeVisual[] = [];

    const edgeColorForKind = (kind: SpatialEdgeKind, isBridge: boolean): number => {
      if (isBridge) return goldHex;
      switch (kind) {
        case "mount":
          return cyanHex;
        case "signal":
          return crimsonHex;
        case "use":
          return mintHex;
        case "depend":
          return 0x7a8cff;
        case "link":
        default:
          return 0xd6e6ff;
      }
    };

    graph.edges.forEach((edge, ei) => {
      const vertCount = CATENARY_SEGMENTS + 1;
      const positions = new Float32Array(vertCount * 3);
      const colors = new Float32Array(vertCount * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

      const baseLineColor = new THREE.Color(edgeColorForKind(edge.kind, edge.isBridge));
      const srcCol = nodeBaseColors[edge.source] ?? baseLineColor;
      const tgtCol = nodeBaseColors[edge.target] ?? baseLineColor;
      // 端点反色对比过渡 (灵感来自 GOSKernel N.14 per-endpoint rope color)
      const fromInv = srcCol.clone().lerp(baseLineColor, 0.65);
      const toInv = tgtCol.clone().lerp(baseLineColor, 0.65);

      const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: edge.kind === "mount" ? 0.72 : 0.45,
      });
      const line = new THREE.Line(geo, mat);
      line.userData = { edgeIndex: ei };
      scene.add(line);

      // 脉冲能量粒子沿悬链线流动
      const pulsePos = new Float32Array(3);
      const pulseGeo = new THREE.BufferGeometry();
      pulseGeo.setAttribute("position", new THREE.BufferAttribute(pulsePos, 3));
      const pulseMat = new THREE.PointsMaterial({
        color: edge.kind === "signal" ? crimsonHex : edge.isBridge ? goldHex : cyanHex,
        size: edge.kind === "signal" || edge.isBridge ? 0.22 : 0.14,
        transparent: true,
        opacity: 0.85,
        sizeAttenuation: true,
      });
      const pulseMesh = new THREE.Points(pulseGeo, pulseMat);
      scene.add(pulseMesh);

      edgeVisuals.push({
        geometry: geo,
        material: mat,
        line,
        pulseGeom: pulseGeo,
        pulsePoints: pulseMesh,
        progress: (ei * 0.17) % 1,
        fromInvertedColor: fromInv,
        toInvertedColor: toInv,
      });
    });

    // ── 4. 射线投射 + 轨道拖拽 + 滚轮缩放 + 点击选择/双击跳转 ──
    const raycaster = new THREE.Raycaster();
    raycaster.params.Line = { threshold: 0.45 };
    const pointerNdc = new THREE.Vector2();
    let isDragging = false;
    let pointerDownPos = { x: 0, y: 0 };
    let prevPointerPos = { x: 0, y: 0 };
    let movedDist = 0;
    let lastSelectedForBfs: string | null = null;
    let bfsDists: number[] = [];

    const edgeLines = edgeVisuals.map((ev) => ev.line);

    const pickObjectIndex = (
      clientX: number,
      clientY: number,
      objects: THREE.Object3D[],
      key: "nodeIndex" | "edgeIndex",
    ): number => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return -1;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(objects, false);
      if (hits.length === 0) return -1;
      const idx = hits[0].object.userData?.[key];
      return typeof idx === "number" ? idx : -1;
    };

    const pickNodeUnderPointer = (clientX: number, clientY: number): number =>
      pickObjectIndex(clientX, clientY, hitMeshes, "nodeIndex");

    const pickEdgeUnderPointer = (clientX: number, clientY: number): number =>
      pickObjectIndex(clientX, clientY, edgeLines, "edgeIndex");

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      movedDist = 0;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      prevPointerPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const dx = e.clientX - prevPointerPos.x;
        const dy = e.clientY - prevPointerPos.y;
        movedDist += Math.hypot(dx, dy);
        prevPointerPos = { x: e.clientX, y: e.clientY };
        const cam = cameraCtrlRef.current;
        cam.targetYaw -= dx * 0.0065;
        cam.targetPitch = Math.max(-1.35, Math.min(1.35, cam.targetPitch + dy * 0.0055));
        if (movedDist > 4) {
          setHoverScreenPos(null);
        }
        return;
      }
      const hitIdx = pickNodeUnderPointer(e.clientX, e.clientY);
      if (hitIdx >= 0 && graph.nodes[hitIdx]) {
        const node = graph.nodes[hitIdx];
        if (hoveredNodeIdRef.current !== node.id) {
          setHoveredNodeId(node.id);
        }
        if (hoveredEdgeIdRef.current !== null) {
          setHoveredEdgeId(null);
        }
        renderer.domElement.style.cursor = "pointer";
        setHoverEdgeScreenPos(null);
        setHoverScreenPos({ x: e.clientX, y: e.clientY, node });
      } else {
        if (hoveredNodeIdRef.current !== null) {
          setHoveredNodeId(null);
        }
        setHoverScreenPos(null);
        const edgeIdx = pickEdgeUnderPointer(e.clientX, e.clientY);
        if (edgeIdx >= 0 && graph.edges[edgeIdx]) {
          const edge = graph.edges[edgeIdx];
          if (hoveredEdgeIdRef.current !== edge.id) {
            setHoveredEdgeId(edge.id);
          }
          renderer.domElement.style.cursor = "pointer";
          setHoverEdgeScreenPos({
            x: e.clientX,
            y: e.clientY,
            edge,
            source: graph.nodes[edge.source],
            target: graph.nodes[edge.target],
          });
        } else {
          if (hoveredEdgeIdRef.current !== null) {
            setHoveredEdgeId(null);
          }
          renderer.domElement.style.cursor = "grab";
          setHoverEdgeScreenPos(null);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasClick = isDragging && movedDist < 5 && Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) < 5;
      isDragging = false;
      if (!wasClick || e.target !== domEl) return;

      const hitIdx = pickNodeUnderPointer(e.clientX, e.clientY);
      if (hitIdx >= 0 && graph.nodes[hitIdx]) {
        const node = graph.nodes[hitIdx];
        flashDecay[hitIdx] = 1.0;
        setSelectedNodeId(node.id, node.vectorAddress);
        window.dispatchEvent(new CustomEvent("physis-burst", { detail: { nodeId: node.id } }));
        return;
      }

      const edgeIdx = pickEdgeUnderPointer(e.clientX, e.clientY);
      if (edgeIdx >= 0 && graph.edges[edgeIdx]) {
        const edge = graph.edges[edgeIdx];
        setSelectedEdgeId(edge.id);
        return;
      }

      // 点击空白区域: 关闭当前子窗口与选中态, 回到纯 node-edge 全景
      closeFeatureWindow();
    };

    const onDoubleClick = (e: MouseEvent) => {
      const hitIdx = pickNodeUnderPointer(e.clientX, e.clientY);
      if (hitIdx >= 0 && graph.nodes[hitIdx]) {
        const node = graph.nodes[hitIdx];
        if (node.href) {
          openFeatureWindow("stage");
          routerRef.current.push(node.href);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const cam = cameraCtrlRef.current;
      cam.targetRadius = Math.max(9.5, Math.min(44, cam.targetRadius + e.deltaY * 0.015));
    };

    const domEl = renderer.domElement;
    domEl.style.cursor = "grab";
    domEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    domEl.addEventListener("dblclick", onDoubleClick);
    domEl.addEventListener("wheel", onWheel, { passive: false });

    const onResize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    onResize();
    window.addEventListener("resize", onResize);

    // ── 5. 主渲染循环 ──
    let lastTime = performance.now();
    let syncCounter = 0;

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const cam = cameraCtrlRef.current;
      if (autoOrbitRef.current && !isDragging && !reducedMotion) {
        cam.targetYaw += dt * 0.14;
      }
      cam.yaw += (cam.targetYaw - cam.yaw) * (reducedMotion ? 1 : Math.min(1, dt * 8));
      cam.pitch += (cam.targetPitch - cam.pitch) * (reducedMotion ? 1 : Math.min(1, dt * 8));
      cam.radius += (cam.targetRadius - cam.radius) * (reducedMotion ? 1 : Math.min(1, dt * 8));

      // Split 模式下相机中心微微右偏, 把图宇宙重心视觉居于左半无遮挡区
      const lookX = viewModeRef.current === "split" ? 4.2 : 0;
      camera.position.set(
        lookX + cam.radius * Math.cos(cam.pitch) * Math.sin(cam.yaw),
        cam.radius * Math.sin(cam.pitch),
        cam.radius * Math.cos(cam.pitch) * Math.cos(cam.yaw),
      );
      camera.lookAt(lookX, 0, 0);

      syncCounter = (syncCounter + 1) % 6;
      if (syncCounter === 0) {
        syncCameraAngles(cam.yaw, cam.pitch);
        // 投影 5 大功能群组 Domain Hub 的 2D 屏幕坐标, 让群组识别标签常驻可见
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const projected: { id: string; shortCode: string; label: string; category?: string; x: number; y: number }[] = [];
          const vec = new THREE.Vector3();
          for (let i = 0; i < graph.nodes.length; i++) {
            const node = graph.nodes[i];
            if (node.kind !== "category") continue;
            vec.copy(nodeGroups[i].position);
            vec.y += 0.85;
            vec.project(camera);
            if (vec.z >= -1 && vec.z <= 1) {
              projected.push({
                id: node.id,
                shortCode: node.shortCode,
                label: node.label,
                category: node.category,
                x: rect.left + ((vec.x + 1) * 0.5) * rect.width,
                y: rect.top + ((-vec.y + 1) * 0.5) * rect.height,
              });
            }
          }
          setGroupLabels(projected);
        }
      }

      // 若选中节点改变, 重算 BFS 跳距高亮表
      const curSelected = selectedNodeIdRef.current;
      if (curSelected !== lastSelectedForBfs) {
        lastSelectedForBfs = curSelected;
        const idx = curSelected ? graph.nodes.findIndex((n) => n.id === curSelected) : -1;
        bfsDists = idx >= 0 ? computeBfsDistances(graph.nodes.length, graph.edges, idx) : [];
      }

      const targets = targetPosRef.current;
      const tMode = topologyModeRef.current;
      const hovered = hoveredNodeIdRef.current;

      // 更新球体节点平滑位置 + PBR 材质高亮 + 准星朝向相机
      for (let i = 0; i < graph.nodes.length; i++) {
        const node = graph.nodes[i];
        const t = targets[i] ?? [0, 0, 0];
        const pos = currentPos[i];
        const lerpAlpha = reducedMotion ? 1 : Math.min(1, dt * 6.5);
        pos.x += (t[0] - pos.x) * lerpAlpha;
        pos.y += (t[1] - pos.y) * lerpAlpha;
        pos.z += (t[2] - pos.z) * lerpAlpha;

        const floatY = reducedMotion ? 0 : Math.sin(now * 0.0014 + i * 0.7) * 0.06;
        const group = nodeGroups[i];
        group.position.set(pos.x, pos.y + floatY, pos.z);

        const isSel = node.id === curSelected;
        const isHov = node.id === hovered;
        const dist = bfsDists.length > 0 ? bfsDists[i] : -1;

        if (flashDecay[i] > 0) {
          flashDecay[i] = Math.max(0, flashDecay[i] - dt * 1.6);
        }

        const spec = MATERIAL_BY_SUBDOMAIN[node.subDomain];
        let dimFactor = 1.0;
        if (curSelected && dist !== 0) {
          dimFactor = dist === 1 ? 0.95 : dist === 2 ? 0.55 : 0.24;
        }
        if (tMode === "tarjan" && !node.isArticulation && !isSel && !isHov) {
          dimFactor *= 0.65;
        }

        const mat = nodeCoreMats[i];
        mat.opacity = dimFactor;
        mat.emissiveIntensity =
          spec.emissiveBase * dimFactor +
          (isSel ? 0.9 : isHov ? 0.55 : 0) +
          flashDecay[i] * 1.2 +
          (tMode === "tarjan" && node.isArticulation ? 0.4 : 0);

        const halo = nodeHalos[i];
        halo.visible = node.isArticulation || node.kind !== "module" || isSel || isHov || dist === 1;
        if (halo.visible && !reducedMotion) {
          halo.rotation.z += dt * (node.isArticulation ? 0.9 : 0.35);
        }

        const reticle = nodeReticles[i];
        reticle.outer.visible = isSel;
        reticle.inner.visible = isSel || isHov;
        if (reticle.outer.visible || reticle.inner.visible) {
          reticle.outer.quaternion.copy(camera.quaternion);
          reticle.inner.quaternion.copy(camera.quaternion);
          const pulseScale = reducedMotion ? 1 : 1 + Math.sin(now * 0.006) * 0.08;
          reticle.inner.scale.setScalar(pulseScale);
        }
      }

      // 更新 3D 悬链线边与脉冲粒子
      for (let eIdx = 0; eIdx < graph.edges.length; eIdx++) {
        const edge = graph.edges[eIdx];
        const vis = edgeVisuals[eIdx];
        const pSrc = nodeGroups[edge.source].position;
        const pTgt = nodeGroups[edge.target].position;
        const len = pSrc.distanceTo(pTgt);
        const sag = sagForEdgeKind(edge.kind) * Math.min(2.4, len * 0.14);

        const posAttr = vis.geometry.attributes.position as THREE.BufferAttribute;
        const colAttr = vis.geometry.attributes.color as THREE.BufferAttribute;

        const dSrc = bfsDists.length > 0 ? bfsDists[edge.source] : -1;
        const dTgt = bfsDists.length > 0 ? bfsDists[edge.target] : -1;
        const isAdjacentToSelection =
          curSelected !== null && (dSrc === 0 || dTgt === 0);

        for (let s = 0; s <= CATENARY_SEGMENTS; s++) {
          const u = s / CATENARY_SEGMENTS;
          const arc = 4 * u * (1 - u);
          const x = pSrc.x + (pTgt.x - pSrc.x) * u;
          const y = pSrc.y + (pTgt.y - pSrc.y) * u - sag * arc;
          const z = pSrc.z + (pTgt.z - pSrc.z) * u;
          posAttr.setXYZ(s, x, y, z);

          // Per-endpoint blend + subtle braided modulation
          const braid = reducedMotion ? 1 : 0.9 + Math.sin(u * 24 + now * 0.003) * 0.1;
          const c = u < 0.5 ? vis.fromInvertedColor : vis.toInvertedColor;
          const blendC = vis.fromInvertedColor.clone().lerp(vis.toInvertedColor, u);
          colAttr.setXYZ(
            s,
            (c.r * 0.35 + blendC.r * 0.65) * braid,
            (c.g * 0.35 + blendC.g * 0.65) * braid,
            (c.b * 0.35 + blendC.b * 0.65) * braid,
          );
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;

        const isSelEdge = edge.id === selectedEdgeIdRef.current;
        const isHovEdge = edge.id === hoveredEdgeIdRef.current;
        let edgeAlpha = edge.kind === "mount" ? 0.65 : 0.38;
        if (isSelEdge || isHovEdge) {
          edgeAlpha = 1.0;
        } else if (edge.isBridge && (tMode === "tarjan" || isAdjacentToSelection)) {
          edgeAlpha = 0.95;
        } else if (curSelected) {
          edgeAlpha = isAdjacentToSelection ? 0.92 : 0.10;
        }
        vis.material.opacity = edgeAlpha;

        // 流动粒子沿抛物悬链线运动
        vis.pulsePoints.visible =
          !reducedMotion &&
          (isSelEdge || isHovEdge || isAdjacentToSelection || edge.kind === "signal" || (tMode === "tarjan" && edge.isBridge));
        if (vis.pulsePoints.visible) {
          vis.progress = (vis.progress + dt * (edge.kind === "signal" ? 0.55 : 0.32)) % 1;
          const pu = vis.progress;
          const parc = 4 * pu * (1 - pu);
          const pAttr = vis.pulseGeom.attributes.position as THREE.BufferAttribute;
          pAttr.setXYZ(
            0,
            pSrc.x + (pTgt.x - pSrc.x) * pu,
            pSrc.y + (pTgt.y - pSrc.y) * pu - sag * parc,
            pSrc.z + (pTgt.z - pSrc.z) * pu,
          );
          pAttr.needsUpdate = true;
        }
      }

      if (!reducedMotion) {
        starField.rotation.y += dt * 0.012;
      }

      renderer.render(scene, camera);
      if (!reducedMotion) {
        raf = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      domEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      domEl.removeEventListener("dblclick", onDoubleClick);
      domEl.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);

      starGeo.dispose();
      starMat.dispose();
      sphereGeoShared.dispose();
      ringGeoShared.dispose();
      reticleOuterGeo.dispose();
      reticleInnerGeo.dispose();
      nodeCoreMats.forEach((m) => m.dispose());
      nodeHalos.forEach((h) => (h.material as THREE.Material).dispose());
      nodeReticles.forEach((r) => {
        (r.outer.material as THREE.Material).dispose();
        (r.inner.material as THREE.Material).dispose();
      });
      edgeVisuals.forEach((ev) => {
        ev.geometry.dispose();
        ev.material.dispose();
        ev.pulseGeom.dispose();
        (ev.pulsePoints.material as THREE.Material).dispose();
      });
      renderer.dispose();
      if (domEl.parentNode === mount) {
        mount.removeChild(domEl);
      }
    };
  }, [resolvedTheme, graph, setHoveredNodeId, setSelectedNodeId, setHoveredEdgeId, setSelectedEdgeId, openFeatureWindow, closeFeatureWindow, setViewMode, syncCameraAngles]);

  if (resolvedTheme !== "physis") return null;

  return (
    <div
      ref={mountRef}
      data-testid="physis-backdrop"
      className="fixed inset-0 z-0 select-none"
    >
      {webglUnavailable && (
        <div
          data-testid="physis-backdrop-fallback"
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_45%_45%,rgba(74,208,255,0.14),transparent_62%)]"
        />
      )}

      {/* 功能群组常驻立体标签 (点击直接聚焦该功能群组) */}
      {groupLabels.map((gl) => (
        <button
          key={gl.id}
          type="button"
          onClick={() => setSelectedNodeId(gl.id)}
          data-testid={`physis-group-tag-${gl.category ?? gl.id}`}
          className="pointer-events-auto fixed z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#4ad0ff]/45 bg-[#0a0f24]/80 px-2 py-0.5 font-mono text-[9px] font-bold tracking-wider text-[#eef2f8] backdrop-blur-md hover:border-[#ffa14a] hover:text-[#ffa14a] transition-colors shadow-[0_4px_14px_rgba(0,0,0,0.55)]"
          style={{ left: gl.x, top: gl.y }}
        >
          {gl.shortCode}
        </button>
      ))}

      {/* GOS N.10.2 Hover 瞄准名牌 (Node 或 Edge) */}
      {hoverScreenPos && (
        <div
          data-testid="physis-hover-tooltip"
          className="pointer-events-none fixed z-50 rounded-md border border-[#4ad0ff]/60 bg-[#0a0f24]/90 px-2.5 py-1 font-mono text-[11px] text-[#eef2f8] shadow-[0_8px_24px_rgba(0,0,0,0.65)] backdrop-blur-md"
          style={{
            left: Math.min(typeof window !== "undefined" ? window.innerWidth - 240 : 600, hoverScreenPos.x + 14),
            top: Math.max(12, hoverScreenPos.y - 36),
          }}
        >
          <span className="font-bold text-[#4ad0ff]">{hoverScreenPos.node.shortCode}</span>
          <span className="mx-1.5 text-[#6878a0]">·</span>
          <span>{hoverScreenPos.node.label}</span>
          <span className="ml-2 text-[10px] text-[#ffa14a]">{hoverScreenPos.node.vectorAddress}</span>
        </div>
      )}
      {!hoverScreenPos && hoverEdgeScreenPos && (
        <div
          data-testid="physis-edge-hover-tooltip"
          className="pointer-events-none fixed z-50 rounded-md border border-[#ffa14a]/60 bg-[#0a0f24]/90 px-2.5 py-1 font-mono text-[11px] text-[#eef2f8] shadow-[0_8px_24px_rgba(0,0,0,0.65)] backdrop-blur-md"
          style={{
            left: Math.min(typeof window !== "undefined" ? window.innerWidth - 280 : 600, hoverEdgeScreenPos.x + 14),
            top: Math.max(12, hoverEdgeScreenPos.y - 36),
          }}
        >
          <span className="font-bold text-[#ffa14a]">{hoverEdgeScreenPos.edge.kind.toUpperCase()}</span>
          <span className="mx-1.5 text-[#6878a0]">·</span>
          <span>{hoverEdgeScreenPos.source.shortCode}</span>
          <span className="mx-1 text-[#4ad0ff]">→</span>
          <span>{hoverEdgeScreenPos.target.shortCode}</span>
        </div>
      )}
    </div>
  );
}
