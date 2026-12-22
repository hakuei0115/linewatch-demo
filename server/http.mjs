import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { act, applyPoint, log, csv, csvCell, phases } from './model.mjs'
import {
  pool,
  redis,
  initialize,
  matches,
  hashPassword,
  required,
  transaction,
  saveDevice,
  saveEvents,
  seed,
  snapshot,
  list,
  fault,
} from './storage.mjs'
const keyHex = required('JWT_SECRET')
if (!/^[a-f0-9]{64}$/i.test(keyHex))
  throw Error('JWT_SECRET 需要 32 位元組十六進位亂數')
const secret = Buffer.from(keyHex, 'hex')
const lifetime = Number(process.env.SESSION_SECONDS || 1800)
if (!Number.isInteger(lifetime) || lifetime < 1 || lifetime > 86400)
  throw Error('SESSION_SECONDS 無效')
const origin =
  process.env.PUBLIC_ORIGIN ||
  'http://127.0.0.1:' + Number(process.env.WEB_PORT || 4173)
const site = new URL(origin)
if (
  site.protocol !== 'https:' &&
  !['localhost', '127.0.0.1'].includes(site.hostname)
)
  throw Error('非本機需要 HTTPS')
const flags =
  '; HttpOnly; SameSite=Strict; Path=/' +
  (site.protocol === 'https:' ? '; Secure' : '')
const dummy = await hashPassword(randomUUID())
const issuer = 'linewatch',
  audience = 'equipment-console'
