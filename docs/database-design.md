# 青春档案馆数据库设计书

> 文档版本：v1.0
> 状态：MVP 实施基线
> 对应需求文档：[requirements.md](requirements.md)
> 对应架构文档：[architecture.md](architecture.md)
> 数据库：PostgreSQL 16+
> 编写日期：2026-06-26

---

## 0. 文档目的

本文将 `requirements.md` §8 的数据模型固化为可直接落地的数据库设计规范与建表方案，统一团队在命名、类型、索引、约束、迁移和审计上的口径。所有 Flyway 迁移脚本必须以本文为蓝本；任何对结构、字段或索引的调整需先更新本文，再补一个版本化迁移。

本文规范综合参考阿里巴巴 Java 开发手册（嵩山版）数据库篇、PostgreSQL 社区规约（vonng.com 2024 版）、腾讯云开发 CloudBase PG 存储模型与 PostgreSQL Wiki 审计触发器实践，并按本项目"隐私优先、版本化演进"特点裁剪。

---

## 1. 设计原则

| # | 原则 | 落地方式 |
|---|---|---|
| 1 | 隐私优先 | 登录邮箱、联系方式、对象密钥不直接对外返回；可见性由数据库层约束 + 应用层过滤共同保证 |
| 2 | 主键统一 UUID | 所有业务表主键使用 `uuid` 类型，默认 `gen_random_uuid()`；待 PG18 升级后切 `uuidv7()` 提升索引局部性 |
| 3 | 软删除 | 业务表通过 `deleted_at` 标记，避免误删；`account_status = DELETED` 与逻辑删除联动 |
| 4 | 审计可追溯 | 关键写操作落 `admin_audit_logs`；敏感表附加 `audit` 触发器记录前后镜像 |
| 5 | 版本化迁移 | 所有结构变更通过 Flyway `V{n}__xxx.sql` 提交，禁止人工改库 |
| 6 | DTO 与实体分离 | 数据库表只承载持久化；对外契约由后端 DTO 白名单组装 |
| 7 | 枚举后端统一校验 | 枚举在数据库用 `text + CHECK` 或自定义 `DOMAIN` 落地，应用层以枚举类镜像 |
| 8 | 时区统一 | 所有时间字段使用 `timestamptz`（UTC 存储），前端按用户时区展示 |

---

## 2. 命名规范

### 2.1 标识符

| 对象 | 规则 | 示例 |
|---|---|---|
| 表名 | 小写蛇形，复数；业务表不带模块前缀 | `users`、`food_map_profiles` |
| 字段名 | 小写蛇形，禁用数据库保留字 | `email_normalized`、`created_at` |
| 主键 | 统一 `id`，类型 `uuid` | `id uuid PRIMARY KEY` |
| 外键 | `<目标表单数>_id` | `user_id`、`city_code` |
| 索引 | `pk_`/`uk_`/`idx_` 前缀 + 字段名 | `uk_users_email_normalized` |
| 约束 | `ck_`（CHECK）/`fk_`（外键）+ 表名 + 字段 | `ck_users_account_status` |
| 触发器函数 | `trg_<表>_<动作>` | `trg_users_updated_at()` |

### 2.2 关键字处理

- SQL 关键字大写，标识符小写，DDL 必须可重复执行（`CREATE TABLE IF NOT EXISTS` 配合迁移版本号）。
- 禁止使用双引号包裹标识符以保留大小写，所有名称默认折叠为小写。
- 禁止两个下划线中间只出现数字（如 `user_1_id`）。

### 2.3 索引命名（参考阿里巴巴规约 + 美团实践）

| 索引类型 | 前缀 | 示例 |
|---|---|---|
| 主键 | `pk_` | `pk_users`（隐式） |
| 唯一索引 | `uk_` | `uk_users_email_normalized` |
| 普通索引 | `idx_` | `idx_food_map_profiles_city` |
| 部分索引 | `idx_` + `_partial` 后缀 | `idx_food_map_profiles_visible_partial` |
| 联合索引 | `idx_` + 字段缩写 | `idx_users_status_directory` |

---

## 3. 通用列规范

每张业务表至少包含以下"七元组"审计列（参考 wener.me Schema Design 与阿里规约"表必备三字段"扩展）：

