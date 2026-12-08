<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { Edge, Node, Viewport } from '@xyflow/vue'

const props = defineProps<{
  direction?: 'right' | 'left' | 'down' | 'both'
  nodes: Node<{ colors: { background: string; color: string }; sourcePosition?: string }>[]
  edges: Edge[]
  viewport: Viewport
  size: { width: number; height: number }
  selection: ReadonlySet<string>
  highlighted: ReadonlySet<string>
}>()
const canvas = ref<HTMLCanvasElement>()
let frame = 0

// Far zoom uses one raster layer instead of mounting thousands of unreadable cards.
function paint(): void {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const element = canvas.value
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return
    const { width, height } = props.size
    const ratio = window.devicePixelRatio || 1
    element.width = Math.round(width * ratio)
    element.height = Math.round(height * ratio)
    ctx.scale(ratio, ratio)
    const { x, y, zoom } = props.viewport
    const points = new Map(props.nodes.map(node => [node.id, {
      sourcePosition: node.data.sourcePosition,
      x: node.position.x * zoom + x, y: node.position.y * zoom + y,
      w: Math.max(3, (node.width ?? 160) * zoom), h: Math.max(2, (node.height ?? 40) * zoom),
    }]))
    ctx.strokeStyle = '#8a94a755'
    ctx.lineWidth = 0.6
    ctx.beginPath()
    for (const edge of props.edges) {
      const a = points.get(edge.source), b = points.get(edge.target)
      if (!a || !b) continue
      if (Math.max(a.x + a.w, b.x + b.w) < 0 || Math.min(a.x, b.x) > width ||
        Math.max(a.y + a.h, b.y + b.h) < 0 || Math.min(a.y, b.y) > height) continue
      if (props.direction === 'down') {
        ctx.moveTo(a.x + a.w / 2, a.y + a.h)
        ctx.lineTo(b.x + b.w / 2, b.y)
      } else {
        const left = props.direction === 'left' || (props.direction === 'both' && (edge.sourceHandle === 'left' || a.sourcePosition === 'left'))
        ctx.moveTo(a.x + (left ? 0 : a.w), a.y + a.h / 2)
        ctx.lineTo(b.x + (left ? b.w : 0), b.y + b.h / 2)
      }
    }
    ctx.stroke()
    for (const node of props.nodes) {
      const p = points.get(node.id)!
      if (p.x + p.w < 0 || p.y + p.h < 0 || p.x > width || p.y > height) continue
      ctx.fillStyle = node.data.colors.background
      ctx.fillRect(p.x, p.y, p.w, p.h)
      ctx.strokeStyle = props.selection.has(node.id) ? '#7158d9' : props.highlighted.has(node.id) ? '#dc9e25' : node.data.colors.color
      ctx.lineWidth = props.selection.has(node.id) || props.highlighted.has(node.id) ? 2 : 0.5
      ctx.strokeRect(p.x, p.y, p.w, p.h)
    }
  })
}
watch(() => [props.nodes, props.edges, props.viewport, props.size, props.selection, props.highlighted], paint)
onMounted(paint)
onUnmounted(() => cancelAnimationFrame(frame))
</script>

<template>
  <canvas ref="canvas" class="graph-overview" aria-label="图谱全局概览" />
</template>

<style scoped>
.graph-overview { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
</style>
