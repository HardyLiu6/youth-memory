# 青春档案馆

> 把大学存档，把未来连起来。

面向大学毕业同学的轻量级纪念与联系平台：保存文字和照片回忆、维护自愿公开的近况，并帮助同学按城市发现愿意联系的人。成员可信、城市级展示、隐私默认保护。

## 仓库结构

```
youth-memory/
├── backend/               # Spring Boot 服务
├── deploy/                # Nginx / PostgreSQL / MinIO 运行配置与运维脚本
├── docs/                  # 产品、架构文档
│   ├── requirements.md    # 需求文档
│   ├── architecture.md    # 宏观架构与目录规范
│   └── superpowers/       # 实现计划与设计文档
├── frontend/              # uni-app + Vue 3 + TypeScript 客户端
├── .cnb.yml               # CNB CI 流水线
├── .env.example           # 环境变量样例（仅占位符）
├── docker-compose.yml     # 单机运行基线
└── docker-compose.dev.yml # 本地开发覆盖
```

详细目录职责与模块边界见 [`docs/architecture.md`](docs/architecture.md)。

## 技术栈

| 层级 | 选型 |
|---|---|
| 前端 | uni-app + Vue 3 + TypeScript + Wot Design Uni + uni-ui + UnoCSS + SCSS（首发响应式 H5） |
| 后端 | Spring Boot 3.5 + Java 21 + Maven（REST API，`/api/v1` 前缀） |
| 数据库 | PostgreSQL |
| 对象存储 | MinIO（私有头像、回忆图片、站点资源） |
| 地图 | 高德地图 JavaScript API（仅 H5 渲染，经 `platform/map` 适配层隔离） |
| 部署 | Docker / Docker Compose |

## 前置条件

- Docker 与 Docker Compose
- Node.js 18+ 与 pnpm（前端本地开发）
- JDK 21+ 与 Maven（后端本地开发）

## 快速启动

### 1. 准备环境变量

```bash
cp .env.example .env
# 编辑 .env 填入真实值；真实 .env 不得提交到仓库
```

### 2. 启动基础设施

```bash
# 默认启动 postgres + minio
docker compose up -d
```

启动全部服务（含 PostgreSQL、MinIO、后端与前端）：

```bash
docker compose --profile app up -d
```

如果刚修改过 `.env` 中的 PostgreSQL 用户名或密码，先同步本地持久卷中的数据库角色，再验证真实凭据可用：

```bash
bash deploy/scripts/sync-postgres-credentials.sh
bash deploy/scripts/verify-local-infra.sh
docker compose --profile app up -d --build
```

### 3. 本地开发覆盖（含 pgAdmin、暴露端口）

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml --profile dev up -d
bash deploy/scripts/verify-local-infra.sh --compose-file docker-compose.dev.yml
```

### 4. 前端本地开发

```bash
cd frontend
pnpm install
pnpm dev:h5
```

前端 UI 体系为：Wot Design Uni 负责主组件，uni-ui 负责官方生态补充，UnoCSS 负责布局/间距/字号等工具类，SCSS 负责主题变量、复杂视觉与纪念册氛围，`ym-*` 业务组件负责项目复用。

常用验证命令：

```bash
pnpm test:run
pnpm type-check
pnpm build:h5
```

前端说明见 [`frontend/README.md`](frontend/README.md)，详细前端规范见 [`docs/frontend.md`](docs/frontend.md)。

### 5. 后端本地开发

后端使用 Maven 与 JDK 21。首次运行先生成仅本机使用的环境文件，再启动带端口映射的开发基础设施：

```bash
bash deploy/scripts/prepare-local-env.sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres minio
bash deploy/scripts/sync-postgres-credentials.sh --compose-file docker-compose.dev.yml
bash deploy/scripts/verify-local-infra.sh --compose-file docker-compose.dev.yml
```

运行测试、打包和启动服务：

```bash
mvn -f backend/pom.xml test
mvn -f backend/pom.xml package

set -a
source .env
set +a
mvn -f backend/pom.xml spring-boot:run
```

另开一个终端验证服务健康状态：

```bash
curl -fsS http://localhost:8080/actuator/health
```

预期返回 JSON 中的 `"status":"UP"`。生成脚本默认不会覆盖已有 `.env`；如确需重新生成本机密钥，须先理解它会改变数据库与 MinIO 的访问凭据，并同步或重建相应的本地数据服务。

## 环境变量

完整变量清单与说明见 [`.env.example`](.env.example) 与需求文档 §11.2。关键约束：

- 真实 `.env` 必须被 Git 忽略，不得包含默认生产密码。
- `ADMIN_BOOTSTRAP_PASSWORD` 仅首次初始化使用，创建管理员后须从运行环境移除。
- `VITE_AMAP_WEB_KEY` 需在高德后台配置域名/Referer 限制，仅授予地图渲染权限。
- `VITE_AMAP_SECURITY_CODE` 为高德 JS API 安全密钥；生产环境优先用 `VITE_AMAP_SERVICE_HOST` 代理方式避免前端暴露。

## 文档

- [需求文档](docs/requirements.md)
- [宏观架构与目录规范](docs/architecture.md)
- [前端 UI 技术体系](docs/frontend.md)

## 开发约定

- 权限裁决在后端，前端隐藏按钮仅做展示控制。
- 令牌、密码、邀请码、联系方式不得写入日志或异常响应。
- 所有数据库变更通过版本化迁移提交，禁止人工改生产库。
- 新增业务模块须同时包含实现、测试与必要的文档更新，不建立空目录后长期搁置。
