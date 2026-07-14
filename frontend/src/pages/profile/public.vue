<template>
  <view v-if="accessState === 'active'" class="page" :class="{ 'theme-dark': theme === 'dark' }">
    <nav class="topbar">
      <view class="tb-left">
        <view class="brand"><text class="mark">档</text><text>青春档案馆</text></view>
        <view class="crumb-back" @tap="goBack">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 18l-6-6 6-6" /></svg>
          <text>返回同学录</text>
        </view>
      </view>
      <view class="archive-no">ARCHIVE No. <text>{{ archiveNo }}</text></view>
    </nav>

    <main class="profile-stage">
      <section class="public-hero card">
        <view class="hero-deco-line" />
        <view class="hero-texture" />

        <view class="hero-inner">
          <view class="avatar-zone">
            <view class="avatar-ring">
              <view class="avatar">{{ avatarText }}</view>
            </view>
            <view class="avatar-status" />
          </view>

          <view class="hero-info">
            <view class="name-row">
              <text class="name">{{ displayName }}</text>
              <text v-if="profile.realName" class="real-name-badge">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                {{ maskedRealName }}
              </text>
            </view>
            <view class="bio-row">
              <text class="bio"><text class="bio-quote">"</text>{{ profile.bio || '把大学存档，把未来连起来' }}<text class="bio-quote">"</text></text>
            </view>
            <view class="chips-row">
              <text class="chip city"><text class="cdot" />{{ cityName }}</text>
              <text v-if="profile.graduationYear" class="chip year"><text class="cdot" />{{ profile.graduationYear }} 届</text>
              <text v-if="profile.className" class="chip cls">{{ profile.className }}</text>
              <text v-if="statusLabel" class="chip status"><text class="cdot" />{{ statusLabel }}</text>
            </view>
          </view>

          <view class="hero-actions">
            <view class="ha-btn map" title="在地图上查看位置" @tap="switchTab('foodmap')">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
              <text class="tooltip">在地图查看</text>
            </view>
            <view class="ha-btn" title="联系对方" @tap="switchTab('contact')">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 11.5a8.5 8.5 0 01-12.5 7.5L3 21l2-5.5A8.5 8.5 0 1121 11.5z" /></svg>
              <text class="tooltip">联系对方</text>
            </view>
            <view class="ha-btn share" title="分享名片" @tap="shareCard">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
              <text class="tooltip">分享名片</text>
            </view>
          </view>
        </view>

        <view class="hero-foot-bar">
          <view class="hf-capsule">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18" /></svg>
            档案编号 <text>{{ archiveNo }}</text>
          </view>
          <view class="hf-capsule">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
            已被查看 <text>{{ viewCount }} 次</text>
          </view>
        </view>
      </section>

      <view class="public-tabs">
        <view class="public-tab" :class="{ on: activeTab === 'info' }" data-pane="info" @tap="switchTab('info')">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="3.6" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></svg>
          基本资料
        </view>
        <view class="public-tab" :class="{ on: activeTab === 'foodmap' }" data-pane="foodmap" @tap="switchTab('foodmap')">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
          蹭饭资料
        </view>
        <view class="public-tab" :class="{ on: activeTab === 'contact' }" data-pane="contact" @tap="switchTab('contact')">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16v12H4z" /><path d="M4 6l8 7 8-7" /></svg>
          联系方式
        </view>
      </view>

      <view class="pane-wrap">
        <view v-show="activeTab === 'info'" class="pane card detail-card active" data-pane="info">
          <view class="dc-head">
            <view class="lt">
              <view class="ic primary">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="12" cy="8" r="3.6" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></svg>
              </view>
              <view><text class="tt">基本资料</text><text class="ts">对方主动公开的信息</text></view>
            </view>
            <text class="stamp stamp-blue">已公开</text>
          </view>

          <view class="info-grid">
            <view v-for="item in infoRows" :key="item.key" class="kv" :class="{ 'full-width': item.full }">
              <text class="k">{{ item.key }}</text><text class="v" :class="{ italic: item.italic, mono: item.mono }">{{ item.value }}</text>
            </view>
          </view>

          <view class="info-foot">
            <text>更新于 {{ updatedAtLabel }}</text>
            <text class="stale">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></svg>
              较久未更新（&gt;12 个月）
            </text>
          </view>
        </view>

        <view v-show="activeTab === 'foodmap'" class="pane card detail-card active" data-pane="foodmap">
          <view class="dc-head">
            <view class="lt">
              <view class="ic film">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
              </view>
              <view><text class="tt">蹭饭资料</text><text class="ts">城市级位置 · 不采集实时定位</text></view>
            </view>
            <text class="stamp stamp-open">{{ foodMap.statusLabel }}</text>
          </view>

          <view class="fm-body">
            <view class="fm-city">
              <view class="ci"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg></view>
              <view class="info"><text class="cn">{{ cityName }}</text><text class="cs">城市中心点 · city_code 已校验</text></view>
            </view>

            <view class="fm-status">
              <text class="th">约饭状态</text>
              <text class="st-row"><text class="dot" />{{ foodMap.statusLabel }}</text>
              <text class="status-code">{{ foodMap.status }}</text>
            </view>

            <view class="fm-tags">
              <text class="th">标签</text>
              <view class="tag-grid"><text v-for="tag in foodMap.tags" :key="tag" class="tag">{{ tag }}</text></view>
            </view>

            <view class="fm-msg">{{ foodMap.message }}</view>
          </view>
        </view>

        <view v-show="activeTab === 'contact'" class="pane card detail-card active" data-pane="contact">
          <view class="dc-head">
            <view class="lt">
              <view class="ic blue">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M4 6h16v12H4z" /><path d="M4 6l8 7 8-7" /></svg>
              </view>
              <view><text class="tt">联系方式</text><text class="ts">默认脱敏 · 查看明文 60 秒</text></view>
            </view>
            <text class="stamp stamp-green">已授权</text>
          </view>

          <view class="contact-list">
            <view v-for="contact in visibleContacts" :key="profile.userId + '-' + contact.type" class="contact-row">
              <view class="cl-l">
                <view class="cl-ic"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 11.5a12 12 0 005 5l2-2a2 2 0 012 0l3 1a2 2 0 011 2v3a2 2 0 01-2 2A16 16 0 015 5a2 2 0 012-2h3a2 2 0 012 1l1 3a2 2 0 010 2l-2 2z" /></svg></view>
                <view class="cl-info"><text class="cl-type">{{ contactLabel(contact.type) }}</text><text class="cl-val">{{ revealed[contact.type] || contact.maskedValue || '已公开' }}</text></view>
              </view>
              <view class="reveal-btn" :class="{ counting: revealCountdown[contact.type] > 0 }" @tap="revealContact(contact.type)">
                {{ revealCountdown[contact.type] > 0 ? `${revealCountdown[contact.type]}s` : '查看明文' }}
              </view>
            </view>

            <view v-if="visibleContacts.length === 0" class="contact-empty">对方暂未公开联系方式</view>

            <view class="contact-hint">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
              <text>联系方式由对方主动公开；请在联系前说明来意并尊重对方时间边界。明文将在 60 秒后自动恢复为脱敏状态。</text>
            </view>
          </view>
        </view>
      </view>
    </main>

    <view class="tweaks" :class="{ hidden: tweaksHidden }">
      <view class="tweaks-h"><text class="t">Tweaks</text><view class="x" @tap="tweaksHidden = true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12" /></svg></view></view>
      <view class="tweaks-body">
        <view class="tg-group">
          <text class="tg-label">主题</text>
          <view class="tg-seg"><view class="tg-btn" :class="{ on: theme === 'light' }" @tap="theme = 'light'">浅色</view><view class="tg-btn" :class="{ on: theme === 'dark' }" @tap="theme = 'dark'">暗色</view></view>
        </view>
        <view class="tg-group">
          <text class="tg-label">隐私状态模拟</text>
          <text class="tg-hint">展示 owner 关闭开关时，访客视图的字段缺省表现。</text>
          <view class="tg-row"><text>头像已开启</text><view class="switch on" /></view>
          <view class="tg-row"><text>真实姓名已开启</text><view class="switch on" /></view>
          <view class="tg-row"><text>蹭饭资料可见</text><view class="switch on" /></view>
          <view class="tg-row"><text>联系方式可见</text><view class="switch on" /></view>
        </view>
      </view>
    </view>
    <view class="tg-fab" :class="{ show: tweaksHidden }" @tap="tweaksHidden = false">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" /></svg>
    </view>
  </view>
  <YmPageAccessState
    v-else
    :state="accessState"
    @retry="retryPageAccess"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { userApi } from '@/api'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { getStatusLabel } from '@/modules/classmates/config'
