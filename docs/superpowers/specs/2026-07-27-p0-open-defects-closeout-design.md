# P0 九项 OPEN 缺陷收口设计

- 日期：2026-07-27
- 状态：已完成方案确认，待书面规格复核
- 基线分支：`feat/p0-frontend-integration`
- 基线候选：`7acd7c0d12f8de644a856d78b09928526b0b1bd1`

## 1. 目标

在不丢弃、重置或覆盖当前工作的前提下，修复 P0 候选缺陷审计清单中的
DEF-13～DEF-21，形成一个新的干净候选 SHA。所有本地代码门禁通过后，只为
该新 SHA 重建隔离验收环境并重新生成证据，最后将 `main` 快进到同一 SHA。

本次不发布产品，不执行 push，不合并远程分支，不删除功能分支或工作树。
远程 CNB、责任人签署和真实物理设备验收仍按外部证据处理，未完成时保持
`NOT_RUN`，不得写成已通过或正式可交付。

## 2. 约束与事实边界

- `7acd7c0` 及更早 SHA 的测试、截图、性能和恢复证据只能作为历史参考，不能
  证明新候选。
- 修改任意候选代码后，必须先提交并冻结新 SHA，再在该 SHA 上生成完整证据。
- 采用测试驱动方式修复：先写能复现缺陷的失败测试，再做最小实现并回归。
- 采用 subagent-driven 顺序开发；每项任务分配独占文件，禁止两个代理同时
  修改同一文件。
- 所有 `pnpm` 命令由主代理在所有子代理停止后串行执行，禁止并发运行。
- 不复用旧验收容器、旧数据库、旧对象存储数据或旧 SHA 的发布证据。
- 合并仅允许 `git merge --ff-only`，保证 `main` 指向已验收的候选 SHA。

## 3. 缺陷修复设计

### 3.1 DEF-13：公开预览状态真实派生

个人资料公开预览中的公开状态不得硬编码为“已公开”。预览展示当前表单草稿
的真实状态：

- `directoryVisible=true` 时显示“已公开”；
- `directoryVisible=false` 时显示“未公开”。

该状态与预览中的姓名显示方式、联系方式可见性等草稿状态同步更新，不等待
保存后才变化。测试同时覆盖开启和关闭两种状态。

### 3.2 DEF-14：可约状态使用共享配置

个人资料页不再维护一套独立的可约状态文案。选项值、标签和说明从
`AVAILABILITY_STATUS_CONFIG` 派生，页面只保留必要的展示适配。这样编辑项、
公开预览和蹭饭地图使用同一业务词典，避免“看情况”“暂时不便”等漂移文案。

### 3.3 DEF-15：CITY 状态避免冗余保存

`isUnchangedFoodMapProfile` 按服务端真正持久化的语义比较：

- CITY 精度比较城市、可约状态、说明、展示开关和隐私策略；
- CITY 精度不把经纬度、精确地址文本或本地定位确认标记视为服务端变化；
- DISTRICT/PRECISE 仍比较其对应精度所需的位置字段；
- 只有服务端语义发生变化时才发送蹭饭资料 PUT。

测试覆盖 CITY 未变化、CITY 业务字段变化，以及更高精度位置变化，防止因为
无意义 PUT 导致“部分保存失败”的假象。

### 3.4 DEF-16：隐私与公开控制完整键盘可用

真实姓名、通讯录展示、联系方式可见性以及其他公开内容开关改为原生
`button type="button"`，保留现有视觉样式，并提供：

- 可聚焦的键盘顺序；
- 明确的 `aria-label`；
- `role="switch"` 与 `aria-checked`；
- Enter 和 Space 激活行为；
- 可见且满足对比度要求的 `:focus-visible` 指示。

指针点击和键盘操作调用同一状态转换函数，避免双重触发。测试验证控件语义、
键盘激活和焦点样式，不再只断言源码字符串。

### 3.5 DEF-17：区划未选完整时禁止意外保存

地址级联组件继续遵循“省、市、区三级完整后才写回模型”的既有契约，同时
新增独立的未完成选择状态：

- 初始空值或已保存完整值不视为待完成；
- 用户改变省或市、但尚未选择区时，组件发出
  `update:selection-pending=true`；
- 选完有效区后写回完整地址，并发出
  `update:selection-pending=false`；
- 父页面在待完成状态下阻止保存并提示用户补全区县或取消本次选择；
- 重新加载、成功选择完整地址或恢复已保存值时清除待完成状态。

这既避免把半成品写入表单，也避免用户误以为页面上看到的省市已经保存。

### 3.6 DEF-18：无效区县不得回退到首项

当持久化地址包含非空区县，但该区县无法在当前受控区划目录中匹配时：

- 不得静默选择该城市的第一个区县；
- 保留可识别的省市，区县保持未选择；
- 页面明确要求重新选择有效区县；
- 需要区县或精确位置的表单不得在无有效区县时保存。

只有用户主动选择有效区县后才形成新的完整地址。测试覆盖有效值、无效值、
缺省值以及目录更新后的回显行为。

### 3.7 DEF-19：移除无真实能力支撑的通知铃

P0 没有通知数据源和通知页面，顶部导航固定返回“暂无新通知”的铃铛既不可
证实也存在键盘问题。本次直接移除铃铛、下拉面板、相关状态和样式，不以另一
个占位交互替换。顶部导航其他入口和布局保持不变。

### 3.8 DEF-20：工程文案扫描覆盖 pages.json

发布文案扫描器在现有 Vue/TS 等范围之外，显式纳入
`frontend/src/pages.json`：

