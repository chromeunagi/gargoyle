/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_HA_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare const __APP_BUILD_ID__: string;
