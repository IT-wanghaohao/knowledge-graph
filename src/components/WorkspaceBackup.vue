<script setup lang="ts">
import { Download, FolderUp } from '@lucide/vue'
defineProps<{ count: number; restoring: boolean; backingUp: boolean }>()
defineEmits<{ backup: []; restore: [event: Event] }>()
</script>

<template>
  <!-- Whole-workspace transfers preserve links; restores always create copies instead of overwriting. -->
  <div class="backup-options" :aria-busy="restoring || backingUp">
    <section>
      <div class="backup-option-title"><Download :size="20" /><h3>备份全部图谱</h3></div>
      <p>将 {{ count }} 张图谱的当前内容及跨图谱链接保存为一个 JSON 文件。历史版本不包含在备份中。</p>
      <button class="primary-button" type="button" :disabled="restoring || backingUp" @click="$emit('backup')">{{ backingUp ? '正在备份…' : '备份工作区' }}</button>
    </section>
    <section>
      <div class="backup-option-title"><FolderUp :size="20" /><h3>恢复为副本</h3></div>
      <p>选择工作区备份文件，恢复为新的图谱副本，保留现有内容。</p>
      <label class="backup-file">选择备份文件<input aria-label="恢复工作区备份" type="file" accept=".json" :disabled="restoring || backingUp" @change="$emit('restore', $event)"></label>
      <p v-if="restoring" role="status">正在恢复，请稍候…</p>
    </section>
  </div>
</template>

<style scoped>
.backup-options { display: grid; gap: 12px; }
section { border: 1px solid var(--border); border-radius: 12px; padding: 16px; background: #fcfaff; }
.backup-option-title { display: flex; align-items: center; gap: 9px; color: var(--purple-strong); }
h3 { margin: 0; font-size: 15px; }
p { margin: 10px 0 14px; color: var(--muted); font-size: 13px; line-height: 1.7; }
.backup-file { display: grid; gap: 8px; font-size: 13px; }
input { max-width: 100%; }
</style>
