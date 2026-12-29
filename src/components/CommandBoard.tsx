import React, { useState } from 'react';
import {
  ArrowRight,
  Coins,
  Crown,
  Gem,
  HeartPulse,
  Layers,
  ScrollText,
  ShoppingBag,
  Swords,
  TowerControl,
  Wind,
  Zap,
} from 'lucide-react';
import {
  CARD_DEF_BY_ID,
  DECK_META,
  getEffectiveCardCost,
} from '../data/cardCatalog';
import { OFFICIAL_ASSETS } from '../data/mapData';
import {
  AI_PERSONALITY_META,
  canHarvestGold,
  canHarvestLumineth,
  canHealWithLumineth,
  canMoveUnit,
  canRecruitUnwinged,
  canRecruitWinged,
  canUseSurcharge,
  countEmptyDecks,
  countInfluenceOnMap,
  countWatchtowersOnMap,
  EXPRESS_ANCHOR_COST_LUMINETH,
  getEffectiveHealLuminethCost,
  getEffectiveInfluenceCost,
  getEffectiveSurchargeGoldCost,
  getExpressAnchorableNodes,
  getHarvestLuminethAmount,
  getInfluencePlaceableNodes,
  getMaxActionsThisTurn,
  getMaxInfluence,
  getRecruitGoldCost,
  getUnanchoredOccupiedNodes,
  getUnitMoveBlockReason,
  hasCoastalPresence,
  hasConnectedCities,
  hasDesertControl,
  hasEnemyFreeSupplyLine,
  hasWestControl,
  MAX_GOLD,
  MAX_LUMINETH,
  MAX_TURNS,
  SURCHARGE_COST_LUMINETH,
} from '../engine/gameReducer';
import { DeckType, GameState, PlayerId } from '../types/game';
import { KaelimnorCard } from './KaelimnorCard';

interface CommandBoardProps {
  state: GameState;
  onToggleInfluenceTool: () => void;
  onOpenDeploy: () => void;
  onHarvestResource: (resource: 'gold' | 'lumineth') => void;
  onUseSurcharge: () => void;
  onHealWithLumineth: () => void;
  onBuyCard: (deck: DeckType) => void;
  onPlayCard: (cardInstanceId: string) => void;
  onEndTurn: () => void;
  onSelectUnit: (unitId: string, toggleGroup?: boolean) => void;
  onlineRole?: 'p1' | 'p2' | null;
  isWaitingForOpponent?: boolean;
  waitingOpponentName?: string;
}

const DECK_ORDER: DeckType[] = ['arcanie', 'parmiologie', 'equilibre'];

/** Exact socket centers measured on command-board-hud.webp (760 x 428 viewBox) */
const GOLD_SLOTS: ReadonlyArray<readonly [number, number]> = [
  [118, 244],
  [170, 244],
  [118, 287],
  [170, 287],
  [118, 330],
  [170, 330],
];

const LUMINETH_SLOTS: ReadonlyArray<readonly [number, number]> = [
  [380, 231],
  [429, 259],
  [429, 319],
  [380, 345],
  [331, 319],
  [331, 259],
  [380, 288],
];

