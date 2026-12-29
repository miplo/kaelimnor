import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  EVENT_INTERVAL_TURNS,
  getNextEventTurn,
  WORLD_EVENT_BY_ID,
} from '../data/eventCatalog';
import { BALANCE_EFFECTS, OFFICIAL_ASSETS } from '../data/mapData';
import { MAX_TURNS } from '../engine/gameReducer';
import { BalanceValue, GameState } from '../types/game';

interface BalanceAxisBannerProps {
  state: GameState;
  onInspectEvent?: () => void;
}

/** Exact medallion centers measured on balance-axis-hud.webp (960 x 411 viewBox) */
const MEDALLION_POSITIONS: ReadonlyArray<{
  value: BalanceValue;
  cx: number;
  cy: number;
}> = [
  { value: -3, cx: 86, cy: 210 },
  { value: -2, cx: 218, cy: 210 },
  { value: -1, cx: 348, cy: 210 },
  { value: 0, cx: 480, cy: 210 },
  { value: 1, cx: 611, cy: 210 },
  { value: 2, cx: 741, cy: 210 },
  { value: 3, cx: 873, cy: 210 },
];

function getFactionColor(val: BalanceValue): string {
  if (val < 0) return '#38bdf8';
  if (val > 0) return '#f59e0b';
  return '#14b8a6';
}

