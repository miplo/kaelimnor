import { BalanceValue, MapEdge, MapNode, TerrainType } from '../types/game';

export const MAP_WIDTH = 1400;
export const MAP_HEIGHT = 1008;

const ASSET_BASE =
  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
    ? import.meta.env.BASE_URL
    : '/';

export const OFFICIAL_ASSETS = {
  mapImage: `${ASSET_BASE}assets/web/map-kaelimnor.webp`,
  balanceTrack: `${ASSET_BASE}assets/web/balance-track.webp`,
  balanceAxisHud: `${ASSET_BASE}assets/web/balance-axis-hud.webp`,
  commandBoard: `${ASSET_BASE}assets/web/command-board.webp`,
  commandBoardHud: `${ASSET_BASE}assets/web/command-board-hud.webp`,
  deckArcanie: `${ASSET_BASE}assets/web/deck-arcanie.webp`,
  deckParmiologie: `${ASSET_BASE}assets/web/deck-parmiologie.webp`,
  deckEquilibre: `${ASSET_BASE}assets/web/deck-equilibre.webp`,
  cardDonDuVortex: `${ASSET_BASE}assets/web/card-don-du-vortex.webp`,
  aidBalance: `${ASSET_BASE}assets/web/aid-balance.webp`,
  aidMovement: `${ASSET_BASE}assets/web/aid-movement.webp`,
  aidPlayer: `${ASSET_BASE}assets/web/aid-player.webp`,
  actionPoserInfluence: `${ASSET_BASE}assets/web/action-poser-influence.webp`,
  actionRecruterKrael: `${ASSET_BASE}assets/web/action-recruter-krael.webp`,
  actionRecolterOr: `${ASSET_BASE}assets/web/action-recolter-or.webp`,
  actionRecolterLumineth: `${ASSET_BASE}assets/web/action-recolter-lumineth.webp`,
} as const;

export const TERRAIN_META: Record<
  TerrainType,
  {
    label: string;
    baseCost: number;
    wingedCost: number;
    color: string;
    dashArray?: string;
    description: string;
  }
> = {
  plain: {
    label: 'Plaine / Route',
    baseCost: 1,
    wingedCost: 1,
    color: '#d4a359',
    description: '1 PM (Ailé : 1 PM)',
  },
  forest: {
    label: 'Forêt',
    baseCost: 2,
    wingedCost: 1,
    color: '#5a9a5e',
    description: '2 PM (Ailé : 1 PM)',
  },
  mountain: {
    label: 'Montagne / Désert',
    baseCost: 3,
    wingedCost: 2,
    color: '#c9643b',
    description: '3 PM (Ailé : 2 PM)',
  },
  sea: {
    label: 'Voie maritime',
    baseCost: 4,
    wingedCost: 2,
    color: '#3b82f6',
    dashArray: '10 6',
    description: '4 PM (Ailé : 2 PM)',
  },
  air: {
    label: 'Voie aérienne',
    baseCost: 99,
    wingedCost: 2,
    color: '#38bdf8',
    dashArray: '4 6',
    description: 'Réservée aux Kra’els ailés (2 PM · Océan Sombre & Îles)',
  },
};

export interface BalanceEffectInfo {
  value: BalanceValue;
  title: string;
  faction: 'arcanie' | 'equilibre' | 'parmiologie';
  shortSummary: string;
  effects: string[];
}

