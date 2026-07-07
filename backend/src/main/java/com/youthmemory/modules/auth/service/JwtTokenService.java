package com.youthmemory.modules.auth.service;

import com.youthmemory.modules.auth.config.JwtProperties;
import com.youthmemory.modules.auth.dto.LoginResponse;
import com.youthmemory.modules.user.service.UserAccountSnapshot;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;

/**
 * JWT 令牌服务，负责签发后端访问令牌。
 *
 * @author LJD
 */
@Service
public class JwtTokenService {

    private final JwtEncoder jwtEncoder;
    private final JwtProperties jwtProperties;
    private final Clock clock;

    @Autowired
    public JwtTokenService(JwtEncoder jwtEncoder, JwtProperties jwtProperties) {
        this(jwtEncoder, jwtProperties, Clock.systemUTC());
    }

    JwtTokenService(JwtEncoder jwtEncoder, JwtProperties jwtProperties, Clock clock) {
        this.jwtEncoder = jwtEncoder;
        this.jwtProperties = jwtProperties;
        this.clock = clock;
    }

    /**
     * 为指定账号签发访问令牌。
     *
     * @param account 账号快照
     * @return 登录响应，包含访问令牌和过期时间
     */
    public LoginResponse issueToken(UserAccountSnapshot account) {
        Instant issuedAt = clock.instant();
        Instant expiresAt = issuedAt.plusSeconds(jwtProperties.getExpiresInSeconds());
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("youth-memory")
                .issuedAt(issuedAt)
                .expiresAt(expiresAt)
                .subject(account.id().toString())
                .claim("role", account.role())
                .claim("accountStatus", account.accountStatus())
                .build();

        String token = jwtEncoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).build(),
                claims)).getTokenValue();
        return new LoginResponse(token, OffsetDateTime.ofInstant(expiresAt, ZoneOffset.UTC));
    }
}
