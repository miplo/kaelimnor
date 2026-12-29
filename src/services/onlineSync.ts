import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { createInitialGameState, normalizeGameState } from '../engine/gameReducer';
import { GameState, OnlineRoomStatus, OnlineSessionInfo } from '../types/game';

// ==================== FIREBASE INITIALIZATION ====================

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Validate Firestore connection on startup (catches misconfigured/offline setups early)
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// ==================== STRUCTURED FIRESTORE ERROR HANDLER ====================

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// ==================== DOMAIN ERRORS & CONSTANTS ====================

export type OnlineRoomErrorCode =
  | 'auth_required'
  | 'invalid_code'
  | 'not_found'
  | 'room_full'
  | 'version_conflict'
  | 'network';

export class OnlineRoomError extends Error {
  code: OnlineRoomErrorCode;
  constructor(code: OnlineRoomErrorCode, message: string) {
    super(message);
    this.name = 'OnlineRoomError';
    this.code = code;
  }
}

/** 24 unambiguous uppercase letters (no O, I, 0, 1) — matches firebase-blueprint.json & firestore.rules */
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;
const GAMES_COLLECTION = 'games';
const SESSION_STORAGE_KEY = 'kaelimnor_online_session_v1';

export const ONLINE_HOST_DEFAULT_NAME = 'Ordre d’Azur';
export const ONLINE_GUEST_DEFAULT_NAME = 'Automate de Rubis';

export interface OnlineRoomDocument {
  roomCode: string;
  status: OnlineRoomStatus;
  hostId: string;
  guestId: string | null;
  hostName: string;
  guestName: string | null;
  gameState: GameState;
  version: number;
}

export interface StoredOnlineSession {
  roomCode: string;
  role: 'p1' | 'p2';
  uid: string;
}

// ==================== SERIALIZATION & VALIDATION HELPERS ====================

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_REGEX.test(code);
}

function sanitizeDisplayName(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? '').trim().slice(0, 40);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Recursively removes any `undefined` keys so Firestore accepts native Maps & Lists cleanly
 * without ever resorting to JSON.stringify storage.
 */
function stripUndefinedDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : stripUndefinedDeep(item))) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefinedDeep(v);
    }
  }
  return out as T;
}

/**
 * Strips purely local transient UI selections (selectedUnitId / activeTool) before writing
 * GameState to Firestore so local clicks never disrupt the remote player's view.
 */
function sanitizeGameStateForFirestore(state: GameState): GameState {
  const cleaned: GameState = {
    ...state,
    mode: 'online_2p',
    selectedUnitId: null,
    selectedUnitIds: [],
    activeTool: 'select',
  };
  return stripUndefinedDeep(cleaned);
}

function randomFourLetterCode(): string {
  let result = '';
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
    result += ROOM_CODE_ALPHABET[idx];
  }
  return result;
}

// ==================== URL & SESSION STORAGE HELPERS ====================

export function getRoomCodeFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room');
    if (!raw) return null;
    const normalized = normalizeRoomCode(raw);
    return isValidRoomCode(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

export function syncRoomCodeInUrl(roomCode: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (roomCode && isValidRoomCode(roomCode)) {
      url.searchParams.set('room', roomCode);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API restrictions in sandboxed iframes
  }
}

export function getInviteUrl(roomCode: string): string {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomCode);
    return url.toString();
  } catch {
    return `?room=${roomCode}`;
  }
}

