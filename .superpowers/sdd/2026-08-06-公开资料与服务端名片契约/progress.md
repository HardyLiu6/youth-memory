# SDD ledger — plan: docs/superpowers/plans/2026-08-06-公开资料与服务端名片契约.md
Pre-flight: no internal plan contradiction found; Tasks 1-8 proceed sequentially because later API/media/frontend work depends on prior schema and contracts.
Task 1: fix round 1/5 (3 original findings addressed, 1 new PG helper finding open; commit f738c23)
Task 1: fix round 2/5 (PG helper addressed, 0 code findings open; commit 57f160b)
Task 1: complete (commits ea4b7f6..57f160b, review clean; PostgresMigrationIntegrationTest current-SHA evidence NOT_RUN until Docker is available)
Task 1: evidence correction (current SHA e15bcae, PostgresMigrationIntegrationTest 13/13 PASS, Flyway v7; prior NOT_RUN was sandbox socket permission)
Task 2: minor (deferred to Task 3): add real PostgreSQL cross-repository transaction coverage for successful built-in switch and media scheduling failure rollback.
Task 2: fix round 1/5 (OpenAPI/manifest/auth contract addressed, 0 Important open; commit 8493094)
Task 2: complete (commits e15bcae..8493094, review clean; real PostgreSQL/API 28/28 PASS, OpenAPI/auth 214/214 PASS)
Task 3: frontend dependency for Task 5: add PROFILE_CARD_BACKGROUND to frontend MediaPurpose/admin display and filter; backend admin API now exposes it.
Task 3: fix round 1/5 (deployment bucket configuration propagation addressed; commit 1d1f637)
Task 3: complete (commits de82fbb..1d1f637, review clean; real PostgreSQL lifecycle PASS; real MinIO candidate acceptance deferred to final gate)
Task 4: fix round 1/5 (disabled-district detail 404/envelope coverage added; commit a2104bf)
Task 4: complete (commits 2d8b0e9..a2104bf, review clean; FoodMap/OpenAPI/auth 245/245 PASS)
Task 5: fix round 1/5 (runtime parser, short-link recovery and visual fixture addressed; commit 4e5d8a0)
Task 5: complete (commits 59b66de..4e5d8a0, review clean; frontend full 1396/1396 PASS)
Task 6: complete (commit 19b71b5, independent review clean; focused 21/21, frontend full 1403/1403, type-check, H5 build and visual 29/29 PASS)
Task 7: verification complete / independent review pending (commits b4c201c..cac035f; service-side card authority, private background upload and public projection; acceptance-up/verify PASS with 6 services, Flyway v7 and browser presigned media; full real E2E 6 PASS plus explicit AMap-credentials SKIP; frontend 1403/1403, type-check, H5 build and visual 30/30 PASS; acceptance-down completed without `down -v`)
Task 7: fix round 1/3 implemented, verification complete / independent review pending (shared page mutation lock prevents save/background interleaving; injectable upload coordinator covers cancel/failure/duplicate/dispose; local card storage and restore fallback deleted; E2E adds owner plus another ACTIVE-session revoked-asset 404 evidence and preserves primary+cleanup errors; current worktree Vitest 1399/1399, type-check, H5 and visual 30/30 PASS; new clean SHA still needs isolated acceptance, and AMap credentials remain absent)
Task 7: fix round 2/3 implemented, verification complete / independent review pending (commit 5e553cd; uploaded background now advances only `card.background` baseline and preserves unsaved accent/avatar-shape/show drafts for the next unified save; coordinator dispose immediately releases the shared lock and silences late callbacks; save false/reject/synchronous throw all release the shared lock; focused 105/105, frontend full 1405/1405, type-check, H5 and profile visual 20/20 PASS; Docker acceptance not started by instruction, and final clean SHA still requires isolated acceptance; AMap credentials remain absent)