export const CommandBoard: React.FC<CommandBoardProps> = ({
  state,
  onToggleInfluenceTool,
  onOpenDeploy,
  onHarvestResource,
  onUseSurcharge,
  onHealWithLumineth,
  onBuyCard,
  onPlayCard,
  onEndTurn,
  onSelectUnit,
  onlineRole = null,
  isWaitingForOpponent = false,
  waitingOpponentName,
}) => {
  const [panelTab, setPanelTab] = useState<'market' | 'hand' | 'log'>('market');

  // In online mode, always display the local player's own board & secret hand so opponent cards stay private
  const viewedPlayerId: PlayerId =
    state.mode === 'online_2p' && onlineRole ? onlineRole : state.activePlayer;
  const player = state.players[viewedPlayerId];
  const opponentIds: PlayerId[] = state.playerOrder.filter((id) => id !== viewedPlayerId);
  const isLocalTurn = !onlineRole || (state.activePlayer === onlineRole && !isWaitingForOpponent);
  const canAct =
    state.phase === 'actions' && !player.isAI && !state.pendingPrompt && isLocalTurn;

  const maxInfluence = getMaxInfluence(state);
  const totalCubeCount = maxInfluence + 11; // 3 Act + 3 Wounds + 5 Units + (9 or 7) Inf
  const influenceOnMap = countInfluenceOnMap(state, player.id);
  const deployedUnits = state.units.filter((u) => u.owner === player.id);
  const emptyDecks = countEmptyDecks(state.decks);

  const maxActions = getMaxActionsThisTurn(state);
  const effectiveInfCost = getEffectiveInfluenceCost(state, player.id);
  const effectiveSurchargeGold = getEffectiveSurchargeGoldCost(state);
  const effectiveHealLum = getEffectiveHealLuminethCost(state);
  const harvestLumYield = getHarvestLuminethAmount(state);
  const recruitWingedCost = getRecruitGoldCost(state, 'winged', false);
  const recruitGroundCost = getRecruitGoldCost(state, 'ground', false);

  const eligibleInfluenceNodes = getInfluencePlaceableNodes(state, player.id);
  const expressAnchorableNodes = getExpressAnchorableNodes(state, player.id);
  const unanchoredOccupiedNodes = getUnanchoredOccupiedNodes(state, player.id);
  const canPlaceInfluence =
    canAct && (eligibleInfluenceNodes.length > 0 || expressAnchorableNodes.length > 0);
  const onlyExpressAnchorAvailable =
    eligibleInfluenceNodes.length === 0 && expressAnchorableNodes.length > 0;
  const blockedOnlyByAnchoring =
    canAct &&
    !state.placedInfluenceThisTurn &&
    player.actionCubes >= 1 &&
    (state.actionsTakenThisTurn ?? 0) < maxActions &&
    player.gold >= effectiveInfCost &&
    player.influenceReserve > 0 &&
    influenceOnMap < maxInfluence &&
    eligibleInfluenceNodes.length === 0 &&
    expressAnchorableNodes.length === 0 &&
    unanchoredOccupiedNodes.length > 0;

  const influenceButtonTitle = state.placedInfluenceThisTurn
    ? 'Limite atteinte : 1 cube d’Influence max par tour'
    : eligibleInfluenceNodes.length > 0
      ? `Poser un cube d’Influence sur une cité ancrée (1 PA + ${effectiveInfCost} Or · max 1/tour)${expressAnchorableNodes.length > 0 ? ` ou par Ancrage express (+${EXPRESS_ANCHOR_COST_LUMINETH} Lum.)` : ''}`
      : onlyExpressAnchorAvailable
        ? `Poser Influence par Ancrage express sur une cité arrivée ce tour (1 PA · ${effectiveInfCost} Or · ${EXPRESS_ANCHOR_COST_LUMINETH} Lumineths · max 1/tour)`
        : blockedOnlyByAnchoring
          ? `Ancrage requis : attendez le tour suivant, payez +${EXPRESS_ANCHOR_COST_LUMINETH} Lumineths (Ancrage express) ou jouez Saut d’Ancrage`
          : player.gold < effectiveInfCost
            ? `${effectiveInfCost} Or requis (coût : 1 PA + ${effectiveInfCost} Or)`
            : player.actionCubes < 1 || (state.actionsTakenThisTurn ?? 0) >= maxActions
              ? '1 PA requis'
              : `Aucune cité éligible (1 PA + ${effectiveInfCost} Or ; +${EXPRESS_ANCHOR_COST_LUMINETH} Lum. pour Ancrage express)`;

  const deployFree = recruitWingedCost === 0 && recruitGroundCost === 0;
  const canDeploy =
    canAct &&
    (canRecruitWinged(state, player.id) || canRecruitUnwinged(state, player.id));
  const deployButtonTitle = deployFree
    ? 'Recruter un Kra’el ailé (Force 1) ou non ailé (Force 2) — Gratuit · mobilisation 1 tour'
    : `Recruter un Kra’el : Ailé (1 PA · ${recruitWingedCost} Or, Force 1) ou Non ailé (1 PA · ${recruitGroundCost} Or, Force 2) · mobilisation 1 tour`;

  // Action 6 (Livret V2) : Récolter des ressources (+1 Or max 6 / +1 ou +2 Lumineths max 7)
  const canHarvestGoldNow = canAct && canHarvestGold(state, player.id);
  const canHarvestLumNow = canAct && canHarvestLumineth(state, player.id);

  // Surcharge (+1 PA bonus, 0 PA, max 1/tour)
  const canSurchargeNow = canAct && canUseSurcharge(state, player.id);
  const surchargeTitle = canSurchargeNow
    ? `Surcharge : dépenser ${effectiveSurchargeGold} Or + ${SURCHARGE_COST_LUMINETH} Lumineth (0 PA) pour gagner +1 Action bonus (max 1/tour)`
    : player.usedSurchargeThisTurn
      ? 'Surcharge déjà utilisée ce tour (limite stricte : 1 fois par tour)'
      : player.gold < effectiveSurchargeGold && player.lumineths < SURCHARGE_COST_LUMINETH
        ? `${effectiveSurchargeGold} Or et ${SURCHARGE_COST_LUMINETH} Lumineth requis`
        : player.gold < effectiveSurchargeGold
          ? `${effectiveSurchargeGold} Or requis (${player.gold}/${MAX_GOLD} Or)`
          : player.lumineths < SURCHARGE_COST_LUMINETH
            ? `${SURCHARGE_COST_LUMINETH} Lumineth requis (${player.lumineths}/${MAX_LUMINETH} Lum.)`
            : 'Indisponible actuellement';

  // Soin direct en Lumineths (1 PA + Lumineths -> -1 Blessure)
  const canHealNow = canAct && canHealWithLumineth(state, player.id);
  const healTitle = canHealNow
    ? `Soigner 1 Blessure immédiatement pour 1 PA + ${effectiveHealLum} Lumineth${effectiveHealLum > 1 ? 's' : ''} (${player.wounds}/3 Blessures)`
    : player.wounds <= 0
      ? 'Aucune Blessure à soigner (0/3)'
      : player.lumineths < effectiveHealLum
        ? `${effectiveHealLum} Lumineth${effectiveHealLum > 1 ? 's' : ''} requis (${player.lumineths}/${MAX_LUMINETH} Lum.)`
        : player.actionCubes < 1 || (state.actionsTakenThisTurn ?? 0) >= maxActions
          ? 'Aucun PA restant (1 PA requis)'
          : 'Indisponible actuellement';

  const harvestGoldTitle = canHarvestGoldNow
    ? `Action 6 : Récolter +1 Or pour 1 PA (${player.gold}/${MAX_GOLD} Or)`
    : player.gold >= MAX_GOLD
      ? `Plafond atteint (${MAX_GOLD}/${MAX_GOLD} Or)`
      : player.actionCubes < 1 || (state.actionsTakenThisTurn ?? 0) >= maxActions
        ? 'Aucun PA restant (1 PA requis)'
        : 'Indisponible actuellement';

  const harvestLumTitle = canHarvestLumNow
    ? `Action 6 : Récolter +${harvestLumYield} Lumineth${harvestLumYield > 1 ? 's' : ''} pour 1 PA (${player.lumineths}/${MAX_LUMINETH} Lumineths)`
    : player.lumineths >= MAX_LUMINETH
      ? `Plafond atteint (${MAX_LUMINETH}/${MAX_LUMINETH} Lumineths)`
      : player.actionCubes < 1 || (state.actionsTakenThisTurn ?? 0) >= maxActions
        ? 'Aucun PA restant (1 PA requis)'
        : 'Indisponible actuellement';

  return (
    <aside
      aria-label="Plateau de Commandement, Actions et Cartes"
      className="relative z-20 flex flex-col w-full lg:w-[530px] xl:w-[604px] 2xl:w-[664px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#a1834f]/35 bg-[#0f1625] text-[#f3ead8] overflow-hidden"
    >
      {/* ==================== 1. FULL-WIDTH ILLUSTRATED COMMAND BOARD ==================== */}
      <div className="border-b border-[#a1834f]/25 bg-[#0a101d] px-2 pt-2 pb-1.5 shrink-0">
        <div
          className="relative w-full overflow-hidden rounded-md border bg-[#080d18] shadow-xl select-none"
          style={{
            aspectRatio: '760 / 428',
            borderColor: `${player.color}99`,
          }}
          title={`${player.name} · Or ${player.gold}/${MAX_GOLD} · Lumineths ${player.lumineths}/${MAX_LUMINETH} · Influence ${influenceOnMap}/${maxInfluence} · Actions ${player.actionCubes}/${Math.max(3, maxActions)} · Blessures ${player.wounds}/3 · Unités ${deployedUnits.length} en jeu / ${player.unitReserve} en réserve`}
        >
          <img
            src={OFFICIAL_ASSETS.commandBoardHud}
            alt={`Plateau de Commandement — ${player.name}`}
            referrerPolicy="no-referrer"
            decoding="async"
            draggable={false}
            className="h-full w-full object-cover"
          />

          <svg
            viewBox="0 0 760 428"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="cbGoldCoin" cx="38%" cy="32%" r="65%">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="48%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#92400e" />
              </radialGradient>
              <linearGradient id="cbLumCrystal" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#f0f9ff" />
                <stop offset="45%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#0284c7" />
              </linearGradient>
            </defs>

            {/* Active Player Nameplate */}
            <g transform="translate(18, 12)">
              <rect
                x={0}
                y={0}
                width={190}
                height={28}
                rx={4}
                fill="#090f1d"
                fillOpacity={0.92}
                stroke={player.color}
                strokeWidth={1.8}
              />
              <circle cx={15} cy={14} r={5.5} fill={player.color} />
              <text
                x={28}
                y={18.5}
                fill="#f3ead8"
                fontSize="13.5"
                fontFamily="Cinzel, serif"
                fontWeight="700"
              >
                {player.name.length > 16 ? `${player.name.slice(0, 15)}…` : player.name}
              </text>
            </g>

            {/* Dynamic Cube Conservation Tag (20 cubes at 2P, 18 cubes at 3-4P) */}
            <g transform="translate(646, 12)">
              <rect
                x={0}
                y={0}
                width={96}
                height={28}
                rx={4}
                fill="#090f1d"
                fillOpacity={0.9}
                stroke="#a1834f"
                strokeOpacity={0.7}
                strokeWidth={1.4}
              />
              <text
                x={48}
                y={18.5}
                textAnchor="middle"
                fill="#e8d5a8"
                fontSize="12.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {totalCubeCount} cubes
              </text>
            </g>

            {/* GOLD VAULT OVERLAY (0-6 COINS) */}
            {GOLD_SLOTS.map(([cx, cy], idx) => {
              const filled = idx < player.gold;
              return filled ? (
                <g key={`gold_${idx}`}>
                  <circle cx={cx} cy={cy} r={21} fill="#f59e0b" fillOpacity={0.3} />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={17}
                    fill="url(#cbGoldCoin)"
                    stroke="#fef3c7"
                    strokeWidth={2}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={12.5}
                    fill="none"
                    stroke="#78350f"
                    strokeOpacity={0.72}
                    strokeWidth={1.2}
                  />
                  <path
                    d={`M ${cx} ${cy - 6} L ${cx + 2} ${cy - 2} L ${cx + 6} ${cy} L ${cx + 2} ${cy + 2} L ${cx} ${cy + 6} L ${cx - 2} ${cy + 2} L ${cx - 6} ${cy} L ${cx - 2} ${cy - 2} Z`}
                    fill="#fef9c3"
                    fillOpacity={0.9}
                  />
                </g>
              ) : (
                <circle
                  key={`gold_${idx}`}
                  cx={cx}
                  cy={cy}
                  r={17}
                  fill="#090e1a"
                  fillOpacity={0.68}
                  stroke="#78350f"
                  strokeOpacity={0.55}
                  strokeWidth={1.2}
                />
              );
            })}
            <g transform="translate(144, 368)">
              <rect
                x={-34}
                y={-12}
                width={68}
                height={24}
                rx={4}
                fill="#090f1d"
                fillOpacity={0.94}
                stroke={player.gold >= MAX_GOLD ? '#fbbf24' : '#a1834f'}
                strokeWidth={1.5}
              />
              <text
                x={0}
                y={5}
                textAnchor="middle"
                fill="#fef08a"
                fontSize="14.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {player.gold}/{MAX_GOLD}
              </text>
            </g>

            {/* LUMINETH TRAY OVERLAY (0-7 CRYSTALS) */}
            {LUMINETH_SLOTS.map(([cx, cy], idx) => {
              const filled = idx < player.lumineths;
              const crystalPoints = `${cx},${cy - 15.5} ${cx + 10.5},${cy - 6} ${cx + 10.5},${cy + 6} ${cx},${cy + 15.5} ${cx - 10.5},${cy + 6} ${cx - 10.5},${cy - 6}`;
              return filled ? (
                <g key={`lum_${idx}`}>
                  <circle cx={cx} cy={cy} r={20} fill="#38bdf8" fillOpacity={0.32} />
                  <polygon
                    points={crystalPoints}
                    fill="url(#cbLumCrystal)"
                    stroke="#e0f2fe"
                    strokeWidth={2}
                  />
                  <polygon
                    points={`${cx},${cy - 10} ${cx + 4.5},${cy} ${cx},${cy + 10} ${cx - 4.5},${cy}`}
                    fill="#f0f9ff"
                    fillOpacity={0.82}
                  />
                </g>
              ) : (
                <g key={`lum_${idx}`}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={16.5}
                    fill="#06101f"
                    fillOpacity={0.86}
                    stroke="#38bdf8"
                    strokeOpacity={0.34}
                    strokeWidth={1.1}
                  />
                  <polygon
                    points={crystalPoints}
                    fill="none"
                    stroke="#38bdf8"
                    strokeOpacity={0.28}
                    strokeWidth={1}
                  />
                </g>
              );
            })}
            <g transform="translate(380, 372)">
              <rect
                x={-34}
                y={-12}
                width={68}
                height={24}
                rx={4}
                fill="#090f1d"
                fillOpacity={0.94}
                stroke={player.lumineths >= MAX_LUMINETH ? '#38bdf8' : '#0284c7'}
                strokeWidth={1.5}
              />
              <text
                x={0}
                y={5}
                textAnchor="middle"
                fill="#bae6fd"
                fontSize="14.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {player.lumineths}/{MAX_LUMINETH}
              </text>
            </g>

            {/* 4 STATUS BOXES OVERLAY */}
            {/* 1. Influence / Contrôle (9 cubes at 2P, 7 cubes at 3-4P) */}
            <g>
              <rect
                x={528}
                y={246}
                width={80}
                height={24}
                rx={3}
                fill="#090f1d"
                fillOpacity={0.92}
                stroke="#d97706"
                strokeOpacity={0.7}
                strokeWidth={1.1}
              />
              {Array.from({ length: maxInfluence }).map((_, i) => {
                const step = maxInfluence === 9 ? 8.15 : 10.4;
                const w = maxInfluence === 9 ? 6.5 : 8.4;
                const startX = maxInfluence === 9 ? 531.5 : 532.5;
                return (
                  <rect
                    key={`inf_${i}`}
                    x={startX + i * step}
                    y={252.5}
                    width={w}
                    height={11}
                    rx={1.5}
                    fill={i < influenceOnMap ? '#f59e0b' : '#1e293b'}
                    stroke={i < influenceOnMap ? '#fef3c7' : '#64748b'}
                    strokeWidth={0.9}
                  />
                );
              })}
              <rect
                x={570}
                y={215}
                width={38}
                height={20}
                rx={3}
                fill="#090f1d"
                fillOpacity={0.94}
                stroke="#d97706"
                strokeWidth={1.2}
              />
              <text
                x={589}
                y={229.5}
                textAnchor="middle"
                fill="#fef3c7"
                fontSize="13"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {influenceOnMap}/{maxInfluence}
              </text>
            </g>

            {/* 2. Action / Épuisement (3 cubes + Surcharge/Distorsion bonus) */}
            <g>
              <rect
                x={625}
                y={246}
                width={80}
                height={24}
                rx={3}
                fill="#090f1d"
                fillOpacity={0.92}
                stroke={player.actionCubes > 3 ? '#fbbf24' : '#14b8a6'}
                strokeOpacity={0.8}
                strokeWidth={player.actionCubes > 3 ? 1.5 : 1.1}
              />
              {Array.from({ length: Math.max(3, player.actionCubes) }).map((_, i) => {
                const count = Math.max(3, player.actionCubes);
                const slotW = count > 3 ? 15.5 : 19;
                const gap = count > 3 ? 18 : 23;
                const startX = count > 3 ? 629.5 : 632;
                const isBonusCube = i >= 3;
                return (
                  <rect
                    key={`act_${i}`}
                    x={startX + i * gap}
                    y={252}
                    width={slotW}
                    height={12}
                    rx={2}
                    fill={
                      i < player.actionCubes
                        ? isBonusCube
                          ? '#f59e0b'
                          : '#14b8a6'
                        : '#1e293b'
                    }
                    stroke={
                      i < player.actionCubes
                        ? isBonusCube
                          ? '#fef3c7'
                          : '#ccfbf1'
                        : '#475569'
                    }
                    strokeWidth={1.2}
                  />
                );
              })}
              <rect
                x={667}
                y={215}
                width={38}
                height={20}
                rx={3}
                fill="#090f1d"
                fillOpacity={0.94}
                stroke={player.actionCubes > 3 ? '#fbbf24' : '#14b8a6'}
                strokeWidth={1.2}
              />
              <text
                x={686}
                y={229.5}
                textAnchor="middle"
                fill={player.actionCubes > 3 ? '#fef08a' : '#5eead4'}
                fontSize="13"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {player.actionCubes}/{Math.max(3, maxActions)}
              </text>
            </g>

            {/* 3. Blessures / Dégâts (3 slots) */}
            <g>
              <rect
                x={528}
                y={331}
                width={80}
                height={24}
                rx={3}
                fill="#090f1d"
                fillOpacity={0.92}
                stroke="#f43f5e"
                strokeOpacity={0.7}
                strokeWidth={1.1}
              />
              {Array.from({ length: 3 }).map((_, i) => (
                <rect
                  key={`wnd_${i}`}
                  x={535 + i * 23}
                  y={337}
                  width={19}
                  height={12}
                  rx={2}
                  fill={i < player.wounds ? '#e11d48' : '#1e293b'}
                  stroke={i < player.wounds ? '#fecdd3' : '#64748b'}
                  strokeWidth={1.2}
                />
              ))}
              <rect
                x={570}
                y={300}
                width={38}
                height={20}
                rx={3}
                fill="#090f1d"
                fillOpacity={0.94}
                stroke="#f43f5e"
                strokeWidth={1.2}
              />
              <text
                x={589}
                y={314.5}
                textAnchor="middle"
                fill="#fda4af"
                fontSize="13"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {player.wounds}/3
              </text>
            </g>

            {/* 4. Unités / Réserve (5 cubes) */}
            <g>
              <rect
                x={625}
                y={331}
                width={80}
                height={24}
                rx={3}
                fill="#090f1d"
                fillOpacity={0.92}
                stroke="#a1834f"
                strokeOpacity={0.75}
                strokeWidth={1.1}
              />
              {Array.from({ length: 5 }).map((_, i) => {
                const isDeployed = i < deployedUnits.length;
                return (
                  <rect
                    key={`unit_${i}`}
                    x={631 + i * 14}
                    y={337}
                    width={11.5}
                    height={12}
                    rx={2}
                    fill={isDeployed ? player.color : '#1e293b'}
                    stroke={isDeployed ? '#f8fafc' : '#64748b'}
                    strokeWidth={1.2}
                  />
                );
              })}
              <rect
                x={661}
                y={300}
                width={44}
                height={20}
                rx={3}
                fill="#090f1d"
                fillOpacity={0.94}
                stroke="#a1834f"
                strokeWidth={1.2}
              />
              <text
                x={683}
                y={314.5}
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize="12.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {deployedUnits.length}/{player.unitReserve}r
              </text>
            </g>
          </svg>
        </div>
      </div>

      {/* ==================== ALWAYS-VISIBLE OPPONENT INFLUENCE STRIP ==================== */}
      {opponentIds.length > 0 && (
        <div
          aria-label="Influence des adversaires"
          className="border-b border-[#a1834f]/25 bg-[#090f1d] px-2.5 py-1.5 shrink-0 flex flex-wrap items-center gap-2 text-[11px]"
        >
          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#94a3b8] shrink-0">
            {opponentIds.length > 1 ? 'Adversaires :' : 'Adversaire :'}
          </span>
          <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
            {opponentIds.map((oppId) => {
              const opp = state.players[oppId];
              const oppInf = countInfluenceOnMap(state, oppId);
              const isOppTurn = state.activePlayer === oppId;
              return (
                <div
                  key={oppId}
                  title={`${opp.name} : ${oppInf}/${maxInfluence} Influence · ${opp.gold}/${MAX_GOLD} Or · ${opp.lumineths}/${MAX_LUMINETH} Lum. · ${opp.wounds}/3 Blessures`}
                  className={`flex items-center gap-2 rounded border px-2 py-0.5 min-w-0 ${
                    isOppTurn
                      ? 'border-[#d97706]/70 bg-[#182135]'
                      : 'border-[#a1834f]/25 bg-[#101829]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-display text-[11px] font-bold truncate max-w-[125px]" style={{ color: opp.color }}>
                    <span
                      className="inline-block h-2 w-2 rounded-[2px] shrink-0"
                      style={{ backgroundColor: opp.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{opp.name}</span>
                  </span>
                  <span className="flex items-center gap-0.5 font-mono-num font-bold text-[#fef3c7] shrink-0">
                    <Crown className="h-3 w-3 text-[#f59e0b]" />
                    {oppInf}/{maxInfluence}
                  </span>
                  <span className="hidden sm:flex items-center gap-0.5 font-mono-num text-[#cbd5e1] shrink-0">
                    <Coins className="h-2.5 w-2.5 text-[#fbbf24]" />
                    {opp.gold}
                  </span>
                  <span className="hidden sm:flex items-center gap-0.5 font-mono-num text-[#bae6fd] shrink-0">
                    <Gem className="h-2.5 w-2.5 text-[#38bdf8]" />
                    {opp.lumineths}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== UNIFIED SCROLLABLE AREA: ACTIONS + TABS + CARDS/LOG ==================== */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
      {/* ==================== 2. FOUR ILLUSTRATED ACTION TILES (BETWEEN COMMAND BOARD & CARDS) ==================== */}
      <div className="border-b border-[#a1834f]/25 bg-[#101829] px-2 py-2 space-y-1.5 shrink-0">
        {isWaitingForOpponent && onlineRole && state.phase === 'actions' && (
          <div className="flex items-center justify-between gap-2 rounded border border-[#14b8a6]/45 bg-[#0b1f2a] px-2.5 py-1.5 text-xs text-[#ccfbf1]">
            <span className="flex items-center gap-2 min-w-0">
              <span className="h-2 w-2 rounded-full bg-[#2dd4bf] animate-pulse shrink-0" />
              <span className="truncate font-medium">
                En attente du coup de{' '}
                <strong className="text-[#f3ead8]">
                  {waitingOpponentName ?? state.players[state.activePlayer]?.name}
                </strong>
                ...
              </span>
            </span>
            <span className="text-[10.5px] text-[#5eead4] whitespace-nowrap shrink-0">
              Actions verrouillées
            </span>
          </div>
        )}
        <div className="grid grid-cols-4 gap-1.5">
          {/* 1. Poser Influence */}
          <button
            type="button"
            disabled={!canPlaceInfluence}
            onClick={onToggleInfluenceTool}
            title={influenceButtonTitle}
            className={`group relative h-[76px] xl:h-[84px] 2xl:h-[92px] overflow-hidden rounded-md border bg-[#090f1d] text-left shadow-md transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fbbf24] cursor-pointer disabled:opacity-45 disabled:grayscale-[35%] disabled:hover:translate-y-0 disabled:cursor-not-allowed ${
              state.activeTool === 'influence'
                ? 'border-[#fbbf24] ring-1 ring-[#fbbf24]/80'
                : 'border-[#a1834f]/55 hover:border-[#fbbf24]'
            }`}
          >
            <img
              src={OFFICIAL_ASSETS.actionPoserInfluence}
              alt="Poser Influence"
              referrerPolicy="no-referrer"
              decoding="async"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-transform duration-200 group-hover:scale-105"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(6,10,20,0.12) 0%, rgba(6,10,20,0.35) 45%, rgba(6,10,20,0.94) 100%)',
              }}
            />
            <div className="relative z-10 flex h-full flex-col justify-end px-2 py-1.5">
              <span className="font-display text-[11px] xl:text-[11.5px] font-bold leading-tight text-[#fef9ee] truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                Poser Influence
              </span>
              <span className="font-mono-num text-[10px] font-semibold text-[#fbbf24] leading-tight truncate">
                {state.placedInfluenceThisTurn
                  ? '1/1 ce tour'
                  : onlyExpressAnchorAvailable
                    ? `1 PA · ${effectiveInfCost} Or · +${EXPRESS_ANCHOR_COST_LUMINETH}L`
                    : `1 PA · ${effectiveInfCost} Or`}
              </span>
            </div>
          </button>

          {/* 2. Recruter Kra'el */}
          <button
            type="button"
            disabled={!canDeploy}
            onClick={onOpenDeploy}
            title={deployButtonTitle}
            className="group relative h-[76px] xl:h-[84px] 2xl:h-[92px] overflow-hidden rounded-md border border-[#a1834f]/55 hover:border-[#38bdf8] bg-[#090f1d] text-left shadow-md transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] cursor-pointer disabled:opacity-45 disabled:grayscale-[35%] disabled:hover:translate-y-0 disabled:cursor-not-allowed"
          >
            <img
              src={OFFICIAL_ASSETS.actionRecruterKrael}
              alt="Recruter Kra’el"
              referrerPolicy="no-referrer"
              decoding="async"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-transform duration-200 group-hover:scale-105"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(6,10,20,0.12) 0%, rgba(6,10,20,0.35) 45%, rgba(6,10,20,0.94) 100%)',
              }}
            />
            <div className="relative z-10 flex h-full flex-col justify-end px-2 py-1.5">
              <span className="font-display text-[11px] xl:text-[11.5px] font-bold leading-tight text-[#fef9ee] truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                Recruter Kra’el
              </span>
              <span className="font-mono-num text-[10px] font-semibold text-[#fbbf24] leading-tight">
                {deployFree ? '1 PA · Gratuit' : `1 PA · ${recruitWingedCost} / ${recruitGroundCost} Or`}
              </span>
            </div>
          </button>

          {/* 3. Récolter +1 Or */}
          <button
            type="button"
            disabled={!canHarvestGoldNow}
            onClick={() => onHarvestResource('gold')}
            title={harvestGoldTitle}
            className="group relative h-[76px] xl:h-[84px] 2xl:h-[92px] overflow-hidden rounded-md border border-[#d97706]/55 hover:border-[#fbbf24] bg-[#090f1d] text-left shadow-md transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fbbf24] cursor-pointer disabled:opacity-45 disabled:grayscale-[35%] disabled:hover:translate-y-0 disabled:cursor-not-allowed"
          >
            <img
              src={OFFICIAL_ASSETS.actionRecolterOr}
              alt="Récolter +1 Or"
              referrerPolicy="no-referrer"
              decoding="async"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-transform duration-200 group-hover:scale-105"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(6,10,20,0.12) 0%, rgba(6,10,20,0.35) 45%, rgba(6,10,20,0.94) 100%)',
              }}
            />
            <div className="relative z-10 flex h-full flex-col justify-end px-2 py-1.5">
              <span className="font-display text-[11px] xl:text-[11.5px] font-bold leading-tight text-[#fef9ee] truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                Récolter +1 Or
              </span>
              <span className="font-mono-num text-[10px] font-semibold text-[#fef08a] leading-tight">
                1 PA · {player.gold}/{MAX_GOLD}
              </span>
            </div>
          </button>

          {/* 4. Récolter Lumineth */}
          <button
            type="button"
            disabled={!canHarvestLumNow}
            onClick={() => onHarvestResource('lumineth')}
            title={harvestLumTitle}
            className="group relative h-[76px] xl:h-[84px] 2xl:h-[92px] overflow-hidden rounded-md border border-[#38bdf8]/50 hover:border-[#7dd3fc] bg-[#090f1d] text-left shadow-md transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] cursor-pointer disabled:opacity-45 disabled:grayscale-[35%] disabled:hover:translate-y-0 disabled:cursor-not-allowed"
          >
            <img
              src={OFFICIAL_ASSETS.actionRecolterLumineth}
              alt={`Récolter +${harvestLumYield} Lumineth`}
              referrerPolicy="no-referrer"
              decoding="async"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-transform duration-200 group-hover:scale-105"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(6,10,20,0.12) 0%, rgba(6,10,20,0.35) 45%, rgba(6,10,20,0.94) 100%)',
              }}
            />
            <div className="relative z-10 flex h-full flex-col justify-end px-2 py-1.5">
              <span className="font-display text-[11px] xl:text-[11.5px] font-bold leading-tight text-[#fef9ee] truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                Récolter +{harvestLumYield} Lum.
              </span>
              <span className="font-mono-num text-[10px] font-semibold text-[#bae6fd] leading-tight">
                1 PA · {player.lumineths}/{MAX_LUMINETH}
              </span>
            </div>
          </button>
        </div>

        {/* Surcharge (+1 PA) & Soin direct en Lumineths */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!canSurchargeNow}
            onClick={onUseSurcharge}
            title={surchargeTitle}
            className="flex items-center justify-between gap-1.5 rounded border border-[#fbbf24]/50 bg-[#1a1811] hover:border-[#fde047] hover:bg-[#262113] px-2.5 py-1.5 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Zap className="h-3.5 w-3.5 text-[#fbbf24] shrink-0" />
              <span className="font-display text-[11px] font-bold text-[#fef3c7] truncate">
                Surcharge +1 PA
              </span>
            </span>
            <span className="font-mono-num text-[10px] font-semibold text-[#bae6fd] whitespace-nowrap shrink-0">
              {player.usedSurchargeThisTurn
                ? 'Utilisée'
                : `${effectiveSurchargeGold} Or · ${SURCHARGE_COST_LUMINETH} Lum.`}
            </span>
          </button>

          <button
            type="button"
            disabled={!canHealNow}
            onClick={onHealWithLumineth}
            title={healTitle}
            className="flex items-center justify-between gap-1.5 rounded border border-[#f43f5e]/50 bg-[#1c1018] hover:border-[#fb7185] hover:bg-[#2b1422] px-2.5 py-1.5 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <HeartPulse className="h-3.5 w-3.5 text-[#fb7185] shrink-0" />
              <span className="font-display text-[11px] font-bold text-[#ffe4e6] truncate">
                Soigner -1 Blessure
              </span>
            </span>
            <span className="font-mono-num text-[10px] font-semibold text-[#bae6fd] whitespace-nowrap shrink-0">
              1 PA · {effectiveHealLum} Lum.
            </span>
          </button>
        </div>

        {/* Slim Unit Selector + End Turn Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto min-w-0">
            {deployedUnits.map((u, idx) => {
              const isSelected =
                state.selectedUnitIds && state.selectedUnitIds.length > 0
                  ? state.selectedUnitIds.includes(u.id)
                  : state.selectedUnitId === u.id;
              const isMobilizing = Boolean(u.recruitedThisTurn);
              const hasMoved = Boolean(u.hasMovedThisTurn);
              const unitCanMove = canAct && canMoveUnit(state, player.id, u.id);
              const blockReason = getUnitMoveBlockReason(state, player.id, u);
              const statusLabel = isMobilizing
                ? 'Mobilisation'
                : hasMoved
                  ? 'Déplacé'
                  : null;

              return (
                <button
                  key={u.id}
                  type="button"
                  disabled={!unitCanMove}
                  title={
                    blockReason ??
                    `Déplacer (${u.type === 'winged' ? '3 PM · Vol & survol' : '2 PM · Force 2'} · 1 déplacement/tour) · Shift+clic : grouper les unités sur la même cité`
                  }
                  onClick={(e) => onSelectUnit(u.id, e.shiftKey)}
                  className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                    !unitCanMove
                      ? 'border-[#475569]/45 bg-[#111827] text-[#64748b] opacity-65'
                      : isSelected
                        ? 'border-[#fde047] bg-[#fde047]/15 text-[#fef08a]'
                        : 'border-[#a1834f]/30 bg-[#1a2234] text-[#cbd5e1] hover:border-[#38bdf8]'
                  }`}
                >
                  {u.type === 'winged' ? (
                    <Wind
                      className={`h-3 w-3 ${unitCanMove ? 'text-[#38bdf8]' : 'text-[#64748b]'}`}
                    />
                  ) : (
                    <Swords
                      className={`h-3 w-3 ${unitCanMove ? 'text-[#fbbf24]' : 'text-[#64748b]'}`}
                    />
                  )}
                  <span>
                    {u.type === 'winged' ? 'Ailé' : 'Guerrier'} #{idx + 1}
                  </span>
                  {statusLabel && (
                    <span
                      className={`ml-0.5 rounded px-1 py-[1px] text-[9.5px] font-semibold leading-none ${
                        isMobilizing
                          ? 'bg-[#d97706]/25 text-[#fbbf24]'
                          : 'bg-[#334155]/80 text-[#cbd5e1]'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  )}
                </button>
              );
            })}
            {blockedOnlyByAnchoring && (
              <span
                className="ml-1 text-[10.5px] text-[#fbbf24] whitespace-nowrap truncate"
                title={influenceButtonTitle}
              >
                · Ancrage requis
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!canAct}
            onClick={onEndTurn}
            className="flex items-center justify-center gap-1.5 rounded bg-[#d97706] hover:bg-[#b45309] px-3.5 py-1 text-xs font-bold text-[#1a0f04] shadow-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>Fin de tour</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* ==================== 2. UNIFIED TACTICAL TABS: MARCHÉ / MAIN / JOURNAL ==================== */}
      <div className="sticky top-0 z-20 flex items-center gap-1 border-b border-[#a1834f]/25 bg-[#0d1424]/95 backdrop-blur-sm px-2.5 py-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setPanelTab('market')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            panelTab === 'market'
              ? 'bg-[#222c42] text-[#f3ead8] shadow-sm'
              : 'text-[#94a3b8] hover:text-[#f3ead8]'
          }`}
        >
          <ShoppingBag className="h-3.5 w-3.5 text-[#d97706]" />
          <span>Marché (3)</span>
        </button>

        <button
          type="button"
          onClick={() => setPanelTab('hand')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            panelTab === 'hand'
              ? 'bg-[#222c42] text-[#f3ead8] shadow-sm'
              : 'text-[#94a3b8] hover:text-[#f3ead8]'
          }`}
        >
          <Layers className="h-3.5 w-3.5 text-[#14b8a6]" />
          <span>Main ({player.hand.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setPanelTab('log')}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            panelTab === 'log'
              ? 'bg-[#222c42] text-[#f3ead8] shadow-sm'
              : 'text-[#94a3b8] hover:text-[#f3ead8]'
          }`}
        >
          <ScrollText className="h-3.5 w-3.5 text-[#38bdf8]" />
          <span>Journal ({state.log.length})</span>
        </button>
      </div>

      {/* ==================== 3. GENEROUS FULL-ART CARD SHOWCASE AREA ==================== */}
      <div className="flex-1 p-2.5">
        {panelTab === 'market' && (
          <div className="flex h-full flex-col justify-between gap-2.5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-[#94a3b8]">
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

              {/* 3 Illustrated Market Cards Side-by-Side */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                    Boolean(canAct && def && effCost && player.actionCubes >= 1) &&
                    player.gold >= (effCost?.gold ?? 99) &&
                    player.lumineths >= (effCost?.lumineth ?? 99);

                  if (!def || !effCost) {
                    return (
                      <div
                        key={deckKey}
                        className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#fb7185]/40 bg-[#0b1120]/70 p-4 text-center min-h-[268px] xl:min-h-[296px]"
                      >
                        <span
                          className="font-display text-xs font-bold"
                          style={{ color: meta.accentColor }}
                        >
                          {meta.name}
                        </span>
                        <span className="mt-1 text-xs text-[#fda4af]">Pioche épuisée</span>
                      </div>
                    );
                  }

                  return (
                    <KaelimnorCard
                      key={deckKey}
                      def={def}
                      variant="market"
                      deckCount={deckCards.length}
                      isScryLocked={isScryLocked}
                      effCost={effCost}
                      canBuy={canAfford}
                      onBuy={() => onBuyCard(deckKey)}
                    />
                  );
                })}
              </div>
            </div>

            <div className="text-[11px] text-[#94a3b8] pt-1 border-t border-[#a1834f]/15">
              Départage (Tour {MAX_TURNS} ou 2 pioches vides) : Influence → Lumineths → Or → Tours (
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
        )}

        {panelTab === 'hand' && (
          <div className="space-y-2.5">
            {player.activeEffects.length > 0 && (
              <div className="rounded border border-[#38bdf8]/30 bg-[#0b1324] px-2.5 py-1.5 text-[11px] text-[#38bdf8]">
                <span className="text-[#94a3b8] mr-1.5">Effets actifs :</span>
                {player.activeEffects.map((eff, i) => (
                  <span key={eff.id} className="font-medium" title={eff.description}>
                    {i > 0 ? ' · ' : ''}
                    {eff.name}
                    {typeof eff.charges === 'number' ? ` (${eff.charges})` : ''}
                  </span>
                ))}
              </div>
            )}

            {player.hand.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2.5 rounded-lg border border-dashed border-[#a1834f]/30 bg-[#0b1120]/60 px-4 py-10 text-center text-xs text-[#94a3b8]">
                <span>Aucune carte en main pour le moment.</span>
                <button
                  type="button"
                  onClick={() => setPanelTab('market')}
                  className="rounded border border-[#d97706]/60 bg-[#1c2436] hover:bg-[#263147] px-3.5 py-1.5 text-xs font-medium text-[#fef3c7] transition-colors cursor-pointer"
                >
                  Ouvrir le Marché (3 Pioches)
                </button>
              </div>
            ) : (
              <div
                className={`grid gap-2.5 ${
                  player.hand.length <= 2
                    ? 'grid-cols-2'
                    : 'grid-cols-2 sm:grid-cols-3'
                }`}
              >
                {player.hand.map((card) => {
                  const def = CARD_DEF_BY_ID[card.defId];
                  if (!def) return null;
                  const playable =
                    canAct && (def.defId === 'registre_de_la_guilde' || player.actionCubes >= 1);

                  let conditionNote: string | null = null;
                  if (def.defId === 'route_commerciale') {
                    conditionNote = hasConnectedCities(state, player.id)
                      ? 'Bonus actif : +4 Or'
                      : 'Base : +3 Or (+4 si reliées)';
                  } else if (def.defId === 'pillage_des_epaves') {
                    conditionNote = hasCoastalPresence(state, player.id)
                      ? 'Bonus côtier : +4 Or'
                      : 'Base : +3 Or (+4 si côtier)';
                  } else if (def.defId === 'emissaire_d_aerenthia') {
                    conditionNote =
                      state.balance === 0 ? 'Équilibre : +3 Or, +2 Lum.' : 'Base : +2 Or, +1 Lum.';
                  } else if (def.defId === 'puits_d_essence') {
                    conditionNote = hasWestControl(state, player.id)
                      ? 'Bonus Ouest : +3 Lum.'
                      : 'Base : +2 Lum. (+3 Ouest)';
                  } else if (def.defId === 'convoi_blinde') {
                    conditionNote = hasDesertControl(state, player.id)
                      ? 'Bonus Désert : +4 Or, +1 Lum.'
                      : 'Base : +3 Or, +1 Lum.';
                  } else if (def.defId === 'ligne_de_ravitaillement') {
                    conditionNote = hasEnemyFreeSupplyLine(state, player.id)
                      ? 'Réseau dégagé : +3 Or + soin'
                      : 'Base : +2 Or + soin';
                  }

                  return (
                    <KaelimnorCard
                      key={card.instanceId}
                      def={def}
                      variant="hand"
                      playable={playable}
                      conditionNote={conditionNote}
                      onPlay={() => onPlayCard(card.instanceId)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {panelTab === 'log' && (
          <div className="space-y-3">
            {/* Opponents Summary */}
            <div className="rounded border border-[#a1834f]/25 bg-[#0b1120]/80 p-2.5 space-y-2">
              <div className="text-[11px] font-medium text-[#e8d5a8]">
                {opponentIds.length > 1 ? `Adversaires (${opponentIds.length})` : 'Adversaire'}
              </div>
              {opponentIds.map((oppId) => {
                const opp = state.players[oppId];
                return (
                  <div
                    key={oppId}
                    className="border-t border-[#a1834f]/15 pt-1.5 first:border-t-0 first:pt-0"
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className="font-display text-xs font-bold truncate"
                        style={{ color: opp.color }}
                      >
                        {opp.name}
                      </span>
                      {opp.isAI && (
                        <span
                          className="text-[10.5px] text-[#94a3b8] shrink-0"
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
                      <span>Inf. {countInfluenceOnMap(state, oppId)}/{maxInfluence}</span>
                      <span>Or {opp.gold}/6</span>
                      <span>Lum. {opp.lumineths}/7</span>
                      <span>Bl. {opp.wounds}/3</span>
                      <span>Main {opp.hand.length}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Chronological Game Log */}
            <div className="space-y-2">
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
          </div>
        )}
      </div>
      </div>
    </aside>
  );
};
