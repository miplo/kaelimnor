import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Crown,
  Flame,
  Globe,
  Loader2,
  LogIn,
  MapPin,
  Play,
  PlusCircle,
  Search,
  Shield,
  Shuffle,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Wind,
  X,
} from 'lucide-react';
import { CARD_DEF_BY_ID, DECK_META } from '../data/cardCatalog';
import {
  EVENT_INTERVAL_TURNS,
  getEventNumberForTurn,
  WORLD_EVENT_BY_ID,
} from '../data/eventCatalog';
import { useCardZoom } from './CardZoomContext';
import {
  ADJACENCY_BY_NODE,
  MAP_EDGES,
  MAP_NODES,
  NODE_BY_ID,
  OFFICIAL_ASSETS,
  pickVariedStartingNodes,
  SPAWN_CANDIDATE_NODE_IDS,
  TERRAIN_META,
} from '../data/mapData';
import {
  BASE_GROUND_MOVE_POINTS,
  BASE_WINGED_MOVE_POINTS,
  BOOST_MOVE_BONUS_PM,
  getNodesWithinSegments,
} from '../engine/dijkstra';
import {
  AI_DIFFICULTY_META,
  AI_PERSONALITY_META,
  EXPRESS_ANCHOR_COST_LUMINETH,
  FACTION_PRESETS,
  GameAction,
  getDeployableNodes,
  getEligibleWatchtowerNodes,
  getMaxInfluence,
  getMaxInfluenceForPlayerCount,
  getRecruitGoldCost,
  getVanguardDeployableNodes,
  HEAL_LUMINETH_COST,
  INFLUENCE_COST_GOLD,
  MAX_INFLUENCE_2P,
  MAX_INFLUENCE_3P_4P,
  MAX_TURNS,
  pickRandomAIPersonalities,
  RECRUIT_GROUND_COST_GOLD,
  RECRUIT_WINGED_COST_GOLD,
  SURCHARGE_COST_GOLD,
  SURCHARGE_COST_LUMINETH,
} from '../engine/gameReducer';
import {
  AIDifficulty,
  AIPersonality,
  DeckType,
  GameMode,
  GameState,
  OnlineSessionInfo,
  PlayerId,
  UnitType,
} from '../types/game';
import {
  isValidRoomCode,
  normalizeRoomCode,
  ONLINE_GUEST_DEFAULT_NAME,
  ONLINE_HOST_DEFAULT_NAME,
} from '../services/onlineSync';

const ALL_PLAYER_IDS: PlayerId[] = ['p1', 'p2', 'p3', 'p4'];
const AI_DIFFICULTIES: AIDifficulty[] = ['easy', 'normal', 'hard'];
const AI_PERSONALITIES: AIPersonality[] = ['batisseur', 'arcaniste', 'opportuniste'];

function buildRandomPersonalitiesMap(): Record<PlayerId, AIPersonality> {
  const picked = pickRandomAIPersonalities(3);
  return {
    p1: 'opportuniste',
    p2: picked[0],
    p3: picked[1],
    p4: picked[2],
  };
}

function renderFactionMark(id: PlayerId, color: string) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
      {id === 'p1' ? (
        <polygon points="5,0 10,5 5,10 0,5" fill={color} />
      ) : id === 'p2' ? (
        <polygon points="5,0 9.5,2.5 9.5,7.5 5,10 0.5,7.5 0.5,2.5" fill={color} />
      ) : id === 'p3' ? (
        <polygon points="1,1 9,1 9,5.5 5,10 1,5.5" fill={color} />
      ) : (
        <rect x="1" y="1" width="8" height="8" rx="1.5" fill={color} />
      )}
    </svg>
  );
}

interface ModalsProps {
  state: GameState;
  hasSavedGame: boolean;
  showAidModal: boolean;
  onCloseAid: () => void;
  eventOverlay?: { id: string; triggeredTurn: number } | null;
  onCloseEventOverlay?: () => void;
  onResumeSaved: () => void;
  dispatch: React.Dispatch<GameAction>;
  onlineSession?: OnlineSessionInfo | null;
  authUser?: { uid: string; displayName: string | null; isAnonymous: boolean } | null;
  needsGoogleSignIn?: boolean;
  onlineBusy?: boolean;
  onlineError?: string | null;
  initialRoomCode?: string | null;
  linkCopied?: boolean;
  onEnsureOnlineAuth?: () => void;
  onSignInWithGoogle?: () => void;
  onCreateOnlineRoom?: (hostName: string, startingNodes: string[]) => void;
  onJoinOnlineRoom?: (roomCode: string, guestName: string) => void;
  onCancelWaitingRoom?: () => void;
  onCopyInviteLink?: () => void;
  onClearOnlineError?: () => void;
}

