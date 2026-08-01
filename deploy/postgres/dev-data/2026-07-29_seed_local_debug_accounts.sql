-- 本文件只用于本地开发调试，不属于 Flyway 迁移，不得在生产环境执行。
-- 由 deploy/scripts/seed-local-debug-data.sh 注入短时 psql 变量后执行。
\set ON_ERROR_STOP on

BEGIN;

-- psql 不会在 dollar-quoted 的 DO 块内展开变量，因此在普通表达式中完成校验。
-- 不满足条件时制造除零错误，并由 ON_ERROR_STOP 终止整个事务。
SELECT 1 / CASE WHEN length(:'seed_password') >= 12 THEN 1 ELSE 0 END;
SELECT 1 / CASE WHEN :'seed_encryption_key_id' <> '' THEN 1 ELSE 0 END;
SELECT 1 / CASE WHEN :'seed_invite_code_hash' ~ '^[0-9a-f]{64}$' THEN 1 ELSE 0 END;

WITH seed_password AS (
    SELECT crypt(:'seed_password', gen_salt('bf', 10)) AS password_hash
),
seed_users (
    id, real_name, nickname, email_normalized, role, account_status,
    class_name, major, graduation_year, current_city_code, current_status, bio,
    directory_visible, show_real_name, show_avatar, rejection_reason,
    approved_at, approved_by, disabled_at, disabled_by, disabled_previous_status,
    deletion_requested_at, reapply_count, created_by, updated_by
) AS (
    VALUES
        ('70000000-0000-0000-0000-000000000001'::uuid, '开发管理员', '调试管理员',
         'admin.debug@example.test', 'ADMIN', 'ACTIVE', '计科开发班', '计算机科学与技术',
         2026::smallint, '310100', 'WORKING', '本机开发环境管理员，不进入公开同学录。',
         false, false, false, NULL, current_timestamp, NULL, NULL, NULL, NULL,
         NULL, 0, NULL, NULL),

        ('70000000-0000-0000-0000-000000000101'::uuid, '林青', '青禾',
         'linqing.debug@example.test', 'USER', 'ACTIVE', '计科一班', '计算机科学与技术',
         2026::smallint, '310100', 'WORKING', '在上海做产品，周末喜欢城市漫步。',
         true, true, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000102'::uuid, '陈宇', '北辰',
         'chenyu.debug@example.test', 'USER', 'ACTIVE', '计科二班', '软件工程',
         2025::smallint, '110100', 'POSTGRADUATE', '北京读研，欢迎约食堂和火锅。',
         true, false, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000103'::uuid, '苏晚', '晚风',
         'suwan.debug@example.test', 'USER', 'ACTIVE', '计科一班', '数据科学',
         2026::smallint, '440100', 'JOB_SEEKING', '近期在广州，时间需要提前确认。',
         true, false, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000104'::uuid, '周安', '安安',
         'zhouan.debug@example.test', 'USER', 'ACTIVE', '人工智能班', '人工智能',
         2024::smallint, '440300', 'FREELANCE', '自由职业，工作日午后通常有空。',
         true, true, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000105'::uuid, '江禾', '小禾',
         'jianghe.debug@example.test', 'USER', 'ACTIVE', '计科三班', '网络工程',
         2023::smallint, '330100', 'WORKING', '杭州互联网从业，偏爱咖啡和奶茶。',
         true, false, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000106'::uuid, '唐可', '糖糖',
         'tangke.debug@example.test', 'USER', 'ACTIVE', '计科二班', '信息安全',
         2026::smallint, '510100', 'POSTGRADUATE_PREP', '在成都备考，周末偶尔出来吃饭。',
         true, false, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000107'::uuid, '高原', '远山',
         'gaoyuan.debug@example.test', 'USER', 'ACTIVE', '计科四班', '物联网工程',
         2022::smallint, '420100', 'OVERSEAS', '短期回武汉探亲，路过时可以约饭。',
         true, true, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000108'::uuid, '罗宁', '宁宁',
         'luoning.debug@example.test', 'USER', 'ACTIVE', '数字媒体班', '数字媒体技术',
         2025::smallint, '320100', 'OTHER', '常驻南京，想找同学重温校园食堂。',
         true, false, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000109'::uuid, '顾隐', '不公开同学',
         'private.debug@example.test', 'USER', 'ACTIVE', '计科一班', '计算机科学与技术',
         2026::smallint, '310100', 'WORKING', '用于验证主动关闭公开资料的场景。',
         false, false, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000110'::uuid, '韩川', '隐藏地图同学',
         'hiddenmap.debug@example.test', 'USER', 'ACTIVE', '计科三班', '软件工程',
         2024::smallint, '110100', 'WORKING', '用于验证管理员隐藏地图资料的场景。',
         true, false, false, NULL, current_timestamp,
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         NULL, 0, '70000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000201'::uuid, '待审核同学', '待审核',
         'pending.debug@example.test', 'USER', 'PENDING', '计科五班', '计算机科学与技术',
         2026::smallint, '330100', 'JOB_SEEKING', '用于验证待审核能力边界。',
         false, false, false, NULL, NULL, NULL, NULL, NULL, NULL,
         NULL, 0, NULL, NULL),

        ('70000000-0000-0000-0000-000000000202'::uuid, '被拒绝同学', '待完善资料',
         'rejected.debug@example.test', 'USER', 'REJECTED', '未知班级', '软件工程',
         2026::smallint, '440100', 'OTHER', '用于验证拒绝后重新申请流程。',
         false, false, false, '班级信息需要补充后重新提交。', NULL, NULL, NULL, NULL, NULL,
         NULL, 1, NULL, '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000203'::uuid, '被禁用同学', '已禁用',
         'disabled.debug@example.test', 'USER', 'DISABLED', '计科二班', '网络工程',
         2025::smallint, '510100', 'WORKING', '用于验证禁用账号立即失效。',
         false, false, false, NULL, current_timestamp - interval '30 days',
         '70000000-0000-0000-0000-000000000001'::uuid, current_timestamp - interval '2 days',
         '70000000-0000-0000-0000-000000000001'::uuid, 'ACTIVE',
         NULL, 0, NULL, '70000000-0000-0000-0000-000000000001'::uuid),

        ('70000000-0000-0000-0000-000000000204'::uuid, '已删除同学', '已删除',
         'deleted.debug@example.test', 'USER', 'DELETED', '计科四班', '信息安全',
         2022::smallint, '420100', 'OTHER', '用于验证账号删除后的不可见性。',
         false, false, false, NULL, current_timestamp - interval '60 days',
         '70000000-0000-0000-0000-000000000001'::uuid, NULL, NULL, NULL,
         current_timestamp - interval '1 day', 0, NULL,
         '70000000-0000-0000-0000-000000000001'::uuid)
)
INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role, account_status,
    class_name, major, graduation_year, current_city_code, current_status, bio,
    directory_visible, show_real_name, show_avatar, rejection_reason,
    approved_at, approved_by, disabled_at, disabled_by, disabled_previous_status,
    deletion_requested_at, reapply_count, created_by, updated_by
)
SELECT
    u.id, u.real_name, u.nickname, u.email_normalized, p.password_hash, u.role,
    u.account_status, u.class_name, u.major, u.graduation_year, u.current_city_code,
    u.current_status, u.bio, u.directory_visible, u.show_real_name, u.show_avatar,
    u.rejection_reason, u.approved_at, u.approved_by, u.disabled_at, u.disabled_by,
    u.disabled_previous_status, u.deletion_requested_at, u.reapply_count,
    u.created_by, u.updated_by
