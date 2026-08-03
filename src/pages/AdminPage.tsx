import { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  GripVertical,
  Pencil,
  Check,
  X,
  Timer,
  Coffee,
} from 'lucide-react';
import { useData } from '@/context/DataContext';
import { Activity } from '@/types';
import {
  minutesToSeconds,
  secondsToMinutes,
} from '@/lib/time';
import { HudButton } from '@/components/HudButton';

/**
 * AdminPage: crear y editar actividades.
 *
 * Responde una sola pregunta: ¿Cómo organizo mi día?
 *
 * Permite ÚNICAMENTE:
 * - Crear actividad
 * - Eliminar actividad
 * - Editar nombre
 * - Editar objetivo diario
 * - Activar/desactivar Pomodoro
 * - Editar tiempo de trabajo y descanso
 * - Reordenar actividades manualmente (arrastrar)
 *
 * No agrega categorías, prioridades, etiquetas, iconos, colores, notas ni
 * subtareas: no pertenecen a Chronos.
 *
 * Cada modificación se guarda automáticamente (no hay botón "Guardar").
 */
export function AdminPage() {
  const {
    activities,
    createActivity,
    updateActivity,
    deleteActivity,
    reorderActivities,
  } = useData();

  const sorted = useMemo(
    () => [...activities].sort((a, b) => a.sort_order - b.sort_order),
    [activities]
  );

  // ID de la actividad que se está editando (null = ninguna).
  const [editingId, setEditingId] = useState<string | null>(null);

  // Estado del formulario de nueva actividad.
  const [showCreate, setShowCreate] = useState(false);

  // Drag & drop: id del elemento arrastrado.
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const handleDragStart = (id: string) => {
    setDraggingId(id);
  };
  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    setDragOverId(id);
  };
  const handleDrop = async (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const newOrder = sorted.map((a) => a.id);
    const fromIdx = newOrder.indexOf(draggingId);
    const toIdx = newOrder.indexOf(targetId);
    newOrder.splice(toIdx, 0, newOrder.splice(fromIdx, 1)[0]);
    setDraggingId(null);
    setDragOverId(null);
    await reorderActivities(newOrder);
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-3xl mx-auto">
      {/* Título + botón crear */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Pencil size={18} className="text-slate-500" />
          <h2 className="text-sm tracking-widest uppercase text-slate-400">
            Administración
          </h2>
        </div>
        <HudButton
          onClick={() => setShowCreate((v) => !v)}
          variant={showCreate ? 'ghost' : 'primary'}
        >
          {showCreate ? <X size={16} /> : <Plus size={16} />}
          {showCreate ? 'Cancelar' : 'Nueva actividad'}
        </HudButton>
      </div>

      {/* Formulario de creación */}
      {showCreate && (
        <ActivityForm
          onSave={async (values) => {
            await createActivity(values);
            setShowCreate(false);
          }}
          onCancel={() => setShowCreate(false)}
        />
      )}

      {/* Lista de actividades */}
      {sorted.length === 0 && !showCreate ? (
        <div className="chronos-border rounded-xl p-8 text-center">
          <p className="text-slate-400 mb-2">No hay actividades.</p>
          <p className="text-sm text-slate-500">
            Crea tu primera actividad para comenzar a organizar tu día.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sorted.map((activity) =>
            editingId === activity.id ? (
              <ActivityForm
                key={activity.id}
                activity={activity}
                onSave={async (values) => {
                  await updateActivity(activity.id, values);
                  setEditingId(null);
                }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <ActivityRow
                key={activity.id}
                activity={activity}
                onEdit={() => setEditingId(activity.id)}
                onDelete={async () => {
                  await deleteActivity(activity.id);
                }}
                onDragStart={() => handleDragStart(activity.id)}
                onDragOver={(e) => handleDragOver(e, activity.id)}
                onDrop={() => handleDrop(activity.id)}
                isDragging={draggingId === activity.id}
                isDragOver={dragOverId === activity.id}
              />
            )
          )}
        </div>
      )}

      {/* Ayuda de reordenamiento */}
      {sorted.length > 1 && (
        <p className="text-xs text-slate-600 text-center tracking-wide">
          Arrastra las actividades para reordenarlas. El orden se guarda solo.
        </p>
      )}
    </div>
  );
}

/** Fila de actividad (modo lectura). */
function ActivityRow({
  activity,
  onEdit,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  isDragging,
  isDragOver,
}: {
  activity: Activity;
  onEdit: () => void;
  onDelete: () => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  isDragging: boolean;
  isDragOver: boolean;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`chronos-border rounded-xl p-4 flex items-center gap-3 sm:gap-4 transition-all duration-200 ${
        isDragging ? 'opacity-40' : ''
      } ${isDragOver ? 'chronos-border-active chronos-glow' : ''}`}
    >
      {/* Handle de arrastre */}
      <div className="shrink-0 text-slate-600 cursor-grab active:cursor-grabbing touch-none">
        <GripVertical size={18} />
      </div>

      {/* Info principal */}
      <div className="flex-1 min-w-0">
        <div className="text-base font-medium text-slate-100 truncate">
          {activity.name}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-slate-500">
          <span className="tabular-nums">
            Objetivo: {secondsToMinutes(activity.daily_goal_seconds)} min
          </span>
          {activity.pomodoro_enabled ? (
            <span className="flex items-center gap-1 text-[rgb(var(--accent-soft))]">
              <Timer size={12} />
              {secondsToMinutes(activity.work_seconds)}/
              {secondsToMinutes(activity.break_seconds)} min
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <Coffee size={12} /> Cronómetro
            </span>
          )}
        </div>
      </div>

      {/* Acciones */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onEdit}
          className="p-2.5 rounded-md border border-white/10 text-slate-400 hover:text-slate-200 hover:border-white/20 transition-all duration-200 min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Editar actividad"
        >
          <Pencil size={16} />
        </button>
        {confirmDelete ? (
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                setConfirmDelete(false);
                onDelete();
              }}
              className="p-2.5 rounded-md border border-red-500/40 text-red-300 hover:bg-red-500/10 transition-all duration-200 min-w-[44px] min-h-[44px] flex items-center justify-center"
              aria-label="Confirmar eliminación"
            >
              <Check size={16} />
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className="p-2.5 rounded-md border border-white/10 text-slate-400 hover:text-slate-200 transition-all duration-200 min-w-[44px] min-h-[44px] flex items-center justify-center"
              aria-label="Cancelar eliminación"
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmDelete(true)}
            className="p-2.5 rounded-md border border-white/10 text-slate-400 hover:text-red-300 hover:border-red-500/30 transition-all duration-200 min-w-[44px] min-h-[44px] flex items-center justify-center"
            aria-label="Eliminar actividad"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

