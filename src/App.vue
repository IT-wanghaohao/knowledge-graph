<script setup lang="ts">
import {
  ArrowDownToLine, ArrowUpFromLine, BookOpen, ChevronDown, Settings, Search,
  Archive, History, Network, PanelLeft, Plus,
} from '@lucide/vue'
import GraphCanvas from './components/GraphCanvas.vue'
import GraphLibrary from './components/GraphLibrary.vue'
// Bundle the sidebar logo with a content hash so updated branding cannot reuse the old public URL cache.
import brandIcon from './assets/brand.svg'
import CanvasToolbar from './components/CanvasToolbar.vue'
import NodeStatus from './components/NodeStatus.vue'
import VirtualOutline from './components/VirtualOutline.vue'
import CommandPalette from './components/CommandPalette.vue'
import NodeDetails from './components/NodeDetails.vue'
import { computed } from 'vue'
import EditorDialogs from './components/EditorDialogs.vue'
import { usePreferences } from './composables/usePreferences.ts'
import { hierarchyDepths, nodeColors } from './graph/appearance.ts'
import { useEditor } from './composables/useEditor.ts'
const editor = useEditor()
const preferences = usePreferences()
const {
  workspace, graph, library, loading, saveState, storageIssue,
  selection, selectMany, moveMany, commandOpen, knowledge, backlinks, jumpKnowledge,
  backupWorkspace, requestDeleteGraph, selected, focus, folded, descendantCounts,
  view, showLibrary, linking, message, nodeMenu,
  item, aliases, allRows, outline, highlighted,
  visibleGraph, related, notify, report, select, toggleFold, reveal,
  editTitle, add, addParent, reorderSelected, foldSelected, deleteSingle, copyFromMenu,
  pasteFromMenu, openNodeMenu, runNodeAction, changeItem, renameNode, dropMove,
  duplicate, removeSelected, openPanel, editRelation, visitLink, openGraph,
} = editor
const depths = computed(() => hierarchyDepths(graph.value))
const selectedDepth = computed(() => depths.value.get(selected.value ?? '') ?? 0)

function reorderLibrary(id: string, targetId: string, after: boolean): void {
  try { workspace.reorderLibrary(id, targetId, after) }
  catch { notify('图谱排序保存失败，请重试') }
}
</script>

