<template>
  <view v-if="accessState === 'active'" class="page" :data-accent="cardAccent.toLowerCase()">
    <nav class="topbar">
      <view class="tb-l">
        <view class="brand"><text class="mark">档</text><text>青春档案馆</text></view>
        <view class="crumb-back" @tap="goBack">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 18l-6-6 6-6" /></svg>
          <text>返回</text>
        </view>
        <view class="crumb-back dashboard-link" @tap="goDashboard">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12l9-9 9 9" /><path d="M5 10v10h14V10" /></svg>
          <text>回主页</text>
        </view>
      </view>
      <view class="tb-r">
        <text v-if="dirtyCount > 0" class="dirty"><text class="d" />{{ dirtyCount }} 项未保存</text>
        <button
          id="profile-preview-trigger"
          type="button"
          tabindex="0"
          class="tb-btn ghost profile-preview-trigger"
          @click="openPreview()"
          @keydown.enter.prevent.stop="activateProfileControl($event, () => openPreview())"
          @keydown.space.prevent.stop="activateProfileControl($event, () => openPreview())"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
          <text>预览公开主页</text>
        </button>
        <button
          type="button"
          tabindex="0"
          class="tb-btn primary profile-save-button"
          :class="{ loading: profileMutationLock.busy.value || profilePageLoad.loading.value || foodMapDependencies.loading.value }"
          :disabled="profileMutationLock.busy.value || !foodMapDependencies.canSave.value || !profilePageLoad.canSave.value"
          :aria-disabled="profileMutationLock.busy.value || !foodMapDependencies.canSave.value || !profilePageLoad.canSave.value"
          :aria-busy="profileMutationLock.busy.value || profilePageLoad.loading.value || foodMapDependencies.loading.value"
          @click.stop="saveAll"
          @keydown.enter.prevent.stop="activateProfileControl($event, saveAll, profileMutationLock.busy.value || !foodMapDependencies.canSave.value || !profilePageLoad.canSave.value)"
          @keydown.space.prevent.stop="activateProfileControl($event, saveAll, profileMutationLock.busy.value || !foodMapDependencies.canSave.value || !profilePageLoad.canSave.value)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" /></svg>
          <text>{{ profilePageLoad.loading.value || foodMapDependencies.loading.value ? '加载中…' : profilePageLoad.error.value ? '个人资料未就绪' : foodMapDependencies.error.value ? '地图资料未就绪' : saveController.saving.value ? '保存中…' : cardBackgroundActionBusy ? '名片背景上传中…' : '保存资料' }}</text>
        </button>
      </view>
    </nav>

    <view
      v-if="profilePageLoad.error.value"
      class="foodmap-global-status error"
      role="alert"
      aria-live="assertive"
    >
      <text>个人资料加载失败，请重试</text>
      <button type="button" class="foodmap-global-retry" @click="retryProfilePageLoad">重新加载个人资料</button>
    </view>
    <view
      v-else-if="profilePageLoad.loading.value || foodMapDependencies.loading.value"
      class="foodmap-global-status"
      role="status"
      aria-live="polite"
    >
      <text>{{ profilePageLoad.loading.value ? '正在加载个人资料与地图资料，加载完成后即可编辑保存' : '正在重新加载地图资料，加载完成后即可保存' }}</text>
    </view>
    <view
      v-else-if="foodMapDependencies.error.value"
      class="foodmap-global-status error"
      role="alert"
      aria-live="assertive"
    >
      <text>{{ foodMapDependencies.error.value ? '地图资料加载失败，请重试' : '' }}</text>
      <button type="button" class="foodmap-global-retry" @click="retryFoodMapDependencies">重新加载地图资料</button>
    </view>

    <view class="profile-center-shell">
      <aside class="sidebar">
        <view class="sb-head">
          <text class="sb-eyebrow">Personal Center</text>
          <view class="sb-title"><text>个人中心</text><text class="cnt">4 模块</text></view>
        </view>

        <view class="nav-group">
          <text class="nav-label">资料模块</text>
          <button
            v-for="item in navItems"
            :key="item.key"
            type="button"
            tabindex="0"
            class="nav-item"
            :class="{ on: activePane === item.key }"
            :data-nav="item.key"
            :aria-pressed="activePane === item.key"
            @click="setPane(item.key)"
            @keydown.enter.prevent.stop="activateProfileControl($event, () => setPane(item.key))"
            @keydown.space.prevent.stop="activateProfileControl($event, () => setPane(item.key))"
          >
            <view class="nav-ic" :style="{ background: item.background }" v-html="item.icon" />
            <view class="nav-tx"><text class="nav-b">{{ item.label }}</text><text>{{ item.desc }}</text></view>
          </button>
        </view>

        <view class="nav-group">
          <text class="nav-label">系统</text>
          <button
            type="button"
            tabindex="0"
            class="nav-item settings-entry"
            @click="openSettings"
            @keydown.enter.prevent.stop="activateProfileControl($event, openSettings)"
            @keydown.space.prevent.stop="activateProfileControl($event, openSettings)"
          >
            <view class="nav-ic muted">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" /></svg>
            </view>
            <view class="nav-tx"><text class="nav-b">系统设置</text><text>展示 · 隐私 · 账号</text></view>
            <text class="nav-soon">进入</text>
          </button>
        </view>

        <view class="sb-foot">
          <view class="ft-top"><text class="ft-lab">资料完整度</text><text class="ft-val">{{ completion }}%</text></view>
          <view class="ft-bar"><view class="ft-fill" :style="{ width: `${completion}%` }" /></view>
          <text class="ft-hint">完善基本资料与联系方式可提升完整度。展示与账号偏好可在系统设置维护。</text>
        </view>
      </aside>

      <main class="content">
        <view class="mobile-nav">
          <view
            v-for="item in navItems"
            :key="item.key"
            class="mn-item"
            :class="{ on: activePane === item.key }"
            :data-nav="item.key"
            role="button"
            tabindex="0"
            :aria-pressed="activePane === item.key"
            @tap="setPane(item.key)"
            @keydown.enter.prevent="setPane(item.key)"
            @keydown.space.prevent="setPane(item.key)"
          >
            <text class="mn-ic" :style="{ background: item.color }" v-html="item.mobileIcon" />
            <text>{{ item.label }}</text>
          </view>
        </view>

        <view class="module-head">
          <view class="mh-l">
            <view class="mh-ic" :style="{ background: activeModule.background }" v-html="activeModule.headIcon" />
            <view><text class="mh-tt">{{ activeModule.label }}</text><text class="mh-ts">{{ activeModule.subtitle }}</text></view>
          </view>
          <view class="mh-r"><text class="stamp" :class="activeModuleStatusClass">{{ activeModuleStatus }}</text></view>
        </view>

        <view class="pane-wrap">
          <section v-show="activePane === 'card'" class="pane active" data-pane="card">
            <YmScrollPanel class="pane-scroll">
              <view class="card-edit">
                <view class="card-preview-wrap">
                  <view class="card-preview-label">
                    <text class="live" />
                    <view>
                      <text class="card-preview-title">公开名片预览</text>
                      <text class="card-preview-boundary">保存后会同步到同学可见的公开主页</text>
                    </view>
                  </view>
                  <view
                    class="business-card"
                    :class="[`bg-${cardBackground.toLowerCase()}`, `avatar-${avatarShape.toLowerCase()}`]"
                    :data-bg="cardBackground.toLowerCase()"
                    :data-accent="cardAccent.toLowerCase()"
                    :data-avatar-shape="avatarShape.toLowerCase()"
                    :style="cardPreviewBackgroundStyle"
                  >
                    <view class="bc-texture" />
                    <view class="bc-deco" />
                    <view class="bc-inner">
                      <view class="avatar-zone">
                        <view class="avatar-ring">
                          <image v-if="avatarUrl && showCard.avatar" class="bc-avatar image-avatar" :src="avatarUrl" mode="aspectFill" />
                          <view v-else class="bc-avatar" @tap="chooseAvatar">
                            <text>{{ avatarText }}</text>
                            <view class="bc-avatar-hint">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" /><circle cx="12" cy="13" r="4" /></svg>
                              <text>换头像</text>
                            </view>
                          </view>
                          <text class="bc-avatar-status" />
                        </view>
                      </view>
                      <view class="bc-info">
                        <view class="bc-name-row">
                          <text class="bc-name">{{ displayName }}</text>
                          <view v-if="showCard.badge && form.showRealName" class="bc-real-badge">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z" /></svg>
                            <text>{{ maskedRealName }}</text>
                          </view>
                        </view>
                        <view v-if="showCard.bio" class="bc-bio-row"><text class="bc-bio">{{ form.bio }}</text></view>
                        <view class="bc-chips">
                          <text v-if="showCard.city" class="bc-chip city">{{ currentCityName }}</text>
                          <text v-if="showCard.year && form.graduationYear" class="bc-chip year">{{ form.graduationYear }} 届</text>
                          <text v-if="showCard.className" class="bc-chip cls">{{ form.className }}</text>
                          <text v-if="showCard.status" class="bc-chip status">{{ currentStatusLabel }}</text>
                        </view>
                      </view>
                      <view class="bc-actions">
                        <button
                          type="button"
                          class="bc-act-btn avatar-upload-button"
                          tabindex="0"
                          role="button"
                          aria-label="上传或替换头像"
                          :aria-disabled="avatarActionBusy"
                          :aria-busy="avatarActionBusy"
                          :disabled="avatarActionBusy"
                          @click="chooseAvatar"
                          @keydown.enter.prevent.stop="chooseAvatar"
                          @keydown.space.prevent.stop="chooseAvatar"
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" /><circle cx="12" cy="13" r="4" /></svg>
                          <text class="tooltip">上传或替换头像</text>
                        </button>
                        <button
                          type="button"
                          class="bc-act-btn card-background-upload-button"
                          tabindex="0"
                          role="button"
                          aria-label="上传名片背景"
                          :aria-disabled="cardBackgroundActionBusy"
                          :aria-busy="cardBackgroundActionBusy"
                          :disabled="cardBackgroundActionBusy"
                          @click="chooseCardBackground"
                          @keydown.enter.prevent.stop="chooseCardBackground"
                          @keydown.space.prevent.stop="chooseCardBackground"
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 16l4-4 3 3 4-5 5 6" /><path d="M4 4h16v16H4z" /></svg>
                          <text class="tooltip">上传背景</text>
                        </button>
                        <button
                          id="profile-card-preview-trigger"
                          type="button"
                          tabindex="0"
                          class="bc-act-btn primary card-preview-trigger"
                          title="预览公开主页"
                          aria-label="预览公开主页"
                          @click="openPreview('profile-card-preview-trigger')"
                          @keydown.enter.prevent.stop="activateProfileControl($event, () => openPreview('profile-card-preview-trigger'))"
                          @keydown.space.prevent.stop="activateProfileControl($event, () => openPreview('profile-card-preview-trigger'))"
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                          <text class="tooltip">预览公开主页</text>
                        </button>
                      </view>
                    </view>
                  </view>
                </view>

                <view class="card-controls">
                  <view class="ce-group">
                    <view class="ce-glabel">名片纹样 <text class="ce-hint">保存后同步到公开主页</text></view>
                    <view class="bg-pool">
                      <button
                        v-for="bg in backgroundOptions"
                        :key="bg.value"
                        type="button"
                        class="bg-swatch"
                        :class="[{ on: cardBackground === bg.value }, `swatch-${bg.value}`]"
                        :data-bg="bg.value"
                        :data-name="bg.label"
                        :aria-label="`使用${bg.label}名片纹样`"
                        :aria-pressed="cardBackground === bg.value"
                        :disabled="profileMutationLock.busy.value"
                        :aria-disabled="profileMutationLock.busy.value"
                        @click="setBackground(bg.value)"
                      />
                    </view>
                  </view>

                  <view class="ce-group">
                    <view class="ce-glabel">名片上展示的内容 <text class="ce-hint">内容由基本资料编辑，这里只控制是否展示</text></view>
                    <view class="switch-grid">
                      <view v-for="item in cardSwitches" :key="item.key" class="ce-switch-row">
                        <view class="l"><text class="row-title">{{ item.title }}</text><text>{{ item.desc }}</text></view>
                        <view class="switch" :class="{ on: showCard[item.key] }" :data-card="item.key" @tap="toggleCardSwitch(item.key)" />
                      </view>
                    </view>
                  </view>

                  <view class="ce-group">
                    <view class="ce-glabel">强调色 <text class="ce-hint">影响徽章、操作按钮、装饰线</text></view>
                    <view class="accent-pool">
                      <view v-for="accent in accentOptions" :key="accent.value" class="accent-swatch" :class="{ on: cardAccent === accent.value }" :data-accent="accent.value" :style="{ background: accent.color }" @tap="cardAccent = accent.value" />
                    </view>
                  </view>

                  <view class="ce-group">
                    <view class="ce-glabel">头像 <text class="ce-hint">点击预览头像或右侧按钮上传</text></view>
                    <view class="shape-pool">
                      <view class="shape-opt" :class="{ on: avatarShape === 'CIRCLE' }" data-shape="circle" @tap="avatarShape = 'CIRCLE'"><text class="demo circle" />圆形</view>
                      <view class="shape-opt" :class="{ on: avatarShape === 'SQUIRCLE' }" data-shape="squircle" @tap="avatarShape = 'SQUIRCLE'"><text class="demo squircle" />圆角方形</view>
                    </view>
                  </view>
                </view>
              </view>
            </YmScrollPanel>
          </section>

          <section v-show="activePane === 'info'" class="pane active" data-pane="info">
            <YmScrollPanel class="pane-scroll">
              <view class="form-grid">
                <view class="fg-item">
                  <view class="fg-label">昵称 <text class="vis-hint on">对外可见</text></view>
                  <input class="fg-input" :value="form.nickname" @input="onTextInput($event, 'nickname')" />
                </view>
                <view class="fg-item">
                  <view class="fg-label">真实姓名 <text class="vis-hint" :class="{ on: form.showRealName }">{{ form.showRealName ? '已开启展示' : '未公开' }}</text></view>
                  <view class="fg-with-switch">
                    <input class="fg-input" :value="form.realName" @input="onTextInput($event, 'realName')" />
                    <view class="switch" :class="{ on: form.showRealName }" @tap="form.showRealName = !form.showRealName; markDirty()" />
                  </view>
                </view>
                <view class="fg-item">
                  <view class="fg-label">毕业年份 <text class="vis-hint on">对外可见</text></view>
                  <input class="fg-input mono" :value="graduationYearInput" type="number" @input="onYearInput" />
                </view>
                <view class="fg-item">
                  <view class="fg-label">班级 <text class="vis-hint on">对外可见</text></view>
                  <input class="fg-input" :value="form.className" @input="onTextInput($event, 'className')" />
                </view>
                <view class="fg-item">
                  <view class="fg-label">专业 <text class="vis-hint on">对外可见</text></view>
                  <input class="fg-input" :value="form.major" @input="onTextInput($event, 'major')" />
                </view>
                <view class="fg-item">
                  <view class="fg-label">当前状态 <text class="vis-hint on">对外可见</text></view>
                  <picker :range="statusPickerLabels" :value="statusPickerIndex" @change="onStatusPick">
                    <view class="fg-select">{{ currentStatusLabel }}</view>
                  </picker>
                </view>
                <view class="fg-item fg-full">
                  <view class="fg-label">一句话介绍 <text class="vis-hint on">对外可见</text></view>
                  <textarea class="fg-textarea" :value="form.bio" maxlength="80" placeholder="用一句话介绍现在的自己..." @input="onTextInput($event, 'bio')" />
                </view>
                <view class="fg-item fg-full">
                  <view class="vis-row avatar-visibility-row">
                    <view class="vl">
                      <view class="vi film"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.8 3.1-6.5 7-6.5s7 2.7 7 6.5" /></svg></view>
                      <view>
                        <text class="vt">对同学展示头像</text>
                        <text class="vd">只有你主动开启后，其他已验证同学才可查看；关闭后立即隐藏</text>
                      </view>
                    </view>
                    <button
                      type="button"
                      class="switch avatar-visibility-switch"
                      tabindex="0"
                      :class="{ on: form.showAvatar }"
                      role="switch"
                      :aria-checked="form.showAvatar"
                      aria-label="对同学展示头像"
                      @click="toggleAvatarVisibility"
                      @keydown.enter.prevent.stop="toggleAvatarVisibility"
                      @keydown.space.prevent.stop="toggleAvatarVisibility"
                    />
                  </view>
                </view>
              </view>
              <text class="fg-help">名片纹样、背景和展示开关保存后会同步到同学可见的公开主页。</text>
            </YmScrollPanel>
          </section>

          <section v-show="activePane === 'foodmap'" class="pane active" data-pane="foodmap">
            <YmScrollPanel class="pane-scroll">
              <view v-if="foodMapDependencies.loading.value" class="foodmap-dependency-state">
                <text class="foodmap-dependency-title">正在加载蹭饭资料…</text>
                <text class="foodmap-dependency-desc">地图选项、开放城市和当前展示状态加载完成后即可编辑保存</text>
              </view>
              <view v-else-if="foodMapDependencies.error.value" class="foodmap-dependency-state error">
                <text class="foodmap-dependency-title">暂时无法加载蹭饭资料</text>
                <text class="foodmap-dependency-desc">{{ foodMapDependencies.error.value }}</text>
                <button type="button" class="foodmap-retry-btn" @click="retryFoodMapDependencies">重新加载</button>
              </view>
              <template v-else>
                <view class="form-grid">
                <view class="fg-item fg-full">
                  <view class="fg-label">居住地址 <text class="vis-hint" :class="{ on: foodMapVisibilityState.publiclyVisible }">{{ foodMapModerationHidden ? '治理隐藏' : foodMapVisibilityState.label }}</text></view>
                  <YmAddressCascade
                    :model-value="addressValue"
                    :authoritative-revision="addressSelectionGuard.revision.value"
                    @update:model-value="onAddressChange"
                  />
                  <view class="precision-row">
                    <view class="precision-seg">
                      <button
                        v-for="p in precisionOptions"
                        :key="p.value"
                        type="button"
                        tabindex="0"
                        class="seg-btn"
                        :class="{ on: foodForm.locationPrecision === p.value }"
                        :aria-pressed="foodForm.locationPrecision === p.value"
                        @click="setPrecision(p.value)"
                        @keydown.enter.prevent.stop="activateProfileControl($event, () => setPrecision(p.value))"
                        @keydown.space.prevent.stop="activateProfileControl($event, () => setPrecision(p.value))"
                      >
                        {{ p.label }}
                      </button>
                    </view>
                    <button
                      id="profile-map-picker-trigger"
                      type="button"
                      tabindex="0"
                      class="mp-btn"
                      :disabled="foodForm.locationPrecision === 'CITY'"
                      :aria-disabled="foodForm.locationPrecision === 'CITY'"
                      @click="openMapPicker"
                      @keydown.enter.prevent.stop="activateProfileControl($event, openMapPicker, foodForm.locationPrecision === 'CITY')"
                      @keydown.space.prevent.stop="activateProfileControl($event, openMapPicker, foodForm.locationPrecision === 'CITY')"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
                      <text>地图选点</text>
                    </button>
                    <button
                      type="button"
                      tabindex="0"
                      class="mp-btn locate-btn"
                      :class="{ loading: locatingAddress }"
                      :disabled="!canUseCurrentLocation"
                      :aria-disabled="!canUseCurrentLocation"
                      :aria-busy="locatingAddress"
                      @click="useCurrentLocation"
                      @keydown.enter.prevent.stop="activateProfileControl($event, useCurrentLocation, !canUseCurrentLocation)"
                      @keydown.space.prevent.stop="activateProfileControl($event, useCurrentLocation, !canUseCurrentLocation)"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M19.07 4.93l-2.12 2.12M7.05 16.95l-2.12 2.12" /></svg>
                      <text>{{ locatingAddress ? '定位中' : '使用当前位置' }}</text>
                    </button>
                  </view>
                  <view class="mp-result"><text class="mp-tag">{{ precisionLabel }}</text><text>{{ locationSummary }}</text></view>
                  <view v-if="locationAssistMessage" class="location-assist-note" :class="locationAssistTone">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path v-if="locationAssistTone === 'error'" d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /><path v-else d="M20 6L9 17l-5-5" /></svg>
                    <text>{{ locationAssistMessage }}</text>
                  </view>
                </view>
                <view class="fg-item fg-full">
                  <view class="fg-label">约饭状态</view>
                  <view class="opt-grid">
                    <button
                      v-for="s in availabilityOptions"
                      :key="s.value"
                      type="button"
                      tabindex="0"
                      class="opt-card"
                      :class="{ on: foodForm.status === s.value }"
                      :aria-pressed="foodForm.status === s.value"
                      @click="setAvailabilityStatus(s.value)"
                      @keydown.enter.prevent.stop="activateProfileControl($event, () => setAvailabilityStatus(s.value))"
                      @keydown.space.prevent.stop="activateProfileControl($event, () => setAvailabilityStatus(s.value))"
                    >
                      <view class="oi" :style="{ background: s.color }" v-html="s.icon" />
                      <text class="ol">{{ s.label }}</text><text class="od">{{ s.desc }}</text>
                    </button>
                  </view>
                </view>
                <view class="fg-item fg-full">
                  <view class="fg-label">标签（最多选 5 个）</view>
                  <view class="tag-pool">
                    <button
                      v-for="tag in allTags"
                      :key="tag.value"
                      type="button"
                      tabindex="0"
                      class="tag-opt"
                      :class="{ on: foodForm.tags.includes(tag.value) }"
                      :aria-pressed="foodForm.tags.includes(tag.value)"
                      @click="toggleTag(tag.value)"
                      @keydown.enter.prevent.stop="activateProfileControl($event, () => toggleTag(tag.value))"
                      @keydown.space.prevent.stop="activateProfileControl($event, () => toggleTag(tag.value))"
                    >
                      {{ tag.label }}
                    </button>
                  </view>
                </view>
                <view class="fg-item fg-full">
                  <view class="fg-label">给同学的留言 <text class="vis-hint on">公开可见</text></view>
                  <textarea class="fg-textarea" :value="foodForm.message" maxlength="120" placeholder="写一段话告诉同学你的近况和约饭偏好..." @input="onFoodMessageInput" />
                </view>
                <view class="fg-item fg-full">
                  <view class="vis-row">
                    <view class="vl">
                      <view class="vi film"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg></view>
                      <view><text class="vt">在蹭饭地图展示我的城市</text><text class="vd">{{ foodMapVisibilityState.description }}</text></view>
                    </view>
                    <button
                      type="button"
                      tabindex="0"
                      class="switch green food-map-visibility-switch"
                      :class="{ on: foodForm.visible }"
                      role="switch"
                      :aria-checked="foodForm.visible"
                      aria-label="在蹭饭地图展示我的城市"
                      @click="toggleFoodMapVisibility"
                      @keydown.enter.prevent.stop="activateProfileControl($event, toggleFoodMapVisibility)"
                      @keydown.space.prevent.stop="activateProfileControl($event, toggleFoodMapVisibility)"
                    />
                  </view>
                </view>
                </view>
                <view
                  v-if="foodForm.locationPrecision !== 'CITY'"
                  class="precision-disclosure"
                  role="note"
                >
                  {{ PRECISE_LOCATION_DISCLOSURE }}
                </view>
                <button
                  type="button"
                  tabindex="0"
                  class="privacy-confirm food-map-consent-checkbox"
                  role="checkbox"
                  :aria-checked="foodForm.consent"
                  @click="toggleFoodMapConsent"
                  @keydown.enter.prevent.stop="activateProfileControl($event, toggleFoodMapConsent)"
                  @keydown.space.prevent.stop="activateProfileControl($event, toggleFoodMapConsent)"
                >
                  <text class="ck" :class="{ on: foodForm.consent }">✓</text>
                  <text>我已阅读并确认当前蹭饭地图隐私说明（版本 {{ foodMapMod.options.value?.privacyPolicyVersion }}）：{{ foodMapMod.options.value?.privacyPolicyText }}</text>
                </button>
              </template>
            </YmScrollPanel>
          </section>

          <section v-show="activePane === 'contact'" class="pane active" data-pane="contact">
            <YmScrollPanel class="pane-scroll">
              <view class="ce-glabel">联系方式列表 <text class="ce-hint">可添加多种联系方式，逐条控制是否公开</text></view>
              <text class="contact-replace-note">修改或调整公开状态时，请重新填写所有要保留的联系方式；未保留的项目可以直接删除。</text>
              <view class="contact-list">
                <view v-for="contact in contacts" :key="contact.id" class="contact-item" :class="{ on: contact.visible }" :data-type="contact.label">
                  <view class="ci-head">
                    <view class="ci-type-wrap">
                      <view class="ci-type-ic" :style="{ background: contact.color }" v-html="contact.icon" />
                      <text class="ci-type-name">{{ contact.label }}</text>
                    </view>
                    <view class="ci-actions">
                      <text class="ci-vis" :class="{ on: contact.visible }">{{ contact.visible ? '已公开' : '未公开' }}</text>
                      <view class="switch" :class="{ on: contact.visible }" @tap="toggleContactVisibility(contact.id)" />
                      <view class="ci-del" @tap="removeContact(contact.id)">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" /></svg>
                      </view>
                    </view>
                  </view>
                  <view v-if="contact.saved && contact.maskedValue" class="contact-saved-value">
                    <text>已保存：{{ contact.maskedValue }}</text>
                    <text :class="{ ready: Boolean(contact.value) }">{{ contact.value ? '已重新填写' : '已保存' }}</text>
                  </view>
                  <input
                    class="fg-input mono"
                    :value="contact.value"
                    :placeholder="contact.saved ? '需要修改时重新填写明文' : '请输入联系方式'"
                    maxlength="200"
                    @input="onContactInput($event, contact.id)"
                  />
                </view>
              </view>
              <view class="contact-add-wrap">
                <view class="add-contact" @tap="contactTypeMenuOpen = !contactTypeMenuOpen">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" /></svg>
                  <text>添加联系方式</text>
                </view>
                <view v-if="contactTypeMenuOpen" class="contact-type-menu open">
                  <text class="contact-type-menu-title">选择联系方式类型</text>
                  <view class="contact-type-grid">
                    <view v-for="type in contactTypes" :key="type.type" class="contact-type-option" @tap="addContact(type.type)">
                      <view class="ci-type-ic" :style="{ background: type.color }" v-html="type.icon" />
                      <text class="ci-type-name">{{ type.label }}</text>
                    </view>
                  </view>
                </view>
              </view>

              <view class="cp-preview">
                <view class="fg-label">对外展示的脱敏值 <text class="vis-hint on">已公开项</text></view>
                <view class="cp-chips">
                  <text v-for="contact in visibleContacts" :key="contact.id" class="cp-chip"><text>{{ contact.label }}</text>{{ maskContact(contact) }}</text>
                </view>
                <text class="fg-help">访客查看明文会被审计记录，60 秒后自动恢复脱敏。登录邮箱永不外泄，仅用于认证。</text>
              </view>

              <view class="privacy-confirm">
                <text class="ck on">✓</text>
                <text>联系方式与登录邮箱分离，系统不会默认复制登录邮箱作为公开联系方式。可随时关闭或删除某项。</text>
              </view>
            </YmScrollPanel>
          </section>
        </view>
      </main>
    </view>

    <view v-if="previewOpen" class="preview-overlay show" @click.self="closePreview">
      <view
        id="profile-preview-dialog"
        class="preview-frame"
        role="dialog"
        aria-modal="true"
        aria-label="公开主页预览"
        @click.stop
        @keydown.tab="handlePreviewDialogTab"
        @keydown.esc.prevent="handlePreviewDialogEscape"
      >
        <view class="preview-head">
          <view>
            <text class="ph-title">这是同学看到的公开主页</text>
            <text class="ph-sub">访客视角 · 只读 · 数据为当前编辑内容</text>
          </view>
          <button
            id="profile-preview-close"
            type="button"
            tabindex="0"
            class="ph-close"
            aria-label="关闭公开主页预览"
            @click="closePreview"
            @keydown.enter.prevent.stop="activateProfileControl($event, closePreview)"
            @keydown.space.prevent.stop="activateProfileControl($event, closePreview)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </view>
        <view class="preview-body">
          <view class="profile-stage preview-stage">
            <template v-if="form.directoryVisible">
              <section class="public-hero">
                <view class="hero-deco-line" />
                <view class="hero-texture" />
                <view class="hero-inner">
                  <view v-if="form.showAvatar && showCard.avatar" class="avatar-zone">
                    <view class="avatar-ring"><view class="avatar">{{ avatarText }}</view></view>
                    <view class="avatar-status" />
                  </view>
                  <view class="hero-info">
                    <view class="name-row">
                      <text class="name">{{ displayName }}</text>
                      <text v-if="showCard.badge && form.showRealName && form.realName" class="real-name-badge">{{ maskedRealName }}</text>
                    </view>
                    <view v-if="showCard.bio && form.bio" class="bio-row"><text class="bio">"{{ form.bio }}"</text></view>
                    <view class="chips-row">
                      <text v-if="showCard.city && currentCityName" class="chip city">{{ currentCityName }}</text>
                      <text v-if="showCard.year && form.graduationYear" class="chip year">{{ form.graduationYear }} 届</text>
                      <text v-if="showCard.className && form.className" class="chip cls">{{ form.className }}</text>
                      <text v-if="showCard.status && form.currentStatus" class="chip status">{{ currentStatusLabel }}</text>
                    </view>
                  </view>
                </view>
              </section>
              <view class="public-tabs" role="tablist" aria-label="公开主页资料分类">
                <button
                  v-for="tab in previewTabs"
                  :id="previewTabId(tab.key)"
                  :key="tab.key"
                  type="button"
                  class="public-tab"
                  :class="{ on: previewPane === tab.key }"
                  role="tab"
                  :aria-selected="previewPane === tab.key"
                  :aria-controls="previewPanelId(tab.key)"
                  :tabindex="previewPane === tab.key ? 0 : -1"
                  @click="setPreviewPane(tab.key)"
                  @keydown="handlePreviewTabKeydown($event, tab.key)"
                >
                  {{ tab.label }}
                </button>
              </view>
              <view
                :id="previewPanelId(previewPane)"
                class="preview-detail-grid preview-detail-panel"
                role="tabpanel"
                :aria-labelledby="previewTabId(previewPane)"
              >
                <template v-if="previewPane === 'info'">
                  <view class="card detail-card">
                    <view class="dc-head">
                      <view class="lt"><view class="ic blue"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="12" cy="8" r="3.6" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></svg></view><view><text class="tt">基本资料</text><text class="ts">对方主动公开的信息</text></view></view>
                      <text class="stamp stamp-blue">已公开</text>
                    </view>
                    <view class="info-grid">
                      <view v-for="item in previewInfoRows" :key="item.key" class="kv"><text class="k">{{ item.key }}</text><text class="v">{{ item.value }}</text></view>
                    </view>
                  </view>
                </template>
                <template v-else-if="previewPane === 'foodmap'">
                  <view
                    v-if="foodMapVisibilityState.publiclyVisible"
                    class="food-map-preview-public"
                  >
                    <view class="card detail-card">
                      <view class="dc-head">
                        <view class="lt"><view class="ic film"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg></view><view><text class="tt">蹭饭资料</text><text class="ts">{{ previewLocationPrivacyLabel }}</text></view></view>
                        <text class="stamp stamp-open">{{ availabilityLabel }}</text>
                      </view>
                      <view class="fm-msg">{{ foodForm.message }}</view>
                      <view class="tag-grid"><text v-for="tag in foodTagLabels" :key="tag" class="tag">{{ tag }}</text></view>
                    </view>
                  </view>
                  <view
                    v-else
                    class="food-map-preview-status"
                    :data-pending="foodMapVisibilityState.pending"
                    :data-visible-after-save="foodMapVisibilityState.visibleAfterSave"
                  >
                    <text class="stamp stamp-blue">{{ foodMapVisibilityState.label }}</text>
                    <text class="food-map-preview-description">{{ foodMapVisibilityState.description }}</text>
                    <text class="food-map-preview-empty">当前没有公开蹭饭详情</text>
                  </view>
                </template>
                <template v-else>
                  <view class="card detail-card contact-preview-card">
                    <view class="dc-head">
                      <view class="lt"><view class="ic blue"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M4 4h16v16H4z" /><path d="M4 8h16M8 4v16" /></svg></view><view><text class="tt">联系方式</text><text class="ts">仅展示你主动公开的脱敏信息</text></view></view>
                      <text class="stamp stamp-blue">已公开</text>
                    </view>
                    <view v-if="previewContacts.length" class="contact-preview-list">
                      <view v-for="contact in previewContacts" :key="contact.id" class="contact-preview-row">
                        <text class="k">{{ contact.label }}</text>
                        <text class="v">{{ contact.maskedValue }}</text>
                      </view>
                    </view>
                    <text v-else class="contact-preview-empty">暂无公开联系方式</text>
                  </view>
                </template>
              </view>
            </template>
            <view v-else class="public-preview-directory-status">
              <text class="stamp stamp-blue">同学录未开启</text>
              <text>开启同学录展示并保存后，其他同学才能看到此主页</text>
            </view>
          </view>
        </view>
      </view>
    </view>

    <view v-if="mapPickerOpen" class="map-modal open" @click.self="closeMapPicker">
      <view
        id="profile-map-picker-dialog"
        class="map-modal-frame"
        role="dialog"
        aria-modal="true"
        aria-label="选择大致标记点"
        @click.stop
        @keydown.tab="handleMapDialogTab"
        @keydown.esc.prevent="handleMapDialogEscape"
      >
        <view class="map-modal-head">
          <view><text class="mm-title">选择大致标记点</text><text class="mm-sub">拖动地图或点击地图选择中心点 · 不采集实时定位</text></view>
          <button
            id="profile-map-picker-close"
            type="button"
            tabindex="0"
            class="mm-close"
            aria-label="关闭选点对话框"
            @click="closeMapPicker"
            @keydown.enter.prevent.stop="activateProfileControl($event, closeMapPicker)"
            @keydown.space.prevent.stop="activateProfileControl($event, closeMapPicker)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </view>
        <view class="map-modal-body">
          <view class="controlled-location-summary">
            <text class="controlled-location-title">{{ selectedControlledCity?.cityName || '尚未选择城市' }}</text>
            <text class="controlled-location-desc">{{ foodForm.district || '请先在地址选择器中选择区县' }}</text>
          </view>
          <label v-if="foodForm.locationPrecision === 'PRECISE'" class="precise-marker-label">
            <text>标记点名称</text>
            <input
              :value="foodForm.markerLabel"
              maxlength="80"
              placeholder="例如：张江人工确认点"
              @input="onPreciseMarkerLabelInput"
            />
          </label>
          <YmMapPointPicker
            :center="pointPickerCenter"
            :expected-address="pointPickerExpectedAddress"
            :disabled="foodMapMod.districtCatalogLoading.value"
            @confirm="confirmPickedPoint"
          />
        </view>
      </view>
    </view>
  </view>
  <YmPageAccessState
    v-else
    :state="accessState"
    @retry="retryPageAccess"
  />
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import YmAddressCascade from '@/components/ym-address-cascade/ym-address-cascade.vue'
import YmMapPointPicker from '@/components/ym-map-point-picker/ym-map-point-picker.vue'
import YmScrollPanel from '@/components/ym-scroll-panel/ym-scroll-panel.vue'
import {
  findAddressByAdcode,
  type AddressCascadeValue,
} from '@/components/ym-address-cascade/address-data'
import {
  countDirtyFields,
  hasDirtyFieldsForPrefixes,
  toDirtySnapshot,
  type DirtySnapshot,
} from '@/modules/profile/dirty-state'
import type { CardSwitchKey } from '@/modules/profile/card-style'
import { createCardBackgroundUploadCoordinator } from '@/modules/profile/card-background-upload'
import { createProfileMutationLock } from '@/modules/profile/profile-mutation-lock'
import { getContactTypeLabel } from '@/modules/profile/contact-type'
import { toPublicPreviewContacts, toPublicPreviewMajorRows } from '@/modules/profile/public-preview'
import {
  handlePreviewTabKeydown as handlePreviewTabKeyboardAction,
  type PreviewPane,
} from '@/modules/profile/preview-tabs'
import {
  createSavedContactDraft,
  type ContactDraftInput,
  type ContactKind,
} from '@/modules/profile/profile-contract'
import {
  createProfileFoodMapDependenciesController,
  createProfilePageLoadController,
  createProfilePageSaveController,
  buildProfileFoodMapAddressPatch,
  buildProfileFoodMapFormPatch,
  executeProfilePageSave,
  getProfileFoodMapVisibilityState,
  mergeDirtyBaselineAfterFoodMapHide,
  mergeDirtyBaselineAfterCardBackgroundUpload,
  mergeDirtyBaselineAfterFoodMapReload,
  mergeDirtyBaselineAfterProfileReload,
  normalizeFoodMapTransientFields,
  prepareProfilePageFoodMapSave,
} from '@/modules/profile/profile-page-save'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useProfile } from '@/modules/profile/use-profile'
import { ymToast } from '@/modules/feedback/use-feedback'
import { chooseAndReplaceAvatar } from '@/modules/profile/choose-avatar'
import { useFoodMap } from '@/modules/food-map/use-food-map'
import type { FoodMapProfileDraft } from '@/modules/food-map/profile-privacy'
import {
  applyLocatedPositionForSelection,
  changeLocationPrecision,
  commitConfirmedLocation,
  createAuthoritativeAddressGuard,
  createLocationEditCoordinator,
  isValidLocationCoordinatePair,
  locationEditFingerprint,
  requestCurrentLocationForSelection,
  resolveLocationPickerCenter,
  type LocationEditDraft,
} from '@/modules/food-map/location-edit'
import { PRECISE_LOCATION_DISCLOSURE } from '@/pages/food-map/profile-controller'
import {
  profileLocationSummary,
  publicLocationPrivacyLabel,
  resolveLocatedCityCode,
} from '@/pages/food-map/profile-runtime'
import {
  createH5ShiftKeyTracker,
  createDialogFocusController,
  handleAccessibleActivation,
  handleDialogEscape,
  resolveH5ActiveElement,
  resolveH5FocusableElement,
  resolveH5FocusableElements,
  type AccessibleKeyboardEvent,
} from '@/pages/food-map/profile-accessibility'
import { useAuthStore } from '@/stores/auth'
import { AVAILABILITY_STATUS_CONFIG, FOOD_TAG_CONFIG } from '@/modules/food-map/config'
import { getStatusLabel } from '@/modules/classmates/config'
import { formatLocationError, locateCurrentAddress } from '@/platform/location'
import type { MapPointCandidate } from '@/platform/map/point-picker-types'
import {
  consumeProfileEntryTab,
  navigateBackOrReturnToProfileEntry,
  navigateToDashboard,
  navigateToSettings,
} from '@/utils/navigation'
import type {
  AvailabilityStatus,
  CardAccent,
  CardAvatarShape,
  CardBackground,
  CardStyle,
  CurrentStatus,
  FoodTag,
  LocationPrecision,
  MyFoodMapProfile,
  MyProfile,
  UpdateCardStylePayload,
  UserContact,
} from '@/types'