export function saveSessionRoom(session: StoredOnlineSession): void {
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export function loadSessionRoom(): StoredOnlineSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOnlineSession>;
    if (
      parsed &&
      typeof parsed.roomCode === 'string' &&
      isValidRoomCode(parsed.roomCode) &&
      (parsed.role === 'p1' || parsed.role === 'p2') &&
      typeof parsed.uid === 'string' &&
      parsed.uid.length > 0
    ) {
      return { roomCode: parsed.roomCode, role: parsed.role, uid: parsed.uid };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearSessionRoom(): void {
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

// ==================== AUTHENTICATION HELPERS ====================

export function subscribeToAuthState(
  callback: (user: User | null) => void,
): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

/**
 * Attempts silent Firebase Anonymous Auth so players can enter online rooms with zero friction
 * if Anonymous Sign-In is enabled. If the project only has Google Sign-In enabled (default in AI Studio),
 * returns `{ ok: false, needsGoogleSignIn: true }` cleanly so the UI offers one-click Google login.
 */
export async function trySilentAnonymousAuth(): Promise<{
  ok: boolean;
  user: User | null;
  needsGoogleSignIn: boolean;
}> {
  if (auth.currentUser) {
    return { ok: true, user: auth.currentUser, needsGoogleSignIn: false };
  }
  try {
    const cred = await signInAnonymously(auth);
    return { ok: true, user: cred.user, needsGoogleSignIn: false };
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    if (
      code === 'auth/admin-restricted-operation' ||
      code === 'auth/operation-not-allowed' ||
      code === 'auth/configuration-not-found'
    ) {
      return { ok: false, user: null, needsGoogleSignIn: true };
    }
    return { ok: false, user: null, needsGoogleSignIn: true };
  }
}

export async function signInOnlineWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

function requireAuthenticatedUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new OnlineRoomError(
      'auth_required',
      'Veuillez vous connecter avant de créer ou rejoindre un salon en ligne.',
    );
  }
  return uid;
}

// ==================== ROOM LIFECYCLE & REAL-TIME SYNC ====================

/**
 * Creates a new 4-letter room in Firestore under `games/{roomCode}`.
 * ALL randomness (initial shuffle of the 3 decks of 30 cards + starting cities) runs ONLY here on the Host.
 */
export async function createOnlineRoom(options?: {
  hostName?: string;
  startingNodes?: string[];
}): Promise<{ session: OnlineSessionInfo; gameState: GameState }> {
  const uid = requireAuthenticatedUid();
  const hostName = sanitizeDisplayName(options?.hostName, ONLINE_HOST_DEFAULT_NAME);

  // Pick a unique 4-letter code (verify non-existence via getDoc)
  let roomCode = '';
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = randomFourLetterCode();
    const path = `${GAMES_COLLECTION}/${candidate}`;
    try {
      const snap = await getDoc(doc(db, GAMES_COLLECTION, candidate));
      if (!snap.exists()) {
        roomCode = candidate;
        break;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
  if (!roomCode) {
    throw new OnlineRoomError(
      'network',
      'Impossible de générer un code de salon libre. Réessayez.',
    );
  }

  // Host generates the canonical initial GameState (decks shuffled ONCE here)
  const initialState = createInitialGameState({
    mode: 'online_2p',
    playerCount: 2,
    playerNames: {
      p1: hostName,
      p2: ONLINE_GUEST_DEFAULT_NAME,
    },
    startingNodes:
      options?.startingNodes && options.startingNodes.length === 2
        ? options.startingNodes
        : undefined,
    skipSetup: true,
  });

  const cleanState = sanitizeGameStateForFirestore(initialState);
  const path = `${GAMES_COLLECTION}/${roomCode}`;

  try {
    await setDoc(doc(db, GAMES_COLLECTION, roomCode), {
      roomCode,
      status: 'waiting' as OnlineRoomStatus,
      hostId: uid,
      guestId: null,
      hostName,
      guestName: null,
      gameState: cleanState,
      version: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  saveSessionRoom({ roomCode, role: 'p1', uid });
  syncRoomCodeInUrl(roomCode);

  return {
    session: {
      roomCode,
      role: 'p1',
      status: 'waiting',
      version: 0,
      hostId: uid,
      guestId: null,
      hostName,
      guestName: null,
    },
    gameState: initialState,
  };
}

/**
 * Joins an existing room by its 4-letter code, or automatically reconnects if the current
 * user UID already matches `hostId` or `guestId` (e.g. after a page refresh).
 */
export async function joinOnlineRoom(
  rawCode: string,
  guestNameInput?: string,
): Promise<{ session: OnlineSessionInfo; gameState: GameState }> {
  const uid = requireAuthenticatedUid();
  const roomCode = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(roomCode)) {
    throw new OnlineRoomError(
      'invalid_code',
      'Le code de salon doit contenir exactement 4 lettres valides (sans O ni I).',
    );
  }

  const guestName = sanitizeDisplayName(guestNameInput, ONLINE_GUEST_DEFAULT_NAME);
  const roomRef = doc(db, GAMES_COLLECTION, roomCode);
  const path = `${GAMES_COLLECTION}/${roomCode}`;

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new OnlineRoomError(
          'not_found',
          `Aucun salon trouvé pour le code « ${roomCode} ».`,
        );
      }

      const data = snap.data() as OnlineRoomDocument;
      const normalizedState = normalizeGameState(data.gameState);
      if (!normalizedState) {
        throw new OnlineRoomError(
          'network',
          'Les données de cette partie en ligne sont incomplètes.',
        );
      }

      // Case A: Reconnection as Host (Player 1)
      if (data.hostId === uid) {
        return {
          session: {
            roomCode,
            role: 'p1' as const,
            status: data.status,
            version: data.version,
            hostId: data.hostId,
            guestId: data.guestId,
            hostName: data.hostName,
            guestName: data.guestName,
          },
          gameState: normalizedState,
        };
      }

      // Case B: Reconnection as Guest (Player 2)
      if (data.guestId === uid) {
        return {
          session: {
            roomCode,
            role: 'p2' as const,
            status: data.status,
            version: data.version,
            hostId: data.hostId,
            guestId: data.guestId,
            hostName: data.hostName,
            guestName: data.guestName,
          },
          gameState: normalizedState,
        };
      }

      // Case C: Room already has 2 players or is finished
      if (data.guestId !== null || data.status !== 'waiting') {
        throw new OnlineRoomError(
          'room_full',
          `Le salon « ${roomCode} » est déjà complet (2 joueurs présents).`,
        );
      }

      // Case D: Claim Player 2 slot atomically (without modifying host's shuffled gameState)
      const nextVersion = data.version + 1;
      tx.update(roomRef, {
        guestId: uid,
        guestName,
        status: 'playing' as OnlineRoomStatus,
        version: nextVersion,
        updatedAt: serverTimestamp(),
      });

      return {
        session: {
          roomCode,
          role: 'p2' as const,
          status: 'playing' as OnlineRoomStatus,
          version: nextVersion,
          hostId: data.hostId,
          guestId: uid,
          hostName: data.hostName,
          guestName,
        },
        gameState: normalizedState,
      };
    });

    saveSessionRoom({ roomCode, role: result.session.role, uid });
    syncRoomCodeInUrl(roomCode);
    return result;
  } catch (error) {
    if (error instanceof OnlineRoomError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Pushes a validated GameState transition to Firestore inside a transaction that enforces
 * strict version monotonicity (`version + 1`) to prevent simultaneous write conflicts.
 */
export async function pushOnlineGameState(
  roomCode: string,
  nextState: GameState,
  expectedVersion: number,
): Promise<{ version: number; status: OnlineRoomStatus }> {
  const uid = requireAuthenticatedUid();
  if (!isValidRoomCode(roomCode)) {
    throw new OnlineRoomError('invalid_code', 'Code de salon invalide.');
  }

  const roomRef = doc(db, GAMES_COLLECTION, roomCode);
  const path = `${GAMES_COLLECTION}/${roomCode}`;
  const cleanState = sanitizeGameStateForFirestore(nextState);
  const nextStatus: OnlineRoomStatus =
    nextState.phase === 'game_over' ? 'finished' : 'playing';

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new OnlineRoomError('not_found', 'Salon introuvable.');
      }
      const data = snap.data() as OnlineRoomDocument;
      if (data.hostId !== uid && data.guestId !== uid) {
        throw new OnlineRoomError('auth_required', 'Vous ne faites pas partie de ce salon.');
      }
      if (data.status === 'finished') {
        return { version: data.version, status: 'finished' as OnlineRoomStatus };
      }
      if (data.version !== expectedVersion) {
        throw new OnlineRoomError(
          'version_conflict',
          'Synchronisation en cours : un état plus récent vient d’arriver.',
        );
      }

      const nextVersion = data.version + 1;
      tx.update(roomRef, {
        status: nextStatus,
        gameState: cleanState,
        version: nextVersion,
        updatedAt: serverTimestamp(),
      });
      return { version: nextVersion, status: nextStatus };
    });
  } catch (error) {
    if (error instanceof OnlineRoomError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Subscribes in real time (`onSnapshot`) to `games/{roomCode}` and delivers normalized GameState + metadata.
 * Never writes back to Firestore inside the snapshot listener.
 */
export function subscribeToOnlineRoom(
  roomCode: string,
  role: 'p1' | 'p2',
  onUpdate: (payload: { session: OnlineSessionInfo; gameState: GameState }) => void,
  onRoomClosed: () => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `${GAMES_COLLECTION}/${roomCode}`;
  return onSnapshot(
    doc(db, GAMES_COLLECTION, roomCode),
    (snapshot) => {
      if (!snapshot.exists()) {
        onRoomClosed();
        return;
      }
      const data = snapshot.data() as OnlineRoomDocument;
      const normalized = normalizeGameState(data.gameState);
      if (!normalized) return;

      onUpdate({
        session: {
          roomCode: data.roomCode,
          role,
          status: data.status,
          version: data.version,
          hostId: data.hostId,
          guestId: data.guestId,
          hostName: data.hostName,
          guestName: data.guestName,
        },
        gameState: normalized,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

/** Cancels a waiting room created by the host before a guest joins */
export async function cancelWaitingOnlineRoom(roomCode: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  clearSessionRoom();
  syncRoomCodeInUrl(null);
  if (!uid || !isValidRoomCode(roomCode)) return;
  const path = `${GAMES_COLLECTION}/${roomCode}`;
  try {
    const snap = await getDoc(doc(db, GAMES_COLLECTION, roomCode));
    if (snap.exists()) {
      const data = snap.data() as OnlineRoomDocument;
      if (data.hostId === uid && data.status === 'waiting') {
        await deleteDoc(doc(db, GAMES_COLLECTION, roomCode));
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
