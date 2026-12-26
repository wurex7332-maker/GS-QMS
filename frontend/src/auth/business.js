import {activeMenu,hrefFor,menusFor,routeView} from '../quality/iqcMenus.js'
import {originalRole} from './model.js'
import {grants} from './grants.js'
import {peAccess} from './personal.js'

export const loginKey=Symbol('UI-T04-B')
export function business(db,p,signing=false){
  if(p.projectEngineer){
    const pe=peAccess(db,p)
    const [home,qe]=menusFor('#/qe')
    const links=[{id:'open',title:'本人未结问题',icon:qe.icon}]
    if(pe.history)links.push({id:'closed',title:'本人已结问题',icon:qe.icon})
    return {pe,home:pe.view?'pe':null,hash:'#/pe',allowed:hash=>pe.view&&hash==='#/pe',
      menus:[{...home,direct:'pe',sections:[{pages:[{id:'pe',title:'我的改善任务'}]}]},
        {...qe,title:'我的改善任务',sections:[{pages:links}],action:undefined}]}
  }
  const {can,visibleBatch}=grants(db,p)
  const role=originalRole(p)
  const lead=visibleBatch('team',null)
  const canSign=p.actor==='qe'&&can('sign')
  const qe=['projects','issues','verify'].some(k=>can(k))
  const sign=canSign&&(signing||!qe)
  const guest=sign||p.actor==='engineering'&&can('sign')||can('apply')||can('review')
  const iqc=can('ledger')
  const linkedOnly=guest&&role!=='manager'
  const supervisor=!!p.supervisor&&can('manage')
  const project=!sign&&qe
  const iqcBoard=can('iqcBoard')
  const qeBoard=can('qeBoard')
  const inspect=visibleBatch('inspect',null)
  const keys=new Set()
  if(guest||iqc){
    keys.add('workbench')
    if(iqc||linkedOnly)keys.add('ledger')
    if(inspect)keys.add('standards')
    if(lead)keys.add('complaints')
  }
  if(linkedOnly||can('reports'))keys.add('reports')
  if(project){
    keys.add('desk')
    for(const id of ['projects','issues','verify'])if(can(id))keys.add(id)
  }
  if(iqcBoard)for(const id of ['A','B','C','D'])keys.add(id)
  if(qeBoard)keys.add('qe')
  const home=guest||iqc?'workbench':project?'desk':can('reports')?'reports':iqcBoard?'A':qeBoard?'qe':null
  const [iqHome,iqArea]=menusFor(role==='leader'&&lead?'lead:workbench':guest?'guest:workbench':'staff:workbench')
  const [qeHome,qeArea]=menusFor('#/qe')
  const boards=menusFor('#/qe',true)[2]
  const menus=home==='desk'?[qeHome]:home==='workbench'?[iqHome]:[]
  for(const entry of [iqArea,qeArea,boards]){
    const sections=entry.sections.map(s=>({...s,pages:s.pages.filter(x=>keys.has(x.id))})).filter(s=>s.pages.length)
    if(sections.length)menus.push({...entry,action:undefined,sections})
  }
  function allowed(hash){
    const view=routeView(hash)
    if(view==='example'||!view&&hash!=='#/iqc')return false
    return keys.has(activeMenu(view))
  }
  return {actor:iqc||guest||can('reports')?p.actor:null,project,lead,guest,sign,supervisor,canSign,hasQeDesk:qe,iqcBoard,qeBoard,
    inspect,can,visibleBatch,keys,menus,home,allowed,hash:home?hrefFor(home).slice(1):null}
}
