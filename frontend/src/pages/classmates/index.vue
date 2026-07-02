<template>
  <view class="page">
    <YmTopnav active="classmates" />

    <view class="screen">
      <view class="page-head">
        <view class="ph-left">
          <view class="breadcrumb">
            <view class="crumb current"><text>同学录</text></view>
          </view>
          <text class="h1">同学录</text>
        </view>
      </view>

      <view class="cl-layout">
        <!-- 侧边筛选 -->
        <view class="cl-side">
          <view class="cl-search">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--ym-text-sub)" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4-4"/></svg>
            <input
              class="cl-input"
              placeholder="搜索昵称 / 真实姓名"
              :value="keyword"
              confirm-type="search"
              @confirm="onSearch"
              @input="onKeywordInput"
            />
          </view>

          <view class="card sf">
            <text class="sg">城市</text>
            <view class="opts">
              <view
                v-for="c in cityFilterOptions"
                :key="c.value"
                class="opt"
                :class="{ on: cityCode === c.value }"
                @tap="cls.setCityFilter(c.value)"
              >
                <text>{{ c.label }}</text>
              </view>
            </view>
          </view>

          <view class="card sf">
            <text class="sg">班级</text>
            <view class="opts">
              <view
                v-for="cn in classOptions"
                :key="cn"
                class="opt"
                :class="{ on: className === cn }"
                @tap="cls.setClassNameFilter(className === cn ? '' : cn)"
              >
                <text>{{ cn === '' ? '不限' : cn }}</text>
              </view>
            </view>
          </view>

          <view class="card sf">
            <text class="sg">状态</text>
            <view class="opts">
              <view
                v-for="s in statusFilterOptions"
                :key="s.value"
                class="opt"
                :class="{ on: currentStatus === s.value }"
                @tap="cls.setStatusFilter(s.value)"
              >
                <view v-if="s.value" class="d" :style="{ background: s.color }" />
                <text>{{ s.label }}</text>
              </view>
            </view>
          </view>
        </view>

        <!-- 主区 -->
        <view>
          <view class="section-head">
            <text class="section-title">{{ total || displayUsers.length }} 位同学</text>
            <text class="tiny">已应用可见性过滤 · 第 {{ page }} 页</text>
          </view>

          <view v-if="loading && displayUsers.length === 0" class="loading-tip">加载中...</view>
          <view v-else-if="displayUsers.length === 0" class="loading-tip">暂无同学</view>

          <view class="cl-grid">
            <view
              v-for="u in displayUsers"
              :key="u.userId"
              class="card cl-card hover"
              @tap="onUserTap(u)"
            >
              <view class="top">
                <view class="avatar av" :style="{ background: userColor(u) }">{{ userInitial(u) }}</view>
                <view>
                  <text class="u-name">{{ userName(u) }}</text>
                  <text class="u-ct">{{ userMeta(u) }}</text>
                </view>
              </view>
              <view class="meta">
                <text v-if="userStatusLabel(u)" class="tag-mini">{{ userStatusLabel(u) }}</text>
                <text v-if="!u.nickname && !u.realName" class="hidden-dot">资料未公开</text>
              </view>
            </view>
          </view>

          <view v-if="hasMore" class="load-more" @tap="cls.loadMore()">加载更多 ›</view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import YmTopnav from '@/components/ym-topnav/ym-topnav.vue'
import { useClassmates } from '@/modules/classmates/use-classmates'
import { CURRENT_STATUS_CONFIG, getStatusLabel } from '@/modules/classmates/config'
import type { DirectoryUser, CurrentStatus } from '@/types'

const cls = useClassmates()
const {
  users,
  loading,
  total,
  page,
  hasMore,
  keyword,
  cityCode,
  currentStatus,
  className,
} = cls

const cityFilterOptions = [
  { label: '全部', value: '' },
  { label: '上海 · 24', value: 'shanghai' },
  { label: '北京 · 31', value: 'beijing' },
  { label: '深圳 · 18', value: 'shenzhen' },
  { label: '成都 · 14', value: 'chengdu' },
]
const classOptions = ['', '计科1班', '计科2班', '软工1班']
const statusFilterOptions = [
  { label: '不限', value: '', color: 'var(--ym-text-sub)' },
  { label: '工作中', value: 'WORKING', color: 'var(--ym-film)' },
  { label: '读研', value: 'POSTGRADUATE', color: 'var(--ym-campus-blue)' },
  { label: '海外', value: 'OVERSEAS', color: 'var(--ym-campus-green)' },
]

const mockUsers: DirectoryUser[] = [
  { userId: 'u1', nickname: '林同学', className: '计科1班', currentCityCode: 'shanghai', currentStatus: 'WORKING', bio: '' },
  { userId: 'u2', nickname: '陈同学', className: '计科2班', currentCityCode: 'shanghai', currentStatus: 'WORKING' },
  { userId: 'u3', nickname: '周同学', className: '软工1班', currentCityCode: 'shanghai', currentStatus: 'FREELANCE' },
  { userId: 'u4', nickname: '吴同学', className: '计科1班', currentCityCode: 'shanghai', currentStatus: 'WORKING' },
  { userId: 'u5', nickname: '', className: '软工1班', currentCityCode: 'beijing' },
  { userId: 'u6', nickname: '郑同学', className: '计科1班', currentCityCode: 'shenzhen', currentStatus: 'JOB_SEEKING' },
]

