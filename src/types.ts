export interface Point {
  n: number
  raw: number
  avg: number
}
export interface Device {
  id: string
  name: string
  stage: string
  base: number
  limit: number
  count: number
  alarm: boolean
  high: number
  low: number
  episode: number
  points: Point[]
  orders: { key: string; phase: number; episode: number }[]
}
export interface State {
  devices: Device[]
  tick: number
  role: 'operator' | 'viewer'
  epoch: string
  until: number
}
export interface Entry {
  id: number
  tick: number
  device: string
  kind: string
  detail: string
}
