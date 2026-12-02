<script setup lang="ts">
import { onMounted, reactive, ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NCheckbox, NForm, NFormItem, NInput, useMessage, type FormInst, type FormRules } from 'naive-ui'
import { PhArrowRight, PhDatabase, PhShieldCheck, PhGraph, PhUser, PhLock, PhArrowsClockwise } from '@phosphor-icons/vue'
import { getCaptchaImage } from '@/api/system/auth'
import { useAuthStore } from '@/stores/auth'
import { flatPayload, type CaptchaImage } from '@/api/types'

const router = useRouter()
const route = useRoute()
const message = useMessage()
const auth = useAuthStore()

const formRef = ref<FormInst | null>(null)
const submitting = ref(false)
const errorText = ref('')
const captchaEnabled = ref(import.meta.env.VITE_LOGIN_CAPTCHA === 'true')

const form = reactive({
  username: '',
  password: '',
  code: '',
  uuid: '',
  remember: true,
})

const captchaSrc = ref('')
const captchaLoading = ref(false)

const rules: FormRules = {
  username: [{ required: true, message: '请输入账号', trigger: ['blur', 'input'] }],
  password: [{ required: true, message: '请输入密码', trigger: ['blur', 'input'] }],
  code: [
    {
      required: true,
      validator: (_rule, value: string) => {
        if (!captchaEnabled.value) return true
        if (!value) return new Error('请输入验证码')
        return true
      },
      trigger: ['blur', 'input'],
    },
  ],
}

async function refreshCaptcha() {
  if (!captchaEnabled.value) return
  captchaLoading.value = true
  try {
    const res = await getCaptchaImage()
    // /captchaImage flattens { img, uuid, captchaEnabled } onto the envelope
    // (Java AjaxResult extends HashMap), there is NO `data` wrapper.
    const data = flatPayload<CaptchaImage>(res)
    if (!data?.img) {
      // Endpoint answered without an image: fall back to a captcha-less form
      // instead of showing a permanently blank box.
      captchaEnabled.value = false
      form.code = ''
      form.uuid = ''
      return
    }
    captchaEnabled.value = data.captchaEnabled !== false
    if (!captchaEnabled.value) {
      form.code = ''
      form.uuid = ''
      return
    }
    // Backend returns a base64 JPEG (starts with "/9j/"); sniff the magic bytes
    // so the data URI mime always matches the actual payload.
    const b64 = data.img.replace(/^data:[^;]+;base64,/, '')
    const mime = b64.startsWith('/9j/')
      ? 'image/jpeg'
      : b64.startsWith('iVBOR')
        ? 'image/png'
        : b64.startsWith('R0lGOD')
          ? 'image/gif'
          : 'image/png'
    captchaSrc.value = `data:${mime};base64,${b64}`
    form.uuid = data.uuid || ''
  } catch {
    // Backend may have captcha disabled or the endpoint unavailable; degrade to no-captcha.
    captchaEnabled.value = false
  } finally {
    captchaLoading.value = false
  }
}

async function submit() {
  errorText.value = ''
  try {
    await formRef.value?.validate()
  } catch {
    return
  }

  submitting.value = true
  try {
    await auth.login({
      username: form.username.trim(),
      password: form.password,
      code: form.code,
      uuid: form.uuid,
    })
    const redirect = (route.query.redirect as string) || '/'
    await router.replace(redirect)
  } catch (error) {
    errorText.value = (error as Error)?.message || '登录失败，请重试'
    form.code = ''
    refreshCaptcha()
  } finally {
    submitting.value = false
  }
}

const highlights = [
  { icon: PhDatabase, title: '统一数据资产', desc: '元数据、标准、质量、服务在同一处治理' },
  { icon: PhGraph, title: '可视化数据研发', desc: '集成任务与 SQL 开发，按场景选引擎与调度' },
  { icon: PhShieldCheck, title: '细粒度权限', desc: '菜单、按钮、数据范围三层管控' },
]

const year = new Date().getFullYear()

onMounted(refreshCaptcha)
</script>

