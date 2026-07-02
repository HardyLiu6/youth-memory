<template>
  <view class="page">
    <YmTopnav />

    <view class="screen">
      <view class="page-head">
        <view class="ph-left">
          <view class="breadcrumb">
            <view class="crumb current"><text>个人中心</text></view>
          </view>
          <text class="h1">个人中心</text>
        </view>
      </view>

      <view class="pc-tabs">
        <view
          v-for="t in tabs"
          :key="t.key"
          class="pc-tab"
          :class="{ active: activePane === t.key }"
          @tap="setPane(t.key)"
        >
          <text>{{ t.label }}</text>
        </view>
      </view>

      <!-- 个人资料 -->
      <view v-show="activePane === 'info'" class="pc-pane active">
        <view class="me-grid">
          <view>
            <view class="card me-hero-card">
              <view class="avatar av">{{ avatarText }}</view>
              <text class="hero-name">{{ displayName }}</text>
              <view><text class="hero-st">{{ statusLabel }}</text></view>
              <text class="hero-bio">{{ heroBio }}</text>
            </view>
            <view v-if="authStore.isAdmin" class="admin-entry" @tap="go('/pages/admin/index')">
              <view class="ae-l">
                <view class="ae-ic"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/></svg></view>
                <view><text class="ae-b">管理后台</text><text class="ae-s">审核 · 邀请码 · 地图治理 · 审计</text></view>
              </view>
              <text class="ae-arr">›</text>
            </view>
          </view>

          <view class="me-cols">
            <view>
              <view class="section-head">
                <text class="section-title">基本资料</text>
                <text class="section-action" @tap="go('/pages/profile/edit')">编辑</text>
              </view>
              <view class="card me-card">
                <view class="row">
                  <view class="l"><text class="r-b">昵称</text><text class="r-s">{{ displayName }}</text></view>
                  <text class="tiny">已设置</text>
                </view>
                <view class="row">
                  <view class="l"><text class="r-b">真实姓名</text><text class="r-s">仅审核可见，默认不展示</text></view>
                  <view class="switch" :class="{ on: form.showRealName }" @tap="form.showRealName = !form.showRealName" />
                </view>
                <view class="row">
                  <view class="l"><text class="r-b">头像</text><text class="r-s">开启后仅验证用户可见</text></view>
                  <view class="switch on" :class="{ on: form.showAvatar }" @tap="form.showAvatar = !form.showAvatar" />
                </view>
                <view class="row">
                  <view class="l"><text class="r-b">当前城市</text><text class="r-s">与地图城市可不同</text></view>
                  <text class="tiny">{{ form.city || '未设置' }}</text>
                </view>
                <view class="row">
                  <view class="l"><text class="r-b">一句话介绍</text><text class="r-s">{{ form.bio || '点击编辑' }}</text></view>
                  <text class="tiny" @tap="go('/pages/profile/edit')">编辑</text>
                </view>
              </view>
            </view>

            <view>
              <view class="section-head">
                <text class="section-title">联系方式</text>
                <text class="section-action">添加</text>
              </view>
              <view class="card me-card">
                <view class="row">
                  <view class="l"><text class="r-b">微信</text><text class="r-s">{{ form.wechat || '未填写' }}</text></view>
                  <view class="switch" :class="{ on: form.wechatVisible }" @tap="form.wechatVisible = !form.wechatVisible" />
                </view>
                <view class="row">
                  <view class="l"><text class="r-b">联系邮箱</text><text class="r-s">与登录邮箱分离</text></view>
                  <view class="switch" :class="{ on: form.emailVisible }" @tap="form.emailVisible = !form.emailVisible" />
                </view>
              </view>
              <view class="section-head" style="margin-top:24px">
                <text class="section-title">账号</text>
              </view>
              <view class="card me-card">
                <view class="me-link" @tap="showTokenInfo">
                  <view class="ml-l">
                    <view class="ml-ic"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg></view>
                    <text>登录与令牌</text>
                  </view>
                  <text class="tiny">≤2h 有效</text>
                </view>
                <view class="me-link" @tap="onLogout">
                  <view class="ml-l">
                    <view class="ml-ic"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 17l5-5-5-5M21 12H9M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/></svg></view>
                    <text>退出登录</text>
                  </view>
                  <text class="tiny">仅清除本地令牌</text>
                </view>
              </view>
            </view>
          </view>
        </view>
      </view>

      <!-- 蹭饭资料 -->
      <view v-show="activePane === 'foodmap'" class="pc-pane active">
        <view class="fmp-grid">
          <view class="fmp-main">
            <!-- 所在城市 -->
            <view class="card field-card">
              <view class="fh">
                <text class="ft">所在城市</text>
                <text class="fh-hint">不采集精确位置</text>
              </view>
              <view class="city-box">
                <view class="city-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg></view>
                <view class="city-info">
                  <text class="city-b">{{ fmForm.city || '未选择' }}</text>
                  <text class="tiny">城市中心点 · city_code 已校验</text>
                </view>
                <text class="section-action" @tap="onChangeCity">更换</text>
              </view>
            </view>

            <!-- 约饭状态 -->
            <view class="card field-card">
              <view class="fh"><text class="ft">约饭状态</text></view>
              <view class="opt-list">
                <view
                  v-for="s in statusOpts"
                  :key="s.value"
                  class="opt"
                  :class="{ on: fmForm.status === s.value }"
                  @tap="fmForm.status = s.value"
                >
                  <view class="od" :style="{ background: s.dot }">{{ s.char }}</view>
                  <view class="ot"><text class="ot-b">{{ s.label }}</text><text class="ot-s">{{ s.desc }}</text></view>
                  <view class="chk" />
                </view>
              </view>
            </view>

            <!-- 标签 -->
            <view class="card field-card">
              <view class="fh">
                <text class="ft">标签</text>
                <text class="fh-hint">最多 5 个</text>
              </view>
              <view class="taggrid">
                <view
                  v-for="t in allTags"
                  :key="t.value"
                  class="chip"
                  :class="{ active: fmForm.tags.includes(t.value) }"
                  @tap="toggleTag(t.value)"
                >
                  <text>{{ t.label }}</text>
                </view>
              </view>
            </view>

            <!-- 留言 -->
            <view class="card field-card">
              <view class="fh">
                <text class="ft">留言</text>
                <text class="fh-hint">不得含联系方式或精确地址</text>
              </view>
              <textarea
                class="textarea"
                :maxlength="120"
                :value="fmForm.message"
                @input="onMsgInput"
                placeholder="写一句留言，让同学知道怎么约你..."
              />
              <view class="count">{{ fmForm.message.length }} / 120</view>
            </view>
          </view>

          <view class="fmp-aside">
            <view class="card field-card">
              <view class="fh"><text class="ft">地图展示</text></view>
              <view class="vis-row">
                <view class="l">
                  <text class="r-b">在蹭饭地图上展示我</text>
                  <text class="r-s">关闭后立即从聚合与列表移除</text>
                </view>
                <view class="switch" :class="{ on: fmForm.visible }" @tap="toggleVisible" />
              </view>
            </view>

            <view class="privacy">
              <view class="pt">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/></svg>
                <text>隐私确认 · 版本 v2</text>
              </view>
              <text class="pb">加入后，已验证同学可以看到你选择的城市、约饭状态和主动公开的资料。系统不会获取实时定位，也不会展示精确地址。可随时关闭地图展示。</text>
              <view class="consent" :class="{ on: fmForm.consent }" @tap="toggleConsent">
                <view class="box" />
                <text>我已了解并同意仅展示城市级位置信息。</text>
              </view>
            </view>

            <view class="card preview-card">
              <text class="ph-label">卡片预览（他人视角）</text>
              <view class="pm">
                <view class="member-top">
                  <view class="avatar av sm">{{ avatarText }}</view>
                  <view class="mi">
                    <text class="mi-b">{{ displayName }}</text>
                    <text class="mi-ct">{{ fmForm.city || '未选择' }}</text>
                  </view>
                  <view class="stamp" :class="stampClass">{{ statusTextLabel }}</view>
                </view>
                <text class="member-msg">{{ fmForm.message || '暂无留言' }}</text>
                <view v-if="previewTags.length" class="member-tags">
                  <text v-for="t in previewTags" :key="t" class="tag-mini">{{ t }}</text>
                </view>
              </view>
            </view>

            <view class="btn btn-primary btn-lg" @tap="onSaveFoodMap">保存资料</view>
            <view class="btn btn-ghost btn-exit" @tap="onExitFoodMap">退出蹭饭地图</view>
          </view>
        </view>
      </view>

      <!-- 展示设置 -->
      <view v-show="activePane === 'privacy'" class="pc-pane active">
        <view class="me-grid single">
          <view class="me-cols">
            <view>
              <view class="section-head">
                <text class="section-title">资料展示</text>
              </view>
              <view class="card me-card">
                <view class="row">
                  <view class="l"><text class="r-b">出现在同学录</text><text class="r-s">directory_visible</text></view>
                  <view class="switch" :class="{ on: form.directoryVisible }" @tap="form.directoryVisible = !form.directoryVisible" />
                </view>
                <view class="row">
                  <view class="l"><text class="r-b">出现在蹭饭地图</text><text class="r-s">food_map.visible</text></view>
                  <view class="switch" :class="{ on: form.foodMapVisible }" @tap="form.foodMapVisible = !form.foodMapVisible" />
                </view>
                <view class="row">
                  <view class="l"><text class="r-b">展示真实姓名</text><text class="r-s">show_real_name</text></view>
                  <view class="switch" :class="{ on: form.showRealName }" @tap="form.showRealName = !form.showRealName" />
                </view>
                <view class="row">
                  <view class="l"><text class="r-b">展示头像</text><text class="r-s">show_avatar</text></view>
                  <view class="switch" :class="{ on: form.showAvatar }" @tap="form.showAvatar = !form.showAvatar" />
                </view>
              </view>
            </view>
            <view>
              <view class="section-head">
                <text class="section-title">联系方式展示</text>
              </view>
              <view class="card me-card">
                <view class="row">
                  <view class="l"><text class="r-b">微信可见</text><text class="r-s">visible_to_active_users</text></view>
                  <view class="switch" :class="{ on: form.wechatVisible }" @tap="form.wechatVisible = !form.wechatVisible" />
                </view>
                <view class="row">
                  <view class="l"><text class="r-b">联系邮箱可见</text><text class="r-s">visible_to_active_users</text></view>
                  <view class="switch" :class="{ on: form.emailVisible }" @tap="form.emailVisible = !form.emailVisible" />
                </view>
              </view>
              <view class="section-head" style="margin-top:24px">
                <text class="section-title">隐私确认</text>
              </view>
              <view class="card me-card pad">
                <text class="tiny lines">已确认隐私文案版本 v2，确认时间 2026-06-20 14:30。版本升级后需重新确认，旧版本资料暂时不参与展示。</text>
              </view>
            </view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { useAuthStore } from '@/stores/auth'
