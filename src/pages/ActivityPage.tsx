import { useCallback, useEffect, useMemo, useState } from 'react';
import { Play, Pause, Square, ArrowLeft, Repeat, CircleCheck as CheckCircle2, Timer as TimerIcon } from 'lucide-react';
import { ActivityWithProgress } from '@/types';
import { useClock } from '@/hooks/useClock';
import { useSystem } from '@/context/SystemContext';
import { useData } from '@/context/DataContext';
import { usePomodoroEngine } from '@/hooks/usePomodoroEngine';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { formatClock, formatDuration } from '@/lib/time';
import { availableToday } from '@/lib/calculations';
import { HudButton } from '@/components/HudButton';
import { SpotlightIndicator } from '@/components/SpotlightIndicator';

/**
 * ActivityPage: la pantalla donde el usuario pasa la mayor parte del tiempo.
 *
 * Responde una sola pregunta: ¿Qué estoy haciendo ahora?
 *
 * Distribución (de arriba a abajo):
 * - Spotlight + indicador de estado
 * - Nombre enorme de la actividad
 * - Estado actual (TRABAJANDO / DESCANSO / PAUSADO / COMPLETADO)
 * - Temporizador principal (el elemento más grande, siempre centrado)
 * - Tiempo restante del objetivo diario
 * - Información secundaria (Pomodoro, registrado, comprometido, disponible)
 * - Controles: Iniciar/Pausar, Finalizar, Cambiar actividad, Volver
 *
 * Atajos: Enter = iniciar/pausar/continuar. Escape = cancelar (con confirmación).
 */
interface ActivityPageProps {
  activity: ActivityWithProgress;
  onBack: () => void;
  onChangeActivity: () => void;
}

