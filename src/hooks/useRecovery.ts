import { useCallback, useEffect, useRef, useState } from 'react';
import { useData } from '@/context/DataContext';
import { todayString } from '@/lib/time';
import { archiveDay } from '@/lib/dayRollover';
import { Activity, ActiveSession } from '@/types';

/**
 * useRecovery: recuperación determinística al abrir Chronos.
 *
 * Chronos nunca asume que la aplicación permaneció abierta. Al abrir, debe
 * reconstruir el estado utilizando ÚNICAMENTE la información persistida en
 * Supabase y la hora actual.
 *
 * Pasos:
 * 1. Leer last_sync y journey_started_at del day_state.
 * 2. Si el día guardado es distinto al real → archivar el/los día(s)
 *    intermedio(s) y reiniciar day_state (journey_started_at = null).
 * 3. Si había una sesión activa (working/break) y la jornada está iniciada,
 *    calcular el tiempo real transcurrido desde last_sync y:
 *    - Avanzar las fases del Pomodoro deterministamente.
 *    - Sumar el tiempo de trabajo al progreso de la actividad.
 *    - Dejar la sesión pausada (nunca continuar automáticamente).
 * 4. Actualizar last_sync para la próxima recuperación.
 *
 * El estado `recovered` indica cuándo terminó el análisis y la app puede
 * mostrar el contenido.
 */
