<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, toRaw, watch } from 'vue'
import { Background, BaseEdge, Handle, Position, VueFlow, getBezierPath, getNodesBounds, setupVueFlow } from '@xyflow/vue'
import type { Edge, Node, NodeChangeset, NodeDragEvent, NodeMouseEvent, XYPosition } from '@xyflow/vue'
import { ChevronDown, ChevronRight, LocateFixed, Minus, Plus, X } from '@lucide/vue'
import { canInsertOnEdge, canMove } from '../graph/edit.ts'
import { layoutGraph } from '../graph/layout.ts'
import type { PositionedNode } from '../graph/layout.ts'
import { runTask } from '../graph/tasks.ts'
import type { CanvasPreferences } from '../composables/usePreferences.ts'
import { nodeColors, hierarchyDepths } from '../graph/appearance.ts'
import type { Item } from '../graph/model.ts'
import type { Graph } from '../graph/model.ts'
import NodeStatus from './NodeStatus.vue'
import CanvasOverview from './CanvasOverview.vue'
import GraphOverview from './GraphOverview.vue'
import { savedViewport, saveView } from '../graph/viewState.ts'
import { viewportElements } from '../graph/viewport.ts'
import { selectionRoots } from '../graph/knowledge.ts'
import { subtreeIds } from '../graph/model.ts'

export type Drop =
  | { kind: 'child' | 'insert' | 'invalid' | 'before' | 'after'; id: string }
  | { kind: 'free'; from: XYPosition; position: XYPosition }

type Card = Node<{ targetPosition: Position; sourcePosition: Position; dual: boolean; item: Item; colors: { background: string; color: string }; title: string; tone: number; depth: number; count: number; folded: boolean }, 'card'>
const props = defineProps<{
  preferences: CanvasPreferences
  graph: Graph
  selected: string | null
  selection: ReadonlySet<string>
  folded: ReadonlySet<string>
  focus: string | null
  highlighted: ReadonlySet<string>
  linking: boolean
  descendantCounts: ReadonlyMap<string, number>
}>()
const emit = defineEmits<{
  status: [id: string, status: NonNullable<Item['status']>]
  select: [id: string | null, additive?: boolean]
  'select-many': [ids: string[]]
  'move-many': [moves: { id: string; from: XYPosition; position: XYPosition }[]]
  rename: [id: string, title: string]
  context: [id: string, event: MouseEvent]
  fold: [id: string]
  drop: [id: string, target: Drop]
  relation: [id: string]
  'clear-focus': []
}>()

const flow = setupVueFlow()
const initialViewport = savedViewport(props.graph.id)
// Persist settled movement rather than serializing on every animation frame.
let viewportTimer: ReturnType<typeof setTimeout> | undefined
watch(flow.viewport, viewport => {
  clearTimeout(viewportTimer)
  viewportTimer = setTimeout(() => saveView(props.graph.id, { viewport: { ...viewport } }), 200)
}, { deep: true })
onUnmounted(() => {
  clearTimeout(viewportTimer)
  saveView(props.graph.id, { viewport: { ...flow.viewport.value } })
})
const canvas = ref<HTMLElement>()
const nodes = shallowRef<Card[]>([])
const edgeMembers = shallowRef(new Set<string>())
const dragging = ref<string | null>(null)
const drop = shallowRef<Drop>()
const minimap = ref(false)
const editing = ref<string | null>(null)
const titleDraft = ref('')
let titleInput: HTMLTextAreaElement | undefined
let animation = 0
let cancelled = false
let groupRoots = new Map<string, XYPosition>()
let dragStart: { from: XYPosition; ids: Set<string>; descendants: Map<string, XYPosition> } | undefined

function applyNodeChanges(changes: NodeChangeset<Card>): void {
  if (cancelled) return
  const next = changes.applyTo(nodes.value)
  const state = dragStart
  const root = state?.descendants.size ? next.find((node) => node.id === dragging.value) : undefined
  if (!state || !root) { nodes.value = next; return }
  const dx = root.position.x - state.from.x
  const dy = root.position.y - state.from.y
  // Control the array in one direction. Vue Flow's change is applied once to the branch.
  nodes.value = next.map((node) => {
    const start = state.descendants.get(node.id)
    return start ? { ...node, position: { x: start.x + dx, y: start.y + dy } } : node
  })
}

