-- One-time database setup (run as a Postgres superuser). Adjust passwords for your environment.
-- Owner role: owns the schema, runs migrations & seed.
CREATE ROLE batchwise_owner LOGIN PASSWORD 'owner_pw' CREATEDB;
-- Runtime grant role (no login): migrations GRANT table privileges to it.
CREATE ROLE batchwise_runtime NOLOGIN;
-- Application login used by the web app & worker. NOT the owner, NO BYPASSRLS → RLS is enforced.
CREATE ROLE batchwise_app LOGIN PASSWORD 'app_pw' NOSUPERUSER NOBYPASSRLS;
GRANT batchwise_runtime TO batchwise_app;

CREATE DATABASE batchwise OWNER batchwise_owner;
\connect batchwise
ALTER SCHEMA public OWNER TO batchwise_owner;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER DATABASE batchwise SET timezone TO 'UTC';
