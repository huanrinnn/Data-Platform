<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { NButton, NSelect, NSpin, NSwitch, NTag, NTooltip, useMessage } from 'naive-ui'
import {
  PhArrowUp,
  PhChatCircleDots,
  PhDatabase,
  PhPlay,
  PhStop,
  PhTrash,
  PhPlus,
  PhTable,
} from '@phosphor-icons/vue'
import ConversationRail from './components/ConversationRail.vue'
import ChatMessageItem from './components/ChatMessageItem.vue'
import DataScopeDialog from './components/DataScopeDialog.vue'
import {
  clearMessages,
  deleteConversation,
  exportAnswerDetail,
  listAiModels,
  listConversations,
  listMessages,
  sendMessageStream,
  updateConversation,
  type AiConversation,
  type AiModel,
} from '@/api/ai/chat'
import type { AiStreamFrame } from '@/api/ai/sse'
import { listDppDataSource, type DataSourceItem } from '@/api/da/datasource'
import { useProjectStore } from '@/stores/project'

/**
 * 智能问数
 *
 * 产品判断：这不是"聊天框"，而是"在一个选定的数据范围里反复问数"。
 * 所以页面结构是 会话（左）+ 范围条（右上）+ 问答流（右中）+ 输入区（右下），
 * 范围条始终可见——用户任何时候都能知道"这次问的是哪张表"。
 */

interface ChatItem {
  key: string
  role: 'user' | 'assistant'
  content: string
  streaming?: boolean
  error?: boolean
  /** 已落库的助手消息 id，导出明细需要 */
  messageId?: number
}

const message = useMessage()
const project = useProjectStore()

const models = ref<AiModel[]>([])
const modelId = ref<number | null>(Number(localStorage.getItem('qdata_ai_model_id') || 0) || null)
const contextFlag = ref(true)

const conversations = ref<AiConversation[]>([])
const loadingConversations = ref(false)
const activeId = ref<number | null>(null)
const active = computed(() => conversations.value.find((item) => item.id === activeId.value) || null)

const items = ref<ChatItem[]>([])
const loadingMessages = ref(false)
const sending = ref(false)
const streamAbort = ref<AbortController | null>(null)

const datasources = ref<DataSourceItem[]>([])
const scopeDialog = ref(false)
const exportingKey = ref<string | null>(null)

const draft = ref('')
const scroller = ref<HTMLElement | null>(null)

const datasourceName = computed(() => {
  const id = active.value?.datasourceId
  return datasources.value.find((item) => item.id === id)?.datasourceName || (id ? `#${id}` : '-')
})
const dimensionCount = computed(() => {
  try {
    const list = JSON.parse(active.value?.dimensionTable || '[]') as unknown[]
    return Array.isArray(list) ? list.length : 0
  } catch {
    return 0
  }
})
const modelOptions = computed(() => models.value.map((item) => ({ label: `${item.name} · ${item.platform}`, value: item.id })))
const canAsk = computed(() => !!activeId.value && !!draft.value.trim() && !sending.value)

watch(modelId, (value) => {
  if (value) localStorage.setItem('qdata_ai_model_id', String(value))
})

async function loadModels() {
  try {
    models.value = await listAiModels()
    if (!modelId.value && models.value.length) modelId.value = models.value[0]?.id ?? null
  } catch (error) {
    message.error(error instanceof Error ? error.message : '加载模型失败')
  }
}

async function loadDatasources() {
  await project.load()
  try {
    const res = await listDppDataSource({
      pageNum: 1,
      pageSize: 200,
      projectCode: project.currentCode || undefined,
    })
    datasources.value = res?.data?.rows || []
  } catch {
    datasources.value = []
  }
}

async function loadConversations(selectFirst = false) {
  loadingConversations.value = true
  try {
    conversations.value = (await listConversations()) || []
    if (selectFirst && conversations.value.length) {
      const first = conversations.value.find((item) => item.pinned) || conversations.value[0]
      if (first) await selectConversation(first.id)
    }
  } catch (error) {
    message.error(error instanceof Error ? error.message : '加载会话失败')
  } finally {
    loadingConversations.value = false
  }
}

