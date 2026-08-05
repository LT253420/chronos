import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from 'react';
import { supabase } from '@/lib/supabase';
import {
  Activity,
  ActiveSession,
  DayState,
  HistoryEntry,
  Progress,
  SystemState,
  PomodoroPhase,
} from '@/types';
import { todayString, dateToString } from '@/lib/time';
import {
  enrichActivity,
  progressMapForToday,
  totalCommittedToday,
  totalRegisteredToday,
} from '@/lib/calculations';
import { archiveDay } from '@/lib/dayRollover';

/**
 * DataContext: la fuente de verdad de la aplicación.
 *
 * Carga y sincroniza todo desde Supabase. Cada modificación se guarda
 * inmediatamente (no hay botón "Guardar"). La app nunca usa LocalStorage como
 * fuente de verdad; la base de datos siempre lo es.
 *
 * IDs fijos para day_state y active_session: la app usa un UUID constante
 * conocido para que siempre exista una sola fila de cada uno (upsert).
 */

export const DAY_STATE_ID = '00000000-0000-0000-0000-000000000001';
export const ACTIVE_SESSION_ID = '00000000-0000-0000-0000-000000000002';

interface DataContextValue {
  // Datos crudos
  activities: Activity[];
  progress: Progress[];
  session: ActiveSession | null;
  dayState: DayState | null;
  history: HistoryEntry[];
  loading: boolean;
  // Progreso de hoy como mapa { activityId: segundos }
  todayProgress: Record<string, number>;
  // Indicadores calculados
  registered: number;
  committed: number;
  // Jornada
  /** Momento de inicio de la jornada actual (ISO) o null si no inició. */
  journeyStartedAt: string | null;
  /** Momento en que la jornada fue pausada (ISO) o null si no está pausada. */
  journeyPausedAt: string | null;
  /** Inicia la jornada: guarda la hora exacta y la persiste en Supabase. */
  startJourney: () => Promise<void>;
  /** Pausa la jornada: detiene el conteo de tiempo sin avanzar cálculos. */
  pauseJourney: () => Promise<void>;
  /** Reanuda la jornada: ajusta el inicio para saltar el tiempo pausado. */
  resumeJourney: () => Promise<void>;
  // Operaciones de actividades
  createActivity: (input: {
    name: string;
    daily_goal_seconds: number;
    pomodoro_enabled: boolean;
    work_seconds: number;
    break_seconds: number;
  }) => Promise<void>;
  updateActivity: (id: string, patch: Partial<Activity>) => Promise<void>;
  deleteActivity: (id: string) => Promise<void>;
  reorderActivities: (orderedIds: string[]) => Promise<void>;
  // Operaciones de progreso
  addProgress: (activityId: string, seconds: number) => Promise<void>;
  // Operaciones de sesión
  setSession: (patch: Partial<ActiveSession>) => Promise<void>;
  // Operaciones de día
  setDayState: (patch: Partial<DayState>) => Promise<void>;
  // Historial
  saveHistoryEntry: (entry: Omit<HistoryEntry, 'id' | 'created_at'>) => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [session, setSessionState] = useState<ActiveSession | null>(null);
  const [dayState, setDayStateState] = useState<DayState | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Refs para evitar closures obsoletos en callbacks y en handlers de Realtime.
  // Siempre reflejan el último estado conocido (que es un espejo de Supabase).
  const mounted = useRef(true);
  const sessionRef = useRef<ActiveSession | null>(null);
  const dayStateRef = useRef<DayState | null>(null);
  const activitiesRef = useRef<Activity[]>([]);
  const progressRef = useRef<Progress[]>([]);
  const historyRef = useRef<HistoryEntry[]>([]);
  const loadAllRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Mantiene los refs sincronizados con el estado en cada render.
  sessionRef.current = session;
  dayStateRef.current = dayState;
  activitiesRef.current = activities;
  progressRef.current = progress;
  historyRef.current = history;

