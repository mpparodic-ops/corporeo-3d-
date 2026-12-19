/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_EDITION?: 'full' | 'trial';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
