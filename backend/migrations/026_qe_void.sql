-- One immutable decision per independent issue. A null target is a fenced request only.
create table qe_issue_void (
  request_id uuid primary key,
  actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account,
  request_key text not null,
  digest text not null,
  project uuid, issue uuid unique, ordinal int,
  project_version int, version int, phase uuid,
  role_id uuid references role_template, role_version int,
  author text, reason text, impact jsonb,
  effective_at timestamptz(3) not null default clock_timestamp(),
  unique(actor,account,request_key),
  foreign key(project,issue) references qe_issue(project,id),
  foreign key(issue,ordinal) references qe_occurrence,
  foreign key(project,phase) references qe_phase_ref,
  check (issue is null or (project is not null and ordinal is not null and phase is not null
    and project_version is not null and version is not null and role_id is not null and role_version is not null
    and author is not null and reason is not null and length(trim(reason))>0 and impact is not null))
);
create index qe_issue_void_project on qe_issue_void(project,effective_at);
create view qe_effective_issue as
  select i.* from qe_issue i where not exists(select from qe_issue_void v where v.issue=i.id);
grant select,insert on qe_issue_void to qms_run;
grant select on qe_issue_void to qms_audit_reader;
grant select on qe_effective_issue to qms_run,qms_audit_reader;

-- Membership only. Historical text, ownership and closure are still read at the
-- same cutoff from the original immutable events, never from the latest row.
create view qe_issue_lifetime as
  select i.project, i.id, i.number, tstzrange(e.recorded_at, v.effective_at, '[)') as effective
  from qe_issue i join qe_issue_event e on e.issue=i.id and e.action='create'
  left join qe_issue_void v on v.issue=i.id;
grant select on qe_issue_lifetime to qms_run,qms_audit_reader;