FROM seed_users u
CROSS JOIN seed_password p
ON CONFLICT (id) DO UPDATE SET
    real_name = EXCLUDED.real_name,
    nickname = EXCLUDED.nickname,
    email_normalized = EXCLUDED.email_normalized,
    password_hash = EXCLUDED.password_hash,
    role = EXCLUDED.role,
    account_status = EXCLUDED.account_status,
    class_name = EXCLUDED.class_name,
    major = EXCLUDED.major,
    graduation_year = EXCLUDED.graduation_year,
    current_city_code = EXCLUDED.current_city_code,
    current_status = EXCLUDED.current_status,
    bio = EXCLUDED.bio,
    avatar_asset_id = NULL,
    directory_visible = EXCLUDED.directory_visible,
    show_real_name = EXCLUDED.show_real_name,
    show_avatar = EXCLUDED.show_avatar,
    rejection_reason = EXCLUDED.rejection_reason,
    approved_at = EXCLUDED.approved_at,
    approved_by = EXCLUDED.approved_by,
    disabled_at = EXCLUDED.disabled_at,
    disabled_by = EXCLUDED.disabled_by,
    disabled_previous_status = EXCLUDED.disabled_previous_status,
    deletion_requested_at = EXCLUDED.deletion_requested_at,
    reapply_count = EXCLUDED.reapply_count,
    updated_by = EXCLUDED.updated_by,
    deleted_at = NULL;