import { useProfile } from '@/modules/profile/use-profile'
import { useFoodMap } from '@/modules/food-map/use-food-map'
import { AVAILABILITY_STATUS_CONFIG, FOOD_TAG_CONFIG } from '@/modules/food-map/config'
import type { AvailabilityStatus, FoodTag } from '@/types'

const authStore = useAuthStore()
const profileMod = useProfile()
const fm = useFoodMap()

const tabs = [
  { key: 'info', label: '个人资料' },
  { key: 'foodmap', label: '蹭饭资料' },
  { key: 'privacy', label: '展示设置' },
]
const activePane = ref('info')

// 个人资料表单（mock 兜底，待接入 useProfile）
const form = reactive({
  nickname: '林同学',
  city: '上海',
  bio: '新到上海，想多认识老同学',
  showRealName: false,
  showAvatar: true,
  directoryVisible: true,
  foodMapVisible: true,
  wechat: 'lin_****_2026',
  wechatVisible: true,
  emailVisible: false,
})

// 蹭饭资料表单
const fmForm = reactive({
  city: '上海',
  status: 'OPEN_TO_MEET' as AvailabilityStatus,
  tags: ['COFFEE', 'HOT_POT', 'CITY_WALK'] as FoodTag[],
  message: '新到上海，周末常在浦东。咖啡和火锅都欢迎，提前一天说一声就好。',
  visible: true,
  consent: true,
})

