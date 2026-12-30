-- IN-05: the application can read only explicitly provisioned sources.
-- No business examples, identities, or credentials are installed by this migration.
create table iqc_reading_feed (
  kind text primary key check (kind in ('complaint','process','advice','part','concession')),
  source text not null check (btrim(source) <> ''),
  sample boolean not null, enabled boolean not null default false
);

-- Released instructions are independent of restricted report details.
-- Never generate these lines from customer text or a historical decision.
create table iqc_reading_alert (
  id uuid primary key, kind text not null references iqc_reading_feed,
  code_key text not null, vendor uuid references iqc_vendor,
  message text not null check (char_length(btrim(message)) between 1 and 240),
  published boolean not null default false, published_at timestamptz not null,
  check (kind in ('complaint','process','advice'))
);
create index iqc_reading_alert_lookup on iqc_reading_alert(code_key) where published;

-- Document references, not a second disposition or complaint workflow.
create table iqc_reading_note (
  id uuid primary key, kind text not null references iqc_reading_feed,
  report uuid not null references iqc_initial_report, reference text not null,
  occurred date not null, published boolean not null default false,
  details jsonb not null, unique(kind,reference)
);
create index iqc_reading_note_lookup on iqc_reading_note(report) where published;
create table iqc_reading_photo (
  id uuid primary key, note uuid not null references iqc_reading_note,
  ordinal integer not null check (ordinal between 1 and 10),
  digest text not null, bytes integer not null check(bytes between 1 and 1048576),
  unique(note,ordinal)
);
grant select on iqc_reading_feed,iqc_reading_alert,iqc_reading_note,iqc_reading_photo to qms_run;
