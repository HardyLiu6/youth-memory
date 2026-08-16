package com.youthmemory.modules.media.controller;

import com.youthmemory.common.api.ApiResponse;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.modules.media.dto.MediaAccessUrlResponse;
import com.youthmemory.modules.media.dto.MediaUploadResponse;
import com.youthmemory.modules.media.service.MediaPurpose;
import com.youthmemory.modules.media.service.MediaService;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import java.io.IOException;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * P0 媒体上传与访问授权 HTTP 接口。
 *
 * @author LJD
 */
@RestController
@RequestMapping("/api/v1/media")
public class MediaController {
    private final MediaService service;
    /**
     * 创建媒体接口。
     *
     * @param service 媒体应用服务
     * @author LJD
     */
    public MediaController(MediaService service) {
        this.service = service;
    }

    /**
     * 上传并净化受限图片。
     *
     * @param jwt 当前认证令牌
     * @param purpose 媒体用途
     * @param file 图片文件
     * @return 不含内部对象定位信息的媒体元数据
     * @throws IOException 读取 multipart 内容失败
     * @author LJD
     */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<MediaUploadResponse> upload(@AuthenticationPrincipal Jwt jwt,
            @Parameter(schema = @Schema(allowableValues = {"AVATAR", "SITE_IMAGE"}))
            @RequestParam MediaPurpose purpose,
            @RequestParam("file") MultipartFile file) throws IOException {
        return ApiResponseFactory.success(service.upload(userId(jwt), purpose, file.getBytes(),
                file.getOriginalFilename(), file.getContentType()));
    }
    /**
     * 获取经业务授权的私有媒体短时访问链接。
     *
     * @param jwt 当前认证令牌
     * @param id 媒体资源主键
     * @return 短时访问链接及有效秒数
     * @author LJD
     */
    @GetMapping("/{id}/access-url")
    public ApiResponse<MediaAccessUrlResponse> accessUrl(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return ApiResponseFactory.success(service.createAccessUrl(userId(jwt), id));
    }
    private static UUID userId(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }
}
