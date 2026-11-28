<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

type Row = { id: string; title: string; depth: number; children: number }
const props = defineProps<{ rows: Row[]; selected: string | null }>()
const viewport = ref<HTMLElement>()
const top = ref(0)
const height = ref(600)
const rowHeight = 36
const overscan = 8
const start = computed(() => Math.max(0, Math.floor(top.value / rowHeight) - overscan))
const end = computed(() => Math.min(props.rows.length, Math.ceil((top.value + height.value) / rowHeight) + overscan))
const visible = computed(() => props.rows.slice(start.value, end.value))
let observer: ResizeObserver | undefined

// Keep search/selection reachable without mounting thousands of offscreen rows.
async function reveal(): Promise<void> {
  await nextTick()
  const element = viewport.value
  const index = props.rows.findIndex(row => row.id === props.selected)
  if (!element || index < 0) return
  const y = index * rowHeight
  if (y < element.scrollTop || y + rowHeight > element.scrollTop + height.value) {
    element.scrollTop = Math.max(0, y - height.value / 2)
    top.value = element.scrollTop
  }
}
watch(() => props.selected, reveal)
watch(() => props.rows, async () => {
  await nextTick()
  top.value = viewport.value?.scrollTop ?? 0
  void reveal()
})
onMounted(() => {
  observer = new ResizeObserver(([entry]) => { height.value = entry.contentRect.height })
  if (viewport.value) observer.observe(viewport.value)
  void reveal()
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <div ref="viewport" class="virtual-outline" @scroll="top = ($event.target as HTMLElement).scrollTop">
    <div :style="{ height: rows.length * rowHeight + 'px', position: 'relative' }">
      <div :style="{ position: 'absolute', top: start * rowHeight + 'px', width: '100%' }">
        <slot v-for="row in visible" :key="row.id" :row="row" />
      </div>
    </div>
  </div>
</template>
