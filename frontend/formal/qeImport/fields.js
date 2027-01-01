// Vocabulary aligned with S03 ledger.js. The formal build excludes the prototype store.
export const definitions=[
  ['no','NO',72,'编号','序号','问题编号','No.','项次','原表 NO','原编号'],
  ['title','问题点说明',200,'问题描述','问题点说明/图示','问题描述/图示','问题点','问题现象','不良现象','问题说明'],
  ['grade','等级',58,'严重等级','问题等级','严重程度','权重','严重度'],
  ['phase','阶段',78,'项目阶段','发现阶段','试产阶段','发生阶段'],
  ['cause','原因分析',188,'原因','根因','真因分析','原因说明','不良原因'],
  ['plan','对策',180,'改善措施','纠正措施','解决方案','措施','最新对策','改善对策'],
  ['owner','负责人',86,'责任人','改善负责人','责任担当'],
  ['due','预计完成',106,'预计完成时间','计划完成日期','预计完成日期','计划完成','完成期限','预计完成日'],
  ['actual','实际完成日期',134,'实际完成','实际完成日期','实际完成时间','实际完成日','完成情况','实际完成情况','原表实际完成','实际完成原文','完成原文'],
  ['note','完成备注',128,'完成说明','完成记录'],
  ['verifier','验证人',82,'确认人','验证人员','验证者','效果验证人','原表验证人','原验证人'],
  ['type','类别',98,'问题类别'],['models','涉及型号',133,'适用型号','型号'],
  ['part','零件名称',130,'关联零件'],['number','料号',120,'零件号'],['resp','责任类别',108],['method','对策类型',105,'措施类型','改善措施类型'],['verification','验证阶段',116,'计划验证阶段','原验证阶段']
]
export const photoTargets={pictures:'问题图',causeImages:'原因图',images:'对策图',noteImages:'完成图',proofImages:'验证图'}
export const imageColumns={title:'pictures',cause:'causeImages',plan:'images',note:'noteImages',verifier:'proofImages'}
export const photoLabels={'问题图':'pictures','问题图片':'pictures','问题图示':'pictures','原因图':'causeImages','原因图片':'causeImages','改善图':'images','改善图片':'images','对策图':'images','对策图片':'images','完成图':'noteImages','完成图片':'noteImages','验证图':'proofImages','验证图片':'proofImages'}
