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
