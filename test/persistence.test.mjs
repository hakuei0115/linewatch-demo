import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, unlinkSync } from 'node:fs'
import { makeServer } from '../server/http.mjs'

test('SQLite 重新開啟後保留工單、事件及瀏覽器角色', async () => {
  mkdirSync('.local', { recursive: true })
  const file = '.local/' + randomUUID() + '.sqlite'
  let server,
    base,
    cookie = ''
  async function start() {
    server = makeServer(file)
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = 'http://127.0.0.1:' + server.address().port + '/api/'
  }
  async function stop() {
    await new Promise((resolve) => server.close(resolve))
  }
  async function call(route, body) {
    const response = await fetch(base + route, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    assert.ok(response.ok)
    return response
  }
  try {
    await start()
    cookie = (await call('session', {})).headers.get('set-cookie').split(';')[0]
    const { epoch, until } = await (await call('state')).json()
    await call('action', { epoch, until, id: 'FL-02', action: 'open' })
    await call('role', { role: 'viewer' })
    const expected = await (await call('state')).json()
    await stop()
    await start()
    assert.deepEqual(await (await call('state')).json(), expected)
    const events = await (
      await call(
        'events?kind=' + encodeURIComponent('工單') + '&epoch=' + epoch,
      )
    ).json()
    assert.equal(events.total, 1)
    assert.equal(events.items[0].detail, 'FL-02/001 · 建立工單')
  } finally {
    if (server?.listening) await stop()
    unlinkSync(file)
  }
})
