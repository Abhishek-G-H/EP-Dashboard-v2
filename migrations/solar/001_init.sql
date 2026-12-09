-- Unified solar monitoring: isolated `solar` schema. Non-destructive: touches nothing in `public`.
-- Conventions: *_at columns are timestamptz (UTC); reporting timezone is Asia/Kolkata (applied at read time).
-- measured_at = when the vendor says the value was measured; ingested_at = when we stored it.
-- A missing measurement is NULL with quality='missing' (never 0). Units are explicit per row.

CREATE SCHEMA IF NOT EXISTS solar;

CREATE TABLE solar.organizations (
  id         bigserial PRIMARY KEY,
  code       text NOT NULL UNIQUE,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE solar.sites (
  id                    bigserial PRIMARY KEY,
  org_id                bigint NOT NULL REFERENCES solar.organizations(id),
  code                  text NOT NULL UNIQUE,
  name                  text NOT NULL,
  vendor                text NOT NULL CHECK (vendor IN ('studer','esenz')),
  kind                  text NOT NULL CHECK (kind IN ('distributed_station','central_plant')),
  vendor_site_ref       text NOT NULL,
  timezone              text NOT NULL DEFAULT 'Asia/Kolkata',
  installed_capacity_wp numeric,                -- NULL = unknown (never 0)
  capacity_source       text,
  attributes            jsonb NOT NULL DEFAULT '{}',
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vendor, vendor_site_ref)
);

CREATE TABLE solar.systems (
  id                    bigserial PRIMARY KEY,
  site_id               bigint NOT NULL REFERENCES solar.sites(id),
  code                  text NOT NULL UNIQUE,
  name                  text NOT NULL,
  vendor_system_ref     text NOT NULL,
  installed_capacity_wp numeric,
  capacity_source       text,
  commissioned_on       date,
  attributes            jsonb NOT NULL DEFAULT '{}',
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, vendor_system_ref)
);

-- Equipment. vendor_device_ref is only unique within a system: inverter display names (e.g. INV14) repeat across systems.
CREATE TABLE solar.devices (
  id                bigserial PRIMARY KEY,
  system_id         bigint NOT NULL REFERENCES solar.systems(id),
  device_type       text NOT NULL CHECK (device_type IN ('inverter','string')),
  vendor_device_ref text NOT NULL,
  display_name      text NOT NULL,
  rated_capacity_w  numeric,
  attributes        jsonb NOT NULL DEFAULT '{}',
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (system_id, device_type, vendor_device_ref)
);
CREATE INDEX devices_system_type_idx ON solar.devices (system_id, device_type);

CREATE TABLE solar.collection_runs (
  id                 bigserial PRIMARY KEY,
  source             text NOT NULL CHECK (source IN ('studer','esenz')),
  mode               text NOT NULL CHECK (mode IN ('import','live')),
  source_label       text NOT NULL,
  source_sha256      text NOT NULL,
  source_captured_at timestamptz,
  capture_time_basis text,
  status             text NOT NULL DEFAULT 'running' CHECK (status IN ('running','succeeded','failed')),
  started_at         timestamptz NOT NULL DEFAULT now(),
  finished_at        timestamptz,
  import_count       integer NOT NULL DEFAULT 1,
  last_imported_at   timestamptz NOT NULL DEFAULT now(),
  records_seen       jsonb NOT NULL DEFAULT '{}',
  error              text,
  UNIQUE (source, source_sha256)
);

CREATE TABLE solar.daily_energy (
  id         bigserial PRIMARY KEY,
  system_id  bigint NOT NULL REFERENCES solar.systems(id),
  energy_date date NOT NULL,                      -- local (Asia/Kolkata) calendar day as labelled by the vendor
  metric     text NOT NULL CHECK (metric IN ('solar_generation','consumption','external_energy')),
  value      numeric,
  unit       text NOT NULL DEFAULT 'kWh',
  quality    text NOT NULL DEFAULT 'good',
  run_id     bigint NOT NULL REFERENCES solar.collection_runs(id),
  ingested_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (system_id, energy_date, metric)
);
CREATE INDEX daily_energy_date_idx ON solar.daily_energy (energy_date DESC);

-- Vendor-reported aggregates over a period (e.g. Studer period totals and solar coverage).
CREATE TABLE solar.period_summaries (
  id           bigserial PRIMARY KEY,
  system_id    bigint NOT NULL REFERENCES solar.systems(id),
  period_start date NOT NULL,
  period_end   date NOT NULL,
  metric       text NOT NULL,
  value        numeric,
  unit         text NOT NULL,
  quality      text NOT NULL DEFAULT 'good',
  run_id       bigint NOT NULL REFERENCES solar.collection_runs(id),
  ingested_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (system_id, period_start, period_end, metric)
);

