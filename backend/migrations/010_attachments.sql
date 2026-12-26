CREATE TABLE file_space (singleton boolean PRIMARY KEY CHECK(singleton), namespace uuid NOT NULL);
INSERT INTO file_space VALUES(true,gen_random_uuid());
CREATE TABLE file_stage (
  id uuid PRIMARY KEY,
  owner_person uuid NOT NULL,
  owner_account uuid NOT NULL REFERENCES auth_account,
  target uuid NOT NULL REFERENCES access_object,
  revision integer NOT NULL CHECK(revision>0),
  request_key text NOT NULL,
  digest text NOT NULL,
  bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 1048576),
  expires timestamptz NOT NULL DEFAULT clock_timestamp()+interval '30 minutes',
  held boolean NOT NULL DEFAULT false,
  discarded boolean NOT NULL DEFAULT false,
  UNIQUE(owner_person,request_key)
);
CREATE TABLE file_link (
  file uuid PRIMARY KEY REFERENCES file_stage,
  actor uuid NOT NULL,
  request_key text NOT NULL,
  request_id uuid NOT NULL UNIQUE,
  source jsonb NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(actor,request_key)
);
GRANT SELECT ON file_space TO qms_run;
GRANT SELECT,INSERT(id,owner_person,owner_account,target,revision,request_key,digest,bytes),UPDATE(discarded)
  ON file_stage TO qms_run;
GRANT SELECT,INSERT ON file_link TO qms_run;
GRANT SELECT ON file_link TO qms_audit_reader;

-- Retain a shared lock through association without granting business UPDATE to qms_run.
CREATE FUNCTION hold_object(uuid) RETURNS void LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog AS $$
  SELECT FROM public.access_object WHERE id=$1 FOR SHARE;
$$;
REVOKE ALL ON FUNCTION hold_object(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hold_object(uuid) TO qms_run;
