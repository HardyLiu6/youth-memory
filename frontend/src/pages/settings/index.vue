<template>
  <view class="settings-page" :class="{ 'reduce-motion': draft.reducedMotion }" :data-theme="draft.theme">
    <nav class="topbar">
      <view class="tb-l">
        <view class="brand"><text class="mark">档</text><text>青春档案馆</text></view>
        <view class="crumb-back" @tap="goBack">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 18l-6-6 6-6" /></svg>
          <text>返回</text>
        </view>
        <view class="crumb-back dashboard-link" @tap="goDashboard">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12l9-9 9 9" /><path d="M5 10v10h14V10" /></svg>
          <text>回主页</text>
        </view>
      </view>
      <view class="tb-r">
        <view class="tb-btn ghost" @tap="showUnavailable('变更历史')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></svg>
          <text>查看变更历史</text>
        </view>
      </view>
    </nav>

    <view class="settings-shell">
      <aside class="sidebar ym-scroll-y">
        <view class="sb-user">
          <view class="sb-avatar">{{ avatarText }}</view>
          <view class="sb-user-text">
            <text class="sb-uname">{{ displayName }}</text>
            <text class="sb-uemail">登录邮箱已脱敏 · 仅用于认证</text>
          </view>
          <text class="badge green">已验证</text>
        </view>

        <view class="sb-nav">
          <view v-for="group in sectionGroups" :key="group.key" class="sb-group">
            <text class="sb-group-label">{{ group.label }}</text>
            <view class="sb-items">
              <view
                v-for="item in group.items"
                :key="item.key"
                class="sb-item"
                :class="{ on: activeSection === item.key }"
                @tap="setSection(item.key)"
              >
                <view class="sb-ic" :class="item.color" v-html="item.icon" />
                <view class="sb-tx">
                  <text class="sb-b">{{ item.label }}</text>
                  <text class="sb-sub">{{ item.subtitle }}</text>
                </view>
                <text v-if="item.tag" class="sb-tag" :class="{ danger: item.color === 'danger', warn: item.color === 'warn' }">{{ item.tag }}</text>
              </view>
            </view>
          </view>
        </view>

        <view class="sb-foot">
          <view class="sb-foot-t"><text>隐私健康度</text><text class="sb-foot-v">{{ privacyScore }}%</text></view>
          <view class="sb-bar"><view class="sb-fill" :style="{ width: `${privacyScore}%` }" /></view>
          <text class="sb-hint">开启关键可见性开关、保持联系方式脱敏与查看留痕可提升健康度。</text>
        </view>
      </aside>

      <main class="main">
        <view class="mobile-nav">
          <view
            v-for="item in SETTINGS_SECTIONS"
            :key="item.key"
            class="mn-item"
            :class="{ on: activeSection === item.key }"
            @tap="setSection(item.key)"
          >
            <text class="mn-ic" :class="item.color" v-html="item.icon" />
            <text>{{ item.label }}</text>
          </view>
        </view>

        <view class="page-head">
          <view>
            <h1>{{ pageHead.title }}</h1>
            <p>{{ pageHead.subtitle }}</p>
          </view>
        </view>

        <view class="settings-content">
          <template v-if="activeSection === 'overview'">
            <section class="sec">
              <SecHeadStub title="账号总览" subtitle="登录身份、当前状态、最近一次敏感操作时间" color="brown" :icon="SETTINGS_HEADER_ICONS.userCheck" />
              <view class="account-card">
                <view class="sb-avatar large">{{ avatarText }}</view>
                <view class="account-main">
                  <view class="account-name">{{ displayName }} <text class="badge green">已验证</text></view>
                  <text class="account-desc">登录邮箱已脱敏，仅用于认证，不出现在同学录、地图或公开接口中。</text>
                </view>
                <view class="btn ghost" @tap="goProfileTab('info')">修改资料</view>
              </view>
              <view class="grid-3 stat-row">
                <view class="stat"><text class="stat-t">注册时间</text><text class="stat-v">2026.06.12</text><text class="stat-s">完成邮箱验证</text></view>
                <view class="stat"><text class="stat-t">同学录</text><text class="stat-v blue">{{ draft.directoryVisible ? '已开启' : '已关闭' }}</text><text class="stat-s">总开关由你控制</text></view>
                <view class="stat"><text class="stat-t">蹭饭地图</text><text class="stat-v film">已展示</text><text class="stat-s">上海 · 城市级</text></view>
              </view>
            </section>

            <section class="sec">
              <SecHeadStub title="最近活动" subtitle="审计日志只展示脱敏摘要，不含联系方式明文与图片链接" color="green" :icon="SETTINGS_HEADER_ICONS.history" :badge="`${SETTINGS_AUDIT_LOGS.length} 条 · 近 30 天`" badge-class="meta" />
              <view v-for="log in SETTINGS_AUDIT_LOGS" :key="log.action + log.time" class="row">
                <view class="row-l">
                  <text class="row-tt">{{ log.action }} <text class="tag-chip">{{ log.target }}</text></text>
                  <text class="row-ts">{{ log.time }} · 来自 {{ log.location }}</text>
                </view>
                <text class="chev">›</text>
              </view>
              <view class="info-block">日志仅记录脱敏摘要，不含密码、邀请码、完整联系方式、邮箱验证码、图片访问链接等敏感数据。</view>
            </section>
          </template>

          <template v-else-if="activeSection === 'auth'">
            <section class="sec">
              <SecHeadStub title="登录与安全" subtitle="登录邮箱、密码、登录设备与退出" color="brown" :icon="SETTINGS_HEADER_ICONS.lock" />
              <SettingRow title="登录邮箱" desc="注册邮箱是唯一登录身份，不出现在同学录、地图、公开接口中。">
                <text class="tag-chip film">永不对外</text>
                <view class="btn ghost" @tap="showUnavailable('更换登录邮箱')">更换</view>
              </SettingRow>
              <SettingRow title="登录密码" desc="至少 12 个字符，明文永不写入日志或异常响应。">
                <text class="badge green">已启用</text>
                <view class="btn ghost" @tap="showUnavailable('修改密码')">修改</view>
              </SettingRow>
              <SettingRow title="两步验证" desc="后续版本开放；当前会校验账号状态，确保禁用后下次请求失效。">
                <text class="badge">后续开放</text>
                <view class="switch green" :class="{ on: draft.totp }" @tap="toggle('totp')" />
              </SettingRow>
            </section>

            <section class="sec">
              <SecHeadStub title="登录设备" :subtitle="`共 ${SETTINGS_DEVICES.length} 台 · 当前会话 1 台`" color="brown" :icon="SETTINGS_HEADER_ICONS.monitor" badge="当前会话" badge-class="green" />
              <view class="device-list">
                <view v-for="device in SETTINGS_DEVICES" :key="device.name" class="device" :class="{ cur: device.current }">
                  <view class="device-ic" :class="{ current: device.current }" v-html="SETTINGS_DEVICE_ICONS[device.type]" />
                  <view class="device-tx">
                    <text class="device-t">{{ device.name }} <text v-if="device.current" class="tag-chip green">本机</text></text>
                    <text class="device-s">{{ device.location }} · {{ device.time }}</text>
                  </view>
                  <text v-if="device.current" class="badge green">活跃</text>
                  <view v-else class="btn ghost" @tap="showUnavailable('退出设备')">退出</view>
                </view>
              </view>
              <view class="inline-foot">
                <text>所有非当前设备将在退出后立即失效，当前版本不提供刷新型令牌。</text>
                <view class="btn danger" @tap="showUnavailable('退出全部其他设备')">退出全部其他设备</view>
              </view>
            </section>
          </template>

          <template v-else-if="activeSection === 'visibility'">
            <section class="sec">
              <SecHeadStub title="可见性总览" subtitle="个人中心已能编辑资料字段，这里只保留跨模块的展示开关" color="blue" :icon="SETTINGS_HEADER_ICONS.eye" badge="3 个模块" badge-class="green" />
              <SettingRow title="出现在同学录" desc="开启后才会进入同学录列表与搜索结果。">
                <text class="tag-chip">由你决定</text>
                <view class="switch green" :class="{ on: draft.directoryVisible }" @tap="toggle('directoryVisible')" />
              </SettingRow>
              <SettingRow title="允许按昵称/真实姓名搜索" desc="真实姓名只对有权看到真实姓名的搜索者返回。">
                <view class="switch green" :class="{ on: draft.searchable }" @tap="toggle('searchable')" />
              </SettingRow>
              <view class="info-block">同学录、蹭饭资料、联系方式的资料编辑与逐项展示开关，统一收敛到个人中心三个模块，避免两侧重复维护同一字段。</view>
            </section>

            <section class="sec">
              <SecHeadStub title="去个人中心编辑" subtitle="以下模块的展示字段已和个人中心打通" color="gray" :icon="SETTINGS_HEADER_ICONS.user" />
              <view class="jump-grid">
                <view class="jump-card" @tap="goProfileTab('info')">
                  <view class="jump-ic brown">人</view>
                  <view><text class="jump-title">基本资料</text><text class="jump-desc">昵称 · 真实姓名 · 毕业年份 · 班级 · 当前城市 · 一句话介绍</text></view>
                  <text class="chev">›</text>
                </view>
                <view class="jump-card" @tap="goProfileTab('foodmap')">
                  <view class="jump-ic film">饭</view>
                  <view><text class="jump-title">蹭饭资料</text><text class="jump-desc">城市级位置 · 约饭状态 · 标签 · 留言 · 地图展示开关</text></view>
                  <text class="chev">›</text>
                </view>
                <view class="jump-card" @tap="goProfileTab('contact')">
                  <view class="jump-ic green">联</view>
                  <view><text class="jump-title">联系方式</text><text class="jump-desc">逐条添加、编辑、删除与公开；展示时默认脱敏。</text></view>
                  <text class="chev">›</text>
                </view>
              </view>
            </section>

            <section class="sec">
              <SecHeadStub title="全局可见性规则" subtitle="登录邮箱、真实姓名、联系方式和位置的默认边界" color="blue" :icon="SETTINGS_HEADER_ICONS.shield" />
              <view class="grid-2">
                <view class="stat"><text class="stat-t">登录邮箱</text><text class="stat-v green">绝不外泄</text><text class="stat-s">仅用于认证</text></view>
                <view class="stat"><text class="stat-t">真实姓名</text><text class="stat-v">默认关</text><text class="stat-s">需主动开启</text></view>
                <view class="stat"><text class="stat-t">联系方式</text><text class="stat-v">默认脱敏</text><text class="stat-s">查看留痕 60s</text></view>
                <view class="stat"><text class="stat-t">后台定位</text><text class="stat-v danger-text">不启用</text><text class="stat-s">仅在你手动选择时更新</text></view>
              </view>
            </section>
          </template>

          <template v-else-if="activeSection === 'memory'">
            <section class="sec">
              <SecHeadStub title="回忆墙展示" subtitle="后续能力：文字 + 单张图片，仅已验证同学可发布" color="film" :icon="SETTINGS_HEADER_ICONS.image" badge="后续开放" badge-class="film" />
              <SettingRow title="允许发布回忆" desc="标题 1-64 字，正文 1-2,000 字，最多一张图片。">
                <view class="switch film" :class="{ on: draft.memoryPost }" @tap="toggle('memoryPost')" />
              </SettingRow>
              <SettingRow title="回忆默认可见范围" desc="未选择公开范围时，默认仅已验证同学可见。">
                <view class="seg">
                  <view class="seg-btn" :class="{ on: draft.memoryScope === 'all' }" @tap="draft.memoryScope = 'all'">已验证同学</view>
                  <view class="seg-btn" :class="{ on: draft.memoryScope === 'self' }" @tap="draft.memoryScope = 'self'">仅自己</view>
                </view>
              </SettingRow>
              <SettingRow title="评论 / 点赞 / 分享链接" desc="回忆墙不支持评论、点赞、多图、视频、分享链接和公开访问。">
                <text class="badge">后续开放</text>
              </SettingRow>
              <view class="info-block film">回忆内容删除后立即不再对其他用户可见；管理员可隐藏/恢复并保留审计记录。</view>
            </section>
          </template>

          <template v-else-if="activeSection === 'notify'">
            <section class="sec">
              <SecHeadStub title="通知与提醒" subtitle="站内提醒；邮件通知待后续接入" color="gray" :icon="SETTINGS_HEADER_ICONS.bell" />
              <SettingRow title="同学约我时通知" desc="联系方式明文查看、留言等行为触发，5 分钟内最多 1 次合并通知。">
                <view class="switch green" :class="{ on: draft.notifyVisit }" @tap="toggle('notifyVisit')" />
              </SettingRow>
              <SettingRow title="同学录新匹配" desc="同城或同届新同学加入同学录时通知。">
                <view class="switch green" :class="{ on: draft.notifyMatch }" @tap="toggle('notifyMatch')" />
              </SettingRow>
              <SettingRow title="资料更新提醒（自己）" desc="当前不提供；后续评估中。">
                <text class="badge">待评估</text>
              </SettingRow>
              <SettingRow title="勿扰时段" desc="该时段内通知静默，访客查看联系方式仍照常记录。">
                <view class="seg">
                  <view class="seg-btn" :class="{ on: draft.dnd === 'off' }" @tap="draft.dnd = 'off'">关</view>
                  <view class="seg-btn" :class="{ on: draft.dnd === 'night' }" @tap="draft.dnd = 'night'">22:00 - 08:00</view>
                  <view class="seg-btn" :class="{ on: draft.dnd === 'custom' }" @tap="draft.dnd = 'custom'">自定义</view>
                </view>
              </SettingRow>
            </section>
          </template>

          <template v-else-if="activeSection === 'appearance'">
            <section class="sec">
              <SecHeadStub title="外观与语言" subtitle="影响所有 H5 页面；管理后台由管理员自行控制" color="gray" :icon="SETTINGS_HEADER_ICONS.moon" />
              <SettingRow title="主题" desc="浅色 / 深色 / 跟随系统；切换不影响功能。">
                <view class="seg">
                  <view class="seg-btn" :class="{ on: draft.theme === 'light' }" @tap="draft.theme = 'light'">浅色</view>
                  <view class="seg-btn" :class="{ on: draft.theme === 'dark' }" @tap="draft.theme = 'dark'">深色</view>
                  <view class="seg-btn" :class="{ on: draft.theme === 'system' }" @tap="draft.theme = 'system'">系统</view>
                </view>
              </SettingRow>
              <SettingRow title="显示语言" desc="首版仅支持中文；多语言运营后续评估。">
                <text class="tag-chip">简体中文</text>
              </SettingRow>
              <SettingRow title="时区" desc="所有时间字段以 UTC 存储，按此设置展示。">
                <text class="tag-chip">上海时间（UTC+8）</text>
              </SettingRow>
              <SettingRow title="减少动效" desc="开启后页面切换与微交互动画停止。">
                <view class="switch green" :class="{ on: draft.reducedMotion }" @tap="toggle('reducedMotion')" />
              </SettingRow>
            </section>
          </template>

          <template v-else-if="activeSection === 'data'">
            <section class="sec">
              <SecHeadStub title="我的数据" subtitle="导出与备份按当前规则处理，删除请求将进入治理流程" color="warn" :icon="SETTINGS_HEADER_ICONS.download" />
              <SettingRow title="导出我的资料" desc="导出资料、联系方式、蹭饭资料、同学录活动。">
                <view class="btn ghost" @tap="showUnavailable('资料导出')">生成导出</view>
              </SettingRow>
              <SettingRow title="导出我的媒体" desc="头像与回忆图片打包，附带 EXIF 已被清除说明。">
                <view class="btn ghost" @tap="showUnavailable('媒体打包')">打包媒体</view>
              </SettingRow>
            </section>
            <section class="sec">
              <SecHeadStub title="回忆与媒体删除" subtitle="后续能力" color="warn" :icon="SETTINGS_HEADER_ICONS.trash" />
              <SettingRow title="删除回忆时是否匿名化" desc="删除后业务记录匿名化，物理对象经治理任务清理。">
                <view class="seg">
                  <view class="seg-btn" :class="{ on: draft.memoryAnonymize }" @tap="draft.memoryAnonymize = true">匿名化</view>
                  <view class="seg-btn" :class="{ on: !draft.memoryAnonymize }" @tap="draft.memoryAnonymize = false">彻底删除</view>
                </view>
              </SettingRow>
            </section>
          </template>

          <template v-else>
            <section class="sec">
              <view class="danger-zone">
                <SettingRow title="退出登录" desc="客户端删除访问令牌；下次受保护请求仍会校验账号状态。">
                  <view class="btn danger" @tap="logout">退出登录</view>
                </SettingRow>
                <SettingRow title="申请删除账号" desc="立即隐藏同学录与地图资料，注销当前会话，提交删除请求。">
                  <view class="btn danger" @tap="showUnavailable('申请删除账号')">申请删除</view>
                </SettingRow>
                <SettingRow title="立即禁用账号（紧急）" desc="账号被禁用后，所有已签发令牌在下一次请求即失效。需联系管理员恢复。">
                  <view class="btn danger-solid" @tap="showUnavailable('紧急禁用账号')">紧急禁用</view>
                </SettingRow>
              </view>
              <view class="info-block danger">危险操作不可撤销。请先导出数据并确认无未处理内容；申请删除后将进入治理流程。</view>
            </section>
          </template>
        </view>
      </main>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onMounted, reactive, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { navigateBackOrFallback, navigateToDashboard, navigateToProfile } from '@/utils/navigation'
