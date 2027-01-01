import {labelApi} from './flow04Contract.ts'
import {purchaseApi} from './flow03Contract.ts'
import {flow02Api} from './flow02Contract.ts'
import {flowApi} from './flow01Contract.ts'
import {initialApi} from './initialContract.ts'
import {draftApi} from './draftContract.ts'
import {issueApi} from './qeIssueContract.ts'
import {qeApi} from './qeContract.ts'
import {paperApi} from './paperContract.ts'
import {snapshotApi} from './snapshotContract.ts'
import {inspectionApi} from './inspectionContract.ts'
import { fileApi } from './fileContract.ts'
import { permissionApi } from './permission.ts'
import { z } from 'zod'

const phone=z.string().regex(/^1[0-9]{10}$/)
const password=z.string().min(1).max(128)
const empty=z.strictObject({})
const done=z.strictObject({done:z.literal(true)})
const session=z.strictObject({person:z.uuid(),account:z.uuid(),name:z.string(),csrf:z.uuid(),
  epoch:z.uuid(),restricted:z.boolean(),duty:z.enum(['primary','backup']).nullable()})
const action=z.enum(['create','enable','disable','reset','changePhone'])
const command=z.strictObject({
  key:z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/),action,
  person:z.uuid(),account:z.uuid().nullable(),version:z.int().nonnegative(),
  basis:z.enum(['quality','departure','risk','inPerson','callback']),
  confirmedBy:z.uuid().optional(),effectiveAt:z.iso.datetime().optional(),
  cover:z.enum(['absent','unreachable','peer','risk']).optional(),phone:phone.optional()
})
const accounts=z.strictObject({
  rows:z.array(z.strictObject({person:z.uuid(),name:z.string(),external:z.string(),org:z.string(),
    account:z.uuid().nullable(),version:z.int(),masked:z.string().nullable(),enabled:z.boolean(),
    admin:z.boolean()})),
  officers:z.array(z.strictObject({person:z.uuid(),name:z.string(),kind:z.enum(['quality','departure'])}))
})
const result=z.strictObject({account:z.uuid(),action,requestId:z.uuid(),version:z.int(),
  temporary:z.string().optional(),expires:z.string().optional()})
export const authError=z.strictObject({code:z.enum(['INVALID_REQUEST','UNAUTHORIZED','FORBIDDEN','CONFLICT',
  'UNAVAILABLE','INTERNAL_ERROR','LIMIT']),message:z.string(),requestId:z.uuid()})
const lookup=z.union([result,z.strictObject({unknown:z.literal(true)}),z.strictObject({void:z.literal(true)})])
export const authApi={
  ...labelApi,...purchaseApi,...flow02Api,...flowApi,...draftApi,...issueApi,...qeApi,...paperApi,...permissionApi,...fileApi,...snapshotApi,...inspectionApi,...initialApi,
  login:{method:'POST',input:z.strictObject({phone,password}),output:session},
  session:{method:'GET',input:empty,output:session},
  logout:{method:'POST',input:empty,output:done},
  password:{method:'POST',input:z.strictObject({password:password.min(15).refine(v=>v.trim().length>=15)}),output:done},
  accounts:{method:'POST',input:empty,output:accounts},
  manage:{method:'POST',input:command,output:result},
  receipt:{method:'POST',input:command.pick({key:true}),output:lookup},
  cancel:{method:'POST',input:command.pick({key:true}),output:lookup}
} as const
export type Command=z.infer<typeof command>
export type Session=z.infer<typeof session>
export type Kind=keyof typeof authApi
export type Roster=z.infer<typeof accounts>
export type Result=z.infer<typeof result>