-- Measurement tables share one shape: (entity, metric, measured_at) is the natural idempotency key.
CREATE TABLE solar.plant_telemetry (
  id          bigserial PRIMARY KEY,
  site_id     bigint NOT NULL REFERENCES solar.sites(id),
  metric      text NOT NULL,
  measured_at timestamptz NOT NULL,
  value       numeric,
  value_text  text,
  unit        text NOT NULL,
  quality     text NOT NULL DEFAULT 'good',
  run_id      bigint NOT NULL REFERENCES solar.collection_runs(id),
  ingested_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, metric, measured_at)
);

CREATE TABLE solar.system_telemetry (
  id          bigserial PRIMARY KEY,
  system_id   bigint NOT NULL REFERENCES solar.systems(id),
  metric      text NOT NULL,
  measured_at timestamptz NOT NULL,
  value       numeric,
  value_text  text,
  unit        text NOT NULL,
  quality     text NOT NULL DEFAULT 'good',
  run_id      bigint NOT NULL REFERENCES solar.collection_runs(id),
  ingested_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (system_id, metric, measured_at)
);

CREATE TABLE solar.inverter_telemetry (
  id          bigserial PRIMARY KEY,
  device_id   bigint NOT NULL REFERENCES solar.devices(id),
  metric      text NOT NULL,
  measured_at timestamptz NOT NULL,
  value       numeric,
  value_text  text,
  unit        text NOT NULL,
  quality     text NOT NULL DEFAULT 'good',
  run_id      bigint NOT NULL REFERENCES solar.collection_runs(id),
  ingested_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (device_id, metric, measured_at)
);

CREATE TABLE solar.string_telemetry (
  id          bigserial PRIMARY KEY,
  device_id   bigint NOT NULL REFERENCES solar.devices(id),
  metric      text NOT NULL,
  measured_at timestamptz NOT NULL,
  value       numeric,
  value_text  text,
  unit        text NOT NULL,
  quality     text NOT NULL DEFAULT 'good',
  run_id      bigint NOT NULL REFERENCES solar.collection_runs(id),
  ingested_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (device_id, metric, measured_at)
);

-- Weather: site-level station readings (system_id NULL) or per-system irradiance series.
CREATE TABLE solar.weather_telemetry (
  id          bigserial PRIMARY KEY,
  site_id     bigint NOT NULL REFERENCES solar.sites(id),
  system_id   bigint REFERENCES solar.systems(id),
  metric      text NOT NULL,
  measured_at timestamptz NOT NULL,
  value       numeric,
  unit        text NOT NULL,
  quality     text NOT NULL DEFAULT 'good',
  run_id      bigint NOT NULL REFERENCES solar.collection_runs(id),
  ingested_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX weather_telemetry_key ON solar.weather_telemetry
  (site_id, COALESCE(system_id, 0), metric, measured_at);

CREATE INDEX plant_tel_idx    ON solar.plant_telemetry    (site_id, metric, measured_at DESC);
CREATE INDEX system_tel_idx   ON solar.system_telemetry   (system_id, metric, measured_at DESC);
CREATE INDEX inverter_tel_idx ON solar.inverter_telemetry (device_id, metric, measured_at DESC);
CREATE INDEX string_tel_idx   ON solar.string_telemetry   (device_id, metric, measured_at DESC);
CREATE INDEX weather_tel_idx  ON solar.weather_telemetry  (site_id, metric, measured_at DESC);

CREATE TABLE solar.data_quality_records (
  id          bigserial PRIMARY KEY,
  run_id      bigint NOT NULL REFERENCES solar.collection_runs(id),
  site_id     bigint REFERENCES solar.sites(id),
  system_id   bigint REFERENCES solar.systems(id),
  device_id   bigint REFERENCES solar.devices(id),
  rule_code   text NOT NULL,
  severity    text NOT NULL CHECK (severity IN ('info','warning','error')),
  subject_key text NOT NULL,
  message     text NOT NULL,
  details     jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, rule_code, subject_key)
);
CREATE INDEX dq_site_idx ON solar.data_quality_records (site_id, severity);

-- Vendor-reported events. confirmation stays 'unconfirmed' until a human verifies the equipment.
CREATE TABLE solar.fault_events (
  id                  bigserial PRIMARY KEY,
  site_id             bigint NOT NULL REFERENCES solar.sites(id),
  system_id           bigint REFERENCES solar.systems(id),
  device_id           bigint REFERENCES solar.devices(id),
  event_type          text NOT NULL CHECK (event_type IN ('communication_error','vendor_alarm','unrecognized_status')),
  vendor_code         text NOT NULL DEFAULT '',
  message             text NOT NULL,
  first_observed_at   timestamptz NOT NULL,
  last_observed_at    timestamptz NOT NULL,
  confirmation        text NOT NULL DEFAULT 'unconfirmed' CHECK (confirmation IN ('unconfirmed','confirmed','dismissed')),
  run_id              bigint NOT NULL REFERENCES solar.collection_runs(id),
  ingested_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX fault_events_key ON solar.fault_events
  (COALESCE(device_id, 0), COALESCE(system_id, 0), event_type, vendor_code, first_observed_at);
