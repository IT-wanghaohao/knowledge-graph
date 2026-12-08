import { readBackup } from '../graph/backup.ts'
import { readView, saveView } from '../graph/viewState.ts'
import { cancelDialogClose, dismissDialog } from './dialogMotion.ts'
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, toRaw, watch } from 'vue'
import GraphCanvas from '../components/GraphCanvas.vue'
import type { Drop } from '../components/GraphCanvas.vue'
import {
  addNode, arrangeGraph, copyGraphInto, deleteBranch, deleteNode, duplicateBranch, insertOnEdge,
  insertParentNode, moveBranchPosition, moveNode, moveSibling,
} from '../graph/edit.ts'
import {
  copyClipboardData, encodeBranch, pasteClipboard, readBrowserClipboard, readClipboardData, writeBrowserClipboard,
} from '../graph/clipboard.ts'
import type { BranchClipboard } from '../graph/clipboard.ts'
import { exportMarkdown, importMarkdown } from '../graph/formats.ts'
import { generateOutline } from '../graph/outline.ts'
import { saveVersion } from '../graph/history.ts'
import { runTask } from '../graph/tasks.ts'
import type { ImageOptions } from '../graph/image.ts'
import { fromTemplate } from '../graph/templates.ts'
import { childrenOf, countDescendants, indexChildren, subtreeIds } from '../graph/model.ts'
import type { Graph, Item, LayoutDirection } from '../graph/model.ts'
import { useKnowledgeIndex } from './useKnowledgeIndex.ts'
import { incomingLinks, selectionRoots } from '../graph/knowledge.ts'
import type { KnowledgeResult } from '../graph/knowledge.ts'
import { useWorkspace } from '../graph/workspace.ts'

