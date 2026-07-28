<template>
  <view
    v-if="accessState === 'active' && actions.authorization.value === 'allowed'"
    class="admin-page"
  >
    <YmNavbar title="管理后台" show-back />

    <main class="admin-shell">
      <header class="ledger-header">
        <view>
          <text class="ledger-kicker">YOUTH MEMORY · GOVERNANCE</text>
          <h1 id="admin-page-heading" tabindex="-1">档案治理台账</h1>
          <text class="ledger-intro">审核成员准入，维护档案馆的可信与秩序。</text>
        </view>
        <view class="ledger-seal" aria-label="管理员权限已验证">
          <text>权限</text>
          <strong>已核验</strong>
        </view>
      </header>

      <nav class="admin-tabs" role="tablist" aria-label="治理分类">
        <button
          v-for="(tab, index) in ADMIN_TABS"
          :id="`admin-tab-${tab.key}`"
          :key="tab.key"
          class="admin-tab"
          :class="{ active: admin.activeTab.value === tab.key }"
          role="tab"
          :aria-selected="admin.activeTab.value === tab.key"
          :aria-controls="`admin-panel-${tab.key}`"
          :tabindex="admin.activeTab.value === tab.key ? 0 : -1"
          :disabled="admin.mutation.loading"
          :aria-disabled="admin.mutation.loading"
          @click="actions.selectTab(tab.key)"
          @keydown.enter.prevent.stop="activateAdminControl($event, () => actions.selectTab(tab.key), admin.mutation.loading)"
          @keydown.space.prevent.stop="activateAdminControl($event, () => actions.selectTab(tab.key), admin.mutation.loading)"
          @keydown="onTabKeydown($event, index)"
        >
          <span class="tab-index">{{ String(index + 1).padStart(2, '0') }}</span>
          {{ tab.label }}
        </button>
      </nav>

      <section
        :id="`admin-panel-${admin.activeTab.value}`"
        class="ledger-panel"
        role="tabpanel"
        :aria-labelledby="`admin-tab-${admin.activeTab.value}`"
        tabindex="0"
      >
        <header class="panel-heading">
          <view>
            <text class="panel-eyebrow">{{ currentTabCopy.serial }}</text>
            <h2>{{ currentTabCopy.title }}</h2>
            <text>{{ currentTabCopy.description }}</text>
          </view>
          <button
            class="line-button"
            :disabled="actions.currentState.value.loading"
            v-bind="adminButtonA11y(actions.currentState.value.loading)"
            aria-label="刷新当前治理列表"
            @click="actions.refresh"
            @keydown.enter.prevent.stop="activateAdminControl($event, actions.refresh, actions.currentState.value.loading)"
            @keydown.space.prevent.stop="activateAdminControl($event, actions.refresh, actions.currentState.value.loading)"
          >
            刷新台账
          </button>
        </header>

        <form class="filter-rail" aria-label="当前列表筛选" @submit.prevent="actions.applyFilters">
          <template v-if="admin.activeTab.value === 'users'">
            <label class="field-label" for="user-status">账号状态</label>
            <select id="user-status" v-model="admin.tabs.users.filters.status" class="field-control">
              <option value="">全部状态</option>
              <option v-for="item in USER_STATUS_OPTIONS" :key="item.value" :value="item.value">
                {{ item.label }}
              </option>
            </select>
          </template>

          <template v-else-if="admin.activeTab.value === 'invite-codes'">
            <fieldset class="field-group">
              <legend>启用状态</legend>
              <button
                v-for="item in INVITE_FILTER_OPTIONS"
                :key="item.label"
                type="button"
                class="filter-chip"
                :disabled="admin.mutation.loading || actions.currentState.value.loading"
                v-bind="adminButtonA11y(admin.mutation.loading || actions.currentState.value.loading)"
                :class="{ selected: admin.tabs['invite-codes'].filters.disabled === item.value }"
                :aria-pressed="admin.tabs['invite-codes'].filters.disabled === item.value"
                @click="setInviteFilter(item.value)"
                @keydown.enter.prevent.stop="activateAdminControl($event, () => setInviteFilter(item.value), admin.mutation.loading || actions.currentState.value.loading)"
                @keydown.space.prevent.stop="activateAdminControl($event, () => setInviteFilter(item.value), admin.mutation.loading || actions.currentState.value.loading)"
              >
                {{ item.label }}
              </button>
            </fieldset>
          </template>

          <template v-else-if="admin.activeTab.value === 'food-map'">
            <label class="field-label" for="map-status">治理状态</label>
            <select id="map-status" v-model="admin.tabs['food-map'].filters.moderationStatus" class="field-control">
              <option value="">全部状态</option>
              <option value="NORMAL">正常</option>
              <option value="HIDDEN">已隐藏</option>
            </select>
          </template>

          <template v-else-if="admin.activeTab.value === 'media'">
            <label class="field-label" for="media-status">媒体状态</label>
            <select id="media-status" v-model="admin.tabs.media.filters.status" class="field-control">
              <option value="">全部状态</option>
              <option v-for="item in MEDIA_STATUS_OPTIONS" :key="item.value" :value="item.value">
                {{ item.label }}
              </option>
            </select>
            <label class="field-label" for="media-purpose">用途</label>
            <select id="media-purpose" v-model="admin.tabs.media.filters.purpose" class="field-control">
              <option value="">全部用途</option>
              <option value="AVATAR">头像</option>
              <option value="SITE_IMAGE">站点图片</option>
            </select>
          </template>

          <template v-else>
            <label class="field-label" for="audit-target-type">目标类型</label>
            <select id="audit-target-type" v-model="admin.tabs['audit-logs'].filters.targetType" class="field-control">
              <option value="">全部类型</option>
              <option v-for="item in AUDIT_TARGET_OPTIONS" :key="item.value" :value="item.value">
                {{ item.label }}
              </option>
            </select>
            <label class="field-label" for="audit-target-id">目标 ID</label>
            <input
              id="audit-target-id"
              v-model="admin.tabs['audit-logs'].filters.targetId"
              class="field-control field-wide"
              maxlength="36"
              autocomplete="off"
              aria-label="审计目标 ID"
              placeholder="输入完整目标 ID"
            />
            <label class="field-label" for="audit-action">操作</label>
            <select id="audit-action" v-model="admin.tabs['audit-logs'].filters.action" class="field-control">
              <option value="">全部操作</option>
              <option v-for="item in AUDIT_ACTION_OPTIONS" :key="item.value" :value="item.value">
                {{ item.label }}
              </option>
            </select>
          </template>

          <button
            type="button"
            class="primary-button"
            :disabled="actions.currentState.value.loading || admin.mutation.loading"
            v-bind="adminButtonA11y(actions.currentState.value.loading || admin.mutation.loading)"
            @click="actions.applyFilters"
            @keydown.enter.prevent.stop="activateAdminControl($event, actions.applyFilters, actions.currentState.value.loading || admin.mutation.loading)"
            @keydown.space.prevent.stop="activateAdminControl($event, actions.applyFilters, actions.currentState.value.loading || admin.mutation.loading)"
          >
            应用筛选
          </button>
          <button
            type="button"
            class="line-button"
            :disabled="actions.currentState.value.loading || admin.mutation.loading"
            v-bind="adminButtonA11y(actions.currentState.value.loading || admin.mutation.loading)"
            @click="actions.resetFilters"
            @keydown.enter.prevent.stop="activateAdminControl($event, actions.resetFilters, actions.currentState.value.loading || admin.mutation.loading)"
            @keydown.space.prevent.stop="activateAdminControl($event, actions.resetFilters, actions.currentState.value.loading || admin.mutation.loading)"
          >
            重置筛选
          </button>
        </form>

        <section v-if="admin.activeTab.value === 'invite-codes'" class="create-ledger" aria-labelledby="invite-create-title">
          <view class="create-copy">
            <text class="panel-eyebrow">NEW ENTRY</text>
            <h3 id="invite-create-title">创建邀请码</h3>
            <text>明文仅在创建成功后显示一次，请立即妥善交付。</text>
          </view>
          <form class="create-form" @submit.prevent="submitInvite($event)">
            <label class="field-label" for="invite-max-uses">最大使用次数</label>
            <input
              id="invite-max-uses"
              v-model="inviteForm.maxUses"
              class="field-control"
              type="number"
              inputmode="numeric"
              min="1"
              max="1000"
              aria-label="邀请码最大使用次数"
              required
            />
            <label class="field-label" for="invite-expires-at">过期时间（可选）</label>
            <input id="invite-expires-at" v-model="inviteForm.expiresAt" class="field-control" type="datetime-local" aria-label="邀请码过期时间" />
            <label class="field-label" for="invite-note">备注（可选）</label>
            <input id="invite-note" v-model="inviteForm.note" class="field-control field-wide" maxlength="128" aria-label="邀请码备注" />
            <button
              id="invite-create"
              type="button"
              class="primary-button"
              :disabled="admin.mutation.loading"
              v-bind="adminButtonA11y(admin.mutation.loading)"
              @click="submitInvite($event)"
              @keydown.enter.prevent.stop="activateAdminControl($event, () => submitInvite($event), admin.mutation.loading)"
              @keydown.space.prevent.stop="activateAdminControl($event, () => submitInvite($event), admin.mutation.loading)"
            >创建并查看一次</button>
          </form>
        </section>

        <view class="list-status" aria-live="polite" aria-atomic="true">
          <text v-if="actions.currentState.value.loading && !actions.currentState.value.loaded">正在整理台账</text>
          <text v-else-if="actions.currentState.value.error">{{ actions.currentState.value.error }}</text>
          <text v-else-if="actions.currentState.value.loaded">共 {{ actions.currentState.value.total }} 条记录</text>
        </view>

        <view v-if="actions.currentState.value.loading && !actions.currentState.value.loaded" class="skeleton-list" role="status" aria-label="列表加载中">
          <view v-for="item in 3" :key="item" class="skeleton-row">
            <view class="skeleton-block short" />
            <view class="skeleton-block" />
          </view>
        </view>

        <view v-else-if="actions.currentState.value.error" class="state-card error-state">
          <text class="state-stamp">读取中断</text>
          <strong>暂时无法打开这本台账</strong>
          <text>{{ actions.currentState.value.error }}</text>
          <button class="primary-button" v-bind="adminButtonA11y(false)" @click="actions.retry" @keydown.enter.prevent.stop="activateAdminControl($event, actions.retry, false)" @keydown.space.prevent.stop="activateAdminControl($event, actions.retry, false)">重新读取</button>
        </view>

        <view v-else-if="actions.isCurrentEmpty.value" class="state-card">
          <text class="state-stamp neutral">无记录</text>
          <strong>当前筛选下没有记录</strong>
          <text>可以调整筛选条件后再次查询。</text>
        </view>

        <view v-else class="records">
          <article v-for="user in admin.activeTab.value === 'users' ? admin.tabs.users.items : []" :id="adminResourceCardId('user', user.userId)" :key="user.userId" class="record-card" tabindex="-1">
            <header class="record-head">
              <view>
                <text class="record-id">USER · {{ shortId(user.userId) }}</text>
                <h3>{{ user.nickname || user.realName }}</h3>
              </view>
              <text class="status-stamp" :class="statusTone(user.accountStatus)">{{ userStatusLabel(user.accountStatus) }}</text>
            </header>
            <dl class="record-grid">
              <view><dt>脱敏邮箱</dt><dd>{{ user.emailMasked }}</dd></view>
              <view><dt>身份</dt><dd>{{ user.role === 'ADMIN' ? '管理员' : '成员' }}</dd></view>
              <view><dt>届别</dt><dd>{{ user.graduationYear || '未填写' }}</dd></view>
              <view><dt>班级</dt><dd>{{ user.className || '未填写' }}</dd></view>
              <view><dt>专业</dt><dd>{{ user.major || '未填写' }}</dd></view>
              <view><dt>申请时间</dt><dd>{{ formatDate(user.createdAt) }}</dd></view>
            </dl>
            <view v-if="user.rejectionReason" class="record-note">上次拒绝原因：{{ user.rejectionReason }}</view>
            <footer class="record-actions">
              <button v-if="getAdminUserActions(user.accountStatus).includes('APPROVE')" :id="adminActionTriggerId('user', user.userId, 'APPROVE')" class="action-button positive" :data-focus-trigger="adminActionTriggerSelectorValue('user', user.userId, 'APPROVE')" :data-focus-fallback-card="adminResourceCardId('user', user.userId)" :data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="openGovernanceDialog($event, 'user', user.userId, 'APPROVE')" @keydown.enter.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'user', user.userId, 'APPROVE'), admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'user', user.userId, 'APPROVE'), admin.mutation.loading)">通过</button>
              <button v-if="getAdminUserActions(user.accountStatus).includes('REJECT')" :id="adminActionTriggerId('user', user.userId, 'REJECT')" class="action-button danger" :data-focus-trigger="adminActionTriggerSelectorValue('user', user.userId, 'REJECT')" :data-focus-fallback-card="adminResourceCardId('user', user.userId)" :data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="openGovernanceDialog($event, 'user', user.userId, 'REJECT')" @keydown.enter.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'user', user.userId, 'REJECT'), admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'user', user.userId, 'REJECT'), admin.mutation.loading)">拒绝</button>
              <button v-if="getAdminUserActions(user.accountStatus).includes('DISABLE')" :id="adminActionTriggerId('user', user.userId, 'DISABLE')" class="action-button danger" :data-focus-trigger="adminActionTriggerSelectorValue('user', user.userId, 'DISABLE')" :data-focus-fallback-card="adminResourceCardId('user', user.userId)" :data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="openGovernanceDialog($event, 'user', user.userId, 'DISABLE')" @keydown.enter.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'user', user.userId, 'DISABLE'), admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'user', user.userId, 'DISABLE'), admin.mutation.loading)">停用</button>
              <button v-if="getAdminUserActions(user.accountStatus).includes('ENABLE')" :id="adminActionTriggerId('user', user.userId, 'ENABLE')" class="action-button positive" :data-focus-trigger="adminActionTriggerSelectorValue('user', user.userId, 'ENABLE')" :data-focus-fallback-card="adminResourceCardId('user', user.userId)" :data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="openGovernanceDialog($event, 'user', user.userId, 'ENABLE')" @keydown.enter.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'user', user.userId, 'ENABLE'), admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'user', user.userId, 'ENABLE'), admin.mutation.loading)">启用</button>
            </footer>
          </article>

          <article v-for="code in admin.activeTab.value === 'invite-codes' ? admin.tabs['invite-codes'].items : []" :id="adminResourceCardId('invite', code.id)" :key="code.id" class="record-card" tabindex="-1">
            <header class="record-head">
              <view><text class="record-id">INVITE · {{ shortId(code.id) }}</text><h3>{{ code.note || '通用邀请' }}</h3></view>
              <text class="status-stamp" :class="code.disabled ? 'danger' : 'positive'">{{ code.disabled ? '已停用' : '可使用' }}</text>
            </header>
            <dl class="record-grid">
              <view><dt>使用进度</dt><dd>{{ code.usedCount }} / {{ code.maxUses }}</dd></view>
              <view><dt>有效期</dt><dd>{{ code.expiresAt ? formatDate(code.expiresAt) : '长期有效' }}</dd></view>
              <view><dt>创建时间</dt><dd>{{ formatDate(code.createdAt) }}</dd></view>
            </dl>
            <footer v-if="!code.disabled" class="record-actions">
              <button :id="adminActionTriggerId('invite', code.id, 'DISABLE')" class="action-button danger" :data-focus-trigger="adminActionTriggerSelectorValue('invite', code.id, 'DISABLE')" :data-focus-fallback-card="adminResourceCardId('invite', code.id)" :data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="openGovernanceDialog($event, 'invite', code.id, 'DISABLE')" @keydown.enter.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'invite', code.id, 'DISABLE'), admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'invite', code.id, 'DISABLE'), admin.mutation.loading)">停用邀请码</button>
            </footer>
          </article>

          <article v-for="profile in admin.activeTab.value === 'food-map' ? admin.tabs['food-map'].items : []" :id="adminResourceCardId('food-map', profile.profileId)" :key="profile.profileId" class="record-card" tabindex="-1">
            <header class="record-head">
              <view><text class="record-id">MAP · {{ shortId(profile.profileId) }}</text><h3>{{ profile.nickname || '未设置昵称' }} · {{ profile.cityName }}</h3></view>
              <text class="status-stamp" :class="profile.moderationStatus === 'HIDDEN' ? 'danger' : 'positive'">{{ profile.moderationStatus === 'HIDDEN' ? '治理隐藏' : '治理正常' }}</text>
            </header>
            <dl class="record-grid">
              <view><dt>用户展示</dt><dd>{{ profile.visible ? '用户已开启' : '用户已关闭' }}</dd></view>
              <view><dt>约饭状态</dt><dd>{{ availabilityLabel(profile.availabilityStatus) }}</dd></view>
              <view><dt>城市编码</dt><dd>{{ profile.cityCode }}</dd></view>
              <view><dt>更新时间</dt><dd>{{ formatDate(profile.updatedAt) }}</dd></view>
            </dl>
            <view v-if="profile.message" class="record-note">留言：{{ profile.message }}</view>
            <footer class="record-actions">
              <button v-if="profile.moderationStatus === 'NORMAL'" :id="adminActionTriggerId('food-map', profile.profileId, 'HIDE')" class="action-button danger" :data-focus-trigger="adminActionTriggerSelectorValue('food-map', profile.profileId, 'HIDE')" :data-focus-fallback-card="adminResourceCardId('food-map', profile.profileId)" :data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="openGovernanceDialog($event, 'food-map', profile.profileId, 'HIDE')" @keydown.enter.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'food-map', profile.profileId, 'HIDE'), admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'food-map', profile.profileId, 'HIDE'), admin.mutation.loading)">治理隐藏</button>
              <button v-else :id="adminActionTriggerId('food-map', profile.profileId, 'RESTORE')" class="action-button positive" :data-focus-trigger="adminActionTriggerSelectorValue('food-map', profile.profileId, 'RESTORE')" :data-focus-fallback-card="adminResourceCardId('food-map', profile.profileId)" :data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="openGovernanceDialog($event, 'food-map', profile.profileId, 'RESTORE')" @keydown.enter.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'food-map', profile.profileId, 'RESTORE'), admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'food-map', profile.profileId, 'RESTORE'), admin.mutation.loading)">恢复治理状态</button>
            </footer>
          </article>

          <article v-for="asset in admin.activeTab.value === 'media' ? admin.tabs.media.items : []" :id="adminResourceCardId('media', asset.id)" :key="asset.id" class="record-card" tabindex="-1">
            <header class="record-head">
              <view><text class="record-id">MEDIA · {{ shortId(asset.id) }}</text><h3>{{ mediaPurposeLabel(asset.purpose) }}</h3></view>
              <text class="status-stamp" :class="asset.status === 'DELETED' ? 'neutral' : asset.status === 'PENDING_DELETE' ? 'warning' : 'positive'">{{ mediaStatusLabel(asset.status) }}</text>
            </header>
            <dl class="record-grid">
              <view><dt>内容类型</dt><dd>{{ asset.contentType }}</dd></view>
              <view><dt>文件大小</dt><dd>{{ formatBytes(asset.sizeBytes) }}</dd></view>
              <view><dt>图像尺寸</dt><dd>{{ asset.width && asset.height ? `${asset.width} × ${asset.height}` : '未记录' }}</dd></view>
              <view><dt>上传时间</dt><dd>{{ formatDate(asset.createdAt) }}</dd></view>
            </dl>
            <footer v-if="canDeleteAdminMedia(asset.status)" class="record-actions">
              <button :id="adminActionTriggerId('media', asset.id, 'DELETE')" class="action-button danger" :data-focus-trigger="adminActionTriggerSelectorValue('media', asset.id, 'DELETE')" :data-focus-fallback-card="adminResourceCardId('media', asset.id)" :data-focus-fallback-panel="`admin-panel-${admin.activeTab.value}`" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="openGovernanceDialog($event, 'media', asset.id, 'DELETE')" @keydown.enter.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'media', asset.id, 'DELETE'), admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, () => openGovernanceDialog($event, 'media', asset.id, 'DELETE'), admin.mutation.loading)">删除媒体</button>
            </footer>
          </article>

          <article v-for="log in admin.activeTab.value === 'audit-logs' ? admin.tabs['audit-logs'].items : []" :id="adminResourceCardId('audit', log.id)" :key="log.id" class="record-card audit-card" tabindex="-1">
            <header class="record-head">
              <view><text class="record-id">AUDIT · {{ shortId(log.id) }}</text><h3>{{ auditActionLabel(log.action) }}</h3></view>
              <text class="status-stamp neutral">{{ auditTargetLabel(log.targetType) }}</text>
            </header>
            <dl class="record-grid">
              <view><dt>目标 ID</dt><dd>{{ log.targetId }}</dd></view>
              <view><dt>操作者</dt><dd>{{ shortId(log.actorId) }}</dd></view>
              <view><dt>来源 IP</dt><dd>{{ log.actorIp || '未记录' }}</dd></view>
              <view><dt>操作时间</dt><dd>{{ formatDate(log.createdAt) }}</dd></view>
            </dl>
            <view class="record-note">理由摘要：{{ log.reasonSummary || '未填写' }}</view>
          </article>

          <footer v-if="actions.currentState.value.loaded" class="pagination-footer">
            <text>已显示 {{ actions.currentState.value.items.length }} / {{ actions.currentState.value.total }}</text>
            <button v-if="actions.currentState.value.hasMore" class="line-button" :disabled="actions.currentState.value.loading" v-bind="adminButtonA11y(actions.currentState.value.loading)" @click="actions.loadMore" @keydown.enter.prevent.stop="activateAdminControl($event, actions.loadMore, actions.currentState.value.loading)" @keydown.space.prevent.stop="activateAdminControl($event, actions.loadMore, actions.currentState.value.loading)">
              {{ actions.currentState.value.loading ? '正在加载' : '加载更多' }}
            </button>
            <text v-else class="ledger-end">台账已到底</text>
          </footer>
        </view>
      </section>

      <view class="mutation-status" aria-live="polite" aria-atomic="true">
        {{ admin.mutation.error }}
      </view>
    </main>

    <view v-if="actions.dialog.open" class="dialog-backdrop" @click="onGovernanceOverlayClick">
      <section
        id="governance-dialog"
        data-dialog-panel
        class="governance-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="governance-dialog-title"
        @keydown="onGovernanceDialogKeydown"
      >
        <text class="dialog-stamp">请核对</text>
        <h2 id="governance-dialog-title">{{ actions.dialog.title }}</h2>
        <text class="dialog-copy">{{ actions.dialog.content }}</text>
        <label class="field-label" for="governance-reason">
          操作原因{{ actions.reasonRequired.value ? '（必填）' : '（可选）' }}
        </label>
        <textarea
          id="governance-reason"
          v-model="actions.dialog.reason"
          class="reason-control"
          maxlength="200"
          :required="actions.reasonRequired.value"
          aria-label="治理操作原因"
          placeholder="最多 200 个字符"
        />
        <text class="reason-count">{{ actions.dialog.reason.length }} / 200</text>
        <view class="dialog-actions">
          <button id="governance-cancel" class="line-button" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="closeGovernanceDialog" @keydown.enter.prevent.stop="activateAdminControl($event, closeGovernanceDialog, admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, closeGovernanceDialog, admin.mutation.loading)">取消</button>
          <button id="governance-confirm" class="primary-button" :disabled="admin.mutation.loading" v-bind="adminButtonA11y(admin.mutation.loading)" @click="confirmGovernanceDialog" @keydown.enter.prevent.stop="activateAdminControl($event, confirmGovernanceDialog, admin.mutation.loading)" @keydown.space.prevent.stop="activateAdminControl($event, confirmGovernanceDialog, admin.mutation.loading)">
            {{ admin.mutation.loading ? '正在提交' : '确认操作' }}
          </button>
        </view>
      </section>
    </view>

    <view v-if="actions.inviteCodeDialogOpen.value" class="dialog-backdrop" @click="onInviteOverlayClick">
      <section
        id="invite-dialog"
        data-dialog-panel
        class="governance-dialog invite-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-code-title"
        @keydown="onInviteDialogKeydown"
      >
        <text class="dialog-stamp positive">仅显示一次</text>
        <h2 id="invite-code-title">邀请码已创建</h2>
        <text class="dialog-copy">关闭后将无法再次查看明文，请现在复制并妥善交付。</text>
        <text class="invite-code" aria-label="新创建的邀请码">{{ admin.lastCreatedInviteCode.value }}</text>
        <view class="dialog-actions">
          <button id="invite-close" class="line-button" v-bind="adminButtonA11y(false)" @click="closeInviteDialog" @keydown.enter.prevent.stop="activateAdminControl($event, closeInviteDialog, false)" @keydown.space.prevent.stop="activateAdminControl($event, closeInviteDialog, false)">我已保存，关闭</button>
          <button id="invite-copy" class="primary-button" v-bind="adminButtonA11y(false)" @click="actions.copyCreatedInviteCode" @keydown.enter.prevent.stop="activateAdminControl($event, actions.copyCreatedInviteCode, false)" @keydown.space.prevent.stop="activateAdminControl($event, actions.copyCreatedInviteCode, false)">复制邀请码</button>
        </view>
      </section>
    </view>
  </view>

  <view v-else-if="accessState === 'active' && actions.authorization.value === 'forbidden'" class="forbidden-page">
    <YmNavbar title="管理后台" show-back />
    <section class="state-card forbidden-card" role="status">
      <text class="state-stamp">权限受限</text>
      <strong>无权访问管理后台</strong>
      <text>当前账号没有治理权限。</text>
    </section>
  </view>

  <YmPageAccessState v-else :state="accessState" @retry="retryPageAccess" />
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue'
import YmNavbar from '@/components/ym-navbar/ym-navbar.vue'
import YmPageAccessState from '@/components/ym-page-access-state/ym-page-access-state.vue'
import { ADMIN_TABS, type AdminTabKey } from '@/modules/admin/config'
import { useAdmin } from '@/modules/admin/use-admin'
import { ymToast } from '@/modules/feedback/use-feedback'
import { useActivePageAccess } from '@/modules/auth/page-access'
import { useAuthStore } from '@/stores/auth'
import type {
  AccountStatus,
  AdminAuditAction,
  AdminAuditTargetType,
  AvailabilityStatus,
  MediaAssetStatus,
  MediaPurpose,
} from '@/types'
import {
  canDeleteAdminMedia,
  getAdminUserActions,
  useAdminPageActions,
  type GovernanceAction,
  type GovernanceKind,
} from './admin-page-actions'
import {
  activateAdminControl,
  adminButtonA11y,
  createAdminPageAccessibility,
  shouldCloseAdminDialogFromOverlay,
} from './admin-page-accessibility'

