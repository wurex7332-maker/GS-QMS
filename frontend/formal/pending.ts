type Ref={key:string,operation:string}
type Result={state:'done'|'void'|'unknown'|'processing'}
export function pendingAction(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,person:string){
  const slot='qms.pending.'+person
  function read():Ref|null{
    const raw=storage.getItem(slot)
    if(raw===null) return null
    const ref=JSON.parse(raw)
    if(typeof ref?.key!=='string'||typeof ref?.operation!=='string') throw Error('待查记录异常')
    return {key:ref.key,operation:ref.operation}
  }
  async function resolve<T extends Result>(ref:Ref,response:Promise<T>){
    const value=await response
    if((value.state==='done'||value.state==='void') && read()?.key===ref.key) storage.removeItem(slot)
    return value
  }
  return {
    read,
    rejected(ref:Ref){
      if(read()?.key===ref.key) storage.removeItem(slot)
    },
    async send<T extends Result>(operation:string,epoch:string,payload:object,post:(action:Ref & object)=>Promise<T>){
      if(read()) throw Error('已有待查请求')
      const ref={operation,key:epoch+'.'+crypto.randomUUID()}
      const frozen=Object.freeze({...structuredClone(payload),...ref})
      storage.setItem(slot,JSON.stringify(ref))
      return resolve(ref,post(frozen))
    },
    async lookup<T extends Result>(post:(ref:Ref)=>Promise<T>){
      const ref=read()
      if(!ref) throw Error('无待查请求')
      return resolve(ref,post(ref))
    }
  }
}
