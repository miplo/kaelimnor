import React, { useState } from 'react';
import { BALANCE_EFFECTS, OFFICIAL_ASSETS } from '../data/mapData';
import { BalanceValue, GameState } from '../types/game';

interface BalanceAxisBannerProps {
  state: GameState;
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

export const BalanceAxisBanner: React.FC<BalanceAxisBannerProps> = ({ state }) => {
  const [hoveredLevel, setHoveredLevel] = useState<BalanceValue | null>(null);

  const displayLevel = hoveredLevel ?? state.balance;
  const displayInfo = BALANCE_EFFECTS[displayLevel];
  const isPreview = hoveredLevel !== null && hoveredLevel !== state.balance;
  const accentColor = getFactionColor(displayLevel);

  return (
    <section
      aria-label="Axe Arcanie et Parmiologie"
      className="relative z-20 flex flex-col sm:flex-row items-center gap-3.5 border-b border-[#a1834f]/35 bg-[#0b1222] px-3.5 py-2 shrink-0 select-none"
    >
      {/* Official Illustrated Balance Axis (960x411 lightweight WebP) with interactive SVG medallion cursor */}
      <div
        className="relative shrink-0 overflow-hidden rounded border border-[#a1834f]/45 bg-[#080d18] shadow-lg h-[112px] xl:h-[126px] 2xl:h-[142px]"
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
                {/* Softly dim inactive medallions so the active cursor pops instantaneously */}
                {!isActive && !isHovered && (
                  <circle cx={cx} cy={cy} r={60} fill="#060b16" fillOpacity={0.34} />
                )}

                {/* Hover preview ring */}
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

                {/* Active Balance Orbital Cursor + Downward Brass Indicator */}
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
                    {/* Top downward chevron pointer */}
                    <polygon
                      points={`${cx},${cy - 67} ${cx - 17},${cy - 92} ${cx + 17},${cy - 92}`}
                      fill="#fef08a"
                      stroke="#090f1d"
                      strokeWidth={3}
                    />
                    {/* Bottom upward chevron anchor */}
                    <polygon
                      points={`${cx},${cy + 109} ${cx - 13},${cy + 129} ${cx + 13},${cy + 129}`}
                      fill={ringColor}
                      stroke="#090f1d"
                      strokeWidth={2.5}
                    />
                  </g>
                )}

                {/* Generous transparent hit target */}
                <circle cx={cx} cy={cy} r={68} fill="transparent" />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Active / Hovered Tier Global Effect Readout (full unclipped text) */}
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
            {isPreview ? 'Aperçu du palier' : 'Effet global actif'}
          </span>
        </div>

        <ul className="mt-1.5 space-y-1 text-xs xl:text-[12.5px] leading-snug text-[#e2e8f0]">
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

        <div className="mt-auto pt-1.5 text-[11px] text-[#94a3b8]">
          Survolez un médaillon sur l’axe pour consulter son palier.
        </div>
      </div>
    </section>
  );
};
