import {
  buildShuffledDecks,
  CARD_DEF_BY_ID,
  DECK_META,
  getEffectiveCardCost,
} from '../data/cardCatalog';
import {
  buildShuffledEventDeck,
  EVENT_INTERVAL_TURNS,
  WORLD_EVENT_BY_ID,
} from '../data/eventCatalog';
import {
  ADJACENCY_BY_NODE,
  BALANCE_EFFECTS,
  MAP_EDGES,
  MAP_WIDTH,
  NODE_BY_ID,
  pickVariedStartingNodes,
} from '../data/mapData';
import {
  AIDifficulty,
  AIPersonality,
  BalanceValue,
  CardDef,
  CardInstance,
  DeckType,
  GameMode,
  GameState,
  LogEntry,
  PlayerId,
  PlayerState,
  Unit,
  UnitType,
  VictoryInfo,
} from '../types/game';
import {
  calculateCombatPreview,
  findRetreatNode,
  getUnitEffectiveStrength,
  hasForgeronCombatShield,
  MAX_COMBAT_STRENGTH,
} from './combat';
import {
  BOOST_MOVE_BONUS_PM,
  computeGroupReachableNodes,
  getNodesWithinSegments,
} from './dijkstra';

export const STORAGE_KEY = 'kaelimnor_v3_save_v1';
export const MAX_GOLD = 6;
export const MAX_LUMINETH = 7;
export const MAX_TURNS = 20;
/** Legacy default constant (3-4 players). Always prefer `getMaxInfluence(state)` or `getMaxInfluenceForPlayerCount(n)` (9 at 2P, 7 at 3-4P). */
export const MAX_INFLUENCE = 7;
export const MAX_INFLUENCE_2P = 9;
export const MAX_INFLUENCE_3P_4P = 7;

export function getMaxInfluenceForPlayerCount(playerCount: number): number {
  return playerCount <= 2 ? MAX_INFLUENCE_2P : MAX_INFLUENCE_3P_4P;
}

export function getMaxInfluence(state: Pick<GameState, 'playerOrder'>): number {
  return getMaxInfluenceForPlayerCount(state.playerOrder?.length ?? 2);
}

export const INFLUENCE_COST_GOLD = 2;
export const MIN_TURN_GOLD_INCOME = 2;
export const MAX_WATCHTOWERS = 6;
export const SURCHARGE_COST_GOLD = 3;
export const SURCHARGE_COST_LUMINETH = 1;
export const BOOST_MOVE_COST_LUMINETH = 1;
export const HEAL_LUMINETH_COST = 2;
export const EXPRESS_ANCHOR_COST_LUMINETH = 2;
export const RECRUIT_WINGED_COST_GOLD = 1;
export const RECRUIT_GROUND_COST_GOLD = 2;

export function getEffectiveSurchargeGoldCost(state: GameState): number {
  const evId = state.activeEvent?.id;
  if (evId === 'ferveur_tactique') return Math.max(0, SURCHARGE_COST_GOLD - 1);
  if (evId === 'peste_pourpre') return SURCHARGE_COST_GOLD + 1;
  return SURCHARGE_COST_GOLD;
}

export function getEffectiveHealLuminethCost(state: GameState): number {
  const evId = state.activeEvent?.id;
  if (evId === 'treve_des_sanctuaires') return Math.max(1, HEAL_LUMINETH_COST - 1);
  if (evId === 'peste_pourpre') return HEAL_LUMINETH_COST + 1;
  return HEAL_LUMINETH_COST;
}

export function getHarvestLuminethAmount(state: GameState): number {
  return state.activeEvent?.id === 'pluie_de_lumineths' ? 2 : 1;
}

