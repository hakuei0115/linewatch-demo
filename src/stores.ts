import { defineStore } from 'pinia'
import { ElMessage } from 'element-plus'
import type { State, Entry } from './types'
export async function request(
  path: string,
  method = 'GET',
  data?: object,
  version?: string,
) {
  const res = await fetch('/api/' + path, {
    method,
    headers: {
      'X-Linewatch-Request': '1',
      ...(data ? { 'Content-Type': 'application/json' } : {}),
      ...(version ? { 'If-Match': version } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  if (res.status === 204) return
  const v = await res.json()
  if (!res.ok) {
    if (res.status === 401 && path !== 'sessions')
      window.dispatchEvent(new Event('session-ended'))
    throw Error(v.error || '請求失敗')
  }
  return v
}
type User = { username: string; role: 'operator' | 'viewer' }
export const useAuth = defineStore('auth', {
  state: () => ({ user: null as User | null }),
  actions: {
    async restore() {
      const result = await request('session')
      if (!this.user) this.user = result.user
    },
    async login(username: string, password: string) {
      this.user = (
        await request('sessions', 'POST', { username, password })
      ).user
    },
    async logout() {
      await request('session', 'DELETE')
      this.user = null
    },
  },
})
export const useEquipment = defineStore('equipment', {
  state: () => ({ state: undefined as State | undefined, selected: 'FL-02' }),
  actions: {
    async refresh() {
      const auth = useAuth(),
        user = auth.user
      const result = await request('devices')
      if (user && auth.user === user) this.state = result
    },
    async mutate(route: string, extra: { action?: string }) {
      const s = this.state!,
        version = '"' + s.epoch + ':' + s.until + '"',
        id = this.selected
      if (route === 'reset')
        return request('workspace', 'DELETE', undefined, version)
      const a = extra.action
      if (a === 'inject' || a === 'recover')
        return request(
          'devices/' + id + '/batches',
          'POST',
          { mode: a === 'inject' ? 'offset' : 'baseline' },
          version,
        )
      if (a === 'open')
        return request('work-orders', 'POST', { device: id }, version)
      const serial = s.devices
        .find((d) => d.id === id)
        ?.orders.at(-1)
        ?.key.replace('/', '~')
      return request(
        'work-orders/' + serial,
        'PATCH',
        { phase: ['', 'start', 'inspect', 'close'].indexOf(a || '') },
        version,
      )
    },
  },
})
let sequence = 0
export const useJournal = defineStore('journal', {
  state: () => ({
    entries: [] as Entry[],
    page: 1,
    total: 0,
    kind: '',
    filterDevice: '',
  }),
  getters: {
    params(): URLSearchParams {
      const s = useEquipment().state
      return new URLSearchParams({
        kind: this.kind,
        device: this.filterDevice,
        page: String(this.page),
        epoch: s?.epoch || '',
        until: String(s?.until || 0),
      })
    },
  },
  actions: {
    async history(first = false) {
      if (first) this.page = 1
      const n = ++sequence,
        user = useAuth().user
      try {
        const r = await request('events?' + this.params)
        if (n === sequence && user === useAuth().user) {
          this.entries = r.items
          this.total = r.total
        }
      } catch (e) {
        ElMessage.error((e as Error).message)
      }
    },
  },
})
interface OrderRow {
  key: string
  episode: number
  phase: number
}
let orderSequence = 0
export const useOrders = defineStore('orders', {
  state: () => ({
    orderPhase: '',
    orderPage: 1,
    orderTotal: 0,
    orderRows: [] as OrderRow[],
  }),
  getters: {
    orderQuery(): URLSearchParams {
      const eq = useEquipment()
      return new URLSearchParams({
        device: eq.selected,
        phase: this.orderPhase,
        page: String(this.orderPage),
        epoch: eq.state?.epoch || '',
        until: String(eq.state?.until || 0),
      })
    },
  },
  actions: {
    async load() {
      const n = ++orderSequence,
        user = useAuth().user
      if (!useEquipment().state || !user) return
      try {
        const r = await request('work-orders?' + this.orderQuery)
        if (n === orderSequence && user === useAuth().user) {
          this.orderTotal = r.total
          this.orderRows = r.items
        }
      } catch (e) {
        ElMessage.error((e as Error).message)
      }
    },
  },
})
