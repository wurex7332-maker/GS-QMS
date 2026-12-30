import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'
import {guard,windows,atomic,read,regular,folder,uniquePorts} from './paths.js'

// The test runner holds its own random key only while disposable instances exist.
export function disposableVault(){
  const key=randomBytes(32)
  return {
    seal(data){
      const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
      const body=Buffer.concat([cipher.update(data),cipher.final()])
      return Buffer.concat([iv,cipher.getAuthTag(),body])
    },
    open(raw){
      const cipher=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12))
      cipher.setAuthTag(raw.subarray(12,28))
      return Buffer.concat([cipher.update(raw.subarray(28)),cipher.final()])
    }
  }
}
export function localVault(){
  guard(windows,'持久试用仅支持本机 Windows 用户')
  function transform(method,data){
    const cmd="$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;"+
      "$a=[Convert]::FromBase64String([Console]::In.ReadToEnd());"+
      "[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::"+method+
      "($a,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))"
    const shell=join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
    try{
      const s=execFileSync(shell,['-NoProfile','-NonInteractive','-Command',cmd],
        {windowsHide:true,input:data.toString('base64'),stdio:'pipe',timeout:12000,encoding:'utf8'})
      const result=Buffer.from(s.trim(),'base64')
      guard(result.length)
      return result
    }catch{guard(false,'本机加密存储不可用')}
  }
  return {seal:data=>transform('Protect',data),open:data=>transform('Unprotect',data)}
}
export function checkState(loc,s){
  guard(s.owner===loc.dir&&s.module===loc.name&&s.trial===loc.trial&&
    /^qms_test_[0-9a-f]{32}$/.test(s.db)&&/^[0-9a-f-]{36}$/.test(s.instance))
  uniquePorts(s.port,s.pgPort)
  return s
}
export function persist(loc,vault,s){
  folder(loc.dir)
  atomic(join(loc.dir,'instance.bin'),vault.seal(Buffer.from(JSON.stringify(checkState(loc,s)))))
}
export function load(loc,vault){
  folder(loc.dir)
  const file=regular(join(loc.dir,'instance.bin'))
  return checkState(loc,JSON.parse(vault.open(read(file)).toString()))
}

export function checkpoint(loc,vault,s){
  const state={...s}
  delete state.pgPid
  guard(!state.pid)
  persist(loc,vault,state)
}