WITH seed_contacts (id, user_id, contact_type, encoded_value, visible) AS (
    VALUES
        ('72000000-0000-0000-0000-000000000001'::uuid,
         '70000000-0000-0000-0000-000000000101'::uuid, 'WECHAT', :'seed_contact_wechat', true),
        ('72000000-0000-0000-0000-000000000002'::uuid,
         '70000000-0000-0000-0000-000000000102'::uuid, 'QQ', :'seed_contact_qq', true),
        ('72000000-0000-0000-0000-000000000003'::uuid,
         '70000000-0000-0000-0000-000000000103'::uuid, 'PHONE', :'seed_contact_phone', false),
        ('72000000-0000-0000-0000-000000000004'::uuid,
         '70000000-0000-0000-0000-000000000104'::uuid, 'EMAIL', :'seed_contact_email', true),
        ('72000000-0000-0000-0000-000000000005'::uuid,
         '70000000-0000-0000-0000-000000000105'::uuid, 'WEIBO', :'seed_contact_weibo', true),
        ('72000000-0000-0000-0000-000000000006'::uuid,
         '70000000-0000-0000-0000-000000000106'::uuid, 'XIAOHONGSHU', :'seed_contact_xiaohongshu', true),
        ('72000000-0000-0000-0000-000000000007'::uuid,
         '70000000-0000-0000-0000-000000000107'::uuid, 'DOUYIN', :'seed_contact_douyin', true),
        ('72000000-0000-0000-0000-000000000008'::uuid,
         '70000000-0000-0000-0000-000000000108'::uuid, 'OTHER', :'seed_contact_other', true)
)
INSERT INTO user_contacts (
    id, user_id, contact_type, encrypted_value, encryption_key_id,
    visible_to_active_users, created_by, updated_by
)
SELECT
    c.id, c.user_id, c.contact_type, decode(c.encoded_value, 'base64'),
    :'seed_encryption_key_id', c.visible,
    c.user_id, c.user_id
FROM seed_contacts c
ON CONFLICT (id) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    contact_type = EXCLUDED.contact_type,
    encrypted_value = EXCLUDED.encrypted_value,
    encryption_key_id = EXCLUDED.encryption_key_id,
    visible_to_active_users = EXCLUDED.visible_to_active_users,
    updated_by = EXCLUDED.updated_by,
    deleted_at = NULL;

