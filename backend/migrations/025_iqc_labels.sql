-- FLOW-04. The same group key protects one or many confirmations.
create table iqc_label_request(
  actor uuid not null references directory_person(person_id),
  account uuid not null references auth_account,
  request_key text not null, digest text not null, request_id uuid not null unique,
  source text not null check(source in ('desk','report','void')),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(actor,account,request_key), unique(request_id,actor,account)
);
create table iqc_label_event(
  id uuid primary key, request_id uuid not null, batch uuid not null, report uuid not null,
  decision uuid not null, outcome text not null, label text not null, final boolean not null,
  actor uuid not null, account uuid not null, author text not null, note text not null,
  role_id uuid not null references role_template, role_version integer not null,
  version integer not null check(version>0),ordinal integer not null check(ordinal>0),
  marked_at timestamptz not null default clock_timestamp(),
  foreign key(report,batch) references iqc_initial_report(id,batch),
  foreign key(request_id,actor,account) references iqc_label_request(request_id,actor,account),
  unique(request_id,batch),unique(batch,decision),unique(request_id,ordinal),unique(batch,version),
  check(outcome in ('合格','接受入库','特采','加工','挑选','退货')),
  check(label=case outcome when '加工' then '待加工标签' when '挑选' then '待挑选标'
    when '特采' then '特采标' when '退货' then '不合格标' else '合格标' end),
  check(final=(outcome not in ('加工','挑选')))
);
create index iqc_label_trace on iqc_label_event(report,marked_at,id);
-- Only the current decision can supply an active completion or reinspection.
-- Pending/rejected purchase requests leave this identity unchanged.
create view iqc_label_state as
 select v.*,l.label as marked,l.final,l.id as execution,l.author,l.marked_at,l.actor,
    coalesce((select max(h.version) from iqc_label_event h where h.batch=v.batch),0) as version
 from (select r.id report,r.batch,p.progress,coalesce(e.actor,r.actor) handler,
    case when r.conclusion='合格' then r.request_id else p.origin end origin,
    case when r.conclusion='合格' then '合格' else p.effective end outcome
    from iqc_initial_report r join iqc_purchase_progress p on p.report=r.id
    left join lateral (select actor from iqc_flow_event where report=r.id order by version desc limit 1) e on true
 ) v left join iqc_label_event l on l.batch=v.batch and l.report=v.report and l.decision=v.origin;
create view iqc_label_completion as
 select batch,report,origin decision,execution,actor,marked_at from iqc_label_state where final;
create view iqc_label_recheck as
 select batch,report,origin as decision,execution,handler,marked_at from iqc_label_state where not final;
grant select,insert on iqc_label_request,iqc_label_event to qms_run;
grant select on iqc_label_state,iqc_label_completion,iqc_label_recheck to qms_run;
grant select on iqc_label_event to qms_audit_reader;
