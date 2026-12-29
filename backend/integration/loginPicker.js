// Local acceptance tooling only. Neither the HTTP server nor the Vue bundle
// imports this module. The launcher owns the password store and TLS pin.
import {randomUUID} from 'node:crypto'

const defaults=['admin','iqc','qe']
export const labels={admin:'主管理员',iqc:'IQC 检验员',qe:'QE 工程师',leader:'IQC 组长',
  supervisor:'品质主管',manager:'品质经理',pe:'项目工程',engineering:'工程签核',purchase:'采购',
  qe2:'QE 工程师 B',iqc2:'IQC 检验员 2'}
export function loginTarget(environment,origin){
  // An external Edge binding has no database attestation. Keep it test-only.
  if(environment!=='test'||(process.env.QMS_ENV&&process.env.QMS_ENV!=='test'))throw Error('仅限本机隔离测试服务')
  return localTarget(origin)
}
export function localTarget(origin){
  const site=new URL(origin)
  if(process.env.NODE_ENV==='production'||site.protocol!=='https:'||site.hostname!=='127.0.0.1'||!site.port||site.origin!==origin){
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

export function mount({target,token,choices,editorLock,gate},pick,forget){
  if(window!==top)return
  let previous
  let pendingChoice,control,panel,releaseAdmin
  // QMS session cookies span tabs. Protect other account-management editors
  // in this browser without storing any form data or locking business APIs.
  const prefix='qms-accept-admin-'
  const own=editorLock||prefix+crypto.randomUUID()
  function trackAdmin(open){
    if(editorLock||!navigator.locks)return
    if(!open){releaseAdmin?.();releaseAdmin=undefined;return}
    if(releaseAdmin)return
    const lifetime=new Promise(resolve=>{releaseAdmin=resolve})
    navigator.locks.request(own,()=>lifetime).catch(()=>{releaseAdmin=undefined})
  }
  async function anotherAdminPage(){
    if(!navigator.locks)throw Error('无法核对其他页面')
    const {held,pending}=await navigator.locks.query()
    return [...held,...pending].some(x=>x.name.startsWith(prefix)&&x.name!==own)
  }
  function discard(){
    pendingChoice?.intent?.cancel()
    pendingChoice=undefined
  }
  function remember(key,exit){
    discard()
    const intent=exit&&gate?.begin(async()=>!await anotherAdminPage()&&!await gate.pending()&&exit.isConnected&&location.href===target)
    pendingChoice={key,intent,until:Date.now()+30000}
  }
  function makeButton(label){
    const b=document.createElement('button')
    b.type='button'
    b.className='el-button el-button--small'
    b.textContent=label
    return b
  }
  function showMenu(exit,onSelect){
    if(exit.disabled||location.href!==target||!exit.isConnected||panel?.open)return
    const dialog=panel=document.createElement('dialog')
    dialog.setAttribute('aria-label','切换测试账号')
    dialog.style.cssText='border:none;border-radius:10px;padding:22px 24px;width:min(438px,82vw);color:#17354d;box-shadow:0 12px 46px #072b5033;font:14px/1.55 "Microsoft YaHei UI",sans-serif'
    const title=document.createElement('strong')
    title.style.fontSize='19px'
    title.textContent='切换测试账号'
    const prototype=!!exit.closest('.join-top')
    const note=document.createElement('p')
    note.textContent=onSelect||prototype?'选择测试账号后自动填入，点击登录进入工作台。':gate?'选择后退出当前账号并自动登录所选账号。其他标签页也会退出，请先保存工作。':'选择后退出当前账号，自动填入新账号。其他标签页也会退出，请先保存工作。'
    note.style.cssText='font-size:13px;color:#536d84;margin:8px 0 16px'
    const grid=document.createElement('div')
    grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(116px,1fr));gap:10px'
    for(const [key,name] of choices){
      const b=makeButton(name)
      b.style.cssText='margin:0;height:40px;font-size:14px;border-radius:5px'
      b.onclick=async e=>{
        if(!e.isTrusted||exit.disabled||!exit.isConnected||location.href!==target)return
        if(onSelect){dialog.close();onSelect(key);return}
        try{
          if(await anotherAdminPage()){
            note.textContent='其他标签页正在管理账号或办理业务，请先保存并返回工作台。'
            return
          }
          if(await gate?.pending()){
            note.textContent='本账号有正在保存或待核对的结果，请先回到原页面核对。'
            return
          }
        }catch{note.textContent='暂时无法核对登录状态或其他标签页，请刷新核对。';return}
        if(!dialog.open||!exit.isConnected||exit.disabled||location.href!==target)return
        if(document.querySelector('.auth-body .handoff,.auth-body .bar')){
          note.textContent='请先交付临时密码或核对保存结果，再切换账号。'
          return
        }
        dialog.close()
        remember(key,prototype?undefined:exit)
        // Only a successful response to this guarded exit can arm sign-in.
        exit.click()
      }
      grid.append(b)
    }
    const cancel=makeButton('取消')
    cancel.style.cssText='float:right;margin-top:20px;padding:0 20px;height:32px;font-size:14px'
    cancel.onclick=()=>dialog.close()
    dialog.addEventListener('close',()=>dialog.remove(),{once:true})
    dialog.append(title,note,grid,cancel)
    document.body.append(dialog)
    dialog.showModal()
    cancel.focus()
  }
  function toolbar(){
    const exit=location.href===target&&(document.querySelector('button[data-qms-exit]')||
      [...document.querySelectorAll('.desk-bar button,.auth-head button,.join-top button')]
        .find(b=>b.textContent.trim()==='退出登录'))
    trackAdmin(!!document.querySelector('.auth-head,.inspection,[data-qe-editing],.el-overlay:not([style*="display: none"]) [role="dialog"]'))
    if(control?.isConnected&&control.nextElementSibling===exit){
      if(pendingChoice&&exit.disabled)pendingChoice.sent=true
      if(pendingChoice?.sent&&!exit.disabled)discard()
      if(control.disabled!==exit.disabled)control.disabled=exit.disabled
      return
    }
    const notice=document.getElementById('qms-helper-status')
    if(notice&&!exit&&!document.querySelector('.auth-login,.join-top')&&location.href===target){
      if(!notice.textContent)notice.textContent='验收入口未就绪，请返回工作台或刷新页面'
    }else if(notice?.textContent.startsWith('验收入口'))notice.textContent=''
    if(!exit&&!control)return
    panel?.remove()
    panel=undefined
    control?.remove()
    control=undefined
    if(!exit)return
    control=makeButton('切换账号')
    control.style.cssText='margin:0 0 0 5px;color:#007669;border-color:#9cdcd2;background:#effbf8;height:26px'
    if(exit.hidden)control.style.marginLeft='auto'
    control.disabled=exit.disabled
    control.title='请在切换前保存工作，保存和待核对回执期间不可切换'
    control.onclick=e=>{if(e.isTrusted)showMenu(exit)}
    exit.before(control)
  }
  function userClick(e){
    if(!e.isTrusted)return
    const b=e.target.closest?.('button')
    if(b?.textContent.trim()==='返回登录，切换管理员'&&choices.some(([k])=>k==='admin'))remember('admin')
    else if(b?.textContent.trim()==='退出登录'||b?.textContent.trim()==='继续编辑'||b?.closest('.el-message-box__headerbtn'))discard()
    else if(pendingChoice&&b?.closest('.el-message-box')&&!b.classList.contains('el-button--primary'))discard()
  }
  function escape(e){if(e.key==='Escape')discard()}
  document.addEventListener('keydown',escape,true)
  document.addEventListener('click',userClick,true)

  function sync(){
    toolbar()
    const form=location.href===target&&document.querySelector('form[data-qms-entry],.auth-login .login-form form')
    const number=form&&form.querySelector('input[autocomplete="username"]')
    const password=form&&form.querySelector('input[autocomplete="current-password"]')
    if(previous&&previous.select.isConnected&&previous.number===number&&previous.password===password){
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
    const choose=makeButton('选择角色')
    choose.style.cssText='margin-left:8px;padding:0 6px;color:#087868;border-color:#9cdcd2'
    choose.onclick=e=>{
      if(!e.isTrusted)return
      e.preventDefault()
      showMenu(choose,key=>{select.value=key;void fill()})
    }
    label.append(choose,note)
    if(forget){
      const end=document.createElement('button')
      end.type='button'
      end.style.cssText='margin-left:8px;color:#506780;border:0;background:none;padding:0;cursor:pointer;font-size:12px'
      end.textContent='关闭辅助'
      end.title='撤销此浏览器的验收授权，不改变正式账号与会话'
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
    let expiry,automatic
    function cancelAuto(){
      automatic?.cancel()
      automatic=undefined
    }
    function reset(){
      cancelAuto()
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
    // An already open login tab can also replace the shared QMS cookie.
    // Confirm no sibling is managing accounts before passing the original
    // form back to Vue. A change during this check cancels the request.
    let checking=false,resuming=false
    form.addEventListener('submit',async e=>{
      if(resuming)return
      e.preventDefault()
      e.stopImmediatePropagation()
      if(checking||select.dataset.pending)return
      const intent=automatic
      const user=number.value,entry=password.value
      checking=true
      try{
        if(await anotherAdminPage()){
          note.textContent='其他标签页正在管理账号，请先保存并返回工作台。'
          return
        }
        if(!select.isConnected||location.href!==target||select.dataset.pending||
          number.value!==user||password.value!==entry)return
        if(intent){
          if(intent!==automatic||!intent.submit()){
            if(intent===automatic){reset();clear(password);note.textContent='切换已取消，请重新选择账号'}
            return
          }
          automatic=undefined
        }
        resuming=true
        form.requestSubmit()
      }catch{note.textContent='暂时无法核对其他标签页，请稍后再试。'}
      finally{
        if(intent&&automatic===intent){cancelAuto();clear(password);select.value=''}
        if(intent?.state==='submit')intent.cancel()
        checking=false;resuming=false
      }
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
    select.addEventListener('change',e=>{
      if(e.isTrusted&&location.href===target)void fill()
    },{signal:events.signal})
    async function fill(intent){
      cancelAuto()
      automatic=intent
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
        if(intent){
          if(automatic!==intent||!intent.ready()||select.value!==key||!password.value.startsWith('qs-test-')){
            reset()
            clear(password)
            note.textContent='切换已取消，请重新选择账号'
            return
          }
          note.textContent='正在登录所选账号…'
          form.requestSubmit()
          return
        }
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
    }
    if(pendingChoice){
      const {key,until,intent}=pendingChoice
      pendingChoice=undefined
      if(Date.now()<until&&(!intent||intent.ready())){
        select.value=key
        void fill(intent)
      }else intent?.cancel()
    }
    previous={number,password,select,reset,remove(){
      cancelAuto()
      clearTimeout(expiry)
      events.abort()
      block.remove()
      if(select.value&&number.isConnected&&password.isConnected){clear(number);clear(password)}
    }}
  }
  const observer=new MutationObserver(sync)
  observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['autocomplete','disabled','data-qe-editing']})
  window.addEventListener('hashchange',sync)
  window.addEventListener('pageshow',sync)
  sync()
  return ()=>{
    discard()
    trackAdmin(false)
    document.removeEventListener('keydown',escape,true)
    observer.disconnect()
    window.removeEventListener('hashchange',sync)
    window.removeEventListener('pageshow',sync)
    document.removeEventListener('click',userClick,true)
    control?.remove()
    panel?.remove()
    previous?.remove()
  }
}
