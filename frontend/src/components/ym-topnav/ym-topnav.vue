<template>
  <view class="ym-topnav" :class="{ scrolled }">
    <!-- 品牌 -->
    <button
      type="button"
      class="nav-brand"
      role="button"
      tabindex="0"
      @tap="go('/pages/dashboard/index')"
      @keydown.enter.prevent="activateButtonOnKeyboard"
      @keydown.space.prevent="activateButtonOnKeyboard"
    >
      <view class="brand-mk">青</view>
      <view class="brand-tx">
        <text class="brand-title">青春档案馆</text>
        <text class="brand-sub">2026 · 把大学存档</text>
      </view>
    </button>

    <!-- 中间导航 -->
    <view class="nav-center">
      <view ref="navLinksRef" class="nav-glass">
        <view class="nav-links">
          <view class="nav-pill" :class="pillVariant" :style="pillStyle" />
          <button
            v-for="link in links"
            :key="link.key"
            type="button"
            :data-key="link.key"
            class="nav-link"
            :class="{ active: active === link.key }"
            role="button"
            tabindex="0"
            @tap="go(link.path)"
            @keydown.enter.prevent="activateButtonOnKeyboard"
            @keydown.space.prevent="activateButtonOnKeyboard"
          >
            <text>{{ link.text }}</text>
          </button>
        </view>
      </view>
    </view>

    <!-- 右侧 -->
    <view class="nav-right">
      <view class="nav-search">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ym-text-light)" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/></svg>
        <input
          class="nav-search-input"
          placeholder="搜索功能、页面..."
          confirm-type="search"
          @confirm="onSearch"
        />
        <text class="kbd">⌘K</text>
      </view>

      <button
        type="button"
        class="icon-btn"
        role="button"
        tabindex="0"
        aria-label="查看通知"
        @tap.stop="onNotify"
        @keydown.enter.prevent.stop="activateButtonOnKeyboard"
        @keydown.space.prevent.stop="activateButtonOnKeyboard"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/></svg>
      </button>

      <view class="avatar-wrap">
        <button
          type="button"
          class="avatar"
          role="button"
          tabindex="0"
          aria-label="打开个人菜单"
          aria-controls="topnav-account-menu"
          :aria-expanded="dropdownOpen"
          @tap.stop="toggleDropdown"
          @keydown.enter.prevent.stop="activateButtonOnKeyboard"
          @keydown.space.prevent.stop="activateButtonOnKeyboard"
        >
          <text class="avatar-text">{{ avatarText }}</text>
          <view class="online" />
        </button>

        <view
          id="topnav-account-menu"
          class="dropdown"
          :class="{ open: dropdownOpen }"
          role="menu"
          :aria-hidden="!dropdownOpen"
        >
          <view class="dd-head">
            <view class="avatar av">{{ avatarText }}</view>
            <view class="ui">
              <text class="dd-name">{{ displayName }}</text>
              <text class="dd-st">{{ statusLabel }}</text>
            </view>
          </view>
          <button type="button" class="dd-item" role="menuitem" tabindex="0" @tap="go('/pages/profile/index')" @keydown.enter.prevent="activateButtonOnKeyboard" @keydown.space.prevent="activateButtonOnKeyboard">
            <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="3.6"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>
            <text>个人中心</text>
            <text class="arr">›</text>
          </button>
          <button type="button" class="dd-item" role="menuitem" tabindex="0" @tap="go('/pages/profile/index?tab=foodmap')" @keydown.enter.prevent="activateButtonOnKeyboard" @keydown.space.prevent="activateButtonOnKeyboard">
            <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
            <text>蹭饭资料</text>
            <text class="arr">›</text>
          </button>
          <button type="button" class="dd-item" role="menuitem" tabindex="0" @tap="go('/pages/settings/index?section=overview')" @keydown.enter.prevent="activateButtonOnKeyboard" @keydown.space.prevent="activateButtonOnKeyboard">
            <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/></svg>
            <text>系统设置</text>
            <text class="arr">›</text>
          </button>
          <button v-if="authStore.isAdmin" type="button" class="dd-item" role="menuitem" tabindex="0" @tap="go('/pages/admin/index')" @keydown.enter.prevent="activateButtonOnKeyboard" @keydown.space.prevent="activateButtonOnKeyboard">
            <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/></svg>
            <text>管理后台</text>
            <text class="arr">›</text>
          </button>
          <view class="dd-sep" />
          <button type="button" class="dd-item danger" role="menuitem" tabindex="0" @tap="onLogout" @keydown.enter.prevent="activateButtonOnKeyboard" @keydown.space.prevent="activateButtonOnKeyboard">
            <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 17l5-5-5-5M21 12H9M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/></svg>
            <text>退出登录</text>
            <text class="arr">›</text>
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { ymShowModal, ymToast } from '@/modules/feedback/use-feedback'
import { userApi } from '@/api'
import { navigateToProfile, navigateToSettings } from '@/utils/navigation'
import type { MyProfile } from '@/types'
import { getTopnavStatusLabel, loadTopnavProfile } from './runtime'
import { activateButtonOnKeyboard } from '@/utils/keyboard-activation'