import {
  SETTINGS_AUDIT_LOGS,
  SETTINGS_DEVICE_ICONS,
  SETTINGS_DEVICES,
  SETTINGS_HEADER_ICONS,
  SETTINGS_SECTIONS,
  loadSettingsDraft,
  resolveSettingsSection,
  saveSettingsDraft,
  type SettingsDraft,
  type SettingsSection,
  type SettingsSectionKey,
} from '@/modules/settings/use-settings'

const authStore = useAuthStore()
const activeSection = ref<SettingsSectionKey>('overview')
const draft = reactive<SettingsDraft>(loadSettingsDraft())

const displayName = computed(() => authStore.account?.userId ? '林同学' : '同学')
const avatarText = computed(() => displayName.value.charAt(0) || '同')
const activeMeta = computed(() => SETTINGS_SECTIONS.find((item) => item.key === activeSection.value) || SETTINGS_SECTIONS[0])
const privacyScore = computed(() => {
  const score = 52
    + (draft.directoryVisible ? 10 : 0)
    + (draft.searchable ? 8 : 0)
    + (draft.notifyVisit ? 6 : 0)
    + (draft.reducedMotion ? 4 : 0)
    + (draft.memoryAnonymize ? 8 : 0)
  return Math.min(96, score)
})

const groupLabels = {
  account: '账户与安全',
  privacy: '展示与隐私',
  preference: '偏好设置',
  data: '数据与资产',
}