let uidCounter = 100;
function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter}`;
}

export function clampBalance(val: number): BalanceValue {
  if (val <= -3) return -3;
  if (val >= 3) return 3;
  return val as BalanceValue;
}

function addLog(
  state: GameState,
  playerId: PlayerId | 'system',
  category: LogEntry['category'],
  message: string,
): LogEntry[] {
  const entry: LogEntry = {
    id: nextUid('log'),
    turn: state.turn,
    playerId,
    category,
    message,
  };
  return [entry, ...state.log].slice(0, 80);
}

function addResources(
  player: PlayerState,
  deltaGold: number,
  deltaLumineth: number,
): { player: PlayerState; goldAdded: number; lumAdded: number; surplusLost: boolean } {
  const nextGold = Math.min(MAX_GOLD, Math.max(0, player.gold + deltaGold));
  const nextLum = Math.min(MAX_LUMINETH, Math.max(0, player.lumineths + deltaLumineth));
  const surplusLost =
    (deltaGold > 0 && player.gold + deltaGold > MAX_GOLD) ||
    (deltaLumineth > 0 && player.lumineths + deltaLumineth > MAX_LUMINETH);
  return {
    player: { ...player, gold: nextGold, lumineths: nextLum },
    goldAdded: nextGold - player.gold,
    lumAdded: nextLum - player.lumineths,
    surplusLost,
  };
}

export function countInfluenceOnMap(state: GameState, playerId: PlayerId): number {
  return Object.values(state.influenceByNode).filter((o) => o === playerId).length;
}

export function countWatchtowersOnMap(state: GameState, playerId: PlayerId): number {
  return Object.values(state.watchtowersByNode).filter((o) => o === playerId).length;
}

export function countEmptyDecks(decks: GameState['decks']): number {
  return (['arcanie', 'parmiologie', 'equilibre'] as DeckType[]).filter(
    (d) => decks[d].length === 0,
  ).length;
}

/**
 * Rotates an unbought deck at turn change: moves the current top card to the bottom
 * and ensures a different card model surfaces on top whenever at least 2 models remain.
 */
function rotateDeckToFreshCard(cards: CardInstance[]): CardInstance[] {
  if (cards.length <= 1) return cards;
  const previousDefId = cards[0].defId;
  const rotated = [...cards.slice(1), cards[0]];
  // If the very next card happens to be another copy of the same Common, cycle until a different card appears
  let attempts = 0;
  while (rotated[0].defId === previousDefId && attempts < rotated.length - 1) {
    const first = rotated.shift()!;
    rotated.push(first);
    attempts += 1;
  }
  return rotated;
}

export function getControlledNodes(state: GameState, playerId: PlayerId): string[] {
  const set = new Set<string>();
  for (const [nodeId, owner] of Object.entries(state.influenceByNode)) {
    if (owner === playerId) set.add(nodeId);
  }
  return Array.from(set);
}

/**
 * Sanctuary Rule: a player may ALWAYS deploy/recruit on their starting citadel,
 * even if they no longer hold an Influence cube there (in addition to all controlled sites).
 * Sites occupied by enemy units are excluded so a newly recruited unit (in mobilization)
 * cannot immediately launch an attack during the turn it is recruited.
 */
export function getDeployableNodes(state: GameState, playerId: PlayerId): string[] {
  const controlled = getControlledNodes(state, playerId);
  const startNode = state.players[playerId].startingNodeId;
  if (startNode && !controlled.includes(startNode)) {
    controlled.push(startNode);
  }
  return controlled.filter(
    (nodeId) => !state.units.some((u) => u.nodeId === nodeId && u.owner !== playerId),
  );
}

/**
 * Vanguard deploy sites for Garnison d'Avant-Garde:
 * all standard deployable sites (controlled + Sanctuary) PLUS any enemy-free site
 * directly adjacent (by road/sea) to one of the player's controlled sites or Sanctuary.
 */
export function getVanguardDeployableNodes(state: GameState, playerId: PlayerId): string[] {
  const base = getDeployableNodes(state, playerId);
  const set = new Set<string>(base);
  for (const nId of base) {
    for (const { edge, neighborId } of ADJACENCY_BY_NODE[nId] ?? []) {
      if (edge.terrain === 'air') continue;
      const hasEnemy = state.units.some(
        (u) => u.nodeId === neighborId && u.owner !== playerId,
      );
      if (!hasEnemy) {
        set.add(neighborId);
      }
    }
  }
  return Array.from(set);
}

/** Max actions allowed for the active player this turn (3 base + V3 bonus actions from Distorsion Temporelle / Grand Dispensaire / etc.) */
export function getMaxActionsThisTurn(state: GameState): number {
  return 3 + (state.bonusActionsThisTurn ?? 0);
}

/** Effective Gold cost of placing an Influence cube (2 Gold standard, reduced to 0 Gold by Charte d'Occupation, adjusted by World Events) */
export function getEffectiveInfluenceCost(state: GameState, playerId: PlayerId): number {
  const player = state.players[playerId];
  if (!player) return INFLUENCE_COST_GOLD;
  const hasCharter = player.activeEffects.some((e) => e.defId === 'charte_d_occupation');
  let cost = hasCharter ? 0 : INFLUENCE_COST_GOLD;
  const evId = state.activeEvent?.id;
  if (evId === 'crise_des_comptoirs') cost += 1;
  else if (evId === 'edict_de_colonisation') cost = Math.max(0, cost - 1);
  return cost;
}

/**
 * Mandatory anchoring rule: a player may only place an Influence cube on a site
 * where at least one of their units has been stationed since the start of the turn
 * (i.e. did NOT arrive, deploy, relocate, or conquer that site during the current turn),
 * unless immediately anchored by V3 Saut d'Ancrage.
 */
export function isNodeAnchoredForPlayer(
  state: GameState,
  playerId: PlayerId,
  nodeId: string,
): boolean {
  if (state.capturedThisTurnNodeIds?.includes(nodeId)) return false;
  return state.units.some(
    (u) => u.owner === playerId && u.nodeId === nodeId && !u.arrivedThisTurn,
  );
}

/**
 * Returns a human-readable French reason why Influence cannot currently be placed on `nodeId`,
 * or `null` if placement is strictly legal.
 */
export function getInfluenceBlockReason(
  state: GameState,
  playerId: PlayerId,
  nodeId: string,
): string | null {
  const player = state.players[playerId];
  if (!player) return 'Joueur introuvable';
  if (state.placedInfluenceThisTurn) {
    return 'Limite atteinte : 1 cube d’Influence max par tour';
  }
  if (state.influenceByNode[nodeId] === playerId) return 'Déjà sous votre Influence';
  const hasUnitHere = state.units.some((u) => u.owner === playerId && u.nodeId === nodeId);
  if (!hasUnitHere) return 'Aucune unité présente sur ce site';
  const hasEnemyUnitHere = state.units.some(
    (u) => u.owner !== playerId && u.nodeId === nodeId,
  );
  if (hasEnemyUnitHere) return 'Site contesté par une unité adverse';
  if (!isNodeAnchoredForPlayer(state, playerId, nodeId)) {
    return 'Ancrage requis : attendez le tour suivant (ou jouez Saut d’Ancrage)';
  }
  const maxInf = getMaxInfluence(state);
  if (countInfluenceOnMap(state, playerId) >= maxInf || player.influenceReserve <= 0) {
    return `Tous vos ${maxInf} cubes d’Influence sont déjà posés`;
  }
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state) || player.actionCubes < 1) {
    return '1 Action requise';
  }
  const infCost = getEffectiveInfluenceCost(state, playerId);
  if (player.gold < infCost) {
    return `${infCost} Or requis (1 Action + ${infCost} Or)`;
  }
  return null;
}

/** Returns occupied uninfluenced sites that are currently blocked ONLY because of mandatory anchoring */
export function getUnanchoredOccupiedNodes(state: GameState, playerId: PlayerId): string[] {
  const occupied = new Set(
    state.units.filter((u) => u.owner === playerId).map((u) => u.nodeId),
  );
  return Array.from(occupied).filter(
    (nodeId) =>
      state.influenceByNode[nodeId] !== playerId &&
      !state.units.some((u) => u.owner !== playerId && u.nodeId === nodeId) &&
      !isNodeAnchoredForPlayer(state, playerId, nodeId),
  );
}

export function getInfluencePlaceableNodes(state: GameState, playerId: PlayerId): string[] {
  const player = state.players[playerId];
  const infCost = getEffectiveInfluenceCost(state, playerId);
  const maxInf = getMaxInfluence(state);
  if (
    !player ||
    state.placedInfluenceThisTurn ||
    (state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state) ||
    player.actionCubes < 1 ||
    player.gold < infCost ||
    player.influenceReserve <= 0 ||
    countInfluenceOnMap(state, playerId) >= maxInf
  ) {
    return [];
  }
  const occupied = new Set(
    state.units.filter((u) => u.owner === playerId).map((u) => u.nodeId),
  );
  return Array.from(occupied).filter(
    (nodeId) =>
      state.influenceByNode[nodeId] !== playerId &&
      !state.units.some((u) => u.owner !== playerId && u.nodeId === nodeId) &&
      isNodeAnchoredForPlayer(state, playerId, nodeId),
  );
}

/**
 * Shared single-source-of-truth rules validators (used identically by human UI, reducer, and AI).
 * Guarantees strict adherence to: action budget, 4 PM Dijkstra rules, 1 move/unit/turn,
 * mobilization on recruitment, 6 Gold / 7 Lumineth caps, 2 Gold Influence cost
 * (1 Gold with Charte d'Occupation) with mandatory 1-turn anchoring, and exact 18-cube conservation.
 */
export function getUnitMoveBlockReason(
  state: GameState,
  playerId: PlayerId,
  unit: Unit | undefined,
): string | null {
  if (!unit || unit.owner !== playerId) return 'Unité introuvable';
  if (unit.recruitedThisTurn) {
    return 'En mobilisation : recrutée ce tour (ne peut ni se déplacer ni attaquer avant le prochain tour)';
  }
  if (unit.hasMovedThisTurn) {
    return 'Déjà déplacée ce tour (1 déplacement max / unité / tour)';
  }
  if (state.phase !== 'actions' || state.pendingPrompt) return 'Action indisponible';
  if (state.activePlayer !== playerId) return 'Ce n’est pas votre tour';
  const player = state.players[playerId];
  if (
    !player ||
    player.actionCubes < 1 ||
    (state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)
  ) {
    return '1 PA requis pour déplacer';
  }
  return null;
}

export function canMoveUnit(
  state: GameState,
  playerId: PlayerId,
  unitId: string,
): boolean {
  const unit = state.units.find((u) => u.id === unitId);
  return getUnitMoveBlockReason(state, playerId, unit) === null;
}

export function isValidGroupMove(
  state: GameState,
  playerId: PlayerId,
  unitIds: string[],
  targetNodeId: string,
  boosted = false,
): boolean {
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)) return false;
  const player = state.players[playerId];
  if (!player || player.actionCubes < 1) return false;
  if (boosted && player.lumineths < BOOST_MOVE_COST_LUMINETH) return false;

  const uniqueIds = Array.from(new Set(unitIds));
  if (uniqueIds.length === 0) return false;
  const units = uniqueIds
    .map((id) => state.units.find((u) => u.id === id && u.owner === playerId))
    .filter((u): u is Unit => Boolean(u));
  if (units.length !== uniqueIds.length) return false;

  // Every unit in the move (single or group) must satisfy canMoveUnit (not moved & not mobilizing)
  if (units.some((u) => !canMoveUnit(state, playerId, u.id))) return false;

  // All grouped units must start on the exact same city
  const startNodeId = units[0].nodeId;
  if (units.some((u) => u.nodeId !== startNodeId)) return false;

  // Any co-located movable units may march together; engaged combat strength remains strictly capped at MAX_COMBAT_STRENGTH (3) in combat.ts
  const reachable = computeGroupReachableNodes(state, units, boosted);
  return Boolean(reachable[targetNodeId]);
}

export function isValidMove(
  state: GameState,
  playerId: PlayerId,
  unitId: string,
  targetNodeId: string,
  boosted = false,
): boolean {
  return (
    canMoveUnit(state, playerId, unitId) &&
    isValidGroupMove(state, playerId, [unitId], targetNodeId, boosted)
  );
}

/** Lumineth Overcharge 1: Boost a Move action (+1 PM) for 1 Lumineth */
export function canBoostMove(state: GameState, playerId: PlayerId): boolean {
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)) return false;
  const player = state.players[playerId];
  return Boolean(
    player && player.actionCubes >= 1 && player.lumineths >= BOOST_MOVE_COST_LUMINETH,
  );
}

/** Surcharge (+1 Action cube, 0 PA spent, max 1/turn): 3 Gold + 1 Lumineth (event-adjusted) */
export function canUseSurcharge(state: GameState, playerId: PlayerId): boolean {
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  const player = state.players[playerId];
  const goldCost = getEffectiveSurchargeGoldCost(state);
  return Boolean(
    player &&
      !player.usedSurchargeThisTurn &&
      player.gold >= goldCost &&
      player.lumineths >= SURCHARGE_COST_LUMINETH,
  );
}

/** Lumineth Overcharge 2: Direct Heal (-1 Wound) for 1 PA + Lumineths (2 base, event-adjusted) */
export function canHealWithLumineth(state: GameState, playerId: PlayerId): boolean {
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)) return false;
  const player = state.players[playerId];
  const healCost = getEffectiveHealLuminethCost(state);
  return Boolean(
    player &&
      player.actionCubes >= 1 &&
      player.lumineths >= healCost &&
      player.wounds > 0,
  );
}

/** Lumineth Overcharge 3: Express Anchor (+2 Lumineths on top of 1 PA + Influence Gold cost to bypass 1-turn anchoring) */
export function canExpressAnchor(
  state: GameState,
  playerId: PlayerId,
  nodeId?: string,
): boolean {
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  if (state.placedInfluenceThisTurn) return false;
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)) return false;
  const player = state.players[playerId];
  const infCost = getEffectiveInfluenceCost(state, playerId);
  const maxInf = getMaxInfluence(state);
  if (
    !player ||
    player.actionCubes < 1 ||
    player.gold < infCost ||
    player.lumineths < EXPRESS_ANCHOR_COST_LUMINETH ||
    player.influenceReserve <= 0 ||
    countInfluenceOnMap(state, playerId) >= maxInf
  ) {
    return false;
  }
  if (nodeId) {
    const hasOwnUnit = state.units.some((u) => u.owner === playerId && u.nodeId === nodeId);
    const hasEnemyUnit = state.units.some((u) => u.owner !== playerId && u.nodeId === nodeId);
    return (
      hasOwnUnit &&
      !hasEnemyUnit &&
      state.influenceByNode[nodeId] !== playerId &&
      !isNodeAnchoredForPlayer(state, playerId, nodeId)
    );
  }
  return getUnanchoredOccupiedNodes(state, playerId).length > 0;
}

/** Returns unanchored occupied sites where the active player can currently place Influence via Express Anchor (+2 Lumineths) */
export function getExpressAnchorableNodes(state: GameState, playerId: PlayerId): string[] {
  if (!canExpressAnchor(state, playerId)) return [];
  return getUnanchoredOccupiedNodes(state, playerId);
}

export function canPlaceInfluence(
  state: GameState,
  playerId: PlayerId,
  nodeId: string,
  expressAnchor = false,
): boolean {
  if (state.placedInfluenceThisTurn) return false;
  if (expressAnchor) {
    return canExpressAnchor(state, playerId, nodeId);
  }
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)) return false;
  const player = state.players[playerId];
  const infCost = getEffectiveInfluenceCost(state, playerId);
  const maxInf = getMaxInfluence(state);
  if (
    !player ||
    player.actionCubes < 1 ||
    player.gold < infCost ||
    player.influenceReserve <= 0 ||
    countInfluenceOnMap(state, playerId) >= maxInf
  ) {
    return false;
  }
  const hasEnemyUnitHere = state.units.some(
    (u) => u.owner !== playerId && u.nodeId === nodeId,
  );
  return (
    !hasEnemyUnitHere &&
    state.influenceByNode[nodeId] !== playerId &&
    isNodeAnchoredForPlayer(state, playerId, nodeId)
  );
}

/** Differentiated Kra'el Gold cost: Winged = 1 Gold, Ground = 2 Gold (0 Gold if Balance +3 or card deploy; event-adjusted) */
export function getRecruitGoldCost(
  state: GameState,
  unitType: UnitType,
  isCardDeploy = false,
): number {
  if (isCardDeploy || state.balance === 3) return 0;
  let cost = unitType === 'winged' ? RECRUIT_WINGED_COST_GOLD : RECRUIT_GROUND_COST_GOLD;
  const evId = state.activeEvent?.id;
  if (evId === 'mobilisation_generale') cost = Math.max(0, cost - 1);
  else if (evId === 'penurie_d_armement') cost += 1;
  return cost;
}

export function canDeployUnit(
  state: GameState,
  playerId: PlayerId,
  nodeId: string,
  isCardDeploy = false,
  unitType: UnitType = 'winged',
): boolean {
  if (state.phase !== 'actions') return false;
  if (state.activePlayer !== playerId) return false;
  const player = state.players[playerId];
  if (!player || player.unitReserve <= 0) return false;
  const costGold = getRecruitGoldCost(state, unitType, isCardDeploy);
  if (
    !isCardDeploy &&
    ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state) ||
      player.actionCubes < 1 ||
      player.gold < costGold)
  ) {
    return false;
  }
  const prompt = state.pendingPrompt;
  const allowed =
    prompt?.type === 'deploy_unit' && prompt.playerId === playerId
      ? prompt.allowedNodeIds
      : getDeployableNodes(state, playerId);
  return allowed.includes(nodeId);
}

/** Shared validator for recruiting a Winged Kra'el (1 PA + 1 Gold, or 0 Gold at Balance +3) */
export function canRecruitWinged(
  state: GameState,
  playerId: PlayerId,
  nodeId?: string,
  isCardDeploy = false,
): boolean {
  if (nodeId) {
    return canDeployUnit(state, playerId, nodeId, isCardDeploy, 'winged');
  }
  const nodes = getDeployableNodes(state, playerId);
  return nodes.length > 0 && canDeployUnit(state, playerId, nodes[0], isCardDeploy, 'winged');
}

/** Shared validator for recruiting an Unwinged / Ground Kra'el (1 PA + 2 Gold, or 0 Gold at Balance +3; no stock cap) */
export function canRecruitUnwinged(
  state: GameState,
  playerId: PlayerId,
  nodeId?: string,
  isCardDeploy = false,
): boolean {
  if (nodeId) {
    return canDeployUnit(state, playerId, nodeId, isCardDeploy, 'ground');
  }
  const nodes = getDeployableNodes(state, playerId);
  return nodes.length > 0 && canDeployUnit(state, playerId, nodes[0], isCardDeploy, 'ground');
}

export function canBuyCard(
  state: GameState,
  playerId: PlayerId,
  deck: DeckType,
): boolean {
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)) return false;
  const player = state.players[playerId];
  if (!player || player.actionCubes < 1) return false;
  const deckCards = state.decks[deck];
  if (!deckCards || deckCards.length === 0) return false;
  const def = CARD_DEF_BY_ID[deckCards[0].defId];
  if (!def) return false;
  const effCost = getEffectiveCardCost(def, state.balance, state.activeEvent?.id);
  return player.gold >= effCost.gold && player.lumineths >= effCost.lumineth;
}

export function isFreeActionCard(defId: string): boolean {
  return defId === 'registre_de_la_guilde';
}

export function canPlayCard(
  state: GameState,
  playerId: PlayerId,
  cardInstanceId: string,
): boolean {
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  const player = state.players[playerId];
  if (!player) return false;
  const card = player.hand.find((c) => c.instanceId === cardInstanceId);
  if (!card || !CARD_DEF_BY_ID[card.defId]) return false;
  if (isFreeActionCard(card.defId)) {
    return true;
  }
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)) return false;
  return player.actionCubes >= 1;
}

/** Action 6 (Livret V2) : Récolter +1 Or pour 1 Action (plafond strict 6 Or) */
export function canHarvestGold(state: GameState, playerId: PlayerId): boolean {
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)) return false;
  const player = state.players[playerId];
  return Boolean(player && player.actionCubes >= 1 && player.gold < MAX_GOLD);
}

/** Action 6 (Livret V2) : Récolter +1 Lumineth pour 1 Action (plafond strict 7 Lumineths) */
export function canHarvestLumineth(state: GameState, playerId: PlayerId): boolean {
  if (state.phase !== 'actions' || state.pendingPrompt) return false;
  if (state.activePlayer !== playerId) return false;
  if ((state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state)) return false;
  const player = state.players[playerId];
  return Boolean(player && player.actionCubes >= 1 && player.lumineths < MAX_LUMINETH);
}

/** V3 Remparts d'Acier: Place 1 Watchtower on a site where you have at least 1 unit (and no existing Watchtower) */
export function getEligibleWatchtowerNodes(
  state: GameState,
  playerId: PlayerId,
): string[] {
  if (state.watchtowerPool <= 0) return [];
  const sites = new Set<string>(
    state.units.filter((u) => u.owner === playerId).map((u) => u.nodeId),
  );
  return Array.from(sites).filter((nId) => !state.watchtowersByNode[nId]);
}

/** Verifies exact cube conservation (9 Inf at 2P or 7 Inf at 3-4P + 3 Act + 3 Wounds + 5 Units) & resource caps */
export function verifyPlayerInvariants(state: GameState, playerId: PlayerId): boolean {
  const p = state.players[playerId];
  if (!p) return false;
  const maxInf = getMaxInfluence(state);
  const influenceOnMap = countInfluenceOnMap(state, playerId);
  const deployedUnits = state.units.filter((u) => u.owner === playerId).length;
  const maxActionCap = Math.max(3, getMaxActionsThisTurn(state));
  return (
    p.influenceReserve + influenceOnMap === maxInf &&
    p.unitReserve + deployedUnits === 5 &&
    p.actionCubes >= 0 &&
    p.actionCubes <= maxActionCap &&
    p.wounds >= 0 &&
    p.wounds <= 3 &&
    p.gold >= 0 &&
    p.gold <= MAX_GOLD &&
    p.lumineths >= 0 &&
    p.lumineths <= MAX_LUMINETH
  );
}

export const AI_DIFFICULTY_META: Record<
  AIDifficulty,
  { label: string; shortDesc: string }
> = {
  easy: {
    label: 'Facile',
    shortDesc: 'Coups accessibles, sans contre-jeu sur la Balance',
  },
  normal: {
    label: 'Normal',
    shortDesc: 'Plan cohérent selon son profil, sans anticipation avancée',
  },
  hard: {
    label: 'Difficile',
    shortDesc: 'Optimisation Dijkstra (2/3 PM), combats et paliers de Balance',
  },
};

export const AI_PERSONALITY_META: Record<
  AIPersonality,
  { label: string; deckFocus: DeckType; shortDesc: string; color: string }
> = {
  batisseur: {
    label: 'Bâtisseur',
    deckFocus: 'parmiologie',
    shortDesc: 'Parmiologie · Tours de guet · Économie',
    color: '#f59e0b',
  },
  arcaniste: {
    label: 'Arcaniste',
    deckFocus: 'arcanie',
    shortDesc: 'Kra’els ailés · Mobilité · Arcanie',
    color: '#38bdf8',
  },
  opportuniste: {
    label: 'Opportuniste',
    deckFocus: 'equilibre',
    shortDesc: 'Équilibre (0) · Bonus conditionnels',
    color: '#2dd4bf',
  },
};

export function pickRandomAIPersonalities(count: number): AIPersonality[] {
  const pool: AIPersonality[] = ['batisseur', 'arcaniste', 'opportuniste'];
  const result: AIPersonality[] = [];
  while (result.length < count) {
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    for (const p of shuffled) {
      if (result.length < count) result.push(p);
    }
  }
  return result;
}

export const FACTION_PRESETS: Record<
  PlayerId,
  { humanName: string; aiName: string; color: string; accentBg: string; shapeLabel: string }
> = {
  p1: {
    humanName: 'Ordre d’Azur',
    aiName: 'Automate d’Azur',
    color: '#38bdf8',
    accentBg: 'rgba(56, 189, 248, 0.16)',
    shapeLabel: 'Losange',
  },
  p2: {
    humanName: 'Maison de Rubis',
    aiName: 'Automate de Rubis',
    color: '#fb7185',
    accentBg: 'rgba(244, 63, 94, 0.16)',
    shapeLabel: 'Hexagone',
  },
  p3: {
    humanName: 'Cercle d’Émeraude',
    aiName: 'Automate d’Émeraude',
    color: '#34d399',
    accentBg: 'rgba(52, 211, 153, 0.16)',
    shapeLabel: 'Écu',
  },
  p4: {
    humanName: 'Confrérie d’Améthyste',
    aiName: 'Automate d’Améthyste',
    color: '#c084fc',
    accentBg: 'rgba(192, 132, 252, 0.16)',
    shapeLabel: 'Bastion',
  },
};

export interface CreateGameOptions {
  mode?: GameMode;
  aiDifficulty?: AIDifficulty;
  playerCount?: 2 | 3 | 4;
  playerNames?: Partial<Record<PlayerId, string>>;
  aiPersonalities?: Partial<Record<PlayerId, AIPersonality>>;
  startingNodes?: string[];
  skipSetup?: boolean;
}

export function createInitialGameState(
  options: CreateGameOptions = {},
): GameState {
  const mode = options.mode ?? 'vs_ai';
  const aiDifficulty: AIDifficulty = options.aiDifficulty ?? 'normal';
  const playerCount = options.playerCount ?? 2;
  const skipSetup = options.skipSetup ?? false;

  const allIds: PlayerId[] = ['p1', 'p2', 'p3', 'p4'];
  const playerOrder = allIds.slice(0, playerCount);

  const resolvedSpawns =
    options.startingNodes && options.startingNodes.length === playerCount
      ? options.startingNodes
      : pickVariedStartingNodes(playerCount);

  const randomPersonalities = pickRandomAIPersonalities(Math.max(1, playerCount - 1));
  let aiPersonalityIdx = 0;

  const decks = buildShuffledDecks();
  const players: Record<string, PlayerState> = {};
  const units: Unit[] = [];
  const lastMoveByPlayer: Record<string, null> = {};

  playerOrder.forEach((id, idx) => {
    const preset = FACTION_PRESETS[id];
    const isAI = mode === 'vs_ai' && idx > 0;
    const customName = options.playerNames?.[id]?.trim();
    const startNodeId = resolvedSpawns[idx];
    const aiPersonality = isAI
      ? options.aiPersonalities?.[id] ?? randomPersonalities[aiPersonalityIdx++]
      : undefined;

    players[id] = {
      id,
      name: customName || (isAI ? preset.aiName : preset.humanName),
      isAI,
      aiPersonality,
      color: preset.color,
      accentBg: preset.accentBg,
      startingNodeId: startNodeId,
      gold: 2,
      lumineths: 1,
      actionCubes: 3,
      influenceReserve: getMaxInfluenceForPlayerCount(playerCount),
      wounds: 0,
      unitReserve: 3,
      hand: [],
      activeEffects: [],
      hasArmoredConvoyThisTurn: false,
      hasMonolithTurbulenceImmunityThisTurn: false,
      usedSurchargeThisTurn: false,
    };

    units.push(
      {
        id: `${id}_winged_1`,
        owner: id,
        type: 'winged',
        nodeId: startNodeId,
        bonusStrength: 0,
        canCrossWater: false,
        arrivedThisTurn: false,
        hasMovedThisTurn: false,
        recruitedThisTurn: false,
      },
      {
        id: `${id}_ground_1`,
        owner: id,
        type: 'ground',
        nodeId: startNodeId,
        bonusStrength: 0,
        canCrossWater: false,
        arrivedThisTurn: false,
        hasMovedThisTurn: false,
        recruitedThisTurn: false,
      },
    );

    lastMoveByPlayer[id] = null;
  });

  const base: GameState = {
    phase: skipSetup ? 'actions' : 'setup',
    mode,
    aiDifficulty,
    turn: 1,
    actionsTakenThisTurn: 0,
    bonusActionsThisTurn: 0,
    playerOrder,
    activePlayer: 'p1',
    balance: 0,
    players,
    units,
    influenceByNode: {},
    watchtowersByNode: {},
    watchtowerPool: MAX_WATCHTOWERS,
    capturedThisTurnNodeIds: [],
    placedInfluenceThisTurn: false,
    decks,
    scryLockedDecks: {},
    discardPile: [],
    deckExhaustionTriggered: false,
    shroudedNodes: {},
    quicksandNodes: {},
    blockedEdges: {},
    trucedNodes: {},
    fragileTruceThisTurn: false,
    forgeronShieldByPlayer: {},
    monolithEmpoweredNodes: {},
    arcadiaTruce: null,
    lastMoveByPlayer,
    eventDeck: buildShuffledEventDeck(),
    activeEvent: null,
    eventHistory: [],
    selectedUnitId: null,
    selectedUnitIds: [],
    activeTool: 'select',
    pendingPrompt: null,
    victory: null,
    log: [],
  };

  const spawnSummary = playerOrder
    .map((id) => {
      const p = players[id];
      const persLabel = p.aiPersonality ? ` · ${AI_PERSONALITY_META[p.aiPersonality].label}` : '';
      return `${p.name}${persLabel} (${NODE_BY_ID[p.startingNodeId]?.name})`;
    })
    .join(' · ');

  const modeLabel =
    mode === 'vs_ai'
      ? `Solo contre ${playerCount - 1} IA · Difficulté ${AI_DIFFICULTY_META[aiDifficulty].label}`
      : mode === 'online_2p'
        ? 'Multijoueur en ligne (Temps réel)'
        : 'Local Pass-and-Play';

  base.log = addLog(
    base,
    'system',
    'system',
    `Nouvelle partie à ${playerCount} joueurs (${modeLabel}). Objectif : ${getMaxInfluenceForPlayerCount(playerCount)} cubes d’Influence. Départs : ${spawnSummary}.`,
  );

  return base;
}

function buildVictoryInfo(
  state: GameState,
  reason: VictoryInfo['reason'],
  forcedWinner?: PlayerId,
): VictoryInfo {
  const scores: VictoryInfo['scores'] = {};
  for (const pid of state.playerOrder) {
    const p = state.players[pid];
    scores[pid] = {
      influenceOnMap: countInfluenceOnMap(state, pid),
      lumineths: p.lumineths,
      gold: p.gold,
      watchtowers: countWatchtowersOnMap(state, pid),
    };
  }

  let winner: PlayerId | 'draw';
  if (forcedWinner) {
    winner = forcedWinner;
  } else {
    const compare = (aId: PlayerId, bId: PlayerId): number => {
      const a = scores[aId];
      const b = scores[bId];
      if (a.influenceOnMap !== b.influenceOnMap) return b.influenceOnMap - a.influenceOnMap;
      if (a.lumineths !== b.lumineths) return b.lumineths - a.lumineths;
      if (a.gold !== b.gold) return b.gold - a.gold;
      if (a.watchtowers !== b.watchtowers) return b.watchtowers - a.watchtowers;
      return 0;
    };
    const ranked = [...state.playerOrder].sort(compare);
    winner =
      ranked.length >= 2 && compare(ranked[0], ranked[1]) === 0 ? 'draw' : ranked[0];
  }

  const maxInf = getMaxInfluence(state);
  const reasonLabel =
    reason === 'hegemony'
      ? `Hégémonie territoriale (${maxInf}e cube d’Influence posé)`
      : reason === 'turn_limit'
        ? `Limite de ${MAX_TURNS} tours complets atteinte`
        : 'Épuisement de 2 des 3 pioches';

  return { winner, reason, reasonLabel, scores };
}

/** Applies a wound to `playerId`, checking V3 Technologie de Forgeron (on defeat/tie) and triggering immediate Breach at 3 wounds */
function applyWound(
  state: GameState,
  playerId: PlayerId,
  _combatNodeId: string | null,
  forceAutoResolveBreach = false,
  canUseForgeronShield = false,
): GameState {
  if (canUseForgeronShield && hasForgeronCombatShield(state, playerId)) {
    const player = state.players[playerId];
    const nextShields = { ...(state.forgeronShieldByPlayer ?? {}) };
    delete nextShields[playerId];
    const idx = player.activeEffects.findIndex((e) => e.defId === 'technologie_de_forgeron');
    const nextEffects = [...player.activeEffects];
    if (idx >= 0) nextEffects.splice(idx, 1);

    return {
      ...state,
      forgeronShieldByPlayer: nextShields,
      players: {
        ...state.players,
        [playerId]: { ...player, activeEffects: nextEffects },
      },
      log: addLog(
        state,
        playerId,
        'combat',
        `${player.name} ignore la Blessure grâce à Technologie de Forgeron.`,
      ),
    };
  }

  const player = state.players[playerId];
  const nextWounds = player.wounds + 1;

  if (nextWounds < 3) {
    return {
      ...state,
      players: {
        ...state.players,
        [playerId]: { ...player, wounds: nextWounds },
      },
      log: addLog(
        state,
        playerId,
        'combat',
        `${player.name} subit 1 Blessure (${nextWounds}/3).`,
      ),
    };
  }

  // IMMEDIATE BREACH at 3 wounds!
  let nextState: GameState = {
    ...state,
    players: {
      ...state.players,
      [playerId]: { ...player, wounds: 0 },
    },
    log: addLog(
      state,
      playerId,
      'breach',
      `BRÈCHE ! ${player.name} atteint 3 Blessures : perte d’1 unité + 1 carte (ou 1 Or), jauge remise à 0.`,
    ),
  };

  const ownUnits = nextState.units.filter((u) => u.owner === playerId);
  const hasCards = nextState.players[playerId].hand.length > 0;
  const hasGold = nextState.players[playerId].gold > 0;

  // For AI, deterministic single-option cases, or when another Breach prompt is already open, resolve immediately
  const needsUnitChoice = !forceAutoResolveBreach && !player.isAI && ownUnits.length > 1;
  const needsPenaltyChoice =
    !forceAutoResolveBreach &&
    !player.isAI &&
    ((hasCards && hasGold) || nextState.players[playerId].hand.length > 1);

  if (!needsUnitChoice && !needsPenaltyChoice) {
    // Auto-resolve unit loss
    if (ownUnits.length > 0) {
      // Remove weakest unit (winged first)
      const victim =
        ownUnits.find((u) => u.type === 'winged') ?? ownUnits[0];
      nextState = removeUnitToReserve(nextState, victim.id);
    }
    // Auto-resolve penalty
    const p = nextState.players[playerId];
    if (p.gold > 0 && p.hand.length === 0) {
      nextState = {
        ...nextState,
        players: {
          ...nextState.players,
          [playerId]: { ...p, gold: p.gold - 1 },
        },
        log: addLog(nextState, playerId, 'breach', `${p.name} perd 1 Or suite à la Brèche.`),
      };
    } else if (p.hand.length > 0) {
      const discarded = p.hand[0];
      const def = CARD_DEF_BY_ID[discarded.defId];
      nextState = {
        ...nextState,
        players: {
          ...nextState.players,
          [playerId]: { ...p, hand: p.hand.slice(1) },
        },
        discardPile: [...nextState.discardPile, discarded],
        log: addLog(
          nextState,
          playerId,
          'breach',
          `${p.name} défausse « ${def?.name ?? discarded.defId} » suite à la Brèche.`,
        ),
      };
    }
    return nextState;
  }

  // Prompt human player to choose which unit to return & which penalty to pay
  let preselectedUnitId: string | undefined;
  if (!needsUnitChoice && ownUnits.length === 1) {
    preselectedUnitId = ownUnits[0].id;
  }

  return {
    ...nextState,
    pendingPrompt: {
      type: 'breach_choice',
      playerId,
      mustPickUnit: ownUnits.length > 0,
      mustPickPenalty: hasCards || hasGold,
      selectedUnitId: preselectedUnitId,
    },
  };
}

function removeUnitToReserve(state: GameState, unitId: string): GameState {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit) return state;
  const p = state.players[unit.owner];
  const nextSelectedIds = (state.selectedUnitIds ?? []).filter((id) => id !== unitId);
  return {
    ...state,
    units: state.units.filter((u) => u.id !== unitId),
    selectedUnitId: state.selectedUnitId === unitId ? nextSelectedIds[0] ?? null : state.selectedUnitId,
    selectedUnitIds: nextSelectedIds,
    players: {
      ...state.players,
      [unit.owner]: {
        ...p,
        unitReserve: Math.min(5, p.unitReserve + 1),
      },
    },
    log: addLog(
      state,
      unit.owner,
      'combat',
      `Un ${unit.type === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'} de ${p.name} à ${NODE_BY_ID[unit.nodeId]?.name} retourne en Réserve.`,
    ),
  };
}

