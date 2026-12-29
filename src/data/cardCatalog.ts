import { BalanceValue, CardDef, CardInstance, DeckType } from '../types/game';
import { OFFICIAL_ASSETS } from './mapData';

export const DECK_META: Record<
  DeckType,
  {
    name: string;
    accentColor: string;
    borderColor: string;
    cardBack: string;
    subtitle: string;
  }
> = {
  arcanie: {
    name: 'Arcanie',
    accentColor: '#38bdf8',
    borderColor: 'rgba(56, 189, 248, 0.45)',
    cardBack: OFFICIAL_ASSETS.deckArcanie,
    subtitle: 'Magie des flux, téléportation, ancrage & mutations',
  },
  parmiologie: {
    name: 'Parmiologie',
    accentColor: '#d97706',
    borderColor: 'rgba(217, 119, 6, 0.5)',
    cardBack: OFFICIAL_ASSETS.deckParmiologie,
    subtitle: 'Ingénierie, remparts, logistique & acier',
  },
  equilibre: {
    name: 'Équilibre & Stratégie',
    accentColor: '#14b8a6',
    borderColor: 'rgba(20, 184, 166, 0.45)',
    cardBack: OFFICIAL_ASSETS.deckEquilibre,
    subtitle: 'Contrôle de la Balance, trêves, blocages & ruses',
  },
};

export const DECK_INITIAL_SIZE = 30;

/**
 * Catalogue officiel Kaelimnor V3 :
 * 30 modèles exacts — 90 cartes au total, réparties symétriquement en 3 tas de 30 cartes :
 * - 4 Communes ×4 = 16 cartes
 * - 4 Peu communes ×3 = 12 cartes
 * - 2 Rares ×1 = 2 cartes
 */
