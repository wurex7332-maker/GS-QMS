// Transform copies in an isolated acceptance build, never product files.
function once(text,needle,replacement){
  if(text.split(needle).length!==2)throw Error('验收接线不匹配，请核对 '+needle)
  return text.replace(needle,()=>replacement)
}
export function login(demo,product){
  const assignment=product.match(/call\('(assignRoles(?:V\d+)?)',/)?.[1]
  const old=demo.match(/call\('(assignRoles(?:V\d+)?)',/)?.[1]
  if(!assignment||!old)throw Error('账号授权版本未识别')
  return once(once(demo,"call('"+old+"',","call('"+assignment+"',"),'<ElForm label-position="top"','<ElForm :data-qms-entry="!actor?true:null" label-position="top"')
}
export function workbench(source,paper){
  const button='@click="exit"'
  if(source.split(button).length!==3)throw Error('请核对工作台与管理页退出入口')
  const bound=source.replaceAll(button,'data-qms-exit '+button)
  if(!paper)return bound
  return once(bound,'<PaperDialog v-if="paperView"','<PaperDialog @switch-user="exit" v-if="paperView"')
}
export function inspection(source){
  const emit="defineEmits(['close','page'])"
  const draft=source.includes('import DraftEditor ')
  if(draft&&!source.includes('editingPhotos=ref(false)'))throw Error('请核对草稿图片处理状态')
  const guard=draft?'||editingPhotos':''
  const bound=once(source,emit,"defineEmits(['close','page','switch-user'])")
  // Only the full-page view lacks a global toolbar. Its original controls,
  // timer and ownership stay untouched. Avoid abandoning an in-flight receipt.
  return once(bound,'</div>\n  <div class="report-title">',`
    <button hidden type="button" data-qms-exit :disabled="busy||loading||pending${guard}"
      @click="async()=>{if(!busy&&!loading&&!pending${draft?'&&!editingPhotos':''}&&await mayDiscard(baseline!==snapshot(),'纸单或日历信息')&&!busy&&!pending${guard?'&&!editingPhotos':''})emit('switch-user')}"></button>
  </div>
  <div class="report-title">`)
}
