package com.youthmemory.modules.user.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.PageResponse;
import com.youthmemory.modules.media.dto.MediaUploadResponse;
import com.youthmemory.modules.user.dto.ContactRevealRequest;
import com.youthmemory.modules.user.dto.ContactRevealResponse;
import com.youthmemory.modules.user.dto.DirectoryUserResponse;
import com.youthmemory.modules.user.dto.MyProfileResponse;
import com.youthmemory.modules.user.dto.PublicUserProfileResponse;
import com.youthmemory.modules.user.dto.UpdateMyContactsRequest;
import com.youthmemory.modules.user.dto.UpdateMyProfileRequest;
import com.youthmemory.modules.user.dto.UserContactResponse;
import com.youthmemory.modules.user.service.DirectoryService;
import com.youthmemory.modules.user.service.UserLifecycleService;
import com.youthmemory.modules.user.service.UserProfileService;
import com.youthmemory.modules.user.card.CardStyleResponse;
import com.youthmemory.modules.user.card.UpdateCardStyleRequest;
import com.youthmemory.modules.user.card.UserCardStyleService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.multipart.MultipartFile;

/**
 * 用户资料、同学录和受控联系方式接口控制器。
 *
 * @author LJD
 */
@RestController
@Validated
@RequestMapping("/api/v1/users")
public class UserController {

    private final UserProfileService userProfileService;
    private final DirectoryService directoryService;
    private final UserLifecycleService lifecycleService;
    private final UserCardStyleService cardStyleService;

    /**
     * 创建用户接口控制器。
     *
     * @param userProfileService 用户本人资料服务
     * @param directoryService 同学录服务
     * @param lifecycleService 用户生命周期服务
     * @param cardStyleService 名片样式服务
     * @author LJD
     */
    public UserController(UserProfileService userProfileService, DirectoryService directoryService,
            UserLifecycleService lifecycleService, UserCardStyleService cardStyleService) {
        this.userProfileService = userProfileService;
        this.directoryService = directoryService;
        this.lifecycleService = lifecycleService;
        this.cardStyleService = cardStyleService;
    }

    /**
     * 上传或替换当前 ACTIVE 用户头像，媒体用途固定为 AVATAR。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @param file 待安全处理的头像图片
     * @return 已绑定头像的安全媒体响应
     * @throws IOException 无法读取上传内容时抛出
     * @author LJD
     */
    @PostMapping(path = "/me/avatar", consumes = "multipart/form-data")
    public ApiResponse<MediaUploadResponse> uploadAvatar(
            @AuthenticationPrincipal Jwt jwt, @RequestPart("file") MultipartFile file) throws IOException {
        return ApiResponseFactory.success(lifecycleService.uploadAvatar(
                currentUserId(jwt), file.getBytes(), file.getOriginalFilename(), file.getContentType()));
    }

    /**
     * 上传、净化并原子替换当前 ACTIVE 用户的私有名片背景。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @param file 待安全处理的名片背景图片
     * @return 只包含安全绑定信息的最新名片样式
     * @throws IOException 无法读取上传内容时抛出
     * @author LJD
     */
    @PostMapping(path = "/me/card-background", consumes = "multipart/form-data")
    public ApiResponse<CardStyleResponse> uploadCardBackground(
            @AuthenticationPrincipal Jwt jwt, @RequestPart("file") MultipartFile file) throws IOException {
        return ApiResponseFactory.success(cardStyleService.replaceBackground(
                currentUserId(jwt), file.getBytes(), file.getOriginalFilename(), file.getContentType()));
    }

    /**
     * 申请删除当前账号并立即关闭全部成员可见入口。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @return 空成功响应
     * @author LJD
     */
    @PostMapping("/me/deletion-request")
    public ApiResponse<Void> requestDeletion(@AuthenticationPrincipal Jwt jwt) {
        lifecycleService.requestDeletion(currentUserId(jwt));
        return ApiResponseFactory.success(null);
    }

