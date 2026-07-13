package com.youthmemory.modules.user.repository;

import java.util.UUID;

/**
 * ACTIVE 用户锁定后的当前头像绑定快照。
 *
 * @param avatarAssetId 当前头像资源主键，可为空
 * @author LJD
 */
public record UserAvatarBinding(UUID avatarAssetId) {
}