function applyCardBalanceShift(state: GameState, def: CardDef, playerId: PlayerId): GameState {
  let nextBalance: BalanceValue = state.balance;
  if (def.balanceShift === 'zero') {
    nextBalance = 0;
  } else if (def.balanceShift === 'toward_zero') {
    nextBalance =
      state.balance < 0
        ? clampBalance(state.balance + 1)
        : state.balance > 0
          ? clampBalance(state.balance - 1)
          : 0;
  } else if (def.balanceShift === 'invert') {
    nextBalance = clampBalance(-state.balance);
  } else if (typeof def.balanceShift === 'number' && def.balanceShift !== 0) {
    nextBalance = clampBalance(state.balance + def.balanceShift);
  }

  if (nextBalance === state.balance) return state;

  return {
    ...state,
    balance: nextBalance,
    log: addLog(
      state,
      playerId,
      'balance',
      `La Balance bascule sur ${nextBalance > 0 ? `+${nextBalance}` : nextBalance} (${BALANCE_EFFECTS[nextBalance].title}).`,
    ),
  };
}

function consumeCardFromHand(
  state: GameState,
  playerId: PlayerId,
  cardInstanceId: string,
  keepAsPersistent = false,
): GameState {
  const player = state.players[playerId];
  const card = player.hand.find((c) => c.instanceId === cardInstanceId);
  if (!card) return state;
  const def = CARD_DEF_BY_ID[card.defId];

  const nextHand = player.hand.filter((c) => c.instanceId !== cardInstanceId);
  const nextActiveEffects = keepAsPersistent
    ? [
        ...player.activeEffects,
        {
          id: card.instanceId,
          defId: def.defId,
          name: def.name,
          deck: def.deck,
          description: def.shortEffect,
          charges: def.defId === 'charte_d_occupation' ? 2 : undefined,
        },
      ]
    : player.activeEffects;

  return {
    ...state,
    players: {
      ...state.players,
      [playerId]: {
        ...player,
        hand: nextHand,
        activeEffects: nextActiveEffects,
      },
    },
    discardPile: keepAsPersistent ? state.discardPile : [...state.discardPile, card],
  };
}

