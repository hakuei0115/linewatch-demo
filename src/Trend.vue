<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { ElButton, ElIcon } from 'element-plus'
import { VideoPlay, VideoPause } from '@element-plus/icons-vue'
import Machine from './Machine.vue'
import type { Device, Point } from './types'
const props = defineProps<{ device: Device }>()
const end = ref(60),
  playing = ref(false)
let timer: ReturnType<typeof setInterval> | undefined
function stop() {
  clearInterval(timer)
  playing.value = false
}
watch(
  () => [props.device.id, props.device.points],
  () => {
    stop()
    end.value = props.device.points.length
  },
  { immediate: true },
)
onUnmounted(stop)
function replay() {
  if (playing.value) {
    stop()
    return
  }
  if (end.value >= props.device.points.length) end.value = 1
  playing.value = true
  timer = setInterval(() => {
    if (end.value < props.device.points.length) end.value++
    else stop()
  }, 100)
}
const p = computed(() => props.device.points.slice(0, end.value))
const chart = ref<SVGSVGElement>()
const width = ref(600)
const observer = new ResizeObserver(([entry]) => {
  width.value = Math.max(300, entry.contentRect.width)
})
onMounted(() => {
  if (chart.value) observer.observe(chart.value)
})
onUnmounted(() => observer.disconnect())
const x = (i: number) => 38 + (i * (width.value - 63)) / 59
const y = (v: number) => 168 - (v - props.device.base + 5) * 6.7
function line(key: keyof Point) {
  return p.value
    .map(
      (pt, i) =>
        (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(pt[key]).toFixed(1),
    )
    .join(' ')
}
</script>

<template>
  <section class="panel trend">
    <header class="row">
      <div>
        <h2>負載趨勢</h2>
        <small
          >{{ device.name }} <code>／ {{ device.id }}</code></small
        >
      </div>
      <span class="rate"><span class="lamp"></span> 1 Hz 採樣</span>
    </header>
    <div class="readings">
      <div>
        <small>採樣負載</small
        ><strong>{{ p.at(-1)!.raw.toFixed(1) }} <em>N</em></strong>
      </div>
      <div>
        <small>平滑負載</small
        ><strong class="bluevalue"
          >{{ p.at(-1)!.avg.toFixed(1) }} <em>N</em></strong
        >
      </div>
      <div>
        <small>告警門檻</small><strong>{{ device.limit }} <em>N</em></strong>
      </div>
    </div>
    <div class="plot">
      <svg
        ref="chart"
        :viewBox="`0 0 ${width} 201`"
        role="img"
        :aria-label="device.name + '負載趨勢'"
      >
        <defs>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <stop stop-color="#409eff" stop-opacity=".26" />
            <stop offset="1" stop-color="#409eff" stop-opacity=".02" />
          </linearGradient>
        </defs>
        <g v-for="n in [0, 5, 10, 15]" :key="n">
          <line
            x1="38"
            :x2="width - 25"
            :y1="y(device.base + n)"
            :y2="y(device.base + n)"
            stroke="#e2e8f1"
          />
          <text x="10" :y="y(device.base + n) + 4">{{ device.base + n }}</text>
        </g>
        <path
          :d="line('avg') + ' L' + x(p.length - 1) + ' 171 L38 171Z'"
          fill="url(#area)"
        />
        <g
          v-for="t in [
            { v: device.limit, c: '#df9152' },
            { v: device.limit - 3, c: '#89a6b7' },
          ]"
          :key="t.v"
        >
          <line
            x1="38"
            :x2="width - 25"
            :y1="y(t.v)"
            :y2="y(t.v)"
            :stroke="t.c"
            stroke-dasharray="5 5"
          />
        </g>
        <path
          :d="line('raw')"
          fill="none"
          stroke="#96badf"
          stroke-width="1.9"
        />
        <path
          :d="line('avg')"
          fill="none"
          stroke="#348ded"
          stroke-width="3.2"
        />
        <circle
          :cx="x(p.length - 1)"
          :cy="y(p.at(-1)!.avg)"
          r="4.2"
          fill="#348ded"
          stroke="#fff"
          stroke-width="2"
        />
        <text
          v-for="i in [0, 14, 29, 44, 59]"
          :key="i"
          :x="x(i)"
          y="193"
          text-anchor="middle"
        >
          #{{ device.points[i].n }}
        </text>
      </svg>
    </div>
    <div class="legend">
      <span>採樣值</span><span>平滑值</span
      ><span>告警 {{ device.limit }} N</span
      ><span>復原 {{ device.limit - 3 }} N</span>
    </div>
    <div class="play">
      <el-button
        size="small"
        :icon="playing ? VideoPause : VideoPlay"
        @click="replay"
        >{{ playing ? '暫停' : '重播' }}</el-button
      ><input
        aria-label="重播採樣位置"
        type="range"
        min="1"
        :max="device.points.length"
        v-model.number="end"
        @input="stop"
      /><code>{{ end }} / 60</code>
    </div>
    <details>
      <summary>判定依據與參數</summary>
      <p>
        首點以採樣值初始化，其後平滑值為 0.3 × 本點 + 0.7 × 上次平滑值。連續 3
        點 ≥ {{ device.limit }} N 告警，連續 4 點 ≤ {{ device.limit - 3 }} N
        復原。
      </p>
      <figure>
        <Machine :stage="device.stage" />
        <figcaption>{{ device.stage }}工位結構示意</figcaption>
      </figure>
    </details>
  </section>
</template>
