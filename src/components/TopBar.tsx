import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Crown,
  FolderOpen,
  Globe,
  Music,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { countInfluenceOnMap, getMaxInfluence, MAX_TURNS } from '../engine/gameReducer';
import { GameState, OnlineSessionInfo } from '../types/game';
import { musicPlayer, MusicPlayerSnapshot } from '../utils/music';

interface TopBarProps {
  state: GameState;
  soundOn: boolean;
  onToggleSound: () => void;
  canUndo: boolean;
  undoCount: number;
  onUndo: () => void;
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
  canUndo,
  undoCount,
  onUndo,
  onOpenAid,
  onNewGame,
  onlineSession = null,
  onCopyInviteLink,
  linkCopied = false,
}) => {
  const [musicOpen, setMusicOpen] = useState(false);
  const [musicSnap, setMusicSnap] = useState<MusicPlayerSnapshot>(() =>
    musicPlayer.getSnapshot(),
  );
  const musicMenuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return musicPlayer.subscribe(() => {
      setMusicSnap(musicPlayer.getSnapshot());
    });
  }, []);

  useEffect(() => {
    if (!musicOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (musicMenuRef.current && !musicMenuRef.current.contains(e.target as Node)) {
        setMusicOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMusicOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [musicOpen]);

  const activePlayer = state.players[state.activePlayer];
  const maxInfluence = getMaxInfluence(state);
  const localOnlinePlayer = onlineSession ? state.players[onlineSession.role] : null;
  const isMyOnlineTurn = Boolean(
    onlineSession &&
      state.phase === 'actions' &&
      (state.pendingPrompt
        ? state.pendingPrompt.playerId === onlineSession.role
        : state.activePlayer === onlineSession.role),
  );

  return (
    <header className="relative z-30 flex items-center justify-between gap-2.5 border-b border-[#a1834f]/30 bg-[#0d1424] px-3.5 py-1.5 select-none shrink-0">
      {/* Zone 1: Brand & Turn Status */}
      <div className="flex items-center gap-2.5 shrink-0 min-w-0">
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
          <span className="hidden lg:inline text-[#a1834f]/60" aria-hidden="true">
            ·
          </span>
          <span className="hidden lg:inline text-[#94a3b8]">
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

      {/* Zone 2: Always-visible Influence Race + Online Salon Badge (when online) */}
      <div className="hidden md:flex items-center gap-2.5 min-w-0 overflow-hidden">
        {onlineSession && localOnlinePlayer && (
          <div className="flex items-center gap-2 rounded border border-[#14b8a6]/40 bg-[#0b1f2a]/90 px-2 py-0.5 text-xs min-w-0 shrink-0">
            <Globe className="h-3.5 w-3.5 text-[#2dd4bf] shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap text-[#cbd5e1]">
              <strong className="font-mono-num tracking-wider text-[#f3ead8]">
                {onlineSession.roomCode}
              </strong>
            </span>
            {onCopyInviteLink && (
              <button
                type="button"
                onClick={onCopyInviteLink}
                title="Copier le lien d’invitation du salon"
                className="flex items-center gap-1 rounded border border-[#14b8a6]/45 bg-[#102b36] hover:bg-[#153a48] px-1.5 py-0.5 text-[10.5px] font-medium text-[#ccfbf1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {linkCopied ? (
                  <>
                    <Check className="h-3 w-3 text-[#34d399]" />
                    <span>Copié</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3 text-[#2dd4bf]" />
                    <span>Lien</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        <div
          aria-label="Score d’Influence des joueurs"
          className="flex items-center gap-2 rounded border border-[#a1834f]/30 bg-[#0a101d] px-2.5 py-0.5 text-xs text-[#cbd5e1] min-w-0 overflow-hidden"
        >
          <Crown className="h-3.5 w-3.5 text-[#f59e0b] shrink-0" aria-hidden="true" />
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
                  title={`${p.name} : Influence ${inf}/${maxInfluence}, Or ${p.gold}/6, Lumineths ${p.lumineths}/7, Blessures ${p.wounds}/3`}
                >
                  <span
                    className="inline-block h-2 w-2 rounded-[2px] shrink-0"
                    style={{ backgroundColor: p.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate max-w-[96px] xl:max-w-[120px]">{p.name}</span>
                  <span className="font-mono-num font-bold text-[#fef3c7]">
                    {inf}/{maxInfluence}
                  </span>
                </span>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Zone 3: Utility Controls (Annuler right before Aides de jeu) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title={
            canUndo
              ? `Annuler la dernière action de ce tour (${undoCount} action${undoCount > 1 ? 's' : ''} annulable${undoCount > 1 ? 's' : ''} avant Fin de tour)`
              : 'Aucune action à annuler sur ce tour'
          }
          className="flex items-center gap-1.5 rounded border border-[#a1834f]/40 bg-[#1a2234] px-2.5 py-1 text-xs font-medium text-[#f3ead8] hover:border-[#38bdf8] hover:bg-[#242e44] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[#a1834f]/40 disabled:hover:bg-[#1a2234]"
        >
          <Undo2 className="h-3.5 w-3.5 text-[#38bdf8]" />
          <span>Annuler</span>
          {canUndo && undoCount > 0 && (
            <span className="font-mono-num text-[10px] rounded bg-[#0c2438] px-1 text-[#7dd3fc]">
              {undoCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenAid}
          className="flex items-center gap-1.5 rounded border border-[#a1834f]/40 bg-[#1a2234] px-2.5 py-1 text-xs font-medium text-[#f3ead8] hover:border-[#d97706] hover:bg-[#242e44] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5 text-[#d97706]" />
          <span>Aides de jeu</span>
        </button>

        {/* Music Player Popover Control */}
        <div ref={musicMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMusicOpen((o) => !o)}
            aria-label="Musique de fond (.mp3)"
            title={
              musicSnap.currentTrack
                ? `Musique : ${musicSnap.currentTrack.title}${musicSnap.isPlaying ? ' (en lecture)' : ' (en pause)'}`
                : 'Musique de fond (.mp3) — Cliquer pour gérer ou importer'
            }
            className={`relative flex h-7 items-center gap-1.5 rounded border px-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              musicOpen || musicSnap.isPlaying
                ? 'border-[#38bdf8]/65 bg-[#0c2438] text-[#e0f2fe]'
                : 'border-[#a1834f]/35 bg-[#1a2234] text-[#cbd5e1] hover:border-[#d97706] hover:text-[#f3ead8]'
            }`}
          >
            <Music className={`h-3.5 w-3.5 ${musicSnap.isPlaying ? 'text-[#38bdf8]' : ''}`} />
            <span className="hidden md:inline max-w-[92px] truncate">
              {musicSnap.currentTrack ? musicSnap.currentTrack.title : 'Musique'}
            </span>
            {musicSnap.isPlaying && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#38bdf8] animate-pulse shrink-0" />
            )}
          </button>

          {musicOpen && (
            <div className="absolute right-0 top-9 z-50 w-[300px] rounded-lg border border-[#a1834f]/50 bg-[#0f172a]/98 p-3 shadow-2xl backdrop-blur-md space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-[#a1834f]/25 pb-2">
                <div className="flex items-center gap-1.5 font-display text-xs font-bold text-[#e8d5a8]">
                  <Music className="h-3.5 w-3.5 text-[#38bdf8]" />
                  <span>Musique de Kaelimnor</span>
                </div>
                <span className="font-mono-num text-[10.5px] text-[#94a3b8]">
                  {musicSnap.tracks.length} piste{musicSnap.tracks.length > 1 ? 's' : ''}
                </span>
              </div>

              {musicSnap.tracks.length > 0 ? (
                <>
                  {/* Now Playing + Transport */}
                  <div className="rounded border border-[#a1834f]/25 bg-[#090f1d] p-2.5 space-y-2">
                    <div className="truncate font-semibold text-[#f3ead8]">
                      {musicSnap.currentTrack?.title ?? '—'}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => musicPlayer.prevTrack()}
                          aria-label="Piste précédente"
                          className="flex h-7 w-7 items-center justify-center rounded border border-[#a1834f]/35 bg-[#1a2234] text-[#cbd5e1] hover:border-[#38bdf8] hover:text-white cursor-pointer"
                        >
                          <SkipBack className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => musicPlayer.togglePlay()}
                          aria-label={musicSnap.isPlaying ? 'Mettre en pause' : 'Lire'}
                          className="flex h-7 w-8 items-center justify-center rounded bg-[#d97706] hover:bg-[#f59e0b] text-[#1a0f04] cursor-pointer"
                        >
                          {musicSnap.isPlaying ? (
                            <Pause className="h-3.5 w-3.5 fill-current" />
                          ) : (
                            <Play className="h-3.5 w-3.5 fill-current" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => musicPlayer.nextTrack()}
                          aria-label="Piste suivante"
                          className="flex h-7 w-7 items-center justify-center rounded border border-[#a1834f]/35 bg-[#1a2234] text-[#cbd5e1] hover:border-[#38bdf8] hover:text-white cursor-pointer"
                        >
                          <SkipForward className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 flex-1 justify-end">
                        <button
                          type="button"
                          onClick={() => musicPlayer.toggleMute()}
                          aria-label={musicSnap.isMuted ? 'Rétablir la musique' : 'Couper la musique'}
                          className="text-[#94a3b8] hover:text-white cursor-pointer"
                        >
                          {musicSnap.isMuted || musicSnap.volume === 0 ? (
                            <VolumeX className="h-3.5 w-3.5 text-[#64748b]" />
                          ) : (
                            <Volume2 className="h-3.5 w-3.5 text-[#38bdf8]" />
                          )}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={musicSnap.isMuted ? 0 : Math.round(musicSnap.volume * 100)}
                          onChange={(e) => musicPlayer.setVolume(Number(e.target.value) / 100)}
                          aria-label="Volume de la musique"
                          className="w-20 accent-[#38bdf8] cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Playlist */}
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                    {musicSnap.tracks.map((track, idx) => {
                      const active = idx === musicSnap.currentIndex;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => void musicPlayer.play(idx)}
                          className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-[11px] transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0c4a6e]/55 text-[#e0f2fe] font-semibold'
                              : 'text-[#cbd5e1] hover:bg-[#1a2234]'
                          }`}
                        >
                          <span className="truncate">
                            {idx + 1}. {track.title}
                          </span>
                          {active && musicSnap.isPlaying && (
                            <span className="text-[10px] text-[#38bdf8] shrink-0">♪</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="rounded border border-dashed border-[#a1834f]/40 bg-[#090f1d] p-2.5 text-[11px] text-[#94a3b8] space-y-1.5">
                  <p>
                    Aucun fichier <code className="text-[#e8d5a8]">.mp3</code> détecté dans{' '}
                    <code className="text-[#7dd3fc]">public/audio/music/</code>.
                  </p>
                  <p>
                    Copiez vos pistes dans ce dossier (détection automatique) ou importez-les immédiatement ci-dessous :
                  </p>
                </div>
              )}

              {/* Local .mp3 Picker */}
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".mp3,audio/mpeg,audio/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      musicPlayer.addLocalFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-1.5 rounded border border-[#38bdf8]/45 bg-[#0c2438] hover:bg-[#11334f] px-3 py-1.5 text-[11.5px] font-semibold text-[#e0f2fe] transition-colors cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-[#38bdf8]" />
                  <span>Importer des .mp3 locaux</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          aria-label={soundOn ? 'Couper les bruitages' : 'Activer les bruitages'}
          title={soundOn ? 'Couper les bruitages (SFX)' : 'Activer les bruitages (SFX)'}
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