    /**
     * 获取当前已认证用户可维护的完整资料。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @return 当前用户资料响应
     * @author LJD
     */
    @GetMapping("/me")
    public ApiResponse<MyProfileResponse> getMyProfile(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponseFactory.success(userProfileService.getMyProfile(currentUserId(jwt)));
    }

    /**
     * 按字段白名单更新当前用户资料与目录展示设置。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @param request 已完成 Bean Validation 校验的资料更新请求
     * @return 更新后的当前用户资料
     * @author LJD
     */
    @PutMapping("/me")
    public ApiResponse<MyProfileResponse> updateMyProfile(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody UpdateMyProfileRequest request) {
        return ApiResponseFactory.success(userProfileService.updateProfile(currentUserId(jwt), request));
    }

    /**
     * 完整替换当前 ACTIVE 用户的受控名片样式。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @param request 已完成 Bean Validation 校验的完整样式请求
     * @return 更新后的服务端权威名片样式
     * @author LJD
     */
    @PutMapping("/me/card-style")
    public ApiResponse<CardStyleResponse> updateCardStyle(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody UpdateCardStyleRequest request) {
        return ApiResponseFactory.success(cardStyleService.update(currentUserId(jwt), request));
    }

    /**
     * 完整替换当前用户联系方式，响应只包含脱敏值。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @param request 已完成 Bean Validation 校验的联系方式集合
     * @return 更新后的脱敏联系方式列表
     * @author LJD
     */
    @PutMapping("/me/contacts")
    public ApiResponse<List<UserContactResponse>> updateMyContacts(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody UpdateMyContactsRequest request) {
        return ApiResponseFactory.success(userProfileService.replaceContacts(currentUserId(jwt), request));
    }

    /**
     * 分页查询仅包含活跃且主动开启目录展示用户的同学录。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @param keyword 昵称或允许展示的真实姓名关键字
     * @param cityCode 受控城市编码
     * @param currentStatus 当前状态
     * @param className 班级名称
     * @param graduationYear 毕业年份
     * @param page 从 1 开始的页码
     * @param pageSize 每页记录数，最大 50
     * @return 经隐私字段白名单过滤的目录分页结果
     * @author LJD
     */
    @GetMapping
    public ApiResponse<PageResponse<DirectoryUserResponse>> listDirectory(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String cityCode,
            @RequestParam(required = false) String currentStatus,
            @RequestParam(required = false) String className,
            @RequestParam(required = false) Short graduationYear,
            @RequestParam(defaultValue = "1") @Min(1) @Max(10000) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int pageSize) {
        return ApiResponseFactory.success(directoryService.listDirectory(
                currentUserId(jwt), keyword, cityCode, currentStatus, className,
                graduationYear, page, pageSize));
    }

    /**
     * 查询单个符合统一目录可见性谓词的用户详情。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @param userId 目标用户主键
     * @return 经隐私字段白名单过滤的目录详情
     * @author LJD
     */
    @GetMapping("/{userId}")
    public ApiResponse<PublicUserProfileResponse> getDirectoryUser(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID userId) {
        return ApiResponseFactory.success(directoryService.getDirectoryUser(currentUserId(jwt), userId));
    }

    /**
     * 短暂查看目标用户主动公开的一条联系方式明文。
     * 成功查看会执行数据库限流并写入脱敏来源审计，失败请求不记录明文。
     *
     * @param jwt Spring Security 校验后的访问令牌
     * @param userId 目标用户主键
     * @param request 唯一待查看的联系方式类型
     * @param servletRequest 当前 HTTP 请求，用于提取待脱敏审计信息
     * @return 单条联系方式明文及建议展示时长
     * @author LJD
     */
    @PostMapping("/{userId}/contacts/reveal")
    public ApiResponse<ContactRevealResponse> revealContact(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID userId,
            @Valid @RequestBody ContactRevealRequest request,
            HttpServletRequest servletRequest) {
        return ApiResponseFactory.success(directoryService.revealContact(
                currentUserId(jwt), userId, request,
                servletRequest.getRemoteAddr(), servletRequest.getHeader("User-Agent")));
    }

    private static UUID currentUserId(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }
}
