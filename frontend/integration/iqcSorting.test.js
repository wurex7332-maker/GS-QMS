import test from 'node:test'
import assert from 'node:assert/strict'
import {expect} from 'playwright/test'
import {withApp} from './app.js'
import {createReport,demoBatches,key,point} from '../src/iqc.js'

function sortingDraft(){
  const id='P1-T40'
  const first={id:id+'-1',type:'初检',basis:'A',decision:'不合格',
    points:[{...point(1,'外径','9','11'),values:['12']}],
    actions:[{id:1,type:'self',effective:'挑选',result:'挑选'},{type:'label',label:'待挑选标',decisionId:1}]}
  const batch={...demoBatches()[0],id,owner:'iqc',qty:500,records:[first]}
  const record={...createReport(batch),decision:'合格',visual:{actual:'50',defects:'0',decision:'合格'}}
  record.sorting.bad='10'
  record.sorting.lines=Array.from({length:10},(_,i)=>({
    category:'尺寸不良',description:'外径超差',count:'1',pointId:i===9?null:1
  }))
  batch.draft={record,savedAt:'2026-12-23 10:30'}
  return batch
}

test('IQC-T40 收起明细首次提交即滚到末行缺项，展开时继续定位且保留输入',()=>withApp(async({page,url,button})=>{
  const batch=sortingDraft()
  const raw=JSON.stringify([batch])
  await page.evaluate(([k,v])=>localStorage.setItem(k,v),[key,raw])
  await page.goto(url+'#/iqc/workbench')
  await page.reload()
  await page.getByRole('row').filter({hasText:batch.id}).getByRole('button',{name:'继续检验'}).click()
  await expect(button('查看明细')).toBeVisible()
  const target=page.getByRole('combobox',{name:'关联检验点 10',exact:true})
  const note=page.getByLabel('备注 10',{exact:true})
  for(const collapsed of [true,false]){
    if(!collapsed)await note.fill('未保存备注')
    await button('正式提交复检').click()
    await expect(page.locator('.sort-result .danger')).toContainText('第 10 行')
    await expect(target).toBeFocused()
    // 表头布局会改变滚动区高度，核对绘制后的可见范围。
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    await expect(target).toBeInViewport({ratio:1})
    if(!collapsed)await expect(note).toHaveValue('未保存备注')
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),raw)
  }
}))
