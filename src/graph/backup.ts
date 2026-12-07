import { readJson } from './formats.ts'
import type { Graph } from './model.ts'

/** Validate the entire archive before writing any restored graph. */
export function readBackup(text: string): Graph[] {
  const data = JSON.parse(text)
  if (data?.format !== 'zhizhi-workspace' || data.version !== 1 || !Array.isArray(data.graphs) || !data.graphs.length) {
    throw new Error('不是有效的知枝工作区备份')
  }
  const graphs: Graph[] = data.graphs.map((graph: unknown) => readJson(JSON.stringify(graph)))
  if (new Set(graphs.map((graph) => graph.id)).size !== graphs.length) throw new Error('备份包含重复图谱')
  return graphs
}

/** Restore as copies and remap internal links together, leaving existing work untouched. */
export function restoreCopies(graphs: Graph[]): Graph[] {
  const ids = new Map(graphs.map((graph) => [graph.id, crypto.randomUUID()]))
  return graphs.map((source) => {
    const graph = structuredClone(source)
    graph.id = ids.get(source.id)!
    for (const item of Object.values(graph.items)) {
      if (item.link && ids.has(item.link.graphId)) item.link.graphId = ids.get(item.link.graphId)!
    }
    return graph
  })
}
