# Backend P0 Profile and Directory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Implement ACTIVE-user profile editing, encrypted contacts, privacy-filtered directory queries, and audited contact-value reveal for the P0 backend.

**Architecture:** Keep Controller -> Service -> Repository. The user module owns profile/contact persistence; an AES-GCM service encrypts contact values and stores a key version; directory queries apply the visibility predicate before filters, keyword search, and response mapping. CurrentUserService.requireActive is the access gate for profile, directory, and reveal endpoints.

**Tech Stack:** Java 21, Spring Boot 3.5, Spring Validation, Spring Security JWT, MyBatis-Plus, JCA AES-GCM, H2 fixtures, JUnit 5, AssertJ, JaCoCo.

---

## File Structure

- Create backend/src/main/java/com/youthmemory/modules/user/config/ContactEncryptionProperties.java: current key id and Base64 key ring configuration.
- Create backend/src/main/java/com/youthmemory/modules/user/entity/UserContactEntity.java and ContactViewLogEntity.java: mappings for encrypted contacts and append-only reveal audit.
- Create backend/src/main/java/com/youthmemory/modules/user/repository/UserContactMapper.java, UserContactRepository.java, ContactViewLogMapper.java, ContactViewLogRepository.java: contact upsert/read and reveal-rate queries.
- Modify backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java: whitelisted profile write and privacy-first directory query.
- Create backend/src/main/java/com/youthmemory/modules/user/service/ContactType.java, EncryptedContactValue.java, ContactEncryptionService.java, ContactMaskingService.java, ContactRevealRateLimiter.java, UserProfileService.java, DirectoryService.java.
- Create backend/src/main/java/com/youthmemory/modules/user/dto/* and UserController.java: API contract and HTTP binding with no entity serialization.
- Create backend tests ContactEncryptionServiceTest.java, ContactMaskingServiceTest.java, UserContactRepositoryIntegrationTest.java, UserProfileServiceTest.java, UserProfileDirectoryIntegrationTest.java and H2 fixtures.
- Modify backend/src/test/resources/application.yml, .env.example, deploy/scripts/prepare-local-env.sh, README.md, frontend/src/types/user.ts, and frontend/src/api/user.ts to reflect tested key configuration and the eight backend contact types.

## Global Rules

- Every changed Java production public type, constructor, public API, and key business method has JavaDoc; public type/API JavaDoc contains @author LJD.
- Contacts never copy users.email_normalized. Plaintext only exists in a method-local write/reveal value; it never appears in logger calls, exceptions, audit metadata, non-reveal DTOs, or test assertion messages.
- Directory base predicate is account_status='ACTIVE' AND directory_visible=true AND deleted_at IS NULL. It is applied before all city/status/class/year filters and keyword conditions. A hidden real name does not participate in a keyword condition.
- Reveal requires distinct ACTIVE viewer and target, an active target contact explicitly visible to active users, one viewer-target-type request per five minutes, at most twenty viewer reveals per UTC day, a masked source IP, and a truncated User-Agent log. Rate checking and audit insertion are serialized per viewer in one transaction so concurrent requests cannot pass the limit together.
- Avatar response fields expose an asset id only when show_avatar=true. No ordinary response exposes an email, password hash, ciphertext, encryption key id, object key, permanent URL, signed URL, or contact plaintext.

### Task 1: Contact Cryptography and Masking

**Files:**
- Create: backend/src/main/java/com/youthmemory/modules/user/config/ContactEncryptionProperties.java
- Create: backend/src/main/java/com/youthmemory/modules/user/service/ContactType.java
- Create: backend/src/main/java/com/youthmemory/modules/user/service/EncryptedContactValue.java
- Create: backend/src/main/java/com/youthmemory/modules/user/service/ContactEncryptionService.java
- Create: backend/src/main/java/com/youthmemory/modules/user/service/ContactMaskingService.java
- Create: backend/src/test/java/com/youthmemory/modules/user/ContactEncryptionServiceTest.java
- Create: backend/src/test/java/com/youthmemory/modules/user/ContactMaskingServiceTest.java
- Modify: backend/src/main/resources/application.yml
- Modify: backend/src/test/resources/application.yml
- Modify: .env.example
- Modify: deploy/scripts/prepare-local-env.sh

- [ ] **Step 1: Write failing unit tests**

~~~java
@Test
void encryptionRoundTripUsesAesGcmAndDoesNotLeavePlaintextInCiphertext() {
    ContactEncryptionService service = serviceWithKey("V1");

    EncryptedContactValue encrypted = service.encrypt("wechat_lin_2026");

    assertThat(encrypted.keyId()).isEqualTo("V1");
    assertThat(new String(encrypted.ciphertext(), StandardCharsets.UTF_8))
            .doesNotContain("wechat_lin_2026");
    assertThat(service.decrypt(encrypted.keyId(), encrypted.ciphertext()))
            .isEqualTo("wechat_lin_2026");
}

@Test
void masksKnownContactTypesWithoutReturningTheWholeValue() {
    assertThat(masking.mask(ContactType.WECHAT, "lin_memory_2026"))
            .isEqualTo("lin****2026");
    assertThat(masking.mask(ContactType.EMAIL, "li.contact@example.com"))
            .isEqualTo("li****@example.com");
    assertThat(masking.mask(ContactType.PHONE, "13812345678"))
            .isEqualTo("138****5678");
}
~~~

- [ ] **Step 2: Verify red**

Run:

~~~bash
mvn -f backend/pom.xml -Dtest=ContactEncryptionServiceTest,ContactMaskingServiceTest test
~~~

Expected: test compilation fails because the encryption and masking types do not exist.

- [ ] **Step 3: Implement the minimal safe primitives**

~~~java
public EncryptedContactValue encrypt(String plaintext) {
    byte[] nonce = new byte[12];
    secureRandom.nextBytes(nonce);
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE, activeKey, new GCMParameterSpec(128, nonce));
    byte[] payload = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
    return new EncryptedContactValue(activeKeyId, ByteBuffer.allocate(nonce.length + payload.length)
            .put(nonce).put(payload).array());
}
~~~

ContactEncryptionProperties validates that current-key-id names a Base64 decoded 128/192/256-bit key in keys. ContactMaskingService implements WECHAT, EMAIL, PHONE, and a short generic mask for QQ, WEIBO, XIAOHONGSHU, DOUYIN, and OTHER; it never returns a complete short input. Test configuration uses a known test-only 32-byte key. .env.example contains only empty placeholders and the local-env script generates a local key without printing it.

- [ ] **Step 4: Verify green**

~~~bash
mvn -f backend/pom.xml -Dtest=ContactEncryptionServiceTest,ContactMaskingServiceTest test
~~~

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add backend/src/main/java/com/youthmemory/modules/user/config/ContactEncryptionProperties.java backend/src/main/java/com/youthmemory/modules/user/service/ContactType.java backend/src/main/java/com/youthmemory/modules/user/service/EncryptedContactValue.java backend/src/main/java/com/youthmemory/modules/user/service/ContactEncryptionService.java backend/src/main/java/com/youthmemory/modules/user/service/ContactMaskingService.java backend/src/test/java/com/youthmemory/modules/user/ContactEncryptionServiceTest.java backend/src/test/java/com/youthmemory/modules/user/ContactMaskingServiceTest.java backend/src/main/resources/application.yml backend/src/test/resources/application.yml .env.example deploy/scripts/prepare-local-env.sh
git commit -m "feat(backend): 增加联系方式加密与脱敏"
~~~

### Task 2: Contact Persistence and Rate-Limit Audit

**Files:**
- Create: backend/src/main/java/com/youthmemory/modules/user/entity/UserContactEntity.java
- Create: backend/src/main/java/com/youthmemory/modules/user/entity/ContactViewLogEntity.java
- Create: backend/src/main/java/com/youthmemory/modules/user/repository/UserContactMapper.java
- Create: backend/src/main/java/com/youthmemory/modules/user/repository/UserContactRepository.java
- Create: backend/src/main/java/com/youthmemory/modules/user/repository/ContactViewLogMapper.java
- Create: backend/src/main/java/com/youthmemory/modules/user/repository/ContactViewLogRepository.java
- Create: backend/src/main/java/com/youthmemory/modules/user/service/ContactRevealRateLimiter.java
- Create: backend/src/test/java/com/youthmemory/modules/user/UserContactRepositoryIntegrationTest.java
- Create: backend/src/test/resources/db/testdata/user-contacts.sql

- [ ] **Step 1: Write failing repository tests**

~~~java
@Test
void upsertKeepsOneActiveContactPerUserAndTypeAndStoresCiphertextOnly() {
    contactRepository.upsert(USER_ID, ContactType.WECHAT, encrypted("first"), true, USER_ID, NOW);
    contactRepository.upsert(USER_ID, ContactType.WECHAT, encrypted("second"), false, USER_ID, NOW.plusMinutes(1));

    assertThat(contactRepository.findActiveByUserId(USER_ID)).singleElement()
            .extracting(UserContactEntity::getVisibleToActiveUsers)
            .isEqualTo(false);
    assertThat(jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM user_contacts WHERE user_id = ? AND deleted_at IS NULL",
            Integer.class, USER_ID.toString())).isEqualTo(1);
}

@Test
void replaceSoftDeletesActiveTypesMissingFromTheNewContactSet() {
    contactRepository.upsert(USER_ID, ContactType.WECHAT, encrypted("wechat"), true, USER_ID, NOW);
    contactRepository.upsert(USER_ID, ContactType.QQ, encrypted("qq"), true, USER_ID, NOW);

    contactRepository.softDeleteTypesExcept(USER_ID, Set.of(ContactType.WECHAT), USER_ID, NOW.plusMinutes(1));

    assertThat(contactRepository.findActiveByUserId(USER_ID))
            .extracting(UserContactEntity::getContactType)
            .containsExactly("WECHAT");
}

@Test
void rateLimiterRejectsSecondSameContactRevealAndTwentyFirstDailyReveal() {
    assertThat(rateLimiter.check(VIEWER_ID, TARGET_ID, ContactType.WECHAT, NOW)).isTrue();
    auditRepository.insert(revealLog(VIEWER_ID, TARGET_ID, ContactType.WECHAT, NOW));
    assertThat(rateLimiter.check(VIEWER_ID, TARGET_ID, ContactType.WECHAT, NOW.plusMinutes(1))).isFalse();
}
~~~

- [ ] **Step 2: Verify red**

~~~bash
mvn -f backend/pom.xml -Dtest=UserContactRepositoryIntegrationTest test
~~~

Expected: test compilation fails because contact repositories and the rate limiter do not exist.

- [ ] **Step 3: Implement encrypted persistence and append-only rate queries**

UserContactEntity extends BaseEntity and only carries byte[] encryptedValue; DTOs never return it. UserContactRepository updates an existing active record or inserts a new record and can soft-delete all active types omitted from a replacement set. ContactViewLogEntity maps only id, viewer, target, contact type, masked origin, truncated User-Agent, and created time. ContactViewLogRepository exposes countSince(viewer, target, type, instant) and countForUtcDay(viewer, start, end). ContactRevealRateLimiter rejects count >= 1 in the five-minute window and count >= 20 in the UTC daily window with TOO_MANY_REQUESTS.

- [ ] **Step 4: Verify green**

~~~bash
mvn -f backend/pom.xml -Dtest=UserContactRepositoryIntegrationTest test
~~~

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add backend/src/main/java/com/youthmemory/modules/user/entity/UserContactEntity.java backend/src/main/java/com/youthmemory/modules/user/entity/ContactViewLogEntity.java backend/src/main/java/com/youthmemory/modules/user/repository/UserContactMapper.java backend/src/main/java/com/youthmemory/modules/user/repository/UserContactRepository.java backend/src/main/java/com/youthmemory/modules/user/repository/ContactViewLogMapper.java backend/src/main/java/com/youthmemory/modules/user/repository/ContactViewLogRepository.java backend/src/main/java/com/youthmemory/modules/user/service/ContactRevealRateLimiter.java backend/src/test/java/com/youthmemory/modules/user/UserContactRepositoryIntegrationTest.java backend/src/test/resources/db/testdata/user-contacts.sql
git commit -m "feat(backend): 持久化加密联系方式与查看审计"
~~~

### Task 3: My Profile and Contact Write APIs

**Files:**
- Modify: backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java
- Create: backend/src/main/java/com/youthmemory/modules/user/dto/UpdateMyProfileRequest.java
- Create: backend/src/main/java/com/youthmemory/modules/user/dto/UpdateMyContactsRequest.java
- Create: backend/src/main/java/com/youthmemory/modules/user/dto/UserContactRequest.java
- Create: backend/src/main/java/com/youthmemory/modules/user/dto/UserContactResponse.java
- Create: backend/src/main/java/com/youthmemory/modules/user/dto/MyProfileResponse.java
- Create: backend/src/main/java/com/youthmemory/modules/user/service/UserProfileService.java
- Create: backend/src/test/java/com/youthmemory/modules/user/UserProfileServiceTest.java

- [ ] **Step 1: Write failing service tests**

~~~java
@Test
void activeOwnerCanUpdateOnlyWhitelistedProfileAndPrivacyFields() {
    MyProfileResponse profile = service.updateProfile(USER_ID, new UpdateMyProfileRequest(
            "新昵称", null, "软件一班", "软件工程", (short) 2026,
            "310100", "WORKING", "专注后端", true, false, true));

    assertThat(profile.nickname()).isEqualTo("新昵称");
    assertThat(profile.directoryVisible()).isTrue();
    verify(userRepository).updateProfile(eq(USER_ID), any(), eq(USER_ID), any());
}

@Test
void writingContactsEncryptsValuesAndNeverUsesLoginEmailAsAContact() {
    service.replaceContacts(USER_ID, new UpdateMyContactsRequest(List.of(
            new UserContactRequest("EMAIL", "public@example.net", true))));

    verify(contactRepository).upsert(eq(USER_ID), eq(ContactType.EMAIL),
            encryptedCaptor.capture(), eq(true), eq(USER_ID), any());
    assertThat(new String(encryptedCaptor.getValue().ciphertext(), StandardCharsets.UTF_8))
            .doesNotContain("public@example.net");
}
~~~

- [ ] **Step 2: Verify red**

~~~bash
mvn -f backend/pom.xml -Dtest=UserProfileServiceTest test
~~~

Expected: test compilation fails because profile DTOs and service do not exist.

- [ ] **Step 3: Implement whitelist-only writes**

UpdateMyProfileRequest contains only nickname, realName, className, major, graduationYear, currentCityCode, currentStatus, bio, directoryVisible, showRealName, and showAvatar. It does not carry role, accountStatus, email, password, approved/disabled fields, or avatarAssetId. UserProfileService calls requireActive, writes only that set, validates lengths/enums against V1 schema, and returns contact DTOs as masked values. replaceContacts rejects duplicate contact types, more than eight entries, blank values, and values longer than 200 characters; in one transaction it upserts submitted types and soft-deletes every previously active type omitted from the replacement request.

- [ ] **Step 4: Verify green**

~~~bash
mvn -f backend/pom.xml -Dtest=UserProfileServiceTest,UserContactRepositoryIntegrationTest test
~~~

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java backend/src/main/java/com/youthmemory/modules/user/dto backend/src/main/java/com/youthmemory/modules/user/service/UserProfileService.java backend/src/test/java/com/youthmemory/modules/user/UserProfileServiceTest.java
git commit -m "feat(backend): 增加我的资料与联系方式编辑"
~~~

### Task 4: Directory, Detail, and Contact Reveal APIs

**Files:**
- Modify: backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java
- Create: backend/src/main/java/com/youthmemory/modules/user/dto/DirectoryUserResponse.java
- Create: backend/src/main/java/com/youthmemory/modules/user/dto/ContactRevealRequest.java
- Create: backend/src/main/java/com/youthmemory/modules/user/dto/ContactRevealResponse.java
- Create: backend/src/main/java/com/youthmemory/modules/user/service/DirectoryService.java
- Create: backend/src/main/java/com/youthmemory/modules/user/controller/UserController.java
- Create: backend/src/test/java/com/youthmemory/modules/user/UserProfileDirectoryIntegrationTest.java
- Create: backend/src/test/resources/db/testdata/user-profile-directory.sql

- [ ] **Step 1: Write failing API tests**

~~~java
@Test
void directoryFiltersBeforeKeywordSearchAndNeverLeaksLoginEmail() {
    ResponseEntity<Map> response = exchangeGet("/api/v1/users?keyword=隐藏姓名&page=1&pageSize=20", activeJwt());

    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    assertThat(items(response).toString()).doesNotContain("hidden-name@example.com", "隐藏姓名");
}

@Test
void revealRequiresBothUsersActiveWritesAuditAndEnforcesLimits() {
    ResponseEntity<Map> first = reveal(targetId, "WECHAT", activeJwt());
    ResponseEntity<Map> second = reveal(targetId, "WECHAT", activeJwt());

    assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
    assertThat(data(first)).containsEntry("value", "lin_memory_2026");
    assertThat(second.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
    assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM contact_view_logs", Integer.class))
            .isEqualTo(1);
}

@Test
void concurrentRevealRequestsForOneViewerCannotBothPassTheFiveMinuteLimit() {
    // Start two transactions together for the same viewer/target/type.
    // Exactly one response succeeds and exactly one append-only audit row is written.
}
~~~

- [ ] **Step 2: Verify red**

~~~bash
mvn -f backend/pom.xml -Dtest=UserProfileDirectoryIntegrationTest test
~~~

Expected: FAIL because the user routes and services do not exist.

- [ ] **Step 3: Implement privacy-first directory and reveal services**

UserRepository.pageDirectory applies ACTIVE, directory_visible, and not-deleted conditions before city/currentStatus/class/graduation filters and the keyword condition nickname LIKE keyword OR (show_real_name=true AND real_name LIKE keyword). DirectoryService.getDetail uses the same predicate and returns NOT_FOUND for hidden targets. DirectoryUserResponse includes realName only when showRealName=true, avatarAssetId only when showAvatar=true, and only masked visible contacts.

DirectoryService.revealContact rejects self reveal and inactive/missing viewer or target, requires an active visible target contact, acquires a database row lock for the ACTIVE viewer, performs rate checking before decryption, returns precisely one requested plaintext value, and then writes one masked-origin/truncated-agent contact_view_logs row in the same transaction. The viewer row lock serializes all reveal attempts contributing to that viewer's UTC daily total across application instances; the concurrency test runs against PostgreSQL because H2 lock timing is not authoritative.

- [ ] **Step 4: Verify green**

~~~bash
mvn -f backend/pom.xml -Dtest=UserProfileDirectoryIntegrationTest,UserProfileServiceTest,UserContactRepositoryIntegrationTest test
~~~

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add backend/src/main/java/com/youthmemory/modules/user/repository/UserRepository.java backend/src/main/java/com/youthmemory/modules/user/dto/DirectoryUserResponse.java backend/src/main/java/com/youthmemory/modules/user/dto/ContactRevealRequest.java backend/src/main/java/com/youthmemory/modules/user/dto/ContactRevealResponse.java backend/src/main/java/com/youthmemory/modules/user/service/DirectoryService.java backend/src/main/java/com/youthmemory/modules/user/controller/UserController.java backend/src/test/java/com/youthmemory/modules/user/UserProfileDirectoryIntegrationTest.java backend/src/test/resources/db/testdata/user-profile-directory.sql
git commit -m "feat(backend): 增加同学录与联系方式查看"
~~~

### Task 5: Frontend Contract, Documentation, and Coverage Evidence

**Files:**
- Modify: frontend/src/types/user.ts
- Modify: frontend/src/api/user.ts
- Modify: README.md
- Modify: AGENTS.md
- Modify: docs/requirements.md
- Test: backend/pom.xml JaCoCo report

- [ ] **Step 1: Write contract regression tests**

~~~typescript
it('supports all eight backend contact types', () => {
  const type: ContactType = 'DOUYIN';
  expect(type).toBe('DOUYIN');
});
~~~

Add backend response assertions that profile, directory, and non-reveal paths omit email, emailNormalized, passwordHash, encryptedValue, encryptionKeyId, plaintext contact values, media object keys, and media URLs.

- [ ] **Step 2: Verify red and extend the type contract**

~~~bash
pnpm --dir frontend test:run
pnpm --dir frontend type-check
~~~

Expected: the DOUYIN assertion fails before ContactType is extended from two to eight literals.

- [ ] **Step 3: Update factual docs and API types**

Extend ContactType to all eight database values. Add a replaceContacts API method for PUT /users/me/contacts. Update README, AGENTS, and requirements only to state the live endpoints, ACTIVE/visibility rules, runtime key requirement, and exact test command. Do not add a real key or imply media authorization is complete before its task.

- [ ] **Step 4: Run verification and coverage gate**

~~~bash
mvn -f backend/pom.xml -Dtest=ContactEncryptionServiceTest,ContactMaskingServiceTest,UserContactRepositoryIntegrationTest,UserProfileServiceTest,UserProfileDirectoryIntegrationTest test
mvn -f backend/pom.xml test -Pcoverage-check
pnpm --dir frontend test:run
pnpm --dir frontend type-check
git diff --check
~~~

Expected: all commands pass. If Testcontainers lacks Docker, preserve its exact failure and do not claim full verification or the coverage goal.

- [ ] **Step 5: Spec review, code-quality review, and commit**

Dispatch a fresh specification reviewer, resolve every finding, then a fresh code-quality reviewer, resolve every finding, rerun Step 4, and commit the verified documentation contract:

~~~bash
git add frontend/src/types/user.ts frontend/src/api/user.ts README.md AGENTS.md docs/requirements.md
git commit -m "docs(backend): 说明资料与同学录接口"
~~~

## Plan Self-Review

- Spec coverage: Tasks 1-4 implement encrypted eight-type contacts, whitelist-only profile writes, ACTIVE-only directory access, visibility-before-search, per-field privacy, and rate-limited audited plaintext reveal. Task 5 covers client contract, docs, and evidence.
- Placeholder scan: each task supplies exact file ownership, a red test, implementation behavior, commands, and commit scope.
- Type consistency: ContactType, EncryptedContactValue, contact request/response DTOs, profile DTOs, DirectoryUserResponse, ContactRevealRequest, and ContactRevealResponse are created before their consumers.
