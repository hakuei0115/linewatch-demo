<script setup lang="ts">
import { ElIcon } from 'element-plus'
import { Grid, List, Tickets, Connection } from '@element-plus/icons-vue'
defineProps<{ active: string }>()
defineEmits<{ navigate: [name: string] }>()
const menu = [
  { name: '設備總覽', icon: Grid },
  { name: '事件紀錄', icon: List },
  { name: '維護工單', icon: Tickets },
]
</script>
<template>
  <div class="navinner">
    <div class="brand">
      <span class="mark"
        ><svg viewBox="0 0 30 30" aria-hidden="true">
          <path
            d="M4 20l6-12 4 14 6-15 3 11h4"
            fill="none"
            stroke="white"
            stroke-width="3"
            stroke-linejoin="round"
          /></svg></span
      >Linewatch
    </div>
    <div class="groupname">工作空間</div>
    <nav>
      <button
        v-for="m in menu"
        :key="m.name"
        :class="{ current: active === m.name }"
        :aria-current="active === m.name ? 'page' : undefined"
        @click="$emit('navigate', m.name)"
      >
        <el-icon><component :is="m.icon" /></el-icon>{{ m.name }}
      </button>
    </nav>
    <div class="sidefoot">
      <el-icon><Connection /></el-icon>
      <div>本機展示環境<small>固定種子 · 7319</small></div>
    </div>
  </div>
</template>