type PaneKey = 'card' | 'info' | 'foodmap' | 'contact'

interface ContactDraft extends ContactDraftInput {
  id: string
  label: string
  color: string
  icon: string
}

const profileMod = useProfile()
const avatarUrl = profileMod.avatarUrl
const foodMapMod = useFoodMap()
const authStore = useAuthStore()
const {
  accessState,
  initialize: initializePageAccess,
  retry: retryPageAccess,
} = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: ymToast,
})

const activePane = ref<PaneKey>('card')
const cardBackground = ref<CardBackground>('GRAIN')
const cardAccent = ref<CardAccent>('DEFAULT')
const avatarShape = ref<CardAvatarShape>('CIRCLE')
const avatarSelectionActive = ref(false)
let profilePageDisposed = false
const dirtyBaseline = ref<DirtySnapshot | null>(null)
const contactBaseline = ref<DirtySnapshot | null>(null)
const previewOpen = ref(false)
const previewPane = ref<PreviewPane>('info')
const mapPickerOpen = ref(false)
const contactTypeMenuOpen = ref(false)
const locatingAddress = ref(false)
const locationAssistMessage = ref('')
const locationAssistTone = ref<'idle' | 'success' | 'error'>('idle')
const PROFILE_PREVIEW_TRIGGER_ID = 'profile-preview-trigger'
const PROFILE_PREVIEW_CARD_TRIGGER_ID = 'profile-card-preview-trigger'
const PROFILE_PREVIEW_DIALOG_ID = 'profile-preview-dialog'
const PROFILE_PREVIEW_CLOSE_ID = 'profile-preview-close'
const PROFILE_MAP_PICKER_TRIGGER_ID = 'profile-map-picker-trigger'
const PROFILE_MAP_PICKER_DIALOG_ID = 'profile-map-picker-dialog'
const PROFILE_MAP_PICKER_CLOSE_ID = 'profile-map-picker-close'
const h5ShiftKeyTracker = createH5ShiftKeyTracker()
const previewFocus = createDialogFocusController({
  setOpen: open => { previewOpen.value = open },
  nextTick,
  resolveElement: resolveH5FocusableElement,
  resolveFocusableElements: () => resolveH5FocusableElements(PROFILE_PREVIEW_DIALOG_ID),
  resolveActiveElement: resolveH5ActiveElement,
  resolveShiftKey: h5ShiftKeyTracker.isShiftPressed,
  entryId: PROFILE_PREVIEW_CLOSE_ID,
  triggerId: PROFILE_PREVIEW_TRIGGER_ID,
})
const mapPickerFocus = createDialogFocusController({
  setOpen: open => { mapPickerOpen.value = open },
  nextTick,
  resolveElement: resolveH5FocusableElement,
  resolveFocusableElements: () => resolveH5FocusableElements(PROFILE_MAP_PICKER_DIALOG_ID),
  resolveActiveElement: resolveH5ActiveElement,
  resolveShiftKey: h5ShiftKeyTracker.isShiftPressed,
  entryId: PROFILE_MAP_PICKER_CLOSE_ID,
  triggerId: PROFILE_MAP_PICKER_TRIGGER_ID,
})

