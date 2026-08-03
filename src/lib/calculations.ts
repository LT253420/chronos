import {
  Activity,
  ActivityWithProgress,
  SECONDS_PER_DAY,
} from '@/types';
import {
  committedSecondsFor,
  secondsSinceJourneyStart,
  secondsSinceMidnight,
  todayString,
} from '@/lib/time';

/**
 * Cálculos centrales del día de Chronos.
 *
 * Estas funciones puras calculan los indicadores principales a partir de las
 * actividades y el progreso de hoy. Son puras (sin efectos secundarios) para
 * poder reutilizarlas en cualquier pantalla y mantener una sola fuente de
 * verdad para los cálculos.
 *
 * Definiciones (lenguaje neutral, sin juicios):
 * - Tiempo registrado: segundos de trabajo real registrados hoy.
 * - Tiempo sin registrar: tiempo transcurrido del día que no se registró como trabajo.
 * - Tiempo comprometido: tiempo calendario necesario para completar las
 *   actividades pendientes (incluye descansos del Pomodoro).
 * - Tiempo disponible: tiempo que queda en el día después de los compromisos.
 */

/** Combina una actividad con su progreso de hoy y calcula derivados. */
export function enrichActivity(
  activity: Activity,
  completedSeconds: number
): ActivityWithProgress {
  const remaining = Math.max(
    0,
    activity.daily_goal_seconds - completedSeconds
  );
  const percent =
    activity.daily_goal_seconds > 0
      ? Math.min(100, (completedSeconds / activity.daily_goal_seconds) * 100)
      : 0;
  return {
    ...activity,
    completed_seconds: completedSeconds,
    remaining_seconds: remaining,
    progress_percent: percent,
    is_completed: completedSeconds >= activity.daily_goal_seconds,
  };
}

/** Devuelve el progreso de hoy como mapa { activityId: completedSeconds }. */
export function progressMapForToday(
  progress: { activity_id: string; completed_seconds: number; day: string }[],
  today: string = todayString()
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const p of progress) {
    if (p.day === today) {
      map[p.activity_id] = p.completed_seconds;
    }
  }
  return map;
}

/** Tiempo registrado total hoy (suma de todos los progresos). */
export function totalRegisteredToday(
  progressMap: Record<string, number>
): number {
  return Object.values(progressMap).reduce((a, b) => a + b, 0);
}

/** Tiempo comprometido: suma del calendario de actividades pendientes. */
export function totalCommittedToday(
  activities: Activity[],
  progressMap: Record<string, number>
): number {
  let total = 0;
  for (const a of activities) {
    const completed = progressMap[a.id] ?? 0;
    const isDone = completed >= a.daily_goal_seconds;
    if (!isDone) {
      // Solo queda comprometido el tiempo que falta, no el objetivo completo.
      const remaining = a.daily_goal_seconds - completed;
      total += committedSecondsFor({
        ...a,
        daily_goal_seconds: remaining,
      });
    }
  }
  return total;
}

/**
 * Tiempo disponible: tiempo restante hasta las 00:00 del día actual menos
 * el tiempo comprometido pendiente.
 *
 * - Se calcula desde el momento actual hasta medianoche (no desde el inicio
 *   de la jornada). El único límite temporal es la finalización del día.
 * - No utiliza horas de sueño fijas ni asume que el usuario duerme.
 * - Puede ser negativo si el tiempo comprometido excede el tiempo restante.
 */
export function availableToday(
  committed: number,
  _journeyStartedAt: string | null,
  now: Date = new Date()
): number {
  const remainingToMidnight = SECONDS_PER_DAY - secondsSinceMidnight(now);
  return remainingToMidnight - committed;
}

/**
 * Tiempo sin registrar: tiempo transcurrido de la jornada menos lo
 * registrado. Antes de comenzar la jornada es 0 (no corre).
 */
export function unregisteredToday(
  registered: number,
  journeyStartedAt: string | null,
  now: Date = new Date()
): number {
  const elapsed = secondsSinceJourneyStart(journeyStartedAt, now);
  return Math.max(0, elapsed - registered);
}

/**
 * Sugiere UNA actividad para comenzar.
 * Elige la pendiente con menos progreso relativo (más atrasada).
 * Nunca obliga al usuario; solo sugiere.
 *
 * Recibe actividades ya enriquecidas con su progreso de hoy.
 */
export function suggestActivity(
  activities: ActivityWithProgress[]
): ActivityWithProgress | null {
  const pending = activities.filter((a) => !a.is_completed);
  if (pending.length === 0) return null;
  pending.sort((a, b) => {
    const pa = a.progress_percent;
    const pb = b.progress_percent;
    if (pa !== pb) return pa - pb;
    return a.sort_order - b.sort_order;
  });
  return pending[0];
}
