# 前端 UI 技术体系

> 适用范围：`frontend/` uni-app H5 首发客户端。项目一期不做管理员端，本文件只约束同学侧产品界面。

## 1. 前端技术栈

| 类别 | 选型 |
|---|---|
| 框架 | uni-app + Vue 3 + TypeScript |
| 主组件库 | Wot Design Uni |
| 官方补充组件 | uni-ui |
| 样式 | SCSS |
| 原子化样式 | UnoCSS |
| 图标 | 组件库图标 + 自定义 iconfont，后续按需引入 |
| 地图 | 高德地图能力，后续在地图模块接入 |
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
| 按钮、弹窗、表单、输入框、日期选择、Toast、Tab、Card、Tag | Wot Design Uni |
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