const layout = shallowRef<PositionedNode[]>([])
const layoutBusy = ref(false)
const layoutError = ref('')
let layoutJob: AbortController | undefined
// Only the latest layout can commit; small edits retain the immediate synchronous path.
watch(() => [props.graph, props.folded, props.focus], async () => {
  layoutJob?.abort()
  const job = new AbortController()
  layoutJob = job
  layoutError.value = ''
  const source = toRaw(props.graph)
  layoutBusy.value = Object.keys(source.nodes).length > 1500
  try {
    const next = layoutBusy.value
      ? await runTask('layout', { graph: source, folded: [...props.folded], focus: props.focus ?? undefined }, job.signal)
      : layoutGraph(source, props.folded, props.focus ?? undefined)
    if (!job.signal.aborted) layout.value = next
  } catch (error) {
    if (!job.signal.aborted) layoutError.value = error instanceof Error ? error.message : '排版失败'
  } finally { if (!job.signal.aborted) layoutBusy.value = false }
}, { immediate: true })
onUnmounted(() => layoutJob?.abort())
// Layout starts at the first root, or the focused branch root when focus is active.
const locateTarget = computed(() => props.selected ?? layout.value[0]?.id)
const depths = computed(() => hierarchyDepths(props.graph))
const targetNodes = computed<Card[]>(() => {
  const tones = new Map<string, number>()
  let branch = 0
  return layout.value.filter(entry => props.graph.nodes[entry.id]).map((entry) => {
    const node = props.graph.nodes[entry.id]
    const tone = entry.depth <= 1 ? branch++ % 4 : (tones.get(entry.parentId ?? '') ?? 0)
    tones.set(entry.id, tone)
    const down = entry.direction === 'down', left = entry.direction === 'left'
    const targetPosition = down ? Position.Top : left ? Position.Right : Position.Left
    const sourcePosition = down ? Position.Bottom : left ? Position.Left : Position.Right
    const dual = props.graph.direction === 'both' && node.parentId === null
    return {
      id: entry.id, type: 'card', position: entry.position, selectable: false,
      // Vue Flow can show the editor on its first render with the known card dimensions.
      width: entry.width, height: entry.height,
      // Culled endpoints still need handle geometry to draw edges crossing the viewport.
      handles: [
        { type: 'target', position: targetPosition, x: down ? entry.width / 2 - 3 : left ? entry.width - 3 : -3, y: down ? -3 : entry.height / 2 - 3, width: 6, height: 6 },
        { type: 'source', position: sourcePosition, x: down ? entry.width / 2 - 3 : left ? -3 : entry.width - 3, y: down ? entry.height - 3 : entry.height / 2 - 3, width: 6, height: 6 },
        ...(dual ? [{ id: 'left', type: 'source' as const, position: Position.Left, x: -3, y: entry.height / 2 - 3, width: 6, height: 6 }] : []),
      ],
      data: {
        targetPosition, sourcePosition, dual,
        item: props.graph.items[node.itemId], colors: nodeColors(props.graph.items[node.itemId], depths.value.get(entry.id) ?? 0),
        title: props.graph.items[node.itemId].title, tone, depth: entry.depth,
        count: props.descendantCounts.get(entry.id) ?? 0, folded: props.folded.has(entry.id),
      },
    }
  })
})

const edges = computed<Edge[]>(() => {
  const visible = edgeMembers.value
  const hierarchy: Edge[] = []
  const directions = new Map(layout.value.map(node => [node.id, node.direction]))
  for (const id of visible) {
    const parent = props.graph.nodes[id]?.parentId
    if (parent && visible.has(parent)) hierarchy.push({ id: 'tree:' + id, source: parent, target: id, type: 'tree', sourceHandle: props.graph.direction === 'both' && props.graph.nodes[parent]?.parentId === null && directions.get(id) === 'left' ? 'left' : undefined })
  }
  const relations = Object.values(props.graph.edges)
    .filter((edge) => visible.has(edge.source) && visible.has(edge.target))
    .map((edge): Edge => ({ ...edge, id: 'relation:' + edge.id, type: 'relation' }))
  return [...hierarchy, ...relations]
})