const USER_STATUS_OPTIONS: Array<{ value: AccountStatus; label: string }> = [
  { value: 'PENDING', label: '待审核' },
  { value: 'ACTIVE', label: '已启用' },
  { value: 'REJECTED', label: '已拒绝' },
  { value: 'DISABLED', label: '已停用' },
  { value: 'DELETED', label: '已删除' },
]
const MEDIA_STATUS_OPTIONS: Array<{ value: MediaAssetStatus; label: string }> = [
  { value: 'TEMPORARY', label: '临时文件' },
  { value: 'ACTIVE', label: '使用中' },
  { value: 'PENDING_DELETE', label: '待删除' },
  { value: 'DELETED', label: '已删除' },
]
const AUDIT_TARGET_OPTIONS: Array<{ value: AdminAuditTargetType; label: string }> = [
  { value: 'USER', label: '用户' },
  { value: 'FOOD_MAP_PROFILE', label: '地图资料' },
  { value: 'INVITE_CODE', label: '邀请码' },
  { value: 'MEDIA_ASSET', label: '媒体' },
]
const AUDIT_ACTION_OPTIONS: Array<{ value: AdminAuditAction; label: string }> = [
  { value: 'APPROVE', label: '通过审核' }, { value: 'REJECT', label: '拒绝申请' },
  { value: 'DISABLE', label: '停用账号' }, { value: 'ENABLE', label: '启用账号' },
  { value: 'HIDE', label: '隐藏地图资料' }, { value: 'RESTORE', label: '恢复地图资料' },
  { value: 'INVITE_CREATE', label: '创建邀请码' }, { value: 'INVITE_DISABLE', label: '停用邀请码' },
  { value: 'DELETE_REQUEST', label: '删除申请' }, { value: 'MEDIA_DELETE', label: '删除媒体' },
]
const INVITE_FILTER_OPTIONS: Array<{ value: boolean | ''; label: string }> = [
  { value: '', label: '全部' }, { value: false, label: '可使用' }, { value: true, label: '已停用' },
]

