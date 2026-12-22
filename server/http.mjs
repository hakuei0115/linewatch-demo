import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { readFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { initial, act, rows, csv } from './model.mjs'

export function makeServer(file) {
  const db = new DatabaseSync(file)
  db.exec(
    'CREATE TABLE IF NOT EXISTS spaces (sid TEXT PRIMARY KEY, role TEXT, epoch TEXT, data TEXT)',
  )
  const server = http.createServer(async (req, res) => {
    function reply(status, value, type = 'application/json') {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(type === 'application/json' ? JSON.stringify(value) : value)
    }
    try {
      const url = new URL(req.url, 'http://localhost')
      if (!url.pathname.startsWith('/api/')) {
        const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
        if (
          req.method !== 'GET' ||
          !/^(index\.html|assets\/[\w.-]+\.(js|css))$/.test(name)
        )
          return reply(404, {})
        const type = name.endsWith('.js')
          ? 'text/javascript'
          : name.endsWith('.css')
            ? 'text/css'
            : 'text/html; charset=utf-8'
        return reply(200, readFileSync(path.join('dist', name)), type)
      }
      const post = req.method === 'POST'
      if (
        post &&
        (req.headers['content-type'] !== 'application/json' ||
          (req.headers.origin &&
            req.headers.origin !== 'http://' + req.headers.host))
      )
        return reply(403, { error: '來源或格式錯誤' })
      let body = {}
      if (post) {
        let data = ''
        for await (const chunk of req) {
          data += chunk
          if (data.length > 2048) return reply(413, {})
        }
        body = JSON.parse(data || '{}')
      }
      const sid = req.headers.cookie?.match(/(?:^|; )lw=([a-f0-9-]+)/)?.[1]
      let space = sid && db.prepare('SELECT * FROM spaces WHERE sid=?').get(sid)
      const route = url.pathname.slice(5)
      if (post && route === 'session' && !space) {
        const token = randomUUID()
        db.prepare('INSERT INTO spaces VALUES(?,?,?,?)').run(
          token,
          'operator',
          randomUUID(),
          JSON.stringify(initial()),
        )
        res.setHeader(
          'Set-Cookie',
          'lw=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800',
        )
        return reply(201, {})
      }
      if (!space) return reply(401, { error: '請重新整理以初始化展示空間' })
      const s = JSON.parse(space.data)
      if (post && route === 'session') return reply(200, {})
      if (req.method === 'GET') {
        if (route === 'state')
          return reply(200, {
            devices: s.devices,
            tick: s.tick,
            role: space.role,
            epoch: space.epoch,
            until: s.events.length,
          })
        if (['events', 'export'].includes(route)) {
          if (url.searchParams.get('epoch') !== space.epoch)
            return reply(409, { error: '展示已重置，請更新清單' })
          const items = rows(s, url.searchParams)
          if (route === 'export') {
            res.setHeader(
              'Content-Disposition',
              'attachment; filename="linewatch-events.csv"',
            )
            return reply(200, csv(items), 'text/csv; charset=utf-8')
          }
          const page = Number(url.searchParams.get('page') || 1)
          if (!Number.isSafeInteger(page) || page < 1)
            return reply(400, { error: '頁碼無效' })
          return reply(200, {
            items: items.slice((page - 1) * 5, page * 5),
            total: items.length,
          })
        }
      }
      if (
        post &&
        route === 'role' &&
        ['operator', 'viewer'].includes(body.role)
      ) {
        db.prepare('UPDATE spaces SET role=? WHERE sid=?').run(body.role, sid)
        return reply(200, {})
      }
      if (post && ['reset', 'action'].includes(route)) {
        if (space.role !== 'operator')
          return reply(403, { error: '唯讀角色無法操作' })
        if (space.epoch !== body.epoch || body.until !== s.events.length)
          return reply(409, { error: '資料已變更，請核對最新狀態再操作' })
        if (route === 'action') act(s, body.id, body.action)
        db.prepare('UPDATE spaces SET data=?,epoch=? WHERE sid=?').run(
          JSON.stringify(route === 'reset' ? initial() : s),
          route === 'reset' ? randomUUID() : space.epoch,
          sid,
        )
        return reply(200, {})
      }
      reply(404, { error: '找不到資源' })
    } catch (error) {
      reply(400, {
        error: error.message.startsWith('目前狀態')
          ? error.message
          : '請求無效或資源不存在',
      })
    }
  })
  server.on('close', () => db.close())
  return server
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  mkdirSync('.local', { recursive: true })
  const port = Number(process.env.PORT || 4173)
  makeServer('.local/linewatch.sqlite').listen(port, '127.0.0.1', () =>
    console.log('Linewatch http://127.0.0.1:' + port),
  )
}
