<script setup lang="ts">
import TaskListView from '../TaskListView.vue'
</script>

<template>
  <TaskListView
    type="1"
    title="数据同步"
    description="把数据从源端原样搬运到目标端：读表 → 字段映射 → 写入。需要派生、清洗、映射等加工请用同级的「数据加工」。执行记录见「任务实例」。"
    perm-prefix="dpp:integratioTask"
  />
</template>
