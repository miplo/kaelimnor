import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const rawBase = process.env.VITE_BASE_PATH || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      // Auto-discovers all .mp3 tracks placed in public/audio/music/ without manual manifest edits
      {
        name: 'kaelimnor-music-manifest',
        resolveId(id: string) {
          if (id === 'virtual:kaelimnor-music') {
            return '\0virtual:kaelimnor-music';
          }
          return null;
        },
        load(id: string) {
          if (id !== '\0virtual:kaelimnor-music') return null;
          const musicDir = path.resolve(import.meta.dirname, 'public/audio/music');
          const tracks: Array<{ id: string; title: string; url: string }> = [];
          if (fs.existsSync(musicDir)) {
            const files = fs
              .readdirSync(musicDir)
              .filter((f) => /\.(mp3|ogg|wav)$/i.test(f))
              .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
            for (const file of files) {
              const title = file
                .replace(/\.(mp3|ogg|wav)$/i, '')
                .replace(/[_-]+/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              tracks.push({
                id: `bundled_${file}`,
                title: title || file,
                url: `${base}audio/music/${encodeURIComponent(file)}`,
              });
            }
          }
          return `export const BUNDLED_MUSIC_TRACKS = ${JSON.stringify(tracks)};`;
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
