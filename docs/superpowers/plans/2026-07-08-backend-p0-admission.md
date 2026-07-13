# Backend P0 Admission Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the P0 member admission backend: email verification code, invite-code registration, rejected-account reapply, user review/disable/enable, and invite-code governance.

**Architecture:** Keep the existing `Controller -> Service -> Repository` layering. The `auth` module owns public admission flows; the `admin` module owns governance endpoints; `user` exposes account/profile persistence methods; `common.security.CurrentUserService` remains the shared ACTIVE/ADMIN guard. External email delivery is isolated behind `EmailCodeSender` so tests do not need SMTP.

**Tech Stack:** Java 21, Spring Boot 3.5, Spring Validation, Spring Security JWT, MyBatis-Plus, PostgreSQL/Flyway schema already present, Caffeine, JUnit 5, Mockito, AssertJ.

---

## File Structure

- Modify `.env.example`: document required `INVITE_CODE_PEPPER` runtime secret.
- Modify `deploy/scripts/prepare-local-env.sh`: generate a local development `INVITE_CODE_PEPPER`.
- Modify `README.md`: keep runtime env and backend capability status factual as admission lands.
- Modify `AGENTS.md`: keep AI/operator handoff status factual as admission lands.
- Create `backend/src/main/java/com/youthmemory/modules/auth/config/AdmissionProperties.java`: runtime settings for email-code TTL/rate limits and invite-code HMAC pepper.
- Create `backend/src/main/java/com/youthmemory/modules/auth/service/InviteCodeHashService.java`: HMAC-SHA256 hashing for invite-code plaintext, with no logging or plaintext persistence.
- Create `backend/src/test/java/com/youthmemory/modules/auth/AdmissionPropertiesIntegrationTest.java`: Spring context/config test proving test/local pepper is wired and missing pepper fails clearly.
- Create `backend/src/test/java/com/youthmemory/modules/auth/InviteCodeHashServiceTest.java`: deterministic hash and input normalization tests.
- Create `backend/src/main/java/com/youthmemory/modules/auth/service/EmailVerificationCodeService.java`: in-memory verification-code issuance/validation with rate limits, hashing, attempt limits, and expiration.
- Create `backend/src/main/java/com/youthmemory/modules/auth/service/EmailCodeSender.java`: interface for email delivery.
- Create `backend/src/main/java/com/youthmemory/modules/auth/service/MailEmailCodeSender.java`: production mail adapter that sends the code without logging it.
- Create `backend/src/test/java/com/youthmemory/modules/auth/EmailVerificationCodeServiceTest.java`: tests TTL, resend limits, hourly limits, attempts, and one-time consume.
- Create `backend/src/main/java/com/youthmemory/modules/auth/service/AdmissionRateLimiter.java`: configurable in-memory limits for registration, login, reapply, and admin admission writes.
- Create `backend/src/test/java/com/youthmemory/modules/auth/AdmissionRateLimiterTest.java`: tests configurable admission-rate buckets.
- Modify `backend/src/main/java/com/youthmemory/modules/auth/service/AuthService.java`: apply login rate limit before password verification.
- Create `backend/src/main/java/com/youthmemory/modules/auth/dto/SendVerifyCodeRequest.java`: public endpoint request aligned with frontend `SendVerifyCodePayload`.
- Create `backend/src/main/java/com/youthmemory/modules/auth/dto/RegisterRequest.java`: public endpoint request aligned with frontend `RegisterPayload`.
- Create `backend/src/main/java/com/youthmemory/modules/auth/dto/ReapplyRequest.java`: authenticated rejected-user reapply request.
- Create `backend/src/main/java/com/youthmemory/modules/invite/entity/InviteCodeEntity.java`: maps `invite_codes`.
- Create `backend/src/main/java/com/youthmemory/modules/invite/repository/InviteCodeMapper.java`: MyBatis-Plus mapper.
- Create `backend/src/main/java/com/youthmemory/modules/invite/repository/InviteCodeRepository.java`: lookup/consume/create/disable invite codes without leaking plaintext.
- Create `backend/src/test/java/com/youthmemory/modules/invite/InviteCodeRepositoryTest.java`: H2-backed repository tests for generic consume behavior.
- Modify `backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java`: add email existence, update status/profile, and admin list support.
- Modify `backend/src/main/java/com/youthmemory/modules/user/service/UserAccountService.java`: expose minimal admission methods instead of leaking `UserRepository`.
- Create `backend/src/main/java/com/youthmemory/modules/auth/service/RegistrationService.java`: register and reapply transactions.
- Modify `backend/src/main/java/com/youthmemory/modules/auth/controller/AuthController.java`: add `/send-verify-code`, `/register`, and `/reapply`.
- Modify `backend/src/main/java/com/youthmemory/config/SecurityConfig.java`: permit public send-code/register endpoints; keep reapply authenticated.
- Create `backend/src/test/java/com/youthmemory/modules/auth/RegistrationServiceTest.java`: unit tests for registration and reapply business rules.
- Modify `backend/src/test/java/com/youthmemory/modules/auth/AuthIntegrationTest.java`: API tests for public endpoints, no sensitive output, and PENDING result.
- Create `backend/src/main/java/com/youthmemory/modules/admin/entity/AdminAuditLogEntity.java`: maps `admin_audit_logs`.
- Create `backend/src/main/java/com/youthmemory/modules/admin/repository/AdminAuditLogMapper.java`: MyBatis-Plus mapper.
- Create `backend/src/main/java/com/youthmemory/modules/admin/repository/AdminAuditLogRepository.java`: append-only audit insert.
- Create `backend/src/main/java/com/youthmemory/modules/admin/service/AdminAuditService.java`: sanitized audit entry creation.
- Create `backend/src/main/java/com/youthmemory/modules/admin/service/UserGovernanceService.java`: approve/reject/disable/enable user status transitions.
- Create `backend/src/main/java/com/youthmemory/modules/admin/dto/AdminUserQuery.java`: admin user list filters.
- Create `backend/src/main/java/com/youthmemory/modules/admin/dto/AdminUserListItemResponse.java`: sanitized admin user-list row.
- Create `backend/src/main/java/com/youthmemory/modules/admin/dto/AdminUserGovernanceRequest.java`: `APPROVE` / `REJECT` / `DISABLE` / `ENABLE` request body.
- Create `backend/src/main/java/com/youthmemory/modules/admin/controller/AdminUserController.java`: `/api/v1/admin/users` governance endpoints.
- Create `backend/src/main/java/com/youthmemory/modules/admin/controller/AdminInviteCodeController.java`: `/api/v1/admin/invite-codes` creation/list/disable endpoints.
- Create `backend/src/test/java/com/youthmemory/modules/admin/UserGovernanceServiceTest.java`: status transition and audit tests.
- Create `backend/src/test/java/com/youthmemory/modules/admin/AdminApiIntegrationTest.java`: JWT-admin authorization, ordinary-user 403, and sensitive-field filtering tests.
- Modify `backend/src/test/resources/db/testdata/auth-users.sql`: add rejected/admin fixtures as needed.
- Create `backend/src/test/resources/db/testdata/admission-api.sql`: H2 DDL and seed data for admission API integration tests while test Flyway is disabled.

