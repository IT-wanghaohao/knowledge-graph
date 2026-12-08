import * as Y from 'yjs'

export type SaveState = 'saving' | 'saved' | 'error'

/** Keep the existing y-indexeddb schema, but acknowledge transaction commits and failures. */
export class DocumentStorage {
  private channel?: BroadcastChannel
  private db?: IDBDatabase
  private pending: Uint8Array[] = []
  private running?: Promise<void>
  private closed = false

  private doc: Y.Doc
  private changed: (state: SaveState) => void

  constructor(doc: Y.Doc, changed: (state: SaveState) => void) {
    this.doc = doc
    this.changed = changed
  }

  async open(name: string): Promise<void> {
    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('updates', { autoIncrement: true })
        request.result.createObjectStore('custom')
      }
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(new Error('数据库被其他窗口占用，请关闭其他窗口后重试'))
      request.onsuccess = () => {
        if (this.closed) { request.result.close(); reject(new Error('图谱已关闭')) }
        else resolve(request.result)
      }
    })
    this.db.onversionchange = () => { this.db?.close(); this.changed('error') }
    await new Promise<void>((resolve, reject) => {
      const transaction = this.db!.transaction('updates', 'readonly')
      const request = transaction.objectStore('updates').getAll()
      transaction.onabort = () => reject(transaction.error)
      transaction.oncomplete = () => {
        try {
          Y.transact(this.doc, () => { for (const update of request.result) Y.applyUpdate(this.doc, update) }, this)
          resolve()
        } catch (error) { reject(error) }
      }
    })
    // Exchange state vectors to close the gap between reading IndexedDB and subscribing.
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(name)
      this.channel.onmessage = ({ data }) => {
        if (data.vector instanceof Uint8Array) this.channel?.postMessage({ update: Y.encodeStateAsUpdate(this.doc, data.vector) })
        else if (data.update instanceof Uint8Array) Y.applyUpdate(this.doc, data.update, this.channel)
      }
    }
    this.doc.on('update', this.update)
    this.channel?.postMessage({ vector: Y.encodeStateVector(this.doc) })
    this.changed('saved')
  }

  private update = (update: Uint8Array, origin: unknown): void => {
    if (origin === this) return
    if (origin !== this.channel) this.channel?.postMessage({ update })
    this.pending.push(update)
    void this.flush().catch(() => { /* Failed updates stay queued for an explicit retry. */ })
  }

  flush(): Promise<void> {
    if (this.running) return this.running
    this.running = this.write().finally(() => { this.running = undefined })
    return this.running
  }

  private async write(): Promise<void> {
    try {
      while (this.pending.length) {
        this.changed('saving')
        const batch = this.pending.slice()
        await new Promise<void>((resolve, reject) => {
          const transaction = this.db!.transaction('updates', 'readwrite')
          const store = transaction.objectStore('updates')
          store.add(Y.mergeUpdates(batch))
          // Compact inside the same transaction, including updates written by other tabs.
          const count = store.count()
          count.onsuccess = () => {
            if (count.result < 500) return
            const all = store.getAll()
            all.onsuccess = () => {
              try { const merged = Y.mergeUpdates(all.result); store.clear(); store.add(merged) }
              catch { transaction.abort() }
            }
          }
          transaction.oncomplete = () => resolve()
          transaction.onabort = () => reject(transaction.error ?? new Error('保存事务中断'))
        })
        this.pending.splice(0, batch.length)
      }
      this.changed('saved')
    } catch (error) { this.changed('error'); throw error }
  }

  close(): void {
    this.closed = true
    this.doc.off('update', this.update)
    this.channel?.close()
    this.db?.close()
  }
}