const props = withDefaults(
  defineProps<{
    active?: 'dashboard' | 'foodmap' | 'classmates' | ''
    loadedProfile?: MyProfile | null
  }>(),
  { active: '' },
)

const authStore = useAuthStore()

const links = computed(() => [
  { key: 'dashboard', text: '主页', path: '/pages/dashboard/index' },
  { key: 'foodmap', text: '蹭饭地图', path: '/pages/food-map/index' },
  { key: 'classmates', text: '同学录', path: '/pages/classmates/index' },
])

// 当前组件实例内避免重复请求
const sharedProfile = ref<MyProfile | null>(null)
const sharedLoaded = ref(false)

const displayName = computed(() =>
  props.loadedProfile?.nickname
  || props.loadedProfile?.realName
  || sharedProfile.value?.nickname
  || sharedProfile.value?.realName
  || '同学')
const avatarText = computed(() => displayName.value.charAt(0))
const statusLabel = computed(() => getTopnavStatusLabel(authStore.account?.accountStatus))

const scrolled = ref(false)
const dropdownOpen = ref(false)

// 胶囊动画状态（Apple 液态玻璃）
const navLinksRef = ref<HTMLElement | null>(null)
const hoverKey = ref<string | null>(null)
const pillVariant = ref<'active' | 'hover' | 'none'>('none')
const pillStyle = ref<Record<string, string>>({
  transform: 'translateX(0) scaleX(0)',
  opacity: '0',
})

const navEl = computed(() => (navLinksRef.value as any)?.$el || navLinksRef.value)

function measureLink(key?: string) {
  const container = navEl.value
  if (!key || !container) return null
  const el = container.querySelector(`[data-key="${key}"]`) as HTMLElement | null
  if (!el) return null
  const linksEl = container.querySelector('.nav-links') as HTMLElement | null
  if (!linksEl) return null
  const parent = linksEl.getBoundingClientRect()
  const rect = el.getBoundingClientRect()
  return {
    x: rect.left - parent.left,
    width: rect.width,
  }
}

function updatePill(targetKey?: string, variant: 'active' | 'hover' = 'active') {
  pillVariant.value = variant
  const key = targetKey || (variant === 'active' ? props.active : undefined)
  if (!key) {
    pillStyle.value = { transform: 'translateX(0) scaleX(0)', opacity: '0' }
    pillVariant.value = 'none'
    return
  }
  const m = measureLink(key)
  if (!m) {
    pillStyle.value = { transform: 'translateX(0) scaleX(0)', opacity: '0' }
    pillVariant.value = 'none'
    return
  }
  pillStyle.value = {
    transform: `translateX(${m.x}px) scaleX(1)`,
    width: `${m.width}px`,
    opacity: '1',
  }
}

function refreshIndicators() {
  if (hoverKey.value) {
    updatePill(hoverKey.value, 'hover')
  } else {
    updatePill(props.active || undefined, 'active')
  }
}

function onNavEnter(key: string) {
  hoverKey.value = key
  updatePill(key, 'hover')
}