const TAB_COPY: Record<AdminTabKey, { serial: string; title: string; description: string }> = {
  users: { serial: 'LEDGER 01', title: '用户审核', description: '核验成员准入状态，处理拒绝、停用与恢复。' },
  'invite-codes': { serial: 'LEDGER 02', title: '邀请码', description: '创建受控邀请凭证，并管理现有凭证状态。' },
  'food-map': { serial: 'LEDGER 03', title: '地图治理', description: '维护城市资料的治理状态，不改变用户自己的展示意愿。' },
  media: { serial: 'LEDGER 04', title: '媒体治理', description: '仅依据安全元数据处理媒体删除。' },
  'audit-logs': { serial: 'LEDGER 05', title: '审计日志', description: '按目标与操作追溯脱敏治理记录。' },
}

const authStore = useAuthStore()
const admin = useAdmin()
const a11y = createAdminPageAccessibility()
const inviteForm = reactive({ maxUses: '1', expiresAt: '', note: '' })
const { accessState, initialize: initializePageAccess, retry: retryPageAccess } = useActivePageAccess(authStore, {
  reLaunch: uni.reLaunch,
  showToast: ymToast,
})

const actions = useAdminPageActions({
  admin,
  isAdmin: () => authStore.account?.role === 'ADMIN',
  initializePageAccess,
  showToast: ymToast,
  copyText: (text) => new Promise<void>((resolve, reject) => {
    uni.setClipboardData({ data: text, success: () => resolve(), fail: reject })
  }),
})

