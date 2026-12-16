-- Copy every row of the old Glenn's project (public schema) into schema
-- glenns on the iHousing project. Runbook: docs/RUNBOOK-db-move.md, step 5.
--
-- Run on the TARGET project (iHousing), in the SQL editor, as the editor's
-- `postgres`, AFTER 01 and BEFORE the Vercel env switch. It only READS the
-- old project; it writes only to glenns.* on this project.
--
-- Before running, replace the one placeholder below, <GLENNS_SOURCE_CONN>,
-- in the editor only (never save it in a file or the repo): the old project's
-- Session pooler URI = the site's current DATABASE_URL (runbook step 0) with
-- port 6543 changed to 5432 and sslmode=require added, e.g.
--   postgresql://postgres.<GLENNS_REF>:<GLENNS_DB_PASSWORD>@<pooler-host>:5432/postgres?sslmode=require
-- Do NOT reset the old project's database password: the live site uses it.
--
-- What it does, in one transaction (all or nothing), then shows the counts:
-- 1. Refuses to run if any glenns.* table already has rows (no double copy).
-- 2. Installs dblink (only if it was not installed) and opens one connection
--    with one read-only snapshot of the old project.
-- 3. Copies the 7 tables in FK order, keeping ids (identity ids too).
-- 4. Moves both identity sequences past the copied max(id).
-- 5. Closes the connection, drops dblink again if this script installed it.
-- 6. Shows one row per table: source count, target count, match, and the
--    old project's clock when the copy started (copy_started_at). Keep that
--    time: it is the cutoff for 03.
--
-- Why postgres and not SET ROLE glenns_owner: postgres is a member of
-- glenns_owner (01) and on Supabase holds BYPASSRLS, so it can write the
-- tables; dblink stays postgres's own and is never granted to anyone.

-- Leftovers from an earlier run in the same editor session.
DROP TABLE IF EXISTS pg_temp._glenns_had_dblink, pg_temp._glenns_copy, pg_temp._glenns_counts;

BEGIN;

DO $$
BEGIN
  IF NOT (SELECT rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'Run this as the SQL editor''s postgres (needs BYPASSRLS). Nothing was copied.';
  END IF;
  IF EXISTS (SELECT 1 FROM glenns.admin_users) OR EXISTS (SELECT 1 FROM glenns.admin_settings)
     OR EXISTS (SELECT 1 FROM glenns.leads) OR EXISTS (SELECT 1 FROM glenns.lead_events)
     OR EXISTS (SELECT 1 FROM glenns.workers) OR EXISTS (SELECT 1 FROM glenns.analytics_events)
     OR EXISTS (SELECT 1 FROM glenns.agent_memory) THEN
    RAISE EXCEPTION 'glenns.* already has rows: 02 runs once on empty tables. Use 03 for later rows. Nothing was copied.';
  END IF;
END
$$;

CREATE TEMP TABLE _glenns_had_dblink AS
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'dblink') AS had;

CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA extensions;

SELECT extensions.dblink_connect('glenns_src', '<GLENNS_SOURCE_CONN>');

-- Every read below runs in ONE read-only repeatable-read transaction on the
-- old project, so all 7 tables and the counts come from the same snapshot
-- (a lead + its event committed mid-copy are either both in or both out).
-- now() there is that transaction's start: the cutoff for 03.
SELECT extensions.dblink_exec('glenns_src', 'begin isolation level repeatable read read only');

CREATE TEMP TABLE _glenns_copy AS
  SELECT started_at FROM extensions.dblink('glenns_src', 'select now()') AS s(started_at timestamptz);

-- 1. admin_users
INSERT INTO glenns.admin_users (id, username, "passwordHash", "createdAt")
SELECT * FROM extensions.dblink('glenns_src',
  'select id, username, "passwordHash", "createdAt" from public.admin_users')
  AS s(id uuid, username text, "passwordHash" text, "createdAt" timestamptz);

-- 2. admin_settings
INSERT INTO glenns.admin_settings (key, value)
SELECT * FROM extensions.dblink('glenns_src',
  'select key, value from public.admin_settings')
  AS s(key text, value text);

-- 3. leads
INSERT INTO glenns.leads (id, phone, name, email, address, service, "serviceSlug", message, source,
                          status, notes, "createdAt", "respondedAt", "closedAt", "smsConsent", "smsConsentAt")