function onNavLeave() {
  hoverKey.value = null
  updatePill(props.active || undefined, 'active')
}

function onResize() {
  refreshIndicators()
}

const linkHandlers: Array<{ el: HTMLElement; enter: () => void; leave: () => void }> = []

function bindHoverListeners() {
  const container = navEl.value
  if (!container) return
  container.querySelectorAll('[data-key]').forEach((el: Element) => {
    const key = el.getAttribute('data-key')
    if (!key) return
    const enter = () => onNavEnter(key)
    const leave = () => onNavLeave()
    el.addEventListener('mouseenter', enter)
    el.addEventListener('mouseleave', leave)
    linkHandlers.push({ el: el as HTMLElement, enter, leave })
  })
}

function unbindHoverListeners() {
  linkHandlers.forEach(({ el, enter, leave }) => {
    el.removeEventListener('mouseenter', enter)
    el.removeEventListener('mouseleave', leave)
  })
  linkHandlers.length = 0
}

watch(
  () => props.active,
  () => nextTick(refreshIndicators),
)

function onScroll() {
  scrolled.value = (window.pageYOffset || document.documentElement.scrollTop) > 8
}

function toggleDropdown() {
  dropdownOpen.value = !dropdownOpen.value
}

function closeDropdown() {
  dropdownOpen.value = false
}

function go(path: string) {
  closeDropdown()
  if (path.startsWith('/pages/profile/index')) {
    const tab = new URLSearchParams(path.split('?')[1] || '').get('tab') || undefined
    navigateToProfile(tab)
    return
  }
  if (path.startsWith('/pages/settings/index')) {
    const section = new URLSearchParams(path.split('?')[1] || '').get('section') || undefined
    navigateToSettings(section)
    return
  }
  // tabBar 页面用 switchTab，其余用 reLaunch 保证顶部导航单例层级
  const tabPaths = [
    '/pages/food-map/index',
    '/pages/classmates/index',
  ]
  const cleanPath = path.split('?')[0]
  if (tabPaths.includes(cleanPath)) {
    uni.switchTab({ url: cleanPath, fail: () => uni.reLaunch({ url: path }) })
  } else {
    uni.reLaunch({ url: path })
  }
}

const featureSearchItems = [
  {
    path: '/pages/dashboard/index',
    keywords: ['首页', '主页', '仪表盘', '动态'],
  },
  {
    path: '/pages/food-map/index',
    keywords: ['蹭饭', '饭局', '地图', '约饭', '城市分布'],
  },
  {
    path: '/pages/classmates/index',
    keywords: ['同学录', '同学列表', '通讯录', '名册'],
  },
  {
    path: '/pages/settings/index?section=overview',
    keywords: ['系统设置', '隐私设置', '设置中心', '账号安全', '通知设置'],
  },
  {
    path: '/pages/profile/index',
    keywords: ['个人中心', '我的', '资料'],
  },
  {
    path: '/pages/profile/index?tab=foodmap',
    keywords: ['我的蹭饭资料', '蹭饭资料', '展示设置'],
  },
]

function onSearch(e: any) {
  const kw = (e?.detail?.value || '').trim()
  if (!kw) return

  const target = featureSearchItems.find((item) =>
    item.keywords.some((keyword) => keyword.includes(kw) || kw.includes(keyword)),
  )
  if (target) {
    go(target.path)
    return
  }

  ymToast({
    title: '可搜索：蹭饭地图、同学录、个人中心、系统设置',
    icon: 'none',
  })
}

function onNotify() {
  ymToast({ title: '暂无新通知', icon: 'none' })
}

function onLogout() {
  closeDropdown()
  ymShowModal({
    title: '退出登录',
    content: '确定退出当前账号吗？',
    confirmText: '退出登录',
    success: (res) => {
      if (res.confirm) {
        authStore.logout()
        uni.reLaunch({ url: '/pages/auth/index' })
      }
    },
  })
}