async function body(req, keys) {
  if (!req.headers['content-type']?.startsWith('application/json'))
    throw fault(415, '需要 JSON')
  let size = 0,
    chunks = []
  for await (const b of req) {
    size += b.length
    if (size > 4096) throw fault(413, '內容過大')
    chunks.push(b)
  }
  let v
  try {
    v = JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw fault(400, 'JSON 格式錯誤')
  }
  if (
    !v ||
    Array.isArray(v) ||
    typeof v !== 'object' ||
    Object.keys(v).some((k) => !keys.includes(k)) ||
    keys.some((k) => !(k in v))
  )
    throw fault(400, '欄位錯誤')
  return v
}
async function identity(req) {
  const token = req.headers.cookie?.match(/(?:^|; )lw_session=([^;]+)/)?.[1]
  if (!token) return null
  let p
  try {
    p = (
      await jwtVerify(token, secret, {
        algorithms: ['HS256'],
        issuer,
        audience,
        requiredClaims: ['sub', 'iat', 'exp', 'jti'],
      })
    ).payload
  } catch {
    return null
  }
  if ((await redis.get('lw:session:' + p.jti)) !== p.sub) return null
  const [account] = await pool.query(
    'SELECT username,space,role FROM accounts WHERE username=?',
    [p.sub],
  )
  return account && { ...account, jti: p.jti }
}
async function login(req, res) {
  const { username, password } = await body(req, ['username', 'password'])
  if (
    typeof username !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,48}$/.test(username) ||
    typeof password !== 'string' ||
    password.length > 256
  )
    throw fault(400, '登入資料格式錯誤')
  for (const scope of [
    'ip:' + req.socket.remoteAddress,
    'account:' + username,
  ]) {
    const key = 'lw:limit:' + createHash('sha256').update(scope).digest('hex')
    const n = await redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end;return n",
      1,
      key,
    )
    if (n > (scope.startsWith('ip:') ? 80 : 16))
      throw fault(429, '登入過於頻繁，請稍後再試')
  }
  const [a] = await pool.query(
    'SELECT username,role,hash FROM accounts WHERE username=?',
    [username],
  )
  if (!(await matches(password, a?.hash || dummy)) || !a)
    throw fault(401, '帳號或密碼錯誤')
  const jti = randomUUID(),
    expires = Math.floor(Date.now() / 1000) + lifetime
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(username)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(expires)
    .sign(secret)
  await redis.set('lw:session:' + jti, username, 'EX', lifetime)
  res.setHeader(
    'Set-Cookie',
    'lw_session=' + token + flags + '; Max-Age=' + lifetime,
  )
  return { user: { username, role: a.role }, expires }
}
async function handle(req, res) {
  const u = new URL(req.url, 'http://localhost'),
    path = u.pathname,
    method = req.method
  const send = (status, v, type = 'application/json') => {
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(type === 'application/json' ? JSON.stringify(v) : v)
  }
  if (path === '/health') {
    await pool.query('SELECT 1')
    await redis.ping()
    return send(200, { ready: true })
  }
  if (!path.startsWith('/api/')) {
    const f = path === '/' ? 'index.html' : path.slice(1)
    if (
      method !== 'GET' ||
      !/^(index\.html|assets\/[\w.-]+\.(css|js))$/.test(f)
    )
      throw fault(404, '找不到資源')
    return send(
      200,
      await readFile('dist/' + f),
      f.endsWith('.js')
        ? 'text/javascript'
        : f.endsWith('.css')
          ? 'text/css'
          : 'text/html; charset=utf-8',
    )
  }
  if (
    method !== 'GET' &&
    (req.headers.origin !== origin ||
      req.headers['x-linewatch-request'] !== '1')
  )
    throw fault(403, '寫入來源無效')
  if (path === '/api/sessions' && method === 'POST')
    return send(201, await login(req, res))
  const a = await identity(req)
  if (path === '/api/session' && method === 'GET')
    return send(200, {
      user: a ? { username: a.username, role: a.role } : null,
    })
  if (!a) throw fault(401, '請重新登入')
  if (path === '/api/session' && method === 'DELETE') {
    await redis.del('lw:session:' + a.jti)
    res.setHeader('Set-Cookie', 'lw_session=' + flags + '; Max-Age=0')
    return send(204)
  }
  if (method !== 'GET' && a.role !== 'operator')
    throw fault(403, '唯讀帳號無法操作')
  const result = await transaction(async (c) => {
    const [meta] = await c.query(
      'SELECT epoch,tick,revision FROM spaces WHERE id=?' +
        (method === 'GET' ? '' : ' FOR UPDATE'),
      [a.space],
    )
    if (method === 'GET') {
      if (path === '/api/devices')
        return { data: { ...(await snapshot(c, a.space, meta)), role: a.role } }
      if (/^\/api\/(events|work-orders)(\.csv)?$/.test(path)) {
        const orders = path.includes('work-orders'),
          download = path.endsWith('.csv'),
          r = await list(c, a.space, u, meta, orders, download)
        if (!download) return { data: r }
        const data = orders
          ? '\uFEFF' +
            [
              ['工單編號', '設備', '告警次序', '階段'],
              ...r.items.map((i) => [
                i.key,
                i.device,
                i.episode,
                phases[i.phase],
              ]),
            ]
              .map((row) => row.map(csvCell).join(','))
              .join('\r\n')
          : csv(r.items)
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="' +
            (orders ? 'work-orders' : 'events') +
            '.csv"',
        )
        return { data, type: 'text/csv; charset=utf-8' }
      }
      throw fault(404, '找不到資源')
    }
    if (!req.headers['if-match']) throw fault(428, '需要資料版本')
    if (
      req.headers['if-match'] !==
      '"' + meta.epoch + ':' + meta.revision + '"'
    )
      throw fault(409, '資料已更新，請重新確認')
    if (path === '/api/workspace' && method === 'DELETE') {
      await seed(c, a.space)
      return { status: 204 }
    }
    const sample = path.match(/^\/api\/devices\/([A-Z0-9-]+)\/batches$/),
      update = path.match(/^\/api\/work-orders\/([A-Z0-9-]+~[0-9]+)$/)
    let id, action, serial, mode
    if (method === 'POST' && sample) {
      id = sample[1]
      ;({ mode } = await body(req, ['mode']))
      if (!['baseline', 'offset'].includes(mode))
        throw fault(400, '採樣模式錯誤')
    } else if (method === 'POST' && path === '/api/work-orders') {
      ;({ device: id } = await body(req, ['device']))
      action = 'open'
    } else if (method === 'PATCH' && update) {
      serial = update[1].replace('~', '/')
      id = serial.split('/')[0]
      const { phase } = await body(req, ['phase'])
      if (!Number.isInteger(phase) || phase < 1 || phase > 3)
        throw fault(400, '工單階段錯誤')
      action = ['', 'start', 'inspect', 'close'][phase]
    } else throw fault(404, '找不到資源')
    const s = await snapshot(c, a.space, meta)
    s.events = []
    const d = s.devices.find((x) => x.id === id)
    if (!d) throw fault(404, '設備不存在')
    const previous = d.count
    if (mode) {
      const response = await fetch(
        (process.env.DEVICE_URL || 'http://127.0.0.1:4175') + '/batches',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id, seed: d.seed, count: d.count, mode }),
          signal: AbortSignal.timeout(3000),
        },
      )
      if (!response.ok) throw fault(503, '採樣服務無法使用')
      const points = await response.json()
      if (!Array.isArray(points) || points.length !== 12)
        throw fault(503, '採樣批次不完整')
      for (const p of points) {
        if (
          p.n !== d.count + 1 ||
          !Number.isFinite(p.raw) ||
          !Number.isInteger(p.seed) ||
          p.seed < 0 ||
          p.seed > 0xffffffff
        )
          throw fault(503, '採樣資料錯誤')
        s.tick++
        applyPoint(s, d, p)
      }
      log(
        s,
        d,
        '模擬',
        mode === 'offset' ? '加入 12 點偏移負載' : '加入 12 點基準負載',
      )
    } else {
      if (serial && d.orders.at(-1)?.key !== serial)
        throw fault(409, '工單狀態已變更')
      try {
        act(s, id, action)
      } catch {
        throw fault(409, '目前狀態無法執行，結案前請先復原')
      }
      const o = d.orders.at(-1)
      if (action === 'open')
        await c.query('INSERT INTO work_orders VALUES(?,?,?,?)', [
          a.space,
          id,
          o.key,
          o.episode,
        ])
      await c.query('INSERT INTO order_history VALUES(?,?,?,?)', [
        a.space,
        o.key,
        s.until,
        o.phase,
      ])
    }
    await saveDevice(
      c,
      a.space,
      d,
      d.points.filter((p) => p.n > previous),
    )
    await saveEvents(c, a.space, s.events)
    await c.query('UPDATE spaces SET tick=?,revision=? WHERE id=?', [
      s.tick,
      s.until,
      a.space,
    ])
    return {
      status: method === 'POST' ? 201 : 200,
      data: { epoch: s.epoch, until: s.until },
    }
  })
  return send(result.status || 200, result.data, result.type)
}
try {
  await initialize()
} catch (e) {
  console.error('資料服務初始化失敗', e.code || '設定或連線錯誤')
  process.exit(1)
}
const server = http.createServer((req, res) =>
  handle(req, res).catch((e) => {
    res.writeHead(e.status || 503, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })
    res.end(
      JSON.stringify({ error: e.status ? e.message : '服務暫時無法使用' }),
    )
  }),
)
server.listen(
  Number(process.env.PORT || 4173),
  process.env.BIND_HOST || '127.0.0.1',
)