const SETTINGS_PAGE_HEADS: Record<SettingsSectionKey, { title: string; subtitle: string }> = {
  overview: { title: '账号总览', subtitle: '当前账号状态、可见性规则与最近活动' },
  auth: { title: '登录与安全', subtitle: '登录邮箱、密码、登录设备与登出' },
  visibility: { title: '可见性总览', subtitle: '个人中心已能编辑资料字段，这里只保留跨模块的展示开关' },
  memory: { title: '回忆墙展示', subtitle: '后续能力：发布权限与可见范围' },
  notify: { title: '通知与提醒', subtitle: '站内、邮件与勿扰时段' },
  appearance: { title: '外观与语言', subtitle: '主题、时区与动效' },
  data: { title: '我的数据', subtitle: '导出与删除策略' },
  danger: { title: '危险操作', subtitle: '退出、申请删除与紧急禁用' },
}

type BooleanSettingsKey = {
  [K in keyof SettingsDraft]: SettingsDraft[K] extends boolean ? K : never
}[keyof SettingsDraft]

const sectionGroups = computed(() => {
  const order: SettingsSection['group'][] = ['account', 'privacy', 'preference', 'data']
  return order.map((key) => ({
    key,
    label: groupLabels[key],
    items: SETTINGS_SECTIONS.filter((item) => item.group === key),
  })).filter((group) => group.items.length > 0)
})
const pageHead = computed(() => SETTINGS_PAGE_HEADS[activeSection.value])

