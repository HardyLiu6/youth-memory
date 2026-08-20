# Task 5 实施报告：前端名片契约与服务端权威状态

## 结论

状态：`DONE`

基线提交：`a2104bf9c154a455495d6a5ba8679f568b1f7cda`

实现提交：本报告所在提交。

前端已精确接入服务端名片枚举、用户/公开蹭饭 API、受控样式更新与专用背景上传；`useProfile` 维护服务端成功状态、私有背景短时链接和异步代际。Task 3 延后的 `PROFILE_CARD_BACKGROUND` 管理端 ledger 依赖也已关闭。按任务边界没有修改个人中心页面的本机样式 authority，该迁移仍由 Task 7 完成。

## 实现内容

- 用户类型新增服务端大写 `CardBackground`、`CardAccent`、`CardAvatarShape`，以及必含 `backgroundAssetId: string | null` 的 `CardStyle`；`UpdateCardStylePayload` 只包含十个受控字段，不允许客户端提交资源 ID。
- `MyProfile` 必含 `cardStyle`；单成员详情使用独立 `PublicUserProfile`，同学录列表 `DirectoryUser` 不膨胀。
- 新增 `userApi.updateCardStyle`、`userApi.uploadCardBackground` 和 `foodMapApi.getPublicMember`；用户 ID 使用编码后的路径段，背景上传复用 `http.upload` 的专用 multipart 通道。
- 新增 `DEFAULT_CARD_STYLE`，逐字段匹配后端 `GRAIN / DEFAULT / CIRCLE / 七项 true / null asset`；安全投影只允许名片开关进一步隐藏头像和实名徽标，不能越过 `directoryVisible`、`showAvatar`、`showRealName`。
- `useProfile` 从 `GET /users/me` 加载服务端样式；样式保存和背景上传使用互斥重复提交守卫。只有当前绑定的背景资源才请求短时链接；链接只保存在内存，按过期时间刷新并在失败后退避重试。
- 样式/上传失败保留最近一次成功的服务端样式；背景替换成功后即使短链暂不可用也保留新的服务端绑定，不回退旧资源。资料重载、样式写入、背景短链均通过 generation 与 scope dispose 检查丢弃迟到结果。
- `MediaPurpose` 新增 `PROFILE_CARD_BACKGROUND`；后台 API 响应白名单接受该值，筛选器增加独立“名片背景”选项，列表标签使用穷尽映射，不再把非头像用途统一显示成“站点图片”。

## 修改文件与作用

- `frontend/src/types/{user,food-map,media}.ts`：名片、公开蹭饭投影和媒体用途契约。
- `frontend/src/api/{user,food-map}.ts`：样式更新、背景上传和公开成员蹭饭详情 API。
- `frontend/src/modules/profile/card-style.ts`：后端默认值与资料隐私安全投影。
- `frontend/src/modules/profile/use-profile.ts`：服务端样式状态、背景短链生命周期、重复操作和迟到响应防护。
- `frontend/src/api/admin.ts`、`frontend/src/pages/admin/{admin-page-actions.ts,index.vue}`：管理端名片背景用途解析、筛选和独立标签。
- 对应 `*.spec.ts`：API、默认/投影、失败保留、重复提交、短链当前绑定、卸载/迟到响应及后台用途回归。
- `frontend/src/modules/{dashboard,settings,profile}/**/*.spec.ts` 与 `frontend/tests/visual/fixtures/api-routes.ts`：为新的必填 `MyProfile.cardStyle` 补齐完整服务端响应夹具；没有改动页面本机 authority 或视觉行为。

## TDD 证据

### RED

先添加契约和行为测试，再运行 brief 定向测试及管理端依赖测试。标准沙箱内 pnpm 在测试启动前因共享 store SQLite 无法打开而失败：

```text
[ERR_SQLITE_ERROR] unable to open database file
```

按要求使用 `require_escalated` 原命令复跑后得到预期功能 RED：86 个测试文件中 6 个失败，14 个测试失败、1317 个通过。失败分别明确指向：

