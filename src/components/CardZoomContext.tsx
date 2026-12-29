import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Coins, Gem, Sparkles, X } from 'lucide-react';
import { DECK_META, formatBalanceShift } from '../data/cardCatalog';
import { isFreeActionCard } from '../engine/gameReducer';
import { CardDef } from '../types/game';
import { sfx } from '../utils/sound';

export interface ZoomedCardPayload {
  def: CardDef;
  originRect: { left: number; top: number; width: number; height: number };
  effCost?: { gold: number; lumineth: number; modified: boolean };
  conditionNote?: string | null;
}

interface CardZoomContextValue {
  openCardZoom: (payload: ZoomedCardPayload) => void;
  closeCardZoom: () => void;
}

const CardZoomContext = createContext<CardZoomContextValue>({
  openCardZoom: () => {},
  closeCardZoom: () => {},
});

export function useCardZoom(): CardZoomContextValue {
  return useContext(CardZoomContext);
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

const CLOSE_DURATION_MS = 270;

export const CardZoomProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [payload, setPayload] = useState<ZoomedCardPayload | null>(null);
  const [animPhase, setAnimPhase] = useState<'entering' | 'open' | 'closing'>('entering');
  const closeTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const closeCardZoom = useCallback(() => {
    setPayload((current) => {
      if (!current) return null;
      sfx.click();
      setAnimPhase('closing');
      clearTimers();
      closeTimerRef.current = window.setTimeout(() => {
        setPayload(null);
        setAnimPhase('entering');
      }, CLOSE_DURATION_MS);
      return current;
    });
  }, [clearTimers]);

  const openCardZoom = useCallback(
    (next: ZoomedCardPayload) => {
      clearTimers();
      sfx.card();
      setPayload(next);
      setAnimPhase('entering');
      // Double rAF guarantees the browser paints the initial FLIP origin transform before animating to fullscreen
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = window.requestAnimationFrame(() => {
          setAnimPhase('open');
        });
      });
    },
    [clearTimers],
  );

  // Close cleanly on Escape key
  useEffect(() => {
    if (!payload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeCardZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [payload, closeCardZoom]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const ctxValue = useMemo(
    () => ({ openCardZoom, closeCardZoom }),
    [openCardZoom, closeCardZoom],
  );

  // Compute exact FLIP geometry from the clicked card's viewport rect to the centered fullscreen card
  const modalGeometry = useMemo(() => {
    if (!payload || typeof window === 'undefined') return null;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const targetHeight = Math.min(Math.round(vh * 0.8), 640);
    const targetWidth = Math.min(Math.round(vw * 0.88), Math.round((targetHeight * 2) / 3));
    const finalHeight = Math.round((targetWidth * 3) / 2);

    const originCenterX = payload.originRect.left + payload.originRect.width / 2;
    const originCenterY = payload.originRect.top + payload.originRect.height / 2;
    const dx = originCenterX - vw / 2;
    const dy = originCenterY - vh / 2;
    const scaleX = payload.originRect.width / Math.max(1, targetWidth);
    const scaleY = payload.originRect.height / Math.max(1, finalHeight);
    const scale = Math.max(0.18, Math.min(scaleX, scaleY));

    return { targetWidth, targetHeight: finalHeight, dx, dy, scale };
  }, [payload]);

  return (
    <CardZoomContext.Provider value={ctxValue}>
      {children}

      {payload && modalGeometry && (() => {
        const { def, effCost, conditionNote } = payload;
        const meta = DECK_META[def.deck];
        const artwork = def.artImage ?? meta.cardBack;
        const balanceText = formatBalanceShift(def.balanceShift);
        const isFree = isFreeActionCard(def.defId);
        const displayGold = effCost ? effCost.gold : def.costGold;
        const displayLum = effCost ? effCost.lumineth : def.costLumineth;
        const isOpen = animPhase === 'open';

        const cardTransform = isOpen
          ? 'translate3d(0px, 0px, 0px) scale(1) rotateY(0deg)'
          : `translate3d(${modalGeometry.dx}px, ${modalGeometry.dy}px, 0px) scale(${modalGeometry.scale}) rotateY(${animPhase === 'entering' ? '-10deg' : '0deg'})`;

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Aperçu plein écran : ${def.name}`}
            onClick={closeCardZoom}
            className="fixed inset-0 z-[80] flex flex-col items-center justify-center p-4"
            style={{
              backgroundColor: isOpen ? 'rgba(4, 8, 18, 0.84)' : 'rgba(4, 8, 18, 0)',
              backdropFilter: isOpen ? 'blur(8px)' : 'blur(0px)',
              transition: isOpen
                ? 'background-color 320ms ease, backdrop-filter 320ms ease'
                : `background-color ${CLOSE_DURATION_MS}ms ease, backdrop-filter ${CLOSE_DURATION_MS}ms ease`,
              perspective: '1200px',
            }}
          >
            {/* Floating Close Button (top-right of screen) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                closeCardZoom();
              }}
              aria-label="Fermer l’aperçu de la carte"
              title="Fermer (Échap)"
              className="fixed right-5 top-5 z-[90] flex h-11 w-11 items-center justify-center rounded-full border border-[#a1834f]/60 bg-[#0f172a]/90 text-[#f3ead8] shadow-2xl hover:border-[#fbbf24] hover:bg-[#1e293b] hover:text-white cursor-pointer"
              style={{
                opacity: isOpen ? 1 : 0,
                transform: isOpen ? 'scale(1)' : 'scale(0.8)',
                transition: 'opacity 220ms ease, transform 220ms ease, border-color 150ms ease',
              }}
            >
              <X className="h-5 w-5" />
            </button>

            {/* Animated FLIP Fullscreen Card */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex flex-col overflow-hidden rounded-2xl border-2 bg-[#0a0f1c] select-none will-change-transform"
              style={{
                width: `${modalGeometry.targetWidth}px`,
                height: `${modalGeometry.targetHeight}px`,
                borderColor: meta.accentColor,
                boxShadow: isOpen
                  ? `0 28px 90px rgba(0, 0, 0, 0.85), 0 0 42px ${meta.accentColor}44`
                  : '0 10px 30px rgba(0, 0, 0, 0.5)',
                transform: cardTransform,
                opacity: animPhase === 'closing' ? 0.35 : 1,
                transition: isOpen
                  ? 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 380ms ease, opacity 220ms ease'
                  : `transform ${CLOSE_DURATION_MS}ms cubic-bezier(0.4, 0, 0.2, 1), box-shadow ${CLOSE_DURATION_MS}ms ease, opacity ${CLOSE_DURATION_MS}ms ease`,
              }}
            >
              {/* Full-bleed Card Artwork */}
              <img
                src={artwork}
                alt={`Illustration ${meta.name} — ${def.name}`}
                referrerPolicy="no-referrer"
                draggable={false}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
              />

              {/* Rich Contrast Scrims */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(6,10,20,0.92) 0%, rgba(6,10,20,0.62) 22%, rgba(6,10,20,0.12) 42%, rgba(6,10,20,0.18) 54%, rgba(6,10,20,0.88) 68%, rgba(6,10,20,0.98) 100%)',
                }}
              />

              {/* Inline Close Icon inside top-right corner of card */}
              <button
                type="button"
                onClick={closeCardZoom}
                aria-label="Renvoyer la carte à sa place"
                title="Renvoyer la carte à sa place (Échap)"
                className="absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-[#f3ead8]/25 bg-[#060b16]/75 text-[#cbd5e1] hover:border-[#fbbf24] hover:bg-[#1e293b] hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              {/* Card Fullscreen Content */}
              <div className="relative z-10 flex h-full flex-col justify-between p-6">
                {/* Top Header */}
                <div className="pr-9">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold tracking-wide" style={{ color: meta.accentColor }}>
                      {meta.name}
                      <span className="text-[#94a3b8]"> · </span>
                      <span style={{ color: RARITY_COLOR[def.rarity] }}>
                        {RARITY_LABEL[def.rarity]}
                      </span>
                    </span>
                    <span
                      className="rounded border px-2 py-0.5 font-mono-num text-xs font-bold shrink-0"
                      style={{
                        color: meta.accentColor,
                        borderColor: `${meta.accentColor}66`,
                        backgroundColor: 'rgba(6, 10, 20, 0.72)',
                      }}
                    >
                      Balance {balanceText}
                    </span>
                  </div>

                  <h2 className="mt-2 font-display text-2xl sm:text-[26px] font-bold leading-tight text-[#fef9ee] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                    {def.name}
                  </h2>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded bg-[#0f172a]/85 border border-[#a1834f]/40 px-2 py-0.5 font-mono-num text-[#e2e8f0]">
                      {isFree ? '0 PA (Action gratuite)' : '1 PA à jouer'}
                    </span>
                    {def.isPersistent && (
                      <span className="rounded bg-[#0c4a6e]/70 border border-[#38bdf8]/45 px-2 py-0.5 text-[#bae6fd] flex items-center gap-1">
                        <Sparkles className="h-3 w-3" />
                        Effet persistant
                      </span>
                    )}
                    <span className="text-[#94a3b8] font-mono-num">
                      ×{def.copies} dans la pioche
                    </span>
                  </div>
                </div>

                {/* Central Artwork Showcase Window */}
                <div className="flex-1 min-h-[120px]" aria-hidden="true" />

                {/* Bottom Full Description & Cost Bar */}
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#a1834f]/40 bg-[#070c18]/88 p-4 shadow-inner">
                    <p className="text-sm sm:text-[15px] leading-relaxed text-[#f8fafc]">
                      {def.fullText}
                    </p>
                    {conditionNote && (
                      <div className="mt-2.5 border-t border-[#a1834f]/25 pt-2 text-xs font-semibold text-[#fde68a]">
                        État actuel : {conditionNote}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-[#a1834f]/40 pt-3">
                    <div className="flex items-center gap-3 font-mono-num text-sm font-bold">
                      <span className="text-xs font-sans font-normal text-[#94a3b8]">
                        Coût d’achat :
                      </span>
                      {(displayGold > 0 || (displayGold === 0 && displayLum === 0)) && (
                        <span className="flex items-center gap-1 text-[#fbbf24]">
                          <Coins className="h-4 w-4 shrink-0" />
                          {displayGold} Or
                        </span>
                      )}
                      {displayLum > 0 && (
                        <span className="flex items-center gap-1 text-[#38bdf8]">
                          <Gem className="h-4 w-4 shrink-0" />
                          {displayLum} Lum.
                        </span>
                      )}
                      {effCost?.modified && (
                        <span className="text-xs font-sans font-medium text-[#2dd4bf]">
                          (Modifié par Balance)
                        </span>
                      )}
                    </div>

                    <span className="text-[11px] text-[#94a3b8]">
                      Échap ou ✕ pour fermer
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </CardZoomContext.Provider>
  );
};
