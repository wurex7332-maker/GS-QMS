export const versionName=n=>'V'+String(n).padStart(2,'0')
export const operationName={qeCreate:'建立项目',qeAdvance:'推进阶段',qeUpdate:'项目设置'}
export function memberName(members,id){
  const person=members.find(m=>m.id===id)
  return person?[person.name,person.external].filter(Boolean).join(' · '):'姓名待核对'
}
export function projectChanges(previous,event){
  const before=previous.snapshot,after=event.snapshot
  const changes=[]
  const add=(field,left,right)=>changes.push({field,before:left||'无',after:right||'无'})
  for(const [key,label] of Object.entries({name:'项目名称',spec:'规格',group:'项目组',engineer:'项目工程师'}))
    if(before[key]!==after[key])add(label,before[key],after[key])
  const names=(e,ids)=>ids.map(id=>memberName(e.members,id)).join('、')
  if(before.lead!==after.lead)add('主负责 QE',names(previous,[before.lead]),names(event,[after.lead]))
  if(before.assist.length!==after.assist.length||before.assist.some(id=>!after.assist.includes(id)))
    add('协助 QE',names(previous,before.assist),names(event,after.assist))
  if(JSON.stringify(before.categories)!==JSON.stringify(after.categories))
    add('问题类别',before.categories.join('、'),after.categories.join('、'))
  const phase=p=>p.phases[p.current]
  if(phase(before).id!==phase(after).id)add('当前阶段',phase(before).name,phase(after).name)
  for(const key of ['models','phases']){
    const stages=key==='phases',label=stages?'阶段':'型号'
    const left=new Map(before[key].map(v=>[v.id,v])),right=new Map(after[key].map(v=>[v.id,v]))
    const a=before[key].filter(v=>right.has(v.id)),b=after[key].filter(v=>left.has(v.id))
    if(a.some((v,i)=>v.id!==b[i].id))add(label+'顺序',a.map(v=>v.name).join(' → '),b.map(v=>v.name).join(' → '))
    for(const item of before[key]){
      if(!right.has(item.id)){
        add('移除'+label,item.name,null)
        if(stages&&item.target)add(item.name+' 目标完成日期',item.target,null)
      }
    }
    for(const item of after[key]){
      const old=left.get(item.id)
      if(!old)add('新增'+label,null,item.name)
      else if(old.name!==item.name)add(label+'名称',old.name,item.name)
      if(stages)for(const [k,title] of [['target','目标完成日期'],['end','实际结束日期']])
        if((old?.[k]??null)!==(item[k]??null))add(item.name+' '+title,old?.[k],item[k])
    }
  }
  return changes
}
export function versionRows(events){
  const sorted=[...events].sort((a,b)=>b.version-a.version)
  return sorted.map((e,i)=>{
    const previous=sorted[i+1]
    const changes=previous?projectChanges(previous,e):[]
    const fields=[...new Set(changes.map(c=>c.field))]
    const summary=e.action==='qeUpdate'?
      fields.length?fields.slice(0,2).map(f=>f==='主负责 QE'?'更换主负责 QE':f==='协助 QE'?'调整协助 QE':f).join('，')+
        (fields.length>2?'等 '+fields.length+' 项':''):'保存项目设置':operationName[e.action]
    return {...e,changes,summary}
  })
}