export const BALANCE_EFFECTS: Record<BalanceValue, BalanceEffectInfo> = {
  [-3]: {
    value: -3,
    title: 'Arcanie extrême',
    faction: 'arcanie',
    shortSummary: 'Ailés +1 PM · Arcanie -1 Lumineth · Tours neutralisées',
    effects: [
      'Kra’els ailés : +1 PM supplémentaire (4 PM de base)',
      'Cartes Arcanie : -1 Lumineth à l’achat (min. 0)',
      'Tours de guet neutralisées : +0 en défense au lieu de +1',
    ],
  },
  [-2]: {
    value: -2,
    title: 'Arcanie forte',
    faction: 'arcanie',
    shortSummary: 'Cartes Arcanie -1 Or à l’achat',
    effects: ['Cartes Arcanie : -1 Or à l’achat (min. 0)'],
  },
  [-1]: {
    value: -1,
    title: 'Arcanie légère',
    faction: 'arcanie',
    shortSummary: '+1 PM sur tous les déplacements',
    effects: ['+1 PM sur les déplacements de toutes les unités (Non ailé 3 PM · Ailé 4 PM)'],
  },
  [0]: {
    value: 0,
    title: 'Équilibre',
    faction: 'equilibre',
    shortSummary: 'Aucun modificateur · Active bonus Équilibre',
    effects: [
      'Aucun modificateur global sur la partie',
      'Active les bonus conditionnels des cartes Équilibre & Stratégie',
    ],
  },
  [1]: {
    value: 1,
    title: 'Parmiologie légère',
    faction: 'parmiologie',
    shortSummary: '+1 Or en Phase 1 (Revenus)',
    effects: ['+1 Or lors de la Phase 1 (Revenus) pour chaque joueur'],
  },
  [2]: {
    value: 2,
    title: 'Parmiologie forte',
    faction: 'parmiologie',
    shortSummary: 'Cartes Parmiologie -1 Or à l’achat',
    effects: ['Cartes Parmiologie : -1 Or à l’achat (min. 0)'],
  },
  [3]: {
    value: 3,
    title: 'Parmiologie extrême',
    faction: 'parmiologie',
    shortSummary: 'Défense +1 · Recrutement 0 Or · Arcanie +1 Or',
    effects: [
      'Toutes les unités en défense gagnent +1 en combat (cumulable)',
      'Recrutement d’une unité : Gratuit (0 Or)',
      'Cartes Arcanie : +1 Or à l’achat',
    ],
  },
};

