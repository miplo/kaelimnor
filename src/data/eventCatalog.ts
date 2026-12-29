export type WorldEventCategory =
  | 'mobilite'
  | 'economie'
  | 'combat'
  | 'balance'
  | 'energie'
  | 'crise';

export interface WorldEventDef {
  id: string;
  name: string;
  category: WorldEventCategory;
  accentColor: string;
  /** Short 1-line summary shown in the persistent HUD pill */
  shortEffect: string;
  /** Optional immediate one-shot effect applied when the event triggers */
  immediateEffect?: string;
  /** Ongoing global rule active until the next event (4 turns) */
  ongoingEffect: string;
  /** Flavor line */
  flavor: string;
}

export const FIRST_EVENT_TURN = 2;
export const EVENT_INTERVAL_TURNS = 4;

export function isEventTriggerTurn(turn: number, maxTurns = 20): boolean {
  return (
    turn >= FIRST_EVENT_TURN &&
    turn <= maxTurns &&
    (turn - FIRST_EVENT_TURN) % EVENT_INTERVAL_TURNS === 0
  );
}

export function getEventNumberForTurn(turn: number): number {
  return Math.min(5, Math.max(1, Math.floor((turn - FIRST_EVENT_TURN) / EVENT_INTERVAL_TURNS) + 1));
}