function setSection(key: SettingsSectionKey) {
  activeSection.value = key
}

function toggle(key: BooleanSettingsKey) {
  draft[key] = !draft[key]
}

watch(draft, () => {
  saveSettingsDraft(draft)
}, { deep: true })

function goBack() {
  navigateBackOrFallback('/pages/profile/index')
}

function goDashboard() {
  navigateToDashboard()
}

function goProfileTab(tab: 'info' | 'foodmap' | 'contact') {
  navigateToProfile(tab)
}

function showUnavailable(label: string) {
  uni.showToast({ title: `${label}暂未开放`, icon: 'none' })
}

function logout() {
  uni.showModal({
    title: '退出登录',
    content: '确定退出当前账号吗？',
    success: (res) => {
      if (res.confirm) {
        authStore.logout()
        uni.reLaunch({ url: '/pages/index/index' })
      }
    },
  })
}

onMounted(() => {
  const pages = getCurrentPages()
  const cur = pages[pages.length - 1] as { options?: Record<string, string | undefined> } | undefined
  activeSection.value = resolveSettingsSection(cur?.options?.section)
})

const SecHeadStub = defineComponent({
  props: {
    title: { type: String, required: true },
    subtitle: { type: String, default: '' },
    color: { type: String, default: 'brown' },
    icon: { type: String, default: '' },
    badge: { type: String, default: '' },
    badgeClass: { type: String, default: '' },
  },
  setup(props) {
    return () => h('view', { class: 'sec-head' }, [
      h('view', { class: 'sec-l' }, [
        h('view', { class: ['sec-ic', props.color], innerHTML: props.icon || activeMeta.value.icon }),
        h('view', {}, [
          h('text', { class: 'sec-tt' }, props.title),
          props.subtitle ? h('text', { class: 'sec-ts' }, props.subtitle) : null,
        ]),
      ]),
      props.badge ? h('view', { class: 'sec-r' }, [
        h('text', { class: ['sec-meta', props.badgeClass] }, props.badge),
      ]) : null,
    ])
  },
})

