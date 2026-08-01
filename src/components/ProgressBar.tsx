interface ProgressBarProps {
  /** Porcentaje 0–100. */
  percent: number;
  /** Si true, la barra usa el color de "completado" (violeta). */
  completed?: boolean;
  /** Altura en píxeles. */
  height?: number;
}

/**
 * ProgressBar: barra de progreso HUD.
 *
 * Representa el porcentaje completado del objetivo diario de una actividad.
 * Se anima suavemente y, al llegar al 100%, cambia al color de "actividad
 * completada" (violeta) independientemente del estado global.
 */
export function ProgressBar({
  percent,
  completed = false,
  height = 6,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  // Si está completada, forzamos el color violeta sobreescribiendo la variable.
  const style = completed
    ? ({
        '--accent': '167 139 250',
        '--accent-glow': '139 92 246',
        '--accent-soft': '196 181 253',
      } as React.CSSProperties)
    : undefined;

  return (
    <div
      className="relative w-full overflow-hidden rounded-full bg-white/[0.06] border border-white/5"
      style={{ height }}
    >
      <div
        className="absolute left-0 top-0 h-full rounded-full transition-all duration-200"
        style={{
          width: `${clamped}%`,
          background:
            'linear-gradient(90deg, rgb(var(--accent-glow) / 0.7), rgb(var(--accent) / 0.9))',
          boxShadow: '0 0 8px rgb(var(--accent) / 0.5)',
          ...style,
        }}
      />
    </div>
  );
}