<template>
  <div class="flex min-h-screen" :style="{ background: 'var(--qd-bg-page)' }">
    <!-- Narrative panel (hidden on small screens, keeps the form first on mobile) -->
    <section
      class="relative hidden w-[46%] max-w-[640px] flex-col justify-between overflow-hidden p-10 lg:flex"
      style="background: linear-gradient(160deg, #172e7a 0%, #1e40af 52%, #2563eb 100%)"
    >
      <div class="absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-20" style="background: #93b0fb" />
      <div class="absolute -bottom-32 -left-16 h-80 w-80 rounded-full opacity-10" style="background: #ffffff" />

      <div class="relative">
        <div class="flex items-center gap-2 text-white">
          <div class="grid h-9 w-9 place-items-center rounded-lg bg-white/15 text-[16px] font-bold">q</div>
          <div>
            <div class="text-[16px] font-semibold leading-tight">qData Console</div>
            <div class="text-[12px] text-white/70">数据中台 · 全新交互</div>
          </div>
        </div>

        <h1 class="mt-14 text-[30px] font-semibold leading-[1.3] text-white">
          把数据治理<br />收敛到一条主线上
        </h1>
        <p class="mt-4 max-w-[380px] text-[14px] leading-[1.7] text-white/75">
          以接口为唯一事实来源重建的工作台：每个页面只呈现后端真正提供的数据与操作，不做无依据的假功能。
        </p>

        <ul class="mt-10 space-y-5">
          <li v-for="item in highlights" :key="item.title" class="flex gap-3">
            <component :is="item.icon" :size="20" class="mt-0.5 shrink-0 text-white/85" />
            <div>
              <div class="text-[14px] font-medium text-white">{{ item.title }}</div>
              <div class="text-[13px] text-white/65">{{ item.desc }}</div>
            </div>
          </li>
        </ul>
      </div>

      <div class="relative text-[12px] text-white/50">
        © {{ year }} 江苏千通科技 · 开源版 Apache-2.0
      </div>
    </section>

    <!-- Form panel -->
    <section class="flex flex-1 items-center justify-center px-6 py-12">
      <div class="w-full max-w-[380px]">
        <div class="mb-8 lg:hidden">
          <div class="flex items-center gap-2">
            <div
              class="grid h-8 w-8 place-items-center rounded-md text-[14px] font-bold text-white"
              style="background: var(--qd-brand-700)"
            >
              q
            </div>
            <span class="text-[16px] font-semibold" style="color: var(--qd-text-primary)">qData Console</span>
          </div>
        </div>

        <h2 class="qd-title-lg" style="color: var(--qd-text-primary)">登录</h2>
        <p class="mt-1 text-[13px]" style="color: var(--qd-text-tertiary)">
          使用平台账号进入数据中台
        </p>

        <NForm
          ref="formRef"
          :model="form"
          :rules="rules"
          class="mt-7"
          label-placement="top"
          :show-label="false"
          size="large"
          @keydown.enter.prevent="submit"
        >
          <NFormItem path="username">
            <NInput
              v-model:value="form.username"
              placeholder="账号"
              autocomplete="username"
              :input-props="{ 'aria-label': '账号' }"
            >
              <template #prefix><PhUser :size="16" style="color: var(--qd-text-tertiary)" /></template>
            </NInput>
          </NFormItem>

          <NFormItem path="password">
            <NInput
              v-model:value="form.password"
              type="password"
              show-password-on="click"
              placeholder="密码"
              autocomplete="current-password"
              :input-props="{ 'aria-label': '密码' }"
            >
              <template #prefix><PhLock :size="16" style="color: var(--qd-text-tertiary)" /></template>
            </NInput>
          </NFormItem>

          <NFormItem v-if="captchaEnabled" path="code">
            <div class="flex w-full items-center gap-2">
              <NInput v-model:value="form.code" placeholder="验证码" :input-props="{ 'aria-label': '验证码' }" />
              <button
                type="button"
                class="group relative h-[38px] w-[104px] shrink-0 overflow-hidden rounded-md border"
                :style="{ borderColor: 'var(--qd-border)', background: 'var(--qd-bg-sunken)' }"
                aria-label="刷新验证码"
                @click="refreshCaptcha"
              >
                <img v-if="captchaSrc" :src="captchaSrc" alt="验证码图片" class="h-full w-full object-cover" />
                <span
                  v-else
                  class="grid h-full w-full place-items-center text-[12px]"
                  :style="{ color: 'var(--qd-text-tertiary)' }"
                >
                  {{ captchaLoading ? '加载中' : '点击刷新' }}
                </span>
                <span
                  class="absolute inset-0 grid place-items-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100"
                >
                  <PhArrowsClockwise :size="16" class="text-white" />
                </span>
              </button>
            </div>
          </NFormItem>

          <div class="mb-4 flex items-center justify-between">
            <NCheckbox v-model:checked="form.remember">
              <span class="text-[13px]" style="color: var(--qd-text-secondary)">记住账号</span>
            </NCheckbox>
            <span class="text-[12px]" style="color: var(--qd-text-tertiary)">忘记密码请联系管理员</span>
          </div>

          <NButton
            type="primary"
            size="large"
            block
            :loading="submitting"
            attr-type="button"
            @click="submit"
          >
            登录
            <template #icon><PhArrowRight :size="16" /></template>
          </NButton>
        </NForm>

        <!-- Inline error: the message toast alone scrolls away on slow networks -->
        <div
          v-if="errorText"
          role="alert"
          class="mt-4 rounded-md px-3 py-2 text-[13px]"
          :style="{ background: 'var(--qd-danger-bg)', color: 'var(--qd-danger)' }"
        >
          {{ errorText }}
        </div>

        <p class="mt-8 text-[12px] leading-relaxed" style="color: var(--qd-text-tertiary)">
          开发环境默认账号 <span class="qd-mono">qData</span> / <span class="qd-mono">qData123</span>，
          后端通用口令亦为 <span class="qd-mono">qData123</span>。
        </p>
      </div>
    </section>
  </div>
</template>
