# P0 Frontend Real Business Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Replace every production frontend mock, static business fallback, and placeholder P0 action with typed calls to the existing backend, while preserving the current responsive H5 visual language and privacy boundaries.

**Architecture:** Keep `pages -> modules/components -> api/stores/types`. API files mirror backend DTOs exactly, modules own loading/error/form state, and pages only render product states and dispatch module actions. Browser-only visual fixtures stay in tests; production code never manufactures member, profile, map, or governance data after a failed request.

**Tech Stack:** uni-app H5, Vue 3, TypeScript 4.9, Pinia, Wot Design Uni, Vitest, Vue Test Utils, Playwright, Spring Boot REST contracts under `/api/v1`.

---

## File Structure

- Modify `frontend/src/types/auth.ts`, `frontend/src/types/user.ts`, and `frontend/src/types/food-map.ts`: exact backend DTO contracts and privacy-safe response fields.
- Modify `frontend/src/types/api.ts`: numeric backend response codes, response timestamp, and distinct client-side network error semantics.
- Create `frontend/src/types/media.ts` and `frontend/src/types/admin.ts`: media and governance contracts.
- Modify `frontend/src/types/index.ts`: export the new contracts.
- Modify `frontend/src/api/request.ts`: add authenticated multipart upload without forcing JSON headers.
- Modify `frontend/src/api/auth.ts`, `frontend/src/api/user.ts`, `frontend/src/api/index.ts`: complete auth, contacts, avatar, media access, and deletion calls.
- Create `frontend/src/api/media.ts`, `frontend/src/api/admin.ts` and their specs.
- Modify `frontend/src/modules/auth/use-auth.ts`: real verification, registration, reapplication, and status routing.
- Modify `frontend/src/modules/profile/use-profile.ts`: complete profile/contact/avatar/deletion orchestration.
- Create `frontend/src/modules/profile/reveal-state.ts`: memory-only contact reveal expiry.
- Modify `frontend/src/modules/classmates/use-classmates.ts` and `frontend/src/modules/food-map/use-food-map.ts`: real-only data states.
- Delete `frontend/src/modules/food-map/mock-data.ts` after all production references are removed.
- Create `frontend/src/modules/admin/use-admin.ts`: governance tab state and actions.
- Modify `frontend/src/pages/auth/index.vue`, profile, classmates, food-map, settings, and admin pages: render real loading/empty/error/permission states and real actions.
- Modify affected Vitest specs and Playwright route fixtures/snapshots so deterministic test data remains test-only.
- Modify `README.md`, `AGENTS.md`, `docs/requirements.md`, `docs/architecture.md`, `docs/frontend.md`, and `docs/项目质量保证与验收标准.md` only where current-state or verification instructions change.

## Global Rules

- Every behavior change follows Red -> Green -> Refactor. Do not change production code before the named failing test is observed.
- Never persist or log a contact plaintext, verification code, invite-code plaintext, password, JWT, object key, or signed media URL. Contact plaintext lives only in component/module memory and expires using the backend `displaySeconds` value.
- A 401 clears the token. A 403 renders pending/rejected/disabled/no-permission product states according to authenticated account state. Network and 5xx failures render a retry state; they never populate demo data.
- `UpdateMyProfilePayload` is a complete PUT contract, not `Partial`. The page starts from `GET /users/me` and submits all backend-required booleans and `realName`.
- Avatar and directory DTOs expose `avatarAssetId`, never a fabricated `avatarUrl`. A display URL is obtained only from `GET /media/{id}/access-url` and is kept in memory.
- Visual regression may intercept routes in Playwright. No `VITE_USE_MOCK`, `mock-data`, fallback member constant, or ignored reveal error remains reachable from the production bundle.
- Do not add P1 memory wall, notifications, device management, password change, data export, or emergency self-disable behavior. Remove or hide those unsupported controls from P0 surfaces.

### Task 1: Align Shared API Contracts and Multipart Transport

**Files:**
- Modify: `frontend/src/types/auth.ts`
- Modify: `frontend/src/types/api.ts`
- Modify: `frontend/src/types/user.ts`
- Modify: `frontend/src/types/food-map.ts`
- Create: `frontend/src/types/media.ts`
- Modify: `frontend/src/types/index.ts`
- Modify: `frontend/src/api/request.ts`
- Create: `frontend/src/api/media.ts`
- Modify: `frontend/src/api/user.ts`
- Modify: `frontend/src/api/index.ts`
- Modify: `frontend/src/api/request.spec.ts`
- Modify: `frontend/src/api/user.spec.ts`
- Create: `frontend/src/api/media.spec.ts`

