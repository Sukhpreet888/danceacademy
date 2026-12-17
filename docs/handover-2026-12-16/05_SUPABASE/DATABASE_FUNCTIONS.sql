-- Nexora Tutors (repo: batchwise) — Database functions
-- Generated 2026-12-16 READ-ONLY from a schema-only dump of the local dev database, which is built from
-- prisma/migrations and was verified to match production (Supabase project lqhyqkhlwlsxoazousif,
-- schema `batchwise`): same 22 tables, 242 columns, 34 policies, functions app_user_id/app_platform.
-- `public.` was rewritten to `batchwise.` to match production. Contains NO data and NO secrets.
-- DO NOT run this against the existing production database — it is already in this state.
-- Use only to recreate the schema in a NEW, EMPTY database (see MIGRATION_RUNBOOK in DATABASE_SCHEMA.md).

-- These read per-transaction settings set by src/server/db.ts (withScope / asPlatform):
--   SET LOCAL app.user_id = '<uuid>'   and   SET LOCAL app.platform = 'on'

--
-- Name: app_platform(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION batchwise.app_platform() RETURNS boolean
    LANGUAGE sql STABLE
    AS $$ SELECT coalesce(current_setting('app.platform', true), '') = 'on' $$;

--
-- Name: app_user_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE OR REPLACE FUNCTION batchwise.app_user_id() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