WITH seed_profiles (
    id, user_id, city_code, location_precision, location_lat, location_lng,
    location_text, availability_status, message, visible, moderation_status,
    hidden_at, hidden_by, privacy_policy_version, privacy_confirmed_at
) AS (
    VALUES
        ('71000000-0000-0000-0000-000000000101'::uuid,
         '70000000-0000-0000-0000-000000000101'::uuid, '310100', 'PRECISE',
         31.2305250::numeric, 121.4736670::numeric, '上海 · 人民广场附近',
         'OPEN_TO_MEET', '周末可以一起喝咖啡或城市漫步。', true, 'NORMAL', NULL, NULL,
         '2026-07-v1', current_timestamp),
        ('71000000-0000-0000-0000-000000000102'::uuid,
         '70000000-0000-0000-0000-000000000102'::uuid, '110100', 'CITY',
         NULL, NULL, '北京', 'LIMITED_AVAILABILITY', '提前约，想吃火锅。', true, 'NORMAL',
         NULL, NULL, '2026-07-v1', current_timestamp),
        ('71000000-0000-0000-0000-000000000103'::uuid,
         '70000000-0000-0000-0000-000000000103'::uuid, '440100', 'DISTRICT',
         23.1291000::numeric, 113.2644000::numeric, '广州 · 越秀区',
         'PASSING_BY', '本周路过广州，可以简单吃顿饭。', true, 'NORMAL', NULL, NULL,
         '2026-07-v1', current_timestamp),
        ('71000000-0000-0000-0000-000000000104'::uuid,
         '70000000-0000-0000-0000-000000000104'::uuid, '440300', 'PRECISE',
         22.5431000::numeric, 114.0579000::numeric, '深圳 · 市民中心附近',
         'OPEN_TO_MEET', '工作日下午适合奶茶或简餐。', true, 'NORMAL', NULL, NULL,
         '2026-07-v1', current_timestamp),
        ('71000000-0000-0000-0000-000000000105'::uuid,
         '70000000-0000-0000-0000-000000000105'::uuid, '330100', 'CITY',
         NULL, NULL, '杭州', 'LIMITED_AVAILABILITY', '周末提前约咖啡。', true, 'NORMAL',
         NULL, NULL, '2026-07-v1', current_timestamp),
        ('71000000-0000-0000-0000-000000000106'::uuid,
         '70000000-0000-0000-0000-000000000106'::uuid, '510100', 'DISTRICT',
         30.5728000::numeric, 104.0668000::numeric, '成都 · 青羊区',
         'LIMITED_AVAILABILITY', '备考期间偶尔参加周末聚餐。', true, 'NORMAL', NULL, NULL,
         '2026-07-v1', current_timestamp),
        ('71000000-0000-0000-0000-000000000107'::uuid,
         '70000000-0000-0000-0000-000000000107'::uuid, '420100', 'CITY',
         NULL, NULL, '武汉', 'PASSING_BY', '短期停留，想重温食堂味道。', true, 'NORMAL',
         NULL, NULL, '2026-07-v1', current_timestamp),
        ('71000000-0000-0000-0000-000000000108'::uuid,
         '70000000-0000-0000-0000-000000000108'::uuid, '320100', 'PRECISE',
         32.0593000::numeric, 118.7966000::numeric, '南京 · 新街口附近',
         'OPEN_TO_MEET', '可以约饭，也可以一起逛城市。', true, 'NORMAL', NULL, NULL,
         '2026-07-v1', current_timestamp),
        ('71000000-0000-0000-0000-000000000109'::uuid,
         '70000000-0000-0000-0000-000000000109'::uuid, '310100', 'CITY',
         NULL, NULL, '上海', 'OPEN_TO_MEET', '此资料主动关闭展示。', false, 'NORMAL',
         NULL, NULL, NULL, NULL),
        ('71000000-0000-0000-0000-000000000110'::uuid,
         '70000000-0000-0000-0000-000000000110'::uuid, '110100', 'CITY',
         NULL, NULL, '北京', 'OPEN_TO_MEET', '此资料用于管理员隐藏场景。', true, 'HIDDEN',
         current_timestamp - interval '1 day',
         '70000000-0000-0000-0000-000000000001'::uuid,
         '2026-07-v1', current_timestamp - interval '10 days')
)
INSERT INTO food_map_profiles (
    id, user_id, city_code, location_precision, location_lat, location_lng,
    location_text, availability_status, message, visible, moderation_status,
    hidden_at, hidden_by, privacy_policy_version, privacy_confirmed_at,
    created_by, updated_by
)
SELECT
    p.id, p.user_id, p.city_code, p.location_precision, p.location_lat, p.location_lng,
    p.location_text, p.availability_status, p.message, p.visible, p.moderation_status,
    p.hidden_at, p.hidden_by, p.privacy_policy_version, p.privacy_confirmed_at,
    p.user_id, p.user_id
FROM seed_profiles p
ON CONFLICT (id) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    city_code = EXCLUDED.city_code,
    location_precision = EXCLUDED.location_precision,
    location_lat = EXCLUDED.location_lat,
    location_lng = EXCLUDED.location_lng,
    location_text = EXCLUDED.location_text,
    availability_status = EXCLUDED.availability_status,
    message = EXCLUDED.message,
    visible = EXCLUDED.visible,
    moderation_status = EXCLUDED.moderation_status,
    hidden_at = EXCLUDED.hidden_at,
    hidden_by = EXCLUDED.hidden_by,
    privacy_policy_version = EXCLUDED.privacy_policy_version,
    privacy_confirmed_at = EXCLUDED.privacy_confirmed_at,
    updated_by = EXCLUDED.updated_by,
    deleted_at = NULL;

