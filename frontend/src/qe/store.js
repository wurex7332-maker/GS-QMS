import {restoreLegacy} from './trial.js'
import {reactive} from 'vue'
import {seed,copy} from './model'
import {ElMessage} from 'element-plus'

const key='gs-qms:qe-demo:v1'
let source
try { source=localStorage.getItem(key) } catch { source=null }
const initial=source?JSON.parse(source):seed()
for(const p of initial.projects)for(const i of p.issues)restoreLegacy(p,i)
export const db=reactive(initial)

// 保存成功才更新界面，避免图片超出浏览器容量时误报成功。
export function commit(change,onError){
  try{
    if((localStorage.getItem(key)||null)!==(source||null))throw Error('其他页面已更新演示数据，请刷新后再试')
    const draft=copy(db)
    change(draft)
    const value=JSON.stringify(draft)
    localStorage.setItem(key,value)
    source=value
    Object.assign(db,draft)
    return true
  }catch(error){
    const message=error.name==='QuotaExceededError'?'本地容量不足，请减少图片再保存':error.message
    if(onError)onError(message)
    else ElMessage.error(message)
    return false
  }
}
