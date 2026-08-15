-- 名片样式与受控自定义背景。背景资源由独立媒体生命周期绑定，普通样式更新不接收资源主键。

ALTER TABLE media_assets
    DROP CONSTRAINT ck_media_purpose;

ALTER TABLE media_assets
    ADD CONSTRAINT ck_media_purpose CHECK (
        purpose IN ('AVATAR', 'SITE_IMAGE', 'PROFILE_CARD_BACKGROUND')
    );

CREATE TABLE user_card_styles (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    background VARCHAR(16) NOT NULL,
    background_asset_id UUID REFERENCES media_assets(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    accent VARCHAR(16) NOT NULL,
    avatar_shape VARCHAR(16) NOT NULL,
    show_avatar BOOLEAN NOT NULL,
    show_real_name_badge BOOLEAN NOT NULL,
    show_bio BOOLEAN NOT NULL,
    show_city BOOLEAN NOT NULL,
    show_graduation_year BOOLEAN NOT NULL,
    show_class_name BOOLEAN NOT NULL,
    show_current_status BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT ck_user_card_style_background CHECK (
        background IN ('GRAIN', 'FILMSTRIP', 'CONTOUR', 'BLUEPRINT', 'CAMPUS', 'WARM', 'CUSTOM')
    ),
    CONSTRAINT ck_user_card_style_accent CHECK (
        accent IN ('DEFAULT', 'FILM', 'BLUE', 'GREEN')
    ),
    CONSTRAINT ck_user_card_style_avatar_shape CHECK (
        avatar_shape IN ('CIRCLE', 'SQUIRCLE')
    ),
    CONSTRAINT ck_user_card_style_custom CHECK (
        (background = 'CUSTOM' AND background_asset_id IS NOT NULL)
        OR (background <> 'CUSTOM' AND background_asset_id IS NULL)
    )
);

CREATE TRIGGER trg_user_card_styles_updated_at
    BEFORE UPDATE ON user_card_styles
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

CREATE TRIGGER trg_user_card_styles_block_delete
    BEFORE DELETE ON user_card_styles
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

COMMENT ON TABLE user_card_styles IS '用户名片展示样式与字段展示开关';
COMMENT ON COLUMN user_card_styles.id IS '名片样式主键';
COMMENT ON COLUMN user_card_styles.user_id IS '样式所属用户';
COMMENT ON COLUMN user_card_styles.background IS '背景样式枚举';
COMMENT ON COLUMN user_card_styles.background_asset_id IS '自定义背景媒体资源主键';
COMMENT ON COLUMN user_card_styles.accent IS '内容强调色枚举';
COMMENT ON COLUMN user_card_styles.avatar_shape IS '头像展示形状枚举';
COMMENT ON COLUMN user_card_styles.show_avatar IS '是否展示头像';
COMMENT ON COLUMN user_card_styles.show_real_name_badge IS '是否展示真实姓名徽标';
COMMENT ON COLUMN user_card_styles.show_bio IS '是否展示个人简介';
COMMENT ON COLUMN user_card_styles.show_city IS '是否展示当前城市';
COMMENT ON COLUMN user_card_styles.show_graduation_year IS '是否展示毕业年份';
COMMENT ON COLUMN user_card_styles.show_class_name IS '是否展示班级';
COMMENT ON COLUMN user_card_styles.show_current_status IS '是否展示当前状态';
COMMENT ON COLUMN user_card_styles.created_at IS '创建时间';
COMMENT ON COLUMN user_card_styles.updated_at IS '更新时间';
COMMENT ON COLUMN user_card_styles.created_by IS '创建操作者';
COMMENT ON COLUMN user_card_styles.updated_by IS '最后更新操作者';
COMMENT ON COLUMN user_card_styles.deleted_at IS '软删除时间';
COMMENT ON COLUMN user_card_styles.version IS '乐观锁版本号';
