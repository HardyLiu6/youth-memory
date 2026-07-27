<template>
  <view v-if="accessState === 'active'" class="settings-page" :class="[themePresentation.classes, { 'reduce-motion': draft.reducedMotion }]" :data-theme="themePresentation.dataTheme">
    <nav class="topbar">
      <view class="brand"><text class="mark">档</text><text>青春档案馆</text></view>
      <view class="top-actions">
        <button class="link" @tap="goBack">返回</button>
        <button class="link" @tap="goDashboard">回主页</button>
      </view>
    </nav>

    <view class="settings-shell">
      <aside class="sidebar ym-scroll-y">
        <view class="identity">
          <view class="avatar">{{ avatarText }}</view>
          <view><text class="name">{{ displayName }}</text><text class="status">{{ accountStatus.label }}</text></view>
        </view>
        <button
          v-for="item in SETTINGS_SECTIONS"
          :key="item.key"
          class="nav-item"
          :class="{ active: activeSection === item.key }"
          @tap="activeSection = item.key"
        >
          <view class="nav-icon" :class="item.color" v-html="item.icon" />
          <view><text class="nav-title">{{ item.label }}</text><text class="nav-subtitle">{{ item.subtitle }}</text></view>
        </button>
      </aside>

      <main class="content">
        <view v-if="profileMod.loading.value" class="state-card">正在加载设置…</view>
        <view v-else-if="!profileMod.profile.value" class="state-card error">
          <text>{{ profileMod.error.value || '加载设置失败' }}</text>
          <button class="button secondary" @tap="loadSettings">重新加载</button>
        </view>

        <template v-else>
          <section v-if="activeSection === 'overview'" class="panel">
            <h1>账号概览</h1>
            <p>查看当前账号与个人资料状态。</p>
            <view class="account-row">
              <view class="avatar large">{{ avatarText }}</view>
              <view><text class="account-name">{{ displayName }}</text><text class="status">{{ accountStatus.detail }}</text></view>
              <button class="button secondary" @tap="goProfile">编辑资料</button>
            </view>
          </section>

          <section v-else-if="activeSection === 'visibility'" class="panel">
            <h1>同学录展示</h1>
            <p>关闭后，你的资料不会出现在同学录列表中。</p>
            <view class="setting-row">
              <view><text class="row-title">出现在同学录</text><text class="row-desc">此设置会立即保存到账号资料。</text></view>
              <button
                class="switch"
                :class="{ on: directoryVisible, disabled: profileMod.saving.value }"
                role="switch"
                :aria-checked="directoryVisible"
                :disabled="profileMod.saving.value"
                aria-label="出现在同学录"
                @tap="toggleDirectoryVisible"
              />
            </view>
            <text v-if="visibilityError" class="inline-error">{{ visibilityError }}</text>
          </section>

          <section v-else-if="activeSection === 'appearance'" class="panel">
            <h1>外观偏好</h1>
            <view class="setting-row">
              <view><text class="row-title">主题</text><text class="row-desc">选择适合你的页面外观。</text></view>
              <view class="segments">
                <button v-for="option in themeOptions" :key="option.value" class="segment" :class="{ on: draft.theme === option.value }" @tap="draft.theme = option.value">{{ option.label }}</button>
              </view>
            </view>
            <view class="setting-row">
              <view><text class="row-title">减少动效</text><text class="row-desc">减少页面切换和微交互动效。</text></view>
              <button
                class="switch"
                :class="{ on: draft.reducedMotion }"
                role="switch"
                :aria-checked="draft.reducedMotion"
                aria-label="减少动效"
                @tap="draft.reducedMotion = !draft.reducedMotion"
              />
            </view>
          </section>

          <section v-else class="panel danger-panel">
            <h1>账号操作</h1>
            <view class="setting-row">
              <view><text class="row-title">退出登录</text><text class="row-desc">清除当前设备上的登录状态。</text></view>
              <button class="button danger" @tap="logout">退出登录</button>
            </view>
            <view v-if="accountLifecycle.submitted.value" class="submitted-state">
              <text class="row-title">删除申请已提交</text>
              <text class="row-desc">你的资料已隐藏，当前账号已退出。</text>
              <text v-if="accountLifecycle.navigationError.value" class="inline-error">{{ accountLifecycle.navigationError.value }}</text>
              <button class="button secondary" @tap="accountLifecycle.returnHome">返回首页</button>
            </view>
            <view v-else class="setting-row">
              <view><text class="row-title">申请删除账号</text><text class="row-desc">提交后资料将立即隐藏，并退出当前账号。</text></view>
              <button
                class="button danger"
                :class="{ disabled: accountLifecycle.deleting.value }"
                :disabled="accountLifecycle.deleting.value"
                @tap="deleteAccount"
              >{{ accountLifecycle.deleting.value ? '提交中…' : '申请删除' }}</button>
            </view>
            <text v-if="accountLifecycle.error.value" class="inline-error">{{ accountLifecycle.error.value }}</text>
          </section>
        </template>
      </main>
    </view>
  </view>
  <YmPageAccessState v-else :state="accessState" @retry="retryPageAccess" />
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useProfile } from '@/modules/profile/use-profile'
import { useAuthStore } from '@/stores/auth'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import { ymConfirm, ymToast } from '@/modules/feedback/use-feedback'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useAccountLifecycle } from '@/modules/settings/account-lifecycle'
import { useDirectoryVisibility } from '@/modules/settings/directory-visibility'
import {
  SETTINGS_SECTIONS,
  loadSettingsDraft,
  resolveSettingsSection,
  saveSettingsDraft,
  getSettingsAccountStatus,
  getSettingsThemePresentation,
  type SettingsDraft,
  type SettingsSectionKey,
} from '@/modules/settings/use-settings'
import { navigateBackOrFallback, navigateToDashboard, navigateToProfile } from '@/utils/navigation'

