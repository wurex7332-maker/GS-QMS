-- The directory owns identity. Login numbers and credentials never identify a signer.
CREATE TABLE auth_account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person uuid NOT NULL REFERENCES directory_person(person_id),
  phone text NOT NULL UNIQUE CHECK(phone ~ '^1[0-9]{10}$'),
  secret text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  duty text UNIQUE CHECK(duty IS NULL OR (duty IN ('primary','backup') AND enabled)),
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  valid_until timestamptz,
  consumed boolean NOT NULL DEFAULT false,
  CHECK (NOT consumed OR valid_until IS NOT NULL)
);
CREATE UNIQUE INDEX auth_distinct_admin ON auth_account(person) WHERE duty IS NOT NULL;
-- Only pre-designated officers may be referenced as confirmation sources.
CREATE TABLE auth_officer (
  person uuid REFERENCES directory_person(person_id),
  kind text CHECK(kind IN ('quality','departure')),
  PRIMARY KEY(person,kind)
);
CREATE TABLE auth_session (
  digest text PRIMARY KEY,
  account uuid NOT NULL REFERENCES auth_account,
  epoch uuid NOT NULL,
  csrf uuid NOT NULL DEFAULT gen_random_uuid(),
  restricted boolean NOT NULL,
  expires timestamptz NOT NULL
);
CREATE INDEX auth_session_owner ON auth_session(account);
CREATE INDEX auth_session_expiry ON auth_session(expires);
CREATE TABLE auth_change (
  request_id uuid PRIMARY KEY,
  actor uuid NOT NULL,
  operator_account uuid NOT NULL REFERENCES auth_account,
  request_key text NOT NULL,
  fingerprint text NOT NULL,
  person uuid NOT NULL,
  account uuid NOT NULL REFERENCES auth_account,
  action text NOT NULL,
  version integer NOT NULL,
  basis text NOT NULL,
  confirmed_by uuid,
  effective_at timestamptz,
  cover text,
  before_state jsonb,
  after_state jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(actor,request_key), UNIQUE(account,version)
);
CREATE TABLE auth_attempt (
  request_id uuid NOT NULL,
  operation text NOT NULL,
  actor uuid,
  operator_account uuid,
  person uuid,
  account uuid,
  reason text,
  confirmed_by uuid,
  outcome text NOT NULL CHECK(outcome IN ('started','denied','fault','success')),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(request_id,outcome)
);
GRANT SELECT ON auth_account,auth_officer,auth_session,auth_change TO qms_run;
GRANT INSERT(person,phone,secret,valid_until),UPDATE(phone,secret,enabled,version,valid_until,consumed) ON auth_account TO qms_run;
GRANT INSERT,DELETE ON auth_session TO qms_run;
GRANT INSERT ON auth_change TO qms_run;
GRANT INSERT ON auth_attempt TO qms_audit_writer;
GRANT SELECT ON auth_attempt,auth_change TO qms_audit_reader;

-- Re-enabling an account cannot restore administrative eligibility.
CREATE FUNCTION auth_remove_duty() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.enabled THEN NEW.duty := NULL; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER auth_deactivation BEFORE UPDATE OF enabled ON auth_account
  FOR EACH ROW EXECUTE FUNCTION auth_remove_duty();
