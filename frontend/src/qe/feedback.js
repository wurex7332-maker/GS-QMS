import {nextTick} from 'vue'

// 先等待弹窗、展开行或校验提示渲染，再定位。只移动焦点，不触发按钮或提交。
export async function locate(selector,root=document,invalid=true){
  await nextTick()
  const item=root?.querySelector(selector)
  if(!item)return
  const control='textarea:not(:disabled),input:not(:disabled):not([type=hidden]),button:not(:disabled)'
  const field=item.matches(control)?item:item.querySelector(control)||item
  const box=field.closest('.photo-field,.el-input,.el-select,.el-textarea,.el-radio-group')||item
  box.scrollIntoView({block:'center',inline:'nearest'})
  if(!field.matches(control))field.setAttribute('tabindex','-1')
  field.focus({preventScroll:true})
  if(!invalid)return
  const scope=box.closest('.el-dialog,.qledger')||root
  scope.querySelectorAll('[data-qe-invalid]').forEach(el=>delete el.dataset.qeInvalid)
  box.dataset.qeInvalid=''
  const clear=()=>{
    delete box.dataset.qeInvalid
    box.removeEventListener('input',clear)
    box.removeEventListener('change',clear)
  }
  box.addEventListener('input',clear)
  box.addEventListener('change',clear)
}

export function report(error,message,selector,root){
  error.value=message
  if(selector)locate(selector,root)
}