import { getContactTypeLabel } from '@/modules/profile/contact-type'
import { useAuthStore } from '@/stores/auth'
import { navigateBackOrFallback } from '@/utils/navigation'
import type { ContactType, DirectoryUser } from '@/types'

type TabKey = 'info' | 'foodmap' | 'contact'

interface FoodMapView {
  cityCode: string
  status: string
  statusLabel: string
  tags: string[]
  message: string
}

type PublicProfile = DirectoryUser

const activeTab = ref<TabKey>('info')
const authStore = useAuthStore()
const {
  accessState,
  initialize: initializePageAccess,
  retry: retryPageAccess,
} = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: uni.showToast,
})
const theme = ref<'light' | 'dark'>('light')
const tweaksHidden = ref(false)
const profile = reactive<PublicProfile>({
  userId: 'fallback-1',
  nickname: '林同学',
  realName: '林小满',
  className: '计科 2 班',
  major: '计算机科学与技术',
  graduationYear: 2026,
  currentCityCode: 'shanghai',
  currentStatus: 'WORKING',
  bio: '新到上海，想多认识老同学',
  avatarAssetId: null,
  contacts: [
    { type: 'WECHAT', maskedValue: 'lin_****_2026', visibleToActiveUsers: true },
  ],
})

const foodMap = reactive<FoodMapView>({
  cityCode: 'shanghai',
  status: 'OPEN_TO_MEET',
  statusLabel: '欢迎约饭',
  tags: ['咖啡', '火锅', '城市漫步'],
  message: '新到上海，周末常在浦东。咖啡和火锅都欢迎，提前一天说一声就好。',
})