## Global Implementation Rules

- Every new or changed Java production public type, constructor, public method, and key business method must have JavaDoc; public type and public API JavaDoc include `@author LJD`.
- Before every commit in this plan, run the focused tests for that task, run spec review, run code-quality review, fix any findings, run `git diff --check`, and inspect `git status --short`.
- DTOs remain separate from Entity classes. Controllers only map HTTP/JWT/request data and call services; services own transactions, authorization, privacy filtering, rate limits, and status transitions; repositories own persistence.
- Invite-code plaintext, email verification code plaintext, password, login email, JWT, object key, contact value, and generated access URLs must not be written to logs, audit metadata, exception messages, or ordinary responses.
- If Docker remains unavailable, do not claim full backend verification; use non-Docker focused tests for progress and rerun full Testcontainers verification when Docker is available.

## Task 1: Invite-Code Hashing

**Files:**
- Modify: `.env.example`
- Modify: `deploy/scripts/prepare-local-env.sh`
- Modify: `README.md`
- Create: `backend/src/main/java/com/youthmemory/modules/auth/config/AdmissionProperties.java`
- Create: `backend/src/main/java/com/youthmemory/modules/auth/service/InviteCodeHashService.java`
- Create: `backend/src/test/java/com/youthmemory/modules/auth/AdmissionPropertiesIntegrationTest.java`
- Create: `backend/src/test/java/com/youthmemory/modules/auth/InviteCodeHashServiceTest.java`
- Modify: `backend/src/main/resources/application.yml`
- Modify: `backend/src/test/resources/application.yml`

- [ ] **Step 1: Write failing tests**

Create tests that expect:
- blank pepper is rejected at construction time;
- `hash(" AbC-123 ")` equals `hash("abc-123")`;
- the hash is a lowercase 64-character hex string;
- different plaintext codes produce different hashes;
- the plaintext invite code never appears in the hash result.
- Spring test context starts with `backend/src/test/resources/application.yml` because a non-secret test pepper is configured.
- a configuration test with an empty pepper fails with a clear message mentioning `INVITE_CODE_PEPPER`.