| 列名 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `id` | `uuid` | `gen_random_uuid()` | 主键 |
| `created_at` | `timestamptz` | `current_timestamp` | 创建时间，不可变 |
| `updated_at` | `timestamptz` | `current_timestamp` | 更新时间，由触发器维护 |
| `created_by` | `uuid` | `NULL` | 创建者（系统操作为 NULL） |
| `updated_by` | `uuid` | `NULL` | 最后修改者 |
| `deleted_at` | `timestamptz` | `NULL` | 软删除标记，非 NULL 即视为删除 |
| `version` | `int` | `0` | 乐观锁版本号，按需启用 |

> 说明：`updated_at` 必须由数据库触发器维护，不依赖应用层 `@PreUpdate`，避免遗漏。所有查询默认附加 `WHERE deleted_at IS NULL`，通过 Repository 基类或视图统一收敛。

---

## 4. 枚举与状态设计

### 4.1 实现方式

PostgreSQL 中枚举优先用 `text + CHECK` 约束，而非原生 `enum` 类型。原因：

1. `enum` 类型新增值需要 `ALTER TYPE`，无法在事务中回滚，Flyway 迁移风险高；
2. `text + CHECK` 可读性好，与前端 TypeScript 字面量联合类型一一映射；
3. 删除/重命名枚举值时 `enum` 类型代价极高，`text + CHECK` 只改约束即可。

### 4.2 枚举清单

| 枚举 | 取值 | 来源 |
|---|---|---|
| `user_role` | `USER`、`ADMIN` | requirements §4.1 |
| `account_status` | `PENDING`、`ACTIVE`、`REJECTED`、`DISABLED`、`DELETED` | requirements §4.1 |
| `contact_type` | `WECHAT`、`EMAIL` | requirements §8.3 |
| `availability_status` | `OPEN_TO_MEET`、`LIMITED_AVAILABILITY`、`PASSING_BY` | requirements §5.3.2 |
| `food_tag` | `COFFEE`、`MILK_TEA`、`HOT_POT`、`BBQ`、`CANTEEN_MEMORY`、`CITY_WALK`、`WEEKEND_MEAL`、`OTHER` | requirements §5.3.2 |
| `moderation_status` | `NORMAL`、`HIDDEN` | requirements §8.5 |
| `media_purpose` | `AVATAR`、`MEMORY_IMAGE`、`SITE_IMAGE` | requirements §8.6（P1 预留） |
| `media_status` | `TEMPORARY`、`ACTIVE`、`PENDING_DELETE`、`DELETED` | requirements §8.6 |
| `audit_action` | `APPROVE`、`REJECT`、`DISABLE`、`ENABLE`、`HIDE`、`RESTORE`、`INVITE_CREATE`、`INVITE_DISABLE`、`DELETE_REQUEST` 等 | requirements §5.4 |
| `audit_target_type` | `USER`、`FOOD_MAP_PROFILE`、`INVITE_CODE`、`MEMORY`（P1 预留） | requirements §5.4 |

---

## 5. P0 表结构设计

### 5.1 `users` — 用户主表

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 用户 ID |
| `real_name` | `varchar(64)` | NOT NULL | 审核用真实姓名，默认不展示 |
| `nickname` | `varchar(64)` | NULL | 展示昵称 |
| `email_normalized` | `varchar(255)` | NOT NULL UNIQUE | 规范化小写登录邮箱，永不外泄 |
| `password_hash` | `varchar(255)` | NOT NULL | BCrypt/Argon2id 哈希 |
| `role` | `text` | NOT NULL DEFAULT `USER` | `CHECK role IN (...)` |
| `account_status` | `text` | NOT NULL DEFAULT `PENDING` | `CHECK` 五态 |
| `class_name` | `varchar(64)` | NULL | 班级 |
| `major` | `varchar(64)` | NULL | 专业 |
| `current_city_code` | `varchar(12)` | NULL → FK `city_catalog` | 当前城市（与地图城市可不同） |
| `current_status` | `varchar(64)` | NULL | 当前状态文案 |
| `bio` | `varchar(200)` | NULL | 一句话介绍 |
| `avatar_asset_id` | `uuid` | NULL → FK `media_assets` | 私有头像资源 |
| `directory_visible` | `boolean` | NOT NULL DEFAULT `false` | 同学录展示开关 |
| `show_real_name` | `boolean` | NOT NULL DEFAULT `false` | 真实姓名展示开关 |
| `show_avatar` | `boolean` | NOT NULL DEFAULT `false` | 头像展示开关 |
| `rejection_reason` | `varchar(200)` | NULL | 拒绝原因摘要 |
| `approved_at` | `timestamptz` | NULL | 审核通过时间 |
| `approved_by` | `uuid` | NULL → FK `users` | 审核管理员 |
| `disabled_at` | `timestamptz` | NULL | 禁用时间 |
| `disabled_by` | `uuid` | NULL → FK `users` | 禁用操作者 |
| `deletion_requested_at` | `timestamptz` | NULL | 删除请求时间 |
| `reapply_count` | `int` | NOT NULL DEFAULT `0` | 重新提交次数（限流辅助） |
| 七元组 | — | — | `created_at`/`updated_at`/`created_by`/`updated_by`/`deleted_at`/`version` |