const profileMod = useProfile()
const directorySetting = useDirectoryVisibility(profileMod)
const authStore = useAuthStore()
const {
  accessState,
  initialize: initializePageAccess,
  retry: retryPageAccess,
} = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: ymToast,
})
const draft = reactive<SettingsDraft>(loadSettingsDraft())
const activeSection = ref<SettingsSectionKey>('overview')
const directoryVisible = directorySetting.value
const visibilityError = directorySetting.error
const displayName = computed(() => profileMod.profile.value?.nickname?.trim() || profileMod.profile.value?.realName?.trim() || '同学')
const accountStatus = computed(() => getSettingsAccountStatus(authStore.account?.accountStatus))
const avatarText = computed(() => displayName.value.charAt(0) || '同')
const themePresentation = computed(() => getSettingsThemePresentation(draft.theme))
const themeOptions: Array<{ label: string; value: SettingsDraft['theme'] }> = [
  { label: '浅色', value: 'light' }, { label: '深色', value: 'dark' }, { label: '跟随系统', value: 'system' },
]

function showConfirm(step: 1 | 2): Promise<boolean> {
  return ymConfirm({
    title: step === 1 ? '申请删除账号' : '第二次确认',
    content: step === 1 ? '确定要申请删除当前账号吗？' : '继续后将立即隐藏资料并退出当前账号。',
    confirmText: step === 1 ? '继续' : '确认删除',
    tone: 'danger',
  })
}

function reLaunchHome(options: { url: string }): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      uni.reLaunch({ ...options, success: () => resolve(), fail: reject })
    } catch (error) {
      reject(error)
    }
  })
}

const accountLifecycle = useAccountLifecycle({ confirm: showConfirm, reLaunch: reLaunchHome })

watch(draft, () => saveSettingsDraft(draft), { deep: true })

async function loadSettings() {
  await directorySetting.load()
}

async function toggleDirectoryVisible() {
  await directorySetting.toggle()
}

async function logout() {
  const confirmed = await ymConfirm({
    title: '退出登录',
    content: '确定退出当前账号吗？',
    confirmText: '退出登录',
  })
  if (!confirmed) return
  authStore.logout()
  uni.reLaunch({ url: '/pages/index/index' })
}

async function deleteAccount() { await accountLifecycle.requestDeletion() }
function goBack() { navigateBackOrFallback('/pages/profile/index') }
function goDashboard() { navigateToDashboard() }
function goProfile() { navigateToProfile('info') }

onMounted(async () => {
  const pages = getCurrentPages()
  const page = pages[pages.length - 1] as { options?: Record<string, unknown> } | undefined
  activeSection.value = resolveSettingsSection(page?.options?.section)
  await initializePageAccess(loadSettings)
})
</script>

