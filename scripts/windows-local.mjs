// Start only this checkout's loopback services. Exit closes the child process handles.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import mariadb from 'mariadb'
import Redis from 'ioredis'
if (process.platform !== 'win32') throw Error('此啟動器用於 Windows 可攜版')
const root = path.resolve('.local/native-v2'),
  portable = path.resolve('.local/portable')
const dirs = fs.existsSync(portable)
  ? fs.readdirSync(portable, { withFileTypes: true })
  : []
const home =
  process.env.MARIADB_HOME ||
  path.join(
    portable,
    dirs.find((d) => d.isDirectory() && d.name.startsWith('mariadb-'))?.name ||
      'mariadb',
  )
const dbExe = path.join(home, 'bin', 'mariadbd.exe'),
  redExe =
    process.env.REDIS_EXE || path.join(portable, 'redis', 'redis-server.exe')
for (const f of [dbExe, redExe])
  if (!fs.existsSync(f)) throw Error('缺少可攜版服務，請參閱 README')
const e = process.env
for (const k of [
  'DB_ROOT_PASSWORD',
  'DB_PASSWORD',
  'REDIS_PASSWORD',
  'JWT_SECRET',
  'OP_PASSWORD',
  'VIEW_PASSWORD',
])
  if (!/^[a-f0-9]{64}$/.test(e[k] || '')) throw Error('需要 init 產生的 ' + k)
Object.assign(e, {
  DB_HOST: '127.0.0.1',
  REDIS_HOST: '127.0.0.1',
  DB_PORT: e.DB_PORT || '43316',
  REDIS_PORT: e.REDIS_PORT || '46379',
  BIND_HOST: '127.0.0.1',
  PORT: e.WEB_PORT || '4173',
  DEVICE_PORT: e.DEVICE_PORT || '4175',
  DB_NAME: 'linewatch',
  DB_USER: 'linewatch',
})
e.DEVICE_URL = 'http://127.0.0.1:' + e.DEVICE_PORT
e.PUBLIC_ORIGIN = 'http://127.0.0.1:' + e.PORT
for (const port of [e.DB_PORT, e.REDIS_PORT, e.PORT, e.DEVICE_PORT]) {
  await new Promise((resolve, reject) => {
    const s = net.createServer().once('error', reject)
    s.listen(+port, '127.0.0.1', () => s.close(resolve))
  })
}
fs.mkdirSync(root, { recursive: true })
const children = [],
  data = path.join(root, 'data')
let stopping = false
function run(exe, args, cwd) {
  const child = spawn(exe, args, {
    cwd,
    stdio: ['ignore', 'ignore', 'inherit'],
    windowsHide: true,
  })
  children.push(child)
  child.on('error', () => stop(1))
  child.on('exit', () => {
    if (!stopping) stop(1)
  })
  return child
}
async function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children.slice(2)) child.kill()
  // Ask the dedicated database and cache to flush before terminating any remaining children.
  try {
    if (!children[0]?.pid || children[0].exitCode !== null) throw Error()
    const c = await admin()
    await c.query('SHUTDOWN').catch(() => {})
    await c.end().catch(() => {})
  } catch {}
  try {
    if (!children[1]?.pid || children[1].exitCode !== null) throw Error()
    const r = new Redis({
      host: '127.0.0.1',
      port: +e.REDIS_PORT,
      password: e.REDIS_PASSWORD,
      retryStrategy: () => null,
    })
    r.on('error', () => {})
    await r.shutdown().catch(() => {})
    r.disconnect()
  } catch {}
  await new Promise((r) => setTimeout(r, 500))
  for (const child of children) if (child.exitCode === null) child.kill()
}
function admin() {
  return mariadb.createConnection({
    host: '127.0.0.1',
    port: +e.DB_PORT,
    user: 'root',
    password: e.DB_ROOT_PASSWORD,
    connectTimeout: 800,
  })
}
process.on('message', (message) => {
  if (message === 'stop') void stop(0)
})
process.on('SIGINT', () => void stop(0))
process.on('SIGTERM', () => void stop(0))
try {
  if (!fs.existsSync(data)) {
    const init = spawnSync(
      path.join(home, 'bin', 'mariadb-install-db.exe'),
      ['--datadir=' + data, '--password=' + e.DB_ROOT_PASSWORD],
      { cwd: root, windowsHide: true },
    )
    if (init.status !== 0) throw Error('MariaDB 初始化失敗')
  }
  fs.writeFileSync(
    path.join(root, 'redis.conf'),
    'bind 127.0.0.1\nport ' +
      e.REDIS_PORT +
      '\nrequirepass ' +
      e.REDIS_PASSWORD +
      '\nappendonly yes\nappendfsync always\n',
  )
  run(
    dbExe,
    [
      '--no-defaults',
      '--datadir=' + data,
      '--port=' + e.DB_PORT,
      '--bind-address=127.0.0.1',
      '--console',
    ],
    root,
  )
  run(redExe, ['redis.conf'], root)
  let c
  for (let i = 0; i < 50 && !c && !stopping; i++) {
    try {
      c = await admin()
    } catch {
      await new Promise((r) => setTimeout(r, 300))
    }
  }
  if (!c || stopping) throw Error('MariaDB 尚未就緒')
  try {
    await c.query(
      'CREATE DATABASE IF NOT EXISTS linewatch CHARACTER SET utf8mb4',
    )
    await c.query(
      "CREATE USER IF NOT EXISTS 'linewatch'@'localhost' IDENTIFIED BY ?",
      [e.DB_PASSWORD],
    )
    await c.query("GRANT ALL ON linewatch.* TO 'linewatch'@'localhost'")
  } finally {
    await c.end()
  }
  run(process.execPath, ['server/device.mjs'], process.cwd())
  run(process.execPath, ['server/http.mjs'], process.cwd())
  console.log('Linewatch ' + e.PUBLIC_ORIGIN + ' · Ctrl+C 結束本次服務')
} catch (err) {
  await stop(1)
  throw Error(
    '本機服務啟動失敗：' + (err.code || '請核對資料庫、程式及服務連線'),
  )
}
