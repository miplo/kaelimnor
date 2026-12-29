import { CARD_DEF_BY_ID, getEffectiveCardCost } from '../data/cardCatalog';
import { ADJACENCY_BY_NODE, MAP_EDGES, MAP_NODES, NODE_BY_ID } from '../data/mapData';
import {
  AIDifficulty,
  AIPersonality,
  BalanceValue,
  CardDef,
  DeckType,
  GameState,
  PlayerId,
  Unit,
  UnitType,
} from '../types/game';
import {
  calculateCombatPreview,
  getUnitEffectiveStrength,
  MAX_COMBAT_STRENGTH,
} from './combat';
import {
  computeGroupReachableNodes,
  computeReachableNodes,
  getNodesWithinSegments,
} from './dijkstra';
import {
  canBoostMove,
  canBuyCard,
  canExpressAnchor,
  canHarvestGold,
  canHarvestLumineth,
  canHealWithLumineth,
  canMoveUnit,
  canPlaceInfluence,
  canPlayCard,
  canRecruitUnwinged,
  canRecruitWinged,
  canUseSurcharge,
  clampBalance,
  countInfluenceOnMap,
  GameAction,
  getDeployableNodes,
  getEffectiveInfluenceCost,
  getEffectiveSurchargeGoldCost,
  getEligibleWatchtowerNodes,
  getExpressAnchorableNodes,
  getInfluencePlaceableNodes,
  getMaxActionsThisTurn,
  getMaxInfluence,
  getVanguardDeployableNodes,
  hasCoastalPresence,
  hasConnectedCities,
  hasDesertControl,
  hasEnemyFreeSupplyLine,
  hasWestControl,
  isFreeActionCard,
  isValidGroupMove,
  isValidMove,
  MAX_GOLD,
  MAX_LUMINETH,
  SURCHARGE_COST_LUMINETH,
  verifyPlayerInvariants,
} from './gameReducer';

const STRATEGIC_HUBS = new Set([
  'arcadia',
  'kaeloria',
  'gardelys',
  'wavelyne',
  'solivara',
  'aerenthia',
]);

/** All 15 V3 instant cards */
const INSTANT_CARDS = new Set([
  'puits_d_essence',
  'distorsion_temporelle',
  'route_commerciale',
  'grand_dispensaire',
  'convoi_blinde',
  'charte_d_occupation',
  'ligne_de_ravitaillement',
  'technologie_de_forgeron',
  'arsenal_de_valdris',
  'stabilisation',
  'pillage_des_epaves',
  'emissaire_d_aerenthia',
  'treve_fragile',
  'mediation_des_anciens',
  'cycle_de_kaelimnor',
]);

/** All 15 V3 interactive cards — every single one has a deterministic AI prompt resolver */
const AI_SUPPORTED_INTERACTIVE_CARDS = new Set([
  'tempete_de_mana',
  'conduit_arcanique',
  'brume_de_dissimulation',
  'mutation_krael',
  'eveil_des_monolithes',
  'saut_d_ancrage',
  'siphon_de_lumineth',
  'vague_d_energie',
  'remparts_d_acier',
  'registre_de_la_guilde',
  'garnison_d_avant_garde',
  'sables_mouvants',
  'pretresse_d_auraclia',
  'accord_d_arcadia',
  'don_du_vortex',
]);

interface ScoredCandidate {
  action: GameAction;
  score: number;
  isSuboptimalSafe: boolean; // Used for Easy mode's 30% "correct but suboptimal" selection
}

function projectBalance(current: BalanceValue, shift: CardDef['balanceShift']): BalanceValue {
  if (shift === 'zero') return 0;
  if (shift === 'toward_zero') {
    if (current < 0) return clampBalance(current + 1);
    if (current > 0) return clampBalance(current - 1);
    return 0;
  }
  if (shift === 'invert') return clampBalance(-current);
  if (typeof shift === 'number' && shift !== 0) return clampBalance(current + shift);
  return current;
}

function getPreferredDecks(personality: AIPersonality): DeckType[] {
  if (personality === 'batisseur') return ['parmiologie', 'equilibre', 'arcanie'];
  if (personality === 'arcaniste') return ['arcanie', 'equilibre', 'parmiologie'];
  return ['equilibre', 'parmiologie', 'arcanie'];
}

/** Finds best (enemyUnit, freeAdjacentDest) target for V3 Tempête de Mana */
function findBestTempeteTarget(
  state: GameState,
  aiId: PlayerId,
): { unitId: string; nodeId: string; score: number } | null {
  let best: { unitId: string; nodeId: string; score: number } | null = null;

  for (const enemy of state.units) {
    if (enemy.owner === aiId) continue;
    if (state.shroudedNodes[enemy.nodeId]?.owner === enemy.owner) continue;

    const freeNeighbors = (ADJACENCY_BY_NODE[enemy.nodeId] ?? [])
      .map((e) => e.neighborId)
      .filter((nId) => !state.units.some((u) => u.nodeId === nId));
    if (freeNeighbors.length === 0) continue;

    const isAnchoredOnUnclaimed =
      !enemy.arrivedThisTurn && state.influenceByNode[enemy.nodeId] !== enemy.owner;
    const isNearMySite = (ADJACENCY_BY_NODE[enemy.nodeId] ?? []).some(
      (e) =>
        state.influenceByNode[e.neighborId] === aiId ||
        state.units.some((u) => u.owner === aiId && u.nodeId === e.neighborId),
    );

    for (const dest of freeNeighbors) {
      // Avoid pushing enemy onto our undefended Influence!
      if (state.influenceByNode[dest] === aiId) continue;
      let val = 58;
      if (isAnchoredOnUnclaimed) val += 22; // Breaks their anchoring!
      if (isNearMySite) val += 12;
      if (STRATEGIC_HUBS.has(enemy.nodeId) && !STRATEGIC_HUBS.has(dest)) val += 8;
      if (!best || val > best.score) {
        best = { unitId: enemy.id, nodeId: dest, score: val };
      }
    }
  }

  return best;
}

/** Finds best (ownUnit, targetNode) within 3 segments for V3 Conduit Arcanique */
function findBestConduitTarget(
  state: GameState,
  aiId: PlayerId,
): { unitId: string; nodeId: string; score: number } | null {
  const myUnits = state.units.filter((u) => u.owner === aiId);
  const myInfluenceCount = countInfluenceOnMap(state, aiId);
  let best: { unitId: string; nodeId: string; score: number } | null = null;

  for (const unit of myUnits) {
    const alliesHere = myUnits.filter((u) => u.nodeId === unit.nodeId).length;
    // Don't abandon our sole Influence or a site already waiting to claim Influence
    if (
      myInfluenceCount === 1 &&
      state.influenceByNode[unit.nodeId] === aiId &&
      alliesHere === 1
    ) {
      continue;
    }
    if (
      !unit.arrivedThisTurn &&
      state.influenceByNode[unit.nodeId] !== aiId &&
      alliesHere === 1
    ) {
      continue;
    }

    const within3 = getNodesWithinSegments(unit.nodeId, 3);
    for (const entry of within3) {
      if (entry.nodeId === unit.nodeId || entry.segments < 2) continue;
      const hasEnemy = state.units.some(
        (u) => u.nodeId === entry.nodeId && u.owner !== aiId,
      );
      if (hasEnemy) continue;
      const alreadyOwned =
        state.influenceByNode[entry.nodeId] === aiId ||
        state.units.some((u) => u.owner === aiId && u.nodeId === entry.nodeId);
      if (alreadyOwned) continue;

      let val = 64 + entry.segments * 4;
      if (
        state.influenceByNode[entry.nodeId] &&
        state.influenceByNode[entry.nodeId] !== aiId
      ) {
        val += 36; // Undefended enemy Influence strip via teleport!
      }
      if (STRATEGIC_HUBS.has(entry.nodeId)) val += 14;

      if (!best || val > best.score) {
        best = { unitId: unit.id, nodeId: entry.nodeId, score: val };
      }
    }
  }

  return best;
}

/** Finds best unanchored occupied site where AI can immediately anchor via V3 Saut d'Ancrage */
function findBestAnchorJumpUnit(state: GameState, aiId: PlayerId): Unit | null {
  const capturedSet = new Set(state.capturedThisTurnNodeIds ?? []);
  const myUnits = state.units.filter((u) => u.owner === aiId);
  const candidates = myUnits.filter((u) => {
    if (state.influenceByNode[u.nodeId] === aiId) return false;
    if (state.units.some((en) => en.owner !== aiId && en.nodeId === u.nodeId)) return false;
    return Boolean(u.arrivedThisTurn) || capturedSet.has(u.nodeId);
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const scoreA = STRATEGIC_HUBS.has(a.nodeId) ? 20 : 0;
    const scoreB = STRATEGIC_HUBS.has(b.nodeId) ? 20 : 0;
    return scoreB - scoreA;
  });
  return candidates[0];
}

