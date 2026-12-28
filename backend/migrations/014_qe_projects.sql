-- An explicit management relation is scoped to the supervisor's role and account binding.
-- Its source is controlled data, never a free-form project group or a display name.
create table qe_team_member (
  team uuid not null, label text not null, person uuid references directory_person(person_id),
  primary key(team,person)
);
create table qe_team_authority (
  team uuid not null, role_id uuid references role_template, binding uuid not null,
  primary key(team,role_id,binding)
);
grant select on qe_team_member,qe_team_authority to qms_run;
-- Current aggregate and immutable revisions share a stable project identity.
create table qe_project (
  id uuid primary key references identity_ref,
  version integer not null check (version>0),
  body jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  check ((body->>'id')::uuid=id and (body->>'version')::int=version),
  check (jsonb_array_length(body->'phases') > (body->>'current')::int),
  check (jsonb_array_length(body->'models')>0 and jsonb_array_length(body->'categories')>0)
);
create table qe_member (
  project uuid references qe_project, person uuid references directory_person(person_id),
  lead boolean not null, primary key(project,person)
);
create unique index qe_one_lead on qe_member(project) where lead;
create table qe_phase_ref (
  project uuid references qe_project, phase uuid not null, primary key(project,phase)
);
-- Validation plans will reference the phase identity, never the ordinal.
create table qe_phase_reservation (
  plan uuid primary key, project uuid not null, phase uuid not null,
  foreign key(project,phase) references qe_phase_ref
);
create table qe_event (
  request_id uuid primary key, actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account, author text not null, request_key text not null,
  role_id uuid references role_template, role_version integer, action text not null,
  project uuid references qe_project, version integer, digest text, snapshot jsonb, members jsonb,
  recorded_at timestamptz not null default clock_timestamp(),
  unique(actor,account,request_key), unique(project,version),
  check ((action='void' and project is null) or (action in ('qeCreate','qeUpdate','qeAdvance')
    and project is not null and version is not null and snapshot is not null and members is not null and role_id is not null))
);
grant select,insert on qe_project,qe_event to qms_run;
grant update(body,version) on qe_project to qms_run;
grant select,insert,delete on qe_member,qe_phase_ref to qms_run;
grant select on qe_phase_reservation to qms_run;
grant select on qe_event,qe_project,qe_member,qe_phase_ref,qe_phase_reservation to qms_audit_reader;