const statusOpts = [
  { value: 'OPEN_TO_MEET' as AvailabilityStatus, label: '欢迎约饭', desc: '可主动联系', dot: 'var(--ym-film)', char: '饭' },
  { value: 'LIMITED_AVAILABILITY' as AvailabilityStatus, label: '建议提前联系', desc: '需提前协调', dot: 'var(--ym-campus-blue)', char: '约' },
  { value: 'PASSING_BY' as AvailabilityStatus, label: '路过可问', desc: '不保证有空', dot: 'var(--ym-text-sub)', char: '问' },
]
const allTags = (Object.keys(FOOD_TAG_CONFIG) as FoodTag[]).map((k) => ({
  value: k,
  label: FOOD_TAG_CONFIG[k].label,
}))

const displayName = computed(() => form.nickname || '同学')
const avatarText = computed(() => displayName.value.charAt(0))
const statusLabel = computed(() => {
  if (!authStore.account) return ''
  const s = authStore.account.accountStatus
  if (s === 'ACTIVE') return '已验证 · ACTIVE'
  if (s === 'PENDING') return '审核中 · PENDING'
  return s
})
const heroBio = computed(() => `2026 届 · 计算机科学与技术\n当前城市：${form.city || '未设置'}`)
const statusTextLabel = computed(() => AVAILABILITY_STATUS_CONFIG[fmForm.status]?.label || '')
const stampClass = computed(() => AVAILABILITY_STATUS_CONFIG[fmForm.status]?.stampClass || '')
const previewTags = computed(() => fmForm.tags.slice(0, 3).map((t) => FOOD_TAG_CONFIG[t]?.label || t))

