import { useMemo } from 'react';
import { Clock, Gauge, BookOpen, CircleAlert as AlertCircle, Hourglass } from 'lucide-react';
import { useData, useEnrichedActivities } from '@/context/DataContext';
import { useClock } from '@/hooks/useClock';
import {
  availableToday,
  suggestActivity,
  unregisteredToday,
} from '@/lib/calculations';
import {
  formatDuration,
  formatLongDate,
  formatTimeOfDay,
  secondsUntilMidnight,
} from '@/lib/time';
import { ActivityCard } from '@/components/ActivityCard';
import { ActivityWithProgress } from '@/types';

/** Devuelve las clases de color para el indicador Disponible según el valor. */
function availableColorClass(availableSeconds: number): string {
  if (availableSeconds > 6 * 3600) return 'text-[rgb(var(--accent-soft))]';
  if (availableSeconds > 0) return 'text-yellow-400';
  return 'text-red-400';
}

/** Devuelve las clases de color del título de Disponible. */
function availableLabelColorClass(availableSeconds: number): string {
  if (availableSeconds > 6 * 3600) return 'text-slate-500';
  if (availableSeconds > 0) return 'text-yellow-500/70';
  return 'text-red-500/70';
}

/**
 * Dashboard: pantalla principal. Responde una sola pregunta:
 *   ¿Cómo viene mi día?
 *
 * Muestra:
 * - Información superior: hora, fecha, tiempo disponible, comprometido,
 *   registrado y sin registrar.
 * - Lista de actividades como tarjetas HUD.
 * - Una actividad sugerida (si hay pendientes).
 *
 * Al presionar una actividad NO comienza: abre la pantalla de Actividad.
 */
interface DashboardProps {
  onSelectActivity: (activity: ActivityWithProgress) => void;
}

export function Dashboard({ onSelectActivity }: DashboardProps) {
  const now = useClock();
  const { registered, committed, journeyStartedAt } = useData();
  const enriched = useEnrichedActivities();

  const available = useMemo(
    () => availableToday(committed, journeyStartedAt, now),
    [committed, journeyStartedAt, now]
  );
  const availableValColor = availableColorClass(available);
  const availableLabelColor = availableLabelColorClass(available);
  const remainingInDay = secondsUntilMidnight(now);
  const unregistered = useMemo(
    () => unregisteredToday(registered, journeyStartedAt, now),
    [registered, journeyStartedAt, now]
  );
  const suggested = useMemo(
    () => suggestActivity(enriched),
    [enriched]
  );

  return (
    <div className="space-y-8 animate-fade-in">
      {/* ===== Información superior ===== */}
      <section>
        {/* Hora y fecha */}
        <div className="text-center mb-6">
          <div className="text-4xl sm:text-5xl font-bold tracking-wider text-slate-100 chronos-text-glow tabular-nums">
            {formatTimeOfDay(now)}
          </div>
          <div className="mt-1 text-sm tracking-widest uppercase text-slate-500">
            {formatLongDate(now)}
          </div>
        </div>

        {/* Tiempos del día: 4 indicadores */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <TimeIndicator
            icon={<Gauge size={16} />}
            label="Disponible"
            value={formatDuration(available)}
            valueClassName={availableValColor}
            labelClassName={availableLabelColor}
          />
          <TimeIndicator
            icon={<BookOpen size={16} />}
            label="Comprometido"
            value={formatDuration(committed)}
          />
          <TimeIndicator
            icon={<Hourglass size={16} />}
            label="Restante del día"
            value={formatDuration(remainingInDay)}
          />
          <TimeIndicator
            icon={<AlertCircle size={16} />}
            label="Sin registrar"
            value={formatDuration(unregistered)}
            muted
          />
        </div>
      </section>

      {/* ===== Actividad sugerida ===== */}
      {suggested && !suggested.is_completed && (
        <section className="chronos-border rounded-xl p-4 sm:p-5 flex items-center justify-between gap-4 animate-fade-in">
          <div>
            <div className="text-[10px] tracking-widest uppercase text-slate-500 mb-1">
              Actividad sugerida
            </div>
            <div className="text-lg font-medium text-slate-100">
              {suggested.name}
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              Restan {formatDuration(suggested.remaining_seconds)} del objetivo
            </div>
          </div>
          <button
            onClick={() => onSelectActivity(suggested)}
            className="shrink-0 px-4 py-2 text-sm font-medium tracking-wider uppercase rounded-md border border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.08)] text-[rgb(var(--accent-soft))] hover:bg-[rgb(var(--accent)/0.15)] hover:chronos-glow transition-all duration-200 min-h-[44px]"
          >
            Comenzar
          </button>
        </section>
      )}

      {/* ===== Lista de actividades ===== */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <Clock size={16} className="text-slate-500" />
          <h2 className="text-sm tracking-widest uppercase text-slate-400">
            Actividades
          </h2>
        </div>

        {enriched.length === 0 ? (
          <div className="chronos-border rounded-xl p-8 text-center">
            <p className="text-slate-400 mb-2">No hay actividades creadas.</p>
            <p className="text-sm text-slate-500">
              Dirígete a Administración para crear tu primera actividad.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {enriched.map((a) => (
              <ActivityCard
                key={a.id}
                activity={a}
                onSelect={() => onSelectActivity(a)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/** Indicador de tiempo compacto con icono. */
function TimeIndicator({
  icon,
  label,
  value,
  muted,
  valueClassName,
  labelClassName,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  muted?: boolean;
  valueClassName?: string;
  labelClassName?: string;
}) {
  return (
    <div className="chronos-border rounded-xl p-3 sm:p-4 flex flex-col gap-1">
      <div className={`flex items-center gap-1.5 ${labelClassName ?? 'text-slate-500'}`}>
        {icon}
        <span className="text-[10px] tracking-widest uppercase">{label}</span>
      </div>
      <div
        className={`text-xl sm:text-2xl font-medium tabular-nums ${
          valueClassName ?? (muted ? 'text-slate-400' : 'text-[rgb(var(--accent-soft))]')
        }`}
      >
        {value}
      </div>
    </div>
  );
}
