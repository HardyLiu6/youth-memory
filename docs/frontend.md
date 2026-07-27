# 前端 UI 技术体系

> 适用范围：`frontend/` uni-app H5 首发客户端，包含同学侧页面与 P0 后台治理界面。

## 1. 前端技术栈

| 类别 | 选型 |
|---|---|
| 框架 | uni-app + Vue 3 + TypeScript |
| 主组件库 | Wot Design Uni |
| 官方补充组件 | uni-ui |
| 样式 | SCSS |
| 原子化样式 | UnoCSS |
| 图标 | 组件库图标 + 自定义 iconfont，后续按需引入 |
| 地图 | 高德地图 JavaScript API，经 `platform/map` 与业务隔离 |
| 上传 | 前端上传组件 + 后端 MinIO |

核心原则：

```text
Wot 负责组件
UnoCSS 负责布局
SCSS 负责主题和复杂视觉
uni-ui 只做官方生态补充
业务组件负责项目复用
```

TailwindCSS / UnoCSS 是样式效率工具，不是 UI 组件库。

## 2. UI 使用边界

| 场景 | 优先使用 |
|---|---|
| 按钮、表单、输入框、日期选择、Tab、Card、Tag | Wot Design Uni |
| 确认弹窗、轻提示（全局反馈层） | 自定义反馈层 `ym-dialog` / `ym-toast`（经 `modules/feedback` 的 `ymConfirm` / `ymShowModal` / `ymToast` 调用；禁止直接使用 `uni.showModal` / `uni.showToast`） |
| 文件选择、官方扩展组件、uni-app 生态能力 | uni-ui |
| flex、margin、padding、gap、font-size、rounded、shadow | UnoCSS |
| 页面背景、渐变、复杂阴影、特殊卡片、动画、主题变量 | SCSS |
| 回忆卡片、照片墙、上传面板、地图卡片、空状态 | 自定义业务组件 |

## 3. 组件库使用原则

组件来源比例按以下方向控制：

```text
80% 组件使用 Wot Design Uni
15% 官方生态能力使用 uni-ui
5% 特殊样式和业务展示自行封装
```

不要在同一类基础组件上混用多个组件库。例如不要同时大量使用：

```text
wd-button
uni-button
自定义 button
```

按钮、表单、弹窗、卡片等基础 UI 应优先统一使用 Wot Design Uni。uni-ui 只在 Wot 不覆盖或明显属于官方生态能力时补位，例如 `uni-file-picker`。

## 4. UnoCSS 使用规范

`frontend/uno.config.ts` 使用 `@uni-helper/unocss-preset-uni`，并沉淀项目级 shortcuts：

```ts
shortcuts: {
  'ym-page': 'min-h-screen bg-[#f8f5ef] px-4 py-4',
  'ym-card': 'bg-white rounded-2xl p-4 shadow-sm',
  'ym-title': 'text-xl font-600 text-[#2f2a25]',
  'ym-subtitle': 'text-sm text-[#8a8178]',
  'ym-section': 'mt-5 mb-3',
  'ym-row-between': 'flex items-center justify-between',
  'ym-safe-bottom': 'pb-safe'
}
```

普通布局、间距、字号、圆角优先使用 UnoCSS。不要为简单 margin、padding、flex 单独写 SCSS。

## 5. SCSS 使用规范

SCSS 文件位于：

```text
src/styles/
├── variables.scss
├── theme.scss
├── global.scss
└── animations.scss
```

SCSS 只负责：

```text
主题变量
页面背景
复杂渐变
特殊阴影
动画
图片遮罩
组件细节覆盖
纪念册风格视觉
```

主题变量初始化在 `variables.scss`，CSS 变量与 Wot Design Uni 主题覆写在 `theme.scss`。全局样式通过 `App.vue` 引入，uni-app SCSS 变量通过 `src/uni.scss` 接入。

## 6. 项目视觉方向

青春档案馆不是后台系统风格，而是“青春纪念册风格”。

视觉关键词：

