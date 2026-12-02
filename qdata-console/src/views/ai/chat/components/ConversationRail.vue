<script setup lang="ts">
import { ref } from 'vue'
import { NButton, NInput, NPopconfirm, NSpin, NTooltip } from 'naive-ui'
import { PhPlus, PhPushPin, PhPencilSimple, PhTrash, PhChatsCircle } from '@phosphor-icons/vue'
import type { AiConversation } from '@/api/ai/chat'

const props = defineProps<{
  conversations: AiConversation[]
  activeId: number | null
  loading?: boolean
}>()

const emit = defineEmits<{
  (e: 'select', id: number): void
  (e: 'create'): void
  (e: 'rename', id: number, title: string): void
  (e: 'pin', id: number, pinned: boolean): void
  (e: 'remove', id: number): void
}>()

const editingId = ref<number | null>(null)
const editingTitle = ref('')

function startRename(item: AiConversation) {
  editingId.value = item.id
  editingTitle.value = item.title
}

function commitRename() {
  if (editingId.value === null) return
  const title = editingTitle.value.trim()
  const id = editingId.value
  editingId.value = null
  if (title && title !== props.conversations.find((item) => item.id === id)?.title) {
    emit('rename', id, title)
  }
}

function sortedList(): AiConversation[] {
  return [...props.conversations].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
    return String(b.updateTime || b.createTime || '').localeCompare(String(a.updateTime || a.createTime || ''))
  })
}
</script>

<template>
  <aside
    class="flex w-[248px] shrink-0 flex-col border-r"
    :style="{ borderColor: 'var(--qd-border)', background: 'var(--qd-bg-card)' }"
  >
    <div class="flex items-center justify-between px-3 pb-2 pt-3">
      <span class="qd-title text-[14px]">问数会话</span>
      <NButton size="tiny" secondary type="primary" @click="emit('create')">
        <template #icon><PhPlus :size="14" /></template>
        新建
      </NButton>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
      <div v-if="loading" class="flex justify-center py-8">
        <NSpin :size="18" />
      </div>

      <p
        v-else-if="!conversations.length"
        class="px-2 py-6 text-center text-[12px] leading-5"
        :style="{ color: 'var(--qd-text-tertiary)' }"
      >
        还没有会话<br />点「新建」圈定数据范围开始问数
      </p>

      <ul v-else class="m-0 flex list-none flex-col gap-0.5 p-0">
        <li v-for="item in sortedList()" :key="item.id">
          <div
            class="group flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-2 transition-colors"
            :style="
              item.id === activeId
                ? { background: 'var(--qd-brand-50)', color: 'var(--qd-brand-700)' }
                : { color: 'var(--qd-text-secondary)' }
            "
            @click="emit('select', item.id)"
            @dblclick="startRename(item)"
          >
            <PhChatsCircle :size="15" class="shrink-0 opacity-70" />

            <NInput
              v-if="editingId === item.id"
              v-model:value="editingTitle"
              size="tiny"
              autofocus
              :bordered="false"
              @click.stop
              @keyup.enter.stop="commitRename"
              @blur="commitRename"
            />
            <span v-else class="min-w-0 flex-1 truncate text-[13px]">{{ item.title || '未命名会话' }}</span>

            <div class="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100">
              <NTooltip trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    class="grid h-5 w-5 place-items-center rounded hover:bg-black/5"
                    :style="{ color: item.pinned ? 'var(--qd-brand-600)' : 'var(--qd-text-tertiary)' }"
                    @click.stop="emit('pin', item.id, !item.pinned)"
                  >
                    <PhPushPin :size="13" :weight="item.pinned ? 'fill' : 'regular'" />
                  </button>
                </template>
                {{ item.pinned ? '取消置顶' : '置顶' }}
              </NTooltip>
              <button
                type="button"
                class="grid h-5 w-5 place-items-center rounded hover:bg-black/5"
                :style="{ color: 'var(--qd-text-tertiary)' }"
                @click.stop="startRename(item)"
              >
                <PhPencilSimple :size="13" />
              </button>
              <NPopconfirm @positive-click="emit('remove', item.id)">
                <template #trigger>
                  <button
                    type="button"
                    class="grid h-5 w-5 place-items-center rounded hover:bg-black/5"
                    :style="{ color: 'var(--qd-text-tertiary)' }"
                    @click.stop
                  >
                    <PhTrash :size="13" />
                  </button>
                </template>
                删除该会话及其消息？
              </NPopconfirm>
            </div>
          </div>
        </li>
      </ul>
    </div>
  </aside>
</template>
