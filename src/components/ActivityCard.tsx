import { Play, Check } from 'lucide-react';
import { ActivityWithProgress } from '@/types';
import { formatDuration } from '@/lib/time';
import { ProgressBar } from './ProgressBar';

/**
 * ActivityCard: tarjeta HUD de una actividad en el Dashboard.
 *
 * Muestra únicamente lo especificado:
 * - Nombre
 * - Tiempo objetivo diario
 * - Tiempo completado
 * - Tiempo restante
 * - Barra de progreso
 * - Estado
 * - Botón para comenzar
 *
 * Todas las tarjetas se ven idénticas. No se usan colores distintos por
 * actividad: el único color importante es el estado global.
 */
interface ActivityCardProps {
  activity: ActivityWithProgress;
  onSelect: () => void;
}

export function ActivityCard({ activity, onSelect }: ActivityCardProps) {
  const completed = activity.is_completed;
  const stateLabel = completed
    ? 'COMPLETADA'
    : activity.completed_seconds > 0
    ? 'EN CURSO'
    : 'PENDIENTE';

  return (
    <div
      className="chronos-border rounded-xl p-4 sm:p-5 transition-all duration-200 hover:chronos-border-active hover:chronos-glow animate-fade-in"
    >
      {/* Fila superior: nombre + estado */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <h3 className="text-base sm:text-lg font-medium text-slate-100 tracking-wide leading-tight">
          {activity.name}
        </h3>
        <span
          className={`shrink-0 text-[10px] sm:text-xs font-medium tracking-widest uppercase px-2 py-1 rounded border ${
            completed
              ? 'border-violet-400/40 text-violet-300 bg-violet-400/10'
              : activity.completed_seconds > 0
              ? 'border-[rgb(var(--accent)/0.4)] text-[rgb(var(--accent-soft))] bg-[rgb(var(--accent)/0.08)]'
              : 'border-white/10 text-slate-500 bg-white/[0.02]'
          }`}
        >
          {stateLabel}
        </span>
      </div>

      {/* Barra de progreso */}
      <div className="mb-4">
        <ProgressBar
          percent={activity.progress_percent}
          completed={completed}
        />
      </div>

      {/* Tiempos: objetivo / completado / restante */}
      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <Metric label="Objetivo" value={formatDuration(activity.daily_goal_seconds)} />
        <Metric label="Completado" value={formatDuration(activity.completed_seconds)} />
        <Metric
          label="Restante"
          value={formatDuration(activity.remaining_seconds)}
          highlight={!completed}
        />
      </div>

      {/* Botón para comenzar */}
      <button
        onClick={onSelect}
        disabled={completed}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium tracking-wider uppercase rounded-md border transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed border-[rgb(var(--accent)/0.35)] bg-[rgb(var(--accent)/0.06)] text-[rgb(var(--accent-soft))] hover:bg-[rgb(var(--accent)/0.14)] hover:border-[rgb(var(--accent)/0.55)] hover:chronos-glow min-h-[44px]"
      >
        {completed ? <Check size={16} /> : <Play size={16} />}
        {completed ? 'Completada' : 'Comenzar'}
      </button>
    </div>
  );
}

function Metric({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] tracking-widest uppercase text-slate-500">
        {label}
      </span>
      <span
        className={`text-sm sm:text-base font-medium ${
          highlight ? 'text-[rgb(var(--accent-soft))]' : 'text-slate-300'
        }`}
      >
        {value}
      </span>
    </div>
  );
}
