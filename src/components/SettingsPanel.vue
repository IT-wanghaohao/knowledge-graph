<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, ChevronDown, Image, Keyboard, Palette, SlidersHorizontal, Upload } from '@lucide/vue'
import type { usePreferences } from '../composables/usePreferences.ts'
import { defaultPreferences } from '../composables/usePreferences.ts'
import KeyboardShortcuts from './KeyboardShortcuts.vue'

const props = defineProps<{ preferences: ReturnType<typeof usePreferences> }>()
const current = computed(() => props.preferences.value.value)
const groups = [
  { id: 'appearance', label: '外观', icon: Palette, pages: [
    { id: 'background', label: '画布背景', description: '为思考留一块舒适的空间。' },
    { id: 'image', label: '背景图片', description: '用喜欢的图片，打造自己的工作空间。' },
    { id: 'grid', label: '网格与辅助', description: '调整画布上的视觉辅助元素。' },
  ] },
  { id: 'editing', label: '编辑器', icon: SlidersHorizontal, pages: [
    { id: 'shortcuts', label: '键盘快捷键', description: '让常用操作更顺手，专注于思路本身。' },
  ] },
]
const activePage = ref('background')
const expanded = ref<Record<string, boolean>>({ appearance: true, editing: true })
const activeGroup = computed(() => groups.find(group => group.pages.some(page => page.id === activePage.value))!)
const page = computed(() => activeGroup.value.pages.find(page => page.id === activePage.value)!)
const presets = [
  { label: '柔和浅紫', color: '#f8f7fb' },
  { label: '护眼浅绿', color: '#e7efe5' },
  { label: '温暖米白', color: '#f4efe4' },
]
</script>

<template>
  <!-- Navigation only changes the visible section; preferences apply and persist immediately. -->
  <div class="settings-layout">
    <nav class="settings-nav" aria-label="设置分类">
      <p class="settings-nav-caption">偏好设置</p>
      <div v-for="group in groups" :key="group.id" class="settings-nav-group">
        <button type="button" class="settings-group-button" :aria-expanded="expanded[group.id]"
          :aria-controls="`settings-group-${group.id}`" @click="expanded[group.id] = !expanded[group.id]">
          <component :is="group.icon" :size="17" /><span>{{ group.label }}</span>
          <ChevronDown :size="14" :class="{ collapsed: !expanded[group.id] }" />
        </button>
        <div v-show="expanded[group.id]" :id="`settings-group-${group.id}`" class="settings-submenu">
          <button v-for="entry in group.pages" :key="entry.id" type="button"
            :aria-current="activePage === entry.id ? 'page' : undefined" aria-controls="settings-content"
            @click="activePage = entry.id">{{ entry.label }}</button>
        </div>
      </div>
      <div class="settings-local-note"><Check :size="14" /> 更改自动保存</div>
    </nav>
    <section id="settings-content" class="settings-content" aria-labelledby="settings-page-title">
      <header class="settings-page-heading">
        <span class="settings-breadcrumb">{{ activeGroup.label }} / {{ page.label }}</span>
        <h3 id="settings-page-title">{{ page.label }}</h3>
        <p>{{ page.description }}</p>
      </header>
      <template v-if="activePage === 'background'">
        <div class="settings-card">
          <h4>推荐配色</h4><p>柔和、低饱和的背景，让长时间阅读更轻松。</p>
          <div class="settings-presets">
            <button v-for="preset in presets" :key="preset.color" type="button"
              :aria-pressed="current.color === preset.color && !current.image"
              @click="preferences.update({ color: preset.color, image: '' })">
              <span class="preset-swatch" :style="{ background: preset.color }"><Check v-if="current.color === preset.color && !current.image" :size="19" /></span>
              <span>{{ preset.label }}</span>
            </button>
          </div>
          <label class="settings-row"><span>自定义画布颜色<small>选择你喜欢的底色</small></span>
            <span class="settings-color-control"><span>{{ current.color.toUpperCase() }}</span><input type="color" aria-label="自定义画布颜色" :value="current.color"
              @change="preferences.update({ color: ($event.target as HTMLInputElement).value })"></span>
          </label>
          <p v-if="current.image" class="settings-tip">当前背景图片会覆盖底色，可在「背景图片」中移除。</p>
        </div>
        <button class="quiet-button settings-reset" type="button" @click="preferences.update(defaultPreferences)">恢复默认背景</button>
      </template>
      <template v-else-if="activePage === 'image'">
        <div class="settings-card">
          <h4>自定义图片</h4><p>支持 PNG、JPEG、WebP，最大 2 MB，图片将铺满画布。</p>
          <label class="settings-upload">
            <img v-if="current.image" :src="current.image" alt="当前画布背景预览">
            <Image v-else :size="32" :stroke-width="1.4" />
            <span><Upload :size="16" /> {{ current.image ? '更换背景图片' : '选择背景图片' }}</span>
            <input type="file" aria-label="自定义背景图片" accept="image/png,image/jpeg,image/webp" @change="preferences.upload">
          </label>
          <button v-if="current.image" class="quiet-button danger" type="button" @click="preferences.update({ image: '' })">移除背景图片</button>
        </div>
        <p class="settings-tip">图片仅保存在当前浏览器，不包含在工作区备份或导出图片中。</p>
      </template>
      <div v-else-if="activePage === 'grid'" class="settings-card">
        <label class="settings-row settings-switch-row"><span>显示网格点<small>使用点阵辅助观察节点位置和画布间距</small></span>
          <input class="settings-switch" type="checkbox" :checked="current.dots"
            @change="preferences.update({ dots: ($event.target as HTMLInputElement).checked })"></label>
        <div class="settings-grid-preview" :class="{ dotted: current.dots }" :style="{ backgroundColor: current.color }"><span>思路从这里开始</span></div>
      </div>
      <div v-else class="settings-card settings-shortcuts">
        <h4><Keyboard :size="18" /> 常用操作</h4>
        <p>在画布中使用；编辑文本时，部分按键遵循输入框行为。</p>
        <KeyboardShortcuts />
      </div>
      <p v-if="preferences.error.value" class="form-error" role="alert">{{ preferences.error.value }}</p>
    </section>
  </div>
</template>
