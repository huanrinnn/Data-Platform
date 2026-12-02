<script setup lang="ts">
import { NDrawer, NDrawerContent } from 'naive-ui'
import CatTreePanel from './CatTreePanel.vue'
import type { CatApi } from '@/api/att/cat'

/**
 * 类目管理抽屉：业务列表页的「管理类目」入口。
 *
 * 类目入口跟着使用处走 —— 数据同步/开发任务、数据加工、质量任务、数据元、资产目录
 * 各自在自己页面里维护对应类目，不再集中到「基础配置 → 类目管理」。
 */
withDefaults(
  defineProps<{
    show: boolean
    api: CatApi
    perms: { add: string; edit: string; remove: string }
    /** 抽屉标题，例如「数据集成类目」 */
    title: string
    /** 类目承载的业务对象，用于提示语 */
    taskLabel?: string
    width?: number
    /** 新建时附带的项目作用域（任务类目用） */
    scope?: () => Record<string, unknown>
  }>(),
  { width: 720, taskLabel: undefined },
)

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void
  /** 类目增删改后触发，外层用来刷新下拉与列表 */
  (e: 'changed'): void
}>()
</script>

<template>
  <NDrawer :show="show" :width="width" placement="right" @update:show="(v) => emit('update:show', v)">
    <NDrawerContent :title="title" closable>
      <CatTreePanel :api="api" :perms="perms" :task-label="taskLabel" :scope="scope" @changed="emit('changed')" />
    </NDrawerContent>
  </NDrawer>
</template>