- [ ] **Step 1: Write failing contract and upload tests**

~~~ts
it('uploads an authenticated avatar without forcing a JSON content type', async () => {
  getTokenMock.mockReturnValue('jwt-token')
  uploadFileMock.mockImplementation(({ header, success }) => {
    expect(header).toEqual({ Authorization: 'Bearer jwt-token' })
    success?.({ statusCode: 200, data: JSON.stringify(ok({ id: 'asset-1', purpose: 'AVATAR' })) } as never)
  })

  await userApi.uploadAvatar('/tmp/avatar.jpg')

  expect(uploadFileMock).toHaveBeenCalledWith(expect.objectContaining({
    url: expect.stringMatching(/\/users\/me\/avatar$/),
    name: 'file',
    filePath: '/tmp/avatar.jpg',
  }))
})

it('sends the complete contact replacement contract', async () => {
  await userApi.updateContacts([{ type: 'QQ', value: '123456', visibleToActiveUsers: true }])
  expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({
    url: expect.stringMatching(/\/users\/me\/contacts$/),
    method: 'PUT',
    data: { contacts: [{ type: 'QQ', value: '123456', visibleToActiveUsers: true }] },
  }))
})
~~~

- [ ] **Step 2: Verify red**

~~~bash
cd frontend
pnpm test:run -- src/api/request.spec.ts src/api/user.spec.ts src/api/media.spec.ts
~~~

Expected: FAIL because multipart transport, media API, contact replacement, avatar upload, and exact DTO fields do not exist.

- [ ] **Step 3: Implement exact transport and DTOs**

`ContactType` is the union `WECHAT | QQ | PHONE | EMAIL | WEIBO | XIAOHONGSHU | DOUYIN | OTHER`. `UserContact` uses only the backend fields `type`, `maskedValue`, and `visibleToActiveUsers`. `ContactRevealResponse` includes `displaySeconds`. `CurrentAccount.rejectionReason` is `string | null`. `MyProfile` has no fabricated `userId`; `DirectoryUser` and `FoodMapMember` use `avatarAssetId`. Model nullable Java response fields as `T | null` instead of inventing values when absent. Add `MediaUploadResponse { id, purpose, contentType, sizeBytes, width, height }` and `MediaAccessUrlResponse { url, expiresInSeconds }` matching the Java records.

Model backend response codes as the numeric set `0 | 40000 | 40100 | 40101 | 40300 | 40301 | 40400 | 40500 | 40900 | 42900 | 50000`, add the backend `timestamp` field to `ApiResponse`, and use a separate client-only `NETWORK_ERROR` code for transport failure. Keep HTTP-status fallback mapping internal to the request layer rather than pretending a network failure is rate limiting.

Add a small `http.upload<T>(url, filePath, name = 'file', formData?)` wrapper around `uni.uploadFile`. It attaches only `Authorization`, parses the same `ApiResponse<T>` envelope, clears the token on 401, maps non-2xx errors through `ApiError`, and never exposes `errMsg`.

`userApi` adds `updateContacts`, `uploadAvatar`, and `requestDeletion`; `mediaApi` adds `getAccessUrl`. Auth `SendVerifyCodePayload.purpose` is required and fixed to `REGISTER`; add a dedicated `ReapplyPayload` instead of `Partial<RegisterPayload>`.

- [ ] **Step 4: Verify green and type safety**

~~~bash
cd frontend
pnpm test:run -- src/api/request.spec.ts src/api/user.spec.ts src/api/media.spec.ts
pnpm type-check
~~~

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add frontend/src/types frontend/src/api
git commit -m "feat(frontend): 对齐用户与媒体接口契约"
~~~

### Task 2: Replace Mock Authentication with Real Admission Calls

**Files:**
- Modify: `backend/src/main/java/com/youthmemory/modules/auth/dto/SendVerifyCodeRequest.java`
- Modify: `backend/src/test/java/com/youthmemory/modules/auth/AuthIntegrationTest.java`
- Modify: `frontend/src/modules/auth/use-auth.ts`
- Modify: `frontend/src/modules/auth/use-auth.spec.ts`
- Create: `frontend/src/modules/auth/error-message.ts`
- Create: `frontend/src/modules/auth/error-message.spec.ts`
- Modify: `frontend/src/stores/auth.ts`
- Modify: `frontend/src/stores/auth.spec.ts`
- Modify: `frontend/src/pages/auth/index.vue`
- Modify: `frontend/src/pages/auth/index.spec.ts`
- Modify: `frontend/src/pages/dashboard/index.vue`
- Modify: `frontend/src/pages/dashboard/index.spec.ts`

- [ ] **Step 1: Write failing module and page tests**