/** Finds best site on map to trigger V3 Vague d'Énergie (pushes all adjacent enemy units) */
function findBestEnergyWaveNode(
  state: GameState,
  aiId: PlayerId,
): { nodeId: string; hitCount: number } | null {
  let best: { nodeId: string; hitCount: number } | null = null;
  for (const node of MAP_NODES) {
    const adjIds = (ADJACENCY_BY_NODE[node.id] ?? []).map((e) => e.neighborId);
    const hitUnits = state.units.filter(
      (u) =>
        u.owner !== aiId &&
        adjIds.includes(u.nodeId) &&
        state.shroudedNodes[u.nodeId]?.owner !== u.owner,
    );
    if (hitUnits.length === 0) continue;
    if (!best || hitUnits.length > best.hitCount) {
      best = { nodeId: node.id, hitCount: hitUnits.length };
    }
  }
  return best;
}

/** Finds best edge to block with V3 Sables Mouvants (between an enemy unit and an AI site) */
function findBestQuicksandEdge(state: GameState, aiId: PlayerId): string | null {
  const blocked = state.blockedEdges ?? {};
  let bestEdgeId: string | null = null;
  let bestScore = -1;

  for (const edge of MAP_EDGES) {
    if (blocked[edge.id]) continue;
    const fromMine =
      state.influenceByNode[edge.from] === aiId ||
      state.units.some((u) => u.owner === aiId && u.nodeId === edge.from);
    const toMine =
      state.influenceByNode[edge.to] === aiId ||
      state.units.some((u) => u.owner === aiId && u.nodeId === edge.to);
    const fromEnemy = state.units.some((u) => u.owner !== aiId && u.nodeId === edge.from);
    const toEnemy = state.units.some((u) => u.owner !== aiId && u.nodeId === edge.to);

    let score = 0;
    if ((fromMine && toEnemy) || (toMine && fromEnemy)) {
      score = 80;
      if (state.influenceByNode[edge.from] === aiId || state.influenceByNode[edge.to] === aiId) {
        score += 20;
      }
    } else if (fromEnemy || toEnemy) {
      score = 25;
    }

    if (score > bestScore) {
      bestScore = score;
      bestEdgeId = edge.id;
    }
  }

  return bestScore >= 60 ? bestEdgeId : null;
}

/** Finds best threatened site for V3 Accord d'Arcadia (no combat on that site until next turn) */
function findBestTruceNode(state: GameState, aiId: PlayerId): string | null {
  const truced = state.trucedNodes ?? {};
  const myOccupiedOrOwned = Array.from(
    new Set([
      ...state.units.filter((u) => u.owner === aiId).map((u) => u.nodeId),
      ...Object.entries(state.influenceByNode)
        .filter(([, o]) => o === aiId)
        .map(([nId]) => nId),
    ]),
  ).filter((nId) => !truced[nId]);

  let bestNode: string | null = null;
  let bestScore = -1;
  for (const nId of myOccupiedOrOwned) {
    const adjEnemies = (ADJACENCY_BY_NODE[nId] ?? []).filter((e) =>
      state.units.some((u) => u.owner !== aiId && u.nodeId === e.neighborId),
    ).length;
    if (adjEnemies === 0) continue;
    let score = 40 + adjEnemies * 20;
    if (state.influenceByNode[nId] === aiId) score += 25;
    if (STRATEGIC_HUBS.has(nId)) score += 10;
    if (score > bestScore) {
      bestScore = score;
      bestNode = nId;
    }
  }
  return bestNode;
}

/**
 * Evaluates how desirable a Balance shift is for the AI.
 * - Easy: returns 0 (never optimizes or counters Balance).
 * - Normal: gentle personality-aligned preference only (no opponent counter-play).
 * - Hard: full tactical Balance tier evaluation (own benefits + countering opponents).
 */
function scoreBalanceShift(
  state: GameState,
  aiId: PlayerId,
  def: CardDef,
  difficulty: AIDifficulty,
  personality: AIPersonality,
): number {
  if (difficulty === 'easy') return 0;

  const cur = state.balance;
  const next = projectBalance(cur, def.balanceShift);
  if (next === cur) return 0;

  let bonus = 0;

  // Personality inclination (applies to both Normal and Hard)
  if (personality === 'opportuniste') {
    const distCur = Math.abs(cur);
    const distNext = Math.abs(next);
    if (next === 0 && cur !== 0) bonus += 18;
    else if (distNext < distCur) bonus += 8;
    else if (distNext > distCur) bonus -= 6;
  } else if (personality === 'batisseur') {
    if (next > cur && next > 0) bonus += 8;
    if (next < 0 && next < cur) bonus -= 5;
  } else if (personality === 'arcaniste') {
    if (next < cur && next < 0) bonus += 8;
    if (next > 0 && next > cur) bonus -= 5;
  }

  // Normal stops here: coherent profile play without opponent anticipation/counter-play
  if (difficulty === 'normal') return bonus;

  // Hard: full tactical Balance tier optimization & opponent counter-play
  const ai = state.players[aiId];
  const myUnits = state.units.filter((u) => u.owner === aiId);
  const myWingedCount = myUnits.filter((u) => u.type === 'winged').length;
  const myWatchtowers = Object.values(state.watchtowersByNode).filter((o) => o === aiId).length;
  const enemyWatchtowers = Object.values(state.watchtowersByNode).filter((o) => o !== aiId).length;
  const enemyWingedCount = state.units.filter(
    (u) => u.owner !== aiId && u.type === 'winged',
  ).length;

  // Tier -3: Winged +1 PM, Arcanie -1 Lum, Neutralizes Watchtowers (+0 instead of +1)
  if (next === -3) {
    if (enemyWatchtowers > myWatchtowers) bonus += 18;
    if (myWingedCount >= 2) bonus += 12;
    if (myWatchtowers > 0) bonus -= 14;
  }
  // Tier -2: Arcanie -1 Gold
  if (next === -2 && personality === 'arcaniste') {
    bonus += 10;
  }
  // Tier -1: +1 PM for all units
  if (next === -1 && ai.actionCubes >= 2) {
    bonus += 10;
  }
  // Tier 0: Activates Emissaire d'Aerenthia if held in hand
  if (next === 0 && ai.hand.some((c) => c.defId === 'emissaire_d_aerenthia')) {
    bonus += 20;
  }
  // Tier +1: +1 Gold on next income phase
  if (next === 1 && ai.gold <= 4) {
    bonus += 9;
  }
  // Tier +2: Parmiologie -1 Gold
  if (next === 2 && personality === 'batisseur') {
    bonus += 10;
  }
  // Tier +3: +1 Defense, Free Recruit (0 Gold), Arcanie +1 Gold tax
  if (next === 3) {
    if (ai.unitReserve > 0 && ai.actionCubes >= 2) bonus += 16;
    if (myWatchtowers > 0 || countInfluenceOnMap(state, aiId) >= 4) bonus += 14;
    if (enemyWingedCount >= 2) bonus += 8;
  }

  // Counter-play: pull away from tiers currently helping an opponent strongly
  if (cur === 3 && enemyWatchtowers > 0 && next < 3) {
    bonus += 14;
  }
  if (cur === -3 && enemyWingedCount > myWingedCount && next > -3) {
    bonus += 12;
  }

  return bonus;
}

/**
 * Resolves an interactive card prompt opened by an AI player through the exact same
 * `RESOLVE_CARD_CHOICE` reducer action that human players use.
 */
