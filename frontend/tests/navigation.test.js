import test from 'node:test'
import assert from 'node:assert/strict'
import { activeMenu, hrefFor, menusFor, routeView, isQeBoard } from '../src/quality/iqcMenus.js'

test('IQC、QE 与看板可双向跳转，每页仅有一个对应菜单项', () => {
  for (const view of ['', 'reports', 'workbench', 'A', 'B', 'C', 'D', '#/qe',
    '#/qe/ledger/RX', '#/qe/projects', '#/qe/verify', 'qe', 'phase', 'example', 'review']) {
    const menus = menusFor(view)
    assert.deepEqual(menus.map(m => m.label), ['工作台','IQC','QE','看板'])
    assert.ok(menus.every(m => !m.href))
    const groups = menus.map(m => m.sections.map(s => s.pages.map(p => p.id)))
    const qe=isQeBoard(view)||view==='review'||view.startsWith('#/qe')
    assert.deepEqual(groups[0],qe?[['workbench','desk']]:[['workbench']])
    assert.deepEqual(groups[1],qe?[['ledger']]:[['ledger','reports'],['standards']])
    assert.deepEqual(groups[2][0],qe?['projects','issues','verify']:['desk','projects','issues','verify'])
    assert.deepEqual(groups[3], [['A','B','C','D'],['qe']])
    assert.deepEqual(menus[3].sections.map(s => s.code+' '+s.title), ['IQC 来料品质','QE 项目问题'])
    const pages = menus.flatMap(m => m.sections.flatMap(s => s.pages))
    const ids = pages.map(m => m.id)
    const hrefs = pages.map(m => m.href).filter(Boolean)
    assert.equal(new Set(ids).size, ids.length)
    assert.equal(new Set(hrefs).size, hrefs.length)
    assert.ok(ids.includes(activeMenu(view)), view)
    for (const id of ['workbench','ledger','A','B','C','D','desk','qe']) {
      assert.ok(ids.includes(id), view + ' → ' + id)
      assert.ok(hrefFor(id).startsWith('/#/'))
    }
    assert.equal(ids.includes('review'), view === 'review')
    assert.ok(!ids.includes('reset'))
    assert.equal(menus[2].action?.id, view.startsWith('#/qe') ? 'reset' : undefined)
    if (isQeBoard(view)) assert.equal(menus[2].action, undefined)
  }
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