/** Formulario de creación/edición de actividad. */
interface ActivityFormValues {
  name: string;
  daily_goal_seconds: number;
  pomodoro_enabled: boolean;
  work_seconds: number;
  break_seconds: number;
}

function ActivityForm({
  activity,
  onSave,
  onCancel,
}: {
  activity?: Activity;
  onSave: (values: ActivityFormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(activity?.name ?? '');
  const [goalMinutes, setGoalMinutes] = useState(
    activity ? secondsToMinutes(activity.daily_goal_seconds) : 120
  );
  const [pomodoro, setPomodoro] = useState(activity?.pomodoro_enabled ?? false);
  const [workMinutes, setWorkMinutes] = useState(
    activity ? secondsToMinutes(activity.work_seconds) : 25
  );
  const [breakMinutes, setBreakMinutes] = useState(
    activity ? secondsToMinutes(activity.break_seconds) : 5
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        daily_goal_seconds: minutesToSeconds(goalMinutes),
        pomodoro_enabled: pomodoro,
        work_seconds: minutesToSeconds(workMinutes),
        break_seconds: minutesToSeconds(breakMinutes),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="chronos-border-active rounded-xl p-5 space-y-4 animate-fade-in">
      {/* Nombre */}
      <Field label="Nombre">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Desarrollo"
          autoFocus
          className="w-full bg-black/40 border border-white/10 rounded-md px-3 py-2 text-slate-100 text-base sm:text-sm focus:border-[rgb(var(--accent)/0.5)] focus:outline-none transition-colors min-h-[44px]"
        />
      </Field>

      {/* Objetivo diario */}
      <Field label="Objetivo diario (minutos)">
        <NumberInput
          value={goalMinutes}
          onChange={setGoalMinutes}
          min={1}
          step={5}
        />
      </Field>

      {/* Toggle Pomodoro */}
      <div className="flex items-center justify-between gap-4 py-1">
        <span className="text-sm text-slate-400 tracking-wide">
          Usar Pomodoro
        </span>
        <button
          onClick={() => setPomodoro((v) => !v)}
          className={`relative w-14 h-9 rounded-full transition-all duration-200 border touch-manipulation ${
            pomodoro
              ? 'border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.2)]'
              : 'border-white/10 bg-white/[0.04]'
          }`}
          aria-label="Activar o desactivar Pomodoro"
        >
          <span
            className={`absolute top-1 w-7 h-7 rounded-full transition-all duration-200 ${
              pomodoro
                ? 'left-7 bg-[rgb(var(--accent-soft))] chronos-glow'
                : 'left-1 bg-slate-500'
            }`}
          />
        </button>
      </div>

      {/* Tiempos de trabajo y descanso (solo si Pomodoro activo) */}
      {pomodoro && (
        <div className="grid grid-cols-2 gap-4 animate-fade-in">
          <Field label="Trabajo (minutos)">
            <NumberInput
              value={workMinutes}
              onChange={setWorkMinutes}
              min={1}
              step={5}
            />
          </Field>
          <Field label="Descanso (minutos)">
            <NumberInput
              value={breakMinutes}
              onChange={setBreakMinutes}
              min={1}
              step={1}
            />
          </Field>
        </div>
      )}

      {/* Botones */}
      <div className="flex gap-3 pt-2">
        <HudButton fullWidth onClick={() => void handleSave()} disabled={saving || !name.trim()}>
          <Check size={16} />
          {activity ? 'Guardar' : 'Crear'}
        </HudButton>
        <HudButton variant="ghost" onClick={onCancel}>
          <X size={16} />
          Cancelar
        </HudButton>
      </div>
    </div>
  );
}

/** Etiqueta de campo de formulario. */
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[10px] tracking-widest uppercase text-slate-500">
        {label}
      </span>
      {children}
    </label>
  );
}

/** Input numérico con estilo HUD. */
function NumberInput({
  value,
  onChange,
  min = 0,
  step = 1,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  step?: number;
}) {
  return (
      <input
      type="number"
      value={value}
      min={min}
      step={step}
      onChange={(e) => onChange(Math.max(min, Number(e.target.value) || min))}
      className="w-full bg-black/40 border border-white/10 rounded-md px-3 py-2 text-slate-100 text-base sm:text-sm tabular-nums focus:border-[rgb(var(--accent)/0.5)] focus:outline-none transition-colors min-h-[44px]"
    />
  );
}
