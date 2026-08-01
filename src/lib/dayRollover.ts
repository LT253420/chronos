import {
  Activity,
  HistoryEntry,
  Progress,
  SECONDS_PER_DAY,
} from '@/types';
import {
  progressMapForToday,
  totalCommittedToday,
  totalRegisteredToday,
} from '@/lib/calculations';

/**
 * Archivado del día: el "cambio de día" de Chronos.
 *
 * Al llegar un nuevo día, Chronos guarda automáticamente el historial del día
 * que termina y reinicia los objetivos diarios. Las actividades, el orden y la
 * configuración del Pomodoro se conservan; solo los progresos diarios vuelven
 * a cero (porque representan compromisos diarios, no acumulativos).
 *
 * El historial guarda: fecha, tiempos registrados/sin registrar/comprometido/
 * disponible, actividades completadas y desglose por actividad.
 */

interface ArchiveArgs {
  dayToArchive: string; // YYYY-MM-DD
  activities: Activity[];
  progress: Progress[];
  history: HistoryEntry[];
  /** Momento de inicio de la jornada del día que se archiva (puede ser null). */
  journeyStartedAt: string | null;
  saveHistoryEntry: (entry: Omit<HistoryEntry, 'id' | 'created_at'>) => Promise<void>;
}

/**
 * Archiva un día en el historial.
 *
 * Calcula los indicadores finales del día a partir del progreso registrado,
 * usando como fin del día las 23:59:59 de ese día y como inicio la hora de
 * comienzo de la jornada (no medianoche).
 */
export async function archiveDay({
  dayToArchive,
  activities,
  progress,
  journeyStartedAt,
  saveHistoryEntry,
}: ArchiveArgs): Promise<void> {
  // Progreso de ese día específico.
  const dayProgress = progress.filter((p) => p.day === dayToArchive);
  const progressMap: Record<string, number> = {};
  for (const p of dayProgress) {
    progressMap[p.activity_id] = p.completed_seconds;
  }

  const registered = totalRegisteredToday(progressMap);
  const committed = totalCommittedToday(activities, progressMap);

  // Para el día archivado, el tiempo disponible se calcula al final del día:
  // 24h - comprometido. El sin registrar = 24h - registrado.
  const available = Math.max(0, SECONDS_PER_DAY - committed);
  const unregistered = Math.max(0, SECONDS_PER_DAY - registered);

  // Actividades completadas ese día.
  const completedActivities = activities.filter(
    (a) => (progressMap[a.id] ?? 0) >= a.daily_goal_seconds
  ).length;

  // Desglose por actividad: { activityId: segundos }.
  const breakdown: Record<string, number> = {};
  for (const a of activities) {
    const secs = progressMap[a.id] ?? 0;
    if (secs > 0) breakdown[a.id] = secs;
  }

  await saveHistoryEntry({
    day: dayToArchive,
    registered_seconds: registered,
    unregistered_seconds: unregistered,
    committed_seconds: committed,
    available_seconds: available,
    completed_activities: completedActivities,
    activity_breakdown: breakdown,
  });
}