function mapMessage(raw: { id?: number | null; type: string; content: string }): ChatItem {
  return {
    key: `m-${raw.id ?? Math.random()}`,
    role: raw.type === '1' ? 'user' : 'assistant',
    content: raw.content,
    messageId: raw.type === '2' ? raw.id ?? undefined : undefined,
  }
}

async function selectConversation(id: number) {
  if (sending.value) stopStreaming()
  activeId.value = id
  loadingMessages.value = true
  items.value = []
  try {
    const list = await listMessages(id)
    items.value = (list || []).map(mapMessage)
    await scrollToBottom()
  } catch (error) {
    message.error(error instanceof Error ? error.message : '加载消息失败')
  } finally {
    loadingMessages.value = false
  }
}

async function scrollToBottom() {
  await nextTick()
  const el = scroller.value
  if (el) el.scrollTop = el.scrollHeight
}

function openCreate() {
  scopeDialog.value = true
}

async function onCreated(conversationId: number) {
  await loadConversations()
  await selectConversation(conversationId)
}

async function renameConversation(id: number, title: string) {
  try {
    await updateConversation({ id, title })
    const target = conversations.value.find((item) => item.id === id)
    if (target) target.title = title
  } catch (error) {
    message.error(error instanceof Error ? error.message : '重命名失败')
  }
}

async function pinConversation(id: number, pinned: boolean) {
  try {
    // 后端 Date 反序列化按 yyyy-MM-dd HH:mm:ss，直接传 ISO（带 T/Z）会 400
    const now = new Date()
    const pad = (value: number) => String(value).padStart(2, '0')
    const pinnedTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    await updateConversation({ id, pinned, pinnedTime: pinned ? pinnedTime : undefined })
    const target = conversations.value.find((item) => item.id === id)
    if (target) target.pinned = pinned
  } catch (error) {
    message.error(error instanceof Error ? error.message : '操作失败')
  }
}

async function removeConversation(id: number) {
  try {
    await deleteConversation(id)
    conversations.value = conversations.value.filter((item) => item.id !== id)
    if (activeId.value === id) {
      activeId.value = null
      items.value = []
    }
    message.success('已删除会话')
  } catch (error) {
    message.error(error instanceof Error ? error.message : '删除失败')
  }
}

async function clearConversationMessages() {
  if (!activeId.value) return
  try {
    await clearMessages(activeId.value)
    items.value = []
    message.success('已清空当前会话消息')
  } catch (error) {
    message.error(error instanceof Error ? error.message : '清空失败')
  }
}

function handleFrame(frame: AiStreamFrame, item: ChatItem) {
  if (frame.code !== 200) {
    item.error = true
    item.streaming = false
    item.content = frame.msg || '问数失败'
    return
  }
  const receive = frame.data?.receive
  if (!receive) return
  if (receive.id) {
    item.streaming = false
    item.messageId = receive.id
    item.content = receive.content || ''
  }
}

async function send() {
  const question = draft.value.trim()
  if (!question || !activeId.value || sending.value) return
  if (!active.value?.joinConditionMatchFlag) {
    message.warning('该会话的关联关系未匹配，请新建会话或重新配置数据范围')
    return
  }

  sending.value = true
  draft.value = ''
  const conversationId = activeId.value
  const userItem: ChatItem = { key: `u-${Date.now()}`, role: 'user', content: question }
  const assistantItem: ChatItem = { key: `a-${Date.now()}`, role: 'assistant', content: '', streaming: true }
  items.value.push(userItem, assistantItem)
  await scrollToBottom()

  const controller = new AbortController()
  streamAbort.value = controller
  try {
    await sendMessageStream(
      {
        conversationId,
        content: JSON.stringify({ msg: question }),
        contextFlag: contextFlag.value,
        replyType: '2',
        modelId: modelId.value ?? undefined,
      },
      {
        onFrame: (frame) => {
          handleFrame(frame, assistantItem)
          void scrollToBottom()
        },
        onError: (msg) => {
          assistantItem.error = true
          assistantItem.streaming = false
          assistantItem.content = msg
        },
      },
      controller.signal,
    )
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') {
      assistantItem.streaming = false
      if (!assistantItem.content) assistantItem.content = '已停止生成'
    } else {
      assistantItem.error = true
      assistantItem.streaming = false
      assistantItem.content = error instanceof Error ? error.message : '问数失败'
    }
  } finally {
    sending.value = false
    streamAbort.value = null
    assistantItem.streaming = false
    // 首轮提问后后端会把会话标题改成问题摘要，刷新列表让左栏跟上
    void loadConversations()
    await scrollToBottom()
  }
}

