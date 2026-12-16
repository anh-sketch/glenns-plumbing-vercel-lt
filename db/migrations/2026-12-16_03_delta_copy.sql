-- Copy what the old Glenn's project has and schema glenns on the iHousing
-- project does not (rows written between 02 and the Vercel env switch), and
-- list what differs. Runbook: docs/RUNBOOK-db-move.md, steps 10, 11 and 13.
--
-- Run on the TARGET project (iHousing), in the SQL editor, as the editor's
-- `postgres`, AFTER production is redeployed on the new DATABASE_URL.
-- It only READS the old project; it writes only to glenns.* on this project.
--
-- Rule: it only ADDS rows that are missing here. It never changes or deletes
-- a row that already exists here, because after the switch the new site (or
-- the growth agent, once repointed) may have changed it. Anything that exists
-- on both sides but differs is LISTED (ids / keys / usernames only, never
-- values) for Anh to look at. So any re-run, at any later time, is safe.
--
-- Two placeholders, filled in the editor only (never saved):
-- - <GLENNS_SOURCE_CONN>  same Session pooler URI as in 02.
-- - <CUTOFF_UTC>          copy_started_at from 02's result, e.g.
--                         2026-12-17 15:04:11+00. Used ONLY for
--                         analytics_events (the script reads from 10 minutes
--                         before it). Every other table is compared in full.
--
-- Per table:
-- - admin_users, admin_settings, leads, lead_events, workers: every source
--   row whose key (username / key / id) is not here is inserted as is.
-- - agent_memory: every source row whose id is not here is inserted with its
--   id; a row here with the same id and created_at but an older updated_at
--   is reported as "older here", one with the same id but another
--   created_at as "id clash". Neither is touched. Then its identity
--   sequence moves forward past max(id) (never back).
-- - analytics_events: source rows created from <CUTOFF_UTC> - 10 min that are
--   not here yet (same session_id, event, created_at) get NEW ids from this
--   side's sequence, which is left alone (the live site uses it).
--
-- The last rows of the result, "only in old project", must all read "-"
-- before the old project is deleted (runbook step 13).

DROP TABLE IF EXISTS pg_temp._glenns_cut, pg_temp._glenns_had_dblink, pg_temp._glenns_delta,
  pg_temp._src_admin_users, pg_temp._src_admin_settings, pg_temp._src_leads, pg_temp._src_lead_events,
  pg_temp._src_workers, pg_temp._src_analytics, pg_temp._src_agent_memory;

BEGIN;

DO $$
BEGIN
  IF NOT (SELECT rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'Run this as the SQL editor''s postgres (needs BYPASSRLS). Nothing was copied.';
  END IF;
END
$$;

-- 10 minutes of overlap: an event written by a transaction still open when
-- 02 took its snapshot carries a time just before <CUTOFF_UTC>. Overlap rows
-- are skipped by the de-dup, never doubled.
CREATE TEMP TABLE _glenns_cut AS SELECT '<CUTOFF_UTC>'::timestamptz - interval '10 minutes' AS cutoff;

CREATE TEMP TABLE _glenns_had_dblink AS
  SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'dblink') AS had;

CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA extensions;

SELECT extensions.dblink_connect('glenns_src', '<GLENNS_SOURCE_CONN>');
-- One read-only snapshot of the old project for every read below.
SELECT extensions.dblink_exec('glenns_src', 'begin isolation level repeatable read read only');

-- ---------------------------------------------------------------------------
-- Read the old project once, into temp tables.
CREATE TEMP TABLE _src_admin_users AS
  SELECT * FROM extensions.dblink('glenns_src',
    'select id, username, "passwordHash", "createdAt" from public.admin_users')
    AS s(id uuid, username text, "passwordHash" text, "createdAt" timestamptz);

CREATE TEMP TABLE _src_admin_settings AS
  SELECT * FROM extensions.dblink('glenns_src', 'select key, value from public.admin_settings')
    AS s(key text, value text);

