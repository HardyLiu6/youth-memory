-- ============================================================
-- V1__init_schema.sql
-- 青春档案馆 · 初始化数据库结构
-- 对应需求文档 §8 数据模型
-- ============================================================

-- ========== 枚举类型 ==========
CREATE TYPE user_role AS ENUM ('USER', 'ADMIN');
CREATE TYPE account_status AS ENUM ('PENDING', 'ACTIVE', 'REJECTED', 'DISABLED', 'DELETED');
CREATE TYPE current_status AS ENUM ('WORKING', 'POSTGRADUATE', 'POSTGRADUATE_PREP', 'OVERSEAS', 'FREELANCE', 'JOB_SEEKING', 'OTHER');
CREATE TYPE contact_type AS ENUM ('WECHAT', 'QQ', 'PHONE', 'EMAIL', 'WEIBO', 'XIAOHONGSHU', 'DOUYIN', 'OTHER');
CREATE TYPE availability_status AS ENUM ('OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY');
CREATE TYPE food_tag AS ENUM ('COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER');
CREATE TYPE moderation_status AS ENUM ('NORMAL', 'HIDDEN');
CREATE TYPE location_precision AS ENUM ('CITY', 'DISTRICT', 'PRECISE');
CREATE TYPE media_purpose AS ENUM ('AVATAR', 'MEMORY_IMAGE', 'SITE_IMAGE');
CREATE TYPE media_status AS ENUM ('TEMPORARY', 'ACTIVE', 'PENDING_DELETE', 'DELETED');
CREATE TYPE memory_tag AS ENUM ('MILITARY_TRAINING', 'CLASSROOM', 'DORMITORY', 'CLUB', 'DINING', 'COMPETITION', 'INTERNSHIP', 'GRADUATION_PHOTO', 'GRADUATION_CEREMONY', 'LIBRARY', 'CANTEEN', 'SPORTS_GROUND', 'OTHER');
CREATE TYPE memory_status AS ENUM ('NORMAL', 'HIDDEN', 'DELETED');

-- ========== 通用 updated_at 触发器函数 ==========
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ========== users ==========
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  real_name       VARCHAR(64),
  nickname        VARCHAR(64),
  email_normalized VARCHAR(320) NOT NULL,
  password_hash   VARCHAR(255) NOT NULL,
  role            user_role NOT NULL DEFAULT 'USER',
  account_status  account_status NOT NULL DEFAULT 'PENDING',
  class_name      VARCHAR(64),
  major           VARCHAR(128),
  graduation_year SMALLINT,
  current_city_code VARCHAR(12),
  current_status  current_status,
  bio             VARCHAR(500),
  avatar_asset_id UUID,
  directory_visible BOOLEAN NOT NULL DEFAULT FALSE,
  show_real_name  BOOLEAN NOT NULL DEFAULT FALSE,
  show_avatar     BOOLEAN NOT NULL DEFAULT FALSE,
  rejection_reason VARCHAR(500),
  approved_at     TIMESTAMPTZ,
  disabled_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_email CHECK (email_normalized = lower(email_normalized) AND email_normalized <> ''),
  CONSTRAINT chk_graduation_year CHECK (graduation_year IS NULL OR (graduation_year >= 1990 AND graduation_year <= 2100))
);

CREATE UNIQUE INDEX idx_users_email_normalized ON users(email_normalized);
CREATE INDEX idx_users_account_status ON users(account_status);
CREATE INDEX idx_users_directory_visible ON users(directory_visible) WHERE account_status = 'ACTIVE';
CREATE INDEX idx_users_graduation_year ON users(graduation_year);
CREATE INDEX idx_users_class_name ON users(class_name);

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ========== user_contacts ==========
CREATE TABLE user_contacts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_type    contact_type NOT NULL,
  encrypted_value BYTEA NOT NULL,
  visible_to_active_users BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uk_user_contact_type UNIQUE (user_id, contact_type)
);

CREATE INDEX idx_user_contacts_user_id ON user_contacts(user_id);

