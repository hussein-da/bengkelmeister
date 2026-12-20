import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { relayPlugin } from './server/relay.ts';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// name des netzwerkadapters zu einer adresse, hilft bei mehreren netzen (wlan, lan, vpn)
function adapterOf(url: string): string {
  const host = new URL(url).hostname;
  const found = Object.entries(networkInterfaces()).find(([, list]) => list?.some((i) => i.address === host));
  return found ? `(${found[0]})` : '';
}

// gibt beim start die adressen für quest und handy deutlich aus
const networkAddresses = (): Plugin => ({
  name: 'network-addresses',
  apply: 'serve',
  configureServer(server) {
    server.httpServer?.once('listening', () => {
      // nach der eigenen ausgabe von vite
      setTimeout(() => {
        const urls = server.resolvedUrls;
        if (!urls) return;
        const secure = [...urls.network, ...urls.local].some((u) => u.startsWith('https:'));
        const line = '='.repeat(64);
        const list = urls.network;
        server.config.logger.info(
          [
            '',
            line,
            list.length > 0 ? '  Im selben WLAN auf der Quest oder dem Handy öffnen:' : '  Keine Netzwerk-Adresse gefunden, bitte das WLAN prüfen.',
            ...list.map((u) => `    ${u}  ${adapterOf(u)}`),
            ...(secure
              ? ['  Selbstsigniertes Zertifikat: Warnung im Browser bestätigen.']
              : ['  Achtung: ohne https gibt es auf der Quest kein WebXR. Ohne NO_SSL starten.']),
            line,
            '',
          ].join('\n'),
        );
      }, 300);
    });
  },
});

// selbstsigniertes zertifikat für dev und preview, damit webxr im lokalen netz läuft
// unterpfad für github pages, lokal bleibt es die wurzel
const base = process.env.BASE_PATH ?? '/';

// stand des codes für testergebnisse: railway liefert den commit, lokal fragt git
// app-version aus package.json, angezeigt als „5.5“. vor jedem push mit npm run bump um 0,1 erhöhen (CLAUDE.md)
function appVersion(): string {
  const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  return version.replace(/\.0$/, '');
}

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  // eine three.js-kopie für alles: der vr-emulator (@iwer/devui, @iwer/sem) bringt three 0.165 mit, gemischt mit unserer
  // version brach jede emulierte sitzung ab („e.onBuild is not a function“)
  resolve: { dedupe: ['three'] },
  plugins: [
    react(),
    relayPlugin(),
    tailwindcss(),
    networkAddresses(),
    // NO_SSL=1 schaltet das zertifikat für lokale tests im desktop-browser ab
    ...(process.env.NO_SSL ? [] : [basicSsl()]),
    VitePWA({
      registerType: 'autoUpdate',
      // registrierung blockiert das erste bild nicht
      injectRegister: 'script-defer',
      includeAssets: ['icon.svg', 'favicon-32.png', 'apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'BengkelMeister',
        short_name: 'BengkelMeister',
        description: 'Reparaturwissen für Maschinen, Schritt für Schritt',
        lang: 'id',
        theme_color: '#0f2250',
        background_color: '#0f2250',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          // logo mit sicherheitsabstand, android schneidet es rund oder eckig zu
          { src: 'icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // neue version des caches, damit keine alten icons aus dem offline-speicher kommen
        cacheId: 'bengkelmeister-v3',
        // neue version sofort aktiv statt „wartend“, bis alle tabs zu sind. ohne das blieb die quest (tab nie geschlossen)
        // auf einem alten stand. die seite lädt dann neu, sobald die neue version übernimmt (src/lib/appUpdate.ts)
        skipWaiting: true,
        clientsClaim: true,
        // alle build-dateien vorab zwischenspeichern, spa-routen auf index.html lenken
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
        // der vr-emulator von @react-three/xr wird nicht genutzt und ist mehrere megabyte groß
        globIgnores: ['**/emulate-*.js', '**/*_room-*.js', '**/office_*-*.js'],
        navigateFallback: `${base}index.html`,
        // links mit zugangsschlüssel gehen an den server, er setzt das cookie (DEMO_KEY)
        // /lernen ist eine eigene seite hinter dem passwort (server/lernen.ts), nicht die app
        // /studie und /live (ohne passwort bis 18.12.) setzen beim server ein cookie, nie aus dem zwischenspeicher
        navigateFallbackDenylist: [/[?&]key=/, /\/lernen(\/|\?|$)/, /\/studie(\/|\?|$)/, /\/live(\/|\?|$)/],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // fotos, videos, 3d-modelle und ansagen (public/voice) der maschinen nicht vorab für alle, sondern erst beim ansehen
        // oder über „für offline laden“ (src/state/offline.ts, gleicher cache)
        runtimeCaching: [
          {
            urlPattern: /\/(machines|models|voice)\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'bm-media',
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [0, 200] },
              rangeRequests: true,
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  // port fest, damit die weiterleitung passt. vite prüft den hostnamen nur ohne https (NO_SSL), dann sind auch die adressen der vs-code-weiterleitung erlaubt
  server: { host: true, port: 5173, strictPort: true, allowedHosts: ['.devtunnels.ms'] },
  preview: { host: true, port: 4173 },
  // der vr-emulator von @react-three/xr bringt räume über 2 mb mit. sie laden nur mit ?emulate=1 und liegen nicht im offline-cache
  build: { chunkSizeWarningLimit: 2200, rolldownOptions: { checks: { pluginTimings: false } } },
  // die tests, die alle quelldateien durchsuchen, brauchen beim ersten kalten lauf länger
  test: { environment: 'node', include: ['src/**/*.test.ts', 'server/**/*.test.ts'], testTimeout: 30000 },
});
