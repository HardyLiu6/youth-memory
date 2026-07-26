# 发布证据目录

本目录只保存模板以及经独立发布动作纳入提交的脱敏摘要，不提交原始日志、截图、令牌、密码、邀请码、验证码、登录邮箱、联系方式、对象 Key 或预签名 URL。同 SHA 正式执行使用的工作摘要与原始证据统一写入根目录下已忽略的 `.artifacts/`。

## 使用方式

正式同 SHA 候选必须保持工作树干净。在仓库根目录初始化当前 `HEAD` 的证据骨架时，把脱敏摘要也写入已忽略目录：

```bash
node deploy/scripts/init-release-evidence.mjs \
  --environment acceptance-local \
  --owner LJD \
  --summary-root .artifacts/release-summaries
```

脚本生成：

- `.artifacts/release/<sha>/manifest.json`：本地结构化清单，默认所有门禁均为 `NOT_RUN`；
- `.artifacts/release-summaries/<完整SHA>.md`：同 SHA 候选的脱敏摘要，初始结论也是 `NOT_RUN`。

初始化器保留 `docs/release-evidence` 作为默认 `summary-root`，供非正式维护场景显式选择；正式流程必须传入上述已忽略目录。若在正式初始化时生成受跟踪摘要，后续 `acceptance-up.mjs` 会因工作树不干净而拒绝候选。受跟踪 summary 不属于同 SHA 正式流程；确需发布时，应把最终脱敏摘要作为候选外附件，或纳入下一次提交并成为新的候选 SHA，绝不能反向证明旧候选。

门禁执行时，将完整命令输出保存到门禁专属目录 `.artifacts/release/<sha>/gates/<gate-id>/`，再人工核对并更新本地 `manifest.json`。每个准备标记 `PASS` 的门禁必须填写目标、实测、`targetMet: true`、命令、退出码 `0` 和至少一个非空的专属原始证据文件相对路径；同一个无关日志不得跨门禁复用。分子与分母表达“本门禁已通过检查数/本门禁应通过检查数”，二者必须是相等的正整数；若目标或实测写成 `x/y`，必须与结构化分子/分母完全一致。`0/13`、`12/13`、`0/0`、只写 `actual: 0` 或只写 `status: PASS` 都不得通过校验。不适用项保持 `NOT_RUN`。未关闭缺陷的计数必须与 `defects.unresolved` 一致；每项需填写 `id`、`severity`、`impact`、`mitigation`、`owner`、`dueAt`，且 S0/S1 必须为零、S2 不得超过 3 项。

完成后验证：

```bash
node deploy/scripts/verify-release-evidence.mjs \
  --summary .artifacts/release-summaries/<完整SHA>.md
```

执行前将 `<完整SHA>` 替换为当前 `git rev-parse HEAD` 的完整输出，不得使用短提交号。

校验器内置 `docs/项目质量保证与验收标准.md` 的全部 G0/G1 ID：CQ-01~06、DQ-01/05、API-01~05、PF-01~03、ST-04/06、SEC-01~05、UX-01~04。缺少、合并或调换任一条目都不得通过。只有候选提交等于当前 `HEAD`、环境/构建/负责人完整、每项明确达标且有同 SHA 门禁专属原始证据、分子分母完整通过、S0/S1 为零、恢复一致性和回滚信息完整时，校验器才返回 `PASS` 和退出码 `0`。唯一例外是首个正式且合格的固定规格性能基线：PF-03 可使用下述严格 `N/A: FIRST_BASELINE` 结构，不填分子分母且 `targetMet: null`；API-04、PF-01、PF-02 仍必须 `PASS`。其他门禁或其他 N/A 写法都不能通过。否则退出码为 `1`，摘要结论为 `NOT_RUN` 或 `FAIL`。CQ-06 是 H5 构建、后端打包、空库迁移和 Compose 健康四项可重复交付检查；ST-04 仅记录 RPO≤24 小时、RTO≤4 小时，不再误写为空库迁移。

PF-03 首次基线精确字段为：`status: "N/A"`、`actual: "N/A: FIRST_BASELINE"`、`reason: "FIRST_BASELINE"`、`baselineCandidateSha: null`、`regressionRatio: null`、`targetMet: null`、`numerator: null`、`denominator: null`，并保留退出码 `0`、正式 baseline 命令和 PF-03 专属报告路径。完整播种、smoke、正式 20 并发和后续同指纹比较流程见 [P0 性能基线](../P0性能基线.md)。

## 浏览器证据边界

`pnpm test:release:smoke` 的三个自动化项目明确命名为桌面 Chromium、Android Chrome 模拟和 iOS WebKit 模拟。核心流在桌面项目固定执行 1440×900 视口，在两个移动模拟项目固定执行 375×844 视口；移动项目仍保留对应设备描述的移动 UA、触控和像素比。模拟结果只能作为自动化补充；Chrome 桌面、Android Chrome 和 iOS Safari 真机/真实浏览器冒烟必须另行执行并记录设备、系统、浏览器版本、提交号、时间和结果。未执行时保持 `NOT_RUN`。

无障碍自动化在上述真实项目视口内对每个当前可见的文本节点承载元素及表单控件应用其计算字号的 200%，随后核对代表性标题、导航、标签和按钮的计算字号确已翻倍、页面无横向溢出，并继续操作资料模块与保存控件。这是可重复的“自动化 200% text-only resize 模拟”；它不等同于浏览器原生菜单页面缩放、辅助技术或完整 WCAG 审计。原生浏览器菜单 200% 页面缩放和辅助技术属于独立人工补充项；未实测时仅将该补充项记录为 `NOT_RUN`，不得伪装成自动化结果，也不覆盖本标准已定义的自动化重排结论。UX-03 仍需对键盘、焦点、标签、错误和对比度分别留证。

真实后端已在本机运行时，从 `frontend/` 执行（凭据只通过环境注入，不写命令行参数或日志）：

```bash
E2E_ADMIN_EMAIL=... \
E2E_ADMIN_PASSWORD=... \
API_PROXY_TARGET=http://127.0.0.1:8080 \
pnpm test:release:smoke --project chromium-desktop

E2E_ADMIN_EMAIL=... \
E2E_ADMIN_PASSWORD=... \
API_PROXY_TARGET=http://127.0.0.1:8080 \
pnpm test:release:smoke --project android-chrome-emulated
```

可用 `--base-url http://127.0.0.1:<port>` 和 `--api-target http://127.0.0.1:<port>` 覆盖非敏感本地地址。iOS WebKit 模拟需先具备与仓库 Playwright 版本匹配的 WebKit browser binary；缺失时 runner 返回非零退出码，并写入 `.artifacts/release/<sha>/browser/ios-webkit-emulated.json`，其中状态为 `NOT_RUN`、原因为 `BROWSER_BINARY_MISSING`。该记录不能作为 PASS，也不能填入真机 iOS Safari 行；真机模板保持独立 `NOT_RUN`。

可复制 [发布候选证据模板.md](发布候选证据模板.md) 进行人工核对，最终仍以校验器生成的同 SHA 摘要为准。