<template>
  <!-- Graph editing, outline navigation and dialogs share the same document. -->
  <div class="workspace">
    <aside v-if="showLibrary" class="sidebar">
      <div class="brand"><img class="brand-mark" :src="brandIcon" alt="" width="42" height="42"><div><strong>知枝</strong></div></div>
      <button class="new-graph" type="button" @click="openPanel('new')"><Plus :size="17" /> 新建图谱</button>
      <div class="library-label">我的图谱</div>
      <GraphLibrary :entries="library" :active-id="graph.id" @open="openGraph" @reorder="reorderLibrary" @remove="requestDeleteGraph" />
    </aside>

    <main class="main">
      <div v-if="storageIssue || saveState === 'error'" class="form-error" role="alert">
        {{ storageIssue || '保存失败，当前修改仍在内存中。请重试或导出备份后再关闭页面。' }}
        <button type="button" @click="workspace.retry().catch((error) => notify(report(error)))">重试</button>
        <button type="button" @click="workspace.repair().catch((error) => notify(report(error)))">修复图谱索引</button>
        <button type="button" @click="backupWorkspace">备份工作区</button>
      </div>
      <header class="topbar">
        <div class="document-title">
          <button class="icon-button" type="button" title="切换图谱列表" aria-label="切换图谱列表" @click="showLibrary = !showLibrary"><PanelLeft :size="19" /></button>
          <span class="title-divider" />
          <details class="menu">
            <summary :title="graph.title"><BookOpen :size="17" /><strong>{{ graph.title }}</strong><ChevronDown :size="15" /></summary>
            <div class="menu-popover">
              <button type="button" @click="openPanel('rename')">重命名图谱</button>
              <button type="button" @click="workspace.create(graph.title + ' 副本', graph).catch((error) => notify(report(error)))">复制图谱</button>
            </div>
          </details>
        </div>
        <div class="top-actions">
          <button class="quiet-button" type="button" title="搜索（Ctrl / ⌘ + K）" @click="editor.openCommands()"><Search :size="16" /> 搜索</button>
          <button class="quiet-button" type="button" @click="openPanel('import')"><ArrowUpFromLine :size="16" /> 导入</button>
          <button class="quiet-button" type="button" @click="openPanel('history')"><History :size="16" /> 历史</button>
          <button class="primary-button" type="button" @click="openPanel('export')"><ArrowDownToLine :size="16" /> 导出</button>
          <button class="quiet-button workspace-backup-trigger" type="button" aria-label="工作区备份与恢复" title="工作区备份与恢复" @click="openPanel('workspace')"><Archive :size="16" /><span>备份</span></button>
        </div>
      </header>
      <div class="editor">
        <div class="canvas-workspace">
          <CanvasToolbar :editor="editor" :depth="selectedDepth" />
          <div class="canvas-content">
            <div v-if="loading" class="empty">正在打开图谱…</div>
            <div v-else-if="!allRows.length" class="empty"><Network :size="32" /><button class="primary-button" type="button" @click="add('root')"><Plus :size="16" /> 添加第一个节点</button></div>
            <GraphCanvas v-else-if="view === 'canvas'" :key="graph.id" :ref="(element) => editor.canvas.value = element as InstanceType<typeof GraphCanvas> | undefined" :graph="visibleGraph" :selected="selected" :selection="selection"
              :folded="folded" :focus="focus" :highlighted="highlighted" :linking="Boolean(linking)" :descendant-counts="descendantCounts" :preferences="preferences.value.value"
              @select-many="selectMany" @move-many="moveMany" @status="(id, status) => changeItem(id, { status })" @select="select" @rename="renameNode" @fold="toggleFold" @drop="dropMove"
              @context="openNodeMenu" @relation="editRelation" @clear-focus="focus = null" />
            <section v-else class="outline" aria-label="图谱大纲">
              <div class="outline-title"><h1>{{ graph.title }}</h1><button v-if="focus" class="quiet-button" type="button" @click="focus = null">退出分支聚焦</button></div>
              <VirtualOutline :rows="outline.filter(row => visibleGraph.nodes[row.id])" :selected="selected" v-slot="{ row }">
                <div class="outline-row" :class="{ active: selection.has(row.id), matched: highlighted.has(row.id) }"
                  :style="{ paddingInlineStart: Math.min(row.depth, 24) * 21 + 8 + 'px' }">
                  <button v-if="row.children" class="icon-button" type="button" :aria-expanded="!folded.has(row.id)"
                    :aria-label="folded.has(row.id) ? '展开分支，' + descendantCounts.get(row.id) + ' 个后代节点' : '折叠分支'"
                    @click="toggleFold(row.id)">{{ folded.has(row.id) ? '▸ ' + descendantCounts.get(row.id) : '▾' }}</button>
                  <span v-else class="outline-dot">•</span>
                  <NodeStatus v-if="graph.items[graph.nodes[row.id].itemId].status" :status="graph.items[graph.nodes[row.id].itemId].status!"
                    @change="changeItem(graph.nodes[row.id].itemId, { status: $event })" />
                  <button class="outline-label" :style="nodeColors(graph.items[graph.nodes[row.id].itemId], depths.get(row.id) ?? 0)" type="button" @click="select(row.id, $event.ctrlKey || $event.metaKey)" @dblclick="editTitle(row.id)"
                    @contextmenu="openNodeMenu(row.id, $event)"
                    @keydown.enter.prevent.stop="selected === row.id ? add('sibling') : select(row.id)">{{ graph.items[graph.nodes[row.id].itemId].icon }} {{ row.title }}</button>
                </div>
              </VirtualOutline>
            </section>
          </div>
        </div>
        <!-- Leaving details remain visible for motion but must no longer accept input. -->
        <Transition name="inspector" @before-leave="element => { element.setAttribute('inert', ''); element.setAttribute('aria-hidden', 'true') }" @enter="element => { element.removeAttribute('inert'); element.removeAttribute('aria-hidden') }">
          <NodeDetails v-if="item && selected && selection.size === 1" :backlinks="backlinks" :index-loading="knowledge.loading.value" :index-error="knowledge.error.value" @backlink="jumpKnowledge" :item="item" :related="related" :aliases="aliases" :linking="Boolean(linking)"
            @change="changeItem" @close="select(null)" @focus="focus = selected" @duplicate="duplicate(false)" @alias="duplicate(true)"
            @remove="removeSelected" @relationship="linking = linking ? null : selected" @jump="reveal" @edit-relation="editRelation"
            @set-link="openPanel('link')" @visit-link="visitLink" />
        </Transition>
      </div>
      <footer class="statusbar"><span class="save-indicator" :style="{ background: saveState === 'error' || storageIssue ? '#c24136' : saveState === 'saving' ? '#b7791f' : undefined }" /><span role="status">{{ loading ? '打开中' : storageIssue ? '存储异常' : saveState === 'saving' ? '保存中…' : saveState === 'error' ? '保存失败' : '已保存到本地' }}</span><span class="status-spacer" /> <span>{{ allRows.length }} 个节点 · {{ Object.keys(graph.edges).length }} 条关系</span><button class="icon-button settings-trigger" type="button" aria-label="设置" title="设置（Ctrl / ⌘ + ,）" @click="openPanel('help')"><Settings :size="18" /></button></footer>
    </main>

    <CommandPalette v-if="commandOpen" :editor="editor" />
    <EditorDialogs :editor="editor" :preferences="preferences" />
    <div v-if="nodeMenu && selected" :ref="(element) => editor.nodeMenuElement.value = element as HTMLElement | undefined" class="menu-popover node-menu" role="group" aria-label="节点操作"
      :style="{ left: nodeMenu.x + 'px', top: nodeMenu.y + 'px' }" @pointerdown.stop>
      <button type="button" @click="runNodeAction(addParent)">插入上级节点 <kbd>Shift+Tab</kbd></button>
      <button type="button" @click="runNodeAction(() => reorderSelected(-1))">上移节点 <kbd>Alt+↑</kbd></button>
      <button type="button" @click="runNodeAction(() => reorderSelected(1))">下移节点 <kbd>Alt+↓</kbd></button>
      <button v-if="descendantCounts.get(selected)" type="button" @click="runNodeAction(foldSelected)">{{ folded.has(selected) ? '展开分支' : '折叠分支' }}</button>
      <div class="node-menu-separator" />
      <button type="button" @click="runNodeAction(() => copyFromMenu(false))">复制分支</button>
      <button type="button" @click="runNodeAction(() => copyFromMenu(true))">剪切分支</button>
      <button type="button" @click="runNodeAction(pasteFromMenu)">粘贴到节点下</button>
      <div class="node-menu-separator" />
      <button class="danger" type="button" @click="runNodeAction(deleteSingle)">删除当前节点 <kbd>Delete</kbd></button>
      <button class="danger" type="button" @click="runNodeAction(removeSelected)">删除整条分支</button>
    </div>
    <div v-if="message" class="toast" role="status">{{ message }}</div>
  </div>
</template>
