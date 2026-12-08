<script setup lang="ts">
import { onMounted, onUnmounted, reactive, ref, toRefs } from 'vue'
import { ArrowLeftRight, Ellipsis, LayoutList, Network, Plus, Redo2, Undo2 } from '@lucide/vue'
import NodeToolbar from './NodeToolbar.vue'
import BatchSelectionBar from './BatchSelectionBar.vue'
import type { useEditor } from '../composables/useEditor.ts'
const props = defineProps<{ editor: ReturnType<typeof useEditor>; depth: number }>()
const { view, graph, branchSideNode, setBranchSide, browseLevel, active, selected, selection, item, tag, tags, add, arrange, batchTags, batchDelete, selectMany, changeItem, addParent } = toRefs(reactive(props.editor))
const toolbar = ref<HTMLElement>()
const more = ref<HTMLDetailsElement>()
const compact = ref(false)
const browse = ref<HTMLDetailsElement>()
// Observe available canvas width, which also changes when the inspector opens.
const observer = new ResizeObserver(entries => { compact.value = entries[0].contentRect.width < 600 })
function closeOutside(event: PointerEvent): void {
  if (!(event.target instanceof Node)) return
  for (const menu of [more.value, browse.value]) if (!menu?.contains(event.target)) menu?.removeAttribute('open')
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
            <button class="quiet-button" type="button" title="自动排版" @click="arrange()"><ArrowLeftRight :size="15" /> 排版</button>
            <details ref="browse" class="menu browse-menu" @keydown.esc.stop="browse?.removeAttribute('open')">
              <summary class="quiet-button" title="层级浏览与排版方向">层级</summary>
              <div class="menu-popover browse-panel">
                <span class="section-label">展开层级</span>
                <div class="level-buttons"><button v-for="level in [1, 2, 3, 4]" :key="level" type="button" @click="browseLevel(level)">{{ level }} 层</button></div>
                <button type="button" @click="browseLevel(0)">展开全部</button>
                <label>排版方向<select :value="graph.direction || 'right'" aria-label="排版方向" @change="arrange(($event.target as HTMLSelectElement).value as 'right' | 'left' | 'down' | 'both')"><option value="right">向右展开</option><option value="left">向左展开</option><option value="down">向下展开</option><option value="both">左右展开</option></select></label>
                <label v-if="graph.direction === 'both' && branchSideNode && selection.size === 1">一级分支方向<select :value="branchSideNode.side || 'auto'" aria-label="一级分支方向" @change="setBranchSide(($event.target as HTMLSelectElement).value as 'left' | 'right' | 'auto')"><option value="auto">自动分配</option><option value="left">左侧</option><option value="right">右侧</option></select></label>
                <small v-else-if="graph.direction === 'both'">选中根节点的直接子节点，可指定分支在左侧或右侧。</small>
                <small>切换方向会重新排版，可撤销。</small>
              </div>
            </details>
            <span class="title-divider" />
            <BatchSelectionBar v-if="selection.size > 1" :count="selection.size" @tags="batchTags" @delete="batchDelete" @clear="selectMany([])" />
            <NodeToolbar v-else-if="!compact" :item="item" :depth="depth" @change="item && changeItem(item.id, $event)"
              @add="add" @parent="addParent" />
          </div>
          <div class="canvas-tools-actions">
            <details ref="more" class="menu toolbar-more" @keydown.esc.stop="more?.removeAttribute('open')">
              <summary aria-label="更多操作" title="更多操作"><Ellipsis :size="19" /><span v-if="tag" class="filter-dot" aria-label="已启用标签筛选" /></summary>
              <div class="menu-popover toolbar-more-panel">
                <label class="tag-filter">按标签筛选<select v-model="tag" aria-label="按标签筛选"><option value="">所有标签</option><option v-for="label in tags" :key="label">{{ label }}</option></select></label>
                <NodeToolbar v-if="compact && selection.size <= 1" :item="item" :depth="depth" @change="item && changeItem(item.id, $event)" @add="add" @parent="addParent" />
              </div>
            </details>
          </div>
        </div>
</template>
