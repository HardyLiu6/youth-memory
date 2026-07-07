-- ============================================================
-- V1__init_schema.sql
-- Youth Memory - P0 initial PostgreSQL schema
--
-- Rollback for an empty local database:
--   DROP VIEW IF EXISTS v_directory_users;
--   DROP TABLE IF EXISTS contact_view_logs, admin_audit_logs, invite_codes,
--     food_map_profile_tags, food_map_profiles, media_assets, user_contacts,
--     users, city_catalog CASCADE;
--   DROP FUNCTION IF EXISTS trg_block_append_only_update();
--   DROP FUNCTION IF EXISTS trg_block_physical_delete();
--   DROP FUNCTION IF EXISTS trg_limit_food_map_profile_tags();
--   DROP FUNCTION IF EXISTS trg_set_updated_at();
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ========== trigger functions ==========
CREATE OR REPLACE FUNCTION trg_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = current_timestamp;
    NEW.version = OLD.version + 1;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION trg_block_physical_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Physical DELETE is not allowed on %. Use soft-delete workflow.',
        TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION trg_block_append_only_update()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'UPDATE is not allowed on append-only log table %.',
        TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

-- ========== city_catalog ==========
CREATE TABLE city_catalog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_code VARCHAR(12) NOT NULL,
    city_name VARCHAR(64) NOT NULL,
    province_name VARCHAR(64) NOT NULL,
    province_adcode VARCHAR(12) NOT NULL,
    city_adcode VARCHAR(12) NOT NULL,
    longitude NUMERIC(10,6) NOT NULL,
    latitude NUMERIC(10,6) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT true,
    catalog_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT uk_city_catalog_city_code UNIQUE (city_code),
    CONSTRAINT ck_city_catalog_province_adcode CHECK (length(province_adcode) > 0),
    CONSTRAINT ck_city_catalog_city_adcode CHECK (length(city_adcode) > 0),
    CONSTRAINT ck_city_catalog_longitude CHECK (longitude BETWEEN 73 AND 136),
    CONSTRAINT ck_city_catalog_latitude CHECK (latitude BETWEEN 3 AND 54),
    CONSTRAINT ck_city_catalog_version CHECK (catalog_version >= 1)
);

CREATE UNIQUE INDEX uk_city_catalog_name_province
    ON city_catalog(city_name, province_name)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_city_catalog_enabled_name
    ON city_catalog(city_name, province_name)
    WHERE deleted_at IS NULL AND enabled = true;

CREATE TRIGGER trg_city_catalog_updated_at
    BEFORE UPDATE ON city_catalog
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER trg_city_catalog_block_delete
    BEFORE DELETE ON city_catalog
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

-- ========== users ==========
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    real_name VARCHAR(64) NOT NULL,
    nickname VARCHAR(64),
    email_normalized VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'USER',
    account_status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    class_name VARCHAR(64),
    major VARCHAR(64),
    graduation_year SMALLINT,
    current_city_code VARCHAR(12),
    current_status VARCHAR(32),
    bio VARCHAR(200),
    avatar_asset_id UUID,
    directory_visible BOOLEAN NOT NULL DEFAULT false,
    show_real_name BOOLEAN NOT NULL DEFAULT false,
    show_avatar BOOLEAN NOT NULL DEFAULT false,
    rejection_reason VARCHAR(200),
    approved_at TIMESTAMPTZ,
    approved_by UUID,
    disabled_at TIMESTAMPTZ,
    disabled_by UUID,
    deletion_requested_at TIMESTAMPTZ,
    reapply_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT fk_users_current_city
        FOREIGN KEY (current_city_code) REFERENCES city_catalog(city_code)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_users_approved_by
        FOREIGN KEY (approved_by) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_users_disabled_by
        FOREIGN KEY (disabled_by) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT ck_users_role CHECK (role IN ('USER', 'ADMIN')),
    CONSTRAINT ck_users_account_status CHECK (
        account_status IN ('PENDING', 'ACTIVE', 'REJECTED', 'DISABLED', 'DELETED')
    ),
    CONSTRAINT ck_users_current_status CHECK (
        current_status IS NULL OR current_status IN (
            'WORKING',
            'POSTGRADUATE',
            'POSTGRADUATE_PREP',
            'OVERSEAS',
            'FREELANCE',
            'JOB_SEEKING',
            'OTHER'
        )
    ),
    CONSTRAINT ck_users_email_normalized CHECK (
        email_normalized = lower(email_normalized) AND length(email_normalized) > 0
    ),
    CONSTRAINT ck_users_password_hash CHECK (length(password_hash) > 0),
    CONSTRAINT ck_users_reapply_count CHECK (reapply_count >= 0),
    CONSTRAINT ck_users_graduation_year CHECK (
        graduation_year IS NULL OR graduation_year BETWEEN 1990 AND 2100
    ),
    CONSTRAINT ck_users_rejected_reason CHECK (
        account_status <> 'REJECTED' OR rejection_reason IS NOT NULL
    ),
    CONSTRAINT ck_users_deleted_request CHECK (
        account_status <> 'DELETED' OR deletion_requested_at IS NOT NULL
    )
);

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

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER trg_users_block_delete
    BEFORE DELETE ON users
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

