export const stations = [
  { id: 'FL-02', name: '折頁壓輪', stage: '折線成形', base: 46, limit: 54 },
  { id: 'FD-01', name: '紙帶送料', stage: '定距送料', base: 34, limit: 42 },
  { id: 'PS-03', name: '貼合壓台', stage: '末段貼合', base: 38, limit: 46 },
]
export const phases = ['待處理', '處理中', '待復檢', '已結案']
export function log(s, d, kind, detail) {
  s.events.push({
    id: s.until === undefined ? s.events.length + 1 : ++s.until,
    tick: s.tick,
    device: d.id,
    kind,
    detail,
  })
}
export function generatePoint(d, raised) {
  d.seed = (Math.imul(1664525, d.seed) + 1013904223) >>> 0
  const n = ++d.count
  const raw = +(
    d.base +
    Math.sin(n * 0.33) * 1.6 +
    (d.seed / 2 ** 32 - 0.5) * 2 +
    (raised ? 13 : 0)
  ).toFixed(2)
  return { n, raw, seed: d.seed }
}
export function applyPoint(s, d, { n, raw, seed }) {
  d.count = n
  d.seed = seed
  const avg = d.points.length ? 0.3 * raw + 0.7 * d.points.at(-1).avg : raw
  d.points.push({ n, raw, avg })
  if (d.points.length > 60) d.points.shift()
  d.high = avg >= d.limit ? d.high + 1 : 0
  d.low = avg <= d.limit - 3 ? d.low + 1 : 0
  if (!d.alarm && d.high >= 3) {
    d.alarm = true
    d.episode++
    log(s, d, '告警', '平滑值連續 3 點達到告警線')
  } else if (d.alarm && d.low >= 4) {
    d.alarm = false
    log(s, d, '復原', '平滑值連續 4 點低於或等於復原線')
  }
}
export function initial() {
  const s = {
    tick: 0,
    events: [],
    devices: stations.map((v, i) => ({
      ...v,
      seed: 7319 + i,
      count: 0,
      points: [],
      alarm: false,
      high: 0,
      low: 0,
      episode: 0,
      orders: [],
    })),
  }
  for (const d of s.devices) log(s, d, '啟動', '開始固定種子採樣')
  for (let n = 1; n <= 60; n++) {
    s.tick++
    s.devices.forEach((d, i) =>
      applyPoint(s, d, generatePoint(d, i === 0 && n >= 46)),
    )
  }
  return s
}
export function act(s, id, action) {
  const d = s.devices.find((v) => v.id === id)
  if (!d) throw Error('找不到設備')
  if (action === 'inject' || action === 'recover') {
    for (let i = 0; i < 12; i++) {
      s.tick++
      applyPoint(s, d, generatePoint(d, action === 'inject'))
    }
    log(
      s,
      d,
      '模擬',
      action === 'inject' ? '加入 12 點偏移負載' : '加入 12 點基準負載',
    )
    return
  }
  const order = d.orders.at(-1)
  if (
    action === 'open' &&
    d.alarm &&
    (!order || (order.phase === 3 && order.episode !== d.episode))
  ) {
    const key = d.id + '/' + String(d.orders.length + 1).padStart(3, '0')
    d.orders.push({ key, phase: 0, episode: d.episode })
    log(s, d, '工單', key + ' · 建立工單')
    return
  }
  if (
    order &&
    order.phase < 3 &&
    ['start', 'inspect', 'close'][order.phase] === action &&
    (action !== 'close' || !d.alarm)
  ) {
    order.phase++
    log(s, d, '工單', order.key + ' · ' + phases[order.phase])
    return
  }
  throw Error('目前狀態無法執行此操作；結案前須確認訊號復原')
}
export function rows(s, params) {
  const device = params.get('device'),
    kind = params.get('kind')
  const until = Number(params.get('until') ?? s.events.length)
  return s.events
    .filter(
      (e) =>
        e.id <= until &&
        (!device || device === e.device) &&
        (!kind || kind === e.kind),
    )
    .reverse()
}
export function csvCell(value) {
  let v = String(value)
  if (/^\s*[=+@-]|^[\t\r\n]/.test(v)) v = "'" + v
  return '"' + v.replaceAll('"', '""') + '"'
}
export function csv(items) {
  return (
    '\uFEFF' +
    [
      ['序號', '模擬秒', '設備', '類型', '紀錄'],
      ...items.map((e) => [e.id, e.tick, e.device, e.kind, e.detail]),
    ]
      .map((r) => r.map(csvCell).join(','))
      .join('\r\n')
  )
}
