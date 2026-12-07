<script setup lang="ts">
import {
  ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, BookOpen, ChevronDown, Settings,
  GitBranch, History, LayoutList, Network, PanelLeft, Plus, Redo2, Search, Sparkles, Undo2, X,
} from '@lucide/vue'
import GraphCanvas from './components/GraphCanvas.vue'
import NodeToolbar from './components/NodeToolbar.vue'
import NodeStatus from './components/NodeStatus.vue'
import VirtualOutline from './components/VirtualOutline.vue'
import CommandPalette from './components/CommandPalette.vue'
import BatchSelectionBar from './components/BatchSelectionBar.vue'
import NodeDetails from './components/NodeDetails.vue'
import { computed } from 'vue'
import EditorDialogs from './components/EditorDialogs.vue'
import { usePreferences } from './composables/usePreferences.ts'
import { hierarchyDepths, nodeColors } from './graph/appearance.ts'
import { useEditor } from './composables/useEditor.ts'
const editor = useEditor()
const preferences = usePreferences()
const {
  workspace, active, graph, library, loading, saveState, storageIssue,
  selection, selectMany, moveMany, batchTags, batchDelete, commandOpen, openCommands, knowledge, backlinks, jumpKnowledge,
  restoring, backupWorkspace, restoreWorkspace, selected, focus, folded, descendantCounts,
  view, showLibrary, search, tag, linking, message, nodeMenu,
  item, tags, aliases, allRows, outline, matches, highlighted,
  visibleGraph, related, notify, report, select, toggleFold, reveal,
  editTitle, add, addParent, reorderSelected, foldSelected, deleteSingle, copyFromMenu,
  pasteFromMenu, openNodeMenu, runNodeAction, changeItem, renameNode, dropMove, arrange,
  duplicate, removeSelected, openPanel, editRelation, visitLink, openGraph,
} = editor
const depths = computed(() => hierarchyDepths(graph.value))
const selectedDepth = computed(() => depths.value.get(selected.value ?? '') ?? 0)
</script>

<template>
  <!-- Graph editing, outline navigation and dialogs share the same document. -->
  <div class="workspace">
    <aside v-if="showLibrary" class="sidebar">
      <div class="brand"><span class="brand-mark"><GitBranch :size="22" /></span><div><strong>知枝</strong><span>个人知识图谱</span></div></div>
      <button class="new-graph" type="button" @click="openPanel('new')"><Plus :size="17" /> 新建图谱</button>
      <div class="library-label">我的图谱</div>
      <nav class="library" aria-label="我的图谱">
        <button v-for="entry in library" :key="entry.id" type="button" :class="{ current: entry.id === graph.id }"
          :aria-current="entry.id === graph.id ? 'page' : undefined" @click="openGraph(entry.id)">
          <Network :size="17" /><span>{{ entry.title }}</span>
        </button>
      </nav>
      <div class="sidebar-bottom"><small>全部图谱 · 恢复为副本</small>
        <button class="text-action" type="button" @click="backupWorkspace">备份工作区</button>
        <label class="text-action">{{ restoring ? '正在恢复…' : '恢复工作区（副本）' }}<input aria-label="恢复工作区备份" type="file" accept=".json" :disabled="restoring" @change="restoreWorkspace"></label>
      </div>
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
          <button class="quiet-button" type="button" @click="openPanel('import')"><ArrowUpFromLine :size="16" /> 导入</button>
          <button class="quiet-button" type="button" @click="openPanel('history')"><History :size="16" /> 历史</button>
          <button class="primary-button" type="button" @click="openPanel('export')"><ArrowDownToLine :size="16" /> 导出</button>
        </div>
      </header>
      <div class="tools">
        <button class="quiet-button ai-button hide-small" type="button" @click="openPanel('ai')"><Sparkles :size="15" /> AI 整理</button>
        <label v-if="tags.length" class="tag-filter"><select v-model="tag" aria-label="按标签筛选"><option value="">所有标签</option><option v-for="label in tags" :key="label">{{ label }}</option></select></label>
        <button class="quiet-button" type="button" title="搜索全部图谱与命令（Ctrl / ⌘ + K）" @click="openCommands()"><Search :size="16" /> 全局搜索</button>
        <div class="search">
          <Search :size="16" /><input :ref="(element) => editor.searchField.value = element as HTMLInputElement | undefined" v-model="search" aria-label="搜索节点" placeholder="搜索节点…" @keydown.enter="matches[0] && reveal(matches[0].id)">
          <button v-if="search" class="icon-button" type="button" aria-label="清除搜索" @click="search = ''"><X :size="15" /></button>
          <div v-if="search.trim()" class="search-results">
            <button v-for="result in matches.slice(0, 30)" :key="result.id" type="button" @click="reveal(result.id); search = ''">{{ result.title }}</button>
            <span v-if="!matches.length">没有匹配的节点</span>
          </div>
        </div>
      </div>

      <div class="editor">
        <div class="canvas-workspace">
          <div class="canvas-tools" role="region" aria-label="画布工具栏">
            <div class="tabs" aria-label="视图">
              <!-- Icon-only view switches retain hover hints and accessible names. -->
              <button type="button" title="图谱" aria-label="图谱" :class="{ active: view === 'canvas' }" :aria-pressed="view === 'canvas'" @click="view = 'canvas'"><Network :size="15" /></button>
              <button type="button" title="大纲" aria-label="大纲" :class="{ active: view === 'outline' }" :aria-pressed="view === 'outline'" @click="view = 'outline'"><LayoutList :size="16" /></button>
            </div>
            <span class="title-divider" />
            <button class="icon-button" type="button" aria-label="撤销" title="撤销" @click="active?.undo.undo()"><Undo2 :size="17" /></button>
            <button class="icon-button" type="button" aria-label="重做" title="重做" @click="active?.undo.redo()"><Redo2 :size="17" /></button>
            <!-- Keep toolbar labels compact; hover titles explain the full actions. -->
            <button class="quiet-button" type="button" title="添加节点" @click="add(selected ? 'child' : 'root')"><Plus :size="16" /> 节点</button>
            <button class="quiet-button" type="button" title="自动排版" @click="arrange"><ArrowLeftRight :size="15" /> 排版</button>
            <span class="title-divider" />
            <BatchSelectionBar v-if="selection.size > 1" :count="selection.size" @tags="batchTags" @delete="batchDelete" @clear="selectMany([])" />
            <NodeToolbar v-else :item="item" :depth="selectedDepth" @change="item && changeItem(item.id, $event)"
              @add="add" @parent="addParent" />
          </div>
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
