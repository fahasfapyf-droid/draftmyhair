-- Apply only to the independently verified isolated Preview database.
CREATE TABLE rnd_transport_job (
  id text PRIMARY KEY CHECK (id = 'rnd-no-generation-20261206-001'),
  purpose text NOT NULL CHECK (purpose = 'CONNECTION_TEST'),
  created_by text NOT NULL,
  state text NOT NULL DEFAULT 'QUEUED' CHECK (state IN ('QUEUED','PROCESSING','COMPLETED')),
  owner text,
  generation uuid,
  expires_at timestamptz,
  artifact_key text,
  checksum text CHECK (checksum ~ '^[0-9a-f]{64}$'),
  completed_at timestamptz,
  CHECK ((artifact_key IS NULL) = (checksum IS NULL)),
  CHECK ((state = 'QUEUED') = (generation IS NULL)),
  CHECK ((state = 'QUEUED') = (owner IS NULL)),
  CHECK ((state = 'PROCESSING') = (expires_at IS NOT NULL)),
  CHECK ((state = 'COMPLETED') = (completed_at IS NOT NULL)),
  CHECK (state <> 'COMPLETED' OR checksum IS NOT NULL)
);