~~~ts
it('sends and registers through the real auth API', async () => {
  authApiMock.sendVerifyCode.mockResolvedValue(undefined)
  authApiMock.register.mockResolvedValue(undefined)

  const auth = useAuth()
  expect(await auth.sendVerifyCode({ email: 'student@example.com', purpose: 'REGISTER' })).toBe(true)
  expect(await auth.register(validRegisterPayload)).toBe(true)

  expect(authApiMock.sendVerifyCode).toHaveBeenCalledWith({ email: 'student@example.com', purpose: 'REGISTER' })
  expect(authApiMock.register).toHaveBeenCalledWith(validRegisterPayload)
  expect(uni.redirectTo).toHaveBeenCalledWith({ url: '/pages/auth/index?view=pending' })
})

it('reapplies with only the backend reapply fields', async () => {
  authApiMock.reapply.mockResolvedValue(undefined)
  const auth = useAuth()
  await auth.reapply({ realName: '林同学', nickname: '阿林', graduationYear: 2026, className: '计科1班', major: '计算机' })
  expect(authApiMock.reapply).toHaveBeenCalledTimes(1)
})
~~~

- [ ] **Step 2: Verify red**

~~~bash
mvn -f backend/pom.xml -Dtest=AuthIntegrationTest test
cd frontend
pnpm test:run -- src/modules/auth/use-auth.spec.ts src/modules/auth/error-message.spec.ts src/stores/auth.spec.ts src/pages/auth/index.spec.ts src/pages/dashboard/index.spec.ts
~~~

Expected: FAIL because the backend accepts unsupported verification purposes, the module still delays locally and accepts `123456`, login can leave a half-created session, and non-ACTIVE accounts are not guarded before page data loads.

- [ ] **Step 3: Implement real admission and safe routing**

Constrain `SendVerifyCodeRequest.purpose` with `@NotBlank` and `@Pattern(regexp = "REGISTER")`, preserving JavaDoc and `@author LJD`, and prove unsupported purposes return the standard validation error. Import `authApi`; delete `mockDelay` and every mock comment/branch. Normalize the email, call the backend, start the countdown only after success, and use a generic toast that does not echo the email. Register through `authApi.register`, then route to pending. Reapply through the dedicated complete payload, refresh `authApi.me`, update the store account, and route to pending.

Make login atomic: if `/auth/me` fails after issuing a JWT, clear both in-memory and persisted token state. Keep the token for `PENDING` and `REJECTED` so `/auth/me` and `/auth/reapply` can work. Route REJECTED to the rejected view rather than the pending view. A backend `40301` means the account is unavailable; clear the session and show stable disabled guidance because `/auth/me` will not return a DISABLED DTO. The page derives rejection reason from `CurrentAccount.rejectionReason`, never from URL parameters, and removes fabricated person/class/date data.

Map numeric backend codes to stable product copy in `error-message.ts`; never directly render low-level URLs or credentials. Dashboard and protected feature entry points require `authStore.isActive` before issuing user, map, or media requests and route PENDING/REJECTED back to the matching auth view.

- [ ] **Step 4: Verify green**

~~~bash
mvn -f backend/pom.xml -Dtest=AuthIntegrationTest test
cd frontend
pnpm test:run -- src/api/auth.spec.ts src/modules/auth/use-auth.spec.ts src/modules/auth/error-message.spec.ts src/stores/auth.spec.ts src/pages/auth/index.spec.ts src/pages/dashboard/index.spec.ts
pnpm type-check
~~~

Expected: PASS and no fixed verification code remains.

- [ ] **Step 5: Commit**

~~~bash
git add backend/src/main/java/com/youthmemory/modules/auth/dto/SendVerifyCodeRequest.java backend/src/test/java/com/youthmemory/modules/auth/AuthIntegrationTest.java frontend/src/modules/auth frontend/src/stores/auth.ts frontend/src/stores/auth.spec.ts frontend/src/pages/auth frontend/src/pages/dashboard
git commit -m "feat(frontend): 接通注册与重新审核流程"
~~~

### Task 3: Implement Complete Profile and Contact Writes

**Files:**
- Modify: `frontend/src/modules/profile/use-profile.ts`
- Modify: `frontend/src/modules/profile/use-profile.spec.ts`
- Modify: `frontend/src/pages/profile/edit.vue`
- Modify: `frontend/src/pages/profile/index.vue`
- Modify: `frontend/src/pages/profile/index.spec.ts`

- [ ] **Step 1: Write failing profile tests**