<style lang="scss" scoped>
.settings-page {
  --settings-bg: #f4efe7;
  --settings-paper: #fffdf8;
  --settings-text: #2f2a25;
  --settings-subtle: #8a8178;
  --settings-border: #ebe2d7;
  --settings-soft: #f4e8d8;
  --settings-control: #f4efe7;
  --settings-switch: #ddd4ca;
  --settings-shadow: 0 10px 30px rgba(55, 42, 28, .06);
  min-height: 100vh;
  color: var(--settings-text);
  background: var(--settings-bg);
}
.settings-page[data-theme='dark'] {
  --settings-bg: #17130f;
  --settings-paper: #241f1a;
  --settings-text: #f2ece2;
  --settings-subtle: #b7aa9a;
  --settings-border: #40372e;
  --settings-soft: #382d23;
  --settings-control: #302820;
  --settings-switch: #554a40;
  --settings-shadow: 0 10px 30px rgba(0, 0, 0, .28);
}
@media (prefers-color-scheme: dark) {
  .settings-page[data-theme='system'] {
    --settings-bg: #17130f;
    --settings-paper: #241f1a;
    --settings-text: #f2ece2;
    --settings-subtle: #b7aa9a;
    --settings-border: #40372e;
    --settings-soft: #382d23;
    --settings-control: #302820;
    --settings-switch: #554a40;
    --settings-shadow: 0 10px 30px rgba(0, 0, 0, .28);
  }
}
.topbar { height: 62px; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; background: var(--settings-paper); border-bottom: 1px solid var(--settings-border); }
.brand, .top-actions, .identity, .account-row, .setting-row { display: flex; align-items: center; }
.brand { gap: 9px; font-family: serif; font-weight: 700; }.mark { width: 28px; height: 28px; display: grid; place-items: center; color: white; background: #8b5e3c; border-radius: 8px; }
.top-actions { gap: 16px; }.link { margin: 0; padding: 4px; border: 0; color: var(--settings-subtle); background: transparent; font-size: 13px; line-height: 1.4; }
.settings-shell { max-width: 1120px; margin: 0 auto; padding: 24px; display: grid; grid-template-columns: 260px 1fr; gap: 20px; }
.sidebar, .panel, .state-card { background: var(--settings-paper); border: 1px solid var(--settings-border); border-radius: 18px; box-shadow: var(--settings-shadow); }
.sidebar { padding: 16px; align-self: start; }.identity { gap: 12px; padding: 4px 4px 16px; border-bottom: 1px solid var(--settings-border); }
.avatar { width: 42px; height: 42px; display: grid; place-items: center; border-radius: 50%; color: white; background: #8b5e3c; }.avatar.large { width: 54px; height: 54px; font-size: 20px; }
.name, .account-name, .status, .nav-title, .nav-subtitle, .row-title, .row-desc { display: block; }.name, .account-name { font-weight: 700; }.status, .nav-subtitle, .row-desc { margin-top: 3px; color: var(--settings-subtle); font-size: 12px; }
.nav-item { width: 100%; display: flex; gap: 11px; padding: 11px; margin-top: 6px; border: 0; border-radius: 12px; color: inherit; background: transparent; text-align: left; line-height: normal; }.nav-item.active { background: var(--settings-soft); }.nav-icon { width: 30px; height: 30px; display: grid; place-items: center; flex-shrink: 0; color: white; background: #8b5e3c; border-radius: 9px; }.nav-icon :deep(svg) { width: 15px; }
.content { min-width: 0; }.panel, .state-card { padding: 24px; }.panel h1 { margin: 0; font: 700 24px serif; }.panel > p { color: var(--settings-subtle); }.account-row { gap: 14px; margin-top: 22px; }.account-row .button { margin-left: auto; }
.setting-row { justify-content: space-between; gap: 24px; padding: 20px 0; border-bottom: 1px dashed var(--settings-border); }.setting-row:last-of-type { border-bottom: 0; }.row-title { font-weight: 650; }
.switch { width: 42px; height: 24px; min-height: 24px; margin: 0; padding: 0; position: relative; flex-shrink: 0; border: 0; border-radius: 999px; background: var(--settings-switch); }.switch::after { content: ''; position: absolute; width: 18px; height: 18px; left: 3px; top: 3px; border-radius: 50%; background: white; transition: .2s; }.switch.on { background: #6f8b68; }.switch.on::after { left: 21px; }.disabled { opacity: .55; pointer-events: none; }
.segments { display: flex; padding: 3px; border-radius: 10px; background: var(--settings-control); }.segment { margin: 0; padding: 7px 11px; border: 0; border-radius: 8px; color: inherit; background: transparent; font-size: 12px; line-height: normal; }.segment.on { color: #8b5e3c; background: var(--settings-paper); }
.button { border: 0; border-radius: 10px; padding: 9px 14px; font-size: 13px; }.button::after, .link::after, .nav-item::after, .switch::after, .segment::after { border: 0; }.button.secondary { color: var(--settings-subtle); background: var(--settings-control); }.button.danger { color: #d86a58; background: rgba(180,74,58,.12); }
.inline-error, .state-card.error { color: #b44a3a; }.state-card { text-align: center; }.state-card .button { margin: 16px auto 0; }.danger-panel { border-color: rgba(180,74,58,.24); }
.reduce-motion * { transition: none !important; animation: none !important; }
@media (max-width: 760px) { .settings-shell { display: block; padding: 12px; }.sidebar { display: flex; overflow-x: auto; gap: 6px; margin-bottom: 12px; }.identity { display: none; }.nav-item { flex-shrink: 0; }.nav-subtitle { display: none; }.setting-row { align-items: flex-start; }.segments { flex-wrap: wrap; } }
</style>