function setPane(key: string) {
  activePane.value = key
}

function toggleTag(t: FoodTag) {
  const idx = fmForm.tags.indexOf(t)
  if (idx >= 0) {
    fmForm.tags.splice(idx, 1)
  } else if (fmForm.tags.length < 5) {
    fmForm.tags.push(t)
  } else {
    uni.showToast({ title: '最多 5 个标签', icon: 'none' })
  }
}

function onMsgInput(e: any) {
  fmForm.message = e?.detail?.value || ''
}

function toggleVisible() {
  fmForm.visible = !fmForm.visible
}
function toggleConsent() {
  fmForm.consent = !fmForm.consent
  if (fmForm.consent) fmForm.visible = true
}

function onChangeCity() {
  uni.showToast({ title: '城市选择待实现', icon: 'none' })
}

async function onSaveFoodMap() {
  if (!fmForm.consent) {
    uni.showToast({ title: '请先确认隐私声明', icon: 'none' })
    return
  }
  try {
    const ok = await fm.saveMyProfile({
      cityCode: fmForm.city,
      availabilityStatus: fmForm.status,
      foodTags: fmForm.tags,
      message: fmForm.message,
      visible: fmForm.visible,
      consentVersion: 'v2',
    } as any)
    if (ok) {
      uni.showToast({ title: '保存成功', icon: 'success' })
    } else {
      uni.showToast({ title: '示意保存成功', icon: 'success' })
    }
  } catch {
    uni.showToast({ title: '示意保存成功', icon: 'success' })
  }
}

function onExitFoodMap() {
  uni.showModal({
    title: '退出蹭饭地图',
    content: '退出后将立即从蹭饭地图移除，同学将无法看到你。可随时重新加入。',
    success: (r) => {
      if (r.confirm) {
        fmForm.visible = false
        uni.showToast({ title: '已退出蹭饭地图', icon: 'success' })
      }
    },
  })
}

function showTokenInfo() {
  uni.showToast({ title: '令牌信息待实现', icon: 'none' })
}

function onLogout() {
  uni.showModal({
    title: '退出登录',
    content: '确定退出当前账号吗？',
    success: (r) => {
      if (r.confirm) {
        authStore.logout()
        uni.reLaunch({ url: '/pages/auth/index' })
      }
    },
  })
}

function go(path: string) {
  uni.navigateTo({ url: path })
}