async function loadProfileOnce() {
  if (sharedLoaded.value) return
  sharedLoaded.value = true
  const result = await loadTopnavProfile({
    isLoggedIn: authStore.isLoggedIn,
    isActive: authStore.isActive,
    logout: authStore.logout,
    loadProfile: userApi.getMyProfile,
    setProfile: (profile) => {
      sharedProfile.value = profile
    },
    reLaunch: uni.reLaunch,
  })
  if (result === 'retryable' || result === 'skipped') {
    sharedLoaded.value = false
  }
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onResize)
  document.addEventListener('click', closeDropdown)
  nextTick(() => {
    bindHoverListeners()
    setTimeout(refreshIndicators, 50)
  })
  if (props.loadedProfile !== undefined) {
    sharedLoaded.value = true
  } else {
    loadProfileOnce()
  }
})

onUnmounted(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onResize)
  document.removeEventListener('click', closeDropdown)
  unbindHoverListeners()
})
</script>

<style lang="scss" scoped>
.ym-topnav {
  position: sticky;
  top: 0;
  z-index: 50;
  height: 64px;
  display: flex;
  align-items: center;
  padding: 0 32px;
  background: rgba(255, 253, 248, 0.72);
  backdrop-filter: saturate(1.8) blur(20px);
  -webkit-backdrop-filter: saturate(1.8) blur(20px);
  border-bottom: 1px solid var(--ym-border-faint);
  transition: background 0.3s cubic-bezier(0.22, 0.61, 0.36, 1),
    box-shadow 0.3s cubic-bezier(0.22, 0.61, 0.36, 1);

  &.scrolled {
    background: rgba(255, 253, 248, 0.88);
    box-shadow: 0 1px 3px rgba(55, 42, 28, 0.04);
  }
}

.nav-brand,
.nav-link,
.icon-btn,
.avatar,
.dd-item {
  margin: 0;
  border: 0;
  background: transparent;
  font-family: inherit;
  line-height: normal;

  &::after {
    border: 0;
  }
}

.nav-brand:focus-visible,
.nav-link:focus,
.nav-link:focus-visible,
.icon-btn:focus-visible,
.avatar:focus-visible,
.dd-item:focus-visible,
.nav-search-input:focus-visible {
  outline: 3px solid rgba(157, 100, 59, 0.3);
  outline-offset: 2px;
}

.nav-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  flex-shrink: 0;
  min-width: 200px;
  padding: 0;
  text-align: left;
}

.brand-mk {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: linear-gradient(135deg, var(--ym-primary), var(--ym-film));
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--display);
  font-weight: 700;
  font-size: 16px;
  box-shadow: 0 4px 12px -2px rgba(139, 94, 60, 0.45);
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.nav-brand:hover .brand-mk {
  transform: rotate(-6deg) scale(1.05);
}

.brand-tx {
  display: flex;
  flex-direction: column;
  line-height: 1.1;
}

.brand-title {
  font-family: var(--display);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--ym-text-main);
}

.brand-sub {
  font-size: 10px;
  color: var(--ym-text-light);
  letter-spacing: 0.04em;
}

.nav-center {
  flex: 1;
  display: flex;
  justify-content: center;
  position: relative;
}

/* 液态玻璃胶囊容器 —— 暖纸色磨砂背景，让前景胶囊凸显 */
.nav-glass {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 4px;
  border-radius: 999px;
  background: rgba(210, 195, 170, 0.38);
  backdrop-filter: blur(20px) saturate(1.6);
  -webkit-backdrop-filter: blur(20px) saturate(1.6);
  border: 1px solid rgba(139, 94, 60, 0.14);
  box-shadow:
    0 1px 2px rgba(55, 42, 28, 0.06),
    0 8px 24px -8px rgba(55, 42, 28, 0.12),
    inset 0 1px 0 rgba(255, 255, 255, 0.25);
  transition: background 0.3s cubic-bezier(0.22, 0.61, 0.36, 1),
    box-shadow 0.3s cubic-bezier(0.22, 0.61, 0.36, 1);
  overflow: visible;
}

/* 磨砂玻璃顶部纹理 */
.nav-glass::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.28), transparent 40%),
    linear-gradient(0deg, rgba(139, 94, 60, 0.05), transparent 60%);
  pointer-events: none;
  z-index: 0;
}

