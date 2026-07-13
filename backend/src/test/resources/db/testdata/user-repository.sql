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

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, directory_visible, show_real_name, show_avatar
) VALUES (
    '00000000-0000-0000-0000-000000000001', '张三', '三三', 'student@example.com', 'hash',
    'USER', 'ACTIVE', '计科一班', '计算机科学与技术', 2024, true, true, true
);

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, directory_visible, show_real_name, show_avatar
) VALUES (
    '00000000-0000-0000-0000-000000000002', '李四', '四四', 'another@example.com', 'hash',
    'USER', 'PENDING', '计科一班', '计算机科学与技术', 2024, false, false, false
);

INSERT INTO users (
    id, real_name, email_normalized, password_hash, role, account_status, deleted_at
) VALUES (
    '00000000-0000-0000-0000-000000000003', '王五', 'deleted@example.com', 'hash',
    'USER', 'ACTIVE', CURRENT_TIMESTAMP
);

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, rejection_reason, approved_at, approved_by,
    disabled_at, disabled_by, reapply_count
) VALUES (
    '00000000-0000-0000-0000-000000000004', '被拒同学', '拒拒', 'rejected@example.com', 'hash',
    'USER', 'REJECTED', '旧班级', '旧专业', 2024, '请补充真实班级信息',
    TIMESTAMP WITH TIME ZONE '2026-07-01 00:00:00+00',
    '00000000-0000-0000-0000-000000000001',
    TIMESTAMP WITH TIME ZONE '2026-07-02 00:00:00+00',
    '00000000-0000-0000-0000-000000000001',
    1
);

INSERT INTO users (
    id, real_name, email_normalized, password_hash, role, account_status
) VALUES (
    '00000000-0000-0000-0000-000000000005', '普通占用者', 'occupied-admin@example.com', 'original-hash',
    'USER', 'ACTIVE'
);
