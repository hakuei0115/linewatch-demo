import assert from 'node:assert/strict'
if (process.env.LW_TEST_RUN !== '1') throw Error('需要獨立測試環境')
const origin = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:4173'
const login = await fetch(origin + '/api/sessions', {
  method: 'POST',
  headers: {
    origin,
    'content-type': 'application/json',
    'x-linewatch-request': '1',
  },
  body: JSON.stringify({
    username: 'viewer',
    password: process.env.VIEW_PASSWORD,
  }),
})
assert.equal(login.status, 201)
const r = await fetch(origin + '/api/devices', {
  headers: { cookie: login.headers.get('set-cookie').split(';')[0] },
})
assert.equal(r.status, 200)
const { devices } = await r.json(),
  d = devices.find((x) => x.id === 'FL-02')
assert.equal(d.orders.at(-1)?.phase, 3)
assert.equal(d.alarm, false)
assert.equal(d.count, 72)
console.log('重啟後重新登入，讀回相同結案工單及 72 點累計採樣')