const form = reactive({
  nickname: '',
  realName: '',
  className: '',
  major: '',
  graduationYear: null as number | null,
  currentCityCode: null as string | null,
  currentStatus: null as CurrentStatus | null,
  bio: '',
  showRealName: false,
  showAvatar: false,
  directoryVisible: false,
})

const foodForm = reactive({
  province: '',
  provinceCode: '',
  city: '',
  cityCode: '',
  cityAdcode: '',
  district: '',
  addressDistrictCode: '',
  districtCode: '',
  locationPrecision: 'CITY' as LocationPrecision,
  markerLabel: '',
  lng: '',
  lat: '',
  status: 'OPEN_TO_MEET' as AvailabilityStatus,
  tags: [] as FoodTag[],
  message: '',
  visible: false,
  consent: false,
  locationConfirmed: false,
})
function toFoodLocationEditDraft(): LocationEditDraft {
  return {
    cityCode: foodForm.cityCode,
    districtCode: foodForm.districtCode,
    locationPrecision: foodForm.locationPrecision,
    markerLabel: foodForm.markerLabel,
    locationLng: foodForm.lng === '' ? undefined : Number(foodForm.lng),
    locationLat: foodForm.lat === '' ? undefined : Number(foodForm.lat),
    locationConfirmed: foodForm.locationConfirmed,
  }
}
const profileLocationCoordinator = createLocationEditCoordinator(
  () => locationEditFingerprint(toFoodLocationEditDraft()),
)
const addressSelectionGuard = createAuthoritativeAddressGuard()
const MAX_FOOD_TAGS = 5

const showCard = reactive<Record<CardSwitchKey, boolean>>({
  avatar: true,
  badge: true,
  bio: true,
  city: true,
  year: true,
  className: true,
  status: true,
})

const contactIconSvgs: Record<ContactKind, string> = {
  wechat: `
    <svg data-icon="wechat-bubbles" aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none">
      <path d="M10.3 5.2c-3.6 0-6.4 2.2-6.4 5 0 1.5.8 2.9 2.2 3.8l-.5 2 2.2-1.1c.8.2 1.6.4 2.5.4 3.5 0 6.4-2.3 6.4-5.1s-2.9-5-6.4-5z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M14 11.6c3.3.1 6 2.1 6 4.7 0 1.3-.7 2.5-1.9 3.4l.4 1.7-1.9-1c-.7.2-1.4.3-2.2.3-2.5 0-4.6-1.1-5.6-2.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="8.3" cy="10.1" r="0.9" fill="currentColor"/>
      <circle cx="12.2" cy="10.1" r="0.9" fill="currentColor"/>
      <circle cx="13.1" cy="16.1" r="0.75" fill="currentColor"/>
      <circle cx="16.4" cy="16.1" r="0.75" fill="currentColor"/>
    </svg>
  `,
  qq: `
    <svg data-icon="qq-brand-logo" aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M21.395 15.035a40 40 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a39 39 0 0 0-.802 2.264c-1.021 3.283-.69 4.643-.438 4.673.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.771-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.384 2.393-3.302 2.393-4.771 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.39-.438-4.673"/>
    </svg>
  `,
  phone: `
    <svg data-icon="phone-handset" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.13 1 .35 1.97.66 2.91a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.94.31 1.91.53 2.91.66A2 2 0 0122 16.92z"/>
    </svg>
  `,
  email: `
    <svg data-icon="email-envelope" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M4 6h16v12H4z"/>
      <path d="M4 6l8 7 8-7"/>
    </svg>
  `,
  weibo: `
    <svg data-icon="weibo-brand-logo" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M10.098 20.323c-3.977.391-7.414-1.406-7.672-4.02-.259-2.609 2.759-5.047 6.74-5.441 3.979-.394 7.413 1.404 7.671 4.018.259 2.6-2.759 5.049-6.737 5.439l-.002.004zM9.05 17.219c-.384.616-1.208.884-1.829.602-.612-.279-.793-.991-.406-1.593.379-.595 1.176-.861 1.793-.601.622.263.82.972.442 1.592zm1.27-1.627c-.141.237-.449.353-.689.253-.236-.09-.313-.361-.177-.586.138-.227.436-.346.672-.24.239.09.315.36.18.601l.014-.028zm.176-2.719c-1.893-.493-4.033.45-4.857 2.118-.836 1.704-.026 3.591 1.886 4.21 1.983.64 4.318-.341 5.132-2.179.8-1.793-.201-3.642-2.161-4.149zm7.563-1.224c-.346-.105-.57-.18-.405-.615.375-.977.42-1.804 0-2.404-.781-1.112-2.915-1.053-5.364-.03 0 0-.766.331-.571-.271.376-1.217.315-2.224-.27-2.809-1.338-1.337-4.869.045-7.888 3.08C1.309 10.87 0 13.273 0 15.348c0 3.981 5.099 6.395 10.086 6.395 6.536 0 10.888-3.801 10.888-6.82 0-1.822-1.547-2.854-2.915-3.284v.01zm1.908-5.092c-.766-.856-1.908-1.187-2.96-.962-.436.09-.706.511-.616.932.09.42.511.691.932.602.511-.105 1.067.044 1.442.465.376.421.466.977.316 1.473-.136.406.089.856.51.992.405.119.857-.105.992-.512.33-1.021.12-2.178-.646-3.035l.03.045zm2.418-2.195c-1.576-1.757-3.905-2.419-6.054-1.968-.496.104-.812.587-.706 1.081.104.496.586.813 1.082.707 1.532-.331 3.185.15 4.296 1.383 1.112 1.246 1.429 2.943.947 4.416-.165.48.106 1.007.586 1.157.479.165.991-.104 1.157-.586.675-2.088.241-4.478-1.338-6.235l.03.045z"/>
    </svg>
  `,
  redbook: `
    <svg data-icon="redbook-brand-logo" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M22.405 9.879c.002.016.01.02.07.019h.725a.797.797 0 0 0 .78-.972.794.794 0 0 0-.884-.618.795.795 0 0 0-.692.794c0 .101-.002.666.001.777zm-11.509 4.808c-.203.001-1.353.004-1.685.003a2.528 2.528 0 0 1-.766-.126.025.025 0 0 0-.03.014L7.7 16.127a.025.025 0 0 0 .01.032c.111.06.336.124.495.124.66.01 1.32.002 1.981 0 .01 0 .02-.006.023-.015l.712-1.545a.025.025 0 0 0-.024-.036zM.477 9.91c-.071 0-.076.002-.076.01a.834.834 0 0 0-.01.08c-.027.397-.038.495-.234 3.06-.012.24-.034.389-.135.607-.026.057-.033.042.003.112.046.092.681 1.523.787 1.74.008.015.011.02.017.02.008 0 .033-.026.047-.044.147-.187.268-.391.371-.606.306-.635.44-1.325.486-1.706.014-.11.021-.22.03-.33l.204-2.616.022-.293c.003-.029 0-.033-.03-.034zm7.203 3.757a1.427 1.427 0 0 1-.135-.607c-.004-.084-.031-.39-.235-3.06a.443.443 0 0 0-.01-.082c-.004-.011-.052-.008-.076-.008h-1.48c-.03.001-.034.005-.03.034l.021.293c.076.982.153 1.964.233 2.946.05.4.186 1.085.487 1.706.103.215.223.419.37.606.015.018.037.051.048.049.02-.003.742-1.642.804-1.765.036-.07.03-.055.003-.112zm3.861-.913h-.872a.126.126 0 0 1-.116-.178l1.178-2.625a.025.025 0 0 0-.023-.035l-1.318-.003a.148.148 0 0 1-.135-.21l.876-1.954a.025.025 0 0 0-.023-.035h-1.56c-.01 0-.02.006-.024.015l-.926 2.068c-.085.169-.314.634-.399.938a.534.534 0 0 0-.02.191.46.46 0 0 0 .23.378.981.981 0 0 0 .46.119h.59c.041 0-.688 1.482-.834 1.972a.53.53 0 0 0-.023.172.465.465 0 0 0 .23.398c.15.092.342.12.475.12l1.66-.001c.01 0 .02-.006.023-.015l.575-1.28a.025.025 0 0 0-.024-.035zm-6.93-4.937H3.1a.032.032 0 0 0-.034.033c0 1.048-.01 2.795-.01 6.829 0 .288-.269.262-.28.262h-.74c-.04.001-.044.004-.04.047.001.037.465 1.064.555 1.263.01.02.03.033.051.033.157.003.767.009.938-.014.153-.02.3-.06.438-.132.3-.156.49-.419.595-.765.052-.172.075-.353.075-.533.002-2.33 0-4.66-.007-6.991a.032.032 0 0 0-.032-.032zm11.784 6.896c0-.014-.01-.021-.024-.022h-1.465c-.048-.001-.049-.002-.05-.049v-4.66c0-.072-.005-.07.07-.07h.863c.08 0 .075.004.075-.074V8.393c0-.082.006-.076-.08-.076h-3.5c-.064 0-.075-.006-.075.073v1.445c0 .083-.006.077.08.077h.854c.075 0 .07-.004.07.07v4.624c0 .095.008.084-.085.084-.37 0-1.11-.002-1.304 0-.048.001-.06.03-.06.03l-.697 1.519s-.014.025-.008.036c.006.01.013.008.058.008 1.748.003 3.495.002 5.243.002.03-.001.034-.006.035-.033v-1.539zm4.177-3.43c0 .013-.007.023-.02.024-.346.006-.692.004-1.037.004-.014-.002-.022-.01-.022-.024-.005-.434-.007-.869-.01-1.303 0-.072-.006-.071.07-.07l.733-.003c.041 0 .081.002.12.015.093.025.16.107.165.204.006.431.002 1.153.001 1.153zm2.67.244a1.953 1.953 0 0 0-.883-.222h-.18c-.04-.001-.04-.003-.042-.04V10.21c0-.132-.007-.263-.025-.394a1.823 1.823 0 0 0-.153-.53 1.533 1.533 0 0 0-.677-.71 2.167 2.167 0 0 0-1-.258c-.153-.003-.567 0-.72 0-.07 0-.068.004-.068-.065V7.76c0-.031-.01-.041-.046-.039H17.93s-.016 0-.023.007c-.006.006-.008.012-.008.023v.546c-.008.036-.057.015-.082.022h-.95c-.022.002-.028.008-.03.032v1.481c0 .09-.004.082.082.082h.913c.082 0 .072.128.072.128V11.19s.003.117-.06.117h-1.482c-.068 0-.06.082-.06.082v1.445s-.01.068.064.068h1.457c.082 0 .076-.006.076.079v3.225c0 .088-.007.081.082.081h1.43c.09 0 .082.007.082-.08v-3.27c0-.029.006-.035.033-.035l2.323-.003c.098 0 .191.02.28.061a.46.46 0 0 1 .274.407c.008.395.003.79.003 1.185 0 .259-.107.367-.33.367h-1.218c-.023.002-.029.008-.028.033.184.437.374.871.57 1.303a.045.045 0 0 0 .04.026c.17.005.34.002.51.003.15-.002.517.004.666-.01a2.03 2.03 0 0 0 .408-.075c.59-.18.975-.698.976-1.313v-1.981c0-.128-.01-.254-.034-.38 0 .078-.029-.641-.724-.998z"/>
    </svg>
  `,
  douyin: `
    <svg data-icon="douyin-note" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M14 4v11.2a4 4 0 11-2.6-3.8V4h2.6z"/>
      <path d="M14 4c1.2 2.8 3.1 4.5 6 5"/>
    </svg>
  `,
  other: `
    <svg data-icon="other-more" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5" cy="12" r="1.6"/>
      <circle cx="12" cy="12" r="1.6"/>
      <circle cx="19" cy="12" r="1.6"/>
    </svg>
  `,
}

