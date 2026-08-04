import { Activity, SECONDS_PER_DAY } from '@/types';

/**
 * Funciones de tiempo y formato para Chronos.
 *
 * Todo el tiempo interno es en segundos (enteros). Estas funciones convierten
 * esos segundos a texto legible para las personas, sin decimales ni ruido.
 */

/** Convierte segundos a un texto compacto: 1h 42m, 45m, 30s, 0s.
 *  Soporta valores negativos (prefijo -) para el tiempo disponible. */
export function formatDuration(totalSeconds: number): string {
  const negative = totalSeconds < 0;
  const s = Math.floor(Math.abs(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;

  const body = h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m` : `${sec}s`;
  return `${negative ? '-' : ''}${body}`;
}

/** Convierte segundos a un texto corto para espacios reducidos: 1h42m, 45m. */
export function formatDurationShort(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

/** Convierte segundos a HH:MM:SS para el temporizador principal.
 *  Soporta valores negativos (prefijo -) para el tiempo disponible. */
export function formatClock(totalSeconds: number): string {
  const negative = totalSeconds < 0;
  const s = Math.max(0, Math.floor(Math.abs(totalSeconds)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${negative ? '-' : ''}${pad(h)}:${pad(m)}:${pad(sec)}`;
}

/** Convierte minutos a segundos (para formularios de administración). */
export function minutesToSeconds(minutes: number): number {
  return Math.round(minutes * 60);
}

/** Convierte segundos a minutos (para formularios de administración). */
export function secondsToMinutes(seconds: number): number {
  return Math.round(seconds / 60);
}

/** Convierte segundos a horas decimales (para estadísticas). */
export function secondsToHours(seconds: number): number {
  return Math.round((seconds / 3600) * 10) / 10;
}

/** Devuelve la fecha actual en formato YYYY-MM-DD (zona horaria local). */
export function todayString(): string {
  return dateToString(new Date());
}

/** Convierte un Date a YYYY-MM-DD en zona horaria local. */
export function dateToString(date: Date): string {
  const y = date.getFullYear();
  const m = (date.getMonth() + 1).toString().padStart(2, '0');
  const d = date.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Devuelve la hora actual legible: 14:35:02. */
export function formatTimeOfDay(date: Date = new Date()): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Devuelve la fecha legible en español: Miércoles 30 de Julio de 2026. */
export function formatLongDate(date: Date = new Date()): string {
  const dias = [
    'Domingo',
    'Lunes',
    'Martes',
    'Miércoles',
    'Jueves',
    'Viernes',
    'Sábado',
  ];
  const meses = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  return `${dias[date.getDay()]} ${date.getDate()} de ${meses[date.getMonth()]} de ${date.getFullYear()}`;
}

/** Calcula cuántos segundos pasaron desde medianoche hasta `date`. */
export function secondsSinceMidnight(date: Date = new Date()): number {
  return date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
}

/** Segundos restantes hasta la medianoche del día actual. */
export function secondsUntilMidnight(date: Date = new Date()): number {
  return SECONDS_PER_DAY - secondsSinceMidnight(date);
}

/**
 * Calcula cuántos segundos transcurrieron desde el inicio de la jornada.
 * Si la jornada aún no inició (startedAt es null), devuelve 0: el tiempo
 * sin registrar y el tiempo disponible NO avanzan hasta que el usuario
 * presione "COMENZAR JORNADA".
 */
export function secondsSinceJourneyStart(
  startedAt: string | null,
  now: Date = new Date()
): number {
  if (!startedAt) return 0;
  const start = new Date(startedAt).getTime();
  const elapsed = Math.floor((now.getTime() - start) / 1000);
  return Math.max(0, elapsed);
}

/** Calcula el tiempo comprometido (calendario) para una actividad pendiente. */
export function committedSecondsFor(activity: Activity): number {
  // Si no usa Pomodoro, el tiempo comprometido es simplemente el objetivo.
  if (!activity.pomodoro_enabled) return activity.daily_goal_seconds;

  // Con Pomodoro: cada bloque de trabajo viene acompañado de un descanso,
  // excepto el último bloque (no se descansa después de terminar).
  const work = activity.work_seconds;
  const rest = activity.break_seconds;
  const goal = activity.daily_goal_seconds;

  // Número de bloques completos de trabajo necesarios.
  const fullBlocks = Math.floor(goal / work);
  const remainder = goal % work;
  const blockCount = remainder > 0 ? fullBlocks + 1 : fullBlocks;

  // Tiempo calendario = bloques de trabajo + descansos entre ellos.
  const workTotal = blockCount * work; // sobrestima el último si hay resto
  const restTotal = (blockCount - 1) * rest; // no se descansa al final
  // Ajuste: si el último bloque es parcial, restamos el trabajo que sobra.
  const overflow = remainder > 0 ? (work - remainder) : 0;
  return workTotal + restTotal - overflow;
}
