# 后端 P0 业务模块设计

> 文档状态：实施设计
> 编写日期：2026-07-08
> 适用范围：`backend/` 后端 P0 业务模块
> 对应目标：邀请码注册、邮箱验证码、审核、资料、同学录、蹭饭地图、媒体授权和后台治理

## 1. 目标与边界

本设计把后端从“JWT 登录骨架 + 用户持久化模板”推进到 P0 真实业务 API。完成后，后端应能以 `/api/v1` 提供成员准入、资料、同学录、蹭饭地图、媒体授权和后台治理能力，并用自动化测试证明核心业务、权限、隐私过滤和审计行为。

本次只承诺后端 P0。前端已有 `auth`、`user`、`food-map` API 契约会作为字段对齐输入；`media` 和 `admin` 前端 API 目前仍缺失，因此后端先按需求文档实现最小稳定 DTO，前端接入作为后续任务。P1 回忆墙、小程序适配、刷新令牌、系统设置落库、动态首页 CMS、短信验证码和第三方登录不进入本次实现。

## 2. 推荐方案

采用“后端 P0 真实闭环 + 可替换适配器”方案。

核心业务规则、数据库写入、权限过滤、审计、媒体生命周期和 API 响应必须真实实现。外部依赖使用可替换适配器：邮件发送通过 `EmailCodeSender` 抽象，生产适配 `JavaMailSender`，测试适配记录验证码；对象存储通过 `ObjectStorageGateway` 抽象，生产适配 MinIO，测试适配内存实现。这样可以覆盖真实业务状态，同时避免测试依赖 SMTP 和 MinIO 实例。

## 3. 架构分层

后端继续遵守 `Controller -> Service -> Repository`。

Controller 只负责 HTTP 输入输出、`Jwt` 身份提取、参数校验和统一 `ApiResponse` 包装。Service 负责事务、授权、状态转换、隐私过滤、审计和外部适配器编排。Repository 封装 MyBatis-Plus Mapper，不在 Controller 或跨模块服务中泄露 Mapper 细节。

跨模块协作只暴露应用服务或查询接口。例如 `foodmap` 需要用户展示字段时调用 `user` 的展示查询服务，不直接访问 `UserMapper`；`admin` 审核用户和隐藏地图资料时调用对应模块的治理服务，并统一写 `admin_audit_logs`。

## 4. 通用基础能力

实施前先补质量与安全底座：

- JaCoCo 覆盖率门禁：默认 `mvn test` 生成覆盖率报告；显式 `coverage-check` profile 执行后端核心包行覆盖率和分支覆盖率不低于 90% 的门禁，排除 DTO、Entity、配置属性、应用入口和纯 MyBatis Mapper 接口。
- PostgreSQL 迁移验证：新增 Testcontainers PostgreSQL 测试，真实执行 Flyway，覆盖 `pgcrypto`、触发器、部分索引、`inet/jsonb/bytea`、标签上限和 append-only 日志。
- 当前账号上下文：新增 `CurrentUser`/`CurrentUserService`，每个受保护业务接口从数据库加载当前用户状态，保证 `DISABLED` 或 `DELETED` 旧 JWT 下一次请求失效。
- 分页响应：新增通用 `PageResponse<T>`，和前端 `PageData<T>` 对齐。
- 审计服务：新增 `AdminAuditService` 与 `ContactViewLogService`，所有后台写操作和联系方式 reveal 都经过统一日志入口。

## 5. 成员准入

认证模块新增 `send-verify-code`、`register` 和 `reapply`。

邮箱验证码只保存哈希、有效期和失败次数，使用 Caffeine 缓存，不落业务表。同一邮箱 1 分钟内最多发送 1 次、1 小时最多发送 5 次；验证码 6 位数字，5 分钟有效。测试适配器可以读取最近一次验证码以完成注册链路，生产接口不返回验证码。

邀请码只在传输时出现明文，数据库保存 HMAC-SHA256。注册服务在同一事务中校验邀请码、验证码、邮箱唯一性和密码强度；只有用户成功创建为 `PENDING` 后，邀请码 `used_count` 才增加。错误响应不区分邀请码不存在、过期、禁用或次数耗尽。

审核由后台执行。`PENDING`/`REJECTED` 可登录但没有成员内容能力；`DISABLED` 和 `DELETED` 不可登录，旧 JWT 访问业务接口返回 403。拒绝必须写用户可见原因，重提会把账号改回 `PENDING` 并递增 `reapply_count`。

## 6. 资料、同学录与联系方式

用户模块新增我的资料、资料更新、同学录列表、用户详情和联系方式 reveal。

我的资料返回当前用户完整资料和联系方式脱敏信息，不返回登录邮箱和密码哈希。资料更新使用白名单字段，用户只能更新自己的资料和展示开关。联系方式按需求实现 8 类：`WECHAT`、`QQ`、`PHONE`、`EMAIL`、`WEIBO`、`XIAOHONGSHU`、`DOUYIN`、`OTHER`；每类最多一条，和登录邮箱分离。

联系方式保存为应用层 AES-GCM 密文，并记录 `encryption_key_id`。列表和详情默认只返回 `maskedValue`，明文只通过 `POST /api/v1/users/{id}/contacts/reveal` 返回。Reveal 要求查看者和目标用户均为 `ACTIVE`，目标联系方式已开启展示，并写入 `contact_view_logs`。前端目前 `UpdateMyProfilePayload` 未携带联系方式，后端提供 `PUT /api/v1/users/me/contacts` 作为 P0 后端补充接口，同时保留现有 `PUT /users/me` 资料更新契约。

