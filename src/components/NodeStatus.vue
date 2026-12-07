<script setup lang="ts">
import { Check, CircleDashed, TriangleAlert, Flag } from '@lucide/vue'
import type { Item } from '../graph/model.ts'
import { statuses } from '../graph/appearance.ts'
defineProps<{ status: NonNullable<Item['status']> }>()
const emit = defineEmits<{ change: [status: NonNullable<Item['status']>] }>()
</script>

<template>
  <!-- Native checkboxes support keyboard toggling without selecting or dragging the node. -->
  <label v-if="status === 'todo' || status === 'done'" class="task-check nodrag nopan" :class="{ completed: status === 'done' }"
    :title="status === 'done' ? '标记为待办' : '标记为已完成'" @pointerdown.stop @click.stop @dblclick.stop @keydown.stop>
    <input type="checkbox" aria-label="完成待办" :checked="status === 'done'"
      @change="emit('change', ($event.target as HTMLInputElement).checked ? 'done' : 'todo')">
    <span class="task-check-box"><Check v-if="status === 'done'" :size="13" :stroke-width="2.8" /></span>
  </label>
  <span v-else class="status-emblem" :data-status="status" :title="statuses[status].label" :aria-label="statuses[status].label">
    <CircleDashed v-if="status === 'doing'" :size="16" />
    <TriangleAlert v-else-if="status === 'warning'" :size="16" />
    <Flag v-else :size="15" />
  </span>
</template>