**索引：**

```sql
CREATE UNIQUE INDEX uk_users_email_normalized ON users(email_normalized) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_account_status ON users(account_status) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_directory_visible ON users(account_status, directory_visible) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_current_city ON users(current_city_code) WHERE deleted_at IS NULL AND account_status = 'ACTIVE';
```

**约束：**

- `CHECK role IN ('USER','ADMIN')`
- `CHECK account_status IN ('PENDING','ACTIVE','REJECTED','DISABLED','DELETED')`
- `CHECK length(password_hash) > 0`
- `CHECK email_normalized = lower(email_normalized)`

### 5.2 `user_contacts` — 联系方式

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | NOT NULL FK `users` | 所属用户 |
| `contact_type` | `text` | NOT NULL | `WECHAT`/`EMAIL` |
| `encrypted_value` | `bytea` | NOT NULL | 应用层加密，密钥由运行环境注入 |
| `encryption_key_id` | `varchar(64)` | NOT NULL | 密钥版本，支持轮换 |
| `visible_to_active_users` | `boolean` | NOT NULL DEFAULT `false` | 展示开关 |
| 七元组 | — | — | |

**索引：**

```sql
CREATE UNIQUE INDEX uk_user_contacts_user_type
  ON user_contacts(user_id, contact_type) WHERE deleted_at IS NULL;
CREATE INDEX idx_user_contacts_user ON user_contacts(user_id) WHERE deleted_at IS NULL;
```

**约束：**

- `CHECK contact_type IN ('WECHAT','EMAIL')`
- 每用户每种联系方式最多一条（由唯一索引保证）
- 密钥丢失时不得记录或回显原文（应用层强制）

### 5.3 `city_catalog` — 城市目录

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `city_code` | `varchar(12)` | PK | 高德行政区划编码 |
| `city_name` | `varchar(64)` | NOT NULL | 城市名 |
| `province_name` | `varchar(64)` | NOT NULL | 省份名 |
| `longitude` | `numeric(10,6)` | NOT NULL | 城市中心经度 |
| `latitude` | `numeric(10,6)` | NOT NULL | 城市中心纬度 |
| `enabled` | `boolean` | NOT NULL DEFAULT `true` | 是否启用 |
| `version` | `int` | NOT NULL DEFAULT `1` | 目录版本 |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `current_timestamp` | |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT `current_timestamp` | |

**索引：**

```sql
CREATE INDEX idx_city_catalog_enabled ON city_catalog(enabled) ORDER BY city_name;
CREATE UNIQUE INDEX uk_city_catalog_name_province ON city_catalog(city_name, province_name);
```

**说明：** 通过版本化种子数据维护；城市下线时 `enabled = false`，已有资料保留但提示用户重新选择，不得静默改写。

### 5.4 `food_map_profiles` — 蹭饭地图资料

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `user_id` | `uuid` | PK + FK `users` | 一对一，每用户最多一条 |
| `city_code` | `varchar(12)` | NOT NULL FK `city_catalog` | 当前所在城市 |
| `availability_status` | `text` | NOT NULL | 三态 |
| `message` | `varchar(120)` | NULL | 留言，禁含联系方式/精确地址 |
| `visible` | `boolean` | NOT NULL DEFAULT `false` | 用户展示开关 |
| `moderation_status` | `text` | NOT NULL DEFAULT `NORMAL` | 管理员治理状态 |
| `hidden_at` | `timestamptz` | NULL | 管理员隐藏时间 |
| `hidden_by` | `uuid` | NULL FK `users` | 隐藏操作者 |
| `privacy_policy_version` | `int` | NULL | 首次开启时记录 |
| `privacy_confirmed_at` | `timestamptz` | NULL | 隐私确认时间 |
| 七元组 | — | — | `updated_at` 即卡片资料更新时间 |

