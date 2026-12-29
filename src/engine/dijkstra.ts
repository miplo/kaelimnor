import { ADJACENCY_BY_NODE, NODE_BY_ID, TERRAIN_META } from '../data/mapData';
import { DijkstraNodeResult, GameState, MapEdge, Unit } from '../types/game';

/** Base Movement Points (PM) per Move action before Balance modifiers */
export const BASE_MOVE_POINTS = 4;
/** Extra PM granted when boosting a Move action with 1 Lumineth (4 PM -> 6 PM base) */
export const BOOST_MOVE_BONUS_PM = 2;

/** Returns total Movement Points (PM) available for a single Move action for a unit under the current Balance */
export function getUnitMovementBudget(
  state: GameState,
  unit: Unit,
  boosted = false,
): number {
  let pm = BASE_MOVE_POINTS + (boosted ? BOOST_MOVE_BONUS_PM : 0);
  if (state.balance === -1) {
    // Arcanie légère: +1 PM sur les déplacements de toutes les unités
    pm += 1;
  } else if (state.balance === -3 && unit.type === 'winged') {
    // Arcanie extrême: Kra'els ailés +1 PM supplémentaire
    pm += 1;
  }
  return pm;
}

/** Calculates exact PM cost for a given unit to traverse a single edge, or null if impassable */
export function getEdgeMovementCost(
  state: GameState,
  unit: Unit,
  edge: MapEdge,
  targetNodeId: string,
): number | null {
  const player = state.players[unit.owner];

  // V3 Sables Mouvants: road segment blockage token makes the segment strictly impassable until caster's next turn
  if (state.blockedEdges?.[edge.id]) {
    return null;
  }

  // Legacy Quicksand node compatibility check
  const quicksand = state.quicksandNodes[targetNodeId];
  if (quicksand && quicksand.caster !== unit.owner && !player.hasArmoredConvoyThisTurn) {
    return null;
  }

  const canUseAir = unit.type === 'winged' || Boolean(unit.canUseAirAndTerrain);

  // V3 Éveil des Monolithes: next movement this turn costs 1 PM per segment (ignores terrain)
  if (unit.monolithFlatMoveThisTurn) {
    if (edge.terrain === 'air' && !canUseAir) {
      return null;
    }
    return 1;
  }

  let cost: number;

  if (edge.terrain === 'air') {
    // Aerial route: winged Kra'els OR ground Kra'els mutated by V3 Mutation Kra'el
    if (!canUseAir) {
      return null;
    }
    cost = TERRAIN_META.air.wingedCost; // 2 PM
  } else if (edge.terrain === 'sea') {
    if (unit.canCrossWater) {
      cost = 2;
    } else {
      cost = unit.type === 'winged' ? TERRAIN_META.sea.wingedCost : TERRAIN_META.sea.baseCost;
    }
  } else {
    const base = TERRAIN_META[edge.terrain].baseCost;
    const ignoresForestMountain =
      unit.type === 'winged' ||
      (Boolean(unit.canUseAirAndTerrain) &&
        (edge.terrain === 'forest' || edge.terrain === 'mountain'));
    cost = ignoresForestMountain ? Math.max(1, base - 1) : base;
  }

  // Les Couloirs du Temps turbulence: +1 PM malus for winged Kra'els
  const fromNode = NODE_BY_ID[edge.from];
  const toNode = NODE_BY_ID[edge.to];
  if (
    unit.type === 'winged' &&
    !player.hasMonolithTurbulenceImmunityThisTurn &&
    (fromNode?.isTimeCorridor || toNode?.isTimeCorridor)
  ) {
    cost += 1;
  }

  return cost;
}

/**
 * BFS graph-distance helper (ignores terrain & road costs):
 * returns all nodes within `maxSegments` edges of `startNodeId` (excluding `startNodeId`).
 * Used by V3 Conduit Arcanique (up to 3 segments max).
 */
export function getNodesWithinSegments(
  startNodeId: string,
  maxSegments: number,
): { nodeId: string; segments: number }[] {
  const visited = new Set<string>([startNodeId]);
  const queue: { nodeId: string; segments: number }[] = [{ nodeId: startNodeId, segments: 0 }];
  const results: { nodeId: string; segments: number }[] = [];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.segments >= maxSegments) continue;
    for (const { neighborId } of ADJACENCY_BY_NODE[cur.nodeId] ?? []) {
      if (visited.has(neighborId)) continue;
      visited.add(neighborId);
      const next = { nodeId: neighborId, segments: cur.segments + 1 };
      results.push(next);
      queue.push(next);
    }
  }

  return results;
}

