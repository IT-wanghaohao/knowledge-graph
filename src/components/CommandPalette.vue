<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { Search, X } from '@lucide/vue'
import type { useEditor } from '../composables/useEditor.ts'
import { dismissDialog } from '../composables/dialogMotion.ts'
import { searchKnowledgePage } from '../graph/knowledge.ts'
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
  { title: '导出图谱', hint: 'JSON / Markdown / PNG / SVG', run: () => editor.openPanel('export') },
  { title: '自动排版', hint: '整理当前图谱布局', run: () => editor.arrange() },
  { title: '版本历史', hint: '查看与恢复历史版本', run: () => editor.openPanel('history') },
  { title: '切换大纲 / 图谱', hint: '切换阅读方式', run: () => { editor.view.value = editor.view.value === 'canvas' ? 'outline' : 'canvas' } },
]
// Search live edits first; other-library results exclude the current graph to avoid duplicates.
// Independent display budgets ensure large node matches never hide commands.
const results = computed(() => {
  const term = query.value.trim().toLocaleLowerCase()
  const current = searchKnowledgePage([editor.graph.value], term, 100)
  const others = editor.knowledge.graphs.value.filter(graph => graph.id !== editor.graph.value.id)
  const graphs = editor.library.value.filter(graph => graph.id !== editor.graph.value.id && (!term || graph.title.toLocaleLowerCase().includes(term)))
  const global = searchKnowledgePage(others, term, Math.max(0, 100 - graphs.length))
  const nodes = (page: ReturnType<typeof searchKnowledgePage>) => page.results.map(node => ({ key: node.graphId + ':' + node.nodeId, title: node.title, hint: [node.graphTitle, node.path, node.note, node.tags.map(tag => '#' + tag).join(' ')].filter(Boolean).join(' / '), type: '节点', run: () => editor.jumpKnowledge(node) }))
  const actions = commands.filter(command => !term || command.title.includes(term)).map(command => ({ ...command, key: command.title, type: '命令' }))
  let offset = 0
  return [
    { title: '当前图谱', total: current.total, entries: nodes(current) },
    { title: '全部图谱', total: graphs.length + global.total, entries: [...graphs.slice(0, 100).map(graph => ({ key: graph.id, title: graph.title, hint: '打开图谱', type: '图谱', run: () => editor.openGraph(graph.id) })), ...nodes(global)] },
    { title: '命令', total: actions.length, entries: actions },
  ].map(group => ({ ...group, entries: group.entries.map(entry => ({ ...entry, index: offset++ })) }))
})
const visible = computed(() => results.value.flatMap(group => group.entries))
const total = computed(() => results.value.reduce((sum, group) => sum + group.total, 0))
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
onMounted(() => { dialog.value?.showModal(); input.value?.focus(); void editor.knowledge.refresh() })
</script>
<template>
  <dialog ref="dialog" class="command-palette" aria-label="搜索" @close="close" @cancel.prevent="close" @click="($event.target === dialog) && close()">
    <div class="command-input"><Search :size="21" /><input ref="input" v-model="query" aria-label="搜索关键词" placeholder="搜索所有图谱、节点或命令…" role="combobox" aria-controls="command-results" aria-expanded="true" :aria-activedescendant="visible.length ? 'command-' + cursor : undefined" @keydown.down.prevent="step(1)" @keydown.up.prevent="step(-1)" @keydown.enter.prevent="!$event.isComposing && run(cursor)"><button class="icon-button" aria-label="关闭搜索" @click="close"><X :size="18" /></button></div>
    <div class="command-status" role="status">{{ editor.knowledge.loading.value ? '正在搜索全部图谱…' : (editor.knowledge.error.value) || `${total} 个结果` }}</div>
    <div id="command-results" class="command-results" role="listbox" aria-label="搜索结果">
      <div v-for="group in results" :key="group.title" class="command-group" role="group" :aria-label="group.title">
        <div class="command-group-title">{{ group.title }}<span>{{ group.total }}<template v-if="group.total > group.entries.length"> · 显示前 {{ group.entries.length }} 项</template></span></div>
        <button v-for="result in group.entries" :id="'command-' + result.index" :key="result.key" role="option" :aria-selected="result.index === cursor" @mousemove="cursor = result.index" @click="run(result.index)"><span class="command-type">{{ result.type }}</span><span><strong>{{ result.title }}</strong><small>{{ result.hint }}</small></span></button>
        <p v-if="!group.entries.length">{{ !query.trim() && group.title === '当前图谱' ? '输入关键词搜索当前图谱' : '暂无匹配结果' }}</p>
      </div>
    </div>
    <footer>↑ ↓ 选择 · Enter 打开 · Esc 关闭<span v-if="total > visible.length"> · 结果较多，请输入更具体的关键词</span></footer>
  </dialog>
</template>
