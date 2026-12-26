-- Durable proof of commit if the independent audit writer loses its connection.
-- No credentials or raw inputs. A rolled-back action cannot leave a success marker.
CREATE TABLE auth_commit (
  request_id uuid PRIMARY KEY,
  actor uuid NOT NULL,
  operator_account uuid NOT NULL REFERENCES auth_account,
  operation text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
GRANT INSERT ON auth_commit TO qms_run;
GRANT SELECT ON auth_commit TO qms_audit_reader;
