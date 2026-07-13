DROP TABLE IF EXISTS admin_audit_logs;
DROP TABLE IF EXISTS invite_codes;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,
    real_name VARCHAR(64) NOT NULL,
    nickname VARCHAR(64),
    email_normalized VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL,
    account_status VARCHAR(16) NOT NULL,
    class_name VARCHAR(64),
    major VARCHAR(64),
    graduation_year SMALLINT,
    current_city_code VARCHAR(12),
    current_status VARCHAR(32),
    bio VARCHAR(200),
    avatar_asset_id VARCHAR(36),
    directory_visible BOOLEAN NOT NULL DEFAULT false,
    show_real_name BOOLEAN NOT NULL DEFAULT false,
    show_avatar BOOLEAN NOT NULL DEFAULT false,
    rejection_reason VARCHAR(200),
    approved_at TIMESTAMP WITH TIME ZONE,
    approved_by VARCHAR(36),
    disabled_at TIMESTAMP WITH TIME ZONE,
    disabled_by VARCHAR(36),
    disabled_previous_status VARCHAR(16),
    deletion_requested_at TIMESTAMP WITH TIME ZONE,
    reapply_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(36),
    updated_by VARCHAR(36),
    deleted_at TIMESTAMP WITH TIME ZONE,
    version INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE invite_codes (
    id VARCHAR(36) PRIMARY KEY,
    code_hash CHAR(64) NOT NULL,
    hash_algorithm VARCHAR(32) NOT NULL DEFAULT 'HMAC_SHA256',
    max_uses INTEGER NOT NULL DEFAULT 1,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMP WITH TIME ZONE,
    disabled BOOLEAN NOT NULL DEFAULT false,
    disabled_at TIMESTAMP WITH TIME ZONE,
    disabled_by VARCHAR(36),
    note VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(36),
    updated_by VARCHAR(36),
    deleted_at TIMESTAMP WITH TIME ZONE,
    version INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX uk_admin_invite_hash ON invite_codes(code_hash);

CREATE TABLE admin_audit_logs (
    id VARCHAR(36) PRIMARY KEY,
    actor_id VARCHAR(36) NOT NULL,
    actor_ip VARCHAR(64),
    target_type VARCHAR(32) NOT NULL,
    target_id VARCHAR(36) NOT NULL,
    action VARCHAR(32) NOT NULL,
    reason_summary VARCHAR(200),
    metadata CLOB,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO users (id, real_name, email_normalized, password_hash, role, account_status) VALUES
('00000000-0000-0000-0000-000000000501', '管理员', 'invite-admin@example.com', '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'ADMIN', 'ACTIVE'),
('00000000-0000-0000-0000-000000000502', '普通用户', 'invite-user@example.com', '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'ACTIVE');

INSERT INTO invite_codes (id, code_hash, max_uses, used_count, disabled, disabled_at, created_at, created_by, note) VALUES
('00000000-0000-0000-0000-000000000511', REPEAT('1', 64), 1, 0, false, null, TIMESTAMP WITH TIME ZONE '2026-07-10 10:00:00+00', '00000000-0000-0000-0000-000000000501', '第一批'),
('00000000-0000-0000-0000-000000000512', REPEAT('2', 64), 2, 1, false, null, TIMESTAMP WITH TIME ZONE '2026-07-10 10:00:00+00', '00000000-0000-0000-0000-000000000501', '同时间第二条'),
('00000000-0000-0000-0000-000000000513', REPEAT('3', 64), 1, 0, true, TIMESTAMP WITH TIME ZONE '2026-07-11 10:00:00+00', TIMESTAMP WITH TIME ZONE '2026-07-09 10:00:00+00', '00000000-0000-0000-0000-000000000501', '已停用');
