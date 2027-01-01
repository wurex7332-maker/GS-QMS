import {test} from 'node:test'
import assert from 'node:assert/strict'
import {trackInput} from '../formal/peInput.js'

function start(plan='原来措施'){
  const form={kind:'永久',cause:'原始原因',plan,note:'',due:'2027-01-01',actual:'',
    causeImages:['existing'],images:[],noteImages:[]}
  const original=structuredClone(form)
  const tracker=trackInput()
  const record=(delay='')=>tracker.review(original,{form,delay})
  const edit=(start,end,typed,type=typed?'insertText':'deleteContentBackward',data=typed)=>{
    const target={value:form.plan,selectionStart:start,selectionEnd:end,getAttribute:()=>'改善措施'}
    tracker.before({target})
    form.plan=target.value=form.plan.slice(0,start)+typed+form.plan.slice(end)
    target.selectionStart=start+typed.length
    tracker.input({target,inputType:type,data})
  }
  return {form,record,edit,tracker}
}
test('PE keeps only local additions, including edits in separate parts of the same field',()=>{
  const {form,record,edit}=start()
  assert.deepEqual(record(),[])
  edit(0,0,'新')
  edit(5,5,'追加')
  form.note='未提交的备注'
  const local=record()
  assert.deepEqual(local,[{label:'改善措施',text:'新追加'},{label:'完成备注',text:form.note}])
  assert.doesNotMatch(JSON.stringify(local),/原来|原始|existing|2027/)
  form.note=''
  edit(0,7,'原来措施')
  assert.deepEqual(record(),[])
})
test('PE drops remote references and prior values, retains new attachments, changed dates and delay reason',()=>{
  const {form,record}=start()
  const data='data:image/png;base64,AA=='
  form.causeImages.push(data)
  form.noteImages.push('other-old-file')
  form.due='2027-01-02'
  assert.deepEqual(record('本人延期说明'),[{label:'预计完成日期',text:form.due},{label:'延期原因',text:'本人延期说明'},
    {label:'原因图片',images:[data]}])
  form.causeImages.pop()
  form.due='2027-01-01'
  assert.deepEqual(record(),[])
})
test('PE never recovers source content after undo or restoring a deleted middle section',()=>{
  const {form,record,edit}=start()
  edit(4,4,'追加')
  edit(0,4,'')
  edit(0,0,'原来措施','historyUndo',null)
  assert.deepEqual(record(),[{label:'改善措施',text:'追加'}])
  edit(0,4,'','historyRedo',null)
  assert.deepEqual(record(),[{label:'改善措施',text:'追加'}])
  edit(0,0,'原来措施','historyUndo',null)
  edit(4,6,'右')
  edit(0,0,'左')
  assert.deepEqual(record(),[{label:'改善措施',text:'左右'}])
  form.plan='原来措施'
  form.cause=''
  assert.deepEqual(record(),[])
})
test('PE keeps retyped suffix, never the untouched old tail moved to the front',()=>{
  const {record,edit}=start()
  edit(0,2,'')
  edit(2,2,'原来')
  assert.deepEqual(record(),[{label:'改善措施',text:'原来'}])
  const other=start('待处理甲方')
  other.edit(0,3,'')
  other.edit(2,2,'待处理')
  assert.deepEqual(other.record(),[{label:'改善措施',text:'待处理'}])
})
test('paste, composition and unknown history fail closed on inherited input',()=>{
  const {record,edit,tracker}=start()
  edit(2,2,'新增','insertFromPaste',null)
  edit(4,4,'拼','insertCompositionText')
  edit(4,5,'拼音','insertCompositionText')
  assert.equal(record()[0].text,'新增拼音')
  edit(0,0,'别的旧资料','historyUndo',null)
  assert.deepEqual(record(),[])
  tracker.clear()
  assert.deepEqual(record(),[])
})

test('PE undo and redo follow edit order even when two snapshots have identical text',()=>{
  const {record,edit}=start('原文')
  edit(2,2,'新')
  edit(0,2,'另')
  edit(0,1,'原文')
  edit(0,2,'另','historyUndo',null)
  edit(0,1,'原文','historyUndo',null)
  assert.deepEqual(record(),[{label:'改善措施',text:'新'}])
  edit(0,2,'另','historyRedo',null)
  assert.deepEqual(record(),[{label:'改善措施',text:'另新'}])
  edit(0,1,'原文','historyRedo',null)
  assert.deepEqual(record(),[{label:'改善措施',text:'原文新'}])
})
