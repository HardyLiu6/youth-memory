<template>
  <div v-if="toasts.length" class="ym-toast-stack" role="status" aria-live="polite">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="ym-toast"
      :class="`icon-${toast.icon}`"
    >
      <span class="toast-mark" aria-hidden="true">
        <svg v-if="toast.icon === 'success'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4.5 12.5l5 5L19.5 7" />
        </svg>
        <span v-else class="toast-dot" />
      </span>
      <span class="toast-title">{{ toast.title }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { YmToastItem } from '@/modules/feedback/use-feedback'

defineProps<{
  toasts: YmToastItem[]
}>()
</script>

<style lang="scss" scoped>
.ym-toast-stack {
  position: fixed;
  left: 50%;
  bottom: calc(var(--tab-bar-height, 0px) + env(safe-area-inset-bottom) + 44px);
  z-index: 1100;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: min(420px, calc(100vw - 40px));
  pointer-events: none;
  transform: translateX(-50%);
}

.ym-toast {
  display: flex;
  align-items: center;
  gap: 9px;
  max-width: 100%;
  padding: 11px 18px;
  border-radius: 999px;
  color: rgba(255, 253, 248, 0.96);
  font-size: 13px;
  line-height: 1.45;
  background:
    radial-gradient(120% 160% at 0% 0%, rgba(196, 111, 63, 0.22), transparent 55%),
    rgba(47, 42, 37, 0.94);
  border: 1px solid rgba(255, 253, 248, 0.1);
  box-shadow: 0 16px 36px -18px rgba(31, 26, 21, 0.65);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  animation: ymToastIn 0.32s cubic-bezier(0.16, 1, 0.3, 1);
}

.toast-mark {
  flex: none;
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.toast-mark svg {
  width: 15px;
  height: 15px;
  color: #9fbf97;
}

.toast-dot {
  width: 8px;
  height: 8px;
  border-radius: 50% 50% 50% 2px;
  transform: rotate(-45deg);
  background: var(--ym-film);
  box-shadow: 0 0 0 4px rgba(196, 111, 63, 0.22);
}

.toast-title {
  overflow-wrap: anywhere;
  text-wrap: pretty;
}

@keyframes ymToastIn {
  0% {
    opacity: 0;
    transform: translateY(12px) scale(0.94);
  }
  100% {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ym-toast {
    animation: none;
  }
}
</style>
