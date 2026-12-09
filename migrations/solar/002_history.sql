-- SOL-012 historical extension. ADDITIVE ONLY: three new tables in the isolated `solar` schema.
-- Nothing existing is altered. daily_energy (unique on system_id, energy_date, metric) already stores the data.

-- Bounded, user-triggered synchronization jobs. At most one active job per site (prevents duplicate concurrent syncs).
CREATE TABLE solar.sync_jobs (
  id               bigserial PRIMARY KEY,
  site_id          bigint NOT NULL REFERENCES solar.sites(id),
  kind             text NOT NULL DEFAULT 'sync' CHECK (kind IN ('sync', 'discover')),
  range_start      date NOT NULL,
  range_end        date NOT NULL,
  status           text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  requested_by     text NOT NULL,
  chunks_total     integer NOT NULL DEFAULT 0,
  chunks_done      integer NOT NULL DEFAULT 0,
  rows_upserted    integer NOT NULL DEFAULT 0,
  cancel_requested boolean NOT NULL DEFAULT false,
  error            text,
  plan             jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  started_at       timestamptz,
  finished_at      timestamptz,
  CHECK (range_end >= range_start)
);
CREATE UNIQUE INDEX sync_jobs_one_active_per_site ON solar.sync_jobs (site_id) WHERE status IN ('queued', 'running');
CREATE INDEX sync_jobs_site_idx ON solar.sync_jobs (site_id, created_at DESC);

-- "Attempted" is tracked separately from "stored": a `complete` interval means the vendor answered successfully for
-- every day in [range_start, range_end]. Days inside it with no stored value are confirmed vendor-absent, not unknown.
CREATE TABLE solar.coverage_intervals (
  id            bigserial PRIMARY KEY,
  system_id     bigint NOT NULL REFERENCES solar.systems(id),
  metric        text NOT NULL,
  range_start   date NOT NULL,
  range_end     date NOT NULL,
  outcome       text NOT NULL DEFAULT 'complete' CHECK (outcome IN ('complete')),
  rows_returned integer NOT NULL DEFAULT 0,
  job_id        bigint REFERENCES solar.sync_jobs(id),
  attempted_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (system_id, metric, range_start, range_end),
  CHECK (range_end >= range_start)
);
CREATE INDEX coverage_intervals_lookup_idx ON solar.coverage_intervals (system_id, metric, range_start, range_end);

-- Earliest vendor-retained date per system, only where it was actually discovered (never assumed).
CREATE TABLE solar.vendor_history_bounds (
  system_id     bigint PRIMARY KEY REFERENCES solar.systems(id),
  earliest_date date,
  discovered_at timestamptz NOT NULL DEFAULT now(),
  method        text NOT NULL,
  job_id        bigint REFERENCES solar.sync_jobs(id)
);
