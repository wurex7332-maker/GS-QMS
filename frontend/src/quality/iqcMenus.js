import {
  DataAnalysis, TrendCharts, Document, Histogram, Operation, Grid, HomeFilled,
  FolderOpened, Tickets, Finished, RefreshLeft, EditPen, User, House, Checked, Folder,
} from '@element-plus/icons-vue'

const workbench = { id:'workbench', icon:HomeFilled, title:'IQC 工作台', href:'/#/iqc/workbench' }
const ledger = { id:'ledger', icon:Document, title:'来料检验台账', href:'/#/iqc' }
const reports = { id:'reports', icon:Tickets, title:'历史报告查询', href:'/#/iqc/reports' }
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
    { id:'qe', icon:TrendCharts, title:'项目问题看板', href:'/#/qe/board' },
  ],
}
// 页内视图保留原书签和路由，共用一个左栏入口。
const projectTabs = [
  { id:'phase', href:'/#/qe/board/phase' },
  { id:'example', href:'/#/qe/board/example' },
]
const home = { id:'home', icon:House, label:'工作台', title:'工作台', sections:[{pages:[workbench, desk]}] }
const iqc = { id:'iqc', icon:Checked, label:'IQC', title:'来料检验', sections:[{pages:[ledger,reports]}] }
const quality = { id:'quality', icon:Folder, label:'QE', title:'项目品质', sections:[{pages:[projects, issues, verify]}] }
const boards = { id:'boards', icon:Grid, label:'看板', title:'品质看板', sections:[incoming, project] }
const review = { id:'review', icon:EditPen, title:'主表操作示例' }
const reset = { id:'reset', icon:RefreshLeft, title:'重置 QE 演示' }

const menus = [home, iqc, quality, boards]
export const pageMenus = menus.flatMap(item => item.sections.flatMap(section => section.pages))
const routes = [...pageMenus, ...projectTabs]
export const hrefFor = id => routes.find(item => item.id === id)?.href
export const isQeBoard = view => view === 'qe' || projectTabs.some(p => p.id === view)
export const isQeView = view => isQeBoard(view) || view === 'review' || view.startsWith('#/qe')

export function routeView(hash) {
  if (hash === '#/boards' || hash === '#/iqc/board') return 'B'
  if (/^#\/qe(?:\/(?:projects|verify|ledger(?:\/[A-Za-z0-9_-]+)?))?$/.test(hash)) return hash
  const page = routes.find(item => item.href === '/' + hash)
  return !page || page === ledger ? '' : page.id
}

export function activeMenu(view) {
  if (/^(lead|guest|staff):/.test(view))return view.split(':')[1]
  if (!view) return 'ledger'
  if (isQeBoard(view)) return 'qe'
  if (view === '#/qe/ledger' || view.startsWith('#/qe/ledger/')) return 'issues'
  return pageMenus.find(item => item.href === '/' + view)?.id || view
}

export const isIncomingBoard = view => incoming.pages.some(page => page.id === view)

// 同一地址可分别从 IQC 和主管菜单打开。每条历史记录首次进入时标明来源，
// 普通 IQC 的 false 也是已记录的值，后退、前进和刷新都不重新推断。
export function rememberBoardSource(view, history, viaSupervisor = false) {
  if (!isIncomingBoard(view)) return false
  const stored = history.state?.qeBoardSource
  if (typeof stored === 'boolean') return stored
  history.replaceState({...history.state, qeBoardSource:viaSupervisor}, '')
  return viaSupervisor
}

export function menusFor(view, supervisor = false) {
  // 独立主表示例保留原有的跨页跳转，主工程的工作台一键直达。
  if (view === 'review') {
    return [home, {...iqc, sections:[{pages:[ledger]}]},
      {...quality, sections:[...quality.sections, {pages:[review]}]}, boards]
  }
  const qe = isQeView(view) || (supervisor && isIncomingBoard(view))
  const target = qe ? desk : workbench
  const personal = {...home, direct:target.id,
    sections:[{pages:[{...target, title:'我的工作台'}]}]}
  if (qe) {
    const business = view.startsWith('#/qe') ? {...quality, action:reset} : quality
    return [personal, business, supervisor ? boards : {...boards, sections:[project]}]
  }
  const tools = []
  if (view.startsWith('lead:')) tools.push({id:'complaints',icon:Tickets,title:'客户投诉维护'})
  if (!view.startsWith('guest:')) tools.unshift({id:'standards',icon:Document,title:'检验模板管理'})
  const business = tools.length ? {...iqc, sections:[...iqc.sections, {pages:tools}]} : iqc
  return [personal, business, {...boards, sections:[incoming]}]
}
