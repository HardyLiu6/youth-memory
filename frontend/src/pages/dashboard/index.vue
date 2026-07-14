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
      <!-- 欢迎区 -->
      <view class="dash-welcome">
        <view>
          <text class="greet">{{ greetPrefix }}，{{ displayName }}</text>
          <view class="meta">
            <text>{{ todayText }}</text>
            <view class="sep" />
            <view class="city-chip">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
              <text>{{ myCityName }}</text>
            </view>
          </view>
        </view>
      </view>

      <!-- 第一行：蹭饭状态 + 快捷入口 -->
      <view class="dash-grid">
        <!-- 我的蹭饭状态 -->
        <view class="card dash-fm">
          <template v-if="myStatus">
            <view class="fm-head">
              <text class="fm-title">我的蹭饭状态</text>
              <view class="fm-toggle">
                <text>展示中</text>
                <view class="switch on" />
              </view>
            </view>
            <view class="fm-body">
              <view class="fm-status">
                <view class="badge" :style="{ background: statusDot }">饭</view>
              </view>
              <view class="fm-info">
                <text class="city">{{ myCityName }}</text>
                <text class="st">{{ statusLabel }}</text>
                <view class="tags">
                  <text v-for="t in myTags" :key="t" class="tag">{{ t }}</text>
                </view>
              </view>
            </view>
            <text class="fm-msg">{{ myMessage }}</text>
            <view class="fm-quick">
              <view class="btn-q primary" @tap="goProfile('foodmap')">编辑蹭饭资料</view>
              <view class="btn-q" @tap="go('/pages/food-map/index')">查看地图</view>
            </view>
          </template>
          <view v-else class="dash-fm empty">
            <view class="empty-ic">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
            </view>
            <text class="empty-tx">还没有加入蹭饭地图\n加入后同学可以在地图上看到你</text>
            <view class="btn-q primary" @tap="goProfile('foodmap')">立即加入</view>
          </view>
        </view>

        <!-- 快捷入口 -->
        <view class="card dash-quick">
          <text class="qk-title">快捷入口</text>
          <view class="qk-grid">
            <view class="qk-item" @tap="goProfile('info')">
              <view class="qk-ic" style="background:var(--ym-primary)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="3.6"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg></view>
              <view class="qk-tx"><text class="qk-b">个人资料</text><text class="qk-s">昵称 · 班级 · 简介</text></view>
            </view>
            <view class="qk-item" @tap="go('/pages/food-map/index')">
              <view class="qk-ic" style="background:var(--ym-film)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg></view>
              <view class="qk-tx"><text class="qk-b">蹭饭地图</text><text class="qk-s">看看谁在哪座城</text></view>
            </view>
            <view class="qk-item" @tap="go('/pages/classmates/index')">
              <view class="qk-ic" style="background:var(--ym-campus-blue)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg></view>
              <view class="qk-tx"><text class="qk-b">同学录</text><text class="qk-s">按姓名 · 班级查找</text></view>
            </view>
            <view class="qk-item" @tap="goSettings('visibility')">
              <view class="qk-ic" style="background:var(--ym-campus-green)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/></svg></view>
              <view class="qk-tx"><text class="qk-b">隐私设置</text><text class="qk-s">展示开关一览</text></view>
            </view>
          </view>
        </view>
      </view>

      <!-- 同城同学速览 -->
      <view class="card dash-nearby">
        <view class="nb-head">
          <text class="nb-title">同城愿意约饭的同学</text>
          <text class="nb-count" @tap="goCityMembers">查看全部 {{ nearbyCount }} 位 ›</text>
        </view>
        <view class="nb-list">
          <view v-for="n in nearby" :key="n.name" class="nb-card" @tap="goCityMembers">
            <view class="av" :style="{ background: n.color }">{{ n.name.charAt(0) }}</view>
            <text class="nm">{{ n.name }}</text>
            <view class="st"><view class="dot-st" :style="{ background: n.dot }" /><text>{{ n.status }}</text></view>
          </view>
        </view>
      </view>

      <!-- 隐私状态 + 最近动态 -->
      <view class="dash-grid">
        <view class="card dash-privacy">
          <view class="pv-head">
            <text class="pv-title">隐私状态总览</text>
            <text class="pv-link" @tap="goSettings('visibility')">管理 ›</text>
          </view>
          <view class="pv-list">
            <view v-for="p in privacyItems" :key="p.label" class="pv-chip" :class="p.on ? 'on' : 'off'">
              <view class="d" />
              <text>{{ p.label }}</text>
            </view>
          </view>
        </view>

        <view class="card dash-recent">
          <view class="rc-head">
            <text class="rc-title">最近动态</text>
          </view>
          <view class="rc-list">
            <view v-for="r in recent" :key="r.name + r.time" class="rc-item">
              <view class="av" :style="{ background: r.color }">{{ r.name.charAt(0) }}</view>
              <view class="tx"><text class="b">{{ r.name }}</text> <text class="s">{{ r.action }}</text></view>
              <text class="tm">{{ r.time }}</text>
            </view>
          </view>
        </view>
      </view>

      <view class="demo-hint">资料状态会根据你的公开设置同步更新</view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { ApiError } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { navigateToProfile, navigateToSettings } from '@/utils/navigation'
