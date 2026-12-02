<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NForm,
  NFormItem,
  NInput,
  NSelect,
  NSpace,
  NTabPane,
  NTabs,
  NTag,
  useMessage,
} from 'naive-ui'
import { PhFloppyDisk, PhLockKey } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'
import { useAuthStore } from '@/stores/auth'
import { useDictStore } from '@/stores/dict'
import { getProfile, updateProfile, updateUserPwd, type SysUser } from '@/api/system/user'
import { formatDateTime } from '@/utils/format'

const message = useMessage()
const auth = useAuthStore()
const dict = useDictStore()

const loading = ref(false)
const savingProfile = ref(false)
const savingPwd = ref(false)
const errorText = ref('')
const roleGroup = ref('')
const postGroup = ref('')

const profile = reactive<SysUser>({
  userId: undefined,
  userName: '',
  nickName: '',
  phonenumber: '',
  email: '',
  sex: '0',
})

const pwd = reactive({ oldPassword: '', newPassword: '', confirmPassword: '' })

const sexOptions = computed(() =>
  (dict.cache.get('sys_user_sex') || []).map((item) => ({ label: item.dictLabel || '', value: item.dictValue || '' })),
)

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await getProfile()
    // Verified: `data` IS the SysUser for /system/user/profile
    const user = res.data
    if (!user) return
    Object.assign(profile, user)
    // roleGroup/postGroup are not part of the response; derive from the roles array
    roleGroup.value = (user.roles || []).map((role) => role.roleName).filter(Boolean).join('、')
    postGroup.value = ''
    auth.nickName = user.nickName || auth.nickName
  } catch (error) {
    errorText.value = (error as Error)?.message || '加载个人信息失败'
  } finally {
    loading.value = false
  }
}

async function saveProfile() {
  if (!profile.nickName?.trim()) {
    message.warning('昵称不能为空')
    return
  }
  savingProfile.value = true
  try {
    await updateProfile({
      userId: profile.userId,
      nickName: profile.nickName,
      phonenumber: profile.phonenumber,
      email: profile.email,
      sex: profile.sex,
    })
    message.success('资料已更新')
    auth.nickName = profile.nickName || ''
    load()
  } catch {
    /* toast handled by the request layer */
  } finally {
    savingProfile.value = false
  }
}

async function savePwd() {
  if (!pwd.oldPassword || !pwd.newPassword) {
    message.warning('请填写原密码与新密码')
    return
  }
  if (pwd.newPassword.length < 5 || pwd.newPassword.length > 20) {
    message.warning('新密码长度需在 5-20 个字符之间')
    return
  }
  if (pwd.newPassword !== pwd.confirmPassword) {
    message.warning('两次输入的新密码不一致')
    return
  }
  savingPwd.value = true
  try {
    await updateUserPwd(pwd.oldPassword, pwd.newPassword)
    message.success('密码已修改，下次登录请使用新密码')
    pwd.oldPassword = ''
    pwd.newPassword = ''
    pwd.confirmPassword = ''
  } catch {
    /* toast handled by the request layer */
  } finally {
    savingPwd.value = false
  }
}

onMounted(async () => {
  await Promise.all([dict.load('sys_user_sex'), load()])
})
</script>

<template>
  <div class="qd-page">
    <PageHeader title="个人中心" description="维护自己的昵称、联系方式与登录密码。账号与所属部门由管理员在此修改。">
      <template #actions>
        <NTag v-if="roleGroup" size="small" :bordered="false">{{ roleGroup }}</NTag>
        <NTag v-if="postGroup" size="small" :bordered="false">{{ postGroup }}</NTag>
      </template>
    </PageHeader>

    <NAlert v-if="errorText" type="error" :bordered="false">{{ errorText }}</NAlert>

    <div class="grid grid-cols-1 gap-3 xl:grid-cols-[320px_1fr]">
      <!-- identity summary -->
      <NCard size="small">
        <div class="flex flex-col items-center gap-2 py-3 text-center">
          <div
            class="grid h-14 w-14 place-items-center rounded-full text-[20px] font-semibold text-white"
            :style="{ background: 'var(--qd-brand-600)' }"
          >
            {{ (profile.nickName || profile.userName || '?').slice(0, 1) }}
          </div>
          <div class="text-[15px] font-semibold" :style="{ color: 'var(--qd-text-primary)' }">
            {{ profile.nickName || profile.userName }}
          </div>
          <div class="qd-mono text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
            {{ profile.userName }}
          </div>
          <div class="qd-divider my-2 w-full" />
          <dl class="w-full space-y-2 text-left text-[13px]">
            <div class="flex justify-between gap-2">
              <dt class="qd-caption">手机号</dt>
              <dd class="qd-num">{{ profile.phonenumber || '—' }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="qd-caption">邮箱</dt>
              <dd class="truncate">{{ profile.email || '—' }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="qd-caption">最近登录</dt>
              <dd class="qd-num text-[12px]">{{ formatDateTime(profile.loginDate) }}</dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="qd-caption">创建时间</dt>
              <dd class="qd-num text-[12px]">{{ formatDateTime(profile.createTime) }}</dd>
            </div>
          </dl>
        </div>
      </NCard>

      <!-- editable -->
      <NCard size="small">
        <NTabs type="line" animated>
          <NTabPane name="basic" tab="基本资料">
            <NForm label-placement="top" class="max-w-[560px] pt-2">
              <div class="grid grid-cols-2 gap-x-4">
                <NFormItem label="昵称">
                  <NInput v-model:value="profile.nickName" placeholder="显示在顶栏与审批记录中" />
                </NFormItem>
                <NFormItem label="性别">
                  <NSelect v-model:value="profile.sex" :options="sexOptions" placeholder="选择性别" />
                </NFormItem>
                <NFormItem label="手机号">
                  <NInput v-model:value="profile.phonenumber" placeholder="11 位手机号" />
                </NFormItem>
                <NFormItem label="邮箱">
                  <NInput v-model:value="profile.email" placeholder="name@company.com" />
                </NFormItem>
              </div>
              <NButton type="primary" :loading="savingProfile" @click="saveProfile">
                <template #icon><PhFloppyDisk :size="16" /></template>
                保存资料
              </NButton>
            </NForm>
          </NTabPane>

          <NTabPane name="password" tab="修改密码">
            <NForm label-placement="top" class="max-w-[420px] pt-2">
              <NFormItem label="原密码">
                <NInput
                  v-model:value="pwd.oldPassword"
                  type="password"
                  show-password-on="click"
                  placeholder="当前登录密码"
                />
              </NFormItem>
              <NFormItem label="新密码">
                <NInput
                  v-model:value="pwd.newPassword"
                  type="password"
                  show-password-on="click"
                  placeholder="5-20 个字符"
                />
              </NFormItem>
              <NFormItem label="确认新密码">
                <NInput
                  v-model:value="pwd.confirmPassword"
                  type="password"
                  show-password-on="click"
                  placeholder="再次输入新密码"
                />
              </NFormItem>
              <NSpace>
                <NButton type="primary" :loading="savingPwd" @click="savePwd">
                  <template #icon><PhLockKey :size="16" /></template>
                  修改密码
                </NButton>
              </NSpace>
            </NForm>
          </NTabPane>
        </NTabs>
      </NCard>
    </div>
  </div>
</template>
