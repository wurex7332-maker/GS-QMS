import {ref,computed,onBeforeUnmount} from 'vue'
import {ElMessage} from 'element-plus'
import {measureRequest,settleOwn} from '../measurePending'

function base64(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(Error('无法读取源文件，请重新选择'))
    reader.readAsDataURL(file)
  })
}
export function useSubmission(props,emit,context){
  const {id}=props.project
  const request=props.actor&&measureRequest(props.actor,'import',{id,issue:id,ordinal:0})
  const pending=ref(!!request?.read()),validating=ref(false),writing=ref(false),message=ref('')
  const reviewed=ref(null)
  let sequence=0,active=true
  function invalidate(){
    sequence++;reviewed.value=null;validating.value=false;message.value=''
  }
  onBeforeUnmount(()=>{active=false;invalidate()})
  const eligible=computed(()=>reviewed.value?.accepted.length&&!reviewed.value.pictures.some(p=>p.error))
  async function validate(){
    if(validating.value||writing.value||pending.value)return
    invalidate()
    const token=sequence
    validating.value=true
    try{
      const source=context()
      const data=await base64(source.file)
      if(!active||sequence!==token)return
      const report=await props.call('issueImportPreview',{...source.input,data})
      if(active&&sequence===token)reviewed.value=report
    }catch(e){if(sequence===token)message.value=e.message}
    finally{if(sequence===token)validating.value=false}
  }
  function applied(result){
    if(!active)return
    if(result.state==='done'){
      ElMessage.success('已导入 '+result.numbers.length+' 个问题、'+result.accepted.length+' 行，跳过 '+result.skipped.length+' 行')
      emit('complete',result)
    }else{
      invalidate()
      message.value='原请求未生效，请重新核对'
    }
  }
  async function recover(){
    if(!request.read())return
    try{
      const lookup=cancel=>request.lookup(({key})=>props.call('issueImportReceipt',{id,key,cancel}))
      let response=await lookup(false)
      if(response.state==='unknown')response=await lookup(true)
      applied(response)
    }catch(e){
      if(e.status===403&&await settleOwn(request,props.call,'import')){
        if(active){invalidate();message.value='权限已变化，原请求已结束，请重新查阅台账。'}
      }else throw e
    }
  }
  async function submit(){
    if(writing.value||!pending.value&&!eligible.value)return
    writing.value=true
    const token=sequence
    try{
      if(request.read())return await recover()
      const {digest,expires,accepted}=reviewed.value
      const {file,input}=context()
      const data=await base64(file)
      if(!active||sequence!==token)return
      const result=await request.send('issueImport',props.actor.epoch,{...input,data,digest,expires,accepted:[...accepted]},
        async({operation,...cmd})=>{
          try{return await props.call(operation,cmd)}
          catch(e){if([400,401,403,409,422,429].includes(e.status))request.rejected(cmd);throw e}
        })
      applied(result)
    }catch(e){
      invalidate()
      message.value=request.read()?'待核对原请求，切勿重复提交':e.message
      if(request.read())try{await recover()}catch{ /* Retain the pending key. */ }
    }finally{pending.value=!!request.read();writing.value=false}
  }
  return {invalidate,validate,eligible,submit,writing,pending,validating,reviewed,message}
}
