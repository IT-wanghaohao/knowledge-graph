<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { Search, X } from '@lucide/vue'
import type { useEditor } from '../composables/useEditor.ts'
import { dismissDialog } from '../composables/dialogMotion.ts'
import { searchKnowledge } from '../graph/knowledge.ts'
const props = defineProps<{ editor: ReturnType<typeof useEditor> }>()
const dialog = ref<HTMLDialogElement>()
const input = ref<HTMLInputElement>()
const query = ref('')
const cursor = ref(0)
const editor = props.editor
function close(): Promise<void> { return dismissDialog(dialog.value, () => { editor.commandOpen.value = false }) }
// Commands and indexed placements share keyboard navigation and a single search field.
const commands = [
  { title: '打开设置', hint: 'Ctrl / ⌘ + ,', run: () => editor.openPanel('help') },
  { title: '新建图谱', hint: '创建空白图谱', run: () => editor.openPanel('new') },
  { title: '导入图谱', hint: 'JSON / Markdown', run: () => editor.openPanel('import') },
  { title: '导出图谱', hint: 'JSON / Markdown / PNG', run: () => editor.openPanel('export') },
  { title: '自动排版', hint: '整理当前图谱布局', run: () => editor.arrange() },
  { title: '版本历史', hint: '查看与恢复历史版本', run: () => editor.openPanel('history') },
  { title: '切换大纲 / 图谱', hint: '切换阅读方式', run: () => { editor.view.value = editor.view.value === 'canvas' ? 'outline' : 'canvas' } },
]
const results = computed(() => {
  const term = query.value.trim().toLocaleLowerCase()
  const actions = editor.commandMode.value === 'search' ? [] : commands.filter(command => !term || command.title.includes(term)).map(command => ({ ...command, key: command.title, type: '命令' }))
  const graphs = editor.library.value.filter(graph => !term || graph.title.toLocaleLowerCase().includes(term)).map(graph => ({ key: graph.id, title: graph.title, hint: '打开图谱', type: '图谱', run: () => editor.openGraph(graph.id) }))
  const nodes = searchKnowledge(editor.knowledge.graphs.value, term).map(node => ({ key: node.graphId + ':' + node.nodeId, title: node.title, hint: [node.graphTitle, node.path, node.note, node.tags.map(tag => '#' + tag).join(' ')].filter(Boolean).join(' / '), type: '节点', run: () => editor.jumpKnowledge(node) }))
  return [...actions, ...graphs, ...nodes]
})
const visible = computed(() => results.value.slice(0, 100))
watch(query, () => { cursor.value = 0 })
watch(visible, () => { cursor.value = Math.min(cursor.value, Math.max(0, visible.value.length - 1)) })
async function step(delta: number): Promise<void> {
  if (!visible.value.length) return
  cursor.value = (cursor.value + delta + visible.value.length) % visible.value.length
  await nextTick()
  dialog.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
}
async function run(index: number): Promise<void> {
  const result = visible.value[index]
  if (!result) return
  await close()
  await nextTick()
  try { await result.run() } catch (error) { editor.notify(editor.report(error)) }
}
onMounted(() => { dialog.value?.showModal(); input.value?.focus() })
</script>
<template>
  <dialog ref="dialog" class="command-palette" aria-label="全局搜索与命令" @close="close" @cancel.prevent="close" @click="($event.target === dialog) && close()">
    <div class="command-input"><Search :size="21" /><input ref="input" v-model="query" aria-label="搜索全部图谱与命令" placeholder="搜索标题、备注、标签，或输入命令…" role="combobox" aria-controls="command-results" aria-expanded="true" :aria-activedescendant="visible.length ? 'command-' + cursor : undefined" @keydown.down.prevent="step(1)" @keydown.up.prevent="step(-1)" @keydown.enter.prevent="run(cursor)"><button class="icon-button" aria-label="关闭搜索" @click="close"><X :size="18" /></button></div>
    <div class="command-status" role="status">{{ editor.knowledge.loading.value ? '正在搜索全部图谱…' : editor.knowledge.error.value || `${results.length} 个结果` }}</div>
    <div id="command-results" class="command-results" role="listbox" aria-label="搜索结果">
      <button v-for="(result, index) in visible" :id="'command-' + index" :key="result.key" role="option" :aria-selected="index === cursor" @mousemove="cursor = index" @click="run(index)"><span class="command-type">{{ result.type }}</span><span><strong>{{ result.title }}</strong><small>{{ result.hint }}</small></span></button>
      <p v-if="!visible.length">没有匹配结果，试试其他关键词</p>
    </div>
    <footer>↑ ↓ 选择 · Enter 打开 · Esc 关闭<span v-if="results.length > 100"> · 显示前 100 项，请缩小搜索范围</span></footer>
  </dialog>
</template>
