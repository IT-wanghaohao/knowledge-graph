type Rectangle = { x: number; y: number; width: number; height: number }
type Positioned = { id: string; position: { x: number; y: number }; width?: number; height?: number }
type Connection = { source: string; target: string }

/** Include crossing edges and their offscreen endpoints, not only cards inside the viewport. */
export function viewportElements<N extends Positioned, E extends Connection>(nodes: N[], edges: E[], view: Rectangle): { nodes: N[]; edges: E[] } {
  const intersects = (x: number, y: number, right: number, bottom: number) =>
    x <= view.x + view.width && right >= view.x && y <= view.y + view.height && bottom >= view.y
  const lookup = new Map(nodes.map(node => [node.id, node]))
  const keep = new Set<string>()
  for (const node of nodes) {
    if (intersects(node.position.x, node.position.y, node.position.x + (node.width ?? 0), node.position.y + (node.height ?? 0))) keep.add(node.id)
  }
  const visibleEdges = edges.filter(edge => {
    const a = lookup.get(edge.source), b = lookup.get(edge.target)
    if (!a || !b) return false
    const left = Math.min(a.position.x, b.position.x), top = Math.min(a.position.y, b.position.y)
    const right = Math.max(a.position.x + (a.width ?? 0), b.position.x + (b.width ?? 0))
    const bottom = Math.max(a.position.y + (a.height ?? 0), b.position.y + (b.height ?? 0))
    if (!intersects(left, top, right, bottom)) return false
    keep.add(a.id); keep.add(b.id)
    return true
  })
  return { nodes: nodes.filter(node => keep.has(node.id)), edges: visibleEdges }
}
