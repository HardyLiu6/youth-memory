<template>
  <view class="admin-page">
    <YmNavbar title="管理后台" show-back />

    <view class="admin-tabs">
      <view
        v-for="tab in ADMIN_TABS"
        :key="tab.key"
        :class="['admin-tab', { active: activeTab === tab.key }]"
        @tap="activeTab = tab.key"
      >
        {{ tab.label }}
      </view>
    </view>

    <view class="admin-content">
      <!-- 用户审核 -->
      <template v-if="activeTab === 'users'">
        <view class="admin-placeholder">
          <view class="admin-placeholder-icon">
            <wd-icon name="user" size="36px" />
          </view>
          <view class="admin-placeholder-title">用户审核</view>
          <view class="admin-placeholder-desc">
            管理员可在此审核注册用户、拒绝、禁用或启用账号。
          </view>
          <view class="admin-todo-tag">待实现</view>
        </view>
      </template>

      <!-- 邀请码 -->
      <template v-if="activeTab === 'invite-codes'">
        <view class="admin-placeholder">
          <view class="admin-placeholder-icon">
            <wd-icon name="gift" size="36px" />
          </view>
          <view class="admin-placeholder-title">邀请码管理</view>
          <view class="admin-placeholder-desc">
            创建、禁用邀请码，查看使用次数与有效期。
          </view>
          <view class="admin-todo-tag">待实现</view>
        </view>
      </template>

      <!-- 地图治理 -->
      <template v-if="activeTab === 'food-map'">
        <view class="admin-placeholder">
          <view class="admin-placeholder-icon">
            <wd-icon name="location" size="36px" />
          </view>
          <view class="admin-placeholder-title">地图治理</view>
          <view class="admin-placeholder-desc">
            查询异常地图资料，隐藏或恢复正常状态。
          </view>
          <view class="admin-todo-tag">待实现</view>
        </view>
      </template>

      <!-- 审计日志 -->
      <template v-if="activeTab === 'audit-logs'">
        <view class="admin-placeholder">
          <view class="admin-placeholder-icon">
            <wd-icon name="notes" size="36px" />
          </view>
          <view class="admin-placeholder-title">审计日志</view>
          <view class="admin-placeholder-desc">
            查看管理员操作的脱敏审计记录。
          </view>
          <view class="admin-todo-tag">待实现</view>
        </view>
      </template>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import { ADMIN_TABS, type AdminTabKey } from '@/modules/admin/config'

const activeTab = ref<AdminTabKey>('users')
</script>

<style lang="scss" scoped>
.admin-page {
  min-height: 100vh;
  padding: 0 36rpx 48rpx;
}

.admin-tabs {
  display: flex;
  gap: 16rpx;
  overflow-x: auto;
  padding: 16rpx 0 24rpx;
  white-space: nowrap;
}

.admin-tab {
  padding: 14rpx 28rpx;
  font-size: 26rpx;
  font-weight: 500;
  color: var(--ym-text-sub);
  background: var(--ym-paper);
  border: 1rpx solid var(--ym-border-light);
  border-radius: 999rpx;
  flex-shrink: 0;
}

.admin-tab.active {
  background: var(--ym-primary);
  border-color: var(--ym-primary);
  color: #fff;
}

.admin-content {
  margin-top: 8rpx;
}

.admin-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 80rpx 40rpx;
  text-align: center;
}

.admin-placeholder-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 128rpx;
  height: 128rpx;
  margin-bottom: 32rpx;
  color: var(--ym-primary);
  background: var(--ym-primary-light);
  border-radius: 50%;
}

.admin-placeholder-title {
  font-size: 36rpx;
  font-weight: 600;
  color: var(--ym-text-main);
}

.admin-placeholder-desc {
  margin-top: 16rpx;
  max-width: 480rpx;
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ym-text-sub);
}

.admin-todo-tag {
  margin-top: 24rpx;
  padding: 8rpx 20rpx;
  font-size: 22rpx;
  font-weight: 600;
  color: var(--ym-film);
  background: rgba(196, 111, 63, 0.1);
  border-radius: 999rpx;
}
</style>
