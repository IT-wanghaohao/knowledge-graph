import { onUnmounted, ref, shallowRef } from 'vue'
import { GraphDocument } from './document.ts'
import { copyGraphInto } from './edit.ts'
import { listVersions, saveVersion } from './history.ts'
import { readBackup, restoreCopies } from './backup.ts'
import type { SaveState } from './storage.ts'
import { loadLibrary, saveLibrary, seedExample } from './library.ts'
import type { LibraryEntry } from './library.ts'
import { createGraph } from './model.ts'
import type { Graph } from './model.ts'

/** Keep one editor document open and release its IndexedDB handle on graph changes. */
export function useWorkspace() {
  const active = shallowRef<GraphDocument>()
  const graph = shallowRef(createGraph())
  const library = ref<LibraryEntry[]>([])
  const versions = shallowRef<ReturnType<typeof listVersions>>([])
  const loading = ref(true)
  const saveState = ref<SaveState>('saved')
  const storageIssue = ref('')
  let dirty = false
  let retryId: string | undefined
  // Warn only while edits are not durable; never block ordinary saved-page navigation.
  const beforeUnload = (event: BeforeUnloadEvent) => {
    if (saveState.value !== 'saved' || storageIssue.value) {
      event.preventDefault()
      event.returnValue = ''
    }
  }
  window.addEventListener('beforeunload', beforeUnload)
  const snapshotTimer = setInterval(() => {
    if (dirty && active.value) {
      dirty = false
      saveVersion(active.value, '自动版本', true)
    }
  }, 120_000)
  let generation = 0

  function remember(entry: LibraryEntry): void {
    // Opening a graph updates recency without changing the user's sidebar order.
    const index = library.value.findIndex(candidate => candidate.id === entry.id)
    if (index < 0) library.value = [entry, ...library.value]
    else library.value = library.value.map(candidate => candidate.id === entry.id ? entry : candidate)
    saveLibrary(library.value)
  }

  /** Save manual ordering before publishing it so a storage failure leaves the visible order intact. */
  function reorderLibrary(id: string, targetId: string, after = false): void {
    if (id === targetId) return
    const entry = library.value.find(candidate => candidate.id === id)
    if (!entry || !library.value.some(candidate => candidate.id === targetId)) return
    const next = library.value.filter(candidate => candidate.id !== id)
    const index = next.findIndex(candidate => candidate.id === targetId)
    next.splice(index + Number(after), 0, entry)
    saveLibrary(next)
    library.value = next
  }

  async function open(id: string, initialize?: (doc: GraphDocument) => void): Promise<void> {
    await active.value?.flush()
    if (dirty && active.value) {
      dirty = false
      saveVersion(active.value, '切换图谱前', true)
      await active.value.flush()
    }
    const request = ++generation
    loading.value = true
    const doc = new GraphDocument(id)
    try {
      await doc.open()
      if (request !== generation) {
        doc.destroy()
        return
      }
      initialize?.(doc)
      active.value?.destroy()
      active.value = doc
      dirty = false
      saveState.value = doc.saveState
      doc.onSaveState = (state) => { saveState.value = state }
      const refresh = () => {
        graph.value = doc.read()
        const entry = library.value.find((candidate) => candidate.id === id)
        if (entry && entry.title !== graph.value.title) {
          entry.title = graph.value.title
          try { saveLibrary(library.value) } catch { storageIssue.value = '图谱索引保存失败，请重试或备份工作区' }
        }
      }
      doc.ydoc.on('afterTransaction', ({ changed }) => {
        if (changed.size) {
          // Version snapshots do not invalidate layout or rebuild the active graph.
          const versionMap = doc.ydoc.getMap('versions')
          if ([...changed.keys()].some(type => (type as unknown) !== versionMap)) {
            dirty = true
            refresh()
          }
          if ([...changed.keys()].some(type => (type as unknown) === versionMap)) versions.value = listVersions(doc)
        }
      })
      refresh()
      versions.value = listVersions(doc)
      storageIssue.value = ''
      try { remember({ id, title: graph.value.title, openedAt: Date.now() }) }
      catch { storageIssue.value = '图谱索引保存失败，请重试或备份工作区' }
      retryId = undefined
    } catch (error) {
      doc.destroy()
      retryId = id
      storageIssue.value = '图谱打开失败，请重试；也可以修复图谱索引'
      throw error
    } finally {
      if (request === generation) loading.value = false
    }
  }

  async function start(): Promise<void> {
    try { library.value = loadLibrary() }
    catch { storageIssue.value = '图谱索引无法读取，请修复索引以找回本地图谱'; loading.value = false; return }
    // Recency chooses the startup document independently of the manually ordered index.
    if (library.value.length) await open(library.value.reduce((latest, entry) => entry.openedAt > latest.openedAt ? entry : latest).id)
    else await open(crypto.randomUUID(), (doc) => {
      doc.edit(seedExample)
      doc.undo.clear()
    })
  }

  async function create(title: string, source?: Graph): Promise<void> {
    const id = source && !library.value.some((entry) => entry.id === source.id) ? source.id : crypto.randomUUID()
    await open(id, (doc) => {
      doc.edit((draft) => {
        draft.title = title
        if (source && id === source.id) Object.assign(draft, structuredClone(source), { title })
        else if (source) copyGraphInto(source, draft)
      })
      doc.undo.clear()
    })
  }

  async function readGraph(id: string): Promise<Graph> {
    if (active.value?.id === id) return graph.value
    const doc = new GraphDocument(id)
    try {
      await doc.open()
      return doc.read()
    } finally {
      doc.destroy()
    }
  }

  /** Release the active database before deleting it; persist the index first and roll it back on failure. */
  async function remove(id: string): Promise<void> {
    if (!library.value.some(entry => entry.id === id)) return
    if (active.value?.id === id) {
      const next = library.value.find(entry => entry.id !== id)
      if (next) await open(next.id)
      else await create('未命名图谱')
    }
    const previous = library.value
    const remaining = previous.filter(entry => entry.id !== id)
    saveLibrary(remaining)
    try {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase('knowledge-graph:' + id)
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error ?? new Error('图谱删除失败'))
        // A blocked delete cannot be cancelled; keep it pending until other connections close.
        request.onblocked = () => { storageIssue.value = '删除正在等待其他窗口释放图谱，请关闭其他窗口' }
      })
      library.value = remaining
      storageIssue.value = ''
    } catch (error) {
      saveLibrary(previous)
      throw error
    }
  }

  /** Rebuild only the lightweight index; persisted graph databases remain untouched. */
  async function repair(): Promise<void> {
    if (!indexedDB.databases) throw new Error('此浏览器不支持自动查找，请使用工作区备份恢复')
    const entries: LibraryEntry[] = []
    for (const database of await indexedDB.databases()) {
      if (!database.name?.startsWith('knowledge-graph:')) continue
      const id = database.name.slice('knowledge-graph:'.length)
      const recovered = await readGraph(id)
      entries.push({ id, title: recovered.title, openedAt: Date.now() })
    }
    saveLibrary(entries)
    library.value = entries
    storageIssue.value = ''
    if (!active.value) await start()
  }

  async function retry(): Promise<void> {
    if (retryId) await open(retryId)
    else if (active.value) {
      await active.value.flush()
      saveLibrary(library.value)
      storageIssue.value = ''
    }
    else await start()
  }

  async function backup(): Promise<string> {
    const graphs = []
    for (const entry of library.value) graphs.push(await readGraph(entry.id))
    if (!graphs.length) throw new Error('没有可备份的图谱；索引损坏时请先修复索引')
    return JSON.stringify({ format: 'zhizhi-workspace', version: 1, graphs }, null, 2)
  }

  async function restore(text: string): Promise<void> {
    const graphs = restoreCopies(readBackup(text))
    for (const source of graphs) {
      await create(source.title, source)
      await active.value?.flush()
    }
  }

  onUnmounted(() => {
    window.removeEventListener('beforeunload', beforeUnload)
    clearInterval(snapshotTimer)
    generation++
    active.value?.destroy()
  })
  return { active, graph, library, versions, loading, saveState, storageIssue, start, open, create, readGraph, reorderLibrary, remove, repair, retry, backup, restore }
}