Run:

```bash
mvn -f backend/pom.xml -Dtest=InviteCodeHashServiceTest,AdmissionPropertiesIntegrationTest test
```

Expected: compilation fails because `AdmissionProperties` and `InviteCodeHashService` do not exist.

- [ ] **Step 2: Implement minimal hashing**

Implement `AdmissionProperties` as a `@Component` plus `@ConfigurationProperties(prefix = "app.admission")` bean with:
- `inviteCodePepper`
- `emailCodeTtlSeconds` default `300`
- `emailCodeResendSeconds` default `60`
- `emailCodeHourlyLimit` default `5`
- `emailCodeMaxAttempts` default `5`
- `registerMinuteLimit` default `5`
- `loginMinuteLimit` default `10`
- `reapplyMinuteLimit` default `3`
- `adminWriteMinuteLimit` default `60`
- `emailFrom` for production email sender.

Implement `InviteCodeHashService` with HMAC-SHA256:
- normalize plaintext with `trim().toLowerCase(Locale.ROOT)`;
- reject blank plaintext with `BusinessException(ApiResultCode.BAD_REQUEST, "邀请码不能为空")`;
- use `Mac.getInstance("HmacSHA256")`;
- return lowercase hex.

Add `app.admission.invite-code-pepper: ${INVITE_CODE_PEPPER:}` to main `application.yml` and a non-secret test pepper to test `application.yml`.

Update `.env.example` with an `INVITE_CODE_PEPPER` entry under runtime secrets. Update `deploy/scripts/prepare-local-env.sh` to generate the value with `random_base64 48`. Update README runtime notes so local developers know `prepare-local-env.sh` creates it and production must source it from a secret manager.

- [ ] **Step 3: Verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=InviteCodeHashServiceTest,AdmissionPropertiesIntegrationTest test
```

Expected: PASS.

- [ ] **Step 4: Review and commit**

Run the global pre-commit gate, then:

```bash
git add .env.example deploy/scripts/prepare-local-env.sh README.md backend/src/main/java/com/youthmemory/modules/auth/config/AdmissionProperties.java backend/src/main/java/com/youthmemory/modules/auth/service/InviteCodeHashService.java backend/src/test/java/com/youthmemory/modules/auth/AdmissionPropertiesIntegrationTest.java backend/src/test/java/com/youthmemory/modules/auth/InviteCodeHashServiceTest.java backend/src/main/resources/application.yml backend/src/test/resources/application.yml
git commit -m "feat(backend): 增加邀请码哈希服务"
```

## Task 2: Email Verification Codes

**Files:**
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `backend/src/main/java/com/youthmemory/modules/auth/config/AdmissionProperties.java`
- Create: `backend/src/main/java/com/youthmemory/modules/auth/service/EmailCodeSender.java`
- Create: `backend/src/main/java/com/youthmemory/modules/auth/service/MailEmailCodeSender.java`
- Create: `backend/src/main/java/com/youthmemory/modules/auth/service/EmailVerificationCodeService.java`
- Create: `backend/src/test/java/com/youthmemory/modules/auth/EmailVerificationCodeServiceTest.java`

- [ ] **Step 1: Write failing tests**

Cover:
- code is six digits and sent through `EmailCodeSender`;
- same normalized email cannot request again within `emailCodeResendSeconds`;
- more than `emailCodeHourlyLimit` sends in one hour returns `TOO_MANY_REQUESTS`;
- wrong verification increments attempts and eventually locks validation;
- expired code is rejected;
- successful consume is one-time and removes the code.

Run:

```bash
mvn -f backend/pom.xml -Dtest=EmailVerificationCodeServiceTest test
```

Expected: compilation fails because the service and sender do not exist.

- [ ] **Step 2: Implement service**

Use Caffeine caches, `Clock`, `SecureRandom`, and SHA-256 for code hashes. Store only hash, expiry, send history timestamps, and failure count. Do not log code, email-code hash, or SMTP response details. `MailEmailCodeSender` uses `JavaMailSender` and sends a plain subject/body; tests use a fake sender.

Update `.env.example` and README runtime notes for Spring Boot mail settings:
- `SPRING_MAIL_HOST`
- `SPRING_MAIL_PORT`
- `SPRING_MAIL_USERNAME`
- `SPRING_MAIL_PASSWORD`
- `SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH`
- `SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE`
- `APP_ADMISSION_EMAIL_FROM`

Keep SMTP credentials as runtime-only secrets; `prepare-local-env.sh` may leave SMTP placeholders because local tests use a fake sender.

- [ ] **Step 3: Verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=EmailVerificationCodeServiceTest test
```

