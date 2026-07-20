-- Deterministic P0 performance dataset for an isolated acceptance database.
-- The 20 writers reuse the isolated acceptance admin password hash. The SQL
-- never receives, expands, stores or prints the plaintext login secret.
\set ON_ERROR_STOP on

BEGIN;

DO $$
BEGIN
    IF current_database() !~ '^youth_memory_acc_[0-9a-f]{8}_[0-9a-f]+$' THEN
        RAISE EXCEPTION 'P0 performance seed may run only in an isolated youth_memory_acc_<8hex>_<hex> database';
    END IF;
END
$$;

CREATE TEMP TABLE ym_p0_performance_users ON COMMIT DROP AS
SELECT
    seed_no,
    md5('ym-p0-performance-user-' || seed_no)::uuid AS user_id,
    CASE
        WHEN seed_no <= 20
            THEN format('ym-p0-perf-writer-%s@performance.invalid', lpad(seed_no::text, 2, '0'))
        ELSE format('ym-p0-perf-reader-%s@performance.invalid', lpad(seed_no::text, 4, '0'))
    END AS email_normalized,
    (ARRAY[
        '110100', '310100', '440100', '440300', '330100',
        '320100', '510100', '420100', '610100', '500100'
    ])[((seed_no - 1) % 10) + 1] AS city_code,
    (ARRAY[
        'WORKING', 'POSTGRADUATE', 'POSTGRADUATE_PREP', 'OVERSEAS',
        'FREELANCE', 'JOB_SEEKING', 'OTHER'
    ])[((seed_no - 1) % 7) + 1] AS current_status,
    (ARRAY['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'])[((seed_no - 1) % 3) + 1]
        AS availability_status,
    (ARRAY['COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER'])
        [((seed_no - 1) % 8) + 1] AS food_tag
FROM generate_series(1, 1000) AS generated(seed_no);

WITH password AS (
    SELECT password_hash
    FROM users
    WHERE role = 'ADMIN'
      AND account_status = 'ACTIVE'
      AND deleted_at IS NULL
    ORDER BY id
    LIMIT 1
)
INSERT INTO users (
    id, real_name, nickname, email_normalized, password_hash, role,
    account_status, class_name, major, graduation_year, current_city_code,
    current_status, bio, directory_visible, show_real_name, show_avatar,
    approved_at, created_at, updated_at, deleted_at
)
SELECT
    source.user_id,
    format('性能成员%s', lpad(source.seed_no::text, 4, '0')),
    format('同学%s', lpad(source.seed_no::text, 4, '0')),
    source.email_normalized,
    password.password_hash,
    'USER',
    'ACTIVE',
    format('P0性能%s班', ((source.seed_no - 1) % 10) + 1),
    (ARRAY['软件工程', '计算机科学', '信息管理', '数字媒体'])[((source.seed_no - 1) % 4) + 1],
    (2022 + ((source.seed_no - 1) % 5))::smallint,
    source.city_code,
    source.current_status,
    format('P0 性能基线成员 %s', lpad(source.seed_no::text, 4, '0')),
    true,
    (source.seed_no % 2 = 0),
    false,
    TIMESTAMPTZ '2026-01-01T00:00:00Z',
    TIMESTAMPTZ '2026-01-01T00:00:00Z' + make_interval(secs => source.seed_no),
    TIMESTAMPTZ '2026-01-01T00:00:00Z' + make_interval(secs => source.seed_no),
    NULL
FROM ym_p0_performance_users source
CROSS JOIN password
ON CONFLICT (id) DO UPDATE SET
    real_name = EXCLUDED.real_name,
    nickname = EXCLUDED.nickname,
    email_normalized = EXCLUDED.email_normalized,
    password_hash = EXCLUDED.password_hash,
    role = 'USER',
    account_status = 'ACTIVE',
    disabled_previous_status = NULL,
    class_name = EXCLUDED.class_name,
    major = EXCLUDED.major,
    graduation_year = EXCLUDED.graduation_year,
    current_city_code = EXCLUDED.current_city_code,
    current_status = EXCLUDED.current_status,
    bio = EXCLUDED.bio,
    directory_visible = true,
    show_real_name = EXCLUDED.show_real_name,
    show_avatar = false,
    approved_at = EXCLUDED.approved_at,
    rejection_reason = NULL,
    disabled_at = NULL,
    disabled_by = NULL,
    deletion_requested_at = NULL,
    updated_at = EXCLUDED.updated_at,
    deleted_at = NULL
WHERE users.updated_at IS DISTINCT FROM EXCLUDED.updated_at
   OR users.password_hash IS DISTINCT FROM EXCLUDED.password_hash
   OR users.account_status IS DISTINCT FROM 'ACTIVE'
   OR users.deleted_at IS NOT NULL;

INSERT INTO food_map_profiles (
    id, user_id, city_code, location_precision, location_lat, location_lng,
    location_text, availability_status, message, visible, moderation_status,
    hidden_at, hidden_by, privacy_policy_version, privacy_confirmed_at,
    created_at, updated_at, deleted_at
)
SELECT
    md5('ym-p0-performance-profile-' || source.seed_no)::uuid,
    source.user_id,
    source.city_code,
    'CITY',
    NULL,
    NULL,
    NULL,
    source.availability_status,
    format('P0 性能基线邀约 %s', lpad(source.seed_no::text, 4, '0')),
    true,
    'NORMAL',
    NULL,
    NULL,
    '2026-07-v1',
    TIMESTAMPTZ '2026-01-01T00:00:00Z',
    TIMESTAMPTZ '2026-01-01T00:00:00Z' + make_interval(secs => source.seed_no),
    TIMESTAMPTZ '2026-01-01T00:00:00Z' + make_interval(secs => source.seed_no),
    NULL
