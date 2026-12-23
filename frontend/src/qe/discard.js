import {ElMessageBox} from 'element-plus'
export async function discardChanges(dirty){
  if(!dirty)return true
  try{
    await ElMessageBox.confirm('当前内容尚未保存。放弃后将丢失本次输入，已保存的记录不受影响。','放弃本次编辑？',{
      customClass:'qe-movable',confirmButtonType:'danger',confirmButtonText:'放弃修改',cancelButtonText:'继续填写',closeOnHashChange:false,type:'warning',closeOnClickModal:false
    })
    return true
  }catch{return false}
}
export async function confirmRemoval(message,title,action){
  try{
    await ElMessageBox.confirm(message,title,{customClass:'qe-movable',type:'warning',confirmButtonType:'danger',
      confirmButtonText:action,cancelButtonText:'取消',closeOnClickModal:false})
    return true
  }catch{return false}
}
