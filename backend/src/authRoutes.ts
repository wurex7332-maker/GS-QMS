import {labelApi,type LabelAction} from './flow04Contract.ts'
import {purchaseApi,type PurchaseAction} from './flow03Contract.ts'
import {flow02Api,type Flow02Action} from './flow02Contract.ts'
import {flowApi,type FlowAction} from './flow01Contract.ts'
import {initialApi,type InitialAction} from './initialContract.ts'
import {draftApi,type DraftAction} from './draftContract.ts'
import {issueApi,type IssueAction} from './qeIssueContract.ts'
import {qeApi,type QeAction} from './qeContract.ts'
import {paperApi,type PaperAction} from './paperContract.ts'
import type { FastifyInstance,FastifyRequest } from 'fastify'
import { authApi,authError,type Kind } from './authContract.ts'

export type Context={cookie?:string,csrf?:string,id:string}
export interface AuthProvider {
  run:(kind:Kind,ctx:Context,input:unknown)=>Promise<{data:unknown,cookie?:string|null}>
  rejected?:(ctx:Context,input:unknown,kind:LabelAction|PurchaseAction|Flow02Action|FlowAction|InitialAction|IssueAction|DraftAction|'assignRolesV5'|'configureRoleV5'|'assignRolesV4'|'configureRoleV4'|QeAction|PaperAction|'assignRolesV3'|'configureRoleV3'|'manage'|'saveRole'|'configureRole'|'configureRoleV2'|'assignRoles'|'assignRolesV2'|'templatePublish'|'templateCheck'|'templateReceipt')=>Promise<void>
}
const errors={
  400:['INVALID_REQUEST','请检查填写内容与办理依据'],
  401:['UNAUTHORIZED','登录信息无效或会话已失效，请重新登录'],
  403:['FORBIDDEN','当前身份或核实依据不允许办理'],
  409:['CONFLICT','号码占用、记录已变化或请求冲突，请刷新后核对'],
  422:['INVALID_REQUEST','请核对标准、限值和检验点对应关系'],
  429:['LIMIT','登录尝试过多，请稍后再试'],
  500:['INTERNAL_ERROR','服务异常，请按请求编号核对'],
  503:['UNAVAILABLE','账号服务暂不可用']
}
export function deny(authStatus:keyof typeof errors):never {
  throw Object.assign(Error('AUTH'),{authStatus})
}
export function context(req:FastifyRequest):Context{
  const pairs=req.headers.cookie?.split(/;\s*/).filter(k=>k.startsWith('__Host-qms='))
  const cookie=pairs?.length===1?pairs[0].slice('__Host-qms='.length):undefined
  const csrf=req.headers['x-qms-csrf']
  return {cookie,csrf:typeof csrf==='string'?csrf:undefined,id:req.id}
}
export function mountAuth(app:FastifyInstance,provider?:AuthProvider){
  for(const kind of Object.keys(authApi) as Kind[]){
    const route=authApi[kind]
    const audited=Object.hasOwn(labelApi,kind)||Object.hasOwn(purchaseApi,kind)||Object.hasOwn(flow02Api,kind)||Object.hasOwn(flowApi,kind)||Object.hasOwn(initialApi,kind)||Object.hasOwn(issueApi,kind)||Object.hasOwn(draftApi,kind)||kind==='assignRolesV5'||kind==='configureRoleV5'||kind==='assignRolesV4'||kind==='configureRoleV4'||Object.hasOwn(qeApi,kind)||Object.hasOwn(paperApi,kind)||kind==='configureRoleV3'||kind==='assignRolesV3'||kind==='manage'||kind==='saveRole'||kind==='configureRole'||kind==='configureRoleV2'||kind==='assignRoles'||kind==='assignRolesV2'||
      kind==='templatePublish'||kind==='templateCheck'||kind==='templateReceipt'
    const bodyLimit=kind==='issueOutputOpen'?1024*1024:kind==='issueImportPreview'||kind==='issueImport'?68*1024*1024:kind==='labelConfirm'||kind==='labelStates'?2*1024*1024:kind==='purchaseSubmit'||kind==='flowSign'?16*1024:(kind==='reviewSave'||kind==='verifySave')?24*1024*1024:kind==='measureSave'?42*1024*1024:kind==='issueSimilar'?32*1024:kind==='issueVoid'?16*1024:kind==='issueSave'||kind==='flowApply'||kind==='flowDraftSave'||kind==='initialSubmit'||kind==='draftSave'?24*1024*1024:kind in qeApi?256*1024:kind==='templatePublish'?4*1024*1024:kind==='fileStage'?1400000:
      ['paperCalendar','assignRolesV5','configureRoleV5','previewAccessV5','previewAssignmentsV5','assignRolesV4','configureRoleV4','previewAccessV4','previewAssignmentsV4','configureRoleV3','previewAccessV3','previewAssignmentsV3','assignRolesV3','saveRole','configureRole','configureRoleV2','previewAccess','previewAccessV2','previewAssignmentsV2','assignRoles','assignRolesV2','previewAssignments'].includes(kind)?512*1024:4096
    app.route({method:route.method,url:'/api/v1/auth/'+kind,bodyLimit,
      async onError(req){
        if(audited) await provider?.rejected?.(context(req),null,kind as Parameters<NonNullable<AuthProvider['rejected']>>[2])
      },
      async handler(req,reply){
        const ctx=context(req)
        let entered=false
        try{
          const post=route.method==='POST'
          if(post && (req.headers.origin!=='https://'+req.headers.host ||
            req.headers['x-qms-client']!=='web' || !req.headers['content-type']?.startsWith('application/json'))) deny(403)
          if(Object.keys(req.query as object).length) deny(400)
          const parsed=route.input.safeParse(post?req.body:req.query)
          if(!parsed.success) deny(400)
          if(!provider) deny(503)
          entered=true
          const {data,cookie}=await provider.run(kind,ctx,parsed.data)
          const out=route.output.parse(data)
          if(cookie!==undefined) reply.header('set-cookie','__Host-qms='+(cookie??'')+
            '; Secure; HttpOnly; SameSite=Strict; Path=/'+(cookie===null?'; Max-Age=0':''))
          return reply.send(out)
        }catch(err){
          let status=(err as {authStatus?:keyof typeof errors})?.authStatus??500
          if(!entered && audited){
            try{await provider?.rejected?.(ctx,req.body,kind as Parameters<NonNullable<AuthProvider['rejected']>>[2])}catch{status=503}
          }
          const [code,standard]=errors[status]??errors[500]
          const message=kind in labelApi&&status===409?'标签或有效结果已变化，本次未重复确认。请核对最新记录':
            kind in purchaseApi&&status===409?'申请、处置或规则已变化，请重新核对原报告':
            kind in flow02Api&&status===409?'原请求、签核席位或适用规则已变化，请重新核对':
            kind in flowApi&&status===409?'经办、签署人或处置状态已变化，请重新核对原记录':
            kind in flowApi&&status===403?'当前账号无权办理，请核对经办人及授权范围':
            kind in flowApi&&status===422?'请核对初检信息、处置方式和签署资格':
            kind in initialApi&&status===409?'初检、经办人或请求已变化，请重新核对原批次':
            kind in initialApi&&status===403?'当前账号无权办理或查看该报告，请核对职责和授权范围':
            kind in initialApi&&status===422?'请核对本批依据、样板读数、外观和人工判定，原记录未改变':
            kind==='reviewSave'&&status===422?'请核对复查阶段、安排和说明':
            kind==='verifySave'&&status===422?'请核对措施完成状态、明确原因、验证依据及预约条件':
            kind==='measureSave'&&status===422?'请核对改善措施、实际完成日期和调期或处理原因':
            kind.startsWith('issueOutput')&&status===422?'输出内容超过限制，请缩小筛选范围':
            kind.startsWith('issueOutput')&&status===429?'当前导出任务较多，请稍后重试':
            kind.startsWith('issueOutput')&&status===409?'台账版本、查询或权限已变化，请刷新后重新输出':
            kind.startsWith('issueImport')&&status===422?'请核对文件格式、大小、资源限制和映射，必要时拆分后重试':
            kind.startsWith('issueImport')&&status===429?'同时解析的工作簿过多，请稍后再试':
            kind in issueApi&&status===409?'项目、栏位或问题版本已变化，请核对最新记录':
            kind in issueApi&&status===403?'当前账号没有相应的项目或问题权限':
            kind in issueApi&&status===422?'请核对问题说明、类别、型号、图片及自定义栏位':
            kind in draftApi&&status===409?'草稿版本、经办人或模板已变化，请核对最新记录':
            kind in draftApi&&status===422?'请核对检验点、图片或模板升级选项':
            kind in qeApi&&status===409?'项目版本、阶段引用或请求已变化，请刷新后核对':
            kind in qeApi&&status===403?'项目职责、成员资格或授权范围不符，请重新核对':
            kind in paperApi&&status===422?'请核对纸单、模板、供应商和公司日历':
            kind in paperApi&&status===409?'纸单状态或版本已变化，请重新查询，原记录未被覆盖':
            kind==='snapshotRead'&&(status===403||status===409)
            ?'查询已失效或无权读取，请整体刷新':kind.startsWith('template')&&status===409
              ?'模板版本、来源核实状态或请求已变化，请重新读取核对':standard
          return reply.code(status).send(authError.parse({code,message,requestId:req.id}))
        }
      }
    })
  }
}
