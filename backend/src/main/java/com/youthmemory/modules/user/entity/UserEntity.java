package com.youthmemory.modules.user.entity;

import com.baomidou.mybatisplus.annotation.TableName;
import com.youthmemory.common.persistence.BaseEntity;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 用户账号实体，对应数据库 {@code users} 表。
 *
 * @author LJD
 */
@TableName("users")
public class UserEntity extends BaseEntity {

    /** 真实姓名，仅在权限允许的业务场景下使用。 */
    private String realName;

    /** 昵称或展示名。 */
    private String nickname;

    /** 规范化后的登录邮箱。 */
    private String emailNormalized;

    /** 密码哈希，禁止出现在接口响应和日志中。 */
    private String passwordHash;

    /** 账号角色。 */
    private String role;

    /** 账号状态。 */
    private String accountStatus;

    /** 班级名称。 */
    private String className;

    /** 专业名称。 */
    private String major;

    /** 毕业年份。 */
    private Short graduationYear;

    /** 当前所在城市编码。 */
    private String currentCityCode;

    /** 当前近况状态。 */
    private String currentStatus;

    /** 个人简介。 */
    private String bio;

    /** 头像资源主键。 */
    private UUID avatarAssetId;

    /** 是否在同学录中展示。 */
    private Boolean directoryVisible;

    /** 是否展示真实姓名。 */
    private Boolean showRealName;

    /** 是否展示头像。 */
    private Boolean showAvatar;

    /** 审核拒绝原因。 */
    private String rejectionReason;

    /** 审核通过时间。 */
    private OffsetDateTime approvedAt;

    /** 审核人主键。 */
    private UUID approvedBy;

    /** 禁用时间。 */
    private OffsetDateTime disabledAt;

    /** 禁用操作人主键。 */
    private UUID disabledBy;

    /** 禁用前的账号状态，仅在账号处于禁用状态时用于恢复原状态。 */
    private String disabledPreviousStatus;

    /** 用户申请删除账号的时间。 */
    private OffsetDateTime deletionRequestedAt;

    /** 重新提交审核次数。 */
    private Integer reapplyCount;

    public String getRealName() {
        return realName;
    }

    public void setRealName(String realName) {
        this.realName = realName;
    }

    public String getNickname() {
        return nickname;
    }

    public void setNickname(String nickname) {
        this.nickname = nickname;
    }

    public String getEmailNormalized() {
        return emailNormalized;
    }

    public void setEmailNormalized(String emailNormalized) {
        this.emailNormalized = emailNormalized;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public String getRole() {
        return role;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public String getAccountStatus() {
        return accountStatus;
    }

    public void setAccountStatus(String accountStatus) {
        this.accountStatus = accountStatus;
    }

    public String getClassName() {
        return className;
    }

    public void setClassName(String className) {
        this.className = className;
    }

    public String getMajor() {
        return major;
    }

    public void setMajor(String major) {
        this.major = major;
    }

    public Short getGraduationYear() {
        return graduationYear;
    }

    public void setGraduationYear(Short graduationYear) {
        this.graduationYear = graduationYear;
    }

    public String getCurrentCityCode() {
        return currentCityCode;
    }

    public void setCurrentCityCode(String currentCityCode) {
        this.currentCityCode = currentCityCode;
    }

    public String getCurrentStatus() {
        return currentStatus;
    }

    public void setCurrentStatus(String currentStatus) {
        this.currentStatus = currentStatus;
    }

    public String getBio() {
        return bio;
    }

    public void setBio(String bio) {
        this.bio = bio;
    }

    public UUID getAvatarAssetId() {
        return avatarAssetId;
    }

    public void setAvatarAssetId(UUID avatarAssetId) {
        this.avatarAssetId = avatarAssetId;
    }

    public Boolean getDirectoryVisible() {
        return directoryVisible;
    }

    public void setDirectoryVisible(Boolean directoryVisible) {
        this.directoryVisible = directoryVisible;
    }

    public Boolean getShowRealName() {
        return showRealName;
    }

    public void setShowRealName(Boolean showRealName) {
        this.showRealName = showRealName;
    }

    public Boolean getShowAvatar() {
        return showAvatar;
    }

    public void setShowAvatar(Boolean showAvatar) {
        this.showAvatar = showAvatar;
    }

    public String getRejectionReason() {
        return rejectionReason;
    }

    public void setRejectionReason(String rejectionReason) {
        this.rejectionReason = rejectionReason;
    }

    public OffsetDateTime getApprovedAt() {
        return approvedAt;
    }

    public void setApprovedAt(OffsetDateTime approvedAt) {
        this.approvedAt = approvedAt;
    }

    public UUID getApprovedBy() {
        return approvedBy;
    }

    public void setApprovedBy(UUID approvedBy) {
        this.approvedBy = approvedBy;
    }

    public OffsetDateTime getDisabledAt() {
        return disabledAt;
    }

    public void setDisabledAt(OffsetDateTime disabledAt) {
        this.disabledAt = disabledAt;
    }

    public UUID getDisabledBy() {
        return disabledBy;
    }

    public void setDisabledBy(UUID disabledBy) {
        this.disabledBy = disabledBy;
    }

    /**
     * 获取禁用前的账号状态。
     *
     * @return 禁用前的账号状态
     * @author LJD
     */
    public String getDisabledPreviousStatus() {
        return disabledPreviousStatus;
    }

    /**
     * 设置禁用前的账号状态。
     *
     * @param disabledPreviousStatus 禁用前的账号状态
     * @author LJD
     */
    public void setDisabledPreviousStatus(String disabledPreviousStatus) {
        this.disabledPreviousStatus = disabledPreviousStatus;
    }

    public OffsetDateTime getDeletionRequestedAt() {
        return deletionRequestedAt;
    }

    public void setDeletionRequestedAt(OffsetDateTime deletionRequestedAt) {
        this.deletionRequestedAt = deletionRequestedAt;
    }

    public Integer getReapplyCount() {
        return reapplyCount;
    }

    public void setReapplyCount(Integer reapplyCount) {
        this.reapplyCount = reapplyCount;
    }
}