import { AVAILABILITY_STATUS_CONFIG, FOOD_TAG_CONFIG } from '@/modules/food-map/config'
import type { AvailabilityStatus } from '@/types'

const authStore = useAuthStore()
type DashboardAccessState = 'checking' | 'active' | 'unavailable' | 'error' | 'unauthenticated'
const accessState = ref<DashboardAccessState>('checking')

// 示意数据（待接入后端）
const myStatus = ref({
  city: '上海',
  status: 'OPEN_TO_MEET' as AvailabilityStatus,
  tags: ['COFFEE', 'HOT_POT', 'CITY_WALK'] as const,
  message: '新到上海，周末常在浦东。咖啡和火锅都欢迎，提前一天说一声就好。',
  visible: true,
})

const nearby = ref([
  { name: '陈同学', color: 'var(--ym-campus-blue)', dot: 'var(--ym-campus-blue)', status: '建议提前联系' },
  { name: '周同学', color: 'var(--ym-campus-green)', dot: 'var(--ym-text-sub)', status: '路过可问' },
  { name: '吴同学', color: 'var(--ym-primary)', dot: 'var(--ym-film)', status: '欢迎约饭' },
  { name: '郑同学', color: 'var(--ym-campus-blue)', dot: 'var(--ym-film)', status: '欢迎约饭' },
])
const nearbyCount = ref(15)

const privacyItems = ref([
  { label: '出现在同学录', on: true },
  { label: '蹭饭地图展示', on: true },
  { label: '真实姓名', on: false },
  { label: '头像', on: true },
  { label: '微信', on: true },
  { label: '联系邮箱', on: false },
])

const recent = ref([
  { name: '赵同学', color: 'var(--ym-campus-green)', action: '加入了上海蹭饭地图', time: '2 小时前' },
  { name: '陈同学', color: 'var(--ym-campus-blue)', action: '更新了蹭饭留言', time: '昨天' },
  { name: '吴同学', color: 'var(--ym-primary)', action: '切换状态为「欢迎约饭」', time: '3 天前' },
  { name: '林同学', color: 'var(--ym-film)', action: '完善了个人资料', time: '5 天前' },
])

const displayName = computed(() => {
  const n = authStore.account?.userId
  return n ? '林同学' : '同学'
})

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

const myCityName = computed(() => myStatus.value?.city || '未设置')
const statusLabel = computed(() => {
  const s = myStatus.value?.status
  return s ? AVAILABILITY_STATUS_CONFIG[s].label : ''
})
const statusDot = computed(() => {
  const s = myStatus.value?.status
  return s ? AVAILABILITY_STATUS_CONFIG[s].dotColor : 'var(--ym-film)'
})
const myTags = computed(() => (myStatus.value?.tags || []).map((t) => FOOD_TAG_CONFIG[t].label))
const myMessage = computed(() => myStatus.value?.message || '')

function go(path: string) {
  uni.reLaunch({ url: path })
}
function goProfile(tab: string) {
  navigateToProfile(tab)
}
function goSettings(section: string) {
  navigateToSettings(section)
}
function goCityMembers() {
  uni.reLaunch({ url: '/pages/food-map/city?cityCode=shanghai&cityName=上海' })
}

function routeByAccountStatus() {
  switch (authStore.account?.accountStatus) {
    case 'ACTIVE':
      accessState.value = 'active'
      break
    case 'PENDING':
      uni.reLaunch({ url: '/pages/auth/index?view=pending' })
      break
    case 'REJECTED':
      uni.reLaunch({ url: '/pages/auth/index?view=rejected' })
      break
    case 'DISABLED':
    case 'DELETED':
      authStore.logout()
      accessState.value = 'unavailable'
      break
    default:
      accessState.value = 'error'
  }
}