WITH seed_tags (id, profile_id, tag) AS (
    VALUES
        ('73000000-0000-0000-0000-000000000001'::uuid, '71000000-0000-0000-0000-000000000101'::uuid, 'COFFEE'),
        ('73000000-0000-0000-0000-000000000002'::uuid, '71000000-0000-0000-0000-000000000101'::uuid, 'CITY_WALK'),
        ('73000000-0000-0000-0000-000000000003'::uuid, '71000000-0000-0000-0000-000000000102'::uuid, 'HOT_POT'),
        ('73000000-0000-0000-0000-000000000004'::uuid, '71000000-0000-0000-0000-000000000102'::uuid, 'CANTEEN_MEMORY'),
        ('73000000-0000-0000-0000-000000000005'::uuid, '71000000-0000-0000-0000-000000000103'::uuid, 'BBQ'),
        ('73000000-0000-0000-0000-000000000006'::uuid, '71000000-0000-0000-0000-000000000104'::uuid, 'MILK_TEA'),
        ('73000000-0000-0000-0000-000000000007'::uuid, '71000000-0000-0000-0000-000000000105'::uuid, 'WEEKEND_MEAL'),
        ('73000000-0000-0000-0000-000000000008'::uuid, '71000000-0000-0000-0000-000000000106'::uuid, 'OTHER'),
        ('73000000-0000-0000-0000-000000000009'::uuid, '71000000-0000-0000-0000-000000000107'::uuid, 'CANTEEN_MEMORY'),
        ('73000000-0000-0000-0000-000000000010'::uuid, '71000000-0000-0000-0000-000000000108'::uuid, 'CITY_WALK')
)
INSERT INTO food_map_profile_tags (id, profile_id, tag, created_by, updated_by)
SELECT t.id, t.profile_id, t.tag, u.user_id, u.user_id
FROM seed_tags t
JOIN food_map_profiles u ON u.id = t.profile_id
ON CONFLICT (id) DO UPDATE SET
    profile_id = EXCLUDED.profile_id,
    tag = EXCLUDED.tag,
    updated_by = EXCLUDED.updated_by,
    deleted_at = NULL;

