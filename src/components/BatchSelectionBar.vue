<script setup lang="ts">
import { ref } from 'vue'
// Batch actions use one document transaction, so one undo restores the whole selection.
defineProps<{ count: number }>()
const emit = defineEmits<{ tags: [text: string]; delete: [branches: boolean]; clear: [] }>()
const tags = ref('')
function submit(): void { emit('tags', tags.value); tags.value = '' }
</script>
<template>
  <div class="batch-bar" aria-label="批量节点操作">
    <strong>已选 {{ count }} 个节点</strong>
    <form @submit.prevent="submit"><input v-model="tags" aria-label="批量添加标签" placeholder="添加标签，用逗号分隔"><button class="minor-button" :disabled="!tags.trim()">添加标签</button></form>
    <button class="quiet-button" type="button" @click="emit('delete', false)">删除节点，保留子节点</button>
    <button class="quiet-button danger" type="button" @click="emit('delete', true)">删除分支</button>
    <button class="quiet-button" type="button" @click="emit('clear')">取消选择</button>
  </div>
</template>
