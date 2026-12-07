<script setup lang="ts">
import { ListPlus, CornerDownRight, CornerUpLeft } from '@lucide/vue'
import type { Item } from '../graph/model.ts'
import NodeAppearance from './NodeAppearance.vue'
defineProps<{ item?: Item; depth: number }>()
const emit = defineEmits<{
  change: [changes: Partial<Omit<Item, 'id'>>]
  add: [kind: 'child' | 'sibling']
  parent: []
}>()
</script>

<template>
  <!-- Outside the viewport transform: these actions stay visible while panning and zooming. -->
  <div class="node-toolbar" role="region" aria-label="节点工具栏">
    <div class="node-structure" role="group" aria-label="节点层级">
      <button class="quiet-button" type="button" :disabled="!item" title="新增同级节点 · Enter" @click="emit('add', 'sibling')"><ListPlus :size="17" />同级</button>
      <button class="quiet-button" type="button" :disabled="!item" title="新增子级节点 · Tab" @click="emit('add', 'child')"><CornerDownRight :size="17" />子级</button>
      <button class="quiet-button" type="button" :disabled="!item" title="插入父级节点 · Shift + Tab" @click="emit('parent')"><CornerUpLeft :size="17" />父级</button>
    </div>
    <span class="title-divider" />
    <fieldset :disabled="!item" class="appearance-fieldset">
      <NodeAppearance :item="item ?? { id: '', title: '', note: '', url: '', tags: [] }" :depth="depth" @change="emit('change', $event)" />
    </fieldset>
    <!-- <span v-if="!item" class="toolbar-hint">选择节点后编辑</span> -->
  </div>
</template>