**索引：**

```sql
-- 城市聚合高频查询：覆盖 visible + moderation_status，city_code 首列
CREATE INDEX idx_food_map_profiles_city_partial
  ON food_map_profiles(city_code)
  WHERE deleted_at IS NULL AND visible = true AND moderation_status = 'NORMAL';

-- 状态聚合（开放约饭人数等）
CREATE INDEX idx_food_map_profiles_status_partial
  ON food_map_profiles(availability_status)
  WHERE deleted_at IS NULL AND visible = true AND moderation_status = 'NORMAL';

-- 管理员治理查询
CREATE INDEX idx_food_map_profiles_moderation
  ON food_map_profiles(moderation_status, updated_at DESC);
```

**约束：**

- `CHECK availability_status IN ('OPEN_TO_MEET','LIMITED_AVAILABILITY','PASSING_BY')`
- `CHECK moderation_status IN ('NORMAL','HIDDEN')`
- `CHECK length(message) <= 120`
- `CHECK (visible = true AND privacy_policy_version IS NOT NULL) OR visible = false`
  （隐私确认版本升级后旧资料自动不展示，由应用层结合当前版本判断）

### 5.5 `food_map_profile_tags` — 地图资料标签

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `profile_user_id` | `uuid` | PK 一部分 + FK `food_map_profiles` | |
| `tag` | `text` | PK 一部分 | 预设标签 |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `current_timestamp` | |

**索引：**

```sql
-- 主键即 (profile_user_id, tag)，天然唯一
-- 标签筛选高频查询
CREATE INDEX idx_food_map_tags_tag
  ON food_map_profile_tags(tag);
```

**约束：**

- `CHECK tag IN ('COFFEE','MILK_TEA','HOT_POT','BBQ','CANTEEN_MEMORY','CITY_WALK','WEEKEND_MEAL','OTHER')`
- 每用户每标签最多一条（主键保证）
- 每用户最多 5 个标签（应用层 + 触发器 CHECK 双保险）

### 5.6 `media_assets` — 媒体资源

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | 资源 ID |
| `owner_id` | `uuid` | NOT NULL FK `users` | 上传者 |
| `bucket_name` | `varchar(64)` | NOT NULL | MinIO Bucket |
| `object_key` | `varchar(512)` | NOT NULL | 随机化对象 Key |
| `content_type` | `varchar(64)` | NOT NULL | 服务端识别的 MIME |
| `size_bytes` | `bigint` | NOT NULL | 文件大小 |
| `width` | `int` | NULL | 像素宽 |
| `height` | `int` | NULL | 像素高 |
| `sha256` | `varchar(64)` | NOT NULL | 内容指纹，去重用 |
| `purpose` | `text` | NOT NULL | `AVATAR`/`MEMORY_IMAGE`/`SITE_IMAGE` |
| `status` | `text` | NOT NULL DEFAULT `TEMPORARY` | 生命周期 |
| 七元组 | — | — | `deleted_at` 即标记待清理 |

**索引：**

```sql
CREATE UNIQUE INDEX uk_media_assets_bucket_object
  ON media_assets(bucket_name, object_key) WHERE deleted_at IS NULL;
CREATE INDEX idx_media_assets_owner ON media_assets(owner_id, purpose) WHERE deleted_at IS NULL;
CREATE INDEX idx_media_assets_sha256 ON media_assets(sha256) WHERE deleted_at IS NULL;
CREATE INDEX idx_media_assets_status ON media_assets(status) WHERE status IN ('TEMPORARY','PENDING_DELETE');
```

**约束：**

- `CHECK purpose IN ('AVATAR','MEMORY_IMAGE','SITE_IMAGE')`
- `CHECK status IN ('TEMPORARY','ACTIVE','PENDING_DELETE','DELETED')`
- `CHECK size_bytes > 0`
- `CHECK content_type IN ('image/jpeg','image/png','image/webp')`
- Object Key 不得包含真实姓名/邮箱/手机号/原文件名（应用层强制 + 校验函数）

