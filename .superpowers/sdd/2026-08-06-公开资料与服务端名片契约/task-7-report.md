# Task 7：个人中心服务端名片与真实背景上传报告

## 交付提交

- 初始实现 SHA：`b4c201cc51e56a719db9eefa0e00e0123702041b`
- 提交：`feat(个人中心): 使用服务端名片与真实背景上传`
- 修复 SHA：`c562248`
- 修复提交：`fix(个人中心): 修复名片背景上传可访问性`
- 最终代码候选 SHA：`cac035f751d7e3b4056698edad4183daec7be11f`

## 实现范围

- `frontend/src/pages/profile/index.vue`
  - 删除页面内 `localStorage` 名片权威状态和恢复/持久化逻辑；加载时将 `MyProfile.cardStyle` 回填到名片草稿。
  - 统一保存捕获独立名片样式快照，交给 `useProfile.updateCardStyle`；保存锁与快照比对继续由既有页面协调器负责。
  - 恢复“上传背景”控件：只把 `chooseImage` 临时路径传入 `uploadCardBackground`，取消不提示错误，选择器/上传失败展示稳定提示，进行中禁用重复点击。
  - 自定义背景仅使用 composable 内存中的短时 URL；切换服务端内置背景后由服务端响应清空关联资源与短链。卸载后不再写页面草稿或弹出提示。
- `frontend/src/modules/profile/profile-page-save.ts`
  - 直接相关的页面协调器扩展：初始加载优先接受服务端 `CardStyle`，统一保存支持独立 `UpdateCardStylePayload` 快照，完成全部阶段后才重置基线。
- `frontend/src/modules/profile/profile-page-save.spec.ts`
  - 可执行 RED→GREEN：验证服务端名片回填不调用本机恢复逻辑；验证统一保存向名片 API 传递不可变快照并在成功后才重置基线。
- `frontend/src/pages/profile/index.spec.ts`
  - 删除与本机名片权威相冲突的断言，改为验证服务端名片快照接线。
- `frontend/tests/e2e/real-profile-card.spec.ts`
  - 新增真实浏览器用例：内置样式保存、私有背景上传、改回内置样式清空 asset 绑定、跨会话公开页读取同一服务端样式。
- `frontend/tests/visual/profile.visual.spec.ts`
  - 增加上传背景入口的可见性、键盘焦点与 busy 语义检查。

## TDD 证据

1. 先添加“服务端 cardStyle 回填且不调用设备恢复”的行为测试，运行 `pnpm --dir frontend test:run -- src/modules/profile/profile-page-save.spec.ts` 得到预期 RED（`applyCardStyle` 调用数为 0）。
2. 最小修改页面加载协调器后同一命令通过。
3. 再添加“独立 immutable card-style snapshot”的行为测试，同一命令得到预期 RED（`saveCardStyle` 调用数为 0）。
4. 最小实现快照协调后同一命令通过。

## 历史验证记录

| 门禁 | 结果 | 证据 |
|---|---|---|
| 前端类型检查 | PASS | `pnpm --dir frontend type-check` 退出 0 |
| focused + 全量 Vitest | PASS | `pnpm --dir frontend test:run -- src/pages/profile/index.spec.ts src/modules/profile/profile-page-save.spec.ts src/modules/profile/use-profile.spec.ts src/pages/profile/public.spec.ts` 实际运行 87 files / 1402 tests，退出 0 |
| diff 格式 | PASS | `git diff --check` 退出 0（提交前） |
| Playwright E2E 用例发现 | 历史 NOT_RUN | 直接 `playwright test --list` 的配置未选择 `frontend/tests/e2e`；后续已通过 acceptance runner 真实执行，见“最终候选验证” |
| 真实后端 + MinIO E2E | 历史 NOT_RUN | 首次隔离构建曾受 Maven Central TLS handshake 终止影响；该环境失败不代表最终候选，最终结果见下文 |
| H5 build | 历史 NOT_RUN | 早期本机 pnpm store SQLite 错误；最终候选已在正常环境通过 |
| 视觉回归 | 历史 NOT_RUN | 早期 pnpm store 错误；最终候选已在正常环境通过 |

## 修复轮次 1：背景上传入口语义与桌面快照