export const MAP_NODES: MapNode[] = [
  {
    id: 'givregarde',
    name: 'Givregarde',
    x: 264,
    y: 158,
    region: 'Marches Boréales',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
    isStartingCity: 'p1',
  },
  {
    id: 'garelie',
    name: 'Garélie',
    x: 678,
    y: 122,
    region: 'Garélie',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'auraclia',
    name: 'Auraclia',
    x: 878,
    y: 124,
    region: 'Auraclia',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: true,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'saden',
    name: 'Saden',
    x: 722,
    y: 254,
    region: 'Saden',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'gardelys',
    name: 'Gardélys',
    x: 666,
    y: 356,
    region: 'Gardélys',
    isDarkOceanBorder: true,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'askuyria',
    name: 'Askuyria',
    x: 992,
    y: 266,
    region: 'Askuyria',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: true,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'meswen',
    name: 'Meswen',
    x: 1094,
    y: 312,
    region: 'Askuyria',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: true,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'couloirs_du_temps',
    name: 'Les Couloirs du Temps',
    x: 1272,
    y: 416,
    region: 'Couloirs du Temps',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: true,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'peninsule_des_interdits',
    name: 'Péninsule des Interdits',
    x: 1142,
    y: 468,
    region: 'Péninsule des Interdits',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'arcadia',
    name: 'Arcadia',
    x: 964,
    y: 558,
    region: 'Arcadia',
    isDarkOceanBorder: true,
    isRiverBorder: true,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: true,
  },
  {
    id: 'wavelyne',
    name: 'Wavelyne',
    x: 1054,
    y: 744,
    region: 'Wavelyne',
    isDarkOceanBorder: false,
    isRiverBorder: true,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: true,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'heliora',
    name: 'Heliora',
    x: 1226,
    y: 838,
    region: 'Heliora',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: true,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
    isStartingCity: 'p2',
  },
  {
    id: 'uskech',
    name: 'Uskech',
    x: 786,
    y: 902,
    region: 'Uskech',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: true,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'valdris',
    name: 'Valdris',
    x: 656,
    y: 924,
    region: 'Valdris',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'solivara',
    name: 'Solivara',
    x: 642,
    y: 778,
    region: 'Désert Méridional',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: true,
    isArcadiaRegion: false,
  },
  {
    id: 'desert_meridional',
    name: 'Désert Méridional',
    x: 734,
    y: 710,
    region: 'Désert Méridional',
    isDarkOceanBorder: true,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: true,
    isArcadiaRegion: false,
  },
  {
    id: 'aerenthia',
    name: 'Aerenthia',
    x: 594,
    y: 608,
    region: 'Aerenthia',
    isDarkOceanBorder: true,
    isRiverBorder: true,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'kaeloria',
    name: 'Kaeloria',
    x: 526,
    y: 462,
    region: 'Kaeloria',
    isDarkOceanBorder: true,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'heret',
    name: 'Heret',
    x: 446,
    y: 524,
    region: 'Heret',
    isDarkOceanBorder: false,
    isRiverBorder: true,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'sneyvania',
    name: 'Sneyvania',
    x: 318,
    y: 690,
    region: 'Sneyvania',
    isDarkOceanBorder: false,
    isRiverBorder: true,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'sadan',
    name: 'Sadan',
    x: 342,
    y: 854,
    region: 'Sadan',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
  {
    id: 'iles_de_la_dent',
    name: 'Îles de la Dent',
    x: 184,
    y: 500,
    region: 'Îles de la Dent',
    isDarkOceanBorder: false,
    isRiverBorder: false,
    isAskurianSeaBorder: false,
    isWavelianSeaBorder: false,
    isTimeCorridor: false,
    isDesertZone: false,
    isArcadiaRegion: false,
  },
];

export const NODE_BY_ID: Record<string, MapNode> = Object.fromEntries(
  MAP_NODES.map((n) => [n.id, n]),
);

export const MAP_EDGES: MapEdge[] = [
  // Northern network (Givregarde, Garélie, Auraclia, Saden, Gardélys)
  { id: 'e_giv_gar', from: 'givregarde', to: 'garelie', terrain: 'mountain', curveOffset: { dx: 0, dy: -46 } },
  { id: 'e_gar_aur', from: 'garelie', to: 'auraclia', terrain: 'mountain', curveOffset: { dx: 0, dy: -16 } },
  { id: 'e_giv_grd', from: 'givregarde', to: 'gardelys', terrain: 'forest', curveOffset: { dx: 35, dy: -10 } },
  { id: 'e_giv_kae', from: 'givregarde', to: 'kaeloria', terrain: 'plain', curveOffset: { dx: -75, dy: 85 } },
  { id: 'e_aur_sad', from: 'auraclia', to: 'saden', terrain: 'plain', curveOffset: { dx: -38, dy: -22 } },
  { id: 'e_aur_ask', from: 'auraclia', to: 'askuyria', terrain: 'forest', curveOffset: { dx: 12, dy: 20 } },
  { id: 'e_sad_grd', from: 'saden', to: 'gardelys', terrain: 'plain', curveOffset: { dx: -16, dy: 8 } },
  { id: 'e_grd_kae', from: 'gardelys', to: 'kaeloria', terrain: 'plain', curveOffset: { dx: -20, dy: -14 } },
  { id: 'e_grd_ask', from: 'gardelys', to: 'askuyria', terrain: 'forest', curveOffset: { dx: 18, dy: -18 } },
  { id: 'e_grd_arc', from: 'gardelys', to: 'arcadia', terrain: 'forest', curveOffset: { dx: 76, dy: -48 } },

  // Eastern network (Askuyria, Meswen, Les Couloirs du Temps, Péninsule des Interdits, Arcadia)
  { id: 'e_ask_mes', from: 'askuyria', to: 'meswen', terrain: 'plain' },
  { id: 'e_ask_arc', from: 'askuyria', to: 'arcadia', terrain: 'forest', curveOffset: { dx: -12, dy: 12 } },
  { id: 'e_mes_cdt', from: 'meswen', to: 'couloirs_du_temps', terrain: 'mountain', curveOffset: { dx: 32, dy: -18 } },
  { id: 'e_mes_pen', from: 'meswen', to: 'peninsule_des_interdits', terrain: 'forest', curveOffset: { dx: 14, dy: 8 } },
  { id: 'e_pen_cdt', from: 'peninsule_des_interdits', to: 'couloirs_du_temps', terrain: 'plain', curveOffset: { dx: 14, dy: 18 } },
  { id: 'e_pen_arc', from: 'peninsule_des_interdits', to: 'arcadia', terrain: 'plain', curveOffset: { dx: 12, dy: 16 } },

  // Central Hub Arcadia -> South/Southeast
  { id: 'e_arc_wav', from: 'arcadia', to: 'wavelyne', terrain: 'plain', curveOffset: { dx: 52, dy: -12 } },
  { id: 'e_arc_des', from: 'arcadia', to: 'desert_meridional', terrain: 'mountain', curveOffset: { dx: 18, dy: 14 } },

  // Southeast & South (Wavelyne, Heliora, Uskech, Valdris, Solivara, Désert Méridional)
  { id: 'e_wav_hel', from: 'wavelyne', to: 'heliora', terrain: 'plain', curveOffset: { dx: 16, dy: 28 } },
  { id: 'e_wav_des', from: 'wavelyne', to: 'desert_meridional', terrain: 'mountain', curveOffset: { dx: 20, dy: -18 } },
  { id: 'e_wav_usk', from: 'wavelyne', to: 'uskech', terrain: 'forest', curveOffset: { dx: 18, dy: 30 } },
  { id: 'e_hel_usk', from: 'heliora', to: 'uskech', terrain: 'plain', curveOffset: { dx: 18, dy: 52 } },
  { id: 'e_usk_val', from: 'uskech', to: 'valdris', terrain: 'plain', curveOffset: { dx: 0, dy: 14 } },
  { id: 'e_val_sol', from: 'valdris', to: 'solivara', terrain: 'mountain', curveOffset: { dx: -24, dy: 6 } },
  { id: 'e_sol_des', from: 'solivara', to: 'desert_meridional', terrain: 'mountain', curveOffset: { dx: 10, dy: 16 } },
  { id: 'e_sol_aer', from: 'solivara', to: 'aerenthia', terrain: 'plain', curveOffset: { dx: -28, dy: 10 } },
  { id: 'e_sol_sda', from: 'solivara', to: 'sadan', terrain: 'forest', curveOffset: { dx: -20, dy: 26 } },
  { id: 'e_des_aer', from: 'desert_meridional', to: 'aerenthia', terrain: 'mountain', curveOffset: { dx: 12, dy: -18 } },

  // West & Southwest (Kaeloria, Heret, Aerenthia, Sneyvania, Sadan, Îles de la Dent)
  { id: 'e_kae_her', from: 'kaeloria', to: 'heret', terrain: 'plain' },
  { id: 'e_kae_aer', from: 'kaeloria', to: 'aerenthia', terrain: 'plain', curveOffset: { dx: 8, dy: 12 } },
  { id: 'e_her_aer', from: 'heret', to: 'aerenthia', terrain: 'forest', curveOffset: { dx: -16, dy: 18 } },
  { id: 'e_her_sne', from: 'heret', to: 'sneyvania', terrain: 'plain', curveOffset: { dx: -36, dy: -12 } },
  { id: 'e_aer_sne', from: 'aerenthia', to: 'sneyvania', terrain: 'forest', curveOffset: { dx: 14, dy: 26 } },
  { id: 'e_sne_sda', from: 'sneyvania', to: 'sadan', terrain: 'plain', curveOffset: { dx: -44, dy: 24 } },

  // Îles de la Dent: direct aerial route + long maritime route
  { id: 'e_ile_her_air', from: 'iles_de_la_dent', to: 'heret', terrain: 'air', curveOffset: { dx: -4, dy: -76 } },
  { id: 'e_ile_sda_sea', from: 'iles_de_la_dent', to: 'sadan', terrain: 'sea', curveOffset: { dx: -168, dy: 78 } },

  // Exclusive Dark Ocean aerial crossings (Winged Kra'els & mutated Kra'els only — 2 PM)
  { id: 'e_grd_aer_air', from: 'gardelys', to: 'aerenthia', terrain: 'air', curveOffset: { dx: 24, dy: 6 } },
  { id: 'e_kae_arc_air', from: 'kaeloria', to: 'arcadia', terrain: 'air', curveOffset: { dx: 0, dy: -26 } },
];

/** Precomputed adjacency list for fast graph lookups */
export const ADJACENCY_BY_NODE: Record<string, { edge: MapEdge; neighborId: string }[]> = (() => {
  const map: Record<string, { edge: MapEdge; neighborId: string }[]> = {};
  for (const node of MAP_NODES) {
    map[node.id] = [];
  }
  for (const edge of MAP_EDGES) {
    map[edge.from].push({ edge, neighborId: edge.to });
    map[edge.to].push({ edge, neighborId: edge.from });
  }
  return map;
})();

export function getEdgePathD(edge: MapEdge): string {
  const a = NODE_BY_ID[edge.from];
  const b = NODE_BY_ID[edge.to];
  if (!a || !b) return '';
  if (!edge.curveOffset) {
    return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  }
  const cx = (a.x + b.x) / 2 + edge.curveOffset.dx;
  const cy = (a.y + b.y) / 2 + edge.curveOffset.dy;
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
}

export function getEdgeMidpoint(edge: MapEdge): { x: number; y: number } {
  const a = NODE_BY_ID[edge.from];
  const b = NODE_BY_ID[edge.to];
  if (!a || !b) return { x: 0, y: 0 };
  if (!edge.curveOffset) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  const cx = (a.x + b.x) / 2 + edge.curveOffset.dx;
  const cy = (a.y + b.y) / 2 + edge.curveOffset.dy;
  // Quadratic bezier midpoint at t = 0.5
  return {
    x: 0.25 * a.x + 0.5 * cx + 0.25 * b.x,
    y: 0.25 * a.y + 0.5 * cy + 0.25 * b.y,
  };
}

/** Iconic well-connected Kaelimnor citadels eligible as varied starting spawn points */
export const SPAWN_CANDIDATE_NODE_IDS: string[] = [
  'givregarde',
  'auraclia',
  'saden',
  'gardelys',
  'askuyria',
  'meswen',
  'peninsule_des_interdits',
  'arcadia',
  'wavelyne',
  'heliora',
  'uskech',
  'valdris',
  'solivara',
  'aerenthia',
  'kaeloria',
  'heret',
  'sneyvania',
  'sadan',
];

function computeHopDistance(startId: string, endId: string): number {
  if (startId === endId) return 0;
  const visited = new Set<string>([startId]);
  const queue: { id: string; dist: number }[] = [{ id: startId, dist: 0 }];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const { neighborId } of ADJACENCY_BY_NODE[cur.id] ?? []) {
      if (neighborId === endId) return cur.dist + 1;
      if (!visited.has(neighborId)) {
        visited.add(neighborId);
        queue.push({ id: neighborId, dist: cur.dist + 1 });
      }
    }
  }
  return 99;
}

