// Use the same role menu and Vue form as the dedicated Edge launcher.
// Only a tab handle is kept here. A separate HttpOnly cookie and a live
// server-side approval are required; credentials never enter browser storage.
export function browserUi(mount){
  const target=location.origin+'/#/auth'
  if(window!==top||typeof window.__qmsPick==='function')return
  const slot='qms.acceptance.tab'
  async function request(action,data){
    const response=await fetch('/_accept/'+action,{method:'POST',cache:'no-store',redirect:'error',
      headers:{'content-type':'application/json','x-qms-client':'web'},body:JSON.stringify(data),
      signal:AbortSignal.timeout(6000)})
    if(!response.ok)throw Error('本机确认已失效')
    return response.json()
  }
  let current,installed=false
  function start(id,{choices,sequence}){
    if(installed)return
    installed=true
    current?.remove()
    observer.disconnect()
    window.removeEventListener('hashchange',sync)
    const forget=async()=>{
      sessionStorage.removeItem(slot)
      try{await request('forget',{id})}catch{/* Expired or offline. */}
      location.reload()
    }
    async function pick(_,key,requestId){
      if(location.href!==target)return false
      const result=await request('issue',{id,key,sequence:++sequence})
      const picker=document.querySelector('#qms-local-account')
      if(location.href!==target||picker?.value!==key||picker.dataset.pending!==requestId)return false
      const form=picker.closest('form')
      const user=form?.querySelector('input[autocomplete="username"]')
      const field=form?.querySelector('input[autocomplete="current-password"]')
      if(!user||user.value||field?.type!=='password'||field.value)return false
      for(const [input,value] of [[user,result.phone],[field,result.password]]){
        input.value=value
        input.dispatchEvent(new Event('input',{bubbles:true}))
      }
      return true
    }
    mount({target,choices},pick,forget)
  }
  async function sync(){
    const form=location.href===target&&document.querySelector('.auth-login form')
    if(installed||!form||!form.querySelector('input[autocomplete="current-password"]')||
       current?.isConnected||form.querySelector('#qms-local-account'))return
    const box=current=document.createElement('div')
    box.style.cssText='margin:0 0 16px;font-size:13px;color:#506780;line-height:1.7'
    const button=document.createElement('button')
    button.type='button'
    button.textContent='启用本机测试账号'
    button.style.cssText='color:#087868;font-size:14px;background:#e3f5f1;border:none;border-radius:5px;padding:6px 10px;cursor:pointer'
    const status=document.createElement('div')
    status.setAttribute('role','status')
    box.append(button,status)
    form.prepend(box)
    button.disabled=true
    try{
      const id=sessionStorage.getItem(slot)
      if(id){
        const reply=await request('check',{id})
        if(reply.choices){start(id,reply);return}
        sessionStorage.removeItem(slot)
      }
    }catch{status.textContent='请允许本页使用会话存储，或手动登录。'}
    button.disabled=false
    button.onclick=async()=>{
      button.disabled=true
      try{
        const {id,code}=await request('begin',{})
        status.textContent='本机确认码 '+code+' · 请在「确认内置浏览器」中输入，2 分钟内有效。'
        const end=Date.now()+120000
        while(Date.now()<end&&box.isConnected&&location.href===target){
          const reply=await request('check',{id})
          if(reply.choices){
            sessionStorage.setItem(slot,id)
            start(id,reply)
            return
          }
          await new Promise(resolve=>setTimeout(resolve,1200))
        }
        status.textContent='确认已超时，请重新启用。'
      }catch{status.textContent='本机确认不可用，请重试或手动登录。'}
      finally{button.disabled=false}
    }
  }
  const observer=new MutationObserver(sync)
  observer.observe(document,{childList:true,subtree:true})
  window.addEventListener('hashchange',sync)
  sync()
}
