import {onMounted,onUnmounted,provide,reactive} from 'vue'
import {ElMessage} from 'element-plus'
import {labelKey,labelRecovery,requestFor,targetsFor} from './labelClient'

export function useLabels(props,refresh){
  const tracker=requestFor(props.actor)
  const state=reactive({succeeded:0,busy:false,pending:!!tracker.read(),error:'',stale:false,
    get locked(){return this.busy||this.pending},mark,verify,clear})
  function clear(){
    if(!state.locked){state.error='';state.stale=false}
  }
  function guard(e){
    if(state.locked){e.preventDefault();e.returnValue=''}
  }
  onMounted(()=>window.addEventListener('beforeunload',guard))
  onUnmounted(()=>window.removeEventListener('beforeunload',guard))
  provide(labelKey,state)

  async function run(work){
    if(state.busy)return
    state.busy=true
    state.error=''
    let completed=false
    try{
      const r=await work()
      if(r.state==='done'){
        state.succeeded++
        ElMessage.success('已确认 '+r.count+' 批贴标'+(r.waiting?'，其中 '+r.waiting+' 批待复检':''))
        completed=true
      }else if(r.state==='settled'){
        ElMessage.warning('本人贴标请求已结束，当前无权查看原回执。')
        completed=true
      }else state.error=r.state==='void'?'原请求未生效，请核对批次及标签后重试。':'未查到确认结果，请核对或停止未生效请求。'
    }catch(e){
      if(e.status===409)state.stale=true
      state.error=tracker.read()?'结果待核对，请勿重复确认。':e.status===403?
        '贴标资格已变化，请重新核对。':e.message||'确认失败，原选择已保留。'
      if(e.status===403&&!tracker.read()){
        ElMessage.warning(state.error)
        completed=true
      }
    }finally{
      state.pending=!!tracker.read()
      state.busy=false
    }
    if(completed)refresh()
  }
  function verify(cancel=false){
    if(state.pending)return run(()=>labelRecovery(tracker,props.call,cancel))
  }
  function mark(visible,selected,report){
    if(state.locked||state.stale)return
    return run(async()=>{
      const targets=report?[{...report.target}]:targetsFor(visible,selected)
      return tracker.send('labelConfirm',props.actor.epoch,
        {targets,from:report?'report':'desk',note:report?.note||''},async({operation,...data})=>{
          try{return await props.call(operation,data)}
          catch(e){
            if([400,401,403,409,422].includes(e.status))tracker.rejected({operation,key:data.key})
            throw e
          }
        })
    })
  }
  return state
}
