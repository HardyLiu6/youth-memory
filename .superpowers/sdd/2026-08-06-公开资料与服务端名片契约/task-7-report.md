# Task 7：个人中心服务端名片与真实背景上传报告

## 交付提交

- 初始实现 SHA：`b4c201cc51e56a719db9eefa0e00e0123702041b`
- 提交：`feat(个人中心): 使用服务端名片与真实背景上传`
- 修复 SHA：`c562248`
- 修复提交：`fix(个人中心): 修复名片背景上传可访问性`
- 最终代码候选 SHA：`cac035f751d7e3b4056698edad4183daec7be11f`
- 独立审查修复代码 SHA：`0ebd5ce`
- 修复提交：`fix(名片): 串行化保存与背景上传`
- 独立审查第 2 轮修复代码 SHA：`5e553cd70d02b549902f41bfb342ef3dbaea3e41`
- 修复提交：`fix(名片): 保留背景上传前的未保存草稿`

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

## 修复轮次 3：独立审查后的服务端权威与并发边界

- I1：页面原先只有 `saveController` 和背景选择各自的局部 busy 状态，因此统一保存与 `chooseImage/uploadCardBackground` 可以交错。新增 `profile-mutation-lock.ts`，保存控制器与背景协调器以同步 `tryAcquire()` 争用同一页面级锁；模板的保存、上传、内置纹样也读取同一状态，但业务入口本身也有锁检查。这样旧的保存快照无法在新背景上传期间提交，更不会在上传成功后把服务端名片改回内置样式。
- I2：删除 `local-card-style.ts` 和本机 storage 测试，去除加载协调器的 `restoreCardStyle` fallback；`CardSwitchKey` 移至服务端名片模块 `card-style.ts`。生产依赖图复查无 `CARD_STYLE_STORAGE_KEY`、`restoreCardStyle`、`persistCardStyle` 或 `local-card-style`。
- I3：真实名片 E2E 在背景上传成功后保存 assetId；切回内置背景成功后，从 owner 与另一 `ACTIVE` 管理员会话分别访问 `/api/v1/media/{id}/access-url`，均严格断言 `404`，并只从浏览器返回“是否包含 URL/objectKey/bucket”布尔结论，避免短链或对象元数据进入 Node 日志。该新增真实断言等待下一次 clean-SHA 隔离 acceptance 执行。
- I4：新增可注入 `card-background-upload.ts`，把 H5 选择器、临时路径、上传和页面回写协调为单次 mutation。模块测试覆盖成功、空路径、取消、选择器失败、上传失败、重复调用、保存占锁和 dispose 后迟到响应；所有失败提示由页面提供稳定中文文案，不暴露服务端错误内容。
- I5：删除“本机名片预览/展示开关不会改变公开主页”的错误描述，改为“名片纹样、背景和展示开关保存后会同步到同学可见的公开主页”。桌面快照人工复核无计划外版式或入口变化，因此未更新快照。
- M1：名片 E2E 改为先保留主体失败、再收集 `closeContexts` 失败，并通过受测 helper 在两者都失败时抛出包含二者的 `AggregateError`，不再由 finally 遮蔽主体证据。

### 本轮 TDD 与当前门禁

1. 先新增共享锁与可注入背景协调器的行为测试，执行 focused Vitest 得到预期 RED：两个缺失模块无法解析。
2. 以最小实现新增锁/协调器后，新增保存控制器的交错锁测试；再次得到预期 RED：保存仍可在背景占锁时执行、保存期间未持锁。
3. 接入页面后 focused GREEN；再为“主体错误 + cleanup 错误”新增 helper 测试，得到预期 RED（helper 未定义），实现后 GREEN。

| 门禁 | 结果 | 证据 |
|---|---|---|
| focused 行为测试 | PASS | `profile-page-save`、`profile-mutation-lock`、`card-background-upload`、`card-style`、`profile index` 等当前 88 files / 1399 tests 通过 |
| 前端全量 Vitest | PASS | `pnpm --dir frontend test:run`：88 files / 1399 tests，退出 0 |
| 类型检查 | PASS | `pnpm --dir frontend type-check`，退出 0 |
| H5 build | PASS | `pnpm --dir frontend build:h5`，退出 0 |
| 相关视觉回归 | PASS | 名片 4 项串行重跑 4/4；桌面快照人工复核无计划外差异，未改快照 |
| 全量视觉回归 | PASS | 30/30；本地 preview 输出流早退后，检查仍在运行的 Playwright 进程和 `.playwright/test-results/.last-run.json`，终态为 `status: passed`、无 failedTests |
| 真实 Docker E2E | NOT_RUN（本轮） | 按任务指令不自行启动 Docker；新增撤销断言须在本轮提交后的 clean SHA 隔离 acceptance 中执行 |

## 修复轮次 4（独立审查 fix round 2/3）：背景确认合并与释放边界