Expected: PASS.

- [ ] **Step 4: Review and commit**

```bash
git add .env.example README.md backend/src/main/java/com/youthmemory/modules/auth/config/AdmissionProperties.java backend/src/main/java/com/youthmemory/modules/auth/service/EmailCodeSender.java backend/src/main/java/com/youthmemory/modules/auth/service/MailEmailCodeSender.java backend/src/main/java/com/youthmemory/modules/auth/service/EmailVerificationCodeService.java backend/src/test/java/com/youthmemory/modules/auth/EmailVerificationCodeServiceTest.java
git commit -m "feat(backend): 增加邮箱验证码服务"
```

## Task 3: Admission Rate Limiting

**Files:**
- Create: `backend/src/main/java/com/youthmemory/modules/auth/service/AdmissionRateLimiter.java`
- Create: `backend/src/test/java/com/youthmemory/modules/auth/AdmissionRateLimiterTest.java`
- Modify: `backend/src/main/java/com/youthmemory/modules/auth/service/AuthService.java`
- Modify: `backend/src/test/java/com/youthmemory/modules/auth/AuthIntegrationTest.java`

- [ ] **Step 1: Write failing tests**

Cover:
- registration attempts are limited per normalized email and remote address;
- login attempts are limited per normalized email and remote address;
- rejected-account reapply attempts are limited per user id;
- admin admission writes are limited per admin id;
- limits use values from `AdmissionProperties` and return `BusinessException(ApiResultCode.TOO_MANY_REQUESTS)` when exceeded.
- `AuthService.login` invokes the login limiter before password verification so repeated wrong-password login attempts receive `TOO_MANY_REQUESTS` after the configured threshold.

Run:

```bash
mvn -f backend/pom.xml -Dtest=AdmissionRateLimiterTest,AuthIntegrationTest test
```

Expected: compilation fails because `AdmissionRateLimiter` does not exist.

- [ ] **Step 2: Implement limiter**

Use Bucket4j or Caffeine-backed counters with an injectable `Clock`. Expose focused methods:
- `checkRegister(String email, String remoteAddress)`
- `checkLogin(String email, String remoteAddress)`
- `checkReapply(UUID userId)`
- `checkAdminWrite(UUID adminId)`

Normalize email and remote-address keys before lookup. Do not store raw passwords, invite codes, email verification codes, contact values, JWTs, or request bodies in limiter keys.

Inject `AdmissionRateLimiter` into `AuthService` and call `checkLogin(normalizedEmail, remoteAddress)` before password verification. Until controllers pass a real remote address, use a small adapter method that accepts nullable remote address and normalizes missing addresses to `unknown`; a later HTTP-context refinement can pass the real client address without changing the limiter contract.

- [ ] **Step 3: Verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=AdmissionRateLimiterTest,AuthIntegrationTest test
```

Expected: PASS.

- [ ] **Step 4: Review and commit**

```bash
git add backend/src/main/java/com/youthmemory/modules/auth/service/AdmissionRateLimiter.java backend/src/test/java/com/youthmemory/modules/auth/AdmissionRateLimiterTest.java backend/src/main/java/com/youthmemory/modules/auth/service/AuthService.java backend/src/test/java/com/youthmemory/modules/auth/AuthIntegrationTest.java
git commit -m "feat(backend): 增加准入限流服务"
```

## Task 4: Invite-Code Persistence

**Files:**
- Create: `backend/src/main/java/com/youthmemory/modules/invite/entity/InviteCodeEntity.java`
- Create: `backend/src/main/java/com/youthmemory/modules/invite/repository/InviteCodeMapper.java`
- Create: `backend/src/main/java/com/youthmemory/modules/invite/repository/InviteCodeRepository.java`
- Create: `backend/src/test/java/com/youthmemory/modules/invite/InviteCodeRepositoryTest.java`

- [ ] **Step 1: Write failing repository tests**

Build H2 test DDL for `invite_codes` using the same column names and constraints required by `V1__init_schema.sql`, then cover:
- active unused code consumes once and increments `used_count`;
- disabled, expired, exhausted, missing, or soft-deleted code returns the same false result;
- creation stores hash only and never stores plaintext.
- entity/repository mapping uses the V1 column set for `code_hash`, `hash_algorithm`, `max_uses`, `used_count`, `expires_at`, `disabled`, `disabled_at`, `disabled_by`, `note`, `created_by`, `updated_by`, `deleted_at`, and `version`.

Run:

```bash
mvn -f backend/pom.xml -Dtest=InviteCodeRepositoryTest test
```

Expected: compile failure for missing invite persistence classes.

- [ ] **Step 2: Implement repository**

Implement mapper and repository methods:
- `insert(InviteCodeEntity entity)`
- `boolean consumeUsableCode(String codeHash, OffsetDateTime now)`
- `Optional<InviteCodeEntity> findByHash(String codeHash)`
- `void disable(UUID id, UUID adminId, OffsetDateTime now)`

Use a conditional MyBatis-Plus update for `consumeUsableCode` so callers cannot distinguish invalid/expired/exhausted codes.

- [ ] **Step 3: Verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=InviteCodeRepositoryTest test
```

