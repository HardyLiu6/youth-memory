TRUNCATE TABLE contact_view_logs, admin_audit_logs, invite_codes, food_map_profile_tags,
    food_map_profiles, media_assets, user_contacts, users, city_catalog CASCADE;

INSERT INTO city_catalog (id, city_code, city_name, province_name, province_adcode, city_adcode, longitude, latitude, enabled)
VALUES
 ('81000000-0000-0000-0000-000000000001','110100','北京市','北京市','110000','110100',116.407526,39.904030,true),
 ('81000000-0000-0000-0000-000000000002','310100','上海市','上海市','310000','310100',121.473667,31.230525,true),
 ('81000000-0000-0000-0000-000000000003','440100','广州市','广东省','440000','440100',113.264385,23.129112,false);

INSERT INTO district_catalog (district_code, district_name, city_code, enabled)
VALUES
 ('110101','东城区','110100',true),
 ('310115','浦东新区','310100',true),
 ('310104','徐汇区','310100',false);

INSERT INTO users (id, real_name, nickname, email_normalized, password_hash, role, account_status,
 directory_visible, show_real_name, show_avatar, current_city_code)
VALUES
 ('82000000-0000-0000-0000-000000000001','查看者','查看者','map-viewer@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','USER','ACTIVE',true,true,false,'310100'),
 ('82000000-0000-0000-0000-000000000002','隐藏真名','星河','map-owner@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','USER','ACTIVE',true,false,false,'310100'),
 ('82000000-0000-0000-0000-000000000003','公开同学','晨光','map-open@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','USER','ACTIVE',true,true,false,'310100'),
 ('82000000-0000-0000-0000-000000000004','待审核','等待','map-pending@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','USER','PENDING',false,false,false,null),
 ('82000000-0000-0000-0000-000000000005','旧版本','旧版','map-old@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','USER','ACTIVE',true,true,false,'310100'),
 ('82000000-0000-0000-0000-000000000006','被隐藏','隐藏','map-hidden@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','USER','ACTIVE',true,true,false,'310100'),
 ('82000000-0000-0000-0000-000000000007','遗留资料','遗留区级','map-legacy@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','USER','ACTIVE',true,true,false,'310100');

INSERT INTO food_map_profiles (id,user_id,city_code,district_code,location_precision,location_lat,location_lng,location_text,availability_status,message,visible,moderation_status,hidden_at,privacy_policy_version,privacy_confirmed_at)
VALUES
 ('83000000-0000-0000-0000-000000000001','82000000-0000-0000-0000-000000000002','310100',null,'CITY',null,null,null,'OPEN_TO_MEET','一起喝咖啡',true,'NORMAL',null,'2026-07-v1',current_timestamp),
 ('83000000-0000-0000-0000-000000000002','82000000-0000-0000-0000-000000000003','310100','310115','DISTRICT',31.2300000,121.5000000,'上海市 · 浦东新区','LIMITED_AVAILABILITY','周末可约',true,'NORMAL',null,'2026-07-v1',current_timestamp),
 ('83000000-0000-0000-0000-000000000003','82000000-0000-0000-0000-000000000005','310100',null,'CITY',null,null,null,'OPEN_TO_MEET',null,true,'NORMAL',null,'old-v1',current_timestamp),
 ('83000000-0000-0000-0000-000000000004','82000000-0000-0000-0000-000000000006','310100',null,'CITY',null,null,null,'OPEN_TO_MEET',null,true,'HIDDEN',current_timestamp,'2026-07-v1',current_timestamp),
 ('83000000-0000-0000-0000-000000000005','82000000-0000-0000-0000-000000000007','310100',null,'DISTRICT',31.2000000,121.4000000,'不可信遗留文本','OPEN_TO_MEET',null,true,'NORMAL',null,'2026-07-v1',current_timestamp);

INSERT INTO food_map_profile_tags (profile_id,tag) VALUES
 ('83000000-0000-0000-0000-000000000001','COFFEE'),
 ('83000000-0000-0000-0000-000000000002','HOT_POT'),
 ('83000000-0000-0000-0000-000000000003','COFFEE');

INSERT INTO user_contacts (user_id, contact_type, encrypted_value, encryption_key_id, visible_to_active_users)
VALUES ('82000000-0000-0000-0000-000000000002','WECHAT','not-decrypted-by-list','V1',true);
