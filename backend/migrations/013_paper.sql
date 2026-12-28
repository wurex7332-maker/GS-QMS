-- Receipt identity is independent of supplier, part, year and supplier lot.
create table iqc_site(code text primary key, name text not null unique);
create table iqc_site_role(
  site text references iqc_site, role_id uuid references role_template, primary key(site,role_id)
);
create table iqc_vendor(id uuid primary key default gen_random_uuid(), name text not null);
create table iqc_calendar(
  version integer primary key check(version>0), body jsonb not null,
  request_id uuid unique not null, actor uuid references directory_person(person_id) not null,
  author text not null, recorded_at timestamptz not null default clock_timestamp()
);
create table iqc_arrival(
  id uuid primary key default gen_random_uuid(),site text not null references iqc_site,
  number text not null, body jsonb not null, unique(site,number),unique(id,site,number)
);
create table iqc_paper_issue(
  id uuid primary key,site text not null references iqc_site,number text not null,body jsonb not null,
  actor uuid not null references directory_person(person_id), author text not null,note text not null,
  recorded_at timestamptz not null default clock_timestamp(), answer text,reviewer text,
  resolved_by uuid references directory_person(person_id),resolved_at timestamptz,
  check((answer is null)=(resolved_by is null) and (answer is null)=(resolved_at is null)),
  unique(id,site,number)
);
create unique index iqc_issue_open on iqc_paper_issue(site,number) where answer is null;
create table iqc_paper_start(
  id uuid primary key,site text not null references iqc_site,number text not null,body jsonb not null,
  actor uuid not null references directory_person(person_id),author text not null,
  account uuid not null references auth_account,started timestamptz not null, due timestamptz not null check(due>started),
  zone text not null check(zone='Asia/Shanghai'), calendar integer not null references iqc_calendar,
  template uuid references iqc_revision, vendor uuid references iqc_vendor,
  known uuid,clarification uuid,closed text check(closed in ('saved','discarded','duplicate')),
  foreign key(known,site,number) references iqc_arrival(id,site,number),
  foreign key(clarification,site,number) references iqc_paper_issue(id,site,number),
  unique(id,site,number,actor)
);
create unique index iqc_active_start on iqc_paper_start(site,number,actor) where closed is null;
create table iqc_batch(
  id uuid primary key,site text not null,number text not null, start_id uuid not null unique,
  owner_id uuid not null references directory_person(person_id),saved timestamptz not null default clock_timestamp(),
  foreign key(start_id,site,number,owner_id) references iqc_paper_start(id,site,number,actor),
  unique(site,number)
);
create table iqc_paper_event(
  id uuid primary key default gen_random_uuid(),request_id uuid unique not null,
  actor uuid not null references directory_person(person_id),account uuid not null references auth_account,
  role_id uuid references role_template,role_version integer,
  request_key text not null,action text not null,digest text,result_id uuid,site text references iqc_site,
  recorded_at timestamptz not null default clock_timestamp(),
  unique(actor,account,request_key)
);
grant select on iqc_site,iqc_site_role,iqc_vendor,iqc_arrival to qms_run;
grant select,insert on iqc_calendar,iqc_paper_start,iqc_batch,iqc_paper_issue,iqc_paper_event to qms_run;
grant update(closed) on iqc_paper_start to qms_run;
grant update(answer,reviewer,resolved_by,resolved_at) on iqc_paper_issue to qms_run;
grant select on iqc_calendar,iqc_paper_start,iqc_batch,iqc_paper_issue,iqc_paper_event to qms_audit_reader;
