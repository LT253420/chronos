import { useEffect, useMemo, useState } from 'react';
import { Loader as Loader2, Power } from 'lucide-react';
import { SystemProvider, useSystem } from '@/context/SystemContext';
import { DataProvider, useData } from '@/context/DataContext';
import { useRecovery, useDayRolloverWatch } from '@/hooks/useRecovery';
import { Layout, Route } from '@/components/Layout';
import { Dashboard } from '@/pages/Dashboard';
import { ActivityPage } from '@/pages/ActivityPage';
import { StatisticsPage } from '@/pages/StatisticsPage';
import { AdminPage } from '@/pages/AdminPage';
import { ActivityWithProgress } from '@/types';

/**
 * App: componente raíz de Chronos.
 *
 * Estructura:
 * 1. SystemProvider: estado global + color activo de toda la interfaz.
 * 2. DataProvider: fuente de verdad (Supabase).
 * 3. AppShell: recuperación, cambio de día, navegación entre las 4 pantallas.
 *
 * La app abre directamente en el Dashboard (sin onboarding ni bienvenida).
 * Antes de mostrarlo, realiza la recuperación automática (useRecovery).
 * Si la jornada del día actual aún no inició, muestra la pantalla de
 * "Comenzar Jornada" en lugar del Dashboard.
 */

export default function App() {
  return (
    <SystemProvider>
      <DataProvider>
        <AppShell />
      </DataProvider>
    </SystemProvider>
  );
}

function AppShell() {
  const { loading } = useData();
  const { recovered, error } = useRecovery();
  useDayRolloverWatch();

  // Pantalla de carga: mientras se cargan los datos o se realiza la recuperación.
  if (loading || !recovered) {
    return (
      <div className="min-h-screen chronos-grid flex flex-col items-center justify-center gap-4">
        <Loader2
          size={32}
          className="animate-spin text-[rgb(var(--accent))]"
          style={{ color: 'rgb(var(--accent))' }}
        />
        <p className="text-xs tracking-[0.4em] uppercase text-slate-500">
          {error ? 'Reintentando' : 'Sincronizando'}
        </p>
      </div>
    );
  }

  return <Navigator />;
}