/** Resolves entry of 1 or more co-moving units onto `targetNodeId` (peaceful or deterministic attrition combat) */
function resolveUnitArrival(
  state: GameState,
  movingUnitInput: string | string[],
  targetNodeId: string,
  approachFromNodeId: string,
): GameState {
  const movingUnitIds = Array.from(
    new Set(Array.isArray(movingUnitInput) ? movingUnitInput : [movingUnitInput]),
  );
  const movingIdSet = new Set(movingUnitIds);
  const movingUnits = movingUnitIds
    .map((id) => state.units.find((u) => u.id === id))
    .filter((u): u is Unit => Boolean(u));
  if (movingUnits.length === 0) return state;

  const owner = movingUnits[0].owner;
  const enemyUnits = state.units.filter(
    (u) => u.nodeId === targetNodeId && u.owner !== owner,
  );

  // Peaceful entry (no enemy units)
  if (enemyUnits.length === 0) {
    let nextState: GameState = {
      ...state,
      units: state.units.map((u) =>
        movingIdSet.has(u.id)
          ? { ...u, nodeId: targetNodeId, arrivedThisTurn: true, monolithFlatMoveThisTurn: false }
          : u,
      ),
    };

    // If undefended enemy Influence or Watchtower is on this site, capturing the site clears them!
    const prevInfOwner = nextState.influenceByNode[targetNodeId];
    if (prevInfOwner && prevInfOwner !== owner) {
      const nextInf = { ...nextState.influenceByNode };
      delete nextInf[targetNodeId];
      const nextCaptured = Array.from(
        new Set([...(nextState.capturedThisTurnNodeIds ?? []), targetNodeId]),
      );
      nextState = {
        ...nextState,
        influenceByNode: nextInf,
        capturedThisTurnNodeIds: nextCaptured,
        players: {
          ...nextState.players,
          [prevInfOwner]: {
            ...nextState.players[prevInfOwner],
            influenceReserve: Math.min(
              getMaxInfluence(nextState),
              nextState.players[prevInfOwner].influenceReserve + 1,
            ),
          },
        },
        log: addLog(
          nextState,
          owner,
          'combat',
          `Site sans défense conquis à ${NODE_BY_ID[targetNodeId]?.name} : le cube d’Influence de ${nextState.players[prevInfOwner].name} retourne sur son plateau.`,
        ),
      };
    }

    const prevTowerOwner = nextState.watchtowersByNode[targetNodeId];
    if (prevTowerOwner && prevTowerOwner !== owner) {
      const nextTowers = { ...nextState.watchtowersByNode };
      delete nextTowers[targetNodeId];
      const nextCaptured = Array.from(
        new Set([...(nextState.capturedThisTurnNodeIds ?? []), targetNodeId]),
      );
      nextState = {
        ...nextState,
        watchtowersByNode: nextTowers,
        watchtowerPool: Math.min(MAX_WATCHTOWERS, nextState.watchtowerPool + 1),
        capturedThisTurnNodeIds: nextCaptured,
        log: addLog(
          nextState,
          owner,
          'combat',
          `Tour de guet adverse démantelée à ${NODE_BY_ID[targetNodeId]?.name} (remise en réserve commune).`,
        ),
      };
    }

    return nextState;
  }

  const enemyId: PlayerId = enemyUnits[0].owner;

  // Deterministic Attrition Combat (includes grouped assault + adjacent coordinated support, capped at 3)
  const preview = calculateCombatPreview(state, movingUnits, targetNodeId);
  if (!preview) return state;

  let nextState = state;
  // Arsenal de Valdris lasts for ALL attacks this turn (cleaned up at END_TURN)

  /**
   * Reduces a surviving side's engaged units down to `targetRemainingForce` (>= 1):
   * removes surplus units to Reserve first, then applies `attritionLoss` to a lone
   * multi-strength unit if needed so its effective strength matches `targetRemainingForce`.
   */
  const applySideAttrition = (
    s: GameState,
    engagedUnitIds: string[],
    targetRemainingForce: number,
  ): { state: GameState; survivingIds: string[] } => {
    let cur = s;
    let ids = engagedUnitIds.filter((id) => cur.units.some((u) => u.id === id));
    const target = Math.max(1, targetRemainingForce);

    let guard = 0;
    while (ids.length > 0 && guard < 10) {
      guard += 1;
      const aliveUnits = ids
        .map((id) => cur.units.find((u) => u.id === id))
        .filter((u): u is Unit => Boolean(u));
      const totalStr = aliveUnits.reduce((acc, u) => acc + getUnitEffectiveStrength(u), 0);
      const excess = totalStr - target;
      if (excess <= 0) break;

      if (aliveUnits.length > 1) {
        const fitting = aliveUnits
          .filter((u) => getUnitEffectiveStrength(u) <= excess)
          .sort((a, b) => {
            const diff = getUnitEffectiveStrength(b) - getUnitEffectiveStrength(a);
            if (diff !== 0) return diff;
            return a.type === 'winged' ? -1 : 1;
          });
        const victim =
          fitting[0] ??
          [...aliveUnits].sort(
            (a, b) => getUnitEffectiveStrength(a) - getUnitEffectiveStrength(b),
          )[0];
        cur = removeUnitToReserve(cur, victim.id);
        ids = ids.filter((id) => id !== victim.id);
      } else {
        const lone = aliveUnits[0];
        const loneStr = getUnitEffectiveStrength(lone);
        const drop = Math.min(excess, Math.max(0, loneStr - 1));
        if (drop <= 0) break;
        cur = {
          ...cur,
          units: cur.units.map((u) =>
            u.id === lone.id
              ? { ...u, attritionLoss: (u.attritionLoss ?? 0) + drop }
              : u,
          ),
        };
        break;
      }
    }

    return { state: cur, survivingIds: ids };
  };

  /** In ALL combat outcomes, BOTH attacker and defender immediately take 1 Wound (unless Trêve Fragile or Technologie de Forgeron applies) */
  const applyCombatWoundsToBoth = (
    s: GameState,
    _outcome: 'attacker_wins' | 'tie' | 'defender_wins',
  ): GameState => {
    if (s.fragileTruceThisTurn) {
      const nextPlayers = { ...s.players };
      for (const pid of s.playerOrder) {
        const pl = nextPlayers[pid];
        if (pl && pl.activeEffects.some((e) => e.defId === 'treve_fragile')) {
          nextPlayers[pid] = {
            ...pl,
            activeEffects: pl.activeEffects.filter((e) => e.defId !== 'treve_fragile'),
          };
        }
      }
      return {
        ...s,
        fragileTruceThisTurn: false,
        players: nextPlayers,
        log: addLog(
          s,
          owner,
          'combat',
          'Trêve Fragile : aucun joueur ne subit de Blessure lors de ce combat.',
        ),
      };
    }

    // Upgraded Technologie de Forgeron blocks the next combat wound regardless of outcome
    let next = applyWound(s, enemyId, targetNodeId, false, true);
    const firstPrompt = next.pendingPrompt;
    next = applyWound(next, owner, targetNodeId, Boolean(firstPrompt), true);
    if (firstPrompt && !next.pendingPrompt) {
      next = { ...next, pendingPrompt: firstPrompt };
    }
    return next;
  };

  const nodeName = NODE_BY_ID[targetNodeId]?.name ?? targetNodeId;
  const supportNote =
    preview.supportingNodeIds.length > 0
      ? ` [soutien : ${preview.supportingNodeIds.map((id) => NODE_BY_ID[id]?.name ?? id).join(', ')}]`
      : '';
  const defenderUnitIds = enemyUnits
    .filter((u) => u.owner === enemyId)
    .map((u) => u.id);

  // ==================== OUTCOME 1: ATTACKER WINS (atk > def) ====================
  if (preview.outcome === 'attacker_wins') {
    const evasionDest = preview.defenderAirRetreatNodeId ?? null;
    const evasionMsg = evasionDest
      ? `Kra’el ailé esquive en vol vers ${NODE_BY_ID[evasionDest]?.name}`
      : 'défense éliminée';

    nextState = {
      ...nextState,
      log: addLog(
        nextState,
        owner,
        'combat',
        `Combat à ${nodeName}${supportNote} : ${nextState.players[owner].name} (${preview.attackerStrength}) bat ${nextState.players[enemyId].name} (${preview.defenderStrength}) — ${evasionMsg}, attaquant conserve ${preview.attackerRemaining} (ancrage requis au tour suivant) · +1 Blessure chacun.`,
      ),
    };

    // Esquive aérienne: a lone defending Winged Kra'el escapes in flight to an adjacent enemy-free site instead of returning to Reserve!
    if (evasionDest && defenderUnitIds.length === 1) {
      const escapingId = defenderUnitIds[0];
      nextState = {
        ...nextState,
        units: nextState.units.map((u) =>
          u.id === escapingId
            ? { ...u, nodeId: evasionDest, arrivedThisTurn: true }
            : u,
        ),
        log: addLog(
          nextState,
          enemyId,
          'combat',
          `Esquive aérienne : le Kra’el ailé de ${nextState.players[enemyId].name} s’échappe en vol vers ${NODE_BY_ID[evasionDest]?.name} !`,
        ),
      };
    } else {
      // Defender loses ALL units on the site (return to Reserve)
      for (const defId of defenderUnitIds) {
        nextState = removeUnitToReserve(nextState, defId);
      }
    }

    // Defender's Influence returns to board & Watchtower returns to common pool
    if (nextState.influenceByNode[targetNodeId] === enemyId) {
      const nextInf = { ...nextState.influenceByNode };
      delete nextInf[targetNodeId];
      nextState = {
        ...nextState,
        influenceByNode: nextInf,
        players: {
          ...nextState.players,
          [enemyId]: {
            ...nextState.players[enemyId],
            influenceReserve: Math.min(
              getMaxInfluence(nextState),
              nextState.players[enemyId].influenceReserve + 1,
            ),
          },
        },
      };
    }

    if (nextState.watchtowersByNode[targetNodeId] === enemyId) {
      const nextTowers = { ...nextState.watchtowersByNode };
      delete nextTowers[targetNodeId];
      nextState = {
        ...nextState,
        watchtowersByNode: nextTowers,
        watchtowerPool: Math.min(MAX_WATCHTOWERS, nextState.watchtowerPool + 1),
      };
    }

    // Move winning attacker unit(s) onto conquered node (arrivedThisTurn + capturedThisTurn -> anchoring required)
    nextState = {
      ...nextState,
      capturedThisTurnNodeIds: Array.from(
        new Set([...(nextState.capturedThisTurnNodeIds ?? []), targetNodeId]),
      ),
      units: nextState.units.map((u) =>
        movingIdSet.has(u.id)
          ? { ...u, nodeId: targetNodeId, arrivedThisTurn: true, monolithFlatMoveThisTurn: false }
          : u,
      ),
    };

    // Attacker retains `forceAttaque - forceDefense` on the conquered city
    const atkRes = applySideAttrition(nextState, movingUnitIds, preview.attackerRemaining);
    nextState = atkRes.state;

    // Both players immediately suffer 1 Wound (unless shielded by Trêve Fragile / Forgeron)
    nextState = applyCombatWoundsToBoth(nextState, 'attacker_wins');
    return nextState;
  }

  // ==================== OUTCOME 2: TIE (1v1, 2v2, or 3v3) ====================
  if (preview.outcome === 'tie') {
    const isHighTie = preview.attackerStrength >= 2;
    nextState = {
      ...nextState,
      log: addLog(
        nextState,
        owner,
        'combat',
        isHighTie
          ? `Égalité ${preview.attackerStrength} vs ${preview.defenderStrength} à ${nodeName}${supportNote} : chacun perd 1 unité/force (conserve ${preview.attackerRemaining}), chacun recule vers un site adjacent lui appartenant · +1 Blessure chacun.`
          : `Égalité 1 vs 1 à ${nodeName}${supportNote} : aucune perte, mais chacun recule vers un site adjacent lui appartenant · +1 Blessure chacun.`,
      ),
    };

    let survivingAtkIds = [...movingUnitIds];
    let survivingDefIds = [...defenderUnitIds];

    // On 2v2 or 3v3, each side loses 1 unit/force; on 1v1, zero unit/force loss
    if (isHighTie) {
      const atkRes = applySideAttrition(nextState, survivingAtkIds, preview.attackerRemaining);
      nextState = atkRes.state;
      survivingAtkIds = atkRes.survivingIds;

      const defRes = applySideAttrition(nextState, survivingDefIds, preview.defenderRemaining);
      nextState = defRes.state;
      survivingDefIds = defRes.survivingIds;
    }

    // Attacker retreats to an adjacent site belonging to them (preferring approach site if owned), or Reserve
    for (const uId of survivingAtkIds) {
      const uObj = nextState.units.find((u) => u.id === uId);
      const canAir = Boolean(uObj && (uObj.type === 'winged' || uObj.canUseAirAndTerrain));
      const atkRetreatNode = findRetreatNode(nextState, targetNodeId, owner, approachFromNodeId, canAir);
      if (atkRetreatNode) {
        nextState = {
          ...nextState,
          units: nextState.units.map((u) =>
            u.id === uId
              ? { ...u, nodeId: atkRetreatNode, arrivedThisTurn: true, monolithFlatMoveThisTurn: false }
              : u,
          ),
          log: addLog(
            nextState,
            owner,
            'combat',
            `${nextState.players[owner].name} recule vers ${NODE_BY_ID[atkRetreatNode]?.name}.`,
          ),
        };
      } else {
        nextState = removeUnitToReserve(nextState, uId);
      }
    }

    // Defender ALSO retreats to an adjacent site belonging to them, or Reserve
    for (const uId of survivingDefIds) {
      const uObj = nextState.units.find((u) => u.id === uId);
      const canAir = Boolean(uObj && (uObj.type === 'winged' || uObj.canUseAirAndTerrain));
      const defRetreatNode = findRetreatNode(nextState, targetNodeId, enemyId, undefined, canAir);
      if (defRetreatNode) {
        nextState = {
          ...nextState,
          units: nextState.units.map((u) =>
            u.id === uId ? { ...u, nodeId: defRetreatNode, arrivedThisTurn: true } : u,
          ),
          log: addLog(
            nextState,
            enemyId,
            'combat',
            `${nextState.players[enemyId].name} recule vers ${NODE_BY_ID[defRetreatNode]?.name}.`,
          ),
        };
      } else {
        nextState = removeUnitToReserve(nextState, uId);
      }
    }

    // Both players immediately suffer 1 Wound (unless shielded by Trêve Fragile / Forgeron)
    nextState = applyCombatWoundsToBoth(nextState, 'tie');
    return nextState;
  }

  // ==================== OUTCOME 3: DEFENDER WINS (atk < def) ====================
  nextState = {
    ...nextState,
    log: addLog(
      nextState,
      enemyId,
      'combat',
      `Défense victorieuse à ${nodeName}${supportNote} : ${nextState.players[enemyId].name} (${preview.defenderStrength}) élimine l’attaque de ${nextState.players[owner].name} (${preview.attackerStrength}) et conserve la cité avec ${preview.defenderRemaining} · +1 Blessure chacun.`,
    ),
  };

  // Attacker loses ALL engaged moving units (return to Reserve)
  for (const atkId of movingUnitIds) {
    nextState = removeUnitToReserve(nextState, atkId);
  }

  // Defender retains `forceDefense - forceAttaque` on the site
  const defRes = applySideAttrition(nextState, defenderUnitIds, preview.defenderRemaining);
  nextState = defRes.state;

  // Both players immediately suffer 1 Wound (unless shielded by Trêve Fragile / Forgeron)
  nextState = applyCombatWoundsToBoth(nextState, 'defender_wins');
  return nextState;
}

/** V3 Route Commerciale: checks if player controls (Influence) at least 2 sites directly connected by a road */
export function hasConnectedCities(state: GameState, playerId: PlayerId): boolean {
  const controlledNodes = new Set<string>();
  for (const [nodeId, owner] of Object.entries(state.influenceByNode)) {
    if (owner === playerId) controlledNodes.add(nodeId);
  }
  for (const nodeId of controlledNodes) {
    for (const { neighborId } of ADJACENCY_BY_NODE[nodeId] ?? []) {
      if (controlledNodes.has(neighborId)) return true;
    }
  }
  return false;
}

/** V3 Puits d'Essence: checks if player controls (Influence) at least 1 site in the West half of Kaelimnor (x < MAP_WIDTH / 2) */
export function hasWestControl(state: GameState, playerId: PlayerId): boolean {
  for (const [nodeId, owner] of Object.entries(state.influenceByNode)) {
    if (owner !== playerId) continue;
    const node = NODE_BY_ID[nodeId];
    if (node && node.x < MAP_WIDTH / 2) return true;
  }
  return false;
}

/** V3 Convoi Blindé: checks if player controls (Influence) a site in the Désert Méridional */
export function hasDesertControl(state: GameState, playerId: PlayerId): boolean {
  for (const [nodeId, owner] of Object.entries(state.influenceByNode)) {
    if (owner !== playerId) continue;
    const node = NODE_BY_ID[nodeId];
    if (node?.isDesertZone) return true;
  }
  return false;
}

/** V3 Ligne de Ravitaillement: checks if player occupies (has units on) at least 2 distinct sites connected by an enemy-free, unblocked path */
export function hasEnemyFreeSupplyLine(state: GameState, playerId: PlayerId): boolean {
  const occupied = Array.from(
    new Set(state.units.filter((u) => u.owner === playerId).map((u) => u.nodeId)),
  );
  if (occupied.length < 2) return false;
  const occupiedSet = new Set(occupied);
  const enemyNodes = new Set(
    state.units.filter((u) => u.owner !== playerId).map((u) => u.nodeId),
  );

  for (const startId of occupied) {
    if (enemyNodes.has(startId)) continue;
    const visited = new Set<string>([startId]);
    const queue: string[] = [startId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const { edge, neighborId } of ADJACENCY_BY_NODE[cur] ?? []) {
        if (visited.has(neighborId)) continue;
        if (state.blockedEdges?.[edge.id]) continue;
        if (enemyNodes.has(neighborId)) continue;
        if (occupiedSet.has(neighborId)) return true;
        visited.add(neighborId);
        queue.push(neighborId);
      }
    }
  }
  return false;
}

/** V3 Pillage des Épaves: checks if player occupies a coastal site (Askurian/Wavelian Sea) or Îles de la Dent */
export function hasCoastalPresence(state: GameState, playerId: PlayerId): boolean {
  const occupied = new Set(
    state.units.filter((u) => u.owner === playerId).map((u) => u.nodeId),
  );
  for (const nId of occupied) {
    const node = NODE_BY_ID[nId];
    if (
      node &&
      (node.isAskurianSeaBorder || node.isWavelianSeaBorder || node.id === 'iles_de_la_dent')
    ) {
      return true;
    }
  }
  return false;
}

export type GameAction =
  | {
      type: 'START_GAME';
      mode: GameMode;
      aiDifficulty?: AIDifficulty;
      playerCount: 2 | 3 | 4;
      playerNames?: Partial<Record<PlayerId, string>>;
      aiPersonalities?: Partial<Record<PlayerId, AIPersonality>>;
      startingNodes?: string[];
    }
  | { type: 'LOAD_SAVED_STATE'; state: GameState }
  | { type: 'NEW_GAME_SETUP' }
  | { type: 'SELECT_UNIT'; unitId: string | null; toggleGroup?: boolean }
  | { type: 'SELECT_NODE_GROUP'; nodeId: string }
  | { type: 'SET_TOOL'; tool: GameState['activeTool'] }
  | { type: 'MOVE_UNIT'; unitId?: string; unitIds?: string[]; targetNodeId: string; boosted?: boolean }
  | { type: 'PLACE_INFLUENCE'; nodeId: string; expressAnchor?: boolean }
  | { type: 'USE_SURCHARGE' }
  | { type: 'HEAL_WOUND_LUMINETH' }
  | { type: 'OPEN_DEPLOY_PROMPT' }
  | { type: 'DEPLOY_UNIT'; nodeId: string; unitType: UnitType }
  | { type: 'HARVEST_RESOURCE'; resource: 'gold' | 'lumineth' }
  | { type: 'BUY_CARD'; deck: DeckType }
  | { type: 'PLAY_CARD'; cardInstanceId: string }
  | { type: 'CANCEL_PROMPT' }
  | {
      type: 'RESOLVE_CARD_CHOICE';
      payload: {
        unitId?: string;
        nodeId?: string;
        edgeId?: string;
        targetPlayerId?: PlayerId;
        mode?: string;
        deck?: DeckType;
        topCardInstanceId?: string;
        unitType?: UnitType;
        tradeGoldToLum?: number;
        tradeLumToGold?: number;
      };
    }
  | {
      type: 'RESOLVE_BREACH';
      unitId?: string;
      penalty: 'gold' | 'card' | 'none';
      discardCardId?: string;
    }
  | { type: 'END_TURN' };

