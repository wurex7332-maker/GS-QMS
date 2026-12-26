import {z} from 'zod'
import {visible} from './permission.ts'

export const filters=z.strictObject({area:visible.shape.area,size:z.int().min(1).max(100),
  order:z.enum(['id','progress','result']),result:z.string().max(1024).optional()})
const id=z.uuid()
const ref=z.strictObject({snapshotId:id})
const read=z.discriminatedUnion('mode',[
  ref.extend({mode:z.literal('page'),page:z.int().positive()}),
  ref.extend({mode:z.literal('detail'),id}),
  ref.extend({mode:z.enum(['print','export'])})
])
export const stamp=z.strictObject({snapshotId:id,filter:filters,cutoff:z.iso.datetime(),
  timezone:z.literal('UTC'),formula:z.literal('records-v1'),dataVersion:z.hash('sha256'),expires:z.iso.datetime()})
const output=stamp.extend({total:z.int().nonnegative(),page:z.int().positive(),
  groups:z.array(z.strictObject({value:z.string().nullable(),count:z.int().positive()})),rows:z.array(visible)})
export const snapshotApi={
  snapshotOpen:{method:'POST',input:filters,output},
  snapshotRead:{method:'POST',input:read,output}
} as const
