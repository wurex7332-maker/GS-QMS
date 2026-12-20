import test from 'node:test'
import assert from 'node:assert/strict'
import { activeMenu, hrefFor, menusFor, routeView, isQeBoard } from '../src/quality/iqcMenus.js'

test('IQC、QE 与看板可双向跳转，每页仅有一个对应菜单项', () => {
  for (const view of ['', 'workbench', 'A', 'B', 'C', 'D', '#/qe',
    '#/qe/ledger/RX', '#/qe/projects', '#/qe/verify', 'qe', 'phase', 'example', 'review']) {
    const menus = menusFor(view)
    const groups = menus.filter(m => m.sections)
    assert.deepEqual(groups.map(g => g.title), ['品质看板'])
    assert.equal(groups[0].href, undefined)
    assert.deepEqual(groups[0].sections.map(s => s.pages.map(p => p.id)), [['A','B','C','D'],['qe','phase']])
    const pages = menus.flatMap(m => m.sections?.flatMap(s => s.pages) ?? [m])
    const ids = pages.map(m => m.id)
    const hrefs = pages.map(m => m.href).filter(Boolean)
    assert.equal(new Set(ids).size, ids.length)
    assert.equal(new Set(hrefs).size, hrefs.length)
    assert.ok(ids.includes(activeMenu(view)), view)
    for (const id of ['workbench','ledger','A','B','C','D','desk','qe','phase']) {
      assert.ok(ids.includes(id), view + ' → ' + id)
      assert.ok(hrefFor(id).startsWith('/#/'))
    }
    if (view === 'review' || isQeBoard(view)) assert.ok(!ids.includes('reset'))
  }
})

test('所有看板均可直达，旧首页书签落在同料号对比，示例归入阶段分析', () => {
  for (const id of ['A','B','C','D','qe','phase']) {
    assert.equal(routeView(hrefFor(id).slice(1)), id)
  }
  assert.equal(routeView('#/boards'), 'B')
  assert.equal(routeView('#/qe/board'), 'qe')
  assert.equal(routeView('#/qe/board/phase'), 'phase')
  assert.equal(activeMenu(routeView('#/qe/board/example')), 'phase')
  assert.equal(routeView('#/qe/ledger/RX'), '#/qe/ledger/RX')
})

test('两个台账的路由与高亮互不混淆', () => {
  assert.equal(hrefFor('ledger'), '/#/iqc')
  assert.equal(hrefFor('issues'), '/#/qe/ledger')
  assert.equal(activeMenu(''), 'ledger')
  assert.equal(activeMenu('#/qe/ledger/RX'), 'issues')
  assert.equal(activeMenu('#/qe'), 'desk')
})