### 5.7 `invite_codes` — 邀请码

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `code_hash` | `varchar(255)` | NOT NULL UNIQUE | 邀请码哈希，原文不入库 |
| `hash_algorithm` | `varchar(16)` | NOT NULL DEFAULT `SHA256` | 哈希算法标记 |
| `max_uses` | `int` | NOT NULL DEFAULT `1` | 次数上限 |
| `used_count` | `int` | NOT NULL DEFAULT `0` | 已用次数 |
| `expires_at` | `timestamptz` | NULL | 过期时间 |
| `disabled` | `boolean` | NOT NULL DEFAULT `false` | 禁用状态 |
| `disabled_at` | `timestamptz` | NULL | |
| `created_by` | `uuid` | NOT NULL FK `users` | 创建管理员 |
| `note` | `varchar(128)` | NULL | 内部备注 |
| 七元组 | — | — | |

**索引：**

```sql
CREATE UNIQUE INDEX uk_invite_codes_hash ON invite_codes(code_hash) WHERE deleted_at IS NULL;
CREATE INDEX idx_invite_codes_creator ON invite_codes(created_by) WHERE deleted_at IS NULL;
CREATE INDEX idx_invite_codes_active ON invite_codes(disabled, expires_at) WHERE deleted_at IS NULL;
```

**约束：**

- `CHECK max_uses >= 1`
- `CHECK used_count >= 0 AND used_count <= max_uses`
- 使用次数原子扣减通过行锁 + `UPDATE ... WHERE used_count < max_uses` 实现，注册失败不得消耗

### 5.8 `admin_audit_logs` — 管理员审计日志

| 列 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `actor_id` | `uuid` | NOT NULL FK `users` | 操作管理员 |
| `actor_ip` | `inet` | NULL | 操作 IP（脱敏后存） |
| `target_type` | `text` | NOT NULL | `USER`/`FOOD_MAP_PROFILE`/`INVITE_CODE`/`MEMORY` |
| `target_id` | `uuid` | NOT NULL | 目标对象 ID |
| `action` | `text` | NOT NULL | 见枚举清单 |
| `reason_summary` | `varchar(200)` | NULL | 理由摘要，不含完整联系方式 |
| `metadata` | `jsonb` | NULL | 脱敏后的附加上下文 |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `current_timestamp` | |

**索引：**

```sql
CREATE INDEX idx_audit_logs_actor ON admin_audit_logs(actor_id, created_at DESC);
CREATE INDEX idx_audit_logs_target ON admin_audit_logs(target_type, target_id, created_at DESC);
CREATE INDEX idx_audit_logs_action ON admin_audit_logs(action, created_at DESC);
```

**约束：**

- `CHECK target_type IN ('USER','FOOD_MAP_PROFILE','INVITE_CODE','MEMORY')`
- `CHECK action IN ('APPROVE','REJECT','DISABLE','ENABLE','HIDE','RESTORE','INVITE_CREATE','INVITE_DISABLE','DELETE_REQUEST')`
- **写入前应用层强制脱敏**：`reason_summary` 与 `metadata` 不得包含密码、邀请码原文、完整联系方式、图片访问链接
- 该表只追加不修改，不设 `updated_at`/`deleted_at`

---

## 6. 关系图（Mermaid）

```mermaid
erDiagram
    users ||--o| food_map_profiles : "has"
    users ||--o{ user_contacts : "owns"
    users ||--o{ media_assets : "uploads"
    users ||--o{ invite_codes : "creates"
    users ||--o{ admin_audit_logs : "performs"
    city_catalog ||--o{ food_map_profiles : "locates"
    city_catalog ||--o{ users : "current_city"
    food_map_profiles ||--o{ food_map_profile_tags : "tagged"
    media_assets ||--o| users : "avatar_of"
```

---

## 7. 索引设计规范

### 7.1 强制规则（参考阿里巴巴规约 + 美团实践）

