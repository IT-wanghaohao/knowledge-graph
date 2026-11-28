import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import type { useWorkspace } from '../graph/workspace.ts'
import type { Graph } from '../graph/model.ts'

/** Load closed documents on demand; overlay live edits so searches never lag local typing. */
export function useKnowledgeIndex(workspace: ReturnType<typeof useWorkspace>) {
  const cache = shallowRef(new Map<string, Graph>())
  const loading = ref(false)
  const error = ref('')
  let generation = 0
  let pending: Promise<void> | undefined
  const fetched = new Map<string, number>()
  watch(workspace.graph, graph => {
    cache.value = new Map(cache.value).set(graph.id, graph)
  })
  const graphs = computed(() => workspace.library.value.flatMap(entry => {
    const graph = entry.id === workspace.graph.value.id ? workspace.graph.value : cache.value.get(entry.id)
    return graph ? [graph] : []
  }))
  function refresh(): Promise<void> {
    // Selection changes reuse one in-flight read; closed documents expire after 30 seconds.
    if (pending) return pending
    pending = load().finally(() => { pending = undefined })
    return pending
  }
  async function load(): Promise<void> {
    const request = ++generation
    loading.value = true
    error.value = ''
    const failures: string[] = []
    for (const entry of workspace.library.value) {
      if (entry.id === workspace.graph.value.id || Date.now() - (fetched.get(entry.id) ?? 0) < 30_000) continue
      try {
        const graph = await workspace.readGraph(entry.id)
        if (request !== generation) return
        cache.value = new Map(cache.value).set(entry.id, graph)
        fetched.set(entry.id, Date.now())
      } catch { failures.push(entry.title) }
    }
    if (request !== generation) return
    error.value = failures.length ? '部分图谱无法读取：' + failures.join('、') : ''
    loading.value = false
  }
  onUnmounted(() => { generation++ })
  return { graphs, loading, error, refresh }
}
