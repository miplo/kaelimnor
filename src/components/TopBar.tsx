import React from 'react';
import { BookOpen, Check, Copy, Globe, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { countInfluenceOnMap, MAX_INFLUENCE, MAX_TURNS } from '../engine/gameReducer';
import { GameState, OnlineSessionInfo } from '../types/game';

interface TopBarProps {
  state: GameState;
  soundOn: boolean;
  onToggleSound: () => void;
  onOpenAid: () => void;
  onNewGame: () => void;
  onlineSession?: OnlineSessionInfo | null;
  onCopyInviteLink?: () => void;
  linkCopied?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  state,
  soundOn,
  onToggleSound,
  onOpenAid,
  onNewGame,
  onlineSession = null,
  onCopyInviteLink,
  linkCopied = false,
}) => {
  const activePlayer = state.players[state.activePlayer];
  const localOnlinePlayer = onlineSession ? state.players[onlineSession.role] : null;
  const isMyOnlineTurn = Boolean(
    onlineSession &&
      state.phase === 'actions' &&
      (state.pendingPrompt
        ? state.pendingPrompt.playerId === onlineSession.role
        : state.activePlayer === onlineSession.role),
  );

  return (
    <header className="relative z-30 flex items-center justify-between gap-3 border-b border-[#a1834f]/30 bg-[#0d1424] px-4 py-1.5 select-none shrink-0">
      {/* Zone 1: Brand & Turn Status */}
      <div className="flex items-center gap-3 shrink-0 min-w-0">
        <span className="font-display text-base font-bold tracking-[0.14em] text-[#e8d5a8] whitespace-nowrap shrink-0">
          KAELIMNOR
        </span>
        <span className="h-4 w-px bg-[#a1834f]/30 shrink-0" aria-hidden="true" />
        <div className="flex items-center gap-2 text-xs text-[#cbd5e1] whitespace-nowrap shrink-0">
          <span className="font-mono-num font-semibold text-[#f3ead8]">
            Tour {state.turn} / {MAX_TURNS}
          </span>
          <span className="text-[#a1834f]/60" aria-hidden="true">
            ·
          </span>
          <span className="flex items-center gap-1.5 font-semibold" style={{ color: activePlayer.color }}>
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              {activePlayer.id === 'p1' ? (
                <polygon points="5,0 10,5 5,10 0,5" fill={activePlayer.color} />
              ) : activePlayer.id === 'p2' ? (
                <polygon points="5,0 9.5,2.5 9.5,7.5 5,10 0.5,7.5 0.5,2.5" fill={activePlayer.color} />
              ) : activePlayer.id === 'p3' ? (
                <polygon points="1,1 9,1 9,5.5 5,10 1,5.5" fill={activePlayer.color} />
              ) : (
                <rect x="1" y="1" width="8" height="8" rx="1.5" fill={activePlayer.color} />
              )}
            </svg>
            {activePlayer.name}
          </span>
          <span className="hidden sm:inline text-[#a1834f]/60" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-[#94a3b8]">
            {state.phase === 'game_over'
              ? 'Partie terminée'
              : onlineSession
                ? onlineSession.status === 'waiting'
                  ? 'Salon en attente'
                  : isMyOnlineTurn
                    ? 'À vous de jouer'
                    : 'Tour adverse'
                : activePlayer.isAI
                  ? 'Tour de l’IA'
                  : 'Phase Actions'}
          </span>
        </div>
      </div>

      {/* Zone 2: Online Room Badge (when online) OR Quiet Inline Influence Race Readout */}
      {onlineSession && localOnlinePlayer ? (
        <div className="flex items-center gap-2.5 rounded border border-[#14b8a6]/40 bg-[#0b1f2a]/90 px-2.5 py-1 text-xs min-w-0">
          <Globe className="h-3.5 w-3.5 text-[#2dd4bf] shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap text-[#cbd5e1]">
            Salon :{' '}
            <strong className="font-mono-num tracking-wider text-[#f3ead8]">
              {onlineSession.roomCode}
            </strong>
          </span>
          <span className="hidden md:inline text-[#14b8a6]/50" aria-hidden="true">
            ·
          </span>
          <span className="hidden md:flex items-center gap-1.5 whitespace-nowrap text-[#cbd5e1] truncate">
            <span>Vous jouez :</span>
            <strong style={{ color: localOnlinePlayer.color }} className="truncate max-w-[140px]">
              {localOnlinePlayer.name}
            </strong>
          </span>
          {onCopyInviteLink && (
            <button
              type="button"
              onClick={onCopyInviteLink}
              title="Copier le lien d’invitation du salon"
              className="ml-0.5 flex items-center gap-1 rounded border border-[#14b8a6]/45 bg-[#102b36] hover:bg-[#153a48] px-2 py-0.5 text-[11px] font-medium text-[#ccfbf1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {linkCopied ? (
                <>
                  <Check className="h-3 w-3 text-[#34d399]" />
                  <span>Lien copié</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3 text-[#2dd4bf]" />
                  <span>Copier le lien</span>
                </>
              )}
            </button>
          )}
        </div>
      ) : (
        <div className="hidden xl:flex items-center gap-3 text-xs text-[#cbd5e1] min-w-0 overflow-hidden">
          {state.playerOrder.map((pid, idx) => {
            const p = state.players[pid];
            const inf = countInfluenceOnMap(state, pid);
            const isTurn = pid === state.activePlayer;
            return (
              <React.Fragment key={pid}>
                {idx > 0 && (
                  <span className="text-[#a1834f]/40" aria-hidden="true">
                    ·
                  </span>
                )}
                <span
                  className={`flex items-center gap-1.5 whitespace-nowrap ${
                    isTurn ? 'text-[#f3ead8] font-semibold' : 'text-[#94a3b8]'
                  }`}
                  title={`${p.name} : Influence ${inf}/${MAX_INFLUENCE}, Or ${p.gold}/6, Lumineths ${p.lumineths}/7, Blessures ${p.wounds}/3`}
                >
                  <span
                    className="inline-block h-2 w-2 rounded-[2px] shrink-0"
                    style={{ backgroundColor: p.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate max-w-[115px]">{p.name}</span>
                  <span className="font-mono-num text-[#fef3c7]">
                    {inf}/{MAX_INFLUENCE}
                  </span>
                </span>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Zone 3: Utility Controls */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenAid}
          className="flex items-center gap-1.5 rounded border border-[#a1834f]/40 bg-[#1a2234] px-2.5 py-1 text-xs font-medium text-[#f3ead8] hover:border-[#d97706] hover:bg-[#242e44] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5 text-[#d97706]" />
          <span>Aide de jeu</span>
        </button>

        <button
          type="button"
          onClick={onToggleSound}
          aria-label={soundOn ? 'Couper les sons' : 'Activer les sons'}
          title={soundOn ? 'Couper les sons' : 'Activer les sons'}
          className="flex h-7 w-7 items-center justify-center rounded border border-[#a1834f]/35 bg-[#1a2234] text-[#cbd5e1] hover:border-[#d97706] hover:text-[#f3ead8] transition-colors shrink-0 cursor-pointer"
        >
          {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 text-[#64748b]" />}
        </button>

        <button
          type="button"
          onClick={onNewGame}
          className="flex items-center gap-1.5 rounded border border-[#a1834f]/40 bg-[#2b2118] px-2.5 py-1 text-xs font-medium text-[#f3ead8] hover:border-[#d97706] hover:bg-[#3a2c1f] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#d97706]" />
          <span>{onlineSession ? 'Quitter le salon' : 'Nouvelle Partie'}</span>
        </button>
      </div>
    </header>
  );
};
