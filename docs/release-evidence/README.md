# 发布证据目录

本目录只提交发布候选的脱敏摘要，不提交原始日志、截图、令牌、密码、邀请码、验证码、登录邮箱、联系方式、对象 Key 或预签名 URL。原始证据统一写入根目录下已忽略的 `.artifacts/release/<完整提交号>/`。

## 使用方式

在仓库根目录初始化当前 `HEAD` 的证据骨架：

```bash
node deploy/scripts/init-release-evidence.mjs \
  --environment acceptance-local \
  --owner LJD
```

脚本生成：

- `.artifacts/release/<sha>/manifest.json`：本地结构化清单，默认所有门禁均为 `NOT_RUN`；
- `docs/release-evidence/<sha>.md`：可提交的脱敏摘要，初始结论也是 `NOT_RUN`。

门禁执行时，将完整命令输出保存为 `.artifacts/release/<sha>/*.log`，再人工核对并更新本地 `manifest.json`。每个准备标记 `PASS` 的门禁必须填写目标、实测、分子、分母、命令、退出码 `0` 和至少一个非空原始证据文件相对路径。分母不得为 `0`；不适用项应保持 `NOT_RUN`，不得写成 `0/0 PASS`。未关闭缺陷的计数必须与 `defects.unresolved` 一致；每项需填写 `id`、`severity`、`impact`、`mitigation`、`owner`、`dueAt`，且 S0/S1 必须为零、S2 不得超过 3 项。

完成后验证：

```bash
node deploy/scripts/verify-release-evidence.mjs
```

校验器只有在候选提交等于当前 `HEAD`、环境/构建/负责人完整、所有门禁均有可读取原始证据、分子分母有效、S0/S1 为零、恢复一致性和回滚信息完整时才返回 `PASS` 和退出码 `0`。否则退出码为 `1`，摘要结论为 `NOT_RUN` 或 `FAIL`。

## 浏览器证据边界

`pnpm test:release:smoke` 的三个自动化项目明确命名为桌面 Chromium、Android Chrome 模拟和 iOS WebKit 模拟。模拟结果只能作为自动化补充；Chrome 桌面、Android Chrome 和 iOS Safari 真机/真实浏览器冒烟必须另行执行并记录设备、系统、浏览器版本、提交号、时间和结果。未执行时保持 `NOT_RUN`。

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

可用 `--base-url http://127.0.0.1:<port>` 和 `--api-target http://127.0.0.1:<port>` 覆盖非敏感本地地址。iOS WebKit 模拟需先具备与仓库 Playwright 版本匹配的 WebKit browser binary；缺失时必须记录 `NOT_RUN`，不得跳过后仍写 `PASS`。

可复制 [发布候选证据模板.md](发布候选证据模板.md) 进行人工核对，最终仍以校验器生成的同 SHA 摘要为准。
