import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import net from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
test('短效 JWT 從有效到自然到期', { timeout: 20000 }, async () => {
  assert.equal(process.env.LW_TEST_RUN, '1')
  const s = net.createServer()
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve))
  const port = s.address().port
  await new Promise((resolve) => s.close(resolve))
  const origin = 'http://127.0.0.1:' + port
  const child = spawn(process.execPath, ['server/http.mjs'], {
    env: {
      ...process.env,
      SESSION_SECONDS: '3',
      PUBLIC_ORIGIN: origin,
      PORT: String(port),
      BIND_HOST: '127.0.0.1',
    },
    windowsHide: true,
    stdio: 'ignore',
  })
  const exited = once(child, 'exit')
  try {
    let ready = false
    for (let i = 0; i < 80 && !ready; i++) {
      ready = await fetch(origin + '/health')
        .then((r) => r.ok)
        .catch(() => false)
      if (!ready) await delay(100)
    }
    assert.ok(ready)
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
    const { expires } = await login.json(),
      cookie = login.headers.get('set-cookie').split(';')[0]
    const get = () => fetch(origin + '/api/devices', { headers: { cookie } })
    assert.equal((await get()).status, 200)
    await delay(Math.max(0, expires * 1000 - Date.now() + 150))
    assert.equal((await get()).status, 401)
  } finally {
    child.kill()
    await exited
  }
})
