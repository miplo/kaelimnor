import { BUNDLED_MUSIC_TRACKS } from 'virtual:kaelimnor-music';

export interface MusicTrack {
  id: string;
  title: string;
  url: string;
  isLocal?: boolean;
}

export interface MusicPlayerSnapshot {
  tracks: MusicTrack[];
  currentIndex: number;
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
}

const MUSIC_VOLUME_KEY = 'kaelimnor_music_volume_v1';
const MUSIC_MUTED_KEY = 'kaelimnor_music_muted_v1';

function loadNumber(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : fallback;
  } catch {
    return fallback;
  }
}

function loadBool(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

function formatFilenameTitle(filename: string): string {
  return (
    filename
      .replace(/\.(mp3|ogg|wav|m4a)$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || filename
  );
}

class KaelimnorMusicManager {
  private audio: HTMLAudioElement | null = null;
  private tracks: MusicTrack[] = [...BUNDLED_MUSIC_TRACKS];
  private currentIndex = 0;
  private isPlaying = false;
  private isMuted = loadBool(MUSIC_MUTED_KEY, false);
  private volume = loadNumber(MUSIC_VOLUME_KEY, 0.42);
  private listeners = new Set<() => void>();
  private unlockBound = false;
  private wantsAutoStart = BUNDLED_MUSIC_TRACKS.length > 0 && !this.isMuted;

  constructor() {
    if (typeof window !== 'undefined') {
      this.bindAutoplayUnlock();
    }
  }

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      const el = new Audio();
      el.preload = 'auto';
      el.volume = this.isMuted ? 0 : this.volume;
      el.addEventListener('ended', () => {
        this.nextTrack(true);
      });
      el.addEventListener('play', () => {
        this.isPlaying = true;
        this.emit();
      });
      el.addEventListener('pause', () => {
        this.isPlaying = false;
        this.emit();
      });
      el.addEventListener('error', () => {
        if (this.tracks.length > 1) {
          this.nextTrack(this.isPlaying);
        } else {
          this.isPlaying = false;
          this.emit();
        }
      });
      this.audio = el;
    }
    return this.audio;
  }

  private bindAutoplayUnlock(): void {
    if (this.unlockBound) return;
    this.unlockBound = true;
    const handleGesture = () => {
      if (this.wantsAutoStart && !this.isPlaying && !this.isMuted && this.tracks.length > 0) {
        this.wantsAutoStart = false;
        void this.play();
      }
      window.removeEventListener('pointerdown', handleGesture, true);
      window.removeEventListener('keydown', handleGesture, true);
    };
    window.addEventListener('pointerdown', handleGesture, true);
    window.addEventListener('keydown', handleGesture, true);
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): MusicPlayerSnapshot {
    return {
      tracks: this.tracks,
      currentIndex: this.currentIndex,
      currentTrack: this.tracks[this.currentIndex] ?? null,
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      volume: this.volume,
    };
  }

  public async play(index?: number): Promise<void> {
    if (this.tracks.length === 0) return;
    const el = this.ensureAudio();
    if (!el) return;

    if (typeof index === 'number' && index >= 0 && index < this.tracks.length) {
      this.currentIndex = index;
    }
    const track = this.tracks[this.currentIndex];
    if (!track) return;

    if (el.dataset.trackId !== track.id) {
      el.src = track.url;
      el.dataset.trackId = track.id;
    }

    if (this.isMuted) {
      this.isMuted = false;
      try {
        localStorage.setItem(MUSIC_MUTED_KEY, 'false');
      } catch {
        // Ignore
      }
    }
    el.volume = this.volume;

    try {
      await el.play();
      this.isPlaying = true;
      this.wantsAutoStart = false;
      this.emit();
    } catch {
      this.isPlaying = false;
      this.emit();
    }
  }

  public pause(): void {
    this.wantsAutoStart = false;
    if (this.audio) {
      this.audio.pause();
    }
    this.isPlaying = false;
    this.emit();
  }

  public togglePlay(): void {
    if (this.tracks.length === 0) return;
    if (this.isPlaying) {
      this.pause();
    } else {
      void this.play();
    }
  }

  public nextTrack(autoPlay = this.isPlaying): void {
    if (this.tracks.length === 0) return;
    this.currentIndex = (this.currentIndex + 1) % this.tracks.length;
    if (autoPlay) {
      void this.play(this.currentIndex);
    } else {
      const el = this.ensureAudio();
      const track = this.tracks[this.currentIndex];
      if (el && track) {
        el.src = track.url;
        el.dataset.trackId = track.id;
      }
      this.emit();
    }
  }

  public prevTrack(autoPlay = this.isPlaying): void {
    if (this.tracks.length === 0) return;
    this.currentIndex = (this.currentIndex - 1 + this.tracks.length) % this.tracks.length;
    if (autoPlay) {
      void this.play(this.currentIndex);
    } else {
      const el = this.ensureAudio();
      const track = this.tracks[this.currentIndex];
      if (el && track) {
        el.src = track.url;
        el.dataset.trackId = track.id;
      }
      this.emit();
    }
  }

  public setVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    this.volume = clamped;
    if (clamped > 0 && this.isMuted) {
      this.isMuted = false;
      try {
        localStorage.setItem(MUSIC_MUTED_KEY, 'false');
      } catch {
        // Ignore
      }
    }
    if (this.audio) {
      this.audio.volume = this.isMuted ? 0 : clamped;
    }
    try {
      localStorage.setItem(MUSIC_VOLUME_KEY, String(clamped));
    } catch {
      // Ignore
    }
    this.emit();
  }

  public toggleMute(): void {
    this.isMuted = !this.isMuted;
    if (this.audio) {
      this.audio.volume = this.isMuted ? 0 : this.volume;
    }
    try {
      localStorage.setItem(MUSIC_MUTED_KEY, String(this.isMuted));
    } catch {
      // Ignore
    }
    this.emit();
  }

  /** Loads local .mp3 files picked by the user from disk (e.g. KAELIMNOR folder) and starts playing immediately */
  public addLocalFiles(files: FileList | File[]): void {
    const arr = Array.from(files).filter((f) => /\.(mp3|ogg|wav|m4a)$/i.test(f.name) || f.type.startsWith('audio/'));
    if (arr.length === 0) return;

    arr.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));

    const hadTracks = this.tracks.length > 0;
    const firstNewIndex = this.tracks.length;
    const added: MusicTrack[] = arr.map((file, idx) => ({
      id: `local_${Date.now()}_${idx}_${file.name}`,
      title: formatFilenameTitle(file.name),
      url: URL.createObjectURL(file),
      isLocal: true,
    }));

    this.tracks = [...this.tracks, ...added];
    if (!hadTracks) {
      this.currentIndex = 0;
    } else {
      this.currentIndex = firstNewIndex;
    }
    this.emit();
    void this.play(this.currentIndex);
  }
}

export const musicPlayer = new KaelimnorMusicManager();
