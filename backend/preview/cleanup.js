// Every step owns its own safety checks. Never substitute a disposal failure
// for the operation that led us here, even when a child rejects without a value.
export async function cleanup(steps,primary){
  const errors=arguments.length>1?[primary??Error('实例操作失败')]:[]
  for(const step of steps){
    try{await step()}catch(e){errors.push(e??Error('实例清理失败'))}
  }
  if(errors.length===1)throw errors[0]
  if(errors.length)throw new AggregateError(errors,'试用实例出现多项异常')
}