- 仅增加该路由配置文件，不泛扫所有 JSON；
- 对页面标题、导航栏文案等用户可见字符串应用现有禁用词规则；
- 扫描测试加入 `pages.json` 命中样例；
- 同时验证无关 JSON 文件不会意外扩大扫描面。

扫描命令和退出码契约保持不变。

### 3.9 DEF-21：修复测试有效性缺陷

只修复已登记的四类测试问题，不进行无关的测试框架改造：

- `pages/profile/index.spec.ts`：删除对字面量数组长度的恒真断言，改为验证
  渲染结果或真实派生数据；
- `pages/food-map/profile.spec.ts`：将过松的数量下界改为精确业务集合或明确
  的预期集合比较；
- 视觉测试：单次读取改为带等待/重试的浏览器断言，降低异步渲染假失败；
- 源码字符串断言：改为组件行为、可访问语义或公开接口断言，避免与实现文本
  过度耦合。

每个测试修复必须先证明旧实现会失败，再与对应生产修复一起转绿。

## 4. 文件所有权与执行顺序

实施计划按以下顺序分配独占所有权。主代理在交接前检查工作树，任何新增交叉
文件都必须先重新划分所有权。

| 顺序 | 任务 | 独占文件范围 |
|---|---|---|
| A | DEF-13～16：资料预览、共享状态与 CITY 比较 | `frontend/src/pages/profile/index.vue`、`frontend/src/pages/profile/index.spec.ts`、`frontend/src/modules/profile/profile-page-save.ts`、`frontend/src/modules/profile/profile-page-save.spec.ts`、相关 profile 视觉用例与快照 |
| B | DEF-17～18：地址未完成态与无效区县 | `frontend/src/components/ym-address-cascade/**`、其直接组件测试；如父页面接线涉及 A 所有文件，则必须等 A 完成并由下一位代理独占接手 |
| C | DEF-19～20：顶部导航和文案扫描 | `frontend/src/components/ym-topnav/ym-topnav.vue`、对应组件测试、`deploy/scripts/scan-frontend-release-copy.mjs`、`deploy/scripts/scan-frontend-release-copy.spec.mjs` |
| D | DEF-21 与审计收口 | 尚未在 A～C 修复的目标测试、`docs/release-evidence/P0候选缺陷审计清单.md` |

每个实现任务完成后先做规格符合性审查，再做代码质量审查；审查意见由原实现
代理在同一所有权范围内修复。所有实现代理和审查代理停止后，主代理才运行
共享门禁。

## 5. 本地验证与候选冻结

主代理按以下顺序串行运行，不允许并行启动 `pnpm`：

```bash
cd frontend
pnpm test:run
pnpm type-check
pnpm test:coverage
CI=1 pnpm build:h5
CI=1 pnpm test:visual
cd ..
node --test deploy/scripts/scan-frontend-release-copy.spec.mjs
node deploy/scripts/scan-frontend-release-copy.mjs frontend/src
git diff --check
mvn -f backend/pom.xml test
mvn -f backend/pom.xml test -Pcoverage-check
mvn -f backend/pom.xml package
```

完成代码复审并确认所有本地门禁通过后，按逻辑拆分提交，确保工作树干净，再
记录新的完整候选 SHA。新提交产生后，之前运行的任何验收结果均不能绑定到
新 SHA，必须从该 SHA 重新执行。

## 6. 新 SHA 隔离验收

停止当前 `7acd7c0` 验收栈后，为新 SHA 使用新的 Compose project、空
PostgreSQL 数据卷和空 MinIO 数据卷，依次执行：

1. 空库 Flyway 迁移与 Compose 健康检查；
2. 13/13 真实前后端 E2E；
3. 桌面 Chromium、Android Chrome 模拟、iOS WebKit 模拟；
4. API 契约与授权矩阵；
5. 性能基线；
6. PostgreSQL 与 MinIO 联合备份恢复；
7. SEC-01～SEC-05；
8. 发布证据结构、SHA 绑定和完整性校验。

隔离环境中的镜像、容器、卷、截图、报告和清单都必须可追溯到新候选 SHA。
验收失败时先保留现场和证据，修复后形成又一个新 SHA，并重新开始 SHA 绑定
的验收，不在旧结果上补写“通过”。

## 7. 合并与外部证据

本地与隔离验收全部通过后：

1. 确认 `main` 工作树没有未提交修改；
2. 确认 `main` 未出现候选分支之外的新提交；
3. 使用 `git merge --ff-only feat/p0-frontend-integration`；
4. 验证 `main` HEAD 与候选 SHA 完全相同；
5. 在合并结果上重新执行必要的本地验证并检查工作树干净。

本次不 push、不删除分支或工作树、不发布。以下外部证据继续保持
`NOT_RUN`，并在最终交接中列出：

- 远程 CNB；
- DQ-01 与 DQ-05 的缺陷 ledger 负责人签署；
- 真实 Chrome 桌面验收；
- 真实 Android Chrome 验收；
- 真实 iOS Safari 验收。

因此，即使本地合并完成，也只可表述为“本地 P0 候选已合并并完成本地及隔离
验收”，不得表述为“正式可交付”或“可上线”。

## 8. 完成判定

只有同时满足以下条件，当前本地任务才算完成：

- DEF-13～DEF-21 均有失败测试、修复实现和回归证据；
- 审计清单记录新发现问题及九项缺陷的实际状态；
- 全部前后端本地门禁在新 SHA 上通过；
- 隔离验收全部绑定新 SHA 且本地项目均通过；
- 功能分支和 `main` 指向同一候选 SHA；
- 两个工作树均干净；
- 未执行 push、发布或删除操作；
- 外部未完成事项明确保持 `NOT_RUN`。
