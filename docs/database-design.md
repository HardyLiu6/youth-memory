# 青春档案馆数据库设计书

> 文档版本：v1.3
> 状态：长期数据库设计基线
> 对应需求文档：[requirements.md](requirements.md)
> 对应架构文档：[architecture.md](architecture.md)
> 数据库：PostgreSQL 16+

---

## 0. 文档目的

本文将 `requirements.md` 中的核心数据模型固化为 PostgreSQL 长期设计基线，统一团队在命名、类型、索引、约束、迁移、审计和隐私边界上的口径。产品规则以 `requirements.md` 为准；已经执行或将要执行的数据库结构以 `backend/src/main/resources/db/migration/` 中的 Flyway SQL 为可执行事实来源；本文负责解释设计目标、约束意图和演进规则。

本文是数据库设计，不替代 API 契约、DTO 白名单或后端 Service 权限判断。数据库负责结构完整性、唯一性、状态约束和必要的防呆；“谁能看到什么”仍由后端应用服务统一裁决，数据库视图和索引只作为降低遗漏风险的辅助边界。

### 0.1 事实来源与维护方式

| 内容 | 权威来源 | 本文职责 |
|---|---|---|
| 产品范围、隐私与验收行为 | [requirements.md](requirements.md) | 映射为表、字段、约束和查询原则，不改变产品语义 |
| 已落地表、列、索引、视图和触发器 | `backend/src/main/resources/db/migration/` | 解释当前迁移职责，并明确列出尚未落地的设计差异 |
| 模块与依赖边界 | [architecture.md](architecture.md) | 保持数据库职责不侵入前端渲染或后端授权边界 |
| 后续结构变更 | 新增 Flyway 版本迁移 | 先校准受影响的需求与设计，再新增迁移；不得改写已发布迁移 |

P0 的稳定结构边界是 12 张业务表，业务主键统一使用 UUID。`city_code`、`district_code`、`user_id`、`(profile_id, tag)` 等只作为受控业务键或唯一键，不替代 UUID 主键。P1 回忆墙开始时才新增 `memories` 表并扩展相关枚举；当前迁移中不存在该表。

---

## 1. 设计原则

| # | 原则 | 落地方式 |
|---|---|---|
| 1 | 隐私优先 | 登录邮箱、联系方式、对象 Key、短时访问链接均不进入对外 DTO；可见性由后端白名单和统一查询边界保证 |
| 2 | 主键统一 UUID | 业务表主键统一 `id uuid DEFAULT gen_random_uuid()`；城市编码等业务标识使用唯一约束 |
| 3 | 软删除优先 | 普通业务删除先写 `deleted_at`；账号删除同时写 `account_status = 'DELETED'` |
| 4 | 状态可追溯 | 审核、禁用、隐藏、删除请求等状态变更记录操作者、时间和脱敏原因 |
| 5 | 审计不泄密 | 管理员业务审计只存语义；底层变更审计必须剔除敏感字段，不记录原始 SQL |
| 6 | 版本化迁移 | 结构变更只通过 Flyway 版本迁移提交，已发布迁移不可改 |
| 7 | DTO 与实体分离 | 数据库表承载持久化，不直接序列化给前端 |
| 8 | 枚举后端统一校验 | 数据库以受长度约束的字符串列（当前为 `varchar(N)`）配合 `CHECK` 防呆，后端枚举和前端字面量类型保持同步 |
| 9 | 时区统一 | 所有业务时间字段使用 `timestamptz`；前端按用户时区展示 |

> UUID 生成使用 PostgreSQL `pgcrypto` 的 `gen_random_uuid()`。如未来目标数据库原生支持 UUIDv7 或引入稳定扩展，可单独评估索引局部性收益并通过新增迁移切换，不在 P0 绑定未验证扩展。

---

## 2. 命名规范

### 2.1 标识符

| 对象 | 规则 | 示例 |
|---|---|---|
| 表名 | 小写蛇形，使用复数或稳定领域名 | `users`、`food_map_profiles` |
| 字段名 | 小写蛇形，禁用数据库保留字 | `email_normalized`、`created_at` |
| 主键 | 统一 `id`，类型 `uuid` | `id uuid PRIMARY KEY` |
| 外键 | `<目标语义>_id` 或受控业务键 | `user_id`、`city_code` |
| 唯一索引 | `uk_<表>_<字段>` | `uk_users_email_normalized` |
| 普通索引 | `idx_<表>_<字段>` | `idx_food_map_profiles_city` |
| CHECK 约束 | `ck_<表>_<字段>` | `ck_users_account_status` |
| 外键约束 | `fk_<表>_<目标>` | `fk_users_current_city` |
| 触发器 | `trg_<表>_<动作>` | `trg_users_updated_at` |

### 2.2 SQL 风格

1. SQL 关键字大写，标识符小写。
2. 禁止使用双引号保留大小写。
3. 版本化迁移脚本中的业务表、索引和约束默认不使用 `CREATE ... IF NOT EXISTS` 掩盖漂移；`CREATE EXTENSION IF NOT EXISTS` 等环境级对象可作为例外，但必须在迁移注释中说明原因。
4. 禁止在注释、约束名或索引名中记录真实成员信息、邀请码原文、联系方式或对象访问链接。

---

## 3. 通用列规范

### 3.1 基础审计列

除纯追加日志表和极少数只读种子表外，业务表默认包含以下列：

| 列名 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `id` | `uuid` | `gen_random_uuid()` | 主键 |
| `created_at` | `timestamptz` | `current_timestamp` | 创建时间，不可变 |
| `updated_at` | `timestamptz` | `current_timestamp` | 更新时间，由触发器维护 |
| `created_by` | `uuid` | `NULL` | 创建者；系统操作为 `NULL` |
| `updated_by` | `uuid` | `NULL` | 最后修改者 |
| `deleted_at` | `timestamptz` | `NULL` | 软删除标记 |
| `version` | `int` | `0` | 乐观锁版本 |

例外：

| 表 | 例外原因 |
|---|---|
| `admin_audit_logs` | 只追加，不允许更新和软删除，只保留 `created_at` |
| `contact_view_logs` | 联系方式查看审计日志，只追加，不允许更新和软删除，只保留 `created_at` |
| `audit.logged_actions` | 安全取证日志，只追加，不作为业务表 |

只追加日志表仍必须包含不可为空、默认 `current_timestamp` 的 `created_at`；它们只是例外地不包含 `updated_at`、`deleted_at`、乐观锁版本和更新触发器，不是时间审计的例外。当前 V1 通过触发器阻断 `admin_audit_logs`、`contact_view_logs` 的 UPDATE/DELETE；运行角色的 `GRANT` / `REVOKE` 收紧尚未通过迁移落地。

### 3.2 通用触发器

`updated_at` 和 `version` 由数据库触发器维护，避免应用层遗漏。当前 `V3__preserve_explicit_updated_at.sql` 允许应用在需要稳定排序时间语义时显式提供新的 `updated_at`；若应用未改变该值，数据库回退为当前时间。`version` 始终递增：

