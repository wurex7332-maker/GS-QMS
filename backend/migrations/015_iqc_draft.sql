-- Initial-inspection revisions are append-only. The batch owner in 013 is
-- the first saver. A handoff changes the current handler only.
CREATE TABLE iqc_draft_event(
  batch uuid NOT NULL REFERENCES iqc_batch,
  version integer NOT NULL CHECK(version>0),
  action text NOT NULL CHECK(action IN ('save','take','transfer')),
  actor uuid NOT NULL REFERENCES directory_person(person_id),
  account uuid NOT NULL REFERENCES auth_account,
  role_id uuid NOT NULL REFERENCES role_template, role_version integer NOT NULL,
  author text NOT NULL, prior uuid NOT NULL REFERENCES directory_person(person_id),
  handler uuid NOT NULL REFERENCES directory_person(person_id),
  previous_name text NOT NULL, handler_name text NOT NULL,
  reason text NOT NULL, upgrade jsonb, body jsonb,
  request_id uuid NOT NULL UNIQUE, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(batch,version),
  CHECK((action='save')=(body IS NOT NULL)),
  CHECK(action='save' OR upgrade IS NULL),
  CHECK((action='save' AND prior=handler AND actor=handler)
    OR (action='take' AND prior<>handler AND actor=handler)
    OR (action='transfer' AND prior<>handler AND btrim(reason)<>'' ))
);
CREATE TABLE iqc_draft_receipt(
  actor uuid NOT NULL REFERENCES directory_person(person_id),
  account uuid NOT NULL REFERENCES auth_account, request_key text NOT NULL,
  digest text NOT NULL, request_id uuid UNIQUE REFERENCES iqc_draft_event(request_id),
  PRIMARY KEY(actor,account,request_key)
);
CREATE TABLE iqc_draft_photo(
  id uuid PRIMARY KEY, batch uuid NOT NULL, version integer NOT NULL,
  bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 1048576),
  digest text NOT NULL, UNIQUE(batch,digest),
  FOREIGN KEY(batch,version) REFERENCES iqc_draft_event(batch,version) DEFERRABLE INITIALLY DEFERRED
);
GRANT SELECT,INSERT ON iqc_draft_event,iqc_draft_receipt,iqc_draft_photo TO qms_run;
GRANT SELECT ON iqc_draft_event,iqc_draft_photo TO qms_audit_reader;
