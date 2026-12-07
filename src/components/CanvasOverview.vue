<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { getNodesBounds } from '@xyflow/vue'
import type { Node, Viewport } from '@xyflow/vue'
const props = defineProps<{ nodes: Node[]; viewport: Viewport; size: { width: number; height: number } }>()
const emit = defineEmits<{ navigate: [point: { x: number; y: number }] }>()
const surface = ref<HTMLCanvasElement>()
const bounds = computed(() => getNodesBounds(props.nodes))
const scale = computed(() => Math.min(164 / Math.max(1, bounds.value.width), 104 / Math.max(1, bounds.value.height)))
let frame = 0

// A single bitmap replaces thousands of SVG minimap nodes; repaint at most once per frame.
function paint(): void {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const canvas = surface.value, ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = 180 * dpr; canvas.height = 120 * dpr
    ctx.scale(dpr, dpr)
    const b = bounds.value, k = scale.value
    ctx.fillStyle = '#a39ad1'
    for (const node of props.nodes) ctx.fillRect(8 + (node.position.x - b.x) * k, 8 + (node.position.y - b.y) * k, Math.max(1, (node.width ?? 0) * k), Math.max(1, (node.height ?? 0) * k))
    const { x, y, zoom } = props.viewport
    ctx.strokeStyle = '#6344b3'; ctx.lineWidth = 1.5
    ctx.strokeRect(8 + (-x / zoom - b.x) * k, 8 + (-y / zoom - b.y) * k, Math.max(3, props.size.width / zoom * k), Math.max(3, props.size.height / zoom * k))
  })
}
function navigate(event: MouseEvent): void {
  const box = surface.value!.getBoundingClientRect()
  emit('navigate', { x: (event.clientX - box.left - 8) / scale.value + bounds.value.x, y: (event.clientY - box.top - 8) / scale.value + bounds.value.y })
}
watch([() => props.nodes, () => props.viewport, () => props.size], paint)
onMounted(paint)
onUnmounted(() => cancelAnimationFrame(frame))
</script>

<template>
  <button class="canvas-overview" aria-label="小地图，点击定位；Enter 返回图谱中心" @click="($event.detail ? navigate($event) : emit('navigate', { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }))">
    <canvas ref="surface" width="180" height="120" />
  </button>
</template>