const contactTypes: Array<Pick<ContactDraft, 'type' | 'label' | 'color' | 'icon'>> = [
  { type: 'wechat', label: '微信', color: 'var(--ym-campus-green)', icon: contactIconSvgs.wechat },
  { type: 'qq', label: 'QQ', color: '#12b7f5', icon: contactIconSvgs.qq },
  { type: 'phone', label: '电话', color: 'var(--ym-film)', icon: contactIconSvgs.phone },
  { type: 'email', label: '邮箱', color: 'var(--ym-primary)', icon: contactIconSvgs.email },
  { type: 'weibo', label: '微博', color: '#e6162d', icon: contactIconSvgs.weibo },
  { type: 'redbook', label: '小红书', color: '#ff2442', icon: contactIconSvgs.redbook },
  { type: 'douyin', label: '抖音', color: 'var(--ym-text-main)', icon: contactIconSvgs.douyin },
  { type: 'other', label: '其他', color: 'var(--ym-text-light)', icon: contactIconSvgs.other },
]

const contacts = reactive<ContactDraft[]>([])

const navItems = [
  {
    key: 'card' as PaneKey,
    label: '公开名片',
    desc: '纹样 · 背景 · 展示',
    subtitle: '保存后同步到同学可见的公开主页',
    color: 'var(--ym-primary)',
    background: 'linear-gradient(135deg,var(--ym-primary),#6b4423)',
    icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M14 10h5M14 14h5"/></svg>',
    mobileIcon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/></svg>',
    headIcon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M14 10h5M14 14h5"/></svg>',
  },
  {
    key: 'info' as PaneKey,
    label: '基本资料',
    desc: '昵称 · 班级 · 状态',
    subtitle: '昵称 · 班级 · 专业 · 状态等基础信息',
    color: 'var(--ym-campus-blue)',
    background: 'linear-gradient(135deg,var(--ym-campus-blue),#36556f)',
    icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="12" cy="8" r="3.6"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>',
    mobileIcon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="12" cy="8" r="3.6"/></svg>',
    headIcon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="12" cy="8" r="3.6"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>',
  },
  {
    key: 'foodmap' as PaneKey,
    label: '蹭饭资料',
    desc: '城市 · 约饭 · 标签',
    subtitle: '城市级位置 · 约饭状态 · 标签 · 留言',
    color: 'var(--ym-film)',
    background: 'linear-gradient(135deg,var(--ym-film),#a84e24)',
    icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    mobileIcon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/></svg>',
    headIcon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  },
  {
    key: 'contact' as PaneKey,
    label: '联系方式',
    desc: '微信 · 邮箱 · 脱敏',
    subtitle: '微信 · 邮箱 · 默认脱敏 · 访客查看留痕',
    color: 'var(--ym-campus-green)',
    background: 'linear-gradient(135deg,var(--ym-campus-green),#4a6b44)',
    icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M4 6h16v12H4z"/><path d="M4 6l8 7 8-7"/></svg>',
    mobileIcon: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M4 6h16v12H4z"/></svg>',
    headIcon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M4 6h16v12H4z"/><path d="M4 6l8 7 8-7"/></svg>',
  },
]

const backgroundOptions: Array<{ label: string; value: Exclude<CardBackground, 'CUSTOM'> }> = [
  { label: '纸张', value: 'GRAIN' },
  { label: '胶片', value: 'FILMSTRIP' },
  { label: '等高', value: 'CONTOUR' },
  { label: '蓝图', value: 'BLUEPRINT' },
  { label: '校园', value: 'CAMPUS' },
  { label: '暖光', value: 'WARM' },
]

const accentOptions = [
  { value: 'DEFAULT' as CardAccent, color: '#8b5e3c' },
  { value: 'FILM' as CardAccent, color: '#c46f3f' },
  { value: 'BLUE' as CardAccent, color: '#4f6f8f' },
  { value: 'GREEN' as CardAccent, color: '#6f8b68' },
]

const cardSwitches: Array<{ key: CardSwitchKey; title: string; desc: string }> = [
  { key: 'badge', title: '展示真实姓名标签', desc: '显示真实姓名徽章' },
  { key: 'bio', title: '展示一句话介绍', desc: '显示个人简介' },
  { key: 'city', title: '展示城市', desc: '名片标签：当前城市' },
  { key: 'year', title: '展示毕业年份', desc: '名片标签：毕业届别' },
  { key: 'className', title: '展示班级', desc: '名片标签：班级' },
  { key: 'status', title: '展示当前状态', desc: '名片标签：当前状态' },
]

const statusValues: CurrentStatus[] = [
  'WORKING',
  'POSTGRADUATE',
  'POSTGRADUATE_PREP',
  'OVERSEAS',
  'FREELANCE',
  'JOB_SEEKING',
  'OTHER',
]

const precisionOptions: Array<{ value: LocationPrecision; label: string }> = [
  { value: 'CITY', label: '城市级' },
  { value: 'DISTRICT', label: '区级' },
  { value: 'PRECISE', label: '精确标记点' },
]

const availabilityOptions = [
  {
    value: 'OPEN_TO_MEET' as AvailabilityStatus,
    label: '欢迎约饭',
    desc: '主动公开位置',
    color: 'var(--ym-film)',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M12 21s-7-5.5-7-11a7 7 0 0114 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  },
  {
    value: 'LIMITED_AVAILABILITY' as AvailabilityStatus,
    label: '看情况',
    desc: '私下可约',
    color: 'var(--ym-campus-blue)',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="12" cy="12" r="9"/></svg>',
  },
  {
    value: 'PASSING_BY' as AvailabilityStatus,
    label: '暂时不便',
    desc: '不展示位置',
    color: 'var(--ym-text-light)',
    icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>',
  },
]

const allTags = (Object.keys(FOOD_TAG_CONFIG) as FoodTag[]).map((value) => ({
  value,
  label: FOOD_TAG_CONFIG[value].label,
}))

const statusPickerLabels = computed(() => statusValues.map((status) => getStatusLabel(status)))
const statusPickerIndex = computed(() => form.currentStatus ? Math.max(0, statusValues.indexOf(form.currentStatus)) : 0)
const graduationYearInput = computed(() => form.graduationYear?.toString() ?? '')
const activeModule = computed(() => navItems.find((item) => item.key === activePane.value) || navItems[0])
const displayName = computed(() => form.nickname || '同学')
const avatarText = computed(() => displayName.value.charAt(0) || '同')
const avatarActionBusy = computed(() => avatarSelectionActive.value || profileMod.avatarUploading.value)
const profileMutationLock = createProfileMutationLock()
const cardBackgroundActionBusy = computed(() => profileMutationLock.busy.value)
const cardPreviewBackgroundStyle = computed(() => (
  cardBackground.value === 'CUSTOM' && profileMod.cardBackgroundUrl.value
    ? { backgroundImage: `url("${profileMod.cardBackgroundUrl.value}")` }
    : {}
))
const maskedRealName = computed(() => maskName(form.realName))
const currentCityName = computed(() => (
  foodMapMod.cityCatalog.value.find(city => city.cityCode === form.currentCityCode)?.cityName
  || ''
))
const selectedControlledCity = computed(() => (
  foodMapMod.cityCatalog.value.find(city => city.cityCode === foodForm.cityCode) || null
))
const selectedControlledDistrict = computed(() => (
  foodMapMod.districtCatalog.value.find(district => (
    district.cityCode === foodForm.cityCode
    && district.districtCode === foodForm.districtCode
  )) || null
))
const hasControlledLocationSelection = computed(() => (
  foodForm.locationPrecision !== 'CITY'
  && foodMapMod.districtCatalogLoaded.value
  && foodMapMod.activeDistrictCityCode.value === foodForm.cityCode
  && selectedControlledDistrict.value !== null
))
const canUseCurrentLocation = computed(() => (
  !locatingAddress.value && hasControlledLocationSelection.value
))
const pointPickerCenter = computed<[number, number]>(() => {
  return resolveLocationPickerCenter(foodForm.lng, foodForm.lat, {
    longitude: selectedControlledCity.value?.longitude || 0,
    latitude: selectedControlledCity.value?.latitude || 0,
  })
})
const pointPickerExpectedAddress = computed(() => ({
  cityCode: foodForm.cityCode,
  districtCode: foodForm.districtCode,
}))
const currentStatusLabel = computed(() => getStatusLabel(form.currentStatus ?? undefined) || '请选择')
const availabilityLabel = computed(() => AVAILABILITY_STATUS_CONFIG[foodForm.status]?.label || '欢迎约饭')
const addressValue = computed<AddressCascadeValue>(() => ({
  province: foodForm.province,
  provinceCode: foodForm.provinceCode,
  city: foodForm.city,
  cityCode: foodForm.cityCode,
  cityAdcode: foodForm.cityAdcode,
  district: foodForm.district,
  districtCode: foodForm.addressDistrictCode,
}))
const completion = computed(() => {
  const fields = [form.nickname, form.realName, form.className, form.major, form.bio, form.currentCityCode, foodForm.cityCode, contacts.some((item) => item.visible)]
  return Math.round((fields.filter(Boolean).length / fields.length) * 100)
})
const visibleContacts = computed(() => contacts.filter((item) => item.visible))
const previewContacts = computed(() => toPublicPreviewContacts(contacts))
const previewTabs: ReadonlyArray<{ key: PreviewPane, label: string }> = [
  { key: 'info', label: '基本资料' },
  { key: 'foodmap', label: '蹭饭资料' },
  { key: 'contact', label: '联系方式' },
]
const foodTagLabels = computed(() => foodForm.tags.map((tag) => FOOD_TAG_CONFIG[tag]?.label || tag))
const foodMapModerationHidden = computed(() => foodMapMod.myProfile.value?.moderationStatus === 'HIDDEN')
const foodMapVisibilityState = computed(() => getProfileFoodMapVisibilityState(
  foodMapMod.myProfile.value,
  foodForm.visible,
))
const precisionLabel = computed(() => precisionOptions.find((item) => item.value === foodForm.locationPrecision)?.label || '城市级')
const previewLocationPrivacyLabel = computed(() => publicLocationPrivacyLabel(foodForm.locationPrecision))
const locationSummary = computed(() => profileLocationSummary({
  city: foodForm.city,
  district: foodForm.district,
  precision: foodForm.locationPrecision,
  locationLng: foodForm.lng,
  locationLat: foodForm.lat,
  hasCandidate: foodForm.locationPrecision !== 'CITY'
    && Boolean(foodForm.lat && foodForm.lng)
    && !(foodMapMod.myProfile.value?.cityCode === foodForm.cityCode
      && foodMapMod.myProfile.value?.districtCode === foodForm.districtCode
      && foodMapMod.myProfile.value?.locationPrecision === foodForm.locationPrecision
      && foodMapMod.myProfile.value?.locationLat === Number(foodForm.lat)
      && foodMapMod.myProfile.value?.locationLng === Number(foodForm.lng)
      && foodForm.markerLabel.trim() === ''),
  locationConfirmed: foodForm.locationConfirmed,
}))
const previewInfoRows = computed(() => [
  { key: '昵称', value: displayName.value },
  ...(showCard.badge && form.showRealName && form.realName
    ? [{ key: '真实姓名', value: maskedRealName.value }]
    : []),
  ...(showCard.year && form.graduationYear
    ? [{ key: '毕业年份', value: graduationYearInput.value }]
    : []),
  ...(showCard.className && form.className
    ? [{ key: '班级', value: form.className }]
    : []),
  ...toPublicPreviewMajorRows(form.major),
  ...(showCard.city && currentCityName.value
    ? [{ key: '当前城市', value: currentCityName.value }]
    : []),
  ...(showCard.status && form.currentStatus
    ? [{ key: '当前状态', value: currentStatusLabel.value }]
    : []),
  ...(showCard.bio && form.bio
    ? [{ key: '一句话介绍', value: form.bio }]
    : []),
])
const currentDirtySnapshot = computed(() => toDirtySnapshot(buildDirtySource()))
const currentContactSnapshot = computed(() => toDirtySnapshot({
  contacts: contacts.map(toContactSnapshotItem),
}))
const contactsChanged = computed(() => (
  contactBaseline.value
    ? countDirtyFields(currentContactSnapshot.value, contactBaseline.value) > 0
    : false
))
const dirtyCount = computed(() => (
  dirtyBaseline.value ? countDirtyFields(currentDirtySnapshot.value, dirtyBaseline.value) : 0
))
const cardModuleDirty = computed(() => Boolean(
  dirtyBaseline.value
  && hasDirtyFieldsForPrefixes(currentDirtySnapshot.value, dirtyBaseline.value, ['card.']),
))
const infoModuleDirty = computed(() => Boolean(
  dirtyBaseline.value
  && hasDirtyFieldsForPrefixes(currentDirtySnapshot.value, dirtyBaseline.value, ['form.']),
))
const foodMapModuleDirty = computed(() => Boolean(
  dirtyBaseline.value
  && hasDirtyFieldsForPrefixes(currentDirtySnapshot.value, dirtyBaseline.value, ['food.']),
))
const persistedFoodMapVisibilityState = computed(() => getProfileFoodMapVisibilityState(
  foodMapMod.myProfile.value,
  foodMapMod.myProfile.value?.visible === true,
))
const activeModuleStatus = computed(() => {
  if (activePane.value === 'foodmap') {
    if (foodMapModuleDirty.value) return '有修改'
    if (foodMapDependencies.loading.value) return '加载中'
    if (foodMapDependencies.error.value) return '加载失败'
    return persistedFoodMapVisibilityState.value.label
  }
  if (activePane.value === 'contact') {
    if (contactsChanged.value) return '有修改'
    return visibleContacts.value.length > 0 ? `${visibleContacts.value.length} 项公开` : '未公开'
  }
  if (activePane.value === 'card') return cardModuleDirty.value ? '有修改' : '可编辑'
  return infoModuleDirty.value ? '有修改' : '可编辑'
})
const activeModuleStatusClass = computed(() => {
  if (activePane.value === 'foodmap') {
    if (foodMapModuleDirty.value) return 'stamp-primary'
    return persistedFoodMapVisibilityState.value.publiclyVisible ? 'stamp-open' : 'stamp-blue'
  }
  if (activePane.value === 'contact') return contactsChanged.value ? 'stamp-primary' : visibleContacts.value.length > 0 ? 'stamp-green' : 'stamp-blue'
  return activePane.value === 'card' ? 'stamp-primary' : 'stamp-blue'
})

function createContact(type: ContactKind): ContactDraft {
  const meta = contactTypes.find((item) => item.type === type) || contactTypes[contactTypes.length - 1]
  return {
    id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    label: meta.label,
    value: '',
    maskedValue: '',
    visible: false,
    saved: false,
    color: meta.color,
    icon: meta.icon,
  }
}

function createContactFromSaved(contact: UserContact): ContactDraft {
  const saved = createSavedContactDraft(contact)
  const draft = createContact(saved.type)
  return {
    ...draft,
    ...saved,
    label: getContactTypeLabel(contact.type),
  }
}

function toContactSnapshotItem(contact: ContactDraft) {
  return {
    type: contact.type,
    value: contact.value,
    maskedValue: contact.maskedValue,
    visible: contact.visible,
    saved: contact.saved,
  }
}

function replaceContactsWithSavedMasks(savedContacts: UserContact[]) {
  contacts.splice(0, contacts.length, ...savedContacts.map(createContactFromSaved))
  contactBaseline.value = currentContactSnapshot.value
}

function markDirty() {
  // 未保存计数由 currentDirtySnapshot 与 dirtyBaseline 自动计算。
}

function setPane(key: PaneKey) {
  activePane.value = key
}

function goBack() {
  navigateBackOrReturnToProfileEntry()
}

function goDashboard() {
  navigateToDashboard()
}

function openSettings() {
  navigateToSettings('overview')
}

function activateProfileControl(
  event: AccessibleKeyboardEvent,
  action: () => void | Promise<unknown>,
  disabled = false,
) {
  handleAccessibleActivation(event, () => { void action() }, { disabled })
}

function openPreview(triggerId?: string) {
  if (typeof triggerId !== 'string') triggerId = undefined
  if (triggerId && triggerId !== PROFILE_PREVIEW_CARD_TRIGGER_ID) triggerId = undefined
  previewPane.value = 'info'
  return previewFocus.open(triggerId)
}

function closePreview() {
  return previewFocus.close()
}

function handlePreviewDialogTab(event: AccessibleKeyboardEvent) {
  return previewFocus.handleTab(event)
}

async function handlePreviewDialogEscape(event: AccessibleKeyboardEvent) {
  await handleDialogEscape(event, closePreview)
}

function previewTabId(pane: PreviewPane) {
  return `profile-preview-tab-${pane}`
}

function previewPanelId(pane: PreviewPane) {
  return `profile-preview-panel-${pane}`
}

function setPreviewPane(pane: PreviewPane) {
  previewPane.value = pane
}

function focusPreviewTab(pane: PreviewPane) {
  resolveH5FocusableElement(previewTabId(pane))?.focus()
}

function handlePreviewTabKeydown(event: AccessibleKeyboardEvent, pane: PreviewPane) {
  handlePreviewTabKeyboardAction(event, pane, {
    selectPane: setPreviewPane,
    focusTab: focusPreviewTab,
  })
}

function setBackground(value: Exclude<CardBackground, 'CUSTOM'>) {
  if (profileMutationLock.busy.value) return
  cardBackground.value = value
  markDirty()
}

