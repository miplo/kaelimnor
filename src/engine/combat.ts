import { ADJACENCY_BY_NODE, NODE_BY_ID } from '../data/mapData';
import { CombatPreview, GameState, PlayerId, Unit } from '../types/game';

/** Strict combat strength ceiling per city in both attack and defense */
export const MAX_COMBAT_STRENGTH = 3;

/** Effective strength of a single Kra'el unit on the map (minimum 1 while deployed) */
export function getUnitEffectiveStrength(unit: Unit): number {
  const base = unit.type === 'ground' ? 2 : 1;
  return Math.max(1, base + unit.bonusStrength - (unit.attritionLoss ?? 0));
}

/** Pick the strongest unit belonging to `owner` on `nodeId` */
export function getStrongestUnitOnNode(
  state: GameState,
  nodeId: string,
  owner: PlayerId,
): Unit | null {
  const units = state.units.filter((u) => u.nodeId === nodeId && u.owner === owner);
  if (units.length === 0) return null;
  return units.reduce((best, cur) =>
    getUnitEffectiveStrength(cur) > getUnitEffectiveStrength(best) ? cur : best,
  );
}

/**
 * Returns allied units stationed on cities directly adjacent to `targetNodeId`
 * (excluding the moving `attackerUnits` themselves) that can provide coordinated assault support.
 * Only Winged Kra'els (or mutated ground Kra'els) can provide support across an aerial-only corridor.
 */
export function getAdjacentSupportingUnits(
  state: GameState,
  attackerOwner: PlayerId,
  movingUnitIds: Set<string>,
  targetNodeId: string,
): Unit[] {
  const edgesToTarget = ADJACENCY_BY_NODE[targetNodeId] ?? [];
  const landAdjNodes = new Set(
    edgesToTarget.filter((n) => n.edge.terrain !== 'air').map((n) => n.neighborId),
  );
  const airOnlyAdjNodes = new Set(
    edgesToTarget
      .filter((n) => n.edge.terrain === 'air' && !landAdjNodes.has(n.neighborId))
      .map((n) => n.neighborId),
  );
  return state.units.filter((u) => {
    if (u.owner !== attackerOwner || movingUnitIds.has(u.id) || u.recruitedThisTurn) {
      return false;
    }
    if (landAdjNodes.has(u.nodeId)) return true;
    if (airOnlyAdjNodes.has(u.nodeId)) {
      return u.type === 'winged' || Boolean(u.canUseAirAndTerrain);
    }
    return false;
  });
}

/**
 * Finds an adjacent enemy-free site where a lone defending Winged Kra'el can escape in flight
 * via Esquive aérienne (prefers friendly-controlled / allied sites, then any enemy-free adjacent site).
 * Returns `null` if completely surrounded by enemy units.
 */
export function findWingedEvasionNode(
  state: GameState,
  fromNodeId: string,
  owner: PlayerId,
  excludeNodeId?: string,
): string | null {
  const neighbors = (ADJACENCY_BY_NODE[fromNodeId] ?? []).map((n) => n.neighborId);
  const enemyFree = neighbors.filter(
    (nId) =>
      nId !== excludeNodeId &&
      !state.units.some((u) => u.nodeId === nId && u.owner !== owner),
  );
  if (enemyFree.length === 0) return null;

  const friendly = enemyFree.find(
    (nId) =>
      state.influenceByNode[nId] === owner ||
      state.units.some((u) => u.owner === owner && u.nodeId === nId) ||
      state.players[owner]?.startingNodeId === nId,
  );
  return friendly ?? enemyFree[0];
}

