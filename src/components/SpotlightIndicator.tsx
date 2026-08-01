import { Lightbulb } from 'lucide-react';
import { useSystem } from '@/context/SystemContext';
import { SystemState } from '@/types';

/**
 * Spotlight superior: el indicador de estado más importante de la pantalla.
 *
 * Parece una lámpara industrial: la parte donde sale la luz se ilumina con el
 * color activo global, tiene un halo suave (glow) y respira lentamente.
 * Representa el estado completo del sistema (esperando, trabajando, descanso,
 * pausado, completado, error). Debe ser el objeto más importante de la pantalla.
 */
export function SpotlightIndicator({ size = 72 }: { size?: number }) {
  const { state } = useSystem();

  // Intensidad del halo según el estado: más fuerte cuando hay actividad.
  const intensity: Record<SystemState, 'low' | 'med' | 'high'> = {
    idle: 'low',
    working: 'high',
    break: 'med',
    paused: 'med',
    completed: 'high',
    error: 'high',
  };
  const level = intensity[state];

  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`Estado del sistema: ${state}`}
    >
      {/* Halo suave detrás de la lámpara */}
      <div
        className="absolute inset-0 rounded-full animate-halo"
        style={{
          background:
            level === 'high'
              ? 'radial-gradient(circle, rgb(var(--accent) / 0.35) 0%, transparent 70%)'
              : level === 'med'
              ? 'radial-gradient(circle, rgb(var(--accent) / 0.22) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgb(var(--accent) / 0.12) 0%, transparent 70%)',
          filter: 'blur(8px)',
        }}
      />
      {/* Cuerpo de la lámpara */}
      <div
        className="relative animate-breathe"
        style={{
          color: 'rgb(var(--accent))',
          filter:
            level === 'high'
              ? 'drop-shadow(0 0 10px rgb(var(--accent) / 0.6))'
              : level === 'med'
              ? 'drop-shadow(0 0 6px rgb(var(--accent) / 0.45))'
              : 'drop-shadow(0 0 3px rgb(var(--accent) / 0.3))',
        }}
      >
        <Lightbulb size={size} strokeWidth={1.25} />
      </div>
    </div>
  );
}
