-- FLOW-01. Append-only actions and per-seat tasks. No sample assignments.
-- An identity, account binding and role are pinned independently of display names.
create table iqc_flow_duty (
  id uuid primary key, seat text not null check(seat in ('engineering','qe','take')),
  site text not null references iqc_site, code_key text not null,
  vendor uuid references iqc_vendor, report uuid references iqc_initial_report,
  person uuid not null references directory_person(person_id), account uuid not null references auth_account,
  binding uuid not null, role_id uuid not null references role_template,
  active boolean not null default false, valid_from timestamptz not null, valid_until timestamptz,
  check(valid_until is null or valid_until>valid_from),
  check((seat='take')=(report is not null)),
  unique(id,seat,person,account,binding,role_id)
);
create index iqc_flow_duty_scope on iqc_flow_duty(site,code_key,seat) where active;

create table iqc_flow_event (
  report uuid not null references iqc_initial_report, version integer not null check(version>0),
  action text not null check(action in ('take','self','request')), prior uuid not null references directory_person(person_id),
  actor uuid not null references directory_person(person_id), account uuid not null references auth_account,
  author text not null, role_id uuid not null references role_template, role_version integer not null,
  takeover uuid references iqc_flow_duty, result text, note text not null,
  request_id uuid not null unique, recorded_at timestamptz not null default clock_timestamp(),
  primary key(report,version), unique(report,request_id,action), unique(request_id,actor,account),
  check((action='self')=(result is not null)),
  check(result is null or result in ('接受入库','加工','挑选','退货')),
  check((action='take')=(actor<>prior) and (action='take')=(takeover is not null))
);
create unique index iqc_flow_terminal on iqc_flow_event(report) where action in ('self','request');

-- One request event for this initial report, exactly two independent seats.
create table iqc_flow_task (
  report uuid not null, source uuid not null, action text not null default 'request' check(action='request'),
  seat text not null check(seat in ('engineering','qe')), duty uuid not null,
  person uuid not null, account uuid not null, binding uuid not null, name text not null,
  role_id uuid not null, role_version integer not null,
  primary key(report,seat), unique(report,person), unique(source,seat),
  foreign key(report,source,action) references iqc_flow_event(report,request_id,action),
  foreign key(duty,seat,person,account,binding,role_id)
    references iqc_flow_duty(id,seat,person,account,binding,role_id)
);
create table iqc_flow_receipt (
  actor uuid not null references directory_person(person_id), account uuid not null references auth_account,
  request_key text not null, digest text not null, request_id uuid unique,
  primary key(actor,account,request_key),
  foreign key(request_id,actor,account) references iqc_flow_event(request_id,actor,account)
);
grant select on iqc_flow_duty to qms_run;
grant select,insert on iqc_flow_event,iqc_flow_task,iqc_flow_receipt to qms_run;
grant select on iqc_flow_event,iqc_flow_task to qms_audit_reader;

-- A nomination alone never grants report access. A seat needs a task;
-- a takeover needs the recorded acceptance by the named handler.
create view iqc_flow_link as
select l.report,d.id as duty,d.person,d.account,d.role_id,d.seat
from (
  select report,duty from iqc_flow_task
  union all
  select report,takeover from iqc_flow_event where action='take'
) l join iqc_flow_duty d on d.id=l.duty
join iqc_initial_report r on r.id=l.report
join auth_account a on a.id=d.account and a.person=d.person and a.binding=d.binding
join directory_person p on p.person_id=d.person
where d.active and d.valid_from<=clock_timestamp()
  and (d.valid_until is null or d.valid_until>clock_timestamp())
  and a.enabled and a.valid_until is null and not p.inactive
  and d.site=r.snapshot->'paper'->>'site'
  and d.code_key=lower(btrim(r.snapshot->'paper'->>'code'))
  and (d.vendor is null or d.vendor::text=r.snapshot->'paper'->>'supplierId')
  and (d.seat<>'take' or (d.report=r.id and exists(
      select 1 from iqc_site_role s where s.role_id=d.role_id and s.site=d.site)));
grant select on iqc_flow_link to qms_run;

-- An unsubmitted choice is tied to exactly one successful draft version.
-- It never acts as a decision or creates a task.
create table iqc_flow_plan (
  request_id uuid primary key references iqc_draft_event(request_id),
  body jsonb not null check(body->>'kind' in ('self','request'))
);
grant select,insert on iqc_flow_plan to qms_run;
