<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import Machine from './Machine.vue'
import Trend from './Trend.vue'
import type { State, Entry } from './types'
const state = ref<State>(),
  selected = ref('FL-02'),
  page = ref(1),
  total = ref(0),
  entries = ref<Entry[]>([])
const kind = ref(''),
  filterDevice = ref(''),
  busy = ref(false),
  message = ref(''),
  resetDialog = ref<HTMLDialogElement>()
const d = computed(
  () => state.value!.devices.find((x) => x.id === selected.value)!,
)
const order = computed(() => d.value.orders.at(-1))
const phase = ['待處理', '處理中', '待復檢', '已結案']
const locked = computed(() => busy.value || state.value?.role === 'viewer')
const params = computed(
  () =>
    new URLSearchParams({
      device: filterDevice.value,
      kind: kind.value,
      page: String(page.value),
      epoch: state.value!.epoch,
      until: String(state.value!.until),
    }),
)
async function api(route: string, body?: object) {
  const r = await fetch(
    '/api/' + route,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  )
  const v = await r.json()
  if (!r.ok) throw Error(v.error || '操作失敗')
  return v
}
let loadNumber = 0
async function history(first = false) {
  if (first) page.value = 1
  const n = ++loadNumber
  try {
    const v = await api('events?' + params.value)
    if (n === loadNumber) {
      entries.value = v.items
      total.value = v.total
    }
  } catch (e) {
    message.value = (e as Error).message
  }
}
async function refresh() {
  state.value = await api('state')
  await history(true)
}
async function change(
  route: string,
  extra: object = {},
  notice = '已更新展示資料',
) {
  if (busy.value) return
  busy.value = true
  try {
    await api(route, {
      epoch: state.value?.epoch,
      until: state.value?.until,
      id: selected.value,
      ...extra,
    })
    await refresh()
    message.value = notice
  } catch (e) {
    message.value = (e as Error).message
    await refresh()
  } finally {
    busy.value = false
    resetDialog.value?.close()
  }
}
onMounted(async () => {
  try {
    await api('session', {})
    await refresh()
  } catch (e) {
    message.value = (e as Error).message
  }
})
const actionName = computed(() =>
  !order.value ||
  (order.value.phase === 3 && order.value.episode !== d.value.episode)
    ? 'open'
    : ['start', 'inspect', 'close', 'done'][order.value.phase],
)
const captions: Record<string, string> = {
  open: '建立維護工單',
  start: '開始處理',
  inspect: '送交復檢',
  close: '確認復檢並結案',
  done: '已完成維護',
}
const allowed = computed(
  () =>
    !locked.value &&
    actionName.value !== 'done' &&
    (actionName.value !== 'open' || d.value.alarm) &&
    (actionName.value !== 'close' || !d.value.alarm),
)
function act(action: string) {
  return change(
    'action',
    { action },
    '已記錄：' +
      (captions[action] || (action === 'inject' ? '偏移負載' : '基準負載')),
  )
}
function move(n: number) {
  page.value += n
  void history()
}
function clock(t: number) {
  return new Date((8 * 3600 + t) * 1000).toISOString().slice(11, 19)
}
</script>
<template>
  <div v-if="state" class="shell">
    <aside>
      <div class="brand">
        <svg width="33" height="33" viewBox="0 0 33 33" aria-hidden="true">
          <rect width="33" height="33" rx="8" fill="#c1e3a4" />
          <path
            d="M6 11v13h9l4-15 4 14 4-13"
            fill="none"
            stroke="#173932"
            stroke-width="3"
            stroke-linejoin="round"
          /></svg
        >Linewatch
      </div>
      <div class="sidegroup">
        <small>工作空間</small><a class="nav" href="#main">▦　設備監測台</a
        ><a href="#events">≡　事件紀錄</a>
      </div>
      <div class="sidegroup">
        <small>設備索引</small
        ><button
          v-for="v in state.devices"
          :key="v.id"
          :class="{ sel: v.id === selected }"
          :aria-pressed="v.id === selected"
          @click="selected = v.id"
        >
          <i :class="['lamp', v.alarm ? 'hot' : '']"></i>{{ v.name
          }}<code>{{ v.id }}</code>
        </button>
      </div>
      <footer>
        <span class="lamp"></span> 本機展示空間<br /><small
          >合成資料 · 固定種子 7319</small
        >
      </footer>
    </aside>
    <main id="main">
      <div class="top">
        <span>紙作工坊 <b>/</b> 風琴紙燈線</span
        ><label
          >展示角色
          <select
            :value="state.role"
            :disabled="busy"
            @change="
              change(
                'role',
                { role: ($event.target as HTMLSelectElement).value },
                '已切換展示權限',
              )
            "
          >
            <option value="operator">操作員</option>
            <option value="viewer">唯讀者</option>
          </select></label
        >
      </div>
      <div class="title">
        <div>
          <small>OPERATIONS CONSOLE　/　合成展示</small>
          <h1>設備監測台</h1>
        </div>
        <div class="time">
          <small>模擬時間</small><code>{{ clock(state.tick) }}</code>
        </div>
      </div>
      <section class="hero">
        <div class="heroText">
          <span class="tag">{{ d.id }}</span
          ><span class="on" :class="{ alert: d.alarm }"
            >● {{ d.alarm ? '負載告警' : '穩定運行' }}</span
          >
          <h2>{{ d.name }}</h2>
          <p>風琴紙燈線 <span>/</span> {{ d.stage }}工位</p>
          <div class="readings">
            <div>
              <small>最新負載</small
              ><strong>{{ d.points.at(-1)!.raw.toFixed(1) }} <em>N</em></strong>
            </div>
            <div>
              <small>平滑負載</small
              ><strong>{{ d.points.at(-1)!.avg.toFixed(1) }} <em>N</em></strong>
            </div>
            <div>
              <small>告警門檻</small><strong>{{ d.limit }} <em>N</em></strong>
            </div>
          </div>
        </div>
        <figure>
          <Machine :stage="d.stage" />
          <figcaption>工位結構示意　/　{{ d.id }}</figcaption>
        </figure>
      </section>
      <div class="grid">
        <Trend :device="d" />
        <section class="panel work">
          <header class="panelhead">
            <div>
              <small>MAINTENANCE</small>
              <h2>維護工單</h2>
            </div>
            <span class="unit">{{ order ? order.key : '尚未開單' }}</span>
          </header>
          <div class="reason" :class="{ raised: d.alarm }">
            <b>{{ d.alarm ? '平滑負載持續超標' : '負載位於監測範圍' }}</b>
            <p>
              {{
                d.alarm
                  ? '已達連續超標條件，可追蹤此事件。'
                  : '可透過下方模擬控制觀察告警。'
              }}
            </p>
          </div>
          <div class="steps">
            <span
              v-for="(s, i) in phase"
              :key="s"
              :class="{ past: order && i <= order.phase }"
              ><i></i>{{ s }}</span
            >
          </div>
          <button class="primary" :disabled="!allowed" @click="act(actionName)">
            {{ captions[actionName] }}　→
          </button>
          <p v-if="order?.phase === 2 && d.alarm" class="hint">
            復檢前請回復基準並確認告警解除。
          </p>
          <div class="sim">
            <small>模擬控制 · 每次 12 點</small>
            <div>
              <button :disabled="locked" @click="act('inject')">
                ＋ 注入偏移</button
              ><button :disabled="locked" @click="act('recover')">
                ↺ 回復基準
              </button>
            </div>
          </div>
        </section>
      </div>
      <section id="events" class="panel events">
        <header class="panelhead">
          <div>
            <small>EVENT JOURNAL</small>
            <h2>事件紀錄</h2>
          </div>
          <a class="export" :href="'/api/export?' + params" download
            >↓ 匯出 CSV</a
          >
        </header>
        <div class="filters">
          <select
            aria-label="篩選設備"
            v-model="filterDevice"
            @change="history(true)"
          >
            <option value="">全部設備</option>
            <option v-for="v in state.devices" :value="v.id">
              {{ v.name }}
            </option></select
          ><select aria-label="篩選類型" v-model="kind" @change="history(true)">
            <option value="">全部類型</option>
            <option v-for="k in ['啟動', '告警', '復原', '工單', '模擬']">
              {{ k }}
            </option></select
          ><span>{{ total }} 筆紀錄</span>
        </div>
        <ul>
          <li v-for="e in entries" :key="e.id">
            <code>{{ clock(e.tick) }}</code
            ><span class="etype">{{ e.kind }}</span
            ><code>{{ e.device }}</code
            ><strong>{{ e.detail }}</strong>
          </li>
        </ul>
        <p v-if="!entries.length">目前條件沒有事件。</p>
        <div class="paging">
          <button :disabled="page === 1" @click="move(-1)">上一頁</button
          ><code>{{ page }} / {{ Math.max(1, Math.ceil(total / 5)) }}</code
          ><button :disabled="page * 5 >= total" @click="move(1)">
            下一頁
          </button>
        </div>
      </section>
      <div class="foot">
        <p>
          合成展示，所有負載與設備皆為虛構。角色切換供體驗權限，無登入驗證。<br />此瀏覽器使用獨立展示資料；重置會清除本空間的操作歷程。
        </p>
        <button :disabled="locked" @click="resetDialog?.showModal()">
          重置展示
        </button>
      </div>
      <dialog
        ref="resetDialog"
        class="reset-dialog panel"
        aria-label="重置展示"
      >
        <h2>回到初始班次？</h2>
        <p>這將清除本展示空間的工單與事件。</p>
        <button autofocus @click="resetDialog?.close()">取消</button>
        <button
          class="primary"
          :disabled="locked"
          @click="change('reset', {}, '已回到初始班次')"
        >
          確認重置
        </button>
      </dialog>
    </main>
  </div>
  <div v-if="message" role="status" class="toast">
    {{ message }} <button aria-label="關閉提示" @click="message = ''">×</button>
  </div>
  <p v-if="!state">正在開啟展示空間…</p>
</template>
