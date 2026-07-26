TRUNCATE TABLE contact_view_logs, admin_audit_logs, invite_codes, food_map_profile_tags,
    food_map_profiles, media_assets, user_contacts, users, city_catalog CASCADE;

INSERT INTO city_catalog (
    id, city_code, city_name, province_name, province_adcode, city_adcode,
    longitude, latitude, enabled
) VALUES (
    'a0000000-0000-0000-0000-000000000001',
    '310100',
    '上海市',
    '上海市',
    '310000',
    '310100',
    121.473667,
    31.230525,
    true
);

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    rejection_reason, deletion_requested_at, disabled_previous_status,
    directory_visible, show_real_name, show_avatar
) VALUES
    ('a1000000-0000-0000-0000-000000000001', '活跃成员', '活跃', 'matrix-active@example.test',
     'test-password-hash', 'USER', 'ACTIVE', null, null, null, false, false, false),
    ('a1000000-0000-0000-0000-000000000002', '待审核成员', '待审', 'matrix-pending@example.test',
     'test-password-hash', 'USER', 'PENDING', null, null, null, false, false, false),
    ('a1000000-0000-0000-0000-000000000003', '被拒成员', '被拒', 'matrix-rejected@example.test',
     'test-password-hash', 'USER', 'REJECTED', '请补充审核资料', null, null, false, false, false),
    ('a1000000-0000-0000-0000-000000000004', '禁用成员', '禁用', 'matrix-disabled@example.test',
     'test-password-hash', 'USER', 'ACTIVE', null, null, null, false, false, false),
    ('a1000000-0000-0000-0000-000000000005', '删除成员', '删除', 'matrix-deleted@example.test',
     'test-password-hash', 'USER', 'ACTIVE', null, null, null, false, false, false),
    ('a1000000-0000-0000-0000-000000000006', '目录目标', '目标', 'matrix-target@example.test',
     'test-password-hash', 'USER', 'ACTIVE', null, null, null, true, true, false),
    ('a2000000-0000-0000-0000-000000000001', '活跃管理员', '管理', 'matrix-admin-active@example.test',
     'test-password-hash', 'ADMIN', 'ACTIVE', null, null, null, false, false, false),
    ('a2000000-0000-0000-0000-000000000002', '待审核管理员', '待审管理', 'matrix-admin-pending@example.test',
     'test-password-hash', 'ADMIN', 'PENDING', null, null, null, false, false, false),
    ('a2000000-0000-0000-0000-000000000003', '被拒管理员', '被拒管理', 'matrix-admin-rejected@example.test',
     'test-password-hash', 'ADMIN', 'REJECTED', '管理员账号待复核', null, null, false, false, false),
    ('a2000000-0000-0000-0000-000000000004', '禁用管理员', '禁用管理', 'matrix-admin-disabled@example.test',
     'test-password-hash', 'ADMIN', 'ACTIVE', null, null, null, false, false, false),
    ('a2000000-0000-0000-0000-000000000005', '删除管理员', '删除管理', 'matrix-admin-deleted@example.test',
     'test-password-hash', 'ADMIN', 'ACTIVE', null, null, null, false, false, false);