1. **唯一性必须由数据库保证**：业务上具有唯一特性的字段（含组合字段）必须建唯一索引，不依赖应用层校验。
2. **外键列必须建索引**：所有 FK 列建普通索引，避免关联查询全表扫描。
3. **区分度高的列放联合索引最左**：例如 `(account_status, directory_visible)` 而非反之。
4. **部分索引优先**：带 `WHERE deleted_at IS NULL` 的部分索引可显著减少索引体积，符合本项目软删除模型。
5. **覆盖索引减少回表**：城市聚合查询返回字段固定，可建 `(city_code) INCLUDE (availability_status)` 覆盖索引。
6. **避免冗余索引**：`uk_users_email_normalized` 已隐含 `email_normalized` 索引，不再单独建。
7. **JOIN 不超过 3 表**：跨表关联在上层 Service 通过批量查询组装，禁用 4 表以上 JOIN。

### 7.2 索引验证

所有索引上线前必须通过 `EXPLAIN ANALYZE` 验证：

```sql
EXPLAIN ANALYZE
SELECT city_code, count(*) AS member_count
FROM food_map_profiles
WHERE deleted_at IS NULL
  AND visible = true
  AND moderation_status = 'NORMAL'
GROUP BY city_code;
```

预期走 `Index Only Scan` 或 `Bitmap Index Scan`，禁止 `Seq Scan` 出现在 P0 高频查询上。

---

## 8. 约束与触发器

### 8.1 `updated_at` 自动维护触发器

每张业务表挂载统一触发器函数：

```sql
CREATE OR REPLACE FUNCTION trg_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = current_timestamp;
    NEW.version = OLD.version + 1;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();
-- 其余业务表同构
```

### 8.2 软删除触发器

`DELETE` 操作被拦截，转为 `UPDATE deleted_at`：

```sql
CREATE OR REPLACE FUNCTION trg_soft_delete()
RETURNS TRIGGER AS $$
BEGIN
    -- 禁止物理删除，仅允许标记
    RAISE EXCEPTION 'Physical DELETE not allowed on %. Use UPDATE deleted_at instead.',
        TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
```

> 注：审计日志表 `admin_audit_logs` 不挂此触发器，允许正常 INSERT 但禁止 UPDATE/DELETE（通过 REVOKE 权限 + 触发器双保险）。

### 8.3 审计触发器（敏感表附加）

参考 PostgreSQL Wiki Audit Trigger，对 `users`、`food_map_profiles`、`invite_codes`、`media_assets` 的 UPDATE/DELETE 写入 `audit.logged_actions`（与 `admin_audit_logs` 区分：前者记录所有数据变更前后镜像，用于安全取证；后者只记录管理员业务操作语义）：

```sql
CREATE SCHEMA IF NOT EXISTS audit;

CREATE TABLE audit.logged_actions (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    schema_name text NOT NULL,
    table_name  text NOT NULL,
    user_name   text NOT NULL,
    action      char(1) NOT NULL,  -- I/U/D
    original_data jsonb,
    new_data    jsonb,
    query       text,
    created_at  timestamptz NOT NULL DEFAULT current_timestamp
);
```

---

## 9. 数据安全与隐私

### 9.1 敏感字段加密

| 字段 | 加密方式 | 密钥来源 |
|---|---|---|
| `users.password_hash` | BCrypt / Argon2id（单向哈希） | 算法内置 |
| `user_contacts.encrypted_value` | AES-256-GCM（应用层加密） | `CONTACT_ENCRYPTION_KEY` 环境变量 |
| `invite_codes.code_hash` | SHA-256（带盐） | 算法内置 |
| `users.email_normalized` | 不加密，但永不对外返回 | — |

`user_contacts.encryption_key_id` 记录所用密钥版本，支持轮换：旧密钥保留用于解密历史数据，新写入用新密钥。密钥丢失时不得尝试记录或回显原文。

### 9.2 行级安全（RLS）可选增强

P0 不强制启用 RLS（由应用层 Service 统一过滤），但表结构预留 `owner_id` 等列。若未来引入多租户或更细粒度权限，可平滑切换到 RLS：

```sql
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
CREATE POLICY media_owner_read ON media_assets
    FOR SELECT USING (owner_id = current_setting('app.current_user_id')::uuid);
```

### 9.3 视图收敛可见性

为防止 Repository 拼条件遗漏过滤，建议为高频对外查询建立视图：

```sql
CREATE VIEW v_directory_users AS
SELECT id, nickname, real_name, current_city_code, current_status, bio,
       avatar_asset_id, show_real_name, show_avatar
FROM users
WHERE deleted_at IS NULL
  AND account_status = 'ACTIVE'
  AND directory_visible = true;
```

