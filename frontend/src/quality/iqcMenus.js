import {
  DataAnalysis, TrendCharts, Document, Histogram, Operation, Grid, HomeFilled,
  FolderOpened, Tickets, Finished, RefreshLeft, EditPen, User, House, Checked, Folder,
} from '@element-plus/icons-vue'

const workbench = { id:'workbench', icon:HomeFilled, title:'IQC 工作台', href:'/#/iqc/workbench' }
const ledger = { id:'ledger', icon:Document, title:'来料检验台账', href:'/#/iqc' }
const incoming = {
  code:'IQC', title:'来料品质',
  pages:[
    { id:'A', icon:TrendCharts, title:'供应商品质概览', href:'/#/iqc/board/A' },
    { id:'B', icon:DataAnalysis, title:'同料号供应商对比', href:'/#/iqc/board/B' },
    { id:'C', icon:Histogram, title:'尺寸分析', href:'/#/iqc/board/C' },
    { id:'D', icon:Operation, title:'配合分析', href:'/#/iqc/board/D' },
  ],
}
const desk = { id:'desk', icon:User, title:'QE 工作台', href:'/#/qe' }
const projects = { id:'projects', icon:FolderOpened, title:'我的项目', href:'/#/qe/projects' }
const issues = { id:'issues', icon:Tickets, title:'问题台账', href:'/#/qe/ledger' }
const verify = { id:'verify', icon:Finished, title:'验证清单', href:'/#/qe/verify' }
const project = {
  code:'QE', title:'项目问题',
  pages:[
    { id:'qe', icon:TrendCharts, title:'项目进度对比', href:'/#/qe/board' },
    { id:'phase', icon:DataAnalysis, title:'阶段分析', href:'/#/qe/board/phase' },
  ],
}
const home = { id:'home', icon:House, label:'工作台', title:'工作台', sections:[{pages:[workbench, desk]}] }
const iqc = { id:'iqc', icon:Checked, label:'IQC', title:'来料检验', sections:[{pages:[ledger]}] }
const quality = { id:'quality', icon:Folder, label:'QE', title:'项目品质', sections:[{pages:[projects, issues, verify]}] }
const boards = { id:'boards', icon:Grid, label:'看板', title:'品质看板', sections:[incoming, project] }
const review = { id:'review', icon:EditPen, title:'主表操作示例' }
const reset = { id:'reset', icon:RefreshLeft, title:'重置 QE 演示' }

const menus = [home, iqc, quality, boards]
export const pageMenus = menus.flatMap(item => item.sections.flatMap(section => section.pages))
export const hrefFor = id => id === 'example' ? '/#/qe/board/example' : pageMenus.find(item => item.id === id)?.href
export const isQeBoard = view => view === 'example' || project.pages.some(p => p.id === view)
export const isQeView = view => isQeBoard(view) || view === 'review' || view.startsWith('#/qe')

export function routeView(hash) {
  if (hash === '#/boards' || hash === '#/iqc/board') return 'B'
  if (hash === hrefFor('example').slice(1)) return 'example'
  if (/^#\/qe(?:\/(?:projects|verify|ledger(?:\/[A-Za-z0-9_-]+)?))?$/.test(hash)) return hash
  const page = pageMenus.find(item => item.href === '/' + hash)
  return !page || page === ledger ? '' : page.id
}

export function activeMenu(view) {
  if (!view) return 'ledger'
  if (view === 'example') return 'phase'
  if (view === '#/qe/ledger' || view.startsWith('#/qe/ledger/')) return 'issues'
  return pageMenus.find(item => item.href === '/' + view)?.id || view
}

export function menusFor(view) {
  if (view === 'review') return [home, iqc, {...quality, sections:[...quality.sections, {pages:[review]}]}, boards]
  if (view.startsWith('#/qe')) return [home, iqc, {...quality, action:reset}, boards]
  return menus
}