Expected: PASS.

- [ ] **Step 4: Review and commit**

```bash
git add backend/src/main/java/com/youthmemory/modules/invite/entity/InviteCodeEntity.java backend/src/main/java/com/youthmemory/modules/invite/repository/InviteCodeMapper.java backend/src/main/java/com/youthmemory/modules/invite/repository/InviteCodeRepository.java backend/src/test/java/com/youthmemory/modules/invite/InviteCodeRepositoryTest.java
git commit -m "feat(backend): 增加邀请码持久化"
```

## Task 5: Registration API

**Files:**
- Create: `backend/src/main/java/com/youthmemory/modules/auth/dto/SendVerifyCodeRequest.java`
- Create: `backend/src/main/java/com/youthmemory/modules/auth/dto/RegisterRequest.java`
- Create: `backend/src/main/java/com/youthmemory/modules/auth/service/RegistrationService.java`
- Modify: `backend/src/main/java/com/youthmemory/modules/auth/controller/AuthController.java`
- Modify: `backend/src/main/java/com/youthmemory/config/SecurityConfig.java`
- Modify: `backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java`
- Modify: `backend/src/main/java/com/youthmemory/modules/user/service/UserAccountService.java`
- Create: `backend/src/test/java/com/youthmemory/modules/auth/RegistrationServiceTest.java`
- Modify: `backend/src/test/java/com/youthmemory/modules/auth/AuthIntegrationTest.java`
- Create: `backend/src/test/resources/db/testdata/admission-api.sql`

- [ ] **Step 1: Write failing tests**

Unit tests:
- successful registration verifies email code, consumes invite, inserts `PENDING USER` with encoded password and all privacy defaults false;
- password shorter than 12 characters returns `BAD_REQUEST` and does not verify email code or consume invite;
- sending a verification code to an email already held by a database-active row (`deleted_at IS NULL`) returns the same neutral success response as a new email but does not send a code;
- duplicate normalized email already held by a database-active row (`deleted_at IS NULL`) returns a generic `CONFLICT` only after the caller has proven inbox access with a valid verification code; it never consumes invite usage and does not reveal the account status;
- invalid invite returns generic `CONFLICT` without revealing reason;
- bad email code returns `BAD_REQUEST` and does not consume invite;
- endpoint response has `code=0` and no password hash, invite plaintext, or verification code.
- newly registered `PENDING` users can log in and `/auth/me` returns empty capabilities with no email or password hash.
- API integration tests use `admission-api.sql` to create H2-compatible `users` and `invite_codes` tables because test Flyway is disabled.

Run:

```bash
mvn -f backend/pom.xml -Dtest=RegistrationServiceTest test
```

Expected: compile failure for missing registration service/request DTOs.

- [ ] **Step 2: Implement registration flow**

`RegistrationService.sendVerifyCode(SendVerifyCodeRequest, remoteAddress)` must normalize email, apply registration/email-code rate limits, check whether a database-active row (`deleted_at IS NULL`) already holds the email, return neutral success without sending when the email exists, and call `EmailVerificationCodeService` only for new emails. The public response must not reveal whether an account exists.

`RegistrationService.register(RegisterRequest)` must be `@Transactional` and ordered:
1. normalize email;
2. apply registration rate limit;
3. validate password strength with at least 12 characters;
4. verify email code for `REGISTER`;
5. reject duplicate normalized email held by any database-active row (`deleted_at IS NULL`) with generic `CONFLICT`; this includes `account_status = 'DELETED'` rows that represent pending privacy deletion and must not release the login email yet;
6. hash invite code and conditionally consume it;
7. create `UserEntity` with `PENDING`, role `USER`, encoded password, `directoryVisible=false`, `showRealName=false`, `showAvatar=false`, `reapplyCount=0`.

