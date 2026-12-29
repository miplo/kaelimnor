import React, { useRef } from 'react';
import { Coins, Gem, Search } from 'lucide-react';
import {
  DECK_INITIAL_SIZE,
  DECK_META,
  formatBalanceShift,
} from '../data/cardCatalog';
import { isFreeActionCard } from '../engine/gameReducer';
import { CardDef } from '../types/game';
import { useCardZoom } from './CardZoomContext';

interface EffectiveCost {
  gold: number;
  lumineth: number;
  modified: boolean;
}

interface KaelimnorCardProps {
  def: CardDef;
  variant: 'market' | 'hand';
  /** Market-only props */
  deckCount?: number;
  isScryLocked?: boolean;
  effCost?: EffectiveCost;
  canBuy?: boolean;
  onBuy?: () => void;
  /** Hand-only props */
  playable?: boolean;
  conditionNote?: string | null;
  onPlay?: () => void;
}

const RARITY_LABEL: Record<CardDef['rarity'], string> = {
  commune: 'Commune',
  peu_commune: 'Peu commune',
  rare: 'Rare',
};

const RARITY_COLOR: Record<CardDef['rarity'], string> = {
  commune: '#cbd5e1',
  peu_commune: '#7dd3fc',
  rare: '#fbbf24',
};

