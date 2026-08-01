/// <reference types="vite/client" />

// Declara las variables de entorno de Vite que usa Chronos.
// Vite expone las variables que empiezan con VITE_ en import.meta.env.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