```sql
CREATE OR REPLACE FUNCTION trg_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
        NEW.updated_at = current_timestamp;
    END IF;
    NEW.version = OLD.version + 1;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

仅给包含 `updated_at` 和 `version` 的表挂载该触发器。只追加日志表不挂载。

---

## 4. 枚举与状态设计

### 4.1 实现方式

P0 使用受长度约束的字符串列（当前为 `varchar(16)` 或 `varchar(32)`）配合 `CHECK` 约束，不使用 PostgreSQL 原生 `enum`。原因：

1. P1 扩展回忆墙时需要替换 CHECK 约束即可，不必迁移原生 enum 类型；
2. 前端 TypeScript 字面量类型、后端 Java 枚举和数据库 CHECK 可一一对应；
3. 删除或重命名枚举值时回滚路径更清晰。

### 4.2 P0 枚举清单

| 列 | 当前类型 | P0 取值 |
|---|---|---|
| `users.role` | `varchar(16)` | `USER`、`ADMIN` |
| `users.account_status` | `varchar(16)` | `PENDING`、`ACTIVE`、`REJECTED`、`DISABLED`、`DELETED` |
| `users.current_status` | `varchar(32)` | `WORKING`、`POSTGRADUATE`、`POSTGRADUATE_PREP`、`OVERSEAS`、`FREELANCE`、`JOB_SEEKING`、`OTHER` |
| `users.disabled_previous_status`（V2） | `varchar(16)` | `PENDING`、`ACTIVE`、`REJECTED` |
| `user_contacts.contact_type` | `varchar(32)` | `WECHAT`、`QQ`、`PHONE`、`EMAIL`、`WEIBO`、`XIAOHONGSHU`、`DOUYIN`、`OTHER` |
| `contact_view_logs.contact_type` | `varchar(32)` | `WECHAT`、`QQ`、`PHONE`、`EMAIL`、`WEIBO`、`XIAOHONGSHU`、`DOUYIN`、`OTHER` |
| `food_map_profiles.location_precision` | `varchar(16)` | `CITY`、`DISTRICT`、`PRECISE` |
| `food_map_profiles.availability_status` | `varchar(32)` | `OPEN_TO_MEET`、`LIMITED_AVAILABILITY`、`PASSING_BY` |
| `food_map_profile_tags.tag` | `varchar(32)` | `COFFEE`、`MILK_TEA`、`HOT_POT`、`BBQ`、`CANTEEN_MEMORY`、`CITY_WALK`、`WEEKEND_MEAL`、`OTHER` |
| `food_map_profiles.moderation_status` | `varchar(16)` | `NORMAL`、`HIDDEN` |
| `media_assets.purpose` | `varchar(32)` | `AVATAR`、`SITE_IMAGE`、`PROFILE_CARD_BACKGROUND` |
| `media_assets.status` | `varchar(32)` | `TEMPORARY`、`ACTIVE`、`PENDING_DELETE`、`DELETED` |
| `admin_audit_logs.target_type` | `varchar(32)` | `USER`、`FOOD_MAP_PROFILE`、`INVITE_CODE`、`MEDIA_ASSET` |
| `admin_audit_logs.action` | `varchar(32)` | `APPROVE`、`REJECT`、`DISABLE`、`ENABLE`、`HIDE`、`RESTORE`、`INVITE_CREATE`、`INVITE_DISABLE`、`DELETE_REQUEST`、`MEDIA_DELETE` |
| `member_activity_events.activity_type`（V5） | `varchar(48)` | `PROFILE_PUBLISHED`、`PROFILE_UPDATED`、`PROFILE_VISIBILITY_UPDATED`、`CONTACTS_UPDATED`、`AVATAR_UPDATED`、`FOOD_MAP_JOINED`、`FOOD_MAP_STATUS_CHANGED`、`FOOD_MAP_UPDATED` |
| `member_activity_events.visibility_scope`（V5） | `varchar(24)` | `DIRECTORY`、`FOOD_MAP`、`ANY_MEMBER_SURFACE` |

`invite_codes.hash_algorithm` 同样是 `varchar(32) + CHECK`，但当前只允许常量 `HMAC_SHA256`，不作为可切换的业务枚举使用。

P1 回忆墙开始时，通过新增迁移把 `MEMORY_IMAGE`、`MEMORY`、回忆标签和回忆状态加入对应 CHECK 约束，同时新增 `memories` 表。P0 不在接口或数据库约束中接受未实现业务枚举。

### 4.3 P0 数据职责映射

| 业务域 | 持久化边界 | 不应新增的旁路结构 |
|---|---|---|
| 认证与审核 | `users` 保存账号、审核与基本资料；`invite_codes` 保存邀请码哈希和使用状态；短时邮箱验证码不进入业务表 | 不建立独立 dashboard 或审核快照表来复制权威状态 |
| 资料与同学录 | `users` 保存展示开关和个人资料，`user_card_styles` 保存服务端名片样式与背景绑定，`user_contacts` 保存逐类加密联系方式，`media_assets` 保存头像/背景引用元数据 | 登录邮箱不得复制为公开联系方式；视图和 DTO 不得绕过展示开关或名片开关 |
| 蹭饭地图 | `city_catalog` 与 V6 `district_catalog` 提供受控行政区划；`food_map_profiles` 保存三档精度、区县外键、展示与治理状态；`food_map_profile_tags` 保存最多 5 个标签 | 不把成员坐标用于城市聚合；不把自由输入城市名或区县名作为关联键 |
| 联系方式明文查看 | `contact_view_logs` 只追加记录查看者、目标、类型、来源和时间 | 不记录联系方式明文或密文 |
| 后台治理 | `admin_audit_logs` 只追加记录脱敏操作语义 | 不复制密码、邀请码原文、完整联系方式、对象 Key 或短时 URL |
| 成员动态 | `member_activity_events` 只保存受控类型、成员、公开表面范围、创建时间和永久抑制时间；读取时联合当前权威资料判断可见性 | 不保存自由文本、登录邮箱、联系方式值、留言、坐标、位置详情或公开资料快照，不从生产历史推断回填 |
| 本地设备偏好与后续能力 | 主题、减少动效等设备偏好不要求 P0 服务端表；通知、TOTP、设备列表、首页 CMS 和回忆墙按需求阶段新增迁移 | 不为 P1/P2 提前创建空表或未启用枚举 |

### 4.4 P0 / 后续迁移边界

P0 只落以下 12 张业务表：`users`、`user_card_styles`、`user_contacts`、`city_catalog`、`district_catalog`、`food_map_profiles`、`food_map_profile_tags`、`media_assets`、`invite_codes`、`admin_audit_logs`、`contact_view_logs`、`member_activity_events`。

P0 不落库：系统设置本地草稿、通知、TOTP、设备列表、动态首页 CMS、回忆墙 `memories` 表、回忆墙图片用途 `MEMORY_IMAGE`、回忆墙后台治理目标 `MEMORY`。这些能力如进入 P1/P2，必须通过新增 Flyway 迁移扩展表、CHECK 约束、前后端类型和测试，不能提前创建。

`city_code` 在 P0 是受控业务键，不是主键，当前统一使用后端城市目录提供的六位编码。前端地址级联可以兼容读取 `shanghai`、`beijing` 等历史 slug 和旧直辖市省级 adcode，但只向业务 API 提交受控规范城市码；`province_adcode`、`city_adcode` 仍分别保存行政区划层级编码。

---

## 5. P0 表结构设计

### 5.1 `city_catalog` - 城市目录

城市目录是受控基础数据。业务接口和外键使用 `city_code`，但表主键仍使用 UUID，满足项目统一主键约定。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 城市目录内部 ID |
| `city_code` | `varchar(12)` | NOT NULL UNIQUE | 高德行政区划编码，业务稳定键；被业务表外键引用，不随软删除复用 |
| `city_name` | `varchar(64)` | NOT NULL | 城市名 |
| `province_name` | `varchar(64)` | NOT NULL | 省份名 |
| `province_adcode` | `varchar(12)` | NOT NULL | 省级高德 adcode，用于前端地址级联和地图钻取 |
| `city_adcode` | `varchar(12)` | NOT NULL | 市级高德 adcode；P0 可与 `city_code` 同值，后续统一编码时以此为准 |
| `longitude` | `numeric(10,6)` | NOT NULL | 城市中心经度 |
| `latitude` | `numeric(10,6)` | NOT NULL | 城市中心纬度 |
| `enabled` | `boolean` | NOT NULL DEFAULT `true` | 是否启用 |
| `catalog_version` | `int` | NOT NULL DEFAULT `1` | 城市目录版本 |
| 通用列 | - | - | 使用基础审计列；种子导入时 `created_by` 可为 `NULL` |

**索引：**

```sql
CREATE UNIQUE INDEX uk_city_catalog_name_province
    ON city_catalog(city_name, province_name)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_city_catalog_enabled_name
    ON city_catalog(city_name, province_name)
    WHERE deleted_at IS NULL AND enabled = true;
