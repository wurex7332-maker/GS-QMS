// Trusted bootstrap only. The package supplies neither this policy nor its pin.
// Signing material is kept outside both the release and the public catalog.
import assert from 'node:assert/strict'
import {createPublicKey} from 'node:crypto'
import {join,dirname} from 'node:path'
import {readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {checksum} from './bundle.mjs'
import {directory,inside,json,plain} from './release.mjs'

export function windowsAuthority(base,policy){
  assert.equal(process.platform,'win32')
  const {root,owner,operator,issuer,runtime,seal,manage}=policy
  const input=JSON.stringify({root,owner,operator,issuer,runtime})
  assert(directory(root)===root&&directory(dirname(root))!==root)
  assert(!inside(base,root)&&!inside(root,base)&&base!==root)
  const ledger=join(root,'ledger'),vault=join(root,'records')
  const file=join(vault,'catalog.json')
  const shell=join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
  const script=plain(join(import.meta.dirname,'checkCustody.ps1'))
  function attest(){
    directory(root)
    plain(join(directory(join(root,'keys')),'private.bin'))
    for(const name of ['records','ledger']){
      const folder=directory(join(root,name))
      for(const f of readdirSync(folder))plain(join(folder,f))
    }
    const result=execFileSync(shell,['-NoProfile','-NonInteractive','-File',script],
      {input,windowsHide:true,stdio:'pipe',encoding:'utf8',timeout:15000})
    return result==='verified'&&checksum(plain(file))===seal
  }
  assert(attest(),'未核准的保管位置')
  const {publicKey,database,generation,records,target}=json(plain(file))
  assert(target===base&&attest(),'核准清单与目标不一致')
  return {publicKey:createPublicKey(publicKey),database,generation,records,ledger,vault,attest,manage}
}
