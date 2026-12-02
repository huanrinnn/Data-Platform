<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  NDrawer,
  NDrawerContent,
  NForm,
  NFormItem,
  NInput,
  NSelect,
  NTreeSelect,
  NSpace,
  NButton,
  NSpin,
  useMessage,
  type FormInst,
  type FormRules,
  type SelectOption,
  type TreeSelectOption,
} from 'naive-ui'
import { addUser, getUser, updateUser, type SysUser } from '@/api/system/user'
import { roleOptions } from '@/api/system/role'
import { postOptions } from '@/api/system/post'
import { useDictStore } from '@/stores/dict'
import type { DeptTreeNode } from '@/api/types'

const props = defineProps<{
  show: boolean
  /** null = create mode */
  userId: number | null
  /** /system/user/deptTree nodes: {id,label,children} */
  deptTree: DeptTreeNode[]
  /** pre-select this dept when creating from a tree node */
  presetDeptId?: number | null
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  saved: []
}>()

const message = useMessage()
const dict = useDictStore()

const formRef = ref<FormInst | null>(null)
const loading = ref(false)
const saving = ref(false)
const roleSelectOptions = ref<SelectOption[]>([])
const postSelectOptions = ref<SelectOption[]>([])
const statusOptions = ref<SelectOption[]>([])
const sexOptions = ref<SelectOption[]>([])
const selectedRoleIds = ref<number[]>([])
const selectedPostIds = ref<number[]>([])

const isEdit = computed(() => props.userId !== null)

const model = reactive<SysUser & { password?: string }>({
  userId: undefined,
  userName: '',
  nickName: '',
  deptId: undefined,
  phonenumber: '',
  email: '',
  sex: '0',
  status: '0',
  password: '',
  remark: '',
})

const rules: FormRules = {
  userName: [
    { required: true, message: '请输入账号', trigger: ['blur', 'input'] },
    { min: 2, max: 30, message: '账号长度 2-30 个字符', trigger: ['blur', 'input'] },
  ],
  nickName: [{ required: true, message: '请输入昵称', trigger: ['blur', 'input'] }],
  password: [
    {
      required: true,
      trigger: ['blur', 'input'],
      validator: (_rule, value: string) => {
        if (isEdit.value) return true
        if (!value) return new Error('请输入初始密码')
        if (value.length < 5 || value.length > 20) return new Error('密码长度 5-20 个字符')
        return true
      },
    },
  ],
  phonenumber: [
    {
      trigger: ['blur', 'input'],
      validator: (_rule, value: string) => {
        if (!value) return true
        return /^1[3-9]\d{9}$/.test(value) ? true : new Error('手机号格式不正确')
      },
    },
  ],
  email: [
    {
      trigger: ['blur', 'input'],
      validator: (_rule, value: string) => {
        if (!value) return true
        return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? true : new Error('邮箱格式不正确')
      },
    },
  ],
}

/** Backend dept tree nodes are {id,label}; TreeSelect wants {key,label}. */
function toTreeOptions(nodes: DeptTreeNode[]): TreeSelectOption[] {
  return nodes.map((node) => ({
    key: node.id,
    label: node.label || `部门 ${node.id}`,
    children: node.children?.length ? toTreeOptions(node.children) : undefined,
  }))
}

const deptOptions = computed(() => toTreeOptions(props.deptTree))

async function loadReferenceData() {
  const [roles, posts, statusDict, sexDict] = await Promise.all([
    roleOptions().catch(() => null),
    postOptions().catch(() => null),
    dict.load('sys_normal_disable'),
    dict.load('sys_user_sex'),
  ])
  roleSelectOptions.value = (roles?.data || []).map((item) => ({
    label: item.roleName,
    value: item.roleId,
  }))
  postSelectOptions.value = (posts?.data || []).map((item) => ({
    label: item.postName,
    value: item.postId,
  }))
  statusOptions.value = statusDict.map((item) => ({ label: item.dictLabel || '', value: item.dictValue || '' }))
  sexOptions.value = sexDict.map((item) => ({ label: item.dictLabel || '', value: item.dictValue || '' }))
}

function resetModel() {
  model.userId = undefined
  model.userName = ''
  model.nickName = ''
  model.deptId = props.presetDeptId ?? undefined
  model.phonenumber = ''
  model.email = ''
  model.sex = '0'
  model.status = '0'
  model.password = ''
  model.remark = ''
  selectedRoleIds.value = []
  selectedPostIds.value = []
}

