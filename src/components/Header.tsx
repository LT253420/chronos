import { SpotlightIndicator } from './SpotlightIndicator';

/**
 * Header: barra superior con el nombre de la aplicación y el Spotlight.
 *
 * El Spotlight es el indicador más importante: representa el estado completo
 * del sistema. Va centrado arriba, como una lámpara industrial.
 */
export function Header() {
  return (
    <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-2">
      <div className="flex items-center justify-between">
        {/* Nombre de la aplicación */}
        <div className="flex items-center gap-2">
          <span className="text-lg sm:text-xl font-bold tracking-[0.3em] text-slate-200 chronos-text-glow">
            CHRONOS
          </span>
        </div>

        {/* Spotlight centrado */}
        <div className="flex items-center justify-center">
          <SpotlightIndicator size={56} />
        </div>

        {/* Espaciador para mantener el Spotlight centrado */}
        <div className="w-[80px] sm:w-[120px]" />
      </div>
    </header>
  );
}