.ym-topnav.scrolled .nav-glass {
  background: rgba(210, 195, 170, 0.5);
  box-shadow:
    0 2px 4px rgba(55, 42, 28, 0.06),
    0 12px 32px -10px rgba(55, 42, 28, 0.14),
    inset 0 1px 0 rgba(255, 255, 255, 0.3);
}

.nav-links {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  z-index: 1;
  overflow: hidden;
  border-radius: inherit;
}

/* 滑动胶囊 —— 液态玻璃选中效果 */
.nav-pill {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  border-radius: 999px;
  z-index: 0;
  pointer-events: none;
  background: rgba(255, 255, 255, 0.72);
  backdrop-filter: blur(12px) saturate(1.3);
  -webkit-backdrop-filter: blur(12px) saturate(1.3);
  border: 1px solid rgba(255, 255, 255, 0.55);
  box-shadow:
    0 1px 1px rgba(255, 255, 255, 0.7) inset,
    0 1px 4px rgba(55, 42, 28, 0.08),
    0 8px 20px -8px rgba(139, 94, 60, 0.25),
    0 0 0 1px rgba(139, 94, 60, 0.06);
  transform-origin: left center;
  transition: transform 0.48s cubic-bezier(0.34, 1.56, 0.64, 1),
    width 0.48s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.3s cubic-bezier(0.22, 0.61, 0.36, 1);
}

/* 液态玻璃顶部高光 */
.nav-pill::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.6), transparent 45%);
  pointer-events: none;
}

/* 液态玻璃底部反射 */
.nav-pill::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(0deg, rgba(139, 94, 60, 0.08), transparent 50%);
  pointer-events: none;
}

/* active 态 —— 饱满的液态玻璃 */
.nav-pill.active {
  background: rgba(255, 255, 255, 0.8);
  backdrop-filter: blur(14px) saturate(1.5);
  -webkit-backdrop-filter: blur(14px) saturate(1.5);
  border-color: rgba(255, 255, 255, 0.65);
  box-shadow:
    0 1px 1px rgba(255, 255, 255, 0.8) inset,
    0 2px 6px rgba(55, 42, 28, 0.1),
    0 10px 28px -10px rgba(139, 94, 60, 0.3),
    0 0 0 1px rgba(139, 94, 60, 0.08);
}

/* hover 态 —— 半透明预览胶囊 */
.nav-pill.hover {
  background: rgba(255, 255, 255, 0.42);
  backdrop-filter: blur(8px) saturate(1.1);
  -webkit-backdrop-filter: blur(8px) saturate(1.1);
  border-color: rgba(255, 255, 255, 0.35);
  box-shadow:
    0 1px 1px rgba(255, 255, 255, 0.4) inset,
    0 1px 3px rgba(55, 42, 28, 0.05),
    0 4px 12px -6px rgba(139, 94, 60, 0.15);
}

.nav-link {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 500;
  color: var(--ym-text-sub);
  padding: 8px 16px;
  cursor: pointer;
  letter-spacing: -0.01em;
  transition: color 0.25s cubic-bezier(0.22, 0.61, 0.36, 1),
    font-weight 0.2s cubic-bezier(0.22, 0.61, 0.36, 1);
  white-space: nowrap;
  z-index: 1;
  border-radius: 999px;
}

.nav-link:hover {
  color: var(--ym-text-main);
}

.nav-link.active {
  color: var(--ym-primary);
  font-weight: 600;
}

.nav-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  min-width: 200px;
  justify-content: flex-end;
}

.nav-search {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(139, 94, 60, 0.06);
  border: 1px solid transparent;
  padding: 7px 14px;
  border-radius: 999px;
  transition: 0.2s cubic-bezier(0.22, 0.61, 0.36, 1);
  min-width: 180px;

  &:hover {
    background: var(--ym-paper);
    border-color: var(--ym-border-faint);
    box-shadow: var(--sh-card, 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1));
  }

  .nav-search-input {
    border: 0;
    background: transparent;
    flex: 1;
    font-size: 13px;
    outline: none;
    color: var(--ym-text-main);
    min-width: 0;
    &::placeholder {
      color: var(--ym-text-light);
    }
  }

  .kbd {
    font-size: 10px;
    color: var(--ym-text-light);
    background: var(--ym-paper);
    border: 1px solid var(--ym-border-faint);
    padding: 1px 6px;
    border-radius: 5px;
  }
}

