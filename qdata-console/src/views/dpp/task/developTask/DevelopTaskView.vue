<script setup lang="ts">
import TaskListView from '../TaskListView.vue'
</script>

<template>
  <TaskListView
    type="3"
    title="数据开发任务"
    description="以 SQL 脚本为核心的数据处理任务，按调度周期性执行。后端任务类型枚举：1 离线集成 / 2 实时 / 3 数据开发 / 4 作业 —— 本页固定为 3。"
    perm-prefix="dpp:developTask"
    cat-code="A01"
  />
</template>
