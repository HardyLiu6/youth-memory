<template>
  <YmPage>
    <view class="home-hero ym-animate-rise">
      <view class="home-eyebrow">
        <wd-tag type="primary" plain>青春纪念册</wd-tag>
      </view>
      <view class="home-title">青春档案馆</view>
      <view class="home-subtitle">把大学存档，把未来连起来。</view>
      <view class="home-copy">
        保存毕业合影、班级回忆和城市近况，让可信同学在未来仍能温和地找到彼此。
      </view>
    </view>

    <YmSectionTitle
      title="今日回忆"
      subtitle="先用一张卡片确认组件、主题和 UnoCSS shortcuts 都已接入"
    />

    <YmMemoryCard
      title="毕业合影留在这里"
      description="那天的风、操场边的树影、还有毕业照里没来得及说完的话，都会慢慢沉淀成班级共同的档案。"
      image-url="/static/logo.png"
      meta="2026 · 班级回忆"
      highlight="示例"
      :tags="['毕业合影', '班级回忆', '照片优先']"
    />

    <YmSectionTitle title="下一步" subtitle="业务页面逐步接入真实 API 前，先保留明确的空状态" />

    <YmEmpty
      title="回忆墙暂未开放"
      description="一期先完成资料、同学录与蹭饭地图闭环，回忆墙会在后续版本独立实现。"
      action-text="看看蹭饭地图"
      @action="goFoodMap"
    />

    <view class="home-actions">
      <wd-button type="primary" block custom-class="home-action-button" @click="goLogin">
        登录
      </wd-button>
      <wd-button block plain custom-class="home-action-button" @click="goRegister">
        注册
      </wd-button>
    </view>

    <view class="home-footer">
      成员可信 · 城市级展示 · 隐私默认保护
    </view>
  </YmPage>
</template>

<script setup lang="ts">
import YmEmpty from '@/components/ym-empty/ym-empty.vue'
import YmMemoryCard from '@/components/ym-memory-card/ym-memory-card.vue'
import YmPage from '@/components/ym-page/ym-page.vue'
import YmSectionTitle from '@/components/ym-section-title/ym-section-title.vue'

function goLogin() {
  // 登录页将在 auth 模块实现
  uni.showToast({ title: '登录功能开发中', icon: 'none' });
}

function goRegister() {
  uni.showToast({ title: '注册功能开发中', icon: 'none' });
}

function goFoodMap() {
  uni.switchTab({ url: '/pages/food-map/index' })
}
</script>

<style lang="scss" scoped>
.home-hero {
  padding: 56rpx 8rpx 18rpx;
}

.home-eyebrow {
  display: flex;
  margin-bottom: 24rpx;
}

.home-title {
  font-size: 56rpx;
  font-weight: 700;
  line-height: 1.15;
  color: var(--ym-text-main);
}

.home-subtitle {
  margin-top: 14rpx;
  font-size: 30rpx;
  color: var(--ym-primary);
}

.home-copy {
  max-width: 620rpx;
  margin-top: 28rpx;
  font-size: 28rpx;
  line-height: 1.75;
  color: var(--ym-text-sub);
}

.home-actions {
  display: grid;
  gap: 20rpx;
  margin-top: 36rpx;
}

:deep(.home-action-button) {
  height: 88rpx;
  border-radius: 999rpx;
}

.home-footer {
  padding: 42rpx 0 28rpx;
  font-size: 24rpx;
  color: var(--ym-text-light);
  text-align: center;
}
</style>