~~~ts
it('submits a complete profile PUT and replaces all contacts', async () => {
  userApiMock.updateMyProfile.mockResolvedValue(savedProfile)
  userApiMock.updateContacts.mockResolvedValue(savedContacts)
  const profile = useProfile()
  profile.profile.value = sourceProfile

  expect(await profile.saveProfileAndContacts(profileDraft, contactDrafts)).toBe(true)

  expect(userApiMock.updateMyProfile).toHaveBeenCalledWith(expect.objectContaining({
    realName: '林同学', directoryVisible: true, showRealName: false, showAvatar: false,
  }))
  expect(userApiMock.updateContacts).toHaveBeenCalledWith(contactDrafts)
})

it('does not present local edits as saved when contact replacement fails', async () => {
  userApiMock.updateMyProfile.mockResolvedValue(savedProfile)
  userApiMock.updateContacts.mockRejectedValue(new ApiError('VALIDATION_ERROR', '联系方式无效', 400))
  expect(await useProfile().saveProfileAndContacts(profileDraft, contactDrafts)).toBe(false)
})
~~~

- [ ] **Step 2: Verify red**

~~~bash
cd frontend
pnpm test:run -- src/modules/profile/use-profile.spec.ts src/pages/profile/index.spec.ts
~~~

Expected: FAIL because contacts are local-only and profile PUT is typed as partial.

- [ ] **Step 3: Implement complete forms**

Build the complete `UpdateMyProfilePayload` from the loaded server profile plus edited values. Add eight contact type labels, one entry per type, max eight, value length 1-200, and per-entry visibility. Submit profile and contacts as two explicit server operations; if the second fails, immediately reload the profile so the UI reflects the server truth and retain the unsaved contact drafts for retry.

Remove engineering copy and local-save claims. Render loading, empty, recoverable error, and saving-disabled states. Do not prefill the login email as an EMAIL contact.

- [ ] **Step 4: Verify green**

~~~bash
cd frontend
pnpm test:run -- src/modules/profile/use-profile.spec.ts src/pages/profile/index.spec.ts
pnpm type-check
~~~

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add frontend/src/modules/profile frontend/src/pages/profile/edit.vue frontend/src/pages/profile/index.vue frontend/src/pages/profile/index.spec.ts
git commit -m "feat(frontend): 接通资料与联系方式保存"
~~~

### Task 4: Add Private Avatar Resolution and Account Deletion

**Files:**
- Modify: `frontend/src/modules/profile/use-profile.ts`
- Modify: `frontend/src/modules/profile/use-profile.spec.ts`
- Modify: `frontend/src/pages/profile/edit.vue`
- Modify: `frontend/src/pages/profile/index.vue`
- Modify: `frontend/src/pages/settings/index.vue`
- Modify: `frontend/src/pages/settings/index.spec.ts`
- Modify: `frontend/src/modules/settings/use-settings.ts`
- Modify: `frontend/src/modules/settings/use-settings.spec.ts`

- [ ] **Step 1: Write failing lifecycle tests**

~~~ts
it('uploads an avatar then resolves its short lived access URL in memory', async () => {
  userApiMock.uploadAvatar.mockResolvedValue({ id: 'asset-1', purpose: 'AVATAR' })
  mediaApiMock.getAccessUrl.mockResolvedValue({ url: 'https://signed.test/avatar', expiresInSeconds: 300 })
  const profile = useProfile()
  await profile.replaceAvatar('/tmp/avatar.jpg')
  expect(profile.avatarUrl.value).toBe('https://signed.test/avatar')
  expect(setStorageSync).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('signed.test'))
})

it('requests deletion only after confirmation and clears the session', async () => {
  userApiMock.requestDeletion.mockResolvedValue(undefined)
  await wrapper.vm.confirmDeletion()
  expect(userApiMock.requestDeletion).toHaveBeenCalledOnce()
  expect(authStore.logout).toHaveBeenCalledOnce()
})
~~~

- [ ] **Step 2: Verify red**

~~~bash
cd frontend
pnpm test:run -- src/modules/profile/use-profile.spec.ts src/pages/settings/index.spec.ts
~~~

Expected: FAIL because avatar upload/access and deletion are unavailable placeholders.

- [ ] **Step 3: Implement lifecycle actions**

Use `uni.chooseImage` for one compressed image, pass the temporary path to `userApi.uploadAvatar`, then resolve with `mediaApi.getAccessUrl`. Keep the signed URL only in a ref and refresh it when the page is loaded again. Render backend MIME/size errors as safe product copy.

Reduce settings to implemented P0 account/privacy/appearance controls. Only theme and reduced-motion preferences may use local storage. Read `directoryVisible` from the real profile and update it by submitting a complete `PUT /users/me`; remove the unsupported `searchable` switch. Wire a two-step deletion confirmation to `POST /users/me/deletion-request`, clear the session on success, and re-launch the public home. Remove fabricated devices, activities, registration date, map status, privacy score, P1 controls, and unavailable buttons.

