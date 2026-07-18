package com.youthmemory.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.youthmemory.common.api.ApiResponseFactory;
import com.youthmemory.common.api.ApiResultCode;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collection;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;

/**
 * Spring Security 配置，定义无状态 JWT 鉴权和统一安全错误响应。
 *
 * @author LJD
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    /**
     * 构建后端 API 安全过滤链。
     *
     * @param http HTTP 安全配置对象
     * @param authenticationEntryPoint 未认证处理器
     * @param accessDeniedHandler 无权限处理器
     * @return 安全过滤链
     * @throws Exception Spring Security 配置异常
     */
    @Bean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            AuthenticationEntryPoint authenticationEntryPoint,
            AccessDeniedHandler accessDeniedHandler) throws Exception {
        return http
                .csrf(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(authenticationEntryPoint)
                        .accessDeniedHandler(accessDeniedHandler))
                .oauth2ResourceServer(oauth2 -> oauth2
                        .authenticationEntryPoint(authenticationEntryPoint)
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter())))
                .authorizeHttpRequests(authorize -> authorize
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers(
                                "/error",
                                "/actuator/health",
                                "/actuator/health/**",
                                "/actuator/info",
                                "/v3/api-docs/**",
                                "/swagger-ui/**",
                                "/swagger-ui.html",
                                "/webjars/**",
                                "/api/v1/auth/login",
                                "/api/v1/auth/send-verify-code",
                                "/api/v1/auth/register")
                        .permitAll()
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        .anyRequest().authenticated())
                .build();
    }

    /**
     * 提供密码哈希与校验组件。
     *
     * @return BCrypt 密码编码器
     */
    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /**
     * 构建未认证请求的统一响应处理器。
     *
     * @param objectMapper JSON 序列化组件
     * @return 未认证处理器
     */
    @Bean
    AuthenticationEntryPoint apiAuthenticationEntryPoint(ObjectMapper objectMapper) {
        return (request, response, exception) ->
                writeErrorResponse(response, objectMapper, HttpStatus.UNAUTHORIZED, ApiResultCode.UNAUTHORIZED);
    }

    /**
     * 构建权限不足请求的统一响应处理器。
     *
     * @param objectMapper JSON 序列化组件
     * @return 无权限处理器
     */
    @Bean
    AccessDeniedHandler apiAccessDeniedHandler(ObjectMapper objectMapper) {
        return (request, response, exception) ->
                writeErrorResponse(response, objectMapper, HttpStatus.FORBIDDEN, ApiResultCode.FORBIDDEN);
    }

    private static void writeErrorResponse(
            HttpServletResponse response,
            ObjectMapper objectMapper,
            HttpStatus status,
            ApiResultCode resultCode) throws IOException {
        response.setStatus(status.value());
        response.setCharacterEncoding("UTF-8");
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getOutputStream(), ApiResponseFactory.error(resultCode));
    }

    private static JwtAuthenticationConverter jwtAuthenticationConverter() {
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(SecurityConfig::authoritiesFromJwt);
        return converter;
    }

    private static Collection<GrantedAuthority> authoritiesFromJwt(Jwt jwt) {
        Object role = jwt.getClaims().get("role");
        if (role instanceof String roleName && !roleName.isBlank()) {
            return List.of(new SimpleGrantedAuthority("ROLE_" + roleName));
        }
        return List.of();
    }
}