SELECT * FROM extensions.dblink('glenns_src',
  'select id, phone, name, email, address, service, "serviceSlug", message, source,
          status, notes, "createdAt", "respondedAt", "closedAt", "smsConsent", "smsConsentAt"
     from public.leads')
  AS s(id uuid, phone text, name text, email text, address text, service text, "serviceSlug" text,
       message text, source text, status text, notes text, "createdAt" timestamptz,
       "respondedAt" timestamptz, "closedAt" timestamptz, "smsConsent" boolean, "smsConsentAt" timestamptz);

-- 4. lead_events (after leads: FK)
INSERT INTO glenns.lead_events (id, "leadId", "fromStatus", "toStatus", note, "createdAt")
SELECT * FROM extensions.dblink('glenns_src',
  'select id, "leadId", "fromStatus", "toStatus", note, "createdAt" from public.lead_events')
  AS s(id uuid, "leadId" uuid, "fromStatus" text, "toStatus" text, note text, "createdAt" timestamptz);

-- 5. workers
INSERT INTO glenns.workers (id, name, phone, email, job, "createdAt")
SELECT * FROM extensions.dblink('glenns_src',
  'select id, name, phone, email, job, "createdAt" from public.workers')
  AS s(id uuid, name text, phone text, email text, job text, "createdAt" timestamptz);

-- 6. analytics_events (identity id kept)
INSERT INTO glenns.analytics_events (id, event, session_id, path, service_slug, referrer,
                                     utm_source, utm_medium, utm_campaign, device, meta, created_at)
OVERRIDING SYSTEM VALUE
SELECT * FROM extensions.dblink('glenns_src',
  'select id, event, session_id, path, service_slug, referrer,
          utm_source, utm_medium, utm_campaign, device, meta, created_at
     from public.analytics_events')
  AS s(id bigint, event text, session_id uuid, path text, service_slug text, referrer text,
       utm_source text, utm_medium text, utm_campaign text, device text, meta jsonb, created_at timestamptz);

-- 7. agent_memory (identity id kept)
INSERT INTO glenns.agent_memory (id, site, kind, title, status, body, created_at, updated_at)
OVERRIDING SYSTEM VALUE
SELECT * FROM extensions.dblink('glenns_src',
  'select id, site, kind, title, status, body, created_at, updated_at from public.agent_memory')
  AS s(id bigint, site text, kind text, title text, status text, body jsonb,
       created_at timestamptz, updated_at timestamptz);

-- Identity sequences continue after the copied ids (an empty table starts at 1).
SELECT pg_catalog.setval(pg_catalog.pg_get_serial_sequence('glenns.analytics_events', 'id'),
                         COALESCE((SELECT max(id) FROM glenns.analytics_events), 0) + 1, false);
SELECT pg_catalog.setval(pg_catalog.pg_get_serial_sequence('glenns.agent_memory', 'id'),
                         COALESCE((SELECT max(id) FROM glenns.agent_memory), 0) + 1, false);

-- Counts, side by side.
CREATE TEMP TABLE _glenns_counts AS
WITH src AS (
  SELECT * FROM extensions.dblink('glenns_src',
    'select ''admin_users'', count(*) from public.admin_users
     union all select ''admin_settings'', count(*) from public.admin_settings
     union all select ''leads'', count(*) from public.leads
     union all select ''lead_events'', count(*) from public.lead_events
     union all select ''workers'', count(*) from public.workers
     union all select ''analytics_events'', count(*) from public.analytics_events
     union all select ''agent_memory'', count(*) from public.agent_memory')
    AS s(tbl text, n bigint)
), tgt AS (
  SELECT 'admin_users' AS tbl, count(*) AS n FROM glenns.admin_users
  UNION ALL SELECT 'admin_settings', count(*) FROM glenns.admin_settings
  UNION ALL SELECT 'leads', count(*) FROM glenns.leads
  UNION ALL SELECT 'lead_events', count(*) FROM glenns.lead_events
  UNION ALL SELECT 'workers', count(*) FROM glenns.workers
  UNION ALL SELECT 'analytics_events', count(*) FROM glenns.analytics_events
  UNION ALL SELECT 'agent_memory', count(*) FROM glenns.agent_memory
)
SELECT src.tbl, src.n AS source_rows, tgt.n AS target_rows, src.n = tgt.n AS match,
       (SELECT started_at FROM _glenns_copy) AS copy_started_at
FROM src JOIN tgt USING (tbl);

SELECT extensions.dblink_exec('glenns_src', 'commit');
SELECT extensions.dblink_disconnect('glenns_src');

DO $$
BEGIN
  IF NOT (SELECT had FROM _glenns_had_dblink) THEN
    DROP EXTENSION dblink;
  END IF;
END
$$;

COMMIT;

-- The editor shows the result of this last statement. (The _glenns_* temp
-- tables end with the editor's session.)
SELECT * FROM _glenns_counts ORDER BY tbl;
