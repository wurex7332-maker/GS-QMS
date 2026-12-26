-- Short-lived materialized result, never an authority or a permanent business event.
CREATE TABLE query_snapshot (
  id uuid PRIMARY KEY,
  person uuid NOT NULL,
  account uuid NOT NULL REFERENCES auth_account,
  session_binding text NOT NULL,
  auth_digest text NOT NULL,
  payload jsonb NOT NULL,
  integrity text NOT NULL,
  expires timestamptz NOT NULL
);
CREATE INDEX query_snapshot_expiry ON query_snapshot(expires);
GRANT SELECT,INSERT ON query_snapshot TO qms_run;
CREATE FUNCTION expire_queries() RETURNS void LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog AS $$
  DELETE FROM public.query_snapshot WHERE expires<=clock_timestamp();
$$;
REVOKE ALL ON FUNCTION expire_queries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION expire_queries() TO qms_run;
