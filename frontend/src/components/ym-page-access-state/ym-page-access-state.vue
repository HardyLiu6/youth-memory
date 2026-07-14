<template>
  <view class="page-access-state" role="status">
    <view v-if="state === 'checking'" class="page-access-card">
      <view class="page-access-spinner" />
      <text class="page-access-title">正在确认访问权限</text>
      <text class="page-access-copy">请稍候</text>
    </view>
    <view v-else-if="state === 'error'" class="page-access-card">
      <text class="page-access-title">暂时无法确认账号状态</text>
      <text class="page-access-copy">请检查网络后重试</text>
      <button class="page-access-retry" @tap="$emit('retry')">重新验证</button>
    </view>
    <view v-else class="page-access-card">
      <text class="page-access-title">正在前往对应页面</text>
      <text class="page-access-copy">请稍候</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import type { PageAccessState } from '@/modules/auth/page-access'

defineProps<{ state: PageAccessState }>()
defineEmits<{ retry: [] }>()
</script>

<style lang="scss" scoped>
.page-access-state {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
  background: var(--ym-bg, #f5efe5);
}

.page-access-card {
  width: min(100%, 360px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 32px 24px;
  border: 1px solid var(--ym-border-faint, rgba(139, 94, 60, 0.12));
  border-radius: 18px;
  background: var(--ym-paper, #fffdf8);
  text-align: center;
}

.page-access-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid var(--ym-primary-light, #ead8c5);
  border-top-color: var(--ym-primary, #8b5e3c);
  border-radius: 50%;
  animation: page-access-spin 0.8s linear infinite;
}

.page-access-title {
  color: var(--ym-text-main, #372a1c);
  font-size: 16px;
  font-weight: 700;
}

.page-access-copy {
  color: var(--ym-text-sub, #756759);
  font-size: 13px;
}

.page-access-retry {
  margin-top: 8px;
  padding: 8px 20px;
  border: 0;
  border-radius: 999px;
  background: var(--ym-primary, #8b5e3c);
  color: #fff;
  font-size: 13px;
}

@keyframes page-access-spin {
  to { transform: rotate(360deg); }
}
</style>
