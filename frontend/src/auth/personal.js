import {grants} from './grants.js'
import {follow,projectName,roleOf} from '../qe/model.js'
import {activeActions,canAssign,completion,issueState,pendingState} from '../qe/trial.js'

// PE 的办理资格不从“参加了项目”推导。菜单、权限表、筛选与提交共用同一范围。
export function peAccess(db,person){
  const {can,sources}=grants(db,person)
  const entries=sources('myView')
  return {view:can('myView'),edit:can('actions'),modify:can('editAction'),history:can('myHistory'),
    feedback:can('feedback'),name:person.name,entries,can}
}
export function personalRights(pe){
  return pe.entries.flatMap(({source,scope,keys})=>{
    const limit=scope.projects?scope.projects.join('、')+' · ':''
    const has=k=>keys.includes(k)
    const actions=[has('actions')?'填写原因、改善措施及完成情况':'',has('editAction')?'编辑本人措施':''].filter(Boolean)
    const rows=[{target:'本人改善事项',view:limit+'本人负责的未结问题及措施',action:actions.join('、')||'仅查看',
      condition:actions.length?'仅本次在用措施或明确指派给本人的无措施问题':'未授予填写权限',source}]
    if(has('feedback'))rows.push({target:'QE 反馈',view:limit+'本人措施的验证结果及依据',action:'仅查看',condition:'验证与结案由项目 QE 处理',source})
    if(has('myHistory'))rows.push({target:'已结问题',view:limit+'本人负责的已结问题',action:'仅查看',condition:'不得改写历史记录',source})
    return rows
  })
}
function relevant(issue,pe){
  return pe.view&&!issue.voided&&canAssign(issue,pe.name)
}
export function personalRows(projects,pe){
  if(!pe.view)return []
  const rows=[]
  for(const p of projects){
    if(!pe.can('myView',p))continue
    for(const i of p.issues){
      if(!relevant(i,pe))continue
      const closed=issueState(i)==='已结案'
      if(closed&&!pe.can('myHistory',p))continue
      const own=activeActions(i).filter(a=>a.owner===pe.name)
      const state=closed?'已结案':pendingState({events:[],actions:own})
      const measures=own.map(a=>({
        index:i.actions.indexOf(a),kind:a.kind,plan:a.plan,cause:a.cause,due:a.due,
        finished:completion(a).actual,note:completion(a).note,images:[...(a.images||[])],
        ...(pe.can('feedback',p)?{result:a.result,verifier:a.verifier,evidence:a.evidence}:{}),
      }))
      rows.push({add:pe.can('actions',p),modify:pe.can('editAction',p),id:i.id,code:p.code,project:projectName(p),phase:p.phases[p.stage],
        title:i.title,grade:i.grade,state,closed,measures})
    }
  }
  const order=['待分析','改善中','暂时控制','待验证','待结案','已结案']
  return rows.sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state)||
    (a.measures.at(-1)?.due||'').localeCompare(b.measures.at(-1)?.due||''))
}
// 提交只接受本人可填写的字段。复用原流程，不接受表单传入的责任人或验证结论。
export function savePersonal(projects,pe,record,form){
  if(!pe.edit&&!pe.modify)throw Error('当前账号无权填写改善措施')
  const project=projects.find(p=>p.code===record.code)
  const issue=project?.issues.find(i=>i.id===record.id)
  if(!issue||!relevant(issue,pe)||roleOf(project,pe.name)!=='工程'||issueState(issue)==='已结案')
    throw Error('当前问题已不在本人可办理范围内')
  const index=form.index
  if(!pe.can(index===-1?'actions':'editAction',project))throw Error('当前项目无权填写或编辑')
  const old=issue.actions[index]
  if(index!==-1&&(!Number.isInteger(index)||!old||old.owner!==pe.name||!activeActions(issue).includes(old)))
    throw Error('只能修改本人当前在用的改善措施')
  const action={kind:'永久',noteImages:[],causeImages:[],...old,owner:pe.name,
    cause:form.cause.trim(),plan:form.plan.trim(),due:form.due||'',finished:form.finished||'',
    note:form.note||'',images:[...form.images]}
  follow(project,issue,pe.name,{kind:'措施',detail:'',index,action,resp:issue.resp})
}
