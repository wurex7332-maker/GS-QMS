import {computed,onBeforeUnmount,ref} from 'vue'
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
  let active=true,serial=0,printing,last
  function reset(){last=undefined}
  function clear(){
    reset();serial++;working.value='';printing?.close();printing=undefined
    rights.value={}
  }
  onBeforeUnmount(()=>{active=false;clear()})
  async function run(operation,template=false){
    const b=book.value
    if(!b||!rights.value[operation]||working.value)return
    const n=++serial
    const current=()=>active&&serial===n&&b.id===book.value?.id
    working.value=template?'template':operation
    try{
      const filter=criteria(snapshot.value)
      const columns=visible.value.map(({name,label,width})=>({name,label,width}))
      const selected=template?[]:lines.value.map(r=>[r.serial,r.measureId])
      const source=await hash([b.id,b.version,b.fieldsVersion,b.layoutVersion,b.day,
        b.decisions.map(d=>[d.issue,d.ordinal,d.version]).sort(),b.voids.map(v=>[v.issue,v.version]).sort()])
      const selection=await hash(selected)
      if(!current())return
      const query={id:b.id,template,filter,columns,source,selection}
      const key=await hash(query)
      if(!current())return
      const stamp=!template&&last?.key===key?last.stamp:await call('issueOutputOpen',{...query,operation})
      if(!current())return
      if(!template)last={key,stamp}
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
      if(current()){reset();ElMessage.error(e.message)}
    }finally{if(n===serial)working.value=''}
  }
  return {clear,reset,rights,working,lines,run}
}
