export type PlayerId = 'p1' | 'p2' | 'p3' | 'p4';

export type DeckType = 'arcanie' | 'parmiologie' | 'equilibre';

export type CardRarity = 'commune' | 'peu_commune' | 'rare';

export type TerrainType = 'plain' | 'forest' | 'mountain' | 'sea' | 'air';

export type UnitType = 'winged' | 'ground';

export type GamePhase = 'setup' | 'actions' | 'game_over';

export type GameMode = 'local_2p' | 'vs_ai' | 'online_2p';

export type OnlineRoomStatus = 'waiting' | 'playing' | 'finished';

export interface OnlineSessionInfo {
  roomCode: string;
  role: 'p1' | 'p2';
  status: OnlineRoomStatus;
  version: number;
  hostId: string;
  guestId: string | null;
  hostName: string;
  guestName: string | null;
}

export type AIDifficulty = 'easy' | 'normal' | 'hard';

export type AIPersonality = 'batisseur' | 'arcaniste' | 'opportuniste';

export type BalanceValue = -3 | -2 | -1 | 0 | 1 | 2 | 3;

export interface MapNode {
  id: string;
  name: string;
  x: number;
  y: number;
  region: string;
  isDarkOceanBorder: boolean;
  isRiverBorder: boolean;
  isAskurianSeaBorder: boolean;
  isWavelianSeaBorder: boolean;
  isTimeCorridor: boolean;
  isDesertZone: boolean;
  isArcadiaRegion: boolean;
  isStartingCity?: PlayerId;
}

export interface MapEdge {
  id: string;
  from: string;
  to: string;
  terrain: TerrainType;
  /** Optional quadratic bezier control point to follow illustrated road curves */
  curveOffset?: { dx: number; dy: number };
}

export interface Unit {
  id: string;
  owner: PlayerId;
  type: UnitType;
  nodeId: string;
  bonusStrength: number; // From Mutation Kra'el (+1 on winged Kra'el)
  canCrossWater: boolean; // Legacy compatibility flag
  /** V3 Mutation Kra'el on ground Kra'el: -1 PM on forest/mountain (min 1) & can use aerial route */
  canUseAirAndTerrain?: boolean;
  /** V3 Éveil des Monolithes: next movement this turn costs 1 PM per segment (ignores terrain) */
  monolithFlatMoveThisTurn?: boolean;
  /** Permanent strength lost in attrition combat while on the map (cleared on return to Reserve) */
  attritionLoss?: number;
  /** True if the unit arrived, deployed, or relocated onto its current site during the current turn (blocks same-turn Influence placement) */
  arrivedThisTurn?: boolean;
  /** True if the unit has already performed a Move action this turn (or is mobilizing after recruitment) — max 1 move/unit/turn */
  hasMovedThisTurn?: boolean;
  /** True if the unit was recruited/deployed this turn (mobilization: cannot move or attack this turn, can still defend) */
  recruitedThisTurn?: boolean;
}

export interface CardDef {
  defId: string;
  name: string;
  deck: DeckType;
  rarity: CardRarity;
  copies: number;
  costGold: number;
  costLumineth: number;
  /** Numeric balance shift (-2, -1, 0, +1, +2) or special mode */
  balanceShift: number | 'zero' | 'invert' | 'toward_zero';
  shortEffect: string;
  fullText: string;
  isPersistent?: boolean;
  artImage?: string;
}

export interface CardInstance {
  instanceId: string;
  defId: string;
}

export interface ActiveCardEffect {
  id: string;
  defId: string;
  name: string;
  deck: DeckType;
  description: string;
  charges?: number;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  isAI: boolean;
  aiPersonality?: AIPersonality;
  color: string;
  accentBg: string;
  startingNodeId: string;
  gold: number; // 0..6
  lumineths: number; // 0..7
  actionCubes: number; // 0..3
  influenceReserve: number; // 0..7 (7 - placed on map)
  wounds: number; // 0..3 (3 triggers immediate Breach)
  unitReserve: number; // 0..5 (5 - deployed units)
  hand: CardInstance[];
  activeEffects: ActiveCardEffect[];
  hasArmoredConvoyThisTurn: boolean;
  hasMonolithTurbulenceImmunityThisTurn: boolean;
  /** True if the player already used Surcharge (+1 PA for 3 Gold + 1 Lumineth) this turn (max 1/turn) */
  usedSurchargeThisTurn?: boolean;
}

export interface LastMoveRecord {
  playerId: PlayerId;
  unitId: string;
  fromNodeId: string;
  toNodeId: string;
  turn: number;
}

export interface LogEntry {
  id: string;
  turn: number;
  playerId: PlayerId | 'system';
  category: 'move' | 'combat' | 'card' | 'economy' | 'balance' | 'system' | 'breach';
  message: string;
}

export type PendingPrompt =
  | {
      type: 'breach_choice';
      playerId: PlayerId;
      mustPickUnit: boolean;
      mustPickPenalty: boolean;
      selectedUnitId?: string;
    }
  | {
      type: 'deploy_unit';
      playerId: PlayerId;
      allowedNodeIds: string[];
      freeCost: boolean;
      sourceCardId?: string;
      title: string;
    }
  | {
      type: 'card_choice';
      playerId: PlayerId;
      cardInstanceId: string;
      defId: string;
      step: number;
      selectedUnitId?: string;
      selectedNodeId?: string;
      selectedDeck?: DeckType;
      remainingDraws?: number;
    };