async function initializeDashboard() {
  accessState.value = 'checking'
  if (!authStore.isLoggedIn) {
    authStore.logout()
    accessState.value = 'unauthenticated'
    uni.reLaunch({ url: '/pages/auth/index?view=login' })
    return
  }

  try {
    if (!authStore.account) {
      await authStore.fetchAccount()
    }
    if (authStore.account?.accountStatus === 'ACTIVE') {
      accessState.value = 'active'
      return
    }
    routeByAccountStatus()
  } catch (error) {
    if (error instanceof ApiError && error.code === 40301) {
      accessState.value = 'unavailable'
      return
    }
    if (!authStore.token) {
      accessState.value = 'unauthenticated'
      uni.reLaunch({ url: '/pages/auth/index?view=login' })
      return
    }
    accessState.value = 'error'
  }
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
.city-chip {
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

/* 蹭饭状态卡 */
.dash-fm {
  padding: 24px 26px;
  position: relative;
  overflow: hidden;
}
.fm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}
.fm-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ym-text-sub);
  letter-spacing: 0.03em;
}
.fm-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--ym-text-sub);
}
.fm-body {
  display: flex;
  align-items: center;
  gap: 20px;
}
.fm-status .badge {
  width: 52px;
  height: 52px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--display);
  font-size: 20px;
  font-weight: 700;
  color: #fff;
}
.fm-info {
  flex: 1;
  min-width: 0;
}
.fm-info .city {
  font-family: var(--display);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
  display: block;
  color: var(--ym-text-main);
}
.fm-info .st {
  font-size: 13px;
  color: var(--ym-text-sub);
  margin-top: 5px;
  display: block;
}
.fm-info .tags {
  display: flex;
  gap: 6px;
  margin-top: 10px;
  flex-wrap: wrap;
}
.fm-info .tags .tag {
  font-size: 11px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--ym-primary-light);
  color: var(--ym-primary);
  font-weight: 500;
}
.fm-msg {
  font-size: 13px;
  color: var(--ym-text-sub);
  line-height: 1.7;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--ym-border-faint);
  display: block;
}
.fm-quick {
  display: flex;
  gap: 10px;
  margin-top: 16px;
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

.dash-fm.empty {
  text-align: center;
  padding: 40px 26px;
}
.empty-ic {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--ym-primary-light);
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 16px;
  color: var(--ym-primary);
}
.empty-tx {
  font-size: 14px;
  color: var(--ym-text-sub);
  line-height: 1.7;
  margin-bottom: 18px;
  white-space: pre-line;
  display: block;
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

/* 同城同学速览 */
.dash-nearby {
  padding: 24px 26px;
  margin-bottom: 18px;
}
.nb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}
.nb-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ym-text-sub);
  letter-spacing: 0.03em;
}
.nb-count {
  font-size: 12px;
  color: var(--ym-primary);
  font-weight: 600;
  cursor: pointer;
}
.nb-list {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}
.nb-card {
  padding: 16px 14px;
  border-radius: 12px;
  background: var(--ym-bg-soft);
  text-align: center;
  cursor: pointer;
  transition: 0.25s;
  border: 1px solid transparent;
}
.nb-card:hover {
  background: var(--ym-paper);
  border-color: var(--ym-border-faint);
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
  transform: translateY(-2px);
}
.nb-card .av {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  margin: 0 auto 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 15px;
  font-weight: 600;
}
.nb-card .nm {
  font-size: 13px;
  font-weight: 600;
  color: var(--ym-text-main);
}
.nb-card .st {
  font-size: 10.5px;
  color: var(--ym-text-sub);
  margin-top: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
.dot-st {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  display: inline-block;
}

/* 隐私状态 */
.dash-privacy {
  padding: 24px 26px;
}
.pv-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}
.pv-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ym-text-sub);
  letter-spacing: 0.03em;
}
.pv-link {
  font-size: 12px;
  color: var(--ym-primary);
  font-weight: 600;
  cursor: pointer;
}
.pv-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.pv-chip {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  padding: 8px 14px;
  border-radius: 999px;
  font-weight: 500;
  transition: 0.2s;
  cursor: pointer;
}
.pv-chip.on {
  background: rgba(111, 139, 104, 0.12);
  color: var(--ym-campus-green);
  border: 1px solid rgba(111, 139, 104, 0.2);
}
.pv-chip.off {
  background: var(--ym-bg-soft);
  color: var(--ym-text-light);
  border: 1px solid var(--ym-border-light);
}
.pv-chip:hover {
  transform: translateY(-1px);
}
.pv-chip .d {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.pv-chip.on .d {
  background: var(--ym-campus-green);
}
.pv-chip.off .d {
  background: var(--ym-text-light);
}

/* 最近动态 */
.dash-recent {
  padding: 24px 26px;
}
.rc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}
.rc-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ym-text-sub);
  letter-spacing: 0.03em;
}
.rc-list {
  display: flex;
  flex-direction: column;
}
.rc-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 13px 0;
  border-bottom: 1px solid var(--ym-border-faint);
  cursor: pointer;
  transition: 0.2s;
}
.rc-item:last-child {
  border-bottom: 0;
}
.rc-item:hover {
  padding-left: 6px;
}
.rc-item .av {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
}
.rc-item .tx {
  flex: 1;
  font-size: 13px;
  color: var(--ym-text-main);
  line-height: 1.5;
}
.rc-item .tx .b {
  font-weight: 600;
}
.rc-item .tx .s {
  color: var(--ym-text-sub);
}
.rc-item .tm {
  font-size: 11px;
  color: var(--ym-text-light);
  flex-shrink: 0;
}

.demo-hint {
  text-align: center;
  font-size: 11px;
  color: var(--ym-text-light);
  margin-top: 24px;
}

.switch {
  width: 42px;
  height: 25px;
  border-radius: 999px;
  background: var(--ym-border-light);
  position: relative;
  transition: 0.22s;
  flex-shrink: 0;
}
.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: 0.22s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.switch.on {
  background: var(--ym-primary);
}
.switch.on::after {
  left: 20px;
}

@media (max-width: 900px) {
  .dash-grid {
    grid-template-columns: 1fr;
  }
  .nb-list {
    grid-template-columns: repeat(2, 1fr);
  }
  .screen {
    padding: 20px 16px 48px;
  }
  .greet {
    font-size: 26px;
  }
}
</style>
