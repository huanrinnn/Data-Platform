<script setup lang="ts">
import { onMounted } from 'vue'
import { useMessage } from 'naive-ui'
import { registerFeedback } from '@/api/feedback'

// Wire the axios layer to Naive UI's message API exactly once, from inside the
// provider tree, so request errors render as toasts without a second app instance.
const message = useMessage()
registerFeedback(message)
</script>

<template>
  <RouterView />
</template>