- [ ] **Step 4: Verify green**

~~~bash
cd frontend
pnpm test:run -- src/modules/profile/use-profile.spec.ts src/pages/profile/index.spec.ts src/pages/settings/index.spec.ts
pnpm type-check
~~~

Expected: PASS and no signed URL is written to storage.

- [ ] **Step 5: Commit**

~~~bash
git add frontend/src/modules/profile frontend/src/pages/profile frontend/src/pages/settings
git commit -m "feat(frontend): 接通头像与账号删除流程"
~~~

### Task 5: Make Directory and Public Profiles Real-Data Only

**Files:**
- Create: `frontend/src/modules/profile/reveal-state.ts`
- Create: `frontend/src/modules/profile/reveal-state.spec.ts`
- Modify: `frontend/src/modules/classmates/use-classmates.ts`
- Modify: `frontend/src/modules/classmates/use-classmates.spec.ts`
- Modify: `frontend/src/pages/classmates/index.vue`
- Modify: `frontend/src/pages/classmates/index.spec.ts`
- Modify: `frontend/src/pages/profile/public.vue`
- Modify: `frontend/src/pages/profile/public.spec.ts`

- [ ] **Step 1: Write failing real-data and reveal tests**

~~~ts
it('keeps an empty directory empty when the API returns no items', async () => {
  userApiMock.listDirectory.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 })
  const wrapper = mountDirectoryPage()
  await flushPromises()
  expect(wrapper.text()).toContain('暂无符合条件的同学')
  expect(wrapper.text()).not.toContain('林同学')
})

it('expires contact plaintext using displaySeconds', () => {
  vi.useFakeTimers()
  const state = createRevealState()
  state.show('user-1', 'WECHAT', { value: 'wechat_plain', displaySeconds: 60 })
  expect(state.valueFor('user-1', 'WECHAT')).toBe('wechat_plain')
  vi.advanceTimersByTime(60_000)
  expect(state.valueFor('user-1', 'WECHAT')).toBeUndefined()
})
~~~

- [ ] **Step 2: Verify red**

~~~bash
cd frontend
pnpm test:run -- src/modules/classmates/use-classmates.spec.ts src/modules/profile/reveal-state.spec.ts src/pages/classmates/index.spec.ts src/pages/profile/public.spec.ts
~~~

Expected: FAIL because the pages manufacture fallback members/profile data and reveal state does not retain the backend value.

- [ ] **Step 3: Implement privacy-preserving reads**

Delete `FALLBACK_USERS`, static city/member data, and public-profile fallback objects. Use `foodMapApi.listCities()` for controlled city filter labels. Render API error with a retry action and empty API results as a genuine empty state.

Resolve each visible `avatarAssetId` through `mediaApi.getAccessUrl`; if resolution fails, render initials without treating the page as failed. On reveal success store the returned plaintext under the `userId + contactType` key, schedule deletion after `min(displaySeconds, 60)` seconds, clear all timers/values on unmount, and never derive plaintext by removing mask characters.

- [ ] **Step 4: Verify green**

~~~bash
cd frontend
pnpm test:run -- src/modules/classmates/use-classmates.spec.ts src/modules/profile/reveal-state.spec.ts src/pages/classmates/index.spec.ts src/pages/profile/public.spec.ts
pnpm type-check
~~~

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add frontend/src/modules/classmates frontend/src/modules/profile/reveal-state.ts frontend/src/modules/profile/reveal-state.spec.ts frontend/src/pages/classmates frontend/src/pages/profile/public.vue frontend/src/pages/profile/public.spec.ts
git commit -m "feat(frontend): 使用真实同学录与受控联系方式"
~~~

### Task 6: Remove Food-Map Production Mock Fallbacks

**Files:**
- Modify: `frontend/src/modules/food-map/use-food-map.ts`
- Modify: `frontend/src/modules/food-map/use-food-map.spec.ts`
- Delete: `frontend/src/modules/food-map/mock-data.ts`
- Modify: `frontend/src/pages/food-map/index.vue`
- Modify: `frontend/src/pages/food-map/index.spec.ts`
- Modify: `frontend/src/pages/food-map/city.vue`
- Create: `frontend/src/pages/food-map/city.spec.ts`

- [ ] **Step 1: Write failing fallback-removal tests**

