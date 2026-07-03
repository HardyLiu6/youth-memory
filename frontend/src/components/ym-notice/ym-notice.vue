<template>
  <view v-if="visible" class="ym-notice" :class="toneClass" role="status" aria-live="polite">
    <view class="notice-mark">
      <view class="notice-dot" />
    </view>
    <view class="notice-copy">
      <text class="notice-title">{{ title }}</text>
      <text class="notice-message">{{ message }}</text>
    </view>
    <view class="notice-close" aria-label="关闭提示" @tap="$emit('close')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </view>
    <view class="notice-progress" />
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    visible: boolean
    title?: string
    message: string
    tone?: 'info' | 'success' | 'warning'
  }>(),
  {
    title: '提示',
    tone: 'info',
  },
)

defineEmits<{
  (event: 'close'): void
}>()

const toneClass = computed(() => `tone-${props.tone}`)
</script>

<style lang="scss" scoped>
.ym-notice {
  position: fixed;
  top: 86px;
  right: max(28px, calc((100vw - 1280px) / 2 + 28px));
  z-index: 60;
  width: min(360px, calc(100vw - 32px));
  min-height: 68px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 13px 14px 15px;
  border-radius: 14px;
  overflow: hidden;
  color: var(--ym-text-main);
  background:
    linear-gradient(135deg, rgba(255, 253, 248, 0.96), rgba(250, 245, 237, 0.92)),
    radial-gradient(120% 90% at 0% 0%, rgba(196, 111, 63, 0.11), transparent 58%);
  border: 1px solid rgba(139, 94, 60, 0.14);
  box-shadow: 0 18px 42px -26px rgba(55, 42, 28, 0.36), 0 8px 18px -14px rgba(139, 94, 60, 0.3);
  backdrop-filter: blur(18px) saturate(1.35);
  -webkit-backdrop-filter: blur(18px) saturate(1.35);
  animation: noticeSlideIn 0.42s cubic-bezier(0.16, 1, 0.3, 1);
}

.notice-mark {
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: rgba(139, 94, 60, 0.08);
}

.notice-dot {
  width: 10px;
  height: 10px;
  border-radius: 50% 50% 50% 2px;
  transform: rotate(-45deg);
  background: var(--ym-primary);
  box-shadow: 0 0 0 5px rgba(139, 94, 60, 0.12);
}

.notice-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.notice-title {
  font-size: 12px;
  font-weight: 800;
  color: var(--ym-text-main);
}

.notice-message {
  font-size: 12px;
  line-height: 1.45;
  color: var(--ym-text-sub);
  text-wrap: pretty;
}

.notice-close {
  width: 26px;
  height: 26px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ym-text-light);
  cursor: pointer;
  transition: 0.18s;
}

.notice-close:hover {
  color: var(--ym-primary);
  background: rgba(139, 94, 60, 0.08);
}

.notice-close svg {
  width: 13px;
  height: 13px;
}

.notice-progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: linear-gradient(90deg, var(--ym-primary), var(--ym-film));
  transform-origin: left center;
  animation: noticeProgress 2.4s linear forwards;
}

.tone-success .notice-dot {
  background: var(--ym-campus-green);
  box-shadow: 0 0 0 5px rgba(113, 135, 92, 0.14);
}

.tone-warning .notice-dot {
  background: var(--ym-film);
  box-shadow: 0 0 0 5px rgba(196, 111, 63, 0.14);
}

@keyframes noticeSlideIn {
  0% {
    opacity: 0;
    transform: translateX(calc(100% + 40px)) scale(0.98);
  }
  72% {
    opacity: 1;
    transform: translateX(-8px) scale(1);
  }
  100% {
    opacity: 1;
    transform: none;
  }
}

@keyframes noticeProgress {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}

@media (max-width: 700px) {
  .ym-notice {
    top: 76px;
    right: 16px;
    left: 16px;
    width: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ym-notice,
  .notice-progress {
    animation: none;
  }
}
</style>