FROM ym_p0_performance_users source
ON CONFLICT (id) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    city_code = EXCLUDED.city_code,
    location_precision = 'CITY',
    location_lat = NULL,
    location_lng = NULL,
    location_text = NULL,
    availability_status = EXCLUDED.availability_status,
    message = EXCLUDED.message,
    visible = true,
    moderation_status = 'NORMAL',
    hidden_at = NULL,
    hidden_by = NULL,
    privacy_policy_version = EXCLUDED.privacy_policy_version,
    privacy_confirmed_at = EXCLUDED.privacy_confirmed_at,
    updated_at = EXCLUDED.updated_at,
    deleted_at = NULL
WHERE food_map_profiles.updated_at IS DISTINCT FROM EXCLUDED.updated_at
   OR food_map_profiles.privacy_policy_version IS DISTINCT FROM EXCLUDED.privacy_policy_version
   OR food_map_profiles.visible IS DISTINCT FROM true
   OR food_map_profiles.deleted_at IS NOT NULL;

UPDATE food_map_profile_tags tags
SET deleted_at = TIMESTAMPTZ '2026-01-01T00:30:00Z',
    updated_at = TIMESTAMPTZ '2026-01-01T00:30:00Z'
FROM ym_p0_performance_users source
WHERE tags.profile_id = md5('ym-p0-performance-profile-' || source.seed_no)::uuid
  AND tags.id <> md5('ym-p0-performance-tag-' || source.seed_no)::uuid
  AND tags.deleted_at IS NULL;

INSERT INTO food_map_profile_tags (
    id, profile_id, tag, created_at, updated_at, deleted_at
)
SELECT
    md5('ym-p0-performance-tag-' || source.seed_no)::uuid,
    md5('ym-p0-performance-profile-' || source.seed_no)::uuid,
    source.food_tag,
    TIMESTAMPTZ '2026-01-01T00:00:00Z' + make_interval(secs => source.seed_no),
    TIMESTAMPTZ '2026-01-01T00:00:00Z' + make_interval(secs => source.seed_no),
    NULL
FROM ym_p0_performance_users source
ON CONFLICT (id) DO UPDATE SET
    profile_id = EXCLUDED.profile_id,
    tag = EXCLUDED.tag,
    updated_at = EXCLUDED.updated_at,
    deleted_at = NULL
WHERE food_map_profile_tags.updated_at IS DISTINCT FROM EXCLUDED.updated_at
   OR food_map_profile_tags.tag IS DISTINCT FROM EXCLUDED.tag
   OR food_map_profile_tags.deleted_at IS NOT NULL;

DO $$
DECLARE
    synthetic_active_users integer;
    writer_accounts integer;
    visible_directory_users integer;
    visible_map_profiles integer;
    active_profile_tags integer;
    source_admin_accounts integer;
BEGIN
    SELECT count(*) INTO source_admin_accounts
    FROM users
    WHERE role = 'ADMIN'
      AND account_status = 'ACTIVE'
      AND deleted_at IS NULL;

    SELECT count(*) INTO synthetic_active_users
    FROM users
    WHERE email_normalized LIKE '%@performance.invalid'
      AND account_status = 'ACTIVE'
      AND deleted_at IS NULL;

    SELECT count(*) INTO writer_accounts
    FROM users
    WHERE email_normalized LIKE 'ym-p0-perf-writer-%@performance.invalid'
      AND account_status = 'ACTIVE'
      AND deleted_at IS NULL;

    SELECT count(*) INTO visible_directory_users
    FROM users
    WHERE email_normalized LIKE '%@performance.invalid'
      AND account_status = 'ACTIVE'
      AND directory_visible = true
      AND deleted_at IS NULL;

    SELECT count(*) INTO visible_map_profiles
    FROM food_map_profiles profiles
    JOIN users ON users.id = profiles.user_id
    WHERE users.email_normalized LIKE '%@performance.invalid'
      AND users.account_status = 'ACTIVE'
      AND users.deleted_at IS NULL
      AND profiles.visible = true
      AND profiles.moderation_status = 'NORMAL'
      AND profiles.deleted_at IS NULL;

    SELECT count(*) INTO active_profile_tags
    FROM food_map_profile_tags tags
    JOIN food_map_profiles profiles ON profiles.id = tags.profile_id
    JOIN users ON users.id = profiles.user_id
    WHERE users.email_normalized LIKE '%@performance.invalid'
      AND users.deleted_at IS NULL
      AND profiles.deleted_at IS NULL
      AND tags.deleted_at IS NULL;

    IF source_admin_accounts <> 1 THEN
        RAISE EXCEPTION 'P0 performance seed requires exactly one ACTIVE acceptance admin';
    END IF;
    IF synthetic_active_users <> 1000 THEN
        RAISE EXCEPTION 'P0 performance seed expected 1000 ACTIVE users, got %', synthetic_active_users;
    END IF;
    IF writer_accounts <> 20 THEN
        RAISE EXCEPTION 'P0 performance seed expected 20 writer accounts, got %', writer_accounts;
    END IF;
    IF visible_directory_users <> 1000 OR visible_map_profiles <> 1000 THEN
        RAISE EXCEPTION 'P0 performance visibility seed is incomplete';
    END IF;
    IF active_profile_tags <> 1000 THEN
        RAISE EXCEPTION 'P0 performance seed expected exactly one active tag per profile';
    END IF;
END;
$$;

COMMIT;
