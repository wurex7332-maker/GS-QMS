import {ref} from 'vue'

// 复用 QE 原有的标签页身份，让工作台和共用左栏在切换演示身份后同步。
const key = 'gs-qms:qe-demo:identity'
let initial
try { initial = sessionStorage.getItem(key) } catch {}
export const demoUser = ref(initial)

export function rememberDemoUser(name) {
  try { sessionStorage.setItem(key, name) } catch {}
}
