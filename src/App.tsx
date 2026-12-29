/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { AlertCircle, Wifi } from 'lucide-react';
import { BalanceAxisBanner } from './components/BalanceAxisBanner';
import { CardZoomProvider } from './components/CardZoomContext';
import { CommandBoard } from './components/CommandBoard';
import { InteractiveModals } from './components/InteractiveModals';
import { KaelimnorMap } from './components/KaelimnorMap';
import { TopBar } from './components/TopBar';
import { computeNextAIAction } from './engine/aiAgent';
import {
  clearSavedGame,
  createInitialGameState,
  GameAction,
  gameReducer,
  loadGameFromStorage,
  saveGameToStorage,
} from './engine/gameReducer';
import {
  cancelWaitingOnlineRoom,
  clearSessionRoom,
  createOnlineRoom,
  getInviteUrl,
  getRoomCodeFromUrl,
  joinOnlineRoom,
  loadSessionRoom,
  OnlineRoomError,
  pushOnlineGameState,
  signInOnlineWithGoogle,
  subscribeToAuthState,
  subscribeToOnlineRoom,
  syncRoomCodeInUrl,
  trySilentAnonymousAuth,
} from './services/onlineSync';
import { DeckType, GameState, OnlineSessionInfo } from './types/game';
import { isSoundEnabled, setSoundEnabled, sfx } from './utils/sound';

const LOCAL_ONLY_ACTIONS = new Set<GameAction['type']>([
  'SELECT_UNIT',
  'SELECT_NODE_GROUP',
  'SET_TOOL',
  'OPEN_DEPLOY_PROMPT',
  'CANCEL_PROMPT',
  'LOAD_SAVED_STATE',
  'NEW_GAME_SETUP',
  'START_GAME',
]);

interface SimpleAuthUser {
  uid: string;
  displayName: string | null;
  isAnonymous: boolean;
}

function applyRoomNamesToState(
  gameState: GameState,
  session: OnlineSessionInfo,
): GameState {
  const nextP1Name = session.hostName || gameState.players.p1.name;
  const nextP2Name = session.guestName || gameState.players.p2.name;
  if (
    gameState.players.p1.name === nextP1Name &&
    gameState.players.p2.name === nextP2Name
  ) {
    return gameState;
  }
  return {
    ...gameState,
    players: {
      ...gameState.players,
      p1: { ...gameState.players.p1, name: nextP1Name },
      p2: { ...gameState.players.p2, name: nextP2Name },
    },
  };
}