function resolveAIPendingPrompt(state: GameState): GameAction | null {
  const prompt = state.pendingPrompt;
  if (!prompt) return null;
  const owner = state.players[prompt.playerId];
  if (!owner?.isAI) return null;

  if (prompt.type !== 'card_choice') {
    return { type: 'CANCEL_PROMPT' };
  }

  const aiId = prompt.playerId;
  const ai = state.players[aiId];
  const personality: AIPersonality = ai.aiPersonality ?? 'opportuniste';
  const ownUnits = state.units.filter((u) => u.owner === aiId);

  switch (prompt.defId) {
    case 'tempete_de_mana': {
      const target = findBestTempeteTarget(state, aiId);
      if (target) {
        return {
          type: 'RESOLVE_CARD_CHOICE',
          payload: { unitId: target.unitId, nodeId: target.nodeId },
        };
      }
      return { type: 'RESOLVE_CARD_CHOICE', payload: {} };
    }

    case 'conduit_arcanique': {
      const target = findBestConduitTarget(state, aiId);
      if (target) {
        return {
          type: 'RESOLVE_CARD_CHOICE',
          payload: { unitId: target.unitId, nodeId: target.nodeId },
        };
      }
      return { type: 'CANCEL_PROMPT' };
    }

    case 'brume_de_dissimulation': {
      const occupied = Array.from(new Set(ownUnits.map((u) => u.nodeId)));
      if (occupied.length === 0) return { type: 'CANCEL_PROMPT' };
      const bestNode =
        occupied.find((nId) => state.influenceByNode[nId] === aiId) ?? occupied[0];
      return { type: 'RESOLVE_CARD_CHOICE', payload: { nodeId: bestNode } };
    }

    case 'mutation_krael': {
      if (ownUnits.length === 0) return { type: 'CANCEL_PROMPT' };
      // Winged gets +1 Strength (up to cap 3); ground gets -1 PM forest/mountain & air route
      const wingedCandidate = ownUnits
        .filter((u) => u.type === 'winged' && u.bonusStrength < 2)
        .sort((a, b) => a.bonusStrength - b.bonusStrength)[0];
      const groundCandidate = ownUnits.find(
        (u) => u.type === 'ground' && !u.canUseAirAndTerrain,
      );
      const target = wingedCandidate ?? groundCandidate ?? ownUnits[0];
      return {
        type: 'RESOLVE_CARD_CHOICE',
        payload: { unitId: target.id },
      };
    }

    case 'eveil_des_monolithes': {
      const movableUnits = ownUnits.filter((u) => !u.hasMovedThisTurn && !u.recruitedThisTurn);
      if (movableUnits.length === 0) return { type: 'CANCEL_PROMPT' };
      const target =
        movableUnits.find((u) => !u.monolithFlatMoveThisTurn && u.type === 'ground') ??
        movableUnits.find((u) => !u.monolithFlatMoveThisTurn) ??
        movableUnits[0];
      return {
        type: 'RESOLVE_CARD_CHOICE',
        payload: { unitId: target.id },
      };
    }

    case 'saut_d_ancrage': {
      const target = findBestAnchorJumpUnit(state, aiId);
      if (target) {
        return {
          type: 'RESOLVE_CARD_CHOICE',
          payload: { unitId: target.id, nodeId: target.nodeId },
        };
      }
      return { type: 'RESOLVE_CARD_CHOICE', payload: {} };
    }

    case 'siphon_de_lumineth': {
      const opponents = state.playerOrder
        .filter((pid) => pid !== aiId)
        .sort((a, b) => state.players[b].lumineths - state.players[a].lumineths);
      if (opponents.length === 0) return { type: 'CANCEL_PROMPT' };
      return {
        type: 'RESOLVE_CARD_CHOICE',
        payload: { targetPlayerId: opponents[0] },
      };
    }

    case 'vague_d_energie': {
      const best = findBestEnergyWaveNode(state, aiId);
      if (!best) return { type: 'CANCEL_PROMPT' };
      return { type: 'RESOLVE_CARD_CHOICE', payload: { nodeId: best.nodeId } };
    }

    case 'remparts_d_acier': {
      const eligible = getEligibleWatchtowerNodes(state, aiId);
      if (eligible.length === 0) return { type: 'CANCEL_PROMPT' };
      const ranked = [...eligible].sort((a, b) => {
        const scoreNode = (nId: string) =>
          (state.influenceByNode[nId] === aiId ? 40 : 0) +
          (STRATEGIC_HUBS.has(nId) ? 20 : 0) +
          (state.units.some((u) => u.owner === aiId && u.nodeId === nId) ? 10 : 0);
        return scoreNode(b) - scoreNode(a);
      });
      return { type: 'RESOLVE_CARD_CHOICE', payload: { nodeId: ranked[0] } };
    }

    case 'registre_de_la_guilde': {
      const effInfCost = getEffectiveInfluenceCost(state, aiId);
      const goldRoom = MAX_GOLD - ai.gold;
      const lumRoom = MAX_LUMINETH - ai.lumineths;
      if (ai.lumineths >= 1 && goldRoom >= 1 && (ai.gold < effInfCost || personality !== 'arcaniste')) {
        const amt = Math.min(2, ai.lumineths, goldRoom);
        return { type: 'RESOLVE_CARD_CHOICE', payload: { tradeLumToGold: amt } };
      }
      if (ai.gold >= 1 && lumRoom >= 1) {
        const amt = Math.min(2, ai.gold, lumRoom);
        return { type: 'RESOLVE_CARD_CHOICE', payload: { tradeGoldToLum: amt } };
      }
      return {
        type: 'RESOLVE_CARD_CHOICE',
        payload: { mode: lumRoom >= goldRoom ? 'bonus_lum' : 'bonus_gold' },
      };
    }

    case 'garnison_d_avant_garde': {
      const deployable = getVanguardDeployableNodes(state, aiId);
      if (ai.unitReserve <= 0 || deployable.length === 0) {
        return { type: 'CANCEL_PROMPT' };
      }
      const unitType: UnitType = personality === 'arcaniste' ? 'winged' : 'ground';
      const preferred =
        deployable.find(
          (nId) =>
            state.influenceByNode[nId] !== aiId &&
            STRATEGIC_HUBS.has(nId) &&
            !state.units.some((u) => u.owner !== aiId && u.nodeId === nId),
        ) ??
        deployable.find(
          (nId) =>
            STRATEGIC_HUBS.has(nId) &&
            !state.units.some((u) => u.owner !== aiId && u.nodeId === nId),
        ) ??
        deployable.find((nId) => !state.units.some((u) => u.owner !== aiId && u.nodeId === nId)) ??
        deployable[0];
      return {
        type: 'RESOLVE_CARD_CHOICE',
        payload: { nodeId: preferred, unitType },
      };
    }

    case 'sables_mouvants': {
      const bestEdge = findBestQuicksandEdge(state, aiId) ?? MAP_EDGES[0]?.id;
      if (!bestEdge) return { type: 'CANCEL_PROMPT' };
      return { type: 'RESOLVE_CARD_CHOICE', payload: { edgeId: bestEdge } };
    }

    case 'pretresse_d_auraclia': {
      const preferredDecks = getPreferredDecks(personality);
      if (prompt.step === 1) {
        const chosenDeck = preferredDecks.find((d) => state.decks[d].length > 0);
        if (!chosenDeck) return { type: 'CANCEL_PROMPT' };
        return { type: 'RESOLVE_CARD_CHOICE', payload: { deck: chosenDeck } };
      }
      if (prompt.step === 2 && prompt.selectedDeck) {
        const topThree = state.decks[prompt.selectedDeck].slice(0, 3);
        if (topThree.length === 0) return { type: 'CANCEL_PROMPT' };
        // Prefer rare / high-impact instant cards among the top 3
        const ranked = [...topThree].sort((a, b) => {
          const defA = CARD_DEF_BY_ID[a.defId];
          const defB = CARD_DEF_BY_ID[b.defId];
          const valA =
            (defA?.rarity === 'rare' ? 30 : defA?.rarity === 'peu_commune' ? 15 : 5) +
            (INSTANT_CARDS.has(a.defId) ? 10 : 0);
          const valB =
            (defB?.rarity === 'rare' ? 30 : defB?.rarity === 'peu_commune' ? 15 : 5) +
            (INSTANT_CARDS.has(b.defId) ? 10 : 0);
          return valB - valA;
        });
        return {
          type: 'RESOLVE_CARD_CHOICE',
          payload: { topCardInstanceId: ranked[0].instanceId },
        };
      }
      return { type: 'CANCEL_PROMPT' };
    }

    case 'accord_d_arcadia': {
      const bestNode =
        findBestTruceNode(state, aiId) ??
        ownUnits[0]?.nodeId ??
        ai.startingNodeId;
      if (!bestNode) return { type: 'CANCEL_PROMPT' };
      return { type: 'RESOLVE_CARD_CHOICE', payload: { nodeId: bestNode } };
    }

    case 'don_du_vortex': {
      if (prompt.step === 1) {
        if (ownUnits.length === 0) return { type: 'CANCEL_PROMPT' };
        const myInfCount = countInfluenceOnMap(state, aiId);
        // Sacrifice a non-critical unit (avoid leaving our sole Influence undefended)
        const disposable =
          ownUnits.find((u) => {
            const alliesHere = ownUnits.filter((x) => x.nodeId === u.nodeId).length;
            return !(
              myInfCount === 1 &&
              state.influenceByNode[u.nodeId] === aiId &&
              alliesHere === 1
            );
          }) ?? ownUnits[0];
        return { type: 'RESOLVE_CARD_CHOICE', payload: { unitId: disposable.id } };
      }
      if (prompt.step === 2) {
        const preferredDecks = getPreferredDecks(personality);
        const chosenDeck = preferredDecks.find((d) => state.decks[d].length > 0);
        if (!chosenDeck) return { type: 'CANCEL_PROMPT' };
        return { type: 'RESOLVE_CARD_CHOICE', payload: { deck: chosenDeck } };
      }
      return { type: 'CANCEL_PROMPT' };
    }

    default:
      return { type: 'CANCEL_PROMPT' };
  }
}

