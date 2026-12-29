import React, { useMemo, useRef, useState } from 'react';
import {
  Crown,
  Eye,
  Layers,
  Maximize2,
  Shield,
  Sparkles,
  Swords,
  Users,
  Wind,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getEdgeMidpoint,
  getEdgePathD,
  MAP_EDGES,
  MAP_HEIGHT,
  MAP_NODES,
  MAP_WIDTH,
  NODE_BY_ID,
  OFFICIAL_ASSETS,
  TERRAIN_META,
} from '../data/mapData';
import {
  calculateCombatPreview,
  getUnitEffectiveStrength,
  MAX_COMBAT_STRENGTH,
} from '../engine/combat';
import {
  BASE_GROUND_MOVE_POINTS,
  BASE_WINGED_MOVE_POINTS,
  BOOST_MOVE_BONUS_PM,
  computeGroupReachableNodes,
  getGroupEdgeMovementCost,
  getGroupMovementBudget,
} from '../engine/dijkstra';
import {
  canBoostMove,
  canExpressAnchor,
  EXPRESS_ANCHOR_COST_LUMINETH,
  getEffectiveInfluenceCost,
  getExpressAnchorableNodes,
  getInfluenceBlockReason,
  getInfluencePlaceableNodes,
  getUnitMoveBlockReason,
  isNodeAnchoredForPlayer,
} from '../engine/gameReducer';
import { CombatPreview, GameState, Unit } from '../types/game';

interface KaelimnorMapProps {
  state: GameState;
  onSelectUnit: (unitId: string | null, toggleGroup?: boolean) => void;
  onSelectNodeGroup: (nodeId: string) => void;
  onMoveUnit: (unitIds: string[], targetNodeId: string, boosted?: boolean) => void;
  onPlaceInfluence: (nodeId: string, expressAnchor?: boolean) => void;
  onlineRole?: 'p1' | 'p2' | null;
  isWaitingForOpponent?: boolean;
}