/** Coordinates editing commands and workspace state independently of the application shell. */
export function useEditor() {
  type Panel = 'new' | 'rename' | 'import' | 'export' | 'history' | 'relation' | 'link' | 'help' | 'ai' | 'workspace' | 'deleteGraph'
  const workspace = useWorkspace()
  const { active, graph, library, versions, loading, saveState, storageIssue } = workspace
  const restoring = ref(false)
  const backingUp = ref(false)
  const restorePreview = shallowRef<Graph[]>([])
  const restoreSummary = computed(() => restorePreview.value.map(graph => ({ id: graph.id, title: graph.title, nodes: Object.keys(graph.nodes).length, edges: Object.keys(graph.edges).length })))
  /** Only confirmation writes the validated preview into the workspace. */
  async function confirmRestore(): Promise<void> {
    if (restoring.value || !restorePreview.value.length) return
    restoring.value = true
    const pending = restorePreview.value
    restorePreview.value = []
    try { await workspace.restore(pending); notify('工作区已恢复为副本，原有图谱保留') }
    catch (error) { notify('恢复未完成：' + report(error) + '。已恢复的图谱会保留。') }
    finally { restoring.value = false }
  }
  async function trashAction(id: string, permanent = false): Promise<void> {
    if (busy.value) return
    busy.value = true
    try {
      if (permanent) await workspace.purge(id)
      else workspace.recover(id)
      notify(permanent ? '图谱已彻底删除' : '图谱已恢复')
    } catch (error) { issue.value = report(error) }
    finally { busy.value = false }
  }
  const deleteTarget = ref<{ id: string; title: string }>()

  function requestDeleteGraph(id: string): void {
    const entry = library.value.find(entry => entry.id === id)
    if (!entry) return
    deleteTarget.value = { id, title: entry.title }
    openPanel('deleteGraph')
  }

  /** Back up every graph together so references survive moving to another browser. */
  async function backupWorkspace(): Promise<void> {
    if (backingUp.value || restoring.value) return
    backingUp.value = true
    try {
      const url = URL.createObjectURL(await workspace.backup())
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = '知枝工作区备份.json'
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (error) { notify(report(error)) }
    finally { backingUp.value = false }
  }

  async function restoreWorkspace(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file || restoring.value || backingUp.value) return
    restoring.value = true
    try {
      restorePreview.value = []
      restorePreview.value = readBackup(await file.text())
    } catch (error) { notify('备份读取失败：' + report(error)) }
    finally { restoring.value = false; input.value = '' }
  }
  const selected = ref<string | null>(null)
  const selection = shallowRef(new Set<string>())
  const knowledge = useKnowledgeIndex(workspace)
  const commandOpen = ref(false)
  const backlinks = computed(() => selected.value ? incomingLinks(knowledge.graphs.value, graph.value, selected.value) : [])
  watch(selected, id => { selection.value = new Set(id ? [id] : []) }, { flush: 'sync' })
  watch(selected, () => { if (selected.value) void knowledge.refresh() })

  function openCommands(): void {
    commandOpen.value = true
    closeNodeMenu()
  }

  async function jumpKnowledge(result: Pick<KnowledgeResult, 'graphId' | 'nodeId'>): Promise<void> {
    commandOpen.value = false
    try {
      if (result.graphId !== graph.value.id) await workspace.open(result.graphId)
      view.value = 'canvas'
      await nextTick()
      await reveal(result.nodeId)
    } catch (error) { notify(report(error)) }
  }

  function selectMany(ids: string[]): void {
    const valid = ids.filter(id => graph.value.nodes[id])
    selected.value = valid[0] ?? null
    selection.value = new Set(valid)
  }

  /** Commit a group move once; descendants inherit exactly one root translation. */
  function moveMany(moves: { id: string; from: { x: number; y: number }; position: { x: number; y: number } }[]): void {
    active.value?.edit(draft => {
      for (const move of moves) if (draft.nodes[move.id]) moveBranchPosition(draft, move.id, move.from, move.position)
    })
  }

  function batchTags(text: string): void {
    const additions = text.split(/[,，]/).map(tag => tag.trim()).filter(Boolean)
    if (!additions.length) return
    active.value?.edit(draft => {
      for (const id of selection.value) {
        const item = draft.items[draft.nodes[id]?.itemId]
        if (item) item.tags = [...new Set([...item.tags, ...additions])]
      }
    })
    notify('已为选中节点添加标签')
  }

  function batchDelete(branches: boolean): void {
    if (!selection.value.size) return
    if (!window.confirm(branches ? '删除选中节点及其全部后代？' : '只删除选中节点，保留未选中的子节点？')) return
    active.value?.edit(draft => {
      const ids = branches ? selectionRoots(draft, selection.value) : [...selection.value]
      for (const id of ids) if (draft.nodes[id]) {
        if (branches) deleteBranch(draft, id)
        else deleteNode(draft, id)
      }
    })
    selectMany([])
  }
  const focus = ref<string | null>(null)
  const folded = shallowRef(new Set<string>())
  const descendantCounts = computed(() => countDescendants(graph.value))
  const view = ref<'canvas' | 'outline'>('canvas')
  const showLibrary = ref(true)
  const tag = ref('')
  const linking = ref<string | null>(null)
  const message = ref('')
  const canvas = ref<InstanceType<typeof GraphCanvas>>()
  const nodeMenu = shallowRef<{ x: number; y: number }>()
  const nodeMenuElement = ref<HTMLElement>()
  let messageTimer: ReturnType<typeof setTimeout> | undefined

  const panel = ref<Panel>()
  const dialog = ref<HTMLDialogElement>()
  const value = ref('')
  const format = ref<'json' | 'md' | 'png' | 'svg'>('json')
  const scope = ref<'graph' | 'branch'>('graph')
  const relationId = ref('')
  const linkGraph = ref('')
  const linkNode = ref('')
  const linkOptions = shallowRef<{ id: string; title: string }[]>([])
  const versionId = ref('')
  const restoreId = ref('')
  const aiPreview = shallowRef<Graph>()
  const model = ref('')
  const busy = ref(false)
  const templateId = ref('blank')
  const imageOptions = ref<ImageOptions>({ scale: 2, background: 'paper' })
  const taskLabel = ref('')
  let task: AbortController | undefined
  function cancelTask(): void { task?.abort() }
  onUnmounted(cancelTask)
  const issue = ref('')

  const selectedNode = computed(() => selected.value ? graph.value.nodes[selected.value] : undefined)
  const item = computed(() => selectedNode.value ? graph.value.items[selectedNode.value.itemId] : undefined)
  const tags = computed(() => [...new Set(Object.values(graph.value.items).flatMap((entry) => entry.tags))].sort())
  const aliases = computed(() => Object.values(graph.value.nodes).filter((node) => node.itemId === item.value?.id).length)
  const selectedVersion = computed(() => versions.value.find((version) => version.id === versionId.value))

  function outlineOf(source: Graph, collapsed: ReadonlySet<string> = new Set(), root?: string) {
    const children = indexChildren(source)
    const roots = root && source.nodes[root] ? [source.nodes[root]] : (children.get(null) ?? [])
    const stack = roots.map((node) => ({ node, depth: 0 })).reverse()
    const rows: { id: string; title: string; depth: number; children: number }[] = []
    while (stack.length) {
      const { node, depth } = stack.pop()!
      const descendants = children.get(node.id) ?? []
      rows.push({ id: node.id, title: source.items[node.itemId].title, depth, children: descendants.length })
      if (!collapsed.has(node.id)) {
        for (let i = descendants.length - 1; i >= 0; i--) stack.push({ node: descendants[i], depth: depth + 1 })
      }
    }
    return rows
  }

  const allRows = computed(() => outlineOf(graph.value))
  const outline = computed(() => outlineOf(graph.value, folded.value, focus.value ?? undefined))
  const matches = computed(() => {
    if (!tag.value) return []
    return allRows.value.filter(({ id }) => {
      const source = graph.value.items[graph.value.nodes[id].itemId]
      return source.tags.includes(tag.value)
    })
  })
  const highlighted = computed(() => new Set(matches.value.map((node) => node.id)))

  // Keep ancestors when filtering so the result still has its context.
  const visibleGraph = computed(() => {
    if (!tag.value) return graph.value
    const keep = new Set<string>()
    for (const { id } of matches.value) {
      for (let current: string | null = id; current !== null && !keep.has(current); current = graph.value.nodes[current].parentId) {
        keep.add(current)
      }
    }
    return { ...graph.value, nodes: Object.fromEntries(Object.entries(graph.value.nodes).filter(([id]) => keep.has(id))) }
  })
  const related = computed(() => Object.values(graph.value.edges).flatMap((relation) => {
    const nodeId = relation.source === selected.value ? relation.target : relation.target === selected.value ? relation.source : undefined
    return nodeId ? [{ relation, nodeId, title: graph.value.items[graph.value.nodes[nodeId].itemId].title }] : []
  }))

  function notify(text: string): void {
    message.value = text
    clearTimeout(messageTimer)
    messageTimer = setTimeout(() => { message.value = '' }, 3600)
  }

  function report(error: unknown): string {
    return error instanceof Error ? error.message : '操作失败，请重试'
  }

  let viewGraphId = ''
  watch(active, () => {
    viewGraphId = ''
    const saved = readView(graph.value.id)
    // A new view starts at the root; an explicitly cleared selection stays cleared.
    selected.value = saved.selected === undefined ? childrenOf(graph.value, null)[0]?.id ?? null
      : saved.selected && graph.value.nodes[saved.selected] ? saved.selected : null
    selection.value = new Set(selected.value ? [selected.value] : [])
    focus.value = saved.focus && graph.value.nodes[saved.focus] ? saved.focus : null
    folded.value = new Set(Array.isArray(saved.folded) ? saved.folded.filter(id => graph.value.nodes[id]) : [])
    view.value = saved.view === 'outline' ? 'outline' : 'canvas'
    viewGraphId = graph.value.id
    linking.value = null
    tag.value = ''
    closeNodeMenu()
  })
  watch([selected, folded, focus, view], () => {
    if (viewGraphId === graph.value.id) saveView(viewGraphId, { selected: selected.value, folded: [...folded.value], focus: focus.value, view: view.value })
  }, { flush: 'post' })
  watch(graph, (current) => {
    selection.value = new Set([...selection.value].filter(id => current.nodes[id]))
    if (selected.value && !current.nodes[selected.value]) selected.value = null
    if (focus.value && !current.nodes[focus.value]) focus.value = null
  })

  onMounted(async () => {
    try {
      await workspace.start()
    } catch (error) { notify(report(error)) }
    window.addEventListener('keydown', shortcuts)
    window.addEventListener('copy', copyOrCutEvent)
    window.addEventListener('cut', copyOrCutEvent)
    window.addEventListener('paste', pasteEvent)
    window.addEventListener('pointerdown', closeNodeMenu)
  })
  onUnmounted(() => {
    window.removeEventListener('keydown', shortcuts)
    window.removeEventListener('copy', copyOrCutEvent)
    window.removeEventListener('cut', copyOrCutEvent)
    window.removeEventListener('paste', pasteEvent)
    window.removeEventListener('pointerdown', closeNodeMenu)
    clearTimeout(messageTimer)
  })

  function select(id: string | null, additive = false): void {
    if (additive && id) {
      const next = new Set(selection.value)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      selectMany([...next])
      return
    }
    selection.value = new Set(id ? [id] : [])
    if (id && linking.value && linking.value !== id) {
      const edge = crypto.randomUUID()
      active.value?.edit((draft) => { draft.edges[edge] = { id: edge, source: linking.value!, target: id, label: '' } })
      linking.value = null
      editRelation(edge)
      return
    }
    selected.value = id
  }

  function toggleFold(id: string): void {
    const next = new Set(folded.value)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    folded.value = next
  }

  async function reveal(id: string, { edit = false } = {}): Promise<void> {
    if (!graph.value.nodes[id]) { notify('找不到这个节点'); return }
    if (focus.value && !subtreeIds(graph.value, focus.value).has(id)) focus.value = null
    if (tag.value && !visibleGraph.value.nodes[id]) tag.value = ''
    const next = new Set(folded.value)
    for (let parent = graph.value.nodes[id].parentId; parent !== null; parent = graph.value.nodes[parent].parentId) next.delete(parent)
    folded.value = next
    selected.value = id
    await nextTick()
    if (selected.value !== id) return
    if (edit) await editTitle(id, true)
    else canvas.value?.centerOn(id)
  }

  async function editTitle(id: string, revealEditor = false): Promise<void> {
    selected.value = id
    await nextTick()
    if (selected.value !== id) return
    if (canvas.value) { canvas.value.editTitle(id, revealEditor); return }
    const input = document.querySelector<HTMLTextAreaElement>('#node-title')
    input?.focus()
    input?.select()
  }

  function add(kind: 'root' | 'child' | 'sibling'): void {
    const parent = kind === 'child' ? selected.value : kind === 'sibling' ? (selectedNode.value?.parentId ?? null) : null
    const id = active.value?.edit((draft) => addNode(draft, '新节点', parent))
    if (id) void reveal(id, { edit: true })
  }

  function addParent(): void {
    const id = selected.value
    if (!id) return
    const parent = active.value?.edit((draft) => insertParentNode(draft, id, '新节点'))
    if (parent) void reveal(parent, { edit: true })
  }

  function reorderSelected(direction: -1 | 1): void {
    const id = selected.value
    if (id) active.value?.edit((draft) => moveSibling(draft, id, direction))
  }

  function foldSelected(): void {
    const id = selected.value
    if (!id || !descendantCounts.value.get(id)) return
    if (canvas.value) void canvas.value.toggleFold(id)
    else toggleFold(id)
  }

  function deleteSingle(): void {
    const id = selected.value
    if (!id) return
    const next = active.value?.edit((draft) => deleteNode(draft, id))
    selected.value = next ?? null
    if (next) void reveal(next)
  }

  function isTextField(target: EventTarget | null): boolean {
    return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable]'))
  }

  // Let input fields and text selections keep the browser's native clipboard behavior.
  function copyOrCutEvent(event: ClipboardEvent): void {
    const doc = active.value
    const id = selected.value
    if (!doc || !id || !graph.value.nodes[id] || panel.value || isTextField(event.target) ||
      window.getSelection()?.toString() || !event.clipboardData) return
    copyClipboardData(event.clipboardData, encodeBranch(graph.value, id))
    event.preventDefault()
    if (event.type === 'cut') doc.edit((draft) => deleteBranch(draft, id))
    notify(event.type === 'cut' ? '分支已剪切' : '分支已复制')
  }

  function applyPaste(payload: BranchClipboard, parent: string | null): void {
    if (!payload.branch && !payload.text.trim()) return
    try {
      const roots = active.value?.edit((draft) => pasteClipboard(draft, payload, parent))
      if (roots?.length) {
        void reveal(roots[0])
        notify('已粘贴到图谱')
      }
    } catch (error) { notify(report(error)) }
  }

  function pasteEvent(event: ClipboardEvent): void {
    if (!active.value || panel.value || isTextField(event.target) || !event.clipboardData) return
    const payload = readClipboardData(event.clipboardData)
    if (!payload.branch && !payload.text.trim()) return
    event.preventDefault()
    applyPaste(payload, selected.value)
  }

  async function copyFromMenu(cut: boolean): Promise<void> {
    const doc = active.value
    const id = selected.value
    if (!doc || !id || !graph.value.nodes[id]) return
    try {
      await writeBrowserClipboard(encodeBranch(graph.value, id))
      const canCut = cut && doc === active.value && graph.value.nodes[id]
      if (canCut) doc.edit((draft) => deleteBranch(draft, id))
      notify(canCut ? '分支已剪切' : '分支已复制')
    } catch { notify('无法写入剪贴板，可在画布上使用复制或剪切快捷键') }
  }

  async function pasteFromMenu(): Promise<void> {
    const doc = active.value
    const id = selected.value
    try {
      const payload = await readBrowserClipboard()
      if (doc === active.value) applyPaste(payload, id)
    } catch { notify('无法读取剪贴板，可在画布上使用粘贴快捷键') }
  }

  async function openNodeMenu(id: string, event: MouseEvent): Promise<void> {
    event.preventDefault()
    selected.value = id
    const target = event.target instanceof Element ? event.target.getBoundingClientRect() : undefined
    const point = event.clientX || event.clientY
      ? { x: event.clientX, y: event.clientY } : { x: target?.left ?? 8, y: target?.bottom ?? 8 }
    nodeMenu.value = point
    await nextTick()
    const menu = nodeMenuElement.value
    if (!menu || nodeMenu.value !== point) return
    // Keep the menu usable when opening it close to a viewport edge.
    nodeMenu.value = {
      x: Math.max(8, Math.min(point.x, window.innerWidth - menu.offsetWidth - 8)),
      y: Math.max(8, Math.min(point.y, window.innerHeight - menu.offsetHeight - 8)),
    }
    menu.querySelector('button')?.focus({ preventScroll: true })
  }

  function closeNodeMenu(): void { nodeMenu.value = undefined }

  function runNodeAction(action: () => void | Promise<void>): void {
    closeNodeMenu()
    void action()
  }

  function changeItem(id: string, changes: Partial<Omit<Item, 'id'>>): void {
    if (changes.title !== undefined) changes.title = changes.title.trim() || '未命名节点'
    active.value?.updateItem(id, changes)
  }

  function renameNode(id: string, title: string): void {
    const node = graph.value.nodes[id]
    if (node) changeItem(node.itemId, { title })
  }

  function dropMove(id: string, target: Drop): void {
    active.value?.edit((draft) => {
      if (!draft.nodes[id]) return
      if (target.kind === 'invalid') return
      if (target.kind === 'free') { moveBranchPosition(draft, id, target.from, target.position); return }
      if (target.kind === 'child') { moveNode(draft, id, target.id); return }
      if (target.kind === 'insert') { insertOnEdge(draft, id, target.id); return }
      const node = draft.nodes[target.id]
      if (!node) return
      if (target.kind === 'before') { moveNode(draft, id, node.parentId, node.id); return }
      const siblings = childrenOf(draft, node.parentId).filter((candidate) => candidate.id !== id)
      moveNode(draft, id, node.parentId, siblings[siblings.findIndex((candidate) => candidate.id === node.id) + 1]?.id)
    })
  }

  // Folding changes only the view: hidden descendants remain in the document and exports.
  // Keep the active branch visible after a layout or hierarchy expansion changes its bounds.
  function recenterLayout(): void {
    void nextTick(() => {
      const id = selected.value ?? focus.value ?? Object.values(graph.value.nodes).find(node => node.parentId === null)?.id
      if (id) canvas.value?.centerOn(id)
    })
  }

  function browseLevel(level: number): void {
    const rows = outlineOf(graph.value, new Set(), focus.value ?? undefined)
    folded.value = new Set(level ? rows.filter(row => row.depth >= level - 1 && row.children).map(row => row.id) : [])
    if (selected.value && !outlineOf(graph.value, folded.value, focus.value ?? undefined).some(row => row.id === selected.value)) select(null)
    recenterLayout()
    notify(level ? '已展开到第 ' + level + ' 层，可继续展开单个分支' : '已展开全部层级')
  }

  function arrange(direction?: LayoutDirection): void {
    active.value?.edit(draft => { if (direction) draft.direction = direction; arrangeGraph(draft) })
    recenterLayout()
    notify('整张图谱已重新排版')
  }

  // A side belongs to a root's direct child; descendants inherit it during layout.
  const branchSideNode = computed(() => {
    const node = selectedNode.value
    return node?.parentId && graph.value.nodes[node.parentId]?.parentId === null ? node : undefined
  })
  function setBranchSide(side: 'left' | 'right' | 'auto'): void {
    const node = branchSideNode.value
    if (!node || graph.value.direction !== 'both') return
    active.value?.edit(draft => {
      if (side === 'auto') delete draft.nodes[node.id].side
      else draft.nodes[node.id].side = side
      arrangeGraph(draft)
    })
    recenterLayout()
    notify('分支方向已更新，可撤销')
  }

  function duplicate(alias: boolean): void {
    const node = selectedNode.value
    if (!node) return
    const id = active.value?.edit((draft) => alias
      ? addNode(draft, '', node.parentId, node.itemId) : duplicateBranch(draft, graph.value, node.id, node.parentId))
    if (id) void reveal(id)
  }

  function removeSelected(): void {
    const id = selected.value
    const current = active.value
    if (!id || !current || !window.confirm('删除这个分支及其后代？')) return
    saveVersion(current, '删除分支前')
    current.edit((draft) => deleteBranch(draft, id))
  }

  function shortcuts(event: KeyboardEvent): void {
    const modifier = event.ctrlKey || event.metaKey
    // App-level navigation also works from text fields, but never interrupts another modal.
    if (!event.isComposing && !event.altKey && !event.shiftKey && modifier && (event.key === ',' || ['k', 'f'].includes(event.key.toLowerCase()))) {
      if (panel.value || commandOpen.value) return
      event.preventDefault()
      if (event.key === ',') openPanel('help')
      else openCommands()
      return
    }
    if (commandOpen.value) return
    if (event.key === 'Escape' && nodeMenu.value) {
      closeNodeMenu()
      return
    }
    if (event.key === 'Escape' && linking.value) linking.value = null
    if (panel.value || nodeMenu.value || event.isComposing || isTextField(event.target)) return
    if (selection.value.size > 1 && event.key === 'Delete') {
      event.preventDefault()
      batchDelete(event.shiftKey)
    } else if (modifier && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      if (event.shiftKey) active.value?.undo.redo()
      else active.value?.undo.undo()
    } else if (modifier && event.key.toLowerCase() === 'y') {
      event.preventDefault()
      active.value?.undo.redo()
    } else if (selected.value && !(event.target instanceof Element && event.target.closest('button:not(.outline-label), a, summary'))) {
      let action: (() => void) | undefined
      if (modifier && event.key === '/') action = foldSelected
      if (!modifier && event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        action = () => reorderSelected(event.key === 'ArrowUp' ? -1 : 1)
      }
      if (!modifier && !event.altKey) {
        if (event.key === 'Tab') action = event.shiftKey ? addParent : () => add('child')
        if (event.key === 'Enter' && !event.shiftKey) action = () => add('sibling')
        if (event.key === 'Delete') action = event.shiftKey ? removeSelected : deleteSingle
      }
      if (action) {
        event.preventDefault()
        action()
      }
    }
  }

  function openPanel(next: Panel): void {
    cancelDialogClose(dialog.value)
    closeNodeMenu()
    issue.value = ''
    value.value = next === 'rename' ? graph.value.title : ''
    aiPreview.value = undefined
    if (next === 'new') templateId.value = 'blank'
    if (next === 'import') scope.value = 'graph'
    if (next === 'export') scope.value = selected.value ? 'branch' : 'graph'
    if (next === 'link') {
      linkGraph.value = item.value?.link?.graphId ?? ''
      linkNode.value = item.value?.link?.nodeId ?? ''
    }
    panel.value = next
    if (!dialog.value?.open) dialog.value?.showModal()
  }

  function closePanel(): Promise<void> {
    if (restoring.value || backingUp.value || busy.value) return Promise.resolve()
    return dismissDialog(dialog.value, () => { panel.value = undefined; restorePreview.value = [] })
  }

  function editRelation(id: string): void {
    relationId.value = id
    openPanel('relation')
    value.value = graph.value.edges[id]?.label ?? ''
  }

  const panelTitles: Record<Panel, string> = {
    new: '新建图谱', rename: '重命名图谱', import: '导入内容', export: '导出图谱',
    history: '历史版本', relation: '编辑关系', link: '链接其他图谱', help: '设置',
    ai: 'AI 辅助整理', workspace: '工作区备份与恢复', deleteGraph: '删除图谱',
  }

  watch(linkGraph, async (id) => {
    linkOptions.value = []
    if (!id) return
    try {
      const target = await workspace.readGraph(id)
      if (linkGraph.value === id) linkOptions.value = outlineOf(target)
    } catch (error) { issue.value = report(error) }
  })

  async function visitLink(): Promise<void> {
    const link = item.value?.link
    if (!link) return
    if (!library.value.some((entry) => entry.id === link.graphId)) { notify('本地工作区没有这张图谱'); return }
    try {
      if (link.graphId !== graph.value.id) await workspace.open(link.graphId)
      await reveal(link.nodeId)
    } catch (error) { notify(report(error)) }
  }

  async function importFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (file) {
      try { value.value = await file.text() } catch (error) { issue.value = report(error) }
    }
  }

  async function copyOutline(): Promise<void> {
    if (scope.value === 'branch' && !selected.value) return
    try {
      await navigator.clipboard.writeText(exportMarkdown(graph.value, scope.value === 'branch' ? selected.value! : undefined))
      notify('大纲已复制')
      closePanel()
    } catch (error) { issue.value = report(error) }
  }

  async function download(): Promise<void> {
    const root = scope.value === 'branch' ? selected.value ?? undefined : undefined
    if (scope.value === 'branch' && !root) throw new Error('请先选择分支')
    const name = (root ? item.value?.title : graph.value.title)?.replace(/[<>:"/\\|?*]/g, '_') || '图谱'
    taskLabel.value = '正在后台生成导出文件…'
    const extension = format.value
    const content = await runTask('export', { graph: toRaw(graph.value), root, format: extension, options: toRaw(imageOptions.value) }, task?.signal)
    const url = URL.createObjectURL(content)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = name + '.' + extension
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  async function submit(): Promise<void> {
    if (busy.value) return
    busy.value = true
    issue.value = ''
    task = new AbortController()
    taskLabel.value = ''
    try {
      if (panel.value === 'workspace') return
      if (panel.value === 'deleteGraph') {
        if (!deleteTarget.value) return
        await workspace.remove(deleteTarget.value.id)
        notify('图谱已移入回收站')
        busy.value = false
      }
      else if (panel.value === 'new') {
        const title = value.value.trim() || '未命名图谱'
        // Trim both names so surrounding whitespace cannot bypass duplicate validation.
        if (library.value.some(entry => entry.title.trim() === title)) throw new Error('已存在同名图谱，请换一个名称')
        await workspace.create(title, fromTemplate(templateId.value, title))
      }
      else if (panel.value === 'rename') active.value?.edit((draft) => { draft.title = value.value.trim() || '未命名图谱' })
      else if (panel.value === 'import') {
        const text = value.value.replace(/^\uFEFF/, '').trim()
        const json = text.startsWith('{')
        taskLabel.value = '正在后台解析并校验图谱…'
        const source = await runTask('import', { text }, task.signal)
        taskLabel.value = '正在保存图谱…'
        if ((!json || scope.value === 'branch') && !Object.keys(source.nodes).length) throw new Error('导入内容里没有节点')
        if (scope.value === 'branch') active.value?.edit((draft) => copyGraphInto(source, draft, selected.value))
        else await workspace.create(source.title, source)
      } else if (panel.value === 'export') await download()
      else if (panel.value === 'relation') {
        active.value?.edit((draft) => {
          if (draft.edges[relationId.value]) draft.edges[relationId.value].label = value.value.trim()
        })
      } else if (panel.value === 'link') {
        if (!linkGraph.value || !linkOptions.value.some((option) => option.id === linkNode.value)) throw new Error('请选择图谱和目标节点')
        if (item.value) changeItem(item.value.id, { link: { graphId: linkGraph.value, nodeId: linkNode.value } })
      } else if (panel.value === 'history') {
        if (!selectedVersion.value || !restoreId.value) throw new Error('请选择要恢复的分支')
        const source = selectedVersion.value.graph
        active.value?.edit((draft) => duplicateBranch(draft, source, restoreId.value))
        notify('已恢复为一个新分支')
      } else if (panel.value === 'ai') {
        if (!aiPreview.value) {
          aiPreview.value = importMarkdown(await generateOutline(value.value, model.value))
          if (!Object.keys(aiPreview.value.nodes).length) {
            aiPreview.value = undefined
            throw new Error('模型没有返回可用的大纲')
          }
          return
        }
        const preview = aiPreview.value
        active.value?.edit((draft) => copyGraphInto(preview, draft, selected.value))
      }
      busy.value = false
      closePanel()
    } catch (error) { issue.value = error instanceof DOMException && error.name === 'AbortError' ? '任务已取消，原有数据未改变' : report(error) }
    finally { busy.value = false; taskLabel.value = ''; task = undefined }
  }

  async function openGraph(id: string): Promise<void> {
    if (id === graph.value.id || loading.value) return
    try { await workspace.open(id) } catch (error) { notify(report(error)) }
  }

  function saveCurrentVersion(): void {
    if (!active.value) return
    versionId.value = saveVersion(active.value, '手动保存').id
    restoreId.value = ''
    notify('版本已保存')
  }


  return {
    branchSideNode, setBranchSide, browseLevel, templateId, imageOptions, taskLabel, cancelTask, restorePreview, restoreSummary, confirmRestore, trashAction, selection, selectMany, moveMany, batchTags, batchDelete, knowledge, backlinks, commandOpen, openCommands, jumpKnowledge,
    workspace, active, graph, library, versions, loading, saveState,
    storageIssue, restoring, backingUp, backupWorkspace, restoreWorkspace, deleteTarget, requestDeleteGraph, selected, focus, folded,
    descendantCounts, view, showLibrary, tag, linking, message,
    canvas, nodeMenu, nodeMenuElement, panel, dialog, value,
    format, scope, relationId, linkGraph, linkNode, linkOptions, versionId,
    restoreId, aiPreview, model, busy, issue, item, tags,
    aliases, selectedVersion, outlineOf, allRows, outline, matches, highlighted,
    visibleGraph, related, notify, report, select, toggleFold, reveal,
    editTitle, add, addParent, reorderSelected, foldSelected, deleteSingle, copyFromMenu,
    pasteFromMenu, openNodeMenu, runNodeAction, changeItem, renameNode, dropMove, arrange,
    duplicate, removeSelected, openPanel, closePanel, editRelation, panelTitles, visitLink,
    importFile, copyOutline, submit, openGraph, saveCurrentVersion,
  }
}