const SettingRow = defineComponent({
  props: {
    title: { type: String, required: true },
    desc: { type: String, default: '' },
  },
  setup(props, { slots }) {
    return () => h('view', { class: 'row' }, [
      h('view', { class: 'row-l' }, [
        h('text', { class: 'row-tt' }, props.title),
        props.desc ? h('text', { class: 'row-ts' }, props.desc) : null,
      ]),
      h('view', { class: 'row-r' }, slots.default?.()),
    ])
  },
})
</script>

<style lang="scss" scoped>
.settings-page {
  --ym-primary: #8b5e3c;
  --ym-primary-soft: #a87a52;
  --ym-primary-light: #f4e8d8;
  --ym-bg: #f8f5ef;
  --ym-bg-soft: #fbfaf7;
  --ym-paper: #fffdf8;
  --ym-film: #c46f3f;
  --ym-campus-blue: #4f6f8f;
  --ym-campus-green: #6f8b68;
  --ym-danger: #b44a3a;
  --ym-warn: #c8923f;
  --ym-text-main: #2f2a25;
  --ym-text-sub: #8a8178;
  --ym-text-light: #b6aaa0;
  --ym-border-light: #ebe2d7;
  --ym-border-faint: rgba(139, 94, 60, 0.1);
  --display: 'Noto Serif SC', Georgia, 'Songti SC', serif;
  --sans: 'Noto Sans SC', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', sans-serif;
  --mono: 'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace;
  min-height: 100vh;
  color: var(--ym-text-main);
  font-family: var(--sans);
  background:
    radial-gradient(50% 35% at 12% 0%, #efe6d6 0%, transparent 55%),
    radial-gradient(40% 45% at 100% 100%, #e7dcc9 0%, transparent 50%),
    linear-gradient(165deg, #ece3d3, #ddd0bb);
}

.settings-page[data-theme='dark'] {
  --ym-primary: #c79a6e;
  --ym-primary-light: #3a2f24;
  --ym-bg: #1b1713;
  --ym-bg-soft: #221d18;
  --ym-paper: #241f1a;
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

.topbar,
.tb-l,
.tb-r,
.brand,
.crumb-back,
.tb-btn,
.sb-user,
.sb-item,
.sec-l,
.row,
.row-r,
.account-card,
.device,
.inline-foot,
.jump-card {
  display: flex;
  align-items: center;
}

.topbar {
  height: 56px;
  justify-content: space-between;
  padding: 0 24px;
  background: rgba(248, 245, 239, 0.72);
  backdrop-filter: blur(18px) saturate(1.6);
  border-bottom: 1px solid var(--ym-border-faint);
  position: sticky;
  top: 0;
  z-index: 30;
}

.tb-l,
.tb-r {
  gap: 12px;
}

.brand {
  gap: 9px;
  font-family: var(--display);
  font-weight: 700;
  font-size: 15px;
}

.mark {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: linear-gradient(135deg, var(--ym-film), var(--ym-primary));
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
}

.crumb-back {
  gap: 6px;
  font-size: 12px;
  color: var(--ym-text-sub);
  padding: 6px 13px;
  border-radius: 999px;
  background: rgba(255, 253, 248, 0.55);
  border: 1px solid var(--ym-border-faint);
}

.crumb-back svg,
.tb-btn svg {
  width: 13px;
  height: 13px;
}

.dirty {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--ym-film);
  font-weight: 600;
  padding: 5px 11px;
  border-radius: 999px;
  background: rgba(196, 111, 63, 0.09);
  border: 1px solid rgba(196, 111, 63, 0.18);
}

.dirty .d {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  animation: pulse 1.6s infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.42; }
}

.tb-btn,
.btn {
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1.2px solid transparent;
  transition: 0.18s;
}

.tb-btn.ghost,
.btn.ghost {
  background: var(--ym-bg-soft);
  color: var(--ym-text-sub);
  border-color: var(--ym-border-faint);
}

.tb-btn.primary {
  background: var(--ym-primary);
  color: #fff;
  box-shadow: 0 4px 12px -3px rgba(139, 94, 60, 0.4);
}

.btn.danger {
  background: rgba(180, 74, 58, 0.08);
  color: var(--ym-danger);
  border-color: rgba(180, 74, 58, 0.22);
}

.btn.danger-solid {
  background: var(--ym-danger);
  color: #fff;
}

.settings-shell {
  max-width: 1320px;
  width: 100%;
  margin: 0 auto;
  padding: 18px 24px 80px;
  display: grid;
  grid-template-columns: 252px 1fr;
  gap: 18px;
  box-sizing: border-box;
  animation: shellIn 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
}

@keyframes shellIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
}

.sidebar,
.sec {
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  border-radius: 20px;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1);
}