Do not return sensitive data.

- [ ] **Step 3: Add controller and security wiring**

Add:
- `POST /api/v1/auth/send-verify-code` public;
- `POST /api/v1/auth/register` public.

Permit those two endpoints in `SecurityConfig`; keep `/auth/reapply` authenticated.

- [ ] **Step 4: Verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=RegistrationServiceTest,AuthIntegrationTest test
```

Expected: PASS.

- [ ] **Step 5: Review and commit**

```bash
git add backend/src/main/java/com/youthmemory/modules/auth/dto/SendVerifyCodeRequest.java backend/src/main/java/com/youthmemory/modules/auth/dto/RegisterRequest.java backend/src/main/java/com/youthmemory/modules/auth/service/RegistrationService.java backend/src/main/java/com/youthmemory/modules/auth/controller/AuthController.java backend/src/main/java/com/youthmemory/config/SecurityConfig.java backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java backend/src/main/java/com/youthmemory/modules/user/service/UserAccountService.java backend/src/test/java/com/youthmemory/modules/auth/RegistrationServiceTest.java backend/src/test/java/com/youthmemory/modules/auth/AuthIntegrationTest.java backend/src/test/resources/db/testdata/admission-api.sql
git commit -m "feat(backend): 接入邀请码注册"
```

## Task 6: Reapply API

**Files:**
- Create: `backend/src/main/java/com/youthmemory/modules/auth/dto/ReapplyRequest.java`
- Modify: `backend/src/main/java/com/youthmemory/modules/auth/service/RegistrationService.java`
- Modify: `backend/src/main/java/com/youthmemory/modules/auth/controller/AuthController.java`
- Modify: `backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java`
- Modify: `backend/src/test/java/com/youthmemory/modules/auth/RegistrationServiceTest.java`
- Modify: `backend/src/test/java/com/youthmemory/modules/auth/AuthIntegrationTest.java`

- [ ] **Step 1: Write failing tests**

Cover:
- `REJECTED` user can update audit profile fields and move to `PENDING`;
- `reapply_count` increments;
- `rejection_reason`, `approved_at`, `approved_by`, `disabled_at`, and `disabled_by` are cleared when appropriate;
- `ACTIVE`, `PENDING`, `DISABLED`, and missing accounts are rejected.
- reapply is rate-limited by current user id.
- `REJECTED` users can log in and `/auth/me` returns empty capabilities plus the user-facing rejection reason.

Run:

```bash
mvn -f backend/pom.xml -Dtest=RegistrationServiceTest test
```

Expected: failing tests because reapply is not implemented.

- [ ] **Step 2: Implement reapply**

`RegistrationService.reapply(UUID userId, ReapplyRequest request)` must apply reapply rate limit, load current account from DB, require `REJECTED`, update only real name, nickname, graduation year, class name, major, and set status back to `PENDING`.

- [ ] **Step 3: Verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=RegistrationServiceTest,AuthIntegrationTest test
```

Expected: PASS.

- [ ] **Step 4: Review and commit**

```bash
git add backend/src/main/java/com/youthmemory/modules/auth/dto/ReapplyRequest.java backend/src/main/java/com/youthmemory/modules/auth/service/RegistrationService.java backend/src/main/java/com/youthmemory/modules/auth/controller/AuthController.java backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java backend/src/test/java/com/youthmemory/modules/auth/RegistrationServiceTest.java backend/src/test/java/com/youthmemory/modules/auth/AuthIntegrationTest.java
git commit -m "feat(backend): 增加审核重提交"
```

## Task 7: Admin User Governance and Audit

**Files:**
- Create: `backend/src/main/java/com/youthmemory/modules/admin/entity/AdminAuditLogEntity.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/repository/AdminAuditLogMapper.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/repository/AdminAuditLogRepository.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/service/AdminAuditService.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/service/UserGovernanceService.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/dto/AdminUserQuery.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/dto/AdminUserListItemResponse.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/dto/AdminUserGovernanceRequest.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/controller/AdminUserController.java`
- Create: `backend/src/test/java/com/youthmemory/modules/admin/UserGovernanceServiceTest.java`
- Create: `backend/src/test/java/com/youthmemory/modules/admin/AdminApiIntegrationTest.java`
- Modify: `backend/src/test/resources/db/testdata/admission-api.sql`

- [ ] **Step 1: Write failing tests**