export const BalanceAxisBanner: React.FC<BalanceAxisBannerProps> = ({
  state,
  onInspectEvent,
}) => {
  const [hoveredLevel, setHoveredLevel] = useState<BalanceValue | null>(null);

  const displayLevel = hoveredLevel ?? state.balance;
  const displayInfo = BALANCE_EFFECTS[displayLevel];
  const isPreview = hoveredLevel !== null && hoveredLevel !== state.balance;
  const accentColor = getFactionColor(displayLevel);

  const activeEventDef = state.activeEvent
    ? WORLD_EVENT_BY_ID[state.activeEvent.id] ?? null
    : null;
  const nextEventTurn = getNextEventTurn(state.turn, MAX_TURNS);
  const eventCount = state.eventHistory?.length ?? 0;

  return (
    <section
      aria-label="Axe Arcanie et Parmiologie et Évènement mondial"
      className="relative z-20 flex flex-col sm:flex-row items-center gap-3 border-b border-[#a1834f]/35 bg-[#0b1222] px-3 py-2 shrink-0 select-none"
    >
      {/* Official Illustrated Balance Axis (960x411 lightweight WebP) with interactive SVG medallion cursor */}
      <div
        className="relative shrink-0 overflow-hidden rounded border border-[#a1834f]/45 bg-[#080d18] shadow-lg h-[106px] xl:h-[118px] 2xl:h-[132px]"
        style={{ aspectRatio: '960 / 411' }}
      >
        <img
          src={OFFICIAL_ASSETS.balanceAxisHud}
          alt="Axe Arcanie ↔ Parmiologie (-3 à +3)"
          referrerPolicy="no-referrer"
          decoding="async"
          draggable={false}
          className="h-full w-full object-cover"
        />

        <svg
          viewBox="0 0 960 411"
          className="absolute inset-0 h-full w-full"
          role="group"
          aria-label="Curseur interactif de la Balance de -3 à +3"
        >
          <defs>
            <filter id="balCursorGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {MEDALLION_POSITIONS.map(({ value, cx, cy }) => {
            const isActive = state.balance === value;
            const isHovered = hoveredLevel === value;
            const ringColor = getFactionColor(value);

            return (
              <g
                key={value}
                className="cursor-pointer outline-none"
                tabIndex={0}
                role="button"
                aria-label={`Palier ${value > 0 ? `+${value}` : value} : ${BALANCE_EFFECTS[value].title}${isActive ? ' (actif)' : ''}`}
                onMouseEnter={() => setHoveredLevel(value)}
                onMouseLeave={() => setHoveredLevel(null)}
                onFocus={() => setHoveredLevel(value)}
                onBlur={() => setHoveredLevel(null)}
              >
                {!isActive && !isHovered && (
                  <circle cx={cx} cy={cy} r={60} fill="#060b16" fillOpacity={0.34} />
                )}

                {isHovered && !isActive && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={65}
                    fill="none"
                    stroke="#f3ead8"
                    strokeWidth={3.5}
                    strokeDasharray="10 6"
                  />
                )}

                {isActive && (
                  <g filter="url(#balCursorGlow)">
                    <circle
                      cx={cx}
                      cy={cy}
                      r={68}
                      fill="none"
                      stroke={ringColor}
                      strokeOpacity={0.45}
                      strokeWidth={9}
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={63}
                      fill="none"
                      stroke="#fef08a"
                      strokeWidth={4.5}
                    />
                    <polygon
                      points={`${cx},${cy - 67} ${cx - 17},${cy - 92} ${cx + 17},${cy - 92}`}
                      fill="#fef08a"
                      stroke="#090f1d"
                      strokeWidth={3}
                    />
                    <polygon
                      points={`${cx},${cy + 109} ${cx - 13},${cy + 129} ${cx + 13},${cy + 129}`}
                      fill={ringColor}
                      stroke="#090f1d"
                      strokeWidth={2.5}
                    />
                  </g>
                )}

                <circle cx={cx} cy={cy} r={68} fill="transparent" />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Active / Hovered Tier Global Effect Readout */}
      <div className="flex-1 min-w-0 flex flex-col justify-center self-stretch py-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span
              className="font-mono-num text-sm xl:text-base font-bold shrink-0"
              style={{ color: accentColor }}
            >
              {displayLevel > 0 ? `+${displayLevel}` : displayLevel}
            </span>
            <h2
              className="font-display text-sm xl:text-[15px] font-bold tracking-wide truncate"
              style={{ color: accentColor }}
            >
              {displayInfo.title}
            </h2>
          </div>
          <span className="text-[11px] text-[#94a3b8] whitespace-nowrap shrink-0">
            {isPreview ? 'Aperçu du palier' : 'Balance active'}
          </span>
        </div>

        <ul className="mt-1 space-y-0.5 text-xs leading-snug text-[#e2e8f0]">
          {displayInfo.effects.map((eff, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: accentColor }}
                aria-hidden="true"
              />
              <span>{eff}</span>
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-1 text-[10.5px] text-[#94a3b8]">
          Survolez un médaillon sur l’axe pour consulter son palier.
        </div>
      </div>

      {/* Clearly Visible Active World Event Panel (triggered every 4 turns starting at Turn 2: Tours 2, 6, 10, 14, 18) */}
      <button
        type="button"
        onClick={() => activeEventDef && onInspectEvent?.()}
        disabled={!activeEventDef}
        title={
          activeEventDef
            ? `Évènement actif : ${activeEventDef.name} — Cliquer pour afficher les détails`
            : `Un évènement aléatoire global survient dès le Tour 2 puis tous les ${EVENT_INTERVAL_TURNS} tours (Tours 2, 6, 10, 14, 18)`
        }
        className={`w-full sm:w-[238px] xl:w-[272px] self-stretch shrink-0 rounded-md border px-3 py-2 text-left flex flex-col justify-between transition-colors ${
          activeEventDef
            ? 'bg-[#121c33] hover:bg-[#172544] cursor-pointer shadow-md'
            : 'border-[#a1834f]/30 bg-[#0d1527]/90 cursor-default'
        }`}
        style={
          activeEventDef
            ? {
                borderColor: `${activeEventDef.accentColor}99`,
                boxShadow: `0 0 18px ${activeEventDef.accentColor}1f`,
              }
            : undefined
        }
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#e8d5a8]">
            <Sparkles
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: activeEventDef?.accentColor ?? '#a1834f' }}
            />
            <span>Évènement mondial</span>
          </span>
          <span className="font-mono-num text-[10px] text-[#94a3b8] whitespace-nowrap">
            {activeEventDef
              ? `Tour ${state.activeEvent?.triggeredTurn} (${eventCount}/5)`
              : nextEventTurn
                ? `Tour ${nextEventTurn}`
                : '0/5'}
          </span>
        </div>

        {activeEventDef ? (
          <div className="mt-1 space-y-0.5 min-w-0">
            <div
              className="font-display text-xs xl:text-[13px] font-bold truncate"
              style={{ color: activeEventDef.accentColor }}
            >
              {activeEventDef.name}
            </div>
            <div className="text-[11px] leading-snug text-[#f3ead8] line-clamp-2">
              {activeEventDef.ongoingEffect}
            </div>
          </div>
        ) : (
          <div className="mt-1 space-y-0.5">
            <div className="font-display text-xs font-semibold text-[#cbd5e1]">
              Aucun évènement actif
            </div>
            <div className="text-[11px] leading-snug text-[#94a3b8]">
              {nextEventTurn
                ? `Prochain évènement aléatoire au Tour ${nextEventTurn} (puis tous les ${EVENT_INTERVAL_TURNS} tours).`
                : 'Aucun autre évènement prévu.'}
            </div>
          </div>
        )}

        <div className="mt-1 flex items-center justify-between text-[10px] text-[#94a3b8]">
          <span>
            {nextEventTurn && activeEventDef
              ? `Prochain : Tour ${nextEventTurn}`
              : activeEventDef
                ? 'Dernier évènement'
                : 'Pool de 20 cartes'}
          </span>
          {activeEventDef && (
            <span className="font-medium text-[#e8d5a8]">Voir détails →</span>
          )}
        </div>
      </button>
    </section>
  );
};

