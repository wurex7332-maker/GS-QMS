import {asDate,isComplete} from './trial.js'
import { projects as samples, stages, dates, isClosed } from '../quality/projects.js'

export const categories = ['组装','可靠性测试','客户反馈','结构检查']
export const responsibilities = ['待判定','设计','模具','零件加工','供应商','组装工艺','治具设备','检验标准']
export const testers = ['林悦','孙妍','陈静','周辰']
export const engineers = [...new Set(samples.flatMap(p=>p.issues.map(i=>i.owner)))]
export const specifications = ['05','10','20','30','40','50','60','80']
// 旧项目的系列是产品名称，不把它当成规格。路由、草稿和问题仍关联原 code。
export const projectName = p => p.name || [p.code,p.series].filter(Boolean).join(' · ')
export const projectLabel = p => [projectName(p),p.spec].filter(Boolean).join(' · ')
export function nextProjectCode(projects){
  const codes=new Set(projects.map(p=>p.code))
  let n=1
  while(codes.has('P'+String(n).padStart(4,'0')))n++
  return 'P'+String(n).padStart(4,'0')
}
export function projectOptions(projects,key,customGroups=[]){
  const presets=key==='spec'?specifications:key==='group'?customGroups:[]
  return [...new Set([...presets,...projects.map(p=>p[key]).filter(Boolean)])]
}
export function phasePlan(project){
  return project.phases.map((name,index)=>({name,origin:index,target:project.targets?.[index]||''}))
}
export function applyPlan(project,plan,creating=false){
  const phases=plan.map(s=>s.name.trim())
  if(!phases.length||phases.some(s=>!s))throw Error('请填写每个阶段的名称')
  if(new Set(phases.map(s=>s.toLowerCase())).size!==phases.length)throw Error('阶段名称不能重复')
  if(!creating){
    if(project.phases.slice(0,project.stage+1).some((s,n)=>s!==phases[n]||plan[n].origin!==n))
      throw Error('已开始的阶段请保留原名称和顺序')
    const moves=project.issues.filter(i=>i.check!=null).map(i=>{
      const next=plan.findIndex(s=>s.origin===i.check)
      if(next<0)throw Error('请先调整 '+i.id+' 的验证计划')
      return [i,next]
    })
    for(const [issue,next] of moves)issue.check=next
  }
  project.phases=phases
  project.targets=plan.map(s=>s.target||'')
}
export function ownerOptions(p){
  return [...new Set([...engineers,p.engineer].filter(Boolean))]
}
export const copy = value => JSON.parse(JSON.stringify(value))
export const current = i => i.events.at(-1)
// 只改变显示，旧的项目标识、存量记录和跨项目引用不需要迁移。
export function issueNumber(issue,index=0){
  const number=Number(issue.id.split('-').at(-1))
  return index ? number+'.'+index : number
}
// 旧履历按操作顺序编号，不据此推断发生次数。
export const again=e=>!!(e.recurrence||e.occurrence)
export const occurrenceNo=(i,end=i.events.length)=>issueNumber(i,i.events.slice(0,end).filter(again).length)
export const actionStart=i=>i.events.findLast(e=>e.actionStart!=null)?.actionStart??0
export function eventLabel(i,n){
  const e=i.events[n]
  if(!n||again(e))return occurrenceNo(i,n+1)
  return e.inlineVersion?'履历':'旧履历 '+issueNumber(i,n)
}
const searchText=v=>String(v??'').normalize('NFKC').toLowerCase().trim()
function compact(v){
  return searchText(v).replace(/[\s_·，,、/\-]+/gu,'')
}
export function fuzzyMatch(values,query){
  const terms=searchText(query).split(/\s+/).filter(Boolean)
  if(!terms.length)return true
  const fields=values.map(compact).filter(Boolean)
  return terms.every(word=>{
    const term=compact(word)
    if(!term)return false
    if(fields.some(s=>s.includes(term)))return true
    // 仅中文词允许词内少量间隔。型号和尺寸不能跳数字匹配。
    if(!/^[\u3400-\u9fff]{2,24}$/.test(term))return false
    return fields.some(s=>{
      for(let start=s.indexOf(term[0]);start>=0;start=s.indexOf(term[0],start+1)){
        let j=1
        for(let k=start+1;k<s.length&&k<start+term.length+3;k++){
          if(s[k]===term[j]&&++j===term.length)return true
        }
      }
      return false
    })
  })
}
export function matchesIssue(issue,query,phases=[]){
  const text=searchText(query)
  if(!text)return true
  if(/^\d+(?:\.\d+)?$/.test(text)){
    const [main,follow]=text.split('.')
    return (Number(main)===issueNumber(issue) &&
      (!follow || (Number(follow)>0 && (Number(follow)<=issue.events.filter(again).length ||
        (issue.events[Number(follow)]&&!issue.events[Number(follow)].inlineVersion))))) ||
      issue.number===text
  }
  const actions=issue.actions.flatMap(a=>[a.owner,a.cause,a.plan,a.due,a.finished,a.note,a.evidence,a.reportedActual,a.verifier,a.reportedVerifier,a.recordedVerifier])
  const history=issue.events.flatMap(e=>[e.detail,e.author,e.verified,phases[e.stage],e.before?.title,e.before?.plan,e.before?.cause])
  return fuzzyMatch([issue.id,issue.title,issue.part,issue.number,issue.owner,issue.project,
    issue.type,issue.grade,issue.resp,issue.state||current(issue).status,...issue.models,
    ...actions,...history,...Object.values(issue.extra||{})],text)
}
export function today(){
  const d = new Date()
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
export function seed(){
  const items = copy(samples)
  for(const [index,p] of items.entries()){
    p.phases = [...stages,'量产']
    p.dates = dates.slice(0,p.stage)
    p.assist = [testers[(index+1)%4]]
    p.categories = [...categories]
    for(const [j,i] of p.issues.entries()){
      i.createdBy=p.lead
      i.part=''
      const example=/齿轮/.test(i.title)?'gear':/轴承/.test(i.title)?'bearing':/弹簧/.test(i.title)?'spring':''
      i.pictures=example?['/qe/'+example+'.svg']:[]
      i.extra={}
      i.actions=[]
      for(const event of i.events)Object.assign(event,{owner:i.owner,resp:i.resp})
      if(['待验证','暂时控制'].includes(current(i).status)) i.check=p.stage
      if(current(i).status!=='待分析'){
        const done=current(i).status==='已结案'
        const temp=current(i).status==='暂时控制'
        const [cause,plan]=[
          ['轴承座孔尺寸偏小','修正轴承座孔公差'],['周转防护不足','增加周转隔层'],['定位面加工偏差','修正装配定位面'],
          ['线杯偏心','复核线杯同轴度'],['弹簧预紧不足','调整弹簧预紧力'],['螺纹毛刺','增加去毛刺工序'],
          ['电镀电流不均','调整挂具位置'],['摩擦片磨损','更换摩擦片材料'],['侧盖局部变形','修正侧盖模具']
        ][(index+j)%9]
        const action={
          kind:temp?'临时':'永久',owner:i.owner,cause:i.grade==='A'&&!done?'关键配合尺寸波动':cause,plan:i.grade==='A'&&!done?'调整配合尺寸并复测':plan,
          due:'2026-12-'+(22+j%8),finished:done||temp||current(i).status==='待验证'?current(i).date:'',
          result:done?'有效控制':temp?'暂时控制':'',verifier:current(i).verified,images:[],proof:[],phase:p.stage
        }
        i.actions.push(action)
      }
    }
  }
  const i=items[0].issues[0]
  i.part='侧板'
  i.number='SP-012'
  i.pictures=['/qe/issue.svg']
  i.events[0].detail='线轮右侧边缘与侧板接触，转动时有摩擦声。'
  i.events[1].detail='逐件复核线轮间隙，暂时控制装配偏心。'
  i.events[2].detail='侧板增加定位销。试装后静态间隙均匀，待 30 件负载收线验证。'
  i.actions[0]={...i.actions[0],cause:'侧板定位不足',plan:'增加侧板定位销',images:['/qe/pin.svg'],proof:['/qe/gap.svg']}
  i.actions.unshift({kind:'临时',cause:'装配偏心',plan:'逐件复核线轮间隙',owner:'周扬',due:dates[1],finished:dates[1],result:'暂时控制',verifier:'林悦',phase:1,images:[],proof:[]})
  Object.assign(i.events[1],{action:copy(i.actions[0]),verified:'林悦',status:'暂时控制',control:'暂时控制'})
  Object.assign(i.events[2],{action:copy(i.actions[1]),pictures:[...i.actions[1].images,...i.actions[1].proof]})
  return {projects:items,drafts:[],columns:null,customGroups:[]}
}

export function roleOf(p,user){
  if(p.lead===user)return '主负责 QE'
  if(p.assist.includes(user))return '协助 QE'
  if(user==='品质主管')return '品质主管'
  if(engineers.includes(user) && (p.engineer===user || p.issues.some(i=>i.owner===user||i.actions.some(a=>a.owner===user))))return '工程'
  return ''
}

export function allowed(p,user){
  const role=roleOf(p,user)
  return {lead:role==='主负责 QE',qe:role.endsWith('QE'),engineer:role==='工程',manager:role==='品质主管'}
}

export function register(p,form,user){
  if(!allowed(p,user).qe) throw Error('请由项目 QE 登记')
  if(!form.title.trim()||!form.models.length) throw Error('请填写问题描述并选择适用型号')
  const id=p.code+'-'+String(p.issues.length+1).padStart(3,'0')
  const i={...copy(form),id,title:form.title.trim(),first:p.stage,createdBy:user,actions:[],
    events:[{stage:p.stage,date:today(),author:user,owner:form.owner,resp:form.resp,status:'待分析',control:'待分析',detail:form.title.trim()}]}
  p.issues.push(i)
  return i
}

export function clearCause(actions){
  return actions.some(a=>{
    const cause=a.cause?.trim()
    return cause&&!/^(?:待分析|待确认|待查|待定|未知|不明|未查明|暂无|无|[-—/]+|N\/?A)$/i.test(cause)
  })
}
export function closureBlock(i){
  const actions=i.actions.slice(actionStart(i))
  if(!actions.length)return '请先添加改善措施并验证'
  const pending=actions.filter(a=>!isComplete(a)||!a.result||!a.verifier)
  if(pending.length)return '还有 '+pending.length+' 条措施未验证，请逐条完成验证'
  if(!clearCause(actions))return '结案前请至少填写一条明确的原因分析'
  const last=i.events.findLast(v=>again(v)||v.kind==='验证'||v.kind==='措施')
  if(last?.kind!=='验证'||last.control!=='有效控制'||!last.verified||!last.detail?.trim()||
    current(i).status!=='待验证'||!actions.some(a=>a.result==='有效控制'))
    return '请先验证改善有效，暂时控制或改善无效不能结案'
  return ''
}

// 在同一个 commit 副本中保存。验证人可代填，签核人始终取当前身份。
export function saveVerification(p,i,user,index,form,close=false){
  if(!form.verifier?.trim())throw Error('请填写验证人')
  if(close){
    const actions=i.actions.slice(actionStart(i))
    if(actions.length!==1)throw Error('多条措施请逐条验证后综合确认')
    if(form.result!=='有效控制')throw Error('验证有效后才能确认结案')
    if(!clearCause(actions))throw Error('结案前请至少填写一条明确的原因分析')
  }
  follow(p,i,user,{...form,kind:'验证',index})
  if(close)follow(p,i,user,{kind:'结案',detail:form.detail})
}

export function recordProgress(p,i,user,detail,pictures,check=null){
  if(!detail.trim()&&!pictures.length)throw Error('请填写进展或添加图片')
  follow(p,i,user,{kind:'跟进',status:current(i).status,detail:detail.trim()||'补充进展图片',progress:true,pictures,check})
}

export function follow(p,i,user,form){
  const role=allowed(p,user)
  if(i.voided)throw Error('已作废的问题仅供回查')
  const prev=current(i)
  const closed=isClosed(prev,p)
  const {kind,detail,action,index}=form
  if(!role.qe && !(role.engineer && kind==='措施' && action.owner===user &&
    (index>=0?i.actions[index].owner===user:i.owner===user)))throw Error('没有该项操作权限')
  if(closed && !['复发','复查','取消安排'].includes(kind))throw Error('已结案问题可安排复查或确认复发')
  if(!closed && ['复发','复查'].includes(kind))throw Error('问题尚未结案')
  const e={stage:p.stage,date:today(),time:new Date().toTimeString().slice(0,5),author:user,kind,detail:detail.trim(),pictures:form.pictures||[],status:prev.status,inlineVersion:1}
  if(index>=0 && index<actionStart(i))throw Error('上次发生的措施只供回查')
  if(kind==='措施'){
    const inline=role.qe && typeof form.inlineActual==='string'
    if(!inline&&!action.plan?.trim())throw Error('请填写改善措施')
    if(action.finished&&!asDate(action.finished))throw Error('请选择有效的实际完成日期')
    const a={...copy(action),phase:p.stage,result:'',verifier:'',proof:[],evidence:''}
    // 更新后的措施按本次填写展示，导入原文仍留在原阶段事件。
    delete a.reportedActual
    delete a.reportedVerifier
    if(!inline)delete a.recordedVerifier
    if(index>=0&&!inline)e.priorAction=copy(i.actions[index])
    if(index>=0)i.actions[index]=a
    else i.actions.push(a)
    i.owner=a.owner
    i.resp=form.resp||i.resp
    e.detail=[a.cause,a.plan,a.owner,a.note].filter(Boolean).join(' · ')||'更新措施资料'
    e.pictures=a.images
    e.status=a.finished?'待验证':'改善中'
    e.action=copy(a)
  }else if(kind==='验证'){
    const a=i.actions[index]
    if(!isComplete(a))throw Error('请补齐改善措施、负责人和实际完成日期')
    if(!['有效控制','暂时控制','无效'].includes(form.result)||!e.detail)throw Error('请选择验证结果并填写验证依据')
    a.result=form.result
    if(a.proof?.length)e.priorProof=copy(a.proof)
    a.verifier=user
    a.evidence=e.detail
    if(form.verifier)a.recordedVerifier=form.verifier.trim()
    e.actionIndex=index
    a.proof=e.pictures
    e.verified=user
    e.control=form.result
    e.detail=a.plan+' · '+form.result+' · '+e.detail
    e.status=form.result==='无效'?'改善中':form.result==='暂时控制'?'暂时控制':'待验证'
    e.action=copy(a)
  }else if(kind==='结案'){
    if(!role.qe)throw Error('仅项目主负责或协助 QE 可以结案')
    const blocked=closureBlock(i)
    if(blocked)throw Error(blocked)
    if(!e.detail)throw Error('请填写结案依据')
    const evidence=i.events.findLast(v=>v.kind==='验证')
    e.status='已结案'
    e.verified=evidence.verified
    e.confirmed=user
    e.control='有效控制'
    i.check=null
  }else if(kind==='复发'||kind==='再次发生'){
    if(!e.detail)throw Error('请说明复发情况')
    e.status='改善中'
    e.occurrence=true
    i.pictures=[]
    e.actionStart=i.actions.length
    if(closed){e.recurrence=true;e.control='复发重开'}
    i.check=null
  }else if(kind==='复查'){
    if(form.check==null||form.check==='')throw Error('请选择复查阶段')
    Object.assign(e,{control:prev.control,verified:prev.verified,confirmed:prev.confirmed})
  }else if(['取消安排','暂缓验证','恢复验证'].includes(kind)){
    if(!e.detail)throw Error('请填写处理原因')
    if(kind==='取消安排'){
      if(i.check==null)throw Error('没有验证安排可取消')
      e.detail='取消 '+p.phases[i.check]+' 验证安排 · '+e.detail
      i.check=null
      if(closed)Object.assign(e,{confirmed:prev.confirmed,verified:prev.verified,control:prev.control})
    }else i.deferred=kind==='暂缓验证'?e.detail:''
  }else if(kind==='跟进'){
    if(!e.detail)throw Error('请填写跟进内容')
    if(form.progress)e.progress=true
    e.status=form.status
    if(!['待分析','改善中','待验证','暂时控制'].includes(e.status))throw Error('请选择跟进状态')
    if(form.resp)i.resp=form.resp
    if(form.owner)i.owner=form.owner
  }else throw Error('请选择操作')
  if(form.check!=null && form.check!==''){
    i.check=form.check
    e.check=form.check
    e.detail+=(e.detail?' · ':'')+'安排 '+p.phases[i.check]+' 验证'
  }else if(kind==='验证')i.check=null
  if(!e.detail)throw Error('请填写记录')
  if(['结案','验证','复发','再次发生'].includes(kind))i.deferred=''
  e.control ||= e.status
  e.owner=i.owner
  e.resp=i.resp
  i.events.push(e)
}

export function voidIssue(p,i,user,reason){
  if(!allowed(p,user).lead||i.voided)throw Error('演示仅允许主负责 QE 作废')
  if(!reason?.trim())throw Error('请填写作废原因')
  i.voided={by:user,at:new Date().toLocaleString('zh-CN',{hour12:false}),stage:p.stage,reason:reason.trim()}
}
