DROP TABLE IF EXISTS admin_audit_logs;
DROP TABLE IF EXISTS member_activity_events;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,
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
    version INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT ck_users_disabled_status_pair CHECK (
        (account_status = 'DISABLED' AND disabled_previous_status IS NOT NULL
            AND disabled_previous_status IN ('PENDING', 'ACTIVE', 'REJECTED'))
        OR (account_status <> 'DISABLED' AND disabled_previous_status IS NULL)
    )
);

CREATE UNIQUE INDEX uk_users_email_normalized ON users(email_normalized);
CREATE INDEX idx_users_account_status ON users(account_status);

CREATE TABLE member_activity_events (
    id VARCHAR(36) PRIMARY KEY,
    actor_user_id VARCHAR(36) NOT NULL,
    activity_type VARCHAR(48) NOT NULL,
    visibility_scope VARCHAR(24) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    suppressed_at TIMESTAMP WITH TIME ZONE
);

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
    class_name, major, graduation_year, directory_visible, show_real_name, show_avatar
) VALUES (
    '00000000-0000-0000-0000-000000000105', '二次待审', '待二', 'pending2@example.com',
    '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2',
    'USER', 'PENDING', '软工二班', '软件工程', 2026, false, false, false
);

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, rejection_reason, reapply_count
) VALUES (
    '00000000-0000-0000-0000-000000000106', '被拒同学', '拒拒', 'rejected@example.com',
    '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2',
    'USER', 'REJECTED', '旧班级', '旧专业', 2024,
    '联系 old.student@example.com 或 13800138000，邀请码 INVITE-SECRET，对象键 private/users/106/id-card.jpg，URL https://cdn.example.com/private/id-card.jpg',
    1
);
