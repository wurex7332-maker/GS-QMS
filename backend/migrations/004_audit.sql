ALTER TABLE operation_event DROP CONSTRAINT operation_event_target_version_key;
ALTER TABLE operation_event
  ADD COLUMN kind text NOT NULL DEFAULT 'fact' CHECK(kind IN ('fact','version')),
  ADD COLUMN event_no int,
  ADD COLUMN previous_id uuid,
  ADD COLUMN recorded_at timestamptz;
WITH ordered AS (
  SELECT event_id,row_number() OVER w AS n,lag(event_id) OVER w AS prior
  FROM operation_event WINDOW w AS (PARTITION BY target ORDER BY version)
)
UPDATE operation_event e SET event_no=ordered.n,previous_id=ordered.prior
FROM ordered WHERE e.event_id=ordered.event_id;
ALTER TABLE operation_event
  ALTER COLUMN event_no SET NOT NULL,
  ALTER COLUMN recorded_at SET DEFAULT clock_timestamp(),
  ADD UNIQUE(target,version,kind),
  ADD UNIQUE(target,event_no),
  ADD UNIQUE(target,event_id),
  ADD FOREIGN KEY(target,previous_id) REFERENCES operation_event(target,event_id),
  ADD CHECK(event_no>0 AND (event_no=1)=(previous_id IS NULL));

CREATE TABLE request_audit (
  audit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  person uuid NOT NULL,
  mode text NOT NULL CHECK(mode IN ('submit','lookup','void')),
  outcome text NOT NULL CHECK(outcome IN ('started','success','denied','fault')),
  fact_id uuid REFERENCES operation_fact,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX one_start_and_end ON request_audit(request_id,(outcome='started'));

CREATE TABLE runtime_log (
  log_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  outcome text NOT NULL CHECK(outcome IN ('started','success','denied','fault')),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX runtime_request ON runtime_log(request_id);
CREATE TABLE authorization_audit (
  audit_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  person uuid NOT NULL,
  subject uuid NOT NULL,
  change_type text NOT NULL CHECK(change_type IN ('grant','revoke')),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX authorization_request ON authorization_audit(request_id);
GRANT INSERT ON request_audit,runtime_log,authorization_audit TO qms_audit_writer;
GRANT SELECT ON request_audit,runtime_log,authorization_audit,operation_event TO qms_audit_reader;