// Cull before Vue Flow creates reactive store entries; its DOM-only culling is too late for large documents.
const canvasSize = shallowRef({ width: 1000, height: 700 })
let resizeObserver: ResizeObserver | undefined
onMounted(() => {
  resizeObserver = new ResizeObserver(([entry]) => { canvasSize.value = { width: entry.contentRect.width, height: entry.contentRect.height } })
  if (canvas.value) resizeObserver.observe(canvas.value)
})
onUnmounted(() => resizeObserver?.disconnect())
// Overview preserves pan/zoom in Vue Flow while replacing its expensive node DOM.
const overview = computed(() => flow.viewport.value.zoom < 0.16 && !editing.value && !dragging.value)
const fitZoom = computed(() => {
  const bounds = getNodesBounds(nodes.value)
  return Math.max(0.00001, Math.min(1, Math.max(1, canvasSize.value.width - 96) / Math.max(1, bounds.width), Math.max(1, canvasSize.value.height - 96) / Math.max(1, bounds.height)))
})
const minZoom = computed(() => Math.min(0.01, fitZoom.value, initialViewport.zoom))
const zoomLabel = computed(() => {
  const percent = flow.viewport.value.zoom * 100
  return percent < 1 ? Number(percent.toPrecision(2)) : Math.round(percent)
})
const rendered = computed(() => {
  if (overview.value) return { nodes: [], edges: [] }
  if (nodes.value.length <= 1000) return { nodes: nodes.value, edges: edges.value }
  const { x, y, zoom } = flow.viewport.value
  const margin = 240
  const result = viewportElements(nodes.value, edges.value, {
    x: (-x - margin) / zoom, y: (-y - margin) / zoom,
    width: (canvasSize.value.width + margin * 2) / zoom,
    height: (canvasSize.value.height + margin * 2) / zoom,
  })
  // A dragged card must stay mounted even while auto-pan moves beyond the overscan area.
  const id = dragging.value ?? editing.value
  if (id && !result.nodes.some(node => node.id === id)) {
    const node = nodes.value.find(node => node.id === id)
    if (node) result.nodes.push(node)
  }
  return result
})
function fitCanvas(): void {
  const bounds = getNodesBounds(nodes.value)
  centerAt({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }, fitZoom.value, 200)
}

function setLayout(next: Card[], animate = true): void {
  cancelAnimationFrame(animation)
  // Large layouts animate only mounted cards via CSS, never rebuild 10,000 nodes per frame.
  const previous = new Map(nodes.value.map((node) => [node.id, node]))
  const destination = new Map(next.map((node) => [node.id, node]))
  const commit = () => {
    edgeMembers.value = new Set(destination.keys())
    nodes.value = next
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!animate || reduced || next.length > 1000 || !previous.size || !canvas.value) {
    commit()
    return
  }
  const bounds = canvas.value.getBoundingClientRect()
  const top = flow.screenToFlowPosition({ x: bounds.left - 260, y: bounds.top - 100 })
  const bottom = flow.screenToFlowPosition({ x: bounds.right + 260, y: bounds.bottom + 100 })
  const inView = (p: XYPosition) => p.x >= top.x && p.x <= bottom.x && p.y >= top.y && p.y <= bottom.y
  const motion = new Map<string, XYPosition>()
  for (const node of next) {
    const start = (previous.get(node.id) ?? previous.get(props.graph.nodes[node.id].parentId ?? ''))?.position
    if (start && (inView(start) || inView(node.position)) &&
      (start.x !== node.position.x || start.y !== node.position.y)) motion.set(node.id, start)
  }
  const closing: { node: Card; target: XYPosition }[] = []
  for (const node of previous.values()) {
    if (destination.has(node.id) || !inView(node.position)) continue
    let parent = props.graph.nodes[node.id]?.parentId
    while (parent && !destination.has(parent)) parent = props.graph.nodes[parent]?.parentId
    if (parent && props.folded.has(parent)) closing.push({ node, target: destination.get(parent)!.position })
  }
  if (!motion.size && !closing.length) {
    commit()
    return
  }
  edgeMembers.value = new Set([...destination.keys(), ...closing.map(({ node }) => node.id)])
  const started = performance.now()
  // The canvas recomputes edge endpoints from the interpolated node positions.
  const frame = (now: number) => {
    const progress = Math.min(1, (now - started) / 180)
    if (progress === 1) { commit(); return }
    const eased = 1 - (1 - progress) ** 3
    const between = (start: XYPosition, end: XYPosition) => ({
      x: start.x + (end.x - start.x) * eased,
      y: start.y + (end.y - start.y) * eased,
    })
    const entering = next.map((node) => {
      const start = motion.get(node.id)
      return start ? { ...node, position: between(start, node.position) } : node
    })
    nodes.value = [...entering, ...closing.map<Card>(({ node, target }) => ({
      ...node, position: between(node.position, target),
      style: { opacity: 1 - eased, pointerEvents: 'none' },
    }))]
    animation = requestAnimationFrame(frame)
  }
  animation = requestAnimationFrame(frame)
}

