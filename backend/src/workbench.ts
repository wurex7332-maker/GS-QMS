import {project,supports,applicable,type Area,type Facts,type Grant,type Op} from './permission.ts'
type Source=Grant & {name:string,until:string|null}
type Task={id:string,area:Area,op:Op,progress?:string}

// The workflow, not the menu, assigns a task. Check assignment and operation on the same grant.
export function desk(person:string,active:Source[],rows:{id:string,facts:Facts}[]){
  const menu=new Set<Area>()
  const tasks=new Map<string,Task>()
  const rights=active.flatMap(g=>g.features.filter(f=>f.ops.includes('view')&&supports(g.profile,f.area,'view')).map(feature=>{
    const area=feature.area
    const ops=feature.ops.filter(op=>applicable(g,area,op))
    menu.add(area)
    for(const {id,facts} of rows){
      if(facts.area!==area) continue
      const rel=facts.relations[person]?.[g.profile]??[]
      for(const op of ops){
        if(!rel.includes('todo:'+op) || !['edit','sign','close','inspect'].includes(op)) continue
        const allowed=project(person,[g],facts,op)
        if(allowed) tasks.set(id+':'+op,{id,area,op,progress:allowed.progress})
      }
    }
    return {area,ops,profile:g.profile,source:g.name,limit:g.limit,until:g.until}
  }))
  return {menu:[...menu],rights,tasks:[...tasks.values()]}
}
