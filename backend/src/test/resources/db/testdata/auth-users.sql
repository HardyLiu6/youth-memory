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
    version INTEGER NOT NULL DEFAULT 0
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