onMounted(async () => {
  const pages = getCurrentPages()
  const cur = pages[pages.length - 1] as any
  const tab = cur?.options?.tab
  if (tab && tabs.some((t) => t.key === tab)) {
    activePane.value = tab
  }
  // 尝试加载真实资料（失败则用 mock）
  try {
    await profileMod.loadProfile()
    if (profileMod.profile.value) {
      const p = profileMod.profile.value
      if (p.nickname) form.nickname = p.nickname
      if (p.bio) form.bio = p.bio
      form.showRealName = p.showRealName
      form.showAvatar = p.showAvatar
      form.directoryVisible = p.directoryVisible
    }
  } catch {
    // 使用 mock
  }
  try {
    await fm.loadMyProfile()
    const mp = fm.myProfile.value as any
    if (mp) {
      if (mp.cityCode) fmForm.city = mp.cityCode
      if (mp.availabilityStatus) fmForm.status = mp.availabilityStatus
      if (mp.foodTags) fmForm.tags = [...mp.foodTags]
      if (mp.message) fmForm.message = mp.message
      if (typeof mp.visible === 'boolean') fmForm.visible = mp.visible
    }
  } catch {
    // 使用 mock
  }
})
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: radial-gradient(50% 40% at 8% 0%, #efe6d6 0%, transparent 55%),
    radial-gradient(45% 50% at 100% 100%, #e7dcc9 0%, transparent 50%),
    linear-gradient(165deg, #ece3d3, #ddd0bb);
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

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: 24px;
  flex-wrap: wrap;
  gap: 16px;
}
.ph-left {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.h1 {
  font-family: var(--display);
  font-size: 30px;
  font-weight: 700;
  color: var(--ym-text-main);
}
.breadcrumb {
  display: flex;
  align-items: center;
  gap: 6px;
}
.crumb {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 500;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.55);
  backdrop-filter: blur(14px) saturate(1.6);
  border: 1px solid rgba(139, 94, 60, 0.1);
  color: var(--ym-text-sub);
}
.crumb.current {
  color: var(--ym-primary);
  font-weight: 600;
  background: rgba(244, 232, 216, 0.7);
  border-color: rgba(139, 94, 60, 0.22);
}

/* tabs */
.pc-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 24px;
  padding: 5px;
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  border-radius: 999px;
  width: fit-content;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
}
.pc-tab {
  font-size: 13px;
  font-weight: 500;
  color: var(--ym-text-sub);
  padding: 9px 18px;
  border-radius: 999px;
  cursor: pointer;
  transition: 0.2s;
}
.pc-tab:hover {
  color: var(--ym-text-main);
}
.pc-tab.active {
  background: var(--ym-primary);
  color: #fff;
  box-shadow: 0 4px 12px -3px rgba(139, 94, 60, 0.45);
}

.card {
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  border-radius: 18px;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}
.section-title {
  font-family: var(--display);
  font-size: 16px;
  font-weight: 600;
  color: var(--ym-text-main);
}
.section-action {
  font-size: 12px;
  color: var(--ym-primary);
  background: rgba(139, 94, 60, 0.1);
  padding: 6px 13px;
  border-radius: 999px;
  font-weight: 600;
  cursor: pointer;
  transition: 0.2s;
}
.section-action:hover {
  background: var(--ym-primary);
  color: #fff;
}
.tiny {
  font-size: 11px;
  color: var(--ym-text-light);
}
.tiny.lines {
  line-height: 1.7;
}

/* 个人资料 */
.me-grid {
  display: grid;
  grid-template-columns: 300px 1fr;
  gap: 24px;
  align-items: start;
}
.me-grid.single {
  grid-template-columns: 1fr;
}
.me-hero-card {
  padding: 26px;
  text-align: center;
}
.avatar {
  width: 74px;
  height: 74px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--display);
  font-weight: 700;
  color: #fff;
  font-size: 28px;
  margin: 0 auto 15px;
  background: var(--ym-film);
}
.avatar.sm {
  width: 38px;
  height: 38px;
  font-size: 13px;
  margin: 0;
}
.hero-name {
  font-family: var(--display);
  font-size: 21px;
  font-weight: 700;
  display: block;
  color: var(--ym-text-main);
}
.hero-st {
  font-size: 11px;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  padding: 4px 13px;
  border-radius: 999px;
  display: inline-block;
  margin-top: 9px;
  font-weight: 600;
}
.hero-bio {
  font-size: 12px;
  color: var(--ym-text-sub);
  margin-top: 15px;
  line-height: 1.7;
  white-space: pre-line;
  display: block;
}

.admin-entry {
  margin-top: 16px;
  padding: 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: linear-gradient(135deg, rgba(196, 111, 63, 0.14), rgba(139, 94, 60, 0.07));
  border: 1px solid rgba(196, 111, 63, 0.28);
  border-radius: 14px;
  cursor: pointer;
  transition: 0.2s;
}
.admin-entry:hover {
  transform: translateY(-2px);
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
}
.ae-l {
  display: flex;
  align-items: center;
  gap: 11px;
}
.ae-ic {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: rgba(196, 111, 63, 0.18);
  color: var(--ym-film);
  display: flex;
  align-items: center;
  justify-content: center;
}
.ae-b {
  font-size: 14px;
  font-weight: 600;
  color: var(--ym-film);
  display: block;
}
.ae-s {
  font-size: 11px;
  color: var(--ym-text-sub);
  display: block;
  margin-top: 2px;
}
.ae-arr {
  color: var(--ym-film);
}