/** Maneja la navegación entre las 4 pantallas principales. */
function Navigator() {
  const { session, activities, todayProgress, journeyStartedAt, startJourney } =
    useData();
  const { setState } = useSystem();

  const [route, setRoute] = useState<Route>('dashboard');
  // Actividad seleccionada para la pantalla de Actividad.
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(
    session?.activity_id ?? null
  );

  // Sincroniza el estado global con la sesión activa al navegar.
  useEffect(() => {
    if (route === 'activity' && session && session.activity_id === selectedActivityId) {
      setState(session.state);
    } else if (route !== 'activity') {
      // Fuera de la pantalla de actividad, si hay sesión trabajando, mantener su estado;
      // si no, volver a idle.
      if (session && (session.state === 'working' || session.state === 'break' || session.state === 'paused')) {
        setState(session.state);
      } else {
        setState('idle');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, session?.state, session?.activity_id, selectedActivityId]);

  // La actividad seleccionada, enriquecida con su progreso de hoy.
  const selectedActivity = useMemo<ActivityWithProgress | null>(() => {
    if (!selectedActivityId) return null;
    const a = activities.find((x) => x.id === selectedActivityId);
    if (!a) return null;
    const completed = todayProgress[a.id] ?? 0;
    const remaining = Math.max(0, a.daily_goal_seconds - completed);
    const percent =
      a.daily_goal_seconds > 0
        ? Math.min(100, (completed / a.daily_goal_seconds) * 100)
        : 0;
    return {
      ...a,
      completed_seconds: completed,
      remaining_seconds: remaining,
      progress_percent: percent,
      is_completed: completed >= a.daily_goal_seconds,
    };
  }, [selectedActivityId, activities, todayProgress]);

  // ===== Pantalla de Jornada no iniciada =====
  // Si la jornada del día actual aún no comenzó, mostrar la pantalla de
  // inicio en lugar del Dashboard. El usuario debe presionar "COMENZAR
  // JORNADA" para que el tiempo empiece a correr.
  if (!journeyStartedAt) {
    return <JourneyStartScreen onStart={startJourney} />;
  }

  const handleNavigate = (next: Route) => {
    setRoute(next);
  };

  const handleSelectActivity = (activity: ActivityWithProgress) => {
    setSelectedActivityId(activity.id);
    setRoute('activity');
  };

  return (
    <Layout route={route} onNavigate={handleNavigate}>
      {route === 'dashboard' && (
        <Dashboard onSelectActivity={handleSelectActivity} />
      )}
      {route === 'activity' &&
        (selectedActivity ? (
          <ActivityPage
            activity={selectedActivity}
            onBack={() => setRoute('dashboard')}
            onChangeActivity={() => setRoute('dashboard')}
          />
        ) : (
          <NoActiveActivity onGoToAdmin={() => setRoute('admin')} />
        ))}
      {route === 'statistics' && <StatisticsPage />}
      {route === 'admin' && <AdminPage />}
    </Layout>
  );
}

/**
 * Pantalla que se muestra cuando la jornada del día aún no inició.
 * Contiene únicamente un botón principal "COMENZAR JORNADA".
 */
function JourneyStartScreen({ onStart }: { onStart: () => Promise<void> }) {
  const [starting, setStarting] = useState(false);

  const handleStart = async () => {
    if (starting) return;
    setStarting(true);
    try {
      await onStart();
    } catch (e) {
      console.error('Error al iniciar jornada:', e);
      setStarting(false);
    }
  };

  return (
    <div className="min-h-screen chronos-grid flex flex-col items-center justify-center gap-8 px-4">
      <div className="flex flex-col items-center gap-4 animate-fade-in">
        <Power
          size={48}
          className="text-[rgb(var(--accent))]"
          style={{ color: 'rgb(var(--accent))' }}
        />
        <h1 className="text-2xl sm:text-3xl font-bold tracking-[0.3em] text-slate-200 chronos-text-glow">
          JORNADA NO INICIADA
        </h1>
        <p className="text-sm tracking-widest uppercase text-slate-500 text-center max-w-md">
          Presioná el botón para comenzar tu día. El tiempo sin registrar y el
          seguimiento de actividades iniciarán desde este momento.
        </p>
      </div>

      <button
        onClick={() => void handleStart()}
        disabled={starting}
        className="relative inline-flex items-center justify-center gap-3 px-8 py-4 text-base font-bold tracking-[0.2em] uppercase rounded-md border border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.1)] text-[rgb(var(--accent-soft))] hover:bg-[rgb(var(--accent)/0.2)] hover:border-[rgb(var(--accent)/0.7)] hover:chronos-glow-strong transition-all duration-200 active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed animate-fade-in"
      >
        <Power size={22} />
        {starting ? 'INICIANDO…' : 'COMENZAR JORNADA'}
      </button>
    </div>
  );
}

/** Mensaje cuando se entra a Actividad sin haber elegido ninguna. */
function NoActiveActivity({ onGoToAdmin }: { onGoToAdmin: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] gap-4 text-center animate-fade-in">
      <p className="text-slate-400">
        No hay ninguna actividad seleccionada.
      </p>
      <p className="text-sm text-slate-500">
        Vuelve al Dashboard para elegir una actividad, o crea una nueva en
        Administración.
      </p>
      <button
        onClick={onGoToAdmin}
        className="mt-2 px-4 py-2 text-sm tracking-wider uppercase rounded-md border border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.08)] text-[rgb(var(--accent-soft))] hover:chronos-glow transition-all duration-200"
      >
        Ir a Administración
      </button>
    </div>
  );
}