function toggleCardSwitch(key: CardSwitchKey) {
  showCard[key] = !showCard[key]
  markDirty()
}

function toggleAvatarVisibility() {
  form.showAvatar = !form.showAvatar
  markDirty()
}

function onTextInput(event: any, key: 'nickname' | 'realName' | 'className' | 'major' | 'bio') {
  form[key] = event?.detail?.value || ''
  markDirty()
}

function onYearInput(event: any) {
  const rawValue = String(event?.detail?.value ?? '').trim()
  const value = Number(rawValue)
  form.graduationYear = rawValue && Number.isFinite(value) ? value : null
  markDirty()
}

function onStatusPick(event: any) {
  form.currentStatus = statusValues[Number(event?.detail?.value) || 0]
  markDirty()
}

async function onAddressChange(value: AddressCascadeValue) {
  invalidateProfileLocationEdit()
  const addressToken = addressSelectionGuard.start()
  const controlledCityCode = resolveLocatedCityCode(value, foodMapMod.cityCatalog.value)
  if (!controlledCityCode || !value.districtCode) {
    addressSelectionGuard.reject(addressToken)
    locationAssistTone.value = 'error'
    locationAssistMessage.value = '当前城市或区县暂未开放，请重新选择'
    return
  }
  const token = profileLocationCoordinator.start()
  await foodMapMod.loadDistrictCatalog(controlledCityCode)
  if (!addressSelectionGuard.isCurrent(addressToken)) return
  if (!profileLocationCoordinator.isCurrent(token)) {
    addressSelectionGuard.reject(addressToken)
    return
  }
  const districtLoaded = foodMapMod.districtCatalogLoaded.value
    && foodMapMod.activeDistrictCityCode.value === controlledCityCode
  const supported = foodMapMod.districtCatalog.value.some(district => (
    district.cityCode === controlledCityCode && district.districtCode === value.districtCode
  ))
  if (!districtLoaded || !supported) {
    addressSelectionGuard.reject(addressToken)
    locationAssistTone.value = 'error'
    locationAssistMessage.value = foodMapMod.districtCatalogError.value
      || '当前区县暂未开放，请重新选择'
    return
  }
  resetLocationSelection()
  if (!applyAddress(value)) {
    addressSelectionGuard.reject(addressToken)
    return
  }
  addressSelectionGuard.commit(addressToken)
  locationAssistMessage.value = ''
  locationAssistTone.value = 'idle'
  markDirty()
}

function applyAddress(value: AddressCascadeValue, syncProfileCity = true): boolean {
  const controlledCityCode = resolveLocatedCityCode(value, foodMapMod.cityCatalog.value)
  if (!controlledCityCode) {
    locationAssistTone.value = 'error'
    locationAssistMessage.value = '当前城市暂未开放，请重新选择'
    return false
  }
  foodForm.province = value.province
  foodForm.provinceCode = value.provinceCode ?? ''
  foodForm.city = value.city
  foodForm.cityCode = controlledCityCode
  foodForm.cityAdcode = value.cityAdcode ?? ''
  foodForm.district = value.district
  foodForm.addressDistrictCode = value.districtCode ?? ''
  foodForm.districtCode = foodForm.locationPrecision === 'CITY'
    ? ''
    : foodForm.addressDistrictCode
  if (syncProfileCity) form.currentCityCode = controlledCityCode
  return true
}

function setPrecision(value: LocationPrecision) {
  if (foodForm.locationPrecision === value) return
  invalidateProfileLocationEdit()
  const nextLocation = toFoodLocationEditDraft()
  const restored = changeLocationPrecision(
    nextLocation,
    value,
    foodForm.addressDistrictCode,
    foodMapMod.districtCatalog.value,
  )
  foodForm.locationPrecision = nextLocation.locationPrecision
  foodForm.districtCode = nextLocation.districtCode
  foodForm.lng = ''
  foodForm.lat = ''
  foodForm.markerLabel = ''
  foodForm.locationConfirmed = false
  foodForm.consent = false
  locationAssistTone.value = restored || value === 'CITY' ? 'idle' : 'error'
  locationAssistMessage.value = restored || value === 'CITY'
    ? ''
    : '当前区县目录尚未就绪，请重新选择区县'
  markDirty()
}

async function openMapPicker() {
  if (foodForm.locationPrecision === 'CITY') return
  if (!selectedControlledCity.value || !selectedControlledDistrict.value) {
    ymToast({ title: '请先选择受支持的城市与区县', icon: 'none' })
    return
  }
  await mapPickerFocus.open()
}

function closeMapPicker() {
  return mapPickerFocus.close()
}

function handleMapDialogTab(event: AccessibleKeyboardEvent) {
  return mapPickerFocus.handleTab(event)
}

async function handleMapDialogEscape(event: AccessibleKeyboardEvent) {
  await handleDialogEscape(event, closeMapPicker)
}

async function useCurrentLocation() {
  if (locatingAddress.value) return
  if (!hasControlledLocationSelection.value) {
    locationAssistTone.value = 'error'
    locationAssistMessage.value = '请先选择受支持的城市与区县'
    return
  }
  const token = profileLocationCoordinator.start()
  const expectedSelection = {
    cityCode: foodForm.cityCode,
    districtCode: foodForm.addressDistrictCode,
  }
  locatingAddress.value = true
  locationAssistTone.value = 'idle'
  locationAssistMessage.value = '正在请求定位权限，仅用于填充这次地址'

  try {
    const locationRequest = await requestCurrentLocationForSelection(
      toFoodLocationEditDraft(),
      foodMapMod.districtCatalog.value,
      locateCurrentAddress,
      {
        loaded: foodMapMod.districtCatalogLoaded.value,
        activeCityCode: foodMapMod.activeDistrictCityCode.value,
      },
    )
    if (!locationRequest.ok) {
      throw new Error(locationRequest.error)
    }
    const located = locationRequest.value
    if (!profileLocationCoordinator.isCurrent(token)) return
    if (!located.address
      || !isValidLocationCoordinatePair(located.longitude, located.latitude)) {
      throw new Error('当前位置不在可选城市目录中')
    }
    const controlledCityCode = resolveLocatedCityCode(located.address, foodMapMod.cityCatalog.value)
    if (!expectedSelection.cityCode
      || !expectedSelection.districtCode
      || controlledCityCode !== expectedSelection.cityCode
      || located.address.districtCode !== expectedSelection.districtCode) {
      throw new Error('定位结果与所选城市或区县不一致，请重新选择')
    }
    await foodMapMod.loadDistrictCatalog(controlledCityCode)
    if (!profileLocationCoordinator.isCurrent(token)) return
    const supportedDistrict = foodMapMod.districtCatalog.value.some(district => (
      district.cityCode === controlledCityCode
      && district.districtCode === located.address?.districtCode
    ))
    if (!supportedDistrict) {
      throw new Error('当前位置不在可选城市目录中')
    }
    if (foodForm.locationPrecision !== 'CITY') {
      const nextLocation = toFoodLocationEditDraft()
      if (!applyLocatedPositionForSelection(nextLocation, {
        cityCode: controlledCityCode,
        districtCode: located.address.districtCode || '',
        longitude: located.longitude,
        latitude: located.latitude,
      }, expectedSelection)) {
        throw new Error('定位结果与所选城市或区县不一致，请重新选择')
      }
      foodForm.districtCode = nextLocation.districtCode
      foodForm.lng = String(nextLocation.locationLng)
      foodForm.lat = String(nextLocation.locationLat)
    } else {
      foodForm.districtCode = ''
      foodForm.lng = ''
      foodForm.lat = ''
    }

    foodForm.locationConfirmed = false
    foodForm.consent = false

    locationAssistTone.value = 'success'
    locationAssistMessage.value = foodForm.locationPrecision === 'PRECISE'
      ? '已按当前位置放置标记点，可切回城市级隐藏精确坐标'
      : `已填充到 ${located.address.city}${located.address.district ? ` · ${located.address.district}` : ''}，未公开精确坐标`
    markDirty()
    locatingAddress.value = false
  } catch (error) {
    if (!profileLocationCoordinator.isCurrent(token)) return
    locationAssistTone.value = 'error'
    locationAssistMessage.value = formatLocationError(error)
    locatingAddress.value = false
  }
}

function onFoodMessageInput(event: any) {
  foodForm.message = event?.detail?.value || ''
  markDirty()
}

function setAvailabilityStatus(value: AvailabilityStatus) {
  foodForm.status = value
  markDirty()
}

function toggleTag(value: FoodTag) {
  const idx = foodForm.tags.indexOf(value)
  if (idx >= 0) {
    foodForm.tags.splice(idx, 1)
  } else if (foodForm.tags.length < MAX_FOOD_TAGS) {
    foodForm.tags.push(value)
  } else {
    ymToast({ title: '最多选择 5 个标签', icon: 'none' })
  }
  markDirty()
}

function toggleFoodMapVisibility() {
  foodForm.visible = !foodForm.visible
  foodForm.consent = false
  markDirty()
}

function toggleFoodMapConsent() {
  foodForm.consent = !foodForm.consent
  markDirty()
}

function onContactInput(event: any, id: string) {
  const contact = contacts.find((item) => item.id === id)
  if (!contact) return
  contact.value = event?.detail?.value || ''
  markDirty()
}

function toggleContactVisibility(id: string) {
  const contact = contacts.find((item) => item.id === id)
  if (!contact) return
  contact.visible = !contact.visible
  markDirty()
}

function addContact(type: ContactKind) {
  if (contacts.length >= 8) {
    ymToast({ title: '联系方式最多添加 8 条', icon: 'none' })
    contactTypeMenuOpen.value = false
    return
  }
  contacts.push(createContact(type))
  contactTypeMenuOpen.value = false
  markDirty()
}

function removeContact(id: string) {
  const idx = contacts.findIndex((item) => item.id === id)
  if (idx >= 0) contacts.splice(idx, 1)
  markDirty()
}

function onPreciseMarkerLabelInput(event: any) {
  invalidateProfileLocationEdit()
  foodForm.markerLabel = event?.detail?.value || ''
  foodForm.locationConfirmed = false
  foodForm.consent = false
  markDirty()
}

function invalidateProfileLocationEdit() {
  profileLocationCoordinator.invalidate()
  locatingAddress.value = false
}

function resetLocationSelection(clearPreciseLabel = true, invalidateGeneration = true) {
  if (invalidateGeneration) invalidateProfileLocationEdit()
  foodForm.lng = ''
  foodForm.lat = ''
  foodForm.locationConfirmed = false
  foodForm.consent = false
  if (clearPreciseLabel) foodForm.markerLabel = ''
}

async function confirmPickedPoint(candidate: MapPointCandidate) {
  invalidateProfileLocationEdit()
  const nextLocation = toFoodLocationEditDraft()
  const result = commitConfirmedLocation(nextLocation, candidate)
  if (!result.ok) {
    ymToast({ title: result.error, icon: 'none' })
    return
  }
  foodForm.lng = String(nextLocation.locationLng)
  foodForm.lat = String(nextLocation.locationLat)
  foodForm.markerLabel = nextLocation.markerLabel
  foodForm.locationConfirmed = nextLocation.locationConfirmed
  foodForm.consent = false
  markDirty()
  await closeMapPicker()
}

async function chooseAvatar() {
  if (avatarActionBusy.value) return
  avatarSelectionActive.value = true
  try {
    const result = await chooseAndReplaceAvatar({
      chooseImage: uni.chooseImage,
      replaceAvatar: (filePath) => profileMod.replaceAvatar(filePath),
    })
    if (result === 'saved_without_preview') {
      ymToast({ title: profileMod.error.value, icon: 'none' })
    } else if (result === 'picker_failed') {
      ymToast({ title: '无法选择图片，请检查相册权限后重试', icon: 'none' })
    } else if (result === 'upload_failed') {
      ymToast({ title: '头像上传失败，请稍后重试', icon: 'none' })
    } else if (result === 'failed') {
      ymToast({ title: profileMod.error.value, icon: 'none' })
    }
  } finally {
    avatarSelectionActive.value = false
  }
}

function maskName(name: string) {
  if (!name) return '同学'
  if (name.length <= 1) return name
  return `${name.charAt(0)}${'×'.repeat(Math.max(1, name.length - 1))}`
}

function maskContact(contact: ContactDraft) {
  if (contact.saved && !contact.value) return contact.maskedValue || '已保存'
  const clean = contact.value.replace(/\s/g, '')
  if (!clean) return '未填写'
  if (contact.type === 'phone') return `${clean.slice(0, 3)}****${clean.slice(-4)}`
  if (contact.type === 'email') {
    const [name, domain] = clean.split('@')
    return `${name.slice(0, 2)}****@${domain || 'mail'}`
  }
  if (clean.length <= 6) return `${clean.slice(0, 1)}****`
  return `${clean.slice(0, 4)}****${clean.slice(-4)}`
}

function buildDirtySource(): Record<string, unknown> {
  return {
    'form.bio': form.bio,
    'form.className': form.className,
    'form.currentCityCode': form.currentCityCode,
    'form.currentStatus': form.currentStatus,
    'form.directoryVisible': form.directoryVisible,
    'form.graduationYear': form.graduationYear,
    'form.major': form.major,
    'form.nickname': form.nickname,
    'form.realName': form.realName,
    'form.showAvatar': form.showAvatar,
    'form.showRealName': form.showRealName,
    'card.accent': cardAccent.value,
    'card.avatarShape': avatarShape.value,
    'card.background': cardBackground.value,
    'card.show': { ...showCard },
    contacts: contacts.map(toContactSnapshotItem),
    'food.city': foodForm.city,
    'food.cityAdcode': foodForm.cityAdcode,
    'food.cityCode': foodForm.cityCode,
    'food.consent': foodForm.consent,
    'food.district': foodForm.district,
    'food.addressDistrictCode': foodForm.addressDistrictCode,
    'food.districtCode': foodForm.districtCode,
    'food.lat': foodForm.lat,
    'food.lng': foodForm.lng,
    'food.locationPrecision': foodForm.locationPrecision,
    'food.locationConfirmed': foodForm.locationConfirmed,
    'food.markerLabel': foodForm.markerLabel,
    'food.message': foodForm.message,
    'food.province': foodForm.province,
    'food.provinceCode': foodForm.provinceCode,
    'food.status': foodForm.status,
    'food.tags': [...foodForm.tags],
    'food.visible': foodForm.visible,
  }
}

function currentCardStyle(): UpdateCardStylePayload {
  return {
    background: cardBackground.value,
    accent: cardAccent.value,
    avatarShape: avatarShape.value,
    showAvatar: showCard.avatar,
    showRealNameBadge: showCard.badge,
    showBio: showCard.bio,
    showCity: showCard.city,
    showGraduationYear: showCard.year,
    showClassName: showCard.className,
    showCurrentStatus: showCard.status,
  }
}

function applyCardStyle(style: CardStyle) {
  cardAccent.value = style.accent
  cardBackground.value = style.background
  avatarShape.value = style.avatarShape
  Object.assign(showCard, {
    avatar: style.showAvatar,
    badge: style.showRealNameBadge,
    bio: style.showBio,
    city: style.showCity,
    year: style.showGraduationYear,
    className: style.showClassName,
    status: style.showCurrentStatus,
  })
}

function establishDirtyBaseline() {
  invalidateProfileLocationEdit()
  foodForm.consent = false
  foodForm.locationConfirmed = false
  dirtyBaseline.value = normalizeFoodMapTransientFields(currentDirtySnapshot.value)
}

/** 背景上传已由专用服务端接口提交，只推进背景基线，不能吞掉名片的其他草稿。 */
function establishCardBackgroundDirtyBaseline() {
  const current = currentDirtySnapshot.value
  const baseline = dirtyBaseline.value || current
  dirtyBaseline.value = mergeDirtyBaselineAfterCardBackgroundUpload(baseline, current)
}

function establishProfileDirtyBaseline() {
  const current = normalizeFoodMapTransientFields(currentDirtySnapshot.value)
  dirtyBaseline.value = mergeDirtyBaselineAfterProfileReload(
    normalizeFoodMapTransientFields(dirtyBaseline.value || current),
    current,
  )
}

const cardBackgroundUpload = createCardBackgroundUploadCoordinator({
  lock: profileMutationLock,
  chooseImage: options => uni.chooseImage(options),
  upload: filePath => profileMod.uploadCardBackground(filePath),
  isActive: () => !profilePageDisposed,
  onUploaded: () => {
    cardBackground.value = profileMod.cardStyle.value.background
    establishCardBackgroundDirtyBaseline()
    ymToast({ title: '名片背景已更新', icon: 'success' })
  },
  onPickerFailed: () => ymToast({ title: '无法选择名片背景，请检查相册权限后重试', icon: 'none' }),
  onUploadFailed: () => ymToast({ title: '名片背景上传失败，请稍后重试', icon: 'none' }),
})

function chooseCardBackground() {
  return cardBackgroundUpload.chooseAndUpload()
}

function applyFoodMapProfile(foodProfile: MyFoodMapProfile) {
  invalidateProfileLocationEdit()
  foodForm.markerLabel = ''
  const patch = buildProfileFoodMapFormPatch(foodProfile)
  foodForm.locationPrecision = patch.locationPrecision
  const addressPatch = buildProfileFoodMapAddressPatch(
    patch.cityCode,
    cityCode => {
      // 服务端城市码不在受控目录时保持地址为空，不得回填成其他城市。
      const address = findAddressByAdcode(patch.districtCode || cityCode)
      return {
        province: address?.province ?? '',
        provinceCode: address?.provinceCode ?? '',
        city: address?.city ?? '',
        cityCode: address?.cityCode ?? '',
        cityAdcode: address?.cityAdcode ?? '',
        district: patch.districtCode ? address?.district ?? '' : '',
        districtCode: patch.districtCode ? address?.districtCode ?? '' : '',
      }
    },
  )
  if (addressPatch.cityCode) applyAddress(addressPatch, false)
  else {
    foodForm.province = addressPatch.province
    foodForm.provinceCode = addressPatch.provinceCode
    foodForm.city = addressPatch.city
    foodForm.cityCode = addressPatch.cityCode
    foodForm.cityAdcode = addressPatch.cityAdcode
    foodForm.district = addressPatch.district
    foodForm.addressDistrictCode = addressPatch.districtCode
  }
  foodForm.districtCode = patch.locationPrecision === 'CITY' ? '' : patch.districtCode ?? ''
  foodForm.markerLabel = patch.markerLabel
  foodForm.lat = patch.locationLat
  foodForm.lng = patch.locationLng
  foodForm.status = patch.availabilityStatus
  foodForm.tags = patch.foodTags
  foodForm.message = patch.message
  foodForm.visible = patch.visible
  foodForm.consent = false
  foodForm.locationConfirmed = false
}

