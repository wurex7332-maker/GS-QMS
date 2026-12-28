import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto'
import {deviceAuthority} from '../integration/devices.js'

const origin='https://127.0.0.1:41234'
function fixture(){
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const pub=publicKey.export({type:'spki',format:'der'}).toString('base64')
  const id=randomUUID(),page=randomUUID()
  let now=1,rows=[]
  const storage={read:()=>structuredClone(rows),write:r=>{rows=structuredClone(r)}}
  const start=(scope='acceptance')=>deviceAuthority({origin,scope,storage,now:()=>now})
  function proof(gate,action='issue',key='iqc',sequence=1){
    const {nonce}=gate.challenge(id)
    const signature=sign('sha256',Buffer.from(JSON.stringify([origin,id,page,nonce,action,key,sequence])),
      {key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64')
    return {id,page,nonce,action,key,sequence,signature}
  }
  return {id,pub,proof,start,advance:n=>{now+=n}}
}
test('AUTH-02 跨重启重新签名，拒绝旧挑战、修改操作、换角色及跨库使用',()=>{
  const {id,pub,start,proof,advance}=fixture()
  let g=start()
  assert.throws(()=>g.enroll(id,'bad'))
  g.enroll(id,pub)
  const old=proof(g)
  g=start()
  assert.ok(!g.prove('issue',old))
  const valid=proof(g)
  assert.ok(g.prove('issue',valid))
  assert.ok(!g.prove('issue',valid))
  assert.ok(!g.prove('forget',proof(g)))
  assert.ok(!g.prove('issue',{...proof(g),key:'admin'}))
  assert.ok(!g.prove('issue',{...proof(g),page:randomUUID()}))
  assert.ok(!start('different').active(id))
  const stale=proof(g)
  advance(30001)
  assert.ok(!g.prove('issue',stale))
})
test('AUTH-02 90 天按实际使用续期，查看状态不续期，撤销后不可恢复',()=>{
  const {id,pub,start,advance,proof}=fixture()
  const day=86400000,g=start()
  g.enroll(id,pub)
  advance(89*day)
  assert.ok(g.touch(id))
  advance(89*day)
  assert.ok(start().active(id))
  assert.ok(g.prove('issue',proof(g)))
  advance(day)
  assert.ok(!g.active(id))
  assert.ok(!g.touch(id))
  g.enroll(id,pub)
  const waiting=proof(g)
  g.revoke(id)
  assert.ok(!g.prove('issue',waiting))
  assert.ok(!start().active(id))
})
