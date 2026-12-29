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
    costLumineth: 1,
    balanceShift: -1,
    shortEffect: 'Ailé : +1 Force (max 3) · Non ailé : -1 PM Forêt/Montagne & voies aériennes.',
    fullText:
      'Un Kra’el ailé gagne +1 Force permanente en combat (plafond 3), OU un Kra’el non ailé réduit de 1 PM les coûts Forêt/Montagne (min. 1) et peut emprunter les voies aériennes.',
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
    shortEffect: '+2 Lumineths (+1 suppl. si vous contrôlez un site à l’Ouest).',
    fullText:
      'Gagnez immédiatement +2 Lumineths (plafond 7). Bonus : +1 Lumineth supplémentaire (+3 au total) si vous contrôlez un site à l’Ouest de la carte.',
  },
  {
    defId: 'eveil_des_monolithes',
    name: 'Éveil des Monolithes',
    deck: 'arcanie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
    costLumineth: 0,
    balanceShift: -1,
    shortEffect: '1 unité : +2 PM ET 1 PM/segment lors de son prochain mouvement ce tour.',
    fullText:
      'Choisissez 1 de vos unités : lors de son prochain déplacement ce tour, elle gagne +2 PM et chaque segment ne coûte que 1 PM (ignore le terrain et les turbulences).',
  },
  {
    defId: 'saut_d_ancrage',
    name: 'Saut d’Ancrage',
    deck: 'arcanie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 0,
    costLumineth: 1,
    balanceShift: -1,
    shortEffect: 'Ancre immédiatement 1 unité arrivée ce tour ET redresse 1 cube d’Action.',
    fullText:
      'Une unité arrivée sur un site ce tour est immédiatement ancrée (Influence posable ce tour) ET vous redressez 1 cube d’Action (0 PA net).',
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
    shortEffect: 'Vole 1 Lumineth à un adversaire ET gagnez +1 Lumineth suppl. (+2 au total).',
    fullText:
      'Volez 1 Lumineth à un adversaire de votre choix et prenez-en 1 supplémentaire dans la réserve commune (+2 Lumineths au total, ou +2 de la réserve si l’adversaire est à 0).',
  },
  {
    defId: 'distorsion_temporelle',
    name: 'Distorsion Temporelle',
    deck: 'arcanie',
    rarity: 'rare',
    copies: 1,
    costGold: 2,
    costLumineth: 0,
    balanceShift: -2,
    shortEffect: 'Gagnez +2 cubes d’Action ce tour (+1 Action nette après avoir joué la carte).',
    fullText:
      'Gagnez immédiatement +2 cubes d’Action (Sablier) pour ce tour, soit +1 Action nette supplémentaire après avoir joué cette carte.',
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
    shortEffect: '+3 Or (+1 Or suppl. si vous contrôlez 2 sites directement reliés).',
    fullText:
      'Gagnez +3 Or (plafond 6). Bonus : +1 Or supplémentaire (+4 au total) si vous contrôlez au moins 2 sites directement reliés par une route.',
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
    shortEffect: '0 PA : convertit jusqu’à 2 Or ↔ 2 Lum. ET gagnez +1 dans la ressource reçue.',
    fullText:
      'Action gratuite (ne consomme pas de PA) : convertissez jusqu’à 2 Or en Lumineths (ou inversement) ET gagnez +1 bonus de la ressource choisie (plafonds respectés).',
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
    shortEffect: 'Retirez 1 Blessure ET redressez 1 cube d’Action (0 PA net).',
    fullText:
      'Retirez 1 cube Blessure de votre jauge ET redressez 1 cube d’Action épuisé (0 PA net au tour où vous la jouez).',
  },
  {
    defId: 'garnison_d_avant_garde',
    name: 'Garnison d’Avant-Garde',
    deck: 'parmiologie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: 'Déploie 1 Kra’el gratuit en avant-garde (contrôlé ou adjacent) SANS mobilisation !',
    fullText:
      'Déployez gratuitement 1 Kra’el (ailé ou non ailé) depuis votre Réserve sur un site contrôlé, votre Sanctuaire, OU un site libre adjacent à vos sites contrôlés — immédiatement opérationnel (sans mobilisation, peut bouger et attaquer dès ce tour !).',
  },
  {
    defId: 'convoi_blinde',
    name: 'Convoi Blindé',
    deck: 'parmiologie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: '+3 Or et +1 Lumineth (+1 Or suppl. si contrôle au Désert Méridional).',
    fullText:
      'Gagnez +3 Or et +1 Lumineth (plafonds respectés). Bonus : +1 Or supplémentaire (+4 Or au total) si vous contrôlez un site du Désert Méridional.',
  },
  {
    defId: 'charte_d_occupation',
    name: 'Charte d’Occupation',
    deck: 'parmiologie',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 1,
    shortEffect: '2 charges : vos 2 prochaines poses d’Influence coûtent 0 Or (économise 4 Or !).',
    fullText:
      'Effet actif (2 charges) : vos 2 prochaines poses d’Influence sont entièrement gratuites en Or (0 Or au lieu de 2 Or chacune ; ancrage toujours requis). Coût 1 Or → économise jusqu’à 4 Or !',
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
    shortEffect: '+3 Or si 2 sites occupés reliés (sinon +2 Or) ET répare l’attrition de vos unités.',
    fullText:
      'Si vous occupez 2 sites reliés par un chemin sans ennemi, gagnez +3 Or (sinon +2 Or, plafond 6) ET restaurez intégralement la Force de toutes vos unités affaiblies par l’attrition.',
  },
  {
    defId: 'technologie_de_forgeron',
    name: 'Technologie de Forgeron',
    deck: 'parmiologie',
    rarity: 'rare',
    copies: 1,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 2,
    shortEffect: 'Jusqu’au prochain tour : +1 Défense partout (max 3) ET 0 Blessure au prochain combat.',
    fullText:
      'Jusqu’à votre prochain tour, toutes vos unités en défense gagnent +1 Force (plafond 3) ET votre prochain combat (victoire, égalité ou défaite) ne vous inflige aucune Blessure.',
    isPersistent: true,
  },
  {
    defId: 'arsenal_de_valdris',
    name: 'Arsenal de Valdris',
    deck: 'parmiologie',
    rarity: 'rare',
    copies: 1,
    costGold: 2,
    costLumineth: 0,
    balanceShift: 2,
    shortEffect: 'Ce tour : toutes vos attaques gagnent +1 Force (max 3) ET ignorent les Tours de guet.',
    fullText:
      'Pour tout ce tour, toutes vos attaques gagnent +1 Force (dans la limite du plafond de 3) ET ignorent complètement le bonus défensif des Tours de guet ennemies.',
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
    shortEffect: 'Ramène la Balance sur ÉQUILIBRE (0) et rapporte +2 Or.',
    fullText:
      'Ramène immédiatement la Balance sur ÉQUILIBRE (0) et vous rapporte +2 Or (plafond 6).',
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
    shortEffect: 'Bloque 1 route terrestre jusqu’au prochain tour (survolable par les Ailés).',
    fullText:
      'Place un jeton Blocage sur 1 segment de route de votre choix : infranchissable pour les Kra’els non ailés jusqu’à votre prochain tour (les Kra’els ailés peuvent le survoler).',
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
    shortEffect: '+3 Or (+1 Or suppl. si vous occupez un site côtier ou Îles de la Dent).',
    fullText:
      'Gagnez +3 Or (plafond 6). Bonus : +1 Or supplémentaire (+4 au total) si vous occupez un site côtier ou les Îles de la Dent.',
  },
  {
    defId: 'emissaire_d_aerenthia',
    name: 'Émissaire d’Aerenthia',
    deck: 'equilibre',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 0,
    shortEffect: '+2 Or et +1 Lumineth (+3 Or et +2 Lumineths si Balance = 0).',
    fullText:
      'Gagnez +2 Or et +1 Lumineth. Si la Balance est sur ÉQUILIBRE (0), gagnez +3 Or et +2 Lumineths à la place (plafonds respectés).',
  },
  {
    defId: 'accord_d_arcadia',
    name: 'Accord d’Arcadia',
    deck: 'equilibre',
    rarity: 'peu_commune',
    copies: 3,
    costGold: 1,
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
    costGold: 1,
    costLumineth: 0,
    balanceShift: 0,
    shortEffect: '0 Blessure lors du prochain combat ce tour ET redresse 1 cube d’Action.',
    fullText:
      'Aucun joueur ne subit de Blessure lors du prochain combat initié ce tour ET vous redressez 1 cube d’Action (0 PA net).',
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
    shortEffect: 'Retirez 1 Blessure, rapprochez la Balance d’1 cran vers 0 ET gagnez +1 Or.',
    fullText:
      'Retirez 1 cube Blessure de votre jauge, déplacez la Balance d’1 cran vers 0 ET gagnez +1 Or.',
  },
  {
    defId: 'don_du_vortex',
    name: 'Don du Vortex',
    deck: 'equilibre',
    rarity: 'rare',
    copies: 1,
    costGold: 0,
    costLumineth: 1,
    balanceShift: 0,
    shortEffect: 'Sacrifiez 1 unité pour piocher 2 cartes gratuites ET redresser 1 Action.',
    fullText:
      'Sacrifiez 1 de vos unités sur la carte (retour en Réserve) pour piocher immédiatement 2 cartes gratuites et redresser 1 cube d’Action (0 PA net).',
  },
  {
    defId: 'cycle_de_kaelimnor',
    name: 'Cycle de Kaelimnor',
    deck: 'equilibre',
    rarity: 'rare',
    copies: 1,
    costGold: 1,
    costLumineth: 0,
    balanceShift: 'invert',
    shortEffect: 'Inverse la Balance (-2 → +2) et +1 Or (+3 Or si Balance = 0).',
    fullText:
      'Inverse la Balance (-2 → +2, +3 → -3, etc.) et vous rapporte +1 Or. Si la Balance est déjà à 0, gagnez +3 Or à la place.',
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

/** Calculates exact purchase cost of a card taking the current Balance (-3..+3) and active World Event into account */
export function getEffectiveCardCost(
  def: CardDef,
  balance: BalanceValue,
  activeEventId?: string | null,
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

  // Global World Event market cost modifiers
  if (activeEventId === 'tempete_d_ether' && def.deck === 'arcanie' && lumineth > 0) {
    lumineth = Math.max(0, lumineth - 1);
    modified = true;
  } else if (activeEventId === 'maree_arcanique' && def.deck === 'arcanie' && gold > 0) {
    gold = Math.max(0, gold - 1);
    modified = true;
  } else if (activeEventId === 'age_des_engrenages' && def.deck === 'parmiologie' && gold > 0) {
    gold = Math.max(0, gold - 1);
    modified = true;
  } else if (activeEventId === 'convergence_astrale' && def.deck === 'equilibre') {
    if (gold > 0) {
      gold = Math.max(0, gold - 1);
      modified = true;
    }
    if (lumineth > 0) {
      lumineth = Math.max(0, lumineth - 1);
      modified = true;
    }
  } else if (activeEventId === 'famine_de_l_ocean_sombre') {
    gold = gold + 1;
    modified = true;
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