export const InteractiveModals: React.FC<ModalsProps> = ({
  state,
  hasSavedGame,
  showAidModal,
  onCloseAid,
  eventOverlay = null,
  onCloseEventOverlay,
  onResumeSaved,
  dispatch,
  onlineSession = null,
  authUser = null,
  needsGoogleSignIn = false,
  onlineBusy = false,
  onlineError = null,
  initialRoomCode = null,
  linkCopied = false,
  onEnsureOnlineAuth,
  onSignInWithGoogle,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onCancelWaitingRoom,
  onCopyInviteLink,
  onClearOnlineError,
}) => {
  const { openCardZoom } = useCardZoom();
  useEffect(() => {
    if (!eventOverlay || !onCloseEventOverlay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseEventOverlay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [eventOverlay, onCloseEventOverlay]);
  // Setup Modal local fields
  const [mode, setMode] = useState<GameMode>(() =>
    initialRoomCode ? 'online_2p' : 'vs_ai',
  );
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('normal');
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(2);
  const [playerNames, setPlayerNames] = useState<Record<PlayerId, string>>({
    p1: FACTION_PRESETS.p1.humanName,
    p2: FACTION_PRESETS.p2.aiName,
    p3: FACTION_PRESETS.p3.aiName,
    p4: FACTION_PRESETS.p4.aiName,
  });
  const [aiPersonalities, setAiPersonalities] = useState<Record<PlayerId, AIPersonality>>(() =>
    buildRandomPersonalitiesMap(),
  );
  const [startingNodes, setStartingNodes] = useState<string[]>(() =>
    pickVariedStartingNodes(2),
  );

  // Online Lobby local fields
  const [onlineHostName, setOnlineHostName] = useState<string>(ONLINE_HOST_DEFAULT_NAME);
  const [onlineGuestName, setOnlineGuestName] = useState<string>(ONLINE_GUEST_DEFAULT_NAME);
  const [joinRoomCode, setJoinRoomCode] = useState<string>(initialRoomCode ?? '');

  useEffect(() => {
    if (initialRoomCode) {
      setMode('online_2p');
      setJoinRoomCode(initialRoomCode);
    }
  }, [initialRoomCode]);

  useEffect(() => {
    if (state.phase === 'setup' && mode === 'online_2p' && !authUser && !needsGoogleSignIn) {
      onEnsureOnlineAuth?.();
    }
  }, [state.phase, mode, authUser, needsGoogleSignIn, onEnsureOnlineAuth]);

  useEffect(() => {
    if (state.phase === 'setup') {
      setStartingNodes((prev) => pickVariedStartingNodes(playerCount, prev));
      setAiPersonalities(buildRandomPersonalitiesMap());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);

  // Deploy Modal local fields
  const [deployUnitType, setDeployUnitType] = useState<UnitType>('ground');
  const [deployNodeId, setDeployNodeId] = useState<string>('');

  // Card choice helper states
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>('');
  const [selectedTargetPlayerId, setSelectedTargetPlayerId] = useState<PlayerId | ''>('');
  const [tradeDir, setTradeDir] = useState<'g2l' | 'l2g'>('g2l');
  const [tradeQty, setTradeQty] = useState<number>(1);

  // Breach choice states
  const [breachUnitId, setBreachUnitId] = useState<string>('');
  const [breachPenalty, setBreachPenalty] = useState<'gold' | 'card'>('gold');
  const [breachCardId, setBreachCardId] = useState<string>('');

  // Official Reference Aid tab
  const [aidTab, setAidTab] = useState<'balance' | 'movement' | 'player' | 'board'>('balance');

  const handleModeChange = (nextMode: GameMode) => {
    setMode(nextMode);
    onClearOnlineError?.();
    if (nextMode === 'online_2p') {
      setStartingNodes((prev) =>
        prev.length === 2 ? prev : pickVariedStartingNodes(2),
      );
      if (!authUser && !needsGoogleSignIn) {
        onEnsureOnlineAuth?.();
      }
      return;
    }
    setPlayerNames((prev) => {
      const updated = { ...prev };
      (['p2', 'p3', 'p4'] as PlayerId[]).forEach((pid) => {
        const preset = FACTION_PRESETS[pid];
        if (prev[pid] === preset.humanName || prev[pid] === preset.aiName) {
          updated[pid] = nextMode === 'vs_ai' ? preset.aiName : preset.humanName;
        }
      });
      return updated;
    });
  };

  const handlePlayerCountChange = (nextCount: 2 | 3 | 4) => {
    setPlayerCount(nextCount);
    setStartingNodes(pickVariedStartingNodes(nextCount));
  };

  const handleRerollSpawns = () => {
    setStartingNodes((prev) => pickVariedStartingNodes(playerCount, prev));
  };

  const handleSelectSpawnNode = (seatIndex: number, nextNodeId: string) => {
    setStartingNodes((prev) => {
      const copy = [...prev];
      const existingIdx = copy.indexOf(nextNodeId);
      if (existingIdx !== -1 && existingIdx !== seatIndex) {
        copy[existingIdx] = copy[seatIndex];
      }
      copy[seatIndex] = nextNodeId;
      return copy;
    });
  };

  // ================= 0. ONLINE WAITING ROOM OVERLAY =================
  if (onlineSession && onlineSession.status === 'waiting') {
    const spacedCode = onlineSession.roomCode.split('').join(' ');
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060b16]/90 p-4 backdrop-blur-md">
        <div className="w-full max-w-lg rounded-lg border border-[#14b8a6]/50 bg-[#111827] p-6 shadow-2xl space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-[#a1834f]/25 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#14b8a6]/50 bg-[#0b2430]">
                <Globe className="h-5 w-5 text-[#2dd4bf]" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#f3ead8]">
                  Salon multijoueur créé
                </h2>
                <p className="text-xs text-[#94a3b8]">
                  Vous jouez :{' '}
                  <strong style={{ color: FACTION_PRESETS.p1.color }}>
                    {onlineSession.hostName}
                  </strong>{' '}
                  (Joueur 1)
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#a1834f]/40 bg-[#090f1d] px-5 py-6 text-center space-y-2">
            <div className="text-[11px] uppercase tracking-[0.2em] text-[#94a3b8]">
              Code du salon à partager
            </div>
            <div className="font-mono-num text-4xl sm:text-5xl font-bold tracking-[0.22em] text-[#fef3c7] select-all">
              {spacedCode}
            </div>
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={onCopyInviteLink}
                className="flex items-center gap-2 rounded-md border border-[#14b8a6]/60 bg-[#0e3240] hover:bg-[#134254] px-4 py-2 text-xs font-semibold text-[#ccfbf1] transition-colors cursor-pointer"
              >
                {linkCopied ? (
                  <>
                    <Check className="h-4 w-4 text-[#34d399]" />
                    <span>Lien d’invitation copié !</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[#2dd4bf]" />
                    <span>Copier le lien d’invitation</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2.5 rounded-md border border-[#14b8a6]/30 bg-[#0b1b26] px-4 py-3 text-sm text-[#e2e8f0]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2dd4bf] shrink-0" />
            <span>En attente du second joueur...</span>
          </div>

          <p className="text-center text-[11px] text-[#94a3b8]">
            La partie démarrera automatiquement dès que votre adversaire aura rejoint en tant que{' '}
            <strong style={{ color: FACTION_PRESETS.p2.color }}>
              {ONLINE_GUEST_DEFAULT_NAME}
            </strong>{' '}
            (Joueur 2).
          </p>

          <div className="flex justify-end border-t border-[#a1834f]/20 pt-3">
            <button
              type="button"
              onClick={onCancelWaitingRoom}
              className="rounded border border-[#a1834f]/40 bg-[#1a2234] hover:bg-[#263148] px-4 py-2 text-xs font-medium text-[#cbd5e1] hover:text-white transition-colors cursor-pointer"
            >
              Annuler le salon
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ================= 1. SETUP / TITLE OVERLAY =================
  if (state.phase === 'setup') {
    const activeSeatIds = ALL_PLAYER_IDS.slice(0, playerCount);
    const normalizedJoinCode = normalizeRoomCode(joinRoomCode);
    const joinCodeReady = isValidRoomCode(normalizedJoinCode);

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060b16]/90 p-4 backdrop-blur-md">
        <div className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#a1834f]/50 bg-[#111827] shadow-2xl">
          {/* Top illustrated banner strip */}
          <div className="relative h-36 sm:h-40 w-full shrink-0 overflow-hidden border-b border-[#a1834f]/35">
            <img
              src={OFFICIAL_ASSETS.mapImage}
              alt="Carte du monde de Kaelimnor"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#111827] via-[#111827]/45 to-transparent" />
            <div className="absolute bottom-3.5 left-6 right-6 flex items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-[0.14em] text-[#f3ead8]">
                  KAELIMNOR
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#cbd5e1]">
                  Stratégie déterministe sans dés · Graphe de cités · Balance Arcanie ↔ Parmiologie
                </p>
              </div>
              <div className="hidden sm:block text-right text-xs text-[#94a3b8]">
                <div>
                  {MAX_TURNS} tours · {getMaxInfluenceForPlayerCount(mode === 'online_2p' ? 2 : playerCount)} Influence · 90 cartes · 20 évènements
                </div>
                <div className="text-[#d97706] mt-0.5">Prototype Web V3</div>
              </div>
            </div>
          </div>

          <div className="overflow-y-auto p-5 sm:p-6 space-y-5">
            {/* Mode Selection (3 modes: Solo vs AI, Local Hotseat, Online Multiplayer) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => handleModeChange('vs_ai')}
                className={`flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors cursor-pointer ${
                  mode === 'vs_ai'
                    ? 'border-[#38bdf8] bg-[#38bdf8]/12'
                    : 'border-[#a1834f]/30 bg-[#1a2234] hover:border-[#a1834f]/60'
                }`}
              >
                <Bot className="h-5 w-5 text-[#38bdf8] mt-0.5 shrink-0" />
                <div>
                  <div className="font-display text-sm font-bold text-[#f3ead8]">
                    Solo contre IA
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-[#94a3b8]">
                    Affrontez 1 à 3 factions automatisées déterministes.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('local_2p')}
                className={`flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors cursor-pointer ${
                  mode === 'local_2p'
                    ? 'border-[#d97706] bg-[#d97706]/12'
                    : 'border-[#a1834f]/30 bg-[#1a2234] hover:border-[#a1834f]/60'
                }`}
              >
                <Users className="h-5 w-5 text-[#d97706] mt-0.5 shrink-0" />
                <div>
                  <div className="font-display text-sm font-bold text-[#f3ead8]">
                    Multijoueur Local
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-[#94a3b8]">
                    De 2 à 4 joueurs sur le même écran, tour par tour.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('online_2p')}
                className={`flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors cursor-pointer ${
                  mode === 'online_2p'
                    ? 'border-[#14b8a6] bg-[#14b8a6]/14'
                    : 'border-[#a1834f]/30 bg-[#1a2234] hover:border-[#14b8a6]/60'
                }`}
              >
                <Globe className="h-5 w-5 text-[#2dd4bf] mt-0.5 shrink-0" />
                <div>
                  <div className="font-display text-sm font-bold text-[#f3ead8]">
                    Multijoueur en ligne
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-[#94a3b8]">
                    2 joueurs à distance en temps réel via code à 4 lettres.
                  </p>
                </div>
              </button>
            </div>

            {/* ONLINE MULTIPLAYER LOBBY */}
            {mode === 'online_2p' ? (
              <div className="space-y-4">
                {onlineError && (
                  <div className="flex items-start gap-2 rounded-md border border-[#f43f5e]/55 bg-[#2a0f18] px-3.5 py-2.5 text-xs text-[#fecdd3]">
                    <AlertCircle className="h-4 w-4 text-[#fb7185] mt-0.5 shrink-0" />
                    <span>{onlineError}</span>
                  </div>
                )}

                {!authUser ? (
                  <div className="rounded-lg border border-[#14b8a6]/40 bg-[#0b1824] p-5 text-center space-y-3">
                    {onlineBusy && !needsGoogleSignIn ? (
                      <div className="flex items-center justify-center gap-2.5 text-sm text-[#ccfbf1]">
                        <Loader2 className="h-4 w-4 animate-spin text-[#2dd4bf]" />
                        <span>Initialisation de la session multijoueur...</span>
                      </div>
                    ) : (
                      <>
                        <div className="font-display text-sm font-bold text-[#f3ead8]">
                          Connexion requise pour jouer en ligne
                        </div>
                        <p className="text-xs text-[#94a3b8] max-w-md mx-auto">
                          Connectez-vous en un clic pour créer un salon ou rejoindre un ami avec un code à 4 lettres. Votre session restera synchronisée même si vous rafraîchissez la page.
                        </p>
                        <div className="pt-1 flex justify-center">
                          <button
                            type="button"
                            disabled={onlineBusy}
                            onClick={onSignInWithGoogle}
                            className="flex items-center gap-2 rounded-md bg-[#14b8a6] hover:bg-[#0d9488] px-5 py-2.5 text-sm font-bold text-[#042f2e] shadow-md transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {onlineBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <LogIn className="h-4 w-4" />
                            )}
                            <span>Se connecter avec Google</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Option 1: Créer une partie */}
                    <div className="flex flex-col justify-between rounded-lg border border-[#38bdf8]/40 bg-[#0d1626] p-4 space-y-3.5">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <PlusCircle className="h-4 w-4 text-[#38bdf8]" />
                            <h3 className="font-display text-sm font-bold text-[#f3ead8]">
                              Créer une partie
                            </h3>
                          </div>
                          <span
                            className="flex items-center gap-1.5 text-[11px] font-semibold"
                            style={{ color: FACTION_PRESETS.p1.color }}
                          >
                            {renderFactionMark('p1', FACTION_PRESETS.p1.color)}
                            Joueur 1
                          </span>
                        </div>

                        <p className="text-xs text-[#94a3b8]">
                          Génère un code unique à 4 lettres et un lien d’invitation. Vous incarnez{' '}
                          <strong style={{ color: FACTION_PRESETS.p1.color }}>
                            {ONLINE_HOST_DEFAULT_NAME}
                          </strong>
                          .
                        </p>

                        <label className="block space-y-1 text-[11px] text-[#cbd5e1]">
                          <span>Votre nom de faction (Joueur 1)</span>
                          <input
                            type="text"
                            maxLength={36}
                            value={onlineHostName}
                            onChange={(e) => setOnlineHostName(e.target.value)}
                            placeholder={ONLINE_HOST_DEFAULT_NAME}
                            className="w-full rounded border border-[#a1834f]/35 bg-[#080d18] px-2.5 py-1.5 text-sm text-[#f3ead8] focus:border-[#38bdf8] focus:outline-none"
                          />
                        </label>

                        <div className="flex items-center justify-between gap-2 rounded border border-[#a1834f]/25 bg-[#090f1d] px-2.5 py-2 text-[11px] text-[#94a3b8]">
                          <span className="truncate">
                            Départs :{' '}
                            <strong className="text-[#e8d5a8]">
                              {NODE_BY_ID[startingNodes[0]]?.name ?? '—'}
                            </strong>{' '}
                            vs{' '}
                            <strong className="text-[#e8d5a8]">
                              {NODE_BY_ID[startingNodes[1]]?.name ?? '—'}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setStartingNodes((prev) => pickVariedStartingNodes(2, prev))
                            }
                            title="Mélanger les cités de départ"
                            className="flex items-center gap-1 rounded border border-[#a1834f]/40 bg-[#1a2234] hover:border-[#38bdf8] px-2 py-0.5 text-[10.5px] text-[#f3ead8] shrink-0 cursor-pointer"
                          >
                            <Shuffle className="h-3 w-3 text-[#38bdf8]" />
                            <span>Mélanger</span>
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={onlineBusy}
                        onClick={() =>
                          onCreateOnlineRoom?.(
                            onlineHostName,
                            startingNodes.slice(0, 2),
                          )
                        }
                        className="flex w-full items-center justify-center gap-2 rounded bg-[#d97706] hover:bg-[#b45309] px-4 py-2.5 text-sm font-bold text-[#1a0f04] shadow-md transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {onlineBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="h-4 w-4 fill-current" />
                        )}
                        <span>Créer une partie</span>
                      </button>
                    </div>

                    {/* Option 2: Rejoindre une partie */}
                    <div className="flex flex-col justify-between rounded-lg border border-[#fb7185]/40 bg-[#161020] p-4 space-y-3.5">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <LogIn className="h-4 w-4 text-[#fb7185]" />
                            <h3 className="font-display text-sm font-bold text-[#f3ead8]">
                              Rejoindre une partie
                            </h3>
                          </div>
                          <span
                            className="flex items-center gap-1.5 text-[11px] font-semibold"
                            style={{ color: FACTION_PRESETS.p2.color }}
                          >
                            {renderFactionMark('p2', FACTION_PRESETS.p2.color)}
                            Joueur 2
                          </span>
                        </div>

                        <p className="text-xs text-[#94a3b8]">
                          Saisissez le code à 4 lettres communiqué par l’hôte. Vous incarnez{' '}
                          <strong style={{ color: FACTION_PRESETS.p2.color }}>
                            {ONLINE_GUEST_DEFAULT_NAME}
                          </strong>
                          .
                        </p>

                        <label className="block space-y-1 text-[11px] text-[#cbd5e1]">
                          <span>Votre nom de faction (Joueur 2)</span>
                          <input
                            type="text"
                            maxLength={36}
                            value={onlineGuestName}
                            onChange={(e) => setOnlineGuestName(e.target.value)}
                            placeholder={ONLINE_GUEST_DEFAULT_NAME}
                            className="w-full rounded border border-[#a1834f]/35 bg-[#080d18] px-2.5 py-1.5 text-sm text-[#f3ead8] focus:border-[#fb7185] focus:outline-none"
                          />
                        </label>

                        <label className="block space-y-1 text-[11px] text-[#cbd5e1]">
                          <span>Code du salon (4 lettres)</span>
                          <input
                            type="text"
                            maxLength={4}
                            value={joinRoomCode}
                            onChange={(e) => {
                              onClearOnlineError?.();
                              setJoinRoomCode(normalizeRoomCode(e.target.value));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && joinCodeReady && !onlineBusy) {
                                onJoinOnlineRoom?.(normalizedJoinCode, onlineGuestName);
                              }
                            }}
                            placeholder="Ex : KLMN"
                            className="w-full rounded border border-[#a1834f]/45 bg-[#080d18] px-3 py-2 text-center font-mono-num text-xl font-bold tracking-[0.28em] uppercase text-[#fef3c7] placeholder:text-[#475569] placeholder:tracking-normal placeholder:text-sm focus:border-[#14b8a6] focus:outline-none"
                          />
                        </label>
                      </div>

                      <button
                        type="button"
                        disabled={!joinCodeReady || onlineBusy}
                        onClick={() =>
                          onJoinOnlineRoom?.(normalizedJoinCode, onlineGuestName)
                        }
                        className="flex w-full items-center justify-center gap-2 rounded bg-[#14b8a6] hover:bg-[#0d9488] px-4 py-2.5 text-sm font-bold text-[#042f2e] shadow-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {onlineBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Globe className="h-4 w-4" />
                        )}
                        <span>Rejoindre</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* AI Difficulty Selector (visible in Solo vs AI mode) */}
                {mode === 'vs_ai' && (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-medium text-[#e8d5a8]">
                        Difficulté de l’IA
                      </span>
                      <span className="text-[11px] text-[#94a3b8]">
                        {AI_DIFFICULTY_META[aiDifficulty].shortDesc}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {AI_DIFFICULTIES.map((diff) => {
                        const meta = AI_DIFFICULTY_META[diff];
                        const isSelected = aiDifficulty === diff;
                        const activeAccent =
                          diff === 'easy'
                            ? 'border-[#34d399] bg-[#34d399]/15 text-[#d1fae5]'
                            : diff === 'normal'
                              ? 'border-[#38bdf8] bg-[#38bdf8]/15 text-[#e0f2fe]'
                              : 'border-[#fb7185] bg-[#fb7185]/15 text-[#ffe4e6]';
                        return (
                          <button
                            key={diff}
                            type="button"
                            onClick={() => setAiDifficulty(diff)}
                            className={`rounded-md border px-3 py-2 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? activeAccent
                                : 'border-[#a1834f]/30 bg-[#1a2234] text-[#cbd5e1] hover:border-[#a1834f]/60'
                            }`}
                          >
                            <div className="font-display text-sm font-bold whitespace-nowrap">
                              {meta.label}
                            </div>
                            <div className="text-[10.5px] text-[#94a3b8] truncate">
                              {diff === 'easy'
                                ? 'Accessible · 30% sous-optimal'
                                : diff === 'normal'
                                  ? 'Cohérent · Selon profil'
                                  : `Optimal · Balance & ${BASE_GROUND_MOVE_POINTS}/${BASE_WINGED_MOVE_POINTS} PM`}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Number of Opponents / Players Selector */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-medium text-[#e8d5a8]">
                      Nombre de factions dans la partie
                    </span>
                    <span className="text-[11px] text-[#94a3b8]">
                      {mode === 'vs_ai'
                        ? `Vous contre ${playerCount - 1} ${playerCount - 1 > 1 ? 'adversaires IA' : 'adversaire IA'}`
                        : `${playerCount} joueurs locaux`}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {([2, 3, 4] as const).map((count) => {
                      const isSelected = playerCount === count;
                      const oppCount = count - 1;
                      return (
                        <button
                          key={count}
                          type="button"
                          onClick={() => handlePlayerCountChange(count)}
                          className={`rounded-md border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[#d97706] bg-[#d97706]/18 text-[#fef3c7]'
                              : 'border-[#a1834f]/30 bg-[#1a2234] text-[#cbd5e1] hover:border-[#a1834f]/60'
                          }`}
                        >
                          <div className="font-display text-sm font-bold whitespace-nowrap">
                            {count} Joueurs
                          </div>
                          <div className="text-[11px] text-[#94a3b8] whitespace-nowrap">
                            Contre {oppCount} {oppCount > 1 ? 'adversaires' : 'adversaire'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Factions & Varied Starting Citadels */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#e8d5a8]">
                      <MapPin className="h-3.5 w-3.5 text-[#d97706]" />
                      <span>Factions & Points d’apparition aléatoires</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRerollSpawns}
                      className="flex items-center gap-1.5 rounded border border-[#a1834f]/45 bg-[#1a2234] hover:border-[#d97706] hover:bg-[#242e44] px-2.5 py-1 text-xs font-medium text-[#f3ead8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Shuffle className="h-3.5 w-3.5 text-[#38bdf8]" />
                      <span>Mélanger les départs</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeSeatIds.map((pid, idx) => {
                      const preset = FACTION_PRESETS[pid];
                      const isSeatAI = mode === 'vs_ai' && idx > 0;
                      const spawnId = startingNodes[idx] ?? SPAWN_CANDIDATE_NODE_IDS[idx];
                      const seatTitle =
                        idx === 0
                          ? 'Joueur 1'
                          : isSeatAI
                            ? `Adversaire IA ${idx}`
                            : `Joueur ${idx + 1}`;

                      return (
                        <div
                          key={pid}
                          className="rounded-md border border-[#a1834f]/30 bg-[#0d1424] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className="flex items-center gap-1.5 font-semibold"
                              style={{ color: preset.color }}
                            >
                              {renderFactionMark(pid, preset.color)}
                              {seatTitle}
                            </span>
                            <span className="text-[11px] text-[#94a3b8]">{preset.shapeLabel}</span>
                          </div>

                          <input
                            type="text"
                            aria-label={`Nom de ${seatTitle}`}
                            value={playerNames[pid]}
                            onChange={(e) =>
                              setPlayerNames((prev) => ({ ...prev, [pid]: e.target.value }))
                            }
                            className="w-full rounded border border-[#a1834f]/30 bg-[#080d18] px-2.5 py-1.5 text-sm text-[#f3ead8] focus:border-[#d97706] focus:outline-none"
                          />

                          <label className="flex items-center justify-between gap-2 text-[11px] text-[#94a3b8]">
                            <span className="shrink-0">Départ :</span>
                            <select
                              aria-label={`Cité de départ de ${seatTitle}`}
                              value={spawnId}
                              onChange={(e) => handleSelectSpawnNode(idx, e.target.value)}
                              className="min-w-0 flex-1 rounded border border-[#a1834f]/30 bg-[#141c2e] px-2 py-1 text-xs text-[#f3ead8] focus:border-[#38bdf8] focus:outline-none cursor-pointer"
                            >
                              {SPAWN_CANDIDATE_NODE_IDS.map((nId) => (
                                <option key={nId} value={nId}>
                                  {NODE_BY_ID[nId]?.name ?? nId}
                                </option>
                              ))}
                            </select>
                          </label>

                          {isSeatAI && (
                            <label className="flex items-center justify-between gap-2 text-[11px] text-[#94a3b8]">
                              <span className="shrink-0">Profil :</span>
                              <select
                                aria-label={`Profil de personnalité de ${seatTitle}`}
                                value={aiPersonalities[pid]}
                                onChange={(e) =>
                                  setAiPersonalities((prev) => ({
                                    ...prev,
                                    [pid]: e.target.value as AIPersonality,
                                  }))
                                }
                                className="min-w-0 flex-1 rounded border border-[#a1834f]/30 bg-[#141c2e] px-2 py-1 text-xs text-[#cbd5e1] focus:border-[#d97706] focus:outline-none cursor-pointer"
                              >
                                {AI_PERSONALITIES.map((pers) => (
                                  <option key={pers} value={pers}>
                                    {AI_PERSONALITY_META[pers].label} ({AI_PERSONALITY_META[pers].shortDesc.split(' · ')[0]})
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* Key Rules Digest */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-[#a1834f]/20 pt-4 text-xs text-[#cbd5e1]">
              <div>
                <div className="font-display font-semibold text-[#e8d5a8]">3 Conditions de fin</div>
                <p className="mt-1 text-[11px] text-[#94a3b8]">
                  {MAX_INFLUENCE_2P} cubes d’Influence à 2J ({MAX_INFLUENCE_3P_4P} à 3–4J · {INFLUENCE_COST_GOLD} Or + ancrage · max 1/tour), fin du {MAX_TURNS}e tour, ou 2 pioches épuisées.
                </p>
              </div>
              <div>
                <div className="font-display font-semibold text-[#e8d5a8]">Surcharge & Évènements</div>
                <p className="mt-1 text-[11px] text-[#94a3b8]">
                  Surcharge : +1 PA ({SURCHARGE_COST_GOLD} Or + {SURCHARGE_COST_LUMINETH} Lum., 1/tour). Évènement mondial dès le Tour 2 puis tous les {EVENT_INTERVAL_TURNS} tours (20 cartes).
                </p>
              </div>
              <div>
                <div className="font-display font-semibold text-[#e8d5a8]">Kra’els & Attrition (max 3)</div>
                <p className="mt-1 text-[11px] text-[#94a3b8]">
                  Ailé ({RECRUIT_WINGED_COST_GOLD} Or · F1 · {BASE_WINGED_MOVE_POINTS} PM · Vol/Survol/Esquive) · Non ailé ({RECRUIT_GROUND_COST_GOLD} Or · F2 · {BASE_GROUND_MOVE_POINTS} PM). Mobilisation 1 tour · 1 Blessure chacun.
                </p>
              </div>
            </div>

            {/* CTA Actions (local & solo modes only; online uses Create/Join cards directly) */}
            {mode !== 'online_2p' && (
              <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                {hasSavedGame && (
                  <button
                    type="button"
                    onClick={onResumeSaved}
                    className="rounded border border-[#a1834f]/50 bg-[#1e293b] hover:bg-[#334155] px-4 py-2.5 text-sm font-medium text-[#f3ead8] transition-colors cursor-pointer"
                  >
                    Reprendre la partie sauvegardée
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    dispatch({
                      type: 'START_GAME',
                      mode,
                      aiDifficulty,
                      playerCount,
                      playerNames,
                      aiPersonalities: mode === 'vs_ai' ? aiPersonalities : undefined,
                      startingNodes,
                    })
                  }
                  className="flex items-center gap-2 rounded bg-[#d97706] hover:bg-[#b45309] px-6 py-2.5 text-sm font-bold text-[#1a0f04] shadow-lg transition-colors cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Lancer la partie</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ================= 2. VICTORY / GAME OVER MODAL =================
  if (state.phase === 'game_over' && state.victory) {
    const v = state.victory;
    const maxInf = getMaxInfluence(state);
    const winnerName =
      v.winner === 'draw' ? 'Égalité parfaite' : state.players[v.winner].name;
    const winnerColor =
      v.winner === 'draw' ? '#14b8a6' : state.players[v.winner].color;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060b16]/85 p-4 backdrop-blur-sm">
        <div className="w-full max-w-2xl rounded-lg border border-[#d97706]/60 bg-[#111827] p-6 shadow-2xl">
          <div className="flex items-center gap-3 border-b border-[#a1834f]/30 pb-4">
            <Trophy className="h-8 w-8 text-[#fbbf24] shrink-0" />
            <div>
              <div className="text-xs text-[#94a3b8]">{v.reasonLabel}</div>
              <h2 className="font-display text-2xl font-bold" style={{ color: winnerColor }}>
                {v.winner === 'draw' ? winnerName : `Victoire de ${winnerName}`}
              </h2>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto rounded border border-[#a1834f]/25">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1a2234] text-[#e8d5a8]">
                <tr>
                  <th className="px-3 py-2 font-display">Critère</th>
                  {state.playerOrder.map((pid) => (
                    <th
                      key={pid}
                      className="px-3 py-2 text-right whitespace-nowrap"
                      style={{ color: state.players[pid].color }}
                    >
                      {state.players[pid].name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#a1834f]/15 font-mono-num">
                <tr>
                  <td className="px-3 py-2 text-[#cbd5e1] font-sans">Cubes d’Influence sur la carte</td>
                  {state.playerOrder.map((pid) => (
                    <td key={pid} className="px-3 py-2 text-right font-bold text-[#f3ead8]">
                      {v.scores[pid]?.influenceOnMap ?? 0} / {maxInf}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-[#cbd5e1] font-sans">Départage 1 · Lumineths</td>
                  {state.playerOrder.map((pid) => (
                    <td key={pid} className="px-3 py-2 text-right text-[#38bdf8]">
                      {v.scores[pid]?.lumineths ?? 0}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-[#cbd5e1] font-sans">Départage 2 · Or en réserve</td>
                  {state.playerOrder.map((pid) => (
                    <td key={pid} className="px-3 py-2 text-right text-[#fbbf24]">
                      {v.scores[pid]?.gold ?? 0}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-[#cbd5e1] font-sans">Départage 3 · Tours de guet</td>
                  {state.playerOrder.map((pid) => (
                    <td key={pid} className="px-3 py-2 text-right text-[#e8d5a8]">
                      {v.scores[pid]?.watchtowers ?? 0}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => dispatch({ type: 'NEW_GAME_SETUP' })}
              className="rounded bg-[#d97706] hover:bg-[#b45309] px-5 py-2 text-sm font-bold text-[#1a0f04] transition-colors cursor-pointer"
            >
              Nouvelle partie
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ================= 3. OFFICIAL REFERENCE SHEETS MODAL =================
  if (showAidModal) {
    const aidSrc =
      aidTab === 'balance'
        ? OFFICIAL_ASSETS.aidBalance
        : aidTab === 'movement'
          ? OFFICIAL_ASSETS.aidMovement
          : aidTab === 'player'
            ? OFFICIAL_ASSETS.aidPlayer
            : OFFICIAL_ASSETS.commandBoard;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060b16]/85 p-4 backdrop-blur-sm">
        <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#a1834f]/50 bg-[#111827] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#a1834f]/30 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-bold text-[#e8d5a8]">
                Aides de jeu & Règles actives · Kaelimnor V3
              </span>
            </div>
            <button
              type="button"
              onClick={onCloseAid}
              className="rounded p-1 text-[#94a3b8] hover:bg-[#1e293b] hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="border-b border-[#38bdf8]/25 bg-[#0b1324] px-4 py-2 text-[11.5px] text-[#e2e8f0] flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong className="text-[#fbbf24]">Victoire Influence :</strong> {MAX_INFLUENCE_2P} cubes à 2J · {MAX_INFLUENCE_3P_4P} cubes à 3–4J (max 1/tour)
            </span>
            <span>
              <strong className="text-[#38bdf8]">Déplacement :</strong> Sol {BASE_GROUND_MOVE_POINTS} PM · Ailé {BASE_WINGED_MOVE_POINTS} PM (+{BOOST_MOVE_BONUS_PM} PM pour 1 Lum. · Shift+clic : grouper)
            </span>
            <span>
              <strong className="text-[#38bdf8]">Vol (Ailé) :</strong> -1 PM terrains · survole ennemis & Sables · Océan Sombre · Esquive aérienne
            </span>
            <span>
              <strong className="text-[#fbbf24]">Évènements :</strong> 1 évènement aléatoire global dès le Tour 2 puis tous les {EVENT_INTERVAL_TURNS} tours (Tours 2, 6, 10, 14, 18)
            </span>
          </div>

          <div className="flex items-center gap-1.5 border-b border-[#a1834f]/20 bg-[#0d1424] px-4 py-2 overflow-x-auto">
            {(
              [
                ['balance', 'Balance Arcanie ↔ Parmiologie'],
                ['movement', `Déplacements (${BASE_GROUND_MOVE_POINTS}/${BASE_WINGED_MOVE_POINTS} PM) & Coûts`],
                ['player', 'Fiche Aide-Mémoire'],
                ['board', 'Plateau de Commandement'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAidTab(key)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  aidTab === key
                    ? 'bg-[#d97706] text-[#1a0f04] font-semibold'
                    : 'bg-[#1a2234] text-[#cbd5e1] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-auto bg-[#080d18] p-4 flex items-center justify-center">
            <img
              src={aidSrc}
              alt={`Aide de jeu Kaelimnor : ${aidTab}`}
              referrerPolicy="no-referrer"
              className="max-h-[68vh] w-auto rounded border border-[#a1834f]/35 shadow-xl"
            />
          </div>
        </div>
      </div>
    );
  }

  // ================= 3B. WORLD EVENT OVERLAY ANNOUNCEMENT MODAL =================
  if (eventOverlay) {
    const evDef = WORLD_EVENT_BY_ID[eventOverlay.id];
    if (evDef) {
      const eventNum = getEventNumberForTurn(eventOverlay.triggeredTurn);
      return (
        <div
          onClick={() => onCloseEventOverlay?.()}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040814]/82 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg overflow-hidden rounded-xl border-2 bg-[#0d1527] shadow-2xl"
            style={{
              borderColor: evDef.accentColor,
              boxShadow: `0 0 42px ${evDef.accentColor}38, 0 24px 60px rgba(0,0,0,0.75)`,
            }}
          >
            {/* Top decorative accent bar */}
            <div
              className="h-1.5 w-full"
              style={{
                background: `linear-gradient(90deg, transparent, ${evDef.accentColor}, transparent)`,
              }}
            />
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-lg border bg-[#091020] shrink-0"
                    style={{ borderColor: `${evDef.accentColor}88` }}
                  >
                    <Sparkles className="h-5 w-5" style={{ color: evDef.accentColor }} />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#e8d5a8]">
                      Évènement Mondial · Tour {eventOverlay.triggeredTurn} ({eventNum}/5)
                    </div>
                    <h2
                      className="font-display text-xl sm:text-2xl font-bold leading-tight"
                      style={{ color: evDef.accentColor }}
                    >
                      {evDef.name}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onCloseEventOverlay?.()}
                  aria-label="Fermer l’évènement"
                  className="rounded p-1 text-[#94a3b8] hover:bg-[#1e293b] hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <p className="text-xs sm:text-sm italic text-[#cbd5e1] border-l-2 pl-3" style={{ borderColor: `${evDef.accentColor}80` }}>
                « {evDef.flavor} »
              </p>

              <div className="space-y-2.5">
                {evDef.immediateEffect && (
                  <div className="rounded-lg border border-[#fbbf24]/45 bg-[#1b1710] px-3.5 py-2.5 text-xs sm:text-sm text-[#fef3c7]">
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#fbbf24] mb-0.5">
                      Effet immédiat (appliqué)
                    </div>
                    <div>{evDef.immediateEffect}</div>
                  </div>
                )}

                <div
                  className="rounded-lg border bg-[#091020] px-3.5 py-3 text-xs sm:text-sm text-[#f3ead8]"
                  style={{ borderColor: `${evDef.accentColor}66` }}
                >
                  <div
                    className="text-[10.5px] font-bold uppercase tracking-wider mb-0.5"
                    style={{ color: evDef.accentColor }}
                  >
                    Règle globale active ({EVENT_INTERVAL_TURNS} tours)
                  </div>
                  <div className="font-medium leading-relaxed">{evDef.ongoingEffect}</div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-[#94a3b8]">
                  Cet évènement reste affiché en permanence dans l’interface.
                </span>
                <button
                  type="button"
                  onClick={() => onCloseEventOverlay?.()}
                  className="rounded-md px-5 py-2 text-xs sm:text-sm font-bold text-[#090e1a] shadow-md transition-opacity hover:opacity-90 cursor-pointer shrink-0"
                  style={{ backgroundColor: evDef.accentColor }}
                >
                  Compris
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }
  }

  // ================= 4. PENDING GAMEPLAY PROMPTS =================
  const prompt = state.pendingPrompt;
  if (!prompt || state.players[prompt.playerId]?.isAI) return null;
  if (onlineSession && prompt.playerId !== onlineSession.role) return null;

  // 4A. DEPLOY / RECRUIT UNIT MODAL (Winged: 1 Or | Ground: 2 Or | Balance +3: 0 Or)
  if (prompt.type === 'deploy_unit') {
    const p = state.players[prompt.playerId];
    const activeNode =
      deployNodeId && prompt.allowedNodeIds.includes(deployNodeId)
        ? deployNodeId
        : prompt.allowedNodeIds[0];
    const wingedCost = getRecruitGoldCost(state, 'winged', Boolean(prompt.freeCost));
    const groundCost = getRecruitGoldCost(state, 'ground', Boolean(prompt.freeCost));
    const canAffordWinged = p.gold >= wingedCost;
    const canAffordGround = p.gold >= groundCost;
    const effectiveUnitType: UnitType =
      deployUnitType === 'ground' && !canAffordGround
        ? 'winged'
        : deployUnitType === 'winged' && !canAffordWinged
          ? 'ground'
          : deployUnitType;
    const activeCost = effectiveUnitType === 'ground' ? groundCost : wingedCost;
    const canConfirmDeploy =
      Boolean(activeNode) && (effectiveUnitType === 'ground' ? canAffordGround : canAffordWinged);

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060b16]/80 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-lg border border-[#a1834f]/50 bg-[#111827] p-5 shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#a1834f]/25 pb-3">
            <h3 className="font-display text-base font-bold text-[#f3ead8]">{prompt.title}</h3>
            <button
              type="button"
              onClick={() => dispatch({ type: 'CANCEL_PROMPT' })}
              className="text-[#94a3b8] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <div className="text-xs font-medium text-[#e8d5a8] mb-2">
                1. Choisir le type de Kra’el
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!canAffordWinged}
                  onClick={() => setDeployUnitType('winged')}
                  className={`flex flex-col items-start rounded border p-3 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    effectiveUnitType === 'winged'
                      ? 'border-[#38bdf8] bg-[#38bdf8]/15'
                      : 'border-[#a1834f]/30 bg-[#1a2234] hover:border-[#38bdf8]/60'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span className="flex items-center gap-1.5 font-semibold text-xs text-[#f3ead8]">
                      <Wind className="h-4 w-4 text-[#38bdf8]" />
                      Kra’el ailé
                    </span>
                  </div>
                  <div className="mt-1 font-mono-num text-[11px] font-semibold text-[#fbbf24]">
                    {wingedCost === 0 ? '1 PA · Gratuit (+3)' : `1 PA · ${wingedCost} Or`}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#94a3b8]">
                    {BASE_WINGED_MOVE_POINTS} PM · Force 1 · Survol ennemis/Sables, Océan Sombre & Esquive aérienne
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!canAffordGround}
                  title={
                    !canAffordGround
                      ? `${groundCost} Or requis pour recruter un Kra’el non ailé (${p.gold} Or disponible)`
                      : `Recruter un Kra’el non ailé (Force 2)`
                  }
                  onClick={() => setDeployUnitType('ground')}
                  className={`flex flex-col items-start rounded border p-3 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    effectiveUnitType === 'ground'
                      ? 'border-[#fbbf24] bg-[#d97706]/18'
                      : 'border-[#a1834f]/30 bg-[#1a2234] hover:border-[#fbbf24]/60'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span className="flex items-center gap-1.5 font-semibold text-xs text-[#f3ead8]">
                      <Shield className="h-4 w-4 text-[#fbbf24]" />
                      Kra’el non ailé
                    </span>
                  </div>
                  <div className="mt-1 font-mono-num text-[11px] font-semibold text-[#fbbf24]">
                    {groundCost === 0 ? '1 PA · Gratuit (+3)' : `1 PA · ${groundCost} Or`}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#94a3b8]">
                    {canAffordGround
                      ? `${BASE_GROUND_MOVE_POINTS} PM · Force 2 · Garnison & siège lourd`
                      : `${groundCost} Or requis (${p.gold} Or disp.)`}
                  </div>
                </button>
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#e8d5a8] mb-2">
                2. Cité de déploiement
              </div>
              <div className="flex flex-wrap gap-2">
                {prompt.allowedNodeIds.map((nId) => {
                  const isSanctuary = state.players[prompt.playerId]?.startingNodeId === nId;
                  return (
                    <button
                      key={nId}
                      type="button"
                      onClick={() => setDeployNodeId(nId)}
                      className={`rounded border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        activeNode === nId
                          ? 'border-[#d97706] bg-[#d97706]/25 text-[#fef3c7]'
                          : 'border-[#a1834f]/30 bg-[#1a2234] text-[#cbd5e1] hover:border-[#a1834f]'
                      }`}
                    >
                      {NODE_BY_ID[nId]?.name ?? nId}
                      {isSanctuary ? ' (Sanctuaire)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded border border-[#fbbf24]/30 bg-[#1a160c] px-3 py-2 text-[11px] text-[#fde68a]">
              <strong>Temps de mobilisation :</strong> une unité recrutée ce tour ne peut ni se déplacer ni attaquer avant votre prochain tour (elle défend normalement).
            </div>

            <div className="flex items-center justify-between border-t border-[#a1834f]/20 pt-3">
              <span className="text-xs text-[#94a3b8]">
                Coût :{' '}
                <strong className="text-[#fbbf24]">
                  {activeCost === 0
                    ? '0 Or (Balance +3) + 1 Action'
                    : `${activeCost} Or + 1 Action`}
                </strong>
              </span>
              <button
                type="button"
                disabled={!canConfirmDeploy}
                onClick={() =>
                  dispatch({
                    type: 'DEPLOY_UNIT',
                    nodeId: activeNode,
                    unitType: effectiveUnitType,
                  })
                }
                className="rounded bg-[#d97706] hover:bg-[#b45309] px-4 py-2 text-xs font-bold text-[#1a0f04] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Déployer
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4B. BREACH CHOICE MODAL (3 Wounds reached!)
  if (prompt.type === 'breach_choice') {
    const p = state.players[prompt.playerId];
    const ownUnits = state.units.filter((u) => u.owner === prompt.playerId);
    const activeUnit =
      (breachUnitId && ownUnits.some((u) => u.id === breachUnitId) ? breachUnitId : undefined) ??
      prompt.selectedUnitId ??
      ownUnits[0]?.id;

    const canPayGold = p.gold > 0;
    const canPayCard = p.hand.length > 0;
    const effectivePenalty =
      breachPenalty === 'gold' && canPayGold
        ? 'gold'
        : breachPenalty === 'card' && canPayCard
          ? 'card'
          : canPayGold
            ? 'gold'
            : canPayCard
              ? 'card'
              : 'none';
    const activeCardId =
      (breachCardId && p.hand.some((c) => c.instanceId === breachCardId) ? breachCardId : undefined) ??
      p.hand[0]?.instanceId;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060b16]/85 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-lg border border-[#e11d48]/60 bg-[#111827] p-5 shadow-2xl">
          <div className="flex items-center gap-2.5 border-b border-[#e11d48]/30 pb-3">
            <Flame className="h-5 w-5 text-[#fb7185]" />
            <div>
              <h3 className="font-display text-base font-bold text-[#fecdd3]">
                Brèche immédiate · {p.name}
              </h3>
              <p className="text-xs text-[#94a3b8]">
                3 Blessures atteintes : perdez 1 unité et 1 carte (ou 1 Or). Jauge remise à 0.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {ownUnits.length > 0 && (
              <div>
                <div className="text-xs font-medium text-[#e8d5a8] mb-2">
                  Unité renvoyée en Réserve
                </div>
                <div className="space-y-1.5">
                  {ownUnits.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setBreachUnitId(u.id)}
                      className={`w-full flex items-center justify-between rounded border px-3 py-2 text-xs cursor-pointer ${
                        activeUnit === u.id
                          ? 'border-[#fb7185] bg-[#e11d48]/20 text-white'
                          : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                      }`}
                    >
                      <span>{u.type === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'}</span>
                      <span className="text-[#94a3b8]">{NODE_BY_ID[u.nodeId]?.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(canPayGold || canPayCard) && (
              <div>
                <div className="text-xs font-medium text-[#e8d5a8] mb-2">
                  Pénalité additionnelle
                </div>
                <div className="flex gap-2 mb-2">
                  {canPayGold && (
                    <button
                      type="button"
                      onClick={() => setBreachPenalty('gold')}
                      className={`flex-1 rounded border px-3 py-2 text-xs font-medium cursor-pointer ${
                        effectivePenalty === 'gold'
                          ? 'border-[#fbbf24] bg-[#d97706]/25 text-[#fef3c7]'
                          : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                      }`}
                    >
                      Perdre 1 Or ({p.gold} disp.)
                    </button>
                  )}
                  {canPayCard && (
                    <button
                      type="button"
                      onClick={() => setBreachPenalty('card')}
                      className={`flex-1 rounded border px-3 py-2 text-xs font-medium cursor-pointer ${
                        effectivePenalty === 'card'
                          ? 'border-[#fb7185] bg-[#e11d48]/25 text-white'
                          : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                      }`}
                    >
                      Défausser 1 carte
                    </button>
                  )}
                </div>

                {effectivePenalty === 'card' && (
                  <div className="space-y-1">
                    {p.hand.map((c) => (
                      <button
                        key={c.instanceId}
                        type="button"
                        onClick={() => setBreachCardId(c.instanceId)}
                        className={`w-full rounded border px-3 py-1.5 text-left text-xs cursor-pointer ${
                          activeCardId === c.instanceId
                            ? 'border-[#fb7185] bg-[#e11d48]/20 text-white'
                            : 'border-[#a1834f]/20 bg-[#1a2234] text-[#cbd5e1]'
                        }`}
                      >
                        {CARD_DEF_BY_ID[c.defId]?.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                dispatch({
                  type: 'RESOLVE_BREACH',
                  unitId: activeUnit,
                  penalty: effectivePenalty,
                  discardCardId: effectivePenalty === 'card' ? activeCardId : undefined,
                })
              }
              className="w-full rounded bg-[#e11d48] hover:bg-[#be123c] py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              Confirmer la Brèche
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4C. INTERACTIVE CARD CHOICE MODALS (All 15 V3 interactive cards)
  if (prompt.type === 'card_choice') {
    const def = CARD_DEF_BY_ID[prompt.defId];
    const p = state.players[prompt.playerId];
    const ownUnits = state.units.filter((u) => u.owner === prompt.playerId);

    const resolve = (payload: Extract<GameAction, { type: 'RESOLVE_CARD_CHOICE' }>['payload']) => {
      setSelectedUnitId('');
      setSelectedNodeId('');
      setSelectedEdgeId('');
      setSelectedTargetPlayerId('');
      dispatch({ type: 'RESOLVE_CARD_CHOICE', payload });
    };

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060b16]/80 p-4 backdrop-blur-sm">
        <div className="w-full max-w-lg rounded-lg border border-[#a1834f]/50 bg-[#111827] p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-[#a1834f]/25 pb-3">
            <div>
              <div className="text-[11px] font-semibold" style={{ color: DECK_META[def.deck].accentColor }}>
                {DECK_META[def.deck].name}
              </div>
              <h3 className="font-display text-base font-bold text-[#f3ead8]">{def.name}</h3>
              <p className="mt-0.5 text-xs text-[#cbd5e1]">{def.fullText}</p>
            </div>
            {!(prompt.defId === 'don_du_vortex' && prompt.step === 2) && (
              <button
                type="button"
                onClick={() => dispatch({ type: 'CANCEL_PROMPT' })}
                className="text-[#94a3b8] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="mt-4 space-y-4">
            {/* 1. TEMPÊTE DE MANA (V3: Déplace 1 unité ennemie de 1 segment vers un site adjacent libre) */}
            {prompt.defId === 'tempete_de_mana' && (() => {
              const eligibleEnemies = state.units.filter((u) => {
                if (u.owner === prompt.playerId) return false;
                if (state.shroudedNodes[u.nodeId]?.owner === u.owner) return false;
                const freeAdj = (ADJACENCY_BY_NODE[u.nodeId] ?? []).some(
                  (n) => !state.units.some((other) => other.nodeId === n.neighborId),
                );
                return freeAdj;
              });
              const activeU =
                eligibleEnemies.find((u) => u.id === selectedUnitId) ?? eligibleEnemies[0];
              const freeNeighbors = activeU
                ? (ADJACENCY_BY_NODE[activeU.nodeId] ?? [])
                    .map((n) => n.neighborId)
                    .filter((nId) => !state.units.some((other) => other.nodeId === nId))
                : [];
              const activeDest =
                freeNeighbors.includes(selectedNodeId) ? selectedNodeId : freeNeighbors[0];

              if (eligibleEnemies.length === 0) {
                return (
                  <div className="space-y-3">
                    <p className="text-xs text-[#94a3b8]">
                      Aucune unité adverse éligible ne dispose d’un site adjacent libre. Vous pouvez tout de même jouer cette carte pour décaler la Balance de -1.
                    </p>
                    <button
                      type="button"
                      onClick={() => resolve({})}
                      className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer"
                    >
                      Jouer pour Balance -1
                    </button>
                  </div>
                );
              }
              return (
                <>
                  <div>
                    <div className="text-xs font-medium text-[#e8d5a8] mb-1.5">
                      1. Unité ennemie à repousser (annule son ancrage)
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 max-h-36 overflow-y-auto">
                      {eligibleEnemies.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setSelectedUnitId(u.id);
                            setSelectedNodeId('');
                          }}
                          className={`flex items-center justify-between rounded border px-3 py-1.5 text-xs cursor-pointer ${
                            activeU?.id === u.id
                              ? 'border-[#38bdf8] bg-[#38bdf8]/15 text-white'
                              : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                          }`}
                        >
                          <span style={{ color: state.players[u.owner].color }}>
                            {state.players[u.owner].name} · {u.type === 'winged' ? 'Ailé' : 'Non ailé'}
                          </span>
                          <span>{NODE_BY_ID[u.nodeId]?.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-[#e8d5a8] mb-1.5">
                      2. Site adjacent libre (1 segment)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {freeNeighbors.map((nId) => (
                        <button
                          key={nId}
                          type="button"
                          onClick={() => setSelectedNodeId(nId)}
                          className={`rounded border px-3 py-1.5 text-xs cursor-pointer ${
                            activeDest === nId
                              ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-white'
                              : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                          }`}
                        >
                          {NODE_BY_ID[nId]?.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ unitId: activeU.id, nodeId: activeDest })}
                    className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer"
                  >
                    Déplacer vers {NODE_BY_ID[activeDest]?.name}
                  </button>
                </>
              );
            })()}

            {/* 2. CONDUIT ARCANIQUE (V3: Téléporte 1 unité vers site libre ou allié à 3 segments max) */}
            {prompt.defId === 'conduit_arcanique' && (() => {
              const activeU = ownUnits.find((u) => u.id === selectedUnitId) ?? ownUnits[0];
              if (!activeU) {
                return <p className="text-xs text-[#fda4af]">Aucune unité déployée à téléporter.</p>;
              }
              const destEntries = getNodesWithinSegments(activeU.nodeId, 3).filter(
                (entry) =>
                  !state.units.some(
                    (u) => u.nodeId === entry.nodeId && u.owner !== prompt.playerId,
                  ),
              );
              const activeDest = destEntries.some((d) => d.nodeId === selectedNodeId)
                ? selectedNodeId
                : destEntries[0]?.nodeId ?? '';

              return (
                <>
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#e8d5a8]">1. Unité à téléporter</div>
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {ownUnits.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setSelectedUnitId(u.id);
                            setSelectedNodeId('');
                          }}
                          className={`w-full flex justify-between rounded border px-3 py-1.5 text-xs cursor-pointer ${
                            activeU.id === u.id
                              ? 'border-[#38bdf8] bg-[#38bdf8]/15 text-white'
                              : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                          }`}
                        >
                          <span>{u.type === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'}</span>
                          <span>{NODE_BY_ID[u.nodeId]?.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-[#e8d5a8] mb-1.5">
                      2. Destination libre ou alliée (≤ 3 segments · ancrage au tour suivant)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
                      {destEntries.map(({ nodeId: d, segments }) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setSelectedNodeId(d)}
                          className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-xs cursor-pointer ${
                            activeDest === d
                              ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-white'
                              : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                          }`}
                        >
                          <span className="truncate">{NODE_BY_ID[d]?.name}</span>
                          <span className="font-mono-num text-[10px] text-[#7dd3fc] shrink-0 ml-1">
                            {segments} seg.
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!activeDest}
                    onClick={() => resolve({ unitId: activeU.id, nodeId: activeDest })}
                    className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer disabled:opacity-40"
                  >
                    Téléporter vers {NODE_BY_ID[activeDest]?.name ?? '…'}
                  </button>
                </>
              );
            })()}

            {/* 3. BRUME DE DISSIMULATION */}
            {prompt.defId === 'brume_de_dissimulation' && (() => {
              const occupiedNodes = Array.from(new Set(ownUnits.map((u) => u.nodeId)));
              const activeNode = occupiedNodes.includes(selectedNodeId)
                ? selectedNodeId
                : occupiedNodes[0];
              if (!activeNode) {
                return <p className="text-xs text-[#fda4af]">Aucune unité sur la carte à protéger.</p>;
              }
              return (
                <>
                  <div className="flex flex-wrap gap-2">
                    {occupiedNodes.map((nId) => (
                      <button
                        key={nId}
                        type="button"
                        onClick={() => setSelectedNodeId(nId)}
                        className={`rounded border px-3 py-2 text-xs cursor-pointer ${
                          activeNode === nId
                            ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-white'
                            : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                        }`}
                      >
                        {NODE_BY_ID[nId]?.name}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ nodeId: activeNode })}
                    className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer"
                  >
                    Protéger {NODE_BY_ID[activeNode]?.name}
                  </button>
                </>
              );
            })()}

            {/* 4. MUTATION KRA'EL (V3: Ailé -> +1 Force max 3 ; Non ailé -> -1 PM Forêt/Montagne & voie aérienne) */}
            {prompt.defId === 'mutation_krael' && (() => {
              const activeU = ownUnits.find((u) => u.id === selectedUnitId) ?? ownUnits[0];
              if (!activeU) {
                return <p className="text-xs text-[#fda4af]">Aucune unité déployée à muter.</p>;
              }
              const effectLabel =
                activeU.type === 'winged'
                  ? '+1 Force en combat (dans la limite du plafond 3)'
                  : '-1 PM en Forêt/Montagne (min. 1) & accès à la voie aérienne';
              return (
                <>
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#e8d5a8]">Choisir le Kra’el à muter</div>
                    {ownUnits.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setSelectedUnitId(u.id)}
                        className={`w-full flex items-center justify-between rounded border px-3 py-2 text-xs cursor-pointer ${
                          activeU.id === u.id
                            ? 'border-[#38bdf8] bg-[#38bdf8]/15 text-white'
                            : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          {u.type === 'winged' ? (
                            <Wind className="h-3.5 w-3.5 text-[#38bdf8]" />
                          ) : (
                            <Shield className="h-3.5 w-3.5 text-[#fbbf24]" />
                          )}
                          <span>
                            {u.type === 'winged' ? 'Kra’el ailé → +1 Force' : 'Kra’el non ailé → Terrain & Air'}
                          </span>
                        </span>
                        <span className="text-[#94a3b8]">{NODE_BY_ID[u.nodeId]?.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="rounded border border-[#38bdf8]/35 bg-[#0b1324] px-3 py-2 text-[11px] text-[#bae6fd]">
                    Effet appliqué : <strong>{effectLabel}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ unitId: activeU.id })}
                    className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer"
                  >
                    Appliquer la Mutation
                  </button>
                </>
              );
            })()}

            {/* 5. ÉVEIL DES MONOLITHES (V3: 1 unité -> 1 PM par segment au prochain déplacement ce tour) */}
            {prompt.defId === 'eveil_des_monolithes' && (() => {
              const firstMovable = ownUnits.find(
                (u) => !u.hasMovedThisTurn && !u.recruitedThisTurn,
              );
              const activeU =
                ownUnits.find((u) => u.id === selectedUnitId) ?? firstMovable ?? ownUnits[0];
              if (!activeU) {
                return <p className="text-xs text-[#fda4af]">Aucune unité sur la carte.</p>;
              }
              return (
                <>
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#e8d5a8]">
                      Choisissez l’unité qui gagnera +2 PM et 1 PM/segment (ignore terrain & turbulences) au prochain mouvement ce tour :
                    </div>
                    {ownUnits.map((u) => {
                      const locked = Boolean(u.hasMovedThisTurn || u.recruitedThisTurn);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setSelectedUnitId(u.id)}
                          className={`w-full flex items-center justify-between rounded border px-3 py-2 text-xs cursor-pointer ${
                            activeU.id === u.id
                              ? 'border-[#38bdf8] bg-[#38bdf8]/15 text-white'
                              : locked
                                ? 'border-[#475569]/40 bg-[#111827] text-[#94a3b8]'
                                : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                          }`}
                        >
                          <span>
                            {u.type === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'}
                            {u.recruitedThisTurn
                              ? ' · Mobilisation'
                              : u.hasMovedThisTurn
                                ? ' · Déjà déplacé'
                                : ''}
                          </span>
                          <span>{NODE_BY_ID[u.nodeId]?.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ unitId: activeU.id })}
                    className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer"
                  >
                    Éveiller les Monolithes pour cette unité
                  </button>
                </>
              );
            })()}

            {/* 6. SAUT D'ANCRAGE (V3: Ancre immédiatement une unité arrivée ce tour) */}
            {prompt.defId === 'saut_d_ancrage' && (() => {
              const unanchoredUnits = ownUnits.filter(
                (u) =>
                  u.arrivedThisTurn ||
                  state.capturedThisTurnNodeIds?.includes(u.nodeId),
              );
              const activeU =
                unanchoredUnits.find((u) => u.id === selectedUnitId) ?? unanchoredUnits[0];

              if (unanchoredUnits.length === 0) {
                return (
                  <div className="space-y-3">
                    <p className="text-xs text-[#94a3b8]">
                      Toutes vos unités sont déjà ancrées depuis le début du tour. Vous pouvez jouer la carte pour décaler la Balance de -1.
                    </p>
                    <button
                      type="button"
                      onClick={() => resolve({})}
                      className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer"
                    >
                      Jouer pour Balance -1
                    </button>
                  </div>
                );
              }
              return (
                <>
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#e8d5a8]">
                      Unité à ancrer immédiatement (permet la pose d’Influence ce tour) :
                    </div>
                    {unanchoredUnits.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setSelectedUnitId(u.id)}
                        className={`w-full flex justify-between rounded border px-3 py-2 text-xs cursor-pointer ${
                          activeU.id === u.id
                            ? 'border-[#38bdf8] bg-[#38bdf8]/15 text-white'
                            : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                        }`}
                      >
                        <span>{u.type === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'}</span>
                        <span className="text-[#fbbf24]">{NODE_BY_ID[u.nodeId]?.name}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ unitId: activeU.id })}
                    className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer"
                  >
                    Ancrer immédiatement à {NODE_BY_ID[activeU.nodeId]?.name}
                  </button>
                </>
              );
            })()}

            {/* 7. SIPHON DE LUMINETH (V3: Vole 1 Lumineth à un adversaire ou +1 réserve) */}
            {prompt.defId === 'siphon_de_lumineth' && (() => {
              const opponents = state.playerOrder
                .filter((pid) => pid !== prompt.playerId)
                .sort((a, b) => state.players[b].lumineths - state.players[a].lumineths);
              const activeTarget: PlayerId =
                selectedTargetPlayerId && opponents.includes(selectedTargetPlayerId)
                  ? selectedTargetPlayerId
                  : opponents[0];
              const victim = state.players[activeTarget];
              return (
                <>
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#e8d5a8]">
                      Adversaire ciblé :
                    </div>
                    {opponents.map((oppId) => {
                      const opp = state.players[oppId];
                      return (
                        <button
                          key={oppId}
                          type="button"
                          onClick={() => setSelectedTargetPlayerId(oppId)}
                          className={`w-full flex items-center justify-between rounded border px-3 py-2 text-xs cursor-pointer ${
                            activeTarget === oppId
                              ? 'border-[#38bdf8] bg-[#38bdf8]/15 text-white'
                              : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                          }`}
                        >
                          <span className="font-semibold" style={{ color: opp.color }}>
                            {opp.name}
                          </span>
                          <span className="font-mono-num text-[#7dd3fc]">
                            {opp.lumineths > 0
                              ? `${opp.lumineths}/7 Lum. (vol direct)`
                              : '0/7 Lum. (réserve commune)'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ targetPlayerId: activeTarget })}
                    className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer"
                  >
                    {victim.lumineths > 0
                      ? `Voler 1 Lumineth à ${victim.name} + 1 réserve (+2 Lum.)`
                      : 'Prendre 2 Lumineths dans la réserve commune'}
                  </button>
                </>
              );
            })()}

            {/* 8. VAGUE D'ÉNERGIE (V3: Choisissez 1 site -> repousse ennemis sur sites adjacents) */}
            {prompt.defId === 'vague_d_energie' && (() => {
              const sortedSites = [...MAP_NODES]
                .map((n) => {
                  const adjSet = new Set(
                    (ADJACENCY_BY_NODE[n.id] ?? []).map((e) => e.neighborId),
                  );
                  const adjEnemyCount = state.units.filter(
                    (u) =>
                      u.owner !== prompt.playerId &&
                      adjSet.has(u.nodeId) &&
                      state.shroudedNodes[u.nodeId]?.owner !== u.owner,
                  ).length;
                  return { node: n, adjEnemyCount };
                })
                .sort((a, b) => b.adjEnemyCount - a.adjEnemyCount);
              const activeNode = sortedSites.some((s) => s.node.id === selectedNodeId)
                ? selectedNodeId
                : sortedSites[0].node.id;

              return (
                <>
                  <div className="text-xs text-[#cbd5e1]">
                    Choisissez 1 site épicentre : toutes les unités ennemies adjacentes seront repoussées vers un site libre plus éloigné (ou en Réserve).
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {sortedSites.map(({ node, adjEnemyCount }) => (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-xs cursor-pointer ${
                          activeNode === node.id
                            ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-white'
                            : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                        }`}
                      >
                        <span className="truncate">{node.name}</span>
                        {adjEnemyCount > 0 && (
                          <span className="font-mono-num text-[10px] text-[#fb7185] shrink-0 ml-1">
                            {adjEnemyCount} enn.
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ nodeId: activeNode })}
                    className="w-full rounded bg-[#38bdf8] py-2 text-xs font-bold text-[#082f49] cursor-pointer"
                  >
                    Déclencher la Vague depuis {NODE_BY_ID[activeNode]?.name}
                  </button>
                </>
              );
            })()}

            {/* 9. REMPARTS D'ACIER (V3: Site où vous avez au moins 1 unité) */}
            {prompt.defId === 'remparts_d_acier' && (() => {
              const mySites = getEligibleWatchtowerNodes(state, prompt.playerId);
              const activeNode = mySites.includes(selectedNodeId) ? selectedNodeId : mySites[0];

              if (state.watchtowerPool <= 0 || mySites.length === 0) {
                return (
                  <p className="text-xs text-[#fda4af]">
                    {state.watchtowerPool <= 0
                      ? 'La réserve commune de 6 Tours de guet est vide.'
                      : 'Aucun site occupé par l’une de vos unités n’est libre de Tour de guet.'}
                  </p>
                );
              }
              return (
                <>
                  <div className="text-xs text-[#cbd5e1]">
                    Tours de guet disponibles : <strong className="font-mono-num text-[#fbbf24]">{state.watchtowerPool}/6</strong>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {mySites.map((nId) => (
                      <button
                        key={nId}
                        type="button"
                        onClick={() => setSelectedNodeId(nId)}
                        className={`rounded border px-3 py-1.5 text-xs cursor-pointer ${
                          activeNode === nId
                            ? 'border-[#d97706] bg-[#d97706]/25 text-[#fef3c7]'
                            : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                        }`}
                      >
                        {NODE_BY_ID[nId]?.name}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ nodeId: activeNode })}
                    className="w-full rounded bg-[#d97706] py-2 text-xs font-bold text-[#1a0f04] cursor-pointer"
                  >
                    Ériger Tour de guet à {NODE_BY_ID[activeNode]?.name}
                  </button>
                </>
              );
            })()}

            {/* 10. REGISTRE DE LA GUILDE (0 PA : Max 2 Or <-> 2 Lumineths + 1 bonus dans la ressource reçue) */}
            {prompt.defId === 'registre_de_la_guilde' && (() => {
              const maxAvailable = tradeDir === 'g2l' ? Math.min(2, p.gold) : Math.min(2, p.lumineths);
              const clampedQty = Math.min(tradeQty, Math.max(0, maxAvailable));
              const receiveLabel = tradeDir === 'g2l' ? 'Lumineth(s)' : 'Or';
              return (
                <>
                  <div className="rounded border border-[#2dd4bf]/35 bg-[#0a2126] px-3 py-1.5 text-[11px] text-[#ccfbf1]">
                    <strong>Action gratuite (0 PA) :</strong> convertissez 0 à 2 ressources ET gagnez <strong>+1 bonus</strong> en {receiveLabel}.
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTradeDir('g2l')}
                      className={`rounded border px-3 py-2 text-xs font-medium cursor-pointer ${
                        tradeDir === 'g2l'
                          ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-white'
                          : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                      }`}
                    >
                      Or → Lumineths ({p.gold} Or)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTradeDir('l2g')}
                      className={`rounded border px-3 py-2 text-xs font-medium cursor-pointer ${
                        tradeDir === 'l2g'
                          ? 'border-[#fbbf24] bg-[#d97706]/20 text-[#fef3c7]'
                          : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                      }`}
                    >
                      Lumineths → Or ({p.lumineths} Lum.)
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#cbd5e1]">Quantité à convertir (0 à 2) :</span>
                    <div className="flex gap-1.5">
                      {[0, 1, 2].map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={q > maxAvailable}
                          onClick={() => setTradeQty(q)}
                          className={`h-8 w-8 rounded border font-mono-num text-xs font-bold cursor-pointer disabled:opacity-35 ${
                            clampedQty === q
                              ? 'border-[#d97706] bg-[#d97706] text-[#1a0f04]'
                              : 'border-[#a1834f]/30 bg-[#1a2234] text-[#f3ead8]'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      resolve(
                        clampedQty === 0
                          ? { mode: tradeDir === 'g2l' ? 'bonus_lum' : 'bonus_gold' }
                          : tradeDir === 'g2l'
                            ? { tradeGoldToLum: clampedQty }
                            : { tradeLumToGold: clampedQty },
                      )
                    }
                    className="w-full rounded bg-[#d97706] py-2 text-xs font-bold text-[#1a0f04] cursor-pointer"
                  >
                    {clampedQty === 0
                      ? `Recevoir +1 ${receiveLabel} (0 PA)`
                      : `Convertir ${clampedQty} → +${clampedQty + 1} ${receiveLabel} (0 PA)`}
                  </button>
                </>
              );
            })()}

            {/* 11. GARNISON D'AVANT-GARDE (Tout site contrôlé, Sanctuaire, OU site libre adjacent — SANS mobilisation !) */}
            {prompt.defId === 'garnison_d_avant_garde' && (() => {
              const baseDeploy = new Set(getDeployableNodes(state, prompt.playerId));
              const sites = getVanguardDeployableNodes(state, prompt.playerId);
              const activeNode = sites.includes(selectedNodeId) ? selectedNodeId : sites[0];
              if (p.unitReserve <= 0) {
                return <p className="text-xs text-[#fda4af]">Votre Réserve d’unités est vide.</p>;
              }
              return (
                <>
                  <div>
                    <div className="text-xs font-medium text-[#e8d5a8] mb-1.5">
                      Site de déploiement (contrôlé, Sanctuaire ou avant-garde adjacente) :
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                      {sites.map((s) => {
                        const isVanguard = !baseDeploy.has(s);
                        return (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setSelectedNodeId(s)}
                            className={`rounded border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                              activeNode === s
                                ? 'border-[#d97706] bg-[#d97706]/25 text-[#fef3c7]'
                                : isVanguard
                                  ? 'border-[#38bdf8]/45 bg-[#0c2337] text-[#bae6fd]'
                                  : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                            }`}
                          >
                            {NODE_BY_ID[s]?.name}
                            {s === p.startingNodeId
                              ? ' (Sanctuaire)'
                              : isVanguard
                                ? ' · Avant-garde'
                                : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="rounded border border-[#34d399]/40 bg-[#07261c] px-3 py-1.5 text-[11px] text-[#a7f3d0]">
                    <strong>Déploiement d’élite (sans mobilisation) :</strong> l’unité est immédiatement opérationnelle et peut se déplacer ou attaquer dès ce tour !
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => resolve({ nodeId: activeNode, unitType: 'winged' })}
                      className="rounded border border-[#38bdf8]/45 bg-[#38bdf8]/15 hover:bg-[#38bdf8]/25 py-2 text-xs font-semibold text-[#e0f2fe] cursor-pointer"
                    >
                      Déployer Kra’el ailé (3 PM)
                    </button>
                    <button
                      type="button"
                      onClick={() => resolve({ nodeId: activeNode, unitType: 'ground' })}
                      className="rounded border border-[#fbbf24]/45 bg-[#d97706]/20 hover:bg-[#d97706]/35 py-2 text-xs font-semibold text-[#fef3c7] cursor-pointer"
                    >
                      Déployer Kra’el non ailé (F2)
                    </button>
                  </div>
                </>
              );
            })()}

            {/* 12. SABLES MOUVANTS (V3: Bloquer 1 segment de route au choix jusqu'au prochain tour) */}
            {prompt.defId === 'sables_mouvants' && (() => {
              const enemyNodes = new Set(
                state.units.filter((u) => u.owner !== prompt.playerId).map((u) => u.nodeId),
              );
              const sortedEdges = [...MAP_EDGES].sort((a, b) => {
                const aNear = enemyNodes.has(a.from) || enemyNodes.has(a.to) ? 1 : 0;
                const bNear = enemyNodes.has(b.from) || enemyNodes.has(b.to) ? 1 : 0;
                return bNear - aNear;
              });
              const activeEdge =
                sortedEdges.find((e) => e.id === selectedEdgeId) ?? sortedEdges[0];
              return (
                <>
                  <div className="text-xs text-[#cbd5e1]">
                    Choisissez le segment de route à bloquer (infranchissable jusqu’à votre prochain tour) :
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 max-h-52 overflow-y-auto pr-1">
                    {sortedEdges.map((edge) => {
                      const isNearEnemy = enemyNodes.has(edge.from) || enemyNodes.has(edge.to);
                      return (
                        <button
                          key={edge.id}
                          type="button"
                          onClick={() => setSelectedEdgeId(edge.id)}
                          className={`flex items-center justify-between rounded border px-3 py-1.5 text-xs cursor-pointer ${
                            activeEdge.id === edge.id
                              ? 'border-[#d97706] bg-[#d97706]/20 text-[#fef3c7]'
                              : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                          }`}
                        >
                          <span>
                            {NODE_BY_ID[edge.from]?.name} ↔ {NODE_BY_ID[edge.to]?.name}
                          </span>
                          <span className="text-[10.5px] text-[#94a3b8] shrink-0 ml-2">
                            {TERRAIN_META[edge.terrain].label}
                            {isNearEnemy ? ' · ennemi adj.' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ edgeId: activeEdge.id })}
                    className="w-full rounded bg-[#14b8a6] py-2 text-xs font-bold text-[#042f2e] cursor-pointer"
                  >
                    Bloquer {NODE_BY_ID[activeEdge.from]?.name} ↔ {NODE_BY_ID[activeEdge.to]?.name}
                  </button>
                </>
              );
            })()}

            {/* 13. PRÊTRESSE D'AURACLIA (V3: Voir 3 cartes, en prendre 1 gratuitement en main, 2 sous la pioche) */}
            {prompt.defId === 'pretresse_d_auraclia' && prompt.step === 1 && (
              <div className="grid grid-cols-3 gap-2.5">
                {(['arcanie', 'parmiologie', 'equilibre'] as DeckType[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={state.decks[d].length === 0}
                    onClick={() => resolve({ deck: d })}
                    className="group relative overflow-hidden rounded-lg border border-[#a1834f]/50 bg-[#0b1120] hover:border-[#14b8a6] transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer disabled:opacity-35"
                    style={{ aspectRatio: '2 / 3' }}
                  >
                    <img
                      src={DECK_META[d].cardBack}
                      alt={`Pioche ${DECK_META[d].name}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#060a14]/95 via-[#060a14]/80 to-transparent p-2 text-center">
                      <div className="font-display text-xs font-bold" style={{ color: DECK_META[d].accentColor }}>
                        {DECK_META[d].name.split(' ')[0]}
                      </div>
                      <div className="font-mono-num text-[10.5px] text-[#cbd5e1]">
                        {state.decks[d].length} cartes
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {prompt.defId === 'pretresse_d_auraclia' && prompt.step === 2 && prompt.selectedDeck && (
              <div className="space-y-2.5">
                <div className="text-xs text-[#e8d5a8]">
                  Prenez 1 carte gratuitement en main (les 2 autres seront replacées sous la pioche {DECK_META[prompt.selectedDeck].name}) :
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {state.decks[prompt.selectedDeck].slice(0, 3).map((c) => {
                    const cDef = CARD_DEF_BY_ID[c.defId];
                    const deckMeta = DECK_META[cDef.deck];
                    return (
                      <div
                        key={c.instanceId}
                        role="button"
                        tabIndex={0}
                        onClick={() => resolve({ topCardInstanceId: c.instanceId })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            resolve({ topCardInstanceId: c.instanceId });
                          }
                        }}
                        className="group relative flex flex-col justify-between overflow-hidden rounded-lg border border-[#14b8a6]/55 bg-[#0b1120] p-2.5 text-left transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer min-h-[210px]"
                      >
                        <img
                          src={deckMeta.cardBack}
                          alt={cDef.name}
                          referrerPolicy="no-referrer"
                          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-85"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background:
                              'linear-gradient(180deg, rgba(6,10,20,0.92) 0%, rgba(6,10,20,0.3) 45%, rgba(6,10,20,0.95) 100%)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const parentRect = (
                              e.currentTarget.parentElement as HTMLElement | null
                            )?.getBoundingClientRect();
                            openCardZoom({
                              def: cDef,
                              originRect: parentRect
                                ? {
                                    left: parentRect.left,
                                    top: parentRect.top,
                                    width: parentRect.width,
                                    height: parentRect.height,
                                  }
                                : {
                                    left: window.innerWidth / 2 - 90,
                                    top: window.innerHeight / 2 - 135,
                                    width: 180,
                                    height: 270,
                                  },
                            });
                          }}
                          aria-label={`Agrandir la carte ${cDef.name}`}
                          title="Inspecter la carte en plein écran"
                          className="absolute right-2 top-2 z-20 flex h-6 w-6 items-center justify-center rounded-full border border-[#e8d5a8]/45 bg-[#090f1d]/80 text-[#e8d5a8] hover:scale-110 hover:border-[#fbbf24] hover:text-[#fef08a] transition-all cursor-pointer"
                        >
                          <Search className="h-3 w-3" />
                        </button>
                        <div className="relative z-10 pr-7 font-display text-xs font-bold text-[#fef9ee]">
                          {cDef.name}
                        </div>
                        <div className="relative z-10 text-[11px] leading-snug text-[#f1f5f9]">
                          {cDef.shortEffect}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 14. ACCORD D'ARCADIA (V3: Choisir 1 site -> aucun combat jusqu'au prochain tour) */}
            {prompt.defId === 'accord_d_arcadia' && (() => {
              const sortedSites = [...MAP_NODES].sort((a, b) => {
                const aMine =
                  state.influenceByNode[a.id] === prompt.playerId ||
                  state.units.some((u) => u.nodeId === a.id && u.owner === prompt.playerId)
                    ? 1
                    : 0;
                const bMine =
                  state.influenceByNode[b.id] === prompt.playerId ||
                  state.units.some((u) => u.nodeId === b.id && u.owner === prompt.playerId)
                    ? 1
                    : 0;
                return bMine - aMine;
              });
              const activeNode = sortedSites.some((n) => n.id === selectedNodeId)
                ? selectedNodeId
                : sortedSites[0].id;
              return (
                <>
                  <div className="text-xs text-[#cbd5e1]">
                    Choisissez le site placé sous trêve (aucun combat ne pourra y être initié jusqu’à votre prochain tour) :
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {sortedSites.map((node) => {
                      const isMine =
                        state.influenceByNode[node.id] === prompt.playerId ||
                        state.units.some((u) => u.nodeId === node.id && u.owner === prompt.playerId);
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-xs cursor-pointer ${
                            activeNode === node.id
                              ? 'border-[#14b8a6] bg-[#14b8a6]/20 text-white'
                              : 'border-[#a1834f]/25 bg-[#1a2234] text-[#cbd5e1]'
                          }`}
                        >
                          <span className="truncate">{node.name}</span>
                          {isMine && (
                            <span className="text-[10px] text-[#2dd4bf] shrink-0 ml-1">allié</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => resolve({ nodeId: activeNode })}
                    className="w-full rounded bg-[#14b8a6] py-2 text-xs font-bold text-[#042f2e] cursor-pointer"
                  >
                    Protéger {NODE_BY_ID[activeNode]?.name} (Trêve)
                  </button>
                </>
              );
            })()}

            {/* 15. DON DU VORTEX (V3: Sacrifiez 1 de vos unités sur la carte -> piochez 2 cartes gratuites) */}
            {prompt.defId === 'don_du_vortex' && prompt.step === 1 && (() => {
              if (ownUnits.length === 0) {
                return (
                  <p className="text-xs text-[#fda4af]">
                    Vous n’avez aucune unité sur la carte à sacrifier.
                  </p>
                );
              }
              return (
                <div className="space-y-2">
                  <div className="text-xs text-[#e8d5a8]">
                    Choisissez 1 de vos unités sur la carte à sacrifier (retour en Réserve) pour piocher 2 cartes gratuites :
                  </div>
                  {ownUnits.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => resolve({ unitId: u.id })}
                      className="w-full flex items-center justify-between rounded border border-[#14b8a6]/50 bg-[#1a2234] hover:bg-[#14b8a6]/20 px-3 py-2 text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-[#f3ead8]">
                        {u.type === 'winged' ? 'Kra’el ailé' : 'Kra’el non ailé'}
                      </span>
                      <span className="text-[#7dd3fc]">{NODE_BY_ID[u.nodeId]?.name}</span>
                    </button>
                  ))}
                </div>
              );
            })()}

            {prompt.defId === 'don_du_vortex' && prompt.step === 2 && (
              <div className="space-y-2.5">
                <div className="text-xs text-[#e8d5a8]">
                  Choisissez une pioche pour tirer une carte gratuite (restant :{' '}
                  <strong className="font-mono-num text-[#2dd4bf]">{prompt.remainingDraws}</strong>) :
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {(['arcanie', 'parmiologie', 'equilibre'] as DeckType[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      disabled={state.decks[d].length === 0}
                      onClick={() => resolve({ deck: d })}
                      className="group relative overflow-hidden rounded-lg border border-[#14b8a6]/55 bg-[#0b1120] hover:border-[#fbbf24] transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer disabled:opacity-35"
                      style={{ aspectRatio: '2 / 3' }}
                    >
                      <img
                        src={DECK_META[d].cardBack}
                        alt={`Pioche ${DECK_META[d].name}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#060a14]/95 via-[#060a14]/80 to-transparent p-2 text-center">
                        <div className="font-display text-xs font-bold" style={{ color: DECK_META[d].accentColor }}>
                          {DECK_META[d].name.split(' ')[0]}
                        </div>
                        <div className="font-mono-num text-[10.5px] text-[#cbd5e1]">
                          {state.decks[d].length} cartes
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
};