/** Checks whether entering `nodeId` would trigger a combat that is currently forbidden */
export function getCombatBlockReason(
  state: GameState,
  attackerUnit: Unit,
  targetNodeId: string,
): string | null {
  const enemyUnits = state.units.filter(
    (u) => u.nodeId === targetNodeId && u.owner !== attackerUnit.owner,
  );
  if (enemyUnits.length === 0) return null;

  // Brume de Dissimulation protects the defender's targeted site
  const shroud = state.shroudedNodes[targetNodeId];
  if (shroud && shroud.owner !== attackerUnit.owner) {
    return 'Protégé par Brume de Dissimulation';
  }

  // V3 Accord d'Arcadia forbids initiating combat on the chosen site until caster's next turn
  if (state.trucedNodes?.[targetNodeId]) {
    return 'Trêve active (Accord d’Arcadia)';
  }

  // Legacy Accord d'Arcadia compatibility
  const targetNode = NODE_BY_ID[targetNodeId];
  if (state.arcadiaTruce && targetNode?.isArcadiaRegion) {
    return 'Trêve active (Accord d’Arcadia)';
  }

  return null;
}

/** Returns the PM budget of a group of units (strictly limited by the slowest unit) */
export function getGroupMovementBudget(
  state: GameState,
  units: Unit[],
  boosted = false,
): number {
  if (units.length === 0) return BASE_MOVE_POINTS + (boosted ? BOOST_MOVE_BONUS_PM : 0);
  return Math.min(...units.map((u) => getUnitMovementBudget(state, u, boosted)));
}

/** Returns the edge PM cost for a group of units (slowest unit's cost; null if impassable for any unit) */
export function getGroupEdgeMovementCost(
  state: GameState,
  units: Unit[],
  edge: MapEdge,
  targetNodeId: string,
): number | null {
  if (units.length === 0) return null;
  let maxCost = 0;
  for (const u of units) {
    const c = getEdgeMovementCost(state, u, edge, targetNodeId);
    if (c === null) return null;
    if (c > maxCost) maxCost = c;
  }
  return maxCost;
}

/**
 * Real Dijkstra shortest-path solver for a single unit or a co-located group of units.
 * A group strictly uses the PM budget and per-segment terrain cost of its slowest unit,
 * stopping path expansion at enemy-occupied sites (entering initiates combat).
 */
export function computeGroupReachableNodes(
  state: GameState,
  units: Unit[],
  boosted = false,
): Record<string, DijkstraNodeResult> {
  if (units.length === 0) return {};
  const leadUnit = units[0];
  const startId = leadUnit.nodeId;
  // All units in a group must share the exact same owner and starting city
  if (units.some((u) => u.owner !== leadUnit.owner || u.nodeId !== startId)) {
    return {};
  }
  // Units that already moved this turn or are mobilizing after recruitment cannot move (alone or in a group)
  if (units.some((u) => u.hasMovedThisTurn || u.recruitedThisTurn)) {
    return {};
  }

  const maxPM = getGroupMovementBudget(state, units, boosted);
  const dist: Record<string, number> = { [startId]: 0 };
  const prev: Record<string, string | null> = { [startId]: null };
  const visited = new Set<string>();
  const queue: { nodeId: string; cost: number }[] = [{ nodeId: startId, cost: 0 }];

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const current = queue.shift()!;

    if (visited.has(current.nodeId)) continue;
    visited.add(current.nodeId);

    // Entering an enemy-occupied site ends movement immediately in combat
    if (current.nodeId !== startId) {
      const hasEnemies = state.units.some(
        (u) => u.nodeId === current.nodeId && u.owner !== leadUnit.owner,
      );
      if (hasEnemies) {
        continue;
      }
    }

    const neighbors = ADJACENCY_BY_NODE[current.nodeId] ?? [];
    for (const { edge, neighborId } of neighbors) {
      if (visited.has(neighborId)) continue;

      const stepCost = getGroupEdgeMovementCost(state, units, edge, neighborId);
      if (stepCost === null) continue;

      const nextCost = current.cost + stepCost;
      if (nextCost > maxPM) continue;

      const blockReason = getCombatBlockReason(state, leadUnit, neighborId);
      if (blockReason) {
        continue;
      }

      if (dist[neighborId] === undefined || nextCost < dist[neighborId]) {
        dist[neighborId] = nextCost;
        prev[neighborId] = current.nodeId;
        queue.push({ nodeId: neighborId, cost: nextCost });
      }
    }
  }

  const results: Record<string, DijkstraNodeResult> = {};
  for (const [nodeId, cost] of Object.entries(dist)) {
    if (nodeId === startId) continue;

    const path: string[] = [];
    let cur: string | null = nodeId;
    while (cur !== null) {
      path.unshift(cur);
      cur = prev[cur] ?? null;
    }

    const triggersCombat = state.units.some(
      (u) => u.nodeId === nodeId && u.owner !== leadUnit.owner,
    );

    results[nodeId] = {
      nodeId,
      cost,
      path,
      triggersCombat,
    };
  }

  return results;
}

/** Single-unit convenience wrapper around computeGroupReachableNodes */
export function computeReachableNodes(
  state: GameState,
  unit: Unit,
  boosted = false,
): Record<string, DijkstraNodeResult> {
  return computeGroupReachableNodes(state, [unit], boosted);
}
