import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
if (existsSync('.env')) {
  console.log('沿用既有 .env')
  process.exit(0)
}
const secret = () => randomBytes(32).toString('hex')
const vars = {
  DB_PASSWORD: secret(),
  DB_ROOT_PASSWORD: secret(),
  REDIS_PASSWORD: secret(),
  JWT_SECRET: secret(),
  OP_PASSWORD: secret(),
  VIEW_PASSWORD: secret(),
  WEB_PORT: 4173,
}
writeFileSync(
  '.env',
  Object.entries(vars)
    .map(([k, v]) => k + '=' + v)
    .join('\n') + '\n',
  { flag: 'wx', mode: 0o600 },
)
console.log(
  '已建立 .env。操作員 operator 與唯讀者 viewer 的密碼分別見 OP_PASSWORD 與 VIEW_PASSWORD。',
)