export const CARD_CATALOG: CardDef[] = [
  // ===================== TAS ARCANIE (10 modèles — 30 cartes) =====================
  {
    defId: 'tempete_de_mana',
    name: 'Tempête de Mana',
    deck: 'arcanie',
    rarity: 'commune',
    copies: 4,
    costGold: 1,
    costLumineth: 0,
    balanceShift: -1,
    shortEffect: 'Déplace 1 unité ennemie de 1 segment vers un site libre (annule son ancrage).',
    fullText:
      'Déplace 1 unité ennemie de 1 segment vers un site adjacent libre de votre choix (annule son ancrage éventuel).',
  },
  {
    defId: 'conduit_arcanique',
    name: 'Conduit Arcanique',
    deck: 'arcanie',
    rarity: 'commune',
    copies: 4,
    costGold: 2,
    costLumineth: 0,
    balanceShift: -1,
    shortEffect: 'Téléporte 1 unité vers un site libre ou allié à 3 segments max.',
    fullText:
      'Téléporte 1 de vos unités vers n’importe quel site libre ou allié à 3 segments max (ignore le terrain, ancrage requis au tour suivant).',
  },
  {
    defId: 'brume_de_dissimulation',
    name: 'Brume de Dissimulation',
    deck: 'arcanie',
    rarity: 'commune',
    copies: 4,
    costGold: 0,
    costLumineth: 1,
    balanceShift: -1,
    shortEffect: 'Protège vos unités sur 1 site contre attaques et effets hostiles (1 tour).',
    fullText:
      'Jusqu’à votre prochain tour, vos unités sur 1 site ciblé ne peuvent être ciblées par des attaques ou effets hostiles.',
  },
  {
    defId: 'mutation_krael',
    name: 'Mutation Kra’el',
    deck: 'arcanie',
    rarity: 'commune',
    copies: 4,
    costGold: 0,
    costLumineth: 2,
    balanceShift: -1,
    shortEffect: 'Ailé : +1 Force (max 3) · Non ailé : -1 PM Forêt/Montagne & voie aérienne.',
    fullText:
      'Un Kra’el ailé gagne +1 Force en combat (dans la limite du plafond 3), OU un Kra’el non ailé ignore les surcoûts Forêt/Montagne (-1 PM, min. 1) et peut emprunter la voie aérienne.',
  },
  {
    defId: 'puits_d_essence',
    name: 'Puits d’Essence',
    deck: 'arcanie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
    costLumineth: 0,
    balanceShift: -2,
    shortEffect: '+1 Lumineth (+1 suppl. si vous contrôlez un site à l’Ouest).',
    fullText:
      'Gagnez immédiatement +1 Lumineth (plafond 7). Bonus : +1 Lumineth supplémentaire si vous contrôlez un site à l’Ouest de la carte.',
  },
  {
    defId: 'eveil_des_monolithes',
    name: 'Éveil des Monolithes',
    deck: 'arcanie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 2,
    costLumineth: 1,
    balanceShift: -1,
    shortEffect: '1 unité choisie : chaque segment coûte 1 PM lors de son prochain mouvement ce tour.',
    fullText:
      'Choisissez 1 de vos unités : lors de son prochain déplacement ce tour, chaque segment ne coûte que 1 PM (ignore le terrain).',
  },
  {
    defId: 'saut_d_ancrage',
    name: 'Saut d’Ancrage',
    deck: 'arcanie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 0,
    costLumineth: 2,
    balanceShift: -1,
    shortEffect: 'Ancre immédiatement une unité arrivée ce tour (Influence posable ce tour).',
    fullText:
      'Une unité arrivée sur un site ce tour est immédiatement considérée comme ancrée (permet de poser un cube d’Influence ce tour-ci).',
  },
  {
    defId: 'siphon_de_lumineth',
    name: 'Siphon de Lumineth',
    deck: 'arcanie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
    costLumineth: 0,
    balanceShift: -1,
    shortEffect: 'Vole 1 Lumineth à un adversaire (ou +1 depuis la réserve s’il n’en a pas).',
    fullText:
      'Volez 1 Lumineth à un adversaire de votre choix (ou prenez-en 1 dans la réserve commune s’il n’en a pas).',
  },
  {
    defId: 'distorsion_temporelle',
    name: 'Distorsion Temporelle',
    deck: 'arcanie',
    rarity: 'rare',
    copies: 1,
    costGold: 3,
    costLumineth: 0,
    balanceShift: -2,
    shortEffect: 'Gagnez immédiatement +1 Action (cube Sablier) supplémentaire ce tour.',
    fullText:
      'Gagnez immédiatement +1 Action (cube Sablier) supplémentaire pour ce tour.',
  },
  {
    defId: 'vague_d_energie',
    name: 'Vague d’Énergie',
    deck: 'arcanie',
    rarity: 'rare',
    copies: 1,
    costGold: 0,
    costLumineth: 2,
    balanceShift: -2,
    shortEffect: 'Depuis 1 site au choix, repousse les unités ennemies adjacentes (ou Réserve).',
    fullText:
      'Choisissez 1 site : repousse toutes les unités ennemies sur les sites adjacents vers un site libre plus éloigné (ou en Réserve si bloqué).',
  },

  // ===================== TAS PARMIOLOGIE (10 modèles — 30 cartes) =====================
  {
    defId: 'remparts_d_acier',
    name: 'Remparts d’Acier',
    deck: 'parmiologie',
    rarity: 'commune',
    copies: 4,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: 'Place 1 Tour de guet (+1 défense, plafond 3) sur un site occupé par votre unité.',
    fullText:
      'Place 1 Tour de guet (+1 Force défensive, incluse dans le plafond de 3 ; neutralisée si Balance -3) sur un site où vous avez au moins 1 unité.',
  },
  {
    defId: 'route_commerciale',
    name: 'Route Commerciale',
    deck: 'parmiologie',
    rarity: 'commune',
    copies: 4,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: '+2 Or (+1 Or suppl. si vous contrôlez 2 sites directement reliés).',
    fullText:
      'Gagnez +2 Or (plafond 6). Bonus : +1 Or si vous contrôlez au moins 2 sites directement reliés par une route.',
  },
  {
    defId: 'registre_de_la_guilde',
    name: 'Registre de la Guilde',
    deck: 'parmiologie',
    rarity: 'commune',
    copies: 4,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: 'Convertissez jusqu’à 2 Or en 2 Lumineths (ou inversement).',
    fullText:
      'Convertissez jusqu’à 2 Or en 2 Lumineths (ou inversement) avec la réserve commune. Effet immédiat sans consommer d’action supplémentaire.',
  },
  {
    defId: 'grand_dispensaire',
    name: 'Grand Dispensaire',
    deck: 'parmiologie',
    rarity: 'commune',
    copies: 4,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: 'Retirez 1 Blessure ET redressez 1 cube d’Action épuisé.',
    fullText:
      'Retirez 1 cube Blessure de votre jauge ET redressez 1 cube d’Action épuisé.',
  },
  {
    defId: 'garnison_d_avant_garde',
    name: 'Garnison d’Avant-Garde',
    deck: 'parmiologie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: 'Déployez 1 unité sur n’importe quel site contrôlé ou votre Sanctuaire.',
    fullText:
      'Déployez 1 unité depuis votre Réserve directement sur n’importe quel site que vous contrôlez (ou votre cité Sanctuaire).',
  },
  {
    defId: 'convoi_blinde',
    name: 'Convoi Blindé',
    deck: 'parmiologie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: '+2 Or et +1 Lumineth (+1 Or suppl. si contrôle au Désert Méridional).',
    fullText:
      'Gagnez +2 Or et +1 Lumineth (plafonds respectés). Bonus : +1 Or supplémentaire si vous contrôlez un site du Désert Méridional.',
  },
  {
    defId: 'charte_d_occupation',
    name: 'Charte d’Occupation',
    deck: 'parmiologie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: 'Votre prochaine pose d’Influence coûte 1 Or au lieu de 2 Or (ancrage requis).',
    fullText:
      'Réduit de 1 Or le coût de votre prochaine pose d’Influence (coûte 1 Or au lieu de 2 Or ; ancrage toujours requis).',
    isPersistent: true,
  },
  {
    defId: 'ligne_de_ravitaillement',
    name: 'Ligne de Ravitaillement',
    deck: 'parmiologie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: '+2 Or si 2 sites occupés reliés sans ennemi, sinon +1 Or.',
    fullText:
      'Si vous occupez 2 sites reliés par un chemin sans unité ennemie, gagnez +2 Or ; sinon gagnez +1 Or (plafond 6).',
  },
  {
    defId: 'technologie_de_forgeron',
    name: 'Technologie de Forgeron',
    deck: 'parmiologie',
    rarity: 'rare',
    copies: 1,
    costGold: 3,
    costLumineth: 0,
    balanceShift: 2,
    shortEffect: 'Jusqu’au prochain tour, votre prochaine défaite/égalité n’inflige 0 Blessure.',
    fullText:
      'Jusqu’à votre prochain tour, votre prochaine défaite ou égalité en combat ne vous inflige aucune Blessure.',
    isPersistent: true,
  },
  {
    defId: 'arsenal_de_valdris',
    name: 'Arsenal de Valdris',
    deck: 'parmiologie',
    rarity: 'rare',
    copies: 1,
    costGold: 3,
    costLumineth: 0,
    balanceShift: 2,
    shortEffect: '+1 Force d’attaque lors de votre prochaine attaque ce tour (plafond 3).',
    fullText:
      'Lors de votre prochaine attaque ce tour, votre Force d’attaque gagne +1 (dans la limite stricte du plafond de 3 par cité).',
    isPersistent: true,
  },

  // ===================== TAS ÉQUILIBRE & STRATÉGIE (10 modèles — 30 cartes) =====================
  {
    defId: 'stabilisation',
    name: 'Stabilisation',
    deck: 'equilibre',
    rarity: 'commune',
    copies: 4,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 'zero',
    shortEffect: 'Ramène la Balance sur ÉQUILIBRE (0) et rapporte +1 Or.',
    fullText:
      'Ramène immédiatement la Balance sur ÉQUILIBRE (0) et rapporte +1 Or.',
  },
  {
    defId: 'sables_mouvants',
    name: 'Sables Mouvants',
    deck: 'equilibre',
    rarity: 'commune',
    copies: 4,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 0,
    shortEffect: 'Bloque 1 segment de route (infranchissable jusqu’à votre prochain tour).',
    fullText:
      'Place un jeton Blocage sur 1 segment de route de votre choix : infranchissable jusqu’à votre prochain tour.',
  },
  {
    defId: 'pretresse_d_auraclia',
    name: 'Prêtresse d’Auraclia',
    deck: 'equilibre',
    rarity: 'commune',
    copies: 4,
    costGold: 0,
    costLumineth: 1,
    balanceShift: 0,
    shortEffect: 'Voyez 3 cartes d’une pioche, prenez-en 1 gratuite, 2 sous la pioche.',
    fullText:
      'Regardez les 3 premières cartes d’une pioche au choix, prenez-en 1 gratuitement en main et replacez les 2 autres sous la pioche.',
  },
  {
    defId: 'pillage_des_epaves',
    name: 'Pillage des Épaves',
    deck: 'equilibre',
    rarity: 'commune',
    copies: 4,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 0,
    shortEffect: '+2 Or (+1 Or suppl. si vous occupez un site côtier ou Îles de la Dent).',
    fullText:
      'Gagnez +2 Or. Bonus : +1 Or supplémentaire si vous occupez un site côtier ou les Îles de la Dent.',
  },
  {
    defId: 'emissaire_d_aerenthia',
    name: 'Émissaire d’Aerenthia',
    deck: 'equilibre',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
    costLumineth: 1,
    balanceShift: 0,
    shortEffect: '+1 Or et +1 Lumineth (+2 Or et +1 Lumineth si Balance = 0).',
    fullText:
      'Gagnez +1 Or et +1 Lumineth. Si la Balance est sur ÉQUILIBRE (0), gagnez +2 Or et +1 Lumineth à la place.',
  },
  {
    defId: 'accord_d_arcadia',
    name: 'Accord d’Arcadia',
    deck: 'equilibre',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 0,
    shortEffect: 'Choisissez 1 site : aucun combat possible jusqu’à votre prochain tour.',
    fullText:
      'Choisissez 1 site : aucun combat ne peut y être initié jusqu’à votre prochain tour.',
  },
  {
    defId: 'treve_fragile',
    name: 'Trêve Fragile',
    deck: 'equilibre',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 0,
    shortEffect: 'Aucune Blessure lors du prochain combat initié ce tour.',
    fullText:
      'Aucun joueur ne subit de Blessure (Griffes) lors du prochain combat initié ce tour.',
  },
  {
    defId: 'mediation_des_anciens',
    name: 'Médiation des Anciens',
    deck: 'equilibre',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 0,
    costLumineth: 1,
    balanceShift: 'toward_zero',
    shortEffect: 'Retirez 1 Blessure ET rapprochez la Balance d’1 cran vers 0.',
    fullText:
      'Retirez 1 cube Blessure de votre jauge ET déplacez la Balance d’1 cran vers 0.',
  },
  {
    defId: 'don_du_vortex',
    name: 'Don du Vortex',
    deck: 'equilibre',
    rarity: 'rare',
    copies: 1,
    costGold: 0,
    costLumineth: 2,
    balanceShift: 0,
    shortEffect: 'Sacrifiez 1 unité sur la carte pour piocher immédiatement 2 cartes gratuites.',
    fullText:
      'Sacrifiez 1 de vos unités sur la carte (retour en Réserve) pour piocher immédiatement 2 cartes gratuites.',
  },
  {
    defId: 'cycle_de_kaelimnor',
    name: 'Cycle de Kaelimnor',
    deck: 'equilibre',
    rarity: 'rare',
    copies: 1,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 'invert',
    shortEffect: 'Inverse la Balance (-2 → +2). Si Balance = 0, gagnez +2 Or à la place.',
    fullText:
      'Inverse la Balance (-2 → +2, +1 → -1, etc.). Si la Balance est à 0, gagnez +2 Or à la place.',
  },
];

