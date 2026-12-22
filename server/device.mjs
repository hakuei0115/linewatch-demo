import http from 'node:http'
import { generatePoint, stations } from './model.mjs'
const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/health' && req.method === 'GET') return res.end('ok')
    if (req.url !== '/batches' || req.method !== 'POST') {
      res.writeHead(404)
      return res.end()
    }
    let text = ''
    for await (const b of req) {
      text += b
      if (text.length > 1024) throw Error()
    }
    const { id, seed, count, mode } = JSON.parse(text),
      station = stations.find((s) => s.id === id)
    if (
      !station ||
      !Number.isSafeInteger(seed) ||
      seed < 0 ||
      seed > 0xffffffff ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      !['baseline', 'offset'].includes(mode)
    )
      throw Error()
    const device = { ...station, seed, count }
    const points = Array.from({ length: 12 }, () =>
      generatePoint(device, mode === 'offset'),
    )
    res.writeHead(201, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(points))
  } catch {
    res.writeHead(400)
    res.end()
  }
})
server.listen(
  Number(process.env.DEVICE_PORT || 4175),
  process.env.BIND_HOST || '127.0.0.1',
)
