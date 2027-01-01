import {reactive,onUnmounted,nextTick} from 'vue'
import {ElMessage} from 'element-plus'
import {measureRequest,settleOwn} from './measurePending'
import {mayDiscard} from '../src/iqcDialog'
import {attachDecisions} from './decisionEditor'
import {live} from './measureRows'

const copy=v=>JSON.parse(JSON.stringify(v))
const keys=['kind','cause','plan','due','actual','note','images','causeImages','noteImages']
export function blankForm(cause=''){
  return {kind:'永久',cause,plan:'',due:'',actual:'',note:'',images:[],causeImages:[],noteImages:[]}
}
function changeOf(d,pe){
  const {mode,form,reason,delay,category,replacement}=d,target=d.old?.id
  const owner=d.manual?d.name.trim()?{name:d.name.trim()}:null:d.ref?{ref:d.ref}:null
  if(mode==='assign')return {action:mode,owner,reason}
  if(mode==='cause')return {action:mode,cause:form.cause,images:form.causeImages,...pe?{}:{category}}
  if(mode==='replace'||mode==='cancel')return {action:mode,target,reason,...mode==='replace'?{replacement}:{}}
  return {action:'save',target,form,delay,...pe?{}:{category,owner,reason}}
}
export function delayed(d){return !!d.old?.lastPlan&&d.form.due>d.old.lastPlan}
function validate(d){
  if(d.mode==='assign'&&!(d.manual?d.name.trim():d.ref))return '请选择负责人或手填姓名'
  if(d.mode==='cause'&&!d.form.cause.trim())return '请填写原因分析'
  if(d.mode==='replace'&&!d.replacement)return '请选择本次发生的另一条在用措施'
  if(['cancel','replace'].includes(d.mode))return d.reason.trim()?'':'请填写处理原因'
  if(d.mode==='save'||d.mode==='adjust'){
    if(!d.form.plan.trim())return '请填写改善措施'
    if(delayed(d)&&!d.delay.trim())return '预计完成日期推迟，请填写延期原因'
  }
}

