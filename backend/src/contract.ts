import { z } from 'zod'

export const query = z.strictObject({})
export const statuses = {
  live: z.strictObject({status:z.literal('live')}),
  ready: z.strictObject({status:z.literal('ready')})
}
export const failure = z.strictObject({
  code:z.enum(['INVALID_REQUEST','NOT_FOUND','UNAVAILABLE','INTERNAL_ERROR']),
  message:z.string().min(1), requestId:z.uuid()
})
export const paths = {live:'/api/v1/live', ready:'/api/v1/ready'} as const