/**
 * Strictly deterministic Kaelimnor Attrition Combat Strength Calculator (zero dice):
 * - Supports single-unit AND grouped attacks (`attackerInput: Unit | Unit[]`), plus
 *   coordinated assault support from allied units stationed on adjacent cities.
 * - Effective Force in attack and defense is strictly capped at 3 per city (`Math.min(3, rawForce)`).
 * - Watchtower grants +1 in defense (included in the cap of 3), neutralized (+0) if Balance == -3
 *   or ignored by attacker's Arsenal de Valdris.
 * - Technologie de Forgeron grants +1 defense (capped at 3) until next turn & blocks next combat wound.
 * - Esquive aérienne: if a lone Winged Kra'el loses in defense and has an enemy-free adjacent site,
 *   it escapes in flight instead of being eliminated to Reserve (site & Influence are still lost).
 * - In ALL combat outcomes, BOTH attacker and defender immediately suffer 1 Wound (unless shielded).
 */
export function calculateCombatPreview(
  state: GameState,
  attackerInput: Unit | Unit[],
  targetNodeId: string,
): CombatPreview | null {
  const attackerUnits = Array.isArray(attackerInput) ? attackerInput : [attackerInput];
  if (attackerUnits.length === 0) return null;
  const attackerUnit = attackerUnits[0];
  const attackerOwner = attackerUnit.owner;

  const enemyUnits = state.units.filter(
    (u) => u.nodeId === targetNodeId && u.owner !== attackerOwner,
  );
  if (enemyUnits.length === 0) return null;
  const defenderId: PlayerId = enemyUnits[0].owner;
  const defenderUnit = getStrongestUnitOnNode(state, targetNodeId, defenderId);
  if (!defenderUnit) return null;

  const attackerPlayer = state.players[attackerOwner];
  const movingIdSet = new Set(attackerUnits.map((u) => u.id));

  // --- Attacker Strength (engaged group + adjacent coordinated support + Arsenal, strictly capped at 3) ---
  const movingStrengthSum = attackerUnits.reduce(
    (sum, u) => sum + getUnitEffectiveStrength(u),
    0,
  );
  let rawAtk = movingStrengthSum;
  const atkBreakdown: string[] = [];

  if (attackerUnits.length === 1) {
    const aStr = getUnitEffectiveStrength(attackerUnit);
    atkBreakdown.push(
      attackerUnit.type === 'ground'
        ? `Kra’el non ailé (Force ${aStr})`
        : `Kra’el ailé (Force ${aStr})`,
    );
    if (attackerUnit.bonusStrength > 0) {
      atkBreakdown.push(`inclut Mutation Kra’el (+${attackerUnit.bonusStrength})`);
    }
    if ((attackerUnit.attritionLoss ?? 0) > 0) {
      atkBreakdown.push(`Attrition subie (-${attackerUnit.attritionLoss})`);
    }
  } else {
    atkBreakdown.push(
      `Assaut groupé (${attackerUnits.length} unités · Force ${movingStrengthSum})`,
    );
  }

  // Coordinated assault support from allied units on adjacent cities
  const supportingUnits = getAdjacentSupportingUnits(
    state,
    attackerOwner,
    movingIdSet,
    targetNodeId,
  );
  const supportingNodeIds = Array.from(new Set(supportingUnits.map((u) => u.nodeId)));
  if (supportingUnits.length > 0) {
    const supportStr = supportingUnits.reduce(
      (sum, u) => sum + getUnitEffectiveStrength(u),
      0,
    );
    rawAtk += supportStr;
    const nodeNames = supportingNodeIds
      .map((nId) => NODE_BY_ID[nId]?.name ?? nId)
      .join(', ');
    atkBreakdown.push(`Soutien adjacent (+${supportStr} · ${nodeNames})`);
  }

  const hasArsenal = attackerPlayer.activeEffects.some(
    (e) => e.defId === 'arsenal_de_valdris',
  );
  if (hasArsenal) {
    rawAtk += 1;
    atkBreakdown.push('Arsenal de Valdris (+1 · ignore Tours)');
  }

  const activeEventId = state.activeEvent?.id;
  if (activeEventId === 'fureur_des_armes') {
    rawAtk += 1;
    atkBreakdown.push('Évènement Fureur des Armes (+1 att.)');
  }

  const atk = Math.min(MAX_COMBAT_STRENGTH, rawAtk);
  if (rawAtk > MAX_COMBAT_STRENGTH) {
    atkBreakdown.push(`Plafond strict (max ${MAX_COMBAT_STRENGTH})`);
  }

  // --- Defender Strength (defending garrison + bonuses + Watchtower +1, strictly capped at 3) ---
  const defenderUnitsOnSite = enemyUnits.filter((u) => u.owner === defenderId);
  const defUnitsTotal = defenderUnitsOnSite.reduce(
    (sum, u) => sum + getUnitEffectiveStrength(u),
    0,
  );
  let rawDef = defUnitsTotal;
  const defBreakdown: string[] = [];

  if (defenderUnitsOnSite.length === 1) {
    const d = defenderUnitsOnSite[0];
    const dStr = getUnitEffectiveStrength(d);
    defBreakdown.push(
      d.type === 'ground'
        ? `Kra’el non ailé (Force ${dStr})`
        : `Kra’el ailé (Force ${dStr})`,
    );
    if (d.bonusStrength > 0) {
      defBreakdown.push(`inclut Mutation Kra’el (+${d.bonusStrength})`);
    }
    if ((d.attritionLoss ?? 0) > 0) {
      defBreakdown.push(`Attrition subie (-${d.attritionLoss})`);
    }
  } else {
    defBreakdown.push(
      `Garnison (${defenderUnitsOnSite.length} unités · Force ${defUnitsTotal})`,
    );
  }

  if (state.balance === 3) {
    rawDef += 1;
    defBreakdown.push('Balance +3 Parmiologie extrême (+1)');
  }
  if (activeEventId === 'remparts_d_acier') {
    rawDef += 1;
    defBreakdown.push('Évènement Remparts d’Acier (+1 déf.)');
  }
  if (hasForgeronCombatShield(state, defenderId)) {
    rawDef += 1;
    defBreakdown.push('Technologie de Forgeron (+1 déf.)');
  }
  const monolithBuff = state.monolithEmpoweredNodes[targetNodeId];
  if (monolithBuff && monolithBuff.owner === defenderId) {
    rawDef += 1;
    defBreakdown.push('Éveil des Monolithes (+1)');
  }

  const hasWatchtower = state.watchtowersByNode[targetNodeId] === defenderId;
  const eclipseWatchtower = activeEventId === 'eclipse_des_tours';
  const watchtowerNeutralized =
    hasWatchtower && (state.balance === -3 || hasArsenal || eclipseWatchtower);
  const watchtowerActive = hasWatchtower && !watchtowerNeutralized;

  if (watchtowerActive) {
    rawDef += 1;
    defBreakdown.push('Tour de guet (+1, inclus dans max 3)');
  } else if (watchtowerNeutralized) {
    defBreakdown.push(
      hasArsenal
        ? 'Tour de guet ignorée par Arsenal de Valdris (+0)'
        : eclipseWatchtower
          ? 'Tour de guet neutralisée par Éclipse des Tours (+0)'
          : 'Tour de guet neutralisée par Balance -3 (+0)',
    );
  }

  const def = Math.min(MAX_COMBAT_STRENGTH, rawDef);
  if (rawDef > MAX_COMBAT_STRENGTH) {
    defBreakdown.push(`Plafond strict (max ${MAX_COMBAT_STRENGTH})`);
  }

  const outcome: CombatPreview['outcome'] =
    atk > def ? 'attacker_wins' : atk === def ? 'tie' : 'defender_wins';

  let attackerRemaining = 0;
  let defenderRemaining = 0;
  let defenderAirRetreatNodeId: string | null = null;
  let outcomeSummary = '';

  const woundTag = state.fragileTruceThisTurn
    ? '0 Blessure (Trêve Fragile)'
    : '+1 Blessure chacun';

  if (outcome === 'attacker_wins') {
    attackerRemaining = atk - def;
    defenderRemaining = 0;
    const isLoneDefendingWinged =
      defenderUnitsOnSite.length === 1 && defenderUnitsOnSite[0].type === 'winged';
    if (isLoneDefendingWinged) {
      defenderAirRetreatNodeId = findWingedEvasionNode(state, targetNodeId, defenderId);
    }
    outcomeSummary = defenderAirRetreatNodeId
      ? `Conquête (Att. conserve ${attackerRemaining} · Ailé esquive vers ${NODE_BY_ID[defenderAirRetreatNodeId]?.name}) · ${woundTag}`
      : `Conquête (Att. conserve ${attackerRemaining} · Déf. éliminé) · ${woundTag}`;
  } else if (outcome === 'defender_wins') {
    attackerRemaining = 0;
    defenderRemaining = def - atk;
    outcomeSummary = `Défense (Att. éliminé · Déf. conserve ${defenderRemaining}) · ${woundTag}`;
  } else if (atk >= 2) {
    attackerRemaining = atk - 1;
    defenderRemaining = def - 1;
    outcomeSummary = `Égalité ${atk}v${def} (-1 force & recul chacun) · ${woundTag}`;
  } else {
    attackerRemaining = 1;
    defenderRemaining = 1;
    outcomeSummary = `Égalité 1v1 (0 perte & recul chacun) · ${woundTag}`;
  }

  return {
    attackerId: attackerOwner,
    defenderId,
    nodeId: targetNodeId,
    attackerUnit,
    attackerUnits,
    supportingNodeIds,
    defenderUnit,
    attackerStrength: atk,
    defenderStrength: def,
    attackerRemaining,
    defenderRemaining,
    attackerBreakdown: atkBreakdown,
    defenderBreakdown: defBreakdown,
    watchtowerActive,
    watchtowerNeutralized,
    defenderAirRetreatNodeId,
    outcome,
    outcomeSummary,
  };
}