-- ========== user_contacts ==========
CREATE TABLE user_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    contact_type VARCHAR(32) NOT NULL,
    encrypted_value BYTEA NOT NULL,
    encryption_key_id VARCHAR(64) NOT NULL,
    visible_to_active_users BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT fk_user_contacts_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_contact_type CHECK (
        contact_type IN ('WECHAT', 'QQ', 'PHONE', 'EMAIL', 'WEIBO', 'XIAOHONGSHU', 'DOUYIN', 'OTHER')
    ),
    CONSTRAINT ck_user_contacts_encrypted_value CHECK (length(encrypted_value) > 0),
    CONSTRAINT ck_user_contacts_encryption_key CHECK (length(encryption_key_id) > 0)
);

CREATE UNIQUE INDEX uk_user_contacts_user_type
    ON user_contacts(user_id, contact_type)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_user_contacts_user
    ON user_contacts(user_id)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_user_contacts_updated_at
    BEFORE UPDATE ON user_contacts
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER trg_user_contacts_block_delete
    BEFORE DELETE ON user_contacts
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

-- ========== food_map_profiles ==========
CREATE TABLE food_map_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    city_code VARCHAR(12) NOT NULL,
    location_precision VARCHAR(16) NOT NULL DEFAULT 'CITY',
    location_lat NUMERIC(10,7),
    location_lng NUMERIC(10,7),
    location_text VARCHAR(128),
    availability_status VARCHAR(32) NOT NULL,
    message VARCHAR(120),
    visible BOOLEAN NOT NULL DEFAULT false,
    moderation_status VARCHAR(16) NOT NULL DEFAULT 'NORMAL',
    hidden_at TIMESTAMPTZ,
    hidden_by UUID,
    privacy_policy_version VARCHAR(32),
    privacy_confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT fk_food_map_profiles_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_food_map_profiles_city
        FOREIGN KEY (city_code) REFERENCES city_catalog(city_code)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_food_map_profiles_hidden_by
        FOREIGN KEY (hidden_by) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT ck_food_map_profiles_availability CHECK (
        availability_status IN ('OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY')
    ),
    CONSTRAINT ck_location_precision CHECK (
        location_precision IN ('CITY', 'DISTRICT', 'PRECISE')
    ),
    CONSTRAINT ck_food_map_profiles_moderation CHECK (
        moderation_status IN ('NORMAL', 'HIDDEN')
    ),
    CONSTRAINT ck_food_map_profiles_message CHECK (
        message IS NULL OR length(message) <= 120
    ),
    CONSTRAINT ck_food_map_profiles_location_scope CHECK (
        (
            location_precision = 'CITY'
            AND location_lat IS NULL
            AND location_lng IS NULL
        )
        OR (
            location_precision IN ('DISTRICT', 'PRECISE')
            AND location_lat IS NOT NULL
            AND location_lng IS NOT NULL
        )
    ),
    CONSTRAINT ck_food_map_profiles_latitude CHECK (
        location_lat IS NULL OR location_lat BETWEEN 3 AND 54
    ),
    CONSTRAINT ck_food_map_profiles_longitude CHECK (
        location_lng IS NULL OR location_lng BETWEEN 73 AND 136
    ),
    CONSTRAINT ck_food_map_profiles_visible_privacy CHECK (
        visible = false OR (privacy_policy_version IS NOT NULL AND privacy_confirmed_at IS NOT NULL)
    ),
    CONSTRAINT ck_food_map_profiles_hidden_at CHECK (
        moderation_status <> 'HIDDEN' OR hidden_at IS NOT NULL
    ),
    CONSTRAINT ck_food_map_profiles_privacy_version CHECK (
        privacy_policy_version IS NULL OR length(privacy_policy_version) > 0
    )
);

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

