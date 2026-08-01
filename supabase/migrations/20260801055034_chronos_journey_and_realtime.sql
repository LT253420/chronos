/*
# Chronos v1.1 — Jornada + Sincronización en tiempo real

1. Cambios de esquema
- `day_state`: nueva columna `journey_started_at` (timestamptz, nullable).
  Marca el momento exacto en que el usuario presionó "COMENZAR JORNADA".
  Es NULL mientras la jornada del día actual no haya iniciado.
  Se reinicia a NULL automáticamente en cada cambio de día (00:00).
  Mientras sea NULL, NO corre el tiempo sin registrar, ni el tiempo
  disponible, ni el seguimiento de actividades.

2. Sincronización en tiempo real (Supabase Realtime)
- Se agregan TODAS las tablas de Chronos a la publicación `supabase_realtime`
  para que los cambios se propaguen en vivo a todos los dispositivos
  (PC, Android, iPhone) sin necesidad de recargar la página.
  Esto mantiene `active_session`, `day_state`, `progress`, `activities` e
  `history` sincronizados entre dispositivos en tiempo real.

3. Seguridad
- Sin cambios en RLS. Las políticas existentes (anon + authenticated, CRUD
  completo en todas las tablas) permiten que todos los dispositivos del
  mismo usuario lean y escriban los mismos datos y reciban los cambios por
  Realtime.

4. Notas
- No se eliminan ni renombran columnas; `journey_started_at` es nullable para
  no afectar las filas existentes.
- Al desplegar esta versión, `journey_started_at` arranca en NULL, por lo que
  el usuario deberá presionar "COMENZAR JORNADA" la primera vez que abra
  Chronos tras la actualización (comportamiento esperado del nuevo concepto).
- La adición a la publicación se hace de forma idempotente (solo si la tabla
  no estaba ya publicada).
*/

-- ===== Nueva columna: journey_started_at en day_state =====
ALTER TABLE day_state
  ADD COLUMN IF NOT EXISTS journey_started_at timestamptz;

-- ===== Realtime: publicar todas las tablas (idempotente) =====
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'activities'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE activities;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'progress'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE progress;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'active_session'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE active_session;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'day_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE day_state;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'history'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE history;
  END IF;
END $$;
