import {checkFile,checkBudget} from './archive.js'

const create=()=>new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
export function previewSession(update,createWorker=create){
  let active
  function cancel(){
    if(!active)return
    const current=active
    active=undefined
    clearTimeout(current.timer)
    current.worker.terminate()
  }
  function clear(){cancel();update({})}
  function open(files,budget){
    clear()
    try{
      if(files?.length!==1)throw Error('每次请选择一个 Excel 文件')
      const file=files[0]
      checkFile(file)
      checkBudget(budget)
      const worker=createWorker()
      const current={worker}
      active=current
      const finish=result=>{
        if(current!==active)return
        cancel()
        update({...result,name:file.name})
      }
      worker.onerror=()=>finish({error:'读取失败，请重新选择文件'})
      worker.onmessageerror=worker.onerror
      worker.onmessage=e=>finish(e.data)
      current.timer=setTimeout(()=>finish({error:'解析超时，请拆分文件后重试'}),budget.timeMs)
      update({busy:true,name:file.name})
      worker.postMessage({file,budget:{...budget}})
    }catch(e){cancel();update({error:e.message})}
  }
  return {open,clear}
}