.icon-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ym-text-sub);
  cursor: pointer;
  transition: 0.2s cubic-bezier(0.22, 0.61, 0.36, 1);
  position: relative;
  background: transparent;
  border: 0;

  &:hover {
    background: rgba(139, 94, 60, 0.08);
    color: var(--ym-primary);
  }

}

.avatar-wrap {
  position: relative;
}

.avatar {
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--display);
  font-weight: 700;
  color: #fff;
  flex-shrink: 0;
  font-size: 13px;
  cursor: pointer;
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s;
  position: relative;
  border: 2px solid transparent;
  background: var(--ym-film);

  &:hover {
    transform: scale(1.06);
    box-shadow: 0 0 0 3px var(--ym-primary-light);
  }

  .online {
    position: absolute;
    right: -2px;
    bottom: -2px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #4cd964;
    border: 2px solid var(--ym-bg-soft);
  }
}

.dropdown {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: 280px;
  background: rgba(255, 253, 248, 0.85);
  backdrop-filter: saturate(1.8) blur(24px);
  -webkit-backdrop-filter: saturate(1.8) blur(24px);
  border: 1px solid var(--ym-border-faint);
  border-radius: 16px;
  box-shadow: 0 2px 4px rgba(55, 42, 28, 0.04), 0 20px 50px -12px rgba(75, 58, 39, 0.16);
  padding: 8px;
  opacity: 0;
  visibility: hidden;
  transform: translateY(-6px) scale(0.98);
  transform-origin: top right;
  transition: 0.25s cubic-bezier(0.22, 0.61, 0.36, 1);
  z-index: 60;

  &.open {
    opacity: 1;
    visibility: visible;
    transform: none;
  }
}

.dd-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 12px 14px;
  border-bottom: 1px solid var(--ym-border-faint);
  margin-bottom: 6px;

  .av {
    width: 42px;
    height: 42px;
    font-size: 15px;
  }

  .dd-name {
    font-size: 14px;
    font-weight: 600;
    display: block;
    color: var(--ym-text-main);
  }

  .dd-st {
    font-size: 10.5px;
    color: var(--ym-primary);
    background: var(--ym-primary-light);
    padding: 2px 8px;
    border-radius: 999px;
    display: inline-block;
    margin-top: 4px;
    font-weight: 600;
  }
}

.dd-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 13px;
  color: var(--ym-text-sub);
  cursor: pointer;
  transition: 0.15s;
  background: transparent;
  border: 0;
  text-align: left;

  &:hover {
    background: rgba(139, 94, 60, 0.08);
    color: var(--ym-text-main);
  }

  .ic {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    color: var(--ym-text-light);
  }

  &:hover .ic {
    color: var(--ym-primary);
  }

  .arr {
    margin-left: auto;
    color: var(--ym-text-light);
    font-size: 14px;
  }

  &.danger {
    color: #b85a4a;
    &:hover {
      background: rgba(184, 90, 74, 0.08);
      color: #a04838;
    }
    .ic {
      color: #b85a4a;
    }
  }
}

.dd-sep {
  height: 1px;
  background: var(--ym-border-faint);
  margin: 6px 4px;
}

@media (max-width: 900px) {
  .nav-search {
    display: none;
  }
  .nav-brand {
    min-width: auto;
  }
  .nav-right {
    min-width: auto;
  }
  .ym-topnav {
    padding: 0 16px;
  }
}

@media (max-width: 600px) {
  .brand-tx {
    display: none;
  }
  .nav-center {
    min-width: 0;
  }
  .nav-link {
    padding: 8px 10px;
    font-size: 13px;
  }
  .nav-right {
    gap: 4px;
  }
}

@media (prefers-reduced-motion: reduce) {
  * {
    transition: none !important;
    animation: none !important;
  }
}
</style>
