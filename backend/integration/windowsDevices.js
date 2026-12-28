// Local test service only. Bytes travel over stdin/stdout, not the command line.
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {deviceFile} from './devices.js'

export function windowsDevices(directory){
  if(process.platform!=='win32'||process.env.NODE_ENV==='production')throw Error('需要本机 Windows 验收用户')
  const shell=join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
  function transform(action,bytes){
    const script="$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;"+
      "$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd());"+
      "[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::"+action+
      "($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))"
    try{
      const result=execFileSync(shell,['-NoProfile','-NonInteractive','-Command',script],
        {input:bytes.toString('base64'),encoding:'utf8',windowsHide:true,timeout:8000,stdio:'pipe'})
      const data=Buffer.from(result.trim(),'base64')
      if(data.length)return data
    }catch{/* Do not forward command output or input. */}
    throw Error('本机授权存储不可用')
  }
  return deviceFile(directory,{seal:b=>transform('Protect',b),open:b=>transform('Unprotect',b)})
}