同学录查询必须基于此视图，确保过滤条件不可绕过。

---

## 10. 迁移与版本管理

### 10.1 Flyway 迁移脚本命名

```
backend/src/main/resources/db/migration/
├── V1__init_schema.sql              # P0 全部表 + 枚举 + 索引 + 触发器
├── V2__seed_city_catalog.sql        # 城市目录种子数据
├── V3__seed_first_admin.sql         # 首个管理员（占位，实际由启动脚本注入）
└── V4__add_memories.sql             # P1 回忆墙表（开始 P1 时新增）
```

### 10.2 迁移规则

1. **版本号单调递增**：`V1` → `V2` → ...，禁止跳号或回填。
2. **不可变**：已发布的迁移脚本不得修改，需变更则新增 `V{n+1}`。
3. **可重复执行**：DDL 使用 `CREATE TABLE IF NOT EXISTS`、`CREATE INDEX IF NOT EXISTS`。
4. **配套测试**：每个迁移脚本在 `backend/src/test/resources/db/migration/` 下镜像一份 `V{n}__xxx.sql` 的契约测试，验证字段、约束、索引存在性。
5. **回滚预案**：Flyway 社区版不支持自动回滚，每个迁移脚本顶部注释说明手工回滚步骤。

### 10.3 V1 迁移范围

`V1__init_schema.sql` 必须包含：

- 创建 8 张 P0 表（`users`、`user_contacts`、`city_catalog`、`food_map_profiles`、`food_map_profile_tags`、`media_assets`、`invite_codes`、`admin_audit_logs`）
- 创建 `audit` schema 与 `audit.logged_actions` 表
- 所有 CHECK 约束、外键、唯一索引、普通索引、部分索引
- `trg_set_updated_at()` 与各表触发器
- `trg_soft_delete()` 与各业务表触发器
- 审计触发器函数与挂载

### 10.4 P1 演进（`memories` 表）

回忆墙开始时新增 `V4__add_memories.sql`，结构：

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` PK | |
| `author_id` | `uuid` FK `users` | 作者 |
| `content` | `varchar(2000)` | 正文 1–2000 字 |
| `image_asset_id` | `uuid` FK `media_assets` NULL | 单张图片 |
| `tag` | `text` | 单选预设标签 |
| `status` | `text` | `NORMAL`/`HIDDEN`/`DELETED` |
| 七元组 | — | |

P0 即在 `media_assets.purpose` 与 `admin_audit_logs.target_type` 枚举中预留 `MEMORY_IMAGE` / `MEMORY` 值，P1 不需要修改既有表。

---

## 11. 分页与查询规范

### 11.1 keyset 分页（强制）

所有列表接口使用 keyset（游标）分页，禁止 `OFFSET` 深分页（参考 PostgreSQL 性能最佳实践）：

```sql
-- 第一页
SELECT id, nickname, ...
FROM v_directory_users
WHERE created_at < current_timestamp  -- 或其他稳定排序键
ORDER BY created_at DESC, id DESC
LIMIT 21;  -- 多取 1 条判断是否有下一页

