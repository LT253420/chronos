import { useMemo } from 'react';
import { TrendingUp, Calendar, Activity as ActivityIcon, Flame, BarChart3 } from 'lucide-react';
import { useData } from '@/context/DataContext';
import {
  formatDuration,
  dateToString,
  secondsToHours,
} from '@/lib/time';
import { Activity, HistoryEntry, Progress } from '@/types';

/**
 * StatisticsPage: consulta del uso del tiempo.
 *
 * Responde una sola pregunta: ¿Cómo utilicé mi tiempo?
 *
 * Muestra únicamente lo especificado (sin gráficos complejos):
 * - Tiempo registrado hoy
 * - Tiempo registrado esta semana
 * - Actividad más utilizada
 * - Días consecutivos con actividad registrada
 * - Tiempo promedio diario
 *
 * Toda la información se genera desde el historial + progreso actual.
 */
export function StatisticsPage() {
  const { history, activities, progress, registered } = useData();

  const stats = useMemo(() => {
    return computeStats(history, activities, progress, registered);
  }, [history, activities, progress, registered]);

  return (
    <div className="space-y-6 animate-fade-in max-w-3xl mx-auto">
      {/* Título */}
      <div className="flex items-center gap-2">
        <BarChart3 size={18} className="text-slate-500" />
        <h2 className="text-sm tracking-widest uppercase text-slate-400">
          Estadísticas
        </h2>
      </div>

      {/* Tarjetas de estadísticas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          icon={<TrendingUp size={18} />}
          label="Tiempo registrado hoy"
          value={formatDuration(stats.todaySeconds)}
        />
        <StatCard
          icon={<Calendar size={18} />}
          label="Tiempo registrado esta semana"
          value={formatDuration(stats.weekSeconds)}
        />
        <StatCard
          icon={<ActivityIcon size={18} />}
          label="Actividad más utilizada"
          value={stats.topActivityName ?? 'Sin datos'}
          sub={
            stats.topActivitySeconds
              ? formatDuration(stats.topActivitySeconds)
              : undefined
          }
        />
        <StatCard
          icon={<Flame size={18} />}
          label="Días consecutivos con actividad"
          value={`${stats.streak} ${stats.streak === 1 ? 'día' : 'días'}`}
        />
        <StatCard
          icon={<BarChart3 size={18} />}
          label="Tiempo promedio diario"
          value={formatDuration(stats.dailyAverage)}
        />
      </div>

      {/* Historial reciente (información adicional, simple) */}
      {history.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-3 mt-8">
            <Calendar size={16} className="text-slate-500" />
            <h3 className="text-sm tracking-widest uppercase text-slate-400">
              Días anteriores
            </h3>
          </div>
          <div className="space-y-2">
            {history.slice(0, 7).map((h) => (
              <HistoryRow key={h.id} entry={h} activities={activities} />
            ))}
          </div>
        </section>
      )}

      {history.length === 0 && (
        <div className="chronos-border rounded-xl p-8 text-center mt-4">
          <p className="text-slate-400">
            Aún no hay historial. Vuelve mañana para ver tus estadísticas.
          </p>
        </div>
      )}
    </div>
  );
}

