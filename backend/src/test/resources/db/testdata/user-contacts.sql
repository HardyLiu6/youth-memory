INSERT INTO users (id, real_name, email_normalized, password_hash, role, account_status)
VALUES
    ('10000000-0000-0000-0000-000000000001', '查看者', 'viewer@example.test', 'hash', 'USER', 'ACTIVE'),
    ('10000000-0000-0000-0000-000000000002', '目标用户', 'target@example.test', 'hash', 'USER', 'ACTIVE'),
    ('10000000-0000-0000-0000-000000000003', '其他用户', 'other@example.test', 'hash', 'USER', 'ACTIVE')
ON CONFLICT (id) DO NOTHING;

INSERT INTO media_assets (
    id, owner_id, bucket_name, object_key, content_type, size_bytes, sha256, purpose, status
) VALUES (
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000002',
    'private-media', 'avatars/target.webp', 'image/webp', 128,
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'AVATAR', 'ACTIVE'
) ON CONFLICT (id) DO NOTHING;

UPDATE users
SET nickname = '原昵称', class_name = '原班级', major = '原专业', graduation_year = 2024,
    current_status = 'WORKING', bio = '原简介', avatar_asset_id = '30000000-0000-0000-0000-000000000001',
    directory_visible = false, show_real_name = false, show_avatar = false,
    approved_at = TIMESTAMPTZ '2026-07-01T00:00:00Z',
    approved_by = '10000000-0000-0000-0000-000000000003',
    created_by = '10000000-0000-0000-0000-000000000003',
    updated_by = '10000000-0000-0000-0000-000000000003',
    created_at = TIMESTAMPTZ '2026-07-01T00:00:00Z',
    updated_at = TIMESTAMPTZ '2026-07-01T00:00:00Z'
WHERE id = '10000000-0000-0000-0000-000000000002';