export function useRecovery(): { recovered: boolean; error: string | null } {
  const {
    dayState,
    session,
    setDayState,
    setSession,
    loading,
    activities,
    progress,
    history,
    saveHistoryEntry,
    addProgress,
  } = useData();
  const [recovered, setRecovered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);

  const run = useCallback(async () => {
    if (ran.current) return;
    ran.current = true;

    try {
      const now = new Date();
      const realToday = todayString();
      const storedToday = dayState?.today ?? realToday;

      // 1) Cambio de día: archivar el día guardado (y días intermedios).
      if (storedToday !== realToday) {
        await archiveDay({
          dayToArchive: storedToday,
          activities,
          progress,
          history,
          journeyStartedAt: dayState?.journey_started_at ?? null,
          saveHistoryEntry,
        });
        // Reiniciar el día: la jornada queda "no iniciada".
        await setDayState({
          today: realToday,
          last_sync: now.toISOString(),
          journey_started_at: null,
          journey_paused_at: null,
        });
      }

      // 2) Reconstrucción del tiempo transcurrido.
      //    Solo tiene sentido si la jornada está iniciada, NO está pausada, Y
      //    había una sesión activa (working/break). Si la app se cerró durante
      //    una pausa de jornada o sin sesión, no hay tiempo que reconstruir.
      //    Si otro dispositivo actualizó la sesión recientemente (heartbeat),
      //    no reconstruimos: ese dispositivo es el propietario y ya está
      //    contando el tiempo.
      const journeyStarted = dayState?.journey_started_at ?? null;
      const journeyPaused = dayState?.journey_paused_at ?? null;
      const lastSync = dayState?.last_sync ?? now.toISOString();

      // Si la sesión fue actualizada en los últimos 30 segundos, asumimos que
      // otro dispositivo la está gestionando activamente (heartbeat del
      // propietario). No reconstruimos para no pisar su cronómetro.
      const sessionUpdatedAt = session?.updated_at
        ? new Date(session.updated_at).getTime()
        : 0;
      const recentlyUpdated =
        now.getTime() - sessionUpdatedAt < 30 * 1000;

      if (
        journeyStarted &&
        !journeyPaused &&
        session &&
        (session.state === 'working' || session.state === 'break') &&
        session.activity_id &&
        !recentlyUpdated
      ) {
        await reconstructSession({
          session,
          activities,
          lastSync,
          now,
          setSession,
          addProgress,
        });
      }

      // 3) Actualizar last_sync para la próxima recuperación.
      //    Si la jornada está pausada, NO actualizamos last_sync: el tiempo
      //    transcurrido mientras estuvo pausada no debe contar al reanudar.
      if (!journeyPaused) {
        await setDayState({ last_sync: now.toISOString() });
      }

      setRecovered(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de recuperación');
      setRecovered(true); // Mostrar la app igual, sin bloquear al usuario.
    }
  }, [
    dayState,
    session,
    activities,
    progress,
    history,
    setDayState,
    setSession,
    saveHistoryEntry,
    addProgress,
  ]);

  useEffect(() => {
    if (loading) return;
    void run();
  }, [loading, run]);

  return { recovered, error };
}

/**
 * Reconstrucción determinística de una sesión interrumpida.
 *
 * Calcula cuántos segundos de tiempo REAL pasaron desde last_sync hasta ahora.
 * Luego simula el avance del motor (cronómetro o Pomodoro) sobre ese tiempo,
 * suma el trabajo al progreso de la actividad y deja la sesión pausada.
 *
 * Reglas:
 * - El tiempo de trabajo nunca excede el objetivo diario restante.
 * - En Pomodoro, los descansos se intercalan automáticamente según el tiempo.
 * - El resultado SIEMPRE es una sesión pausada (nunca se reanuda solo).
 */
async function reconstructSession({
  session,
  activities,
  lastSync,
  now,
  setSession,
  addProgress,
}: {
  session: ActiveSession;
  activities: Activity[];
  lastSync: string;
  now: Date;
  setSession: (patch: Partial<ActiveSession>) => Promise<void>;
  addProgress: (activityId: string, seconds: number) => Promise<void>;
}): Promise<void> {
  const activity = activities.find((a) => a.id === session.activity_id);
  if (!activity) {
    await setSession({
      state: 'idle',
      activity_id: null,
      pomodoro_phase: null,
      phase_remaining_seconds: 0,
      session_started_at: null,
    });
    return;
  }

  // El tiempo real transcurrido desde session_started_at hasta ahora.
  // Usamos session_started_at (no last_sync) porque es la referencia que
  // TODOS los dispositivos usan para reconstruir el cronómetro. last_sync
  // puede estar desactualizado si otro dispositivo escribió heartbeat.
  const startedAt = session.session_started_at
    ? new Date(session.session_started_at).getTime()
    : new Date(lastSync).getTime();
  const totalElapsed = Math.max(
    0,
    Math.floor((now.getTime() - startedAt) / 1000)
  );

  // El tiempo ya acumulado antes del segmento actual.
  const accumulated = session.accumulated_worked_seconds ?? 0;

  if (totalElapsed === 0) {
    if (session.state === 'working' || session.state === 'break') {
      await setSession({ state: 'paused' });
    }
    return;
  }

  // Progreso ya guardado en Supabase para esta actividad hoy.
  // addProgress acumula sobre lo existente, así que el cap se basa en lo
  // que falta hasta el objetivo.
  const alreadyDone = accumulated;
  if (!activity.pomodoro_enabled) {
    const remainingToGoal = Math.max(
      0,
      activity.daily_goal_seconds - alreadyDone
    );
    const workSeconds = Math.min(totalElapsed, remainingToGoal);
    if (workSeconds > 0) {
      await addProgress(activity.id, workSeconds);
    }
    await setSession({
      state: 'paused',
      pomodoro_phase: null,
      phase_remaining_seconds: 0,
      accumulated_worked_seconds: accumulated + workSeconds,
      session_started_at: null,
    });
    return;
  }

  // ===== Pomodoro: intercalar trabajo y descanso =====
  let phase: 'work' | 'break' =
    session.pomodoro_phase === 'break' ? 'break' : 'work';
  let phaseRemaining = session.phase_remaining_seconds;
  let timeLeft = totalElapsed;
  let totalWork = 0;
  const remainingToGoal = Math.max(0, activity.daily_goal_seconds - alreadyDone);

  while (timeLeft > 0) {
    if (phase === 'work') {
      if (timeLeft >= phaseRemaining) {
        // Terminó el bloque de trabajo.
        totalWork += phaseRemaining;
        timeLeft -= phaseRemaining;
        if (totalWork >= remainingToGoal) {
          // Se completó el objetivo durante el tiempo offline.
          totalWork = remainingToGoal;
          timeLeft = 0;
          phase = 'work'; // quedó en trabajo al completar
          phaseRemaining = 0;
          break;
        }
        // Pasar a descanso.
        phase = 'break';
        phaseRemaining = activity.break_seconds;
      } else {
        // El tiempo se agotó a mitad del bloque de trabajo.
        totalWork += timeLeft;
        if (totalWork > remainingToGoal) totalWork = remainingToGoal;
        phaseRemaining -= timeLeft;
        timeLeft = 0;
      }
    } else {
      // Fase de descanso.
      if (timeLeft >= phaseRemaining) {
        // Terminó el descanso.
        timeLeft -= phaseRemaining;
        phase = 'work';
        phaseRemaining = activity.work_seconds;
      } else {
        // El tiempo se agotó a mitad del descanso.
        phaseRemaining -= timeLeft;
        timeLeft = 0;
      }
    }
  }

  // Persistir el trabajo reconstruido.
  if (totalWork > 0) {
    await addProgress(activity.id, totalWork);
  }

  // ¿Se completó el objetivo?
  const isCompleted = remainingToGoal === 0;

  if (isCompleted) {
    await setSession({
      state: 'completed',
      pomodoro_phase: null,
      phase_remaining_seconds: 0,
      accumulated_worked_seconds: accumulated + totalWork,
      session_started_at: null,
    });
  } else {
    await setSession({
      state: 'paused',
      pomodoro_phase: phase,
      phase_remaining_seconds: phaseRemaining,
      accumulated_worked_seconds: accumulated + totalWork,
      session_started_at: null,
    });
  }
}

/** Verifica periódicamente si cambió el día mientras la app está abierta. */
export function useDayRolloverWatch() {
  const {
    dayState,
    setDayState,
    setSession,
    session,
    activities,
    progress,
    history,
    saveHistoryEntry,
  } = useData();
  const lastDay = useRef(dayState?.today ?? todayString());

  useEffect(() => {
    lastDay.current = dayState?.today ?? todayString();
  }, [dayState?.today]);

  useEffect(() => {
    const id = window.setInterval(async () => {
      const realToday = todayString();
      if (realToday !== lastDay.current) {
        try {
          await archiveDay({
            dayToArchive: lastDay.current,
            activities,
            progress,
            history,
            journeyStartedAt: dayState?.journey_started_at ?? null,
            saveHistoryEntry,
          });
          // Al cambiar de día, la jornada queda "no iniciada".
          await setDayState({
            today: realToday,
            last_sync: new Date().toISOString(),
            journey_started_at: null,
          });
          // La sesión activa se pausa al cambiar de día.
          if (
            session &&
            (session.state === 'working' || session.state === 'break')
          ) {
            await setSession({
              state: 'paused' as const,
              pomodoro_phase: session.pomodoro_phase,
              phase_remaining_seconds: session.phase_remaining_seconds,
            });
          }
          lastDay.current = realToday;
        } catch (e) {
          console.error('Error en cambio de día:', e);
        }
      }
    }, 30 * 1000); // Verificar cada 30 segundos.
    return () => window.clearInterval(id);
  }, [
    dayState,
    session,
    activities,
    progress,
    history,
    setDayState,
    setSession,
    saveHistoryEntry,
  ]);
}