/**
 * Finds a valid adjacent retreat site belonging to `owner` (no enemy units present,
 * AND controlled by `owner`'s Influence, occupied by `owner`'s unit, or `owner`'s starting citadel).
 * Ground units only retreat along non-air corridors; Winged units may use aerial corridors too.
 * Returns `null` if no valid adjacent friendly site exists (unit returns to Reserve).
 */
export function findRetreatNode(
  state: GameState,
  fromNodeId: string,
  owner: PlayerId,
  preferredNodeId?: string,
  allowAirEdges = false,
): string | null {
  const neighbors = (ADJACENCY_BY_NODE[fromNodeId] ?? [])
    .filter((n) => allowAirEdges || n.edge.terrain !== 'air')
    .map((n) => n.neighborId);

  const isOwnedRetreatSite = (nodeId: string): boolean => {
    const hasEnemy = state.units.some((u) => u.nodeId === nodeId && u.owner !== owner);
    if (hasEnemy) return false;
    const hasOwnInfluence = state.influenceByNode[nodeId] === owner;
    const hasOwnUnit = state.units.some((u) => u.nodeId === nodeId && u.owner === owner);
    const isStarting = state.players[owner].startingNodeId === nodeId;
    return hasOwnInfluence || hasOwnUnit || isStarting;
  };

  if (preferredNodeId && neighbors.includes(preferredNodeId) && isOwnedRetreatSite(preferredNodeId)) {
    return preferredNodeId;
  }

  for (const nId of neighbors) {
    if (isOwnedRetreatSite(nId)) {
      return nId;
    }
  }

  return null;
}

/** Checks if player has V3 Technologie de Forgeron active (+1 Defense cap 3 & negates next combat wound until player's next turn) */
export function hasForgeronCombatShield(state: GameState, playerId: PlayerId): boolean {
  return Boolean(state.forgeronShieldByPlayer?.[playerId]);
}