const currentTabCopy = computed(() => TAB_COPY[admin.activeTab.value])

function encodeAdminDomIdPart(value: string): string {
  return Array.from(value, (character) => character.codePointAt(0)!.toString(36)).join('_')
}

function adminResourceCardId(kind: GovernanceKind | 'audit', targetId: string): string {
  return `admin-card-${encodeAdminDomIdPart(kind)}-${encodeAdminDomIdPart(targetId)}`
}

function adminActionTriggerSelectorValue(
  kind: GovernanceKind,
  targetId: string,
  action: GovernanceAction,
): string {
  return [kind, targetId, action].map(encodeAdminDomIdPart).join('--')
}

function adminActionTriggerId(
  kind: GovernanceKind,
  targetId: string,
  action: GovernanceAction,
): string {
  return `admin-action-${adminActionTriggerSelectorValue(kind, targetId, action)}`
}

function setInviteFilter(value: boolean | '') {
  admin.tabs['invite-codes'].filters.disabled = value
  void actions.applyFilters()
}

async function submitInvite(event: Event) {
  a11y.captureTrigger((event as SubmitEvent).submitter)
  const expiresAt = inviteForm.expiresAt
    ? new Date(inviteForm.expiresAt).toISOString()
    : null
  await actions.createInvite({
    maxUses: Number(inviteForm.maxUses),
    expiresAt,
    note: inviteForm.note || null,
  })
  if (actions.inviteCodeDialogOpen.value) {
    await a11y.focusDialog('invite-dialog', '#invite-copy')
  } else {
    a11y.clearTrigger()
  }
}

