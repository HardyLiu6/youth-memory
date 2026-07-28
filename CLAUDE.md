# CLAUDE.md

Claude Code 在本仓库工作前必须先阅读 [AGENTS.md](AGENTS.md)。其中的协作原则、工程边界、安全要求、验证与交付规则是唯一通用入口，本文件只提供工具适配导航。

## 文档入口

- [README.md](README.md)：项目现状、运行方式与完整文档导航。
- [docs/requirements.md](docs/requirements.md)：产品范围、业务规则与验收场景。
- [docs/architecture.md](docs/architecture.md)：目录职责、模块边界与依赖方向。
- [docs/database-design.md](docs/database-design.md)：数据结构、约束与迁移规则。
- [docs/frontend.md](docs/frontend.md)：前端技术、组件、视觉与测试数据边界。
- [docs/项目质量保证与验收标准.md](docs/项目质量保证与验收标准.md)：质量门禁、证据与发布口径。
- [docs/release-evidence/README.md](docs/release-evidence/README.md)：候选证据、缺陷登记与真机验收入口。

## Claude Code 提醒

- 文档和提交信息使用中文，提交格式遵循 `AGENTS.md`。
- 修改前运行 `git status --short`，识别并保留用户或其他协作者的现有变更。
- 只在任务范围内修改，并按影响范围执行 `README.md` 与质量标准要求的验证。
- 不得把旧分支、旧提交或旧候选的测试与验收证据复用为当前候选结论；正式证据必须绑定当前干净工作树的完整 SHA。