export default function App() {
  const [savedGame, setSavedGame] = useState(() => loadGameFromStorage());
  const [state, rawDispatch] = useReducer(gameReducer, undefined, () =>
    createInitialGameState({ mode: 'vs_ai', playerCount: 2, skipSetup: false }),
  );

  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [showAidModal, setShowAidModal] = useState(false);

  // Online Multiplayer State (isolated Firebase logic via src/services/onlineSync.ts)
  const [authUser, setAuthUser] = useState<SimpleAuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsGoogleSignIn, setNeedsGoogleSignIn] = useState(false);
  const [onlineSession, setOnlineSession] = useState<OnlineSessionInfo | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineBannerNotice, setOnlineBannerNotice] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [initialRoomCode] = useState<string | null>(() => getRoomCodeFromUrl());

  // Refs for synchronous access in wrapped dispatch & snapshot reconciliation
  const stateRef = useRef(state);
  stateRef.current = state;
  const onlineSessionRef = useRef(onlineSession);
  onlineSessionRef.current = onlineSession;
  const lastAppliedVersionRef = useRef<number>(-1);
  const autoReconnectAttemptedRef = useRef(false);
  const pushQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Track previous state values for audio feedback cues
  const prevBalanceRef = useRef(state.balance);
  const prevPhaseRef = useRef(state.phase);
  const prevLogTopIdRef = useRef(state.log[0]?.id ?? '');

  // Subscribe to Firebase Auth state once on mount
  useEffect(() => {
    const unsub = subscribeToAuthState((user) => {
      setAuthUser(
        user
          ? {
              uid: user.uid,
              displayName: user.displayName,
              isAnonymous: user.isAnonymous,
            }
          : null,
      );
      setAuthReady(true);
      if (user) {
        setNeedsGoogleSignIn(false);
      }
    });
    return () => unsub();
  }, []);

  // Auto-reconnect on page refresh if sessionStorage matches current authenticated UID
  useEffect(() => {
    if (!authReady || !authUser || autoReconnectAttemptedRef.current || onlineSessionRef.current) {
      return;
    }
    autoReconnectAttemptedRef.current = true;

    const stored = loadSessionRoom();
    if (!stored || stored.uid !== authUser.uid) return;
    // If the user opened an invite link to a DIFFERENT room, let them join that room instead
    if (initialRoomCode && initialRoomCode !== stored.roomCode) return;

    let cancelled = false;
    setOnlineBusy(true);
    joinOnlineRoom(stored.roomCode)
      .then(({ session, gameState }) => {
        if (cancelled) return;
        const merged = applyRoomNamesToState(gameState, session);
        lastAppliedVersionRef.current = session.version;
        setOnlineSession(session);
        rawDispatch({ type: 'LOAD_SAVED_STATE', state: merged });
      })
      .catch(() => {
        if (!cancelled) {
          clearSessionRoom();
        }
      })
      .finally(() => {
        if (!cancelled) setOnlineBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, authUser, initialRoomCode]);

  // Real-time Firestore room subscription (never writes back inside onSnapshot)
  const subscribedRoomCode = onlineSession?.roomCode ?? null;
  const subscribedRole = onlineSession?.role ?? null;
  useEffect(() => {
    if (!subscribedRoomCode || !subscribedRole || !authUser) return;

    const unsubscribe = subscribeToOnlineRoom(
      subscribedRoomCode,
      subscribedRole,
      ({ session, gameState }) => {
        setOnlineSession(session);
        setOnlineBannerNotice(null);

        const incomingVersion = session.version;
        const merged = applyRoomNamesToState(gameState, session);
        if (incomingVersion > lastAppliedVersionRef.current) {
          lastAppliedVersionRef.current = incomingVersion;
          rawDispatch({ type: 'LOAD_SAVED_STATE', state: merged });
        } else if (incomingVersion === lastAppliedVersionRef.current) {
          // Preserve local UI selection/tool if this snapshot echoes our own optimistic state
          const cur = stateRef.current;
          const syncedWithLocalUI: GameState = {
            ...merged,
            selectedUnitId: cur.selectedUnitId,
            selectedUnitIds: cur.selectedUnitIds,
            activeTool: cur.activeTool,
            pendingPrompt:
              cur.pendingPrompt?.type === 'deploy_unit' ||
              cur.pendingPrompt?.type === 'card_choice'
                ? cur.pendingPrompt
                : merged.pendingPrompt,
          };
          rawDispatch({ type: 'LOAD_SAVED_STATE', state: syncedWithLocalUI });
        }
      },
      () => {
        // Room was closed/deleted by host
        clearSessionRoom();
        syncRoomCodeInUrl(null);
        setOnlineSession(null);
        lastAppliedVersionRef.current = -1;
        setOnlineError('Le salon a été fermé par son créateur.');
        rawDispatch({ type: 'NEW_GAME_SETUP' });
      },
      () => {
        setOnlineBannerNotice(
          'Connexion temporairement interrompue — reconnexion automatique en cours...',
        );
      },
    );

    return () => {
      unsubscribe();
    };
  }, [subscribedRoomCode, subscribedRole, authUser]);

  // Persist ONLY offline/local/AI games asynchronously in localStorage
  useEffect(() => {
    if (state.mode === 'online_2p') return;
    if (state.phase !== 'actions' && state.phase !== 'game_over') return;
    const timer = window.setTimeout(() => {
      saveGameToStorage(state);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [state]);

  // Play crisp audio cues when key state events happen
  useEffect(() => {
    if (state.phase === 'game_over' && prevPhaseRef.current !== 'game_over') {
      sfx.victory();
    } else if (state.balance !== prevBalanceRef.current) {
      sfx.balance();
    } else if (state.log[0] && state.log[0].id !== prevLogTopIdRef.current) {
      const cat = state.log[0].category;
      if (cat === 'breach') sfx.breach();
      else if (cat === 'combat') sfx.combat();
      else if (cat === 'move') sfx.move();
      else if (cat === 'card') sfx.card();
      else if (cat === 'economy') sfx.influence();
    }
    prevBalanceRef.current = state.balance;
    prevPhaseRef.current = state.phase;
    prevLogTopIdRef.current = state.log[0]?.id ?? '';
  }, [state.balance, state.phase, state.log]);

  // Automated tactical AI turn loop (offline Solo vs AI only)
  useEffect(() => {
    if (state.mode === 'online_2p') return;
    if (state.phase !== 'actions') return;
    const isAIPrompt = Boolean(
      state.pendingPrompt && state.players[state.pendingPrompt.playerId]?.isAI,
    );
    const activePlayer = state.players[state.activePlayer];
    if (state.pendingPrompt && !isAIPrompt) return;
    if (!isAIPrompt && !activePlayer.isAI) return;

    const delayMs = isAIPrompt ? 440 : 580;
    const timer = window.setTimeout(() => {
      const aiAction = computeNextAIAction(state);
      if (aiAction) {
        if (aiAction.type === 'END_TURN') sfx.turnEnd();
        rawDispatch(aiAction);
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [state]);

  const leaveOnlineRoom = useCallback(async () => {
    const current = onlineSessionRef.current;
    setOnlineSession(null);
    setOnlineBannerNotice(null);
    setOnlineError(null);
    lastAppliedVersionRef.current = -1;
    clearSessionRoom();
    syncRoomCodeInUrl(null);
    if (current && current.role === 'p1' && current.status === 'waiting') {
      try {
        await cancelWaitingOnlineRoom(current.roomCode);
      } catch {
        // Ignore cleanup errors on exit
      }
    }
  }, []);

  /**
   * Online-aware game action dispatcher:
   * - In Solo vs AI / Local Hotseat: forwards straight to rawDispatch (zero overhead).
   * - In Online 2P: enforces strict turn/prompt ownership, applies optimistic local update,
   *   and pushes `{ gameState, version + 1 }` to Firestore for every game-mutating action.
   */
  const dispatch = useCallback(
    (action: GameAction) => {
      if (action.type === 'NEW_GAME_SETUP') {
        if (onlineSessionRef.current) {
          void leaveOnlineRoom();
        }
        rawDispatch(action);
        return;
      }

      const session = onlineSessionRef.current;
      const prevState = stateRef.current;
      if (!session || prevState.mode !== 'online_2p') {
        rawDispatch(action);
        return;
      }

      // Local-only UI interactions (selection, tools, deploy dialog) never mutate Firestore
      if (LOCAL_ONLY_ACTIONS.has(action.type)) {
        rawDispatch(action);
        return;
      }

      // Gate: room must be actively playing & local player must own the active turn or pending prompt
      if (session.status !== 'playing') return;
      const effectiveController = prevState.pendingPrompt
        ? prevState.pendingPrompt.playerId
        : prevState.activePlayer;
      if (effectiveController !== session.role) return;

      const nextState = gameReducer(prevState, action);
      if (nextState === prevState) return;

      // Opening an interactive card targeting dialog doesn't mutate canonical state yet
      if (
        action.type === 'PLAY_CARD' &&
        nextState.pendingPrompt?.type === 'card_choice' &&
        !prevState.pendingPrompt
      ) {
        rawDispatch({ type: 'LOAD_SAVED_STATE', state: nextState });
        return;
      }

      // Optimistic local apply + serialized authoritative Firestore transaction push
      const expectedVersion = session.version;
      const optimisticVersion = expectedVersion + 1;
      const optimisticStatus =
        nextState.phase === 'game_over' ? 'finished' : session.status;
      const nextSession: OnlineSessionInfo = {
        ...session,
        version: optimisticVersion,
        status: optimisticStatus,
      };
      lastAppliedVersionRef.current = optimisticVersion;
      onlineSessionRef.current = nextSession;
      stateRef.current = nextState;
      setOnlineSession(nextSession);
      rawDispatch({ type: 'LOAD_SAVED_STATE', state: nextState });

      const roomCode = session.roomCode;
      pushQueueRef.current = pushQueueRef.current.then(async () => {
        if (onlineSessionRef.current?.roomCode !== roomCode) return;
        try {
          const { version, status } = await pushOnlineGameState(
            roomCode,
            nextState,
            expectedVersion,
          );
          if (onlineSessionRef.current?.roomCode !== roomCode) return;
          lastAppliedVersionRef.current = Math.max(
            lastAppliedVersionRef.current,
            version,
          );
          setOnlineSession((prev) =>
            prev && prev.roomCode === roomCode
              ? { ...prev, version: Math.max(prev.version, version), status }
              : prev,
          );
          setOnlineBannerNotice(null);
        } catch (err: unknown) {
          if (onlineSessionRef.current?.roomCode !== roomCode) return;
          if (err instanceof OnlineRoomError && err.code === 'version_conflict') {
            lastAppliedVersionRef.current = -1;
            setOnlineBannerNotice(
              'État mis à jour par l’adversaire — synchronisation en cours...',
            );
          } else {
            setOnlineBannerNotice(
              'Envoi de l’action interrompu — vérifiez votre connexion.',
            );
          }
        }
      });
    },
    [leaveOnlineRoom],
  );

  // ==================== ONLINE AUTH & ROOM HANDLERS ====================

  const handleEnsureOnlineAuth = useCallback(async () => {
    if (authUser) return;
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const res = await trySilentAnonymousAuth();
      if (!res.ok && res.needsGoogleSignIn) {
        setNeedsGoogleSignIn(true);
      }
    } finally {
      setOnlineBusy(false);
    }
  }, [authUser]);

  const handleSignInWithGoogle = useCallback(async () => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      await signInOnlineWithGoogle();
      setNeedsGoogleSignIn(false);
    } catch {
      setOnlineError('Connexion annulée ou impossible. Veuillez réessayer.');
    } finally {
      setOnlineBusy(false);
    }
  }, []);

  const handleCreateOnlineRoom = useCallback(
    async (hostName: string, startingNodes: string[]) => {
      setOnlineBusy(true);
      setOnlineError(null);
      try {
        const { session, gameState } = await createOnlineRoom({
          hostName,
          startingNodes,
        });
        lastAppliedVersionRef.current = session.version;
        setOnlineSession(session);
        rawDispatch({ type: 'LOAD_SAVED_STATE', state: gameState });
        sfx.click();
      } catch (err) {
        setOnlineError(
          err instanceof Error
            ? err.message
            : 'Impossible de créer le salon en ligne.',
        );
      } finally {
        setOnlineBusy(false);
      }
    },
    [],
  );

  const handleJoinOnlineRoom = useCallback(
    async (roomCode: string, guestName: string) => {
      setOnlineBusy(true);
      setOnlineError(null);
      try {
        const { session, gameState } = await joinOnlineRoom(roomCode, guestName);
        const merged = applyRoomNamesToState(gameState, session);
        lastAppliedVersionRef.current = session.version;
        setOnlineSession(session);
        rawDispatch({ type: 'LOAD_SAVED_STATE', state: merged });
        sfx.click();
      } catch (err) {
        setOnlineError(
          err instanceof Error
            ? err.message
            : 'Impossible de rejoindre ce salon.',
        );
      } finally {
        setOnlineBusy(false);
      }
    },
    [],
  );

  const handleCopyInviteLink = useCallback(() => {
    const code = onlineSessionRef.current?.roomCode;
    if (!code) return;
    const url = getInviteUrl(code);
    sfx.click();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(url).then(() => {
        setLinkCopied(true);
        window.setTimeout(() => setLinkCopied(false), 2200);
      });
    }
  }, []);

  // ==================== STANDARD GAMEPLAY HANDLERS ====================

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) sfx.click();
  };

  const handleNewGame = () => {
    sfx.click();
    if (onlineSessionRef.current) {
      void leaveOnlineRoom();
    } else {
      clearSavedGame();
      setSavedGame(null);
    }
    rawDispatch({ type: 'NEW_GAME_SETUP' });
  };

  const handleResumeSaved = () => {
    if (!savedGame) return;
    sfx.click();
    rawDispatch({ type: 'LOAD_SAVED_STATE', state: savedGame });
  };

  const handleSelectUnit = (unitId: string | null, toggleGroup = false) => {
    sfx.click();
    dispatch({ type: 'SELECT_UNIT', unitId, toggleGroup });
  };

  const handleSelectNodeGroup = (nodeId: string) => {
    sfx.click();
    dispatch({ type: 'SELECT_NODE_GROUP', nodeId });
  };

  const handleMoveUnit = (unitIds: string[], targetNodeId: string, boosted = false) => {
    dispatch({ type: 'MOVE_UNIT', unitIds, targetNodeId, boosted });
  };

  const handlePlaceInfluence = (nodeId: string, expressAnchor = false) => {
    dispatch({ type: 'PLACE_INFLUENCE', nodeId, expressAnchor });
  };

  const handleToggleInfluenceTool = () => {
    sfx.click();
    dispatch({
      type: 'SET_TOOL',
      tool: state.activeTool === 'influence' ? 'select' : 'influence',
    });
  };

  const handleOpenDeploy = () => {
    sfx.click();
    dispatch({ type: 'OPEN_DEPLOY_PROMPT' });
  };

  const handleHarvestResource = (resource: 'gold' | 'lumineth') => {
    dispatch({ type: 'HARVEST_RESOURCE', resource });
  };

  const handleUseSurcharge = () => {
    sfx.click();
    dispatch({ type: 'USE_SURCHARGE' });
  };

  const handleHealWithLumineth = () => {
    sfx.click();
    dispatch({ type: 'HEAL_WOUND_LUMINETH' });
  };

  const handleBuyCard = (deck: DeckType) => {
    dispatch({ type: 'BUY_CARD', deck });
  };

  const handlePlayCard = (cardInstanceId: string) => {
    sfx.click();
    dispatch({ type: 'PLAY_CARD', cardInstanceId });
  };

  const handleEndTurn = () => {
    sfx.turnEnd();
    dispatch({ type: 'END_TURN' });
  };

  // Determine whether the local online player is waiting for their opponent
  const onlineRole = onlineSession?.role ?? null;
  const effectiveController = state.pendingPrompt
    ? state.pendingPrompt.playerId
    : state.activePlayer;
  const isWaitingForOpponent = Boolean(
    onlineSession &&
      onlineSession.status === 'playing' &&
      state.phase === 'actions' &&
      effectiveController !== onlineSession.role,
  );
  const waitingOpponentName = state.players[effectiveController]?.name ?? 'l’adversaire';

  return (
    <CardZoomProvider>
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0b1120] text-[#f3ead8]">
      <TopBar
        state={state}
        soundOn={soundOn}
        onToggleSound={handleToggleSound}
        onOpenAid={() => {
          sfx.click();
          setShowAidModal(true);
        }}
        onNewGame={handleNewGame}
        onlineSession={onlineSession}
        onCopyInviteLink={handleCopyInviteLink}
        linkCopied={linkCopied}
      />

      {/* Online Waiting-for-Opponent / Network Notice Banner */}
      {(isWaitingForOpponent || onlineBannerNotice) && (
        <div
          className={`flex items-center justify-center gap-2.5 border-b px-4 py-1.5 text-xs font-medium shrink-0 ${
            onlineBannerNotice
              ? 'border-[#f59e0b]/45 bg-[#241b0b] text-[#fde68a]'
              : 'border-[#14b8a6]/35 bg-[#0a1d28] text-[#ccfbf1]'
          }`}
        >
          {onlineBannerNotice ? (
            <>
              <AlertCircle className="h-3.5 w-3.5 text-[#fbbf24] shrink-0" />
              <span>{onlineBannerNotice}</span>
            </>
          ) : (
            <>
              <Wifi className="h-3.5 w-3.5 text-[#2dd4bf] animate-pulse shrink-0" />
              <span>
                {state.pendingPrompt
                  ? `En attente de la décision de ${waitingOpponentName}...`
                  : `En attente du coup de ${waitingOpponentName}...`}
              </span>
              <span className="hidden sm:inline text-[#5eead4]/80">
                · Carte et journal consultables librement
              </span>
            </>
          )}
        </div>
      )}

      {/* Primary Tabletop Stage: Left (Balance Axis + Full-Bleed Map) | Right (Large Command Board + Actions + Hand/Market/Journal) */}
      <main className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
        <div className="flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden">
          <BalanceAxisBanner state={state} />
          <KaelimnorMap
            state={state}
            onSelectUnit={handleSelectUnit}
            onSelectNodeGroup={handleSelectNodeGroup}
            onMoveUnit={handleMoveUnit}
            onPlaceInfluence={handlePlaceInfluence}
            onlineRole={onlineRole}
            isWaitingForOpponent={isWaitingForOpponent}
          />
        </div>

        <CommandBoard
          state={state}
          onToggleInfluenceTool={handleToggleInfluenceTool}
          onOpenDeploy={handleOpenDeploy}
          onHarvestResource={handleHarvestResource}
          onUseSurcharge={handleUseSurcharge}
          onHealWithLumineth={handleHealWithLumineth}
          onBuyCard={handleBuyCard}
          onPlayCard={handlePlayCard}
          onEndTurn={handleEndTurn}
          onSelectUnit={(id, toggleGroup) => handleSelectUnit(id, toggleGroup)}
          onlineRole={onlineRole}
          isWaitingForOpponent={isWaitingForOpponent}
          waitingOpponentName={waitingOpponentName}
        />
      </main>

      <InteractiveModals
        state={state}
        hasSavedGame={Boolean(savedGame && savedGame.phase === 'actions')}
        showAidModal={showAidModal}
        onCloseAid={() => setShowAidModal(false)}
        onResumeSaved={handleResumeSaved}
        dispatch={dispatch}
        onlineSession={onlineSession}
        authUser={authUser}
        needsGoogleSignIn={needsGoogleSignIn}
        onlineBusy={onlineBusy}
        onlineError={onlineError}
        initialRoomCode={initialRoomCode}
        linkCopied={linkCopied}
        onEnsureOnlineAuth={() => void handleEnsureOnlineAuth()}
        onSignInWithGoogle={() => void handleSignInWithGoogle()}
        onCreateOnlineRoom={(hostName, startingNodes) =>
          void handleCreateOnlineRoom(hostName, startingNodes)
        }
        onJoinOnlineRoom={(roomCode, guestName) =>
          void handleJoinOnlineRoom(roomCode, guestName)
        }
        onCancelWaitingRoom={() => {
          sfx.click();
          void leaveOnlineRoom();
          rawDispatch({ type: 'NEW_GAME_SETUP' });
        }}
        onCopyInviteLink={handleCopyInviteLink}
        onClearOnlineError={() => setOnlineError(null)}
      />
    </div>
    </CardZoomProvider>
  );
}
