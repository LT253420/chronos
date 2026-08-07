import { useCallback, useEffect, useRef, useState } from 'react';
import { useData } from '@/context/DataContext';
import { useSystem } from '@/context/SystemContext';
import { Activity, ActiveSession, PomodoroPhase, SystemState } from '@/types';

/**
 * Motor Pomodoro + cronómetro de Chronos.
 *
 * Esta es la pieza central de la pantalla de Actividad. Maneja dos modos:
 *
 * 1. Cronómetro (pomodoro desactivado): cuenta tiempo de trabajo sin descansos
 *    hasta llegar al objetivo.
 *
 * 2. Pomodoro (activado): alterna automáticamente entre bloques de trabajo y
 *    descanso. Cuando termina un bloque de trabajo, pasa sola a DESCANSO.
 *    Cuando termina el descanso, comienza sola el siguiente bloque de trabajo.
 *    Hasta completar el objetivo. Los descansos NO cuentan como trabajo.
 *
 * Decisiones de diseño para estabilidad:
 * - El "tick" usa refs (no estado React) para leer/escribir el conteo. Así el
 *   intervalo se inicia una sola vez y no se reinicia en cada render.
 * - El progreso se guarda en la base de datos en lotes (cada 5 segundos), no
 *   segundo a segundo. Esto reduce drásticamente las escrituras y evita
 *   saturar la red. Desde el punto de vista del usuario, el guardado sigue
 *   siendo automático e inmediato (no hay botón "Guardar").
 * - El estado de la sesión solo se persiste en los cambios de estado reales
 *   (iniciar, pausar, reanudar, cambiar de fase, completar, finalizar), no en
 *   cada segundo.
 * - El temporizador que ve el usuario se actualiza cada segundo desde un
 *   estado local de display, separado de la lógica del tick.
 */

/** Intervalo de guardado de progreso en la base de datos (segundos). */
const SAVE_INTERVAL_SECONDS = 5;

export interface PomodoroEngine {
  /** Segundos restantes en la fase actual (para mostrar en el temporizador). */
  phaseRemaining: number;
  /** Segundos trabajados en la sesión actual (no incluye descansos ni pausas). */
  sessionWorked: number;
  /** Fase actual del Pomodoro. */
  phase: PomodoroPhase;
  /** Estado actual del motor (se actualiza al instante, sin esperas asíncronas). */
  engineState: SystemState;
  /** Inicia una nueva actividad desde cero. */
  start: (activity: Activity) => Promise<void>;
  /** Pausa el trabajo (estado PAUSADO). */
  pause: () => Promise<void>;
  /** Reanuda desde pausa. */
  resume: () => Promise<void>;
  /** Finaliza la actividad y vuelve al dashboard. */
  finish: () => Promise<void>;
}

