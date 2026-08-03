/**
 * Tipos centrales de Chronos.
 *
 * Todo el tiempo se maneja en SEGUNDOS (enteros) para evitar problemas de
 * precisión con números decimales y simplificar los cálculos. Las funciones de
 * formato en `lib/time.ts` se encargan de convertir segundos a texto legible.
 */

/** Una actividad creada por el usuario (WhatsApp, Desarrollo, Estudio, etc.). */
export interface Activity {
  id: string;
  name: string;
  /** Objetivo diario en segundos de trabajo real (los descansos no cuentan). */
  daily_goal_seconds: number;
  /** Si true, alterna automáticamente trabajo/descanso. Si false, cronómetro. */
  pomodoro_enabled: boolean;
  /** Duración del bloque de trabajo en segundos (solo si pomodoro activo). */
  work_seconds: number;
  /** Duración del bloque de descanso en segundos (solo si pomodoro activo). */
  break_seconds: number;
  /** Orden manual elegido por el usuario (menor = más arriba). */
  sort_order: number;
  created_at: string;
}

/** Tiempo registrado por actividad en un día específico. */
export interface Progress {
  id: string;
  activity_id: string;
  /** Día al que pertenece el progreso (formato YYYY-MM-DD). */
  day: string;
  /** Segundos de trabajo real completados ese día. */
  completed_seconds: number;
}

/** Versión combinada usada en el Dashboard: actividad + progreso de hoy. */
export interface ActivityWithProgress extends Activity {
  completed_seconds: number;
  remaining_seconds: number;
  progress_percent: number;
  is_completed: boolean;
}

/** Estado global del sistema. Controla el color de TODA la interfaz. */
export type SystemState =
  | 'idle' // Esperando: ninguna actividad iniciada
  | 'working' // Trabajando: actividad en curso, contando trabajo
  | 'break' // Descanso: pausa automática del Pomodoro
  | 'paused' // Pausado: el usuario pausó manualmente
  | 'completed' // Completado: la actividad llegó al 100%
  | 'error'; // Error: algo falló (rojo, solo para esto)

/** Fase actual del ciclo Pomodoro. */
export type PomodoroPhase = 'work' | 'break' | null;

/** La sesión de trabajo en curso (una sola fila conceptual en la base). */
export interface ActiveSession {
  id: string;
  activity_id: string | null;
  state: SystemState;
  pomodoro_phase: PomodoroPhase;
  /** Segundos que restan en la fase actual (trabajo o descanso). */
  phase_remaining_seconds: number;
  /** Trabajado acumulado antes del segmento actual (para sync entre dispositivos). */
  accumulated_worked_seconds: number;
  session_started_at: string | null;
  updated_at: string;
}

/** Estado del día (una sola fila conceptual en la base). */
export interface DayState {
  id: string;
  /** Fecha que Chronos considera "hoy" (formato YYYY-MM-DD). */
  today: string;
  /** Última sincronización; se usa para calcular tiempo transcurrido. */
  last_sync: string;
  /**
   * Momento exacto en que el usuario presionó "COMENZAR JORNADA" (ISO).
   * Es null mientras la jornada del día actual no haya iniciado.
   * Mientras sea null, NO corre el tiempo sin registrar ni el disponible.
   */
  journey_started_at: string | null;
  /**
   * Momento en que el usuario pausó la jornada (ISO). Mientras no sea null,
   * la jornada está pausada: el tiempo sin registrar y disponible NO avanzan.
   * Al reanudar, se avanza journey_started_at para "saltar" el tiempo pausado.
   */
  journey_paused_at: string | null;
}

/** Registro histórico de un día ya archivado. */
export interface HistoryEntry {
  id: string;
  day: string;
  registered_seconds: number;
  unregistered_seconds: number;
  committed_seconds: number;
  available_seconds: number;
  completed_activities: number;
  /** { activityId: segundos } tiempo por actividad ese día. */
  activity_breakdown: Record<string, number>;
  created_at: string;
}

/** Duración del día en segundos (24h). Usado para calcular tiempo disponible. */
export const SECONDS_PER_DAY = 24 * 60 * 60;
