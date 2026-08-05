import { useCallback, useEffect, useRef, useState } from 'react';
import { useData } from '@/context/DataContext';
import { useSystem } from '@/context/SystemContext';
import { Activity, ActiveSession, PomodoroPhase, SystemState } from '@/types';

/**
 * Motor Pomodoro + cronómetro de Chronos.
 *
 * Sincronización entre dispositivos:
 * - Supabase es la única fuente de verdad.
 * - El dispositivo que realiza la última acción (start/pause/resume) es el
 *   "propietario". Sólo el propietario escribe progreso y dispara transiciones.
 * - Los demás dispositivos reconstruyen el tiempo usando
 *   accumulated_worked_seconds + (now - session_started_at) y lo muestran
 *   sin escribir a la base.
 * - El propietario envía un heartbeat cada 5s (junto con el flush de progreso)
 *   para que dispositivos que se unen tarde puedan reconstruir el tiempo.
 */

const SAVE_INTERVAL_SECONDS = 5;

export interface PomodoroEngine {
  phaseRemaining: number;
  sessionWorked: number;
  phase: PomodoroPhase;
  engineState: SystemState;
  start: (activity: Activity) => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  finish: () => Promise<void>;
}

export function usePomodoroEngine(
  activity: Activity | null,
  session: ActiveSession | null,
  onCompleted: () => void
): PomodoroEngine {
  const { addProgress, setSession } = useData();
  const { setState } = useSystem();

  const tickRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(Date.now());
  const phaseRemainingRef = useRef(session?.phase_remaining_seconds ?? 0);
  const sessionWorkedRef = useRef(0);
  const sessionStateRef = useRef<SystemState>(session?.state ?? 'idle');
  const pomodoroPhaseRef = useRef<PomodoroPhase>(session?.pomodoro_phase ?? null);
  const activityRef = useRef<Activity | null>(activity);
  const onCompletedRef = useRef(onCompleted);
  const accumulatorRef = useRef(0);

  // El dispositivo que realizó la última acción es el propietario.
  // Sólo el propietario escribe progreso y dispara transiciones de fase.
  const isOwnerRef = useRef(false);
  // Se pone en true antes de un setSession local para distinguirlo de un
  // cambio remoto (realtime) en la hidratación.
  const pendingLocalUpdateRef = useRef(false);

  if (activity) activityRef.current = activity;
  onCompletedRef.current = onCompleted;

  const [displayPhase, setDisplayPhase] = useState(
    session?.phase_remaining_seconds ?? 0
  );
  const [displayWorked, setDisplayWorked] = useState(0);
  const [displayPomodoroPhase, setDisplayPomodoroPhase] = useState<PomodoroPhase>(
    session?.pomodoro_phase ?? null
  );

  const [engineState, setEngineState] = useState<SystemState>(
    session?.state ?? 'idle'
  );
  const [running, setRunning] = useState(
    session?.state === 'working' || session?.state === 'break'
  );

  // ===== Hidratación / sincronización entre dispositivos =====
  useEffect(() => {
    if (!session) return;

    if (pendingLocalUpdateRef.current) {
      // Cambio local: somos el propietario. Sincronizar refs.
      pendingLocalUpdateRef.current = false;
    } else {
      // Cambio remoto: otro dispositivo tomó control. Perdimos ownership.
      isOwnerRef.current = false;
    }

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
          (Date.now() - new Date(session.session_started_at).getTime()) / 1000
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

  /** Guarda el progreso acumulado y opcionalmente envía un heartbeat. */
  const flushProgress = useCallback(
    async (heartbeat = false) => {
      if (!isOwnerRef.current) return;
      const a = activityRef.current;
      const secs = accumulatorRef.current;
      if (a && secs > 0) {
        accumulatorRef.current = 0;
        try {
          await addProgress(a.id, secs);
        } catch (e) {
          console.error('Error guardando progreso:', e);
        }
      }
      if (heartbeat) {
        pendingLocalUpdateRef.current = true;
        try {
          await setSession({});
        } catch (e) {
          pendingLocalUpdateRef.current = false;
        }
      }
    },
    [addProgress, setSession]
  );

  const stopTick = useCallback(() => {
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }, []);

  const completeActivity = useCallback(async () => {
    stopTick();
    setRunning(false);
    await flushProgress();
    sessionStateRef.current = 'completed';
    setEngineState('completed');
    pomodoroPhaseRef.current = null;
    phaseRemainingRef.current = 0;
    setState('completed');
    isOwnerRef.current = true;
    pendingLocalUpdateRef.current = true;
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
   * El corazón del motor: se ejecuta cada segundo.
   * Todos los dispositivos actualizan el display, pero sólo el propietario
   * escribe progreso y dispara transiciones de fase.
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
    const isOwner = isOwnerRef.current;

    // ===== Cronómetro (sin Pomodoro) =====
    if (!a.pomodoro_enabled) {
      if (currentState !== 'working') return;
      sessionWorkedRef.current += delta;
      setDisplayWorked(sessionWorkedRef.current);
      if (!isOwner) return;
      accumulatorRef.current += delta;
      if (accumulatorRef.current >= SAVE_INTERVAL_SECONDS) {
        void flushProgress(true);
      }
      if (sessionWorkedRef.current >= a.daily_goal_seconds) {
        void completeActivity();
      }
      return;
    }

    // ===== Pomodoro: trabajo =====
    if (currentState === 'working' && currentPhase === 'work') {
      phaseRemainingRef.current = Math.max(
        0,
        phaseRemainingRef.current - delta
      );
      sessionWorkedRef.current += delta;
      setDisplayPhase(phaseRemainingRef.current);
      setDisplayWorked(sessionWorkedRef.current);

      if (!isOwner) return;

      accumulatorRef.current += delta;
      if (accumulatorRef.current >= SAVE_INTERVAL_SECONDS) {
        void flushProgress(true);
      }

      if (sessionWorkedRef.current >= a.daily_goal_seconds) {
        void completeActivity();
        return;
      }

      if (phaseRemainingRef.current <= 0) {
        await flushProgress();
        pomodoroPhaseRef.current = 'break';
        phaseRemainingRef.current = a.break_seconds;
        sessionStateRef.current = 'break';
        setDisplayPomodoroPhase('break');
        setDisplayPhase(a.break_seconds);
        setState('break');
        pendingLocalUpdateRef.current = true;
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

    // ===== Pomodoro: descanso =====
    if (currentState === 'break' && currentPhase === 'break') {
      phaseRemainingRef.current = Math.max(
        0,
        phaseRemainingRef.current - delta
      );
      setDisplayPhase(phaseRemainingRef.current);

      if (!isOwner) return;

      if (phaseRemainingRef.current <= 0) {
        pomodoroPhaseRef.current = 'work';
        phaseRemainingRef.current = a.work_seconds;
        sessionStateRef.current = 'working';
        setDisplayPomodoroPhase('work');
        setDisplayPhase(a.work_seconds);
        setState('working');
        pendingLocalUpdateRef.current = true;
        await setSession({
          state: 'working' as SystemState,
          pomodoro_phase: 'work',
          phase_remaining_seconds: a.work_seconds,
          session_started_at: new Date().toISOString(),
        });
      }
    }
  }, [completeActivity, flushProgress, setSession, setState]);

  const startTick = useCallback(() => {
    stopTick();
    lastTickRef.current = Date.now();
    tickRef.current = window.setInterval(() => void tick(), 1000);
  }, [stopTick, tick]);

  useEffect(() => {
    if (running) {
      startTick();
    } else {
      stopTick();
    }
    return () => stopTick();
  }, [running, startTick, stopTick]);

  useEffect(() => {
    if (session) return;
    sessionWorkedRef.current = 0;
    accumulatorRef.current = 0;
    setDisplayWorked(0);
  }, [activity?.id, session]);

  const start = useCallback<PomodoroEngine['start']>(
    async (act) => {
      activityRef.current = act;
      sessionWorkedRef.current = 0;
      accumulatorRef.current = 0;
      setDisplayWorked(0);
      setEngineState('working');
      setRunning(true);
      isOwnerRef.current = true;

      if (act.pomodoro_enabled) {
        pomodoroPhaseRef.current = 'work';
        phaseRemainingRef.current = act.work_seconds;
        sessionStateRef.current = 'working';
        setDisplayPomodoroPhase('work');
        setDisplayPhase(act.work_seconds);
        setState('working');
        pendingLocalUpdateRef.current = true;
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
        pendingLocalUpdateRef.current = true;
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

  const pause = useCallback<PomodoroEngine['pause']>(async () => {
    setRunning(false);
    setEngineState('paused');
    sessionStateRef.current = 'paused';
    setState('paused');
    isOwnerRef.current = true;
    await flushProgress();
    pendingLocalUpdateRef.current = true;
    await setSession({
      state: 'paused' as SystemState,
      accumulated_worked_seconds: sessionWorkedRef.current,
      phase_remaining_seconds: phaseRemainingRef.current,
      session_started_at: null,
    });
  }, [flushProgress, setSession, setState]);

  const resume = useCallback<PomodoroEngine['resume']>(async () => {
    const wasBreak = pomodoroPhaseRef.current === 'break';
    setRunning(true);
    const nowIso = new Date().toISOString();
    isOwnerRef.current = true;
    if (wasBreak) {
      sessionStateRef.current = 'break';
      setEngineState('break');
      setState('break');
      pendingLocalUpdateRef.current = true;
      await setSession({
        state: 'break' as SystemState,
        pomodoro_phase: 'break',
        phase_remaining_seconds: phaseRemainingRef.current,
        accumulated_worked_seconds: sessionWorkedRef.current,
        session_started_at: nowIso,
      });
    } else {
      sessionStateRef.current = 'working';
      setEngineState('working');
      setState('working');
      pendingLocalUpdateRef.current = true;
      await setSession({
        state: 'working' as SystemState,
        pomodoro_phase: 'work',
        phase_remaining_seconds: phaseRemainingRef.current,
        accumulated_worked_seconds: sessionWorkedRef.current,
        session_started_at: nowIso,
      });
    }
  }, [setSession, setState]);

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
    isOwnerRef.current = true;
    await flushProgress();
    pendingLocalUpdateRef.current = true;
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
