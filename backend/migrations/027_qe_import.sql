-- A preview is stateless. A submitted request produces one immutable receipt or cancellation fence.
create table qe_import_batch (
  request_id uuid primary key, actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account, request_key text not null,
  project uuid references qe_project, role_id uuid references role_template, role_version int,
  editing boolean not null, file_digest text, mapping jsonb, project_version int, fields_version int,
  preview_digest text, payload_digest text, receipt jsonb, recorded_at timestamptz not null default clock_timestamp(),
  unique(actor,account,request_key), unique(request_id,project),
  check ((receipt is null)=(project is null))
);
create table qe_import_row (
  batch uuid not null, project uuid not null, line int not null, issue uuid not null, ordinal int not null,
  entry uuid not null unique references qe_issue_event, measure uuid references qe_measure_event,
  discovery uuid not null, verification uuid, original jsonb not null,
  primary key(batch,line), foreign key(batch,project) references qe_import_batch(request_id,project) deferrable initially deferred,
  foreign key(project,issue) references qe_issue(project,id), foreign key(issue,ordinal) references qe_occurrence,
  -- Verification is an archived reference into the original project version, not a live reservation.
  foreign key(project,discovery) references qe_phase_ref
);
create table qe_import_image (
  id uuid primary key, project uuid not null, request_id uuid not null, digest text not null,
  bytes int not null check(bytes between 1 and 1048576),
  foreign key(request_id,project) references qe_import_batch(request_id,project) deferrable initially deferred
);
create table qe_import_link (
  batch uuid not null, pos int not null, line int not null, purpose text not null, file_id uuid not null unique,
  source_digest text not null, normalized_digest text not null, source_row int not null, source_col int not null,
  primary key(batch,pos), foreign key(batch,line) references qe_import_row
);
grant select,insert on qe_import_batch,qe_import_row,qe_import_image,qe_import_link to qms_run;
grant select on qe_import_batch,qe_import_row,qe_import_image,qe_import_link to qms_audit_reader;