// The request slot is scoped to one account, session, issue and occurrence.
// Only its identity survives reload, never the text or image payload.
export function useMeasures(props,role,reload,recheck){
  const pe=role==='pe',actor=props.actor
  let alive=true,token=0
  const request=(r,target=m.target)=>measureRequest(actor,role,r,target)
  const loc=r=>({id:r.id,issue:r.issue,ordinal:r.ordinal,role})
  const m=reactive({draft:null,row:null,modal:false,inline:false,owners:[],busy:false,processing:0,error:'',locked:false,waiting:false,
    get editing(){return !!(m.review||m.modal||m.draft||m.busy||m.processing||m.waiting)},
    get dirty(){return m.review?JSON.stringify(m.review)!==m.reviewInitial:!!m.draft&&JSON.stringify(m.draft)!==m.initial},
    get blocked(){return !!(m.checkPending||m.busy||m.processing||m.waiting||m.locked)},
    processingImage(on){m.processing+=on?1:-1;m.processing=Math.max(0,m.processing)},
    async allowed(){return !m.busy&&!m.processing&&await mayDiscard(m.dirty,m.review?'验证输入':'措施输入')},
    async close(){
      if(!await m.allowed())return
      reset()
      await reload()
    },
    async cancel(){
      if(!await m.allowed())return
      if(m.inline||m.locked)return m.closeClean()
      m.draft=null;m.error=''
    },
    closeClean(){reset();return reload()},
    reset,
    open,edit,save,verify,
    hasPending:r=>!!request(r,'new').read(),
    async image(r,file){
      const n=token
      const result=await props.call('measureImage',{...loc(r),file})
      if(!alive||n!==token||m.hidden)throw Error('权限已变化')
      return result.data
    }
  })
  function reset(){
    token++
    Object.assign(m,{review:null,reviewInitial:'',checkPending:false,row:null,draft:null,owners:[],initial:'',error:'',processing:0,busy:false,locked:false,waiting:false,inline:false,modal:false,target:'new'})
  }
  async function open(row,mode='',item=null,inline=false){
    if(m.busy||m.processing)return
    reset()
    const n=token
    m.row=row;m.modal=!pe&&!inline;m.inline=inline
    if(item)m.target=item.id
    if((item||mode||!row.state.items.length)&&request(row).read()){m.modal=!pe;m.inline=false;m.waiting=true;return verify()}
    if(mode)edit(mode,item)
    if(pe||row.old||!row.edit)return
    try{
      const {items}=await props.call('measureOwners',{id:row.id})
      if(n===token)m.owners=items
    }catch(e){
      if(n!==token)return
      m.error='无法核对负责人名单，请重新打开'
      if(e.status===403)recheck()
    }
  }
  function edit(mode,old){
    if(!m.row||m.draft||m.review||m.blocked)return
    m.target=old?.id||'new'
    if(request(m.row).read()){m.waiting=true;return verify()}
    const state=m.row.state
    const owner=old?.owner??(!old&&state.assigned||null)
    const last=state.reasons.at(-1)
    const source=last?.cause?last:live(state).findLast(a=>a.cause.trim())
    const form=old?copy(Object.fromEntries(keys.map(k=>[k,old[k]]))):blankForm(mode==='cause'?'':source?.cause)
    m.error=''
    m.draft={old,mode,form,category:state.category,ref:owner?.ref||'',manual:!!owner&&!owner.ref,
      name:owner?.name||'',reason:'',delay:'',replacement:''}
    // UI provenance only. Never put it in the command sent to the server.
    if(pe&&!old&&form.cause&&source)m.draft.prefill=source.id
    m.initial=JSON.stringify(m.draft)
  }
  async function finish(done){
    if(!alive)return
    reset()
    ElMessage.closeAll('success')
    ElMessage.success({message:'已保存，操作履历已更新',duration:1500})
    await reload(done.id)
  }
  async function verify(){
    const row=m.row
    if(!row||m.busy||!request(row).read())return
    m.busy=true
    const n=token,req=request(row)
    try{
      const find=cancel=>req.lookup(({key})=>props.call('measureReceipt',{...loc(row),key,cancel}))
      let v=await find(false)
      if(v.state==='unknown')v=await find(true)
      if(n!==token)return
      m.waiting=false
      if(v.state==='done')return finish(v)
      m.error='原请求未保存，请核对后继续。'
    }catch(e){
      if(n!==token)return
      m.error=e.status===403?'已无权核对原请求，请联系项目 QE。':'保存结果待核对，请勿重复提交。'
      if(e.status===403){
        try{
          if(await settleOwn(req,props.call)&&token===n){
            reset()
            ElMessage.warning('请求已结束。当前职责已变化，无法查看原回执。')
            return reload()
          }
        }catch{ /* Until proven settled, keep the per-operation reference. */ }
        recheck()
      }
    }finally{if(n===token)m.busy=false}
  }
  async function save(){
    const d=m.draft,row=m.row
    if(!d||m.blocked)return
    m.error=validate(d)||''
    if(m.error){
      const label=m.error.includes('延期')?'延期原因':m.error.includes('负责人')?'改善负责人':
        m.error.includes('另一条')?'替代措施':m.error.includes('处理原因')?'处理原因':
        d.mode==='cause'?'原因分析':'改善措施'
      await nextTick()
      const input=document.querySelector('.qm-detail [aria-label="'+label+'"],.qpe .form [aria-label="'+label+'"],.qledger [aria-label="'+label+'"],.qpe .qm-buttons [aria-label="'+label+'"]')
      input?.scrollIntoView({block:'nearest'});input?.focus()
      return
    }
    const req=request(row),n=token
    if(req.read()){m.waiting=true;return verify()}
    m.busy=true
    try{
      const data=copy({...loc(row),projectVersion:row.projectVersion,expected:row.expected,change:changeOf(d,pe)})
      const done=await req.send('measureSave',actor.epoch,data,async({operation,...payload})=>{
        try{return await props.call(operation,payload)}
        catch(e){
          if([400,401,403,409,422].includes(e.status))req.rejected(payload)
          throw e
        }
      })
      if(n===token)await finish(done)
    }catch(e){
      if(n!==token)return
      m.busy=false
      if(req.read()){m.waiting=true;return verify()}
      if([409,403].includes(e.status)){
        m.locked=true
        m.error='权限或记录已变动，本次没有覆盖。请核对输入后重新打开。'
        recheck()
      }else m.error=e.status===422?'请核对日期、延期原因、负责人和措施内容，实际完成不能晚于公司今天。':e.message
    }finally{if(n===token)m.busy=false}
  }
  if(!pe)attachDecisions(m,props,reload,recheck,()=>alive)
  onUnmounted(()=>{alive=false;token++})
  return m
}
