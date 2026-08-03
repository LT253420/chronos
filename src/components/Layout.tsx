import { ReactNode } from 'react';
import { Chrome as Home, BarChart3, Settings, Activity as ActivityIcon } from 'lucide-react';
import { Header } from './Header';
import { Footer } from './Footer';

/**
 * Layout: estructura común de todas las pantallas.
 *
 * Fondo negro con grid de blueprint, Header arriba, contenido central que
 * respira (mucho espacio vacío) y Footer con navegación. La navegación tiene
 * solo 4 destinos: Dashboard, Actividad, Estadísticas y Administración.
 */

export type Route = 'dashboard' | 'activity' | 'statistics' | 'admin';

interface LayoutProps {
  children: ReactNode;
  route: Route;
  onNavigate: (route: Route) => void;
  onPauseJourney?: () => void;
}

export function Layout({ children, route, onNavigate, onPauseJourney }: LayoutProps) {
  return (
    <div className="min-h-[100vh] supports-[height:100dvh]:min-h-[100dvh] chronos-grid flex flex-col">
      <Header onPauseJourney={onPauseJourney} />
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 min-w-0">
        {children}
      </main>
      <nav className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 border-t border-white/5 safe-area-x">
        <div className="flex items-center justify-center gap-2 sm:gap-4 overflow-x-auto">
          {NAV_ITEMS.map((item) => (
            <NavItem
              key={item.route}
              icon={item.icon}
              label={item.label}
              active={route === item.route}
              onClick={() => onNavigate(item.route)}
            />
          ))}
        </div>
      </nav>
      <Footer />
    </div>
  );
}

/** Ítem de navegación del footer. */
function NavItem({
  icon,
  label,
  active,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-1 px-3 sm:px-5 py-2 rounded-md transition-all duration-200 border min-w-[44px] min-h-[44px] ${
        active
          ? 'border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.08)] text-[rgb(var(--accent-soft))] chronos-glow'
          : 'border-transparent text-slate-500 hover:text-slate-300 hover:border-white/10'
      }`}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
    >
      {icon}
      <span className="text-[10px] tracking-widest uppercase font-medium">
        {label}
      </span>
    </button>
  );
}

/** HomeButton: botón para volver al Dashboard. */
export function HomeButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-2 px-3 py-2 text-xs tracking-widest uppercase rounded-md border border-white/10 text-slate-400 hover:text-slate-200 hover:border-white/20 transition-all duration-200"
      aria-label="Volver al Dashboard"
    >
      <Home size={14} />
      Dashboard
    </button>
  );
}

// Re-export para que App pueda importar desde Layout.
export { NavItem };

// Navegación del footer: 4 destinos principales.
export const NAV_ITEMS: { route: Route; label: string; icon: ReactNode }[] = [
  { route: 'dashboard', label: 'Dashboard', icon: <Home size={18} /> },
  { route: 'activity', label: 'Actividad', icon: <ActivityIcon size={18} /> },
  { route: 'statistics', label: 'Estadísticas', icon: <BarChart3 size={18} /> },
  { route: 'admin', label: 'Administración', icon: <Settings size={18} /> },
];
