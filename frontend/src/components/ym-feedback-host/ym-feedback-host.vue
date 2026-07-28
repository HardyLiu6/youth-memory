<template>
  <div class="ym-feedback-host" :data-theme="resolvedTheme || undefined">
    <YmToast :toasts="feedbackState.toasts" />
    <YmDialog
      :visible="feedbackState.dialog.visible"
      :title="feedbackState.dialog.title"
      :content="feedbackState.dialog.content"
      :confirm-text="feedbackState.dialog.confirmText"
      :cancel-text="feedbackState.dialog.cancelText"
      :tone="feedbackState.dialog.tone"
      @confirm="resolveYmConfirm(true)"
      @cancel="resolveYmConfirm(false)"
    />
  </div>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import YmDialog from '@/components/ym-dialog/ym-dialog.vue'
import YmToast from '@/components/ym-toast/ym-toast.vue'
import { feedbackState, resolveYmConfirm } from '@/modules/feedback/use-feedback'

// 主题为页面级作用域（如设置页 data-theme），宿主挂在 body 下需要镜像当前页的显式主题
const resolvedTheme = ref('')

function syncThemeFromPage() {
  if (typeof document === 'undefined') return
  const themedPage = document.querySelector('[data-theme="dark"], [data-theme="light"]')
  resolvedTheme.value = themedPage?.getAttribute('data-theme') ?? ''
}

let themeObserver: MutationObserver | null = null
if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
  themeObserver = new MutationObserver(syncThemeFromPage)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
    subtree: true,
  })
}

watch(
  () => [feedbackState.dialog.visible, feedbackState.toasts.length],
  syncThemeFromPage,
  { immediate: true },
)

onUnmounted(() => {
  themeObserver?.disconnect()
  themeObserver = null
})
</script>