- `card-style.ts` 尚不存在；
- `userApi.updateCardStyle`、`uploadCardBackground` 不存在；
- `foodMapApi.getPublicMember` 不存在；
- `useProfile` 尚无服务端名片状态、背景上传和短链；
- 后台用途白名单拒绝 `PROFILE_CARD_BACKGROUND`，用途标签函数不存在。

并发审阅另补了“资料重载 supersede 在途名片保存后必须释放 guard”回归。修复前单文件运行稳定得到 1/45 FAIL，实际值为 `cardStyleSaving=true`；根因是 `finally` 错误地依赖已被新请求推进的 generation。

### GREEN

brief 定向：

```bash
pnpm --dir frontend exec vitest run \
  src/api/user.spec.ts src/api/food-map.spec.ts \
  src/modules/profile/card-style.spec.ts src/modules/profile/use-profile.spec.ts
```

结果：4 files，83/83 PASS。

管理端相关：

```bash
pnpm --dir frontend exec vitest run \
  src/api/admin.spec.ts src/modules/admin/use-admin.spec.ts src/pages/admin/index.spec.ts
```

结果：3 files，152/152 PASS。

类型门禁：

```bash
pnpm --dir frontend type-check
```

结果：exit 0；`vue-tsc --noEmit` 与 visual TypeScript 配置均通过。

全量前端：

```bash
pnpm --dir frontend test:run
```

结果：86 files，1340/1340 PASS。

H5 构建：

```bash
pnpm --dir frontend build:h5
```

结果：`DONE Build complete`。构建仍输出 uni 工具链循环依赖的既有 Node warning，没有构建失败。

## 独立审阅

首轮只读审阅发现 2 个 Important 和 1 个 Minor，均先补 RED 再关闭：

- 失败的后发资料 GET 不再推进名片 authority 或丢弃已经成功的在途写响应；只有成功响应被接纳时才推进 generation。
- `loadProfile`、`updateProfile`、`saveProfileAndContacts` 及联系方式失败后的资料重载统一通过 `acceptServerProfile` 同步 `profile.cardStyle`、独立 `cardStyle`、当前背景短链和刷新定时器。
- 服务端切回无背景资产的内置样式时，同时清空旧背景 URL 与过期背景错误。

三项回归修复前 `use-profile.spec.ts` 为 4 FAIL；修复后与 `user.spec.ts` 合计 64/64 PASS。复审结论为无 Findings，原 2 个 Important 与 1 个 Minor 均已关闭，未发现新增 Critical/Important。

## 隐私与范围复核

- 生产变更没有 `console`、`localStorage`、`setStorageSync` 或调试 DOM 文案；背景短链仅存在 `useProfile` 内存 ref 和媒体授权响应处理中。
- `updateCardStyle` 请求类型及 API 调用均不存在 `backgroundAssetId`；背景资源只能来自专用上传响应。
- `frontend/src/pages/profile/index.vue`、`local-card-style.ts` 及其现有 authority 未修改，避免抢占 Task 7。
- `git diff --check` 通过；未发现密钥、对象 Key、真实成员数据或生成目录进入差异。

## 遗留与下一步

- Task 6 仍需让公开主页按用户资料、蹭饭资料、背景短链三个资源独立加载；本任务只提供其类型/API 契约。
- Task 7 仍需删除个人中心本机样式 authority，并把页面保存与真实背景选择接到本任务提供的 `useProfile` 能力。
- 本任务没有运行真实浏览器 + 后端 + MinIO E2E；单元测试、类型检查和 H5 构建不替代最终候选 SHA 的真实链路证据。

## Fix round 1/5：运行时响应边界与背景短链恢复

状态：`DONE`

本轮基线：`59b66de73b685be5d972216fc9f5754acb452eb3`

实现提交：本节所在提交。

### Reviewer findings 闭环