const foodMapDependencies = createProfileFoodMapDependenciesController({
  loadOptions: () => foodMapMod.loadOptions(),
  loadCities: () => foodMapMod.loadCityCatalog(),
  loadProfile: () => foodMapMod.loadMyProfile(),
  loadDistricts: cityCode => foodMapMod.loadDistrictCatalog(cityCode),
  getOptions: () => foodMapMod.options.value,
  getCities: () => foodMapMod.cityCatalog.value,
  getProfile: () => foodMapMod.myProfile.value,
  getDistricts: () => foodMapMod.districtCatalog.value,
  getError: () => foodMapMod.optionsError.value
    || foodMapMod.cityCatalogError.value
    || foodMapMod.districtCatalogError.value
    || foodMapMod.myProfileError.value,
  applyProfile: applyFoodMapProfile,
  commitFoodMapBaseline: () => {
    dirtyBaseline.value = mergeDirtyBaselineAfterFoodMapReload(
      normalizeFoodMapTransientFields(dirtyBaseline.value || currentDirtySnapshot.value),
      normalizeFoodMapTransientFields(currentDirtySnapshot.value),
    )
  },
})
const foodMapDependenciesReady = foodMapDependencies.ready

const profilePageLoad = createProfilePageLoadController({
  loadFoodMapDependencies: () => foodMapDependencies.load(),
  loadProfile: () => profileMod.loadProfile(),
  getProfile: () => profileMod.profile.value,
  applyProfile: applyProfileFields,
  replaceContacts: replaceContactsWithSavedMasks,
  applyCardStyle,
  resetDirtyBaseline: establishDirtyBaseline,
  resetProfileDirtyBaseline: establishProfileDirtyBaseline,
})

function retryFoodMapDependencies() {
  return foodMapDependencies.retry()
}

function retryProfilePageLoad() {
  return profilePageLoad.retry()
}

async function executeSaveAll() {
  const baselineFoodMapProfile = foodMapMod.myProfile.value
  const currentFoodMapOptions = foodMapMod.options.value
  if (!profilePageLoad.canSave.value
    || !foodMapDependenciesReady.value
    || !baselineFoodMapProfile
    || !currentFoodMapOptions) {
    const dependencyError = foodMapMod.optionsError.value
      || foodMapMod.cityCatalogError.value
      || foodMapMod.myProfileError.value
      || '蹭饭资料尚未加载完成'
    ymToast({ title: dependencyError, icon: 'none' })
    return false
  }
  const controlledFoodMapCityCode = resolveLocatedCityCode(
    addressValue.value,
    foodMapMod.cityCatalog.value,
  )
  const hasUncommittedFoodMapEdits = dirtyBaseline.value
    ? Object.keys(currentDirtySnapshot.value).some(key => (
      key.startsWith('food.') && currentDirtySnapshot.value[key] !== dirtyBaseline.value?.[key]
    ))
    : true
  const canSkipEmptyFoodMap = !controlledFoodMapCityCode
    && !baselineFoodMapProfile.cityCode
    && !hasUncommittedFoodMapEdits
  if (!controlledFoodMapCityCode && !canSkipEmptyFoodMap) {
    locationAssistTone.value = 'error'
    locationAssistMessage.value = '当前城市暂未开放，请重新选择'
    ymToast({ title: locationAssistMessage.value, icon: 'none' })
    return false
  }
  const foodMapSave = canSkipEmptyFoodMap
    ? { ok: true as const, action: 'skip' as const }
    : (() => {
      const foodMapDraft: FoodMapProfileDraft = {
        cityCode: controlledFoodMapCityCode,
        districtCode: foodForm.districtCode,
        locationPrecision: foodForm.locationPrecision,
        locationLng: foodForm.lng ? Number(foodForm.lng) : undefined,
        locationLat: foodForm.lat ? Number(foodForm.lat) : undefined,
        markerLabel: foodForm.markerLabel,
        locationConfirmed: foodForm.locationConfirmed,
        availabilityStatus: foodForm.status,
        foodTags: [...foodForm.tags],
        message: foodForm.message,
        visible: foodForm.visible,
      }
      return prepareProfilePageFoodMapSave(
        foodMapDraft,
        baselineFoodMapProfile,
        currentFoodMapOptions,
        foodMapMod.cityCatalog.value,
        foodMapMod.districtCatalog.value,
        foodForm.consent,
      )
    })()
  if (!foodMapSave.ok) {
    ymToast({ title: foodMapSave.error, icon: 'none' })
    return false
  }

  const submissionSnapshot = {
    dirty: { ...currentDirtySnapshot.value },
    profileForm: { ...form },
    contactDrafts: contacts.map((contact) => ({ ...toContactSnapshotItem(contact) })),
    contactsChanged: contactsChanged.value,
    cardStyle: { ...currentCardStyle() },
    foodMapSave,
  }
  const normalizedSubmissionDirty = normalizeFoodMapTransientFields(submissionSnapshot.dirty)
  const normalizedBaselineDirty = dirtyBaseline.value
    ? normalizeFoodMapTransientFields(dirtyBaseline.value)
    : null
  const hideHasOtherFoodMapEdits = submissionSnapshot.foodMapSave.action === 'hide'
    && normalizedBaselineDirty !== null
    && countDirtyFields(
      normalizedSubmissionDirty,
      mergeDirtyBaselineAfterFoodMapHide(normalizedBaselineDirty, normalizedSubmissionDirty),
    ) > 0

  return executeProfilePageSave({
    profileForm: submissionSnapshot.profileForm,
    contactDrafts: submissionSnapshot.contactDrafts,
    contactsChanged: submissionSnapshot.contactsChanged,
    saveProfileAndContacts: profileMod.saveProfileAndContacts,
    foodMapPayload: submissionSnapshot.foodMapSave.action === 'update'
      ? submissionSnapshot.foodMapSave.payload
      : undefined,
    hideFoodMap: submissionSnapshot.foodMapSave.action === 'hide',
    hideHasOtherFoodMapEdits,
    saveFoodMapProfile: foodMapMod.saveMyProfile,
    hideFoodMapProfile: foodMapMod.hideMyProfile,
    cardStylePayload: submissionSnapshot.cardStyle,
    saveCardStyle: profileMod.updateCardStyle,
    isSubmissionCurrent: () => countDirtyFields(
      currentDirtySnapshot.value,
      submissionSnapshot.dirty,
    ) === 0,
    syncProfileFields: applyProfileFields,
    replaceContactsWithSavedMasks,
    resetBaseline: () => {
      invalidateProfileLocationEdit()
      foodForm.markerLabel = ''
      foodForm.locationConfirmed = false
      establishDirtyBaseline()
    },
    resetBaselineAfterHide: () => {
      foodForm.consent = false
      dirtyBaseline.value = mergeDirtyBaselineAfterFoodMapHide(
        normalizeFoodMapTransientFields(dirtyBaseline.value || currentDirtySnapshot.value),
        normalizeFoodMapTransientFields(currentDirtySnapshot.value),
      )
    },
    showSuccess: (hasNewChanges) => ymToast({
      title: hasNewChanges ? '本次内容已保存，新的修改尚未保存' : '保存成功',
      icon: hasNewChanges ? 'none' : 'success',
    }),
    showPartialSuccess: title => ymToast({ title, icon: 'none' }),
    showFailure: () => ymToast({
      title: profileMod.error.value || foodMapMod.myProfileError.value || '部分内容保存失败，请检查后重试',
      icon: 'none',
    }),
  })
}

const saveController = createProfilePageSaveController(executeSaveAll, profileMutationLock)

function saveAll() {
  return saveController.save()
}

function applyProfileFields(profile: MyProfile) {
  form.nickname = profile.nickname ?? ''
  form.realName = profile.realName ?? ''
  form.className = profile.className ?? ''
  form.major = profile.major ?? ''
  form.graduationYear = profile.graduationYear
  form.currentCityCode = profile.currentCityCode
  form.currentStatus = profile.currentStatus
  form.bio = profile.bio ?? ''
  form.showRealName = profile.showRealName
  form.showAvatar = profile.showAvatar
  form.directoryVisible = profile.directoryVisible
}

async function loadProfilePage() {
  const pages = getCurrentPages()
  const cur = pages[pages.length - 1] as any
  const tab = cur?.options?.tab || consumeProfileEntryTab()
  if (tab && navItems.some((item) => item.key === tab)) {
    activePane.value = tab as PaneKey
  }

  await profilePageLoad.load()
}

onMounted(async () => {
  await initializePageAccess(loadProfilePage)
})

onUnmounted(() => {
  profilePageDisposed = true
  cardBackgroundUpload.dispose()
  profilePageLoad.dispose()
  addressSelectionGuard.dispose()
  profileLocationCoordinator.dispose()
  foodMapDependencies.dispose()
  h5ShiftKeyTracker.dispose()
})

