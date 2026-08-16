TRUNCATE TABLE contact_view_logs, admin_audit_logs, invite_codes, food_map_profile_tags,
    food_map_profiles, media_assets, user_contacts, users, city_catalog CASCADE;

INSERT INTO users (id, real_name, nickname, email_normalized, password_hash, role, account_status,
 directory_visible, show_real_name, show_avatar, disabled_previous_status)
VALUES
 ('91000000-0000-0000-0000-000000000001','媒体管理员','媒体管理员','media-admin@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','ADMIN','ACTIVE',false,false,false,null),
 ('91000000-0000-0000-0000-000000000002','普通用户','普通用户','media-user@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','USER','ACTIVE',false,false,false,null),
 ('91000000-0000-0000-0000-000000000003','待停用管理员','待停用管理员','media-disabled-admin@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','ADMIN','ACTIVE',false,false,false,null);

INSERT INTO media_assets (id, owner_id, bucket_name, object_key, content_type, size_bytes,
 width, height, sha256, purpose, status, created_at, updated_at)
VALUES
 ('92000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000002','private-avatar','avatars/private-one.webp','image/webp',1024,128,128,repeat('a',64),'AVATAR','ACTIVE','2026-07-13T01:00:00Z','2026-07-13T02:00:00Z'),
 ('92000000-0000-0000-0000-000000000002','91000000-0000-0000-0000-000000000002','private-site','site/private-two.png','image/png',2048,640,360,repeat('b',64),'SITE_IMAGE','ACTIVE','2026-07-13T01:00:00Z','2026-07-13T02:00:00Z'),
 ('92000000-0000-0000-0000-000000000003','91000000-0000-0000-0000-000000000002','private-avatar','avatars/private-three.jpg','image/jpeg',4096,256,256,repeat('c',64),'AVATAR','PENDING_DELETE','2026-07-12T01:00:00Z','2026-07-12T02:00:00Z'),
 ('92000000-0000-0000-0000-000000000004','91000000-0000-0000-0000-000000000002','private-card','card-backgrounds/private-four.png','image/png',2048,640,360,repeat('d',64),'PROFILE_CARD_BACKGROUND','ACTIVE','2026-07-13T01:00:00Z','2026-07-13T02:00:00Z');

INSERT INTO user_card_styles (
 id, user_id, background, background_asset_id, accent, avatar_shape,
 show_avatar, show_real_name_badge, show_bio, show_city,
 show_graduation_year, show_class_name, show_current_status, created_by, updated_by)
VALUES (
 '93000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-000000000002',
 'CUSTOM','92000000-0000-0000-0000-000000000004','DEFAULT','CIRCLE',
 true,true,true,true,true,true,true,
 '91000000-0000-0000-0000-000000000002','91000000-0000-0000-0000-000000000002');
