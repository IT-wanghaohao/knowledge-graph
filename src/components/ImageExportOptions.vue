<script setup lang="ts">
import { onUnmounted, ref, toRaw, watch } from 'vue'
import type { Graph } from '../graph/model.ts'
import type { ImageMetrics, ImageOptions } from '../graph/image.ts'
import { runTask } from '../graph/tasks.ts'

const props = defineProps<{ graph: Graph; root?: string; format: string; options: ImageOptions }>()
const emit = defineEmits<{ change: [options: ImageOptions] }>()
const metrics = ref<ImageMetrics>()
const error = ref('')
let job: AbortController | undefined
// Recompute dimensions off-thread and discard obsolete previews when scope changes.
watch(() => [props.graph, props.root, props.options], async () => {
  job?.abort()
  const current = new AbortController()
  job = current
  metrics.value = undefined
  error.value = ''
  try {
    const result = await runTask('measure', { graph: toRaw(props.graph), root: props.root, options: toRaw(props.options) }, current.signal)
    if (!current.signal.aborted) metrics.value = result
  } catch (cause) { if (!current.signal.aborted) error.value = cause instanceof Error ? cause.message : '无法计算图片尺寸' }
}, { immediate: true })
onUnmounted(() => job?.abort())
</script>

<template>
  <div class="export-options">
    <label>图片背景<select :value="options.background" @change="emit('change', { ...options, background: ($event.target as HTMLSelectElement).value as ImageOptions['background'] })"><option value="paper">柔和底色</option><option value="white">纯白</option><option value="transparent">透明</option></select></label>
    <label v-if="format === 'png'">清晰度<select :value="options.scale" @change="emit('change', { ...options, scale: Number(($event.target as HTMLSelectElement).value) })"><option :value="1">标准 · 1 倍</option><option :value="2">高清 · 2 倍</option><option :value="3">超清 · 3 倍</option></select></label>
    <div class="export-estimate" role="status">
      <template v-if="metrics">
        <strong>{{ metrics.count.toLocaleString() }} 个节点 · {{ format === 'png' ? metrics.pixelWidth : Math.ceil(metrics.width) }} × {{ format === 'png' ? metrics.pixelHeight : Math.ceil(metrics.height) }} px</strong>
        <p v-if="format === 'png' && metrics.reduced">为避免内存溢出，PNG 已自动缩小。需要看清全部文字时，请使用 SVG 或只导出选中的分支。</p>
        <p v-else>{{ format === 'svg' ? '矢量内容可放大查看，节点图片会嵌入文件。' : '后台生成图片，包含折叠节点及节点图片。' }}</p>
      </template>
      <span v-else>{{ error || '正在计算导出尺寸…' }}</span>
    </div>
  </div>
</template>