onShow(() => {
  if (profileMod.profile.value) {
    void profileMod.resolveAvatar(profileMod.profile.value.avatarAssetId)
  }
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
  /* 强调色文本变体：仅用于文字，保证浅色纸面对比度 ≥ 4.5:1；背景与装饰仍用原强调色 */
  --ym-film-text: #94451a;
  --ym-campus-green-text: #4a6345;
  --ym-text-main: #2f2a25;
  --ym-text-sub: #665f58;
  --ym-text-light: #6f675f;
  --ym-focus-ring: #4f6f8f;
  --ym-border-light: #ebe2d7;
  --ym-border-faint: rgba(139, 94, 60, 0.1);
  --ym-accent: #8b5e3c;
  --ym-accent-light: #f4e8d8;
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
  overflow: hidden;
}

.page[data-accent='film'] { --ym-accent: #c46f3f; --ym-accent-light: #f6e4d6; }
.page[data-accent='blue'] { --ym-accent: #4f6f8f; --ym-accent-light: #e2eaf0; }
.page[data-accent='green'] { --ym-accent: #6f8b68; --ym-accent-light: #e8efe4; }

.topbar {
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  background: rgba(248, 245, 239, 0.72);
  backdrop-filter: blur(18px) saturate(1.6);
  border-bottom: 1px solid var(--ym-border-faint);
  position: relative;
  z-index: 20;
}
.tb-l, .tb-r, .brand, .crumb-back, .tb-btn, .mh-l, .mh-r, .nav-item, .mn-item, .fg-with-switch, .precision-row, .mp-btn, .vis-row, .vl, .ci-head, .ci-type-wrap, .ci-actions, .hf-capsule, .dc-head, .lt, .contact-row { display: flex; align-items: center; }
.tb-l { gap: 16px; }
.tb-r { gap: 10px; }
.brand { gap: 9px; font-family: var(--display); font-weight: 700; font-size: 15px; }
.mark { width: 26px; height: 26px; border-radius: 8px; background: linear-gradient(135deg, var(--ym-film), var(--ym-primary)); display: flex; align-items: center; justify-content: center; color: #fff; font-size: 13px; }
.crumb-back { gap: 6px; font-size: 12px; color: var(--ym-text-sub); padding: 6px 13px; border-radius: 999px; background: rgba(255, 253, 248, 0.55); border: 1px solid var(--ym-border-faint); cursor: pointer; transition: 0.2s; font-weight: 500; }
.dirty { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--ym-film-text); font-weight: 600; padding: 5px 11px; border-radius: 999px; background: rgba(196, 111, 63, 0.09); border: 1px solid rgba(196, 111, 63, 0.18); }
.dirty .d, .live { width: 7px; height: 7px; border-radius: 50%; background: var(--ym-film); animation: pulse 1.6s infinite; }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
.tb-btn { gap: 6px; min-height: 44px; font-size: 12px; font-weight: 600; padding: 8px 14px; border-radius: 10px; cursor: pointer; transition: 0.18s; border: 1.2px solid transparent; }
button.tb-btn { width: auto; margin: 0; line-height: normal; box-sizing: border-box; }
button.tb-btn::after { border: 0; }
.tb-btn[disabled] { cursor: not-allowed; opacity: 0.65; }
.tb-btn.loading svg { animation: savePulse 0.9s ease-in-out infinite alternate; }
@keyframes savePulse { to { opacity: 0.35; } }
.tb-btn svg { width: 13px; height: 13px; }
.tb-btn.ghost { background: var(--ym-bg-soft); color: var(--ym-campus-green-text); border-color: rgba(111, 139, 104, 0.25); }
.tb-btn.primary { background: var(--ym-primary); color: #fff; box-shadow: 0 4px 12px -3px rgba(139, 94, 60, 0.4); }

.profile-center-shell {
  height: calc(100vh - 56px);
  display: flex;
  gap: 18px;
  padding: 18px 24px 20px;
  max-width: 1280px;
  width: 100%;
  margin: 0 auto;
  animation: shellIn 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
  box-sizing: border-box;
}
@keyframes shellIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.sidebar {
  flex-shrink: 0;
  width: 252px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: var(--ym-paper);
  border: 1px solid var(--ym-border-faint);
  border-radius: 20px;
  box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1);
  padding: 16px;
  overflow-y: auto;
  box-sizing: border-box;
}
.sb-head { padding: 2px 4px 10px; border-bottom: 1px solid var(--ym-border-faint); }
.sb-eyebrow, .nav-label, .ce-glabel, .tg-label, .card-preview-label { font-size: 9.5px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ym-text-light); font-family: var(--mono); }
.sb-title { font-family: var(--display); font-size: 16px; font-weight: 700; margin-top: 4px; display: flex; align-items: center; gap: 8px; }
.cnt { font-family: var(--mono); font-size: 10px; color: var(--ym-primary); background: var(--ym-primary-light); padding: 2px 7px; border-radius: 999px; }
.nav-group { display: flex; flex-direction: column; gap: 4px; }
.nav-label { padding: 0 6px; margin: 6px 0 2px; }
.nav-item { position: relative; width: 100%; min-height: 44px; margin: 0; gap: 11px; padding: 10px 11px; border-radius: 12px; cursor: pointer; transition: 0.2s; border: 1.2px solid transparent; background: transparent; color: inherit; font-family: var(--sans); line-height: normal; text-align: left; box-sizing: border-box; }
.nav-item::after { border: 0; }
.nav-item:focus-visible, .settings-entry:focus-visible { outline: 3px solid var(--ym-focus-ring); outline-offset: 2px; }
.nav-item.on { background: var(--ym-primary-light); border-color: rgba(139, 94, 60, 0.18); }
.nav-item.on::before { content: ''; position: absolute; left: -16px; top: 50%; transform: translateY(-50%); width: 3px; height: 22px; border-radius: 0 3px 3px 0; background: var(--ym-primary); }
.nav-ic { width: 32px; height: 32px; border-radius: 9px; display: flex; align-items: center; justify-content: center; color: #fff; flex-shrink: 0; overflow: hidden; }
.nav-ic.muted { background: var(--ym-bg-soft); color: var(--ym-text-light); }
.nav-tx { flex: 1; min-width: 0; }
.nav-b { font-size: 13px; font-weight: 600; color: var(--ym-text-main); display: block; line-height: 1.2; }
.nav-tx > text:last-child { font-size: 9.5px; color: var(--ym-text-light); display: block; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nav-item.on .nav-b { color: var(--ym-primary); }
.nav-item.disabled { cursor: not-allowed; opacity: 0.55; }
.nav-soon { font-size: 8.5px; font-weight: 700; letter-spacing: 0.05em; color: var(--ym-text-light); background: var(--ym-bg-soft); border: 1px dashed var(--ym-border-light); padding: 2px 6px; border-radius: 5px; font-family: var(--mono); flex-shrink: 0; }
.sb-foot { margin-top: auto; padding: 12px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); border-radius: 12px; }
.ft-top { display: flex; justify-content: space-between; margin-bottom: 8px; }
.ft-lab { font-size: 10px; font-weight: 700; color: var(--ym-text-sub); letter-spacing: 0.04em; }
.ft-val { font-family: var(--mono); font-size: 12px; font-weight: 700; color: var(--ym-film-text); }
.ft-bar { height: 6px; border-radius: 3px; background: var(--ym-border-light); overflow: hidden; }
.ft-fill { height: 100%; background: linear-gradient(90deg, var(--ym-primary), var(--ym-film)); border-radius: 3px; }
.ft-hint { font-size: 9.5px; color: var(--ym-text-light); margin-top: 7px; line-height: 1.5; display: block; }

.content { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 14px; overflow: hidden; }
.mobile-nav { display: none; }
.module-head { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 16px 20px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 20px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); }
.mh-l { gap: 13px; }
.mh-ic { width: 38px; height: 38px; border-radius: 11px; display: flex; align-items: center; justify-content: center; color: #fff; flex-shrink: 0; }
.mh-tt { font-family: var(--display); font-size: 18px; font-weight: 700; line-height: 1.15; display: block; }
.mh-ts { font-size: 11px; color: var(--ym-text-light); margin-top: 3px; display: block; }
.stamp { display: inline-flex; align-items: center; gap: 5px; font-size: 10px; font-weight: 700; letter-spacing: 0.06em; padding: 5px 11px; border-radius: 8px; border: 1.5px dashed currentColor; transform: rotate(-2deg); background: rgba(255, 253, 248, 0.75); font-family: var(--display); white-space: nowrap; }
.stamp::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.stamp-open { color: var(--ym-film-text); }
.stamp-blue { color: var(--ym-campus-blue); }
.stamp-green { color: var(--ym-campus-green); }
.stamp-primary { color: var(--ym-primary); }

.pane-wrap { flex: 1; min-height: 0; position: relative; }
.pane { position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 20px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); overflow: hidden; animation: paneIn 0.32s cubic-bezier(0.22, 0.61, 0.36, 1); }
@keyframes paneIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.pane-scroll { flex: 1; overflow-y: auto; padding: 22px 24px; box-sizing: border-box; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px; align-content: start; }
.foodmap-dependency-state { min-height: 180px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; border: 1px solid var(--ym-border-faint); border-radius: 14px; background: var(--ym-bg-soft); text-align: center; box-sizing: border-box; }
.foodmap-dependency-state.error { background: rgba(196, 111, 63, 0.05); border-color: rgba(196, 111, 63, 0.18); }
.foodmap-dependency-title { font-family: var(--display); font-size: 15px; font-weight: 700; color: var(--ym-text-main); }
.foodmap-dependency-desc { max-width: 420px; font-size: 11px; line-height: 1.6; color: var(--ym-text-sub); }
.foodmap-retry-btn { width: auto; min-height: 44px; margin: 6px 0 0; padding: 8px 16px; border: 0; border-radius: 10px; background: var(--ym-primary); color: #fff; font-family: var(--sans); font-size: 12px; font-weight: 600; line-height: normal; cursor: pointer; }
.foodmap-retry-btn::after { border: 0; }
.foodmap-global-status { display: flex; align-items: center; justify-content: center; gap: 12px; margin: 10px 24px 0; padding: 9px 14px; border: 1px solid rgba(79, 111, 143, 0.18); border-radius: 10px; background: rgba(79, 111, 143, 0.07); color: var(--ym-campus-blue); font-size: 11px; line-height: 1.5; }
.foodmap-global-status.error { border-color: rgba(196, 111, 63, 0.22); background: rgba(196, 111, 63, 0.07); color: var(--ym-film); }
.foodmap-global-retry { width: auto; min-height: 44px; margin: 0; padding: 5px 11px; border: 1px solid currentColor; border-radius: 8px; background: transparent; color: inherit; font-family: var(--sans); font-size: 11px; font-weight: 600; line-height: normal; cursor: pointer; }
.foodmap-global-retry::after { border: 0; }
.fg-full { grid-column: 1 / -1; }
.fg-item { display: flex; flex-direction: column; gap: 6px; }
.fg-label { display: flex; align-items: center; justify-content: space-between; font-size: 10px; font-weight: 700; color: var(--ym-text-light); letter-spacing: 0.05em; text-transform: uppercase; }
.vis-hint { font-size: 9px; font-weight: 600; text-transform: none; letter-spacing: 0; color: var(--ym-text-light); }
.vis-hint.on { color: var(--ym-campus-green-text); }
.fg-input, .fg-select, .fg-textarea { width: 100%; font-family: var(--sans); font-size: 13px; color: var(--ym-text-main); background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); border-radius: 10px; padding: 10px 12px; transition: 0.18s; outline: none; box-sizing: border-box; min-height: 40px; }
.fg-input:focus, .fg-textarea:focus { border-color: var(--ym-primary); background: var(--ym-paper); box-shadow: 0 0 0 3px rgba(139, 94, 60, 0.08); }
.fg-input.mono, .mono { font-family: var(--mono); font-size: 12px; }
.fg-textarea { resize: none; line-height: 1.6; min-height: 80px; }
.fg-with-switch { gap: 10px; }
.fg-with-switch .fg-input { flex: 1; }
.fg-help { font-size: 10px; color: var(--ym-text-light); line-height: 1.5; margin-top: 14px; display: block; }
.switch { width: 36px; height: 21px; border-radius: 999px; background: var(--ym-border-light); position: relative; cursor: pointer; transition: 0.22s; flex-shrink: 0; }
.switch::after { content: ''; position: absolute; top: 2.5px; left: 2.5px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2); transition: 0.22s cubic-bezier(0.34, 1.56, 0.64, 1); }
.switch.on { background: var(--ym-primary); }
.switch.green.on { background: var(--ym-campus-green); }
.switch.on::after { left: 17.5px; }
.avatar-visibility-switch { width: 44px; height: 44px; min-width: 44px; min-height: 44px; margin: 0; padding: 0; border: 0; background: transparent; }
.avatar-visibility-switch::before { content: ''; position: absolute; left: 4px; top: 11.5px; width: 36px; height: 21px; border-radius: 999px; background: var(--ym-border-light); transition: 0.22s; }
.avatar-visibility-switch::after { top: 14px; left: 6.5px; }
.avatar-visibility-switch.on { background: transparent; }
.avatar-visibility-switch.on::before { background: var(--ym-primary); }
.avatar-visibility-switch.on::after { left: 21.5px; }
.avatar-visibility-switch:focus-visible { outline: 3px solid var(--ym-focus-ring); outline-offset: 2px; }
.precision-row { margin-top: 10px; gap: 10px; flex-wrap: wrap; }
.precision-seg { display: inline-flex; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); border-radius: 10px; padding: 3px; }
.seg-btn { width: auto; min-height: 44px; margin: 0; font-size: 11.5px; font-weight: 600; line-height: normal; color: var(--ym-text-sub); background: transparent; border: 0; padding: 7px 13px; border-radius: 7px; cursor: pointer; transition: 0.18s; box-sizing: border-box; }
.seg-btn::after { border: 0; }
.seg-btn.on { background: var(--ym-paper); color: var(--ym-primary); box-shadow: 0 1px 3px rgba(55, 42, 28, 0.1); }
.mp-btn { gap: 6px; min-height: 44px; margin: 0; font-size: 12px; font-weight: 600; line-height: normal; color: var(--ym-primary); background: var(--ym-primary-light); border: 1px solid rgba(139, 94, 60, 0.2); padding: 8px 13px; border-radius: 10px; cursor: pointer; transition: 0.18s; }
.mp-btn::after { border: 0; }
.mp-btn[disabled] { opacity: 0.5; cursor: not-allowed; }
.mp-btn:focus-visible { outline: 3px solid var(--ym-focus-ring); outline-offset: 2px; }
.locate-btn { color: var(--ym-campus-green-text); background: rgba(91, 125, 91, 0.08); border-color: rgba(91, 125, 91, 0.2); }
.locate-btn.loading { opacity: 0.72; pointer-events: none; }
.mp-result { margin-top: 10px; display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--ym-text-sub); padding: 9px 12px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); border-radius: 10px; }
.mp-tag { font-size: 9.5px; font-weight: 700; letter-spacing: 0.04em; color: var(--ym-primary); background: var(--ym-primary-light); padding: 3px 8px; border-radius: 999px; text-transform: uppercase; font-family: var(--mono); flex-shrink: 0; }
.location-assist-note { margin-top: 8px; display: flex; align-items: flex-start; gap: 7px; color: var(--ym-text-sub); font-size: 11px; line-height: 1.5; padding: 8px 10px; border-radius: 10px; background: rgba(91, 125, 91, 0.07); border: 1px solid rgba(91, 125, 91, 0.16); }
.location-assist-note svg { flex: 0 0 auto; margin-top: 1px; }
.location-assist-note.success { color: var(--ym-campus-green-text); }
.location-assist-note.error { color: #a9473b; background: rgba(169, 71, 59, 0.07); border-color: rgba(169, 71, 59, 0.16); }

.card-edit { display: flex; flex-direction: column; gap: 22px; align-items: stretch; }
.card-preview-label { margin-bottom: 10px; display: flex; align-items: flex-start; gap: 7px; }
.card-preview-label > view { display: flex; flex-direction: column; gap: 2px; }
.card-preview-title { display: block; }
.card-preview-boundary { display: block; color: var(--ym-text-sub); font-family: var(--sans); font-size: 10px; font-weight: 500; letter-spacing: 0; line-height: 1.5; text-transform: none; }
.live { background: var(--ym-campus-green); }
.business-card, .public-hero { position: relative; overflow: hidden; border-radius: 20px; background: linear-gradient(165deg, rgba(255, 253, 248, 0.98), rgba(248, 242, 232, 0.94)); border: 1px solid var(--ym-border-faint); box-shadow: 0 20px 60px rgba(75, 58, 39, 0.1); transition: background 0.3s; display: flex; flex-direction: column; }
.business-card::before, .public-hero::before { content: ''; position: absolute; top: -40px; right: -40px; width: 180px; height: 180px; border-radius: 50%; background: radial-gradient(circle, rgba(196, 111, 63, 0.13), transparent 70%); pointer-events: none; }
.business-card::after, .public-hero::after { content: ''; position: absolute; bottom: -30px; left: -30px; width: 140px; height: 140px; border-radius: 50%; background: radial-gradient(circle, rgba(79, 111, 143, 0.08), transparent 70%); pointer-events: none; }
.bc-texture, .hero-texture { position: absolute; inset: 0; pointer-events: none; z-index: 0; opacity: 0.35; background-image: radial-gradient(circle at 2px 2px, rgba(139, 94, 60, 0.045) 1px, transparent 0); background-size: 16px 16px; }
.bc-deco, .hero-deco-line { position: relative; z-index: 1; height: 3px; background: linear-gradient(90deg, transparent, var(--ym-accent), var(--ym-film), var(--ym-accent), transparent); opacity: 0.25; flex-shrink: 0; }
.bc-inner, .hero-inner { position: relative; z-index: 2; display: flex; align-items: center; gap: 22px; padding: 22px 26px 18px; flex-shrink: 0; }
.avatar-zone { position: relative; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
.avatar-ring { position: relative; width: 96px; height: 96px; display: flex; align-items: center; justify-content: center; }
.avatar-ring::before { content: ''; position: absolute; inset: -8px; border-radius: 50%; border: 1.6px dashed rgba(139, 94, 60, 0.22); animation: rotateSlow 48s linear infinite; }
.avatar-ring::after { content: ''; position: absolute; inset: -18px; border-radius: 50%; border: 1px dotted rgba(196, 111, 63, 0.12); animation: rotateSlow 80s linear infinite reverse; }
@keyframes rotateSlow { to { transform: rotate(360deg); } }
.bc-avatar, .avatar { width: 82px; height: 82px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-family: var(--display); font-weight: 700; color: #fff; font-size: 32px; letter-spacing: -1px; background: linear-gradient(145deg, var(--ym-accent), color-mix(in srgb, var(--ym-accent) 50%, #2f2a25)); border: 3.5px solid var(--ym-paper); box-shadow: 0 8px 24px -4px rgba(139, 94, 60, 0.45), 0 4px 12px -2px rgba(196, 111, 63, 0.25), inset 0 2px 4px rgba(255, 255, 255, 0.15); position: relative; z-index: 1; overflow: hidden; transition: border-radius 0.25s, background 0.3s; }
.image-avatar { display: block; }
.avatar-squircle .bc-avatar { border-radius: 22px; }
.bc-avatar-hint { position: absolute; inset: 0; border-radius: inherit; background: rgba(0, 0, 0, 0.45); display: flex; align-items: center; justify-content: center; color: #fff; font-size: 10px; font-weight: 600; opacity: 0; transition: 0.2s; flex-direction: column; gap: 2px; text-align: center; padding: 4px; }
.bc-avatar:hover .bc-avatar-hint { opacity: 1; }
.bc-avatar-hint svg { width: 16px; height: 16px; }
.bc-avatar-status, .avatar-status { position: absolute; bottom: 2px; right: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--ym-campus-green); border: 3px solid var(--ym-paper); z-index: 2; box-shadow: 0 2px 6px rgba(111, 139, 104, 0.4); }
.bc-info, .hero-info { flex: 1; min-width: 0; }
.bc-name-row, .name-row { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.bc-name, .name { font-family: var(--display); font-size: 24px; font-weight: 700; line-height: 1.15; letter-spacing: -0.02em; }
.bc-real-badge, .real-name-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; color: var(--ym-accent); padding: 2px 9px 2px 7px; border-radius: 999px; background: var(--ym-accent-light); border: 1px solid var(--ym-accent-light); }
.bc-real-badge svg { width: 11px; height: 11px; opacity: 0.7; }
.bc-bio-row, .bio-row { margin-top: 6px; position: relative; padding-left: 14px; }
.bc-bio-row::before, .bio-row::before { content: ''; position: absolute; left: 0; top: 4px; bottom: 4px; width: 2.5px; border-radius: 2px; background: var(--ym-primary-light); opacity: 0.6; }
.bc-bio, .bio { font-size: 12.5px; color: var(--ym-text-sub); line-height: 1.65; font-style: italic; display: block; }
.bc-chips, .chips-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 11px; }
.bc-chip, .chip { font-size: 10.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); color: var(--ym-text-sub); }
.bc-chip.city, .chip.city { color: var(--ym-film-text); background: rgba(196, 111, 63, 0.07); border-color: rgba(196, 111, 63, 0.16); }
.bc-chip.cls, .chip.cls { color: var(--ym-campus-blue); background: rgba(79, 111, 143, 0.07); border-color: rgba(79, 111, 143, 0.15); }
.bc-chip.status, .chip.status { color: var(--ym-campus-green-text); background: rgba(111, 139, 104, 0.08); border-color: rgba(111, 139, 104, 0.18); }
.bc-actions { display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; }
.bc-act-btn { width: 44px; height: 44px; border-radius: 14px; background: var(--ym-paper); border: 1.2px solid var(--ym-border-faint); color: var(--ym-text-sub); cursor: pointer; display: flex; align-items: center; justify-content: center; transition: 0.22s cubic-bezier(0.22, 0.61, 0.36, 1); position: relative; }
.avatar-upload-button { min-width: 44px; min-height: 44px; margin: 0; padding: 0; line-height: 1; }
.avatar-upload-button::after { border: 0; }
.card-preview-trigger { min-width: 44px; min-height: 44px; margin: 0; padding: 0; line-height: 1; }
.card-preview-trigger::after { border: 0; }
.bc-act-btn:hover { color: var(--ym-primary); border-color: var(--ym-primary); transform: translateY(-3px) scale(1.05); box-shadow: 0 8px 20px -4px rgba(139, 94, 60, 0.25); }
.bc-act-btn.primary { background: var(--ym-primary); color: #fff; border-color: var(--ym-primary); }
.tooltip { position: absolute; right: calc(100% + 10px); top: 50%; transform: translateY(-50%); font-size: 10.5px; font-weight: 600; color: var(--ym-text-main); background: var(--ym-paper); border: 1px solid var(--ym-border-faint); padding: 5px 10px; border-radius: 8px; white-space: nowrap; opacity: 0; pointer-events: none; transition: 0.2s; box-shadow: 0 4px 14px -4px rgba(55, 42, 28, 0.15); }
.bc-act-btn:hover .tooltip { opacity: 1; transform: translateY(-50%) translateX(-3px); }
.bc-foot-bar, .hero-foot-bar { margin: 0 20px 14px; display: flex; align-items: center; justify-content: space-between; position: relative; z-index: 2; flex-shrink: 0; }
.hf-capsule { gap: 5px; font-size: 9px; color: var(--ym-text-light); letter-spacing: 0.04em; text-transform: uppercase; font-family: var(--mono); padding: 4px 11px; border-radius: 999px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); position: relative; z-index: 1; }
.hf-val { color: var(--ym-primary); font-weight: 600; }
.bg-filmstrip .bc-texture { opacity: 0; }
.bg-contour .bc-texture { opacity: 0.5; background-image: repeating-linear-gradient(0deg, transparent 0 14px, rgba(139, 94, 60, 0.08) 14px 15px), repeating-linear-gradient(90deg, transparent 0 22px, rgba(139, 94, 60, 0.05) 22px 23px); }
.bg-blueprint { background: linear-gradient(145deg, #eef2f5, #dde6ec); }
.bg-blueprint .bc-texture { opacity: 0.6; background-image: linear-gradient(rgba(79, 111, 143, 0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(79, 111, 143, 0.1) 1px, transparent 1px); background-size: 18px 18px; }
.bg-campus { background: linear-gradient(145deg, #f1f4ee, #e4ecdf); }
.bg-campus .bc-texture { opacity: 0.45; background-image: radial-gradient(circle at 2px 2px, rgba(111, 139, 104, 0.12) 1px, transparent 0); background-size: 14px 14px; }
.bg-warm { background: linear-gradient(145deg, #fbeee2, #f3dac4); }
.bg-warm .bc-texture { opacity: 0.5; background: radial-gradient(circle at 80% 20%, rgba(196, 111, 63, 0.16), transparent 55%); }
.ce-group { margin-bottom: 22px; }
.ce-glabel { margin-bottom: 9px; display: flex; align-items: center; gap: 6px; }
.ce-hint { font-size: 9.5px; color: var(--ym-text-light); text-transform: none; letter-spacing: 0; font-weight: 500; }
.bg-pool { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
.bg-swatch { width: 100%; min-height: 44px; aspect-ratio: 1; margin: 0; padding: 0; border-radius: 10px; cursor: pointer; border: 1.6px solid var(--ym-border-faint); position: relative; overflow: hidden; transition: 0.18s; background: var(--ym-bg-soft); display: flex; align-items: center; justify-content: center; line-height: normal; box-sizing: border-box; }
.bg-swatch::after { content: attr(data-name); position: absolute; bottom: 3px; left: 0; right: 0; text-align: center; font-size: 8px; color: var(--ym-text-sub); font-weight: 600; }
.bg-swatch.on { border-color: var(--ym-primary); box-shadow: 0 0 0 3px var(--ym-primary-light); }
.swatch-grain { background: linear-gradient(145deg, #fbf6ec, #f0e6d2); background-image: radial-gradient(circle at 3px 3px, rgba(139, 94, 60, 0.18) 1px, transparent 0); background-size: 10px 10px; }
.swatch-filmstrip { background: linear-gradient(145deg, #fbf6ec, #f0e6d2); }
.swatch-contour { background: linear-gradient(145deg, #fbf6ec, #f0e6d2); background-image: repeating-linear-gradient(0deg, transparent 0 6px, rgba(139, 94, 60, 0.14) 6px 7px); }
.swatch-blueprint { background: linear-gradient(145deg, #eef2f5, #dde6ec); background-image: linear-gradient(rgba(79, 111, 143, 0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(79, 111, 143, 0.18) 1px, transparent 1px); background-size: 8px 8px; }
.swatch-campus { background: linear-gradient(145deg, #f1f4ee, #e4ecdf); background-image: radial-gradient(circle at 3px 3px, rgba(111, 139, 104, 0.2) 1px, transparent 0); background-size: 10px 10px; }
.swatch-warm { background: radial-gradient(circle at 70% 30%, rgba(196, 111, 63, 0.3), transparent 60%), linear-gradient(145deg, #fbeee2, #f3dac4); }
.switch-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.ce-switch-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 13px; border-radius: 11px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); }
.ce-switch-row .l { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.row-title { font-size: 12.5px; font-weight: 600; color: var(--ym-text-main); }
.ce-switch-row .l text:last-child { font-size: 10px; color: var(--ym-text-light); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.accent-pool, .shape-pool, .tag-pool, .tag-grid { display: flex; gap: 9px; flex-wrap: wrap; }
.accent-swatch { width: 34px; height: 34px; border-radius: 50%; cursor: pointer; border: 2.5px solid transparent; transition: 0.15s; position: relative; }
.accent-swatch.on { border-color: var(--ym-text-main); }
.accent-swatch.on::after { content: ''; position: absolute; inset: 5px; border-radius: 50%; border: 2px solid #fff; }
.shape-opt { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px; border: 1.2px solid var(--ym-border-faint); border-radius: 11px; cursor: pointer; transition: 0.18s; background: var(--ym-bg-soft); font-size: 11.5px; font-weight: 600; color: var(--ym-text-sub); }
.shape-opt.on { border-color: var(--ym-primary); background: var(--ym-primary-light); color: var(--ym-primary); }
.demo { width: 18px; height: 18px; background: currentColor; flex-shrink: 0; }
.demo.circle { border-radius: 50%; }
.demo.squircle { border-radius: 6px; }
.opt-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; }
.opt-card { display: flex; width: 100%; min-height: 44px; margin: 0; flex-direction: column; align-items: center; gap: 6px; padding: 13px 6px; border: 1.2px solid var(--ym-border-faint); border-radius: 12px; cursor: pointer; transition: 0.2s; background: var(--ym-bg-soft); text-align: center; line-height: normal; box-sizing: border-box; }
.opt-card::after { border: 0; }
.opt-card.on { border-color: var(--ym-primary); background: var(--ym-primary-light); }
.oi { width: 30px; height: 30px; border-radius: 9px; display: flex; align-items: center; justify-content: center; color: #fff; overflow: hidden; }
.ol { font-size: 11.5px; font-weight: 600; }
.od { font-size: 9px; color: var(--ym-text-light); line-height: 1.3; }
.tag-opt { display: inline-flex; width: auto; min-height: 44px; margin: 0; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 500; line-height: normal; padding: 6px 12px; border-radius: 999px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); color: var(--ym-text-sub); cursor: pointer; transition: 0.18s; box-sizing: border-box; }
.tag-opt::after { border: 0; }
.tag-opt.on { background: rgba(196, 111, 63, 0.1); color: var(--ym-film-text); border-color: rgba(196, 111, 63, 0.25); }
.tag-opt.on::before { content: '✓'; font-size: 9px; margin-right: 2px; }
.precision-disclosure { margin-top: 18px; padding: 12px 14px; border-radius: 12px; background: rgba(196, 111, 63, 0.08); border: 1px solid rgba(196, 111, 63, 0.18); color: var(--ym-text-main); font-size: 11px; line-height: 1.7; }
.privacy-confirm { margin-top: 18px; padding: 13px 15px; border-radius: 12px; background: rgba(79, 111, 143, 0.06); border: 1px solid rgba(79, 111, 143, 0.14); display: flex; gap: 10px; align-items: flex-start; font-size: 11px; color: var(--ym-text-sub); line-height: 1.6; }
.food-map-consent-checkbox { width: 100%; min-height: 44px; margin: 18px 0 0; font-family: var(--sans); text-align: left; box-sizing: border-box; }
.food-map-consent-checkbox::after { border: 0; }
.ck { width: 16px; height: 16px; border-radius: 5px; border: 1.5px solid var(--ym-campus-blue); flex-shrink: 0; margin-top: 1px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: 0.18s; color: transparent; font-size: 10px; font-weight: 700; }
.ck.on { background: var(--ym-campus-blue); color: #fff; }
.vis-row { justify-content: space-between; gap: 14px; padding: 12px 14px; border-radius: 11px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); transition: 0.2s; }
.food-map-visibility-switch { width: 44px; height: 44px; min-width: 44px; min-height: 44px; margin: 0; padding: 0; border: 0; background: transparent; }
.food-map-visibility-switch::before { content: ''; position: absolute; left: 4px; top: 11.5px; width: 36px; height: 21px; border-radius: 999px; background: var(--ym-border-light); transition: 0.22s; }
.food-map-visibility-switch::after { top: 14px; left: 6.5px; border: 0; }
.food-map-visibility-switch.on { background: transparent; }
.food-map-visibility-switch.on::before { background: var(--ym-campus-green); }
.food-map-visibility-switch.on::after { left: 21.5px; }
.vl { gap: 11px; min-width: 0; }
.vi { width: 30px; height: 30px; border-radius: 9px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.vi.film { background: rgba(196, 111, 63, 0.1); color: var(--ym-film); }
.vt { font-size: 12.5px; font-weight: 600; display: block; }
.vd { font-size: 10px; color: var(--ym-text-light); display: block; margin-top: 2px; }

.contact-list { display: flex; flex-direction: column; gap: 10px; }
.contact-replace-note { display: block; margin: -2px 0 12px; padding: 9px 11px; border-radius: 9px; background: rgba(79, 111, 143, 0.08); color: var(--ym-campus-blue); font-size: 10.5px; line-height: 1.6; }
.contact-item { border: 1px solid var(--ym-border-faint); border-radius: 12px; background: var(--ym-bg-soft); padding: 11px 13px; transition: 0.2s; }
.contact-item.on { border-color: rgba(139, 94, 60, 0.25); background: var(--ym-paper); }
.ci-head { justify-content: space-between; gap: 10px; margin-bottom: 8px; }
.ci-type-wrap { gap: 8px; min-width: 0; }
.ci-type-ic { width: 26px; height: 26px; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #fff; flex-shrink: 0; overflow: hidden; }
.ci-type-name { font-size: 12px; font-weight: 600; color: var(--ym-text-main); }
.ci-actions { gap: 10px; flex-shrink: 0; }
.ci-vis { font-size: 10px; color: var(--ym-text-light); font-weight: 600; }
.ci-vis.on { color: var(--ym-campus-green-text); }
.ci-del { width: 24px; height: 24px; border-radius: 7px; display: flex; align-items: center; justify-content: center; color: var(--ym-text-light); cursor: pointer; transition: 0.15s; flex-shrink: 0; }
.ci-del svg { width: 13px; height: 13px; }
.contact-saved-value { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 7px; color: var(--ym-text-sub); font-family: var(--mono); font-size: 10px; }
.contact-saved-value text:last-child { color: var(--ym-campus-green); font-family: var(--sans); font-weight: 600; }
.contact-saved-value text:last-child.ready { color: var(--ym-campus-blue); }
.contact-add-wrap { margin-top: 4px; }
.add-contact { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 11px; border: 1.5px dashed var(--ym-border-light); border-radius: 12px; background: transparent; color: var(--ym-text-sub); font-size: 12px; font-weight: 600; cursor: pointer; transition: 0.18s; box-sizing: border-box; }
.add-contact svg { width: 14px; height: 14px; }
.contact-type-menu { margin-top: 8px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 12px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); padding: 12px; animation: menuIn 0.18s ease; }
@keyframes menuIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.contact-type-menu-title { font-size: 11px; font-weight: 700; color: var(--ym-text-sub); margin-bottom: 10px; text-align: center; display: block; }
.contact-type-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.contact-type-option { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 10px 4px; border: 1.2px solid var(--ym-border-faint); border-radius: 10px; background: var(--ym-bg-soft); cursor: pointer; transition: 0.18s; }
.cp-preview { margin-top: 14px; padding: 12px 14px; border: 1px solid var(--ym-border-faint); border-radius: 12px; background: var(--ym-bg-soft); }
.cp-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.cp-chip { font-size: 10.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); color: var(--ym-text-sub); font-family: var(--mono); }
.cp-chip text { color: var(--ym-primary); font-weight: 700; margin-right: 4px; font-family: var(--sans); }

.preview-overlay, .map-modal { position: fixed; inset: 0; z-index: 100; background: rgba(55, 42, 28, 0.5); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; padding: 20px; box-sizing: border-box; }
.preview-frame, .map-modal-frame { width: 100%; max-height: 90vh; background: var(--ym-bg); border-radius: 20px; box-shadow: 0 40px 100px rgba(0, 0, 0, 0.4); overflow: hidden; display: flex; flex-direction: column; }
.preview-frame { max-width: 840px; }
.preview-head, .map-modal-head { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; padding: 14px 20px; background: var(--ym-paper); border-bottom: 1px solid var(--ym-border-faint); }
.ph-title, .mm-title { font-family: var(--display); font-size: 14px; font-weight: 600; display: block; }
.ph-sub, .mm-sub { font-size: 10px; color: var(--ym-text-light); font-family: var(--mono); margin-top: 2px; display: block; }
.ph-close, .mm-close { width: 44px; height: 44px; margin: 0; padding: 0; line-height: normal; border-radius: 9px; border: 1px solid var(--ym-border-faint); background: var(--ym-bg-soft); display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--ym-text-sub); }
.ph-close::after, .mm-close::after { border: 0; }
.preview-body { flex: 1; overflow-y: auto; padding: 18px 20px; }
.profile-stage { max-width: 800px; width: 100%; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
.public-tabs { display: flex; gap: 3px; padding: 5px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 16px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); flex-shrink: 0; }
.public-tab { flex: 1; min-width: 0; min-height: 44px; margin: 0; border: 0; padding: 10px 16px; border-radius: 12px; background: transparent; color: var(--ym-text-sub); font-family: var(--sans); font-size: 13px; font-weight: 600; line-height: normal; cursor: pointer; transition: 0.22s; display: flex; align-items: center; justify-content: center; gap: 7px; box-sizing: border-box; }
.public-tab::after { border: 0; }
.public-tab.on { background: var(--ym-primary); color: #fff; box-shadow: 0 4px 14px -3px rgba(139, 94, 60, 0.45); }
.preview-detail-grid { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 12px; }
.preview-detail-panel { display: block; }
.card, .detail-card { background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 20px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); }
.detail-card { padding: 22px 24px; }
.food-map-preview-public { min-width: 0; }
.food-map-preview-public .detail-card { height: 100%; box-sizing: border-box; }
.food-map-preview-status { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; min-width: 0; padding: 22px 24px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 20px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); }
.public-preview-directory-status { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; min-height: 140px; padding: 22px 24px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 20px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); color: var(--ym-text-sub); font-size: 13px; line-height: 1.7; box-sizing: border-box; }
.food-map-preview-description { color: var(--ym-text-main); font-size: 12.5px; line-height: 1.7; }
.food-map-preview-empty { color: var(--ym-text-light); font-size: 11px; }
.dc-head { justify-content: space-between; margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--ym-border-faint); gap: 12px; }
.lt { gap: 12px; }
.ic { width: 32px; height: 32px; border-radius: 10px; display: flex; align-items: center; justify-content: center; color: #fff; flex-shrink: 0; }
.ic.blue { background: linear-gradient(135deg, var(--ym-campus-blue), #36556f); }
.ic.film { background: linear-gradient(135deg, var(--ym-film), #a84e24); }
.tt { font-family: var(--display); font-size: 16px; font-weight: 700; color: var(--ym-text-main); display: block; }
.ts { font-size: 10px; color: var(--ym-text-light); display: block; margin-top: 2px; letter-spacing: 0.03em; }
.info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 28px; align-content: start; }
.kv { display: flex; align-items: flex-start; gap: 12px; padding: 10px 0; border-bottom: 1px dashed var(--ym-border-faint); }
.kv .k { font-size: 10px; color: var(--ym-text-light); font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; width: 76px; flex-shrink: 0; padding-top: 3px; }
.kv .v { font-size: 13px; color: var(--ym-text-main); font-weight: 500; flex: 1; min-width: 0; word-break: break-word; line-height: 1.5; }
.fm-msg { padding: 16px 18px; border-radius: 13px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); font-size: 12.5px; line-height: 1.75; color: var(--ym-text-main); font-style: italic; position: relative; margin-bottom: 12px; }
.tag { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 500; padding: 5px 12px; border-radius: 999px; background: rgba(196, 111, 63, 0.1); color: var(--ym-film-text); border: 1px solid rgba(196, 111, 63, 0.2); }
.contact-preview-list { display: flex; flex-direction: column; }
.contact-preview-row { display: flex; align-items: baseline; gap: 12px; padding: 10px 0; border-bottom: 1px dashed var(--ym-border-faint); }
.contact-preview-row .k { width: 76px; flex-shrink: 0; color: var(--ym-text-light); font-size: 10px; font-weight: 700; letter-spacing: 0.05em; }
.contact-preview-row .v { min-width: 0; color: var(--ym-text-main); font-family: var(--mono); font-size: 12px; word-break: break-word; }
.contact-preview-empty { display: block; padding: 12px 0 2px; color: var(--ym-text-light); font-size: 12px; }

.map-modal-frame { max-width: 680px; }
.map-modal-body { padding: 16px 20px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; }
.controlled-location-summary { display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; background: var(--ym-bg-soft); border: 1px solid var(--ym-border-faint); border-radius: 11px; }
.controlled-location-title { font-size: 13px; font-weight: 700; color: var(--ym-text-main); }
.controlled-location-desc { font-size: 10.5px; color: var(--ym-text-sub); }
.precise-marker-label { display: flex; flex-direction: column; gap: 7px; font-size: 11.5px; font-weight: 600; color: var(--ym-text-sub); }
.precise-marker-label input { box-sizing: border-box; width: 100%; height: 44px; padding: 0 12px; border: 1px solid var(--ym-border-faint); border-radius: 10px; background: var(--ym-paper); color: var(--ym-text-main); font-family: var(--sans); font-size: 12.5px; }

.seg-btn:focus-visible,
.bg-swatch:focus-visible,
.opt-card:focus-visible,
.tag-opt:focus-visible,
.food-map-visibility-switch:focus-visible,
.food-map-consent-checkbox:focus-visible,
.profile-save-button:focus-visible,
.foodmap-retry-btn:focus-visible,
.foodmap-global-retry:focus-visible,
.profile-preview-trigger:focus-visible,
.card-preview-trigger:focus-visible,
.avatar-upload-button:focus-visible,
.public-tab:focus-visible,
.mp-btn:focus-visible,
.ph-close:focus-visible,
.mm-close:focus-visible,
.precise-marker-label input:focus-visible {
  outline: 3px solid var(--ym-focus-ring);
  outline-offset: 2px;
}

@media (max-width: 860px) {
  .page { overflow: auto; }
  .topbar { padding: 8px 14px; height: auto; min-height: 50px; flex-wrap: wrap; gap: 8px; box-sizing: border-box; }
  .topbar .tb-l { flex: 1 1 220px; min-width: 0; flex-wrap: wrap; }
  .topbar .tb-r { margin-left: auto; flex-wrap: wrap; justify-content: flex-end; }
  .dirty { display: none; }
  .profile-center-shell { height: auto; flex-direction: column; padding: 12px 12px 24px; gap: 12px; }
  .sidebar { display: none; }
  .mobile-nav { display: flex; gap: 7px; overflow-x: auto; padding: 3px; background: var(--ym-paper); border: 1px solid var(--ym-border-faint); border-radius: 14px; box-shadow: 0 1px 2px rgba(55, 42, 28, 0.03), 0 12px 32px -10px rgba(55, 42, 28, 0.1); }
  .mn-item { flex-shrink: 0; min-height: 44px; gap: 7px; padding: 9px 13px; border-radius: 10px; font-size: 12px; font-weight: 600; color: var(--ym-text-sub); cursor: pointer; border: 1.2px solid transparent; transition: 0.18s; box-sizing: border-box; }
  .mn-item:focus-visible { outline: 2px solid var(--ym-campus-blue); outline-offset: 2px; }
  .mn-ic { width: 22px; height: 22px; border-radius: 7px; display: flex; align-items: center; justify-content: center; color: #fff; }
  .mn-item.on { background: var(--ym-primary-light); color: var(--ym-primary); border-color: rgba(139, 94, 60, 0.18); }
  .content { overflow: visible; }
  .pane-wrap { position: static; min-height: auto; }
  .pane { position: static; min-height: auto; }
  .form-grid, .switch-grid, .opt-grid, .preview-detail-grid { grid-template-columns: 1fr; }
  .bc-inner, .hero-inner { flex-direction: column; text-align: center; gap: 14px; padding: 18px 18px 14px; }
  .bc-name-row, .name-row { justify-content: center; }
  .bc-bio-row, .bio-row { padding-left: 0; }
  .bc-bio-row::before, .bio-row::before { display: none; }
  .bc-actions { flex-direction: row; justify-content: center; }
  .bg-pool { grid-template-columns: repeat(4, 1fr); }
  .contact-type-grid { grid-template-columns: repeat(2, 1fr); }
}

@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; animation: none !important; }
}
</style>
