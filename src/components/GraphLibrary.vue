<script setup lang="ts">
import { GripVertical, Network, Trash2 } from '@lucide/vue'
import { ref } from 'vue'
import type { LibraryEntry } from '../graph/library.ts'

const props = defineProps<{ entries: LibraryEntry[]; activeId: string }>()
const emit = defineEmits<{
  open: [id: string]
  remove: [id: string]
  reorder: [id: string, targetId: string, after: boolean]
}>()
const dragging = ref<string>()
const destination = ref<{ id: string; after: boolean }>()

function clearDrag(): void {
  dragging.value = undefined
  destination.value = undefined
}

function startDrag(event: DragEvent, id: string): void {
  if (!event.dataTransfer) return
  dragging.value = id
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', id)
}

/** The row midpoint selects an insertion edge; external drags never reorder the library. */
function dragOver(event: DragEvent, id: string): void {
  if (!dragging.value) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  destination.value = id === dragging.value ? undefined : { id, after: event.clientY > bounds.top + bounds.height / 2 }
}

function drop(event: DragEvent): void {
  if (!dragging.value) return
  event.preventDefault()
  if (destination.value) emit('reorder', dragging.value, destination.value.id, destination.value.after)
  clearDrag()
}

/** Provide a keyboard alternative without changing which graph is open. */
function moveByKeyboard(event: KeyboardEvent, id: string): void {
  if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
  event.preventDefault()
  const after = event.key === 'ArrowDown'
  const index = props.entries.findIndex(entry => entry.id === id)
  const target = props.entries[index + (after ? 1 : -1)]
  if (target) emit('reorder', id, target.id, after)
}
</script>

<template>
  <TransitionGroup name="library-order" tag="nav" class="library" aria-label="我的图谱"
    @dragleave="destination = undefined" @dragend="clearDrag">
    <div v-for="entry in entries" :key="entry.id" class="library-row"
      :class="{ current: entry.id === activeId, dragging: dragging === entry.id,
        'drop-before': destination?.id === entry.id && !destination.after,
        'drop-after': destination?.id === entry.id && destination.after }"
      @dragover="dragOver($event, entry.id)" @drop="drop">
      <button class="library-open" type="button" draggable="true"
      :class="{ current: entry.id === activeId }"
      :aria-current="entry.id === activeId ? 'page' : undefined"
      title="点击打开，拖拽排序；Alt + ↑ / ↓ 调整顺序" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
      @click="emit('open', entry.id)" @keydown="moveByKeyboard($event, entry.id)"
      @dragstart="startDrag($event, entry.id)">
      <Network :size="17" aria-hidden="true" /><span>{{ entry.title }}</span>
      <GripVertical class="library-grip" :size="14" aria-hidden="true" />
      </button>
      <button class="library-delete" type="button" :aria-label="'删除图谱：' + entry.title" title="删除图谱"
        @click="$emit('remove', entry.id)"><Trash2 :size="14" aria-hidden="true" /></button>
    </div>
  </TransitionGroup>
</template>

<style scoped>
/* Keep selection styling independent of drag feedback; only the insertion edge is highlighted. */
.library-row { display: flex; align-items: center; position: relative; min-width: 0; border-radius: 8px; }
.library .library-open { flex: 1; min-width: 0; transition: padding-right 160ms ease; }
/* Overlay deletion so the row fills the sidebar; make room only while its action is visible. */
.library .library-delete { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); padding: 7px; opacity: 0; pointer-events: none; transition: opacity 160ms ease; }
.library-row:hover .library-open, .library-row:focus-within .library-open { padding-right: 40px; }
.library-row:hover .library-delete, .library-row:focus-within .library-delete { opacity: .65; pointer-events: auto; }
.library .library-delete:hover, .library .library-delete:focus-visible { opacity: 1; color: #b63242; background: #fff0f1; }
.library button span { flex: 1; min-width: 0; white-space: nowrap; }
.library-open > svg { flex-shrink: 0; }
.library-grip { opacity: .35; cursor: grab; }
.library button:hover .library-grip, .library button:focus-visible .library-grip { opacity: 1; }
.library-row.dragging { opacity: .45; cursor: grabbing; }
.library-row.drop-before::before, .library-row.drop-after::after { content: ''; position: absolute; left: 0; right: 0; height: 2px; background: var(--purple); pointer-events: none; z-index: 1; }
.library-row.drop-before::before { top: 0; }
.library-row.drop-after::after { bottom: 0; }
.library-order-move { transition: transform 180ms ease; }
@media (hover: none) {
  .library .library-open { padding-right: 40px; }
  .library .library-delete { opacity: .65; pointer-events: auto; }
}
@media (prefers-reduced-motion: reduce) {
  .library-order-move, .library .library-open, .library .library-delete { transition: none; }
}
</style>