watch(targetNodes, (next) => {
  if (dragging.value === null) setLayout(next)
}, { immediate: true })

function startDrag(event: NodeDragEvent): void {
  cancelAnimationFrame(animation)
  cancelled = false
  const id = event.node.id
  const roots = props.selection.has(id) && props.selection.size > 1 ? selectionRoots(props.graph, props.selection) : [id]
  groupRoots = new Map(targetNodes.value.filter(node => roots.includes(node.id)).map(node => [node.id, { ...node.position }]))
  const ids = new Set(roots.flatMap(root => [...subtreeIds(props.graph, root)]))
  const descendants = new Map<string, XYPosition>()
  for (const node of targetNodes.value) {
    if (node.id !== id && ids.has(node.id)) descendants.set(node.id, { ...node.position })
  }
  // Use committed positions so the dragged node and its descendants share one origin.
  dragStart = { from: { ...(targetNodes.value.find(node => node.id === id)?.position ?? event.node.position) }, ids, descendants }
  dragging.value = id
}

function pointer(event: NodeDragEvent['event']): XYPosition | undefined {
  const source = 'clientX' in event ? event : (event.touches[0] ?? event.changedTouches[0])
  return source && { x: source.clientX, y: source.clientY }
}

function placementAt(elements: Element[]): HTMLElement | undefined {
  for (const element of elements) {
    const card = element.closest<HTMLElement>('[data-placement]')
    if (card?.dataset.placement && !dragStart?.ids.has(card.dataset.placement)) return card
  }
}

/** Use the rendered hit areas, including the widened SVG paths, at the current zoom. */
function inspectDrop(event: NodeDragEvent): Drop {
  const free: Drop = { kind: 'free', from: dragStart?.from ?? event.node.position, position: event.node.position }
  const point = pointer(event.event)
  if (!point) return free
  const id = event.node.id
  const bounds = canvas.value?.getBoundingClientRect()
  if (!bounds || point.x < bounds.left || point.x > bounds.right || point.y < bounds.top || point.y > bounds.bottom) {
    return { kind: 'invalid', id }
  }
  // Group drags and Alt-drags are positional only; structural drops remain explicit.
  if ((props.selection.has(id) && props.selection.size > 1) || ('altKey' in event.event && event.event.altKey)) return free
  const hits = document.elementsFromPoint(point.x, point.y)
  const card = placementAt(hits)
  if (card && props.graph.nodes[card.dataset.placement!]) {
    const targetId = card.dataset.placement!
    const rect = card.getBoundingClientRect()
    const rim = Math.min(11, rect.height / 4)
    const target = props.graph.nodes[targetId]
    if (point.y - rect.top < rim || rect.bottom - point.y < rim) {
      return canMove(props.graph, id, target.parentId)
        ? { kind: point.y - rect.top < rim ? 'before' : 'after', id: targetId }
        : { kind: 'invalid', id: targetId }
    }
    return canMove(props.graph, id, targetId) ? { kind: 'child', id: targetId } : { kind: 'invalid', id: targetId }
  }
  // A drop in the actual gap uses the same insertion rule as a card's rim.
  const margin = 29 * flow.viewport.value.zoom
  const above = placementAt(document.elementsFromPoint(point.x, point.y - margin))?.dataset.placement
  const below = placementAt(document.elementsFromPoint(point.x, point.y + margin))?.dataset.placement
  if (above && below && above !== below && props.graph.nodes[above] && props.graph.nodes[below]) {
    const parent = props.graph.nodes[below].parentId
    if (props.graph.nodes[above].parentId === parent) {
      return canMove(props.graph, id, parent) ? { kind: 'before', id: below } : { kind: 'invalid', id: below }
    }
  }
  for (const element of hits) {
    const edge = element.closest('[data-drop-edge]')?.getAttribute('data-drop-edge')
    if (edge?.startsWith('tree:')) {
      const child = edge.slice(5)
      if (dragStart?.ids.has(child)) continue
      return canInsertOnEdge(props.graph, id, child) ? { kind: 'insert', id: child } : { kind: 'invalid', id: edge }
    }
    if (edge?.startsWith('relation:')) return { kind: 'invalid', id: edge }
  }
  return free
}

function onDrag(event: NodeDragEvent): void {
  if (cancelled) return
  const next = inspectDrop(event)
  if (next.kind === 'free' && (!drop.value || drop.value.kind === 'free')) return
  if (next.kind !== 'free' && drop.value?.kind === next.kind && drop.value.id === next.id) return
  drop.value = next
}

