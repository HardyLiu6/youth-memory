DROP TABLE IF EXISTS invite_codes;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
    id UUID PRIMARY KEY,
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
    approved_at TIMESTAMP WITH TIME ZONE,
    approved_by UUID,
    disabled_at TIMESTAMP WITH TIME ZONE,
    disabled_by UUID,
    disabled_previous_status VARCHAR(16),
    deletion_requested_at TIMESTAMP WITH TIME ZONE,
    reapply_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMP WITH TIME ZONE,
    version INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX uk_users_email_normalized ON users(email_normalized);
CREATE INDEX idx_users_email_active ON users(email_normalized, deleted_at);

CREATE TABLE invite_codes (
    id UUID DEFAULT RANDOM_UUID() PRIMARY KEY,
    code_hash CHAR(64) NOT NULL,
    hash_algorithm VARCHAR(32) NOT NULL DEFAULT 'HMAC_SHA256',
    max_uses INTEGER NOT NULL DEFAULT 1,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMP WITH TIME ZONE,
    disabled BOOLEAN NOT NULL DEFAULT false,
    disabled_at TIMESTAMP WITH TIME ZONE,
    disabled_by UUID,
    note VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by UUID,
    updated_by UUID,
    deleted_at TIMESTAMP WITH TIME ZONE,
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT ck_invite_codes_hash_algorithm CHECK (hash_algorithm = 'HMAC_SHA256'),
    CONSTRAINT ck_invite_codes_hash CHECK (REGEXP_LIKE(code_hash, '^[0-9a-f]{64}$')),
    CONSTRAINT ck_invite_codes_max_uses CHECK (max_uses >= 1),
    CONSTRAINT ck_invite_codes_used_count CHECK (used_count >= 0 AND used_count <= max_uses),
    CONSTRAINT ck_invite_codes_disabled_at CHECK (disabled = false OR disabled_at IS NOT NULL)
);

CREATE UNIQUE INDEX uk_invite_codes_hash ON invite_codes(code_hash);

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, directory_visible, show_real_name, show_avatar
) VALUES (
    '00000000-0000-0000-0000-000000000101', '张三', '三三', 'student@example.com',
    '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2',
    'USER', 'ACTIVE', '计科一班', '计算机科学与技术', 2024, true, true, true
);

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, directory_visible, show_real_name, show_avatar
) VALUES (
    '00000000-0000-0000-0000-000000000102', '管理员', '馆长', 'admin@example.com',
    '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2',
    'ADMIN', 'ACTIVE', '计科一班', '计算机科学与技术', 2024, true, true, true
);

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, directory_visible, show_real_name, show_avatar
) VALUES (
    '00000000-0000-0000-0000-000000000103', '待审同学', '待待', 'pending@example.com',
    '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2',
    'USER', 'PENDING', '计科一班', '计算机科学与技术', 2024, false, false, false
);

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    disabled_previous_status, class_name, major, graduation_year,
    directory_visible, show_real_name, show_avatar
) VALUES (
    '00000000-0000-0000-0000-000000000104', '禁用同学', '停停', 'disabled@example.com',
    '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2',
    'USER', 'DISABLED', 'ACTIVE', '计科一班', '计算机科学与技术', 2024, false, false, false
);

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, directory_visible, show_real_name, show_avatar,
    rejection_reason, approved_at, approved_by, disabled_at, disabled_by, reapply_count
) VALUES (
    '00000000-0000-0000-0000-000000000105', '被拒同学', '拒拒', 'rejected@example.com',
    '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2',
    'USER', 'REJECTED', '计科一班', '计算机科学与技术', 2024, false, false, false,
    '请补充真实班级信息',
    TIMESTAMP WITH TIME ZONE '2026-07-01 12:00:00+00',
    '00000000-0000-0000-0000-000000000102',
    TIMESTAMP WITH TIME ZONE '2026-07-02 12:00:00+00',
    '00000000-0000-0000-0000-000000000102',
    1
);

INSERT INTO invite_codes (
    id, code_hash, hash_algorithm, max_uses, used_count, expires_at, disabled, note
) VALUES (
    '00000000-0000-0000-0000-000000000501',
    '1fef3a913fdfcb50eeb67ad1f1dc3bd442eb487bcc8bbe73d0c1ba784a41d57e',
    'HMAC_SHA256',
    3,
    0,
    TIMESTAMP WITH TIME ZONE '2099-01-01 00:00:00+00',
    false,
    'registration integration fixture'
);