```text
温暖
克制
留白
纸张感
相册感
低饱和
轻阴影
圆角卡片
照片优先
文字辅助
```

基础色彩：

| 用途 | 方向 |
|---|---|
| 背景 | 米白、浅暖灰 |
| 主色 | 棕色、胶片橙、复古蓝、校园绿 |
| 文字 | 深棕黑，避免纯黑 |
| 卡片 | 白色或纸张色 |
| 边框 | 低对比浅色 |

## 7. 业务组件规划

项目级业务组件统一使用 `ym-*` 前缀，表示 Youth Memory 项目业务组件。

已初始化的最小可运行组件：

```text
src/components/
├── ym-page/
│   └── ym-page.vue
├── ym-section-title/
│   └── ym-section-title.vue
├── ym-memory-card/
│   └── ym-memory-card.vue
├── ym-photo-grid/
│   └── ym-photo-grid.vue
├── ym-upload-panel/
│   └── ym-upload-panel.vue
└── ym-empty/
    └── ym-empty.vue
```

业务组件只通过 props/events 暴露能力，不直接持有 API 请求逻辑。页面需要复用时优先沉淀到 `components/`，业务状态和编排仍留在 `modules/`。

## 8. 真实 API 与测试数据边界

- `src/api/` 统一封装 `/api/v1` 请求、Bearer 会话、错误映射和响应解包；认证、资料、同学录、蹭饭地图、媒体与后台治理页面只经该边界访问服务端业务数据。
- 生产 API 失败时页面展示错误、重试或空状态，不以内置成员、城市、账号或治理记录替代响应。高德 SDK 失败切换城市列表属于正式降级能力，不是业务数据 fallback。
- 公开首页是静态产品说明与示例展示，其中统计标注为“示例数据”，城市与地图点在页面内标注为“非实时成员数据”，不调用成员业务 API；画廊使用多张仓库内受控本地图片，每张图片的标题与替代文本只描述画面可见事实；自定义导航、行动入口与地图示意点必须具有可聚焦语义、可见焦点和 Enter/Space 键盘操作，不热链第三方图片，也不得让访问者误认示例为真实成员数据。
- `frontend/tests/visual/fixtures/api-routes.ts` 使用 Playwright 路由拦截提供类型化的固定响应，只为截图和前端交互回归服务。生产业务代码不得导入该目录，H5 构建不得依赖 `VITE_USE_MOCK` 等开关。
- 视觉回归通过只能证明测试夹具下的页面渲染与交互稳定，不能证明 Spring Boot、PostgreSQL、MinIO、SMTP 或权限链路已真实连通。

## 9. 当前 P0 页面接线

| 业务域 | 当前前端能力 | 服务端边界 |
|---|---|---|
| 认证与准入 | 验证码、注册、登录、审核状态、重审、失效会话与路由准入 | `authApi` |
| 个人资料与同学录 | 资料/联系方式保存、头像替换、可见性、删除请求、目录筛选分页、详情与联系方式限时查看 | `userApi`、`mediaApi`、`foodMapApi` |
| 蹭饭地图 | 城市目录与聚合、区域下钻、成员分页、筛选、地图资料编辑、隐私确认、关闭展示 | `foodMapApi` |
| 系统设置 | 同学录可见性与账号删除调用服务端；主题、减少动效属于本地设备偏好 | `userApi` / 本地存储 |
| 后台治理 | 用户、邀请码、地图资料、媒体、审计五类查询，以及状态机允许的治理操作 | `adminApi` |

个人资料页的“对同学展示头像”直接绑定服务端 `showAvatar` 隐私字段，默认关闭并随完整资料 `PUT` 保存；它与仅影响本机名片预览外观的头像展示选项相互独立。头像上传入口使用可键盘操作的语义按钮，上传错误只映射为格式、无法识别、大小或尺寸等稳定产品文案，不显示服务端底层详情、文件名或对象地址。

上述“接线”指代码调用和自动化契约已存在，不表示候选环境的真实浏览器端到端验收已经通过。
