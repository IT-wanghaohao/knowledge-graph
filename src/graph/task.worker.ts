import { layoutGraph } from './layout.ts'
import { exportJson, exportMarkdown, importMarkdown, readJson } from './formats.ts'
import { imageMetrics, renderPng, renderSvg } from './image.ts'
import type { TaskInputs } from './tasks.ts'

type Request = { [K in keyof TaskInputs]: { kind: K; input: TaskInputs[K] } }[keyof TaskInputs]

// Parsing, layout and image encoding never need the document or Vue's reactive state.
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    let result: unknown
    if (data.kind === 'layout') result = layoutGraph(data.input.graph, new Set(data.input.folded), data.input.focus)
    else if (data.kind === 'import') {
      const text = data.input.text.replace(/^\uFEFF/, '').trim()
      result = text.startsWith('{') ? readJson(text) : importMarkdown(text)
    } else if (data.kind === 'measure') result = imageMetrics(data.input.graph, data.input.root, data.input.options)
    else {
      const { graph, root, format, options } = data.input
      result = format === 'png' ? await renderPng(graph, root, options)
        : format === 'svg' ? renderSvg(graph, root, options)
        : new Blob([format === 'json' ? exportJson(graph, root) : exportMarkdown(graph, root)],
          { type: format === 'json' ? 'application/json' : 'text/markdown;charset=utf-8' })
    }
    self.postMessage({ result })
  } catch (error) { self.postMessage({ error: error instanceof Error ? error.message : '后台任务失败' }) }
}
