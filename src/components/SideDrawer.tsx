import React, { useState } from 'react';
import {
  ChevronRight,
  Coins,
  Crown,
  Gem,
  ScrollText,
  ShoppingBag,
  TowerControl,
} from 'lucide-react';
import {
  CARD_DEF_BY_ID,
  DECK_INITIAL_SIZE,
  DECK_META,
  formatBalanceShift,
  getEffectiveCardCost,
} from '../data/cardCatalog';
import {
  AI_PERSONALITY_META,
  countEmptyDecks,
  countInfluenceOnMap,
  countWatchtowersOnMap,
  getMaxInfluence,
  MAX_TURNS,
} from '../engine/gameReducer';
import { DeckType, GameState, PlayerId } from '../types/game';

interface SideDrawerProps {
  state: GameState;
  onBuyCard: (deck: DeckType) => void;
}

const DECK_ORDER: DeckType[] = ['arcanie', 'parmiologie', 'equilibre'];

export const SideDrawer: React.FC<SideDrawerProps> = ({ state, onBuyCard }) => {
  const [tab, setTab] = useState<'market' | 'log'>('market');
  const [collapsed, setCollapsed] = useState(false);

  const activePlayer = state.players[state.activePlayer];
  const opponentIds: PlayerId[] = state.playerOrder.filter((id) => id !== state.activePlayer);
  const maxInf = getMaxInfluence(state);

  const canAct =
    state.phase === 'actions' && !activePlayer.isAI && !state.pendingPrompt;
  const emptyDecks = countEmptyDecks(state.decks);

  if (collapsed) {
    return (
      <aside className="flex flex-col items-center border-l border-[#a1834f]/30 bg-[#0d1424] py-3 px-1.5 gap-3 shrink-0">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title="Ouvrir le Marché & Journal"
          className="flex h-8 w-8 items-center justify-center rounded border border-[#a1834f]/35 bg-[#1a2234] text-[#f3ead8] hover:border-[#d97706] cursor-pointer"
        >
          <ShoppingBag className="h-4 w-4 text-[#d97706]" />
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('log');
            setCollapsed(false);
          }}
          title="Journal de partie"
          className="flex h-8 w-8 items-center justify-center rounded border border-[#a1834f]/35 bg-[#1a2234] text-[#cbd5e1] hover:border-[#38bdf8] cursor-pointer"
        >
          <ScrollText className="h-4 w-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside className="flex flex-col w-[320px] xl:w-[348px] border-l border-[#a1834f]/30 bg-[#0d1424] shrink-0 overflow-hidden">
      {/* Opponents Compact Summary Bar (1 to 3 opponents) */}
      <div className="border-b border-[#a1834f]/25 bg-[#0a101d] px-3.5 py-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#94a3b8]">
            {opponentIds.length > 1 ? `Adversaires (${opponentIds.length})` : 'Adversaire'}
          </span>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Réduire le panneau latéral"
            className="text-[#94a3b8] hover:text-[#f3ead8] cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          {opponentIds.map((oppId) => {
            const opp = state.players[oppId];
            return (
              <div
                key={oppId}
                className="border-t border-[#a1834f]/15 pt-1.5 first:border-t-0 first:pt-0"
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span
                    className="flex items-center gap-1.5 font-display text-xs font-bold truncate"
                    style={{ color: opp.color }}
                  >
                    <svg width="9" height="9" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
                      {oppId === 'p1' ? (
                        <polygon points="5,0 10,5 5,10 0,5" fill={opp.color} />
                      ) : oppId === 'p2' ? (
                        <polygon points="5,0 9.5,2.5 9.5,7.5 5,10 0.5,7.5 0.5,2.5" fill={opp.color} />
                      ) : oppId === 'p3' ? (
                        <polygon points="1,1 9,1 9,5.5 5,10 1,5.5" fill={opp.color} />
                      ) : (
                        <rect x="1" y="1" width="8" height="8" rx="1.5" fill={opp.color} />
                      )}
                    </svg>
                    <span className="truncate">{opp.name}</span>
                  </span>
                  {opp.isAI && (
                    <span
                      className="text-[10px] text-[#94a3b8] shrink-0 whitespace-nowrap"
                      title={
                        opp.aiPersonality
                          ? `Profil IA : ${AI_PERSONALITY_META[opp.aiPersonality].shortDesc}`
                          : 'Adversaire automatisé'
                      }
                    >
                      IA{opp.aiPersonality ? ` · ${AI_PERSONALITY_META[opp.aiPersonality].label}` : ''}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#cbd5e1] font-mono-num">
                  <span title="Cubes d’Influence posés">
                    <Crown className="inline h-3 w-3 text-[#d97706] mr-0.5" />
                    {countInfluenceOnMap(state, oppId)}/{maxInf}
                  </span>
                  <span title="Or en réserve">
                    <Coins className="inline h-3 w-3 text-[#fbbf24] mr-0.5" />
                    {opp.gold}/6
                  </span>
                  <span title="Lumineths en réserve">
                    <Gem className="inline h-3 w-3 text-[#38bdf8] mr-0.5" />
                    {opp.lumineths}/7
                  </span>
                  <span title="Blessures">
                    Bl. {opp.wounds}/3
                  </span>
                  <span title="Cartes en main">
                    M. {opp.hand.length}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Segmented Control Tabs: Marché vs Journal */}
      <div className="flex items-center gap-1 border-b border-[#a1834f]/25 bg-[#101829] p-1.5">
        <button
          type="button"
          onClick={() => setTab('market')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            tab === 'market'
              ? 'bg-[#222c42] text-[#f3ead8] shadow-sm'
              : 'text-[#94a3b8] hover:text-[#f3ead8]'
          }`}
        >
          <ShoppingBag className="h-3.5 w-3.5 text-[#d97706]" />
          <span>Marché (3 Pioches)</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('log')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            tab === 'log'
              ? 'bg-[#222c42] text-[#f3ead8] shadow-sm'
              : 'text-[#94a3b8] hover:text-[#f3ead8]'
          }`}
        >
          <ScrollText className="h-3.5 w-3.5 text-[#38bdf8]" />
          <span>Journal ({state.log.length})</span>
        </button>
      </div>

      {/* Tab Body */}
      {tab === 'market' ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Deck Exhaustion & Watchtower Pool quiet readout */}
          <div className="flex items-center justify-between text-[11px] text-[#94a3b8] px-0.5">
            <span>
              Pioches vides :{' '}
              <strong className={`font-mono-num ${emptyDecks >= 1 ? 'text-[#fb7185]' : 'text-[#e8d5a8]'}`}>
                {emptyDecks} / 2
              </strong>
            </span>
            <span className="flex items-center gap-1">
              <TowerControl className="h-3 w-3 text-[#d97706]" />
              Tours : <strong className="font-mono-num text-[#e8d5a8]">{state.watchtowerPool}/6</strong>
            </span>
          </div>
          <div className="text-[10.5px] text-[#94a3b8] px-0.5">
            Offre du Marché renouvelée à chaque tour · 1 Action + coût
          </div>

          {/* 3 Decks */}
          {DECK_ORDER.map((deckKey) => {
            const meta = DECK_META[deckKey];
            const deckCards = state.decks[deckKey];
            const topCard = deckCards[0];
            const def = topCard ? CARD_DEF_BY_ID[topCard.defId] : null;
            const effCost = def
              ? getEffectiveCardCost(def, state.balance, state.activeEvent?.id)
              : null;
            const isScryLocked = Boolean(state.scryLockedDecks?.[deckKey]);

            const canAfford =
              Boolean(canAct && def && effCost && activePlayer.actionCubes >= 1) &&
              activePlayer.gold >= (effCost?.gold ?? 99) &&
              activePlayer.lumineths >= (effCost?.lumineth ?? 99);

            return (
              <div
                key={deckKey}
                className="rounded-md border bg-[#141c2e] p-2.5 transition-colors"
                style={{ borderColor: meta.borderColor }}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="font-display text-xs font-bold tracking-wide"
                      style={{ color: meta.accentColor }}
                    >
                      {meta.name}
                    </span>
                    {isScryLocked && (
                      <span className="text-[10px] text-[#2dd4bf]">· Prêtresse</span>
                    )}
                  </div>
                  <span className="font-mono-num text-[11px] text-[#94a3b8] shrink-0">
                    {deckCards.length} / {DECK_INITIAL_SIZE} cartes
                  </span>
                </div>

                {def && effCost ? (
                  <div className="flex gap-2.5 items-stretch">
                    {/* Official Deck Card Back Thumbnail */}
                    <div className="w-[54px] shrink-0 overflow-hidden rounded border border-[#a1834f]/40 bg-[#0b1120]">
                      <img
                        src={def.artImage ?? meta.cardBack}
                        alt={`Dos de carte ${meta.name}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>

                    {/* Top Card Info + Purchase CTA */}
                    <div className="flex-1 flex flex-col justify-between min-w-0">
                      <div>
                        <div className="flex items-baseline justify-between gap-1.5">
                          <span className="font-display text-xs font-bold text-[#f3ead8] truncate">
                            {def.name}
                          </span>
                          <span
                            className="font-mono-num text-[11px] font-semibold shrink-0"
                            style={{ color: meta.accentColor }}
                          >
                            Bal. {formatBalanceShift(def.balanceShift)}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#94a3b8] mt-0.5">
                          {def.rarity === 'commune'
                            ? 'Commune'
                            : def.rarity === 'peu_commune'
                              ? 'Peu commune'
                              : 'Rare'}
                          {def.isPersistent ? ' · Effet actif' : ''}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-[#cbd5e1]">
                          {def.shortEffect}
                        </p>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2">
                        {/* Dynamic Cost Display */}
                        <div className="flex items-center gap-2 font-mono-num text-xs font-semibold">
                          {(effCost.gold > 0 || (effCost.gold === 0 && effCost.lumineth === 0)) && (
                            <span className="flex items-center gap-0.5 text-[#fbbf24]">
                              <Coins className="h-3 w-3" />
                              {effCost.gold}
                            </span>
                          )}
                          {effCost.lumineth > 0 && (
                            <span className="flex items-center gap-0.5 text-[#38bdf8]">
                              <Gem className="h-3 w-3" />
                              {effCost.lumineth}
                            </span>
                          )}
                          {effCost.modified && (
                            <span className="text-[10px] font-normal text-[#2dd4bf]">
                              (Bal.)
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => onBuyCard(deckKey)}
                          className="rounded border border-[#a1834f]/50 bg-[#232c40] hover:bg-[#d97706] hover:text-[#1a0f04] hover:border-[#d97706] px-2.5 py-1 text-[11px] font-semibold text-[#f3ead8] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                        >
                          Acheter
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded border border-dashed border-[#fb7185]/35 bg-[#0b1120]/60 py-4 text-center text-xs text-[#fda4af]">
                    Pioche épuisée (0 carte)
                  </div>
                )}
              </div>
            );
          })}

          {/* Score / Tiebreaker Mini Summary */}
          <div className="rounded border border-[#a1834f]/20 bg-[#0b1120]/70 p-2.5 text-[11px] text-[#94a3b8]">
            <div className="font-display text-[11px] font-semibold text-[#e8d5a8] mb-1">
              Départage (Tour {MAX_TURNS} ou 2 pioches vides)
            </div>
            <div>
              Influence → Lumineths → Or → Tours (
              {state.playerOrder.map((pid, idx) => (
                <React.Fragment key={pid}>
                  {idx > 0 && ' · '}
                  <span style={{ color: state.players[pid].color }} className="font-mono-num">
                    {countWatchtowersOnMap(state, pid)}
                  </span>
                </React.Fragment>
              ))}
              )
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {state.log.map((entry) => {
            const pColor =
              entry.playerId === 'system'
                ? '#e8d5a8'
                : state.players[entry.playerId].color;

            return (
              <div
                key={entry.id}
                className="border-b border-[#a1834f]/15 pb-2 last:border-b-0 text-xs"
              >
                <div className="flex items-center justify-between text-[10.5px] text-[#94a3b8] mb-0.5">
                  <span className="font-mono-num">Tour {entry.turn}</span>
                  <span style={{ color: pColor }} className="font-medium">
                    {entry.category === 'combat'
                      ? 'Combat'
                      : entry.category === 'breach'
                        ? 'Brèche'
                        : entry.category === 'balance'
                          ? 'Balance'
                          : entry.category === 'card'
                            ? 'Carte'
                            : entry.category === 'move'
                              ? 'Déplacement'
                              : entry.category === 'economy'
                                ? 'Commandement'
                                : 'Chronique'}
                  </span>
                </div>
                <p className="text-[#e2e8f0] leading-snug">{entry.message}</p>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
};
