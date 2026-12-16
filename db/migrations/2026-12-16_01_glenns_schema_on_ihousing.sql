-- Glenn's Plumbing data moves into its own schema `glenns` on the shared
-- Supabase project (the iHousing project). Runbook: docs/RUNBOOK-db-move.md.
--
-- Run on the TARGET project (iHousing), in the SQL editor, as the editor's
-- `postgres`. Touches only schema glenns and the two glenns_* roles; never
-- public, never auth. Re-running it is harmless (IF NOT EXISTS, guarded role
-- creation, policies dropped and recreated, grants re-asserted).
--
-- Roles:
-- - glenns_owner  NOLOGIN. Owns the schema, every table and both identity
--                 sequences. The editor's postgres may SET ROLE to it.
-- - glenns_app    LOGIN NOINHERIT NOBYPASSRLS. The backend (Vercel) logs in
--                 as this role through the transaction pooler with user
--                 `glenns_app.<IHOUSING_REF>`. Created WITHOUT a password:
--                 Anh sets it in the SQL editor (runbook step 2).
--                 search_path = glenns, so the backend's unqualified table
--                 names resolve here with no code change.
--
-- Tables: the 7 tables of the old project's `public` schema, columns,
-- defaults, constraints, indexes and identity columns copied from its live
-- catalog on 2026-12-16 (db/schema.sql + db/migrations/* do not have
-- analytics_events or agent_memory).
--
-- RLS on every table, one policy per table for glenns_app only. Nothing for
-- anon, authenticated, service_role or PUBLIC.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'glenns_owner') THEN
    CREATE ROLE glenns_owner NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'glenns_app') THEN
    CREATE ROLE glenns_app LOGIN NOINHERIT NOBYPASSRLS;  -- Anh sets the password
  END IF;
END
$$;

-- (BYPASSRLS is never set; changing it needs BYPASSRLS, which Supabase's
-- postgres may not hold, so a re-run only re-asserts the rest.)
ALTER ROLE glenns_owner NOLOGIN;
ALTER ROLE glenns_app LOGIN NOINHERIT;

-- On Supabase the SQL editor's postgres is not a superuser, and on Postgres
-- 16+ creating a role does not let its creator SET ROLE to it.
GRANT glenns_owner TO postgres WITH SET TRUE;

CREATE SCHEMA IF NOT EXISTS glenns AUTHORIZATION glenns_owner;

SET ROLE glenns_owner;

-- ---------------------------------------------------------------------------
-- admin_users: admin login (bcrypt hash, own JWT auth in the backend).
CREATE TABLE IF NOT EXISTS glenns.admin_users (
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  username       text        NOT NULL,
  "passwordHash" text        NOT NULL,
  "createdAt"    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_users_pkey PRIMARY KEY (id),
  CONSTRAINT admin_users_username_key UNIQUE (username)
);

-- leads: one row per quote request.
CREATE TABLE IF NOT EXISTS glenns.leads (
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  phone          text        NOT NULL,
  name           text        NOT NULL,
  email          text,
  address        text,
  service        text        NOT NULL,
  "serviceSlug"  text,
  message        text,
  source         text        NOT NULL,
  status         text        NOT NULL DEFAULT 'NEW'::text,
  notes          text,
  "createdAt"    timestamptz NOT NULL DEFAULT now(),
  "respondedAt"  timestamptz,
  "closedAt"     timestamptz,
  "smsConsent"   boolean     NOT NULL DEFAULT false,
  "smsConsentAt" timestamptz,
  CONSTRAINT leads_pkey PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_leads_phone ON glenns.leads USING btree (phone);
CREATE INDEX IF NOT EXISTS idx_leads_status_created ON glenns.leads USING btree (status, "createdAt");

-- lead_events: status history of a lead.
CREATE TABLE IF NOT EXISTS glenns.lead_events (
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  "leadId"     uuid        NOT NULL,
  "fromStatus" text,
  "toStatus"   text        NOT NULL,
  note         text,
  "createdAt"  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lead_events_pkey PRIMARY KEY (id),
  CONSTRAINT "lead_events_leadId_fkey" FOREIGN KEY ("leadId")
    REFERENCES glenns.leads (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_lead_events_leadid ON glenns.lead_events USING btree ("leadId", "createdAt");

-- admin_settings: key-value settings edited in /admin.
CREATE TABLE IF NOT EXISTS glenns.admin_settings (
  key   text NOT NULL,
  value text,
  CONSTRAINT admin_settings_pkey PRIMARY KEY (key)
);

-- workers: the people a lead can be dispatched to.
CREATE TABLE IF NOT EXISTS glenns.workers (
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  phone       text        NOT NULL,
  email       text,
  job         text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT workers_pkey PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_workers_created ON glenns.workers USING btree ("createdAt");

-- analytics_events: behaviour beacons from POST /api/track.
CREATE TABLE IF NOT EXISTS glenns.analytics_events (
  id           bigint      GENERATED ALWAYS AS IDENTITY,
  event        text        NOT NULL,
  session_id   uuid        NOT NULL,
  path         text,
  service_slug text,
  referrer     text,
  utm_source   text,
  utm_medium   text,
  utm_campaign text,
  device       text,
  meta         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT analytics_events_pkey PRIMARY KEY (id),
  CONSTRAINT analytics_events_event_len CHECK (char_length(event) >= 1 AND char_length(event) <= 64),
  CONSTRAINT analytics_events_meta_size CHECK (pg_column_size(meta) <= 4096),
  CONSTRAINT analytics_events_path_len CHECK (path IS NULL OR char_length(path) <= 512),
  CONSTRAINT analytics_events_ref_len CHECK (referrer IS NULL OR char_length(referrer) <= 1024)
);
CREATE INDEX IF NOT EXISTS analytics_events_created_idx ON glenns.analytics_events USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_event_idx ON glenns.analytics_events USING btree (event, created_at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_service_idx ON glenns.analytics_events USING btree (service_slug, created_at DESC)
  WHERE service_slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_events_session_idx ON glenns.analytics_events USING btree (session_id, created_at);

-- agent_memory: not used by this repo (the growth agent writes it over SQL).
-- Moved as is so nothing is lost when the old project is deleted.
CREATE TABLE IF NOT EXISTS glenns.agent_memory (
  id         bigint      GENERATED ALWAYS AS IDENTITY,
  site       text        NOT NULL DEFAULT 'glenns-plumbing'::text,
  kind       text        NOT NULL,
  title      text,
  status     text,
  body       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_memory_pkey PRIMARY KEY (id),
  CONSTRAINT agent_memory_kind_allowed CHECK (kind = ANY (ARRAY['run_log'::text, 'experiment'::text, 'state'::text, 'note'::text])),
  CONSTRAINT agent_memory_status_allowed CHECK (status IS NULL OR status = ANY (ARRAY['current'::text, 'superseded'::text, 'open'::text, 'won'::text, 'lost'::text, 'inconclusive'::text]))
);
CREATE INDEX IF NOT EXISTS agent_memory_site_kind_idx ON glenns.agent_memory USING btree (site, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS agent_memory_status_idx ON glenns.agent_memory USING btree (kind, status);

-- ---------------------------------------------------------------------------
-- RLS: on for every table, one policy per table for glenns_app only.
-- glenns_owner owns the tables and is not FORCEd, so the copy scripts (run
-- after SET ROLE glenns_owner) are not filtered.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['admin_users', 'leads', 'lead_events', 'admin_settings',
                           'workers', 'analytics_events', 'agent_memory']
  LOOP
    EXECUTE format('ALTER TABLE glenns.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS glenns_app_all ON glenns.%I', t);
    EXECUTE format('CREATE POLICY glenns_app_all ON glenns.%I FOR ALL TO glenns_app '
                   'USING (true) WITH CHECK (true)', t);
  END LOOP;
END
$$;

-- ---------------------------------------------------------------------------
-- Privileges. Start from nothing, then grant glenns_app exactly what the
-- backend uses. Nothing in public is granted to glenns_app.
REVOKE ALL ON SCHEMA glenns FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA glenns FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA glenns FROM PUBLIC;

-- Supabase's API roles get nothing here (they exist on Supabase, maybe not
-- on a local test database).
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA glenns FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA glenns FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA glenns FROM %I', r);
    END IF;
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA glenns TO glenns_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA glenns TO glenns_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA glenns TO glenns_app;

RESET ROLE;

-- Unqualified names in the backend resolve to schema glenns. The pooler keeps
-- one server connection pool per user, so this role default applies there too.
ALTER ROLE glenns_app SET search_path = glenns;
