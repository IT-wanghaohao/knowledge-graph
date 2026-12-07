<script setup lang="ts">
import { onMounted, onUnmounted, reactive, ref, toRefs } from 'vue'
import { ArrowLeftRight, Ellipsis, LayoutList, Network, Plus, Redo2, Search, Sparkles, Undo2 } from '@lucide/vue'
import NodeToolbar from './NodeToolbar.vue'
import BatchSelectionBar from './BatchSelectionBar.vue'
import type { useEditor } from '../composables/useEditor.ts'
const props = defineProps<{ editor: ReturnType<typeof useEditor>; depth: number }>()
const { view, active, selected, selection, item, tag, tags, add, arrange, batchTags, batchDelete, selectMany, changeItem, addParent, openCommands, openPanel } = toRefs(reactive(props.editor))
const toolbar = ref<HTMLElement>()
const more = ref<HTMLDetailsElement>()
const compact = ref(false)
// Observe available canvas width, which also changes when the inspector opens.
const observer = new ResizeObserver(entries => { compact.value = entries[0].contentRect.width < 600 })
function closeOutside(event: PointerEvent): void {
  if (event.target instanceof Node && !more.value?.contains(event.target)) more.value?.removeAttribute('open')
}
onMounted(() => { if (toolbar.value) observer.observe(toolbar.value); document.addEventListener('pointerdown', closeOutside) })
onUnmounted(() => { observer.disconnect(); document.removeEventListener('pointerdown', closeOutside) })
</script>
<template>
          <div ref="toolbar" class="canvas-tools" role="region" aria-label="画布工具栏">
          <div class="canvas-tools-main">
            <div class="tabs" aria-label="视图">
              <!-- Icon-only view switches retain hover hints and accessible names. -->
              <button type="button" title="图谱" aria-label="图谱" :class="{ active: view === 'canvas' }" :aria-pressed="view === 'canvas'" @click="view = 'canvas'"><Network :size="15" /></button>
              <button type="button" title="大纲" aria-label="大纲" :class="{ active: view === 'outline' }" :aria-pressed="view === 'outline'" @click="view = 'outline'"><LayoutList :size="16" /></button>
            </div>
            <span class="title-divider" />
            <button class="icon-button" type="button" aria-label="撤销" title="撤销" @click="active?.undo.undo()"><Undo2 :size="17" /></button>
            <button class="icon-button" type="button" aria-label="重做" title="重做" @click="active?.undo.redo()"><Redo2 :size="17" /></button>
            <!-- Keep toolbar labels compact; hover titles explain the full actions. -->
            <button class="quiet-button" type="button" title="添加节点" @click="add(selected ? 'child' : 'root')"><Plus :size="16" /> 节点</button>
            <button class="quiet-button" type="button" title="自动排版" @click="arrange"><ArrowLeftRight :size="15" /> 排版</button>
            <span class="title-divider" />
            <BatchSelectionBar v-if="selection.size > 1" :count="selection.size" @tags="batchTags" @delete="batchDelete" @clear="selectMany([])" />
            <NodeToolbar v-else-if="!compact" :item="item" :depth="depth" @change="item && changeItem(item.id, $event)"
              @add="add" @parent="addParent" />
          </div>
          <div class="canvas-tools-actions">
            <button class="quiet-button" type="button" title="搜索（Ctrl / ⌘ + K）" @click="openCommands()"><Search :size="17" /><span>搜索</span></button>
            <details ref="more" class="menu toolbar-more" @keydown.esc.stop="more?.removeAttribute('open')">
              <summary aria-label="更多操作" title="更多操作"><Ellipsis :size="19" /><span v-if="tag" class="filter-dot" aria-label="已启用标签筛选" /></summary>
              <div class="menu-popover toolbar-more-panel">
                <button type="button" @click="more?.removeAttribute('open'); openPanel('ai')"><Sparkles :size="15" /> AI 整理</button>
                <label class="tag-filter">按标签筛选<select v-model="tag" aria-label="按标签筛选"><option value="">所有标签</option><option v-for="label in tags" :key="label">{{ label }}</option></select></label>
                <NodeToolbar v-if="compact && selection.size <= 1" :item="item" :depth="depth" @change="item && changeItem(item.id, $event)" @add="add" @parent="addParent" />
              </div>
            </details>
          </div>
        </div>
</template>
