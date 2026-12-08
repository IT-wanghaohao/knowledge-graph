<script setup lang="ts">
import { onUnmounted, ref } from 'vue'

defineProps<{ image?: string }>()
const emit = defineEmits<{ change: [image: string | undefined] }>()
const busy = ref(false)
const error = ref('')
// A finished upload must not modify a different node after selection changes.
let disposed = false
onUnmounted(() => { disposed = true })

/** Decode and shrink local raster files before embedding them in backups and shared nodes. */
async function upload(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  error.value = ''
  busy.value = true
  try {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('请选择 PNG、JPEG 或 WebP 图片')
    if (file.size > 10 * 1024 * 1024) throw new Error('原图不能超过 10 MB')
    const bitmap = await createImageBitmap(file, { resizeWidth: 960, resizeQuality: 'high' })
    const scale = Math.min(1, 960 / bitmap.width, 960 / bitmap.height)
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
    const context = canvas.getContext('2d')
    if (!context) { bitmap.close(); throw new Error('无法处理图片') }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.82 })
    if (blob.size > 1024 * 1024) throw new Error('压缩后图片仍超过 1 MB，请换用较小图片')
    const image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(new Error('图片读取失败'))
      reader.readAsDataURL(blob)
    })
    if (!disposed) emit('change', image)
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '图片处理失败' }
  finally { busy.value = false }
}
</script>

<template>
  <div class="detail-section image-field">
    <label>节点图片<input type="file" accept="image/png,image/jpeg,image/webp" :disabled="busy" @change="upload"></label>
    <img v-if="image" :src="image" alt="节点图片预览">
    <small>{{ busy ? '正在压缩图片…' : '支持 PNG / JPEG / WebP，原图不超过 10 MB，自动压缩后保存在图谱内。' }}</small>
    <button v-if="image" class="text-action danger" type="button" :disabled="busy" @click="emit('change', undefined)">移除图片</button>
    <div v-if="error" class="form-error" role="alert">{{ error }}</div>
  </div>
</template>