function onTabKeydown(event: KeyboardEvent, index: number) {
  if (admin.mutation.loading) return
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const last = ADMIN_TABS.length - 1
  const next = event.key === 'Home' ? 0
    : event.key === 'End' ? last
      : event.key === 'ArrowRight' ? (index + 1) % ADMIN_TABS.length
        : (index - 1 + ADMIN_TABS.length) % ADMIN_TABS.length
  void actions.selectTab(ADMIN_TABS[next].key)
  if (typeof document !== 'undefined') document.getElementById(`admin-tab-${ADMIN_TABS[next].key}`)?.focus()
}

async function openGovernanceDialog(
  event: Event,
  kind: GovernanceKind,
  targetId: string,
  action: GovernanceAction,
) {
  a11y.captureTrigger(event.currentTarget)
  actions.openGovernanceDialog(kind, targetId, action)
  if (!actions.dialog.open) {
    a11y.clearTrigger()
    return
  }
  await a11y.focusDialog(
    'governance-dialog',
    actions.reasonRequired.value ? '#governance-reason textarea' : '#governance-confirm',
  )
}

function closeGovernanceDialog() {
  void a11y.closeDialog(actions.closeGovernanceDialog)
}

async function confirmGovernanceDialog() {
  await actions.confirmGovernance()
  if (!actions.dialog.open) await a11y.restoreFocus()
}