CREATE TRIGGER trg_user_contacts_updated_at BEFORE UPDATE ON user_contacts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ========== city_catalog ==========
CREATE TABLE city_catalog (
  city_code       VARCHAR(12) PRIMARY KEY,
  city_name       VARCHAR(64) NOT NULL,
  province_name   VARCHAR(64) NOT NULL,
  longitude       DECIMAL(10,7) NOT NULL,
  latitude        DECIMAL(10,7) NOT NULL,
  enabled         BOOLEAN NOT NULL DEFAULT TRUE,
  version         INTEGER NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_city_catalog_enabled ON city_catalog(enabled);

CREATE TRIGGER trg_city_catalog_updated_at BEFORE UPDATE ON city_catalog
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ========== food_map_profiles ==========
CREATE TABLE food_map_profiles (
  user_id                 UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  city_code               VARCHAR(12) NOT NULL REFERENCES city_catalog(city_code),
  location_lat            DECIMAL(10,7),
  location_lng            DECIMAL(10,7),
  location_text           VARCHAR(128),
  location_precision      location_precision NOT NULL DEFAULT 'CITY',
  availability_status     availability_status,
  message                 VARCHAR(120),
  visible                 BOOLEAN NOT NULL DEFAULT FALSE,
  moderation_status       moderation_status NOT NULL DEFAULT 'NORMAL',
  privacy_policy_version  VARCHAR(16),
  privacy_confirmed_at    TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_location_precise CHECK (
    location_precision = 'CITY' OR
    (location_lat IS NOT NULL AND location_lng IS NOT NULL)
  ),
  CONSTRAINT chk_location_lat_range CHECK (location_lat IS NULL OR (location_lat BETWEEN 3 AND 54)),
  CONSTRAINT chk_location_lng_range CHECK (location_lng IS NULL OR (location_lng BETWEEN 73 AND 136)),
  CONSTRAINT chk_message_no_contact CHECK (message IS NULL OR length(message) <= 120)
);

CREATE INDEX idx_fm_visible_city ON food_map_profiles(city_code)
  WHERE visible = TRUE AND moderation_status = 'NORMAL';

CREATE TRIGGER trg_food_map_profiles_updated_at BEFORE UPDATE ON food_map_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ========== food_map_profile_tags ==========
CREATE TABLE food_map_profile_tags (
  profile_user_id UUID NOT NULL REFERENCES food_map_profiles(user_id) ON DELETE CASCADE,
  tag             food_tag NOT NULL,
  PRIMARY KEY (profile_user_id, tag)
);

CREATE INDEX idx_fm_tags_tag ON food_map_profile_tags(tag);

-- ========== media_assets ==========
CREATE TABLE media_assets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bucket_name     VARCHAR(64) NOT NULL,
  object_key      VARCHAR(512) NOT NULL,
  content_type    VARCHAR(128) NOT NULL,
  size_bytes      BIGINT NOT NULL,
  width           INTEGER,
  height          INTEGER,
  sha256          VARCHAR(64) NOT NULL,
  purpose         media_purpose NOT NULL,
  status          media_status NOT NULL DEFAULT 'TEMPORARY',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ,
  CONSTRAINT uk_bucket_object UNIQUE (bucket_name, object_key),
  CONSTRAINT chk_size_positive CHECK (size_bytes > 0)
);

CREATE INDEX idx_media_owner_id ON media_assets(owner_id);
CREATE INDEX idx_media_purpose_status ON media_assets(purpose, status);
CREATE INDEX idx_media_sha256 ON media_assets(sha256);

-- ========== invite_codes ==========
CREATE TABLE invite_codes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash       VARCHAR(255) NOT NULL UNIQUE,
  max_uses        INTEGER NOT NULL DEFAULT 1,
  used_count      INTEGER NOT NULL DEFAULT 0,
  expires_at      TIMESTAMPTZ,
  disabled        BOOLEAN NOT NULL DEFAULT FALSE,
  created_by      UUID NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_max_uses CHECK (max_uses >= 1),
  CONSTRAINT chk_used_count CHECK (used_count >= 0 AND used_count <= max_uses)
);

CREATE INDEX idx_invite_codes_disabled ON invite_codes(disabled);
CREATE INDEX idx_invite_codes_expires ON invite_codes(expires_at) WHERE disabled = FALSE;

CREATE TRIGGER trg_invite_codes_updated_at BEFORE UPDATE ON invite_codes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ========== memories (P1 预留) ==========
CREATE TABLE memories (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           VARCHAR(64) NOT NULL,
  content         TEXT NOT NULL,
  image_asset_id  UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  tag             memory_tag,
  memory_date     DATE,
  status          memory_status NOT NULL DEFAULT 'NORMAL',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_content_length CHECK (length(content) >= 1 AND length(content) <= 2000)
);

CREATE INDEX idx_memories_author_id ON memories(author_id);
CREATE INDEX idx_memories_status_created ON memories(status, created_at DESC) WHERE status = 'NORMAL';

CREATE TRIGGER trg_memories_updated_at BEFORE UPDATE ON memories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ========== admin_audit_logs ==========
CREATE TABLE admin_audit_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id        UUID NOT NULL REFERENCES users(id),
  target_type     VARCHAR(32) NOT NULL,
  target_id       UUID NOT NULL,
  action          VARCHAR(64) NOT NULL,
  reason_summary  VARCHAR(500),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_admin_id ON admin_audit_logs(admin_id);
CREATE INDEX idx_audit_created_at ON admin_audit_logs(created_at DESC);

-- ========== contact_view_logs ==========
CREATE TABLE contact_view_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  viewer_id       UUID NOT NULL REFERENCES users(id),
  target_user_id  UUID NOT NULL REFERENCES users(id),
  contact_type    contact_type NOT NULL,
  ip_address      VARCHAR(45),
  user_agent      VARCHAR(512),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_contact_view_viewer_id ON contact_view_logs(viewer_id);
CREATE INDEX idx_contact_view_target_user ON contact_view_logs(target_user_id);
CREATE INDEX idx_contact_view_created_at ON contact_view_logs(created_at DESC);
CREATE INDEX idx_contact_view_freq ON contact_view_logs(viewer_id, target_user_id, contact_type, created_at DESC);
