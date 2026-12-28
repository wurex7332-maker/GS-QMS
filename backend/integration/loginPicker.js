// Local acceptance tooling only. Neither the HTTP server nor the Vue bundle
// imports this module. The launcher owns the password store and TLS pin.
import {randomUUID} from 'node:crypto'

const defaults=['admin','iqc','qe']
export const labels={admin:'主管理员',iqc:'IQC 检验员',qe:'QE 工程师',leader:'IQC 组长',
  supervisor:'品质主管',manager:'品质经理',pe:'项目工程',engineering:'工程签核',purchase:'采购'}
export function loginTarget(environment,origin){
  const site=new URL(origin)
  if(environment!=='test'||(process.env.QMS_ENV&&process.env.QMS_ENV!=='test')||
     site.protocol!=='https:'||site.hostname!=='127.0.0.1'||!site.port||site.origin!==origin){
    throw Error('仅限本机隔离测试服务')
  }
  return origin+'/#/auth'
}

// Install on one fresh, origin-restricted Playwright page, never its context.
// Only labels and a per-window event token go into the initialization script.
export async function installLoginPicker(page,{environment,origin,credential,additionalRoles=[]}){
  const target=loginTarget(environment,origin)
  if(!Array.isArray(additionalRoles)||additionalRoles.some(k=>typeof k!=='string'||!Object.hasOwn(labels,k))){
    throw Error('不支持的验收账号')
  }
  const roles=[...defaults,...additionalRoles]
  if(new Set(roles).size!==roles.length)throw Error('验收账号重复')
  const choices=roles.map(k=>[k,labels[k]])
  const token=randomUUID()
  await page.exposeBinding('__qmsPick',async({frame},proof,key,request)=>{
    if(frame!==page.mainFrame()||frame.url()!==target||proof!==token||!roles.includes(key))return false
    try{
      const {phone,pw}=await credential(key)
      if(frame.url()!==target||!/^1\d{10}$/.test(phone)||typeof pw!=='string'||!pw)return false
      // Do not return credentials to callers. Fill only a still-pending
      // selection on the original login form, never a password change form.
      return await frame.evaluate(({target,key,request,phone,pw})=>{
        if(location.href!==target)return false
        const picker=document.querySelector('#qms-local-account')
        if(!picker||picker.value!==key||picker.dataset.pending!==request)return false
        const form=picker.closest('form')
        const username=form?.querySelector('input[autocomplete="username"]')
        const password=form?.querySelector('input[autocomplete="current-password"]')
        if(!username||password?.type!=='password'||username.value||password.value)return false
        for(const [field,value] of [[username,phone],[password,pw]]){
          field.value=value
          field.dispatchEvent(new Event('input',{bubbles:true}))
        }
        return true
      },{target,key,request,phone,pw})
    }catch{return false}
  })
  await page.addInitScript(mount,{target,token,choices})
}

export function mount({target,token,choices},pick,forget){
  if(window!==top)return
  let previous
  function sync(){
    const form=location.href===target&&document.querySelector('.auth-login .login-form form')
    const number=form&&form.querySelector('input[autocomplete="username"]')
    const password=form&&form.querySelector('input[autocomplete="current-password"]')
    if(previous&&previous.number===number&&previous.password===password){
      // A rejected login clears Vue's model without replacing its inputs.
      if(previous.select.value&&!previous.select.dataset.pending&&!number.value&&!password.value)previous.reset()
      return
    }
    previous?.remove()
    previous=null
    if(!number||!password)return
    const block=document.createElement('div')
    block.className='el-form-item el-form-item--large is-vertical'
    block.style.display='block'
    const label=document.createElement('label')
    label.className='el-form-item__label'
    label.style.cssText='display:flex;width:100%;height:auto;line-height:22px;align-items:center;justify-content:flex-start;margin:0 0 8px;padding:0;flex-wrap:wrap'
    label.htmlFor='qms-local-account'
    label.textContent='模拟账号'
    const badge=document.createElement('span')
    badge.textContent='本机验收'
    badge.style.cssText='margin-left:10px;padding:0 7px;line-height:20px;border-radius:4px;background:#e3f5f1;color:#08796d;font-size:12px'
    label.append(badge)
    const select=document.createElement('select')
    select.id=label.htmlFor
    select.setAttribute('aria-label','模拟账号')
    select.autocomplete='off'
    select.style.cssText='width:100%;height:40px;background:#fff;border:1px solid var(--el-border-color);border-radius:4px;color:var(--el-text-color-regular);font:inherit;padding:0 10px;cursor:pointer'
    select.add(new Option('手动登录',''))
    for(const [key,label] of choices)select.add(new Option(label,key))
    const note=document.createElement('span')
    note.setAttribute('role','status')
    note.style.cssText='margin-left:auto;font-size:13px;color:#526c80'
    label.append(note)
    if(forget){
      const end=document.createElement('button')
      end.type='button'
      end.style.cssText='margin-left:8px;color:#506780;border:0;background:none;padding:0;cursor:pointer;font-size:12px'
      end.textContent='关闭辅助'
      end.addEventListener('click',forget)
      label.append(end)
    }
    block.append(label,select)
    form.prepend(block)
    const events=new AbortController()
    const capture={capture:true,signal:events.signal}
    function clear(field){
      field.value=''
      field.dispatchEvent(new Event('input',{bubbles:true}))
    }
    let expiry
    function reset(){
      clearTimeout(expiry)
      delete select.dataset.pending
      select.value=''
      note.textContent=''
    }
    function manual(event){
      if(!event.isTrusted||!select.value)return
      reset()
      if(event.target===number)clear(password)
    }
    number.addEventListener('input',manual,capture)
    password.addEventListener('input',manual,capture)
    form.addEventListener('submit',e=>{
      if(select.dataset.pending){e.preventDefault();e.stopImmediatePropagation();return}
    },capture)
    form.addEventListener('submit',()=>{
      // The Vue submit handler reads the ticket synchronously. A failed
      // or interrupted attempt must not leave a used ticket in the form.
      if(pick&&select.value){
        const used=password.value
        queueMicrotask(()=>{
          if(password.isConnected&&password.value===used&&select.value&&!select.dataset.pending){
            reset()
            clear(password)
          }
        })
      }
    },{signal:events.signal})
    select.addEventListener('change',async e=>{
      if(!e.isTrusted||location.href!==target)return
      clearTimeout(expiry)
      const key=select.value
      if(password.type!=='password')password.closest('.el-input')?.querySelector('.el-input__password')?.click()
      clear(number)
      clear(password)
      if(!key){reset();number.focus();return}
      const request=crypto.randomUUID()
      select.dataset.pending=request
      note.textContent='正在填入…'
      let ok=false
      try{ok=await (pick??window.__qmsPick)(token,key,request)}catch{}
      if(!select.isConnected||select.dataset.pending!==request)return
      delete select.dataset.pending
      if(ok){
        note.textContent='已填入，请点击登录'
        if(pick)expiry=setTimeout(()=>{
          reset()
          clear(password)
          note.textContent='已过期，请重新选择'
        },290000)
        return
      }
      reset()
      clear(number)
      clear(password)
      note.textContent=pick?'请刷新重新启用，或手动登录':'无法填入，请手动登录'
    })
    previous={number,password,select,reset,remove(){
      clearTimeout(expiry)
      events.abort()
      block.remove()
      if(select.value&&number.isConnected&&password.isConnected){clear(number);clear(password)}
    }}
  }
  new MutationObserver(sync).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['autocomplete']})
  window.addEventListener('hashchange',sync)
  window.addEventListener('pageshow',sync)
  sync()
}
