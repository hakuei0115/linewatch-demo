import { spawn } from 'node:child_process'
const children = ['server/device.mjs', 'server/http.mjs'].map((f) =>
  spawn(process.execPath, [f], { stdio: 'inherit', windowsHide: true }),
)
let closing = false
function close(code) {
  if (closing) return
  closing = true
  for (const c of children) c.kill()
  process.exitCode = code
}
for (const c of children) c.on('exit', (code) => close(code ?? 1))
process.on('SIGINT', () => close(0))
process.on('SIGTERM', () => close(0))