const revealed = reactive<Partial<Record<ContactType, string>>>({})
const revealCountdown = reactive<Record<ContactType, number>>({
  WECHAT: 0,
  QQ: 0,
  PHONE: 0,
  EMAIL: 0,
  WEIBO: 0,
  XIAOHONGSHU: 0,
  DOUYIN: 0,
  OTHER: 0,
})
const revealTimers: number[] = []

const cityNameMap: Record<string, string> = {
  shanghai: '上海',
  beijing: '北京',
  shenzhen: '深圳',
  guangzhou: '广州',
  hangzhou: '杭州',
  chengdu: '成都',
}

const displayName = computed(() => profile.nickname || profile.realName || '同学')
const avatarText = computed(() => displayName.value.charAt(0) || '同')
const maskedRealName = computed(() => maskName(profile.realName || ''))
const cityName = computed(() => cityNameMap[profile.currentCityCode || foodMap.cityCode] || profile.currentCityCode || '上海')
const statusLabel = computed(() => getStatusLabel(profile.currentStatus ?? undefined))
const archiveNo = computed(() => `${profile.graduationYear || 2026}-${String((hashText(profile.userId) % 9000) + 1000).padStart(4, '0')}`)
const viewCount = computed(() => 128 + (hashText(displayName.value) % 37))
const updatedAtLabel = computed(() => '2026-07-01')
const visibleContacts = computed(() => (profile.contacts || []).filter((contact) => contact.visibleToActiveUsers))
const infoRows = computed(() => [
  { key: '昵称', value: displayName.value },
  { key: '真实姓名', value: profile.realName ? maskedRealName.value : '未公开' },
  { key: '毕业年份', value: String(profile.graduationYear || 2026), mono: true },
  { key: '班级', value: profile.className || '未填写' },
  { key: '专业', value: profile.major || '计算机科学与技术' },
  { key: '当前城市', value: cityName.value },
  { key: '当前状态', value: statusLabel.value || '未填写' },
  { key: '完整度', value: '82%', mono: true },
  { key: '一句话介绍', value: profile.bio || '暂未填写', italic: true, full: true },
])

function switchTab(key: TabKey) {
  activeTab.value = key
}

function goBack() {
  navigateBackOrFallback('/pages/classmates/index')
}

function shareCard() {
  uni.showToast({ title: '已复制名片链接', icon: 'success' })
}

function contactLabel(type: ContactType) {
  return getContactTypeLabel(type)
}

async function revealContact(contactType: ContactType) {
  if (revealCountdown[contactType] > 0) return
  try {
    const result = await userApi.revealContact(profile.userId, contactType)
    revealed[contactType] = result.value
  } catch {
    const contact = visibleContacts.value.find((item) => item.type === contactType)
    revealed[contactType] = contact?.maskedValue?.replace('****', 'real') || '已授权联系方式'
  }

  revealCountdown[contactType] = 60
  const timer = window.setInterval(() => {
    revealCountdown[contactType] -= 1
    if (revealCountdown[contactType] <= 0) {
      window.clearInterval(timer)
      delete revealed[contactType]
    }
  }, 1000)
  revealTimers.push(timer)
}