export function usePomodoroEngine(
  activity: Activity | null,
  session: ActiveSession | null,
  onCompleted: () => void
): PomodoroEngine {
  const { addProgress, setSession } = useData();
  const { setState } = useSystem();

  // ===== Refs: valores que el tick lee/escribe sin causar re-renders =====
  const tickRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(Date.now());
  const phaseRemainingRef = useRef(session?.phase_remaining_seconds ?? 0);
  const sessionWorkedRef = useRef(0);
  const sessionStateRef = useRef<SystemState>(session?.state ?? 'idle');
  const pomodoroPhaseRef = useRef<PomodoroPhase>(session?.pomodoro_phase ?? null);
  const activityRef = useRef<Activity | null>(activity);
  const onCompletedRef = useRef(onCompleted);
  const accumulatorRef = useRef(0); // segundos acumulados para guardar en lote
  const lastSeenUpdatedAtRef = useRef<string | null>(null); // evita procesar el mismo evento de sesión dos veces

  // Mantener los refs sincronizados con los props/cambios externos.
  // Solo actualizamos si el prop no es null: cuando llamamos a start() con una
  // actividad, el prop todavía es null (isCurrentSession aún es false), así que
  // no debemos sobrescribir el valor que start() acaba de fijar.
  if (activity) activityRef.current = activity;
  onCompletedRef.current = onCompleted;

  // ===== Estado de display: lo que ve el usuario (se actualiza cada segundo) =====
  const [displayPhase, setDisplayPhase] = useState(
    session?.phase_remaining_seconds ?? 0
  );
  const [displayWorked, setDisplayWorked] = useState(0);
  const [displayPomodoroPhase, setDisplayPomodoroPhase] = useState<PomodoroPhase>(
    session?.pomodoro_phase ?? null
  );

  // ===== Estado de control del motor =====
  // engineState: estado actual del motor (se actualiza al instante para que la
  //   interfaz pueda reaccionar sin esperar la respuesta de la base de datos).
  // running: controla si el intervalo del tick debe estar activo. Es un estado
  //   (no un ref) para que el useEffect que inicia/detiene el tick reaccione
  //   de forma confiable cuando cambia.
  const [engineState, setEngineState] = useState<SystemState>(
    session?.state ?? 'idle'
  );
  const [running, setRunning] = useState(
    session?.state === 'working' || session?.state === 'break'
  );

  // ===== Hidratación / sincronización entre dispositivos =====
  // Cada vez que la sesión cambia (por realtime de Supabase o por una acción
  // local), recalcula los refs desde los datos almacenados. Esto permite que
  // cualquier dispositivo reconstruya el tiempo exacto usando
  // accumulated_worked_seconds + (now - session_started_at).
  useEffect(() => {
    if (!session) return;
    if (session.updated_at === lastSeenUpdatedAtRef.current) return;
    lastSeenUpdatedAtRef.current = session.updated_at;

    sessionStateRef.current = session.state;
    pomodoroPhaseRef.current = session.pomodoro_phase;

    const accumulated = session.accumulated_worked_seconds ?? 0;

    if (
      (session.state === 'working' || session.state === 'break') &&
      session.session_started_at
    ) {
      const elapsed = Math.max(
        0,
        Math.floor(
          (Date.now() - new Date(session.session_started_at).getTime()) /
            1000
        )
      );
      if (session.state === 'working') {
        sessionWorkedRef.current = accumulated + elapsed;
      } else {
        sessionWorkedRef.current = accumulated;
      }
      phaseRemainingRef.current = Math.max(
        0,
        session.phase_remaining_seconds - elapsed
      );
    } else {
      sessionWorkedRef.current = accumulated;
      phaseRemainingRef.current = session.phase_remaining_seconds;
    }

    setDisplayPhase(phaseRemainingRef.current);
    setDisplayWorked(sessionWorkedRef.current);
    setDisplayPomodoroPhase(session.pomodoro_phase);
    setEngineState(session.state);
    setState(session.state);

    const shouldRun =
      session.state === 'working' || session.state === 'break';
    setRunning(shouldRun);
  }, [session, setState]);

  /** Guarda el progreso acumulado en la base de datos y reinicia el acumulador. */
  const flushProgress = useCallback(async () => {
    const a = activityRef.current;
    const secs = accumulatorRef.current;
    if (!a || secs <= 0) return;
    accumulatorRef.current = 0;
    try {
      await addProgress(a.id, secs);
    } catch (e) {
      console.error('Error guardando progreso:', e);
    }
  }, [addProgress]);

  /** Detiene el intervalo del motor. */
  const stopTick = useCallback(() => {
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }, []);

  /** Completa la actividad: estado COMPLETADO, detiene conteo, guarda progreso. */
  const completeActivity = useCallback(async () => {
    stopTick();
    setRunning(false);
    await flushProgress();
    sessionStateRef.current = 'completed';
    setEngineState('completed');
    pomodoroPhaseRef.current = null;
    phaseRemainingRef.current = 0;
    setState('completed');
    await setSession({
      state: 'completed' as SystemState,
      pomodoro_phase: null,
      phase_remaining_seconds: 0,
      accumulated_worked_seconds: sessionWorkedRef.current,
      session_started_at: null,
    });
    onCompletedRef.current();
  }, [flushProgress, setSession, setState, stopTick]);

  /**
   * El corazón del motor: se ejecuta cada segundo mientras se trabaja o descansa.
   * Usa la diferencia de tiempo real para no perder segundos si el navegador
   * ralentiza el intervalo (p. ej. en pestaña en segundo plano).
   *
   * Lee y escribe solo en refs, nunca en estado React, para evitar reiniciar el
   * intervalo en cada tick.
   */
  const tick = useCallback(async () => {
    const a = activityRef.current;
    if (!a) return;

    const now = Date.now();
    const delta = Math.round((now - lastTickRef.current) / 1000);
    lastTickRef.current = now;
    if (delta <= 0) return;

    const currentState = sessionStateRef.current;
    const currentPhase = pomodoroPhaseRef.current;

    // ===== Modo CRONÓMETRO (sin Pomodoro) =====
    if (!a.pomodoro_enabled) {
      if (currentState !== 'working') return;
      sessionWorkedRef.current += delta;
      accumulatorRef.current += delta;
      setDisplayWorked(sessionWorkedRef.current);

      // Guardar en lotes cada SAVE_INTERVAL_SECONDS.
      if (accumulatorRef.current >= SAVE_INTERVAL_SECONDS) {
        void flushProgress();
      }
      // ¿Llegó al objetivo?
      if (sessionWorkedRef.current >= a.daily_goal_seconds) {
        void completeActivity();
      }
      return;
    }

    // ===== Modo POMODORO: fase de TRABAJO =====
    if (currentState === 'working' && currentPhase === 'work') {
      phaseRemainingRef.current = Math.max(
        0,
        phaseRemainingRef.current - delta
      );
      sessionWorkedRef.current += delta;
      accumulatorRef.current += delta;
      setDisplayPhase(phaseRemainingRef.current);
      setDisplayWorked(sessionWorkedRef.current);

      if (accumulatorRef.current >= SAVE_INTERVAL_SECONDS) {
        void flushProgress();
      }

      // ¿Llegó al objetivo de trabajo total?
      if (sessionWorkedRef.current >= a.daily_goal_seconds) {
        void completeActivity();
        return;
      }

      // ¿Terminó el bloque de trabajo? -> pasar a DESCANSO automáticamente.
      if (phaseRemainingRef.current <= 0) {
        await flushProgress();
        pomodoroPhaseRef.current = 'break';
        phaseRemainingRef.current = a.break_seconds;
        sessionStateRef.current = 'break';
        setDisplayPomodoroPhase('break');
        setDisplayPhase(a.break_seconds);
        setState('break');
        await setSession({
          state: 'break' as SystemState,
          pomodoro_phase: 'break',
          phase_remaining_seconds: a.break_seconds,
          accumulated_worked_seconds: sessionWorkedRef.current,
          session_started_at: new Date().toISOString(),
        });
      }
      return;
    }

    // ===== Modo POMODORO: fase de DESCANSO =====
    if (currentState === 'break' && currentPhase === 'break') {
      phaseRemainingRef.current = Math.max(
        0,
        phaseRemainingRef.current - delta
      );
      setDisplayPhase(phaseRemainingRef.current);
      // El descanso NO cuenta como trabajo.

      // ¿Terminó el descanso? -> comenzar siguiente bloque de trabajo.
      if (phaseRemainingRef.current <= 0) {
        pomodoroPhaseRef.current = 'work';
        phaseRemainingRef.current = a.work_seconds;
        sessionStateRef.current = 'working';
        setDisplayPomodoroPhase('work');
        setDisplayPhase(a.work_seconds);
        setState('working');
        await setSession({
          state: 'working' as SystemState,
          pomodoro_phase: 'work',
          phase_remaining_seconds: a.work_seconds,
          session_started_at: new Date().toISOString(),
        });
      }
    }
  }, [completeActivity, flushProgress, setSession, setState]);

  /** Inicia el intervalo del motor (una sola vez por sesión activa). */
  const startTick = useCallback(() => {
    stopTick();
    lastTickRef.current = Date.now();
    tickRef.current = window.setInterval(() => void tick(), 1000);
  }, [stopTick, tick]);

  // Control del intervalo: inicia cuando el motor está corriendo (working/break),
  // se detiene en cualquier otro estado. Usamos el estado `running` (no un ref)
  // para que React detecte el cambio y re-ejecute este efecto de forma confiable.
  useEffect(() => {
    if (running) {
      startTick();
    } else {
      stopTick();
    }
    return () => stopTick();
  }, [running, startTick, stopTick]);

  // Reinicia el contador de sesión cuando cambia la actividad.
  // Solo si NO hay sesión activa para esta actividad (la hidratación se encarga
  // de ese caso).
  useEffect(() => {
    if (session) return;
    sessionWorkedRef.current = 0;
    accumulatorRef.current = 0;
    setDisplayWorked(0);
  }, [activity?.id, session]);

  /** Inicia una nueva actividad desde cero. */
  const start = useCallback<PomodoroEngine['start']>(
    async (act) => {
      activityRef.current = act;
      sessionWorkedRef.current = 0;
      accumulatorRef.current = 0;
      setDisplayWorked(0);
      setEngineState('working');
      setRunning(true);

      if (act.pomodoro_enabled) {
        pomodoroPhaseRef.current = 'work';
        phaseRemainingRef.current = act.work_seconds;
        sessionStateRef.current = 'working';
        setDisplayPomodoroPhase('work');
        setDisplayPhase(act.work_seconds);
        setState('working');
        await setSession({
          activity_id: act.id,
          state: 'working' as SystemState,
          pomodoro_phase: 'work',
          phase_remaining_seconds: act.work_seconds,
          session_started_at: new Date().toISOString(),
          accumulated_worked_seconds: 0,
        });
      } else {
        pomodoroPhaseRef.current = null;
        phaseRemainingRef.current = 0;
        sessionStateRef.current = 'working';
        setDisplayPomodoroPhase(null);
        setDisplayPhase(0);
        setState('working');
        await setSession({
          activity_id: act.id,
          state: 'working' as SystemState,
          pomodoro_phase: null,
          phase_remaining_seconds: 0,
          session_started_at: new Date().toISOString(),
          accumulated_worked_seconds: 0,
        });
      }
    },
    [setSession, setState]
  );

  /** Pausa el trabajo. */
  const pause = useCallback<PomodoroEngine['pause']>(async () => {
    setRunning(false);
    setEngineState('paused');
    sessionStateRef.current = 'paused';
    setState('paused');
    await flushProgress();
    await setSession({
      state: 'paused' as SystemState,
      accumulated_worked_seconds: sessionWorkedRef.current,
      phase_remaining_seconds: phaseRemainingRef.current,
      session_started_at: null,
    });
  }, [flushProgress, setSession, setState]);

  /** Reanuda desde pausa. */
  const resume = useCallback<PomodoroEngine['resume']>(async () => {
    const wasBreak = pomodoroPhaseRef.current === 'break';
    setRunning(true);
    const nowIso = new Date().toISOString();
    if (wasBreak) {
      sessionStateRef.current = 'break';
      setEngineState('break');
      setState('break');
      await setSession({
        state: 'break' as SystemState,
        session_started_at: nowIso,
      });
    } else {
      sessionStateRef.current = 'working';
      setEngineState('working');
      setState('working');
      await setSession({
        state: 'working' as SystemState,
        session_started_at: nowIso,
      });
    }
  }, [setSession, setState]);

  /** Finaliza la actividad (volver al dashboard sin completar). */
  const finish = useCallback<PomodoroEngine['finish']>(async () => {
    setRunning(false);
    setEngineState('idle');
    sessionWorkedRef.current = 0;
    accumulatorRef.current = 0;
    pomodoroPhaseRef.current = null;
    phaseRemainingRef.current = 0;
    sessionStateRef.current = 'idle';
    setDisplayPhase(0);
    setDisplayWorked(0);
    setDisplayPomodoroPhase(null);
    setState('idle');
    await flushProgress();
    await setSession({
      state: 'idle' as SystemState,
      activity_id: null,
      pomodoro_phase: null,
      phase_remaining_seconds: 0,
      session_started_at: null,
      accumulated_worked_seconds: 0,
    });
  }, [flushProgress, setSession, setState]);

  return {
    phaseRemaining: displayPhase,
    sessionWorked: displayWorked,
    phase: displayPomodoroPhase,
    engineState,
    start,
    pause,
    resume,
    finish,
  };
}
