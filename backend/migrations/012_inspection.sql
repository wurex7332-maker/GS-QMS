-- IN-01. A material has one identity, globally, regardless of site or vendor.
-- Current = highest immutable version. No mutable "current" flag or update grant.
CREATE TABLE iqc_material (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  code_key text NOT NULL UNIQUE
);
CREATE TABLE iqc_revision (
  id uuid PRIMARY KEY,
  material uuid NOT NULL REFERENCES iqc_material,
  version integer NOT NULL CHECK (version>0),
  previous_id uuid,
  copied_from uuid REFERENCES iqc_revision,
  body jsonb NOT NULL CHECK (jsonb_typeof(body->'points')='array'),
  request_id uuid NOT NULL UNIQUE,
  actor uuid NOT NULL REFERENCES directory_person(person_id),
  account uuid NOT NULL REFERENCES auth_account,
  role_id uuid NOT NULL,
  role_version integer NOT NULL,
  author text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(material,version),
  UNIQUE(material,id),
  FOREIGN KEY(material,previous_id) REFERENCES iqc_revision(material,id),
  CHECK ((version=1)=(previous_id IS NULL))
);
CREATE TABLE iqc_source_check (
  id uuid PRIMARY KEY,
  code_key text NOT NULL,
  code text NOT NULL,
  issue uuid UNIQUE,
  note text NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  request_id uuid NOT NULL UNIQUE,
  actor uuid NOT NULL REFERENCES directory_person(person_id),
  account uuid NOT NULL REFERENCES auth_account,
  role_id uuid NOT NULL,
  role_version integer NOT NULL,
  author text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(code_key,id),
  FOREIGN KEY(code_key,issue) REFERENCES iqc_source_check(code_key,id)
);
CREATE TABLE iqc_request (
  actor uuid NOT NULL REFERENCES directory_person(person_id),
  account uuid NOT NULL REFERENCES auth_account,
  request_key text NOT NULL,
  request_id uuid NOT NULL UNIQUE,
  digest text,
  result jsonb,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((digest IS NULL)=(result IS NULL)),
  PRIMARY KEY(actor,account,request_key)
);
GRANT SELECT, INSERT ON iqc_material,iqc_revision,iqc_source_check,iqc_request TO qms_run;
GRANT SELECT ON iqc_material,iqc_revision,iqc_source_check,iqc_request TO qms_audit_reader;