function onGovernanceDialogKeydown(event: KeyboardEvent) {
  void a11y.onDialogKeydown(event, 'governance-dialog', actions.closeGovernanceDialog)
}

function onGovernanceOverlayClick(event: MouseEvent) {
  if (shouldCloseAdminDialogFromOverlay(event)) closeGovernanceDialog()
}

function closeInviteDialog() {
  void a11y.closeDialog(actions.closeCreatedInviteCode)
}

function onInviteDialogKeydown(event: KeyboardEvent) {
  void a11y.onDialogKeydown(event, 'invite-dialog', actions.closeCreatedInviteCode)
}

function onInviteOverlayClick(event: MouseEvent) {
  if (shouldCloseAdminDialogFromOverlay(event)) closeInviteDialog()
}

function shortId(value: string) { return value.slice(0, 8) }
function formatDate(value: string) { return new Date(value).toLocaleString('zh-CN', { hour12: false }) }
function formatBytes(value: number | null) {
  if (value === null) return '未记录'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}
function statusTone(status: AccountStatus) {
  if (status === 'ACTIVE') return 'positive'
  if (status === 'PENDING') return 'warning'
  if (status === 'DELETED') return 'neutral'
  return 'danger'
}
function userStatusLabel(status: AccountStatus) {
  return USER_STATUS_OPTIONS.find((item) => item.value === status)?.label || status
}
function availabilityLabel(status: AvailabilityStatus) {
  return ({ OPEN_TO_MEET: '欢迎约饭', LIMITED_AVAILABILITY: '建议提前联系', PASSING_BY: '路过可问' } as const)[status]
}
function mediaPurposeLabel(purpose: MediaPurpose) { return purpose === 'AVATAR' ? '头像媒体' : '站点图片' }
function mediaStatusLabel(status: MediaAssetStatus) {
  return MEDIA_STATUS_OPTIONS.find((item) => item.value === status)?.label || status
}
function auditActionLabel(action: AdminAuditAction) {
  return AUDIT_ACTION_OPTIONS.find((item) => item.value === action)?.label || action
}
function auditTargetLabel(type: AdminAuditTargetType) {
  return AUDIT_TARGET_OPTIONS.find((item) => item.value === type)?.label || type
}
</script>

