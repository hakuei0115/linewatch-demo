<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  ElButton,
  ElConfigProvider,
  ElDialog,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElIcon,
  ElOption,
  ElPagination,
  ElSelect,
  ElStep,
  ElSteps,
  ElTable,
  ElTableColumn,
  ElTag,
  ElMessage,
} from 'element-plus'
import zhTw from 'element-plus/es/locale/lang/zh-tw'
import {
  Monitor,
  CircleCheck,
  Warning,
  Tickets,
  Menu,
  Timer,
  Download,
  RefreshLeft,
} from '@element-plus/icons-vue'
import NavPanel from './NavPanel.vue'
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
  resetDialog = ref(false)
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
    ElMessage.error((e as Error).message)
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
    ElMessage.success(notice)
  } catch (e) {
    ElMessage.error((e as Error).message)
    await refresh()
  } finally {
    busy.value = false
    resetDialog.value = false
  }
}
onMounted(async () => {
  try {
    await api('session', {})
    await refresh()
  } catch (e) {
    ElMessage.error((e as Error).message)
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
function clock(t: number) {
  return new Date((8 * 3600 + t) * 1000).toISOString().slice(11, 19)
}

const viewport = window.matchMedia('(max-width: 760px)')
const narrow = ref(viewport.matches)
function resize() {
  narrow.value = viewport.matches
}
onMounted(() => viewport.addEventListener('change', resize))
onUnmounted(() => viewport.removeEventListener('change', resize))
const view = ref('設備總覽'),
  mobileNav = ref(false),
  detail = ref<Entry>()
function navigate(name: string) {
  view.value = name
  mobileNav.value = false
  window.scrollTo(0, 0)
}
function deviceEvents(id: string) {
  filterDevice.value = id
  kind.value = ''
  navigate('事件紀錄')
  void history(true)
}
const alarms = computed(
  () => state.value!.devices.filter((v) => v.alarm).length,
)
const workCount = computed(
  () =>
    state.value!.devices.flatMap((v) => v.orders).filter((o) => o.phase < 3)
      .length,
)
const metrics = computed(() => [
  {
    label: '監測設備',
    value: state.value!.devices.length,
    unit: '台',
    icon: Monitor,
    color: 'blue',
  },
  {
    label: '穩定運行',
    value: state.value!.devices.length - alarms.value,
    unit: '台',
    icon: CircleCheck,
    color: 'green',
  },
  {
    label: '負載告警',
    value: alarms.value,
    unit: '台',
    icon: Warning,
    color: 'orange',
  },
  {
    label: '未結工單',
    value: workCount.value,
    unit: '張',
    icon: Tickets,
    color: 'purple',
  },
])
</script>
<template>
  <el-config-provider :locale="zhTw">
    <div v-if="state" class="shell">
      <aside><NavPanel :active="view" @navigate="navigate" /></aside>
      <el-drawer
        v-model="mobileNav"
        direction="ltr"
        size="245px"
        title="工作空間導覽"
        :with-header="false"
        class="navdrawer"
        ><NavPanel :active="view" @navigate="navigate"
      /></el-drawer>
      <main>
        <header class="topbar">
          <div class="crumb">
            <el-button
              class="menutoggle"
              :icon="Menu"
              aria-label="開啟導覽"
              @click="mobileNav = true"
            /><el-icon class="desktoponly"><Monitor /></el-icon
            ><span class="desktoponly">紙作工坊</span
            ><i class="desktoponly">/</i><b>風琴紙燈線</b>
          </div>
          <div class="tools">
            <el-tag type="info" effect="plain">合成資料</el-tag
            ><el-select
              aria-label="展示角色"
              :model-value="state.role"
              :disabled="busy"
              @change="(role) => change('role', { role }, '已切換展示角色')"
              ><el-option label="操作員" value="operator" /><el-option
                label="唯讀者"
                value="viewer"
            /></el-select>
          </div>
        </header>
        <div class="content">
          <div class="pagehead">
            <div>
              <small class="eyebrow">{{
                view === '設備總覽'
                  ? 'EQUIPMENT OVERVIEW'
                  : view === '事件紀錄'
                    ? 'EVENT JOURNAL'
                    : 'MAINTENANCE'
              }}</small>
              <h1>{{ view }}</h1>
            </div>
            <div class="simclock">
              <el-icon><Timer /></el-icon><span>模擬時間</span
              ><b>{{ clock(state.tick) }}</b>
            </div>
          </div>

          <template v-if="view === '設備總覽'">
            <div class="metrics">
              <div v-for="m in metrics" :key="m.label" class="metric">
                <div>
                  <label>{{ m.label }}</label
                  ><strong
                    >{{ m.value }} <small>{{ m.unit }}</small></strong
                  >
                </div>
                <el-icon :class="['metricicon', m.color]"
                  ><component :is="m.icon"
                /></el-icon>
              </div>
            </div>
            <div class="monitorgrid">
              <Trend :device="d" />
              <section class="panel stations">
                <header>
                  <h2>監測工位</h2>
                  <small>選取設備以查看負載</small>
                </header>
                <button
                  v-for="v in state.devices"
                  :key="v.id"
                  :aria-pressed="selected === v.id"
                  :class="['station', { active: selected === v.id }]"
                  @click="selected = v.id"
                >
                  <div>
                    <code>{{ v.id }}</code
                    ><b>{{ v.name }}</b>
                  </div>
                  <div class="stationreading">
                    <span :class="['lamp', { alarm: v.alarm }]"></span
                    >{{ v.points.at(-1)!.raw.toFixed(1) }} <small>N</small>
                  </div>
                </button>
                <el-button
                  class="wide"
                  :icon="Tickets"
                  @click="navigate('維護工單')"
                  >前往維護工單</el-button
                >
              </section>
            </div>
            <section class="panel">
              <header class="row">
                <h2>設備狀態</h2>
                <small>共 {{ state.devices.length }} 台設備</small>
              </header>
              <el-table :data="state.devices"
                ><el-table-column label="設備" min-width="114"
                  ><template #default="{ row }"
                    ><strong>{{ row.name }}</strong
                    ><small class="sub">{{ row.id }}</small></template
                  ></el-table-column
                >
                <el-table-column
                  prop="stage"
                  label="工位"
                  min-width="100"
                  v-if="!narrow"
                />
                <el-table-column label="運行狀態" min-width="96"
                  ><template #default="{ row }"
                    ><el-tag
                      :type="row.alarm ? 'warning' : 'success'"
                      effect="light"
                      >{{ row.alarm ? '負載告警' : '穩定運行' }}</el-tag
                    ></template
                  ></el-table-column
                >
                <el-table-column label="最新負載" min-width="90" v-if="!narrow"
                  ><template #default="{ row }"
                    >{{ row.points.at(-1).raw.toFixed(1) }} N</template
                  ></el-table-column
                ><el-table-column label="事件" width="84"
                  ><template #default="{ row }"
                    ><el-button
                      link
                      type="primary"
                      @click="deviceEvents(row.id)"
                      >查事件</el-button
                    ></template
                  ></el-table-column
                ></el-table
              >
            </section>
          </template>

          <section v-if="view === '事件紀錄'" class="panel">
            <header class="row">
              <h2>事件明細</h2>
              <el-button
                tag="a"
                :href="'/api/export?' + params"
                download
                :icon="Download"
                >匯出 CSV</el-button
              >
            </header>
            <el-form inline class="filters"
              ><el-form-item label="設備"
                ><el-select
                  aria-label="篩選設備"
                  v-model="filterDevice"
                  placeholder="全部設備"
                  clearable
                  @change="history(true)"
                  ><el-option
                    v-for="v in state.devices"
                    :key="v.id"
                    :label="v.name"
                    :value="v.id" /></el-select></el-form-item
              ><el-form-item label="類型"
                ><el-select
                  aria-label="篩選類型"
                  v-model="kind"
                  placeholder="全部類型"
                  clearable
                  @change="history(true)"
                  ><el-option
                    v-for="k in ['啟動', '告警', '復原', '工單', '模擬']"
                    :key="k"
                    :value="k" /></el-select></el-form-item
            ></el-form>
            <el-table :data="entries" empty-text="目前條件沒有事件"
              ><el-table-column label="模擬時間" min-width="95"
                ><template #default="{ row }"
                  ><code>{{ clock(row.tick) }}</code></template
                ></el-table-column
              ><el-table-column
                label="設備"
                prop="device"
                min-width="72"
              /><el-table-column label="類型" min-width="65"
                ><template #default="{ row }"
                  ><el-tag :type="row.kind === '告警' ? 'warning' : 'info'">{{
                    row.kind
                  }}</el-tag></template
                ></el-table-column
              ><el-table-column
                label="紀錄"
                prop="detail"
                min-width="180"
                v-if="!narrow"
              /><el-table-column width="56"
                ><template #default="{ row }"
                  ><el-button link type="primary" @click="detail = row as Entry"
                    >明細</el-button
                  ></template
                ></el-table-column
              ></el-table
            >
            <div class="paging">
              <small>{{ total }} 筆紀錄</small
              ><el-pagination
                layout="prev, pager, next"
                :pager-count="5"
                :page-size="5"
                :total="total"
                v-model:current-page="page"
                @current-change="history()"
              />
            </div>
          </section>

          <template v-if="view === '維護工單'">
            <section class="panel work">
              <header class="row">
                <div>
                  <small>設備維護</small>
                  <h2>
                    {{ d.name }} <code>{{ d.id }}</code>
                  </h2>
                </div>
                <el-select aria-label="工單設備" v-model="selected"
                  ><el-option
                    v-for="v in state.devices"
                    :key="v.id"
                    :label="v.name"
                    :value="v.id"
                /></el-select>
              </header>
              <div class="workbody">
                <div class="row">
                  <div>
                    <small>目前工單</small>
                    <h3>{{ order?.key || '尚未開單' }}</h3>
                  </div>
                  <el-tag :type="d.alarm ? 'warning' : 'success'">{{
                    d.alarm ? '負載告警' : '穩定運行'
                  }}</el-tag>
                </div>
                <el-steps
                  :active="order ? (order.phase === 3 ? 4 : order.phase) : -1"
                  finish-status="success"
                  align-center
                  ><el-step v-for="s in phase" :key="s" :title="s"
                /></el-steps>
                <p>
                  {{
                    order?.phase === 2 && d.alarm
                      ? '請回復基準，待負載告警解除後結案。'
                      : !order && !d.alarm
                        ? '設備發生告警後即可建立維護工單。'
                        : '平滑負載 ' +
                          d.points.at(-1)!.avg.toFixed(1) +
                          ' N　／　告警門檻 ' +
                          d.limit +
                          ' N'
                  }}
                </p>
                <el-button
                  type="primary"
                  :disabled="!allowed"
                  @click="act(actionName)"
                  >{{ captions[actionName] }}</el-button
                >
              </div>
              <div class="sim row">
                <div>
                  <h2>模擬控制</h2>
                  <small>每次加入 12 個採樣點</small>
                </div>
                <div>
                  <el-button :disabled="locked" @click="act('inject')"
                    >注入偏移</el-button
                  ><el-button :disabled="locked" @click="act('recover')"
                    >回復基準</el-button
                  >
                </div>
              </div>
            </section>
            <section class="panel">
              <header class="row">
                <h2>設備工單歷程</h2>
                <el-button link type="primary" @click="deviceEvents(d.id)"
                  >查事件</el-button
                >
              </header>
              <el-table
                :data="[...d.orders].reverse()"
                empty-text="此設備尚無工單"
                ><el-table-column label="工單編號" prop="key" /><el-table-column
                  label="告警次序"
                  prop="episode"
                /><el-table-column label="階段"
                  ><template #default="{ row }"
                    ><el-tag :type="row.phase === 3 ? 'success' : 'primary'">{{
                      phase[row.phase]
                    }}</el-tag></template
                  ></el-table-column
                ></el-table
              >
            </section></template
          >
          <footer class="row">
            <small>完全合成資料 · 獨立本機示範</small
            ><el-button
              text
              :disabled="locked"
              :icon="RefreshLeft"
              @click="resetDialog = true"
              >重置展示</el-button
            >
          </footer>
        </div>
      </main>
    </div>
    <p v-else>正在開啟展示空間…</p>
    <el-dialog
      v-model="resetDialog"
      title="回到初始班次？"
      width="min(400px, 94vw)"
      ><p>將清除本展示空間的工單與事件，並回復初始採樣。</p>
      <template #footer
        ><el-button @click="resetDialog = false">取消</el-button
        ><el-button
          type="primary"
          :disabled="locked"
          @click="change('reset', {}, '已回到初始班次')"
          >確認重置</el-button
        ></template
      ></el-dialog
    >
    <el-dialog
      :model-value="!!detail"
      title="事件明細"
      width="min(420px, 94vw)"
      @close="detail = undefined"
      ><template v-if="detail"
        ><small
          >{{ detail.device }} · {{ clock(detail.tick) }} ·
          {{ detail.kind }}</small
        >
        <h3>{{ detail.detail }}</h3>
        <p>事件序號 #{{ detail.id }}</p></template
      ></el-dialog
    >
  </el-config-provider>
</template>