export const WORLD_EVENTS: WorldEventDef[] = [
  {
    id: 'courants_ascendants',
    name: 'Courants Ascendants',
    category: 'mobilite',
    accentColor: '#38bdf8',
    shortEffect: 'Kra’els ailés : +1 PM',
    ongoingEffect: 'Tous les Kra’els ailés gagnent +1 PM à leur budget de déplacement.',
    flavor: 'Les vents thermiques s’élèvent au-dessus de l’Océan Sombre et portent les ailes des éclaireurs.',
  },
  {
    id: 'brume_d_hiver',
    name: 'Brume de Givregarde',
    category: 'mobilite',
    accentColor: '#94a3b8',
    shortEffect: 'Forêts & Montagnes : +1 PM',
    ongoingEffect: 'Traverser une Forêt ou une Montagne coûte +1 PM supplémentaire (hors Éveil des Monolithes).',
    flavor: 'Un givre épais s’abat sur les cols et les futaies, ralentissant toutes les colonnes en marche.',
  },
  {
    id: 'routes_imperiales',
    name: 'Édit des Routes Royales',
    category: 'mobilite',
    accentColor: '#fbbf24',
    shortEffect: 'Kra’els non ailés : +1 PM',
    ongoingEffect: 'Tous les Kra’els non ailés gagnent +1 PM à leur budget de déplacement.',
    flavor: 'Les relais routiers sont réquisitionnés pour accélérer les garnisons d’élite à travers le continent.',
  },
  {
    id: 'tempete_d_ether',
    name: 'Tempête d’Éther',
    category: 'energie',
    accentColor: '#60a5fa',
    shortEffect: 'Cartes Arcanie : -1 Lumineth',
    immediateEffect: 'Chaque joueur reçoit immédiatement +1 Lumineth (max 7).',
    ongoingEffect: 'Les cartes Arcanie coûtent -1 Lumineth à l’achat (minimum 0).',
    flavor: 'Une décharge arcanique traverse les cristaux et sature l’atmosphère de Kaelimnor.',
  },
  {
    id: 'age_d_or_marchand',
    name: 'Âge d’Or Marchand',
    category: 'economie',
    accentColor: '#f59e0b',
    shortEffect: 'Revenus : +1 Or / tour',
    ongoingEffect: 'Chaque joueur gagne +1 Or supplémentaire en Phase 1 (Revenus).',
    flavor: 'Les caravanes affluent entre Arcadia, Askuyria et Wavelyne, remplissant tous les coffres.',
  },
  {
    id: 'crise_des_comptoirs',
    name: 'Crise des Comptoirs',
    category: 'crise',
    accentColor: '#fb7185',
    shortEffect: 'Poser Influence : +1 Or',
    ongoingEffect: 'Poser un cube d’Influence coûte +1 Or supplémentaire (3 Or au lieu de 2).',
    flavor: 'Les guildes exigent des garanties plus lourdes avant de reconnaître toute nouvelle souveraineté.',
  },
  {
    id: 'edict_de_colonisation',
    name: 'Édit de Colonisation',
    category: 'economie',
    accentColor: '#34d399',
    shortEffect: 'Poser Influence : -1 Or',
    ongoingEffect: 'Poser un cube d’Influence coûte -1 Or (1 Or au lieu de 2, minimum 0).',
    flavor: 'Les cités frontalières ouvrent leurs portes aux émissaires prêts à sécuriser la région.',
  },
  {
    id: 'mobilisation_generale',
    name: 'Mobilisation Générale',
    category: 'economie',
    accentColor: '#f59e0b',
    shortEffect: 'Recrutement : -1 Or (min 0)',
    ongoingEffect: 'Recruter un Kra’el coûte -1 Or (Ailé gratuit, Non ailé 1 Or).',
    flavor: 'Les casernes sonnent le rappel : des volontaires rejoignent chaque bannière sans délai.',
  },
  {
    id: 'penurie_d_armement',
    name: 'Pénurie d’Armement',
    category: 'crise',
    accentColor: '#f87171',
    shortEffect: 'Recrutement : +1 Or',
    ongoingEffect: 'Recruter un Kra’el coûte +1 Or supplémentaire (Ailé 2 Or, Non ailé 3 Or, sauf Balance +3).',
    flavor: 'Les forges de Valdris peinent à suivre la cadence et les prix de l’acier s’envolent.',
  },
  {
    id: 'fureur_des_armes',
    name: 'Fureur des Armes',
    category: 'combat',
    accentColor: '#f43f5e',
    shortEffect: 'Attaque : +1 Force (max 3)',
    ongoingEffect: 'Tout attaquant bénéficie de +1 Force en combat (dans la limite stricte du plafond 3).',
    flavor: 'Une fièvre guerrière pousse les assaillants à briser les lignes ennemies avec audace.',
  },
  {
    id: 'remparts_d_acier',
    name: 'Remparts d’Acier',
    category: 'combat',
    accentColor: '#d97706',
    shortEffect: 'Défense : +1 Force (max 3)',
    ongoingEffect: 'Tout défenseur bénéficie de +1 Force en combat (dans la limite stricte du plafond 3).',
    flavor: 'Les citadelles renforcent leurs bastions : chaque siège devient nettement plus ardu.',
  },
  {
    id: 'eclipse_des_tours',
    name: 'Éclipse des Tours',
    category: 'combat',
    accentColor: '#a78bfa',
    shortEffect: 'Tours de guet neutralisées (+0)',
    ongoingEffect: 'Toutes les Tours de guet sont neutralisées en défense (+0 au lieu de +1).',
    flavor: 'Une éclipse aveugle les guetteurs perchés au sommet des tours à travers tout le continent.',
  },
  {
    id: 'treve_des_sanctuaires',
    name: 'Trêve des Sanctuaires',
    category: 'energie',
    accentColor: '#2dd4bf',
    shortEffect: 'Soin direct : 1 Lumineth',
    immediateEffect: 'Chaque joueur soigne immédiatement 1 Blessure.',
    ongoingEffect: 'L’action Soin direct (-1 Blessure) ne coûte que 1 Lumineth (au lieu de 2).',
    flavor: 'Les prêtresses d’Auraclia ouvrent leurs dispensaires à tous les blessés, sans distinction de camp.',
  },
  {
    id: 'peste_pourpre',
    name: 'Fièvre Pourpre',
    category: 'crise',
    accentColor: '#e11d48',
    shortEffect: 'Soin 3 Lum. · Surcharge 4 Or',
    ongoingEffect: 'Le Soin direct coûte 3 Lumineths (au lieu de 2) et la Surcharge coûte 4 Or + 1 Lumineth.',
    flavor: 'Un mal insidieux épuise les réserves médicales et rend tout effort prolongé plus coûteux.',
  },
  {
    id: 'maree_arcanique',
    name: 'Marée Arcanique',
    category: 'balance',
    accentColor: '#38bdf8',
    shortEffect: 'Cartes Arcanie : -1 Or',
    immediateEffect: 'La Balance bascule immédiatement de -2 vers l’Arcanie.',
    ongoingEffect: 'Les cartes Arcanie coûtent -1 Or à l’achat (minimum 0).',
    flavor: 'Les failles arcaniques s’élargissent et font pencher l’équilibre du monde vers la magie pure.',
  },
  {
    id: 'age_des_engrenages',
    name: 'Âge des Engrenages',
    category: 'balance',
    accentColor: '#f59e0b',
    shortEffect: 'Cartes Parmiologie : -1 Or',
    immediateEffect: 'La Balance bascule immédiatement de +2 vers la Parmiologie.',
    ongoingEffect: 'Les cartes Parmiologie coûtent -1 Or à l’achat (minimum 0).',
    flavor: 'Les ateliers parmiologiques tournent à plein régime et imposent leur ordre mécanique.',
  },
  {
    id: 'convergence_astrale',
    name: 'Convergence Astrale',
    category: 'balance',
    accentColor: '#14b8a6',
    shortEffect: 'Cartes Équilibre : -1 Or & -1 Lum.',
    immediateEffect: 'La Balance est immédiatement ramenée à 0 (Équilibre parfait).',
    ongoingEffect: 'Les cartes Équilibre coûtent -1 Or et -1 Lumineth à l’achat (minimum 0).',
    flavor: 'Les astres s’alignent au-dessus d’Arcadia, rétablissant brièvement l’harmonie originelle.',
  },
  {
    id: 'ferveur_tactique',
    name: 'Ferveur Tactique',
    category: 'mobilite',
    accentColor: '#c084fc',
    shortEffect: 'Surcharge : 2 Or + 1 Lum.',
    ongoingEffect: 'La Surcharge (+1 Action bonus) coûte -1 Or (2 Or + 1 Lumineth au lieu de 3 Or + 1 Lum.).',
    flavor: 'Les états-majors redoublent d’audace et enchaînent les manœuvres à un rythme effréné.',
  },
  {
    id: 'pluie_de_lumineths',
    name: 'Pluie de Lumineths',
    category: 'energie',
    accentColor: '#38bdf8',
    shortEffect: 'Récolte Lumineth : +2 Lum.',
    immediateEffect: 'Chaque joueur reçoit immédiatement +2 Lumineths (max 7).',
    ongoingEffect: 'L’action Récolter Lumineth rapporte +2 Lumineths au lieu de +1.',
    flavor: 'Des éclats cristallins tombent du ciel nocturne et illuminent chaque cité de Kaelimnor.',
  },
  {
    id: 'famine_de_l_ocean_sombre',
    name: 'Surenchère des Marchés',
    category: 'crise',
    accentColor: '#fb923c',
    shortEffect: 'Toutes les cartes : +1 Or',
    immediateEffect: 'Chaque joueur reçoit immédiatement +2 Or (max 6).',
    ongoingEffect: 'Toutes les cartes du marché coûtent +1 Or supplémentaire à l’achat.',
    flavor: 'L’afflux soudain d’or fait grimper le prix de chaque savoir arcanique et brevet parmiologique.',
  },
];

export const WORLD_EVENT_BY_ID: Record<string, WorldEventDef> = Object.fromEntries(
  WORLD_EVENTS.map((ev) => [ev.id, ev]),
);

export function buildShuffledEventDeck(): string[] {
  const ids = WORLD_EVENTS.map((e) => e.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

export function getNextEventTurn(currentTurn: number, maxTurns = 20): number | null {
  if (currentTurn < FIRST_EVENT_TURN) {
    return FIRST_EVENT_TURN <= maxTurns ? FIRST_EVENT_TURN : null;
  }
  const steps = Math.floor((currentTurn - FIRST_EVENT_TURN) / EVENT_INTERVAL_TURNS) + 1;
  const next = FIRST_EVENT_TURN + steps * EVENT_INTERVAL_TURNS;
  return next <= maxTurns ? next : null;
}