Cover:
- `GET /api/v1/admin/users?status=PENDING&page=1&pageSize=20` returns `PageResponse<AdminUserListItemResponse>` for ACTIVE ADMIN users, supports status filtering, and does not include password hash or login email;
- `PATCH /api/v1/admin/users/{userId}` accepts `AdminUserGovernanceRequest` with `action` in `APPROVE` / `REJECT` / `DISABLE` / `ENABLE` and optional `reason`;
- ACTIVE ADMIN can approve PENDING/REJECTED user;
- reject requires nonblank user-facing reason and writes `REJECTED`;
- disable/enable status transitions do not change user privacy switches;
- non-admin and non-active admin requests are forbidden;
- every write operation creates an audit log without password, login email, invite plaintext, full contacts, object key, or access URL.
- disabling a user makes an already issued JWT fail `/auth/me` with `ACCOUNT_NOT_ACTIVE` on the next request.
- admin write operations are rate-limited by admin id.
- API integration tests use `admission-api.sql` to create H2-compatible `users` and `admin_audit_logs` tables because test Flyway is disabled.

Run:

```bash
mvn -f backend/pom.xml -Dtest=UserGovernanceServiceTest,AdminApiIntegrationTest test
```

Expected: compile failure for missing admin governance services/controllers.

- [ ] **Step 2: Implement governance**

Use `CurrentUserService.requireAdmin(adminId)` before every operation. Apply admin-write rate limiting before status mutations. `AdminUserQuery` contains `status`, `page`, and `pageSize`; `AdminUserListItemResponse` contains `userId`, `realName`, `nickname`, `role`, `accountStatus`, `graduationYear`, `className`, `major`, `rejectionReason`, `createdAt`, and `updatedAt`, but never login email or password hash. Insert audit logs through `AdminAuditService`; sanitize `reasonSummary` and metadata before persistence.