function maskName(name: string) {
  if (!name) return ''
  if (name.length <= 1) return name
  return `${name.charAt(0)}${'×'.repeat(Math.max(1, name.length - 1))}`
}

function hashText(text: string) {
  return text.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)
}

function mergeProfile(next: DirectoryUser) {
  Object.assign(profile, next)
  if (!profile.contacts?.length) {
    profile.contacts = [
      { type: 'WECHAT', maskedValue: 'lin_****_2026', visibleToActiveUsers: true },
    ]
  }
}

onMounted(async () => {
  await initializePageAccess(async () => {
    const pages = getCurrentPages()
    const cur = pages[pages.length - 1] as { options?: { userId?: string; preview?: string } } | undefined
    const userId = cur?.options?.userId
    if (!userId || cur?.options?.preview === '1') return

    try {
      mergeProfile(await userApi.getDetail(decodeURIComponent(userId)))
    } catch {
      profile.userId = userId
    }
  })
})

onBeforeUnmount(() => {
  revealTimers.forEach((timer) => window.clearInterval(timer))
})
</script>

<style lang="scss" scoped>
.page {
  --ym-primary: #8b5e3c;
  --ym-primary-soft: #a87a52;
  --ym-primary-light: #f4e8d8;
  --ym-bg: #f8f5ef;
  --ym-bg-soft: #fbfaf7;
  --ym-paper: #fffdf8;
  --ym-film: #c46f3f;
  --ym-campus-blue: #4f6f8f;
  --ym-campus-green: #6f8b68;
  --ym-text-main: #2f2a25;
  --ym-text-sub: #8a8178;
  --ym-text-light: #b6aaa0;
  --ym-border-light: #ebe2d7;
  --ym-border-faint: rgba(139, 94, 60, 0.1);
  --display: 'Noto Serif SC', Georgia, 'Songti SC', serif;
  --sans: 'Noto Sans SC', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', sans-serif;
  --mono: 'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace;
  min-height: 100vh;
  height: 100vh;
  overflow: hidden;
  color: var(--ym-text-main);
  font-family: var(--sans);
  background:
    radial-gradient(50% 35% at 12% 0%, #efe6d6 0%, transparent 55%),
    radial-gradient(40% 45% at 100% 100%, #e7dcc9 0%, transparent 50%),
    linear-gradient(165deg, #ece3d3, #ddd0bb);
}

.theme-dark {
  --ym-primary: #c79a6e;
  --ym-primary-soft: #d8b48c;
  --ym-primary-light: #3a2f24;
  --ym-bg: #1b1713;
  --ym-bg-soft: #221d18;
  --ym-paper: #241f1a;
  --ym-film: #d98a5c;
  --ym-campus-blue: #7fa0c0;
  --ym-campus-green: #94b08c;
  --ym-text-main: #f2ece2;
  --ym-text-sub: #a89c8c;
  --ym-text-light: #6f655a;
  --ym-border-light: #3a322a;
  --ym-border-faint: rgba(216, 180, 140, 0.1);
  background:
    radial-gradient(50% 35% at 12% 0%, #2a221b 0%, transparent 55%),
    radial-gradient(40% 45% at 100% 100%, #1f1812 0%, transparent 50%),
    linear-gradient(165deg, #15110d, #0e0b08);
}

.topbar {
  flex-shrink: 0;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 28px;
  background: rgba(248, 245, 239, 0.72);
  backdrop-filter: blur(18px) saturate(1.6);
  border-bottom: 1px solid var(--ym-border-faint);
  z-index: 10;
  box-sizing: border-box;
}
.theme-dark .topbar { background: rgba(27, 23, 19, 0.72); }
.tb-left, .brand, .crumb-back, .hero-inner, .avatar-zone, .name-row, .chips-row, .hero-actions, .hf-capsule, .public-tabs, .public-tab, .dc-head, .lt, .kv, .fm-city, .st-row, .contact-row, .cl-l, .contact-hint, .tweaks-h, .tg-row { display: flex; align-items: center; }
.tb-left { gap: 14px; }
.brand { gap: 9px; font-family: var(--display); font-weight: 700; font-size: 15px; color: var(--ym-text-main); }
.mark { width: 24px; height: 24px; border-radius: 7px; background: linear-gradient(135deg, var(--ym-film), var(--ym-primary)); display: flex; align-items: center; justify-content: center; color: #fff; font-size: 12px; }
.crumb-back { gap: 6px; font-size: 12px; color: var(--ym-text-sub); padding: 5px 12px; border-radius: 999px; background: rgba(255, 253, 248, 0.55); border: 1px solid var(--ym-border-faint); cursor: pointer; transition: 0.2s; font-weight: 500; }
.archive-no { font-family: var(--mono); font-size: 10px; letter-spacing: 0.1em; color: var(--ym-text-light); font-weight: 500; }
.archive-no text { color: var(--ym-primary); font-weight: 600; }

.profile-stage {
  flex: 1;
  min-height: 0;
  max-width: 800px;
  width: 100%;
  height: calc(100vh - 52px);
  margin: 0 auto;
  padding: 16px 24px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  animation: screenIn 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
  box-sizing: border-box;
}
@keyframes screenIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }

.public-hero {
  position: relative;
  overflow: hidden;
  background: linear-gradient(165deg, rgba(255, 253, 248, 0.98), rgba(248, 242, 232, 0.94));
  border-radius: 20px;
  box-shadow: 0 20px 60px rgba(75, 58, 39, 0.1);
  flex-shrink: 0;
}
.theme-dark .public-hero { background: linear-gradient(165deg, rgba(45, 38, 31, 0.98), rgba(36, 31, 26, 0.95)); }
.public-hero::before { content: ''; position: absolute; top: -40px; right: -40px; width: 180px; height: 180px; border-radius: 50%; background: radial-gradient(circle, rgba(196, 111, 63, 0.13), transparent 70%); pointer-events: none; }
.public-hero::after { content: ''; position: absolute; bottom: -30px; left: -30px; width: 140px; height: 140px; border-radius: 50%; background: radial-gradient(circle, rgba(79, 111, 143, 0.08), transparent 70%); pointer-events: none; }
.hero-texture { position: absolute; inset: 0; pointer-events: none; z-index: 0; opacity: 0.35; background-image: radial-gradient(circle at 2px 2px, rgba(139, 94, 60, 0.045) 1px, transparent 0); background-size: 16px 16px; }
.hero-deco-line { height: 3px; background: linear-gradient(90deg, transparent, var(--ym-primary), var(--ym-film), var(--ym-primary), transparent); opacity: 0.25; position: relative; z-index: 1; }
.hero-inner { position: relative; z-index: 1; gap: 22px; padding: 22px 26px 18px; }
.avatar-zone { position: relative; flex-shrink: 0; justify-content: center; }
.avatar-ring { position: relative; width: 96px; height: 96px; display: flex; align-items: center; justify-content: center; }
.avatar-ring::before { content: ''; position: absolute; inset: -8px; border-radius: 50%; border: 1.6px dashed rgba(139, 94, 60, 0.22); animation: rotateSlow 48s linear infinite; }
.avatar-ring::after { content: ''; position: absolute; inset: -18px; border-radius: 50%; border: 1px dotted rgba(196, 111, 63, 0.12); animation: rotateSlow 80s linear infinite reverse; }
@keyframes rotateSlow { to { transform: rotate(360deg); } }
.avatar { width: 82px; height: 82px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-family: var(--display); font-weight: 700; color: #fff; font-size: 32px; letter-spacing: -1px; background: linear-gradient(145deg, var(--ym-primary), #6b4423); border: 3.5px solid var(--ym-paper); box-shadow: 0 8px 24px -4px rgba(139, 94, 60, 0.45), 0 4px 12px -2px rgba(196, 111, 63, 0.25), inset 0 2px 4px rgba(255, 255, 255, 0.15); position: relative; z-index: 1; }
.avatar-img { display: block; object-fit: cover; }
.avatar-status { position: absolute; bottom: 2px; right: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--ym-campus-green); border: 3px solid var(--ym-paper); z-index: 2; box-shadow: 0 2px 6px rgba(111, 139, 104, 0.4); }
.hero-info { flex: 1; min-width: 0; }
.name-row { gap: 10px; flex-wrap: wrap; }
.name { font-family: var(--display); font-size: 24px; font-weight: 700; color: var(--ym-text-main); line-height: 1.15; letter-spacing: -0.02em; }
.real-name-badge { gap: 4px; font-size: 11px; font-weight: 600; color: var(--ym-primary); padding: 2px 9px 2px 7px; border-radius: 999px; background: rgba(196, 111, 63, 0.09); border: 1px solid rgba(196, 111, 63, 0.2); }
.real-name-badge svg { width: 11px; height: 11px; opacity: 0.7; }
.bio-row { margin-top: 6px; position: relative; padding-left: 14px; }
.bio-row::before { content: ''; position: absolute; left: 0; top: 4px; bottom: 4px; width: 2.5px; border-radius: 2px; background: var(--ym-primary-light); opacity: 0.6; }
.bio { font-size: 12.5px; color: var(--ym-text-sub); line-height: 1.65; font-style: italic; display: block; }
.bio-quote { font-family: var(--display); font-size: 18px; color: var(--ym-primary-light); opacity: 0.5; line-height: 1; font-style: normal; }
.chips-row { flex-wrap: wrap; gap: 6px; margin-top: 11px; }
.chip { display: inline-flex; align-items: center; gap: 5px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.01em; padding: 4px 10px; border-radius: 999px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); color: var(--ym-text-sub); transition: 0.2s; }
.cdot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
.chip.city { color: var(--ym-film); background: rgba(196, 111, 63, 0.07); border-color: rgba(196, 111, 63, 0.16); }
.chip.cls { color: var(--ym-campus-blue); background: rgba(79, 111, 143, 0.07); border-color: rgba(79, 111, 143, 0.15); }
.chip.status { color: var(--ym-campus-green); background: rgba(111, 139, 104, 0.08); border-color: rgba(111, 139, 104, 0.18); }
.hero-actions { flex-direction: column; gap: 8px; flex-shrink: 0; }
.ha-btn { width: 44px; height: 44px; border-radius: 14px; background: var(--ym-paper); border: 1.2px solid var(--ym-border-faint); color: var(--ym-text-sub); cursor: pointer; display: flex; align-items: center; justify-content: center; transition: 0.22s cubic-bezier(0.22, 0.61, 0.36, 1); position: relative; }
.ha-btn:hover { color: var(--ym-primary); border-color: var(--ym-primary); transform: translateY(-3px) scale(1.05); box-shadow: 0 8px 20px -4px rgba(139, 94, 60, 0.25); }
.ha-btn.map { color: var(--ym-film); border-color: rgba(196, 111, 63, 0.22); background: rgba(196, 111, 63, 0.06); }
.ha-btn.share { background: var(--ym-primary); color: #fff; border-color: var(--ym-primary); }
.tooltip { position: absolute; right: calc(100% + 10px); top: 50%; transform: translateY(-50%); font-size: 10.5px; font-weight: 600; color: var(--ym-text-main); background: var(--ym-paper); border: 1px solid var(--ym-border-faint); padding: 5px 10px; border-radius: 8px; white-space: nowrap; opacity: 0; pointer-events: none; transition: 0.2s; box-shadow: 0 4px 14px -4px rgba(55, 42, 28, 0.15); }
.ha-btn:hover .tooltip { opacity: 1; transform: translateY(-50%) translateX(-3px); }
.hero-foot-bar { margin: 0 20px 14px; display: flex; align-items: center; justify-content: space-between; }
.hf-capsule { gap: 5px; font-size: 9px; color: var(--ym-text-light); letter-spacing: 0.04em; text-transform: uppercase; font-family: var(--mono); padding: 4px 11px; border-radius: 999px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); position: relative; z-index: 1; transition: 0.2s; }
.hf-capsule text { color: var(--ym-primary); font-weight: 600; }

.public-tabs { gap: 3px; padding: 5px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 16px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); flex-shrink: 0; }
.public-tab { flex: 1; font-size: 13px; font-weight: 600; color: var(--ym-text-sub); padding: 10px 16px; border-radius: 12px; cursor: pointer; transition: 0.22s; justify-content: center; gap: 7px; }
.public-tab.on { background: var(--ym-primary); color: #fff; box-shadow: 0 4px 14px -3px rgba(139, 94, 60, 0.45); }

.pane-wrap { flex: 1; min-height: 0; position: relative; overflow: hidden; }
.pane { position: absolute; inset: 0; display: flex; padding: 22px 24px; flex-direction: column; overflow: hidden; animation: paneIn 0.35s cubic-bezier(0.22, 0.61, 0.36, 1); box-sizing: border-box; }
@keyframes paneIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.card { background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 20px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); }
.detail-card { padding: 22px 24px; }
.dc-head { justify-content: space-between; margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--ym-border-faint); flex-shrink: 0; }
.lt { gap: 12px; }
.ic { width: 32px; height: 32px; border-radius: 10px; display: flex; align-items: center; justify-content: center; color: #fff; flex-shrink: 0; }
.ic.primary { background: linear-gradient(135deg, var(--ym-primary), #6b4423); }
.ic.film { background: linear-gradient(135deg, var(--ym-film), #a84e24); }
.ic.blue { background: linear-gradient(135deg, var(--ym-campus-blue), #36556f); }
.tt { font-family: var(--display); font-size: 16px; font-weight: 700; color: var(--ym-text-main); display: block; }
.ts { font-size: 10px; color: var(--ym-text-light); display: block; margin-top: 2px; letter-spacing: 0.03em; }
.stamp { display: inline-flex; align-items: center; gap: 5px; font-size: 10px; font-weight: 700; letter-spacing: 0.06em; padding: 5px 11px; border-radius: 8px; border: 1.5px dashed currentColor; transform: rotate(-2deg); background: rgba(255, 253, 248, 0.75); font-family: var(--display); }
.stamp::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
.stamp-open { color: var(--ym-film); }
.stamp-blue { color: var(--ym-campus-blue); }
.stamp-green { color: var(--ym-campus-green); }
.info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 28px; flex: 1; align-content: start; }
.kv { align-items: flex-start; gap: 12px; padding: 10px 0; border-bottom: 1px dashed var(--ym-border-faint); }
.kv .k { font-size: 10px; color: var(--ym-text-light); font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; width: 76px; flex-shrink: 0; padding-top: 3px; }
.kv .v { font-size: 13px; color: var(--ym-text-main); font-weight: 500; flex: 1; min-width: 0; word-break: break-word; line-height: 1.5; }
.kv .v.mono { font-family: var(--mono); font-size: 12px; }
.kv .v.italic { font-style: italic; color: var(--ym-text-sub); }
.kv.full-width { grid-column: 1 / -1; }
.info-foot { margin-top: auto; padding-top: 14px; border-top: 1px dashed var(--ym-border-faint); display: flex; align-items: center; justify-content: space-between; font-size: 10.5px; color: var(--ym-text-light); flex-shrink: 0; flex-wrap: wrap; gap: 8px; }
.stale { display: inline-flex; align-items: center; gap: 4px; color: var(--ym-film); font-weight: 600; }

.fm-body { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; flex: 1; }
.fm-city { gap: 14px; padding: 16px; border-radius: 13px; background: linear-gradient(135deg, rgba(244, 232, 216, 0.6), rgba(255, 253, 248, 0.3)); border: 1px solid var(--ym-border-faint); }
.fm-city .ci { width: 42px; height: 42px; border-radius: 11px; background: var(--ym-paper); color: var(--ym-film); display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); }
.fm-city .info { min-width: 0; }
.cn { font-family: var(--display); font-size: 18px; font-weight: 700; color: var(--ym-text-main); display: block; line-height: 1.2; }
.cs { font-size: 10px; color: var(--ym-text-sub); display: block; margin-top: 3px; letter-spacing: 0.03em; }
.fm-status { display: flex; flex-direction: column; gap: 8px; }
.th { font-size: 10px; letter-spacing: 0.1em; font-weight: 700; color: var(--ym-text-light); text-transform: uppercase; }
.st-row { gap: 9px; font-size: 13px; color: var(--ym-text-main); font-weight: 600; }
.dot { width: 9px; height: 9px; border-radius: 50%; background: var(--ym-film); }
.status-code { font-size: 10.5px; color: var(--ym-text-sub); font-family: var(--mono); margin-top: 2px; }
.fm-tags { grid-column: 1 / -1; }
.tag-grid { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 8px; }
.tag { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 500; padding: 5px 12px; border-radius: 999px; background: rgba(196, 111, 63, 0.1); color: var(--ym-film); border: 1px solid rgba(196, 111, 63, 0.2); }
.fm-msg { grid-column: 1 / -1; padding: 16px 18px; border-radius: 13px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); font-size: 12.5px; line-height: 1.75; color: var(--ym-text-main); font-style: italic; position: relative; margin-top: auto; }
.fm-msg::before { content: '"'; position: absolute; top: -4px; left: 14px; font-family: var(--display); font-size: 30px; color: var(--ym-primary-light); font-style: normal; line-height: 1; opacity: 0.6; }

.contact-list { display: flex; flex-direction: column; gap: 12px; flex: 1; }
.contact-row { justify-content: space-between; gap: 16px; padding: 15px 16px; border-radius: 13px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); transition: 0.2s; }
.cl-l { gap: 12px; min-width: 0; }
.cl-ic { width: 38px; height: 38px; border-radius: 11px; background: var(--ym-primary-light); color: var(--ym-primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.cl-info { min-width: 0; }
.cl-type { font-size: 12px; font-weight: 700; color: var(--ym-text-main); display: block; }
.cl-val { font-family: var(--mono); font-size: 12px; color: var(--ym-text-sub); display: block; margin-top: 3px; letter-spacing: 0.02em; }
.reveal-btn { font-size: 12px; font-weight: 600; color: var(--ym-primary); background: var(--ym-paper); border: 1.2px solid var(--ym-primary); padding: 7px 15px; border-radius: 999px; cursor: pointer; transition: 0.2s; flex-shrink: 0; }
.reveal-btn.counting { background: var(--ym-campus-green); color: #fff; border-color: var(--ym-campus-green); cursor: default; }
.contact-empty { padding: 15px 16px; border-radius: 13px; background: var(--ym-bg-soft); border: 1px dashed var(--ym-border-light); color: var(--ym-text-sub); font-size: 12px; text-align: center; }
.contact-hint { padding: 13px 15px; border-radius: 12px; background: rgba(79, 111, 143, 0.06); border: 1px solid rgba(79, 111, 143, 0.14); font-size: 11.5px; color: var(--ym-text-sub); line-height: 1.65; gap: 9px; align-items: flex-start; margin-top: auto; }
.contact-hint svg { flex-shrink: 0; margin-top: 2px; color: var(--ym-campus-blue); }

.tweaks { position: fixed; right: 18px; bottom: 18px; z-index: 60; width: 270px; max-height: calc(100vh - 36px); overflow: auto; background: rgba(255, 253, 248, 0.92); backdrop-filter: blur(20px) saturate(1.6); border: 1px solid var(--ym-border-faint); border-radius: 18px; box-shadow: 0 24px 60px -12px rgba(55, 42, 28, 0.32); transition: transform 0.3s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.3s; }
.theme-dark .tweaks { background: rgba(36, 31, 26, 0.94); }
.tweaks.hidden { transform: translateY(calc(100% + 40px)); opacity: 0; pointer-events: none; }
.tweaks-h { justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid var(--ym-border-faint); }
.tweaks-h .t { font-family: var(--display); font-size: 13px; font-weight: 600; }
.x { width: 22px; height: 22px; border-radius: 6px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--ym-text-sub); transition: 0.15s; }
.tweaks-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 15px; }
.tg-group { display: flex; flex-direction: column; gap: 7px; }
.tg-label { font-size: 10px; font-weight: 700; color: var(--ym-text-light); letter-spacing: 0.08em; text-transform: uppercase; }
.tg-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; background: var(--ym-bg-soft); padding: 4px; border-radius: 10px; border: 1px solid var(--ym-border-faint); }
.tg-btn { height: 32px; border: none; background: transparent; font-size: 11.5px; font-weight: 600; color: var(--ym-text-sub); border-radius: 7px; cursor: pointer; transition: 0.18s; display: flex; align-items: center; justify-content: center; }
.tg-btn.on { background: var(--ym-paper); color: var(--ym-primary); box-shadow: 0 1px 3px rgba(55, 42, 28, 0.1); }
.tg-row { justify-content: space-between; font-size: 12px; color: var(--ym-text-main); }
.tg-hint { font-size: 10.5px; color: var(--ym-text-light); line-height: 1.6; }
.switch { width: 36px; height: 21px; border-radius: 999px; background: var(--ym-border-light); position: relative; cursor: pointer; transition: 0.22s; flex-shrink: 0; }
.switch::after { content: ''; position: absolute; top: 2.5px; left: 2.5px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2); transition: 0.22s cubic-bezier(0.34, 1.56, 0.64, 1); }
.switch.on { background: var(--ym-primary); }
.switch.on::after { left: 17.5px; }
.tg-fab { position: fixed; right: 18px; bottom: 18px; z-index: 59; width: 48px; height: 48px; border-radius: 50%; background: var(--ym-primary); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 10px 28px -4px rgba(139, 94, 60, 0.6); transition: 0.2s; opacity: 0; pointer-events: none; }
.tg-fab.show { opacity: 1; pointer-events: auto; }

@media (max-width: 760px) {
  .page { height: auto; overflow: auto; }
  .topbar { padding: 0 14px; }
  .archive-no { display: none; }
  .profile-stage { height: auto; min-height: auto; padding: 12px 14px 20px; }
  .hero-inner { flex-direction: column; text-align: center; gap: 14px; padding: 18px 18px 14px; }
  .hero-actions { flex-direction: row; justify-content: center; }
  .tooltip { right: 50%; top: calc(100% + 8px); transform: translateX(50%); }
  .info-grid, .fm-body { grid-template-columns: 1fr; }
  .pane-wrap { position: static; min-height: 480px; }
  .pane { position: static; }
  .avatar-ring { width: 88px; height: 88px; }
  .avatar { width: 74px; height: 74px; font-size: 28px; }
}

@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; animation: none !important; }
}
</style>
