import {z} from 'zod'
const file=z.strictObject({file:z.uuid()})
const revision=z.strictObject({id:z.uuid(),version:z.int().positive()})
const request=revision.extend({key:z.string().regex(/^[a-f0-9-]{36}\.[a-f0-9-]{36}$/)})
const binary={type:z.literal('image/png'),data:z.string().min(4).max(1398104)}
const metadata=revision.extend({...file.shape,digest:z.hash('sha256'),bytes:z.int().positive()})
export const fileApi={
  fileStage:{method:'POST',input:request.extend(binary),output:metadata.extend({expires:z.string()})},
  fileLink:{method:'POST',input:request.extend(file.shape),output:metadata.extend({requestId:z.uuid()})},
  fileDiscard:{method:'POST',input:file,output:z.strictObject({discarded:z.literal(true)})},
  fileDownload:{method:'POST',input:file,output:metadata.extend(binary)}
} as const
