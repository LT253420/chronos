import { useEffect, useState } from 'react';

/**
 * useClock: un reloj global que se actualiza cada segundo.
 *
 * Chronos representa el paso real del día. Este hook mantiene un Date()
 * fresco cada segundo para que todos los indicadores (hora, tiempo
 * disponible, temporizador) avancen en tiempo real sin que cada componente
 * gestione su propio intervalo.
 */
export function useClock(intervalMs: number = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