- 新增 `frontend/src/api/response-contracts.ts`，在 API 边界把不可信 2xx 数据解析为白名单 DTO。`CardStyle`、含嵌套名片的 `MyProfile`、`PublicUserProfile`、`PublicFoodMapProfile` 和 `MediaAccessUrlResponse` 均校验必填字段、服务端大写枚举、布尔开关、UUID 与受控编码；`CUSTOM` 必须绑定 UUID，内置背景必须没有资源 ID。
- 公开 DTO 显式拒绝登录邮箱、密码/令牌、对象存储定位，以及公开用户详情中的私有展示开关、公开蹭饭详情中的真实姓名和联系方式；普通前向兼容字段不会进入解析后的投影。解析失败统一抛出 `ApiError(50000, '响应异常，请稍后重试', 200)`，不回显异常字段。
- 媒体短链只接受绝对 `http:` / `https:` URL；`expiresInSeconds` 必须为 `1..300` 的整数，与后端 `MediaService` 五分钟上限一致。用户、公开蹭饭和媒体 API 使用 `unknown` 接收传输结果，解析成功后才返回业务类型。
- `useProfile` 把名片写入错误 `cardStyleError` 与背景短链错误 `cardBackgroundError` 分离。短链成功时记录 `expiresAt`；刷新失败到达过期点立即清空 URL。重试指数退避封顶 40 秒但不会永久停止，后续成功可恢复 URL 和短链错误。
- 刷新成功只清短链错误，不清样式保存/背景上传错误。旧资源刷新与新背景上传交错、scope dispose、当前资源变化和迟到响应继续由 generation/current-asset 守卫隔离。
- visual fixture 将同学录 `DirectoryUser` 与含 `cardStyle` 的 `PublicUserProfile` 拆分，并新增 `PUT /users/me/card-style`、`POST /users/me/card-background`、`GET /food-map/members/{userId}` 的精确 method/path/payload 契约；样式更新拒绝缺字段和资源 ID，背景上传只接受 multipart `file`。
- `frontend/src/pages/profile/index.vue` 与 `local-card-style.ts` 仍未修改，本轮没有提前迁移 Task 7 页面 authority。

### TDD RED

1. 新增响应 parser 测试后，定向运行因 `response-contracts.ts` 不存在而失败；最小 parser 转绿后，再给 API endpoint 增加接线测试，得到 9 FAIL / 32 PASS。失败均为 malformed 2xx 被原样返回，而不是固定安全 `ApiError`。
2. `useProfile` 新增独立错误、跨过期连续失败恢复、刷新与保存/上传交错测试后，得到 5 FAIL / 49 PASS；失败首先表现为 `cardBackgroundError` 尚不存在。
3. visual route matrix 测试扩展后，Playwright 得到 1 FAIL / 2 PASS；公开用户详情仍复用 `DirectoryUser`，响应缺少 `cardStyle`，且新增路由尚未声明。

### 最终 GREEN

Brief 与本轮 parser 定向：

```bash
pnpm --dir frontend exec vitest run \
  src/api/response-contracts.spec.ts src/api/user.spec.ts \
  src/api/food-map.spec.ts src/api/media.spec.ts \
  src/modules/profile/card-style.spec.ts src/modules/profile/use-profile.spec.ts
```

结果：6 files，141/141 PASS。

管理端回归：

```bash
pnpm --dir frontend exec vitest run \
  src/api/admin.spec.ts src/modules/admin/use-admin.spec.ts src/pages/admin/index.spec.ts
```

结果：3 files，152/152 PASS。

Visual API route：

```bash
pnpm --dir frontend exec playwright test \
  tests/visual/fixtures/api-routes.spec.ts --project=chromium
```

标准沙箱的本地 preview 无法启动；按约定以 `require_escalated` 原命令运行。最终结果：3/3 PASS。

类型门禁：

```bash
pnpm --dir frontend type-check
```

结果：exit 0。

全量前端：

```bash
pnpm --dir frontend test:run
```

结果：87 files，1396/1396 PASS。

H5 构建：

```bash
pnpm --dir frontend build:h5
```

结果：`DONE Build complete`；仍只有 uni 工具链既有循环依赖 warning。

### 隐私、证据与遗留

- 新增生产差异没有 `console`、短链持久化或调试 DOM 文案；短链及 `expiresAt` 只存在 composable 内存状态。
- malformed 2xx 的 API 边界测试与 `useProfile` 最近成功状态测试共同证明：错误响应不会替换已接纳的名片样式或短链。
- Playwright 本轮只验证可执行 mock route 契约，不等同于真实后端、对象存储和浏览器 E2E；该真实链路仍留给最终候选验收。