- 问题：视觉用例 `getByRole('button', { name: '上传名片背景' })` 为 RED。uni-app H5 产物没有把该控件映射为 button role；头像上传控件已有显式 `role="button"`，背景上传控件缺失。
- 最小修复：仅为背景上传控件添加 `role="button"`，既有 `@click` 与键盘激活路径完全不变，因此不会重复触发上传。
- RED→GREEN：先使用现有浏览器用例复现 role 查询失败；修复后运行 `pnpm --dir frontend exec playwright test tests/visual/profile.visual.spec.ts --grep "服务端名片背景上传入口"`，1 passed。
- 快照人工复核：分别查看 desktop expected、actual 和 diff；差异仅包括服务端名片文案/保存提示及本任务新增的背景上传入口。只重生成并复核 `profile-center-desktop-chromium-linux.png`，未改动公开页或其他快照。
- 首次全量视觉运行在 13 项后发生 web server `ERR_CONNECTION_REFUSED`，其后 17 项为同一连接错误；单独重跑其中公开页用例通过，排除页面行为失败。改为复用已验证的本地 H5 preview 后，串行全量运行 `pnpm --dir frontend exec playwright test --workers=1 --reporter=line`，30 passed（1.1m）。

| 门禁 | 结果 | 证据 |
|---|---|---|
| 定向背景上传 a11y 视觉用例 | PASS | `playwright ... --grep "服务端名片背景上传入口"`，1 passed |
| 受影响 profile 视觉套件 | PASS | `playwright test tests/visual/profile.visual.spec.ts`，退出 0（20 项） |
| 全量视觉回归 | PASS | 复用本地 preview 后 `playwright test --workers=1 --reporter=line`，30 passed（1.1m） |
| H5 build | PASS | `CI=1 pnpm --dir frontend build:h5`，退出 0 |
| 前端类型检查 | PASS | `pnpm --dir frontend type-check`，退出 0 |
| focused + 全量 Vitest | PASS | 指定 profile 相关路径的 `pnpm --dir frontend test:run -- ...`，实际 87 files / 1402 tests，退出 0 |
| 修复提交差异检查 | PASS | `git diff --check` 在提交前退出 0；提交仅含 `index.vue` 的一行语义属性及指定 desktop PNG |

## 修复轮次 2：真实验收诊断与同学录详情契约

- 将名片真实 E2E 拆为不含敏感内容的阶段：创建成员、加载名片、选择内置纹样、保存依赖就绪、提交样式、上传背景、切回内置、跨会话公开页。早期 180 秒超时由测试把 swatch 的后端枚举属性误写为小写 `blueprint` 引起；真实 swatch 是 `data-bg="BLUEPRINT"`，小写只属于名片展示投影。修复后先断言唯一、可见、启用，再使用大写服务端枚举，未采用 force click 或放宽超时。
- 同学录详情失败的根因是 E2E 安全解析器仍按列表 `DirectoryUserResponse` 白名单校验详情；服务端 V7 正确返回带 `cardStyle` 的 `PublicUserProfileResponse`。新增 RED 覆盖后，详情专用白名单严格校验 cardStyle 的全部受控字段、枚举、CUSTOM/backgroundAssetId 不变量，并继续拒绝 `objectKey`；列表投影仍不接纳 cardStyle。

## 最终候选验证

| 门禁 | 结果 | 证据 |
|---|---|---|
| acceptance-up / verify | PASS | 隔离栈 6 个服务健康、Flyway 7、`browserPresignedMedia=true` |
| targeted 名片真实 E2E | PASS | state-bound child runner 串行执行 `real-profile-card.spec.ts --workers=1`，1/1 PASS，15.5s |
| 官方完整真实 E2E | PASS（AMap SKIP） | `run-acceptance-e2e.mjs --state ...`：6 passed、1 个因未提供真实 AMap 凭据而 SKIP、exit 0；名片 9.0s、同学录 1.4m |
| 前端全量 Vitest | PASS | 87 files / 1403 tests |
| 前端类型检查 | PASS | `pnpm --dir frontend type-check` 退出 0 |
| H5 build | PASS | `CI=1 pnpm --dir frontend build:h5` 退出 0 |
| 全量视觉回归 | PASS | 30/30 |
| acceptance-down | PASS | 按 state 清理隔离栈、隔离卷与临时凭据；未使用 `down -v`，未触及日常 Compose 数据 |

## 约束与遗留

- 未提交 `.env`、凭据、短时 URL、对象 key、`target` 或 `dist`；未推送。
- 未提供真实 AMap 成对凭据，因此真实 AMap SDK 用例为显式 SKIP；其余真实后端、MinIO 与浏览器 E2E 已通过。
- 最终发布仍须在最终干净 SHA 上重新启动隔离环境并重跑完整验收；本报告记录的是当前候选的可追溯验证结果。
- 本次只实现 Task 7，未修改 Task 8 文档或全局主题。
