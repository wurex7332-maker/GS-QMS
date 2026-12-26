-- Manual additions only. Identity, membership and the original receipt are append-only.
CREATE TABLE directory_import (
  batch_id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE,
  actor uuid NOT NULL,
  request_key text NOT NULL,
  digest text NOT NULL,
  source_digest text NOT NULL,
  added integer NOT NULL CHECK(added>0),
  relations integer NOT NULL CHECK(relations>=added),
  omitted integer NOT NULL CHECK(omitted>=0),
  saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(actor,request_key)
);
CREATE TABLE directory_person (
  person_id uuid PRIMARY KEY,
  org text NOT NULL CHECK(btrim(org)<>''),
  external_id text NOT NULL CHECK(btrim(external_id)<>''),
  name text NOT NULL CHECK(btrim(name)<>''),
  batch_id uuid NOT NULL REFERENCES directory_import,
  inactive boolean NOT NULL DEFAULT false,
  UNIQUE(org,external_id),
  UNIQUE(org,person_id)
);
CREATE TABLE directory_department (
  org text NOT NULL,
  path text NOT NULL,
  parent_path text,
  PRIMARY KEY(org,path),
  FOREIGN KEY(org,parent_path) REFERENCES directory_department(org,path),
  CHECK(path ~ '^[^/]+(/[^/]+)*$' AND parent_path IS NOT DISTINCT FROM
    (CASE WHEN strpos(path,'/')>0 THEN regexp_replace(path,'/[^/]+$','') END))
);
CREATE TABLE directory_membership (
  org text NOT NULL,
  person_id uuid NOT NULL,
  path text NOT NULL,
  original_name text NOT NULL,
  batch_id uuid NOT NULL REFERENCES directory_import,
  valid_from timestamptz NOT NULL DEFAULT transaction_timestamp(),
  PRIMARY KEY(person_id,path),
  FOREIGN KEY(org,person_id) REFERENCES directory_person(org,person_id),
  FOREIGN KEY(org,path) REFERENCES directory_department(org,path)
);
GRANT SELECT, INSERT ON directory_person, directory_department, directory_membership, directory_import TO qms_run;