-- 后续页（传入上一页最后一条的 created_at 与 id）
SELECT id, nickname, ...
FROM v_directory_users
WHERE (created_at, id) < (:last_created_at, :last_id)
ORDER BY created_at DESC, id DESC
LIMIT 21;
```

**规则：**

1. 排序键必须包含主键 `id` 作为 tiebreaker，避免翻页重复或遗漏。
2. `page` 从 1 开始，`pageSize` 默认 20、最大 50。
3. 前端拿到 `nextCursor`（base64 编码的 `(created_at, id)`），传回时解码。

### 11.2 搜索与筛选

- 搜索结果**先应用可见性过滤**（视图已收敛），再匹配关键字。
- 关键字匹配使用 `ILIKE '%keyword%'` + `pg_trgm` 扩展索引（P0 数据量 < 1000 可暂不引入，P1 评估）。
- 禁止用搜索结果推断隐藏资料：未匹配不返回"该用户存在但隐藏"，只返回空结果。

---

## 12. 性能预期与容量规划

### 12.1 容量基线

依据 requirements §0.1，P0 预期规模不超过 1,000 名已验证用户。按此估算：

| 表 | 行数量级 | 单行均大小 | 表大小估计 |
|---|---|---|---|
| `users` | ~1,000 | ~1 KB | ~1 MB |
| `user_contacts` | ~2,000 | ~0.5 KB | ~1 MB |
| `food_map_profiles` | ~1,000 | ~0.5 KB | ~0.5 MB |
| `food_map_profile_tags` | ~5,000 | ~0.1 KB | ~0.5 MB |
| `media_assets` | ~3,000 | ~0.5 KB | ~1.5 MB |
| `city_catalog` | ~400 | ~0.2 KB | ~0.1 MB |
| `invite_codes` | ~500 | ~0.3 KB | ~0.15 MB |
| `admin_audit_logs` | ~10,000/年 | ~0.5 KB | ~5 MB/年 |

总数据量在百 MB 量级，单机 PostgreSQL 完全胜任，无需分库分表。

### 12.2 查询性能目标

依据 requirements §12.2，P95 响应时间 ≤ 800ms（不含地图 SDK 与图片下载）。索引设计应保证：

| 查询场景 | 目标执行计划 | 预期耗时 |
|---|---|---|
| 城市聚合 | `Index Only Scan` + `HashAggregate` | < 50ms |
| 城市成员列表（分页） | `Index Scan` + `LIMIT` | < 100ms |
| 同学录搜索 | `Bitmap Index Scan` + `Filter` | < 200ms |
| 用户详情 | `Index Scan` by PK | < 10ms |
| 管理员审计查询 | `Index Scan` by (actor, created_at) | < 100ms |

### 12.3 索引膨胀监控

- 关键表（`users`、`food_map_profiles`）每月跑 `pgstatindex` 检查索引膨胀率，超过 30% 触发 `REINDEX CONCURRENTLY`。
- 软删除数据 12 个月后归档到 `*_archive` 表，避免主表膨胀。

---

## 13. 备份与恢复

### 13.1 备份策略

| 类型 | 频率 | 保留 | 工具 |
|---|---|---|---|
| 全量逻辑备份 | 每日 02:00 | 14 天 | `pg_dump --format=custom` |
| WAL 归档 | 实时 | 7 天 | `pg_basebackup` + `archive_mode=on` |
| MinIO 对象备份 | 每日 03:00 | 30 天 | `mc mirror` 到异地 Bucket |

### 13.2 恢复演练

依据 requirements §13.2.13，上线前必须完成一次完整恢复演练：

1. 恢复 PostgreSQL 到指定时间点（PITR）；
2. 恢复 MinIO 对象；
3. 验证业务记录不指向不存在的活动对象（`media_assets` 外键完整性）；
4. 记录演练耗时与步骤到 `docs/` 下运维文档。

### 13.3 删除流程

依据 requirements §12.1.6，用户删除请求分两阶段：

1. **即时隐藏**：`UPDATE users SET account_status = 'DELETED', deletion_requested_at = now()`，会话立即注销，同学录与地图资料过滤掉；
2. **物理删除**：管理员按隐私流程在 30 天后执行，先清理 `media_assets` 标记 `PENDING_DELETE`，定时任务确认无引用后删 MinIO 对象，再删数据库记录。

---

## 14. 参考资料

1. 阿里巴巴集团. Java 开发手册（嵩山版）· 五、MySQL 数据库. https://github.com/alibaba/p3c
2. 冯若航. PostgreSQL 规约（2024 版）. https://vonng.com/pg/pg-convention/
3. 美团技术团队. 索引的设计规范. https://mp.weixin.qq.com/s/86pc-I6SrryEkafeeu3WbA
4. PostgreSQL Wiki. Audit Trigger. https://wiki.postgresql.org/wiki/Audit_trigger
5. Rockdata. PostgreSQL 18: UUIDv7, 更优的主键标识列. https://www.rockdata.net/zh-cn/posts/uuid-v7-introduction/
6. 字节跳动 BytePlus. RDS for PostgreSQL pg_uuidv7 扩展. https://docs.byteplus.com/zh-CN/docs/RDS_for_PG/pg_uuidv7
7. 腾讯云开发 CloudBase. PG 模式存储权限管理. https://docs.cloudbase.net/storage/pg/data-permission
8. Wener. Schema Design Notes. https://wener.me/notes/dev/design/schema

---

## 15. 变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2026-06-26 | 初版，覆盖 P0 全部 8 张表 + 枚举 + 索引 + 触发器 + 迁移 + P1 预留 |
