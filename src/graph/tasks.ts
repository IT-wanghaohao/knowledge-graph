import type { Graph } from './model.ts'
import type { PositionedNode } from './layout.ts'
import type { ImageOptions, ImageMetrics } from './image.ts'

export interface TaskInputs {
  layout: { graph: Graph; folded: string[]; focus?: string }
  import: { text: string }
  export: { graph: Graph; root?: string; format: 'png' | 'svg' | 'json' | 'md'; options: ImageOptions }
  measure: { graph: Graph; root?: string; options: ImageOptions }
}
export interface TaskResults {
  layout: PositionedNode[]
  import: Graph
  export: Blob
  measure: ImageMetrics
}

/** Each expensive operation owns a worker, so cancellation also frees its memory. */
export function runTask<K extends keyof TaskInputs>(kind: K, input: TaskInputs[K], signal?: AbortSignal): Promise<TaskResults[K]> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('已取消', 'AbortError')); return }
    const worker = new Worker(new URL('./task.worker.ts', import.meta.url), { type: 'module' })
    const cleanup = () => { worker.terminate(); signal?.removeEventListener('abort', abort) }
    const abort = () => { cleanup(); reject(new DOMException('已取消', 'AbortError')) }
    signal?.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data }) => {
      cleanup()
      if (data.error) reject(new Error(data.error))
      else resolve(data.result)
    }
    worker.onerror = event => { cleanup(); reject(new Error(event.message || '后台任务失败，请重试')) }
    try { worker.postMessage({ kind, input }) } catch (error) { cleanup(); reject(error) }
  })
}
