export const reviewNames={reviewPlan:'安排复查',reviewPass:'复查通过',reviewCancel:'取消复查安排',reopen:'复发重开'}
export const reviewMessages={reviewPlan:'已保存复查安排',reviewPass:'复查通过，保留原结案',
  reviewCancel:'已取消复查安排，保留原结案',reopen:'已确认复发并重开原问题'}
export function reviewDraft(action){
  return {action,phase:null,reviewing:true,description:'',images:[]}
}
export const dueForReview=row=>!row.future.some(s=>s.id===row.plannedId)
