<script setup lang="ts">
import { ref } from 'vue'
import type { LibraryEntry } from '../graph/library.ts'
import { Download, FolderUp } from '@lucide/vue'
defineProps<{ count: number; restoring: boolean; backingUp: boolean; busy: boolean; trash: LibraryEntry[]; preview: { id: string; title: string; nodes: number; edges: number }[] }>()
defineEmits<{ backup: []; restore: [event: Event]; confirm: []; cancel: []; recover: [id: string]; purge: [id: string] }>()
// Destructive removal requires a second explicit click inside the recycle bin.
const purgeId = ref<string>()
</script>

<template>
  <!-- Whole-workspace transfers preserve links; restores always create copies instead of overwriting. -->
  <div class="backup-options" :aria-busy="restoring || backingUp">
    <section>
      <div class="backup-option-title"><Download :size="20" /><h3>备份全部图谱</h3></div>
      <p>将 {{ count }} 张图谱的当前内容及跨图谱链接保存为一个 JSON 文件。回收站和历史版本不包含在备份中。</p>
      <button class="primary-button" type="button" :disabled="restoring || backingUp" @click="$emit('backup')">{{ backingUp ? '正在备份…' : '备份工作区' }}</button>
    </section>
    <section>
      <div class="backup-option-title"><FolderUp :size="20" /><h3>恢复为副本</h3></div>
      <p>选择工作区备份文件，先预览图谱名称与节点数量，确认后恢复为副本，保留现有内容。</p>
      <label class="backup-file">选择备份文件<input aria-label="恢复工作区备份" type="file" accept=".json" :disabled="restoring || backingUp" @change="$emit('restore', $event)"></label>
      <div v-if="preview.length" class="restore-preview">
        <h3>恢复预览 · {{ preview.length }} 张图谱</h3>
        <ul><li v-for="entry in preview" :key="entry.id"><strong>{{ entry.title }}</strong><span>{{ entry.nodes }} 个节点 · {{ entry.edges }} 条关系</span></li></ul>
        <p>同名图谱也会创建副本；备份内部的跨图谱链接将指向对应副本。</p>
        <button type="button" class="primary-button" :disabled="restoring" @click="$emit('confirm')">确认恢复为副本</button>
        <button type="button" class="quiet-button" @click="$emit('cancel')">取消预览</button>
      </div>
      <p v-if="restoring" role="status">正在恢复，请稍候…</p>
    </section>
    <section>
      <h3>回收站 · {{ trash.length }}</h3>
      <p>保留图谱与历史版本，恢复后原有链接重新可用。彻底删除无法撤销。</p>
      <p v-if="!trash.length">回收站为空</p>
      <ul class="trash-list"><li v-for="entry in trash" :key="entry.id">
        <div><strong>{{ entry.title }}</strong><small>{{ new Date(entry.deletedAt!).toLocaleString() }}</small></div>
        <div class="trash-actions">
          <button type="button" class="quiet-button" :disabled="busy" @click="$emit('recover', entry.id)">恢复</button>
          <button v-if="purgeId !== entry.id" type="button" class="quiet-button danger" :disabled="busy" @click="purgeId = entry.id">彻底删除</button>
          <template v-else><button type="button" class="quiet-button danger" :disabled="busy" @click="$emit('purge', entry.id); purgeId = undefined">确认永久删除</button><button type="button" class="quiet-button" @click="purgeId = undefined">取消</button></template>
        </div>
      </li></ul>
    </section>
  </div>
</template>

<style scoped>
ul { list-style: none; padding: 0; max-height: 240px; overflow: auto; }
li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--border); }
li strong { overflow-wrap: anywhere; }
li span, small { display: block; color: var(--muted); font-size: 12px; }
.trash-actions { display: flex; flex-wrap: wrap; flex-shrink: 0; }
.restore-preview { margin-top: 16px; }
.backup-options { display: grid; gap: 12px; }
section { border: 1px solid var(--border); border-radius: 12px; padding: 16px; background: #fcfaff; }
.backup-option-title { display: flex; align-items: center; gap: 9px; color: var(--purple-strong); }
h3 { margin: 0; font-size: 15px; }
p { margin: 10px 0 14px; color: var(--muted); font-size: 13px; line-height: 1.7; }
.backup-file { display: grid; gap: 8px; font-size: 13px; }
input { max-width: 100%; }
</style>