async function stopDrag(event: NodeDragEvent): Promise<void> {
  try {
    if (!cancelled) {
      const target = inspectDrop(event)
      if (props.selection.has(event.node.id) && props.selection.size > 1) {
        if (target.kind !== 'invalid' && dragStart) {
          const dx = event.node.position.x - dragStart.from.x
          const dy = event.node.position.y - dragStart.from.y
          emit('move-many', [...groupRoots].map(([id, from]) => ({ id, from, position: { x: from.x + dx, y: from.y + dy } })))
        }
      } else {
        emit('drop', event.node.id, target)
        // Opening the inspector after the drop keeps the viewport stable mid-drag.
        emit('select', event.node.id)
      }
    }
  } finally {
    dragging.value = null
    drop.value = undefined
    cancelled = false
    groupRoots.clear()
    dragStart = undefined
    await nextTick()
    setLayout(targetNodes.value)
  }
}

function cancelDrag(event: KeyboardEvent): void {
  if (event.key === 'Escape' && marquee.value) cancelMarquee()
  if (event.key === 'Escape' && dragging.value !== null) {
    cancelled = true
    drop.value = undefined
    setLayout(targetNodes.value)
  }
}

window.addEventListener('keydown', cancelDrag)
onUnmounted(() => {
  window.removeEventListener('keydown', cancelDrag)
  cancelAnimationFrame(animation)
  window.removeEventListener('pointermove', moveMarquee)
  window.removeEventListener('pointerup', endMarquee)
  window.removeEventListener('pointercancel', cancelMarquee)
})

// Shift-drag draws a screen-space marquee without changing the graph or panning.
const marquee = ref<{ start: XYPosition; end: XYPosition }>()
let marqueeAdditive = false
let suppressClickUntil = 0
const marqueeStyle = computed(() => {
  const rect = marquee.value
  if (!rect) return {}
  return { left: Math.min(rect.start.x, rect.end.x) + 'px', top: Math.min(rect.start.y, rect.end.y) + 'px',
    width: Math.abs(rect.end.x - rect.start.x) + 'px', height: Math.abs(rect.end.y - rect.start.y) + 'px' }
})
function marqueePoint(event: PointerEvent): XYPosition {
  const bounds = canvas.value!.getBoundingClientRect()
  return { x: Math.max(0, Math.min(bounds.width, event.clientX - bounds.left)), y: Math.max(0, Math.min(bounds.height, event.clientY - bounds.top)) }
}
function startMarquee(event: PointerEvent): void {
  // A fresh press is intentional; only suppress the click synthesized after a marquee.
  suppressClickUntil = 0
  if (!event.shiftKey || event.button !== 0 || (event.target as Element).closest('.nodrag, button, input, textarea')) return
  event.preventDefault()
  event.stopPropagation()
  const point = marqueePoint(event)
  marqueeAdditive = event.ctrlKey || event.metaKey
  marquee.value = { start: point, end: point }
  window.addEventListener('pointermove', moveMarquee)
  window.addEventListener('pointerup', endMarquee)
  window.addEventListener('pointercancel', cancelMarquee)
}
function moveMarquee(event: PointerEvent): void {
  if (marquee.value) marquee.value = { ...marquee.value, end: marqueePoint(event) }
}
function cancelMarquee(): void {
  marquee.value = undefined
  window.removeEventListener('pointermove', moveMarquee)
  window.removeEventListener('pointerup', endMarquee)
  window.removeEventListener('pointercancel', cancelMarquee)
}
function endMarquee(event: PointerEvent): void {
  moveMarquee(event)
  const rect = marquee.value
  if (!rect) return
  const { x, y, zoom } = flow.viewport.value
  const left = Math.min(rect.start.x, rect.end.x), right = Math.max(rect.start.x, rect.end.x)
  const top = Math.min(rect.start.y, rect.end.y), bottom = Math.max(rect.start.y, rect.end.y)
  const ids = nodes.value.filter(node => {
    const nx = node.position.x * zoom + x, ny = node.position.y * zoom + y
    return nx <= right && nx + (node.width ?? 0) * zoom >= left && ny <= bottom && ny + (node.height ?? 0) * zoom >= top
  }).map(node => node.id)
  emit('select-many', [...new Set([...(marqueeAdditive ? props.selection : []), ...ids])])
  suppressClickUntil = performance.now() + 250
  cancelMarquee()
}

const dropMessages = { child: '成为子节点', before: '插到这里', after: '插到这里', insert: '插入这条父子连线', invalid: '无法放置' }

