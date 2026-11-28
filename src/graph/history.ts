import type { GraphDocument } from './document.ts'
import type { Graph } from './model.ts'

export interface Version {
  id: string
  createdAt: number
  title: string
  graph: Graph
  automatic?: boolean
}

/** Store explicit versions outside the undo scope so undo never removes a backup. */
export function listVersions(doc: GraphDocument): Version[] {
  return [...doc.ydoc.getMap<Version>('versions').values()].sort((a, b) => b.createdAt - a.createdAt)
}

export function saveVersion(doc: GraphDocument, title: string, automatic = false): Version {
  const version = { id: crypto.randomUUID(), title, createdAt: Date.now(), graph: doc.read(), automatic }
  doc.ydoc.transact(() => {
    const versions = doc.ydoc.getMap<Version>('versions')
    versions.set(version.id, version)
    // Automatic snapshots are bounded independently; manual checkpoints are retained.
    for (const old of listVersions(doc).filter((entry) => entry.automatic).slice(20)) versions.delete(old.id)
  })
  return version
}