export const CARD_DEF_BY_ID: Record<string, CardDef> = Object.fromEntries(
  CARD_CATALOG.map((c) => [c.defId, c]),
);

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildShuffledDecks(): Record<DeckType, CardInstance[]> {
  const decks: Record<DeckType, CardInstance[]> = {
    arcanie: [],
    parmiologie: [],
    equilibre: [],
  };

  for (const def of CARD_CATALOG) {
    for (let i = 1; i <= def.copies; i++) {
      decks[def.deck].push({
        instanceId: `${def.defId}_${i}`,
        defId: def.defId,
      });
    }
  }

  return {
    arcanie: shuffleArray(decks.arcanie),
    parmiologie: shuffleArray(decks.parmiologie),
    equilibre: shuffleArray(decks.equilibre),
  };
}

/** Calculates exact purchase cost of a card taking the current Balance (-3..+3) into account */
export function getEffectiveCardCost(
  def: CardDef,
  balance: BalanceValue,
): { gold: number; lumineth: number; modified: boolean } {
  let gold = def.costGold;
  let lumineth = def.costLumineth;
  let modified = false;

  if (def.deck === 'arcanie') {
    if (balance === -3 && lumineth > 0) {
      lumineth = Math.max(0, lumineth - 1);
      modified = true;
    } else if (balance === -2 && gold > 0) {
      gold = Math.max(0, gold - 1);
      modified = true;
    } else if (balance === 3) {
      gold = gold + 1;
      modified = true;
    }
  } else if (def.deck === 'parmiologie') {
    if (balance === 2 && gold > 0) {
      gold = Math.max(0, gold - 1);
      modified = true;
    }
  }

  return { gold, lumineth, modified };
}

export function formatBalanceShift(shift: CardDef['balanceShift']): string {
  if (shift === 'zero') return '→ 0';
  if (shift === 'toward_zero') return '1 cran → 0';
  if (shift === 'invert') return 'Inversion';
  if (shift === 0) return '0';
  return shift > 0 ? `+${shift}` : `${shift}`;
}