/**
 * Picks `count` (2..4) randomized, well-spaced starting cities across Kaelimnor
 * so every match starts from fresh regions without spawning players right next to each other.
 */
export function pickVariedStartingNodes(count: number, excludeTuple?: string[]): string[] {
  const pool = [...SPAWN_CANDIDATE_NODE_IDS];
  const minHops = count <= 2 ? 3 : 2;
  const minPixelDist = count <= 2 ? 420 : count === 3 ? 310 : 250;

  let bestPick: string[] | null = null;
  let bestScore = -1;

  for (let trial = 0; trial < 80; trial++) {
    // Fisher-Yates shuffle a copy of pool
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const chosen: string[] = [shuffled[0]];
    for (let i = 1; i < shuffled.length && chosen.length < count; i++) {
      const candidate = shuffled[i];
      const candNode = NODE_BY_ID[candidate];
      const farEnough = chosen.every((existing) => {
        const exNode = NODE_BY_ID[existing];
        const hops = computeHopDistance(candidate, existing);
        const pxDist = Math.hypot(candNode.x - exNode.x, candNode.y - exNode.y);
        return hops >= minHops && pxDist >= minPixelDist;
      });
      if (farEnough) {
        chosen.push(candidate);
      }
    }

    if (chosen.length === count) {
      // Avoid repeating the exact same previous tuple if rerolling
      const sameAsExcluded =
        excludeTuple &&
        excludeTuple.length === count &&
        chosen.every((id, idx) => id === excludeTuple[idx]);
      if (sameAsExcluded) continue;

      // Score by minimum pairwise pixel distance (well-balanced spread)
      let minPairDist = Infinity;
      for (let a = 0; a < chosen.length; a++) {
        for (let b = a + 1; b < chosen.length; b++) {
          const na = NODE_BY_ID[chosen[a]];
          const nb = NODE_BY_ID[chosen[b]];
          minPairDist = Math.min(minPairDist, Math.hypot(na.x - nb.x, na.y - nb.y));
        }
      }
      // Return first high-quality random pick early for true variety!
      if (minPairDist >= minPixelDist + 40 && trial >= 4) {
        return chosen;
      }
      if (minPairDist > bestScore) {
        bestScore = minPairDist;
        bestPick = chosen;
      }
    }
  }

  return bestPick ?? ['givregarde', 'heliora', 'auraclia', 'sadan'].slice(0, count);
}

