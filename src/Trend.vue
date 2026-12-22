<script setup lang="ts">
import { computed, ref, watch, onUnmounted } from 'vue'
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
const x = (i: number) => 38 + (i * 537) / 59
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
    <header class="panelhead">
      <div>
        <small>LOAD PROFILE</small>
        <h2>負載趨勢</h2>
      </div>
      <span class="unit">每秒 1 點</span>
    </header>
    <div class="legend">
      <i class="dot sage"></i>採樣值 <i class="dot teal"></i>指數平均
      <i class="dash"></i>告警 {{ device.limit }} N <i class="recovery"></i>復原
      {{ device.limit - 3 }} N
    </div>
    <svg
      viewBox="0 0 600 209"
      role="img"
      :aria-label="device.name + '負載圖，告警線 ' + device.limit + ' N'"
    >
      <text x="11" y="14">N</text>
      <g v-for="n in [0, 5, 10, 15]" :key="n">
        <line
          x1="38"
          x2="575"
          :y1="y(device.base + n)"
          :y2="y(device.base + n)"
          stroke="#dce4df"
          stroke-dasharray="3 4"
        />
        <text x="8" :y="y(device.base + n) + 4">{{ device.base + n }}</text>
      </g>
      <path
        :d="line('avg') + ' L' + x(p.length - 1) + ' 174 L38 174Z'"
        fill="#d1ebe4"
        opacity=".52"
      />
      <path :d="line('raw')" fill="none" stroke="#90aca4" stroke-width="2" />
      <line
        x1="38"
        x2="575"
        :y1="y(device.limit)"
        :y2="y(device.limit)"
        stroke="#ca713c"
        stroke-width="1.6"
        stroke-dasharray="6 4"
      />
      <line
        x1="38"
        x2="575"
        :y1="y(device.limit - 3)"
        :y2="y(device.limit - 3)"
        stroke="#697c88"
        stroke-dasharray="2 4"
      />
      <path :d="line('avg')" fill="none" stroke="#15786c" stroke-width="3" />
      <circle
        :cx="x(p.length - 1)"
        :cy="y(p[p.length - 1].avg)"
        r="4.2"
        fill="#15786c"
      />
      <text
        v-for="i in [0, 14, 29, 44, 59]"
        :key="i"
        :x="x(i)"
        y="195"
        text-anchor="middle"
      >
        #{{ device.points[i].n }}
      </text>
    </svg>
    <div class="play">
      <button @click="replay">{{ playing ? 'Ⅱ 暫停' : '▷ 重播' }}</button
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
        第 {{ p.at(-1)?.n }} 點採樣 {{ p.at(-1)?.raw.toFixed(2) }} N，平滑值
        {{ p.at(-1)?.avg.toFixed(2) }} N。首點以採樣值初始化，其後使用 0.3 ×
        本點 + 0.7 × 上次平滑值。連續 3 點 ≥ {{ device.limit }} N 觸發告警，連續
        4 點 ≤ {{ device.limit - 3 }} N 復原。
      </p>
    </details>
  </section>
</template>
