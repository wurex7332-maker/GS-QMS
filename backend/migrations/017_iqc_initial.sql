-- IN-04. One immutable initial report per batch. Draft history remains append-only.
create table iqc_initial_report (
  id uuid primary key, batch uuid not null unique references iqc_batch,
  draft_version integer not null check (draft_version >= 0),
  template uuid references iqc_revision, snapshot jsonb not null,
  conclusion text not null check (conclusion in ('合格','不合格')),
  handoff text not null check ((conclusion='合格' and handoff='待贴标') or
                              (conclusion='不合格' and handoff='待处置')),
  actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account, inspector text not null,
  role_id uuid not null references role_template, role_version integer not null,
  request_id uuid not null unique, submitted_at timestamptz not null default clock_timestamp(),
  unique (id,actor,account), unique(id,batch)
);
create table iqc_initial_receipt (
  actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account, request_key text not null,
  digest text not null, report uuid unique, request_id uuid not null unique,
  primary key(actor,account,request_key),
  foreign key(report,actor,account) references iqc_initial_report(id,actor,account)
);
create table iqc_initial_photo (
  id uuid primary key, report uuid not null,batch uuid not null,
  bytes integer not null check(bytes between 1 and 1048576),
  digest text not null, unique(report,digest),
  foreign key(report,batch) references iqc_initial_report(id,batch) deferrable initially deferred
);
grant select,insert on iqc_initial_report,iqc_initial_receipt,iqc_initial_photo to qms_run;
grant select on iqc_initial_report,iqc_initial_photo to qms_audit_reader;