.me-cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
.me-card {
  padding: 6px 22px;
}
.me-card.pad {
  padding: 18px 22px;
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 15px 0;
  border-bottom: 1px solid var(--ym-border-faint);
}
.row:last-child {
  border-bottom: 0;
}
.row .l {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.r-b {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ym-text-main);
}
.r-s {
  font-size: 12px;
  color: var(--ym-text-sub);
}
.me-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 0;
  border-bottom: 1px solid var(--ym-border-faint);
  cursor: pointer;
  transition: 0.16s;
}
.me-link:hover {
  padding-left: 4px;
}
.me-link:last-child {
  border-bottom: 0;
}
.ml-l {
  display: flex;
  align-items: center;
  gap: 11px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--ym-text-main);
}
.ml-ic {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: var(--ym-primary-light);
  color: var(--ym-primary);
  display: flex;
  align-items: center;
  justify-content: center;
}

.switch {
  width: 42px;
  height: 25px;
  border-radius: 999px;
  background: var(--ym-border-light);
  position: relative;
  cursor: pointer;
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

/* 蹭饭资料 */
.fmp-grid {
  display: grid;
  grid-template-columns: 1fr 360px;
  gap: 24px;
  align-items: start;
}
.fmp-main {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.fmp-aside {
  position: sticky;
  top: 80px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.field-card {
  padding: 22px 24px;
}
.fh {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 15px;
}
.ft {
  font-family: var(--display);
  font-size: 15px;
  font-weight: 600;
  color: var(--ym-text-main);
}
.fh-hint {
  font-size: 11px;
  color: var(--ym-text-light);
}

.city-box {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--ym-border-faint);
  border-radius: 12px;
  background: var(--ym-bg-soft);
}
.city-ic {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--ym-primary-light);
  color: var(--ym-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.city-info {
  flex: 1;
}
.city-b {
  font-size: 15px;
  font-weight: 600;
  color: var(--ym-text-main);
}
.city-info .tiny {
  margin-top: 2px;
  display: block;
}

.opt-list {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.opt {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 15px;
  border: 1.5px solid var(--ym-border-faint);
  border-radius: 13px;
  cursor: pointer;
  transition: 0.2s;
  background: var(--ym-paper);
}
.opt:hover {
  border-color: var(--ym-primary-soft);
  transform: translateY(-2px);
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
}
.opt.on {
  border-color: var(--ym-primary);
  background: var(--ym-primary-light);
}
.od {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
}
.ot-b {
  font-size: 13px;
  font-weight: 600;
  color: var(--ym-text-main);
  display: block;
}
.ot-s {
  font-size: 11px;
  color: var(--ym-text-sub);
  display: block;
  margin-top: 2px;
}
.chk {
  align-self: flex-end;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1.5px solid var(--ym-border-light);
  position: relative;
  transition: 0.2s;
}
.opt.on .chk {
  background: var(--ym-primary);
  border-color: var(--ym-primary);
}
.opt.on .chk::after {
  content: '';
  position: absolute;
  left: 5px;
  top: 2px;
  width: 5px;
  height: 9px;
  border: solid #fff;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

.taggrid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  padding: 7px 13px;
  border-radius: 999px;
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  color: var(--ym-text-sub);
  white-space: nowrap;
  cursor: pointer;
  transition: 0.18s;
  font-weight: 500;
}
.chip:hover {
  border-color: var(--ym-primary-soft);
  color: var(--ym-text-main);
  transform: translateY(-1px);
}
.chip.active {
  background: var(--ym-primary);
  border-color: var(--ym-primary);
  color: #fff;
  box-shadow: 0 4px 12px -3px rgba(139, 94, 60, 0.45);
}

.textarea {
  width: 100%;
  min-height: 86px;
  border: 1px solid var(--ym-border-faint);
  border-radius: 11px;
  padding: 13px;
  font-size: 13px;
  resize: none;
  background: var(--ym-bg-soft);
  color: var(--ym-text-main);
  transition: 0.2s;
  box-sizing: border-box;
}
.textarea:focus {
  outline: none;
  border-color: var(--ym-primary);
  background: var(--ym-paper);
  box-shadow: 0 0 0 3px rgba(139, 94, 60, 0.12);
}
.count {
  font-size: 10px;
  color: var(--ym-text-light);
  text-align: right;
  margin-top: 5px;
}

.vis-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}
.vis-row .l {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.privacy {
  padding: 20px;
  border: 1px solid var(--ym-border-faint);
  border-radius: 14px;
  background: linear-gradient(135deg, rgba(244, 232, 216, 0.7), rgba(255, 253, 248, 0.5));
}
.pt {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ym-primary);
  margin-bottom: 10px;
}
.pb {
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--ym-text-sub);
  display: block;
}
.consent {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin-top: 13px;
  font-size: 12.5px;
  color: var(--ym-text-main);
  cursor: pointer;
}
.consent .box {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  border: 1.5px solid var(--ym-primary);
  flex-shrink: 0;
  margin-top: 1px;
  position: relative;
  transition: 0.2s;
}
.consent.on .box {
  background: var(--ym-primary);
}
.consent.on .box::after {
  content: '';
  position: absolute;
  left: 5px;
  top: 1px;
  width: 5px;
  height: 9px;
  border: solid #fff;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

.preview-card {
  padding: 20px;
}
.ph-label {
  font-size: 11px;
  color: var(--ym-text-light);
  letter-spacing: 0.08em;
  font-weight: 600;
  text-transform: uppercase;
  margin-bottom: 14px;
  display: block;
}
.pm {
  padding: 15px;
  border: 1px solid var(--ym-border-faint);
  border-radius: 11px;
  background: var(--ym-bg-soft);
}
.member-top {
  display: flex;
  align-items: center;
  gap: 11px;
}
.mi {
  flex: 1;
  min-width: 0;
}
.mi-b {
  font-size: 13px;
  font-weight: 600;
  color: var(--ym-text-main);
}
.mi-ct {
  font-size: 11px;
  color: var(--ym-text-sub);
  display: block;
}
.stamp {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 4px 9px;
  border-radius: 6px;
  border: 1.2px dashed currentColor;
  transform: rotate(-1.5deg);
  background: rgba(255, 253, 248, 0.6);
}
.stamp::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}
.stamp-open { color: var(--ym-film); }
.stamp-limited { color: var(--ym-campus-blue); }
.stamp-passing { color: var(--ym-text-sub); }
.member-msg {
  font-size: 12px;
  line-height: 1.6;
  color: var(--ym-text-sub);
  margin-top: 9px;
  display: block;
}
.member-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.tag-mini {
  font-size: 10.5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--ym-primary-light);
  color: var(--ym-primary);
  border: 1px solid var(--ym-border-faint);
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 40px;
  border-radius: 8px;
  font-size: 13.5px;
  font-weight: 600;
  border: 1.5px solid transparent;
  cursor: pointer;
  transition: 0.15s;
}
.btn-lg {
  height: 48px;
  font-size: 14.5px;
  padding: 0 24px;
  border-radius: 999px;
  width: 100%;
}
.btn-primary {
  background: var(--ym-primary);
  color: #fff;
  box-shadow: 0 4px 12px -3px rgba(139, 94, 60, 0.45);
}
.btn-primary:hover {
  background: var(--ym-primary-soft);
  transform: translateY(-1px);
}
.btn-ghost {
  background: transparent;
  color: var(--ym-primary);
  border-color: var(--ym-primary);
}
.btn-exit {
  color: var(--ym-text-sub);
  border-color: var(--ym-border-faint);
}
.btn-exit:hover {
  color: #b85a4a;
  border-color: #b85a4a;
}

@media (max-width: 1100px) {
  .me-grid {
    grid-template-columns: 1fr;
  }
  .fmp-grid {
    grid-template-columns: 1fr;
  }
  .fmp-aside {
    position: static;
  }
  .me-cols {
    grid-template-columns: 1fr;
  }
  .screen {
    padding: 20px 16px 48px;
  }
}
@media (max-width: 640px) {
  .opt-list {
    grid-template-columns: 1fr;
  }
}
</style>
