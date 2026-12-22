import {onMounted,onBeforeUnmount} from 'vue'
import './dialogDrag.css'

// ElMessageBox 挂在 body 下。只处理 QE 明确标记的弹窗，不改变全局组件配置。
export function useQeDialogDrag(){
  let drag=null
  function start(e){
    if(drag||!e.isPrimary||e.button!==0)return
    const target=e.target
    if(!target.matches('.el-dialog__header,.el-message-box__header,.el-message-box__title,[data-qe-grip]'))return
    const box=target.closest('.qe-movable')
    if(!box||!target.closest('.el-dialog__header,.el-message-box__header'))return
    const rect=box.getBoundingClientRect()
    e.preventDefault()
    box.setPointerCapture(e.pointerId)
    drag={box,id:e.pointerId,x:e.clientX-rect.left,y:e.clientY-rect.top}
  }
  function move(e){
    if(drag?.id!==e.pointerId)return
    const {box,x,y}=drag
    box.style.setProperty('--qe-left',(e.clientX-x)+'px')
    box.style.setProperty('--qe-top',(e.clientY-y)+'px')
    box.dataset.qeMoved=''
  }
  function stop(e){
    if(drag?.id!==e.pointerId)return
    const {box}=drag
    drag=null
    // 下移压缩正文时保持当前输入框可见，不改变焦点或触发提交。
    const field=document.activeElement
    if(box.contains(field)&&field.matches('input,textarea')){
      field.scrollIntoView({block:'nearest',inline:'nearest'})
    }
  }
  const events={pointerdown:start,pointermove:move,lostpointercapture:stop,pointercancel:stop,pointerup:stop}
  onMounted(()=>{
    for(const [name,fn] of Object.entries(events))document.addEventListener(name,fn)
  })
  onBeforeUnmount(()=>{
    for(const [name,fn] of Object.entries(events))document.removeEventListener(name,fn)
    drag=null
  })
}
