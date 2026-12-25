CREATE TABLE object_version (
  id uuid PRIMARY KEY,
  version int NOT NULL DEFAULT 0 CHECK(version >= 0),
  related int NOT NULL CHECK(related >= 0),
  frozen boolean NOT NULL DEFAULT false
);
CREATE TABLE operation_fact (
  fact_id uuid PRIMARY KEY,
  target uuid NOT NULL REFERENCES object_version,
  version int NOT NULL,
  value text NOT NULL,
  UNIQUE(target,version)
);
CREATE TABLE operation_event (
  event_id uuid PRIMARY KEY,
  request_id uuid NOT NULL,
  fact_id uuid NOT NULL REFERENCES operation_fact,
  target uuid NOT NULL REFERENCES object_version,
  version int NOT NULL,
  UNIQUE(target,version)
);
CREATE TABLE operation_receipt (
  person uuid NOT NULL,
  operation text NOT NULL,
  request_key text NOT NULL,
  state text NOT NULL CHECK(state IN ('done','void')),
  target uuid REFERENCES object_version,
  digest text,
  result_ref uuid REFERENCES operation_fact,
  result jsonb,
  expires_at timestamptz,
  PRIMARY KEY(person,operation,request_key),
  CHECK(state='void' OR (target IS NOT NULL AND digest IS NOT NULL AND result_ref IS NOT NULL AND expires_at IS NOT NULL))
);
GRANT SELECT, UPDATE(version) ON object_version TO qms_run;
GRANT SELECT, INSERT ON operation_fact,operation_event TO qms_run;
GRANT SELECT, INSERT, UPDATE(result) ON operation_receipt TO qms_run;
