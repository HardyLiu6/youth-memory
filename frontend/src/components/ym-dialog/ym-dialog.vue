<template>
  <div
    v-if="visible"
    class="ym-dialog-mask"
    @click="onMaskClick"
    @keydown="onKeydown"
  >
    <div
      :id="panelId"
      class="ym-dialog"
      :class="`tone-${tone}`"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      :aria-describedby="descId"
    >
      <span class="dialog-seal" aria-hidden="true">档</span>
      <h2 :id="titleId" class="dialog-title ym-display">{{ title }}</h2>
      <p :id="descId" class="dialog-content">{{ content }}</p>
      <div class="dialog-actions">
        <button
          ref="cancelBtnRef"
          type="button"
          role="button"
          tabindex="0"
          class="dialog-btn dialog-cancel"
          @click="emit('cancel')"
        >{{ cancelText }}</button>
        <button
          ref="confirmBtnRef"
          type="button"
          role="button"
          tabindex="0"
          class="dialog-btn dialog-confirm"
          @click="emit('confirm')"
        >{{ confirmText }}</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import type { YmDialogTone } from '@/modules/feedback/use-feedback'
import {
  resolveFocusableElement,
  type FocusableTarget,
} from './focus-target'

const props = withDefaults(
  defineProps<{
    visible: boolean
    title: string
    content: string
    confirmText?: string
    cancelText?: string
    tone?: YmDialogTone
  }>(),
  {
    confirmText: '确定',
    cancelText: '取消',
    tone: 'primary',
  },
)

const emit = defineEmits<{
  (event: 'confirm'): void
  (event: 'cancel'): void
}>()

let instanceSequence = 0
const instanceId = ++instanceSequence
const panelId = `ym-dialog-panel-${instanceId}`
const titleId = `ym-dialog-title-${instanceId}`
const descId = `ym-dialog-desc-${instanceId}`

const cancelBtnRef = ref<FocusableTarget | null>(null)
const confirmBtnRef = ref<FocusableTarget | null>(null)
let previouslyFocused: { focus: () => void } | null = null

function resolveFocusableButtons(): HTMLElement[] {
  return [cancelBtnRef.value, confirmBtnRef.value]
    .map(resolveFocusableElement)
    .filter((button): button is HTMLElement => Boolean(button && !button.hasAttribute('disabled')))
}

function onMaskClick(event: MouseEvent) {
  if (event.target === event.currentTarget) emit('cancel')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('cancel')
    return
  }
  if (event.key !== 'Tab') return
  const buttons = resolveFocusableButtons()
  const first = buttons[0]
  const last = buttons[buttons.length - 1]
  if (!first || !last) return
  const active = typeof document !== 'undefined' ? document.activeElement : null
  if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  } else if (event.shiftKey && active === first) {
    event.preventDefault()
    last.focus()
  }
}

watch(
  () => props.visible,
  async (visible) => {
    if (typeof document === 'undefined') return
    if (visible) {
      const active = document.activeElement
      previouslyFocused = active && 'focus' in active && typeof (active as HTMLElement).focus === 'function'
        ? active as HTMLElement
        : null
      await nextTick()
      // 破坏性操作入口焦点落在取消键，避免回车误确认
      const entry = resolveFocusableElement(
        props.tone === 'danger' ? cancelBtnRef.value : confirmBtnRef.value,
      )
      entry?.focus()
    } else {
      previouslyFocused?.focus?.()
      previouslyFocused = null
    }
  },
  { immediate: true },
)
</script>

<style lang="scss" scoped>
.ym-dialog-mask {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 20px;
  background: rgba(47, 42, 37, 0.44);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  animation: ymDialogMaskIn 0.24s ease-out;
}

.ym-dialog {
  position: relative;
  width: min(400px, 100%);
  padding: 30px 28px 24px;
  border-radius: 20px;
  background:
    radial-gradient(140% 110% at 100% 0%, rgba(196, 111, 63, 0.08), transparent 55%),
    linear-gradient(150deg, rgba(255, 253, 248, 0.99), rgba(250, 245, 237, 0.97));
  border: 1px solid rgba(139, 94, 60, 0.16);
  box-shadow:
    0 32px 72px -32px rgba(55, 42, 28, 0.45),
    0 12px 28px -16px rgba(139, 94, 60, 0.28);
  animation: ymDialogPanelIn 0.34s cubic-bezier(0.16, 1, 0.3, 1);
}

.dialog-seal {
  position: absolute;
  top: 18px;
  right: 20px;
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  color: rgba(255, 253, 248, 0.94);
  font-size: 15px;
  font-family: var(--display);
  line-height: 1;
  background: linear-gradient(140deg, var(--ym-film), var(--ym-primary));
  box-shadow: 0 6px 14px -6px rgba(196, 111, 63, 0.55);
  transform: rotate(4deg);
  opacity: 0.92;
}

.dialog-title {
  margin: 0 46px 10px 0;
  font-size: 20px;
  line-height: 1.35;
  color: var(--ym-text-main);
}

.dialog-content {
  margin: 0 0 24px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--ym-text-sub);
  text-wrap: pretty;
  white-space: pre-wrap;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}

.dialog-btn {
  min-width: 92px;
  min-height: 42px;
  padding: 0 20px;
  border: 0;
  border-radius: 999px;
  font-size: 14px;
  font-family: var(--sans);
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease, background-color 0.16s ease;
}

.dialog-btn:active {
  transform: scale(0.97);
}

.dialog-btn:focus-visible {
  outline: 2px solid var(--ym-primary);
  outline-offset: 2px;
}

.dialog-cancel {
  color: var(--ym-text-main);
  background: rgba(139, 94, 60, 0.08);
  border: 1px solid rgba(139, 94, 60, 0.2);
}

.dialog-cancel:hover {
  background: rgba(139, 94, 60, 0.14);
}

.dialog-confirm {
  color: #fffdf8;
  font-weight: 600;
  background: linear-gradient(135deg, var(--ym-primary), var(--ym-film));
  box-shadow: 0 10px 22px -12px rgba(139, 94, 60, 0.6);
}

.dialog-confirm:hover {
  box-shadow: 0 12px 26px -12px rgba(139, 94, 60, 0.72);
}

.tone-danger .dialog-confirm {
  background: linear-gradient(135deg, #b44a3a, var(--ym-film));
  box-shadow: 0 10px 22px -12px rgba(180, 74, 58, 0.6);
}

.tone-danger .dialog-confirm:hover {
  box-shadow: 0 12px 26px -12px rgba(180, 74, 58, 0.72);
}

.tone-danger .dialog-seal {
  background: linear-gradient(140deg, #c96a55, #b44a3a);
}

@keyframes ymDialogMaskIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes ymDialogPanelIn {
  0% {
    opacity: 0;
    transform: translateY(16px) scale(0.96);
  }
  100% {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 480px) {
  .ym-dialog {
    padding: 26px 22px 20px;
  }

  .dialog-actions {
    gap: 10px;
  }

  .dialog-btn {
    flex: 1;
    min-width: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ym-dialog-mask,
  .ym-dialog {
    animation: none;
  }

  .dialog-btn {
    transition: none;
  }
}
</style>
