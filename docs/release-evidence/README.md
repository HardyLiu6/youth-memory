# 发布证据目录

本目录保存候选无关的发布证据模板。正式候选的结构化清单、原始证据和工作摘要统一写入已被 Git 忽略的 `.artifacts/`；历史摘要、模板、脚本或其他候选的结果都不能证明当前候选通过。

发布判定以[项目质量保证与验收标准](../项目质量保证与验收标准.md)为准，业务场景以[需求基线](../requirements.md#132-p0-验收场景)为准。

## 候选目录结构

```text
.artifacts/
├── release/
│   └── <完整候选 SHA>/
│       ├── manifest.json
│       └── gates/
│           └── <gate-id>/
│               └── <该门禁的专属原始证据文件>
└── release-summaries/
    └── <完整候选 SHA>.md
```

`manifest.json` 中的 `rawEvidencePaths` 以 `.artifacts/` 为根填写相对路径，例如：

```text
release/<完整候选 SHA>/gates/CQ-01/manual-browser/chrome-desktop/B-01/evidence-meta.json
```

原始证据必须是对应 gate 目录内的非空普通文件，不能是目录、符号链接、硬链接或另一个 gate 的共享文件。

## 正式候选顺序

### 1. 冻结干净的完整 SHA

在仓库根目录确认 `git status --porcelain` 无输出，再取得完整候选 SHA：

```bash
git status --porcelain
git rev-parse HEAD
```

后续任何代码、测试、文档或快照变更都会产生新候选；旧 SHA 的证据不得拼接或继承。初始化脚本本身不检查工作树是否干净，因此执行人必须先完成上述检查。

### 2. 初始化全 `NOT_RUN` 骨架

```bash
candidate_sha="$(git rev-parse HEAD)"

node deploy/scripts/init-release-evidence.mjs \
  --sha "$candidate_sha" \
  --environment acceptance-local \
  --owner "<负责人>" \
  --artifacts-root .artifacts \
  --summary-root .artifacts/release-summaries
```

初始化器要求 `--sha` 与当前 `HEAD` 完全一致，生成：

- `.artifacts/release/<完整候选 SHA>/manifest.json`；
- `.artifacts/release-summaries/<完整候选 SHA>.md`。

两者初始结论均为 `NOT_RUN`。脚本不会执行任何门禁，也不会判断候选是否可发布；默认不覆盖已有文件，正式候选不要用 `--force` 改写既有证据。脚本默认 `summary-root` 是 `docs/release-evidence`，会生成受跟踪摘要；正式流程必须显式指定已忽略的 `.artifacts/release-summaries`，避免初始化后把候选工作树变脏。

### 3. 执行门禁

按[质量标准的发布候选入口](../项目质量保证与验收标准.md#102-发布候选)执行每个适用门禁。每次运行必须绑定同一候选 SHA 和明确环境；秘密只通过受控运行时注入，不写入命令行、日志或摘要。

当前有两个不能越过的已知边界：

- P0 场景 5 的后端边界已完成：V6 `district_catalog` 及地图资料 FK、受控 `districtCode` 的服务端 `locationText` 归一化，以及 `DISTRICT` 公开坐标清零；本地后端定向与迁移测试已通过。场景 5 仍不能仅凭这些结果填写 `PASS`：前端经授权的 `PRECISE` 成员点层、真实手动选点及同一候选 SHA 的真实浏览器/API/高德证据尚未完成。未执行时保持 `NOT_RUN`；可信执行证明不满足预期时填写 `FAIL`。这不代表正式候选已经通过。
- 依赖扫描 runner 目前没有安全、原子、不可覆盖的 SEC-03 发布证据归档入口。其诊断即使为 `PASS`，manifest 的 SEC-03 仍须保持 `NOT_RUN`；诊断为 `FAIL` 时继续阻断候选。禁止手工复制诊断报告到 SEC-03 gate 目录。

### 4. 归档 gate 专属原始证据

只把本候选、本次运行产生且经过真实性与内容复核的证据写入：

```text
.artifacts/release/<完整候选 SHA>/gates/<gate-id>/
```

跨 gate 使用同一次操作时，每个 gate 仍须拥有自己的普通文件，不得用符号链接、硬链接或跨目录路径复用。任意非空日志不天然等于有效证据。

### 5. 更新 manifest

人工复核原始证据后再更新 `manifest.json`。每项记录目标、实测、状态、分子/分母、命令、退出码、专属证据相对路径和必要说明；缺少前置条件、外部结果、原始证据或签署时保持 `NOT_RUN`。可信执行已证明不满足门槛时填写 `FAIL`，不得用 `NOT_RUN` 隐藏失败。

### 6. 校验

先运行 `git rev-parse HEAD` 取得当前候选完整值，再将下列命令中的每个 `<完整SHA>` 替换为该值。下列命令可独立复制执行，不依赖前面代码块中的 `candidate_sha` shell 变量：

```bash
node deploy/scripts/verify-release-evidence.mjs \
  --manifest .artifacts/release/<完整SHA>/manifest.json \
  --artifacts-root .artifacts \
  --summary .artifacts/release-summaries/<完整SHA>.md
```

校验器要求 manifest 候选 SHA 等于当前 `HEAD`，检查 schema、全部门禁 ID 和顺序、分子/分母、缺陷/恢复/回滚字段，以及 gate 专属证据是否为非空普通文件且没有跨 gate 链接复用。它会重写指定的脱敏摘要；不满足条件时退出码为 `1`，结论为 `NOT_RUN` 或 `FAIL`。

校验器只验证 manifest 已列出文件的结构和存在性，不会主动寻找未列入 `rawEvidencePaths` 的签署文件，也不会验证 `signoff.json` schema、远程结果、人工记录或证据内容是否真实。最终结论仍须由相应负责人逐项复核和签署；签署或内容复核不足时不得标记 `PASS`。

## 三类材料的职责

- **原始证据**：证明某个 gate 在指定候选和环境中的实际执行。只存 `.artifacts/release/<sha>/gates/<gate-id>/`，不得提交，不得包含令牌、密码、邀请码、验证码、登录邮箱、联系方式、对象 Key、预签名 URL、真实成员数据或未脱敏截图。
- **脱敏摘要**：便于审阅 manifest 结论和证据索引，不替代原始证据。正式同 SHA 工作摘要放在 `.artifacts/release-summaries/`；若之后要提交摘要，它只能成为新提交的一部分，不能反向证明旧候选。
- **签署**：证明执行人或负责人已复核候选 SHA、环境、证据语义、缺陷与风险接受。需要签署的 gate 应把独立签署文件放入自己的专属目录；缺少外部签署时保持 `NOT_RUN`。

## 浏览器自动化与实体设备边界

Playwright 的 `chromium-desktop`、`android-chrome-emulated` 和 `ios-webkit-emulated` 只提供可重复的自动化补充，不能替代真实 Chrome 桌面、实体 Android Chrome 或实体 iOS Safari。实体三端必须按[P0 首发真实浏览器与真机验收清单](P0首发真实浏览器与真机验收清单.md)记录同一完整候选 SHA、设备、系统、浏览器、环境、执行人、时间、脱敏证据和缺陷；未形成记录和签署时保持 `NOT_RUN`。

人工候选摘要可从[发布候选证据模板](发布候选证据模板.md)复制；DQ-01、DQ-05 按[P0 候选缺陷审计清单](P0候选缺陷审计清单.md)生成候选专属 ledger 和签署。