export const KaelimnorMap: React.FC<KaelimnorMapProps> = ({
  state,
  onSelectUnit,
  onSelectNodeGroup,
  onMoveUnit,
  onPlaceInfluence,
  onlineRole = null,
  isWaitingForOpponent = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const [mapStyle, setMapStyle] = useState<'illustrated' | 'tactical'>('illustrated');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [showLegend, setShowLegend] = useState(false);
  const [moveBoostEnabled, setMoveBoostEnabled] = useState(false);
  const [expressAnchorTargetNodeId, setExpressAnchorTargetNodeId] = useState<string | null>(null);

  const activePlayer = state.players[state.activePlayer];
  const canInteract =
    state.phase === 'actions' &&
    !activePlayer.isAI &&
    !state.pendingPrompt &&
    (!onlineRole || (state.activePlayer === onlineRole && !isWaitingForOpponent));
  const canBoostNow = canInteract && canBoostMove(state, state.activePlayer);
  const effectiveMoveBoost = moveBoostEnabled && canBoostNow;

  const selectedUnits: Unit[] = useMemo(() => {
    if (!canInteract) return [];
    const ids =
      state.selectedUnitIds && state.selectedUnitIds.length > 0
        ? state.selectedUnitIds
        : state.selectedUnitId
          ? [state.selectedUnitId]
          : [];
    return ids
      .map((id) => state.units.find((u) => u.id === id))
      .filter((u): u is Unit => Boolean(u));
  }, [canInteract, state.selectedUnitIds, state.selectedUnitId, state.units]);

  const selectedUnit: Unit | null = selectedUnits[0] ?? null;
  const selectedUnitIdSet = useMemo(
    () => new Set(selectedUnits.map((u) => u.id)),
    [selectedUnits],
  );

  // Compute Dijkstra reachable nodes for the selected unit or co-located group (+2 PM when boosted with 1 Lumineth)
  const reachableMap = useMemo(() => {
    if (!canInteract || selectedUnits.length === 0 || activePlayer.actionCubes < 1) return {};
    return computeGroupReachableNodes(state, selectedUnits, effectiveMoveBoost);
  }, [canInteract, state, selectedUnits, activePlayer.actionCubes, effectiveMoveBoost]);

  // Nodes eligible for anchored Place Influence action
  const influenceEligibleSet = useMemo(() => {
    if (!canInteract || state.activeTool !== 'influence') return new Set<string>();
    return new Set(getInfluencePlaceableNodes(state, state.activePlayer));
  }, [canInteract, state]);

  // Unanchored nodes eligible for Express Anchor (+2 Lumineths on top of 1 PA + 2 Or)
  const expressAnchorableSet = useMemo(() => {
    if (!canInteract || state.activeTool !== 'influence') return new Set<string>();
    return new Set(getExpressAnchorableNodes(state, state.activePlayer));
  }, [canInteract, state]);

  // Active Dijkstra hovered path edges for dynamic route highlighting
  const hoveredPathEdgeIds = useMemo(() => {
    if (!hoveredNodeId || !reachableMap[hoveredNodeId]) return new Set<string>();
    const path = reachableMap[hoveredNodeId].path;
    const edgeSet = new Set<string>();
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const edge = MAP_EDGES.find(
        (e) => (e.from === a && e.to === b) || (e.from === b && e.to === a),
      );
      if (edge) edgeSet.add(edge.id);
    }
    return edgeSet;
  }, [hoveredNodeId, reachableMap]);

  // Deterministic combat preview when hovering a reachable enemy-occupied site (includes group + adjacent support)
  const combatPreview: CombatPreview | null = useMemo(() => {
    if (selectedUnits.length === 0 || !hoveredNodeId) return null;
    const reach = reachableMap[hoveredNodeId];
    if (!reach || !reach.triggersCombat) return null;
    return calculateCombatPreview(state, selectedUnits, hoveredNodeId);
  }, [state, selectedUnits, hoveredNodeId, reachableMap]);

  // Group units by nodeId
  const unitsByNode = useMemo(() => {
    const map: Record<string, Unit[]> = {};
    for (const u of state.units) {
      if (!map[u.nodeId]) map[u.nodeId] = [];
      map[u.nodeId].push(u);
    }
    return map;
  }, [state.units]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.14 : -0.14;
    setZoom((z) => Math.max(0.8, Math.min(2.4, Number((z + delta).toFixed(2)))));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-interactive-node="true"]')) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleNodeClick = (nodeId: string) => {
    if (!canInteract) return;

    // If Place Influence tool is active: anchored click places directly; unanchored click proposes Express Anchor (+2 Lum.)
    if (state.activeTool === 'influence') {
      if (influenceEligibleSet.has(nodeId)) {
        setExpressAnchorTargetNodeId(null);
        onPlaceInfluence(nodeId, false);
      } else if (expressAnchorableSet.has(nodeId)) {
        setExpressAnchorTargetNodeId(nodeId);
      }
      return;
    }

    // If a unit or group is selected and this node is reachable via Dijkstra -> move!
    if (selectedUnits.length > 0 && reachableMap[nodeId]) {
      onMoveUnit(
        selectedUnits.map((u) => u.id),
        nodeId,
        effectiveMoveBoost,
      );
      setMoveBoostEnabled(false);
      return;
    }

    // Otherwise, cycle/select one of the active player's units on this node (prefer movable units first)
    const ownUnitsHere = (unitsByNode[nodeId] ?? []).filter(
      (u) => u.owner === state.activePlayer,
    );
    if (ownUnitsHere.length > 0) {
      const movableHere = ownUnitsHere.filter(
        (u) => !u.hasMovedThisTurn && !u.recruitedThisTurn,
      );
      const pool = movableHere.length > 0 ? movableHere : ownUnitsHere;
      if (selectedUnit && selectedUnit.nodeId === nodeId && pool.length > 1) {
        const idx = pool.findIndex((u) => u.id === selectedUnit.id);
        const next = pool[(idx + 1) % pool.length];
        onSelectUnit(next.id, false);
      } else {
        onSelectUnit(pool[0].id, false);
      }
    } else {
      onSelectUnit(null, false);
    }
  };

  const hoveredNode = hoveredNodeId ? NODE_BY_ID[hoveredNodeId] : null;
  const selectedBudget =
    selectedUnits.length > 0
      ? getGroupMovementBudget(state, selectedUnits, effectiveMoveBoost)
      : BASE_GROUND_MOVE_POINTS;
  const selectedGroupStrength = selectedUnits.reduce(
    (sum, u) => sum + getUnitEffectiveStrength(u),
    0,
  );
  const coLocatedOwnUnits = selectedUnit
    ? (unitsByNode[selectedUnit.nodeId] ?? []).filter((u) => u.owner === state.activePlayer)
    : [];
  const coLocatedMovableCount = coLocatedOwnUnits.filter(
    (u) => !u.hasMovedThisTurn && !u.recruitedThisTurn,
  ).length;
  const selectedMoveBlockReason = selectedUnit
    ? getUnitMoveBlockReason(state, state.activePlayer, selectedUnit)
    : null;
  const isSelectedMoveLocked = Boolean(
    selectedUnit && (selectedUnit.hasMovedThisTurn || selectedUnit.recruitedThisTurn),
  );

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className={`relative flex-1 overflow-hidden bg-[#09111f] select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {/* Interactive Full-Area Board (GPU-composited raster backdrop + crisp transparent SVG overlay) */}
      <div
        className="flex h-full w-full items-center justify-center will-change-transform"
        style={{
          containerType: 'size',
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: 'center center',
        }}
      >
        <div
          className="relative shadow-2xl"
          style={{
            width: `min(100cqw, calc(100cqh * ${MAP_WIDTH} / ${MAP_HEIGHT}))`,
            height: `min(100cqh, calc(100cqw * ${MAP_HEIGHT} / ${MAP_WIDTH}))`,
          }}
        >
          {mapStyle === 'illustrated' && (
            <>
              <img
                src={OFFICIAL_ASSETS.mapImage}
                alt="Carte de Kaelimnor"
                draggable={false}
                decoding="async"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover select-none"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-[#080d19]/22"
                aria-hidden="true"
              />
            </>
          )}

          <svg
            viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
            className="relative z-10 h-full w-full"
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <radialGradient id="darkOceanGrad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#020617" />
                <stop offset="55%" stopColor="#0c2a44" />
                <stop offset="100%" stopColor="#164e63" stopOpacity="0.85" />
              </radialGradient>
            </defs>

            {/* Tactical Cartography Background (only rendered in tactical mode) */}
            {mapStyle === 'tactical' && (
              <g>
              {/* Clean Tactical Cartography Background */}
              <rect x={0} y={0} width={MAP_WIDTH} height={MAP_HEIGHT} fill="#111a2b" />
              {/* Stylized Continent Landmass Silhouette */}
              <path
                d="M 160 110 C 380 40, 860 35, 1180 120 C 1320 220, 1350 470, 1270 670 C 1310 830, 1240 940, 1080 940 C 890 970, 560 980, 320 920 C 190 850, 210 660, 290 540 C 210 420, 130 280, 160 110 Z"
                fill="#1d2635"
                stroke="#a1834f"
                strokeOpacity="0.35"
                strokeWidth="2.5"
              />
              {/* Îles de la Dent Island */}
              <ellipse
                cx={184}
                cy={500}
                rx={76}
                ry={86}
                fill="#1f2a3a"
                stroke="#a1834f"
                strokeOpacity="0.4"
                strokeWidth="2"
              />
              {/* Central Impassable Océan Sombre */}
              <circle
                cx={700}
                cy={512}
                r={156}
                fill="url(#darkOceanGrad)"
                stroke="#38bdf8"
                strokeOpacity="0.35"
                strokeWidth="2"
              />
              <text
                x={700}
                y={516}
                textAnchor="middle"
                fill="#7dd3fc"
                fillOpacity="0.7"
                fontSize="18"
                fontFamily="Cinzel, serif"
                letterSpacing="2"
              >
                OCÉAN SOMBRE
              </text>
              <text
                x={700}
                y={538}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="11"
              >
                Infranchissable
              </text>
              {/* Sea Labels */}
              <text x={1060} y={96} fill="#60a5fa" fillOpacity="0.55" fontSize="16" fontFamily="Cinzel, serif">
                Mer Askurienne
              </text>
              <text x={1030} y={945} fill="#60a5fa" fillOpacity="0.55" fontSize="16" fontFamily="Cinzel, serif">
                Mer Wavelienne
              </text>
            </g>
          )}

          {/* Graph Edges (Terrain-coded segments + V3 Sables Mouvants road blockages) */}
          <g>
            {MAP_EDGES.map((edge) => {
              const d = getEdgePathD(edge);
              const meta = TERRAIN_META[edge.terrain];
              const isHighlighted = hoveredPathEdgeIds.has(edge.id);
              const isBlocked = Boolean(state.blockedEdges?.[edge.id]);
              const mid = getEdgeMidpoint(edge);

              return (
                <g key={edge.id}>
                  {/* Dark contrast under-stroke */}
                  <path
                    d={d}
                    fill="none"
                    stroke="#090e1a"
                    strokeWidth={isHighlighted ? 9 : isBlocked ? 8 : mapStyle === 'tactical' ? 6 : 5.5}
                    strokeOpacity={isHighlighted || isBlocked ? 0.92 : mapStyle === 'tactical' ? 0.85 : 0.6}
                    strokeLinecap="round"
                  />
                  {/* Terrain-colored route segment */}
                  <path
                    d={d}
                    fill="none"
                    stroke={isBlocked ? '#f43f5e' : isHighlighted ? '#fde047' : meta.color}
                    strokeWidth={isHighlighted ? 5.5 : isBlocked ? 4.5 : mapStyle === 'tactical' ? 3.8 : 3.2}
                    strokeOpacity={isHighlighted || isBlocked ? 1 : mapStyle === 'tactical' ? 0.95 : 0.88}
                    strokeDasharray={isBlocked ? '8 6' : isHighlighted ? undefined : meta.dashArray}
                    strokeLinecap="round"
                  />
                  {/* V3 Sables Mouvants Road Blockage Emblem */}
                  {isBlocked && (
                    <g pointerEvents="none" transform={`translate(${mid.x}, ${mid.y})`}>
                      <circle r={12} fill="#881337" stroke="#fbbf24" strokeWidth={2} />
                      <line x1={-5} y1={-5} x2={5} y2={5} stroke="#fef3c7" strokeWidth={2.4} strokeLinecap="round" />
                      <line x1={5} y1={-5} x2={-5} y2={5} stroke="#fef3c7" strokeWidth={2.4} strokeLinecap="round" />
                    </g>
                  )}
                  {/* Terrain PM cost badge directly visible on every route segment (adapts live when a unit is selected) */}
                  {!isBlocked && (() => {
                    const selectedCost =
                      selectedUnits.length > 0
                        ? getGroupEdgeMovementCost(state, selectedUnits, edge, edge.to)
                        : null;
                    const isImpassableForSelected =
                      selectedUnits.length > 0 && selectedCost === null;
                    const costLabel =
                      selectedCost !== null
                        ? `${selectedCost}`
                        : edge.terrain === 'air'
                          ? `A${meta.wingedCost}`
                          : `${meta.baseCost}`;
                    const isWideLabel = costLabel.length > 1;
                    return (
                      <g
                        pointerEvents="none"
                        opacity={isImpassableForSelected && !isHighlighted ? 0.48 : 0.96}
                      >
                        <rect
                          x={mid.x - (isWideLabel ? 13 : 10)}
                          y={mid.y - 10}
                          width={isWideLabel ? 26 : 20}
                          height={20}
                          rx={10}
                          fill="#09101f"
                          fillOpacity={0.92}
                          stroke={isHighlighted ? '#fde047' : meta.color}
                          strokeWidth={isHighlighted ? 2 : 1.5}
                        />
                        <text
                          x={mid.x}
                          y={mid.y + 3.5}
                          textAnchor="middle"
                          fill={
                            isHighlighted
                              ? '#fef08a'
                              : edge.terrain === 'air'
                                ? '#7dd3fc'
                                : '#f3ead8'
                          }
                          fontSize={isWideLabel ? '9.5' : '10.5'}
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight="700"
                        >
                          {costLabel}
                        </text>
                      </g>
                    );
                  })()}
                </g>
              );
            })}
          </g>

          {/* Coordinated Assault Support Lines (adjacent allied units contributing to hovered combat) */}
          {combatPreview && combatPreview.supportingNodeIds.length > 0 && (
            <g pointerEvents="none">
              {combatPreview.supportingNodeIds.map((srcId) => {
                const src = NODE_BY_ID[srcId];
                const dst = NODE_BY_ID[combatPreview.nodeId];
                if (!src || !dst) return null;
                const mx = (src.x + dst.x) / 2;
                const my = (src.y + dst.y) / 2;
                return (
                  <g key={`support_${srcId}_${combatPreview.nodeId}`}>
                    <line
                      x1={src.x}
                      y1={src.y}
                      x2={dst.x}
                      y2={dst.y}
                      stroke="#090e1a"
                      strokeWidth={7}
                      strokeOpacity={0.85}
                      strokeLinecap="round"
                    />
                    <line
                      x1={src.x}
                      y1={src.y}
                      x2={dst.x}
                      y2={dst.y}
                      stroke="#38bdf8"
                      strokeWidth={3.5}
                      strokeDasharray="7 5"
                      strokeLinecap="round"
                    />
                    <rect
                      x={mx - 31}
                      y={my - 9}
                      width={62}
                      height={18}
                      rx={4}
                      fill="#0c4a6e"
                      stroke="#38bdf8"
                      strokeWidth={1.3}
                    />
                    <text
                      x={mx}
                      y={my + 3.5}
                      textAnchor="middle"
                      fill="#e0f2fe"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="700"
                    >
                      SOUTIEN
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {/* Graph Nodes (22 Kaelimnor Cités / Sites) */}
          <g>
            {MAP_NODES.map((node) => {
              const unitsHere = unitsByNode[node.id] ?? [];
              const influenceOwner = state.influenceByNode[node.id];
              const watchtowerOwner = state.watchtowersByNode[node.id];
              const reach = reachableMap[node.id];
              const isInfluenceEligible = influenceEligibleSet.has(node.id);
              const isExpressAnchorable = expressAnchorableSet.has(node.id);
              const isExpressSelected =
                state.activeTool === 'influence' && expressAnchorTargetNodeId === node.id;
              const isSelectedNode = selectedUnit?.nodeId === node.id;
              const isHovered = hoveredNodeId === node.id;

              const isShrouded = Boolean(state.shroudedNodes[node.id]);
              const isQuicksand = Boolean(state.quicksandNodes[node.id]);
              const isArcadiaTruced = Boolean(
                state.trucedNodes?.[node.id] || (state.arcadiaTruce && node.isArcadiaRegion),
              );
              const isMonolith = Boolean(state.monolithEmpoweredNodes[node.id]);

              const ownerColor = influenceOwner
                ? state.players[influenceOwner].color
                : '#c8a96e';

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  data-interactive-node="true"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  onClick={() => handleNodeClick(node.id)}
                >
                  {/* Reachable Dijkstra Pulse Ring */}
                  {reach && (
                    <circle
                      r={31}
                      fill={
                        reach.triggersCombat
                          ? 'rgba(244, 63, 94, 0.22)'
                          : effectiveMoveBoost
                            ? 'rgba(125, 211, 252, 0.24)'
                            : 'rgba(56, 189, 248, 0.2)'
                      }
                      stroke={
                        reach.triggersCombat
                          ? '#fb7185'
                          : effectiveMoveBoost
                            ? '#7dd3fc'
                            : '#38bdf8'
                      }
                      strokeWidth={isHovered ? 3.5 : 2.5}
                      className="svg-pulse-ring"
                    />
                  )}

                  {/* Anchored Influence Placement Highlight Ring */}
                  {isInfluenceEligible && (
                    <circle
                      r={33}
                      fill="rgba(217, 119, 6, 0.24)"
                      stroke="#fbbf24"
                      strokeWidth={3}
                      className="svg-pulse-ring"
                    />
                  )}

                  {/* Express Anchor (+2 Lumineths) Highlight Ring */}
                  {!isInfluenceEligible && isExpressAnchorable && (
                    <g>
                      <circle
                        r={33}
                        fill={isExpressSelected ? 'rgba(56, 189, 248, 0.28)' : 'rgba(56, 189, 248, 0.16)'}
                        stroke={isExpressSelected ? '#fde047' : '#38bdf8'}
                        strokeWidth={isExpressSelected ? 3.4 : 2.6}
                        strokeDasharray="6 4"
                      />
                      <g transform="translate(0, -34)" pointerEvents="none">
                        <rect
                          x={-26}
                          y={-9}
                          width={52}
                          height={16}
                          rx={4}
                          fill="#082f49"
                          stroke="#38bdf8"
                          strokeWidth={1.3}
                        />
                        <text
                          x={0}
                          y={2.5}
                          textAnchor="middle"
                          fill="#e0f2fe"
                          fontSize="9"
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight="700"
                        >
                          +{EXPRESS_ANCHOR_COST_LUMINETH} Lum.
                        </text>
                      </g>
                    </g>
                  )}

                  {/* Selected Unit Origin Halo */}
                  {isSelectedNode && (
                    <>
                      <circle
                        r={31}
                        fill="none"
                        stroke="#fde047"
                        strokeOpacity={0.35}
                        strokeWidth={5}
                      />
                      <circle
                        r={28}
                        fill="none"
                        stroke="#fde047"
                        strokeWidth={3}
                      />
                    </>
                  )}

                  {/* Status Auras (Brume / Sables / Trêve) */}
                  {isShrouded && (
                    <circle
                      r={27}
                      fill="rgba(56, 189, 248, 0.14)"
                      stroke="#7dd3fc"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                    />
                  )}
                  {isQuicksand && (
                    <circle
                      r={27}
                      fill="rgba(217, 119, 6, 0.2)"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      strokeDasharray="6 3"
                    />
                  )}
                  {isArcadiaTruced && (
                    <circle
                      r={29}
                      fill="rgba(20, 184, 166, 0.14)"
                      stroke="#2dd4bf"
                      strokeWidth={2}
                    />
                  )}

                  {/* Core Node Medallion */}
                  <circle
                    r={18}
                    fill="#0f172a"
                    fillOpacity={0.92}
                    stroke={
                      reach
                        ? reach.triggersCombat
                          ? '#fb7185'
                          : '#38bdf8'
                        : isInfluenceEligible
                          ? '#fbbf24'
                          : ownerColor
                    }
                    strokeWidth={influenceOwner || isHovered ? 3 : 2}
                  />

                  {/* Subtle inner brass ring */}
                  <circle
                    r={13}
                    fill={influenceOwner ? `${ownerColor}24` : 'rgba(243, 234, 216, 0.06)'}
                    stroke={ownerColor}
                    strokeOpacity={0.45}
                    strokeWidth={1}
                  />

                  {/* Influence Cube Emblem (top-left of node) */}
                  {influenceOwner && (
                    <g transform="translate(-17, -17)">
                      <rect
                        x={-8}
                        y={-8}
                        width={16}
                        height={16}
                        rx={3}
                        fill={state.players[influenceOwner].color}
                        stroke="#090e1a"
                        strokeWidth={2}
                      />
                      {/* Crown silhouette */}
                      <path
                        d="M -4.5 3 L -5 -3 L -2 -0.5 L 0 -4 L 2 -0.5 L 5 -3 L 4.5 3 Z"
                        fill="#090e1a"
                      />
                    </g>
                  )}

                  {/* Watchtower Fortification Emblem (top-right of node) */}
                  {watchtowerOwner && (
                    <g transform="translate(17, -17)">
                      <rect
                        x={-9}
                        y={-9}
                        width={18}
                        height={18}
                        rx={3}
                        fill={state.balance === -3 ? '#475569' : '#d97706'}
                        stroke="#090e1a"
                        strokeWidth={2}
                      />
                      {/* Rook/Tower silhouette */}
                      <path
                        d="M -4 5 L -4 -2 L -5 -2 L -5 -5 L -2.5 -5 L -2.5 -3.5 L -1 -3.5 L -1 -5 L 1 -5 L 1 -3.5 L 2.5 -3.5 L 2.5 -5 L 5 -5 L 5 -2 L 4 -2 L 4 5 Z"
                        fill="#090e1a"
                      />
                      {state.balance === -3 && (
                        <line x1={-7} y1={-7} x2={7} y2={7} stroke="#38bdf8" strokeWidth={2} />
                      )}
                    </g>
                  )}

                  {/* Deployed Kra'el Unit Tokens on this site */}
                  {unitsHere.map((unit, idx) => {
                    const spread = unitsHere.length === 1 ? 0 : (idx - (unitsHere.length - 1) / 2) * 24;
                    const uColor = state.players[unit.owner].color;
                    const isUnitSelected = selectedUnitIdSet.has(unit.id);
                    const str = getUnitEffectiveStrength(unit);
                    const isWeakened = (unit.attritionLoss ?? 0) > 0;
                    const isActiveOwnersUnit = unit.owner === state.activePlayer;
                    const isMobilizing = isActiveOwnersUnit && Boolean(unit.recruitedThisTurn);
                    const isMoved = isActiveOwnersUnit && Boolean(unit.hasMovedThisTurn);
                    const isLockedThisTurn = isMobilizing || isMoved;
                    const tokenStroke = isUnitSelected
                      ? '#fde047'
                      : isLockedThisTurn
                        ? '#64748b'
                        : uColor;

                    return (
                      <g
                        key={unit.id}
                        transform={`translate(${spread}, -2)`}
                        opacity={isLockedThisTurn && !isUnitSelected ? 0.64 : 1}
                        onClick={(e) => {
                          if (
                            canInteract &&
                            unit.owner === state.activePlayer &&
                            state.activeTool !== 'influence' &&
                            !reach
                          ) {
                            e.stopPropagation();
                            if (e.shiftKey) {
                              onSelectUnit(unit.id, true);
                            } else {
                              onSelectUnit(
                                isUnitSelected && selectedUnits.length === 1 ? null : unit.id,
                                false,
                              );
                            }
                          }
                        }}
                      >
                        {/* Token base (4 distinct faction shapes) */}
                        {unit.owner === 'p1' ? (
                          <polygon
                            points="0,-14 13,0 0,14 -13,0"
                            fill="#0c1527"
                            stroke={tokenStroke}
                            strokeWidth={isUnitSelected ? 3 : 2.2}
                            strokeDasharray={isLockedThisTurn ? '3 2' : undefined}
                          />
                        ) : unit.owner === 'p2' ? (
                          <polygon
                            points="0,-14 12,-7 12,7 0,14 -12,7 -12,-7"
                            fill="#220c14"
                            stroke={tokenStroke}
                            strokeWidth={isUnitSelected ? 3 : 2.2}
                            strokeDasharray={isLockedThisTurn ? '3 2' : undefined}
                          />
                        ) : unit.owner === 'p3' ? (
                          <polygon
                            points="0,-13 12,-9 10,4 0,14 -10,4 -12,-9"
                            fill="#06241a"
                            stroke={tokenStroke}
                            strokeWidth={isUnitSelected ? 3 : 2.2}
                            strokeDasharray={isLockedThisTurn ? '3 2' : undefined}
                          />
                        ) : (
                          <rect
                            x={-11.5}
                            y={-11.5}
                            width={23}
                            height={23}
                            rx={3.5}
                            fill="#1d0f2b"
                            stroke={tokenStroke}
                            strokeWidth={isUnitSelected ? 3 : 2.2}
                            strokeDasharray={isLockedThisTurn ? '3 2' : undefined}
                          />
                        )}

                        {/* Winged vs Ground Kra'el Emblem */}
                        {unit.type === 'winged' ? (
                          /* Winged dragon wings SVG */
                          <path
                            d="M 0 -5 L 7 -8 L 9 -1 L 4 2 L 0 -1 L -4 2 L -9 -1 L -7 -8 Z M 0 -1 L 0 6"
                            fill={isLockedThisTurn ? '#94a3b8' : uColor}
                            stroke={isLockedThisTurn ? '#94a3b8' : uColor}
                            strokeWidth={0.8}
                          />
                        ) : (
                          /* Ground armored shield & blade SVG */
                          <path
                            d="M 0 -7 L 6 -4 L 5 3 L 0 7 L -5 3 L -6 -4 Z"
                            fill={isLockedThisTurn ? '#94a3b8' : uColor}
                          />
                        )}

                        {/* Strength numeral micro-badge (rose border if weakened by attrition) */}
                        <circle
                          cx={9}
                          cy={9}
                          r={6.5}
                          fill="#090e1a"
                          stroke={isWeakened ? '#fb7185' : tokenStroke}
                          strokeWidth={1.3}
                        />
                        <text
                          x={9}
                          y={12}
                          textAnchor="middle"
                          fill={isWeakened ? '#fda4af' : '#f8fafc'}
                          fontSize="8.5"
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight="700"
                        >
                          {str}
                        </text>

                        {/* V3 Mutation / Monolith movement buff micro-indicators */}
                        {(unit.canUseAirAndTerrain || unit.canCrossWater) && (
                          <circle cx={-9} cy={9} r={4} fill="#38bdf8" stroke="#090e1a" strokeWidth={1} />
                        )}
                        {unit.monolithFlatMoveThisTurn && (
                          <circle cx={9} cy={-9} r={4} fill="#fbbf24" stroke="#090e1a" strokeWidth={1} />
                        )}

                        {/* Moved / Mobilizing micro-badge on top-left of active player's unit */}
                        {isLockedThisTurn && (
                          <g transform="translate(-10, -10)">
                            <circle
                              r={6.2}
                              fill={isMobilizing ? '#78350f' : '#1e293b'}
                              stroke={isMobilizing ? '#fbbf24' : '#94a3b8'}
                              strokeWidth={1.2}
                            />
                            <text
                              x={0}
                              y={2.8}
                              textAnchor="middle"
                              fill={isMobilizing ? '#fef3c7' : '#e2e8f0'}
                              fontSize="7.5"
                              fontFamily="JetBrains Mono, monospace"
                              fontWeight="700"
                            >
                              {isMobilizing ? 'M' : '✓'}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}

                  {/* Dijkstra PM Cost Tag when reachable */}
                  {reach && (
                    <g transform="translate(0, -32)">
                      <rect
                        x={-22}
                        y={-10}
                        width={44}
                        height={18}
                        rx={4}
                        fill={reach.triggersCombat ? '#881337' : '#0c4a6e'}
                        stroke={reach.triggersCombat ? '#fb7185' : '#38bdf8'}
                        strokeWidth={1.5}
                      />
                      <text
                        x={0}
                        y={3}
                        textAnchor="middle"
                        fill="#f8fafc"
                        fontSize="10.5"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="700"
                      >
                        {reach.cost} PM
                      </text>
                    </g>
                  )}

                  {/* City Name Cartographic Label */}
                  <g transform="translate(0, 31)" pointerEvents="none">
                    <rect
                      x={-(node.name.length * 3.8 + 10)}
                      y={-10}
                      width={node.name.length * 7.6 + 20}
                      height={19}
                      rx={3}
                      fill="#0b1120"
                      fillOpacity={0.86}
                      stroke={isHovered || isSelectedNode ? '#d97706' : '#a1834f'}
                      strokeOpacity={isHovered || isSelectedNode ? 0.9 : 0.4}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fill="#f3ead8"
                      fontSize="11.5"
                      fontFamily="Cinzel, serif"
                      fontWeight="600"
                    >
                      {node.name}
                    </text>
                  </g>

                  {/* Turbulence / Monolith small text indicator */}
                  {(node.isTimeCorridor || isMonolith) && (
                    <text
                      x={0}
                      y={48}
                      textAnchor="middle"
                      fill="#7dd3fc"
                      fontSize="9"
                      fontWeight="600"
                    >
                      {isMonolith ? 'Monolithe +1 Déf' : 'Turbulences (+1 PM ailé)'}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
          </svg>
        </div>
      </div>

      {/* Top-Left Contextual Status Prompt (only shown when actively moving or placing Influence) */}
      {(selectedUnit || state.activeTool === 'influence') && canInteract && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute left-3 top-3 z-20 rounded-md border border-[#a1834f]/45 bg-[#0f172a]/94 px-3.5 py-2 shadow-lg backdrop-blur-sm max-w-[445px]"
        >
          {selectedUnit ? (
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2.5">
                {selectedUnits.length > 1 ? (
                  <Users className="h-4 w-4 text-[#fde047] shrink-0" />
                ) : selectedUnit.type === 'winged' ? (
                  <Wind className="h-4 w-4 text-[#38bdf8] shrink-0" />
                ) : (
                  <Shield className="h-4 w-4 text-[#fbbf24] shrink-0" />
                )}
                <div>
                  <div className="font-semibold text-[#f3ead8]">
                    {selectedUnits.length > 1
                      ? `Groupe de ${selectedUnits.length} Kra’els (Force ${Math.min(MAX_COMBAT_STRENGTH, selectedGroupStrength)}/${MAX_COMBAT_STRENGTH}) à ${NODE_BY_ID[selectedUnit.nodeId]?.name}`
                      : `${selectedUnit.type === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'} (Force ${selectedGroupStrength}) à ${NODE_BY_ID[selectedUnit.nodeId]?.name}`}
                  </div>
                  {isSelectedMoveLocked ? (
                    <div className="text-[#fbbf24] font-medium">
                      Déplacement désactivé : {selectedMoveBlockReason}
                    </div>
                  ) : (
                    <div className="text-[#94a3b8]">
                      Budget Dijkstra{selectedUnits.length > 1 ? ' (unité la plus lente)' : ''} :{' '}
                      <span
                        className={`font-mono-num font-semibold ${
                          effectiveMoveBoost ? 'text-[#7dd3fc]' : 'text-[#38bdf8]'
                        }`}
                      >
                        {selectedBudget} PM{effectiveMoveBoost ? ` (Boost +${BOOST_MOVE_BONUS_PM})` : ''}
                      </span>{' '}
                      {selectedUnits.every((u) => u.type === 'winged')
                        ? '· Vol : survole ennemis, Sables & Océan Sombre'
                        : '· 1 déplacement max / unité / tour (1 Action)'}
                    </div>
                  )}
                </div>
              </div>

              {/* Boosted Move Toggle (+1 PM for 1 Lumineth) */}
              {!isSelectedMoveLocked && (
                <div className="flex items-center justify-between gap-2 border-t border-[#a1834f]/25 pt-1.5">
                  <label
                    title={
                      canBoostNow
                        ? `Dépenser 1 Lumineth lors de la validation du déplacement pour augmenter le budget de +${BOOST_MOVE_BONUS_PM} PM (Non ailé ${BASE_GROUND_MOVE_POINTS} → ${BASE_GROUND_MOVE_POINTS + BOOST_MOVE_BONUS_PM} PM · Ailé ${BASE_WINGED_MOVE_POINTS} → ${BASE_WINGED_MOVE_POINTS + BOOST_MOVE_BONUS_PM} PM)`
                        : `1 Lumineth requis pour activer le Boost +${BOOST_MOVE_BONUS_PM} PM`
                    }
                    className={`flex items-center gap-2 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors select-none ${
                      !canBoostNow
                        ? 'border-[#334155]/60 bg-[#0b1120]/70 text-[#64748b] cursor-not-allowed opacity-60'
                        : effectiveMoveBoost
                          ? 'border-[#38bdf8] bg-[#0c4a6e]/65 text-[#e0f2fe] cursor-pointer'
                          : 'border-[#38bdf8]/40 bg-[#0b1628] text-[#bae6fd] hover:border-[#38bdf8] cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={effectiveMoveBoost}
                      disabled={!canBoostNow}
                      onChange={(e) => setMoveBoostEnabled(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#38bdf8] cursor-pointer disabled:cursor-not-allowed"
                    />
                    <Zap className="h-3.5 w-3.5 text-[#38bdf8] shrink-0" />
                    <span>Booster (+{BOOST_MOVE_BONUS_PM} PM) — 1 Lumineth</span>
                  </label>
                  <span className="font-mono-num text-[10.5px] text-[#94a3b8] shrink-0">
                    {activePlayer.lumineths} Lum.
                  </span>
                </div>
              )}

              {/* Direct Express Anchor Option when standing on an unanchored, uninfluenced site */}
              {state.influenceByNode[selectedUnit.nodeId] !== state.activePlayer &&
                !isNodeAnchoredForPlayer(state, state.activePlayer, selectedUnit.nodeId) &&
                !state.units.some(
                  (u) => u.owner !== state.activePlayer && u.nodeId === selectedUnit.nodeId,
                ) && (
                  <div className="border-t border-[#a1834f]/25 pt-1.5">
                    {state.placedInfluenceThisTurn ? (
                      <div className="text-[11px] text-[#94a3b8]">
                        Pose d’Influence déjà effectuée ce tour (max 1 cube / tour).
                      </div>
                    ) : canExpressAnchor(state, state.activePlayer, selectedUnit.nodeId) ? (
                      <button
                        type="button"
                        onClick={() => onPlaceInfluence(selectedUnit.nodeId, true)}
                        className="flex w-full items-center justify-center gap-1.5 rounded border border-[#38bdf8]/70 bg-[#0c4a6e]/75 hover:bg-[#0369a1]/80 px-2.5 py-1.5 text-[11px] font-semibold text-[#e0f2fe] transition-colors cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#fbbf24] shrink-0" />
                        <span>
                          Poser Influence — Ancrage express (1 PA · {getEffectiveInfluenceCost(state, state.activePlayer)} Or · {EXPRESS_ANCHOR_COST_LUMINETH} Lum.)
                        </span>
                      </button>
                    ) : (
                      <div className="text-[11px] text-[#94a3b8]">
                        Cité non ancrée : attendez le tour suivant ou utilisez{' '}
                        <span className="text-[#7dd3fc] font-medium">
                          Ancrage express (1 PA · {getEffectiveInfluenceCost(state, state.activePlayer)} Or · {EXPRESS_ANCHOR_COST_LUMINETH} Lum.)
                        </span>
                      </div>
                    )}
                  </div>
                )}

              {coLocatedOwnUnits.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-[#a1834f]/25 pt-1.5">
                  {coLocatedOwnUnits.map((u, idx) => {
                    const isPicked = selectedUnitIdSet.has(u.id);
                    const uStr = getUnitEffectiveStrength(u);
                    const uLocked = Boolean(u.hasMovedThisTurn || u.recruitedThisTurn);
                    const wouldExceedCap =
                      !isPicked && selectedGroupStrength + uStr > MAX_COMBAT_STRENGTH;
                    const disabledChip = uLocked || wouldExceedCap || isSelectedMoveLocked;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        disabled={disabledChip}
                        onClick={() => onSelectUnit(u.id, true)}
                        title={
                          u.recruitedThisTurn
                            ? 'En mobilisation ce tour (recrutée ce tour : ne peut ni se déplacer ni attaquer)'
                            : u.hasMovedThisTurn
                              ? 'Déjà déplacée ce tour (1 déplacement max / unité / tour)'
                              : wouldExceedCap
                                ? `Plafond strict de Force ${MAX_COMBAT_STRENGTH} par groupe atteint`
                                : isPicked
                                  ? 'Retirer du groupe'
                                  : 'Ajouter au déplacement groupé'
                        }
                        className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          isPicked && !uLocked
                            ? 'border-[#fde047] bg-[#fde047]/15 text-[#fef08a]'
                            : 'border-[#a1834f]/35 bg-[#1b2436] text-[#cbd5e1] hover:border-[#38bdf8]'
                        }`}
                      >
                        {u.type === 'winged' ? (
                          <Wind className="h-3 w-3 text-[#38bdf8]" />
                        ) : (
                          <Shield className="h-3 w-3 text-[#fbbf24]" />
                        )}
                        <span>
                          {u.type === 'winged' ? 'Ailé' : 'Non ailé'} #{idx + 1} ({uStr})
                        </span>
                        {u.recruitedThisTurn ? (
                          <span className="text-[9.5px] text-[#fbbf24]">· Mobilisation</span>
                        ) : u.hasMovedThisTurn ? (
                          <span className="text-[9.5px] text-[#94a3b8]">· Déplacé</span>
                        ) : null}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={coLocatedMovableCount < 2}
                    onClick={() => onSelectNodeGroup(selectedUnit.nodeId)}
                    title={
                      coLocatedMovableCount < 2
                        ? 'Au moins 2 unités disponibles (non déplacées / non mobilisées) requises pour grouper'
                        : `Grouper les unités mobiles (max Force ${MAX_COMBAT_STRENGTH})`
                    }
                    className="ml-auto rounded border border-[#38bdf8]/45 bg-[#0c4a6e]/40 hover:bg-[#0c4a6e]/70 px-2 py-0.5 text-[11px] font-medium text-[#bae6fd] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    Grouper (max {MAX_COMBAT_STRENGTH})
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2.5">
                <Crown className="h-4 w-4 text-[#fbbf24] shrink-0" />
                <div>
                  <div className="font-semibold text-[#f3ead8]">Poser un cube d’Influence</div>
                  <div className="text-[#94a3b8]">
                    Cité ancrée (or) : 1 PA + {getEffectiveInfluenceCost(state, state.activePlayer)} Or.
                    {expressAnchorableSet.size > 0 && (
                      <span className="text-[#7dd3fc]">
                        {' '}
                        Cité non ancrée (cyan) : Ancrage express (+{EXPRESS_ANCHOR_COST_LUMINETH} Lum.).
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {expressAnchorTargetNodeId &&
                canExpressAnchor(state, state.activePlayer, expressAnchorTargetNodeId) && (
                  <div className="border-t border-[#38bdf8]/30 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        const target = expressAnchorTargetNodeId;
                        setExpressAnchorTargetNodeId(null);
                        onPlaceInfluence(target, true);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded border border-[#38bdf8] bg-[#0c4a6e]/85 hover:bg-[#0284c7] px-3 py-1.5 text-[11px] font-bold text-[#f0f9ff] shadow transition-colors cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#fbbf24] shrink-0" />
                      <span>
                        Poser Influence — Ancrage express à {NODE_BY_ID[expressAnchorTargetNodeId]?.name} (1 PA · {getEffectiveInfluenceCost(state, state.activePlayer)} Or · {EXPRESS_ANCHOR_COST_LUMINETH} Lum.)
                      </span>
                    </button>
                  </div>
                )}
            </div>
          )}
        </div>
      )}

      {/* Deterministic Attrition Combat Preview Card (shown when hovering a reachable enemy site) */}
      {combatPreview && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-md border border-[#fb7185]/60 bg-[#0f172a]/95 px-4 py-3 shadow-2xl backdrop-blur-sm min-w-[350px] max-w-[460px]">
          <div className="flex items-center justify-between gap-4 border-b border-[#a1834f]/25 pb-2">
            <div className="flex items-center gap-2 text-xs font-display font-bold tracking-wide text-[#f3ead8]">
              <Swords className="h-4 w-4 text-[#fb7185] shrink-0" />
              <span>Attrition (max 3) · {NODE_BY_ID[combatPreview.nodeId]?.name}</span>
            </div>
            <span className="font-mono-num text-[11px] text-[#fda4af] shrink-0">
              {state.fragileTruceThisTurn ? '0 Blessure (Trêve)' : '+1 Blessure chacun'}
            </span>
          </div>

          <div
            className="mt-1.5 text-[11px] font-semibold"
            style={{
              color:
                combatPreview.outcome === 'attacker_wins'
                  ? '#4ade80'
                  : combatPreview.outcome === 'tie'
                    ? '#fbbf24'
                    : '#fb7185',
            }}
          >
            {combatPreview.outcomeSummary}
          </div>

          {combatPreview.supportingNodeIds.length > 0 && (
            <div className="mt-1 text-[10.5px] font-medium text-[#38bdf8]">
              Assaut coordonné : soutien adjacent depuis{' '}
              {combatPreview.supportingNodeIds.map((id) => NODE_BY_ID[id]?.name ?? id).join(', ')}
            </div>
          )}

          <div className="mt-2 grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="flex items-baseline justify-between font-semibold" style={{ color: state.players[combatPreview.attackerId].color }}>
                <span>Attaquant</span>
                <span className="font-mono-num text-base">{combatPreview.attackerStrength}/3</span>
              </div>
              <div className="mt-1 space-y-0.5 text-[11px] text-[#cbd5e1]">
                {combatPreview.attackerBreakdown.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
                <div className="pt-0.5 text-[10.5px] font-medium text-[#e8d5a8]">
                  {combatPreview.attackerRemaining > 0
                    ? `Issue : conserve ${combatPreview.attackerRemaining}`
                    : combatPreview.attackerUnits.length > 1
                      ? 'Issue : unités engagées perdues'
                      : 'Issue : unité perdue (Réserve)'}
                </div>
              </div>
            </div>

            <div className="border-l border-[#a1834f]/25 pl-3">
              <div className="flex items-baseline justify-between font-semibold" style={{ color: state.players[combatPreview.defenderId].color }}>
                <span>Défenseur</span>
                <span className="font-mono-num text-base">{combatPreview.defenderStrength}/3</span>
              </div>
              <div className="mt-1 space-y-0.5 text-[11px] text-[#cbd5e1]">
                {combatPreview.defenderBreakdown.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
                <div className="pt-0.5 text-[10.5px] font-medium text-[#e8d5a8]">
                  {combatPreview.defenderRemaining > 0
                    ? `Issue : conserve ${combatPreview.defenderRemaining}`
                    : combatPreview.defenderAirRetreatNodeId
                      ? `Issue : site perdu · Ailé esquive vers ${NODE_BY_ID[combatPreview.defenderAirRetreatNodeId]?.name}`
                      : 'Issue : site & unités perdus'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hovered Node Inspector (bottom-left of map) */}
      {hoveredNode && !combatPreview && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-md border border-[#a1834f]/35 bg-[#0f172a]/92 px-3 py-2 text-xs shadow-lg backdrop-blur-sm max-w-[300px]">
          <div className="flex items-center justify-between gap-3">
            <span className="font-display font-semibold text-[#f3ead8]">{hoveredNode.name}</span>
            <span className="text-[11px] text-[#94a3b8]">{hoveredNode.region}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#cbd5e1]">
            <span>
              Contrôle :{' '}
              {state.influenceByNode[hoveredNode.id]
                ? state.players[state.influenceByNode[hoveredNode.id]].name
                : 'Neutre'}
            </span>
            {state.watchtowersByNode[hoveredNode.id] && (
              <>
                <span className="text-[#a1834f]/60">·</span>
                <span className="text-[#fbbf24]">
                  Tour de guet ({state.balance === -3 ? 'neutralisée +0' : '+1 déf., max 3'})
                </span>
              </>
            )}
            {hoveredNode.isTimeCorridor && (
              <>
                <span className="text-[#a1834f]/60">·</span>
                <span className="text-[#38bdf8]">Turbulences (+1 PM ailés)</span>
              </>
            )}
            {hoveredNode.isDarkOceanBorder && (
              <>
                <span className="text-[#a1834f]/60">·</span>
                <span className="text-[#7dd3fc]">Rive Océan Sombre</span>
              </>
            )}
          </div>
          {canInteract &&
            state.influenceByNode[hoveredNode.id] !== state.activePlayer &&
            state.units.some(
              (u) => u.owner === state.activePlayer && u.nodeId === hoveredNode.id,
            ) && (
              <div className="mt-1.5 border-t border-[#a1834f]/20 pt-1 text-[11px]">
                {state.placedInfluenceThisTurn ? (
                  <span className="text-[#94a3b8]">
                    Influence : limite atteinte (1 cube max par tour)
                  </span>
                ) : !isNodeAnchoredForPlayer(state, state.activePlayer, hoveredNode.id) ? (
                  <span className="text-[#fbbf24] font-medium">
                    Ancrage requis (ou Ancrage express : +{EXPRESS_ANCHOR_COST_LUMINETH} Lumineths)
                  </span>
                ) : (
                  (() => {
                    const reason = getInfluenceBlockReason(
                      state,
                      state.activePlayer,
                      hoveredNode.id,
                    );
                    return reason ? (
                      <span className="text-[#94a3b8]">Influence : {reason}</span>
                    ) : (
                      <span className="text-[#4ade80] font-medium">
                        Site ancré · Influence posable (1 Action + {getEffectiveInfluenceCost(state, state.activePlayer)} Or)
                      </span>
                    );
                  })()
                )}
              </div>
            )}
          {canInteract &&
            (unitsByNode[hoveredNode.id] ?? []).some(
              (u) =>
                u.owner === state.activePlayer &&
                (u.recruitedThisTurn || u.hasMovedThisTurn),
            ) && (
              <div className="mt-1.5 border-t border-[#a1834f]/20 pt-1 text-[11px] text-[#94a3b8]">
                {(unitsByNode[hoveredNode.id] ?? [])
                  .filter(
                    (u) =>
                      u.owner === state.activePlayer &&
                      (u.recruitedThisTurn || u.hasMovedThisTurn),
                  )
                  .map((u) => (
                    <div key={u.id} className={u.recruitedThisTurn ? 'text-[#fbbf24]' : 'text-[#94a3b8]'}>
                      {u.type === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'} :{' '}
                      {u.recruitedThisTurn
                        ? 'En mobilisation (défense active)'
                        : 'Déjà déplacé ce tour'}
                    </div>
                  ))}
              </div>
            )}
        </div>
      )}

      {/* Map Viewport Controls (top-right of map) */}
      <div className="absolute right-3 top-3 z-20 flex flex-col gap-1.5">
        <div className="flex items-center gap-1 rounded-md border border-[#a1834f]/35 bg-[#0f172a]/90 p-1 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => setMapStyle(mapStyle === 'illustrated' ? 'tactical' : 'illustrated')}
            title="Basculer entre carte illustrée et vue tactique"
            className="flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium text-[#f3ead8] hover:bg-[#1e293b] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Layers className="h-3.5 w-3.5 text-[#d97706]" />
            <span>{mapStyle === 'illustrated' ? 'Carte illustrée' : 'Vue tactique'}</span>
          </button>
          <span className="h-4 w-px bg-[#a1834f]/30" />
          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            title="Afficher la légende des terrains"
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showLegend ? 'bg-[#d97706]/25 text-[#fef3c7]' : 'text-[#cbd5e1] hover:bg-[#1e293b]'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Légende</span>
          </button>
        </div>

        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(2))))}
            aria-label="Zoom avant"
            className="flex h-7 w-7 items-center justify-center rounded border border-[#a1834f]/35 bg-[#0f172a]/90 text-[#f3ead8] hover:border-[#d97706] cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.2).toFixed(2))))}
            aria-label="Zoom arrière"
            className="flex h-7 w-7 items-center justify-center rounded border border-[#a1834f]/35 bg-[#0f172a]/90 text-[#f3ead8] hover:border-[#d97706] cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            aria-label="Ajuster la carte à l’écran"
            title="Ajuster à l’écran"
            className="flex h-7 w-7 items-center justify-center rounded border border-[#a1834f]/35 bg-[#0f172a]/90 text-[#f3ead8] hover:border-[#d97706] cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Collapsible Terrain & Token Legend */}
        {showLegend && (
          <div className="rounded-md border border-[#a1834f]/40 bg-[#0f172a]/95 p-3 text-[11px] text-[#cbd5e1] shadow-xl backdrop-blur-sm w-[260px]">
            <div className="font-display text-xs font-semibold text-[#e8d5a8] mb-2">
              Coûts des terrains (Sol {BASE_GROUND_MOVE_POINTS} PM · Ailé {BASE_WINGED_MOVE_POINTS} PM)
            </div>
            <div className="space-y-1.5">
              {Object.entries(TERRAIN_META).map(([key, meta]) => (
                <div key={key} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-1 w-5 rounded"
                      style={{
                        backgroundColor: meta.color,
                        borderBottom: meta.dashArray ? `2px dashed ${meta.color}` : undefined,
                      }}
                    />
                    <span className="text-[#f3ead8]">{meta.label}</span>
                  </div>
                  <span className="font-mono-num text-[10px] text-[#94a3b8]">
                    {key === 'air' ? 'Ailé 2' : `${meta.baseCost} / ${meta.wingedCost}`}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-2.5 border-t border-[#a1834f]/25 pt-2 space-y-1 text-[10.5px] text-[#94a3b8]">
              <div>
                <strong className="text-[#38bdf8]">Kra’el ailé ({BASE_WINGED_MOVE_POINTS} PM · F1) :</strong> -1 PM terrains, survole ennemis & Sables, traverse Océan Sombre, <em>Esquive aérienne</em> si vaincu seul en défense
              </div>
              <div>
                <strong className="text-[#fbbf24]">Kra’el non ailé ({BASE_GROUND_MOVE_POINTS} PM · F2) :</strong> Coûts standards, maître des sièges & garnisons (Montagne 3 PM : Boost requis)
              </div>
              <div>
                <strong className="text-[#f3ead8]">Boost :</strong> +{BOOST_MOVE_BONUS_PM} PM pour 1 Lum. · 1 déplacement/unité/tour
              </div>
              <div>
                <strong className="text-[#f3ead8]">Surpuissance :</strong> Surcharge (+1 PA : 3 Or + 1 Lum.) · Soin (2 Lum.) · Ancrage express (+{EXPRESS_ANCHOR_COST_LUMINETH} Lum.)
              </div>
              <div>
                <strong className="text-[#f3ead8]">Mobilisation (M) :</strong> ne bouge ni n’attaque le tour de recrutement
              </div>
              <div>
                <strong className="text-[#f3ead8]">Tours de guet :</strong> {state.watchtowerPool}/6 en réserve
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
