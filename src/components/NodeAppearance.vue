<script setup lang="ts">
import { computed } from 'vue'
import { PaintBucket, Type, RotateCcw } from '@lucide/vue'
import type { Item } from '../graph/model.ts'
import { nodeColors, nodeIcons, statuses } from '../graph/appearance.ts'
const props = defineProps<{ item: Item; depth: number }>()
const emit = defineEmits<{ change: [changes: Partial<Omit<Item, 'id'>>] }>()
const colors = computed(() => nodeColors(props.item, props.depth))
</script>

<template>
  <!-- Compact appearance controls share the fixed toolbar with structural commands. -->
  <div class="node-appearance" role="group" aria-label="节点外观">
    <label class="toolbar-color" title="节点颜色"><PaintBucket :size="16" /><span>节点</span>
      <input aria-label="节点颜色" type="color" :value="colors.background" @change="emit('change', { background: ($event.target as HTMLInputElement).value })"></label>
    <label class="toolbar-color" title="文字颜色"><Type :size="16" /><span>文字</span>
      <input aria-label="文字颜色" type="color" :value="colors.color" @change="emit('change', { textColor: ($event.target as HTMLInputElement).value })"></label>
    <button class="icon-button" type="button" aria-label="恢复层级默认配色" title="恢复层级默认配色" @click="emit('change', { background: undefined, textColor: undefined })"><RotateCcw :size="15" /></button>
    <select class="toolbar-select" aria-label="头部图标" :value="item.icon ?? ''" @change="emit('change', { icon: ($event.target as HTMLSelectElement).value || undefined })">
      <option value="">图标 · 无</option><option v-for="icon in nodeIcons" :key="icon" :value="icon">{{ icon }}</option>
    </select>
    <select class="toolbar-select" aria-label="节点状态" :value="item.status ?? ''" @change="emit('change', { status: (($event.target as HTMLSelectElement).value || undefined) as Item['status'] })">
      <option value="">状态 · 无</option><option v-for="(status, key) in statuses" :key="key" :value="key">{{ status.label }}</option>
    </select>
  </div>
</template>
