import {Setting,User,Key,Clock} from '@element-plus/icons-vue'
import {menusFor} from '../quality/iqcMenus.js'

export function previewMenus(pages){
  const [home,iqc,boards]=menusFor('staff:workbench')
  const [,quality,qeBoards]=menusFor('qe')
  const menus=[home]
  if(pages.users){
    menus.push({id:'manage',icon:Setting,label:'管理',title:'用户与权限',sections:[{pages:[
      {id:'users',icon:User,title:'组织人员'},{id:'roles',icon:Key,title:'角色管理'},
      {id:'events',icon:Clock,title:'授权记录'}
    ]}]})
  }
  for(const menu of [iqc,quality,{...boards,sections:[...boards.sections,...qeBoards.sections]}]){
    const sections=menu.sections.map(s=>({...s,pages:s.pages.filter(p=>Object.hasOwn(pages,p.id))})).filter(s=>s.pages.length)
    if(sections.length)menus.push({...menu,sections})
  }
  return menus
}
