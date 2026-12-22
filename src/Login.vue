<script setup lang="ts">
import { ref } from 'vue'
import { ElButton, ElForm, ElFormItem, ElInput, ElAlert } from 'element-plus'
import { useAuth } from './stores'
const auth = useAuth(),
  username = ref(''),
  password = ref(''),
  busy = ref(false),
  error = ref('')

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await auth.login(username.value, password.value)
    password.value = ''
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <main class="login">
    <section class="panel">
      <div class="brand"><span class="mark">∿</span>Linewatch</div>
      <h1>登入設備後台</h1>
      <p>風琴紙燈線 · 合成設備工作空間</p>
      <el-form label-position="top" @submit.prevent="submit"
        ><el-form-item label="帳號"
          ><el-input
            v-model="username"
            aria-label="帳號"
            autocomplete="username"
            required /></el-form-item
        ><el-form-item label="密碼"
          ><el-input
            v-model="password"
            aria-label="密碼"
            type="password"
            autocomplete="current-password"
            required /></el-form-item
        ><el-alert
          v-if="error"
          :title="error"
          type="error"
          :closable="false"
        /><el-button type="primary" native-type="submit" :loading="busy"
          >登入</el-button
        ></el-form
      >
    </section>
  </main>
</template>
<style scoped>
.login {
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 18px;
}
.panel {
  width: min(100%, 400px);
  padding: 30px;
}
.brand {
  padding: 0;
  height: auto;
  margin-bottom: 22px;
}
.mark {
  color: white;
}
p {
  color: #61758d;
  margin: 5px 0 24px;
}
.el-button {
  width: 100%;
  margin-top: 8px;
}
</style>
