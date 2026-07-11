INSERT INTO users (id, real_name, email_normalized, password_hash, role, account_status)
VALUES
    ('10000000-0000-0000-0000-000000000001', '查看者', 'viewer@example.test', 'hash', 'USER', 'ACTIVE'),
    ('10000000-0000-0000-0000-000000000002', '目标用户', 'target@example.test', 'hash', 'USER', 'ACTIVE'),
    ('10000000-0000-0000-0000-000000000003', '其他用户', 'other@example.test', 'hash', 'USER', 'ACTIVE')
ON CONFLICT (id) DO NOTHING;
