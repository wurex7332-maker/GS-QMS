import {cleanup} from '../preview/cleanup.js'

// Node's summary may never print if a child is still active. Keep only known
// locations, in failure order. Raw errors can include credentials or SQL.
export function diagnostic(error){
  if(error instanceof AggregateError)return error.errors.map(diagnostic).join(' -> ')
  const frames=String(error?.stack??'').split('\n').filter(line=>/^\s+at /.test(line))
    .map(line=>line.match(/[/\\]((?:preview\w*|cluster|instance|paths|cleanup|vault|bootstrap)(?:\.test)?\.js:\d+:\d+)/)?.[1])
    .filter(Boolean).slice(0,6)
  const code=['ERR_ASSERTION','ENOENT','EADDRINUSE','ECONNREFUSED','ETIMEDOUT','EACCES','EPERM'].includes(error?.code)
    ?error.code:'error'
  return [code,...frames].join(' ')
}

export async function checked(stage,task){
  try{return await task()}
  catch(error){
    const report='ENV-01 '+stage+' '+diagnostic(error)
    console.error(report)
    throw Error(report)
  }
}

export async function usingTrial(task,...steps){
  try{await task()}
  catch(error){return cleanup(steps,error)}
  await cleanup(steps)
}
