<template>
  <view class="edit-page">
    <YmNavbar title="编辑资料" show-back />

    <template v-if="loading && !profile">
      <view class="edit-loading">加载中…</view>
    </template>
    <template v-else>
      <view class="ym-section">
        <YmSectionTitle title="基本信息" />
      </view>
      <view class="edit-card">
        <wd-input
          v-model="form.nickname"
          label="昵称"
          placeholder="展示名称"
          clearable
          custom-class="edit-input"
        />
        <wd-input
          v-model="form.realName"
          label="真实姓名"
          placeholder="仅用于审核，默认不展示"
          clearable
          custom-class="edit-input"
        />
        <wd-input
          v-model="form.className"
          label="班级"
          placeholder="审核辅助信息"
          clearable
          custom-class="edit-input"
        />
        <wd-input
          v-model="form.major"
          label="专业"
          placeholder="审核辅助信息"
          clearable
          custom-class="edit-input"
        />
        <wd-input
          v-model="graduationYearStr"
          label="毕业年份"
          placeholder="如 2026"
          type="number"
          clearable
          custom-class="edit-input"
        />
        <wd-input
          v-model="form.bio"
          label="一句话介绍"
          placeholder="说说你的近况"
          clearable
          custom-class="edit-input"
        />
      </view>

      <view class="ym-section">
        <YmSectionTitle title="当前状态" />
      </view>
      <view class="edit-card">
        <wd-picker
          v-model="form.currentStatus"
          label="当前状态"
          :columns="statusColumns"
          placeholder="选择当前状态"
          custom-class="edit-picker"
        />
      </view>

      <view class="ym-section">
        <YmSectionTitle title="展示设置" />
      </view>
      <view class="edit-card edit-switches">
        <view class="edit-switch-row">
          <view class="edit-switch-label">
            <view class="edit-switch-title">展示真实姓名</view>
            <view class="edit-switch-desc">默认关闭</view>
          </view>
          <wd-switch v-model="form.showRealName" />
        </view>
        <view class="edit-switch-row">
          <view class="edit-switch-label">
            <view class="edit-switch-title">展示头像</view>
            <view class="edit-switch-desc">开启后仅已验证用户可见</view>
          </view>
          <wd-switch v-model="form.showAvatar" />
        </view>
        <view class="edit-switch-row">
          <view class="edit-switch-label">
            <view class="edit-switch-title">出现在同学录</view>
            <view class="edit-switch-desc">directory_visible</view>
          </view>
          <wd-switch v-model="form.directoryVisible" />
        </view>
      </view>

      <view class="edit-actions">
        <wd-button
          type="primary"
          block
          :loading="saving"
          custom-class="edit-save-btn"
          @click="onSave"
        >
          保存
        </wd-button>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import YmSectionTitle from '@/components/ym-section-title/ym-section-title.vue'
import { useProfile } from '@/modules/profile/use-profile'
import { CURRENT_STATUS_OPTIONS } from '@/modules/profile/config'
import type { UpdateMyProfilePayload, CurrentStatus } from '@/types'

const { profile, loading, saving, loadProfile, updateProfile } = useProfile()

const form = reactive<UpdateMyProfilePayload>({
  nickname: '',
  realName: '',
  className: '',
  major: '',
  graduationYear: null,
  currentCityCode: null,
  bio: '',
  currentStatus: null,
  showRealName: false,
  showAvatar: false,
  directoryVisible: false,
})

const graduationYearStr = ref('')

const statusColumns = computed(() =>
  CURRENT_STATUS_OPTIONS.map((o) => ({ label: o.label, value: o.value })),
)

onMounted(async () => {
  await loadProfile()
  if (profile.value) {
    form.nickname = profile.value.nickname || ''
    form.realName = profile.value.realName || ''
    form.className = profile.value.className || ''
    form.major = profile.value.major || ''
    form.graduationYear = profile.value.graduationYear
    form.currentCityCode = profile.value.currentCityCode
    graduationYearStr.value = profile.value.graduationYear?.toString() || ''
    form.bio = profile.value.bio || ''
    form.currentStatus = profile.value.currentStatus
    form.showRealName = profile.value.showRealName
    form.showAvatar = profile.value.showAvatar
    form.directoryVisible = profile.value.directoryVisible
  }
})

watch(graduationYearStr, (val) => {
  const year = parseInt(val, 10)
  form.graduationYear = isNaN(year) ? null : year
})

async function onSave() {
  // 验证
  if (form.nickname && form.nickname.length > 64) {
    uni.showToast({ title: '昵称不超过 64 个字符', icon: 'none' })
    return
  }
  if (form.realName && form.realName.length > 64) {
    uni.showToast({ title: '姓名不超过 64 个字符', icon: 'none' })
    return
  }

  const ok = await updateProfile({ ...form })
  if (ok) {
    uni.showToast({ title: '保存成功', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 1000)
  } else {
    uni.showToast({ title: '保存失败', icon: 'none' })
  }
}
</script>

<style lang="scss" scoped>
.edit-page {
  min-height: 100vh;
  padding: 0 36rpx 48rpx;
}

.edit-loading {
  padding: 120rpx 0;
  text-align: center;
  font-size: 28rpx;
  color: var(--ym-text-sub);
}

.edit-card {
  padding: 8rpx 28rpx;
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 24rpx;
}

:deep(.edit-input) {
  padding: 24rpx 0;
  border-bottom: 1rpx solid var(--ym-border-light);
}

:deep(.edit-input:last-child) {
  border-bottom: 0;
}

:deep(.edit-picker) {
  padding: 24rpx 0;
}

.edit-switches {
  padding: 0 28rpx;
}

.edit-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  padding: 28rpx 0;
  border-bottom: 1rpx solid var(--ym-border-light);
}

.edit-switch-row:last-child {
  border-bottom: 0;
}

.edit-switch-label {
  flex: 1;
}

.edit-switch-title {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.edit-switch-desc {
  margin-top: 6rpx;
  font-size: 24rpx;
  color: var(--ym-text-sub);
}

.edit-actions {
  margin-top: 40rpx;
}

:deep(.edit-save-btn) {
  height: 88rpx;
  border-radius: 999rpx;
}
</style>