async function loadUser(userId: number) {
  loading.value = true
  try {
    // Verified: `data` IS the SysUser; roleIds/postIds come back null and must be
    // derived from the populated `roles` array.
    const res = await getUser(userId)
    const user = res.data
    if (!user) return
    Object.assign(model, user)
    model.password = ''
    selectedRoleIds.value =
      (user.roleIds as number[] | undefined) ?? (user.roles || []).map((role) => role.roleId)
    selectedPostIds.value = (user.postIds as number[] | undefined) ?? []
  } finally {
    loading.value = false
  }
}

watch(
  () => props.show,
  async (visible) => {
    if (!visible) return
    await loadReferenceData()
    if (props.userId !== null) {
      await loadUser(props.userId)
    } else {
      resetModel()
    }
  },
)

async function submit() {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }

  saving.value = true
  try {
    const payload: SysUser = {
      userId: model.userId,
      userName: model.userName,
      nickName: model.nickName,
      deptId: model.deptId,
      phonenumber: model.phonenumber,
      email: model.email,
      sex: model.sex,
      status: model.status,
      remark: model.remark,
      roleIds: selectedRoleIds.value,
      postIds: selectedPostIds.value,
    }
    if (!isEdit.value) payload.password = model.password

    if (isEdit.value) {
      await updateUser(payload)
      message.success('已保存用户信息')
    } else {
      await addUser(payload)
      message.success('已创建用户')
    }
    emit('saved')
    emit('update:show', false)
  } catch {
    // error toast handled by the request layer
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <NDrawer
    :show="show"
    :width="520"
    placement="right"
    @update:show="(value: boolean) => emit('update:show', value)"
  >
    <NDrawerContent :title="isEdit ? '编辑用户' : '新增用户'" closable>
      <NSpin :show="loading">
        <NForm ref="formRef" :model="model" :rules="rules" label-placement="top" require-mark-placement="right-hanging">
          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <NFormItem label="账号" path="userName">
              <NInput v-model:value="model.userName" :disabled="isEdit" placeholder="登录账号，创建后不建议修改" />
            </NFormItem>
            <NFormItem label="昵称" path="nickName">
              <NInput v-model:value="model.nickName" placeholder="真实姓名或显示名" />
            </NFormItem>

            <NFormItem v-if="!isEdit" label="初始密码" path="password">
              <NInput v-model:value="model.password" type="password" show-password-on="click" placeholder="5-20 个字符" />
            </NFormItem>

            <NFormItem label="所属部门" path="deptId">
              <NTreeSelect
                v-model:value="model.deptId"
                :options="deptOptions"
                placeholder="选择部门"
                clearable
                filterable
                default-expand-all
              />
            </NFormItem>

            <NFormItem label="手机号" path="phonenumber">
              <NInput v-model:value="model.phonenumber" placeholder="11 位手机号" />
            </NFormItem>
            <NFormItem label="邮箱" path="email">
              <NInput v-model:value="model.email" placeholder="name@company.com" />
            </NFormItem>

            <NFormItem label="性别" path="sex">
              <NSelect v-model:value="model.sex" :options="sexOptions" placeholder="选择性别" />
            </NFormItem>
            <NFormItem label="状态" path="status">
              <NSelect v-model:value="model.status" :options="statusOptions" placeholder="选择状态" />
            </NFormItem>

            <NFormItem label="角色" path="roleIds" class="sm:col-span-2">
              <NSelect
                v-model:value="selectedRoleIds"
                multiple
                :options="roleSelectOptions"
                placeholder="分配角色，决定该用户可见的菜单与操作"
                :max-tag-count="3"
                clearable
              />
            </NFormItem>

            <NFormItem label="岗位" path="postIds" class="sm:col-span-2">
              <NSelect
                v-model:value="selectedPostIds"
                multiple
                :options="postSelectOptions"
                placeholder="可选"
                :max-tag-count="3"
                clearable
              />
            </NFormItem>

            <NFormItem label="备注" path="remark" class="sm:col-span-2">
              <NInput v-model:value="model.remark" type="textarea" :rows="3" placeholder="可选" />
            </NFormItem>
          </div>
        </NForm>
      </NSpin>

      <template #footer>
        <NSpace justify="end">
          <NButton @click="emit('update:show', false)">取消</NButton>
          <NButton type="primary" :loading="saving" @click="submit">
            {{ isEdit ? '保存' : '创建' }}
          </NButton>
        </NSpace>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
