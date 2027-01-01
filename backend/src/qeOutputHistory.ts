import type {Client} from 'pg'
import type {Project} from './qeContract.ts'
import type {Table} from './qeOutputContract.ts'
import {local,type Match,type Book} from './qeOutputRows.ts'

const actions={create:'登记',repeat:'再次发生',edit:'修改问题',progress:'普通跟进',verify:'验证',close:'结案',
  plan:'安排验证',cancel:'取消验证安排',delay:'暂缓验证',resume:'恢复验证',reviewPlan:'安排复查',
  reviewCancel:'取消复查',reviewPass:'复查通过',reopen:'确认复发'}
const join=(...parts:(string|undefined)[])=>parts.filter(Boolean).join(' · ')
type Original={issue:string,version:number,target:string|null,no:string,actual:string,verifier:string,
  verification:string,note:string,owner:string,title:string|null}
async function sources(db:Client,id:string,check:boolean){
  const {rows}=await db.query<Original>(`select r.issue,e.version,m.target,r.original->>'no' as no,
    r.original->>'actual' as actual,r.original->>'owner' as owner,r.original->>'note' as note,
    r.original->'cells'->'title'->>0 as title,
    case when $2 then r.original->>'verifier' end as verifier,
    case when $2 then r.original->>'verification' end as verification
    from qe_import_row r join qe_issue_event e on r.entry=e.request_id
    left join qe_measure_event m on m.request_id=r.measure where r.project=$1`,[id,check])
  return new Map(rows.map(r=>[r.issue+':'+r.version,r]))
}

export async function history(db:Client,matches:Match[],id:string,check:boolean):Promise<Table>{
  const source=await sources(db,id,check)
  const values:string[][]=[]
  for(const {row,serial,targets,voided} of matches){
    const events=new Map<number,string[]>()
    const sequence=(target:string|null)=>target?String(row.changes.at(-1)?.after.items.find(i=>i.id===target)?.no??'').padStart(2,'0'):''
    for(const e of row.events){
      const orig=source.get(e.issue+':'+e.version)
      const common=!orig?.target||targets.has(orig.target)
      if(!common&&e.action==='progress'&&!orig?.title)continue
      const info=common?orig:undefined
      events.set(e.version,[serial,e.phase,local(e.at),actions[e.action],sequence(info?.target??null),e.entry.description,
        e.author,info?.owner??'',orig?.no??'',info?.actual??'',info?.note??'',...check?[info?.verifier??'',info?.verification??'']:[]])
    }
    for(const e of row.changes){
      if(e.target&&!targets.has(e.target))continue
      const m=e.after.items.find(i=>i.id===e.target)
      const text=m?join(m.cause,m.plan,m.due,m.actual,m.note,e.reason,e.delay):
        join(e.label==='补充原因'?e.after.reasons.at(-1)?.cause:'',e.reason)
      events.set(e.version,[serial,e.phase,local(e.at),e.label,sequence(e.target),text,e.author,
        (m?.owner??e.after.assigned)?.name??'','','',''])
    }
    if(check)for(const e of row.decision.events){
      if(e.target&&!targets.has(e.target))continue
      const v=e.body
      events.set(e.version,[serial,e.stage,local(e.at),actions[e.action],sequence(e.target),
        join(v.result,v.reason,v.evidence,v.phaseName,v.resume),e.author,'','','','','','',v.verifier??''])
    }
    if(voided&&row.latest)events.set(voided.version,[serial,voided.phase,local(voided.at),'整项作废','',voided.reason,voided.author])
    for(const [,cells] of [...events].sort(([a],[b])=>a-b)){
      while(cells.length<(check?14:11))cells.push('')
      values.push(cells)
    }
  }
  return {titles:['发生编号','阶段','时间','操作','措施序号','跟进内容','记录人','负责人','原表 NO','原表实际完成','原表备注',
    ...check?['原表验证人','原验证阶段','验证人']:[]],
    widths:[12,12,19,16,10,52,14,14,12,17,22,...check?[14,14,14]:[]],values}
}

export function template(p:Project,b:Book,check:boolean){
  const titles=['NO','问题点说明','等级','阶段','原因分析','对策','对策类型','负责人','预计完成','实际完成日期','完成备注',
    ...check?['验证人','验证阶段']:[],'类别','涉及型号','零件名称','料号','责任类别',...b.fields.filter(f=>f.active).map(f=>f.label)]
  const values=[['项目',p.name+' · '+p.spec],['当前阶段',b.phase],['阶段',p.phases.slice(0,p.current+1).map(s=>s.name).join('、')],
    ['编号','原表编号仅关联本表同类别的主问题与明细。请在预览中区分普通跟进和再次发生。'],
    ['等级','首条空白为 B，明细空白沿用同组主问题等级。'],['类别',b.categories.join('、')],
    ['涉及型号',p.models.map(m=>m.name).join('、')],['对策类型','临时或永久，有对策时逐行核对。'],
    ['原表资料','姓名和验证记录仅保留原文，不自动授权或签核。实际完成日期不能晚于今天。'],
    ['图片','请嵌入对应行列，核对归属后再导入。单文件不超过 50 MB，每次不超过 500 行。']]
  return {ledger:{titles,widths:titles.map(v=>v==='问题点说明'?42:18),values:[]},history:{titles:['字段','填写说明'],widths:[20,80],values}}
}