- [ ] **Step 3: Verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=UserGovernanceServiceTest,AdminApiIntegrationTest test
```

Expected: PASS.

- [ ] **Step 4: Review and commit**

```bash
git add backend/src/main/java/com/youthmemory/modules/admin/entity/AdminAuditLogEntity.java backend/src/main/java/com/youthmemory/modules/admin/repository/AdminAuditLogMapper.java backend/src/main/java/com/youthmemory/modules/admin/repository/AdminAuditLogRepository.java backend/src/main/java/com/youthmemory/modules/admin/service/AdminAuditService.java backend/src/main/java/com/youthmemory/modules/admin/service/UserGovernanceService.java backend/src/main/java/com/youthmemory/modules/admin/dto/AdminUserQuery.java backend/src/main/java/com/youthmemory/modules/admin/dto/AdminUserListItemResponse.java backend/src/main/java/com/youthmemory/modules/admin/dto/AdminUserGovernanceRequest.java backend/src/main/java/com/youthmemory/modules/admin/controller/AdminUserController.java backend/src/test/java/com/youthmemory/modules/admin/UserGovernanceServiceTest.java backend/src/test/java/com/youthmemory/modules/admin/AdminApiIntegrationTest.java backend/src/test/resources/db/testdata/admission-api.sql
git commit -m "feat(backend): 增加用户审核治理"
```

## Task 8: Admin Invite-Code Governance

**Files:**
- Create: `backend/src/main/java/com/youthmemory/modules/admin/dto/CreateInviteCodeRequest.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/dto/CreateInviteCodeResponse.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/dto/InviteCodeAdminResponse.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/dto/DisableInviteCodeRequest.java`
- Create: `backend/src/main/java/com/youthmemory/modules/admin/controller/AdminInviteCodeController.java`
- Modify: `backend/src/main/java/com/youthmemory/modules/invite/repository/InviteCodeRepository.java`
- Modify: `backend/src/main/java/com/youthmemory/modules/admin/service/AdminAuditService.java`
- Create: `backend/src/test/java/com/youthmemory/modules/admin/AdminInviteCodeControllerTest.java`
- Modify: `backend/src/test/resources/db/testdata/admission-api.sql`

- [ ] **Step 1: Write failing tests**

Cover:
- `GET /api/v1/admin/invite-codes?page=1&pageSize=20&disabled=false` returns `PageResponse<InviteCodeAdminResponse>` and never includes plaintext or code hash;
- `POST /api/v1/admin/invite-codes` accepts `CreateInviteCodeRequest` and returns `CreateInviteCodeResponse` with plaintext exactly once;
- `PATCH /api/v1/admin/invite-codes/{inviteCodeId}` accepts `DisableInviteCodeRequest` with optional `reason` and disables the code;
- creation and disable both write sanitized audit logs;
- non-active admin accounts are rejected for create, list, and disable;
- create and disable apply `AdmissionRateLimiter.checkAdminWrite(adminId)`;
- disable is idempotent enough for UI retry;
- ordinary users receive 403.
- API integration tests use `admission-api.sql` to create H2-compatible `invite_codes`, `users`, and `admin_audit_logs` tables because test Flyway is disabled.

Run:

```bash
mvn -f backend/pom.xml -Dtest=AdminInviteCodeControllerTest test
```

Expected: compile failure for missing admin invite controller/DTOs.

- [ ] **Step 2: Implement API**

Use `CurrentUserService.requireAdmin(adminId)` before every operation and `AdmissionRateLimiter.checkAdminWrite(adminId)` before create/disable. Generate random invite plaintext with at least 128 bits of entropy, group it for display, store only HMAC hash, and return plaintext only in `CreateInviteCodeResponse`. `InviteCodeAdminResponse` contains `id`, `maxUses`, `usedCount`, `expiresAt`, `disabled`, `createdAt`, and `note`, but never `codeHash` or plaintext.

- [ ] **Step 3: Verify green**

Run:

```bash
mvn -f backend/pom.xml -Dtest=AdminInviteCodeControllerTest test
```

Expected: PASS.

- [ ] **Step 4: Review and commit**

```bash
git add backend/src/main/java/com/youthmemory/modules/admin/dto/CreateInviteCodeRequest.java backend/src/main/java/com/youthmemory/modules/admin/dto/CreateInviteCodeResponse.java backend/src/main/java/com/youthmemory/modules/admin/dto/InviteCodeAdminResponse.java backend/src/main/java/com/youthmemory/modules/admin/dto/DisableInviteCodeRequest.java backend/src/main/java/com/youthmemory/modules/admin/controller/AdminInviteCodeController.java backend/src/main/java/com/youthmemory/modules/invite/repository/InviteCodeRepository.java backend/src/main/java/com/youthmemory/modules/admin/service/AdminAuditService.java backend/src/test/java/com/youthmemory/modules/admin/AdminInviteCodeControllerTest.java backend/src/test/resources/db/testdata/admission-api.sql
git commit -m "feat(backend): 增加邀请码治理接口"
```

## Task 9: Admission Verification

**Files:**
- Modify: `README.md`
- Modify: `AGENTS.md`
- Modify other docs only if implementation discoveries change contract wording.

- [ ] **Step 1: Run focused admission tests**

Run:

```bash
mvn -f backend/pom.xml -Dtest=InviteCodeHashServiceTest,AdmissionPropertiesIntegrationTest,EmailVerificationCodeServiceTest,AdmissionRateLimiterTest,InviteCodeRepositoryTest,RegistrationServiceTest,AuthIntegrationTest,UserGovernanceServiceTest,AdminApiIntegrationTest,AdminInviteCodeControllerTest test
```

Expected: PASS.

- [ ] **Step 2: Run non-Docker backend tests while local Docker is unavailable**

Run:

```bash
mvn -f backend/pom.xml test -Dtest='!PostgresMigrationIntegrationTest'
```

Expected: PASS. This does not replace the required PostgreSQL migration verification.

- [ ] **Step 3: Run full backend verification when Docker is available**

Run:

```bash
mvn -f backend/pom.xml test
mvn -f backend/pom.xml test -Pcoverage-check
mvn -f backend/pom.xml package
```

Expected at P0 completion: all pass, coverage check proves line and branch coverage at least 90%. If Docker remains unavailable, record the blocker and do not claim final backend completion.

- [ ] **Step 4: Update factual repository status docs**

Update `README.md` and `AGENTS.md` so they no longer say admission APIs are missing after this admission slice lands. Keep them precise: registration, email verification, invite-code governance, review/reapply, and user governance are implemented, while profile/directory/foodmap/media and the remaining P0 governance slices are still pending until their plans land.

- [ ] **Step 5: Commit docs/status updates if changed**

Run the global pre-commit gate, then:

```bash
git add README.md AGENTS.md docs/superpowers/plans/2026-07-08-backend-p0-admission.md
git commit -m "docs(backend): 更新准入模块实施状态"
```

## Self-Review

- Spec coverage: this plan covers the admission slice from the P0 design: email code, invite code, registration, reapply, user review/disable/enable, invite governance, and audit.
- Placeholder scan: no placeholder markers; each task has concrete files, commands, and acceptance criteria.
- Type consistency: DTO names match existing frontend `RegisterPayload` and `SendVerifyCodePayload`; endpoints match `docs/requirements.md` §9 API contract.
- Deferred scope: profile/directory, food map, media authorization, and remaining admin map/media governance are handled by later plans after admission lands.