~~~ts
it('reports an aggregation error without inserting demo cities', async () => {
  foodMapApiMock.listCityAggregations.mockRejectedValue(new ApiError('VALIDATION_ERROR', '暂时无法读取地图', 500))
  const map = useFoodMap()
  await map.loadCities()
  expect(map.cities.value).toEqual([])
  expect(map.citiesError.value).toBeTruthy()
})

it('keeps real city data available when the map SDK fails', async () => {
  foodMapApiMock.listCityAggregations.mockResolvedValue([shanghaiAggregation])
  const map = useFoodMap()
  await map.loadCities()
  map.setMapUnavailable()
  expect(map.viewMode.value).toBe('list')
  expect(map.cities.value).toEqual(expect.arrayContaining([expect.objectContaining({ cityCode: '310100' })]))
})
~~~

- [ ] **Step 2: Verify red**

~~~bash
cd frontend
pnpm test:run -- src/modules/food-map/use-food-map.spec.ts src/pages/food-map/index.spec.ts src/pages/food-map/city.spec.ts
~~~

Expected: FAIL because API failures fall back to mock aggregates/profile/options and the city page contains static members.

- [ ] **Step 3: Implement real error and empty states**

Delete `useMockData`, all mock imports, filter helpers, fallback returns, and `mockMembers`. Every loader clears stale server data on a failed reset, preserves a retryable error, and does not advance pagination after failure. Region batches report the failed city without treating mock items as success.

Map renderer failure only calls `setMapUnavailable`; the real aggregation list remains usable. City detail uses the route `cityCode` and API-derived city name, applies filters through backend query parameters, renders exact totals from `PageData`, and reveals contacts through the shared reveal state.

- [ ] **Step 4: Verify green and scan production sources**

~~~bash
cd frontend
pnpm test:run -- src/modules/food-map/use-food-map.spec.ts src/pages/food-map/index.spec.ts src/pages/food-map/city.spec.ts
pnpm type-check
test -z "$(rg -n 'VITE_USE_MOCK|mockCity|mockMembers|FALLBACK_USERS|后端未就绪|已使用演示数据' src --glob '!**/*.spec.ts')"
~~~

Expected: PASS and the source scan prints nothing.

- [ ] **Step 5: Commit**

~~~bash
git add frontend/src/modules/food-map frontend/src/pages/food-map
git commit -m "fix(frontend): 清退蹭饭地图演示数据回退"
~~~

### Task 7: Enforce Food-Map Privacy and Location Precision in the Form

**Files:**
- Modify: `frontend/src/modules/food-map/use-food-map.ts`
- Modify: `frontend/src/modules/food-map/use-food-map.spec.ts`
- Modify: `frontend/src/pages/food-map/profile.vue`
- Create: `frontend/src/pages/food-map/profile.spec.ts`

- [ ] **Step 1: Write failing privacy payload tests**

~~~ts
it('omits coordinates for CITY precision', async () => {
  const wrapper = mountFoodMapProfile({ locationPrecision: 'CITY', locationLat: 31.2, locationLng: 121.4 })
  await wrapper.vm.save()
  expect(foodMapApiMock.updateMyProfile).toHaveBeenCalledWith(expect.objectContaining({
    locationPrecision: 'CITY', locationLat: undefined, locationLng: undefined,
  }))
})

it('requires the current privacy version before turning visibility on', async () => {
  const wrapper = mountFoodMapProfile({ visible: false })
  await wrapper.vm.enableVisibility()
  expect(foodMapApiMock.updateMyProfile).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('确认蹭饭地图隐私说明')
})
~~~

- [ ] **Step 2: Verify red**

~~~bash
cd frontend
pnpm test:run -- src/modules/food-map/use-food-map.spec.ts src/pages/food-map/profile.spec.ts
~~~

Expected: FAIL because the form is not strictly derived from backend options/profile and precision rules are not asserted.

- [ ] **Step 3: Implement backend-driven options and consent**

Load `/food-map/options`, `/cities`, and `/food-map/me` before enabling save. Build the complete PUT payload. For `CITY`, delete lat/lng and use only controlled `cityCode`; for `DISTRICT`/`PRECISE`, include coordinates only after a user-selected location is confirmed. When visibility changes false -> true or the policy version differs, require explicit confirmation and submit the current backend `privacyPolicyVersion`.

Render moderation `HIDDEN` separately from the user's `visible` switch. An administrator-hidden profile cannot be presented as publicly visible even if the owner switch is true.

- [ ] **Step 4: Verify green**

~~~bash
cd frontend
pnpm test:run -- src/modules/food-map/use-food-map.spec.ts src/pages/food-map/profile.spec.ts
pnpm type-check
~~~

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add frontend/src/modules/food-map frontend/src/pages/food-map/profile.vue frontend/src/pages/food-map/profile.spec.ts
git commit -m "feat(frontend): 落实地图隐私确认与位置精度"
~~~