.sidebar {
  position: sticky;
  top: 74px;
  align-self: start;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-height: calc(100vh - 94px);
  overflow-y: auto;
  box-sizing: border-box;
}

.sb-user {
  gap: 12px;
  padding-bottom: 15px;
  border-bottom: 1px solid var(--ym-border-faint);
}

.sb-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: linear-gradient(145deg, var(--ym-primary), #6b4423);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--display);
  font-weight: 700;
  flex-shrink: 0;
  border: 2px solid var(--ym-paper);
}

.sb-avatar.large {
  width: 52px;
  height: 52px;
  font-size: 20px;
}

.sb-user-text,
.sb-tx,
.account-main,
.device-tx,
.policy-l {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.sb-uname {
  font-family: var(--display);
  font-size: 15px;
  font-weight: 700;
}

.sb-uemail,
.sb-sub,
.sec-ts,
.row-ts,
.account-desc,
.device-s,
.policy-ts,
.jump-desc,
.stat-s {
  font-size: 11px;
  color: var(--ym-text-light);
  line-height: 1.55;
}

.sb-nav,
.sb-group,
.sb-items,
.device-list,
.settings-content {
  display: flex;
  flex-direction: column;
}

.sb-nav {
  gap: 14px;
}

.sb-items {
  gap: 3px;
  margin-top: 6px;
}

.sb-group-label {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ym-text-light);
  font-family: var(--mono);
}

.sb-item {
  gap: 11px;
  padding: 10px 11px;
  border-radius: 12px;
  border: 1.2px solid transparent;
  position: relative;
  transition: 0.18s;
}

.sb-item.on {
  background: var(--ym-primary-light);
  border-color: rgba(139, 94, 60, 0.18);
}

.sb-item.on::before {
  content: '';
  position: absolute;
  left: -16px;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 22px;
  border-radius: 0 3px 3px 0;
  background: var(--ym-primary);
}

