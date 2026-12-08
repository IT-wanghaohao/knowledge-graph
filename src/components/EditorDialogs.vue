<script setup lang="ts">
import { reactive, toRefs } from 'vue'
import { X } from '@lucide/vue'
import type { useEditor } from '../composables/useEditor.ts'
import type { usePreferences } from '../composables/usePreferences.ts'
import { exportMarkdown } from '../graph/formats.ts'
import SettingsPanel from './SettingsPanel.vue'
import ImageExportOptions from './ImageExportOptions.vue'
import { templates } from '../graph/templates.ts'
import WorkspaceBackup from './WorkspaceBackup.vue'
// Dialogs share editor refs so commands and inputs have one source of truth.
const props = defineProps<{ editor: ReturnType<typeof useEditor>; preferences: ReturnType<typeof usePreferences> }>()
const {
  graph, templateId, imageOptions, taskLabel, cancelTask, active, library, versions, selected, panel, value, format,
  scope, relationId, linkGraph, linkNode, linkOptions, versionId, restoreId,
  aiPreview, model, busy, issue, selectedVersion, outlineOf, closePanel,
  panelTitles, importFile, copyOutline, submit, saveCurrentVersion,
  restoring, backingUp, backupWorkspace, restoreWorkspace, deleteTarget, restoreSummary, confirmRestore, trashAction,
} = toRefs(reactive(props.editor))
</script>
<template>
    <dialog :ref="(element) => props.editor.dialog.value = element as HTMLDialogElement | undefined" class="workspace-dialog" :class="{ 'settings-dialog': panel === 'help' }" aria-labelledby="workspace-dialog-title" @close="!props.editor.dialog.value?.open && (panel = undefined)" @cancel.prevent="closePanel">
      <form v-if="panel" @submit.prevent="submit">
        <div class="dialog-heading"><h2 id="workspace-dialog-title">{{ panelTitles[panel] }}</h2><button class="icon-button" type="button" aria-label="关闭" @click="closePanel"><X :size="20" /></button></div>
        <fieldset class="dialog-fields" :disabled="busy">
        <label v-if="panel === 'new' || panel === 'rename' || panel === 'relation'">{{ panel === 'relation' ? '关系名称' : '图谱名称' }}<input v-model="value" autofocus></label>
        <div v-if="panel === 'new'" class="template-grid" role="group" aria-label="图谱模板">
          <button v-for="entry in templates" :key="entry.id" type="button" :aria-pressed="templateId === entry.id" :class="{ selected: templateId === entry.id }" @click="templateId = entry.id; if (!value) value = entry.id === 'blank' ? '' : entry.title">
            <strong>{{ entry.title }}</strong><small>{{ entry.description }}</small>
          </button>
        </div>
        <template v-if="panel === 'import'">
          <label>选择文件<input type="file" accept=".json,.md,.markdown,.txt" @change="importFile"></label>
          <label>或粘贴 JSON、Markdown 大纲或缩进文本<textarea v-model="value" rows="6" required /></label>
          <label>导入到<select v-model="scope"><option value="graph">新图谱</option><option value="branch">{{ selected ? '选中节点下' : '当前图谱顶层' }}</option></select></label>
        </template>
        <template v-if="panel === 'export'">
          <label>范围<select v-model="scope"><option value="graph">整张图谱</option><option value="branch" :disabled="!selected">只导出选中的分支</option></select></label>
          <label>格式<select v-model="format"><option value="json">JSON · 完整备份</option><option value="md">Markdown · 大纲</option><option value="png">PNG · 位图</option><option value="svg">SVG · 矢量图</option></select></label>
          <ImageExportOptions v-if="format === 'png' || format === 'svg'" :graph="graph" :root="scope === 'branch' ? selected ?? undefined : undefined" :format="format" :options="imageOptions" @change="imageOptions = $event" />
        </template>
        <template v-if="panel === 'link'">
          <label>目标图谱<select v-model="linkGraph" @change="linkNode = ''"><option value="">选择图谱</option><option v-for="entry in library" :key="entry.id" :value="entry.id">{{ entry.title }}</option></select></label>
          <label>目标节点<select v-model="linkNode"><option value="">选择节点</option><option v-for="option in linkOptions" :key="option.id" :value="option.id">{{ option.title }}</option></select></label>
        </template>
        <template v-if="panel === 'history'">
          <p>有编辑时每两分钟自动记录，最多保留 20 个自动版本；手动版本可自行删除。</p>
          <label>版本<select v-model="versionId" @change="restoreId = ''"><option value="">选择版本</option><option v-for="version in versions" :key="version.id" :value="version.id">{{ new Date(version.createdAt).toLocaleString() }} · {{ version.title }}</option></select></label>
          <label v-if="selectedVersion">预览并选择要恢复的分支
            <select v-model="restoreId" size="7"><option v-for="row in outlineOf(selectedVersion.graph)" :key="row.id" :value="row.id">{{ '　'.repeat(Math.min(row.depth, 12)) }}{{ row.title }}</option></select>
          </label>
        </template>
        <template v-if="panel === 'ai'">
          <template v-if="!aiPreview">
            <label>本机 Ollama 模型名称<input v-model="model" placeholder="填写已安装的模型名称" required></label>
            <label>粘贴要整理的文本<textarea v-model="value" maxlength="16000" rows="7" required /></label>
          </template>
          <pre v-else class="preview">{{ exportMarkdown(aiPreview) }}</pre>
        </template>
        <SettingsPanel v-if="panel === 'help'" :preferences="preferences" />
        <WorkspaceBackup v-if="panel === 'workspace'" :count="library.length" :restoring="restoring" :backing-up="backingUp"
          :busy="busy" :trash="props.editor.workspace.trash.value" :preview="restoreSummary"
          @backup="backupWorkspace" @restore="restoreWorkspace" @confirm="confirmRestore" @cancel="props.editor.restorePreview.value = []" @recover="trashAction($event)" @purge="trashAction($event, true)" />
        <template v-if="panel === 'deleteGraph' && deleteTarget">
          <p>确定删除「<strong>{{ deleteTarget.title }}</strong>」吗？</p>
          <p>图谱将移入回收站，节点和历史版本会保留。可在右上角「工作区备份与恢复」中恢复；恢复后原有链接重新可用。</p>
          <p v-if="library.length === 1">删除最后一张图谱后，会新建一张空白图谱。</p>
          <p v-if="busy" role="status">正在删除，请稍候…</p>
        </template>
        </fieldset>
        <div v-if="busy && taskLabel" class="task-progress" role="status"><progress aria-label="任务处理中" /><span>{{ taskLabel }}</span><button v-if="taskLabel.includes('后台')" type="button" class="quiet-button" @click="cancelTask">取消任务</button></div>
        <div v-if="issue" class="form-error" role="alert">{{ issue }}</div>
        <div v-if="panel !== 'help' && panel !== 'workspace'" class="dialog-actions">
          <button v-if="panel === 'deleteGraph'" class="quiet-button" type="button" :disabled="busy" @click="closePanel">取消</button>
          <button v-if="panel === 'export'" class="quiet-button" type="button" @click="copyOutline">复制大纲</button>
          <button v-if="panel === 'history'" class="quiet-button" type="button" @click="saveCurrentVersion">保存当前版本</button>
          <button v-if="panel === 'history' && versionId" class="quiet-button danger" type="button" @click="active?.ydoc.getMap('versions').delete(versionId); versionId = ''; restoreId = ''">删除选中版本</button>
          <button v-if="panel === 'relation'" class="quiet-button danger" type="button" @click="active?.edit((draft) => { delete draft.edges[relationId] }); closePanel()">删除关系</button>
          <button class="primary-button" :class="{ 'delete-confirm': panel === 'deleteGraph' }" type="submit" :disabled="busy">{{ panel === 'deleteGraph' ? '确认删除' : panel === 'ai' ? (aiPreview ? '加入图谱' : '生成大纲') : panel === 'history' ? '恢复为副本' : panel === 'export' ? '下载' : '确定' }}</button>
        </div>
      </form>
    </dialog>
</template>