### Task 8: Add Typed Admin Governance APIs and State

**Files:**
- Create: `frontend/src/types/admin.ts`
- Modify: `frontend/src/types/index.ts`
- Create: `frontend/src/api/admin.ts`
- Create: `frontend/src/api/admin.spec.ts`
- Modify: `frontend/src/api/index.ts`
- Create: `frontend/src/modules/admin/use-admin.ts`
- Create: `frontend/src/modules/admin/use-admin.spec.ts`
- Modify: `frontend/src/modules/admin/config.ts`
- Modify: `frontend/src/modules/admin/config.spec.ts`

- [ ] **Step 1: Write failing governance contract tests**

~~~ts
it('approves a user through the path-scoped endpoint', async () => {
  await adminApi.patchUser('user-1', { action: 'APPROVE', reason: '资料核验通过' })
  expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({
    url: expect.stringMatching(/\/admin\/users\/user-1$/), method: 'PATCH',
  }))
})

it('refreshes the current tab after a successful action', async () => {
  adminApiMock.patchUser.mockResolvedValue(undefined)
  const admin = useAdmin()
  await admin.reviewUser('user-1', 'APPROVE', '资料核验通过')
  expect(adminApiMock.listUsers).toHaveBeenCalled()
})
~~~

- [ ] **Step 2: Verify red**

~~~bash
cd frontend
pnpm test:run -- src/api/admin.spec.ts src/modules/admin/use-admin.spec.ts src/modules/admin/config.spec.ts
~~~

Expected: FAIL because no admin API or state module exists.

- [ ] **Step 3: Implement all existing backend governance endpoints**

Type and implement user list/detail/actions `APPROVE | REJECT | DISABLE | ENABLE`; invite-code list/create/disable; food-map list/actions `HIDE | RESTORE`; media list/action `DELETE`; and audit-log list. Mirror Java record fields and `PageData<T>` exactly. The module owns one loading/error/page/filter state per tab, confirmation reason, mutation state, and refresh-after-success.

Invite plaintext exists only in `lastCreatedInviteCode` after create and is cleared when the dialog closes or the page unmounts. No admin response or error is persisted.

- [ ] **Step 4: Verify green**

~~~bash
cd frontend
pnpm test:run -- src/api/admin.spec.ts src/modules/admin/use-admin.spec.ts src/modules/admin/config.spec.ts
pnpm type-check
~~~

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add frontend/src/types frontend/src/api frontend/src/modules/admin
git commit -m "feat(frontend): 增加后台治理接口与状态"
~~~

### Task 9: Replace the Admin Placeholder with Real Governance UI

**Files:**
- Modify: `frontend/src/pages/admin/index.vue`
- Create: `frontend/src/pages/admin/index.spec.ts`
- Modify: `frontend/src/pages.json`

- [ ] **Step 1: Write failing admin-page tests**

~~~ts
it('loads pending users and performs an approval after confirmation', async () => {
  adminApiMock.listUsers.mockResolvedValue(pendingUsersPage)
  const wrapper = mountAdminPageAs('ADMIN')
  await flushPromises()
  expect(wrapper.text()).toContain('待审核')
  await wrapper.get('[data-test="approve-user"]').trigger('click')
  await confirmDialog()
  expect(adminApiMock.patchUser).toHaveBeenCalledWith('user-1', expect.objectContaining({ action: 'APPROVE' }))
})

it('renders a forbidden state for a non-admin account', async () => {
  const wrapper = mountAdminPageAs('USER')
  expect(wrapper.text()).toContain('无权访问管理后台')
  expect(adminApiMock.listUsers).not.toHaveBeenCalled()
})
~~~

- [ ] **Step 2: Verify red**

~~~bash
cd frontend
pnpm test:run -- src/pages/admin/index.spec.ts
~~~

Expected: FAIL because every tab is a visible `待实现` placeholder.

- [ ] **Step 3: Implement the compact P0 governance surface**

Keep one route and use tabs for users, invite codes, food-map profiles, media, and audit logs. Each tab has loading, empty, retry, pagination, filters, and confirmation dialogs. Rejection/disable/hide/delete require a non-blank reason. Show invite plaintext once with an explicit copy button, then clear it on close.

Use the auth store role only to avoid unnecessary requests and show a product state; backend 403 remains authoritative. Remove every `待实现`, debug, and backend-readiness phrase.

- [ ] **Step 4: Verify green and responsiveness**