function gameReducerCore(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'START_GAME':
      return createInitialGameState({
        mode: action.mode,
        aiDifficulty: action.aiDifficulty ?? 'normal',
        playerCount: action.playerCount,
        playerNames: action.playerNames,
        aiPersonalities: action.aiPersonalities,
        startingNodes: action.startingNodes,
        skipSetup: true,
      });

    case 'LOAD_SAVED_STATE':
      return action.state;

    case 'NEW_GAME_SETUP':
      return createInitialGameState({
        mode: state.mode,
        aiDifficulty: state.aiDifficulty ?? 'normal',
        playerCount: (state.playerOrder?.length as 2 | 3 | 4) || 2,
        skipSetup: false,
      });

    case 'SELECT_UNIT': {
      if (state.phase !== 'actions' || state.pendingPrompt) return state;
      const unit = action.unitId
        ? state.units.find((u) => u.id === action.unitId)
        : null;
      if (unit && unit.owner !== state.activePlayer) return state;
      if (!unit) {
        return {
          ...state,
          selectedUnitId: null,
          selectedUnitIds: [],
          activeTool: 'select',
        };
      }

      const currentIds =
        state.selectedUnitIds && state.selectedUnitIds.length > 0
          ? state.selectedUnitIds
          : state.selectedUnitId
            ? [state.selectedUnitId]
            : [];

      if (action.toggleGroup && currentIds.length > 0) {
        const currentUnits = currentIds
          .map((id) => state.units.find((u) => u.id === id))
          .filter((u): u is Unit => Boolean(u));
        const sameCity = currentUnits.every((u) => u.nodeId === unit.nodeId);
        if (sameCity) {
          if (currentIds.includes(unit.id)) {
            const nextIds = currentIds.filter((id) => id !== unit.id);
            return {
              ...state,
              selectedUnitId: nextIds[0] ?? null,
              selectedUnitIds: nextIds,
              activeTool: nextIds.length > 0 ? 'move' : 'select',
            };
          }
          // Cannot group a unit that already moved or is mobilizing this turn
          if (
            unit.hasMovedThisTurn ||
            unit.recruitedThisTurn ||
            currentUnits.some((u) => u.hasMovedThisTurn || u.recruitedThisTurn)
          ) {
            return state;
          }
          const nextIds = [...currentIds, unit.id];
          return {
            ...state,
            selectedUnitId: nextIds[0],
            selectedUnitIds: nextIds,
            activeTool: 'move',
          };
        }
      }

      return {
        ...state,
        selectedUnitId: unit.id,
        selectedUnitIds: [unit.id],
        activeTool: 'move',
      };
    }

    case 'SELECT_NODE_GROUP': {
      if (state.phase !== 'actions' || state.pendingPrompt) return state;
      const ownHere = state.units
        .filter(
          (u) =>
            u.owner === state.activePlayer &&
            u.nodeId === action.nodeId &&
            !u.hasMovedThisTurn &&
            !u.recruitedThisTurn,
        )
        .sort((a, b) => getUnitEffectiveStrength(b) - getUnitEffectiveStrength(a));
      if (ownHere.length === 0) return state;

      const picked = ownHere.map((u) => u.id);
      return {
        ...state,
        selectedUnitId: picked[0] ?? null,
        selectedUnitIds: picked,
        activeTool: picked.length > 0 ? 'move' : 'select',
      };
    }

    case 'SET_TOOL': {
      if (state.phase !== 'actions' || state.pendingPrompt) return state;
      return {
        ...state,
        activeTool: action.tool,
        selectedUnitId: action.tool === 'move' ? state.selectedUnitId : null,
        selectedUnitIds: action.tool === 'move' ? state.selectedUnitIds ?? [] : [],
      };
    }

    case 'CANCEL_PROMPT': {
      if (!state.pendingPrompt || state.pendingPrompt.type === 'breach_choice') return state;
      return { ...state, pendingPrompt: null };
    }

    case 'MOVE_UNIT': {
      const requestedIds =
        action.unitIds && action.unitIds.length > 0
          ? Array.from(new Set(action.unitIds))
          : action.unitId
            ? [action.unitId]
            : [];
      const boosted = Boolean(action.boosted);
      if (!isValidGroupMove(state, state.activePlayer, requestedIds, action.targetNodeId, boosted)) {
        return state;
      }
      const player = state.players[state.activePlayer];
      const movingUnits = requestedIds
        .map((id) => state.units.find((u) => u.id === id && u.owner === state.activePlayer))
        .filter((u): u is Unit => Boolean(u));
      if (movingUnits.length === 0) return state;

      const reachable = computeGroupReachableNodes(state, movingUnits, boosted);
      const dest = reachable[action.targetNodeId];
      if (!dest) return state;

      const leadUnit = movingUnits[0];
      const fromNodeId = leadUnit.nodeId;
      const approachNodeId =
        dest.path.length >= 2 ? dest.path[dest.path.length - 2] : fromNodeId;

      const moveDesc =
        movingUnits.length > 1
          ? `un groupe de ${movingUnits.length} Kra’els`
          : `un ${leadUnit.type === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'}`;

      const movedIdSet = new Set(requestedIds);
      let nextState: GameState = {
        ...state,
        // Mark ALL moving units (single or grouped) as having moved this turn (max 1 move/unit/turn)
        units: state.units.map((u) =>
          movedIdSet.has(u.id) ? { ...u, hasMovedThisTurn: true } : u,
        ),
        players: {
          ...state.players,
          [player.id]: {
            ...player,
            actionCubes: player.actionCubes - 1,
            lumineths: boosted
              ? Math.max(0, player.lumineths - BOOST_MOVE_COST_LUMINETH)
              : player.lumineths,
          },
        },
        selectedUnitId: null,
        selectedUnitIds: [],
        activeTool: 'select',
        lastMoveByPlayer: {
          ...state.lastMoveByPlayer,
          [player.id]: {
            playerId: player.id,
            unitId: leadUnit.id,
            fromNodeId,
            toNodeId: action.targetNodeId,
            turn: state.turn,
          },
        },
        log: addLog(
          state,
          player.id,
          'move',
          `${player.name} déplace ${moveDesc} de ${NODE_BY_ID[fromNodeId]?.name} vers ${NODE_BY_ID[action.targetNodeId]?.name} (${dest.cost} PM${boosted ? ` · Boost +${BOOST_MOVE_BONUS_PM} PM : -1 Lumineth` : ''}).`,
        ),
      };

      nextState = resolveUnitArrival(nextState, requestedIds, action.targetNodeId, approachNodeId);
      return nextState;
    }

    case 'PLACE_INFLUENCE': {
      const needsExpress = !isNodeAnchoredForPlayer(state, state.activePlayer, action.nodeId);
      if (needsExpress && !action.expressAnchor) {
        return state;
      }
      const useExpress = Boolean(action.expressAnchor && needsExpress);
      if (!canPlaceInfluence(state, state.activePlayer, action.nodeId, useExpress)) {
        return state;
      }
      const player = state.players[state.activePlayer];
      const prevOwner = state.influenceByNode[action.nodeId];
      const effectiveCost = getEffectiveInfluenceCost(state, player.id);
      const usedCharter = effectiveCost < INFLUENCE_COST_GOLD;

      const nextInfluenceByNode: Record<string, PlayerId> = {
        ...state.influenceByNode,
        [action.nodeId]: player.id,
      };

      // Strictly count ONLY Influence cubes placed on map nodes (never reserve!)
      const maxInf = getMaxInfluence(state);
      const placedOnMap = Object.values(nextInfluenceByNode).filter(
        (owner) => owner === player.id,
      ).length;
      const nextReserve = Math.max(0, maxInf - placedOnMap);

      let nextEffects = player.activeEffects;
      if (usedCharter) {
        const idx = nextEffects.findIndex((e) => e.defId === 'charte_d_occupation');
        if (idx >= 0) {
          const curCharges = nextEffects[idx].charges ?? 1;
          nextEffects = [...nextEffects];
          if (curCharges > 1) {
            nextEffects[idx] = { ...nextEffects[idx], charges: curCharges - 1 };
          } else {
            nextEffects.splice(idx, 1);
          }
        }
      }

      const updatedPlayers: Record<string, PlayerState> = {
        ...state.players,
        [player.id]: {
          ...player,
          actionCubes: Math.max(0, player.actionCubes - 1),
          gold: Math.max(0, player.gold - effectiveCost),
          lumineths: useExpress
            ? Math.max(0, player.lumineths - EXPRESS_ANCHOR_COST_LUMINETH)
            : player.lumineths,
          influenceReserve: nextReserve,
          activeEffects: nextEffects,
        },
      };

      // Return any previous enemy cube if a site ever still carried one
      if (prevOwner && prevOwner !== player.id && updatedPlayers[prevOwner]) {
        const prevOwnerOnMap = Object.values(nextInfluenceByNode).filter(
          (owner) => owner === prevOwner,
        ).length;
        updatedPlayers[prevOwner] = {
          ...updatedPlayers[prevOwner],
          influenceReserve: Math.max(0, maxInf - prevOwnerOnMap),
        };
      }

      let nextState: GameState = {
        ...state,
        activeTool: 'select',
        selectedUnitId: null,
        selectedUnitIds: [],
        placedInfluenceThisTurn: true,
        influenceByNode: nextInfluenceByNode,
        players: updatedPlayers,
        log: addLog(
          state,
          player.id,
          'economy',
          `${player.name} pose un cube d’Influence à ${NODE_BY_ID[action.nodeId]?.name} (-${effectiveCost} Or${usedCharter ? ' via Charte d’Occupation' : ''}${useExpress ? ` · -${EXPRESS_ANCHOR_COST_LUMINETH} Lum. Ancrage express` : ''} · ${placedOnMap}/${maxInf}).`,
        ),
      };

      // End Condition 1: Territorial Hegemony — 9 cubes at 2P, 7 cubes at 3-4P PLACED ON MAP NODES
      if (placedOnMap >= maxInf) {
        const victory = buildVictoryInfo(nextState, 'hegemony', player.id);
        nextState = {
          ...nextState,
          phase: 'game_over',
          victory,
          log: addLog(
            nextState,
            player.id,
            'system',
            `VICTOIRE IMMÉDIATE ! ${player.name} atteint l’Hégémonie territoriale avec ${maxInf} cubes d’Influence posés sur la carte !`,
          ),
        };
      }

      return nextState;
    }

    case 'USE_SURCHARGE': {
      if (!canUseSurcharge(state, state.activePlayer)) return state;
      const player = state.players[state.activePlayer];
      const surchargeGoldCost = getEffectiveSurchargeGoldCost(state);
      const nextBonus = (state.bonusActionsThisTurn ?? 0) + 1;
      const nextCubes = player.actionCubes + 1;

      return {
        ...state,
        bonusActionsThisTurn: nextBonus,
        players: {
          ...state.players,
          [player.id]: {
            ...player,
            gold: Math.max(0, player.gold - surchargeGoldCost),
            lumineths: Math.max(0, player.lumineths - SURCHARGE_COST_LUMINETH),
            actionCubes: nextCubes,
            usedSurchargeThisTurn: true,
          },
        },
        log: addLog(
          state,
          player.id,
          'economy',
          `${player.name} active Surcharge (-${surchargeGoldCost} Or, -${SURCHARGE_COST_LUMINETH} Lumineth) : +1 Action bonus ce tour (${nextCubes} PA).`,
        ),
      };
    }

    case 'HEAL_WOUND_LUMINETH': {
      if (!canHealWithLumineth(state, state.activePlayer)) return state;
      const player = state.players[state.activePlayer];
      const healCost = getEffectiveHealLuminethCost(state);
      const nextWounds = Math.max(0, player.wounds - 1);

      return {
        ...state,
        selectedUnitId: null,
        selectedUnitIds: [],
        activeTool: 'select',
        players: {
          ...state.players,
          [player.id]: {
            ...player,
            actionCubes: Math.max(0, player.actionCubes - 1),
            lumineths: Math.max(0, player.lumineths - healCost),
            wounds: nextWounds,
          },
        },
        log: addLog(
          state,
          player.id,
          'economy',
          `${player.name} canalise ${healCost} Lumineth${healCost > 1 ? 's' : ''} pour soigner 1 Blessure (${nextWounds}/3).`,
        ),
      };
    }

    case 'HARVEST_RESOURCE': {
      const isGold = action.resource === 'gold';
      if (isGold) {
        if (!canHarvestGold(state, state.activePlayer)) return state;
      } else {
        if (!canHarvestLumineth(state, state.activePlayer)) return state;
      }
      const player = state.players[state.activePlayer];
      const lumGain = getHarvestLuminethAmount(state);
      const nextGold = isGold ? Math.min(MAX_GOLD, player.gold + 1) : player.gold;
      const nextLum = isGold ? player.lumineths : Math.min(MAX_LUMINETH, player.lumineths + lumGain);
      const label = isGold
        ? `+1 Or (${nextGold}/${MAX_GOLD})`
        : `+${nextLum - player.lumineths} Lumineth${nextLum - player.lumineths > 1 ? 's' : ''} (${nextLum}/${MAX_LUMINETH})`;

      return {
        ...state,
        selectedUnitId: null,
        selectedUnitIds: [],
        activeTool: 'select',
        players: {
          ...state.players,
          [player.id]: {
            ...player,
            actionCubes: Math.max(0, player.actionCubes - 1),
            gold: nextGold,
            lumineths: nextLum,
          },
        },
        log: addLog(
          state,
          player.id,
          'economy',
          `${player.name} récolte des ressources : ${label}.`,
        ),
      };
    }

    case 'OPEN_DEPLOY_PROMPT': {
      if (state.phase !== 'actions' || state.pendingPrompt) return state;
      const player = state.players[state.activePlayer];
      const minCostGold = getRecruitGoldCost(state, 'winged', false);
      if (
        player.actionCubes < 1 ||
        (state.actionsTakenThisTurn ?? 0) >= getMaxActionsThisTurn(state) ||
        player.unitReserve <= 0 ||
        player.gold < minCostGold
      ) {
        return state;
      }
      const allowedNodeIds = getDeployableNodes(state, player.id);
      if (allowedNodeIds.length === 0) return state;

      return {
        ...state,
        selectedUnitId: null,
        selectedUnitIds: [],
        activeTool: 'select',
        pendingPrompt: {
          type: 'deploy_unit',
          playerId: player.id,
          allowedNodeIds,
          freeCost: state.balance === 3,
          title: 'Déployer / Recruter un Kra’el',
        },
      };
    }

    case 'DEPLOY_UNIT': {
      const prompt = state.pendingPrompt;
      const isCardDeploy = prompt?.type === 'deploy_unit' && Boolean(prompt.sourceCardId);
      if (!canDeployUnit(state, state.activePlayer, action.nodeId, isCardDeploy, action.unitType)) {
        return state;
      }
      const player = state.players[state.activePlayer];
      const costGold = getRecruitGoldCost(state, action.unitType, isCardDeploy);

      const newUnit: Unit = {
        id: nextUid(`${player.id}_${action.unitType}`),
        owner: player.id,
        type: action.unitType,
        nodeId: action.nodeId,
        bonusStrength: 0,
        canCrossWater: false,
        arrivedThisTurn: true,
        hasMovedThisTurn: true,
        recruitedThisTurn: true,
      };

      let nextState: GameState = {
        ...state,
        pendingPrompt: null,
        activeTool: 'select',
        units: [...state.units, newUnit],
        players: {
          ...state.players,
          [player.id]: {
            ...player,
            actionCubes: isCardDeploy ? player.actionCubes : player.actionCubes - 1,
            gold: player.gold - costGold,
            unitReserve: player.unitReserve - 1,
          },
        },
        log: addLog(
          state,
          player.id,
          'economy',
          `${player.name} déploie un ${action.unitType === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'} à ${NODE_BY_ID[action.nodeId]?.name}${costGold === 0 ? ' (gratuit)' : ` (-${costGold} Or)`} — en mobilisation ce tour.`,
        ),
      };

      // If Garnison de Saden deployed onto an enemy-occupied Saden/Uskech, resolve combat!
      const hasEnemy = state.units.some(
        (u) => u.nodeId === action.nodeId && u.owner !== player.id,
      );
      if (hasEnemy) {
        nextState = resolveUnitArrival(nextState, newUnit.id, action.nodeId, player.startingNodeId);
      }

      return nextState;
    }

    case 'BUY_CARD': {
      if (!canBuyCard(state, state.activePlayer, action.deck)) return state;
      const player = state.players[state.activePlayer];
      const deckCards = state.decks[action.deck];
      const topCard = deckCards[0];
      const def = CARD_DEF_BY_ID[topCard.defId];
      const effCost = getEffectiveCardCost(def, state.balance, state.activeEvent?.id);

      const nextDecks: GameState['decks'] = {
        ...state.decks,
        [action.deck]: deckCards.slice(1),
      };

      const emptyCount = countEmptyDecks(nextDecks);
      const triggered = state.deckExhaustionTriggered || emptyCount >= 2;

      let nextState: GameState = {
        ...state,
        decks: nextDecks,
        scryLockedDecks: { ...(state.scryLockedDecks ?? {}), [action.deck]: false },
        deckExhaustionTriggered: triggered,
        players: {
          ...state.players,
          [player.id]: {
            ...player,
            actionCubes: player.actionCubes - 1,
            gold: player.gold - effCost.gold,
            lumineths: player.lumineths - effCost.lumineth,
            hand: [...player.hand, topCard],
          },
        },
        log: addLog(
          state,
          player.id,
          'card',
          `${player.name} achète « ${def.name} » (${DECK_META[action.deck].name}) pour ${effCost.gold > 0 ? `${effCost.gold} Or` : ''}${effCost.gold > 0 && effCost.lumineth > 0 ? ' + ' : ''}${effCost.lumineth > 0 ? `${effCost.lumineth} Lum.` : ''}${effCost.gold === 0 && effCost.lumineth === 0 ? '0' : ''}.`,
        ),
      };

      if (triggered && !state.deckExhaustionTriggered) {
        nextState = {
          ...nextState,
          log: addLog(
            nextState,
            'system',
            'system',
            '2 des 3 pioches sont épuisées ! La partie se terminera à la fin du tour en cours.',
          ),
        };
      }

      return nextState;
    }

    case 'PLAY_CARD': {
      if (!canPlayCard(state, state.activePlayer, action.cardInstanceId)) return state;
      const player = state.players[state.activePlayer];
      const card = player.hand.find((c) => c.instanceId === action.cardInstanceId)!;
      const def = CARD_DEF_BY_ID[card.defId];

      // Immediate zero-choice V3 cards resolve cleanly right away (15 cards):
      const instantCardIds = new Set([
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

      if (instantCardIds.has(def.defId)) {
        let nextState: GameState = {
          ...state,
          selectedUnitId: null,
          selectedUnitIds: [],
          activeTool: 'select',
          players: {
            ...state.players,
            [player.id]: { ...player, actionCubes: Math.max(0, player.actionCubes - 1) },
          },
        };

        nextState = consumeCardFromHand(
          nextState,
          player.id,
          card.instanceId,
          Boolean(def.isPersistent),
        );

        switch (def.defId) {
          case 'puits_d_essence': {
            const westBonus = hasWestControl(nextState, player.id);
            const res = addResources(nextState.players[player.id], 0, westBonus ? 3 : 2);
            nextState = {
              ...nextState,
              players: { ...nextState.players, [player.id]: res.player },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Puits d’Essence : +${res.lumAdded} Lumineth${res.lumAdded > 1 ? 's' : ''}${westBonus ? ' (bonus Ouest)' : ''}.`,
              ),
            };
            break;
          }

          case 'distorsion_temporelle': {
            const p = nextState.players[player.id];
            nextState = {
              ...nextState,
              bonusActionsThisTurn: (nextState.bonusActionsThisTurn ?? 0) + 2,
              players: {
                ...nextState.players,
                [player.id]: { ...p, actionCubes: p.actionCubes + 2 },
              },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Distorsion Temporelle : +2 cubes d’Action (+1 Action nette ce tour) !`,
              ),
            };
            break;
          }

          case 'route_commerciale': {
            const hasPair = hasConnectedCities(nextState, player.id);
            const res = addResources(nextState.players[player.id], hasPair ? 4 : 3, 0);
            nextState = {
              ...nextState,
              players: { ...nextState.players, [player.id]: res.player },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Route Commerciale : +${res.goldAdded} Or${hasPair ? ' (bonus 2 cités reliées)' : ''}.`,
              ),
            };
            break;
          }

          case 'grand_dispensaire': {
            const p = nextState.players[player.id];
            const healed = p.wounds > 0;
            nextState = {
              ...nextState,
              bonusActionsThisTurn: (nextState.bonusActionsThisTurn ?? 0) + 1,
              players: {
                ...nextState.players,
                [player.id]: {
                  ...p,
                  wounds: Math.max(0, p.wounds - 1),
                  actionCubes: p.actionCubes + 1,
                },
              },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Grand Dispensaire : ${healed ? '-1 Blessure et ' : ''}1 cube d’Action redressé (0 PA net) !`,
              ),
            };
            break;
          }

          case 'convoi_blinde': {
            const desertBonus = hasDesertControl(nextState, player.id);
            const res = addResources(nextState.players[player.id], desertBonus ? 4 : 3, 1);
            nextState = {
              ...nextState,
              players: {
                ...nextState.players,
                [player.id]: { ...res.player, hasArmoredConvoyThisTurn: true },
              },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Convoi Blindé : +${res.goldAdded} Or, +${res.lumAdded} Lumineth${desertBonus ? ' (bonus Désert Méridional)' : ''}.`,
              ),
            };
            break;
          }

          case 'charte_d_occupation':
            nextState = {
              ...nextState,
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} promulgue Charte d’Occupation (2 charges) : les 2 prochaines poses d’Influence coûteront 0 Or !`,
              ),
            };
            break;

          case 'ligne_de_ravitaillement': {
            const connected = hasEnemyFreeSupplyLine(nextState, player.id);
            const res = addResources(nextState.players[player.id], connected ? 3 : 2, 0);
            const repairedCount = nextState.units.filter(
              (u) => u.owner === player.id && (u.attritionLoss ?? 0) > 0,
            ).length;
            nextState = {
              ...nextState,
              units: nextState.units.map((u) =>
                u.owner === player.id && (u.attritionLoss ?? 0) > 0
                  ? { ...u, attritionLoss: 0 }
                  : u,
              ),
              players: { ...nextState.players, [player.id]: res.player },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Ligne de Ravitaillement : +${res.goldAdded} Or${connected ? ' (réseau dégagé)' : ''}${repairedCount > 0 ? ` · ${repairedCount} unité(s) restaurée(s)` : ''}.`,
              ),
            };
            break;
          }

          case 'technologie_de_forgeron':
            nextState = {
              ...nextState,
              forgeronShieldByPlayer: {
                ...(nextState.forgeronShieldByPlayer ?? {}),
                [player.id]: { expiresOnPlayerTurn: player.id },
              },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} active Technologie de Forgeron : +1 Défense (max 3) jusqu’au prochain tour et 0 Blessure au prochain combat.`,
              ),
            };
            break;

          case 'arsenal_de_valdris':
            nextState = {
              ...nextState,
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} active Arsenal de Valdris : toutes vos attaques ce tour gagnent +1 Force (max 3) et ignorent les Tours de guet.`,
              ),
            };
            break;

          case 'stabilisation': {
            const res = addResources(nextState.players[player.id], 2, 0);
            nextState = {
              ...nextState,
              players: { ...nextState.players, [player.id]: res.player },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Stabilisation : la Balance revient sur Équilibre (0) et +${res.goldAdded} Or.`,
              ),
            };
            break;
          }

          case 'pillage_des_epaves': {
            const coastal = hasCoastalPresence(nextState, player.id);
            const res = addResources(nextState.players[player.id], coastal ? 4 : 3, 0);
            nextState = {
              ...nextState,
              players: { ...nextState.players, [player.id]: res.player },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Pillage des Épaves : +${res.goldAdded} Or${coastal ? ' (bonus côtier / Îles de la Dent)' : ''}.`,
              ),
            };
            break;
          }

          case 'emissaire_d_aerenthia': {
            const atZero = nextState.balance === 0;
            const res = addResources(
              nextState.players[player.id],
              atZero ? 3 : 2,
              atZero ? 2 : 1,
            );
            nextState = {
              ...nextState,
              players: { ...nextState.players, [player.id]: res.player },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Émissaire d’Aerenthia${atZero ? ' en Équilibre (0)' : ''} : +${res.goldAdded} Or et +${res.lumAdded} Lumineth${res.lumAdded > 1 ? 's' : ''}.`,
              ),
            };
            break;
          }

          case 'treve_fragile': {
            const p = nextState.players[player.id];
            nextState = {
              ...nextState,
              fragileTruceThisTurn: true,
              bonusActionsThisTurn: (nextState.bonusActionsThisTurn ?? 0) + 1,
              players: {
                ...nextState.players,
                [player.id]: {
                  ...p,
                  actionCubes: p.actionCubes + 1,
                  activeEffects: [
                    ...p.activeEffects.filter((e) => e.defId !== 'treve_fragile'),
                    {
                      id: card.instanceId,
                      defId: 'treve_fragile',
                      name: def.name,
                      deck: def.deck,
                      description: def.shortEffect,
                    },
                  ],
                },
              },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} décrète une Trêve Fragile : 0 Blessure au prochain combat ce tour et 1 Action redressée (0 PA net).`,
              ),
            };
            break;
          }

          case 'mediation_des_anciens': {
            const p = nextState.players[player.id];
            const healed = p.wounds > 0;
            const res = addResources({ ...p, wounds: Math.max(0, p.wounds - 1) }, 1, 0);
            nextState = {
              ...nextState,
              players: {
                ...nextState.players,
                [player.id]: res.player,
              },
              log: addLog(
                nextState,
                player.id,
                'card',
                `${player.name} joue Médiation des Anciens : ${healed ? '-1 Blessure, ' : ''}+${res.goldAdded} Or et la Balance se rapproche de 0.`,
              ),
            };
            break;
          }

          case 'cycle_de_kaelimnor': {
            const bonusGold = nextState.balance === 0 ? 3 : 1;
            const res = addResources(nextState.players[player.id], bonusGold, 0);
            nextState = {
              ...nextState,
              players: { ...nextState.players, [player.id]: res.player },
              log: addLog(
                nextState,
                player.id,
                'card',
                nextState.balance === 0
                  ? `${player.name} invoque Cycle de Kaelimnor en Équilibre (0) : +${res.goldAdded} Or !`
                  : `${player.name} invoque Cycle de Kaelimnor : inversion de la Balance et +${res.goldAdded} Or !`,
              ),
            };
            break;
          }
        }

        nextState = applyCardBalanceShift(nextState, def, player.id);
        return nextState;
      }

      // Interactive cards open a dedicated choice prompt before spending the card & action
      return {
        ...state,
        selectedUnitId: null,
        selectedUnitIds: [],
        activeTool: 'select',
        pendingPrompt: {
          type: 'card_choice',
          playerId: player.id,
          cardInstanceId: card.instanceId,
          defId: def.defId,
          step: 1,
        },
      };
    }

    case 'RESOLVE_CARD_CHOICE': {
      const prompt = state.pendingPrompt;
      if (!prompt || prompt.type !== 'card_choice') return state;
      const playerId = prompt.playerId;
      const player = state.players[playerId];
      const def = CARD_DEF_BY_ID[prompt.defId];
      if (!def) return state;

      // Helper to finalize standard 1-action interactive card
      const spendCardAndAction = (s: GameState, consumeAction = true): GameState => {
        let next = s;
        if (consumeAction) {
          next = {
            ...next,
            players: {
              ...next.players,
              [playerId]: {
                ...next.players[playerId],
                actionCubes: Math.max(0, next.players[playerId].actionCubes - 1),
              },
            },
          };
        }
        next = consumeCardFromHand(next, playerId, prompt.cardInstanceId, false);
        next = applyCardBalanceShift(next, def, playerId);
        return { ...next, pendingPrompt: null };
      };

      switch (prompt.defId) {
        case 'tempete_de_mana': {
          const { unitId, nodeId } = action.payload;
          if (unitId && nodeId) {
            const targetUnit = state.units.find(
              (u) => u.id === unitId && u.owner !== playerId,
            );
            if (!targetUnit) return state;
            // Respect Brume de Dissimulation hostile-effect immunity
            if (state.shroudedNodes[targetUnit.nodeId]?.owner === targetUnit.owner) {
              return state;
            }
            const isAdj = (ADJACENCY_BY_NODE[targetUnit.nodeId] ?? []).some(
              (n) => n.neighborId === nodeId,
            );
            const isFree = !state.units.some((u) => u.nodeId === nodeId);
            if (!isAdj || !isFree) return state;

            let nextState = spendCardAndAction(state);
            const fromName = NODE_BY_ID[targetUnit.nodeId]?.name;
            const toName = NODE_BY_ID[nodeId]?.name;
            nextState = {
              ...nextState,
              units: nextState.units.map((u) =>
                u.id === targetUnit.id
                  ? { ...u, nodeId, arrivedThisTurn: true }
                  : u,
              ),
              log: addLog(
                nextState,
                playerId,
                'card',
                `${player.name} déchaîne Tempête de Mana : un Kra’el adverse est déplacé de ${fromName} vers ${toName} (ancrage annulé).`,
              ),
            };
            return nextState;
          }

          let nextState = spendCardAndAction(state);
          nextState = {
            ...nextState,
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} joue Tempête de Mana pour infléchir la Balance.`,
            ),
          };
          return nextState;
        }

        case 'conduit_arcanique': {
          const { unitId, nodeId } = action.payload;
          if (!unitId || !nodeId) return state;
          const unit = state.units.find((u) => u.id === unitId && u.owner === playerId);
          if (!unit) return state;
          const within3 = getNodesWithinSegments(unit.nodeId, 3);
          const inRange = within3.some((entry) => entry.nodeId === nodeId);
          const hasEnemy = state.units.some((u) => u.nodeId === nodeId && u.owner !== playerId);
          if (!inRange || hasEnemy) return state;

          let nextState = spendCardAndAction(state);
          nextState = {
            ...nextState,
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} ouvre un Conduit Arcanique et téléporte un Kra’el de ${NODE_BY_ID[unit.nodeId]?.name} vers ${NODE_BY_ID[nodeId]?.name} (ancrage requis au tour suivant).`,
            ),
          };
          nextState = resolveUnitArrival(nextState, unit.id, nodeId, unit.nodeId);
          return nextState;
        }

        case 'brume_de_dissimulation': {
          const { nodeId } = action.payload;
          const hasOwnUnit = state.units.some((u) => u.owner === playerId && u.nodeId === nodeId);
          if (!nodeId || !hasOwnUnit) return state;
          let nextState = spendCardAndAction(state);
          nextState = {
            ...nextState,
            shroudedNodes: {
              ...nextState.shroudedNodes,
              [nodeId]: { owner: playerId, expiresOnPlayerTurn: playerId },
            },
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} enveloppe ${NODE_BY_ID[nodeId]?.name} dans une Brume de Dissimulation (intouchable jusqu’au prochain tour).`,
            ),
          };
          return nextState;
        }

        case 'mutation_krael': {
          const { unitId } = action.payload;
          const targetUnit = state.units.find((u) => u.id === unitId && u.owner === playerId);
          if (!targetUnit) return state;
          let nextState = spendCardAndAction(state);
          const isWinged = targetUnit.type === 'winged';
          nextState = {
            ...nextState,
            units: nextState.units.map((u) => {
              if (u.id !== unitId) return u;
              return isWinged
                ? { ...u, bonusStrength: Math.min(2, u.bonusStrength + 1) }
                : { ...u, canUseAirAndTerrain: true };
            }),
            log: addLog(
              nextState,
              playerId,
              'card',
              isWinged
                ? `${player.name} applique Mutation Kra’el sur son Kra’el ailé à ${NODE_BY_ID[targetUnit.nodeId]?.name} (+1 Force en combat, plafond 3).`
                : `${player.name} applique Mutation Kra’el sur son Kra’el non ailé à ${NODE_BY_ID[targetUnit.nodeId]?.name} (-1 PM Forêt/Montagne & voie aérienne).`,
            ),
          };
          return nextState;
        }

        case 'eveil_des_monolithes': {
          const { unitId } = action.payload;
          const targetUnit = state.units.find((u) => u.id === unitId && u.owner === playerId);
          if (!targetUnit) return state;
          let nextState = spendCardAndAction(state);
          nextState = {
            ...nextState,
            units: nextState.units.map((u) =>
              u.id === unitId ? { ...u, monolithFlatMoveThisTurn: true } : u,
            ),
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} active Éveil des Monolithes sur son Kra’el à ${NODE_BY_ID[targetUnit.nodeId]?.name} : +2 PM et 1 PM/segment au prochain déplacement ce tour.`,
            ),
          };
          return nextState;
        }

        case 'saut_d_ancrage': {
          const { unitId, nodeId } = action.payload;
          let nextState = spendCardAndAction(state);
          const pAfter = nextState.players[playerId];
          nextState = {
            ...nextState,
            bonusActionsThisTurn: (nextState.bonusActionsThisTurn ?? 0) + 1,
            players: {
              ...nextState.players,
              [playerId]: { ...pAfter, actionCubes: pAfter.actionCubes + 1 },
            },
          };
          const targetUnit = unitId
            ? nextState.units.find((u) => u.id === unitId && u.owner === playerId)
            : nodeId
              ? nextState.units.find((u) => u.nodeId === nodeId && u.owner === playerId)
              : undefined;

          if (targetUnit) {
            const siteId = targetUnit.nodeId;
            nextState = {
              ...nextState,
              units: nextState.units.map((u) =>
                u.owner === playerId && u.nodeId === siteId
                  ? { ...u, arrivedThisTurn: false }
                  : u,
              ),
              capturedThisTurnNodeIds: (nextState.capturedThisTurnNodeIds ?? []).filter(
                (id) => id !== siteId,
              ),
              log: addLog(
                nextState,
                playerId,
                'card',
                `${player.name} déclenche Saut d’Ancrage à ${NODE_BY_ID[siteId]?.name} : unité immédiatement ancrée ET 1 Action redressée (0 PA net) !`,
              ),
            };
          } else {
            nextState = {
              ...nextState,
              log: addLog(
                nextState,
                playerId,
                'card',
                `${player.name} joue Saut d’Ancrage pour infléchir la Balance et redresser 1 Action.`,
              ),
            };
          }
          return nextState;
        }

        case 'siphon_de_lumineth': {
          const opponents = state.playerOrder.filter((pid) => pid !== playerId);
          const targetId =
            action.payload.targetPlayerId && opponents.includes(action.payload.targetPlayerId)
              ? action.payload.targetPlayerId
              : opponents[0];
          if (!targetId) return state;

          let nextState = spendCardAndAction(state);
          const victim = nextState.players[targetId];
          const stoleFromVictim = victim.lumineths > 0;
          const res = addResources(nextState.players[playerId], 0, 2);

          nextState = {
            ...nextState,
            players: {
              ...nextState.players,
              [playerId]: res.player,
              [targetId]: stoleFromVictim
                ? { ...victim, lumineths: victim.lumineths - 1 }
                : victim,
            },
            log: addLog(
              nextState,
              playerId,
              'card',
              stoleFromVictim
                ? `${player.name} lance Siphon de Lumineth : vole 1 Lumineth à ${victim.name} et puise +1 dans la réserve (+${res.lumAdded} Lum. au total).`
                : `${player.name} lance Siphon de Lumineth (${victim.name} à 0) et puise +${res.lumAdded} Lumineths dans la réserve commune.`,
            ),
          };
          return nextState;
        }

        case 'vague_d_energie': {
          const { nodeId } = action.payload;
          if (!nodeId || !NODE_BY_ID[nodeId]) return state;
          let nextState = spendCardAndAction(state);
          const adjIds = (ADJACENCY_BY_NODE[nodeId] ?? []).map((n) => n.neighborId);
          const adjSet = new Set(adjIds);
          const pushedUnits = nextState.units.filter(
            (u) => u.owner !== playerId && adjSet.has(u.nodeId),
          );

          let pushedCount = 0;
          for (const enemyUnit of pushedUnits) {
            if (nextState.shroudedNodes[enemyUnit.nodeId]?.owner === enemyUnit.owner) continue;
            // Push 1 step to a free farther site (prefer sites not adjacent to nodeId, then any free neighbor != nodeId)
            const freeNeighbors = (ADJACENCY_BY_NODE[enemyUnit.nodeId] ?? [])
              .map((n) => n.neighborId)
              .filter(
                (nId) => nId !== nodeId && !nextState.units.some((u) => u.nodeId === nId),
              );
            const fartherFree = freeNeighbors.filter((nId) => !adjSet.has(nId));
            const dest = fartherFree[0] ?? freeNeighbors[0];
            if (dest) {
              nextState = {
                ...nextState,
                units: nextState.units.map((u) =>
                  u.id === enemyUnit.id ? { ...u, nodeId: dest, arrivedThisTurn: true } : u,
                ),
              };
            } else {
              nextState = removeUnitToReserve(nextState, enemyUnit.id);
            }
            pushedCount += 1;
          }

          nextState = {
            ...nextState,
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} libère une Vague d’Énergie depuis ${NODE_BY_ID[nodeId]?.name} (${pushedCount} unité(s) adverse(s) repoussée(s)).`,
            ),
          };
          return nextState;
        }

        case 'remparts_d_acier': {
          const { nodeId } = action.payload;
          const eligible = getEligibleWatchtowerNodes(state, playerId);
          if (!nodeId || !eligible.includes(nodeId)) return state;
          let nextState = spendCardAndAction(state);
          nextState = {
            ...nextState,
            watchtowersByNode: { ...nextState.watchtowersByNode, [nodeId]: playerId },
            watchtowerPool: nextState.watchtowerPool - 1,
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} érige une Tour de guet (Remparts d’Acier) à ${NODE_BY_ID[nodeId]?.name} (+1 défense, plafond 3).`,
            ),
          };
          return nextState;
        }

        case 'registre_de_la_guilde': {
          const g2l = Math.max(0, Math.min(2, action.payload.tradeGoldToLum ?? 0));
          const l2g = Math.max(0, Math.min(2, action.payload.tradeLumToGold ?? 0));
          // Action gratuite : 0 PA consommé !
          let nextState = spendCardAndAction(state, false);
          const p = nextState.players[playerId];
          let nextGold = p.gold;
          let nextLum = p.lumineths;
          let bonusLabel = '';
          if (g2l > 0 && nextGold >= g2l) {
            nextGold -= g2l;
            nextLum = Math.min(MAX_LUMINETH, nextLum + g2l + 1);
            bonusLabel = ` (+${g2l + 1} Lum. dont +1 bonus)`;
          } else if (l2g > 0 && nextLum >= l2g) {
            nextLum -= l2g;
            nextGold = Math.min(MAX_GOLD, nextGold + l2g + 1);
            bonusLabel = ` (+${l2g + 1} Or dont +1 bonus)`;
          } else if (action.payload.mode === 'bonus_lum') {
            nextLum = Math.min(MAX_LUMINETH, nextLum + 1);
            bonusLabel = ' (+1 Lum. bonus)';
          } else {
            nextGold = Math.min(MAX_GOLD, nextGold + 1);
            bonusLabel = ' (+1 Or bonus)';
          }
          nextState = {
            ...nextState,
            players: {
              ...nextState.players,
              [playerId]: { ...p, gold: nextGold, lumineths: nextLum },
            },
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} utilise Registre de la Guilde (0 PA)${bonusLabel} — Or: ${nextGold}/${MAX_GOLD}, Lumineths: ${nextLum}/${MAX_LUMINETH}.`,
            ),
          };
          return nextState;
        }

        case 'garnison_d_avant_garde': {
          const { nodeId, unitType } = action.payload;
          const allowed = getVanguardDeployableNodes(state, playerId);
          if (
            !nodeId ||
            !allowed.includes(nodeId) ||
            (unitType !== 'winged' && unitType !== 'ground') ||
            player.unitReserve <= 0
          ) {
            return state;
          }
          let nextState = spendCardAndAction(state);
          // Vanguard deployment: NO mobilization! Immediately ready to move & attack this turn!
          const newUnit: Unit = {
            id: nextUid(`${playerId}_${unitType}`),
            owner: playerId,
            type: unitType,
            nodeId,
            bonusStrength: 0,
            canCrossWater: false,
            arrivedThisTurn: true,
            hasMovedThisTurn: false,
            recruitedThisTurn: false,
          };
          nextState = {
            ...nextState,
            units: [...nextState.units, newUnit],
            players: {
              ...nextState.players,
              [playerId]: {
                ...nextState.players[playerId],
                unitReserve: nextState.players[playerId].unitReserve - 1,
              },
            },
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} déploie Garnison d’Avant-Garde (${unitType === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'}) à ${NODE_BY_ID[nodeId]?.name} — immédiatement opérationnel (sans mobilisation) !`,
            ),
          };
          const hasEnemy = state.units.some((u) => u.nodeId === nodeId && u.owner !== playerId);
          if (hasEnemy) {
            nextState = resolveUnitArrival(nextState, newUnit.id, nodeId, player.startingNodeId);
          }
          return nextState;
        }

        case 'sables_mouvants': {
          const { edgeId } = action.payload;
          const edge = MAP_EDGES.find((e) => e.id === edgeId);
          if (!edge) return state;
          let nextState = spendCardAndAction(state);
          const fromName = NODE_BY_ID[edge.from]?.name ?? edge.from;
          const toName = NODE_BY_ID[edge.to]?.name ?? edge.to;
          nextState = {
            ...nextState,
            blockedEdges: {
              ...(nextState.blockedEdges ?? {}),
              [edge.id]: { caster: playerId, expiresOnPlayerTurn: playerId },
            },
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} place un Blocage (Sables Mouvants) sur la route ${fromName} ↔ ${toName} jusqu’au prochain tour (survolable par les Ailés).`,
            ),
          };
          return nextState;
        }

        case 'pretresse_d_auraclia': {
          if (prompt.step === 1 && action.payload.deck) {
            if (state.decks[action.payload.deck].length === 0) return state;
            return {
              ...state,
              pendingPrompt: {
                ...prompt,
                step: 2,
                selectedDeck: action.payload.deck,
              },
            };
          }
          if (prompt.step === 2 && prompt.selectedDeck && action.payload.topCardInstanceId) {
            const deckKey = prompt.selectedDeck;
            const deckCards = [...state.decks[deckKey]];
            const topThree = deckCards.slice(0, 3);
            const rest = deckCards.slice(3);
            const chosenIdx = topThree.findIndex(
              (c) => c.instanceId === action.payload.topCardInstanceId,
            );
            if (chosenIdx >= 0) {
              const [chosen] = topThree.splice(chosenIdx, 1);
              // Take 1 card for FREE into hand, put the remaining 2 cards on the BOTTOM of the deck
              const nextDeckCards = [...rest, ...topThree];
              const nextDecks: GameState['decks'] = {
                ...state.decks,
                [deckKey]: nextDeckCards,
              };
              const triggered = state.deckExhaustionTriggered || countEmptyDecks(nextDecks) >= 2;
              let nextState = spendCardAndAction(state);
              const p = nextState.players[playerId];
              nextState = {
                ...nextState,
                decks: nextDecks,
                deckExhaustionTriggered: triggered,
                players: {
                  ...nextState.players,
                  [playerId]: {
                    ...p,
                    hand: [...p.hand, chosen],
                  },
                },
                log: addLog(
                  nextState,
                  playerId,
                  'card',
                  `${player.name} consulte Prêtresse d’Auraclia (${DECK_META[deckKey].name}) : prend gratuitement « ${CARD_DEF_BY_ID[chosen.defId]?.name} » et replace les autres sous la pioche.`,
                ),
              };
              return nextState;
            }
          }
          return state;
        }

        case 'accord_d_arcadia': {
          const { nodeId } = action.payload;
          if (!nodeId || !NODE_BY_ID[nodeId]) return state;
          let nextState = spendCardAndAction(state);
          nextState = {
            ...nextState,
            trucedNodes: {
              ...(nextState.trucedNodes ?? {}),
              [nodeId]: { caster: playerId, expiresOnPlayerTurn: playerId },
            },
            log: addLog(
              nextState,
              playerId,
              'card',
              `${player.name} proclame l’Accord d’Arcadia sur ${NODE_BY_ID[nodeId]?.name} : aucun combat possible jusqu’à votre prochain tour.`,
            ),
          };
          return nextState;
        }

        case 'don_du_vortex': {
          if (prompt.step === 1 && action.payload.unitId) {
            const targetUnit = state.units.find(
              (u) => u.id === action.payload.unitId && u.owner === playerId,
            );
            if (!targetUnit) return state;
            // Sacrifice any 1 own unit on the map -> return to Reserve, spend card & restore 1 Action (0 PA net), then pick 2 free cards
            let nextState = removeUnitToReserve(state, targetUnit.id);
            nextState = {
              ...nextState,
              bonusActionsThisTurn: (nextState.bonusActionsThisTurn ?? 0) + 1,
              players: {
                ...nextState.players,
                [playerId]: {
                  ...nextState.players[playerId],
                  actionCubes: nextState.players[playerId].actionCubes,
                },
              },
            };
            nextState = consumeCardFromHand(nextState, playerId, prompt.cardInstanceId, false);
            nextState = applyCardBalanceShift(nextState, def, playerId);
            const anyCardsLeft = (['arcanie', 'parmiologie', 'equilibre'] as DeckType[]).some(
              (d) => nextState.decks[d].length > 0,
            );
            nextState = {
              ...nextState,
              pendingPrompt: anyCardsLeft
                ? {
                    type: 'card_choice',
                    playerId,
                    cardInstanceId: prompt.cardInstanceId,
                    defId: 'don_du_vortex',
                    step: 2,
                    remainingDraws: 2,
                  }
                : null,
              log: addLog(
                nextState,
                playerId,
                'card',
                `${player.name} sacrifie un Kra’el au Don du Vortex : 2 cartes gratuites et 1 Action redressée (0 PA net).`,
              ),
            };
            return nextState;
          }

          if (prompt.step === 2 && action.payload.deck) {
            const deckKey = action.payload.deck;
            const deckCards = state.decks[deckKey];
            if (deckCards.length === 0) return state;

            const drawn = deckCards[0];
            const nextDecks: GameState['decks'] = {
              ...state.decks,
              [deckKey]: deckCards.slice(1),
            };
            const remaining = (prompt.remainingDraws ?? 1) - 1;
            const anyCardsLeft = (['arcanie', 'parmiologie', 'equilibre'] as DeckType[]).some(
              (d) => nextDecks[d].length > 0,
            );
            const triggered = state.deckExhaustionTriggered || countEmptyDecks(nextDecks) >= 2;

            return {
              ...state,
              decks: nextDecks,
              deckExhaustionTriggered: triggered,
              players: {
                ...state.players,
                [playerId]: {
                  ...state.players[playerId],
                  hand: [...state.players[playerId].hand, drawn],
                },
              },
              pendingPrompt:
                remaining > 0 && anyCardsLeft
                  ? { ...prompt, remainingDraws: remaining }
                  : null,
              log: addLog(
                state,
                playerId,
                'card',
                `${player.name} pioche « ${CARD_DEF_BY_ID[drawn.defId]?.name} » gratuitement via Don du Vortex.`,
              ),
            };
          }
          return state;
        }
      }

      return state;
    }

    case 'RESOLVE_BREACH': {
      const prompt = state.pendingPrompt;
      if (!prompt || prompt.type !== 'breach_choice') return state;
      const playerId = prompt.playerId;

      let nextState: GameState = { ...state, pendingPrompt: null };

      if (action.unitId) {
        nextState = removeUnitToReserve(nextState, action.unitId);
      }

      const p = nextState.players[playerId];
      if (action.penalty === 'gold' && p.gold > 0) {
        nextState = {
          ...nextState,
          players: {
            ...nextState.players,
            [playerId]: { ...p, gold: p.gold - 1 },
          },
          log: addLog(nextState, playerId, 'breach', `${p.name} perd 1 Or suite à la Brèche.`),
        };
      } else if (action.penalty === 'card' && action.discardCardId) {
        const card = p.hand.find((c) => c.instanceId === action.discardCardId);
        if (card) {
          nextState = {
            ...nextState,
            players: {
              ...nextState.players,
              [playerId]: {
                ...p,
                hand: p.hand.filter((c) => c.instanceId !== card.instanceId),
              },
            },
            discardPile: [...nextState.discardPile, card],
            log: addLog(
              nextState,
              playerId,
              'breach',
              `${p.name} défausse « ${CARD_DEF_BY_ID[card.defId]?.name} » suite à la Brèche.`,
            ),
          };
        }
      }

      return nextState;
    }

    case 'END_TURN': {
      if (state.phase !== 'actions' || state.pendingPrompt) return state;

      const endingPlayerId = state.activePlayer;
      const endingPlayer = state.players[endingPlayerId];

      // Phase 3: Enforce caps, reset per-turn buffs (including Arsenal de Valdris & Trêve Fragile & Monolith flat-move), refresh 3 Action cubes
      let nextState: GameState = {
        ...state,
        selectedUnitId: null,
        selectedUnitIds: [],
        activeTool: 'select',
        fragileTruceThisTurn: false,
        bonusActionsThisTurn: 0,
        units: state.units.map((u) =>
          u.owner === endingPlayerId && u.monolithFlatMoveThisTurn
            ? { ...u, monolithFlatMoveThisTurn: false }
            : u,
        ),
        players: {
          ...state.players,
          [endingPlayerId]: {
            ...endingPlayer,
            gold: Math.min(MAX_GOLD, endingPlayer.gold),
            lumineths: Math.min(MAX_LUMINETH, endingPlayer.lumineths),
            actionCubes: 3,
            hasArmoredConvoyThisTurn: false,
            hasMonolithTurbulenceImmunityThisTurn: false,
            activeEffects: endingPlayer.activeEffects.filter(
              (e) => e.defId !== 'arsenal_de_valdris' && e.defId !== 'treve_fragile',
            ),
          },
        },
      };

      // Check End Condition 3: Deck Exhaustion (2 of 3 decks empty -> end after current turn)
      if (nextState.deckExhaustionTriggered || countEmptyDecks(nextState.decks) >= 2) {
        const victory = buildVictoryInfo(nextState, 'deck_exhaustion');
        return {
          ...nextState,
          phase: 'game_over',
          victory,
          log: addLog(
            nextState,
            'system',
            'system',
            `Fin de partie par épuisement de 2 pioches ! ${victory.winner === 'draw' ? 'Égalité parfaite' : `${nextState.players[victory.winner].name} l’emporte`}.`,
          ),
        };
      }

      const order = nextState.playerOrder;
      const currentIdx = order.indexOf(endingPlayerId);
      const isLastPlayerInRound = currentIdx === order.length - 1;

      // Check End Condition 2: End of 20th complete turn (after last player finishes turn 20)
      if (isLastPlayerInRound && nextState.turn >= MAX_TURNS) {
        const victory = buildVictoryInfo(nextState, 'turn_limit');
        return {
          ...nextState,
          phase: 'game_over',
          victory,
          log: addLog(
            nextState,
            'system',
            'system',
            `Fin du ${MAX_TURNS}e tour complet ! ${victory.winner === 'draw' ? 'Égalité parfaite' : `${nextState.players[victory.winner].name} remporte la partie`}.`,
          ),
        };
      }

      // Advance to next player (& increment turn when wrapping back to first player)
      const nextPlayerId: PlayerId = order[(currentIdx + 1) % order.length];
      const nextTurn = isLastPlayerInRound ? nextState.turn + 1 : nextState.turn;

      // Clear temporary shields/hazards that expire at the start of nextPlayerId's turn
      const nextShrouded = Object.fromEntries(
        Object.entries(nextState.shroudedNodes).filter(
          ([, v]) => v.expiresOnPlayerTurn !== nextPlayerId,
        ),
      );
      const nextQuicksand = Object.fromEntries(
        Object.entries(nextState.quicksandNodes).filter(
          ([, v]) => v.expiresOnPlayerTurn !== nextPlayerId,
        ),
      );
      const nextBlockedEdges = Object.fromEntries(
        Object.entries(nextState.blockedEdges ?? {}).filter(
          ([, v]) => v.expiresOnPlayerTurn !== nextPlayerId,
        ),
      );
      const nextTrucedNodes = Object.fromEntries(
        Object.entries(nextState.trucedNodes ?? {}).filter(
          ([, v]) => v.expiresOnPlayerTurn !== nextPlayerId,
        ),
      );
      const nextForgeronShields = Object.fromEntries(
        Object.entries(nextState.forgeronShieldByPlayer ?? {}).filter(
          ([, v]) => v.expiresOnPlayerTurn !== nextPlayerId,
        ),
      );
      const nextMonolith = Object.fromEntries(
        Object.entries(nextState.monolithEmpoweredNodes).filter(
          ([, v]) => v.expiresOnPlayerTurn !== nextPlayerId,
        ),
      );
      const nextArcadiaTruce =
        nextState.arcadiaTruce?.expiresOnPlayerTurn === nextPlayerId
          ? null
          : nextState.arcadiaTruce;

      // Refresh Market offer for the new turn: rotate unbought cards to the bottom of each unlocked deck
      const locked = nextState.scryLockedDecks ?? {};
      const refreshedDecks: GameState['decks'] = {
        arcanie: locked.arcanie
          ? nextState.decks.arcanie
          : rotateDeckToFreshCard(nextState.decks.arcanie),
        parmiologie: locked.parmiologie
          ? nextState.decks.parmiologie
          : rotateDeckToFreshCard(nextState.decks.parmiologie),
        equilibre: locked.equilibre
          ? nextState.decks.equilibre
          : rotateDeckToFreshCard(nextState.decks.equilibre),
      };

      // Phase 1 Reset: incoming player's units are anchored, refreshed for movement (1 move/turn), and done mobilizing
      const anchoredUnits = nextState.units.map((u) =>
        u.owner === nextPlayerId
          ? {
              ...u,
              arrivedThisTurn: false,
              hasMovedThisTurn: false,
              recruitedThisTurn: false,
              monolithFlatMoveThisTurn: false,
            }
          : u,
      );

      nextState = {
        ...nextState,
        turn: nextTurn,
        actionsTakenThisTurn: 0,
        bonusActionsThisTurn: 0,
        activePlayer: nextPlayerId,
        units: anchoredUnits,
        capturedThisTurnNodeIds: [],
        placedInfluenceThisTurn: false,
        decks: refreshedDecks,
        scryLockedDecks: {},
        shroudedNodes: nextShrouded,
        quicksandNodes: nextQuicksand,
        blockedEdges: nextBlockedEdges,
        trucedNodes: nextTrucedNodes,
        forgeronShieldByPlayer: nextForgeronShields,
        monolithEmpoweredNodes: nextMonolith,
        arcadiaTruce: nextArcadiaTruce,
      };

      // Global Random Event trigger every 4 turns (Tours 4, 8, 12, 16, 20 — up to 5 per game)
      if (isLastPlayerInRound && nextTurn % EVENT_INTERVAL_TURNS === 0 && nextTurn <= MAX_TURNS) {
        const pool =
          nextState.eventDeck && nextState.eventDeck.length > 0
            ? [...nextState.eventDeck]
            : buildShuffledEventDeck();
        const eventId = pool.shift()!;
        const evDef = WORLD_EVENT_BY_ID[eventId];
        if (evDef) {
          let evBalance = nextState.balance;
          const evPlayers: Record<string, PlayerState> = { ...nextState.players };

          if (eventId === 'tempete_d_ether') {
            for (const pid of nextState.playerOrder) {
              evPlayers[pid] = addResources(evPlayers[pid], 0, 1).player;
            }
          } else if (eventId === 'treve_des_sanctuaires') {
            for (const pid of nextState.playerOrder) {
              evPlayers[pid] = {
                ...evPlayers[pid],
                wounds: Math.max(0, evPlayers[pid].wounds - 1),
              };
            }
          } else if (eventId === 'maree_arcanique') {
            evBalance = clampBalance(evBalance - 2);
          } else if (eventId === 'age_des_engrenages') {
            evBalance = clampBalance(evBalance + 2);
          } else if (eventId === 'convergence_astrale') {
            evBalance = 0;
          } else if (eventId === 'pluie_de_lumineths') {
            for (const pid of nextState.playerOrder) {
              evPlayers[pid] = addResources(evPlayers[pid], 0, 2).player;
            }
          } else if (eventId === 'famine_de_l_ocean_sombre') {
            for (const pid of nextState.playerOrder) {
              evPlayers[pid] = addResources(evPlayers[pid], 2, 0).player;
            }
          }

          const newActiveEvent = { id: eventId, triggeredTurn: nextTurn };
          nextState = {
            ...nextState,
            balance: evBalance,
            players: evPlayers,
            eventDeck: pool,
            activeEvent: newActiveEvent,
            eventHistory: [...(nextState.eventHistory ?? []), newActiveEvent],
            log: addLog(
              nextState,
              'system',
              'system',
              `ÉVÈNEMENT MONDIAL (Tour ${nextTurn}) — « ${evDef.name} » : ${evDef.immediateEffect ? `${evDef.immediateEffect} ` : ''}${evDef.ongoingEffect}`,
            ),
          };
        }
      }

      // Phase 1 (Automatic Income, Maintenance & Sanctuary Anti-Death-Spiral) for the incoming player:
      const incomingRaw = nextState.players[nextPlayerId];
      // Expire incoming player's Technologie de Forgeron badge if their shield expired at turn start
      const incoming = !nextForgeronShields[nextPlayerId]
        ? {
            ...incomingRaw,
            activeEffects: incomingRaw.activeEffects.filter(
              (e) => e.defId !== 'technologie_de_forgeron',
            ),
          }
        : incomingRaw;

      const influenceIncome = countInfluenceOnMap(nextState, nextPlayerId);
      const baseGoldIncome = Math.max(MIN_TURN_GOLD_INCOME, influenceIncome);
      const balanceGoldBonus = nextState.balance === 1 ? 1 : 0;
      const eventGoldBonus = nextState.activeEvent?.id === 'age_d_or_marchand' ? 1 : 0;
      const totalGoldGain = baseGoldIncome + balanceGoldBonus + eventGoldBonus;

      const res = addResources(incoming, totalGoldGain, 0);
      const updatedIncoming: PlayerState = {
        ...res.player,
        actionCubes: 3,
        usedSurchargeThisTurn: false,
      };

      const incomeParts: string[] = [];
      if (totalGoldGain > 0) {
        const minTag = influenceIncome < MIN_TURN_GOLD_INCOME ? ' (min. garanti)' : '';
        const balTag = balanceGoldBonus > 0 ? ' (+1 Balance)' : '';
        const evTag = eventGoldBonus > 0 ? ' (+1 Évènement)' : '';
        incomeParts.push(`+${res.goldAdded} Or${minTag}${balTag}${evTag}`);
      }

      nextState = {
        ...nextState,
        selectedUnitId: null,
        selectedUnitIds: [],
        players: {
          ...nextState.players,
          [nextPlayerId]: updatedIncoming,
        },
        log: addLog(
          nextState,
          nextPlayerId,
          'economy',
          `Tour ${nextTurn} — ${incoming.name} commence sa phase d’Actions${incomeParts.length > 0 ? ` (${incomeParts.join(', ')})` : ''}${res.surplusLost ? ' · surplus plafonné' : ''}.`,
        ),
      };

      // Sanctuary Rule: if incoming player has 0 units on the map at turn start, freely redeploy 1 unit onto starting citadel
      const incomingUnitsOnMap = nextState.units.filter((u) => u.owner === nextPlayerId);
      if (incomingUnitsOnMap.length === 0 && nextState.players[nextPlayerId].unitReserve > 0) {
        const sanctNodeId = nextState.players[nextPlayerId].startingNodeId;
        const sanctuaryUnit: Unit = {
          id: nextUid(`${nextPlayerId}_sanctuary`),
          owner: nextPlayerId,
          type: 'ground',
          nodeId: sanctNodeId,
          bonusStrength: 0,
          canCrossWater: false,
          arrivedThisTurn: true,
          hasMovedThisTurn: false,
          recruitedThisTurn: false,
        };
        const hasEnemyAtSanctuary = nextState.units.some(
          (u) => u.nodeId === sanctNodeId && u.owner !== nextPlayerId,
        );
        nextState = {
          ...nextState,
          units: [...nextState.units, sanctuaryUnit],
          players: {
            ...nextState.players,
            [nextPlayerId]: {
              ...nextState.players[nextPlayerId],
              unitReserve: nextState.players[nextPlayerId].unitReserve - 1,
            },
          },
          log: addLog(
            nextState,
            nextPlayerId,
            'economy',
            `Sanctuaire : ${nextState.players[nextPlayerId].name} redéploie gratuitement 1 Kra’el non ailé sur sa cité de départ (${NODE_BY_ID[sanctNodeId]?.name}).`,
          ),
        };
        if (hasEnemyAtSanctuary) {
          nextState = resolveUnitArrival(nextState, [sanctuaryUnit.id], sanctNodeId, sanctNodeId);
        }
      }

      return nextState;
    }

    default:
      return state;
  }
}

/**
 * Public reducer wrapper:
 * - Strictly enforces the 3-action-per-turn cap (`actionsTakenThisTurn <= 3` and `actionCubes === 3 - actionsTakenThisTurn` for standard actions)
 * - Appends exact post-action telemetry to the Game Log after every AI action
 */
export function gameReducer(state: GameState, action: GameAction): GameState {
  const actorId = state.activePlayer;
  const prevActor = state.players[actorId];
  const prevLogTopId = state.log[0]?.id ?? '';

  const nextState = gameReducerCore(state, action);
  if (nextState === state) return state;

  // Turn transitions & setup resets already set actionsTakenThisTurn = 0
  if (
    action.type === 'START_GAME' ||
    action.type === 'NEW_GAME_SETUP' ||
    action.type === 'LOAD_SAVED_STATE' ||
    action.type === 'END_TURN' ||
    action.type === 'SELECT_UNIT' ||
    action.type === 'SELECT_NODE_GROUP' ||
    action.type === 'SET_TOOL' ||
    action.type === 'OPEN_DEPLOY_PROMPT' ||
    action.type === 'CANCEL_PROMPT' ||
    action.type === 'RESOLVE_BREACH'
  ) {
    return nextState;
  }

  // Detect whether a major action actually executed (opening an interactive card prompt does NOT spend an action yet)
  const openedInteractivePrompt =
    action.type === 'PLAY_CARD' && nextState.pendingPrompt?.type === 'card_choice';
  const wasNonConsumingCardStep =
    action.type === 'RESOLVE_CARD_CHOICE' &&
    state.pendingPrompt?.type === 'card_choice' &&
    ((state.pendingPrompt.defId === 'pretresse_d_auraclia' && state.pendingPrompt.step === 1) ||
      (state.pendingPrompt.defId === 'don_du_vortex' && state.pendingPrompt.step === 2) ||
      isFreeActionCard(state.pendingPrompt.defId));

  if (openedInteractivePrompt || wasNonConsumingCardStep) {
    return nextState;
  }

  // Surcharge does NOT consume a PA (0 PA spent -> +1 bonus PA, max 1/turn), but still logs AI telemetry
  if (action.type === 'USE_SURCHARGE') {
    const nextActor = nextState.players[actorId];
    if (prevActor?.isAI && nextActor && nextState.log.length > 0 && nextState.log[0].id !== prevLogTopId) {
      const infOnMap = countInfluenceOnMap(nextState, actorId);
      const maxInf = getMaxInfluence(nextState);
      const statusTag = ` [Tour ${nextState.turn} | Actions restantes: ${nextActor.actionCubes} | Or: ${nextActor.gold} | Influence posée: ${infOnMap}/${maxInf}]`;
      const updatedLog = [...nextState.log];
      updatedLog[0] = {
        ...updatedLog[0],
        message: `${updatedLog[0].message}${statusTag}`,
      };
      return {
        ...nextState,
        log: updatedLog,
      };
    }
    return nextState;
  }

  const maxActions = getMaxActionsThisTurn(nextState);
  const nextActionsTaken = Math.min(maxActions, (state.actionsTakenThisTurn ?? 0) + 1);
  const nextActor = nextState.players[actorId];
  if (!nextActor) return nextState;

  // Hard anti-cheat clamp: remaining action cubes can NEVER exceed (maxActions - actionsTakenThisTurn)
  const clampedCubes = Math.max(
    0,
    Math.min(maxActions, nextActor.actionCubes, maxActions - nextActionsTaken),
  );

  let finalized: GameState = {
    ...nextState,
    actionsTakenThisTurn: nextActionsTaken,
    players: {
      ...nextState.players,
      [actorId]: {
        ...nextActor,
        actionCubes: clampedCubes,
      },
    },
  };

  // Append exact AI state snapshot to the game log after every completed AI action
  if (prevActor?.isAI && finalized.log.length > 0 && finalized.log[0].id !== prevLogTopId) {
    const infOnMap = countInfluenceOnMap(finalized, actorId);
    const maxInf = getMaxInfluence(finalized);
    const statusTag = ` [Tour ${finalized.turn} | Actions restantes: ${clampedCubes} | Or: ${nextActor.gold} | Influence posée: ${infOnMap}/${maxInf}]`;
    const updatedLog = [...finalized.log];
    updatedLog[0] = {
      ...updatedLog[0],
      message: `${updatedLog[0].message}${statusTag}`,
    };
    finalized = {
      ...finalized,
      log: updatedLog,
    };
  }

  return finalized;
}

export function saveGameToStorage(state: GameState): void {
  try {
    if (state.phase === 'setup') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function normalizeGameState(raw: GameState | null | undefined): GameState | null {
  if (!raw || !raw.players?.p1 || !raw.players?.p2 || !raw.decks) {
    return null;
  }
  const playerOrder =
    Array.isArray(raw.playerOrder) && raw.playerOrder.length >= 2
      ? raw.playerOrder
      : (['p1', 'p2'] as PlayerId[]);
  const maxInf = getMaxInfluenceForPlayerCount(playerOrder.length);
  const parsed: GameState = {
    ...raw,
    playerOrder,
    aiDifficulty: raw.aiDifficulty ?? 'normal',
    actionsTakenThisTurn: typeof raw.actionsTakenThisTurn === 'number' ? raw.actionsTakenThisTurn : 0,
    bonusActionsThisTurn: typeof raw.bonusActionsThisTurn === 'number' ? raw.bonusActionsThisTurn : 0,
    capturedThisTurnNodeIds: Array.isArray(raw.capturedThisTurnNodeIds)
      ? raw.capturedThisTurnNodeIds
      : [],
    placedInfluenceThisTurn: Boolean(raw.placedInfluenceThisTurn),
    blockedEdges: raw.blockedEdges ?? {},
    trucedNodes: raw.trucedNodes ?? {},
    forgeronShieldByPlayer: raw.forgeronShieldByPlayer ?? {},
    shroudedNodes: raw.shroudedNodes ?? {},
    quicksandNodes: raw.quicksandNodes ?? {},
    monolithEmpoweredNodes: raw.monolithEmpoweredNodes ?? {},
    scryLockedDecks: raw.scryLockedDecks ?? {},
    influenceByNode: raw.influenceByNode ?? {},
    watchtowersByNode: raw.watchtowersByNode ?? {},
    fragileTruceThisTurn: Boolean(raw.fragileTruceThisTurn),
    eventDeck: Array.isArray(raw.eventDeck) ? raw.eventDeck : buildShuffledEventDeck(),
    activeEvent: raw.activeEvent ?? null,
    eventHistory: Array.isArray(raw.eventHistory) ? raw.eventHistory : [],
    selectedUnitId: raw.selectedUnitId ?? null,
    selectedUnitIds: Array.isArray(raw.selectedUnitIds)
      ? raw.selectedUnitIds
      : raw.selectedUnitId
        ? [raw.selectedUnitId]
        : [],
    pendingPrompt: raw.pendingPrompt ?? null,
    victory: raw.victory ?? null,
    arcadiaTruce: raw.arcadiaTruce ?? null,
    discardPile: Array.isArray(raw.discardPile) ? raw.discardPile : [],
    log: Array.isArray(raw.log) ? raw.log : [],
    units: Array.isArray(raw.units)
      ? raw.units.map((u) => ({
          ...u,
          arrivedThisTurn: Boolean(u.arrivedThisTurn),
          hasMovedThisTurn: Boolean(u.hasMovedThisTurn),
          recruitedThisTurn: Boolean(u.recruitedThisTurn),
        }))
      : [],
    players: { ...raw.players },
  };

  for (const pid of parsed.playerOrder) {
    const p = parsed.players[pid];
    if (!p) continue;
    const onMap = countInfluenceOnMap(parsed, pid);
    parsed.players[pid] = {
      ...p,
      aiPersonality:
        p.isAI && !p.aiPersonality ? pickRandomAIPersonalities(1)[0] : p.aiPersonality,
      hand: Array.isArray(p.hand) ? p.hand : [],
      activeEffects: Array.isArray(p.activeEffects) ? p.activeEffects : [],
      influenceReserve: Math.max(0, maxInf - onMap),
      usedSurchargeThisTurn: Boolean(p.usedSurchargeThisTurn),
    };
  }
  return parsed;
}

export function loadGameFromStorage(): GameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (parsed?.mode === 'online_2p') return null;
    return normalizeGameState(parsed);
  } catch {
    return null;
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
