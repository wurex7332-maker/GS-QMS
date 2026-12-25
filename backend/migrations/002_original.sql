CREATE TABLE original_ref (
  ref_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject uuid REFERENCES identity_ref,
  original text NOT NULL,
  source text NOT NULL,
  source_code text
);
GRANT SELECT, INSERT ON original_ref TO qms_run;
