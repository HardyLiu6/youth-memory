# 青春档案馆 · 前端

uni-app + Vue 3 + TypeScript 客户端，首发构建响应式 H5。

## 技术栈

- uni-app（Vue 3）+ TypeScript
- Vite 构建
- Pinia 状态管理
- Wot Design Uni 主组件库
- uni-ui 官方生态补充
- UnoCSS 原子化布局样式
- SCSS 主题与复杂视觉
- 高德地图 JS API（仅 H5 地图渲染，通过 `platform/map` 适配层隔离）

## 目录结构

```
src/
├── api/            # 请求客户端、鉴权头、统一错误映射与按域 API
├── components/     # 无页面归属的通用展示组件
├── modules/        # 业务域（页面状态、领域组件、用例编排）
│   ├── admin/      # 后台治理
│   ├── auth/       # 注册、登录、审核状态
│   ├── classmates/  # 同学录
│   ├── food-map/   # 蹭饭地图
│   └── profile/    # 我的资料
├── pages/          # uni-app 路由入口（保持薄）
├── platform/map/   # MapRenderer 适配接口与 H5 高德实现
├── stores/         # 跨页面状态（认证态、当前用户）
├── styles/         # 主题变量、全局样式、动画
├── types/          # API DTO、领域枚举、跨模块类型
├── utils/          # 无业务语义工具（存储、格式化）
├── App.vue
├── main.ts
├── manifest.json
├── pages.json
└── uni.scss        # uni-app SCSS 变量入口
```

依赖方向：`pages → modules/components → api/platform/stores/types/utils`。

## 环境变量

复制 `.env.example` 为 `.env` 并按需填写：

| 变量 | 说明 |
|---|---|
| `VITE_API_BASE_URL` | API 基础地址，默认 `/api/v1` |
| `VITE_AMAP_WEB_KEY` | 高德地图 H5 Web Key，需配置域名/Referer 限制 |

开发与生产覆盖分别见 `.env.development`、`.env.production`。

## 本地开发

```bash
pnpm install
pnpm dev:h5
```

UI 使用边界：

- Wot Design Uni：按钮、表单、弹窗、卡片、Tag 等主组件。
- uni-ui：文件选择与 uni-app 官方生态补充。
- UnoCSS：普通布局、间距、字号、圆角、阴影工具类。
- SCSS：主题变量、纸张感背景、复杂阴影、动画和组件细节覆盖。
- `ym-*`：沉淀青春档案馆业务组件。

详细规范见根目录 [`docs/frontend.md`](../docs/frontend.md)。

## 构建

```bash
pnpm build:h5
```

## 类型检查

```bash
pnpm type-check
```

## 约定

- 权限裁决在后端，前端隐藏按钮仅做展示控制。
- 令牌、密码、邀请码、联系方式不得写入日志。
- 地图加载失败时须回退城市列表，业务不依赖特定地图 SDK。
