import { indexChildren } from './model.ts'
import type { Graph } from './model.ts'

const minimumWidth = 212
const maximumWidth = 344
const compactHeight = 66
const titleGutter = 72
const titleLineHeight = 20
const horizontalGap = 96
const verticalGap = 26

export interface PositionedNode {
  id: string
  parentId: string | null
  depth: number
  direction: 'left' | 'right' | 'down'
  width: number
  height: number
  position: { x: number; y: number }
}

function cardSize(title: string, adornments = 0): { width: number; height: number } {
  // Size the card by its widest line and reserve a row even for blank lines.
  const gutter = titleGutter + adornments * 25
  const lines = title.split(/\r\n?|\n/)
  const maxTextWidth = maximumWidth - gutter
  let widest = 0
  let rows = 0
  for (const line of lines) {
    let lineWidth = 0
    for (const character of line) lineWidth += character.codePointAt(0)! < 128 ? 9 : 16
    widest = Math.max(widest, lineWidth)
    rows += Math.max(1, Math.ceil(lineWidth / maxTextWidth))
  }
  if (lines.length === 1) rows = Math.min(rows, 2)
  return {
    width: Math.min(maximumWidth, Math.max(minimumWidth, widest + gutter)),
    height: compactHeight + (rows - 1) * titleLineHeight,
  }
}

/** Reserve a rectangle for each subtree and align the cards by hierarchy depth. */
export function layoutGraph(graph: Graph, folded: ReadonlySet<string>, focus?: string): PositionedNode[] {
  const down = graph.direction === 'down'
  const both = graph.direction === 'both'
  const children = indexChildren(graph)
  const roots = focus && graph.nodes[focus] ? [graph.nodes[focus]] : (children.get(null) ?? [])
  // Resolve sides before folding so hidden branches never change their neighbours' side.
  const sides = new Map<string, 'left' | 'right'>()
  const queue = [...(children.get(null) ?? [])]
  for (let i = 0; i < queue.length; i++) {
    const parent = queue[i]
    const descendants = children.get(parent.id) ?? []
    descendants.forEach((child, index) => {
      sides.set(child.id, parent.parentId === null ? child.side ?? (index % 2 ? 'left' : 'right') : sides.get(parent.id) ?? 'right')
      queue.push(child)
    })
  }
  const pending = roots.map((node) => ({ node, depth: 0 })).reverse()
  const ordered: PositionedNode[] = []
  const visibleChildren = new Map<string, string[]>()
  const widths: number[] = []

  while (pending.length) {
    const { node, depth } = pending.pop()!
    const item = graph.items[node.itemId]
    const size = cardSize(item.title, Number(Boolean(item.icon)) + Number(Boolean(item.status)))
    if (item.image) size.height += 120
    // Solve downward layout in transposed dimensions to keep sibling subtrees disjoint.
    if (down) [size.width, size.height] = [size.height, size.width]
    ordered.push({ id: node.id, parentId: node.parentId, depth, direction: down ? 'down' : both ? sides.get(node.id) ?? 'right' : graph.direction === 'left' ? 'left' : 'right', ...size, position: { x: 0, y: 0 } })
    widths[depth] = Math.max(widths[depth] ?? 0, size.width)
    const visible = folded.has(node.id) ? [] : (children.get(node.id) ?? [])
    if (visible.length) visibleChildren.set(node.id, visible.map((child) => child.id))
    for (let i = visible.length - 1; i >= 0; i--) pending.push({ node: visible[i], depth: depth + 1 })
  }

  const subtreeHeights = new Map<string, number>()
  for (let i = ordered.length - 1; i >= 0; i--) {
    const { id, height } = ordered[i]
    const descendants = visibleChildren.get(id) ?? []
    const heightOf = (ids: string[]) => Math.max(0, ids.reduce((sum, child) => sum + subtreeHeights.get(child)! + verticalGap, 0) - verticalGap)
    const childrenHeight = both && graph.nodes[id].parentId === null
      ? Math.max(heightOf(descendants.filter(child => sides.get(child) === 'left')), heightOf(descendants.filter(child => sides.get(child) !== 'left')))
      : heightOf(descendants)
    subtreeHeights.set(id, Math.max(height, childrenHeight))
  }

  const columns = [0]
  for (const width of widths) columns.push(columns.at(-1)! + width + horizontalGap)
  const blockTops = new Map<string, number>()
  let top = 0
  for (const root of roots) {
    blockTops.set(root.id, top)
    top += subtreeHeights.get(root.id)! + verticalGap
  }

  // Inherit a manually positioned parent's offset without changing saved positions.
  const offsets = new Map<string, { x: number; y: number }>()
  for (const node of ordered) {
    const blockTop = blockTops.get(node.id)!
    const span = subtreeHeights.get(node.id)!
    let baseX = columns[node.depth]
    let baseY = blockTop + (span - node.height) / 2
    if (down) {
      ;[baseX, baseY] = [baseY, baseX]
      ;[node.width, node.height] = [node.height, node.width]
    } else if (node.direction === 'left') baseX = both ? widths[0] - baseX - node.width : -baseX - node.width
    // Each side owns its vertical stack; the root spans the taller of the two.
    const descendants = visibleChildren.get(node.id) ?? []
    const groups = both && graph.nodes[node.id].parentId === null
      ? [descendants.filter(child => sides.get(child) === 'left'), descendants.filter(child => sides.get(child) !== 'left')]
      : [descendants]
    for (const group of groups) {
      const height = Math.max(0, group.reduce((sum, child) => sum + subtreeHeights.get(child)! + verticalGap, 0) - verticalGap)
      let childTop = blockTop + (span - height) / 2
      for (const child of group) {
        blockTops.set(child, childTop)
        childTop += subtreeHeights.get(child)! + verticalGap
      }
    }
    const manual = graph.nodes[node.id].position
    const offset = manual ? { x: manual.x - baseX, y: manual.y - baseY }
      : (node.parentId && offsets.get(node.parentId)) || { x: 0, y: 0 }
    offsets.set(node.id, offset)
    node.position = { x: baseX + offset.x, y: baseY + offset.y }
  }
  return ordered
}
