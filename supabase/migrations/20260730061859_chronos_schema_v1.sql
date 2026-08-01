/*
# Chronos v1.0 — Esquema de base de datos

Chronos es un Sistema Operativo Personal para la administración del tiempo.
Esta migración crea todas las tablas necesarias para que la aplicación
recuerde absolutamente todo entre sesiones, dispositivos y reinicios.

1. Tablas nuevas
- `activities`: las actividades que el usuario crea (WhatsApp, Desarrollo, Estudio, etc.).
  - id (uuid, pk)
  - name (text): nombre de la actividad
  - daily_goal_seconds (int): objetivo diario en segundos (tiempo de trabajo real)
  - pomodoro_enabled (bool): si usa ciclos trabajo/descanso o solo cronómetro
  - work_seconds (int): duración del bloque de trabajo
  - break_seconds (int): duración del bloque de descanso
  - sort_order (int): orden manual elegido por el usuario
  - created_at (timestamptz)
- `progress`: tiempo registrado por actividad y por día.
  - id (uuid, pk)
  - activity_id (uuid, fk -> activities)
  - day (date): el día al que pertenece el progreso
  - completed_seconds (int): tiempo de trabajo real registrado ese día
  - restricción única (activity_id, day)
- `active_session`: la sesión de trabajo en curso (una sola fila conceptual).
  - id (uuid, pk, fijo desde la app)
  - activity_id (uuid, fk -> activities, nullable)
  - state (text): 'working' | 'break' | 'paused' | 'completed' | 'idle'
  - pomodoro_phase (text): 'work' | 'break' | null
  - phase_remaining_seconds (int): tiempo restante de la fase actual
  - session_started_at (timestamptz)
  - updated_at (timestamptz)
- `day_state`: estado del día actual (una sola fila conceptual).
  - id (uuid, pk, fijo desde la app)
  - today (date): la fecha que Chronos considera "hoy"
  - last_sync (timestamptz): última sincronización, para calcular tiempo transcurrido
- `history`: historial diario archivado (una fila por día completado).
  - id (uuid, pk)
  - day (date, única)
  - registered_seconds (int): tiempo registrado
  - unregistered_seconds (int): tiempo sin registrar
  - committed_seconds (int): tiempo comprometido
  - available_seconds (int): tiempo disponible final
  - completed_activities (int): actividades completadas ese día
  - activity_breakdown (jsonb): { activityId: segundos } tiempo por actividad
  - created_at (timestamptz)

2. Seguridad
- RLS habilitado en todas las tablas.
- Aplicación de único usuario (sin pantalla de login): las políticas permiten
  CRUD completo a los roles anon y authenticated, porque los datos son
  intencionalmente compartidos entre los dispositivos del mismo usuario.
- Esto permite que la app funcione inmediatamente al abrirla (sin onboarding)
  y que los datos se sincronicen entre dispositivos a través de la base de datos.

3. Notas
- Los IDs fijos para active_session y day_state se manejan desde la aplicación
  mediante upsert, para mantener una única fila por concepto.
- El tiempo se guarda en segundos (enteros) para evitar problemas de precisión.
- Al eliminar una actividad, su progreso se elimina en cascada; el historial
  (jsonb) conserva los segundos para estadísticas históricas.
- Las columnas se llaman `day` (no `date`) para evitar conflictos con la
  función reservada `CURRENT_DATE` de PostgreSQL.
*/

CREATE TABLE IF NOT EXISTS activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  daily_goal_seconds integer NOT NULL DEFAULT 7200,
  pomodoro_enabled boolean NOT NULL DEFAULT false,
  work_seconds integer NOT NULL DEFAULT 1500,
  break_seconds integer NOT NULL DEFAULT 300,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id uuid NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT CURRENT_DATE,
  completed_seconds integer NOT NULL DEFAULT 0,
  UNIQUE (activity_id, day)
);

CREATE TABLE IF NOT EXISTS active_session (
  id uuid PRIMARY KEY,
  activity_id uuid REFERENCES activities(id) ON DELETE SET NULL,
  state text NOT NULL DEFAULT 'idle',
  pomodoro_phase text,
  phase_remaining_seconds integer NOT NULL DEFAULT 0,
  session_started_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS day_state (
  id uuid PRIMARY KEY,
  today date NOT NULL DEFAULT CURRENT_DATE,
  last_sync timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day date UNIQUE NOT NULL,
  registered_seconds integer NOT NULL DEFAULT 0,
  unregistered_seconds integer NOT NULL DEFAULT 0,
  committed_seconds integer NOT NULL DEFAULT 0,
  available_seconds integer NOT NULL DEFAULT 0,
  completed_activities integer NOT NULL DEFAULT 0,
  activity_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Índices para consultas frecuentes
CREATE INDEX IF NOT EXISTS idx_progress_activity_day ON progress(activity_id, day);
CREATE INDEX IF NOT EXISTS idx_progress_day ON progress(day);
CREATE INDEX IF NOT EXISTS idx_activities_sort_order ON activities(sort_order);
CREATE INDEX IF NOT EXISTS idx_history_day ON history(day);

-- ===== RLS: habilitar en todas las tablas =====
ALTER TABLE activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE active_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE day_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE history ENABLE ROW LEVEL SECURITY;

-- ===== activities: CRUD completo para anon + authenticated (único usuario) =====
DROP POLICY IF EXISTS "anon_select_activities" ON activities;
CREATE POLICY "anon_select_activities" ON activities FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_activities" ON activities;
CREATE POLICY "anon_insert_activities" ON activities FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_activities" ON activities;
CREATE POLICY "anon_update_activities" ON activities FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_activities" ON activities;
CREATE POLICY "anon_delete_activities" ON activities FOR DELETE
  TO anon, authenticated USING (true);

-- ===== progress =====
DROP POLICY IF EXISTS "anon_select_progress" ON progress;
CREATE POLICY "anon_select_progress" ON progress FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_progress" ON progress;
CREATE POLICY "anon_insert_progress" ON progress FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_progress" ON progress;
CREATE POLICY "anon_update_progress" ON progress FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_progress" ON progress;
CREATE POLICY "anon_delete_progress" ON progress FOR DELETE
  TO anon, authenticated USING (true);

-- ===== active_session =====
DROP POLICY IF EXISTS "anon_select_active_session" ON active_session;
CREATE POLICY "anon_select_active_session" ON active_session FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_active_session" ON active_session;
CREATE POLICY "anon_insert_active_session" ON active_session FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_active_session" ON active_session;
CREATE POLICY "anon_update_active_session" ON active_session FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_active_session" ON active_session;
CREATE POLICY "anon_delete_active_session" ON active_session FOR DELETE
  TO anon, authenticated USING (true);

-- ===== day_state =====
DROP POLICY IF EXISTS "anon_select_day_state" ON day_state;
CREATE POLICY "anon_select_day_state" ON day_state FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_day_state" ON day_state;
CREATE POLICY "anon_insert_day_state" ON day_state FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_day_state" ON day_state;
CREATE POLICY "anon_update_day_state" ON day_state FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_day_state" ON day_state;
CREATE POLICY "anon_delete_day_state" ON day_state FOR DELETE
  TO anon, authenticated USING (true);

-- ===== history =====
DROP POLICY IF EXISTS "anon_select_history" ON history;
CREATE POLICY "anon_select_history" ON history FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_history" ON history;
CREATE POLICY "anon_insert_history" ON history FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_history" ON history;
CREATE POLICY "anon_update_history" ON history FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_history" ON history;
CREATE POLICY "anon_delete_history" ON history FOR DELETE
  TO anon, authenticated USING (true);
