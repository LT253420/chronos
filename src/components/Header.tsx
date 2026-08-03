import { Pause } from 'lucide-react';
import { SpotlightIndicator } from './SpotlightIndicator';

/**
 * Header: barra superior con el nombre de la aplicación y el Spotlight.
 *
 * El Spotlight es el indicador más importante: representa el estado completo
 * del sistema. Va centrado arriba, como una lámpara industrial.
 */
export function Header({ onPauseJourney }: { onPauseJourney?: () => void }) {
  return (
    <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-2 safe-area-top safe-area-x">
      <div className="flex items-center justify-between">
        {/* Nombre de la aplicación */}
        <div className="flex items-center gap-2">
          <span className="text-lg sm:text-xl font-bold tracking-[0.3em] text-slate-200 chronos-text-glow">
            CHRONOS
          </span>
        </div>

        {/* Spotlight centrado */}
        <div className="flex items-center justify-center">
  <img
    src="/chronos-logo.png"
    alt="ChronosLogo"
    className="w-14 h-14 object-contain"
  />
</div>

        {/* Botón Pausar jornada (derecha) */}
        <div className="w-[80px] sm:w-[120px] flex justify-end">
          {onPauseJourney && (
            <button
              onClick={onPauseJourney}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs tracking-widest uppercase rounded-md border border-white/10 text-slate-400 hover:text-slate-200 hover:border-[rgb(var(--accent)/0.5)] transition-all duration-200 min-h-[44px]"
              aria-label="Pausar jornada"
            >
              <Pause size={14} />
              <span className="hidden sm:inline">Pausar</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
