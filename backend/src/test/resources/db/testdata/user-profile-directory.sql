TRUNCATE TABLE users CASCADE;

INSERT INTO city_catalog (
    id, city_code, city_name, province_name, province_adcode, city_adcode,
    longitude, latitude, enabled, catalog_version
) VALUES
    ('71000000-0000-0000-0000-000000000001', '310100', '上海市', '上海市', '310000', '310100', 121.473701, 31.230416, true, 1),
    ('71000000-0000-0000-0000-000000000002', '110100', '北京市', '北京市', '110000', '110100', 116.407526, 39.904030, true, 1)
ON CONFLICT (city_code) DO NOTHING;

INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, current_city_code, current_status, bio,
    directory_visible, show_real_name, show_avatar, rejection_reason, deleted_at, updated_at
) VALUES
    ('70000000-0000-0000-0000-000000000001', '查看者', '小明', 'viewer@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'ACTIVE',
     '计科一班', '计算机', 2024, '310100', 'WORKING', '查看者简介', true, false, false, null, null, '2026-07-11T10:00:00Z'),
    ('70000000-0000-0000-0000-000000000002', '林青春', '青青', 'visible@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'ACTIVE',
     '计科一班', '计算机', 2024, '310100', 'WORKING', '允许展示的简介', true, true, true, null, null, '2026-07-11T09:00:00Z'),
    ('70000000-0000-0000-0000-000000000003', '隐藏真名秘密', '星河', 'hidden-name@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'ACTIVE',
     '计科一班', '计算机', 2024, '310100', 'WORKING', '隐藏真名但展示资料', true, false, false, null, null, '2026-07-11T08:00:00Z'),
    ('70000000-0000-0000-0000-000000000004', '隐藏目录', '不可见', 'directory-hidden@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'ACTIVE',
     '计科一班', '计算机', 2024, '310100', 'WORKING', null, false, true, true, null, null, '2026-07-11T07:00:00Z'),
    ('70000000-0000-0000-0000-000000000005', '待审用户', '待审', 'pending@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'PENDING',
     '计科一班', '计算机', 2024, '310100', 'WORKING', null, true, true, true, null, null, '2026-07-11T06:00:00Z'),
    ('70000000-0000-0000-0000-000000000006', '软件同学', '北京同学', 'beijing@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'ACTIVE',
     '软工二班', '软件工程', 2023, '110100', 'POSTGRADUATE', null, true, true, false, null, null, '2026-07-11T05:00:00Z'),
    ('70000000-0000-0000-0000-000000000007', '已删用户', '已删', 'deleted@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'ACTIVE',
     '计科一班', '计算机', 2024, '310100', 'WORKING', null, true, true, true, null,
     '2026-07-10T00:00:00Z', '2026-07-11T04:00:00Z'),
    ('70000000-0000-0000-0000-000000000008', '第二目标', '第二目标', 'target2@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'ACTIVE',
     '计科一班', '计算机', 2024, '310100', 'WORKING', null, true, true, false, null, null, '2026-07-11T03:00:00Z'),
    ('70000000-0000-0000-0000-000000000009', '驳回用户', '驳回', 'rejected@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'REJECTED',
     '计科一班', '计算机', 2024, '310100', 'WORKING', null, false, false, false, '资料需完善', null, '2026-07-11T02:00:00Z'),
    ('70000000-0000-0000-0000-000000000010', '禁用用户', '禁用', 'disabled@private.example',
     '$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2', 'USER', 'ACTIVE',
     '计科一班', '计算机', 2024, '310100', 'WORKING', null, false, false, false, null, null, '2026-07-11T01:00:00Z');

INSERT INTO media_assets (
    id, owner_id, bucket_name, object_key, content_type, size_bytes, sha256, purpose, status
) VALUES (
    '72000000-0000-0000-0000-000000000001',
    '70000000-0000-0000-0000-000000000002',
    'private-media', 'avatars/private-object-key.webp', 'image/webp', 128,
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'AVATAR', 'ACTIVE'
);

UPDATE users
SET avatar_asset_id = '72000000-0000-0000-0000-000000000001'
WHERE id = '70000000-0000-0000-0000-000000000002';
