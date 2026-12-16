-- Copy the rows the old Glenn's project received between 02 and the Vercel
-- env switch into schema glenns on the iHousing project. Runbook:
-- docs/RUNBOOK-db-move.md, step 9.
--
-- Run on the TARGET project (iHousing), in the SQL editor, as the editor's
-- `postgres`, right AFTER production is redeployed on the new DATABASE_URL.
-- It only READS the old project; it writes only to glenns.* on this project.
-- Running it twice is harmless.
--
-- Two placeholders, filled in the editor only (never saved):
-- - <GLENNS_SOURCE_CONN>  same Session pooler URI as in 02.
-- - <CUTOFF_UTC>          copy_started_at from 02's result, e.g.
--                         2026-12-17 15:04:11+00 (the script itself reads
--                         from 10 minutes before it: overlap is skipped,
--                         never doubled).
--
-- Per table:
-- - leads, lead_events, workers: rows created at/after the cutoff, inserted
--   by id; an id already here is skipped (lead_events after leads: FK).
-- - admin_settings: every row, upsert on key (value from the old project).
-- - admin_users: every row, upsert on username (hash from the old project).
-- - analytics_events: rows created at/after the cutoff that are not here
--   yet (same session_id, event, created_at). They get NEW ids here: the
--   old ids after 02's max may already be taken by events the site wrote
--   here since the switch.
-- - agent_memory: rows updated at/after the cutoff, upsert on id (nothing
--   writes glenns.agent_memory until the growth agent is pointed here).
-- Then agent_memory's identity sequence moves forward past max(id) (never
-- back); analytics_events' sequence is left alone (the live site uses it).
--
-- Not copied automatically: an EDIT made in the old /admin after 02 to a lead
-- or worker that already existed (status, notes, phone...). The result lists
-- those ids under "differs" so Anh can look at them in both admins; this
-- script never overwrites a row the new site may already have changed.

DROP TABLE IF EXISTS pg_temp._glenns_cut, pg_temp._glenns_had_dblink, pg_temp._glenns_delta;

BEGIN;

DO $$
BEGIN
  IF NOT (SELECT rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'Run this as the SQL editor''s postgres (needs BYPASSRLS). Nothing was copied.';
  END IF;
END
$$;

-- 10 minutes of overlap: a row written by a transaction still open when 02
-- took its snapshot carries a time just before <CUTOFF_UTC>. Overlap rows
-- are skipped (ids / analytics de-dup), never doubled.
CREATE TEMP TABLE _glenns_cut AS SELECT '<CUTOFF_UTC>'::timestamptz - interval '10 minutes' AS cutoff;

CREATE TEMP TABLE _glenns_had_dblink AS
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'dblink') AS had;

CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA extensions;

SELECT extensions.dblink_connect('glenns_src', '<GLENNS_SOURCE_CONN>');
-- One read-only snapshot of the old project for every read below.
SELECT extensions.dblink_exec('glenns_src', 'begin isolation level repeatable read read only');

CREATE TEMP TABLE _glenns_delta (tbl text, inserted_or_updated bigint, note text);