```

**约束：**

- `CONSTRAINT uk_city_catalog_city_code UNIQUE (city_code)`
- `CHECK length(province_adcode) > 0`
- `CHECK length(city_adcode) > 0`
- `CHECK longitude BETWEEN 73 AND 136`
- `CHECK latitude BETWEEN 3 AND 54`
- `CHECK catalog_version >= 1`

城市下线时只写 `enabled = false`。已有用户资料保留原 `city_code`，下次编辑时提示重新选择，不得静默改写为其他城市。

#### 5.1.1 `district_catalog` - 区县目录（V6）

V6 新增受控区县目录，使用唯一六位 `district_code` 作为业务键，并以 `city_code` 外键关联所属城市。`enabled = false` 的区县保留历史数据但不得用于新的非 `CITY` 地图资料，也不得让已有非 `CITY` 资料继续进入公开地图或成员动态投影。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 区县目录内部 ID |
| `district_code` | `varchar(6)` | NOT NULL UNIQUE，六位数字 CHECK | 区县业务键，供 API 与地图资料外键使用 |
| `city_code` | `varchar(12)` | NOT NULL FK `city_catalog(city_code)` | 所属受控城市 |
| `district_name` | `varchar(64)` | NOT NULL | 用于生成 `DISTRICT` 公开文本的受控名称 |
| `enabled` | `boolean` | NOT NULL DEFAULT `true` | 是否可被选择和公开投影 |
| `created_at`、`updated_at` | `timestamptz` | NOT NULL | 更新时间由 V6 触发器维护 |

`food_map_profiles.district_code` 是 V6 新增的可空外键，引用 `district_catalog(district_code)`，另有六位数字 CHECK 与 `idx_food_map_profiles_district_code`；`district_catalog` 本身使用六位 CHECK、唯一键、`(city_code, district_code)` 查询索引和 `city_code` 外键。`CITY` 保持为空，`DISTRICT` 和 `PRECISE` 必须在应用层同时校验区县启用且与资料 `city_code` 同属一城。数据库外键只保证编码存在，公开读取仍须重校验目录当前状态与同城归属。

V6 不根据旧 `location_text` 猜测区县：迁移将 `district_code IS NULL` 的历史非 `CITY` 可见资料统一关闭展示，并保留内部坐标，直到用户从受控目录重新选择并确认。该关闭规则与公开查询对“启用、同城、非空区县”的再次校验共同形成 legacy visibility closure。

### 5.2 `users` - 用户主表

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 用户 ID |
| `real_name` | `varchar(64)` | NOT NULL | 审核用真实姓名，默认不展示 |
| `nickname` | `varchar(64)` | NULL | 展示昵称 |
| `email_normalized` | `varchar(255)` | NOT NULL | 规范化小写登录邮箱，永不对外返回 |
| `password_hash` | `varchar(255)` | NOT NULL | BCrypt 或 Argon2id 哈希 |
| `role` | `varchar(16)` | NOT NULL DEFAULT `'USER'` | `USER` / `ADMIN` |
| `account_status` | `varchar(16)` | NOT NULL DEFAULT `'PENDING'` | 账号状态 |
| `class_name` | `varchar(64)` | NULL | 班级 |
| `major` | `varchar(64)` | NULL | 专业 |
| `graduation_year` | `smallint` | NULL | 毕业年份；认证/重审 UI 已有字段，用于同学录按届筛选 |
| `current_city_code` | `varchar(12)` | NULL FK `city_catalog(city_code)` | 当前城市，与地图城市可不同 |
| `current_status` | `varchar(32)` | NULL | 当前状态 |
| `bio` | `varchar(200)` | NULL | 一句话介绍 |
| `avatar_asset_id` | `uuid` | NULL FK `media_assets(id)` | 当前头像资源，建表后补外键 |
| `directory_visible` | `boolean` | NOT NULL DEFAULT `false` | 同学录展示开关 |
| `show_real_name` | `boolean` | NOT NULL DEFAULT `false` | 真实姓名展示开关 |
| `show_avatar` | `boolean` | NOT NULL DEFAULT `false` | 头像展示开关 |
| `rejection_reason` | `varchar(200)` | NULL | 拒绝原因摘要 |
| `approved_at` | `timestamptz` | NULL | 审核通过时间 |
| `approved_by` | `uuid` | NULL FK `users(id)` | 审核管理员 |
| `disabled_at` | `timestamptz` | NULL | 禁用时间 |
| `disabled_by` | `uuid` | NULL FK `users(id)` | 禁用操作者 |
| `disabled_previous_status` | `varchar(16)` | NULL | 禁用前的 `PENDING` / `ACTIVE` / `REJECTED` 状态；启用时必须恢复该状态，不能借由禁用绕过审核 |
| `deletion_requested_at` | `timestamptz` | NULL | 删除请求时间 |
| `reapply_count` | `int` | NOT NULL DEFAULT `0` | 重新提交次数 |
| 通用列 | - | - | 基础审计列 |

`users.avatar_asset_id` 与 `media_assets.owner_id` 形成引用环。迁移时先创建 `users`（不含头像外键）、再创建 `media_assets`，最后 `ALTER TABLE users ADD CONSTRAINT fk_users_avatar_asset ... DEFERRABLE INITIALLY IMMEDIATE`。

**索引：**

```sql
CREATE UNIQUE INDEX uk_users_email_normalized
    ON users(email_normalized)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_users_account_status
    ON users(account_status)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_users_directory_visible
    ON users(account_status, directory_visible, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_users_current_city
    ON users(current_city_code)
    WHERE deleted_at IS NULL AND account_status = 'ACTIVE';

CREATE INDEX idx_users_graduation_year
    ON users(graduation_year)
    WHERE deleted_at IS NULL AND account_status = 'ACTIVE';

CREATE INDEX idx_users_class_name
    ON users(class_name)
    WHERE deleted_at IS NULL AND account_status = 'ACTIVE';
```

**约束：**

- `CHECK role IN ('USER', 'ADMIN')`
- `CHECK account_status IN ('PENDING', 'ACTIVE', 'REJECTED', 'DISABLED', 'DELETED')`
- `CHECK current_status IS NULL OR current_status IN ('WORKING', 'POSTGRADUATE', 'POSTGRADUATE_PREP', 'OVERSEAS', 'FREELANCE', 'JOB_SEEKING', 'OTHER')`
- `CHECK email_normalized = lower(email_normalized) AND length(email_normalized) > 0`
- `CHECK length(password_hash) > 0`
- `CHECK reapply_count >= 0`
- `CHECK graduation_year IS NULL OR (graduation_year BETWEEN 1990 AND 2100)`
- `CHECK account_status <> 'REJECTED' OR rejection_reason IS NOT NULL`
- `CHECK account_status <> 'DELETED' OR deletion_requested_at IS NOT NULL`
- `CHECK (account_status = 'DISABLED' AND disabled_previous_status IS NOT NULL AND disabled_previous_status IN ('PENDING', 'ACTIVE', 'REJECTED')) OR (account_status <> 'DISABLED' AND disabled_previous_status IS NULL)`

删除请求不立即释放登录邮箱唯一占用。只有完成项目隐私流程、必要字段匿名化或物理擦除后，才能让同一邮箱重新注册。

账号从 `PENDING`、`ACTIVE` 或 `REJECTED` 禁用时，应用层必须在同一条件更新中保存 `disabled_previous_status`；启用时仅恢复该值并清空禁用字段。数据库组合约束保证 `DISABLED` 必须携带合法前态，非 `DISABLED` 必须清空前态。管理员不能将待审核或已拒绝账号通过“禁用再启用”变为 `ACTIVE`。

### 5.2.1 `user_card_styles` - 服务端名片样式（V7）

V7 新增该表，使名片样式、展示开关和自定义背景绑定成为用户域的唯一权威来源。读取不存在的记录时由应用层返回默认值，不为读取写入空行。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 名片样式 ID |
| `user_id` | `uuid` | NOT NULL、UNIQUE、FK `users(id)` | 一位用户至多一条样式 |
| `background` | `varchar(16)` | NOT NULL、受控 CHECK | 七种背景，含 `CUSTOM` |
| `background_asset_id` | `uuid` | NULL FK `media_assets(id)` | 仅 `CUSTOM` 可绑定 |
| `accent` | `varchar(16)` | NOT NULL、受控 CHECK | `DEFAULT` / `FILM` / `BLUE` / `GREEN` |
| `avatar_shape` | `varchar(16)` | NOT NULL、受控 CHECK | `CIRCLE` / `SQUIRCLE` |
| 七个 `show_*` 列 | `boolean` | NOT NULL | 头像、真实姓名徽标、简介、城市、毕业年份、班级、当前状态 |
| 通用列及 `version` | - | NOT NULL / 软删除 | 审计、更新时间触发器、物理删除阻断与乐观并发控制 |

`background` 有六种内置值和 `CUSTOM`（共七种背景）：`GRAIN`、`FILMSTRIP`、`CONTOUR`、`BLUEPRINT`、`CAMPUS`、`WARM`、`CUSTOM`；且 `(background='CUSTOM')` 与 `background_asset_id IS NOT NULL` 必须同时成立，内置背景必须没有资源绑定。名片开关只可收窄资料 DTO 已经允许的字段。背景媒体撤权/回收按以下边界执行：替换、切回内置背景、账号删除和管理员媒体治理会先解绑，并将原 `ACTIVE` 资源转为 `PENDING_DELETE`，在清理后为 `DELETED`，任何人均不能再取链；同学录目录关闭不解绑、不回收，只令非所有者公开授权失效，仍为 `ACTIVE` 的所有者可访问；账号禁用同样不解绑、不回收，但账号状态会同时拒绝公开查看者与所有者的访问请求。

### 5.3 `user_contacts` - 联系方式

联系方式与登录邮箱分离。公开联系邮箱必须由用户单独填写，不能默认复制 `users.email_normalized`。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 联系方式 ID |
| `user_id` | `uuid` | NOT NULL FK `users(id)` | 所属用户 |
| `contact_type` | `varchar(32)` | NOT NULL | `WECHAT` / `QQ` / `PHONE` / `EMAIL` / `WEIBO` / `XIAOHONGSHU` / `DOUYIN` / `OTHER` |
| `encrypted_value` | `bytea` | NOT NULL | 应用层 AES-256-GCM 加密结果 |
| `encryption_key_id` | `varchar(64)` | NOT NULL | 密钥版本 |
| `visible_to_active_users` | `boolean` | NOT NULL DEFAULT `false` | 用户主动开启后才可返回 |
| 通用列 | - | - | 基础审计列 |

**索引：**

```sql
CREATE UNIQUE INDEX uk_user_contacts_user_type
    ON user_contacts(user_id, contact_type)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_user_contacts_user
    ON user_contacts(user_id)
    WHERE deleted_at IS NULL;
```

**约束：**

- `CHECK contact_type IN ('WECHAT', 'QQ', 'PHONE', 'EMAIL', 'WEIBO', 'XIAOHONGSHU', 'DOUYIN', 'OTHER')`
- `CHECK length(encrypted_value) > 0`
- `CHECK length(encryption_key_id) > 0`

密钥只来自运行环境或密钥管理系统。密钥丢失时不得把用户重新输入前的联系方式写入日志或异常响应。

### 5.4 `food_map_profiles` - 蹭饭地图资料

每个用户最多一条地图资料。是否展示由用户 `visible`、管理员 `moderation_status`、账号状态和当前隐私文案版本共同决定。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 地图资料 ID |
| `user_id` | `uuid` | NOT NULL FK `users(id)` | 所属用户；有效资料由部分唯一索引保证一对一 |
| `city_code` | `varchar(12)` | NOT NULL FK `city_catalog(city_code)` | 用户选择的城市 |
| `district_code` | `varchar(6)` | NULL FK `district_catalog(district_code)` | V6 受控区县编码；`CITY` 为空，非 `CITY` 由应用层校验启用且归属所选城市 |
| `location_precision` | `varchar(16)` | NOT NULL DEFAULT `'CITY'` | 位置精度：`CITY` / `DISTRICT` / `PRECISE`，默认城市级 |
| `location_lat` | `decimal(10,7)` | NULL | 标记点纬度，`CITY` 时必须为空，`DISTRICT` / `PRECISE` 时有值 |
| `location_lng` | `decimal(10,7)` | NULL | 标记点经度，`CITY` 时必须为空，`DISTRICT` / `PRECISE` 时有值 |
| `location_text` | `varchar(128)` | NULL | 服务端按受控城市/区县和可选标记点名称生成的公开文本；客户端请求不能裁决该值 |
| `availability_status` | `varchar(32)` | NOT NULL | 三态可约状态 |
| `message` | `varchar(120)` | NULL | 留言，禁含联系方式和精确地址 |
| `visible` | `boolean` | NOT NULL DEFAULT `false` | 用户展示开关 |
| `moderation_status` | `varchar(16)` | NOT NULL DEFAULT `'NORMAL'` | 管理员治理状态 |
| `hidden_at` | `timestamptz` | NULL | 管理员隐藏时间 |
| `hidden_by` | `uuid` | NULL FK `users(id)` | 隐藏操作者 |
| `privacy_policy_version` | `varchar(32)` | NULL | 用户确认的隐私文案版本；按前端类型和 options API 使用字符串 |
| `privacy_confirmed_at` | `timestamptz` | NULL | 隐私确认时间 |
| 通用列 | - | - | `updated_at` 即卡片资料更新时间 |

**索引：**

```sql
CREATE UNIQUE INDEX uk_food_map_profiles_user
    ON food_map_profiles(user_id)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_food_map_profiles_city_visible
    ON food_map_profiles(city_code)
    INCLUDE (availability_status, updated_at, id)
    WHERE deleted_at IS NULL
      AND visible = true
      AND moderation_status = 'NORMAL';

CREATE INDEX idx_food_map_profiles_status_city_visible
    ON food_map_profiles(availability_status, city_code)
    WHERE deleted_at IS NULL
      AND visible = true
      AND moderation_status = 'NORMAL';

CREATE INDEX idx_food_map_profiles_city_members
    ON food_map_profiles(city_code, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL
      AND visible = true
      AND moderation_status = 'NORMAL';

CREATE INDEX idx_food_map_profiles_moderation
    ON food_map_profiles(moderation_status, updated_at DESC)
    WHERE deleted_at IS NULL;
```

**约束：**

- `CHECK availability_status IN ('OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY')`
- `CHECK location_precision IN ('CITY', 'DISTRICT', 'PRECISE')`
- `CHECK moderation_status IN ('NORMAL', 'HIDDEN')`
- `CHECK message IS NULL OR length(message) <= 120`
- `CHECK (location_precision = 'CITY' AND location_lat IS NULL AND location_lng IS NULL) OR (location_precision IN ('DISTRICT', 'PRECISE') AND location_lat IS NOT NULL AND location_lng IS NOT NULL)`（城市级不得保留经纬度；区级和精确标记点必须有用户确认的坐标）
- `CHECK location_lat IS NULL OR (location_lat BETWEEN 3 AND 54)`
- `CHECK location_lng IS NULL OR (location_lng BETWEEN 73 AND 136)`
- `CHECK visible = false OR (privacy_policy_version IS NOT NULL AND privacy_confirmed_at IS NOT NULL)`
- `CHECK moderation_status <> 'HIDDEN' OR hidden_at IS NOT NULL`
- `CHECK privacy_policy_version IS NULL OR length(privacy_policy_version) > 0`

当前隐私文案版本由后端配置或轻量配置表提供。查询城市聚合和成员列表时必须额外判断 `privacy_policy_version = 当前版本`；数据库 CHECK 只能保证“开启时曾确认过”，不能替代版本比较。

三档精度的落库能力不等于完整隐私链路已经闭合：

- `DISTRICT` 的用户确认坐标按需求只供内部保存，不能进入成员响应、聚合或地图点层；V6 的 `district_code` 外键与后端目录校验共同保证公开文本由受控区县生成。目录当前是否启用、区县与资料城市是否匹配仍属于读取时的应用授权裁决，不能仅由外键替代。
- `PRECISE` 的坐标列、精度枚举和配对约束由数据库承载；选中城市后的成员点层属于后端返回过滤与前端 `MapRenderer` 的职责，当前已实现但不会反向改变数据库授权边界。视觉夹具或渲染器测试不能证明真实查询已正确过滤。

### 5.5 `food_map_profile_tags` - 地图资料标签

标签使用关联表，不使用数组字段，便于约束、筛选和后续扩展。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 标签记录 ID |
| `profile_id` | `uuid` | NOT NULL FK `food_map_profiles(id)` | 地图资料 |
| `tag` | `varchar(32)` | NOT NULL | 预设标签 |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `current_timestamp` | 创建时间 |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT `current_timestamp` | 更新时间，由触发器维护 |
| `created_by` | `uuid` | NULL | 创建者；系统操作为 `NULL` |
| `updated_by` | `uuid` | NULL | 最后修改者 |
| `deleted_at` | `timestamptz` | NULL | 软删除标记 |
| `version` | `int` | NOT NULL DEFAULT `0` | 乐观锁版本 |

**索引：**

```sql
CREATE UNIQUE INDEX uk_food_map_profile_tags_profile_tag
    ON food_map_profile_tags(profile_id, tag)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_food_map_profile_tags_tag_profile
    ON food_map_profile_tags(tag, profile_id)
    WHERE deleted_at IS NULL;
```

**约束：**

- `CHECK tag IN ('COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER')`
- 每条地图资料最多 5 个有效标签，由应用层事务校验，并用触发器在数据库层二次防护；不能写成普通 CHECK，因为 CHECK 无法统计同表多行。

### 5.6 `media_assets` - 媒体资源

数据库只保存私有对象定位和元数据，不保存永久公开 URL。短时访问链接由后端按请求授权即时生成，有效期不得超过 5 分钟。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 资源 ID |
| `owner_id` | `uuid` | NOT NULL FK `users(id)` | 上传者 |
| `bucket_name` | `varchar(64)` | NOT NULL | MinIO Bucket |
| `object_key` | `varchar(512)` | NOT NULL | 随机化对象 Key |
| `content_type` | `varchar(64)` | NOT NULL | 服务端识别的 MIME |
| `size_bytes` | `bigint` | NOT NULL | 文件大小 |
| `width` | `int` | NULL | 像素宽 |
| `height` | `int` | NULL | 像素高 |
| `sha256` | `char(64)` | NOT NULL | 内容指纹 |
| `purpose` | `varchar(32)` | NOT NULL | `AVATAR` / `SITE_IMAGE` / `PROFILE_CARD_BACKGROUND` |
| `status` | `varchar(32)` | NOT NULL DEFAULT `'TEMPORARY'` | 生命周期状态 |
| 通用列 | - | - | `deleted_at` 标记数据库侧不可用，不等于对象已物理删除 |

**索引：**

```sql
CREATE UNIQUE INDEX uk_media_assets_bucket_object
    ON media_assets(bucket_name, object_key)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_media_assets_owner_purpose
    ON media_assets(owner_id, purpose)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_media_assets_sha256
    ON media_assets(sha256)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_media_assets_cleanup
    ON media_assets(status, updated_at)
    WHERE deleted_at IS NULL
      AND status IN ('TEMPORARY', 'PENDING_DELETE');
```

**约束：**

- `CHECK purpose IN ('AVATAR', 'SITE_IMAGE', 'PROFILE_CARD_BACKGROUND')`
- `CHECK status IN ('TEMPORARY', 'ACTIVE', 'PENDING_DELETE', 'DELETED')`
- `CHECK size_bytes > 0`
- `CHECK width IS NULL OR width > 0`
- `CHECK height IS NULL OR height > 0`
- `CHECK content_type IN ('image/jpeg', 'image/png', 'image/webp')`
- `CHECK sha256 ~ '^[0-9a-f]{64}$'`

对象 Key 不得包含真实姓名、邮箱、手机号或原文件名。该规则由应用层生成随机 Key，并在保存前做字符串校验；数据库 CHECK 不负责复杂文本脱敏。

### 5.7 `invite_codes` - 邀请码

邀请码原文只在创建时显示一次。数据库只存可索引的确定性哈希，不存明文。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 邀请码 ID |
| `code_hash` | `char(64)` | NOT NULL | HMAC-SHA256 结果 |
| `hash_algorithm` | `varchar(32)` | NOT NULL DEFAULT `'HMAC_SHA256'` | 哈希算法 |
| `max_uses` | `int` | NOT NULL DEFAULT `1` | 次数上限 |
| `used_count` | `int` | NOT NULL DEFAULT `0` | 已用次数 |
| `expires_at` | `timestamptz` | NULL | 过期时间 |
| `disabled` | `boolean` | NOT NULL DEFAULT `false` | 禁用状态 |
| `disabled_at` | `timestamptz` | NULL | 禁用时间 |
| `disabled_by` | `uuid` | NULL FK `users(id)` | 禁用管理员 |
| `note` | `varchar(128)` | NULL | 内部备注，不含邀请码原文 |
| 通用列 | - | - | `created_by` 必须是管理员用户 |

**索引：**

```sql
CREATE UNIQUE INDEX uk_invite_codes_hash
    ON invite_codes(code_hash)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_invite_codes_creator
    ON invite_codes(created_by)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_invite_codes_active
    ON invite_codes(disabled, expires_at)
    WHERE deleted_at IS NULL;
```

**约束：**

- `CHECK hash_algorithm = 'HMAC_SHA256'`
- `CHECK code_hash ~ '^[0-9a-f]{64}$'`
- `CHECK max_uses >= 1`
- `CHECK used_count >= 0 AND used_count <= max_uses`
- `CHECK disabled = false OR disabled_at IS NOT NULL`

注册时使用事务内行锁或条件更新完成原子扣减：

```sql
UPDATE invite_codes
SET used_count = used_count + 1
WHERE id = :id
  AND deleted_at IS NULL
  AND disabled = false
  AND (expires_at IS NULL OR expires_at > current_timestamp)
  AND used_count < max_uses;
```

只有用户创建成功并进入 `PENDING` 后，才提交邀请码次数增加。注册失败必须回滚，不消耗次数。

### 5.8 `admin_audit_logs` - 管理员业务审计日志

该表记录管理员操作语义，便于后台追溯。它不是通用变更日志，不存完整数据镜像。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 日志 ID |
| `actor_id` | `uuid` | NOT NULL FK `users(id)` | 操作管理员 |
| `actor_ip` | `inet` | NULL | 脱敏后的来源 IP 或网段 |
| `target_type` | `varchar(32)` | NOT NULL | 目标类型 |
| `target_id` | `uuid` | NOT NULL | 目标对象 UUID |
| `action` | `varchar(32)` | NOT NULL | 操作 |
| `reason_summary` | `varchar(200)` | NULL | 理由摘要 |
| `metadata` | `jsonb` | NULL | 脱敏上下文 |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `current_timestamp` | 操作时间 |

**索引：**

```sql
CREATE INDEX idx_admin_audit_logs_actor
    ON admin_audit_logs(actor_id, created_at DESC);

CREATE INDEX idx_admin_audit_logs_target
    ON admin_audit_logs(target_type, target_id, created_at DESC);

CREATE INDEX idx_admin_audit_logs_action
    ON admin_audit_logs(action, created_at DESC);
```

**约束：**

- `CHECK target_type IN ('USER', 'FOOD_MAP_PROFILE', 'INVITE_CODE', 'MEDIA_ASSET')`
- `CHECK action IN ('APPROVE', 'REJECT', 'DISABLE', 'ENABLE', 'HIDE', 'RESTORE', 'INVITE_CREATE', 'INVITE_DISABLE', 'DELETE_REQUEST', 'MEDIA_DELETE')`

写入前应用层必须脱敏，`reason_summary` 和 `metadata` 不得包含密码、邀请码原文、完整联系方式、登录邮箱、图片访问链接或 MinIO 对象 Key。该表只追加，不设 `updated_at`、`deleted_at`；当前 V1 通过触发器阻断 UPDATE/DELETE，运行角色的 `GRANT` / `REVOKE` 收紧尚未通过迁移落地。

### 5.9 `contact_view_logs` - 联系方式查看日志

每次查看联系方式明文都必须记录审计日志。该表只追加，不保存联系方式明文或密文，不参与普通用户列表展示。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 日志 ID |
| `viewer_id` | `uuid` | NOT NULL FK `users(id)` | 查看者 |
| `target_user_id` | `uuid` | NOT NULL FK `users(id)` | 被查看资料的用户 |
| `contact_type` | `varchar(32)` | NOT NULL | 被查看的联系方式类型 |
| `viewer_ip` | `inet` | NULL | 脱敏后的来源 IP 或网段 |
| `user_agent` | `varchar(512)` | NULL | 请求 UA，必要时截断 |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `current_timestamp` | 查看时间 |

**索引：**

```sql
CREATE INDEX idx_contact_view_logs_viewer
    ON contact_view_logs(viewer_id, created_at DESC);

CREATE INDEX idx_contact_view_logs_target
    ON contact_view_logs(target_user_id, created_at DESC);

CREATE INDEX idx_contact_view_logs_frequency
    ON contact_view_logs(viewer_id, target_user_id, contact_type, created_at DESC);
```

**约束：**

- `CHECK contact_type IN ('WECHAT', 'QQ', 'PHONE', 'EMAIL', 'WEIBO', 'XIAOHONGSHU', 'DOUYIN', 'OTHER')`
- `CHECK viewer_id <> target_user_id`

频率限制由应用层按 `idx_contact_view_logs_frequency` 查询执行；数据库只负责审计不可丢失和基础防呆。

### 5.10 `member_activity_events` - 可信成员动态

该表只记录受控事件事实，供 `ACTIVE` 成员读取最近动态。它不是资料历史快照，也不保存可供旁路还原的敏感字段；名称、城市和约饭状态在读取时从当前仍可见的权威表投影。

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK，默认 `gen_random_uuid()` | 事件 ID |
| `actor_user_id` | `uuid` | NOT NULL FK `users(id)`，删除受限 | 产生事件的成员 |
| `activity_type` | `varchar(48)` | NOT NULL + 受控 CHECK | §4.2 的八种服务端事件之一 |
| `visibility_scope` | `varchar(24)` | NOT NULL + 受控 CHECK | `DIRECTORY`、`FOOD_MAP` 或 `ANY_MEMBER_SURFACE` |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `current_timestamp` | 事件产生时间 |
| `suppressed_at` | `timestamptz` | NULL，非空时不得早于 `created_at` | 隐私收回或治理操作后的永久抑制时间 |

**索引：**

```sql
CREATE INDEX idx_member_activity_events_visible
    ON member_activity_events(created_at DESC, id DESC)
    WHERE suppressed_at IS NULL;

CREATE INDEX idx_member_activity_events_actor_scope
    ON member_activity_events(actor_user_id, visibility_scope, created_at DESC)
    WHERE suppressed_at IS NULL;
```

**不可变约束：**

- 业务事务只能插入新事件，不能改写事件 ID、成员、类型、范围或创建时间；
- 唯一允许的更新是 `suppressed_at` 首次从 `NULL` 变为非空，之后不得清空或改写；
- 物理 `DELETE` 使用与其他业务表相同的阻断触发器；
- 事件写入和引发它的资料/地图业务变化处于同一事务；无公开投影变化的幂等请求不插入事件；
- 用户关闭公开、管理员隐藏、账号禁用或删除会永久抑制旧事件；恢复公开不会清空 `suppressed_at`，只能由后续新的真实变化产生新事件。

生产环境不回填上线前历史。本地调试 SQL 可以用固定 UUID/时间插入确定性事件，但冲突时必须 `DO NOTHING`，不得改写已存在事件或解除抑制。

---

## 6. 关系图

```mermaid
erDiagram
    users ||--o| food_map_profiles : "has"
    users ||--o| user_card_styles : "styles"
    users ||--o{ user_contacts : "owns"
    users ||--o{ media_assets : "uploads"
    users ||--o{ invite_codes : "creates"
    users ||--o{ admin_audit_logs : "performs"
    users ||--o{ contact_view_logs : "views_contacts"
    users ||--o{ member_activity_events : "produces"
    city_catalog ||--o{ food_map_profiles : "locates_by_city_code"
    city_catalog ||--o{ district_catalog : "contains"
    district_catalog o|--o{ food_map_profiles : "locates_by_district_code"
    city_catalog ||--o{ users : "current_city_code"
    food_map_profiles ||--o{ food_map_profile_tags : "tagged"
    media_assets ||--o| users : "avatar_asset"
    media_assets o|--o{ user_card_styles : "background_asset"
```

---

## 7. 可见性查询边界

### 7.1 同学录安全视图

同学录查询必须先应用账号状态和资料展示开关，再返回经隐私处理后的字段。视图不能暴露隐藏真实姓名和隐藏头像 ID。

```sql
CREATE VIEW v_directory_users AS
SELECT
    id,
    nickname,
    CASE WHEN show_real_name THEN real_name ELSE NULL END AS real_name,
    current_city_code,
    current_status,
    bio,
    CASE WHEN show_avatar THEN avatar_asset_id ELSE NULL END AS avatar_asset_id,
    show_real_name,
    show_avatar,
    class_name,
    graduation_year,
    created_at,
    updated_at
FROM users
WHERE deleted_at IS NULL
  AND account_status = 'ACTIVE'
  AND directory_visible = true;
```

关键字搜索只能匹配该视图中允许展示的字段。隐藏真实姓名不得参与普通用户搜索匹配，避免通过搜索结果推断身份。

### 7.2 蹭饭地图查询边界

地图聚合和城市成员列表必须同时满足：

1. 查看者为 `ACTIVE`；
2. 资料所有者为 `ACTIVE`；
3. `food_map_profiles.visible = true`；
4. `food_map_profiles.moderation_status = 'NORMAL'`；
5. `food_map_profiles.privacy_policy_version = 当前后端隐私文案版本`；
6. 相关行 `deleted_at IS NULL`；
7. 非 `CITY` 资料还须存在启用且与 `food_map_profiles.city_code` 相同的 `district_catalog` 行；失效或错属资料不得进入公开结果。
8. 返回字段再按用户资料和联系方式开关白名单组装。

因为“当前隐私文案版本”可能来自后端配置，数据库视图不强行固化版本号。实现时可使用参数化查询或后端 Repository 统一方法封装，不允许各 Controller 自行拼接条件。

### 7.3 成员动态查询边界

动态列表先要求查看者为 `ACTIVE`，再对每条事件按当前状态过滤：

1. 事件未被永久抑制，事件成员仍为 `ACTIVE` 且未删除；
2. `DIRECTORY` 范围要求成员当前仍在同学录公开；`FOOD_MAP` 范围要求地图展示、治理状态、当前隐私版本及非 `CITY` 区县启用/同城校验均有效；`ANY_MEMBER_SURFACE` 至少满足其中一个公开表面；
3. 联系方式事件还要求当前至少有一项联系方式公开，头像事件还要求当前头像存在且公开；
4. 名称、城市和约饭状态均从当前允许展示的权威字段投影，不读取历史快照；
5. 按 `created_at DESC, id DESC` 稳定分页。

写入时可见不代表读取时永远可见；读取过滤与永久抑制共同保证隐私收回即时生效。恢复公开不能重新展示已抑制事件。

---

## 8. 索引设计规范

1. 业务唯一性必须由数据库唯一索引保证，不依赖应用层提前查询。
2. 所有外键列必须建索引，避免关联查询全表扫描。
3. 对软删除表优先使用 `WHERE deleted_at IS NULL` 的部分索引。
4. 高频读取路径可以用 `INCLUDE` 做覆盖索引，但上线前必须通过 `EXPLAIN (ANALYZE, BUFFERS)` 验证。
5. 不设置机械的“JOIN 不超过 N 张表”硬限制；对外列表查询应保持可解释、可分页，并避免为了一个页面一次性拉取过多宽表字段。
6. 已有唯一索引覆盖的字段不再重复建普通索引。

城市聚合的验证 SQL：

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT city_code, count(*) AS member_count
FROM food_map_profiles
WHERE deleted_at IS NULL
  AND visible = true
  AND moderation_status = 'NORMAL'
  AND privacy_policy_version = :current_privacy_version
GROUP BY city_code;
```

P0 数据规模较小，偶发 `Seq Scan` 不必过度恐慌；但城市聚合、城市成员列表、账号唯一校验、邀请码校验等核心路径必须有匹配索引，并在数据增长前复核执行计划。

---

## 9. 约束、删除与审计

### 9.1 应用角色禁止物理删除

业务运行角色不得拥有普通物理删除路径；业务表通过阻断触发器防止直接 `DELETE`：

```sql
CREATE OR REPLACE FUNCTION trg_block_physical_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Physical DELETE is not allowed on %. Use soft-delete workflow.',
        TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
```

软删除由 Service 显式 `UPDATE deleted_at = current_timestamp` 完成。用户删除请求先即时隐藏账号和相关展示数据；真正的个人数据擦除由受控维护流程执行，需有单独权限、操作审计和备份保留策略说明。

当前 `V1__init_schema.sql` 已给首批 9 张 P0 业务表挂载删除阻断触发器，V5 对第 10 张 `member_activity_events` 使用同一删除阻断函数并额外限制事件更新，V6 对第 11 张 `district_catalog`、V7 对第 12 张 `user_card_styles` 也使用该阻断函数。迁移没有创建数据库角色或执行 `REVOKE DELETE`。部署层仍须使用最小权限运行角色；若未来把角色授权纳入 Flyway，必须通过新增迁移实现并在目标环境验证，不能仅根据本文假设权限已收紧。

### 9.2 底层变更审计

管理员业务审计写入 `admin_audit_logs`；底层数据变更审计可选写入 `audit.logged_actions`，用于安全取证。若启用，必须脱敏。

```sql
CREATE SCHEMA audit;

CREATE TABLE audit.logged_actions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    schema_name text NOT NULL,
    table_name text NOT NULL,
    actor_user_id uuid NULL,
    action char(1) NOT NULL,
    original_data jsonb NULL,
    new_data jsonb NULL,
    created_at timestamptz NOT NULL DEFAULT current_timestamp,
    CONSTRAINT ck_audit_logged_actions_action CHECK (action IN ('I', 'U', 'D'))
);
```

脱敏要求：

- 不记录原始 SQL 文本；
- `users` 镜像移除 `password_hash`、`email_normalized`；
- `user_contacts` 镜像移除 `encrypted_value`；
- `invite_codes` 镜像移除 `code_hash`；
- `media_assets` 镜像移除或哈希化 `object_key`；
- `metadata` 中不得出现短时访问 URL、邀请码原文、完整联系方式或真实密钥。

当前迁移只落 `admin_audit_logs` 和 `contact_view_logs` 两类业务审计，未创建 `audit.logged_actions`。底层审计触发器只有在完成安全评估后才可通过新增迁移启用，并须配套测试脱敏规则。

---

## 10. 数据安全与隐私

| 数据 | 存储方式 | 对外返回规则 |
|---|---|---|
| 登录邮箱 | `users.email_normalized` 明文规范化存储 | 永不进入普通用户 DTO；管理员接口也仅在必要时脱敏展示 |
| 密码 | BCrypt 或 Argon2id 哈希 | 永不返回 |
| 联系方式 | `user_contacts.encrypted_value` 应用层 AES-256-GCM 加密 | 列表和详情默认仅返回脱敏值；完整明文只通过 reveal 接口返回，需记录 `contact_view_logs`，前端限时展示 |
| 邀请码 | HMAC-SHA256 确定性哈希 | 创建时只显示一次，后续不返回原文 |
| 对象 Key | 随机化字符串 | 不对前端持久暴露；读取时返回短时授权链接或受控下载响应 |
| 审计日志 | 脱敏摘要和必要 UUID | 管理员可查，普通用户不可查 |
| 成员动态 | 受控事件类型、成员 UUID、公开表面范围和时间 | 仅 `ACTIVE` 可读安全投影；不返回成员 UUID、联系方式、留言、坐标或位置详情；隐私收回后旧事件永久抑制 |

联系方式加密密钥使用 `CONTACT_ENCRYPTION_KEY` 或等价密钥管理服务注入，并通过 `encryption_key_id` 支持轮换。邀请码哈希建议使用服务端 pepper，例如 `INVITE_CODE_PEPPER`，避免只靠无盐 SHA-256 被离线枚举。

---

## 11. Flyway 迁移与版本管理

### 11.1 当前迁移职责

| 迁移 | 可执行职责 |
|---|---|
| `V1__init_schema.sql` | 启用 `pgcrypto`；创建 9 张 P0 业务表、CHECK/唯一/外键约束、索引、更新时间/标签上限/物理删除阻断及追加日志更新阻断触发器，以及 `v_directory_users` |
| `V2__preserve_disabled_account_status.sql` | 新增并回填 `users.disabled_previous_status`，用组合 CHECK 保证禁用后只恢复原审核状态 |
| `V3__preserve_explicit_updated_at.sql` | 更新通用触发器：保留应用显式提交的 `updated_at`，未变更时仍由数据库写当前时间，同时递增 `version` |
| `V4__seed_city_catalog.sql` | 以固定 UUID 和六位 `city_code` 写入首批受控城市；冲突时不覆盖既有记录 |
| `V5__create_member_activity_events.sql` | 创建第 10 张 P0 表 `member_activity_events`、受控事件/范围 CHECK、当前可见列表索引、物理删除阻断和事件事实不可变/抑制单向触发器 |
| `V6__create_district_catalog.sql` | 创建第 11 张 P0 表 `district_catalog`，并将地图资料收敛到城市、区县和精确三档位置；历史无有效区县的非城市级公开资料关闭展示 |
| `V7__create_user_card_styles.sql` | 将 `PROFILE_CARD_BACKGROUND` 加入媒体用途 CHECK，创建第 12 张 P0 表 `user_card_styles`、`CUSTOM` 背景绑定约束、审计/软删除/版本列和触发器 |

首个管理员不通过迁移 SQL 硬编码创建，由后端从运行环境读取引导配置，并仅在系统尚无管理员时初始化。当前迁移不含 `memories`、底层 `audit.logged_actions` 或数据库角色授权；这些能力不得由文档表述推断为已落地。

### 11.2 迁移规则

1. 版本号单调递增，已合并发布的迁移脚本不得修改。
2. 版本迁移应失败即暴露结构漂移，不用 `IF NOT EXISTS` 悄悄跳过业务表、索引或约束；`CREATE EXTENSION IF NOT EXISTS` 等环境级对象可明确作为例外。
3. 种子数据必须使用可审计、结果确定的冲突策略并说明来源、版本和更新方式；只忽略冲突时，不得误称既有记录已被更新。
4. 每个结构迁移顶部写明手工回滚思路；Flyway 社区版不依赖自动回滚。
5. 迁移测试读取 `main/resources/db/migration` 中的真实脚本，不在 `test/resources` 复制一份，避免测试与生产迁移漂移。
6. P0 DDL 使用 PostgreSQL 特性，迁移验证必须使用 PostgreSQL 容器或真实 PostgreSQL 测试库；H2 健康检查不能证明迁移脚本可执行。
7. 迁移新增或修改枚举、字段、索引、视图时，必须同步核对后端 DTO/Entity、前端类型和受影响的需求；文档与 SQL 发现差异时以 SQL 描述当前事实，并通过后续迁移收敛，禁止回写已发布迁移伪造历史。

### 11.3 P0 迁移不变量

后续迁移不得破坏以下不变量：12 张 P0 业务表的 UUID 主键；联系方式加密和查看日志；城市/区县受控业务键；地图展示、治理和隐私版本的组合过滤；名片 `CUSTOM` 绑定约束；标签最多 5 个；只追加审计日志；成员动态事实不可变且抑制单向；业务物理删除阻断；同学录和动态安全查询边界。需要改变这些规则时，必须先修改产品/安全基线并提供数据迁移和回滚方案。

---

## 12. 分页与查询规范

### 12.1 P0 列表分页

需求文档当前 API 以 `page` / `pageSize` 为外部契约。P0 目标规模不超过 1,000 名已验证用户，允许同学录和城市成员列表使用页码分页，但必须满足：

1. `pageSize` 默认 20，最大 50；
2. 排序稳定，至少包含 `updated_at DESC, id DESC` 或 `created_at DESC, id DESC`；
3. 先应用可见性过滤，再搜索、排序和分页；
4. 不返回“该用户存在但隐藏”等可被侧推的错误信息。

### 12.2 游标分页适用场景

管理员审计日志、未来回忆墙、未来大规模列表优先使用 keyset 游标分页：

```sql
SELECT id, action, created_at
FROM admin_audit_logs
WHERE (created_at, id) < (:last_created_at, :last_id)
ORDER BY created_at DESC, id DESC
LIMIT 21;
```

外部 API 若从页码分页迁移到游标分页，需要同步更新 `requirements.md`、接口文档、前端类型和验收用例。

### 12.3 搜索与筛选

- 普通用户搜索只基于已过滤视图或等价 Repository 方法。
- P0 数据量下可使用 `ILIKE`；如数据增长或搜索变慢，再引入 `pg_trgm` 扩展和对应索引。
- 城市聚合接口支持状态、标签筛选；关键字只用于城市成员列表，不用于聚合接口。

---

## 13. P1 演进：回忆墙

回忆墙不进入 P0 交付。开始 P1 时新增独立模块和迁移，不把回忆职责塞进 `foodmap`、`user` 或 `media` 的现有逻辑里。

P1 迁移需要：

1. 新增 `memories` 表；
2. 扩展 `media_assets.purpose` CHECK，加入 `MEMORY_IMAGE`；
3. 扩展 `admin_audit_logs.target_type` CHECK，加入 `MEMORY`；
4. 增加回忆标签、状态 CHECK，并与 [requirements.md §6](requirements.md#6-p1-业务需求回忆墙) 的单选标签保持一致；
5. 增加作者删除、管理员隐藏、图片引用完整性和列表分页索引；
6. 同步更新 `requirements.md`、`architecture.md`、API 文档、前后端类型和测试。

建议 `memories` 最小结构：

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` PK | 回忆 ID |
| `author_id` | `uuid` FK `users(id)` | 作者 |
| `title` | `varchar(64)` | 标题 1–64 字 |
| `content` | `varchar(2000)` | 正文 1-2000 字 |
| `image_asset_id` | `uuid` FK `media_assets(id)` NULL | 单张图片 |
| `tag` | `varchar(32)` | 单选预设标签 |
| `memory_date` | `date` NULL | 可选发生日期，与发布时间分离 |
| `status` | `varchar(16)` | `NORMAL` / `HIDDEN` / `DELETED` |
| 通用列 | - | 基础审计列 |

---

## 14. 性能与容量基线

依据 `requirements.md`，P0 预期不超过 1,000 名已验证用户。按此估算：

| 表 | 行数量级 | 说明 |
|---|---:|---|
| `users` | ~1,000 | 含待审核、拒绝、禁用账号会略高 |
| `user_card_styles` | ~1,000 | 每用户最多一条服务端名片样式 |
| `user_contacts` | ~6,000 | 每用户最多 8 类联系方式 |
| `district_catalog` | ~2,000 | 受控区县目录，按城市目录版本化维护 |
| `food_map_profiles` | ~1,000 | 每用户最多一条 |
| `food_map_profile_tags` | ~5,000 | 每资料最多 5 个标签 |
| `media_assets` | ~1,000-3,000 | 含头像、站点图和私有名片背景 |
| `city_catalog` | ~400 | 受控城市目录 |
| `invite_codes` | ~500 | 视邀请策略而定 |
| `admin_audit_logs` | ~10,000/年 | 管理操作审计 |
| `contact_view_logs` | ~20,000/年 | 联系方式明文查看审计，按频率限制和实际活跃度增长 |
| `member_activity_events` | ~20,000/年 | 只记录上线后的受控公开变化；按创建时间分页，抑制后保留事实 |

单机 PostgreSQL 足以支撑 P0，无需分库分表。优化重点应放在正确索引、可见性过滤、图片私有授权和备份恢复，而不是提前引入复杂架构。

---

## 15. 备份、恢复与删除

### 15.1 备份策略

| 类型 | 频率 | 保留建议 | 工具 |
|---|---|---|---|
| PostgreSQL 逻辑备份 | 每日 | 14 天 | `pg_dump --format=custom` |
| PostgreSQL 物理 / WAL 备份 | 视部署能力 | 7 天以上 | `pg_basebackup` + WAL 归档 |
| MinIO 对象备份 | 每日 | 30 天 | `mc mirror` 或对象存储复制 |

上线前必须完成一次 PostgreSQL 与 MinIO 的完整恢复演练，并验证活动 `media_assets` 不指向不存在的对象，同时核对 `member_activity_events` 的计数、不可变事实和永久抑制状态未漂移。

V5 是向前兼容的加表迁移，旧应用版本不会使用该表，常规应用回滚应保留 V5 结构。若数据库必须回到 V5 之前，先停止所有写入，再恢复经过验证的迁移前 PostgreSQL 备份；不得通过批量 `DELETE`、改写事件事实或清空 `suppressed_at` 伪造回滚。恢复后不推断或补造缺失的生产动态。

### 15.2 删除流程

1. 用户发起删除请求后，立即写 `account_status = 'DELETED'`、`deletion_requested_at = now()`，并使其不再出现在同学录、地图和媒体授权中。
2. 用户拥有的媒体记录标记为 `PENDING_DELETE` 或按用户选择进行保留/匿名化。
3. 项目负责人确认隐私流程、备份保留期和等待期后，由受控维护任务执行最终擦除。
4. 维护任务必须记录脱敏审计，且不得在数据库记录清理前无条件删除 MinIO 对象，避免悬挂引用。

---

## 16. 参考资料

1. 阿里巴巴集团. Java 开发手册（嵩山版）数据库篇. https://github.com/alibaba/p3c
2. PostgreSQL 官方文档. Indexes, Constraints, Triggers, Row Security Policies. https://www.postgresql.org/docs/
3. PostgreSQL Wiki. Audit Trigger. https://wiki.postgresql.org/wiki/Audit_trigger
4. Vonng. PostgreSQL 规约. https://vonng.com/pg/pg-convention/

---

## 17. 实现映射与已知差异

当前 Flyway 已实现 P0 12 张业务表、UUID 主键、受长度约束的 `varchar(N) + CHECK` 枚举、核心唯一/外键/检查约束、部分索引、标签上限、业务物理删除阻断、两类只追加日志、成员动态事实不可变/永久抑制和同学录安全视图。V6 已加入受控 `district_catalog` 及地图资料区县外键，V7 已加入 `user_card_styles` 与名片背景绑定约束；联系方式密文及密钥版本、邀请码哈希、对象私有定位和地图隐私版本均有对应持久化字段。具体 SQL 仍以迁移目录为准，本文不把历史验证结果当成当前候选证据。

以下差异必须保持显式，不能由设计目标推断为已经落地：

| 差异 | 当前事实 | 收敛原则 |
|---|---|---|
| `DISTRICT` 受控文本 | V6 已提供区县目录与 `food_map_profiles.district_code` 外键；后端已按受控目录生成文本并在公开读取时重校验启用/同城关系 | 继续以目录数据治理和 API 隐私回归维护，不以自由文本旁路区县裁决 |
| `PRECISE` 成员点层 | 数据库具备精度、坐标和配对约束；前端 `MapRenderer` 已有独立成员层 | 继续由后端公开查询裁决、前端渲染授权结果；不新增数据库旁路结构，也不以 fixture 证明真实授权 |
| 运行角色权限 | V1 有删除阻断触发器，但未创建角色或迁移 `GRANT` / `REVOKE` | 部署先使用最小权限账号；如纳入数据库版本管理，以新迁移和环境验证落地 |
| 外键索引 | 核心查询外键已有索引；`users.approved_by`、`users.disabled_by`、`users.avatar_asset_id`、`food_map_profiles.hidden_by`、`invite_codes.disabled_by` 当前没有专用索引 | 在真实查询/更新计划和容量增长前复核；需要时以新迁移补齐，不改写 V1 |
| 底层通用审计 | `admin_audit_logs` 与 `contact_view_logs` 已落地；可选的 `audit.logged_actions` 未落地 | 启用前必须完成敏感字段脱敏设计和测试 |
| P1 回忆墙 | 当前不存在 `memories` 表、回忆专用枚举或迁移 | 按第 13 节从独立 `memory` / `memories` 模块和新增迁移开始 |

## 18. 设计变更原则

1. 先判断变化属于产品规则、数据库结构还是应用授权；产品规则先更新 `requirements.md`，结构变化再更新本文并新增 Flyway 迁移。
2. 已发布迁移只作为历史事实保留，不为“看起来一致”而修改；修正和数据回填必须使用新版本。
3. 每次结构变更同时核对 UUID 主键、枚举、唯一/检查/外键约束、索引、可见性查询、审计脱敏、分页和备份恢复影响。
4. 新能力不预建空表或未启用枚举；P1 `memories` 只有在需求、模块、迁移、API、前端类型和测试可同步提交时进入结构。
5. 文档描述当前事实时引用实际迁移职责和已知差异，不维护某次执行的测试数量、临时库结果或候选 `PASS` 快照。
