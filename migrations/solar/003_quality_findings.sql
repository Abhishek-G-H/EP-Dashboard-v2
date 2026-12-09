-- SOL-012 historical integrity findings. Additive only: raw vendor values are never changed, only classified here.
CREATE TABLE IF NOT EXISTS solar.quality_findings (
  id             bigserial PRIMARY KEY,
  system_id      bigint NOT NULL REFERENCES solar.systems(id),
  kind           text   NOT NULL CHECK (kind IN ('repeat_run','single_vs_range','capacity_mismatch')),
  range_start    date   NOT NULL,
  range_end      date   NOT NULL,
  classification text   NOT NULL CHECK (classification IN ('carried_forward','genuine_repeat','unverified','unresolved','open')),
  summary        text   NOT NULL,
  evidence       jsonb  NOT NULL DEFAULT '{}'::jsonb,
  checked_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (system_id, kind, range_start, range_end)
);
CREATE INDEX IF NOT EXISTS quality_findings_kind_idx ON solar.quality_findings (kind, classification);
