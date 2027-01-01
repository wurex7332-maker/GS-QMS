const key=p=>JSON.stringify([p.site,p.number])
const nameKey=p=>JSON.stringify([p.site,p.number,p.code,p.template])
export function urgency(due,now){
  if(!due)return ''
  const left=Date.parse(due)-now
  return left<0?'已超期':left<=43200000?'临近超期':''
}
export function attachDrafts(home,items,reports=[]){
  const submitted=new Map(reports.map(r=>[r.batch,r]))
  const map=new Map(items.map(d=>[d.id,d]))
  const mine=new Set(home.mine)
  const batches=home.batches.map(b=>{
    const draft=map.get(b.id)
    if(!draft)throw Error('批次已变化，请刷新工作台')
    const initial=submitted.get(b.id)
    if(initial?.flow?.mine??draft.mine)mine.add(b.id)
    else mine.delete(b.id)
    return {...b,by:initial?.flow?.by??draft.by,creator:b.by,draft:initial?null:draft,initial}
  })
  return {...home,batches,mine:[...mine]}
}
export function paperRows(home){
  if(!home)return []
  const sites=new Map(home.sites.map(s=>[s.code,s]))
  const names=new Map(home.names.map(r=>[nameKey(r),r.name]))
  const mine=new Set(home.mine)
  const rows=new Map()
  function add(r,mode,status,action,own=false){
    const {paper}=r
    const id=key(paper)
    rows.set(id,{...r,key:id,mode,site:sites.get(paper.site),name:names.get(nameKey(paper)),
      status,action,shared:status==='未检',mine:own||mine.has(r.id)})
  }
  for(const r of home.known)add(r,'known',r.waiting?'来源待核实':'未检',
    r.canStart&&!r.waiting?'开始检验':'查看纸单')
  for(const r of home.active)add(r,'active',r.waiting?'来源待核实':'检验中',r.waiting?'查看检验':'继续检验',true)
  for(const r of home.pending){
    const row=rows.get(key(r.paper))
    const start=row?.mode==='active'?row:null
    // One receipt can have both a personal timer and a separate source issue.
    add({...start,...r,by:start?.by??r.by,issue:r,start},'review','来源待核实',
      r.canResolve?'核实来源':'查看纸单',!!start)
  }
  for(const r of home.batches){
    if(r.initial){
      const {flow,id,status}=r.initial
      if(status==='已完成'){
        rows.delete(key(r.paper))
        continue
      }
      add(r,'batch',status,flow?.canTake?'接手处置':flow?.canAct?'办理处置':id?'查看报告':'')
      continue
    }
    const status=r.draft?.saved?'草稿':'已建批'
    const action=r.draft?.canEdit?'继续检验':r.draft?.canTake?'接手工作':'查看检验'
    add(r,'batch',status,action)
  }
  return [...rows.values()].sort((a,b)=>(a.due||'~').localeCompare(b.due||'~')||b.paper.received.localeCompare(a.paper.received))
}
export function filterRows(rows,{scope,site,supplier,dates,person,search}){
  const term=search?.trim().toLowerCase()
  return rows.filter(r=>{
    const p=r.paper
    return (scope!=='mine'||r.mine)&&(scope!=='shared'||r.shared)&&(!site||p.site===site)&&(!supplier||p.supplier===supplier)&&
      (!dates?.length||p.received>=dates[0]&&p.received<=dates[1])&&(!person||r.by===person)&&
      (!term||[r.site?.name,p.number,p.code,p.lot,p.supplier,r.name,r.by].some(v=>v?.toLowerCase().includes(term)))
  })
}
export function newFilters(scope='mine'){
  return {scope,legacy:false,otherSearch:'',site:'',supplier:'',dates:[],person:'',search:'',status:'全部',sort:{},left:0,top:0,selected:''}
}
export function beijing(value){
  return new Date(value).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai'})
}

// Optional deployment default for a single receiving plant. This only narrows
// new-entry choices. Existing authorized records retain their original site.
export function receiving(home,preferred=import.meta.env?.VITE_IQC_RECEIVING_SITE?.trim()){
  const sites=home?.sites??[]
  const choices=sites.filter(s=>s.start&&(!preferred||s.code===preferred))
  const showSite=sites.length>1&&(!preferred||['active','batches','pending','known']
    .some(k=>home[k].some(r=>r.paper.site!==preferred)))
  return {choices,showSite}
}

export function restoreSite(filters,home,showSite){
  if(!showSite||!home?.sites.some(s=>s.code===filters.site))filters.site=''
  if(!showSite&&filters.sort?.prop==='site.name')filters.sort={}
}