export function ActivityPage({
  activity,
  onBack,
  onChangeActivity,
}: ActivityPageProps) {
  const now = useClock();
  const { state, setState, label } = useSystem();
  const { committed, registered, todayProgress, session, journeyStartedAt } = useData();

  // ¿La actividad que se muestra es la que está en sesión?
  // IMPORTANTE: usamos el activity_id de la sesión en la base de datos.
  // El motor mantiene su propio estado (engine.engineState) que se actualiza
  // al instante al pulsar un botón, sin esperar la respuesta de la base de
  // datos. Así los botones reaccionan de forma inmediata.
  const isCurrentSession = session?.activity_id === activity.id;

  // El motor Pomodoro opera sobre esta actividad.
  // Le pasamos la actividad SIEMPRE (no solo si es la sesión actual) porque
  // cuando el usuario pulsa "Iniciar", el motor necesita la actividad para
  // arrancar. El motor decide internamente si corre o no según su estado.
  const engine = usePomodoroEngine(
    activity,
    isCurrentSession ? session : null,
    useCallback(() => {
      // Al completar: animación breve, luego volver al dashboard.
      setState('completed');
      window.setTimeout(() => {
        onBack();
      }, 1200);
    }, [setState, onBack])
  );

  // Estado de confirmación para cancelar con Escape.
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  // Estado del motor: es la fuente de verdad para los botones y el temporizador.
  // Se actualiza al instante al pulsar (start/pause/resume/finish), sin esperar
  // la respuesta de la base de datos. Así los botones reaccionan de inmediato.
  const engineState = engine.engineState;

  // Sincroniza el estado global (color de toda la interfaz) con el motor.
  useEffect(() => {
    setState(engineState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineState]);

  // Tiempo trabajado hoy en esta actividad (incluye sesión actual).
  const workedToday = todayProgress[activity.id] ?? 0;
  const remainingToday = Math.max(
    0,
    activity.daily_goal_seconds - workedToday
  );

  // El temporizador principal muestra:
  // - En Pomodoro trabajo: tiempo restante del bloque de trabajo (cuenta regresiva).
  // - En Pomodoro descanso: tiempo restante del descanso (cuenta regresiva).
  // - En cronómetro: tiempo trabajado en la sesión (cuenta ascendente).
  // - En pausa/espera: el último valor mostrado (se congela).
  // Usamos el estado del motor (engineState) para decidir qué mostrar, porque
  // es el que se actualiza al instante al pulsar Iniciar/Pausar.
  const mainTimer = useMemo(() => {
    if (activity.pomodoro_enabled && engineState !== 'idle') {
      return engine.phaseRemaining;
    }
    if (!activity.pomodoro_enabled && engineState !== 'idle') {
      return engine.sessionWorked;
    }
    // Si el motor está idle, mostramos el restante del objetivo del día.
    return remainingToday;
  }, [
    activity.pomodoro_enabled,
    engineState,
    engine.phaseRemaining,
    engine.sessionWorked,
    remainingToday,
  ]);

  const available = availableToday(committed, journeyStartedAt, now);

  // ===== Handlers de botones =====
  // La lógica usa engineState (estado local del motor, inmediato) en lugar de
  // session.state (estado en la base de datos, que tarda un instante en
  // actualizarse). Así el usuario puede pausar y reanudar sin demora.
  const handlePrimary = useCallback(async () => {
    if (engineState === 'idle') {
      await engine.start(activity);
    } else if (engineState === 'working' || engineState === 'break') {
      await engine.pause();
    } else if (engineState === 'paused') {
      await engine.resume();
    } else if (engineState === 'completed') {
      onBack();
    }
  }, [engineState, engine, activity, onBack]);

  const handleFinish = useCallback(async () => {
    await engine.finish();
    onBack();
  }, [engine, onBack]);

  const handleCancel = useCallback(() => {
    setConfirmingCancel(true);
  }, []);

  const confirmCancel = useCallback(async () => {
    setConfirmingCancel(false);
    await engine.finish();
    onBack();
  }, [engine, onBack]);

  // ===== Atajos de teclado =====
  useKeyboardShortcuts({
    onEnter: () => void handlePrimary(),
    onEscape: () => {
      if (confirmingCancel) {
        setConfirmingCancel(false);
      } else if (engineState !== 'idle') {
        handleCancel();
      }
    },
    enabled: !confirmingCancel,
  });

  // Etiqueta del botón principal según el estado del motor (inmediato).
  const primaryLabel =
    engineState === 'idle'
      ? 'Iniciar'
      : engineState === 'paused'
      ? 'Continuar'
      : engineState === 'completed'
      ? 'Volver'
      : 'Pausar';
  const PrimaryIcon =
    primaryLabel === 'Iniciar'
      ? Play
      : primaryLabel === 'Volver'
      ? ArrowLeft
      : Pause;

  return (
    <div className="flex flex-col items-center min-h-[calc(100vh-280px)] supports-[height:100dvh]:min-h-[calc(100dvh-280px)] animate-fade-in px-4">
      {/* ===== Spotlight + estado ===== */}
      <div className="flex flex-col items-center gap-2 mb-6">
        <SpotlightIndicator size={80} />
        <div className="text-xs tracking-[0.4em] uppercase text-[rgb(var(--accent-soft))] chronos-text-glow">
          {label}
        </div>
      </div>

      {/* ===== Nombre enorme de la actividad ===== */}
      <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-center text-slate-100 tracking-wide mb-2 px-4">
        {activity.name}
      </h1>

      {/* ===== Sub-estado: Pomodoro fase ===== */}
      <div className="text-xs tracking-widest uppercase text-slate-500 mb-8">
        {activity.pomodoro_enabled
          ? `Pomodoro ${activity.work_seconds / 60} / ${activity.break_seconds / 60} min`
          : 'Cronómetro'}
      </div>

      {/* ===== Temporizador principal (el elemento más grande) ===== */}
      <div
        className={`text-6xl sm:text-7xl lg:text-8xl font-bold tabular-nums text-[rgb(var(--accent-soft))] chronos-text-glow mb-4 ${
          state === 'completed' ? 'animate-complete' : ''
        }`}
      >
        {formatClock(mainTimer)}
      </div>

      {/* ===== Tiempo restante del objetivo diario ===== */}
      {state !== 'completed' && (
        <div className="flex flex-col items-center gap-1 mb-8">
          <span className="text-[10px] tracking-widest uppercase text-slate-500">
            Restan
          </span>
          <span className="text-xl sm:text-2xl font-medium text-slate-300 tabular-nums">
            {formatDuration(remainingToday)}
          </span>
        </div>
      )}

      {/* ===== Información secundaria ===== */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full max-w-2xl mb-8">
        <SecondaryInfo
          icon={<TimerIcon size={14} />}
          label="Pomodoro"
          value={
            activity.pomodoro_enabled
              ? `${activity.work_seconds / 60}/${activity.break_seconds / 60}`
              : '—'
          }
        />
        <SecondaryInfo
          label="Registrado"
          value={formatDuration(workedToday)}
        />
        <SecondaryInfo
          label="Comprometido"
          value={formatDuration(committed)}
        />
        <SecondaryInfo
          label="Disponible"
          value={formatClock(available)}
          valueClassName={
            available > 6 * 3600
              ? 'text-[rgb(var(--accent-soft))]'
              : available > 0
              ? 'text-yellow-400'
              : 'text-red-400'
          }
          labelClassName={
            available > 6 * 3600
              ? 'text-slate-500'
              : available > 0
              ? 'text-yellow-500/70'
              : 'text-red-500/70'
          }
        />
      </div>

      {/* ===== Controles ===== */}
      <div className="flex flex-wrap items-center justify-center gap-3 w-full max-w-2xl">
        <HudButton onClick={() => void handlePrimary()} className="min-w-[140px] min-h-[48px]">
          <PrimaryIcon size={18} />
          {primaryLabel}
        </HudButton>

        {engineState !== 'idle' && (
          <HudButton variant="ghost" onClick={() => void handleFinish()}>
            <Square size={16} />
            Finalizar
          </HudButton>
        )}

        <HudButton variant="ghost" onClick={onChangeActivity}>
          <Repeat size={16} />
          Cambiar
        </HudButton>

        <HudButton variant="ghost" onClick={onBack}>
          <ArrowLeft size={16} />
          Volver
        </HudButton>
      </div>

      {/* ===== Modal de confirmación de cancelación ===== */}
      {confirmingCancel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setConfirmingCancel(false)}
        >
          <div
            className="chronos-border-active rounded-xl p-6 max-w-sm w-full chronos-glow-strong animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-3 text-[rgb(var(--accent-soft))]">
              <CheckCircle2 size={18} />
              <h3 className="text-base font-medium tracking-wide">
                ¿Finalizar actividad?
              </h3>
            </div>
            <p className="text-sm text-slate-400 mb-6">
              El tiempo registrado hasta ahora se conservará. La actividad
              quedá pausada y podrás retomarla más tarde.
            </p>
            <div className="flex gap-3">
              <HudButton
                variant="ghost"
                fullWidth
                onClick={() => setConfirmingCancel(false)}
              >
                Cancelar
              </HudButton>
              <HudButton fullWidth onClick={() => void confirmCancel()}>
                Finalizar
              </HudButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Información secundaria compacta. */
function SecondaryInfo({
  icon,
  label,
  value,
  valueClassName,
  labelClassName,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  valueClassName?: string;
  labelClassName?: string;
}) {
  return (
    <div className="chronos-border rounded-lg p-3 text-center">
      <div className={`flex items-center justify-center gap-1.5 mb-1 ${labelClassName ?? 'text-slate-500'}`}>
        {icon}
        <span className="text-[10px] tracking-widest uppercase">{label}</span>
      </div>
      <div className={`text-sm sm:text-base font-medium tabular-nums ${valueClassName ?? 'text-slate-300'}`}>
        {value}
      </div>
    </div>
  );
}
