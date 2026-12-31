import {measureFixture,form,image} from './qeMeasureFixture.js'
export {form,image}
export const check=(target,change={})=>({action:'verify',target,result:'有效控制',verifier:'试验人员',
  evidence:'负载收线复测 30 件，未出现干涉',images:[image],close:false,next:null,...change})
export async function decisionFixture(t){
  const x=await measureFixture(t)
  const {save,role,post,a,b,id,issue,key,send,cmd,one}=x
  let version=2
  const allow=(ops=['view','close'],issueOps=['view','add','edit'])=>save({...role,version:version++,
    features:[role.features[0],{area:'issues',ops:issueOps},...ops.length?[{area:'verify',ops}]:[]]})
  await allow()
  const read=(actor=a)=>post('issueReadV3',{id},actor)
  const first=await send(cmd(1,{action:'save',form:{...form,actual:'2026-01-01'},owner:{ref:one.ref}}),b)
  const ref={id,issue,ordinal:0}
  const request=(expected,change)=>({...ref,key:key(),projectVersion:1,expected,change})
  const submit=(c,user=a,status=200)=>post('verifySave',c,user,status)
  const list=async(user=a)=>(await post('verifyQueue',{},user)).items
  return {...x,allow,read,ref,target:first.target,request,submit,list}
}