CREATE TRIGGER trg_food_map_profiles_updated_at
    BEFORE UPDATE ON food_map_profiles
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER trg_food_map_profiles_block_delete
    BEFORE DELETE ON food_map_profiles
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

-- ========== food_map_profile_tags ==========
CREATE TABLE food_map_profile_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL,
    tag VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT fk_food_map_profile_tags_profile
        FOREIGN KEY (profile_id) REFERENCES food_map_profiles(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_food_map_profile_tags_tag CHECK (
        tag IN ('COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER')
    )
);

CREATE UNIQUE INDEX uk_food_map_profile_tags_profile_tag
    ON food_map_profile_tags(profile_id, tag)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_food_map_profile_tags_tag_profile
    ON food_map_profile_tags(tag, profile_id)
    WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION trg_limit_food_map_profile_tags()
RETURNS TRIGGER AS $$
DECLARE
    active_tag_count INTEGER;
BEGIN
    IF NEW.deleted_at IS NOT NULL THEN
        RETURN NEW;
    END IF;

    SELECT count(*)
    INTO active_tag_count
    FROM food_map_profile_tags
    WHERE profile_id = NEW.profile_id
      AND deleted_at IS NULL
      AND id <> NEW.id;

    IF active_tag_count >= 5 THEN
        RAISE EXCEPTION 'Each food map profile can have at most 5 active tags.';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_food_map_profile_tags_limit
    BEFORE INSERT OR UPDATE ON food_map_profile_tags
    FOR EACH ROW EXECUTE FUNCTION trg_limit_food_map_profile_tags();

CREATE TRIGGER trg_food_map_profile_tags_updated_at
    BEFORE UPDATE ON food_map_profile_tags
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER trg_food_map_profile_tags_block_delete
    BEFORE DELETE ON food_map_profile_tags
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

-- ========== media_assets ==========
CREATE TABLE media_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL,
    bucket_name VARCHAR(64) NOT NULL,
    object_key VARCHAR(512) NOT NULL,
    content_type VARCHAR(64) NOT NULL,
    size_bytes BIGINT NOT NULL,
    width INTEGER,
    height INTEGER,
    sha256 CHAR(64) NOT NULL,
    purpose VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'TEMPORARY',
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT fk_media_assets_owner
        FOREIGN KEY (owner_id) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_media_purpose CHECK (purpose IN ('AVATAR', 'SITE_IMAGE')),
    CONSTRAINT ck_media_assets_status CHECK (
        status IN ('TEMPORARY', 'ACTIVE', 'PENDING_DELETE', 'DELETED')
    ),
    CONSTRAINT ck_media_assets_size CHECK (size_bytes > 0),
    CONSTRAINT ck_media_assets_width CHECK (width IS NULL OR width > 0),
    CONSTRAINT ck_media_assets_height CHECK (height IS NULL OR height > 0),
    CONSTRAINT ck_media_assets_content_type CHECK (
        content_type IN ('image/jpeg', 'image/png', 'image/webp')
    ),
    CONSTRAINT ck_media_assets_sha256 CHECK (sha256 ~ '^[0-9a-f]{64}$')
);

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

ALTER TABLE users
    ADD CONSTRAINT fk_users_avatar_asset
    FOREIGN KEY (avatar_asset_id) REFERENCES media_assets(id)
    ON UPDATE CASCADE ON DELETE SET NULL
    DEFERRABLE INITIALLY IMMEDIATE;

CREATE TRIGGER trg_media_assets_updated_at
    BEFORE UPDATE ON media_assets
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER trg_media_assets_block_delete
    BEFORE DELETE ON media_assets
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

