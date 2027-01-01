import {computed,onBeforeUnmount,ref,shallowRef} from 'vue'
import {ElMessage} from 'element-plus'
import {outputRows} from './qeOutputRows'
import {download} from './qeWorkbook'
import {preparePrint} from './qePrint'

async function hash(value){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
function criteria(q){
  const {query,grade,phase,model,category,mode,desc,filters}=q
  return JSON.parse(JSON.stringify({query,grade:grade||'',phase:phase||'',model:model||'',category:category||'',mode,desc,filters}))
}
export function useOutput(call,book,snapshot,layout,filtered,labels){
  const rights=ref({}),working=ref('')
  const visible=computed(()=>layout.value.filter(c=>c.visible||c.name==='description').map(c=>({...c,visible:true})))
  const lines=computed(()=>book.value&&(rights.value.export||rights.value.print)?
    outputRows(filtered.value,snapshot.value,labels.value,visible.value):[])
  let active=true,serial=0,printing
  const saved=shallowRef()
  const query=computed(()=>({id:book.value?.id,filter:criteria(snapshot.value),
    columns:visible.value.map(({name,label,width})=>({name,label,width}))}))
  const key=computed(()=>JSON.stringify([query.value.id,query.value.filter]))
  const sourceRows=computed(()=>{
    const b=book.value
    return [b.id,b.version,b.fieldsVersion,b.layoutVersion,b.day,
      b.decisions.map(d=>[d.issue,d.ordinal,d.version]).sort(),b.voids.map(v=>[v.issue,v.version]).sort()]
  })
  const matches=computed(()=>lines.value.map(r=>[r.serial,r.measureId]))
  const previous=computed(()=>saved.value&&book.value&&saved.value.key===key.value?saved.value:null)
  const stale=computed(()=>!!previous.value&&(previous.value.invalid||
    previous.value.scope!==JSON.stringify([query.value.columns,matches.value])))
  const notice=computed(()=>{
    if(!previous.value)return ''
    if(stale.value)return '输出范围已变化，请刷新后再输出'
    const changed=previous.value.version!==JSON.stringify(sourceRows.value)
    return (changed?'台账已更新，仍输出原版本 · ':'输出版本 · ')+previous.value.stamp.dataVersion.slice(0,8)
  })
  function reset(){saved.value=undefined}
  // A background read may update the screen, but never silently renew a query.
  async function recheck(){
    const prior=previous.value
    if(!prior||prior.invalid)return
    const {id,snapshotId,operation}=prior.stamp
    try{await call('issueOutputCheck',{id,snapshotId,operation})}
    catch{if(saved.value===prior)saved.value={key:prior.key,invalid:true}}
  }
  function clear(){
    reset();serial++;working.value='';printing?.close();printing=undefined
    rights.value={}
  }
  onBeforeUnmount(()=>{active=false;clear()})
  async function run(operation,template=false){
    const b=book.value
    if(!b||!rights.value[operation]||working.value||!template&&stale.value)return
    const n=++serial
    const current=()=>active&&serial===n&&b.id===book.value?.id
    working.value=template?'template':operation
    try{
      const selected=template?[]:matches.value
      const last=template?null:previous.value
      let stamp=last?.stamp
      if(!stamp){
        const input=query.value,queryKey=key.value,version=JSON.stringify(sourceRows.value)
        const source=await hash(sourceRows.value)
        const selection=await hash(selected)
        if(!current())return
        stamp=await call('issueOutputOpen',{...input,operation,template,source,selection})
        if(!current())return
        if(!template)saved.value={key:queryKey,version,stamp,scope:JSON.stringify([input.columns,selected])}
      }
      const ref={id:b.id,operation,snapshotId:stamp.snapshotId}
      const data=await call('issueOutputRead',ref)
      if(!current()||operation==='print'&&data.ledger.values.length!==selected.length)return
      const bytes=operation==='export'?data.excel:null
      const latest=await call('issueOutputCheck',ref)
      if(!current()||latest.dataVersion!==stamp.dataVersion)return
      if(bytes)download(bytes,stamp)
      else{
        printing?.close()
        printing=preparePrint(data.ledger,stamp)
        printing.print()
      }
    }catch(e){
      if(current()){
        if(!template&&[403,409].includes(e.status))saved.value={key:key.value,invalid:true}
        ElMessage.error(e.message)
      }
    }finally{if(n===serial)working.value=''}
  }
  return {clear,reset,recheck,notice,stale,rights,working,lines,run}
}
