import test from 'node:test'
import assert from 'node:assert/strict'
import { activeMenu, hrefFor, menusFor, routeView, isQeBoard, rememberBoardSource } from '../src/quality/iqcMenus.js'

test('UI-T06 两条同址来料看板历史分别记住来源，往返和刷新不覆盖已有来源',()=>{
  const entry=()=>({state:{other:'保留'},replaceState(state){this.state=state}})
  const iqc=entry(), manager=entry()
  assert.equal(rememberBoardSource('B',iqc),false)
  assert.equal(rememberBoardSource('B',manager,true),true)
  assert.equal(rememberBoardSource('B',iqc,true),false)
  assert.equal(rememberBoardSource('B',manager,false),true)
  assert.deepEqual(iqc.state,{other:'保留',qeBoardSource:false})
  assert.deepEqual(manager.state,{other:'保留',qeBoardSource:true})
  assert.equal(rememberBoardSource('#/qe',manager,true),false)
  const other=entry()
  assert.equal(rememberBoardSource('reports',other,true),false)
  assert.deepEqual(other.state,{other:'保留'})
})

test('UI-T06 单岗只有一个工作台，菜单不随业务页面变化，同一目的地不重复', () => {
  const iqcViews=['ledger','reports','workbench','A','B','C','D']
  const qeViews=['#/qe','#/qe/ledger/RX','#/qe/projects','#/qe/verify','qe','phase','example']
  for (const [role, views] of [
    ['staff',iqcViews],['lead',iqcViews],['guest',iqcViews],
    ['qe',qeViews],['主管',[...qeViews,'A','B','C','D']]
  ]) {
    const manager=role==='主管'
    const qe=role==='qe'||manager
    for(const id of views){
      const view=qe?id:role+':'+id
      const [home,business,boards,...more]=menusFor(view,manager)
      assert.deepEqual(more,[])
      assert.deepEqual([home.label,business.label,boards.label],['工作台',qe?'QE':'IQC','看板'])
      assert.equal(home.direct,qe?'desk':'workbench')
      assert.deepEqual(home.sections[0].pages.map(p=>p.id),[home.direct])
      const pages=m=>m.sections.flatMap(s=>s.pages)
      assert.deepEqual(pages(business).map(p=>p.id),qe?['projects','issues','verify']:
        ['ledger','reports',...(role==='guest'?[]:['standards']),...(role==='lead'?['complaints']:[])])
      assert.deepEqual(boards.sections.map(s=>s.code+' '+s.title),
        manager?['IQC 来料品质','QE 项目问题']:qe?['QE 项目问题']:['IQC 来料品质'])
      assert.deepEqual(pages(boards).map(p=>p.id),[...(!qe||manager?['A','B','C','D']:[]),...(qe?['qe']:[])])
      if(qe)assert.equal(pages(boards).at(-1).title,'项目问题看板')
      const all=[home,business,boards].flatMap(pages)
      assert.equal(all.filter(p=>p.id===activeMenu(view)).length,1,view)
      assert.equal(new Set(all.map(p=>p.id)).size,all.length)
      const links=all.map(p=>p.href).filter(Boolean)
      assert.equal(new Set(links).size,links.length)
      assert.ok(all.every(p=>!p.href||hrefFor(p.id)===p.href))
      assert.ok(!all.some(p=>p.id==='reset'||p.id==='review'))
      assert.equal(business.action?.id,view.startsWith('#/qe')?'reset':undefined)
    }
  }
})

test('独立主表示例保持示例标识，与主工程分开',()=>{
  const menus=menusFor('review')
  assert.deepEqual(menus.map(m=>m.label),['工作台','IQC','QE','看板'])
  assert.equal(menus.flatMap(m=>m.sections).flatMap(s=>s.pages).filter(p=>p.id==='review').length,1)
})

test('所有看板均可直达，阶段分析与跨阶段示例共用项目看板入口', () => {
  for (const id of ['A','B','C','D','qe','phase']) {
    assert.equal(routeView(hrefFor(id).slice(1)), id)
  }
  assert.equal(routeView('#/boards'), 'B')
  assert.equal(routeView('#/qe/board'), 'qe')
  assert.equal(routeView('#/qe/board/phase'), 'phase')
  assert.equal(routeView('#/qe/board/example'), 'example')
  for (const view of ['qe','phase','example']) {
    assert.ok(isQeBoard(view))
    assert.equal(activeMenu(view), 'qe')
    assert.equal(routeView(hrefFor(view).slice(1)), view)
  }
  assert.equal(routeView('#/qe/ledger/RX'), '#/qe/ledger/RX')
})

test('两个台账的路由与高亮互不混淆', () => {
  assert.equal(hrefFor('ledger'), '/#/iqc')
  assert.equal(hrefFor('issues'), '/#/qe/ledger')
  assert.equal(activeMenu(''), 'ledger')
  assert.equal(activeMenu('#/qe/ledger/RX'), 'issues')
  assert.equal(activeMenu('#/qe'), 'desk')
})