export interface VictoryInfo {
  winner: PlayerId | 'draw';
  reason: 'hegemony' | 'turn_limit' | 'deck_exhaustion';
  reasonLabel: string;
  scores: Record<
    string,
    {
      influenceOnMap: number;
      lumineths: number;
      gold: number;
      watchtowers: number;
    }
  >;
}

export interface GameState {
  phase: GamePhase;
  mode: GameMode;
  aiDifficulty: AIDifficulty;
  turn: number; // 1..20
  actionsTakenThisTurn: number; // Strict 0..(3 + bonusActionsThisTurn) cap per turn
  /** Extra actions granted this turn by V3 cards (Distorsion Temporelle / Grand Dispensaire) */
  bonusActionsThisTurn?: number;
  playerOrder: PlayerId[];
  activePlayer: PlayerId;
  balance: BalanceValue; // -3..+3
  players: Record<string, PlayerState>;
  units: Unit[];
  /** Map from nodeId -> owner PlayerId */
  influenceByNode: Record<string, PlayerId>;
  /** Map from nodeId -> owner PlayerId (max 1 per node, 6 total) */
  watchtowersByNode: Record<string, PlayerId>;
  watchtowerPool: number; // 0..6
  /** Nodes conquered or stripped of enemy presence during the current turn (cannot receive Influence until next turn) */
  capturedThisTurnNodeIds?: string[];
  /** Strict limit: at most 1 Influence cube may be placed per player turn */
  placedInfluenceThisTurn?: boolean;
  /** Decks: index 0 is the top visible/buyable card (rotates each turn unless scry-locked) */
  decks: Record<DeckType, CardInstance[]>;
  scryLockedDecks?: Partial<Record<DeckType, boolean>>;
  discardPile: CardInstance[];
  deckExhaustionTriggered: boolean;
  /** Temporary site & road protections / hazards */
  shroudedNodes: Record<string, { owner: PlayerId; expiresOnPlayerTurn: PlayerId }>;
  quicksandNodes: Record<string, { caster: PlayerId; expiresOnPlayerTurn: PlayerId }>;
  /** V3 Sables Mouvants: road segments (edgeId) blocked until caster's next turn */
  blockedEdges?: Record<string, { caster: PlayerId; expiresOnPlayerTurn: PlayerId }>;
  /** V3 Accord d'Arcadia: sites (nodeId) where no combat can be initiated until caster's next turn */
  trucedNodes?: Record<string, { caster: PlayerId; expiresOnPlayerTurn: PlayerId }>;
  /** V3 Trêve Fragile: next combat initiated this turn inflicts 0 Wounds to both sides */
  fragileTruceThisTurn?: boolean;
  /** V3 Technologie de Forgeron: negates next combat defeat or tie wound until player's next turn */
  forgeronShieldByPlayer?: Record<string, { expiresOnPlayerTurn: PlayerId }>;
  monolithEmpoweredNodes: Record<string, { owner: PlayerId; expiresOnPlayerTurn: PlayerId }>;
  arcadiaTruce: { caster: PlayerId; expiresOnPlayerTurn: PlayerId } | null;
  lastMoveByPlayer: Record<string, LastMoveRecord | null>;
  /** Global Random Events (20-card pool, 1 triggered every 4 turns starting at Turn 2: Tours 2, 6, 10, 14, 18) */
  eventDeck?: string[];
  activeEvent?: { id: string; triggeredTurn: number } | null;
  eventHistory?: { id: string; triggeredTurn: number }[];
  /** UI / interaction state stored cleanly for deterministic resolution */
  selectedUnitId: string | null;
  selectedUnitIds?: string[];
  activeTool: 'select' | 'move' | 'influence' | 'deploy';
  pendingPrompt: PendingPrompt | null;
  victory: VictoryInfo | null;
  log: LogEntry[];
}

export interface DijkstraNodeResult {
  nodeId: string;
  cost: number;
  path: string[];
  triggersCombat: boolean;
  blockedReason?: string;
}

export interface CombatPreview {
  attackerId: PlayerId;
  defenderId: PlayerId;
  nodeId: string;
  attackerUnit: Unit;
  attackerUnits: Unit[];
  supportingNodeIds: string[];
  defenderUnit: Unit;
  attackerStrength: number; // Strictly capped at 3
  defenderStrength: number; // Strictly capped at 3
  attackerRemaining: number; // Surviving force after attrition (0 if eliminated)
  defenderRemaining: number; // Surviving force after attrition (0 if eliminated)
  attackerBreakdown: string[];
  defenderBreakdown: string[];
  watchtowerActive: boolean;
  watchtowerNeutralized: boolean;
  /** Non-null when a lone defending Winged Kra'el escapes in flight via Esquive aérienne instead of returning to Reserve */
  defenderAirRetreatNodeId?: string | null;
  outcome: 'attacker_wins' | 'tie' | 'defender_wins';
  outcomeSummary: string;
}
