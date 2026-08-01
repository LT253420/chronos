import { ButtonHTMLAttributes, forwardRef, useRef } from 'react';

/**
 * HudButton: interruptor de consola técnica.
 *
 * No parece un botón tradicional: tiene bordes luminosos, glow suave y, al
 * presionarlo, un ligero hundimiento + destello breve. Todo se siente inmediato.
 *
 * `variant="primary"` usa el color activo global; `variant="ghost"` es más sutil.
 *
 * Cómo funciona la animación:
 * - Cada vez que se hace click, incrementamos un contador.
 * - El contador se usa como `key` del elemento interno. Cuando la key cambia,
 *   React destruye y vuelve a crear ese elemento, lo que reinicia la animación
 *   CSS desde cero. Esto garantiza que la animación se reproduzca en cada click,
 *   incluso si se hacen clicks rápidos seguidos.
 */
interface HudButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'danger';
  fullWidth?: boolean;
}

export const HudButton = forwardRef<HTMLButtonElement, HudButtonProps>(
  function HudButton(
    { variant = 'primary', fullWidth, className = '', children, onClick, ...rest },
    ref
  ) {
    // Contador que cambia en cada click para forzar el reinicio de la animación.
    const flashKey = useRef(0);

    const base =
      'relative inline-flex items-center justify-center gap-2 px-5 py-3 ' +
      'font-medium tracking-wider uppercase text-sm transition-all duration-200 ' +
      'rounded-md select-none disabled:opacity-40 disabled:cursor-not-allowed ' +
      'border active:scale-[0.97] active:chronos-glow-strong';

    const variants: Record<string, string> = {
      primary:
        'border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.08)] ' +
        'text-[rgb(var(--accent-soft))] hover:bg-[rgb(var(--accent)/0.15)] ' +
        'hover:border-[rgb(var(--accent)/0.6)] hover:chronos-glow',
      ghost:
        'border-white/10 bg-white/[0.02] text-slate-300 ' +
        'hover:border-white/20 hover:bg-white/[0.05] hover:text-white',
      danger:
        'border-red-500/40 bg-red-500/10 text-red-300 ' +
        'hover:border-red-500/60 hover:bg-red-500/20',
    };

    return (
      <button
        ref={ref}
        className={`${base} ${variants[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
        onClick={(e) => {
          // Incrementa el contador para reiniciar la animación de destello.
          flashKey.current += 1;
          onClick?.(e);
        }}
        {...rest}
      >
        {/* Capa de destello: se recrea en cada click (key cambia) para que la
            animación CSS se reproduzca desde el principio cada vez. */}
        <span
          key={flashKey.current}
          className="pointer-events-none absolute inset-0 rounded-md animate-flash"
        />
        {/* Hundimiento visual: capa separada que se reinicia en cada click. */}
        <span
          key={`press-${flashKey.current}`}
          className="pointer-events-none absolute inset-0 rounded-md animate-press"
        />
        {/* Contenido del botón por encima de las capas de animación. */}
        <span className="relative flex items-center gap-2">{children}</span>
      </button>
    );
  }
);