/** Final strict anti-cheat gate: verifies every returned action through the exact shared rules validators */
function isLegalAIAction(state: GameState, aiId: PlayerId, action: GameAction): boolean {
  switch (action.type) {
    case 'END_TURN':
      return state.phase === 'actions' && !state.pendingPrompt && state.activePlayer === aiId;
    case 'PLACE_INFLUENCE':
      return canPlaceInfluence(state, aiId, action.nodeId, Boolean(action.expressAnchor));
    case 'MOVE_UNIT': {
      const ids =
        action.unitIds && action.unitIds.length > 0
          ? action.unitIds
          : action.unitId
            ? [action.unitId]
            : [];
      const boosted = Boolean(action.boosted);
      if (boosted && !canBoostMove(state, aiId)) return false;
      return (
        ids.length > 0 &&
        ids.every((id) => canMoveUnit(state, aiId, id)) &&
        isValidGroupMove(state, aiId, ids, action.targetNodeId, boosted)
      );
    }
    case 'DEPLOY_UNIT':
      return action.unitType === 'ground'
        ? canRecruitUnwinged(state, aiId, action.nodeId)
        : canRecruitWinged(state, aiId, action.nodeId);
    case 'BUY_CARD':
      return canBuyCard(state, aiId, action.deck);
    case 'HARVEST_RESOURCE':
      return action.resource === 'gold'
        ? canHarvestGold(state, aiId)
        : canHarvestLumineth(state, aiId);
    case 'USE_SURCHARGE':
      return canUseSurcharge(state, aiId);
    case 'HEAL_WOUND_LUMINETH':
      return canHealWithLumineth(state, aiId);
    case 'PLAY_CARD':
      return canPlayCard(state, aiId, action.cardInstanceId);
    case 'RESOLVE_CARD_CHOICE':
    case 'CANCEL_PROMPT':
      return Boolean(state.pendingPrompt && state.pendingPrompt.playerId === aiId);
    default:
      return false;
  }
}

/**
 * Evaluates whether spending 3 Gold + 1 Lumineth on Surcharge (+1 Action) unlocks a strong
 * strategic follow-up (placing Influence, Express Anchor, capturing an enemy city, or anti-Breach heal).
 */
function hasStrongSurchargeOpportunity(state: GameState, aiId: PlayerId): boolean {
  const ai = state.players[aiId];
  const goldAfter = ai.gold - getEffectiveSurchargeGoldCost(state);
  const lumAfter = ai.lumineths - SURCHARGE_COST_LUMINETH;
  if (goldAfter < 0 || lumAfter < 0) return false;

  const effectiveInfCost = getEffectiveInfluenceCost(state, aiId);
  const myUnits = state.units.filter((u) => u.owner === aiId);
  const myInfCount = countInfluenceOnMap(state, aiId);

  // 1. Can immediately place Influence (anchored or Express Anchor) with remaining resources (max 1/turn)
  if (
    !state.placedInfluenceThisTurn &&
    ai.influenceReserve > 0 &&
    myInfCount < getMaxInfluence(state) &&
    goldAfter >= effectiveInfCost
  ) {
    const capturedSet = new Set(state.capturedThisTurnNodeIds ?? []);
    const hasAnchoredSite = myUnits.some(
      (u) =>
        state.influenceByNode[u.nodeId] !== aiId &&
        !state.units.some((en) => en.owner !== aiId && en.nodeId === u.nodeId) &&
        !u.arrivedThisTurn &&
        !capturedSet.has(u.nodeId),
    );
    if (hasAnchoredSite) return true;

    if (lumAfter >= 2) {
      const hasUnanchoredSite = myUnits.some(
        (u) =>
          state.influenceByNode[u.nodeId] !== aiId &&
          !state.units.some((en) => en.owner !== aiId && en.nodeId === u.nodeId) &&
          (Boolean(u.arrivedThisTurn) || capturedSet.has(u.nodeId)),
      );
      if (hasUnanchoredSite) return true;
    }
  }

  // 2. Urgent anti-Breach heal when at 2 Wounds and still >= 2 Lumineths after Surcharge
  if (ai.wounds >= 2 && lumAfter >= 2) {
    return true;
  }

  // 3. Movable unit can capture an enemy-influenced city (or win combat on one)
  for (const unit of myUnits) {
    if (unit.hasMovedThisTurn || unit.recruitedThisTurn) continue;
    const reachable = computeReachableNodes(state, unit, false);
    for (const dest of Object.values(reachable)) {
      const hasEnemyInf =
        Boolean(state.influenceByNode[dest.nodeId]) &&
        state.influenceByNode[dest.nodeId] !== aiId;
      if (!hasEnemyInf) continue;
      if (!dest.triggersCombat) return true;
      const preview = calculateCombatPreview(state, unit, dest.nodeId);
      if (preview && preview.outcome === 'attacker_wins') return true;
    }
  }

  return false;
}

/**
 * Multi-difficulty, personality-driven tactical AI for Kaelimnor (V3 30-card catalog).
 * Strictly passes through the exact same validation functions as human players
 * (isValidMove, canPlaceInfluence, canRecruitWinged, canRecruitUnwinged, canUseSurcharge,
 * canHealWithLumineth, canBoostMove, canExpressAnchor, canBuyCard, canPlayCard, canHarvest*).
 */