CREATE TEMP TABLE _src_leads AS
  SELECT * FROM extensions.dblink('glenns_src',
    'select id, phone, name, email, address, service, "serviceSlug", message, source,
            status, notes, "createdAt", "respondedAt", "closedAt", "smsConsent", "smsConsentAt"
       from public.leads')
    AS s(id uuid, phone text, name text, email text, address text, service text, "serviceSlug" text,
         message text, source text, status text, notes text, "createdAt" timestamptz,
         "respondedAt" timestamptz, "closedAt" timestamptz, "smsConsent" boolean, "smsConsentAt" timestamptz);

CREATE TEMP TABLE _src_lead_events AS
  SELECT * FROM extensions.dblink('glenns_src',
    'select id, "leadId", "fromStatus", "toStatus", note, "createdAt" from public.lead_events')
    AS s(id uuid, "leadId" uuid, "fromStatus" text, "toStatus" text, note text, "createdAt" timestamptz);

CREATE TEMP TABLE _src_workers AS
  SELECT * FROM extensions.dblink('glenns_src',
    'select id, name, phone, email, job, "createdAt" from public.workers')
    AS s(id uuid, name text, phone text, email text, job text, "createdAt" timestamptz);

CREATE TEMP TABLE _src_analytics AS
  SELECT * FROM extensions.dblink('glenns_src', format(
    'select event, session_id, path, service_slug, referrer,
            utm_source, utm_medium, utm_campaign, device, meta, created_at
       from public.analytics_events where created_at >= %L order by id',
    (SELECT cutoff FROM _glenns_cut)))
    AS s(event text, session_id uuid, path text, service_slug text, referrer text,
         utm_source text, utm_medium text, utm_campaign text, device text, meta jsonb, created_at timestamptz);

CREATE TEMP TABLE _src_agent_memory AS
  SELECT * FROM extensions.dblink('glenns_src',
    'select id, site, kind, title, status, body, created_at, updated_at from public.agent_memory')
    AS s(id bigint, site text, kind text, title text, status text, body jsonb,
         created_at timestamptz, updated_at timestamptz);

SELECT extensions.dblink_exec('glenns_src', 'commit');
SELECT extensions.dblink_disconnect('glenns_src');

CREATE TEMP TABLE _glenns_delta (tbl text, n bigint, note text);

-- ---------------------------------------------------------------------------
-- Add what is missing here. ON CONFLICT DO NOTHING: an existing row is never
-- changed.
WITH ins AS (
  INSERT INTO glenns.admin_users (id, username, "passwordHash", "createdAt")
  SELECT * FROM _src_admin_users
  ON CONFLICT DO NOTHING
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'admin_users', count(*), 'added (missing here)' FROM ins;

WITH ins AS (
  INSERT INTO glenns.admin_settings (key, value)
  SELECT * FROM _src_admin_settings
  ON CONFLICT DO NOTHING
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'admin_settings', count(*), 'added (missing here)' FROM ins;

WITH ins AS (
  INSERT INTO glenns.leads (id, phone, name, email, address, service, "serviceSlug", message, source,
                            status, notes, "createdAt", "respondedAt", "closedAt", "smsConsent", "smsConsentAt")
  SELECT * FROM _src_leads
  ON CONFLICT DO NOTHING
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'leads', count(*), 'added (missing here)' FROM ins;

-- After leads (FK).
WITH ins AS (
  INSERT INTO glenns.lead_events (id, "leadId", "fromStatus", "toStatus", note, "createdAt")
  SELECT * FROM _src_lead_events
  ON CONFLICT DO NOTHING
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'lead_events', count(*), 'added (missing here)' FROM ins;

WITH ins AS (
  INSERT INTO glenns.workers (id, name, phone, email, job, "createdAt")
  SELECT * FROM _src_workers
  ON CONFLICT DO NOTHING
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'workers', count(*), 'added (missing here)' FROM ins;

WITH ins AS (
  INSERT INTO glenns.analytics_events (event, session_id, path, service_slug, referrer,
                                       utm_source, utm_medium, utm_campaign, device, meta, created_at)
  SELECT src.* FROM _src_analytics src
  WHERE NOT EXISTS (SELECT 1 FROM glenns.analytics_events t
                    WHERE t.session_id = src.session_id AND t.event = src.event
                      AND t.created_at = src.created_at)
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'analytics_events', count(*), 'added since cutoff, new ids' FROM ins;

WITH ins AS (
  INSERT INTO glenns.agent_memory (id, site, kind, title, status, body, created_at, updated_at)
  OVERRIDING SYSTEM VALUE
  SELECT * FROM _src_agent_memory
  ON CONFLICT DO NOTHING
  RETURNING 1
)
INSERT INTO _glenns_delta SELECT 'agent_memory', count(*), 'added (missing here)' FROM ins;

-- agent_memory ids are moving forward only (rows above kept their old ids).
SELECT pg_catalog.setval(pg_catalog.pg_get_serial_sequence('glenns.agent_memory', 'id'),
         GREATEST((SELECT max(id) FROM glenns.agent_memory),
                  (SELECT last_value FROM glenns.agent_memory_id_seq)), true)
WHERE EXISTS (SELECT 1 FROM glenns.agent_memory);

-- ---------------------------------------------------------------------------
-- Report: on both sides but different (ids / keys / usernames only).
INSERT INTO _glenns_delta
SELECT 'admin_users', count(*), 'differs (password changed on one side): ' || coalesce(string_agg(t.username, ', '), '-')
FROM _src_admin_users s JOIN glenns.admin_users t USING (username)
WHERE t."passwordHash" IS DISTINCT FROM s."passwordHash";

INSERT INTO _glenns_delta
SELECT 'admin_settings', count(*), 'differs: ' || coalesce(string_agg(t.key, ', '), '-')
FROM _src_admin_settings s JOIN glenns.admin_settings t USING (key)
WHERE t.value IS DISTINCT FROM s.value;

INSERT INTO _glenns_delta
SELECT 'leads', count(*), 'differs: ' || coalesce(string_agg(t.id::text, ', '), '-')
FROM _src_leads s JOIN glenns.leads t USING (id)
WHERE (t.status, t.notes, t."respondedAt", t."closedAt")
      IS DISTINCT FROM (s.status, s.notes, s."respondedAt", s."closedAt");

INSERT INTO _glenns_delta
SELECT 'workers', count(*), 'differs: ' || coalesce(string_agg(t.id::text, ', '), '-')
FROM _src_workers s JOIN glenns.workers t USING (id)
WHERE (t.name, t.phone, t.email, t.job) IS DISTINCT FROM (s.name, s.phone, s.email, s.job);

INSERT INTO _glenns_delta
SELECT 'workers', count(*), 'only here (deleted in old admin, or added here): ' || coalesce(string_agg(t.id::text, ', '), '-')
FROM glenns.workers t
WHERE NOT EXISTS (SELECT 1 FROM _src_workers s WHERE s.id = t.id);

INSERT INTO _glenns_delta
SELECT 'agent_memory', count(*), 'older here (same row, newer in old project): ' || coalesce(string_agg(t.id::text, ', '), '-')
FROM _src_agent_memory s JOIN glenns.agent_memory t USING (id)
WHERE t.created_at = s.created_at AND t.updated_at < s.updated_at;

INSERT INTO _glenns_delta
SELECT 'agent_memory', count(*), 'id clash (different rows, same id): ' || coalesce(string_agg(t.id::text, ', '), '-')
FROM _src_agent_memory s JOIN glenns.agent_memory t USING (id)
WHERE t.created_at IS DISTINCT FROM s.created_at;

-- Report: in the old project and still missing here. All must be "-" before
-- the old project is deleted.
INSERT INTO _glenns_delta
SELECT 'zz check', count(*), 'leads only in old project: ' || coalesce(string_agg(s.id::text, ', '), '-')
FROM _src_leads s WHERE NOT EXISTS (SELECT 1 FROM glenns.leads t WHERE t.id = s.id);

INSERT INTO _glenns_delta
SELECT 'zz check', count(*), 'lead_events only in old project: ' || coalesce(string_agg(s.id::text, ', '), '-')
FROM _src_lead_events s WHERE NOT EXISTS (SELECT 1 FROM glenns.lead_events t WHERE t.id = s.id);

INSERT INTO _glenns_delta
SELECT 'zz check', count(*), 'workers only in old project: ' || coalesce(string_agg(s.id::text, ', '), '-')
FROM _src_workers s WHERE NOT EXISTS (SELECT 1 FROM glenns.workers t WHERE t.id = s.id);

INSERT INTO _glenns_delta
SELECT 'zz check', count(*), 'agent_memory only in old project (incl. id clash): ' || coalesce(string_agg(s.id::text, ', '), '-')
FROM _src_agent_memory s
WHERE NOT EXISTS (SELECT 1 FROM glenns.agent_memory t WHERE t.id = s.id AND t.created_at = s.created_at);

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
