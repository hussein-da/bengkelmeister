/// <reference types="vite/client" />

// stand des codes für testergebnisse, setzt vite.config.ts
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  // gesetzt beim statischen build für github pages, dort gibt es keinen relay
  readonly VITE_STATIC?: string;
}
