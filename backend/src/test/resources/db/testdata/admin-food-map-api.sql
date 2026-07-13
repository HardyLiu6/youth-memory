INSERT INTO users (id, real_name, nickname, email_normalized, password_hash, role, account_status,
 directory_visible, show_real_name, show_avatar)
VALUES
 ('84000000-0000-0000-0000-000000000001','地图管理员','管理员','map-admin@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','ADMIN','ACTIVE',false,false,false),
 ('84000000-0000-0000-0000-000000000002','待停用管理员','待停用','map-admin-disabled@example.com','$2a$10$9y8gNrjkh25TcuWz4Erh8Onv3fASoIsBxG3SZtc8xyN0Kgl/AUrl2','ADMIN','ACTIVE',false,false,false);
