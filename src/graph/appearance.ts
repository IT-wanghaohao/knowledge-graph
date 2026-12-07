import { indexChildren, type Graph, type Item } from './model.ts'

/** Use document depth even when a branch is focused or ancestors are folded. */
export function hierarchyDepths(graph: Graph): Map<string, number> {
  const children = indexChildren(graph)
  const pending = (children.get(null) ?? []).map((node) => ({ id: node.id, depth: 0 }))
  const depths = new Map<string, number>()
  while (pending.length) {
    const { id, depth } = pending.pop()!
    if (depths.has(id)) continue
    depths.set(id, depth)
    for (const child of children.get(id) ?? []) pending.push({ id: child.id, depth: depth + 1 })
  }
  return depths
}

export const nodeIcons = ['💡', '📚', '🎯', '📌', '⭐', '📝', '🔧', '🌱']
export const statuses = {
  todo: { icon: '☐', label: '待办' }, doing: { icon: '◷', label: '处理中' },
  done: { icon: '✓', label: '已完成' }, warning: { icon: '⚠', label: '警告' }, urgent: { icon: '‼', label: '紧急' },
}

/** Text symbols remain readable in outline and raster exports. */
export function statusLabel(item: Item): string {
  return item.status ? statuses[item.status].icon : ''
}

/** Shared colors keep canvas, outline and image export consistent. Custom colors override depth. */
export function nodeColors(item: Item, depth: number): { background: string; color: string } {
  const palette = [
    { background: '#6d629d', color: '#ffffff' },
    { background: '#e4edf6', color: '#324d68' },
    { background: '#e7f0e8', color: '#385944' },
    { background: '#f5f0e7', color: '#62543d' },
  ]
  const defaults = palette[Math.min(depth, palette.length - 1)]
  return { background: item.background ?? defaults.background, color: item.textColor ?? defaults.color }
}