/** Calcula todas las estadísticas a partir del historial y el progreso. */
function computeStats(
  history: HistoryEntry[],
  activities: Activity[],
  progress: Progress[],
  registeredToday: number
) {
  const today = dateToString(new Date());

  // === Tiempo registrado hoy (del DataContext) ===
  const todaySeconds = registeredToday;

  // === Tiempo registrado esta semana (últimos 7 días) ===
  // Suma el historial de los últimos 7 días + el progreso de hoy.
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  const weekStart = dateToString(sevenDaysAgo);

  const weekHistorySeconds = history
    .filter((h) => h.day >= weekStart && h.day <= today)
    .reduce((sum, h) => sum + h.registered_seconds, 0);
  const weekSeconds = weekHistorySeconds + todaySeconds;

  // === Actividad más utilizada (basada en historial + progreso de hoy) ===
  const breakdown: Record<string, number> = {};
  for (const h of history) {
    for (const [id, secs] of Object.entries(h.activity_breakdown)) {
      breakdown[id] = (breakdown[id] ?? 0) + secs;
    }
  }
  // Sumar progreso de hoy (no está en el historial todavía).
  for (const p of progress) {
    if (p.day === today) {
      breakdown[p.activity_id] =
        (breakdown[p.activity_id] ?? 0) + p.completed_seconds;
    }
  }
  let topActivityId: string | null = null;
  let topActivitySeconds = 0;
  for (const [id, secs] of Object.entries(breakdown)) {
    if (secs > topActivitySeconds) {
      topActivitySeconds = secs;
      topActivityId = id;
    }
  }
  const topActivity = activities.find((a) => a.id === topActivityId);
  const topActivityName = topActivity?.name ?? null;

  // === Días consecutivos con actividad registrada ===
  // Cuenta hacia atrás desde hoy (o el último día con actividad) hasta encontrar
  // un día sin actividad registrada.
  const daysWithActivity = new Set<string>();
  for (const h of history) {
    if (h.registered_seconds > 0) daysWithActivity.add(h.day);
  }
  if (todaySeconds > 0) daysWithActivity.add(today);

  let streak = 0;
  const cursor = new Date();
  // Si hoy no hay actividad, empezamos desde ayer para no romper la racha
  // que aún puede continuar mañana.
  if (!daysWithActivity.has(dateToString(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (daysWithActivity.has(dateToString(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  // === Tiempo promedio diario ===
  const totalDays = daysWithActivity.size;
  const totalSeconds = Object.values(breakdown).reduce((a, b) => a + b, 0);
  const dailyAverage = totalDays > 0 ? Math.round(totalSeconds / totalDays) : 0;

  return {
    todaySeconds,
    weekSeconds,
    topActivityName,
    topActivitySeconds: topActivityId ? topActivitySeconds : 0,
    streak,
    dailyAverage,
  };
}

/** Tarjeta de estadística individual. */
function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="chronos-border rounded-xl p-5 flex items-start gap-4">
      <div className="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center border border-[rgb(var(--accent)/0.25)] bg-[rgb(var(--accent)/0.06)] text-[rgb(var(--accent-soft))]">
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-[10px] tracking-widest uppercase text-slate-500 mb-1">
          {label}
        </div>
        <div className="text-xl font-medium text-slate-100 truncate">
          {value}
        </div>
        {sub && (
          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {sub}
          </div>
        )}
      </div>
    </div>
  );
}

/** Fila de historial de un día. */
function HistoryRow({
  entry,
  activities,
}: {
  entry: HistoryEntry;
  activities: Activity[];
}) {
  const date = new Date(entry.day + 'T00:00:00');
  const label = formatDateShort(date);
  const completedCount = entry.completed_activities;

  return (
    <div className="chronos-border rounded-lg px-4 py-3 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="text-sm font-medium text-slate-300 shrink-0">
          {label}
        </div>
        {completedCount > 0 && (
          <span className="text-[10px] tracking-widest uppercase text-violet-300/80 border border-violet-400/30 bg-violet-400/5 rounded px-1.5 py-0.5">
            {completedCount} {completedCount === 1 ? 'completada' : 'completadas'}
          </span>
        )}
      </div>
      <div className="flex items-center gap-4 text-sm tabular-nums shrink-0">
        <span className="text-slate-400">
          {formatDuration(entry.registered_seconds)}
        </span>
        <span className="text-slate-600 text-xs hidden sm:inline">
          {secondsToHours(entry.registered_seconds)}h
        </span>
      </div>
    </div>
  );
}

/** Fecha corta en español: Lun 30 Jul. */
function formatDateShort(date: Date): string {
  const dias = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const meses = [
    'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
    'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
  ];
  return `${dias[date.getDay()]} ${date.getDate()} ${meses[date.getMonth()]}`;
}