.sb-ic,
.sec-ic,
.jump-ic,
.mn-ic {
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sb-ic {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  overflow: hidden;
}

.sb-ic :deep(svg),
.sec-ic :deep(svg),
.mn-ic :deep(svg) {
  width: 15px;
  height: 15px;
  display: block;
  flex-shrink: 0;
}

:global(.settings-page .sb-ic svg),
:global(.settings-page .mn-ic svg) {
  width: 15px !important;
  height: 15px !important;
  display: block;
  flex-shrink: 0;
}

:global(.settings-page .sec-ic svg) {
  width: 17px !important;
  height: 17px !important;
  display: block;
  flex-shrink: 0;
}

:global(.settings-page .sec-head) {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 18px;
}

:global(.settings-page .sec-l) {
  display: flex;
  align-items: flex-start;
  gap: 13px;
  min-width: 0;
}

:global(.settings-page .sec-r) {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

:global(.settings-page .sec-meta) {
  display: inline-flex;
  align-items: center;
  padding: 5px 11px;
  border-radius: 999px;
  background: rgba(139, 94, 60, 0.045);
  border: 1px solid var(--ym-border-faint);
  color: var(--ym-text-sub);
  font-family: var(--sans);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0;
  white-space: nowrap;
}

:global(.settings-page .sec-meta.green) {
  background: rgba(111, 139, 104, 0.12);
  border-color: rgba(111, 139, 104, 0.2);
  color: var(--ym-campus-green);
}

:global(.settings-page .sec-meta.film) {
  background: rgba(196, 111, 63, 0.1);
  border-color: rgba(196, 111, 63, 0.2);
  color: var(--ym-film);
}

:global(.settings-page .sec-ic) {
  width: 38px !important;
  height: 38px !important;
  border-radius: 11px;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}

:global(.settings-page .sec-tt) {
  display: block;
  font-family: var(--display);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--ym-text-main);
}

:global(.settings-page .sec-ts) {
  display: block;
  margin-top: 3px;
  font-size: 11px;
  color: var(--ym-text-light);
  line-height: 1.55;
}

:global(.settings-page .sec-ic.brown) { background: linear-gradient(135deg, var(--ym-primary), #6b4423); }
:global(.settings-page .sec-ic.film) { background: linear-gradient(135deg, var(--ym-film), #a84e24); }
:global(.settings-page .sec-ic.blue) { background: linear-gradient(135deg, var(--ym-campus-blue), #36556f); }
:global(.settings-page .sec-ic.green) { background: linear-gradient(135deg, var(--ym-campus-green), #4a6b44); }
:global(.settings-page .sec-ic.warn) { background: linear-gradient(135deg, var(--ym-warn), #a07234); }
:global(.settings-page .sec-ic.danger) { background: linear-gradient(135deg, var(--ym-danger), #8a3527); }
:global(.settings-page .sec-ic.gray) { background: linear-gradient(135deg, #6b6258, #4a433b); }

:global(.settings-page .row) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
  border-bottom: 1px dashed var(--ym-border-faint);
}

:global(.settings-page .row:last-child) {
  border-bottom: 0;
}

:global(.settings-page .row-l) {
  flex: 1;
  min-width: 0;
}

:global(.settings-page .row-tt) {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ym-text-main);
}

:global(.settings-page .row-ts) {
  display: block;
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--ym-text-sub);
  line-height: 1.55;
  max-width: 520px;
}

:global(.settings-page .row-r) {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.sb-ic.brown, .sec-ic.brown, .jump-ic.brown, .mn-ic.brown { background: linear-gradient(135deg, var(--ym-primary), #6b4423); }
.sb-ic.film, .sec-ic.film, .jump-ic.film, .mn-ic.film { background: linear-gradient(135deg, var(--ym-film), #a84e24); }
.sb-ic.blue, .sec-ic.blue, .jump-ic.blue, .mn-ic.blue { background: linear-gradient(135deg, var(--ym-campus-blue), #36556f); }
.sb-ic.green, .sec-ic.green, .jump-ic.green, .mn-ic.green { background: linear-gradient(135deg, var(--ym-campus-green), #4a6b44); }
.sb-ic.warn, .sec-ic.warn, .jump-ic.warn, .mn-ic.warn { background: linear-gradient(135deg, var(--ym-warn), #a07234); }
.sb-ic.danger, .sec-ic.danger, .jump-ic.danger, .mn-ic.danger { background: linear-gradient(135deg, var(--ym-danger), #8a3527); }
.sb-ic.gray, .sec-ic.gray, .jump-ic.gray, .mn-ic.gray { background: linear-gradient(135deg, #6b6258, #4a433b); }

.sb-b {
  font-size: 13px;
  font-weight: 600;
}

.sb-item.on .sb-b {
  color: var(--ym-primary);
}

.sb-tag,
.badge {
  font-size: 10px;
  font-weight: 700;
  padding: 4px 8px;
  border-radius: 6px;
  font-family: var(--mono);
  background: var(--ym-bg-soft);
  color: var(--ym-text-light);
  white-space: nowrap;
}

.badge.green,
.tag-chip.green {
  background: rgba(111, 139, 104, 0.12);
  color: var(--ym-campus-green);
}

.sb-tag.danger,
.badge.danger {
  background: rgba(180, 74, 58, 0.1);
  color: var(--ym-danger);
}

.sb-tag.warn {
  background: rgba(200, 146, 63, 0.12);
  color: var(--ym-warn);
}

.sb-foot {
  margin-top: auto;
  padding: 12px;
  background: var(--ym-bg-soft);
  border: 1px solid var(--ym-border-faint);
  border-radius: 12px;
}

.sb-foot-t {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ym-text-sub);
  margin-bottom: 8px;
}

.sb-foot-v {
  font-family: var(--mono);
  color: var(--ym-film);
}

.sb-bar {
  height: 6px;
  border-radius: 3px;
  background: var(--ym-border-light);
  overflow: hidden;
}

.sb-fill {
  height: 100%;
  border-radius: 3px;
  background: linear-gradient(90deg, var(--ym-primary), var(--ym-film));
}

.sb-hint {
  display: block;
  margin-top: 7px;
  font-size: 9.5px;
  line-height: 1.5;
  color: var(--ym-text-light);
}

.main {
  min-width: 0;
}

.mobile-nav {
  display: none;
}

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}

.page-head h1 {
  margin: 0 0 4px;
  font-family: var(--display);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0;
}

.page-head p {
  margin: 0;
  color: var(--ym-text-sub);
  font-size: 12.5px;
  line-height: 1.6;
  max-width: 560px;
}

.settings-content {
  gap: 16px;
}

.sec {
  padding: 22px 24px;
}

.sec-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 18px;
}

.sec-l {
  gap: 13px;
  min-width: 0;
}

.sec-ic {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  overflow: hidden;
}

.sec-tt {
  display: block;
  font-family: var(--display);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
}

.row {
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
  border-bottom: 1px dashed var(--ym-border-faint);
}

.row:last-child {
  border-bottom: 0;
}

.row-l {
  flex: 1;
  min-width: 0;
}

.row-tt {
  display: block;
  font-size: 13.5px;
  font-weight: 600;
}

.row-r {
  gap: 10px;
  flex-shrink: 0;
  justify-content: flex-end;
  flex-wrap: wrap;
}

.switch {
  width: 38px;
  height: 22px;
  border-radius: 999px;
  background: var(--ym-border-light);
  position: relative;
  transition: 0.22s;
  flex-shrink: 0;
}

.switch::after {
  content: '';
  position: absolute;
  top: 2.5px;
  left: 2.5px;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  transition: 0.22s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.switch.on {
  background: var(--ym-primary);
}

.switch.green.on {
  background: var(--ym-campus-green);
}

.switch.film.on {
  background: var(--ym-film);
}

.switch.on::after {
  left: 18.5px;
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--ym-bg-soft);
  color: var(--ym-text-sub);
  border: 1px solid var(--ym-border-faint);
}

.tag-chip.film {
  background: rgba(196, 111, 63, 0.1);
  color: var(--ym-film);
}

.mono {
  font-family: var(--mono);
}

.account-card {
  gap: 14px;
  padding: 14px 16px;
  border-radius: 14px;
  background: linear-gradient(165deg, rgba(255, 253, 248, 0.98), rgba(248, 242, 232, 0.94));
  border: 1px solid var(--ym-border-faint);
}

.account-name {
  font-family: var(--display);
  font-size: 15px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.grid-2,
.grid-3,
.jump-grid {
  display: grid;
  gap: 12px;
}

.grid-2 {
  grid-template-columns: repeat(2, 1fr);
}

.grid-3 {
  grid-template-columns: repeat(3, 1fr);
}

.stat-row {
  margin-top: 14px;
}

.stat {
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--ym-bg-soft);
  border: 1px solid var(--ym-border-faint);
}

.stat-t,
.stat-s,
.stat-v {
  display: block;
}

.stat-t {
  font-size: 10px;
  font-weight: 700;
  color: var(--ym-text-light);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  font-family: var(--mono);
}

.stat-v {
  font-family: var(--display);
  font-size: 19px;
  font-weight: 700;
  margin-top: 4px;
}

.stat-v.blue {
  color: var(--ym-campus-blue);
}

.stat-v.film {
  color: var(--ym-film);
}

.stat-v.green {
  color: var(--ym-campus-green);
}

.danger-text {
  color: var(--ym-danger);
}

.chev {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ym-text-light);
  background: var(--ym-bg-soft);
  border: 1px solid var(--ym-border-faint);
  flex-shrink: 0;
}

.info-block {
  padding: 14px 16px;
  margin-top: 14px;
  background: rgba(79, 111, 143, 0.05);
  border: 1px solid rgba(79, 111, 143, 0.14);
  border-radius: 12px;
  font-size: 12px;
  color: var(--ym-text-sub);
  line-height: 1.7;
}

.info-block.film {
  background: rgba(196, 111, 63, 0.06);
  border-color: rgba(196, 111, 63, 0.18);
}

.info-block.danger {
  background: rgba(180, 74, 58, 0.05);
  border-color: rgba(180, 74, 58, 0.2);
  color: var(--ym-danger);
}

.device-list {
  gap: 8px;
}

.device {
  gap: 12px;
  padding: 10px 12px;
  border-radius: 11px;
  background: var(--ym-bg-soft);
  border: 1px solid var(--ym-border-faint);
}

.device.cur {
  border-color: rgba(111, 139, 104, 0.3);
  background: rgba(111, 139, 104, 0.05);
}

.device-ic {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ym-text-sub);
  font-weight: 700;
}

.device-ic.current {
  background: var(--ym-campus-green);
  border-color: var(--ym-campus-green);
  color: #fff;
}

:global(.settings-page .device-ic svg) {
  width: 14px !important;
  height: 14px !important;
  display: block;
  flex-shrink: 0;
}

.device-t {
  font-size: 12.5px;
  font-weight: 600;
}

.inline-foot {
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  font-size: 11.5px;
  color: var(--ym-text-sub);
}

.jump-grid {
  grid-template-columns: repeat(3, 1fr);
}

.jump-card {
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  border-radius: 14px;
  background: var(--ym-bg-soft);
  border: 1px solid var(--ym-border-faint);
  transition: 0.18s;
}

.jump-card:hover {
  background: var(--ym-paper);
  border-color: var(--ym-primary);
  transform: translateY(-2px);
}

.jump-ic {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  font-family: var(--display);
  font-weight: 700;
}

.jump-title {
  display: block;
  font-size: 13.5px;
  font-weight: 600;
}

.jump-desc {
  display: block;
  margin-top: 3px;
}

.seg {
  display: inline-flex;
  flex-wrap: wrap;
  background: var(--ym-bg-soft);
  border: 1px solid var(--ym-border-faint);
  border-radius: 10px;
  padding: 3px;
  gap: 2px;
}

.seg-btn {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ym-text-sub);
  padding: 7px 12px;
  border-radius: 7px;
}

.seg-btn.on {
  background: var(--ym-paper);
  color: var(--ym-primary);
  box-shadow: 0 1px 3px rgba(55, 42, 28, 0.1);
}

.policy {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--ym-bg-soft);
  border: 1px solid var(--ym-border-faint);
  margin-bottom: 10px;
}

.policy-v {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: var(--ym-primary-light);
  color: var(--ym-primary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--display);
  font-weight: 700;
  flex-shrink: 0;
}

.policy-tt {
  font-size: 13px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.danger-zone {
  border: 1.5px dashed rgba(180, 74, 58, 0.3);
  background: rgba(180, 74, 58, 0.03);
  border-radius: 16px;
  padding: 8px 20px;
}

.reduce-motion * {
  transition: none !important;
  animation: none !important;
}

@media (prefers-reduced-motion: reduce) {
  .settings-page * {
    transition: none !important;
    animation: none !important;
  }
}

@media (max-width: 920px) {
  .settings-shell {
    display: flex;
    flex-direction: column;
    padding: 12px 12px 32px;
  }

  .sidebar {
    display: none;
  }

  .mobile-nav {
    display: flex;
    gap: 7px;
    overflow-x: auto;
    padding: 4px;
    margin-bottom: 12px;
    background: var(--ym-paper);
    border: 1px solid var(--ym-border-faint);
    border-radius: 14px;
  }

  .mn-item {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-shrink: 0;
    padding: 8px 12px;
    border-radius: 10px;
    color: var(--ym-text-sub);
    font-size: 12px;
    font-weight: 600;
  }

  .mn-item.on {
    background: var(--ym-primary-light);
    color: var(--ym-primary);
  }

  .mn-ic {
    width: 22px;
    height: 22px;
    border-radius: 7px;
    overflow: hidden;
  }

  .topbar {
    padding: 0 12px;
  }

  .tb-btn.ghost,
  .dirty {
    display: none;
  }

  .page-head,
  .row,
  .inline-foot {
    flex-direction: column;
    align-items: stretch;
  }

  .row-r {
    justify-content: flex-start;
  }

  .grid-2,
  .grid-3,
  .jump-grid {
    grid-template-columns: 1fr;
  }
}
</style>