- I-new：背景上传成功时，`useProfile` 已把服务端完整 `cardStyle` 与内存短时背景 URL 写入 composable；页面此前再次 `applyCardStyle(...)` 会错误覆盖上传前尚未保存的 accent、头像形状与展示开关。现在页面只从服务端确认状态回填 `background`，并以 `mergeDirtyBaselineAfterCardBackgroundUpload` 只推进 `card.background` 的 baseline。其他名片字段仍相对原 baseline 保持 dirty，下一次统一保存提交其当前快照。
- M-new1：背景选择/上传协调器现在拥有幂等 `dispose()`。页面卸载立即将悬挂的 chooser 或 upload settle 为 `disposed` 并同步释放页面 mutation lock；任何之后到达的选择、上传成功或失败都不回写状态、不提示且不二次释放。`onUnmounted` 已调用该 dispose。
- M-new2：所有背景终态（空路径/取消、选择器失败、upload false、upload reject、选择器或 upload 同步异常）均验证 lock 归还并可重新 acquire/release。保存协调器把执行结果规范为 `Promise.resolve(...)`，因此共享 lock 在返回 false、reject 或同步 throw 后都可重获。

### 本轮 TDD 与门禁

1. 先新增背景基线、dispose 与共享锁异常行为测试；执行 `pnpm --dir frontend test:run -- src/modules/profile/card-background-upload.spec.ts src/modules/profile/profile-page-save.spec.ts` 得到预期 RED（4 failures）：缺少 `mergeDirtyBaselineAfterCardBackgroundUpload`、协调器缺少 `dispose()`，且同步 `false` 在 `execution.finally` 失败。
2. 最小实现仅新增背景 baseline 合并、协调器自有 settle/dispose 和保存结果 Promise 规范化；同一测试 GREEN。随后以 `pnpm --dir frontend exec vitest run ...` 运行 3 个相关测试文件，105/105 PASS。
3. 模板结构和样式未变，未更新快照；仍串行运行完整 `profile.visual.spec.ts`，20/20 PASS，确认页面生命周期脚本改动没有影响背景上传入口、可访问性或既有视觉。

| 门禁 | 结果 | 证据 |
|---|---|---|
| focused 行为测试 | PASS | `pnpm --dir frontend exec vitest run` 指定 `card-background-upload`、`profile-page-save`、`profile index`：3 files / 105 tests |
| 前端全量 Vitest | PASS | `pnpm --dir frontend test:run`：88 files / 1405 tests，退出 0 |
| 前端类型检查 | PASS | `pnpm --dir frontend type-check`，退出 0；首次新增参数化测试产生的 TS7024 已以显式测试夹具类型修正后重跑 |
| H5 build | PASS | `CI=1 pnpm --dir frontend build:h5`，退出 0；沙箱内 pnpm store SQLite 访问失败后，以相同命令受控重试通过 |
| 相关视觉回归 | PASS | `pnpm --dir frontend exec playwright test tests/visual/profile.visual.spec.ts --workers=1 --reporter=line`：20/20 |
| 生产依赖扫描 | PASS | `frontend/src` 未命中 `CARD_STYLE_STORAGE_KEY`、`restoreCardStyle`、`persistCardStyle` 或 `local-card-style`；上传成功路径不再调用完整 `applyCardStyle(profileMod.cardStyle.value)` |
| diff 格式 | PASS | 代码提交前 `git diff --check` 退出 0 |
| 真实 Docker E2E | NOT_RUN（本轮） | 按本轮指令不启动 Docker；最终干净 SHA 仍需隔离 acceptance 验证 |

## 独立审查第 2 轮最终结论

- 审查结果：Spec PASS、Quality PASS；Critical、Important、Minor 均为 0，所有 findings CLOSED。
- Task 7 实现完成：服务端名片权威、私有背景上传/撤销、公开投影、并发与迟到响应边界均已具备相应行为测试和独立审查结论。
- 真实 Docker targeted/full E2E 的通过证据属于前一干净候选 `4ef0b0e2e56035f3205a703ec1c69657e7660c24`，不得表述为本轮 `44135baf1b0119aff31b05fe616a2a5c4998e7f2` 的重新执行结果。
- `44135ba` 本轮仅包含前端状态机、行为测试及 Task 7 报告/ledger 记录；按任务边界没有重跑 Docker。最终发布仍必须在最终干净 SHA 上重新启动隔离 acceptance，并重跑 targeted 与完整真实 E2E。

## 约束与遗留

- 未提交 `.env`、凭据、短时 URL、对象 key、`target` 或 `dist`；未推送。
- 未提供真实 AMap 成对凭据，因此真实 AMap SDK 用例为显式 SKIP；此前 `4ef` 候选的其余真实后端、MinIO 与浏览器 E2E 已通过，但该历史证据不替代最终 SHA 的重跑。
- 最终发布仍须在最终干净 SHA 上重新启动隔离环境并重跑完整验收；本报告记录的是当前候选的可追溯验证结果。
- 修复轮次 1 代码/测试已提交为 `0ebd5ce`；修复轮次 2 代码/测试已提交为 `5e553cd70d02b549902f41bfb342ef3dbaea3e41`。文档提交后的最终干净 SHA 不得复用旧 acceptance，须按隔离流程重跑真实验收。
- 本次只实现 Task 7，未修改 Task 8 文档或全局主题。
