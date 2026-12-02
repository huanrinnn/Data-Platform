<script setup lang="ts">
import { ref } from 'vue'
import { NButton, NCard, NTag } from 'naive-ui'
import { PhArrowSquareOut, PhInfo } from '@phosphor-icons/vue'
import PageHeader from '@/components/PageHeader.vue'

/**
 * 系统接口（Swagger）
 * The api-inventory has NO backend controller for this page — it only renders the
 * Springdoc UI. Note that the root pom has the springfox starter commented out, so
 * the UI may be absent on this deployment; the page therefore explains the state
 * instead of showing a blank frame.
 */
const base = import.meta.env.VITE_API_BASE || '/api'
const uiUrl = `${base}/swagger-ui/index.html`
const docsUrl = `${base}/v3/api-docs`
const loaded = ref(true)
</script>

<template>
  <div class="qd-page">
    <PageHeader title="系统接口" description="后端 OpenAPI 文档。该页面不自带业务接口，仅嵌入服务端生成的接口文档。">
      <template #actions>
        <NButton secondary tag="a" :href="uiUrl" target="_blank" rel="noreferrer">
          <template #icon><PhArrowSquareOut :size="16" /></template>
          新窗口打开
        </NButton>
      </template>
    </PageHeader>

    <div
      class="flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]"
      :style="{ background: 'var(--qd-info-bg)', color: 'var(--qd-info)' }"
    >
      <PhInfo :size="16" class="mt-0.5 shrink-0" />
      <div>
        文档地址 <span class="qd-mono">{{ uiUrl }}</span> 与 <span class="qd-mono">{{ docsUrl }}</span>
        由后端提供。若下方为空白，说明本次部署未启用 Springdoc/Swagger（根
        <span class="qd-mono">pom.xml</span> 中 springfox 依赖处于注释状态），需在服务端开启后才有内容。
      </div>
    </div>

    <NCard size="small" class="min-h-0 flex-1 overflow-hidden">
      <template #header>
        <div class="flex items-center gap-2 text-[13px] font-semibold">
          OpenAPI UI
          <NTag size="small" :bordered="false">{{ uiUrl }}</NTag>
        </div>
      </template>
      <iframe
        :src="uiUrl"
        class="h-[calc(100vh-320px)] w-full rounded-md border-0"
        :style="{ background: 'var(--qd-bg-sunken)' }"
        title="接口文档"
        @error="loaded = false"
      />
    </NCard>
  </div>
</template>