function selectPane(): void {
  if (performance.now() >= suppressClickUntil) emit('select', null)
}

function selectNode({ node, event }: NodeMouseEvent): void {
  if (performance.now() < suppressClickUntil) return
  emit('select', node.id, 'ctrlKey' in event && (event.ctrlKey || event.metaKey))
  if (event.target instanceof Element) event.target.closest<HTMLElement>('[data-placement]')?.focus({ preventScroll: true })
}

function contextNode({ node, event }: NodeMouseEvent): void {
  if (event instanceof MouseEvent) emit('context', node.id, event)
}

function editTitle(id: string, revealEditor = false): void {
  // New nodes need their worker-computed position before the inline editor opens.
  if (layoutBusy.value) { pendingEditor = { id, reveal: revealEditor }; return }
  const node = props.graph.nodes[id]
  if (!node || editing.value === id) return
  if (editing.value) finishTitle(true)
  titleDraft.value = props.graph.items[node.itemId].title
  editing.value = id
  if (revealEditor) {
    // Put the new editor in view immediately so viewport culling cannot delay typing.
    setLayout(targetNodes.value, false)
    centerOn(id, { duration: 0, zoom: flow.viewport.value.zoom })
  }
}

function focusTitleInput(element: unknown): void {
  if (!(element instanceof HTMLTextAreaElement) || element === titleInput) return
  titleInput = element
  // The template ref is called before Vue finishes mounting the textarea's value.
  void nextTick(() => {
    if (titleInput !== element || !element.isConnected) return
    element.focus({ preventScroll: true })
    element.select()
  })
}

function finishTitle(save: boolean, focusCard = false): void {
  const id = editing.value
  if (id === null) return
  const card = titleInput?.closest<HTMLElement>('[data-placement]')
  editing.value = null
  titleInput = undefined
  if (save) emit('rename', id, titleDraft.value)
  if (focusCard) void nextTick(() => card?.focus({ preventScroll: true }))
}

function titleEnter(event: KeyboardEvent): void {
  // Preserve the textarea's newline and let the IME confirm composed text.
  if (event.shiftKey || event.isComposing) return
  event.preventDefault()
  finishTitle(true, true)
}

function motionDuration(duration: number): number {
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : duration
}

function centerAt(point: XYPosition, zoom: number, duration: number): void {
  const view = flow.viewport.value
  const dx = point.x * view.zoom + view.x - canvasSize.value.width / 2
  const dy = point.y * view.zoom + view.y - canvasSize.value.height / 2
  // Long-distance zoom interpolation would briefly expose thousands of unrelated cards.
  const distant = Math.hypot(dx, dy) > Math.max(canvasSize.value.width, canvasSize.value.height) * 2
  void flow.setCenter(point.x, point.y, { zoom, duration: distant ? 0 : motionDuration(duration) })
}

let pendingCenter: { id: string; duration: number; zoom: number } | undefined
let pendingEditor: { id: string; reveal: boolean } | undefined
watch(layout, async () => {
  await nextTick()
  if (pendingCenter) { const target = pendingCenter; pendingCenter = undefined; centerOn(target.id, target) }
  if (pendingEditor) { const target = pendingEditor; pendingEditor = undefined; editTitle(target.id, target.reveal) }
}, { flush: 'post' })
function centerOn(id: string, { duration = 200, zoom = 1 } = {}): void {
  if (layoutBusy.value) { pendingCenter = { id, duration, zoom }; return }
  const node = layout.value.find((entry) => entry.id === id)
  if (node) centerAt({ x: node.position.x + node.width / 2, y: node.position.y + node.height / 2 }, zoom, duration)
}

async function toggleFold(id: string): Promise<void> {
  emit('fold', id)
  await nextTick()
  if (layoutBusy.value) { centerOn(id, { zoom: flow.viewport.value.zoom }); return }
  const node = layout.value.find((entry) => entry.id === id)
  if (!node || !canvas.value) return
  const { x, y, zoom } = flow.viewport.value
  const right = (node.position.x + node.width) * zoom + x
  const middle = (node.position.y + node.height / 2) * zoom + y
  // Recenter only when the new layout would hide the fold control.
  if (right < 0 || right > canvas.value.clientWidth || middle < 0 || middle > canvas.value.clientHeight) {
    centerAt({ x: node.position.x + node.width / 2, y: node.position.y + node.height / 2 }, zoom, 180)
  }
}