-- ========== invite_codes ==========
CREATE TABLE invite_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code_hash CHAR(64) NOT NULL,
    hash_algorithm VARCHAR(32) NOT NULL DEFAULT 'HMAC_SHA256',
    max_uses INTEGER NOT NULL DEFAULT 1,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ,
    disabled BOOLEAN NOT NULL DEFAULT false,
    disabled_at TIMESTAMPTZ,
    disabled_by UUID,
    note VARCHAR(128),
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT fk_invite_codes_disabled_by
        FOREIGN KEY (disabled_by) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT fk_invite_codes_created_by
        FOREIGN KEY (created_by) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT ck_invite_codes_hash_algorithm CHECK (hash_algorithm = 'HMAC_SHA256'),
    CONSTRAINT ck_invite_codes_hash CHECK (code_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_invite_codes_max_uses CHECK (max_uses >= 1),
    CONSTRAINT ck_invite_codes_used_count CHECK (used_count >= 0 AND used_count <= max_uses),
    CONSTRAINT ck_invite_codes_disabled_at CHECK (disabled = false OR disabled_at IS NOT NULL)
);

CREATE UNIQUE INDEX uk_invite_codes_hash
    ON invite_codes(code_hash)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_invite_codes_creator
    ON invite_codes(created_by)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_invite_codes_active
    ON invite_codes(disabled, expires_at)
    WHERE deleted_at IS NULL;

CREATE TRIGGER trg_invite_codes_updated_at
    BEFORE UPDATE ON invite_codes
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER trg_invite_codes_block_delete
    BEFORE DELETE ON invite_codes
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

-- ========== admin_audit_logs ==========
CREATE TABLE admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID NOT NULL,
    actor_ip INET,
    target_type VARCHAR(32) NOT NULL,
    target_id UUID NOT NULL,
    action VARCHAR(32) NOT NULL,
    reason_summary VARCHAR(200),
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    CONSTRAINT fk_admin_audit_logs_actor
        FOREIGN KEY (actor_id) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_admin_audit_logs_target_type CHECK (
        target_type IN ('USER', 'FOOD_MAP_PROFILE', 'INVITE_CODE', 'MEDIA_ASSET')
    ),
    CONSTRAINT ck_admin_audit_logs_action CHECK (
        action IN (
            'APPROVE',
            'REJECT',
            'DISABLE',
            'ENABLE',
            'HIDE',
            'RESTORE',
            'INVITE_CREATE',
            'INVITE_DISABLE',
            'DELETE_REQUEST',
            'MEDIA_DELETE'
        )
    )
);

CREATE INDEX idx_admin_audit_logs_actor
    ON admin_audit_logs(actor_id, created_at DESC);

CREATE INDEX idx_admin_audit_logs_target
    ON admin_audit_logs(target_type, target_id, created_at DESC);

CREATE INDEX idx_admin_audit_logs_action
    ON admin_audit_logs(action, created_at DESC);

CREATE TRIGGER trg_admin_audit_logs_block_update
    BEFORE UPDATE ON admin_audit_logs
    FOR EACH ROW EXECUTE FUNCTION trg_block_append_only_update();

CREATE TRIGGER trg_admin_audit_logs_block_delete
    BEFORE DELETE ON admin_audit_logs
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

-- ========== contact_view_logs ==========
CREATE TABLE contact_view_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    viewer_id UUID NOT NULL,
    target_user_id UUID NOT NULL,
    contact_type VARCHAR(32) NOT NULL,
    viewer_ip INET,
    user_agent VARCHAR(512),
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    CONSTRAINT fk_contact_view_logs_viewer
        FOREIGN KEY (viewer_id) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_contact_view_logs_target_user
        FOREIGN KEY (target_user_id) REFERENCES users(id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_contact_view_logs_contact_type CHECK (
        contact_type IN ('WECHAT', 'QQ', 'PHONE', 'EMAIL', 'WEIBO', 'XIAOHONGSHU', 'DOUYIN', 'OTHER')
    ),
    CONSTRAINT ck_contact_view_logs_viewer_target CHECK (viewer_id <> target_user_id)
);

CREATE INDEX idx_contact_view_logs_viewer
    ON contact_view_logs(viewer_id, created_at DESC);

CREATE INDEX idx_contact_view_logs_target
    ON contact_view_logs(target_user_id, created_at DESC);

CREATE INDEX idx_contact_view_logs_frequency
    ON contact_view_logs(viewer_id, target_user_id, contact_type, created_at DESC);

CREATE TRIGGER trg_contact_view_logs_block_update
    BEFORE UPDATE ON contact_view_logs
    FOR EACH ROW EXECUTE FUNCTION trg_block_append_only_update();

CREATE TRIGGER trg_contact_view_logs_block_delete
    BEFORE DELETE ON contact_view_logs
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

-- ========== safe directory view ==========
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
