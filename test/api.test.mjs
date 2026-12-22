import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SignJWT, decodeJwt } from 'jose'
const origin = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:4173'
function client() {
  let cookie = ''
  async function request(path, method = 'GET', body, version) {
    return fetch(origin + '/api/' + path, {
      method,
      headers: {
        cookie,
        origin,
        'x-linewatch-request': '1',
        'content-type': 'application/json',
        ...(version
          ? { 'if-match': '"' + version.epoch + ':' + version.until + '"' }
          : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  }
  async function login(username, password) {
    const r = await request('sessions', 'POST', { username, password })
    assert.equal(r.status, 201)
    cookie = r.headers.get('set-cookie').split(';')[0]
    return cookie
  }
  return {
    request,
    login,
    setCookie: (v) => (cookie = v),
    state: async () => {
      const r = await request('devices')
      assert.equal(r.status, 200)
      return r.json()
    },
  }
}
test('真實服務：授權、並行更新、採樣、工單快照、登出與過期', async () => {
  assert.equal(process.env.LW_TEST_RUN, '1', '需要獨立測試環境')
  const a = client(),
    v = client()
  assert.equal((await a.request('devices')).status, 401)
  assert.equal(
    (
      await a.request('sessions', 'POST', {
        username: 'operator',
        password: 'invalid',
      })
    ).status,
    401,
  )
  const token = await a.login('operator', process.env.OP_PASSWORD)
  await v.login('viewer', process.env.VIEW_PASSWORD)
  assert.equal(
    (await v.request('workspace', 'DELETE', undefined, await v.state())).status,
    403,
  )
  assert.equal((await a.request('workspace', 'DELETE')).status, 428)
  assert.equal(
    (await a.request('workspace', 'DELETE', undefined, await a.state())).status,
    204,
  )
  const first = await a.state(),
    send = () => a.request('work-orders', 'POST', { device: 'FL-02' }, first)
  assert.deepEqual(
    (await Promise.all([send(), send()])).map((r) => r.status).sort(),
    [201, 409],
  )
  const opened = await a.state(),
    q = new URLSearchParams({
      epoch: opened.epoch,
      until: String(opened.until),
      device: 'FL-02',
      phase: '0',
    })
  const url = 'work-orders/FL-02~001'
  for (const phase of [1, 2])
    assert.equal(
      (await a.request(url, 'PATCH', { phase }, await a.state())).status,
      200,
    )
  const inspect = await a.state()
  assert.equal(
    (await a.request(url, 'PATCH', { phase: 3 }, inspect)).status,
    409,
  )
  assert.deepEqual(await a.state(), inspect)
  assert.equal(
    (
      await a.request(
        'devices/FL-02/batches',
        'POST',
        { mode: 'baseline' },
        inspect,
      )
    ).status,
    201,
  )
  assert.equal(
    (await a.request(url, 'PATCH', { phase: 3 }, await a.state())).status,
    200,
  )
  assert.equal(
    (await (await v.request('work-orders?' + q)).json()).items[0].phase,
    0,
  )
  assert.match(await (await a.request('work-orders.csv?' + q)).text(), /待處理/)
  const last = await a.state(),
    eq = new URLSearchParams({ epoch: last.epoch, until: String(last.until) })
  const lines = (await (await a.request('events.csv?' + eq)).text())
    .split('\r\n')
    .slice(1)
  const all = []
  for (let p = 1; all.length < lines.length; p++) {
    const r = await (await a.request('events?' + eq + '&page=' + p)).json()
    assert.ok(r.items.length)
    all.push(...r.items)
  }
  assert.deepEqual(
    lines.map((l) => Number(l.split('"')[1])),
    all.map((e) => e.id),
  )
  const claims = decodeJwt(token.split('=')[1])
  assert.ok(claims.exp > claims.iat)
  const expired = await new SignJWT({
    ...claims,
    exp: Math.floor(Date.now() / 1000) - 1,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .sign(Buffer.from(process.env.JWT_SECRET, 'hex'))
  a.setCookie('lw_session=' + expired)
  assert.equal((await a.request('devices')).status, 401)
  a.setCookie(token)
  assert.equal((await a.request('session', 'DELETE')).status, 204)
  assert.equal((await a.request('devices')).status, 401)
})
test('寫入來源防護與登入限流', async () => {
  assert.equal(process.env.LW_TEST_RUN, '1')
  const noOrigin = await fetch(origin + '/api/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
  assert.equal(noOrigin.status, 403)
  const c = client(),
    username = 'missing-' + Date.now()
  for (let i = 0; i < 16; i++)
    assert.equal(
      (await c.request('sessions', 'POST', { username, password: 'invalid' }))
        .status,
      401,
    )
  assert.equal(
    (await c.request('sessions', 'POST', { username, password: 'invalid' }))
      .status,
    429,
  )
})
test('工單跨頁及快照匯出在後續階段異動時保持一致', async () => {
  assert.equal(process.env.LW_TEST_RUN, '1')
  const c = client()
  await c.login('operator', process.env.OP_PASSWORD)
  for (let i = 1; i <= 6; i++) {
    const id = 'FD-01',
      api = 'devices/' + id + '/batches'
    assert.equal(
      (await c.request(api, 'POST', { mode: 'offset' }, await c.state()))
        .status,
      201,
    )
    assert.equal(
      (await c.request('work-orders', 'POST', { device: id }, await c.state()))
        .status,
      201,
    )
    const serial = (await c.state()).devices
      .find((d) => d.id === id)
      .orders.at(-1)
      .key.replace('/', '~')
    assert.equal(
      (await c.request(api, 'POST', { mode: 'baseline' }, await c.state()))
        .status,
      201,
    )
    for (const phase of [1, 2, 3])
      assert.equal(
        (
          await c.request(
            'work-orders/' + serial,
            'PATCH',
            { phase },
            await c.state(),
          )
        ).status,
        200,
      )
  }
  const s = await c.state(),
    q = new URLSearchParams({
      epoch: s.epoch,
      until: String(s.until),
      device: 'FD-01',
      phase: '3',
    })
  const list = async (page) =>
    (await c.request('work-orders?' + q + '&page=' + page)).json()
  const p1 = await list(1),
    p2 = await list(2)
  assert.equal(p1.total, 6)
  assert.equal(p1.items.length, 5)
  assert.equal(p2.items.length, 1)
  const rows = (await (await c.request('work-orders.csv?' + q)).text())
    .split('\r\n')
    .slice(1)
  assert.deepEqual(
    rows.map((r) => r.split('"')[1]),
    [...p1.items, ...p2.items].map((r) => r.key),
  )
})
