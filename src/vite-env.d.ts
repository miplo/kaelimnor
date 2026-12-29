/// <reference types="vite/client" />

declare module 'virtual:kaelimnor-music' {
  export interface BundledMusicTrack {
    id: string;
    title: string;
    url: string;
  }
  export const BUNDLED_MUSIC_TRACKS: BundledMusicTrack[];
}
