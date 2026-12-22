import { randomBytes, randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import {
  pool,
  transaction,
  hashPassword,
  createSpace,
} from '../server/storage.mjs'
const prefix = process.argv[2]
if (!prefix || !/^[a-z][a-z0-9_-]{1,25}$/.test(prefix))
  throw Error('請指定 2–26 碼小寫帳號前綴')
const passwords = [
  randomBytes(24).toString('hex'),
  randomBytes(24).toString('hex'),
]
const names = [prefix + '-operator', prefix + '-viewer']
const file = '.local/accounts-' + randomUUID() + '.txt'
import { mkdirSync, unlinkSync } from 'node:fs'
mkdirSync('.local', { recursive: true })
writeFileSync(file, names.map((n, i) => n + ' ' + passwords[i]).join('\n'), {
  flag: 'wx',
  mode: 0o600,
})
try {
  const [a, b] = await Promise.all(passwords.map((p) => hashPassword(p)))
  await transaction((c) => createSpace(c, ...names, a, b))
  console.log('已建立獨立空間；新帳密保存在 ' + file)
} catch {
  unlinkSync(file)
  throw Error('建立失敗，請確認前綴未被使用及資料庫可用')
} finally {
  await pool.end()
}
