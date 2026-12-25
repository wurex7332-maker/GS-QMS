CREATE TABLE identity_ref (
  id uuid PRIMARY KEY,
  name text NOT NULL
);
GRANT SELECT, INSERT, UPDATE(name) ON identity_ref TO qms_run;
