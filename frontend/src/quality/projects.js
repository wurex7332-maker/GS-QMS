import {issueState} from '../qe/trial.js'
// 按项目生成独立演示问题。每个阶段只读取当时的验证与确认事实。
export const stages=['FOT','TR','TR2','SS']
export const dates=['2026-09-10','2026-10-12','2026-11-18','2026-12-19']
const examples=[
  // 代号、系列、当前阶段、累计、已结、A级未结、待验证、暂控、新增已结、阶段新增
  ['RX','水滴轮',2,8,3,1,2,1,0,3],['RS','纺车轮',3,24,18,1,3,2,5,6],
  ['LT','鼓轮',1,16,14,0,1,0,2,4],['NX','海钓轮',0,12,7,1,2,1,7,12],
  ['AX','远投轮',1,18,11,2,3,1,4,7],['BC','微物轮',2,15,12,0,1,1,2,3],
  ['CK','鼓轮',3,29,25,1,2,1,3,4],['DL','纺车轮',1,10,5,2,2,2,3,5],
  ['EL','船钓轮',0,9,3,0,1,1,3,9],['FX','水滴轮',2,21,15,2,2,2,3,6],
  ['GX','海钓轮',3,32,30,0,1,0,4,4],['HT','纺车轮',1,14,8,0,3,1,3,6],
  ['JP','鼓轮',2,17,13,1,2,1,2,5],['KS','远投轮',3,26,24,0,1,1,3,4],
  ['MP','微物轮',1,13,9,0,2,1,4,6],['ZX','水滴轮',0,11,6,1,2,1,6,11],
]
const descriptions=['线轮与侧板干涉','逆止机构偶发打滑','主齿轮啮合卡滞','抛投后线杯回位不良','泄力机构间歇失效','传动轴受力后松脱','导线环异常卡线','逆止滚针打滑','离合机构无法复位','高负载收线时卡死','摇臂固定螺钉松脱','制动组件失效']
const routine=['轴承压入偏紧','摇臂表面擦伤','间隙偏大','线杯运转异响','弹簧回位慢','螺纹配合偏紧','电镀外观不均','疲劳后扭矩偏低','侧盖配合不平']
const owners=['陈凯','何川','张帆','秦明','周扬','罗松','林舟','郑宁','王宁','吴青','徐航','高杰']
const responsible=['设计','零件加工','组装工艺','供应商','待判定']
const types=['组装','可靠性测试','客户反馈','结构检查']
const leads=['林悦','孙妍','陈静','周辰']
export function isClosed(event,project){
  return event.control==='有效控制' && event.verified && (event.confirmed===project.lead || project.assist?.includes(event.confirmed)===true) && !event.recurrence
}
function snapshot(project,stage,status,recurrence=false){
  const done=status==='已结案'
  return {stage,date:dates[stage],status,recurrence,
    control:done?'有效控制':recurrence?'复发重开':status,
    verified:done||status==='暂时控制'?project.lead:'',
    confirmed:done?project.lead:'',
    detail:done?'验证样件 10 件，未复现，主负责 QE 已确认。':recurrence?'复查再次出现，沿用原问题编号。':
      status==='暂时控制'?'临时措施已执行，仍需验证永久对策。':'尚未完成有效控制验证。'}
}
function seed(){
  let urgent=0,bc=0,open=0
  return examples.map(([code,series,stage,total,closed,a,pending,temp,doneNew,fresh],i)=>{
    const project={code,series,stage,group:'工程'+['一','二','三'][i%3]+'组',engineer:owners[i%12],
      lead:leads[i%4],models:[code+'-100',code+'-200']}
    let left=0
    project.issues=Array.from({length:total},(_,j)=>{
      const added=j>=total-fresh
      const first=added?stage:Math.floor(j*stage/(total-fresh))
      const done=added?j>=total-doneNew:j>=total-fresh-(closed-doneNew)
      const isA=!done && left<a
      const status=done?'已结案':left<pending?'待验证':left<pending+temp?'暂时控制':(j+i)%2?'改善中':'待分析'
      if(!done)left++
      const grade=isA?'A':done?['B','B','C','A'][j%4]:bc++%10<7?'B':'C'
      const resp=done?responsible[j%4]:responsible[[23,41,55,65,72].findIndex(x=>open<x)]
      if(!done)open++
      const issue={id:code+'-'+String(j+1).padStart(3,'0'),first,grade,resp,owner:isA?owners[urgent]:owners[(j+i)%12],
        title:isA?descriptions[urgent++]:routine[(i+j)%routine.length]+' · '+(j+1)+' 号样件',
        type:types[(i+j)%4],models:j%3===0?project.models:[project.models[j%2]],events:[]}
      for(let k=first;k<=stage;k++){
        issue.events.push(snapshot(project,k,k===stage?status:k===first?'待分析':'改善中'))
      }
      return issue
    })
    return project
  })
}
export const projects=seed()

