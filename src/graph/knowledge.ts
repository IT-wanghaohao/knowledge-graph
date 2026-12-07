import type { Graph } from './model.ts'

export interface KnowledgeResult {
  graphId: string
  graphTitle: string
  nodeId: string
  title: string
  path: string
  note: string
  tags: string[]
  kind?: 'link' | 'alias'
}

/** Preserve placement paths because shared content can appear in several branches. */
export function nodeResult(graph: Graph, id: string): KnowledgeResult {
  const node = graph.nodes[id]
  const item = graph.items[node.itemId]
  const ancestors: string[] = []
  const seen = new Set([id])
  let parent = node.parentId
  while (parent && graph.nodes[parent] && !seen.has(parent)) {
    seen.add(parent)
    ancestors.unshift(graph.items[graph.nodes[parent].itemId].title)
    parent = graph.nodes[parent].parentId
  }
  return { graphId: graph.id, graphTitle: graph.title, nodeId: id, title: item.title,
    path: ancestors.join(' / '), note: item.note, tags: item.tags }
}

export function searchKnowledge(graphs: Graph[], query: string): KnowledgeResult[] {
  return searchKnowledgePage(graphs, query, Infinity).results
}

/** Count all matches, but build ancestor paths only for results the UI can display. */
export function searchKnowledgePage(graphs: Graph[], query: string, limit = 100): { results: KnowledgeResult[]; total: number } {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const results: KnowledgeResult[] = []
  let total = 0
  if (!words.length) return { results, total }
  for (const graph of graphs) {
    // Aliases share content: evaluate each item once while counting every placement.
    const matches = new Map<string, boolean>()
    for (const node of Object.values(graph.nodes)) {
      if (!matches.has(node.itemId)) {
        const item = graph.items[node.itemId]
        const text = [item.title, item.note, ...item.tags].join('\n').toLocaleLowerCase()
        matches.set(node.itemId, words.every(word => text.includes(word)))
      }
      if (!matches.get(node.itemId)) continue
      total++
      if (results.length < limit) results.push(nodeResult(graph, node.id))
    }
  }
  return { results, total }
}

/** Explicit incoming links and same-document aliases are distinct reference types. */
export function incomingLinks(graphs: Graph[], target: Graph, id: string): KnowledgeResult[] {
  const itemId = target.nodes[id]?.itemId
  if (!itemId) return []
  return graphs.flatMap(graph => Object.values(graph.nodes).flatMap(node => {
    if (graph.id === target.id && node.id === id) return []
    const item = graph.items[node.itemId]
    const kind = item.link?.graphId === target.id && item.link.nodeId === id ? 'link'
      : graph.id === target.id && node.itemId === itemId ? 'alias' : undefined
    return kind ? [{ ...nodeResult(graph, node.id), kind }] : []
  }))
}

/** Selected descendants move with their highest selected ancestor, never twice. */
export function selectionRoots(graph: Graph, ids: ReadonlySet<string>): string[] {
  return [...ids].filter(id => {
    if (!graph.nodes[id]) return false
    for (let parent = graph.nodes[id].parentId; parent; parent = graph.nodes[parent]?.parentId) {
      if (ids.has(parent)) return false
    }
    return true
  })
}
