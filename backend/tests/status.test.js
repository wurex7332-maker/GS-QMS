import test from 'node:test'
import assert from 'node:assert/strict'
import { service, config } from '../src/service.ts'

test('live is independent, ready follows availability and errors hide internals', async t => {
  let online = true
  const app = service(async () => { if (!online) throw Error('SQL secret') })
  t.after(() => app.close())
  for (const status of ['live','ready']) {
    const response = await app.inject('/api/v1/' + status)
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), {status})
  }
  online = false
  assert.equal((await app.inject('/api/v1/live')).statusCode, 200)
  const ids = new Set()
  for (const [url, expected, code] of [
    ['/api/v1/ready',503,'UNAVAILABLE'],
    ['/api/v1/live?secret=sql',400,'INVALID_REQUEST'],
    ['/api/v1/secret',404,'NOT_FOUND']
  ]) {
    const r = await app.inject(url)
    assert.equal(r.statusCode,expected)
    const error = r.json()
    assert.deepEqual(Object.keys(error).sort(), ['code','message','requestId'])
    assert.equal(error.code,code)
    assert.ok(error.message)
    assert.match(error.requestId,/^[a-f0-9-]{36}$/)
    ids.add(error.requestId)
    assert.doesNotMatch(r.body,/secret|sql|stack/i)
  }
  assert.equal(ids.size,3)
})

test('incomplete or mixed configurations fail before listening', () => {
  const valid = {QMS_ENV:'test', QMS_DATABASE:'postgres://tester:pw@localhost/qms_test',
    QMS_ATTACHMENTS:process.cwd(), QMS_KEY:'key', QMS_CERT:'cert', QMS_PORT:'8443'}
  assert.equal(config(valid).QMS_PORT,8443)
  for(const key of Object.keys(valid)) assert.throws(()=>config({...valid,[key]:undefined}))
  for(const invalid of [{QMS_DEMO:'true'},{VITE_MOCK:'1'},{QMS_DATABASE:'file:x'},{QMS_PORT:'-1'}])
    assert.throws(()=>config({...valid,...invalid}))
})
