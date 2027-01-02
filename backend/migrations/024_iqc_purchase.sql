-- FLOW-03. Keep prior dispositions, signatures and report snapshots immutable.
create table iqc_purchase_rule (
  rule text primary key, valid_from timestamptz not null unique, description text not null
);
insert into iqc_purchase_rule values ('FLOW-03/v1',clock_timestamp(),'初检采购特别申请、正常复核及提前结案');
create table iqc_purchase_event (
  report uuid not null references iqc_initial_report, version integer not null check(version>0),
  request_id uuid not null unique, application uuid, action text not null check(action in ('apply','early','approve','reject')),
  rule text not null references iqc_purchase_rule, expected text not null, prior_decision uuid,
  prior_result text, flow_version integer not null, signatures integer not null check(signatures between 0 and 2),
  note text not null, result text check(result in ('特采','加工','挑选','退货')),
  actor uuid not null references directory_person(person_id), account uuid not null references auth_account,
  author text not null, role_id uuid not null references role_template, role_version integer not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(report,version), unique(report,request_id), unique(request_id,actor,account),
  foreign key(report,application) references iqc_purchase_event(report,request_id),
  unique(application),check((action='apply')=(application is null)),
  check((action in ('early','approve'))=(result is not null)),
  check(action not in ('apply','early') or length(btrim(note))>0),
  check(action not in ('approve','reject') or prior_decision is not null),
  check(action<>'early' or (prior_decision is null and signatures<2))
);
create unique index iqc_purchase_early on iqc_purchase_event(report) where action='early';
create index iqc_purchase_result on iqc_purchase_event(report,version desc) where result is not null;
create table iqc_purchase_receipt (
  actor uuid not null,account uuid not null,request_key text not null,digest text not null,request_id uuid unique,
  primary key(actor,account,request_key),
  foreign key(request_id,actor,account) references iqc_purchase_event(request_id,actor,account)
);
-- One current effective result per report. A pending or rejected request never masks a decision.
create view iqc_purchase_progress as
 select r.id report,coalesce(m.result,v.effective,e.result) effective,
   coalesce(m.request_id,v.decision,case when e.action='self' then e.request_id end) as origin,
   m.request_id is not null or v.decision is not null as signed,
   case when m.request_id is not null or v.decision is not null or e.action='self' then '待贴标'
        when e.action='request' then '待签核' else r.handoff end as progress,
   m.request_id as reviewed,m.author as reviewer,
   exists(select 1 from iqc_purchase_event h where h.report=r.id and h.action='early') as ended
 from iqc_initial_report r left join iqc_flow_event e on e.report=r.id and e.action in ('request','self')
 left join iqc_sign_due v on v.source=e.request_id
 left join lateral (select * from iqc_purchase_event h where h.report=r.id and h.result is not null
   order by h.version desc limit 1) m on true;
grant select on iqc_purchase_rule,iqc_purchase_progress to qms_run;
grant select,insert on iqc_purchase_event,iqc_purchase_receipt to qms_run;
grant select on iqc_purchase_rule,iqc_purchase_event to qms_audit_reader;
