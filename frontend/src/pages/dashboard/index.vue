<template>
  <view class="page">
    <YmTopnav v-if="accessState === 'active'" active="dashboard" />

    <view v-if="accessState === 'checking'" class="access-state">
      <text class="access-title">正在确认账号状态</text>
    </view>
    <view v-else-if="accessState === 'unavailable'" class="access-state">
      <text class="access-title">账号当前不可用，请联系管理员</text>
      <view class="btn-q" @tap="go('/pages/auth/index?view=login')">返回登录</view>
    </view>
    <view v-else-if="accessState === 'error'" class="access-state">
      <text class="access-title">暂时无法加载账号状态，请稍后重试</text>
      <view class="btn-q primary" @tap="initializeDashboard">重新加载</view>
    </view>
    <view v-else-if="accessState === 'unauthenticated'" class="access-state">
      <text class="access-title">请登录后进入档案馆</text>
    </view>

    <view v-else-if="accessState === 'active'" class="screen">
      <view class="dash-welcome">
        <view>
          <text class="greet">{{ greetPrefix }}，{{ displayName }}</text>
          <view class="meta">
            <text>{{ todayText }}</text>
            <view class="sep" />
            <view class="access-chip">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/></svg>
              <text>已验证成员空间</text>
            </view>
          </view>
        </view>
      </view>

      <view class="dash-grid">
        <view class="card dash-start">
          <view class="start-icon">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
          </view>
          <text class="start-title">从蹭饭地图开始</text>
          <text class="start-copy">看看哪座城市有愿意联系的同学，下一顿饭也许就从这里开始。</text>
          <view class="action-row">
            <view class="btn-q primary" @tap="go('/pages/food-map/index')">查看蹭饭地图</view>
            <view class="btn-q" @tap="goProfile('foodmap')">管理我的地图资料</view>
          </view>
        </view>

        <view class="card dash-quick">
          <text class="qk-title">快捷入口</text>
          <view class="qk-grid">
            <view class="qk-item" @tap="goProfile('info')">
              <view class="qk-ic" style="background:var(--ym-primary)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="3.6"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg></view>
              <view class="qk-tx"><text class="qk-b">个人资料</text><text class="qk-s">维护你的青春档案</text></view>
            </view>
            <view class="qk-item" @tap="go('/pages/food-map/index')">
              <view class="qk-ic" style="background:var(--ym-film)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg></view>
              <view class="qk-tx"><text class="qk-b">蹭饭地图</text><text class="qk-s">按城市发现同学</text></view>
            </view>
            <view class="qk-item" @tap="go('/pages/classmates/index')">
              <view class="qk-ic" style="background:var(--ym-campus-blue)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg></view>
              <view class="qk-tx"><text class="qk-b">同学录</text><text class="qk-s">按姓名与班级查找</text></view>
            </view>
            <view class="qk-item" @tap="goSettings('visibility')">
              <view class="qk-ic" style="background:var(--ym-campus-green)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/></svg></view>
              <view class="qk-tx"><text class="qk-b">隐私设置</text><text class="qk-s">管理同学录可见性</text></view>
            </view>
          </view>
        </view>
      </view>

      <view class="card privacy-guide">
        <view class="privacy-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/><path d="M8.5 12h7M12 8.5v7"/></svg>
        </view>
        <view class="privacy-copy">
          <text class="privacy-title">公开由你决定</text>
          <text class="privacy-text">地图资料和联系方式只按你的主动选择展示；你可以随时调整或关闭。</text>
        </view>
        <view class="privacy-actions">
          <view class="btn-q" @tap="goProfile('info')">查看我的资料</view>
          <view class="btn-q primary" @tap="goSettings('visibility')">管理隐私设置</view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { useAuthStore } from '@/stores/auth'
import { navigateToProfile, navigateToSettings } from '@/utils/navigation'
import {
  getDashboardDisplayName,
  initializeDashboardAccess,
  type DashboardAccessState,
} from './runtime'

const authStore = useAuthStore()
const accessState = ref<DashboardAccessState>('checking')

const displayName = computed(getDashboardDisplayName)

const greetPrefix = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
})