-- admin_users: upsert on username.
WITH ins AS (
  INSERT INTO glenns.admin_users (id, username, "passwordHash", "createdAt")
  SELECT * FROM extensions.dblink('glenns_src',
    'select id, username, "passwordHash", "createdAt" from public.admin_users')
    AS s(id uuid, username text, "passwordHash" text, "createdAt" timestamptz)
  ON CONFLICT (username) DO UPDATE SET "passwordHash" = EXCLUDED."passwordHash"
    WHERE glenns.admin_users."passwordHash" IS DISTINCT FROM EXCLUDED."passwordHash"
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'admin_users', count(*), 'upsert on username' FROM ins;

-- admin_settings: upsert on key.
WITH ins AS (
  INSERT INTO glenns.admin_settings (key, value)
  SELECT * FROM extensions.dblink('glenns_src', 'select key, value from public.admin_settings')
    AS s(key text, value text)
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
    WHERE glenns.admin_settings.value IS DISTINCT FROM EXCLUDED.value
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'admin_settings', count(*), 'upsert on key' FROM ins;

-- leads created at/after the cutoff.
WITH ins AS (
  INSERT INTO glenns.leads (id, phone, name, email, address, service, "serviceSlug", message, source,
                            status, notes, "createdAt", "respondedAt", "closedAt", "smsConsent", "smsConsentAt")
  SELECT * FROM extensions.dblink('glenns_src', format(
    'select id, phone, name, email, address, service, "serviceSlug", message, source,
            status, notes, "createdAt", "respondedAt", "closedAt", "smsConsent", "smsConsentAt"
       from public.leads where "createdAt" >= %L', (SELECT cutoff FROM _glenns_cut)))
    AS s(id uuid, phone text, name text, email text, address text, service text, "serviceSlug" text,
         message text, source text, status text, notes text, "createdAt" timestamptz,
         "respondedAt" timestamptz, "closedAt" timestamptz, "smsConsent" boolean, "smsConsentAt" timestamptz)
  ON CONFLICT (id) DO NOTHING
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'leads', count(*), 'new since cutoff' FROM ins;

-- lead_events created at/after the cutoff (after leads: FK).
WITH ins AS (
  INSERT INTO glenns.lead_events (id, "leadId", "fromStatus", "toStatus", note, "createdAt")
  SELECT * FROM extensions.dblink('glenns_src', format(
    'select id, "leadId", "fromStatus", "toStatus", note, "createdAt"
       from public.lead_events where "createdAt" >= %L', (SELECT cutoff FROM _glenns_cut)))
    AS s(id uuid, "leadId" uuid, "fromStatus" text, "toStatus" text, note text, "createdAt" timestamptz)
  ON CONFLICT (id) DO NOTHING
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'lead_events', count(*), 'new since cutoff' FROM ins;

-- workers created at/after the cutoff.
WITH ins AS (
  INSERT INTO glenns.workers (id, name, phone, email, job, "createdAt")
  SELECT * FROM extensions.dblink('glenns_src', format(
    'select id, name, phone, email, job, "createdAt"
       from public.workers where "createdAt" >= %L', (SELECT cutoff FROM _glenns_cut)))
    AS s(id uuid, name text, phone text, email text, job text, "createdAt" timestamptz)
  ON CONFLICT (id) DO NOTHING
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'workers', count(*), 'new since cutoff' FROM ins;

-- analytics_events created at/after the cutoff, new ids here, no doubles.
WITH src AS (
  SELECT * FROM extensions.dblink('glenns_src', format(
    'select event, session_id, path, service_slug, referrer,
            utm_source, utm_medium, utm_campaign, device, meta, created_at
       from public.analytics_events where created_at >= %L order by id',
    (SELECT cutoff FROM _glenns_cut)))
    AS s(event text, session_id uuid, path text, service_slug text, referrer text,
         utm_source text, utm_medium text, utm_campaign text, device text, meta jsonb, created_at timestamptz)
), ins AS (
  INSERT INTO glenns.analytics_events (event, session_id, path, service_slug, referrer,
                                       utm_source, utm_medium, utm_campaign, device, meta, created_at)
  SELECT src.* FROM src
  WHERE NOT EXISTS (SELECT 1 FROM glenns.analytics_events t
                    WHERE t.session_id = src.session_id AND t.event = src.event
                      AND t.created_at = src.created_at)
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'analytics_events', count(*), 'new since cutoff, new ids' FROM ins;

-- agent_memory updated at/after the cutoff, upsert on id.
WITH ins AS (
  INSERT INTO glenns.agent_memory (id, site, kind, title, status, body, created_at, updated_at)
  OVERRIDING SYSTEM VALUE
  SELECT * FROM extensions.dblink('glenns_src', format(
    'select id, site, kind, title, status, body, created_at, updated_at
       from public.agent_memory where updated_at >= %L', (SELECT cutoff FROM _glenns_cut)))
    AS s(id bigint, site text, kind text, title text, status text, body jsonb,
         created_at timestamptz, updated_at timestamptz)
  ON CONFLICT (id) DO UPDATE SET site = EXCLUDED.site, kind = EXCLUDED.kind, title = EXCLUDED.title,
    status = EXCLUDED.status, body = EXCLUDED.body, created_at = EXCLUDED.created_at,
    updated_at = EXCLUDED.updated_at
    WHERE (glenns.agent_memory.site, glenns.agent_memory.kind, glenns.agent_memory.title,
           glenns.agent_memory.status, glenns.agent_memory.body, glenns.agent_memory.created_at,
           glenns.agent_memory.updated_at)
          IS DISTINCT FROM (EXCLUDED.site, EXCLUDED.kind, EXCLUDED.title, EXCLUDED.status,
                            EXCLUDED.body, EXCLUDED.created_at, EXCLUDED.updated_at)
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'agent_memory', count(*), 'upsert on id, updated since cutoff' FROM ins;

-- analytics_events: no sequence change. The site is writing here now, and its
-- rows above took ids from the sequence itself (resetting it could hand out
-- an id an uncommitted insert already holds).
-- agent_memory: rows above kept their old ids; move the sequence FORWARD only.
SELECT pg_catalog.setval(pg_catalog.pg_get_serial_sequence('glenns.agent_memory', 'id'),
         GREATEST((SELECT max(id) FROM glenns.agent_memory),
                  (SELECT last_value FROM glenns.agent_memory_id_seq)), true)
WHERE EXISTS (SELECT 1 FROM glenns.agent_memory);

-- Existing leads / workers whose editable fields differ between the two
-- projects (ids only, no customer data).
INSERT INTO _glenns_delta
SELECT 'leads', count(*), 'differs: ' || coalesce(string_agg(t.id::text, ', '), '-')
FROM extensions.dblink('glenns_src',
  'select id, status, notes, "respondedAt", "closedAt" from public.leads')
  AS s(id uuid, status text, notes text, "respondedAt" timestamptz, "closedAt" timestamptz)
JOIN glenns.leads t USING (id)
WHERE (t.status, t.notes, t."respondedAt", t."closedAt")
      IS DISTINCT FROM (s.status, s.notes, s."respondedAt", s."closedAt");

INSERT INTO _glenns_delta
SELECT 'workers', count(*), 'differs: ' || coalesce(string_agg(t.id::text, ', '), '-')
FROM extensions.dblink('glenns_src', 'select id, name, phone, email, job from public.workers')
  AS s(id uuid, name text, phone text, email text, job text)
JOIN glenns.workers t USING (id)
WHERE (t.name, t.phone, t.email, t.job) IS DISTINCT FROM (s.name, s.phone, s.email, s.job);

INSERT INTO _glenns_delta
SELECT 'workers', count(*), 'only in old project (deleted here?): ' || coalesce(string_agg(s.id::text, ', '), '-')
FROM extensions.dblink('glenns_src', 'select id from public.workers') AS s(id uuid)
WHERE NOT EXISTS (SELECT 1 FROM glenns.workers t WHERE t.id = s.id);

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

-- The editor shows the result of this last statement.
SELECT * FROM _glenns_delta ORDER BY tbl, note;