function stopStreaming() {
  streamAbort.value?.abort()
  streamAbort.value = null
}

function onComposerKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey) return
  event.preventDefault()
  void send()
}

async function exportDetail(item: ChatItem) {
  if (!activeId.value || !item.messageId) return
  exportingKey.value = item.key
  try {
    await exportAnswerDetail(activeId.value, item.messageId)
  } catch (error) {
    message.error(error instanceof Error ? error.message : '导出失败')
  } finally {
    exportingKey.value = null
  }
}

onMounted(async () => {
  await Promise.all([loadModels(), loadDatasources()])
  await loadConversations(true)
})
</script>

<template>
  <!--
    高度必须确定：聊天页的输入栏要永远贴底，只让消息区滚动。
    只写 h-full 依赖父级百分比链，实测在布局里会退化成 auto（输入栏随内容下移），
    这里直接用"视口高度 - 顶栏高度"算死，不依赖祖先链。
  -->
  <div
    class="flex min-h-0 overflow-hidden"
    :style="{ height: 'calc(100vh - var(--qd-topbar-h))' }"
  >
    <ConversationRail
      :conversations="conversations"
      :active-id="activeId"
      :loading="loadingConversations"
      @select="selectConversation"
      @create="openCreate"
      @rename="renameConversation"
      @pin="pinConversation"
      @remove="removeConversation"
    />

    <section class="flex min-h-0 min-w-0 flex-1 flex-col">
      <!-- 范围条：始终告诉用户"这次问的是哪张表" -->
      <header
        class="flex shrink-0 flex-wrap items-center gap-2 border-b px-5 py-2.5"
        :style="{ borderColor: 'var(--qd-border)', background: 'var(--qd-bg-card)' }"
      >
        <span class="mr-1 truncate text-[14px] font-medium" :style="{ color: 'var(--qd-text-primary)' }">
          {{ active?.title || '智能问数' }}
        </span>

        <template v-if="active">
          <NTag size="small" :bordered="false">
            <template #icon><PhDatabase :size="13" /></template>
            {{ datasourceName }}
          </NTag>
          <NTag size="small" :bordered="false">
            <template #icon><PhTable :size="13" /></template>
            <span class="qd-mono">{{ active.factTableName }}</span>
          </NTag>
          <NTag v-if="dimensionCount" size="small" :bordered="false">维表 {{ dimensionCount }}</NTag>
          <NTooltip v-if="!active.joinConditionMatchFlag">
            <template #trigger>
              <NTag size="small" type="warning" :bordered="false">关联关系未匹配</NTag>
            </template>
            后端要求先确认表间关联字段才允许生成 SQL，请新建会话重新选择数据范围。
          </NTooltip>
        </template>

        <div class="ml-auto flex items-center gap-2">
          <NButton v-if="items.length" size="tiny" quaternary @click="clearConversationMessages">
            <template #icon><PhTrash :size="14" /></template>
            清空
          </NButton>
          <NButton size="tiny" secondary type="primary" @click="openCreate">
            <template #icon><PhPlus :size="14" /></template>
            新建问数
          </NButton>
        </div>
      </header>

      <!-- 消息区 -->
      <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <div v-if="loadingMessages" class="flex justify-center py-16"><NSpin :size="20" /></div>

        <div v-else-if="!active" class="flex min-h-full flex-col items-center justify-center gap-4 text-center">
          <div
            class="grid h-12 w-12 place-items-center rounded-full"
            :style="{ background: 'var(--qd-brand-50)', color: 'var(--qd-brand-600)' }"
          >
            <PhChatCircleDots :size="24" />
          </div>
          <div>
            <p class="m-0 text-[15px] font-medium" :style="{ color: 'var(--qd-text-primary)' }">
              用自然语言查数
            </p>
            <p class="m-0 mt-1 max-w-[420px] text-[12px] leading-5" :style="{ color: 'var(--qd-text-tertiary)' }">
              先选定数据源和事实表，之后每次提问都会在该范围内生成 SQL 并直接查出结果，
              同时给出图表和中文解读。
            </p>
          </div>
          <NButton type="primary" @click="openCreate">
            <template #icon><PhPlay :size="15" /></template>
            创建第一个问数会话
          </NButton>
        </div>

        <div v-else-if="!items.length" class="flex min-h-full flex-col items-center justify-center gap-3 text-center">
          <p class="m-0 text-[13px]" :style="{ color: 'var(--qd-text-tertiary)' }">
            在 <span class="qd-mono">{{ active.factTableName }}</span> 上提问，例如：
          </p>
          <div class="flex max-w-[520px] flex-wrap justify-center gap-2">
            <button
              v-for="example in ['表中有哪些字段', '按维度统计数量 Top 10', '最近 7 天每天的记录数', '各分类金额占比']"
              :key="example"
              type="button"
              class="rounded-full border px-3 py-1.5 text-[12px] transition-colors"
              :style="{ borderColor: 'var(--qd-border)', color: 'var(--qd-text-secondary)' }"
              @click="((draft = example), send())"
            >
              {{ example }}
            </button>
          </div>
        </div>

        <div v-else class="mx-auto flex max-w-[900px] flex-col gap-4">
          <ChatMessageItem
            v-for="item in items"
            :key="item.key"
            :role="item.role"
            :content="item.content"
            :streaming="item.streaming"
            :error="item.error"
            :can-export="!!item.messageId"
            :exporting="exportingKey === item.key"
            @export="exportDetail(item)"
          />
        </div>
      </div>

      <!-- 输入区 -->
      <footer class="shrink-0 border-t px-5 py-3" :style="{ borderColor: 'var(--qd-border)', background: 'var(--qd-bg-card)' }">
        <div
          class="rounded-xl border px-3 py-2 transition-shadow focus-within:shadow-[var(--qd-shadow-focus)]"
          :style="{ borderColor: 'var(--qd-border-strong)' }"
        >
          <textarea
            v-model="draft"
            rows="2"
            class="w-full resize-none border-0 bg-transparent text-[13px] leading-6 outline-none placeholder:text-[var(--qd-text-disabled)]"
            :style="{ color: 'var(--qd-text-primary)' }"
            placeholder="问点什么，例如：按商品统计销售额前 5 名（Enter 发送，Shift+Enter 换行）"
            :disabled="!active || sending"
            @keydown="onComposerKeydown"
          />
          <div class="mt-1 flex items-center gap-3">
            <NSelect
              v-model:value="modelId"
              :options="modelOptions"
              size="tiny"
              class="w-[190px]"
              placeholder="选择模型"
            />
            <div class="flex items-center gap-1.5 text-[12px]" :style="{ color: 'var(--qd-text-tertiary)' }">
              <NSwitch v-model:value="contextFlag" size="small" />
              带上下文
            </div>
            <NTag size="small" :bordered="false">智能图表</NTag>
            <span class="text-[11px]" :style="{ color: 'var(--qd-text-disabled)' }">智能问答（未开放）</span>

            <div class="ml-auto flex items-center gap-2">
              <NButton v-if="sending" size="small" secondary @click="stopStreaming">
                <template #icon><PhStop :size="14" /></template>
                停止
              </NButton>
              <NButton v-else type="primary" size="small" :disabled="!canAsk" @click="send">
                <template #icon><PhArrowUp :size="15" /></template>
                发送
              </NButton>
            </div>
          </div>
        </div>
        <p v-if="!models.length" class="m-0 mt-2 text-[11px]" :style="{ color: 'var(--qd-warning)' }">
          没有可用模型：请先到「模型管理」新增一个并启用。
        </p>
      </footer>
    </section>

    <DataScopeDialog
      v-model:show="scopeDialog"
      :datasources="datasources"
      :default-model-id="modelId"
      @created="onCreated"
    />
  </div>
</template>

