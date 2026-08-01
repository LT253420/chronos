import { createClient } from '@supabase/supabase-js';

/**
 * Cliente único de Supabase para toda la aplicación.
 *
 * Chronos usa Supabase como fuente de verdad para TODO:
 * actividades, progreso diario, sesión activa, estado del día e historial.
 * LocalStorage nunca es la fuente de verdad; la base de datos siempre lo es.
 *
 * Las credenciales ya están configuradas en el entorno (.env) y son seguras
 * para exponerse en el cliente porque RLS protege todos los datos.
 */
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    // Chronos no tiene pantalla de login: usamos una única sesión anónima
    // compartida entre dispositivos. La persistencia mantiene la sesión.
    persistSession: true,
    autoRefreshToken: true,
  },
});
