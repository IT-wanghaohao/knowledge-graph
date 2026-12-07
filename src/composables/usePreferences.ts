import { ref } from 'vue'

export interface CanvasPreferences {
  color: string
  dots: boolean
  image: string
}
const key = 'knowledge-graph:appearance:v1'
export const defaultPreferences: CanvasPreferences = { color: '#f8f7fb', dots: true, image: '' }

/** Browser-only appearance preferences never modify the graph or its history. */
export function usePreferences() {
  const value = ref<CanvasPreferences>({ ...defaultPreferences })
  const error = ref('')
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (saved && /^#[0-9a-f]{6}$/i.test(saved.color) && typeof saved.dots === 'boolean'
      && typeof saved.image === 'string' && (!saved.image || /^data:image\/(png|jpeg|webp);base64,/.test(saved.image))) {
      value.value = { color: saved.color, dots: saved.dots, image: saved.image }
    }
  } catch { error.value = '无法读取外观设置，已使用默认背景。' }

  function update(changes: Partial<CanvasPreferences>): void {
    const next = { ...value.value, ...changes }
    try {
      localStorage.setItem(key, JSON.stringify(next))
      value.value = next
      error.value = ''
    } catch { error.value = '设置未保存，浏览器存储空间可能不足。请尝试更小的背景图片。' }
  }

  async function upload(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      error.value = '请选择不超过 2 MB 的 PNG、JPEG 或 WebP 图片。'
      return
    }
    try {
      // Decode before storing so corrupt uploads cannot leave a broken background.
      const bitmap = await createImageBitmap(file)
      bitmap.close()
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
      })
      update({ image })
    } catch { error.value = '无法读取这张图片，请重新选择。' }
  }
  return { value, error, update, upload }
}
