import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from 'react';
import { SystemState } from '@/types';

/**
 * Estado global del sistema.
 *
 * Chronos tiene un ÚNICO color activo que cambia según el estado. Toda la
 * interfaz reacciona al mismo tiempo porque el color se aplica como variable
 * CSS en el elemento <html> (ver index.css).
 *
 * Este contexto expone el estado actual y el texto legible asociado, para que
 * cualquier componente pueda mostrarlo sin duplicar la lógica.
 */

interface SystemContextValue {
  state: SystemState;
  setState: (state: SystemState) => void;
  /** Etiqueta legible en español: TRABAJANDO, DESCANSO, etc. */
  label: string;
  /** Etiqueta corta para espacios reducidos. */
  shortLabel: string;
}

const LABELS: Record<SystemState, { label: string; shortLabel: string }> = {
  idle: { label: 'EN ESPERA', shortLabel: 'ESPERA' },
  working: { label: 'TRABAJANDO', shortLabel: 'TRABAJO' },
  break: { label: 'DESCANSO', shortLabel: 'DESCANSO' },
  paused: { label: 'PAUSADO', shortLabel: 'PAUSA' },
  completed: { label: 'COMPLETADO', shortLabel: 'OK' },
  error: { label: 'ERROR', shortLabel: 'ERROR' },
};

const SystemContext = createContext<SystemContextValue | null>(null);

export function SystemProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SystemState>('idle');

  // Sincroniza el estado con el atributo data-state del <html>.
  // Esto es lo que hace que TODA la interfaz cambie de color a la vez.
  useEffect(() => {
    document.documentElement.setAttribute('data-state', state);
  }, [state]);

  const value = useMemo<SystemContextValue>(
    () => ({
      state,
      setState,
      label: LABELS[state].label,
      shortLabel: LABELS[state].shortLabel,
    }),
    [state]
  );

  return (
    <SystemContext.Provider value={value}>{children}</SystemContext.Provider>
  );
}

export function useSystem(): SystemContextValue {
  const ctx = useContext(SystemContext);
  if (!ctx)
    throw new Error('useSystem debe usarse dentro de <SystemProvider>');
  return ctx;
}