// PRD §6.2 单独的两问题示例，避免污染 16 项目母数。
export const replay={code:'示例',series:'阶段复盘',stage:3,group:'工程一组',engineer:'陈凯',lead:'林悦',models:['样机 A','样机 B']}
replay.issues=[
  {id:'问题甲',title:'线轮与侧板干涉',grade:'A',resp:'设计',type:'组装',first:0,owner:'陈凯',models:replay.models,
    events:['待分析','已结案','改善中','已结案'].map((state,k)=>snapshot(replay,k,state,k===2))},
  {id:'问题乙',title:'摇臂表面擦伤',grade:'B',resp:'供应商',type:'客户反馈',first:1,owner:'何川',models:['样机 A'],
    events:['待验证','已结案','已结案'].map((state,k)=>snapshot(replay,k+1,state))}
]
export const ratio=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—'
export function tally(list){
  const closed=list.filter(x=>x.closed)
  const fresh=list.filter(x=>x.first===x.event.stage)
  const doneNew=fresh.filter(x=>x.closed)
  const pending=list.filter(x=>!x.closed)
  return {list,closed,fresh,doneNew,pending,urgent:pending.filter(x=>x.grade==='A'),
    verify:pending.filter(x=>x.event.status==='待验证'),temp:pending.filter(x=>x.event.status==='暂时控制'),
    relapsed:list.filter(x=>x.events.some(e=>e.recurrence))}
}

export function atStage(p,stage=p.stage,filter={}){
  const list=[]
  for(const issue of p.issues){
    if(issue.voided && stage>=issue.voided.stage)continue
    const events=issue.events.filter(e=>e.stage<=stage)
    const last=events.at(-1)
    if (!last)continue
    // 历史阶段沿用当时事件，不以当前措施回算。
    const event={...last,stage}
    if(stage===p.stage&&issue.actions&&!issue.voided)event.status=issueState(issue)
    const firstDate=events[0].date
    if(filter.range && (firstDate<filter.range[0]||firstDate>filter.range[1]))continue
    const historical=stage<p.stage?last.snapshot||issue.events.find(e=>e.stage>stage&&e.before)?.before:null
    const models=historical?.models||issue.models
    if(filter.model&&!models.includes(filter.model))continue
    if(filter.status&&event.status!==filter.status)continue
    const row={...issue,models,title:historical?.title??issue.title,grade:historical?.grade??issue.grade,
      type:historical?.type??issue.type,owner:stage===p.stage?issue.owner:event.owner??historical?.owner??issue.owner,
      resp:event.resp??historical?.resp??issue.resp}
    if(['type','owner','grade','resp'].some(k=>filter[k]&&filter[k]!==row[k]))continue
    list.push({...row,events,event,project:p.code,lead:p.lead,closed:isClosed(event,p)})
  }
  return {...tally(list),project:p,stage,key:p.code+':'+stage}
}