<style lang="scss" scoped>
.admin-page,
.forbidden-page {
  min-height: 100vh;
  min-width: 0;
  overflow-x: clip;
  color: var(--ym-text-main, #372a1c);
  background:
    radial-gradient(circle at 8% 4%, rgba(196, 111, 63, 0.09), transparent 24rem),
    repeating-linear-gradient(0deg, rgba(91, 68, 45, 0.018) 0 1px, transparent 1px 5px),
    var(--ym-bg, #f5efe5);
}

button,
input,
select,
textarea { font: inherit; }

button { min-height: 44px; }

button:focus-visible,
input:focus-visible,
select:focus-visible,
textarea:focus-visible,
[id='admin-page-heading']:focus-visible,
.record-card:focus-visible,
[role='tabpanel']:focus-visible {
  outline: 3px solid rgba(49, 105, 125, 0.45);
  outline-offset: 3px;
}

.admin-shell {
  width: calc(100% - 32px);
  max-width: 1280px;
  min-width: 0;
  margin: 0 auto;
  padding: 28px 0 72px;
  box-sizing: border-box;
}

.ledger-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding: 10px 4px 28px;
  border-bottom: 1px solid rgba(91, 68, 45, 0.32);
}

.ledger-kicker,
.panel-eyebrow,
.record-id {
  display: block;
  color: var(--ym-film, #b7653d);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.14em;
}

h1, h2, h3, p { margin: 0; }
h1 { margin-top: 8px; font-family: var(--display); font-size: clamp(28px, 4vw, 44px); line-height: 1.1; }
.ledger-intro { display: block; max-width: 42rem; margin-top: 10px; color: var(--ym-text-sub, #756759); line-height: 1.7; }

.ledger-seal {
  width: 78px;
  height: 78px;
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 2px solid #9d4e35;
  border-radius: 50%;
  color: #8d402d;
  transform: rotate(-5deg);
  box-shadow: inset 0 0 0 4px var(--ym-bg, #f5efe5), inset 0 0 0 5px rgba(157, 78, 53, 0.55);
  font-size: 11px;
  letter-spacing: 0.12em;
}
.ledger-seal strong { margin-top: 2px; font-size: 16px; }

.admin-tabs {
  display: flex;
  gap: 0;
  overflow-x: auto;
  scrollbar-width: thin;
  padding: 18px 0 10px;
  white-space: nowrap;
}

.admin-tab {
  flex: 0 0 auto;
  padding: 0 18px;
  border: 0;
  border-right: 1px solid rgba(91, 68, 45, 0.18);
  background: transparent;
  color: var(--ym-text-sub, #756759);
  cursor: pointer;
}
.admin-tab:first-child { border-left: 1px solid rgba(91, 68, 45, 0.18); }
.admin-tab.active { color: var(--ym-primary, #8b5e3c); box-shadow: inset 0 -3px var(--ym-film, #b7653d); }
.tab-index { margin-right: 6px; color: var(--ym-film, #b7653d); font-size: 10px; letter-spacing: 0.08em; }

.ledger-panel {
  min-width: 0;
  margin-top: 18px;
  padding: 22px;
  border: 1px solid rgba(91, 68, 45, 0.2);
  border-radius: 18px;
  background: rgba(255, 253, 248, 0.88);
  box-shadow: 0 16px 44px rgba(80, 55, 31, 0.08);
  animation: ledger-in 300ms ease both;
}
@keyframes ledger-in { from { opacity: 0; transform: translateY(7px); } }

.panel-heading,
.record-head,
.pagination-footer,
.dialog-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.panel-heading h2 { margin: 5px 0 7px; font-family: var(--display); font-size: 24px; }
.panel-heading > view > text:last-child { color: var(--ym-text-sub, #756759); line-height: 1.6; }

.filter-rail,
.create-form {
  display: flex;
  align-items: end;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
  padding: 14px;
  border-block: 1px solid rgba(91, 68, 45, 0.16);
  background: rgba(235, 225, 209, 0.35);
}
.field-label, .field-group legend { color: var(--ym-text-sub, #756759); font-size: 12px; font-weight: 700; }
.field-control,
.reason-control {
  min-height: 44px;
  max-width: 100%;
  padding: 9px 12px;
  box-sizing: border-box;
  border: 1px solid rgba(91, 68, 45, 0.25);
  border-radius: 9px;
  background: #fffdf8;
  color: var(--ym-text-main, #372a1c);
}
.field-wide { flex: 1 1 240px; }
.field-group { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; margin: 0; padding: 0; border: 0; }
.field-group legend { width: 100%; margin-bottom: 2px; }
.filter-chip {
  padding: 7px 14px;
  border: 1px solid rgba(91, 68, 45, 0.2);
  border-radius: 999px;
  background: #fffdf8;
  color: var(--ym-text-sub, #756759);
}
.filter-chip.selected { border-color: var(--ym-primary, #8b5e3c); background: rgba(139, 94, 60, 0.1); color: var(--ym-primary, #8b5e3c); }

.primary-button,
.line-button,
.action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 9px 16px;
  border-radius: 9px;
  cursor: pointer;
}
.primary-button { border: 1px solid var(--ym-primary, #8b5e3c); background: var(--ym-primary, #8b5e3c); color: #fff; }
.line-button { border: 1px solid rgba(91, 68, 45, 0.3); background: transparent; color: var(--ym-primary, #8b5e3c); }
button:disabled { opacity: 0.52; cursor: not-allowed; }

.create-ledger {
  display: grid;
  gap: 18px;
  margin-top: 18px;
  padding: 18px;
  border: 1px dashed rgba(183, 101, 61, 0.48);
  border-radius: 14px;
}
.create-copy h3 { margin: 5px 0 7px; font-size: 18px; }
.create-copy > text:last-child { color: var(--ym-text-sub, #756759); line-height: 1.6; }
.create-form { margin: 0; padding: 0; border: 0; background: none; }

.list-status { min-height: 24px; padding: 18px 2px 8px; color: var(--ym-text-sub, #756759); font-size: 12px; }
.records { display: grid; gap: 12px; }
.record-card {
  min-width: 0;
  padding: 18px;
  border-top: 1px solid rgba(91, 68, 45, 0.24);
  border-bottom: 1px solid rgba(91, 68, 45, 0.1);
  background: rgba(255, 253, 248, 0.54);
}
.record-head { align-items: flex-start; }
.record-head h3 { margin-top: 6px; overflow-wrap: anywhere; font-size: 18px; }
.status-stamp,
.state-stamp,
.dialog-stamp {
  display: inline-flex;
  flex: 0 0 auto;
  padding: 5px 9px;
  border: 1px solid currentColor;
  border-radius: 4px;
  color: #9a5c22;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
  transform: rotate(-1deg);
}
.positive { color: #44725c; }
.danger { color: #9b463c; }
.warning { color: #9a5c22; }
.neutral { color: #6f675e; }

.record-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 13px 20px;
  margin: 18px 0 0;
}
.record-grid > view { min-width: 0; padding-left: 10px; border-left: 2px solid rgba(183, 101, 61, 0.28); }
.record-grid dt { color: var(--ym-text-sub, #756759); font-size: 11px; }
.record-grid dd { margin: 4px 0 0; overflow-wrap: anywhere; font-size: 13px; }
.record-note { margin-top: 14px; padding: 11px 12px; border-radius: 8px; background: rgba(235, 225, 209, 0.55); color: var(--ym-text-sub, #756759); font-size: 12px; line-height: 1.6; }
.record-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.action-button { border: 1px solid currentColor; background: transparent; }

.pagination-footer { margin-top: 12px; padding: 16px 2px 2px; color: var(--ym-text-sub, #756759); font-size: 12px; }
.ledger-end { letter-spacing: 0.08em; }

.skeleton-list { display: grid; gap: 10px; }
.skeleton-row { padding: 18px; border-top: 1px solid rgba(91, 68, 45, 0.12); }
.skeleton-block { height: 13px; margin-top: 12px; border-radius: 8px; background: linear-gradient(90deg, #eee4d5 25%, #f8f1e7 50%, #eee4d5 75%); background-size: 200% 100%; animation: shimmer 1.2s infinite; }
.skeleton-block.short { width: 34%; }
@keyframes shimmer { to { background-position: -200% 0; } }

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 48px 20px;
  border: 1px dashed rgba(91, 68, 45, 0.28);
  border-radius: 12px;
  text-align: center;
}
.state-card strong { margin-top: 4px; font-size: 18px; }
.state-card > text:last-of-type { color: var(--ym-text-sub, #756759); }
.error-state { background: rgba(155, 70, 60, 0.035); }
.forbidden-card { width: min(calc(100% - 32px), 440px); margin: 80px auto; box-sizing: border-box; background: #fffdf8; }
.mutation-status { min-height: 24px; margin-top: 12px; color: #9b463c; text-align: center; font-size: 13px; }

.dialog-backdrop {
  position: fixed;
  z-index: 100;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  background: rgba(44, 32, 23, 0.52);
}
.governance-dialog {
  width: min(100%, 480px);
  max-height: calc(100vh - 36px);
  overflow-y: auto;
  padding: 24px;
  box-sizing: border-box;
  border: 1px solid rgba(91, 68, 45, 0.28);
  border-radius: 16px;
  background: #fffaf1;
  box-shadow: 0 30px 80px rgba(44, 32, 23, 0.28);
}
.governance-dialog h2 { margin: 14px 0 8px; font-family: var(--display); font-size: 23px; }
.dialog-copy { display: block; margin-bottom: 18px; color: var(--ym-text-sub, #756759); line-height: 1.7; }
.reason-control { width: 100%; min-height: 110px; margin-top: 7px; resize: vertical; }
.reason-count { display: block; margin-top: 4px; color: var(--ym-text-sub, #756759); text-align: right; font-size: 11px; }
.dialog-actions { margin-top: 18px; flex-wrap: wrap; }
.invite-code { display: block; padding: 18px 12px; border-block: 1px solid rgba(91, 68, 45, 0.2); overflow-wrap: anywhere; color: var(--ym-primary, #8b5e3c); text-align: center; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 20px; font-weight: 800; letter-spacing: 0.06em; }

@media (min-width: 960px) {
  .admin-shell { width: calc(100% - 80px); padding-top: 42px; }
  .ledger-panel { padding: 30px; }
  .records { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .audit-card { grid-column: 1 / -1; }
  .create-ledger { grid-template-columns: minmax(210px, 0.42fr) 1fr; align-items: center; }
  .record-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

@media (max-width: 520px) {
  .admin-shell { width: calc(100% - 24px); padding-top: 18px; }
  .ledger-header { align-items: center; }
  .ledger-seal { width: 66px; height: 66px; }
  .ledger-panel { padding: 16px 12px; border-radius: 13px; }
  .panel-heading { align-items: flex-start; }
  .filter-rail, .create-form { align-items: stretch; flex-direction: column; }
  .field-control, .primary-button, .line-button { width: 100%; }
  .field-group { width: 100%; }
  .record-grid { grid-template-columns: minmax(0, 1fr); }
  .record-head { gap: 10px; }
  .dialog-actions > button { flex: 1 1 100%; }
}

@media (prefers-reduced-motion: reduce) {
  .ledger-panel,
  .skeleton-block { animation: none; }
  .ledger-seal,
  .status-stamp,
  .state-stamp,
  .dialog-stamp { transform: none; }
}
</style>
