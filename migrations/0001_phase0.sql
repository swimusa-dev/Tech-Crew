-- Phase 0: worker lease, job queue, and proof tables.
-- Times are stored in UTC (timestamptz).
CREATE TABLE tech_crew.worker_lease (
  name        text PRIMARY KEY,
  holder      text NOT NULL,
  expires_at  timestamptz NOT NULL
);

CREATE TABLE tech_crew.app_instances (
  instance_id text PRIMARY KEY,
  started_at  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tech_crew.jobs (
  id          bigserial PRIMARY KEY,
  job_key     text NOT NULL UNIQUE,
  kind        text NOT NULL,
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  status      text NOT NULL DEFAULT 'queued'
              CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts    integer NOT NULL DEFAULT 0,
  run_at      timestamptz NOT NULL DEFAULT now(),
  locked_by   text,
  lock_token  uuid,
  locked_at   timestamptz,
  finished_at timestamptz,
  last_error  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_ready_idx ON tech_crew.jobs (run_at, id) WHERE status = 'queued';

CREATE TABLE tech_crew.phase0_job_effects (
  job_key   text PRIMARY KEY,
  batch     text NOT NULL,
  worker    text NOT NULL,
  done_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tech_crew.phase0_results (
  id        bigserial PRIMARY KEY,
  check_id  text NOT NULL,
  status    text NOT NULL CHECK (status IN ('pass', 'fail', 'blocked')),
  summary   text NOT NULL,
  detail    jsonb NOT NULL DEFAULT '{}'::jsonb,
  run_by    text NOT NULL,
  run_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX phase0_results_check_idx ON tech_crew.phase0_results (check_id, id DESC);

CREATE TABLE tech_crew.phase0_notes (
  id         bigserial PRIMARY KEY,
  body       text NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tech_crew.teams_conversations (
  conversation_id   text PRIMARY KEY,
  conversation_type text NOT NULL,
  service_url       text NOT NULL,
  tenant_id         text NOT NULL,
  last_seen         timestamptz NOT NULL DEFAULT now()
);
