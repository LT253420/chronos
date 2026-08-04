/*
# Chronos — Cross-device chronometer sync

1. Modified Tables
- `active_session`: added `accumulated_worked_seconds` (integer, NOT NULL, default 0).
  Stores the total worked seconds accumulated BEFORE the current running segment.
  Combined with `session_started_at`, this lets any device reconstruct the exact
  elapsed time without writing every second to the database.

2. Security
- No changes to RLS policies. The table already has anon+authenticated CRUD
  policies from the original migration.

3. Notes
- This is purely additive (ALTER TABLE ADD COLUMN). No data is lost.
- `accumulated_worked_seconds` defaults to 0, so existing sessions remain valid.
- On every state transition (start, pause, resume, phase change, finish), the
  engine writes the current accumulated worked seconds. Each client then
  computes: worked = accumulated_worked_seconds + (now - session_started_at)
  when the session is in 'working' state, or just accumulated_worked_seconds
  when paused/break/completed.
*/

ALTER TABLE active_session
  ADD COLUMN IF NOT EXISTS accumulated_worked_seconds integer NOT NULL DEFAULT 0;
