-- QE-02. The project lock serializes number allocation and stage transitions.
create table qe_issue (
  id uuid primary key,
  project uuid not null references qe_project,
  number int not null check(number>0),
  version int not null check(version>0),
  occurrence int not null check(occurrence>=0),
  round_no int not null default 1 check(round_no>0),
  unique(project,number), unique(project,id)
);
create table qe_occurrence (
  project uuid not null, issue uuid not null,
  ordinal int not null check(ordinal>=0),
  round_no int not null check(round_no>0),
  phase uuid not null,
  primary key(issue,ordinal),
  foreign key(project,issue) references qe_issue(project,id),
  foreign key(project,phase) references qe_phase_ref
);
-- Immutable versions. Progress points at an existing occurrence; it never adds one.
create table qe_issue_event (
  request_id uuid primary key,
  actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account,
  author text not null, request_key text not null, digest text not null,
  role_id uuid not null references role_template, role_version int not null,
  project uuid not null references qe_project,
  project_version int not null, phase uuid not null,
  issue uuid, ordinal int, version int not null check(version>0),
  action text not null check(action in ('create','repeat','edit','progress','settings','draft','discard','void')),
  snapshot jsonb not null, receipt jsonb not null,
  recorded_at timestamptz not null default clock_timestamp(),
  unique(actor,account,request_key), unique(issue,version),
  foreign key(project,phase) references qe_phase_ref,
  foreign key(project,issue) references qe_issue(project,id),
  foreign key(issue,ordinal) references qe_occurrence,
  check ((issue is not null)=(ordinal is not null)),
  check ((issue is not null)=(action in ('create','repeat','edit','progress')))
);
create index qe_issue_events on qe_issue_event(project,recorded_at) where issue is not null;
create table qe_issue_columns (
  project uuid primary key references qe_project,
  version int not null check(version>0), fields jsonb not null
);
create table qe_issue_layout (
  project uuid references qe_project,
  person uuid references directory_person(person_id),
  version int not null check(version>0), columns jsonb not null,
  primary key(project,person)
);
create table qe_issue_draft (
  id uuid primary key, project uuid not null references qe_project,
  person uuid not null references directory_person(person_id),
  account uuid not null references auth_account,
  version int not null check(version>0), body jsonb not null
);
create index qe_own_draft on qe_issue_draft(project,person,account);
create table qe_issue_image (
  id uuid primary key, project uuid not null references qe_project,
  request_id uuid not null references qe_issue_event deferrable initially deferred,
  retired_at timestamptz,
  digest text not null, bytes int not null check(bytes between 1 and 1048576)
);
grant select, insert on qe_issue,qe_occurrence,qe_issue_event,qe_issue_columns,
  qe_issue_layout,qe_issue_draft,qe_issue_image to qms_run;
grant update(retired_at) on qe_issue_image to qms_run;
grant update(version,occurrence) on qe_issue to qms_run;
grant update(version,fields) on qe_issue_columns to qms_run;
grant update(version,columns) on qe_issue_layout to qms_run;
grant update(body,version),delete on qe_issue_draft to qms_run;
grant select on qe_issue,qe_occurrence,qe_issue_event,qe_issue_columns,qe_issue_layout,qe_issue_image to qms_audit_reader;