export function computeNextAIAction(state: GameState): GameAction | null {
  if (state.phase !== 'actions') return null;

  // 1. If an AI-owned interactive card prompt is open, resolve it cleanly via RESOLVE_CARD_CHOICE
  if (state.pendingPrompt) {
    if (state.players[state.pendingPrompt.playerId]?.isAI) {
      return resolveAIPendingPrompt(state);
    }
    return null;
  }

  const aiId: PlayerId = state.activePlayer;
  const ai = state.players[aiId];
  if (!ai?.isAI) return null;

  if (!verifyPlayerInvariants(state, aiId)) {
    return { type: 'END_TURN' };
  }

  const difficulty: AIDifficulty = state.aiDifficulty ?? 'normal';
  const personality: AIPersonality = ai.aiPersonality ?? 'opportuniste';
  const myUnits = state.units.filter((u) => u.owner === aiId);
  const myInfluenceCount = countInfluenceOnMap(state, aiId);
  const effectiveInfCost = getEffectiveInfluenceCost(state, aiId);

  // Enforce strict per-turn action budget — allow 0-PA free cards or Surcharge (+1 PA) at 0 PA if strategically strong!
  const maxActions = getMaxActionsThisTurn(state);
  if (ai.actionCubes <= 0 || (state.actionsTakenThisTurn ?? 0) >= maxActions) {
    const freeCard = ai.hand.find(
      (c) => isFreeActionCard(c.defId) && canPlayCard(state, aiId, c.instanceId),
    );
    if (freeCard && (ai.gold < MAX_GOLD || ai.lumineths < MAX_LUMINETH)) {
      return { type: 'PLAY_CARD', cardInstanceId: freeCard.instanceId };
    }
    if (
      canUseSurcharge(state, aiId) &&
      (ai.gold >= MAX_GOLD ||
        (difficulty === 'hard' && myInfluenceCount === getMaxInfluence(state) - 1)) &&
      hasStrongSurchargeOpportunity(state, aiId)
    ) {
      return { type: 'USE_SURCHARGE' };
    }
    return { type: 'END_TURN' };
  }

  const candidates: ScoredCandidate[] = [];

  // ==================== 0. SURCHARGE (+1 PA FOR 3 GOLD + 1 LUMINETH, 0 PA, MAX 1/TURN) ====================
  if (
    canUseSurcharge(state, aiId) &&
    ai.gold >= MAX_GOLD &&
    hasStrongSurchargeOpportunity(state, aiId)
  ) {
    // High priority when overflowing at 6 Gold with a concrete follow-up action
    let score = ai.actionCubes === 1 ? 104 : 88;
    if (myInfluenceCount === getMaxInfluence(state) - 1) score = 260;
    if (difficulty === 'easy') score -= 18;
    candidates.push({
      action: { type: 'USE_SURCHARGE' },
      score,
      isSuboptimalSafe: false,
    });
  }

  // ==================== 1. PLACE INFLUENCE (ANCHORED & EXPRESS ANCHOR +2 LUM.) ====================
  const influenceNodes = getInfluencePlaceableNodes(state, aiId);
  for (const nodeId of influenceNodes) {
    if (!canPlaceInfluence(state, aiId, nodeId, false)) continue;

    // Immediate winning 7th cube!
    let score = myInfluenceCount === getMaxInfluence(state) - 1 ? 500 : 132;
    if (STRATEGIC_HUBS.has(nodeId)) score += 16;
    if (state.watchtowersByNode[nodeId] === aiId) score += 10;

    // In Easy mode, reduce Influence dominance slightly unless it's literally the 7th winning cube
    if (difficulty === 'easy' && myInfluenceCount < getMaxInfluence(state) - 1) {
      score -= 22;
    }

    candidates.push({
      action: { type: 'PLACE_INFLUENCE', nodeId, expressAnchor: false },
      score,
      isSuboptimalSafe: false,
    });
  }

  // 1b. EXPRESS ANCHOR (+2 Lumineths on top of 1 PA + 2 Or to bypass 1-turn anchoring)
  const expressNodes = getExpressAnchorableNodes(state, aiId);
  for (const nodeId of expressNodes) {
    if (!canExpressAnchor(state, aiId, nodeId)) continue;
    if (!canPlaceInfluence(state, aiId, nodeId, true)) continue;

    let score = myInfluenceCount === getMaxInfluence(state) - 1 ? 492 : 100;
    if (STRATEGIC_HUBS.has(nodeId)) score += 14;
    if (ai.lumineths >= 4) score += 12;
    // Preserve 2 Lumineths for anti-Breach heal when at 2 Wounds unless this wins the game
    if (ai.wounds >= 2 && ai.lumineths <= 2 && myInfluenceCount < getMaxInfluence(state) - 1) {
      score -= 36;
    }
    if (difficulty === 'easy' && myInfluenceCount < getMaxInfluence(state) - 1) {
      score -= 22;
    }

    candidates.push({
      action: { type: 'PLACE_INFLUENCE', nodeId, expressAnchor: true },
      score,
      isSuboptimalSafe: false,
    });
  }

  // ==================== 1c. DIRECT HEAL WITH LUMINETH (1 PA + 2 LUM. -> -1 WOUND) ====================
  if (canHealWithLumineth(state, aiId)) {
    let score = 0;
    let isSuboptimalSafe = false;
    if (ai.wounds >= 2) {
      // Strong anti-Breach priority when 1 Wound away from Breach
      score = 112 + (difficulty === 'hard' ? 8 : 0);
    } else if (ai.wounds === 1 && ai.lumineths >= 5) {
      score = 52;
      isSuboptimalSafe = true;
    }
    if (score > 0) {
      candidates.push({
        action: { type: 'HEAL_WOUND_LUMINETH' },
        score,
        isSuboptimalSafe,
      });
    }
  }

  // ==================== 2. PLAY CARDS IN HAND (ALL 30 V3 MODELS) ====================
  for (const card of ai.hand) {
    if (!canPlayCard(state, aiId, card.instanceId)) continue;
    const def = CARD_DEF_BY_ID[card.defId];
    if (!def) continue;

    const isInstant = INSTANT_CARDS.has(def.defId);
    const isSupportedInteractive = AI_SUPPORTED_INTERACTIVE_CARDS.has(def.defId);
    if (!isInstant && !isSupportedInteractive) continue;

    let score = 0;
    let isSuboptimalSafe = false;

    const goldHeadroom = MAX_GOLD - ai.gold;
    const lumHeadroom = MAX_LUMINETH - ai.lumineths;

    switch (def.defId) {
      // --- ARCANIE ---
      case 'tempete_de_mana': {
        const target = findBestTempeteTarget(state, aiId);
        if (target) {
          score = target.score + (personality === 'arcaniste' ? 10 : 0);
          isSuboptimalSafe = true;
        }
        break;
      }

      case 'conduit_arcanique': {
        const target = findBestConduitTarget(state, aiId);
        if (target) {
          score = target.score + (personality === 'arcaniste' ? 10 : 0);
        }
        break;
      }

      case 'brume_de_dissimulation':
        if (myUnits.length > 0 && myInfluenceCount >= 1) {
          score = 62 + (personality === 'arcaniste' ? 10 : 0);
          isSuboptimalSafe = true;
        }
        break;

      case 'mutation_krael':
        if (myUnits.length > 0) {
          const hasUpgradeable = myUnits.some(
            (u) =>
              (u.type === 'winged' && u.bonusStrength < 2) ||
              (u.type === 'ground' && !u.canUseAirAndTerrain),
          );
          if (hasUpgradeable) {
            score = 78 + (personality === 'arcaniste' ? 12 : 0);
            isSuboptimalSafe = true;
          }
        }
        break;

      case 'puits_d_essence':
        if (lumHeadroom >= 1) {
          const west = hasWestControl(state, aiId);
          score = (west ? 80 : 58) + (personality === 'arcaniste' ? 12 : 0);
          isSuboptimalSafe = true;
        }
        break;

      case 'eveil_des_monolithes':
        if (
          ai.actionCubes >= 2 &&
          myUnits.some(
            (u) => !u.monolithFlatMoveThisTurn && canMoveUnit(state, aiId, u.id),
          )
        ) {
          score = 64 + (personality === 'arcaniste' ? 10 : 0);
          isSuboptimalSafe = true;
        }
        break;

      case 'saut_d_ancrage': {
        const unanchored = findBestAnchorJumpUnit(state, aiId);
        if (unanchored && ai.influenceReserve > 0 && !state.placedInfluenceThisTurn) {
          // Huge tempo spike when AI can immediately place Influence right after!
          const canFollowUpInfluence = ai.actionCubes >= 2 && ai.gold >= effectiveInfCost;
          score = canFollowUpInfluence ? 124 : 72;
          if (myInfluenceCount === getMaxInfluence(state) - 1 && canFollowUpInfluence) {
            score = 240; // Sets up winning 7th Influence this very turn!
          }
        }
        break;
      }

      case 'siphon_de_lumineth': {
        const maxEnemyLum = Math.max(
          0,
          ...state.playerOrder
            .filter((pid) => pid !== aiId)
            .map((pid) => state.players[pid].lumineths),
        );
        if (lumHeadroom >= 1 || maxEnemyLum > 0) {
          score = 62 + (maxEnemyLum > 0 ? 16 : 0) + (personality === 'arcaniste' ? 10 : 0);
          isSuboptimalSafe = true;
        }
        break;
      }

      case 'distorsion_temporelle':
        // Net free action (+1 PA ce tour) + strong Balance -2 shift; great when AI has cards/moves left
        if (ai.actionCubes <= 2 || personality === 'arcaniste') {
          score = 86 + (personality === 'arcaniste' ? 14 : 0);
          isSuboptimalSafe = true;
        }
        break;

      case 'vague_d_energie': {
        const wave = findBestEnergyWaveNode(state, aiId);
        if (wave) {
          score = 72 + wave.hitCount * 14 + (personality === 'arcaniste' ? 10 : 0);
        }
        break;
      }

      // --- PARMIOLOGIE ---
      case 'remparts_d_acier': {
        const towerNodes = getEligibleWatchtowerNodes(state, aiId);
        if (towerNodes.length > 0) {
          score = 76 + (personality === 'batisseur' ? 22 : 0);
          if (towerNodes.some((nId) => state.influenceByNode[nId] === aiId)) score += 14;
          isSuboptimalSafe = true;
        }
        break;
      }

      case 'route_commerciale':
        if (goldHeadroom >= 1) {
          const connected = hasConnectedCities(state, aiId);
          score = 66 + Math.min(connected ? 3 : 2, goldHeadroom) * 14;
          if (personality === 'batisseur') score += 12;
          isSuboptimalSafe = true;
        }
        break;

      case 'registre_de_la_guilde': {
        const needsGold = ai.gold < effectiveInfCost && ai.lumineths >= 1 && goldHeadroom >= 1;
        const wantsLum =
          personality === 'arcaniste' && ai.gold >= 4 && ai.lumineths <= 2 && lumHeadroom >= 1;
        if (needsGold) {
          score = 82;
          isSuboptimalSafe = true;
        } else if (wantsLum) {
          score = 56;
          isSuboptimalSafe = true;
        }
        break;
      }

      case 'grand_dispensaire':
        // Heals 1 Wound AND restores 1 Action cube (net free action!)
        if (ai.wounds >= 2) {
          score = 114; // Urgent anti-Breach + free PA!
        } else if (ai.wounds >= 1) {
          score = 88;
          isSuboptimalSafe = true;
        } else if (ai.actionCubes <= 2 && personality === 'batisseur') {
          score = 62;
          isSuboptimalSafe = true;
        }
        break;

      case 'garnison_d_avant_garde':
        if (ai.unitReserve > 0 && getDeployableNodes(state, aiId).length > 0) {
          score = 82 + (myUnits.length <= 2 ? 14 : 0) + (personality === 'batisseur' ? 10 : 0);
        }
        break;

      case 'convoi_blinde':
        if (goldHeadroom >= 1 || lumHeadroom >= 1) {
          const desert = hasDesertControl(state, aiId);
          score =
            74 +
            Math.min(desert ? 3 : 2, goldHeadroom) * 10 +
            Math.min(1, lumHeadroom) * 8;
          if (personality === 'batisseur') score += 12;
          isSuboptimalSafe = true;
        }
        break;

      case 'charte_d_occupation':
        if (
          ai.influenceReserve > 0 &&
          !ai.activeEffects.some((e) => e.defId === 'charte_d_occupation')
        ) {
          const canPlaceWithDiscount = ai.gold >= 1 && ai.actionCubes >= 2;
          score = canPlaceWithDiscount ? 94 : 68;
          if (personality === 'batisseur') score += 10;
          isSuboptimalSafe = true;
        }
        break;

      case 'ligne_de_ravitaillement':
        if (goldHeadroom >= 1) {
          const supply = hasEnemyFreeSupplyLine(state, aiId);
          score = (supply ? 78 : 54) + (personality === 'batisseur' ? 10 : 0);
          isSuboptimalSafe = true;
        }
        break;

      case 'technologie_de_forgeron':
        if (!state.forgeronShieldByPlayer?.[aiId]) {
          score = 68 + (ai.wounds >= 2 ? 22 : 0) + (personality === 'batisseur' ? 10 : 0);
          isSuboptimalSafe = true;
        }
        break;

      case 'arsenal_de_valdris':
        if (!ai.activeEffects.some((e) => e.defId === 'arsenal_de_valdris') && ai.actionCubes >= 2) {
          score = 74;
          isSuboptimalSafe = true;
        }
        break;

      // --- ÉQUILIBRE ---
      case 'stabilisation':
        if (state.balance !== 0 || goldHeadroom >= 1) {
          if (personality === 'opportuniste' && state.balance !== 0) score = 88;
          else if (difficulty === 'hard' && Math.abs(state.balance) >= 2) score = 78;
          else if (goldHeadroom >= 1) {
            score = 56;
            isSuboptimalSafe = true;
          }
        }
        break;

      case 'sables_mouvants': {
        const edge = findBestQuicksandEdge(state, aiId);
        if (edge) {
          score = 68 + (personality === 'opportuniste' ? 10 : 0);
          isSuboptimalSafe = true;
        }
        break;
      }

      case 'pretresse_d_auraclia':
        if (
          ai.hand.length < 4 &&
          (['arcanie', 'parmiologie', 'equilibre'] as DeckType[]).some(
            (d) => state.decks[d].length > 0,
          )
        ) {
          score = 78 + (personality === 'opportuniste' ? 12 : 0);
          isSuboptimalSafe = true;
        }
        break;

      case 'pillage_des_epaves':
        if (goldHeadroom >= 1) {
          const coastal = hasCoastalPresence(state, aiId);
          score = (coastal ? 86 : 58) + (personality === 'batisseur' ? 10 : 0);
          isSuboptimalSafe = true;
        }
        break;

      case 'emissaire_d_aerenthia':
        if (state.balance === 0 && (goldHeadroom >= 1 || lumHeadroom >= 1)) {
          score = 94 + (personality === 'opportuniste' ? 18 : 0);
          isSuboptimalSafe = true;
        }
        break;

      case 'accord_d_arcadia': {
        const threatenedNode = findBestTruceNode(state, aiId);
        if (threatenedNode) {
          score = 72 + (ai.wounds >= 2 ? 16 : 0);
          isSuboptimalSafe = true;
        }
        break;
      }

      case 'treve_fragile':
        // Great right before launching an attack when at 2 Wounds (prevents self-Breach!)
        if (!state.fragileTruceThisTurn && ai.actionCubes >= 2) {
          score = ai.wounds >= 2 ? 92 : 56;
          isSuboptimalSafe = true;
        }
        break;

      case 'mediation_des_anciens':
        if (ai.wounds >= 2) {
          score = 104;
        } else if (ai.wounds >= 1) {
          score = 74 + (state.balance !== 0 ? 10 : 0);
          isSuboptimalSafe = true;
        } else if (state.balance !== 0 && personality === 'opportuniste') {
          score = 54;
          isSuboptimalSafe = true;
        }
        break;

      case 'don_du_vortex':
        if (
          myUnits.length >= 3 &&
          ai.hand.length <= 2 &&
          (['arcanie', 'parmiologie', 'equilibre'] as DeckType[]).some(
            (d) => state.decks[d].length > 0,
          )
        ) {
          score = 72 + (personality === 'opportuniste' ? 12 : 0);
        }
        break;

      case 'cycle_de_kaelimnor':
        if (state.balance === 0 && goldHeadroom >= 2) {
          score = 80;
          isSuboptimalSafe = true;
        } else if (state.balance !== 0) {
          if (difficulty === 'hard') {
            score = 60;
          } else if (difficulty === 'normal' && state.balance <= -2 && personality === 'batisseur') {
            score = 68;
          } else if (difficulty === 'normal' && state.balance >= 2 && personality === 'arcaniste') {
            score = 68;
          }
        }
        break;
    }

    if (score > 0) {
      // Personality deck affinity bonus
      if (
        (personality === 'batisseur' && def.deck === 'parmiologie') ||
        (personality === 'arcaniste' && def.deck === 'arcanie') ||
        (personality === 'opportuniste' && def.deck === 'equilibre')
      ) {
        score += 10;
      }

      score += scoreBalanceShift(state, aiId, def, difficulty, personality);

      candidates.push({
        action: { type: 'PLAY_CARD', cardInstanceId: card.instanceId },
        score,
        isSuboptimalSafe,
      });
    }
  }

  // ==================== 3. MOVE UNITS (DIJKSTRA 4 PM + 1 MOVE/UNIT/TURN + MOBILIZATION) ====================
  for (const unit of myUnits) {
    if (!canMoveUnit(state, aiId, unit.id)) continue;
    const reachable = computeReachableNodes(state, unit);
    for (const dest of Object.values(reachable)) {
      if (!isValidMove(state, aiId, unit.id, dest.nodeId)) continue;

      let score = 0;
      let isSuboptimalSafe = false;

      if (dest.triggersCombat) {
        const preview = calculateCombatPreview(state, unit, dest.nodeId);
        if (!preview) continue;

        const enemyInf =
          state.influenceByNode[dest.nodeId] && state.influenceByNode[dest.nodeId] !== aiId;
        const enemyTower =
          state.watchtowersByNode[dest.nodeId] &&
          state.watchtowersByNode[dest.nodeId] !== aiId;
        const wouldTriggerSelfBreach = ai.wounds >= 2 && !state.fragileTruceThisTurn;
        const wouldTriggerEnemyBreach =
          state.players[preview.defenderId].wounds >= 2 && !state.fragileTruceThisTurn;

        if (preview.outcome === 'attacker_wins') {
          score = 86;
          if (enemyInf) score += 42;
          if (enemyTower) score += 20;
          if (wouldTriggerEnemyBreach) score += 16;

          // Under attrition rules, attacker ALWAYS takes 1 Wound unless Trêve Fragile is active
          if (wouldTriggerSelfBreach && !enemyInf && difficulty !== 'easy') {
            score -= 52;
          }

          if (difficulty === 'hard' && ai.influenceReserve > 0) {
            score += 14;
          }
          if (
            difficulty === 'hard' &&
            countInfluenceOnMap(state, preview.defenderId) >= getMaxInfluence(state) - 2
          ) {
            score += 24;
          }
        } else if (preview.outcome === 'tie') {
          if (
            difficulty === 'hard' &&
            wouldTriggerEnemyBreach &&
            !wouldTriggerSelfBreach &&
            preview.attackerStrength === 1
          ) {
            score = 54;
          } else {
            score = -100;
          }
        } else {
          score = -150;
        }
      } else {
        const alreadyHaveUnit = state.units.some(
          (u) => u.owner === aiId && u.nodeId === dest.nodeId,
        );
        const alreadyHaveInf = state.influenceByNode[dest.nodeId] === aiId;
        const hasEnemyInf =
          Boolean(state.influenceByNode[dest.nodeId]) &&
          state.influenceByNode[dest.nodeId] !== aiId;
        const hasEnemyTower =
          Boolean(state.watchtowersByNode[dest.nodeId]) &&
          state.watchtowersByNode[dest.nodeId] !== aiId;

        if (hasEnemyInf) {
          score += 96;
          if (hasEnemyTower) score += 16;
        } else if (!alreadyHaveInf && !alreadyHaveUnit) {
          const alliesOnCurrent = myUnits.filter((u) => u.nodeId === unit.nodeId).length;
          const currentIsUninfluenced = state.influenceByNode[unit.nodeId] !== aiId;

          if (unit.arrivedThisTurn && currentIsUninfluenced) {
            score = -40;
          } else if (
            difficulty !== 'easy' &&
            currentIsUninfluenced &&
            alliesOnCurrent === 1 &&
            ai.influenceReserve > 0
          ) {
            score = -20;
          } else {
            score += 62 - dest.cost * 3;
            const node = NODE_BY_ID[dest.nodeId];
            if (node?.isArcadiaRegion || STRATEGIC_HUBS.has(dest.nodeId)) {
              score += 14;
            }
            if (difficulty === 'hard' && ai.influenceReserve > 0) {
              score += 18;
            }
            if (
              difficulty !== 'easy' &&
              myInfluenceCount === 1 &&
              state.influenceByNode[unit.nodeId] === aiId &&
              alliesOnCurrent === 1
            ) {
              score = -15;
            } else {
              isSuboptimalSafe = true;
            }
          }
        } else {
          score = -25;
        }
      }

      if (score > 20) {
        if (personality === 'arcaniste' && unit.type === 'winged') {
          score += 12;
        } else if (personality === 'batisseur' && unit.type === 'ground') {
          score += 6;
        }

        candidates.push({
          action: { type: 'MOVE_UNIT', unitId: unit.id, targetNodeId: dest.nodeId },
          score,
          isSuboptimalSafe,
        });
      }
    }

    // 3a-bis. BOOSTED MOVE (+2 PM -> 6 PM base for 1 Lumineth): only evaluate newly unlocked targets
    if (canBoostMove(state, aiId)) {
      const boostedReachable = computeReachableNodes(state, unit, true);
      const lumPenalty = ai.lumineths >= 4 ? 8 : ai.wounds >= 2 && ai.lumineths <= 2 ? 32 : 16;
      for (const dest of Object.values(boostedReachable)) {
        if (reachable[dest.nodeId]) continue; // Already reachable in 4 PM without spending Lumineth
        if (!isValidMove(state, aiId, unit.id, dest.nodeId, true)) continue;

        let score = 0;
        if (dest.triggersCombat) {
          const preview = calculateCombatPreview(state, unit, dest.nodeId);
          if (!preview || preview.outcome !== 'attacker_wins') continue;
          const enemyInf =
            state.influenceByNode[dest.nodeId] && state.influenceByNode[dest.nodeId] !== aiId;
          const enemyTower =
            state.watchtowersByNode[dest.nodeId] &&
            state.watchtowersByNode[dest.nodeId] !== aiId;
          const wouldTriggerSelfBreach = ai.wounds >= 2 && !state.fragileTruceThisTurn;
          if (!enemyInf && wouldTriggerSelfBreach) continue;

          score = 84 - lumPenalty;
          if (enemyInf) score += 42;
          if (enemyTower) score += 18;
          if (
            difficulty === 'hard' &&
            countInfluenceOnMap(state, preview.defenderId) >= getMaxInfluence(state) - 2
          ) {
            score += 22;
          }
        } else {
          const hasEnemyInf =
            Boolean(state.influenceByNode[dest.nodeId]) &&
            state.influenceByNode[dest.nodeId] !== aiId;
          const alreadyHaveUnit = state.units.some(
            (u) => u.owner === aiId && u.nodeId === dest.nodeId,
          );
          const alreadyHaveInf = state.influenceByNode[dest.nodeId] === aiId;
          if (hasEnemyInf) {
            score = 96 - lumPenalty;
          } else if (!alreadyHaveInf && !alreadyHaveUnit && STRATEGIC_HUBS.has(dest.nodeId)) {
            const alliesOnCurrent = myUnits.filter((u) => u.nodeId === unit.nodeId).length;
            const currentIsUninfluenced = state.influenceByNode[unit.nodeId] !== aiId;
            if (!unit.arrivedThisTurn && !(currentIsUninfluenced && alliesOnCurrent === 1)) {
              score = 72 - lumPenalty;
            }
          }
        }

        if (score > 40) {
          candidates.push({
            action: {
              type: 'MOVE_UNIT',
              unitId: unit.id,
              targetNodeId: dest.nodeId,
              boosted: true,
            },
            score,
            isSuboptimalSafe: false,
          });
        }
      }
    }
  }

  // ==================== 3b. GROUPED ATTACK / CO-LOCATED ASSAULT (MAX 3 FORCE, 1 ACTION) ====================
  const myUnitsByNode: Record<string, Unit[]> = {};
  for (const u of myUnits) {
    if (!canMoveUnit(state, aiId, u.id)) continue;
    if (!myUnitsByNode[u.nodeId]) myUnitsByNode[u.nodeId] = [];
    myUnitsByNode[u.nodeId].push(u);
  }
  for (const unitsHere of Object.values(myUnitsByNode)) {
    if (unitsHere.length < 2) continue;

    const sorted = [...unitsHere].sort(
      (a, b) => getUnitEffectiveStrength(b) - getUnitEffectiveStrength(a),
    );
    const group: Unit[] = [];
    let groupStr = 0;
    for (const u of sorted) {
      const s = getUnitEffectiveStrength(u);
      if (groupStr + s <= MAX_COMBAT_STRENGTH) {
        group.push(u);
        groupStr += s;
      }
    }
    if (group.length < 2) continue;

    const groupIds = group.map((u) => u.id);
    const reachable = computeGroupReachableNodes(state, group);
    for (const dest of Object.values(reachable)) {
      if (!isValidGroupMove(state, aiId, groupIds, dest.nodeId)) continue;
      if (!dest.triggersCombat) continue;

      const preview = calculateCombatPreview(state, group, dest.nodeId);
      if (!preview || preview.outcome !== 'attacker_wins') continue;

      const enemyInf =
        state.influenceByNode[dest.nodeId] && state.influenceByNode[dest.nodeId] !== aiId;
      const enemyTower =
        state.watchtowersByNode[dest.nodeId] &&
        state.watchtowersByNode[dest.nodeId] !== aiId;
      const wouldTriggerSelfBreach = ai.wounds >= 2 && !state.fragileTruceThisTurn;
      const wouldTriggerEnemyBreach =
        state.players[preview.defenderId].wounds >= 2 && !state.fragileTruceThisTurn;

      let score = 92 + (preview.attackerStrength - preview.defenderStrength) * 6;
      if (enemyInf) score += 44;
      if (enemyTower) score += 22;
      if (wouldTriggerEnemyBreach) score += 16;
      if (wouldTriggerSelfBreach && !enemyInf && difficulty !== 'easy') {
        score -= 52;
      }
      if (difficulty === 'hard' && ai.influenceReserve > 0) {
        score += 14;
      }
      if (
        difficulty === 'hard' &&
        countInfluenceOnMap(state, preview.defenderId) >= getMaxInfluence(state) - 2
      ) {
        score += 24;
      }

      if (score > 20) {
        candidates.push({
          action: { type: 'MOVE_UNIT', unitIds: groupIds, targetNodeId: dest.nodeId },
          score,
          isSuboptimalSafe: false,
        });
      }
    }
  }

  // Check if AI has a unit already positioned on an uninfluenced site waiting to reach Influence Gold cost
  const hasSiteWaitingForGold =
    ai.influenceReserve > 0 &&
    ai.gold < effectiveInfCost &&
    myUnits.some(
      (u) =>
        state.influenceByNode[u.nodeId] !== aiId &&
        !state.units.some((en) => en.owner !== aiId && en.nodeId === u.nodeId),
    );

  // ==================== 4. DEPLOY / RECRUIT UNIT (WINGED 1 OR vs GROUND 2 OR) ====================
  const deployNodes = getDeployableNodes(state, aiId);
  if (ai.unitReserve > 0 && myUnits.length < 5 && deployNodes.length > 0) {
    const deployNode =
      deployNodes.find((nId) => STRATEGIC_HUBS.has(nId)) ?? deployNodes[0];
    const freeRecruit = state.balance === 3;
    const wingedCount = myUnits.filter((u) => u.type === 'winged').length;
    const groundCount = myUnits.filter((u) => u.type === 'ground').length;

    // Detect whether an opponent threatens our controlled cities / Sanctuary (favors Force 2 Ground)
    const enemyThreatNearby = deployNodes.some((nId) =>
      (ADJACENCY_BY_NODE[nId] ?? []).some((e) =>
        state.units.some((u) => u.owner !== aiId && u.nodeId === e.neighborId),
      ),
    );

    const baseNeedScore =
      myUnits.length <= 1 ? 78 : myUnits.length === 2 ? 58 : myUnits.length === 3 ? 42 : 24;

    // Option A: Kra'el ailé (1 PA + 1 Or, or 0 Or at Balance +3) — fast coverage & budget-friendly
    if (canRecruitWinged(state, aiId, deployNode)) {
      let score = baseNeedScore;
      if (freeRecruit && difficulty !== 'easy') score += 28;
      if (personality === 'arcaniste') score += 12;
      if (!freeRecruit && ai.gold === 1) score += 10; // Only affordable Kra'el
      if (!freeRecruit && ai.gold === effectiveInfCost + 1 && hasSiteWaitingForGold) {
        score += 10; // Preserves exact Gold needed for Influence!
      }
      if (myInfluenceCount <= 2 && wingedCount <= groundCount) score += 8; // Early map coverage
      if (
        difficulty !== 'easy' &&
        !freeRecruit &&
        hasSiteWaitingForGold &&
        ai.gold - 1 < effectiveInfCost &&
        myUnits.length >= 2
      ) {
        score -= 42;
      }

      if (score > 18) {
        candidates.push({
          action: { type: 'DEPLOY_UNIT', nodeId: deployNode, unitType: 'winged' },
          score,
          isSuboptimalSafe: true,
        });
      }
    }

    // Option B: Kra'el non ailé (1 PA + 2 Or, or 0 Or at Balance +3) — Force 2 for siege & defense
    if (canRecruitUnwinged(state, aiId, deployNode)) {
      let score = baseNeedScore + 2;
      if (freeRecruit && difficulty !== 'easy') score += 36; // Free Force-2 unit at Balance +3!
      if (personality === 'batisseur') score += 14;
      if (enemyThreatNearby) score += 14; // Defense/siege pressure favors Force 2
      if (groundCount < wingedCount) score += 6;
      if (!freeRecruit && ai.gold >= 4) score += 8; // Comfortable treasury for 2 Or unit
      if (!freeRecruit && ai.gold === 2 && !enemyThreatNearby && myUnits.length >= 2) {
        score -= 10; // Slight reluctance to spend last 2 Or when Winged (1 Or) or Influence exists
      }
      if (
        difficulty !== 'easy' &&
        !freeRecruit &&
        hasSiteWaitingForGold &&
        ai.gold - 2 < effectiveInfCost &&
        myUnits.length >= 2
      ) {
        score -= 48;
      }

      if (score > 18) {
        candidates.push({
          action: { type: 'DEPLOY_UNIT', nodeId: deployNode, unitType: 'ground' },
          score,
          isSuboptimalSafe: true,
        });
      }
    }
  }

  // ==================== 5. BUY MARKET CARD ====================
  if (ai.hand.length < 4) {
    const decks: DeckType[] = ['parmiologie', 'equilibre', 'arcanie'];
    for (const deck of decks) {
      if (!canBuyCard(state, aiId, deck)) continue;
      const topCard = state.decks[deck][0];
      if (!topCard) continue;
      const def = CARD_DEF_BY_ID[topCard.defId];
      if (!def) continue;

      const playableByAI =
        INSTANT_CARDS.has(def.defId) || AI_SUPPORTED_INTERACTIVE_CARDS.has(def.defId);
      if (!playableByAI && difficulty !== 'easy') continue;

      const effCost = getEffectiveCardCost(def, state.balance, state.activeEvent?.id);
      let score = 48 - (effCost.gold * 4 + effCost.lumineth * 5);

      if (personality === 'batisseur' && deck === 'parmiologie') score += 18;
      if (personality === 'arcaniste' && deck === 'arcanie') score += 18;
      if (personality === 'opportuniste' && deck === 'equilibre') score += 18;

      if (def.defId === 'remparts_d_acier' && personality === 'batisseur') score += 18;
      if (def.defId === 'charte_d_occupation' || def.defId === 'saut_d_ancrage') score += 16;
      if (def.defId === 'emissaire_d_aerenthia' && personality === 'opportuniste') score += 16;
      if (def.defId === 'grand_dispensaire' && ai.wounds >= 1) score += 16;

      const isGoldGenerator =
        def.defId === 'convoi_blinde' ||
        def.defId === 'route_commerciale' ||
        def.defId === 'ligne_de_ravitaillement' ||
        def.defId === 'pillage_des_epaves';
      if (isGoldGenerator) {
        score += ai.gold < effectiveInfCost ? 24 : 12;
      }

      if (difficulty === 'hard' && effCost.modified && effCost.gold + effCost.lumineth <= 1) {
        score += 14;
      }

      if (
        difficulty !== 'easy' &&
        influenceNodes.length > 0 &&
        ai.gold - effCost.gold < effectiveInfCost
      ) {
        score -= 32;
      }

      if (
        difficulty !== 'easy' &&
        hasSiteWaitingForGold &&
        effCost.gold > 0 &&
        !isGoldGenerator
      ) {
        score -= 34;
      }

      if (score > 18) {
        candidates.push({
          action: { type: 'BUY_CARD', deck },
          score,
          isSuboptimalSafe: true,
        });
      }
    }
  }

  // ==================== 5b. HARVEST RESOURCES (Action 6 : +1 Or / +1 Lumineth) ====================
  if (canHarvestGold(state, aiId)) {
    let score = 32;
    if (hasSiteWaitingForGold) score += 16;
    if (ai.gold <= 1) score += 6;
    if (personality === 'batisseur') score += 5;
    candidates.push({
      action: { type: 'HARVEST_RESOURCE', resource: 'gold' },
      score,
      isSuboptimalSafe: true,
    });
  }
  if (canHarvestLumineth(state, aiId)) {
    let score = 28;
    if (personality === 'arcaniste' && ai.lumineths <= 2) score += 12;
    if (ai.wounds >= 2 && ai.lumineths === 1) score += 18; // 1 Lum away from anti-Breach Heal!
    if (ai.gold >= 5 && ai.lumineths === 0) score += 14; // Unlocks Surcharge (+1 PA)
    if (ai.gold >= 4 && ai.lumineths <= 2) score += 8;
    candidates.push({
      action: { type: 'HARVEST_RESOURCE', resource: 'lumineth' },
      score,
      isSuboptimalSafe: true,
    });
  }

  // ==================== 6. DIFFICULTY-BASED SELECTION ====================
  if (candidates.length === 0) {
    return { type: 'END_TURN' };
  }

  candidates.sort((a, b) => b.score - a.score);

  let chosen: ScoredCandidate;

  if (difficulty === 'easy') {
    const suboptimalPool = candidates.filter((c) => c.isSuboptimalSafe && c.score >= 28);
    if (
      myInfluenceCount < getMaxInfluence(state) - 1 &&
      suboptimalPool.length > 0 &&
      Math.random() < 0.3
    ) {
      const topSuboptimal = suboptimalPool.slice(0, 3);
      chosen = topSuboptimal[Math.floor(Math.random() * topSuboptimal.length)];
    } else {
      const topThree = candidates.slice(0, Math.min(3, candidates.length));
      chosen = topThree[Math.floor(Math.random() * topThree.length)];
    }
  } else if (difficulty === 'normal') {
    const bestScore = candidates[0].score;
    const nearBest = candidates.filter((c) => bestScore - c.score <= 4);
    chosen = nearBest[Math.floor(Math.random() * nearBest.length)];
  } else {
    chosen = candidates[0];
  }

  if (!isLegalAIAction(state, aiId, chosen.action)) {
    return { type: 'END_TURN' };
  }

  return chosen.action;
}
