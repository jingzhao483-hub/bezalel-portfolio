/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ADMIN_EMAIL?: string;
  readonly VITE_ADMIN_PASSWORD?: string;
  readonly VITE_ADMIN_SYNC_CODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
