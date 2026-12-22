import mariadb from 'mariadb'
import Redis from 'ioredis'
import {
  randomBytes,
  randomUUID,
  scrypt as derive,
  timingSafeEqual,
} from 'node:crypto'
import { promisify } from 'node:util'
import { readFileSync } from 'node:fs'
import { initial, stations } from './model.mjs'
const scrypt = promisify(derive)
export function required(key) {
  const v = process.env[key]
  if (!v || v.length < 16) throw Error('缺少安全設定 ' + key)
  return v
}
export const pool = mariadb.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME || 'linewatch',
  user: process.env.DB_USER || 'linewatch',
  password: required('DB_PASSWORD'),
  connectionLimit: 8,
  bigIntAsNumber: true,
  charset: 'utf8mb4',
})
export const redis = new Redis({
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: Number(process.env.REDIS_PORT || 6379),
  password: required('REDIS_PASSWORD'),
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  lazyConnect: true,
  connectTimeout: 3000,
})
redis.on('error', () => {})
export async function transaction(fn) {
  const c = await pool.getConnection()
  try {
    await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
    await c.beginTransaction()
    const result = await fn(c)
    await c.commit()
    return result
  } catch (e) {
    await c.rollback()
    throw e
  } finally {
    c.release()
  }
}
export async function hashPassword(
  password,
  salt = randomBytes(16).toString('hex'),
) {
  const key = await scrypt(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 2,
    maxmem: 64 * 1024 * 1024,
  })
  return salt + ':' + key.toString('hex')
}
export async function matches(password, hash) {
  const actual = await hashPassword(password, hash.split(':')[0])
  return timingSafeEqual(Buffer.from(actual), Buffer.from(hash))
}
export async function saveDevice(c, space, d, points) {
  await c.query(
    'INSERT INTO devices VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE seed=VALUES(seed),count=VALUES(count),alarm=VALUES(alarm),high=VALUES(high),low=VALUES(low),episode=VALUES(episode)',
    [space, d.id, d.seed, d.count, d.alarm, d.high, d.low, d.episode],
  )
  if (points.length) {
    await c.batch(
      'INSERT INTO samples VALUES(?,?,?,?,?)',
      points.map((p) => [space, d.id, p.n, p.raw, p.avg]),
    )
    await c.query('DELETE FROM samples WHERE space=? AND device=? AND n<=?', [
      space,
      d.id,
      Math.max(0, d.count - 60),
    ])
  }
}
export async function saveEvents(c, space, events) {
  if (events.length)
    await c.batch(
      'INSERT INTO events VALUES(?,?,?,?,?,?)',
      events.map((e) => [space, e.id, e.tick, e.device, e.kind, e.detail]),
    )
}
export async function seed(c, space) {
  const s = initial()
  await c.query('UPDATE spaces SET epoch=?,tick=?,revision=? WHERE id=?', [
    randomUUID(),
    s.tick,
    s.events.length,
    space,
  ])
  await c.query('DELETE FROM devices WHERE space=?', [space])
  for (const d of s.devices) await saveDevice(c, space, d, d.points)
  await saveEvents(c, space, s.events)
}
export async function createSpace(c, operator, viewer, opHash, viewHash) {
  const id = randomUUID()
  await c.query('INSERT INTO spaces VALUES(?,?,0,0)', [id, randomUUID()])
  await seed(c, id)
  await c.batch('INSERT INTO accounts VALUES(?,?,?,?)', [
    [operator, id, 'operator', opHash],
    [viewer, id, 'viewer', viewHash],
  ])
  return id
}
export async function initialize() {
  const c = await pool.getConnection()
  try {
    const [lock] = await c.query(
      "SELECT GET_LOCK('linewatch-schema-v1',30) AS ok",
    )
    if (!lock.ok) throw Error('schema lock unavailable')
    await c.query(
      'CREATE TABLE IF NOT EXISTS migrations(version INT PRIMARY KEY)',
    )
    if (
      !(await c.query('SELECT version FROM migrations WHERE version=1')).length
    ) {
      for (const sql of readFileSync(
        new URL('./schema.sql', import.meta.url),
        'utf8',
      )
        .split(';')
        .filter((s) => s.trim()))
        await c.query(sql)
      await c.query('INSERT INTO migrations VALUES(1)')
    }
    if (!(await c.query('SELECT username FROM accounts LIMIT 1')).length) {
      const op = required('OP_PASSWORD'),
        view = required('VIEW_PASSWORD')
      if (op === view) throw Error('角色密碼須不同')
      await transaction((db) =>
        Promise.all([hashPassword(op), hashPassword(view)]).then(([a, b]) =>
          createSpace(db, 'operator', 'viewer', a, b),
        ),
      )
    }
  } finally {
    try {
      await c.query("SELECT RELEASE_LOCK('linewatch-schema-v1')")
    } finally {
      c.release()
    }
  }
  await redis.connect()
}
export async function snapshot(c, space, meta) {
  const cacheKey = 'lw:state:' + space + ':' + meta.epoch + ':' + meta.revision
  const hit = await redis.get(cacheKey)
  if (hit) return JSON.parse(hit)
  const devices = await c.query(
    'SELECT id,seed,count,alarm,high,low,episode FROM devices WHERE space=?',
    [space],
  )
  const points = await c.query(
    'SELECT device,n,raw,avg FROM samples WHERE space=? ORDER BY n',
    [space],
  )
  const orders = await c.query(
    'SELECT o.device,o.serial AS `key`,o.episode, MAX(h.phase) AS phase FROM work_orders o JOIN order_history h USING(space,serial) WHERE space=? GROUP BY o.device,o.serial,o.episode ORDER BY o.episode',
    [space],
  )
  const s = {
    epoch: meta.epoch,
    until: meta.revision,
    tick: meta.tick,
    devices: stations.map((t) => {
      const d = devices.find((x) => x.id === t.id)
      return {
        ...t,
        ...d,
        alarm: !!d.alarm,
        points: points.filter((x) => x.device === t.id),
        orders: orders.filter((o) => o.device === t.id),
      }
    }),
  }
  await redis.set(cacheKey, JSON.stringify(s), 'EX', 60)
  return s
}
export function fault(status, message) {
  return Object.assign(Error(message), { status })
}
export async function list(c, space, url, meta, orders, download) {
  const p = url.searchParams,
    until = Number(p.get('until')),
    page = Number(p.get('page') || 1)
  if (p.get('epoch') !== meta.epoch) throw fault(409, '空間版本已更新')
  if (
    !p.has('until') ||
    !Number.isSafeInteger(until) ||
    until < 0 ||
    until > meta.revision ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1e7
  )
    throw fault(400, '查詢範圍錯誤')
  const args = [space, until],
    device = p.get('device'),
    kind = p.get('kind'),
    phase = p.get('phase')
  if (device && !stations.some((s) => s.id === device))
    throw fault(400, '設備不存在')
  let sql = orders
    ? 'SELECT o.serial AS `key`,o.device,o.episode,MAX(h.phase) phase,MAX(h.event_id) id FROM work_orders o JOIN order_history h USING(space,serial) WHERE space=? AND h.event_id<=?'
    : 'SELECT id,tick,device,kind,detail FROM events WHERE space=? AND id<=?'
  if (device) {
    sql += ' AND device=?'
    args.push(device)
  }
  if (!orders && kind) {
    if (!['啟動', '告警', '復原', '工單', '模擬'].includes(kind))
      throw fault(400, '類型錯誤')
    sql += ' AND kind=?'
    args.push(kind)
  }
  if (orders) {
    sql += ' GROUP BY o.serial,o.device,o.episode'
    if (phase) {
      if (!/^[0-3]$/.test(phase)) throw fault(400, '階段錯誤')
      sql += ' HAVING phase=?'
      args.push(Number(phase))
    }
  }
  const [{ total }] = await c.query(
    'SELECT COUNT(*) AS total FROM (' + sql + ') q',
    args,
  )
  sql += ' ORDER BY id DESC'
  if (!download) {
    sql += ' LIMIT 5 OFFSET ?'
    args.push((page - 1) * 5)
  }
  return { items: await c.query(sql, args), total }
}
