// The launcher supplies a private directory owned by the current OS user.
// The short display code is a correlation label, never a browser credential.
// Confirmation happens from the local console, not via an HTTP endpoint.
import {renameSync,writeFileSync,readFileSync,unlinkSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {createInterface} from 'node:readline/promises'

const file=directory=>join(directory,'browser-confirm.txt')
export function confirmBrowser(directory,code){
  if(!/^[A-F0-9]{8}$/.test(code))throw Error('请输入登录页显示的 8 位确认码')
  const temp=file(directory)+'.'+process.pid
  writeFileSync(temp,code,{mode:0o600,flag:'wx'})
  renameSync(temp,file(directory))
}
export function localApproval(directory){
  return (code,started)=>{
    const name=file(directory)
    try{
      const stamp=statSync(name).mtimeMs
      if(stamp<started||readFileSync(name,'utf8')!==code)return false
      unlinkSync(name)
      return true
    }catch{return false}
  }
}
export async function confirmFromConsole(directory){
  const input=createInterface({input:process.stdin,output:process.stdout})
  try{
    const code=await input.question('只确认自己打开的本机 QMS 测试页。请输入该页的 8 位确认码：')
    confirmBrowser(directory,code.trim().toUpperCase())
    console.log('已提交本机确认，请回到原标签页查看账号选择框。')
  }finally{input.close()}
}