-- 仅提供确定性的受控事件事实；不保存邮箱、联系方式值、留言或位置详情。
INSERT INTO member_activity_events (
    id, actor_user_id, activity_type, visibility_scope, created_at, suppressed_at
) VALUES
    ('77000000-0000-0000-0000-000000000001'::uuid,
     '70000000-0000-0000-0000-000000000102'::uuid,
     'PROFILE_UPDATED', 'DIRECTORY', '2026-07-29T01:00:00Z'::timestamptz, NULL),
    ('77000000-0000-0000-0000-000000000002'::uuid,
     '70000000-0000-0000-0000-000000000105'::uuid,
     'CONTACTS_UPDATED', 'DIRECTORY', '2026-07-29T02:00:00Z'::timestamptz, NULL),
    ('77000000-0000-0000-0000-000000000003'::uuid,
     '70000000-0000-0000-0000-000000000101'::uuid,
     'FOOD_MAP_JOINED', 'FOOD_MAP', '2026-07-29T03:00:00Z'::timestamptz, NULL),
    ('77000000-0000-0000-0000-000000000004'::uuid,
     '70000000-0000-0000-0000-000000000104'::uuid,
     'FOOD_MAP_STATUS_CHANGED', 'FOOD_MAP', '2026-07-29T04:00:00Z'::timestamptz, NULL),
    ('77000000-0000-0000-0000-000000000005'::uuid,
     '70000000-0000-0000-0000-000000000108'::uuid,
     'PROFILE_PUBLISHED', 'DIRECTORY', '2026-07-29T05:00:00Z'::timestamptz, NULL),
    ('77000000-0000-0000-0000-000000000006'::uuid,
     '70000000-0000-0000-0000-000000000106'::uuid,
     'FOOD_MAP_UPDATED', 'FOOD_MAP', '2026-07-29T06:00:00Z'::timestamptz, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO invite_codes (
    id, code_hash, hash_algorithm, max_uses, used_count, expires_at, disabled,
    note, created_by, updated_by
) VALUES (
    '74000000-0000-0000-0000-000000000001'::uuid,
    :'seed_invite_code_hash', 'HMAC_SHA256', 20, 0,
    current_timestamp + interval '3650 days', false,
    '本地调试邀请码，仅用于 example.test 测试账号。',
    '70000000-0000-0000-0000-000000000001'::uuid,
    '70000000-0000-0000-0000-000000000001'::uuid
)
ON CONFLICT (id) DO UPDATE SET
    code_hash = EXCLUDED.code_hash,
    hash_algorithm = EXCLUDED.hash_algorithm,
    max_uses = EXCLUDED.max_uses,
    used_count = EXCLUDED.used_count,
    expires_at = EXCLUDED.expires_at,
    disabled = false,
    disabled_at = NULL,
    disabled_by = NULL,
    note = EXCLUDED.note,
    updated_by = EXCLUDED.updated_by,
    deleted_at = NULL;

INSERT INTO admin_audit_logs (
    id, actor_id, actor_ip, target_type, target_id, action, reason_summary, metadata, created_at
) VALUES
    ('75000000-0000-0000-0000-000000000001'::uuid,
     '70000000-0000-0000-0000-000000000001'::uuid, '127.0.0.1', 'INVITE_CODE',
     '74000000-0000-0000-0000-000000000001'::uuid, 'INVITE_CREATE',
     '创建本地调试邀请码。', '{"source":"local-debug-seed"}'::jsonb,
     current_timestamp - interval '30 days'),
    ('75000000-0000-0000-0000-000000000002'::uuid,
     '70000000-0000-0000-0000-000000000001'::uuid, '127.0.0.1', 'USER',
     '70000000-0000-0000-0000-000000000202'::uuid, 'REJECT',
     '班级信息需要补充后重新提交。', '{"source":"local-debug-seed"}'::jsonb,
     current_timestamp - interval '5 days'),
    ('75000000-0000-0000-0000-000000000003'::uuid,
     '70000000-0000-0000-0000-000000000001'::uuid, '127.0.0.1', 'USER',
     '70000000-0000-0000-0000-000000000203'::uuid, 'DISABLE',
     '本地调试禁用状态。', '{"source":"local-debug-seed"}'::jsonb,
     current_timestamp - interval '2 days'),
    ('75000000-0000-0000-0000-000000000004'::uuid,
     '70000000-0000-0000-0000-000000000001'::uuid, '127.0.0.1', 'FOOD_MAP_PROFILE',
     '71000000-0000-0000-0000-000000000110'::uuid, 'HIDE',
     '本地调试地图隐藏状态。', '{"source":"local-debug-seed"}'::jsonb,
     current_timestamp - interval '1 day')
ON CONFLICT (id) DO NOTHING;

INSERT INTO contact_view_logs (
    id, viewer_id, target_user_id, contact_type, viewer_ip, user_agent, created_at
) VALUES
    ('76000000-0000-0000-0000-000000000001'::uuid,
     '70000000-0000-0000-0000-000000000102'::uuid,
     '70000000-0000-0000-0000-000000000101'::uuid,
     'WECHAT', '127.0.0.1', 'local-debug-seed', current_timestamp - interval '2 hours'),
    ('76000000-0000-0000-0000-000000000002'::uuid,
     '70000000-0000-0000-0000-000000000104'::uuid,
     '70000000-0000-0000-0000-000000000105'::uuid,
     'WEIBO', '127.0.0.1', 'local-debug-seed', current_timestamp - interval '1 hour')
ON CONFLICT (id) DO NOTHING;

COMMIT;

SELECT
    count(*) FILTER (WHERE id::text LIKE '70000000-%') AS seeded_users,
    count(*) FILTER (WHERE account_status = 'ACTIVE') AS active_users,
    count(*) FILTER (WHERE directory_visible) AS directory_visible_users
FROM users
WHERE id::text LIKE '70000000-%';
