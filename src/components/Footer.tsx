/**
 * COMPONENTE: Footer
 * ===================
 *
 * Barra inferior con créditos y logo.
 *
 * ESTRUCTURA:
 * ----------
 * - Izquierda: "Chronos — Powered by Novacell Repairs & Grow Educativa"
 *   + "Designed & Developed by Lucas M. Tuillier"
 * - Derecha: Logo de Chronos
 */
export function Footer() {
  return (
    <footer className="w-full py-8 mt-8 border-t border-white/5 safe-area-x safe-area-bottom">
      <div className="max-w-4xl mx-auto px-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col items-center sm:items-start gap-1 text-center sm:text-left">
            <span className="font-mono text-sm text-slate-400">
              Chronos — Powered by Novacell Repairs & Grow Educativa
            </span>
            <p className="text-xs text-slate-500">
              Designed & Developed by Lucas M. Tuillier
            </p>
          </div>
          <div className="flex-shrink-0">
            <img
              src="/chronos-logo.png"
              alt="Chronos"
              className="h-20 w-auto"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