const displayUsers = computed(() => (users.value.length > 0 ? users.value : mockUsers))

function userName(u: DirectoryUser) {
  return u.nickname || u.realName || '同学'
}
function userInitial(u: DirectoryUser) {
  return userName(u).charAt(0)
}
function userColor(u: DirectoryUser) {
  const colors = ['var(--ym-film)', 'var(--ym-campus-blue)', 'var(--ym-campus-green)', 'var(--ym-primary)']
  return colors[userName(u).charCodeAt(0) % colors.length]
}
function userMeta(u: DirectoryUser) {
  const parts = []
  if (u.className) parts.push(u.className)
  const cityMap: Record<string, string> = { shanghai: '上海', beijing: '北京', shenzhen: '深圳', chengdu: '成都' }
  const city = u.currentCityCode ? cityMap[u.currentCityCode] || u.currentCityCode : ''
  if (city) parts.push(city)
  return parts.join(' · ') || '—'
}
function userStatusLabel(u: DirectoryUser) {
  return u.currentStatus ? getStatusLabel(u.currentStatus as CurrentStatus) : ''
}

function onKeywordInput(e: any) {
  cls.setKeyword(e?.detail?.value || '')
}
function onSearch() {
  cls.search(true)
}

function onUserTap(u: DirectoryUser) {
  uni.showToast({ title: '同学详情待实现', icon: 'none' })
}

onMounted(() => {
  // 从 topnav 搜索跳转携带 keyword
  const pages = getCurrentPages()
  const cur = pages[pages.length - 1] as any
  const kw = cur?.options?.keyword
  if (kw) {
    cls.setKeyword(decodeURIComponent(kw))
  }
  cls.search(true)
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
  padding: 32px 40px 48px;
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

.cl-layout {
  display: grid;
  grid-template-columns: 280px 1fr;
  gap: 24px;
}
.cl-side {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.cl-search {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 11px 14px;
  border-radius: 999px;
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  transition: 0.2s;
}
.cl-search:focus-within {
  border-color: var(--ym-primary);
  box-shadow: 0 0 0 3px rgba(139, 94, 60, 0.12);
}
.cl-input {
  border: 0;
  background: transparent;
  flex: 1;
  font-size: 13px;
  outline: none;
  color: var(--ym-text-main);
}
.cl-input::placeholder {
  color: var(--ym-text-light);
}

.card {
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  border-radius: 18px;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.04), 0 8px 24px -8px rgba(55, 42, 28, 0.1);
}
.sf {
  padding: 18px;
}
.sg {
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--ym-text-light);
  font-weight: 600;
  text-transform: uppercase;
  margin-bottom: 11px;
  display: block;
}
.opts {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.opt {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 12.5px;
  color: var(--ym-text-sub);
  cursor: pointer;
  padding: 7px 8px;
  border-radius: 8px;
  transition: 0.16s;
}
.opt:hover {
  color: var(--ym-text-main);
  background: rgba(139, 94, 60, 0.05);
}
.opt.on {
  color: var(--ym-primary);
  font-weight: 600;
  background: var(--ym-primary-light);
}
.opt .d {
  width: 9px;
  height: 9px;
  border-radius: 50% 50% 50% 1px;
  transform: rotate(-45deg);
  flex-shrink: 0;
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
.tiny {
  font-size: 11px;
  color: var(--ym-text-light);
}
.loading-tip {
  text-align: center;
  font-size: 13px;
  color: var(--ym-text-light);
  padding: 40px 0;
}

.cl-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}
.cl-card {
  padding: 18px;
  cursor: pointer;
  transition: transform 0.3s, box-shadow 0.3s;
}
.cl-card.hover:hover {
  transform: translateY(-3px);
  box-shadow: 0 4px 8px rgba(55, 42, 28, 0.06), 0 28px 60px -16px rgba(75, 58, 39, 0.22);
}
.cl-card .top {
  display: flex;
  align-items: center;
  gap: 11px;
}
.avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--display);
  font-weight: 700;
  color: #fff;
  flex-shrink: 0;
  font-size: 14px;
}
.u-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--ym-text-main);
  display: block;
}
.u-ct {
  font-size: 11px;
  color: var(--ym-text-sub);
  margin-top: 2px;
  display: block;
}
.meta {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
  margin-top: 13px;
}
.tag-mini {
  font-size: 10.5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--ym-primary-light);
  color: var(--ym-primary);
  border: 1px solid var(--ym-border-faint);
}
.hidden-dot {
  font-size: 10px;
  color: var(--ym-text-light);
  background: var(--ym-bg-soft);
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--ym-border-faint);
}

.load-more {
  text-align: center;
  font-size: 13px;
  color: var(--ym-primary);
  font-weight: 600;
  padding: 18px 0;
  cursor: pointer;
}

@media (max-width: 1100px) {
  .cl-layout {
    grid-template-columns: 1fr;
  }
  .cl-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .screen {
    padding: 20px 16px 40px;
  }
}
@media (max-width: 640px) {
  .cl-grid {
    grid-template-columns: 1fr;
  }
}
</style>
