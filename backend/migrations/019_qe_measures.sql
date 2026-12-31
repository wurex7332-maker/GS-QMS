-- One immutable snapshot per committed QE-03 change, scoped to its occurrence.
create table qe_measure_event (
  request_id uuid primary key, request_key text not null, digest text not null,
  actor uuid not null references directory_person(person_id), account uuid not null references auth_account,
  author text not null, role_id uuid not null references role_template, role_version int not null,
  channel text not null check(channel in ('qe','pe')), permission text not null,
  project uuid not null references qe_project, project_version int not null, phase uuid not null,
  issue uuid not null, ordinal int not null, version int check(version>0),
  action text not null check(action in ('assign','cause','save','cancel','replace','void')),
  target uuid, label text not null, reason text not null, delay text not null,
  body jsonb, receipt jsonb not null, recorded_at timestamptz not null default clock_timestamp(),
  unique(actor,account,request_key),unique(issue,version),unique(project,request_id),
  foreign key(project,phase) references qe_phase_ref,
  foreign key(project,issue) references qe_issue(project,id),
  foreign key(issue,ordinal) references qe_occurrence,
  check ((version is null)=(action='void') and (body is null)=(action='void'))
);
create index qe_measures_at on qe_measure_event(project,issue,ordinal,version) where version is not null;
create table qe_measure_image (
  id uuid primary key, project uuid not null, request_id uuid not null,
  digest text not null, bytes int not null check(bytes between 1 and 1048576),
  foreign key(project,request_id) references qe_measure_event(project,request_id) deferrable initially deferred
);
grant select,insert on qe_measure_event,qe_measure_image to qms_run;
grant select on qe_measure_event,qe_measure_image to qms_audit_reader;

-- A lost write can be fenced after the original business grant has expired.
-- The terminal marker contains no project, measure, owner or business data.
create table qe_measure_void (
  actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account, request_key text not null,
  request_id uuid not null unique, recorded_at timestamptz not null default clock_timestamp(),
  primary key(actor,account,request_key)
);
grant select,insert on qe_measure_void to qms_run;
grant select on qe_measure_void to qms_audit_reader;
