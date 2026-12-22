import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeServer } from '../server/http.mjs'
test('後端權限、隔離重置、唯讀、版本衝突與分頁匯出快照', async (t) => {
  const server = makeServer(':memory:')
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => new Promise((r) => server.close(r)))
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  async function client() {
    let cookie = ''
    async function call(path, body) {
      return fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
    }
    const r = await call('session', {})
    assert.equal(r.status, 201)
    cookie = r.headers.get('set-cookie').split(';')[0]
    return { call, state: async () => (await call('state')).json() }
  }
  const a = await client(),
    b = await client(),
    first = await a.state(),
    foreign = await b.state()
  async function mutate(action, s) {
    return a.call('action', {
      epoch: s.epoch,
      until: s.until,
      id: 'FL-02',
      action,
    })
  }
  await a.call('role', { role: 'viewer' })
  assert.equal((await mutate('open', first)).status, 403)
  assert.equal(
    (await a.call('reset', { epoch: first.epoch, until: first.until })).status,
    403,
  )
  await a.call('role', { role: 'operator' })
  for (let i = 0; i < 8; i++)
    assert.equal((await mutate('inject', await a.state())).status, 200)
  assert.equal((await mutate('open', first)).status, 409)
  const snap = await a.state()
  const q = new URLSearchParams({
    epoch: snap.epoch,
    until: snap.until,
    kind: '模擬',
    device: 'FL-02',
  })
  assert.equal((await mutate('inject', snap)).status, 200)
  const before = await a.state()
  const r1 = await (await a.call('events?' + q)).json()
  const r2 = await (await a.call('events?' + q + '&page=2')).json()
  assert.equal(r1.total, 8)
  assert.equal(r1.items.length, 5)
  assert.equal(r2.items.length, 3)
  const lines = (await (await a.call('export?' + q)).text())
    .split('\r\n')
    .slice(1)
  assert.deepEqual(
    lines.map((s) => Number(s.split('"')[1])),
    [...r1.items, ...r2.items].map((e) => e.id),
  )
  assert.deepEqual(await a.state(), before)
  const reset = await a.call('reset', {
    epoch: before.epoch,
    until: before.until,
  })
  assert.equal(reset.status, 200)
  assert.equal((await a.call('events?' + q)).status, 409)
  assert.deepEqual((await a.state()).devices, first.devices)
  assert.deepEqual(await b.state(), foreign)
})
