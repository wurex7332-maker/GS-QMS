// Disposable test issuer. No signing key or signing function in the launcher.
import {generateKeyPairSync,randomUUID,sign} from 'node:crypto'
import {join} from 'node:path'
import {mkdirSync} from 'node:fs'
import {digest,writeNew} from '../../tools/acceptance/release.mjs'
import {bindAuthority} from '../../tools/acceptance/approval.mjs'

export function reviewer(base,database,ledger){
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const generation=randomUUID(),records={}
  const vault=ledger+'-records'
  mkdirSync(ledger);mkdirSync(vault)
  function issue(name,type,fields,mutate){
    const record={base,database,generation,id:randomUUID(),from:Date.now()-1000,until:Date.now()+3600000,
      kind:type,...fields}
    const signature=sign(null,Buffer.from(JSON.stringify(record)),privateKey).toString('base64')
    const proof={record,signature}
    mutate?.(proof)
    records[name]=digest(proof)
    writeNew(join(vault,name+'.json'),proof)
  }
  function trust(label,review,extra={},mutate){
    const root=join(base,'releases',label)
    const {meta,schema}=review.receipt
    issue(label,'release',{label,root,digest:review.digest,...extra},mutate)
    return {label,meta,root,digest:review.digest,schema,database}
  }
  function permit(previous,next,point=null,extra={}){
    const kind=previous.root?'switch':'convert'
    issue(next.label+'.'+kind,kind,{previous:digest(previous),next:digest(next),
      restorePoint:point,restore:kind==='switch',...extra})
  }
  function bind(first,options={}){
    writeNew(join(ledger,'admission.json'),{open:true})
    writeNew(join(ledger,'current.json'),{generation,pointer:digest(first)})
    bindAuthority(base,{publicKey,database,generation,records,ledger,vault,attest:()=>true,manage:true,...options})
  }
  return {trust,permit,bind,vault,issue,publicKey,generation,records}
}