  /** Carga inicial de todos los datos desde Supabase. */
  const loadAll = useCallback(async () => {
    const [actRes, progRes, sesRes, dayRes, histRes] = await Promise.all([
      supabase.from('activities').select('*').order('sort_order', {
        ascending: true,
      }),
      supabase.from('progress').select('*'),
      supabase
        .from('active_session')
        .select('*')
        .eq('id', ACTIVE_SESSION_ID)
        .maybeSingle(),
      supabase
        .from('day_state')
        .select('*')
        .eq('id', DAY_STATE_ID)
        .maybeSingle(),
      supabase.from('history').select('*').order('day', { ascending: false }),
    ]);

    if (!mounted.current) return;

    setActivities((actRes.data as Activity[]) ?? []);
    setProgress((progRes.data as Progress[]) ?? []);
    setSessionState((sesRes.data as ActiveSession) ?? null);
    setDayStateState((dayRes.data as DayState) ?? null);
    setHistory((histRes.data as HistoryEntry[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAllRef.current = loadAll;
  }, [loadAll]);

  // Carga inicial al montar.
  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // ===== Actividades =====

  const createActivity = useCallback<DataContextValue['createActivity']>(
    async (input) => {
      const sortOrder =
        activities.length > 0
          ? Math.max(...activities.map((a) => a.sort_order)) + 1
          : 0;
      const { data, error } = await supabase
        .from('activities')
        .insert({
          name: input.name,
          daily_goal_seconds: input.daily_goal_seconds,
          pomodoro_enabled: input.pomodoro_enabled,
          work_seconds: input.work_seconds,
          break_seconds: input.break_seconds,
          sort_order: sortOrder,
        })
        .select()
        .single();
      if (error) throw error;
      if (data) setActivities((prev) => [...prev, data as Activity]);
    },
    [activities]
  );

  const updateActivity = useCallback<DataContextValue['updateActivity']>(
    async (id, patch) => {
      const { error } = await supabase
        .from('activities')
        .update(patch)
        .eq('id', id);
      if (error) throw error;
      setActivities((prev) =>
        prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
      );
    },
    []
  );

  const deleteActivity = useCallback<DataContextValue['deleteActivity']>(
    async (id) => {
      const { error } = await supabase.from('activities').delete().eq('id', id);
      if (error) throw error;
      setActivities((prev) => prev.filter((a) => a.id !== id));
      setProgress((prev) => prev.filter((p) => p.activity_id !== id));
    },
    []
  );

  const reorderActivities = useCallback<
    DataContextValue['reorderActivities']
  >(async (orderedIds) => {
    // Asigna sort_order secuencial y actualiza cada actividad.
    const updates = orderedIds.map((id, index) =>
      supabase.from('activities').update({ sort_order: index }).eq('id', id)
    );
    await Promise.all(updates);
    setActivities((prev) => {
      const map = new Map(prev.map((a) => [a.id, a]));
      return orderedIds
        .map((id, index) => {
          const a = map.get(id);
          return a ? { ...a, sort_order: index } : null;
        })
        .filter((a): a is Activity => a !== null);
    });
  }, []);

  // ===== Progreso =====

  const addProgress = useCallback<DataContextValue['addProgress']>(
    async (activityId, seconds) => {
      const today = todayString();
      // Upsert: si existe progreso para (activity, today) suma; si no, crea.
      const { data: existing } = await supabase
        .from('progress')
        .select('*')
        .eq('activity_id', activityId)
        .eq('day', today)
        .maybeSingle();

      if (existing) {
        const newSeconds =
          (existing as Progress).completed_seconds + seconds;
        const { error } = await supabase
          .from('progress')
          .update({ completed_seconds: newSeconds })
          .eq('id', (existing as Progress).id);
        if (error) throw error;
        setProgress((prev) =>
          prev.map((p) =>
            p.id === (existing as Progress).id
              ? { ...p, completed_seconds: newSeconds }
              : p
          )
        );
      } else {
        const { data, error } = await supabase
          .from('progress')
          .insert({
            activity_id: activityId,
            day: today,
            completed_seconds: seconds,
          })
          .select()
          .single();
        if (error) throw error;
        if (data) setProgress((prev) => [...prev, data as Progress]);
      }
    },
    []
  );

  // ===== Sesión activa =====

  const setSession = useCallback<DataContextValue['setSession']>(
    async (patch) => {
      const base: ActiveSession = {
        id: ACTIVE_SESSION_ID,
        activity_id: null,
        state: 'idle',
        pomodoro_phase: null,
        phase_remaining_seconds: 0,
        accumulated_worked_seconds: 0,
        session_started_at: null,
        updated_at: new Date().toISOString(),
      };
      // Usa el ref para no depender de `session` en el closure (evita
      // closures obsoletos cuando varios dispositivos escriben a la vez).
      const current = sessionRef.current ?? base;
      const next = { ...current, ...patch, updated_at: new Date().toISOString() };
      const { error } = await supabase.from('active_session').upsert(next);
      if (error) throw error;
      setSessionState(next);
    },
    []
  );

  // ===== Estado del día =====

  const setDayState = useCallback<DataContextValue['setDayState']>(
    async (patch) => {
      const base: DayState = {
        id: DAY_STATE_ID,
        today: todayString(),
        last_sync: new Date().toISOString(),
        journey_started_at: null,
        journey_paused_at: null,
      };
      const current = dayStateRef.current ?? base;
      const next = {
        ...current,
        ...patch,
        last_sync: new Date().toISOString(),
      };
      const { error } = await supabase.from('day_state').upsert(next);
      if (error) throw error;
      setDayStateState(next);
    },
    []
  );

  // ===== Historial =====

  const saveHistoryEntry = useCallback<
    DataContextValue['saveHistoryEntry']
  >(async (entry) => {
    const { data, error } = await supabase
      .from('history')
      .upsert(entry, { onConflict: 'day' })
      .select()
      .single();
    if (error) throw error;
    if (data) {
      setHistory((prev) => {
        const filtered = prev.filter((h) => h.day !== entry.day);
        return [data as HistoryEntry, ...filtered];
      });
    }
  }, []);

  // ===== Jornada: iniciar el día =====
  // Si ya existía una jornada para hoy (reiniciar), archiva el día y borra
  // el progreso de hoy — exactamente el mismo flujo que el cambio de día
  // automático a las 00:00, pero usando el día actual.
  const startJourney = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const today = todayString();
    const ds = dayStateRef.current;

    // Si había una jornada previa hoy, archivar y reiniciar como cambio de día.
    if (ds?.journey_started_at && ds.today === today) {
      await archiveDay({
        dayToArchive: today,
        activities: activitiesRef.current,
        progress: progressRef.current,
        history: historyRef.current,
        journeyStartedAt: ds.journey_started_at,
        saveHistoryEntry,
      });
      // Borrar el progreso de hoy (en un cambio de día real, el progreso del
      // día anterior simplemente queda fuera del filtro `today`; aquí
      // seguimos en el mismo día, así que hay que eliminarlo explícitamente).
      const { error: delErr } = await supabase
        .from('progress')
        .delete()
        .eq('day', today);
      if (delErr) throw delErr;
      setProgress((prev) => prev.filter((p) => p.day !== today));

      // Reiniciar la sesión activa a idle.
      const idleSession: ActiveSession = {
        id: ACTIVE_SESSION_ID,
        activity_id: null,
        state: 'idle',
        pomodoro_phase: null,
        phase_remaining_seconds: 0,
        accumulated_worked_seconds: 0,
        session_started_at: null,
        updated_at: nowIso,
      };
      const { error: sErr } = await supabase
        .from('active_session')
        .upsert(idleSession);
      if (sErr) throw sErr;
      setSessionState(idleSession);
    }

    const next: DayState = {
      id: DAY_STATE_ID,
      today,
      last_sync: nowIso,
      journey_started_at: nowIso,
      journey_paused_at: null,
    };
    const { error } = await supabase.from('day_state').upsert(next);
    if (error) throw error;
    setDayStateState(next);
  }, [saveHistoryEntry]);

  // ===== Jornada: pausar el día =====
  // Detiene el conteo de tiempo. No modifica ningún dato registrado.
  const pauseJourney = useCallback(async () => {
    const ds = dayStateRef.current;
    if (!ds || !ds.journey_started_at) return;
    const nowIso = new Date().toISOString();
    const next: DayState = {
      ...ds,
      journey_paused_at: nowIso,
      last_sync: nowIso,
    };
    const { error } = await supabase.from('day_state').upsert(next);
    if (error) throw error;
    setDayStateState(next);
  }, []);

  // ===== Jornada: reanudar el día =====
  // Avanza journey_started_at para saltar el tiempo pausado, de modo que
  // el tiempo transcurrido mientras estuvo pausada NO cuente como sin registrar.
  const resumeJourney = useCallback(async () => {
    const ds = dayStateRef.current;
    if (!ds || !ds.journey_paused_at) return;
    const nowIso = new Date().toISOString();
    const pausedAt = new Date(ds.journey_paused_at);
    const startAt = new Date(ds.journey_started_at!);
    const pausedDurationMs = new Date(nowIso).getTime() - pausedAt.getTime();
    const newStart = new Date(
      startAt.getTime() + pausedDurationMs
    ).toISOString();
    const next: DayState = {
      ...ds,
      journey_started_at: newStart,
      journey_paused_at: null,
      last_sync: nowIso,
    };
    const { error } = await supabase.from('day_state').upsert(next);
    if (error) throw error;
    setDayStateState(next);
  }, []);

  // ===== Sincronización en tiempo real (Supabase Realtime) =====
  //
  // Suscribe cambios en todas las tablas para que PC, Android e iPhone
  // mantengan el mismo estado sin recargar la página. Cuando llega un
  // cambio, se refleja en el estado local (que es un espejo de Supabase).
  useEffect(() => {
    const channel = supabase
      .channel('chronos-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'active_session' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setSessionState(null);
          } else if (payload.new && (payload.new as ActiveSession).id === ACTIVE_SESSION_ID) {
            setSessionState(payload.new as ActiveSession);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'day_state' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setDayStateState(null);
          } else if (payload.new && (payload.new as DayState).id === DAY_STATE_ID) {
            setDayStateState(payload.new as DayState);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'activities' },
        (payload) => {
          setActivities((prev) => {
            if (payload.eventType === 'DELETE') {
              return prev.filter((a) => a.id !== (payload.old as Activity).id);
            }
            const row = payload.new as Activity;
            const idx = prev.findIndex((a) => a.id === row.id);
            if (idx === -1) return [...prev, row];
            const next = [...prev];
            next[idx] = row;
            return next;
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'progress' },
        (payload) => {
          setProgress((prev) => {
            if (payload.eventType === 'DELETE') {
              return prev.filter((p) => p.id !== (payload.old as Progress).id);
            }
            const row = payload.new as Progress;
            const idx = prev.findIndex((p) => p.id === row.id);
            if (idx === -1) return [...prev, row];
            const next = [...prev];
            next[idx] = row;
            return next;
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'history' },
        (payload) => {
          setHistory((prev) => {
            if (payload.eventType === 'DELETE') {
              return prev.filter((h) => h.id !== (payload.old as HistoryEntry).id);
            }
            const row = payload.new as HistoryEntry;
            const idx = prev.findIndex((h) => h.id === row.id);
            if (idx === -1) return [row, ...prev];
            const next = [...prev];
            next[idx] = row;
            return next.sort((a, b) => (a.day < b.day ? 1 : -1));
          });
        }
      )
      .subscribe((status) => {
        // Reconexión robusta: si el canal se cae o demora, recargar el
        // estado completo desde Supabase para que el cliente vuelva a estar
        // sincronizado con la fuente de verdad.
        if (status === 'SUBSCRIBED') return;
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          void loadAllRef.current();
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);
  const today = dayState?.today ?? todayString();
  const todayProgress = progressMapForToday(progress, today);
  const registered = totalRegisteredToday(todayProgress);
  const committed = totalCommittedToday(activities, todayProgress);
  const journeyStartedAt = dayState?.journey_started_at ?? null;
  const journeyPausedAt = dayState?.journey_paused_at ?? null;

  const value: DataContextValue = {
    activities,
    progress,
    session,
    dayState,
    history,
    loading,
    todayProgress,
    registered,
    committed,
    journeyStartedAt,
    journeyPausedAt,
    startJourney,
    pauseJourney,
    resumeJourney,
    createActivity,
    updateActivity,
    deleteActivity,
    reorderActivities,
    addProgress,
    setSession,
    setDayState,
    saveHistoryEntry,
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData debe usarse dentro de <DataProvider>');
  return ctx;
}

/** Helper: enriquece todas las actividades con su progreso de hoy. */
export function useEnrichedActivities() {
  const { activities, todayProgress } = useData();
  return activities
    .map((a) => enrichActivity(a, todayProgress[a.id] ?? 0))
    .sort((a, b) => a.sort_order - b.sort_order);
}

/** Re-export para conveniencia de imports. */
export { dateToString };
