-- FLOW-02. Opinions are append-only. The second opinion is the immutable decision.
-- One immutable signing rule for the initial report referral. Future changes
-- need an explicit transition plan for open rounds before activation.
create table iqc_sign_rule(
  rule text primary key, valid_from timestamptz not null unique,
  description text not null
);
insert into iqc_sign_rule values ('FLOW-02/v1',clock_timestamp(),'初检两人签齐，分歧按 QE 意见生效');

create table iqc_sign_round(
  source uuid primary key, report uuid not null unique, action text not null default 'request' check(action='request'),
  rule text not null references iqc_sign_rule,
  foreign key(report,source,action) references iqc_flow_event(report,request_id,action),
  unique(source,rule)
);
-- Existing FLOW-01 referrals have no signatures yet. New referrals insert
-- their own round in the sending transaction with the then-applicable rule.
insert into iqc_sign_round(source,report,rule)
 select request_id,report,'FLOW-02/v1' from iqc_flow_event where action='request';

create unique index iqc_task_signer on iqc_flow_task(source,seat,person,account);
create table iqc_sign_vote(
  source uuid not null, seat text not null, rule text not null,
  person uuid not null, account uuid not null, author text not null, role_version integer not null,
  result text not null check(result in ('特采','加工','挑选','退货')), note text not null,
  request_id uuid not null unique, recorded_at timestamptz not null default clock_timestamp(),
  first_id uuid, effective text, basis text,
  primary key(source,seat), unique(source,person), unique(request_id,person,account),
  unique(source,request_id),
  foreign key(source,seat,person,account) references iqc_flow_task(source,seat,person,account),
  foreign key(source,first_id) references iqc_sign_vote(source,request_id),
  check (first_id is null or first_id<>request_id),
  foreign key(source,rule) references iqc_sign_round(source,rule),
  check ((effective is null)=(first_id is null) and (basis is null)=(first_id is null)),
  check (effective is null or effective in ('特采','加工','挑选','退货'))
);
create unique index iqc_sign_first on iqc_sign_vote(source) where first_id is null;
create unique index iqc_sign_decided on iqc_sign_vote(source) where first_id is not null;
create table iqc_sign_receipt(
  person uuid not null, account uuid not null, request_key text not null, digest text not null,
  request_id uuid unique, primary key(person,account,request_key),
  foreign key(request_id,person,account) references iqc_sign_vote(request_id,person,account)
);
-- A single immutable effective vote is also the source of the IQC work item.
create view iqc_sign_due as
 select r.report,v.source,v.request_id as decision,v.effective,e.actor as handler,v.recorded_at
 from iqc_sign_vote v join iqc_sign_round r using(source)
 join iqc_flow_event e on e.request_id=v.source where v.effective is not null;
-- Shared projection for IQC queue, workbench and authorized report histories.
create view iqc_sign_progress as
 select r.id as report,coalesce(v.effective,e.result) as effective,v.decision is not null as signed,
   case when v.decision is not null or e.action='self' then '待贴标'
        when e.action='request' then '待签核' else r.handoff end as progress
 from iqc_initial_report r left join iqc_flow_event e on e.report=r.id and e.action in ('request','self')
 left join iqc_sign_due v on v.source=e.request_id;
grant select on iqc_sign_rule,iqc_sign_due,iqc_sign_progress to qms_run;
grant select,insert on iqc_sign_round,iqc_sign_vote,iqc_sign_receipt to qms_run;
grant select on iqc_sign_rule,iqc_sign_round,iqc_sign_vote to qms_audit_reader;
