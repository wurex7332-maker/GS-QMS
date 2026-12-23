import {defineComponent,h,mergeProps,nextTick,onBeforeUnmount} from 'vue'
import {ElDialog as ElementDialog,ElMessageBox as MessageBox} from 'element-plus'
import './iqcDialog.css'

let sequence=0
const token=()=>'iqc-layer-'+(++sequence)
function clampOffset(position,low,high){
 return Math.max(low,Math.min(position,Math.max(low,high)))
}

// 每次打开仅绑定本层标题栏。使用独立 translate，避免覆盖 Element Plus 的过渡与居中变换。
function attach(id){
 const box=document.querySelector('.'+id)
 const head=box?.querySelector('.el-dialog__header,.el-message-box__header')
 if(!head)return ()=>{}
 let dx=0,dy=0,drag=null
 function moveTo(x,y){
   const rect=box.getBoundingClientRect()
   const left=rect.left-dx,top=rect.top-dy
   dx=clampOffset(x,6-left,document.documentElement.clientWidth-rect.width-left-6)
   dy=clampOffset(y,6-top,window.innerHeight-rect.height-top-6)
   box.style.translate=dx+'px '+dy+'px'
 }
 function start(e){
   if(e.target!==head||e.button!==0||!e.isPrimary)return
   e.preventDefault()
   drag={id:e.pointerId,x:e.clientX-dx,y:e.clientY-dy}
   head.setPointerCapture(e.pointerId)
 }
 function move(e){
   if(e.pointerId===drag?.id)moveTo(e.clientX-drag.x,e.clientY-drag.y)
 }
 function end(e){
   if(e.pointerId!==drag?.id)return
   drag=null
   if(head.hasPointerCapture(e.pointerId))head.releasePointerCapture(e.pointerId)
 }
 function adjust(){if(box.offsetWidth)moveTo(dx,dy)}
 const observer=new ResizeObserver(adjust)
 observer.observe(box)
 window.addEventListener('resize',adjust)
 const handlers={pointerdown:start,pointermove:move,pointerup:end,pointercancel:end,lostpointercapture:end}
 for(const [key,fn] of Object.entries(handlers))head.addEventListener(key,fn)
 return ()=>{
   observer.disconnect()
   window.removeEventListener('resize',adjust)
   for(const [key,fn] of Object.entries(handlers))head.removeEventListener(key,fn)
   box.style.removeProperty('translate')
 }
}

export const ElDialog=defineComponent({
 name:'IqcDialog',inheritAttrs:false,
 setup(_, {attrs,slots}){
  const id=token()
  let detach
  const reset=()=>{detach?.();detach=null}
  onBeforeUnmount(reset)
  return ()=>h(ElementDialog,mergeProps({appendToBody:true,closeOnClickModal:false},attrs,{
   class:['iqc-layer',id],onOpened(){reset();detach=attach(id)},onClosed:reset
  }),slots)
 }
})
export const ElMessageBox={
 async confirm(message,title,options={}){
   const id=token()
   const result=MessageBox.confirm(message,title,{
    ...options,customClass:'iqc-layer '+id,closeOnClickModal:false,
    confirmButtonClass:'el-button--danger is-plain'
   })
   await nextTick()
   const detach=attach(id)
   try{return await result}finally{detach()}
 }
}
export async function mayDiscard(changed,subject){
 if(!changed)return true
 try{
  await ElMessageBox.confirm('尚未保存的'+subject+'将丢失。','放弃未保存的修改？',{confirmButtonText:'放弃修改',cancelButtonText:'继续编辑'})
  return true
 }catch{return false}
}
