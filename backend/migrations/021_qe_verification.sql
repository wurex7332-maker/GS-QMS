-- Distinct approval and verification records, one request receipt per transaction.
alter table qe_issue add column closed_at timestamptz;
grant update(closed_at) on qe_issue to qms_run;

create table qe_decision_request (
  request_id uuid primary key, actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account, request_key text not null, digest text not null,
  role_id uuid references role_template, role_version int, project uuid, issue uuid, ordinal int,
  receipt jsonb not null, recorded_at timestamptz not null default clock_timestamp(),
  unique(actor,account,request_key), unique(project,issue,ordinal,request_id),
  foreign key(project,issue) references qe_issue(project,id),
  foreign key(issue,ordinal) references qe_occurrence,
  check ((receipt->>'state'='void' and project is null and issue is null and ordinal is null)
      or (receipt->>'state'='done' and role_id is not null and issue is not null and ordinal is not null and project is not null))
);
create table qe_decision_event (
  id uuid primary key, request_id uuid not null, project uuid not null, issue uuid not null,
  ordinal int not null, round_no int not null, phase uuid not null, project_version int not null,
  version int not null check(version>0), actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account, author text not null, role_id uuid not null references role_template,
  role_version int not null, action text not null check(action in ('verify','close','delay','plan','resume','cancel')),
  target uuid, revision int, body jsonb not null, recorded_at timestamptz not null default clock_timestamp(),
  unique(issue,version),unique(project,id),
  foreign key(project,phase) references qe_phase_ref,
  foreign key(project,issue,ordinal,request_id) references qe_decision_request(project,issue,ordinal,request_id) deferrable initially deferred
);
create unique index qe_one_close on qe_decision_event(issue,round_no) where action='close';
create index qe_decision_lookup on qe_decision_event(project,issue,ordinal,version);
create table qe_decision_image (
  id uuid primary key, project uuid not null, request_id uuid not null references qe_decision_request deferrable initially deferred,
  bytes int not null check(bytes between 1 and 1048576),digest text not null
);
create table qe_decision_reservation (
  issue uuid primary key, project uuid not null, phase uuid not null, event uuid not null,
  foreign key(project,issue) references qe_issue(project,id),
  foreign key(project,phase) references qe_phase_ref,
  foreign key(project,event) references qe_decision_event(project,id)
);
grant select,insert on qe_decision_request,qe_decision_event,qe_decision_image to qms_run;
grant select,insert,delete on qe_decision_reservation to qms_run;
grant select on qe_decision_event,qe_decision_request,qe_decision_image,qe_decision_reservation to qms_audit_reader;
