-- Review and recurrence share the verification request and its original occurrence.
alter table qe_decision_event drop constraint qe_decision_event_action_check;
alter table qe_decision_event add constraint qe_decision_event_action_check
  check(action in ('verify','close','delay','plan','resume','cancel','reviewPlan','reviewPass','reviewCancel','reopen'));
create unique index qe_one_reopen on qe_decision_event(issue,round_no) where action='reopen';
grant update(round_no) on qe_issue to qms_run;