export const KaelimnorCard: React.FC<KaelimnorCardProps> = ({
  def,
  variant,
  deckCount,
  isScryLocked,
  effCost,
  canBuy = false,
  onBuy,
  playable = false,
  conditionNote,
  onPlay,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const { openCardZoom } = useCardZoom();
  const meta = DECK_META[def.deck];
  const artwork = def.artImage ?? meta.cardBack;
  const balanceText = formatBalanceShift(def.balanceShift);
  const isFreeAction = isFreeActionCard(def.defId);

  const handleInspect = (e: React.MouseEvent) => {
    e.stopPropagation();
    const rect = cardRef.current?.getBoundingClientRect();
    const originRect = rect
      ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      : {
          left: window.innerWidth / 2 - 90,
          top: window.innerHeight / 2 - 135,
          width: 180,
          height: 270,
        };
    openCardZoom({
      def,
      originRect,
      effCost,
      conditionNote,
    });
  };

  const isHandDisabled = variant === 'hand' && !playable;

  const cardInner = (
    <>
      {/* Full-bleed optimized WebP faction card artwork (480x720, 2:3) */}
      <img
        src={artwork}
        alt={`Illustration ${meta.name} — ${def.name}`}
        referrerPolicy="no-referrer"
        decoding="async"
        draggable={false}
        className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-transform duration-200 ${
          isHandDisabled ? 'opacity-45' : 'group-hover:scale-[1.03]'
        }`}
      />

      {/* Measured contrast scrims: dark top & bottom bands, clear luminous window over the central crest */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(6,10,20,0.92) 0%, rgba(6,10,20,0.62) 24%, rgba(6,10,20,0.14) 44%, rgba(6,10,20,0.22) 56%, rgba(6,10,20,0.88) 72%, rgba(6,10,20,0.97) 100%)',
        }}
      />

      {/* Card Content Overlay */}
      <div
        className={`relative z-10 flex h-full flex-col justify-between p-2.5 ${
          isHandDisabled ? 'opacity-50' : ''
        }`}
      >
        {/* TOP HEADER: Deck / Rarity + Balance Shift + Title */}
        <div>
          <div className="flex items-center justify-between gap-1 text-[10px] leading-none">
            <span className="truncate font-medium" style={{ color: meta.accentColor }}>
              {meta.name.split(' ')[0]}
              <span className="text-[#94a3b8]"> · </span>
              <span style={{ color: RARITY_COLOR[def.rarity] }}>{RARITY_LABEL[def.rarity]}</span>
            </span>
            <span
              className="font-mono-num text-[11px] font-bold shrink-0"
              style={{ color: meta.accentColor }}
              title={`Décalage sur la Balance : ${balanceText}`}
            >
              {balanceText}
            </span>
          </div>

          <h3 className="mt-1 font-display text-[13px] xl:text-[13.5px] font-bold leading-tight text-[#fef9ee] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
            {def.name}
          </h3>

          {variant === 'market' && typeof deckCount === 'number' && (
            <div className="mt-0.5 flex items-center justify-between text-[10px] text-[#cbd5e1]/90 font-mono-num">
              <span>
                {deckCount}/{DECK_INITIAL_SIZE} cartes
              </span>
              {isScryLocked && <span className="text-[#2dd4bf] font-sans">Prêtresse</span>}
            </div>
          )}
        </div>

        {/* CENTRAL WINDOW: keeps the glowing faction emblem unobstructed */}
        <div className="min-h-[62px] xl:min-h-[76px] 2xl:min-h-[96px] flex-1" aria-hidden="true" />

        {/* BOTTOM READOUT: Full Effect + Live Synergy + Cost / CTA */}
        <div>
          <p className="text-[11px] xl:text-[11.5px] leading-[1.32] text-[#f1f5f9] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            {def.shortEffect}
          </p>

          {variant === 'hand' && conditionNote && (
            <div className="mt-1 text-[10px] font-medium text-[#fde68a] truncate">
              {conditionNote}
            </div>
          )}

          {/* Footer Bar */}
          {variant === 'market' && effCost ? (
            <div className="mt-1.5 flex items-center justify-between gap-1.5 border-t border-[#a1834f]/35 pt-1.5">
              <div className="flex items-center gap-1.5 font-mono-num text-xs font-bold">
                {(effCost.gold > 0 || (effCost.gold === 0 && effCost.lumineth === 0)) && (
                  <span className="flex items-center gap-0.5 text-[#fbbf24]">
                    <Coins className="h-3.5 w-3.5 shrink-0" />
                    {effCost.gold}
                  </span>
                )}
                {effCost.lumineth > 0 && (
                  <span className="flex items-center gap-0.5 text-[#38bdf8]">
                    <Gem className="h-3.5 w-3.5 shrink-0" />
                    {effCost.lumineth}
                  </span>
                )}
                {effCost.modified && (
                  <span className="text-[9.5px] font-normal text-[#2dd4bf]">(Bal.)</span>
                )}
              </div>

              <button
                type="button"
                disabled={!canBuy}
                onClick={(e) => {
                  e.stopPropagation();
                  onBuy?.();
                }}
                className="rounded border border-[#d97706]/70 bg-[#d97706] hover:bg-[#f59e0b] px-2.5 py-1 text-[11px] font-bold text-[#1a0f04] shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-35 disabled:bg-[#232c40] disabled:text-[#94a3b8] disabled:border-[#a1834f]/30 disabled:cursor-not-allowed"
              >
                Acheter
              </button>
            </div>
          ) : (
            <div className="mt-1.5 flex items-center justify-between gap-1.5 border-t border-[#a1834f]/35 pt-1.5 text-[11px]">
              <span
                className={`font-mono-num text-[10.5px] ${
                  isFreeAction ? 'text-[#2dd4bf] font-semibold' : 'text-[#cbd5e1]'
                }`}
              >
                {isFreeAction ? '0 PA' : '1 PA'}
              </span>
              <span className="font-bold text-[#fbbf24] group-hover:text-[#fef08a] whitespace-nowrap">
                Jouer la carte
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Magnifying Glass Overlay Button (always interactive, opens animated fullscreen modal) */}
      <button
        type="button"
        onClick={handleInspect}
        aria-label={`Agrandir la carte ${def.name}`}
        title="Inspecter la carte en plein écran"
        className="absolute right-2 top-[56px] z-20 flex h-7 w-7 items-center justify-center rounded-full border border-[#e8d5a8]/45 bg-[#090f1d]/80 text-[#e8d5a8] shadow-md backdrop-blur-xs transition-all duration-150 hover:scale-110 hover:border-[#fbbf24] hover:bg-[#1a2234] hover:text-[#fef08a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fbbf24] cursor-pointer"
      >
        <Search className="h-3.5 w-3.5" />
      </button>
    </>
  );

  if (variant === 'hand') {
    return (
      <div
        ref={cardRef}
        role="button"
        tabIndex={playable ? 0 : -1}
        aria-disabled={!playable}
        onClick={() => {
          if (playable) onPlay?.();
        }}
        onKeyDown={(e) => {
          if (playable && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onPlay?.();
          }
        }}
        title={def.fullText}
        className={`group relative flex flex-col overflow-hidden rounded-lg border-2 bg-[#0a0f1c] text-left shadow-lg transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fbbf24] min-h-[234px] xl:min-h-[252px] 2xl:min-h-[276px] ${
          playable ? 'hover:-translate-y-0.5 cursor-pointer' : 'cursor-not-allowed'
        }`}
        style={{ borderColor: meta.borderColor }}
      >
        {cardInner}
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      title={def.fullText}
      className="group relative flex flex-col overflow-hidden rounded-lg border-2 bg-[#0a0f1c] shadow-lg transition-transform duration-150 hover:-translate-y-0.5 min-h-[238px] xl:min-h-[258px] 2xl:min-h-[286px]"
      style={{ borderColor: meta.borderColor }}
    >
      {cardInner}
    </div>
  );
};