同学录只对 `ACTIVE` 用户开放，只返回 `ACTIVE + directory_visible = true` 的用户。关键字搜索先应用可见性过滤，再匹配昵称、允许展示的真实姓名、班级、当前城市和当前状态；隐藏真实姓名不参与搜索，避免侧推。

## 7. 蹭饭地图

`foodmap` 模块新增城市目录、选项、我的地图资料、城市聚合和城市成员列表。

城市目录由后端版本化种子提供，新增 `V2__seed_city_catalog.sql`，使用受控 `city_code`。`GET /api/v1/cities` 只返回启用城市。

我的地图资料每个用户最多一条。开启展示必须是 `ACTIVE` 用户，必须确认当前隐私文案版本。`CITY` 精度不得保存经纬度；`DISTRICT` 和 `PRECISE` 必须保存用户确认的经纬度。标签最多 5 个，留言最长 120 字，并拒绝明显联系方式模式。

城市聚合和成员列表都只返回满足以下条件的资料：资料所有者 `ACTIVE`、`visible = true`、`moderation_status = NORMAL`、`privacy_policy_version = 当前版本`、未软删除。城市聚合只到城市级，成员列表按隐私开关返回昵称、允许展示的真实姓名、头像授权信息、脱敏联系方式和地图字段。

## 8. 媒体授权

`media` 模块提供 `POST /api/v1/media` 和 `GET /api/v1/media/{id}/access-url`，并为头像替换提供用户模块入口 `POST /api/v1/users/me/avatar`。

上传只允许 `image/jpeg`、`image/png`、`image/webp`。后端使用文件头、Tika 和图片解码共同判断类型，校验大小、像素尺寸和 SHA-256，生成不含原文件名、姓名、邮箱和手机号的随机对象 Key。保存前用 Java 图片重编码去除 EXIF/GPS；处理失败拒绝上传，不保留半成品业务记录。

对象默认私有，数据库只保存 `bucket_name`、`object_key` 和元数据，不保存永久 URL。访问链接每次按权限即时生成，有效期不超过 5 分钟。头像只有 owner 开启 `show_avatar` 且调用方为 `ACTIVE` 时才可授权给其他成员；站点图按 `SITE_IMAGE` 规则授权。

## 9. 后台治理

`admin` 模块新增邀请码、用户审核、地图治理、媒体治理和审计日志查询。

所有后台接口要求当前账号为 `ACTIVE ADMIN`，普通用户返回 403。管理员可以创建/禁用邀请码，审核通过、拒绝、禁用、启用用户，隐藏/恢复地图资料，标记媒体删除。管理员不能替用户打开同学录展示、联系方式展示、头像展示或地图展示开关。

所有后台写操作通过 `AdminAuditService` 写入脱敏审计，记录操作者、目标类型、目标 ID、动作、原因摘要、时间和脱敏 metadata。审计日志不保存密码、邀请码原文、完整联系方式、登录邮箱、对象 Key 或短时 URL。

## 10. 测试策略

所有生产代码先写失败测试，再写实现。测试分四层：

- 纯单元测试：验证码、邀请码哈希、脱敏、联系方式加密、权限决策、地图隐私版本、标签校验、媒体 Key 生成。
- Service 测试：注册事务、审核状态流转、资料白名单、同学录过滤、地图更新、后台治理和审计。
- Repository/Testcontainers 测试：Flyway 迁移、PostgreSQL 约束、邀请码原子扣减、标签上限、append-only 日志。
- API 集成测试：认证、`ACTIVE` 权限、`PENDING/REJECTED/DISABLED` 阻断、DTO 字段白名单、分页响应和错误码。

默认测试命令 `mvn -f backend/pom.xml test` 必须生成 JaCoCo 报告；覆盖率门禁使用 `mvn -f backend/pom.xml test -Pcoverage-check` 执行，最终验收还要运行 `mvn -f backend/pom.xml package`。如果本地 Docker 不可用导致 Testcontainers 无法运行，要明确标记为未完成，不能声称覆盖率达成。

## 11. 子项目拆分

由于 P0 覆盖多个独立子系统，实施拆为以下计划，逐个用 subagent-driven 执行和复审：

1. 测试与质量底座：JaCoCo、PostgreSQL 容器迁移测试、当前账号状态校验、通用分页、测试 fixtures。
2. 成员准入：验证码、邀请码、注册、重提、审核/禁用/启用和能力计算。
3. 资料与同学录：我的资料、联系方式、脱敏/reveal、同学录列表和详情。
4. 蹭饭地图：城市种子、地图资料、聚合、成员列表和地图治理服务。
5. 媒体授权：上传校验、EXIF 清理、对象存储适配、短时访问链接和头像入口。
6. 后台治理：后台 API、审计日志、邀请码治理、用户治理、地图治理、媒体治理和审计查询。

每个子项目必须包含实现、测试、必要文档更新和一次 Maven 验证。子项目完成后再进入下一个，避免多个子代理并行写同一模块造成冲突。

## 12. 验收证据

最终完成时必须提供：

- 修改文件清单与每个文件作用。
- `mvn -f backend/pom.xml test` 通过并生成 JaCoCo 报告；`mvn -f backend/pom.xml test -Pcoverage-check` 通过，证明覆盖率超过 90%。
- `mvn -f backend/pom.xml package` 通过。
- 关键 API 契约测试证明登录邮箱、密码哈希、邀请码原文、验证码、联系方式明文、对象 Key 和短时 URL 不会出现在无权响应或日志字段中。
- 后台写操作和联系方式 reveal 的审计记录测试。
- 当前遗留问题与下一步建议，特别是前端 admin/media API 接入和前端联系方式 8 类类型补齐。