~~~bash
cd frontend
pnpm test:run -- src/pages/admin/index.spec.ts src/modules/admin/use-admin.spec.ts
pnpm type-check
~~~

Expected: PASS at component test widths 375 and 1440 without horizontal page overflow.

- [ ] **Step 5: Commit**

~~~bash
git add frontend/src/pages/admin frontend/src/pages.json
git commit -m "feat(frontend): 完成P0后台治理界面"
~~~

### Task 10: Move Deterministic Demo Data into Test Fixtures Only

**Files:**
- Create: `frontend/tests/visual/fixtures/api-routes.ts`
- Modify: `frontend/tests/visual/profile.visual.spec.ts`
- Modify: `frontend/playwright.config.ts`
- Modify: affected screenshots under `frontend/tests/visual/profile.visual.spec.ts-snapshots/`
- Modify: `frontend/src/**/*.spec.ts` only where route data must be injected

- [ ] **Step 1: Add a failing visual-fixture assertion**

Create a Playwright setup test that opens the built app with no backend and asserts that requests for auth/user/cities/food-map/media/admin are fulfilled by explicit test routes. Assert the source module does not read `VITE_USE_MOCK`.

- [ ] **Step 2: Verify red**

~~~bash
cd frontend
pnpm test:visual -- --grep "test routes provide visual data"
~~~

Expected: FAIL because current visual behavior still depends on production mock/fallback data.

- [ ] **Step 3: Implement route fixtures**

Intercept only in Playwright context and return typed `ApiResponse` envelopes for screenshots. Use UUID-like test IDs and controlled city codes. Do not place a real email, token, invite code, contact plaintext, or signed URL in screenshots. Update snapshots only after manually checking both 375 and 1440 layouts.

- [ ] **Step 4: Verify green**

~~~bash
cd frontend
CI=1 pnpm build:h5
pnpm test:visual
~~~

Expected: PASS with all visual data supplied by test-only route fixtures.

- [ ] **Step 5: Commit**

~~~bash
git add frontend/tests/visual frontend/playwright.config.ts
git commit -m "test(frontend): 隔离视觉测试接口数据"
~~~

### Task 11: Update Current-State Documentation and Run the Frontend Gate

**Files:**
- Modify: `README.md`
- Modify: `AGENTS.md`
- Modify: `docs/requirements.md`
- Modify: `docs/architecture.md`
- Modify: `docs/frontend.md`
- Modify: `docs/项目质量保证与验收标准.md`

- [ ] **Step 1: Add a failing production-copy/source gate**

Run:

~~~bash
cd frontend
rg -n 'VITE_USE_MOCK|mock-data|FALLBACK_|待实现|后端未就绪|后端接通后|已使用演示数据|mock 模式' src --glob '!**/*.spec.ts'
~~~

Expected before cleanup: matches in auth, map, classmates, city, admin, or settings production sources.

- [ ] **Step 2: Update documentation to current fact**

Document that frontend P0 actions are wired to existing backend APIs and that visual fixtures are test-only. Keep real end-to-end/Compose/restore/performance gates explicitly `未验证` until Plans 2 and 3 produce current-run evidence. Remove statements that auth is mock or backend business controllers are absent. Add exact local commands and the requirement that ACTIVE users are needed for protected flows.

- [ ] **Step 3: Run the complete non-container frontend gate**

~~~bash
cd frontend
pnpm type-check
pnpm test:coverage
CI=1 pnpm build:h5
pnpm test:visual
test -z "$(rg -n 'VITE_USE_MOCK|mock-data|FALLBACK_|待实现|后端未就绪|后端接通后|已使用演示数据|mock 模式' src --glob '!**/*.spec.ts')"
~~~

Expected: type-check, all Vitest tests, line coverage >= 80%, H5 build, and all Playwright visual tests PASS; the source scan prints nothing.

- [ ] **Step 4: Verify the backend regression gate**

~~~bash
mvn -f backend/pom.xml -Dtest='!*IntegrationTest' test
git diff --check
git status --short
~~~

Expected: all non-container backend tests PASS, no whitespace errors, and only intentional worktree changes are present.

- [ ] **Step 5: Commit**

~~~bash
git add README.md AGENTS.md docs frontend
git commit -m "docs: 更新P0前端真实接口状态"
~~~

## Phase Completion Criteria

Plan 1 is complete only when all eleven tasks have passed implementer self-review, specification review, and code-quality review; the full frontend gate is green; and the production source scan is empty. This phase does **not** by itself authorize claiming P0 deliverability. Real browser-to-backend/PostgreSQL/MinIO/Mailpit evidence, the thirteen acceptance scenarios, performance, backup/restore, and release evidence remain mandatory in Plans 2 and 3.