// Hit testing stays in screen pixels so even tiny overview markers can be opened.
function openOverview(event: MouseEvent): void {
  if (!overview.value || !(event.target as Element).closest('.vue-flow') || !canvas.value) return
  event.preventDefault()
  event.stopPropagation()
  const bounds = canvas.value.getBoundingClientRect()
  const px = event.clientX - bounds.left, py = event.clientY - bounds.top
  const { x, y, zoom } = flow.viewport.value
  let nearest: Card | undefined
  let distance = 24
  for (const node of nodes.value) {
    const left = node.position.x * zoom + x, top = node.position.y * zoom + y
    const dx = Math.max(left - px, 0, px - left - Math.max(3, (node.width ?? 160) * zoom))
    const dy = Math.max(top - py, 0, py - top - Math.max(2, (node.height ?? 40) * zoom))
    const current = Math.hypot(dx, dy)
    if (current < distance) { nearest = node; distance = current }
  }
  if (nearest) { emit('select', nearest.id); centerOn(nearest.id) }
  else centerAt({ x: (px - x) / zoom, y: (py - y) / zoom }, 1, 180)
}

defineExpose({ centerOn, editTitle, toggleFold })
</script>

<template>
  <div ref="canvas" :class="{ 'compact-nodes': flow.viewport.value.zoom < 0.45, 'large-graph': nodes.length > 1000, 'branch-dragging': dragging !== null }" class="canvas-stage" @pointerdown.capture="startMarquee" @dblclick.capture="openOverview" :style="{ backgroundColor: preferences.color, backgroundImage: preferences.image ? `url(${preferences.image})` : undefined }" aria-label="图谱画布">
    <div v-if="marquee" class="selection-marquee" :style="marqueeStyle" />
    <div v-if="layoutBusy || layoutError" class="canvas-task" role="status">{{ layoutError || '正在后台计算排版…' }}</div>
    <VueFlow
      :nodes="rendered.nodes" :edges="rendered.edges" :min-zoom="minZoom" :max-zoom="2.5"
      :node-drag-threshold="4" :nodes-connectable="false" :delete-key-code="null"
      :only-render-visible-elements="true" :selection-key-code="null"
      :default-viewport="initialViewport"
      @node-click="selectNode"
      @node-context-menu="contextNode"
      @nodes-change="applyNodeChanges"
      @node-drag-start="startDrag" @node-drag="onDrag" @node-drag-stop="stopDrag"
      @edge-click="({ edge }) => edge.id.startsWith('relation:') && emit('relation', edge.id.slice(9))"
      @pane-click="selectPane"
    >
      <Background v-if="preferences.dots" :gap="24" :size="1.25" pattern-color="#b3b6b880" bg-color="transparent" />
      <template #node-card="{ id, data }">
        <div
          class="map-card" :style="data.colors" tabindex="-1" :data-placement="id" :data-tone="data.tone"
          @dblclick.stop.prevent="editTitle(id)"
          :class="{
            'has-image': !!data.item.image, root: data.depth === 0, leaf: data.depth > 1, selected: selection.has(id),
            matched: highlighted.has(id), 'drop-node': drop?.kind === 'child' && drop.id === id,
            'drop-invalid': drop?.kind === 'invalid' && drop.id === id,
            'drop-before': drop?.kind === 'before' && drop.id === id,
            'drop-after': drop?.kind === 'after' && drop.id === id,
          }"
        >
          <Handle type="target" :position="data.targetPosition" />
          <img v-if="data.item.image" class="node-image" :src="data.item.image" alt="节点图片" draggable="false" loading="lazy">
          <span v-if="editing !== id && data.item.icon" class="node-symbol" aria-hidden="true">{{ data.item.icon }}</span>
          <span v-else-if="editing !== id && !data.item.status" class="node-mark" aria-hidden="true" />
          <NodeStatus v-if="editing !== id && data.item.status" :status="data.item.status" @change="emit('status', data.item.id, $event)" />
          <textarea v-if="editing === id" :ref="focusTitleInput" v-model="titleDraft"
            class="node-title-editor nodrag nopan" rows="2" aria-label="编辑节点标题"
            @click.stop @dblclick.stop @keydown.enter.stop="titleEnter"
            @keydown.esc.stop.prevent="finishTitle(false, true)" @blur="finishTitle(true)" />
          <strong v-else :class="{ multiline: /[\r\n]/.test(data.title) }">{{ data.title }}</strong>
          <button
            v-if="data.count && editing !== id" class="fold-button nodrag" type="button"
            :class="{ 'fold-count': data.folded }" :aria-expanded="!data.folded"
            :aria-label="data.folded ? '展开分支，' + data.count + ' 个后代节点' : '折叠分支'"
            @click.stop="toggleFold(id)" @dblclick.stop
          >
            <ChevronRight v-if="data.folded" :size="13" />
            <ChevronDown v-else :size="13" />
            <span v-if="data.folded">{{ data.count }}</span>
          </button>
          <Handle type="source" :position="data.sourcePosition" />
          <Handle v-if="data.dual" id="left" type="source" :position="Position.Left" />
        </div>
      </template>
      <template #edge-tree="edge">
        <g :data-drop-edge="edge.id" class="hierarchy-edge"
          :class="{ 'edge-hot': drop?.kind === 'insert' && drop.id === edge.target, 'edge-invalid': drop?.kind === 'invalid' && drop.id === edge.id }">
          <BaseEdge :id="edge.id" :path="getBezierPath(edge)[0]" :interaction-width="21" />
        </g>
      </template>
      <template #edge-relation="edge">
        <g :data-drop-edge="edge.id" class="relation-edge"
          :class="{ 'edge-invalid': drop?.kind === 'invalid' && drop.id === edge.id }">
          <BaseEdge :id="edge.id" :path="getBezierPath(edge)[0]" :interaction-width="19"
            :label="edge.label" :label-x="getBezierPath(edge)[1]" :label-y="getBezierPath(edge)[2]" />
        </g>
      </template>

    </VueFlow>
    <GraphOverview :direction="graph.direction" v-if="overview" :nodes="nodes" :edges="edges" :viewport="flow.viewport.value" :size="canvasSize" :selection="selection" :highlighted="highlighted" />
    <div v-if="overview" class="overview-hint" role="status">全局概览 · 双击节点放大，滚轮缩放</div>
    <CanvasOverview v-if="minimap" :nodes="nodes" :viewport="flow.viewport.value" :size="canvasSize" @navigate="point => centerAt(point, flow.viewport.value.zoom, 180)" />
    <div v-if="dragging && drop && drop.kind !== 'free'" class="drop-feedback" role="status">
      {{ dropMessages[drop.kind] }}
    </div>
    <div v-else-if="linking" class="drop-feedback" role="status">选择关系的另一个节点</div>
    <button v-if="focus" class="canvas-focus" type="button" @click="emit('clear-focus')"><X :size="15" /> 退出分支聚焦</button>
    <div class="canvas-controls" aria-label="缩放和导航">
      <button type="button" title="缩小" aria-label="缩小" @click="flow.zoomOut({ duration: motionDuration(120) })"><Minus :size="16" /></button>
      <!-- Recovery controls keep navigation available when cards leave the viewport. -->
      <button type="button" title="恢复 100% 缩放" aria-label="恢复 100% 缩放" @click="flow.zoomTo(1, { duration: motionDuration(120) })">{{ zoomLabel }}%</button>
      <button type="button" title="放大" aria-label="放大" @click="flow.zoomIn({ duration: motionDuration(120) })"><Plus :size="16" /></button>
      <button type="button" title="查看全图（当前展开内容）" aria-label="查看全图" @click="fitCanvas"><LocateFixed :size="16" /></button>
      <button type="button" :title="selected ? '定位选中节点' : '定位根节点'" :aria-label="selected ? '定位选中节点' : '定位根节点'" :disabled="!locateTarget" @click="locateTarget && centerOn(locateTarget)">定位</button>
      <button type="button" title="小地图" aria-label="小地图" :aria-pressed="minimap" @click="minimap = !minimap">▤</button>
    </div>
  </div>
</template>

<style scoped>
/* Medium zoom retains titles and geometry, hiding controls that are too small to use. */
.compact-nodes :deep(.node-symbol), .compact-nodes :deep(.node-mark),
.compact-nodes :deep(.task-check), .compact-nodes :deep(.status-emblem), .compact-nodes :deep(.fold-button) { display: none; }
.compact-nodes :deep(.map-card) { box-shadow: none; }
.canvas-controls button[aria-label="恢复 100% 缩放"] { width: auto; min-width: 54px; padding: 0 6px; font-variant-numeric: tabular-nums; }
.overview-hint { position: absolute; bottom: 66px; left: 50%; transform: translateX(-50%); padding: 7px 14px; border: 1px solid #dcd7ea; border-radius: 20px; background: #fffffff0; color: #665b80; font-size: 12px; pointer-events: none; white-space: nowrap; }
</style>
