/** View preferences belong to a browser tab, independently of shared document content. */
export interface GraphView {
  selected?: string | null
  folded?: string[]
  focus?: string | null
  view?: 'canvas' | 'outline'
  viewport?: { x: number; y: number; zoom: number }
}
export function readView(id: string): GraphView {
  try {
    const value = JSON.parse(sessionStorage.getItem('knowledge-graph:view:' + id) ?? localStorage.getItem('knowledge-graph:view:' + id) ?? '{}')
    return value && typeof value === 'object' ? value : {}
  } catch { return {} }
}
export function saveView(id: string, changes: GraphView): void {
  // A full storage quota must not prevent editing or moving the canvas.
  try {
    const value = JSON.stringify({ ...readView(id), ...changes })
    sessionStorage.setItem('knowledge-graph:view:' + id, value)
    localStorage.setItem('knowledge-graph:view:' + id, value)
  } catch { /* View memory is best effort. */ }
}
export function savedViewport(id: string): { x: number; y: number; zoom: number } {
  const value = readView(id).viewport
  return value && [value.x, value.y, value.zoom].every(Number.isFinite) && value.zoom >= 0.00001 && value.zoom <= 4
    ? value : { x: 88, y: 82, zoom: 0.83 }
}
