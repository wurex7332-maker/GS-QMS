ALTER TABLE auth_account ADD COLUMN binding uuid NOT NULL DEFAULT gen_random_uuid();
CREATE FUNCTION retire_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.enabled AND NOT NEW.enabled THEN NEW.binding := gen_random_uuid(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER retire_account_roles BEFORE UPDATE OF enabled ON auth_account
  FOR EACH ROW EXECUTE FUNCTION retire_binding();

CREATE TABLE role_template (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL
);
CREATE UNIQUE INDEX role_name ON role_template(lower(body->>'name'));
CREATE TABLE role_history (
  request_id uuid PRIMARY KEY,
  actor uuid NOT NULL,
  account uuid NOT NULL,
  request_key text NOT NULL,
  digest text NOT NULL,
  confirmed_by uuid NOT NULL,
  cover text,
  prior jsonb,
  updated jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(actor,request_key)
);
-- Read-only authorization projection supplied by the owning service, not by API callers.
CREATE TABLE access_object (
  id uuid PRIMARY KEY,
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  facts jsonb NOT NULL
);
GRANT SELECT,INSERT,UPDATE(body) ON role_template TO qms_run;
GRANT SELECT,INSERT ON role_history TO qms_run;
GRANT SELECT ON role_history TO qms_audit_reader;
GRANT SELECT ON access_object TO qms_run;
