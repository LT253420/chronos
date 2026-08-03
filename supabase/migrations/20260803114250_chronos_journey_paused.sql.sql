/*
# Add journey_paused_at column to day_state

1. Modified Tables
- `day_state`: added `journey_paused_at` (timestamptz, nullable) — when non-null,
  the journey is paused. On resume, this column is set back to null and
  `last_sync` is advanced to the resume time so paused time is not counted
  as unregistered time.

2. Security
- No changes to RLS policies. The table already has anon+authenticated CRUD
  policies from the previous migration.

3. Notes
- This is purely additive (ALTER TABLE ADD COLUMN). No data is lost.
- `journey_paused_at` defaults to NULL (journey not paused).
*/

ALTER TABLE day_state
  ADD COLUMN IF NOT EXISTS journey_paused_at timestamptz;