const todayText = computed(() => {
  const d = new Date()
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · ${week}`
})

function go(path: string) {
  uni.reLaunch({ url: path })
}
function goProfile(tab: string) {
  navigateToProfile(tab)
}
function goSettings(section: string) {
  navigateToSettings(section)
}

async function initializeDashboard() {
  accessState.value = 'checking'
  accessState.value = await initializeDashboardAccess(authStore, {
    reLaunch: uni.reLaunch,
  })
}

onMounted(initializeDashboard)
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: radial-gradient(50% 40% at 8% 0%, #efe6d6 0%, transparent 55%),
    radial-gradient(45% 50% at 100% 100%, #e7dcc9 0%, transparent 50%),
    linear-gradient(165deg, #ece3d3, #ddd0bb);
}

.access-state {
  min-height: calc(100vh - 64px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 32px;
  color: var(--ym-text-sub);
  text-align: center;
}

.access-title {
  font-family: var(--display);
  font-size: 20px;
  font-weight: 600;
  color: var(--ym-text-main);
}

.screen {
  max-width: 1280px;
  margin: 0 auto;
  padding: 32px 40px 64px;
  position: relative;
  z-index: 1;
  animation: screenIn 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
}
@keyframes screenIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: none; }
}

.dash-welcome {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 28px;
}
.greet {
  font-family: var(--display);
  font-size: 32px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--ym-text-main);
}
.meta {
  display: flex;
  gap: 14px;
  align-items: center;
  font-size: 13px;
  color: var(--ym-text-sub);
  margin-top: 6px;
}
.meta .sep {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--ym-text-light);
}
.access-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  padding: 5px 12px;
  border-radius: 999px;
  font-weight: 600;
}

.dash-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
  margin-bottom: 18px;
}

.card {
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  border-radius: 18px;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
  transition: transform 0.3s cubic-bezier(0.22, 0.61, 0.36, 1), box-shadow 0.3s;
}

.dash-start {
  padding: 32px 30px;
  text-align: center;
}
.start-icon {
  width: 58px;
  height: 58px;
  margin: 0 auto 18px;
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  box-shadow: inset 0 0 0 1px var(--ym-border-faint);
}
.start-title {
  font-family: var(--display);
  font-size: 22px;
  font-weight: 700;
  display: block;
  color: var(--ym-text-main);
}
.start-copy {
  max-width: 420px;
  margin: 10px auto 0;
  font-size: 14px;
  color: var(--ym-text-sub);
  line-height: 1.75;
  display: block;
}
.action-row {
  display: flex;
  gap: 12px;
  margin-top: 24px;
}
.btn-q {
  flex: 1;
  font-size: 12px;
  padding: 9px 0;
  border-radius: 10px;
  border: 1px solid var(--ym-border-light);
  background: var(--ym-paper);
  color: var(--ym-text-main);
  text-align: center;
  font-weight: 500;
  transition: 0.2s;
}
.btn-q:hover {
  border-color: var(--ym-primary);
  color: var(--ym-primary);
  background: var(--ym-primary-light);
}
.btn-q.primary {
  background: var(--ym-primary);
  color: #fff;
  border-color: var(--ym-primary);
}
.btn-q.primary:hover {
  background: var(--ym-primary-soft);
}

/* 快捷入口 */
.dash-quick {
  padding: 24px 26px;
}
.qk-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ym-text-sub);
  letter-spacing: 0.03em;
  margin-bottom: 18px;
  display: block;
}
.qk-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.qk-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border-radius: 12px;
  background: var(--ym-bg-soft);
  cursor: pointer;
  transition: 0.25s;
  border: 1px solid transparent;
}
.qk-item:hover {
  background: var(--ym-primary-light);
  border-color: var(--ym-border-faint);
  transform: translateY(-2px);
}
.qk-ic {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: #fff;
}
.qk-tx {
  display: flex;
  flex-direction: column;
}
.qk-b {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ym-text-main);
}
.qk-s {
  font-size: 11px;
  color: var(--ym-text-light);
}

.privacy-guide {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 22px 26px;
}
.privacy-icon {
  width: 44px;
  height: 44px;
  border-radius: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ym-campus-green);
  background: rgba(111, 139, 104, 0.12);
  flex-shrink: 0;
}
.privacy-copy {
  flex: 1;
  min-width: 0;
}
.privacy-title {
  display: block;
  font-family: var(--display);
  font-size: 17px;
  font-weight: 700;
  color: var(--ym-text-main);
}
.privacy-text {
  display: block;
  margin-top: 5px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--ym-text-sub);
}
.privacy-actions {
  display: flex;
  gap: 10px;
  min-width: 290px;
}

@media (max-width: 900px) {
  .dash-grid {
    grid-template-columns: 1fr;
  }
  .privacy-guide {
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .privacy-actions {
    flex-basis: 100%;
    min-width: 0;
  }
  .screen {
    padding: 20px 16px 48px;
  }
  .greet {
    font-size: 26px;
  }
}
</style>
