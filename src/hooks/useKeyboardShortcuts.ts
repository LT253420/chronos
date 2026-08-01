import { useCallback, useEffect, useRef } from 'react';

/**
 * useKeyboardShortcuts: atajos de teclado para la pantalla de Actividad.
 *
 * - Enter: inicia / pausa / continúa (según el estado actual).
 * - Escape: cancela la actividad actual, con confirmación.
 *
 * La lógica de qué hace cada tecla se pasa como callback para que la pantalla
 * decida el comportamiento según su estado. Así el hook es reutilizable.
 */
export function useKeyboardShortcuts(handlers: {
  onEnter: () => void;
  onEscape: () => void;
  enabled?: boolean;
}) {
  const { onEnter, onEscape, enabled = true } = handlers;
  const ref = useRef({ onEnter, onEscape, enabled });
  ref.current = { onEnter, onEscape, enabled };

  useEffect(() => {
    if (!enabled) return;
    const handler = (e: KeyboardEvent) => {
      // Ignorar si el foco está en un input/textarea (edición de actividades).
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === 'Enter') {
        e.preventDefault();
        ref.current.onEnter();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        ref.current.onEscape();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled]);

  // useCallback vacío para mantener estable la referencia si fuera necesario
  const noop = useCallback(() => {}, []);
  return { noop };
}
