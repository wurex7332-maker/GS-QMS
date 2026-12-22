import {ElMessageBox} from 'element-plus'
export async function discardChanges(dirty){
  if(!dirty)return true
  try{
    await ElMessageBox.confirm('当前内容尚未保存。放弃后将丢失本次输入，已保存的记录不受影响。','放弃本次编辑？',{
      customClass:'qe-movable',confirmButtonText:'放弃修改',cancelButtonText:'继续填写',type:'warning',closeOnClickModal:false
    })
    return true
  }catch{return false}
}
