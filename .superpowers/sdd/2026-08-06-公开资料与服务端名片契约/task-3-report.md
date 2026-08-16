# Task 3 实施报告：私有背景上传、原子绑定与访问撤销

## 结论

状态：`DONE`

基线提交：`84930943cbd0e11d8b9aa27d3c24900acaa80ffa`

实现提交：本报告所在提交（最终交付记录完整 SHA）。

Task 3 的图片安全处理、专用私有桶、媒体状态机、名片背景原子替换、访问撤销、HTTP/OpenAPI/授权契约和部署恢复口径均已完成。Task 2 延后的真实 PostgreSQL 成功提交与媒体调度失败回滚覆盖也已关闭。

## 实现内容

- 图片处理按 magic bytes 识别 JPEG、PNG、静态 WebP，拒绝扩展名/MIME 错配、SVG 和 animated WebP；先读取尺寸并校验像素上限，再分配完整 raster；所有接受的图片统一重编码，移除 EXIF 等元数据。
- 新增 `PROFILE_CARD_BACKGROUND`，使用独立 `youth-memory-card-background` 私有桶和 `card-backgrounds/` 随机对象前缀；字节、像素、访问 URL TTL 均由受校验配置约束，TTL 不超过 300 秒。
- 媒体公开服务提供受 owner、purpose、status 约束的 stage/activate/share-lock 操作；通用上传接口不接受名片背景 purpose。
- `POST /api/v1/users/me/card-background` 接收 multipart 文件。替换流程在用户事务中完成：stage 新对象、锁用户与名片、绑定并激活新资源、将旧资源置为待删除；绑定或调度失败时事务回滚，旧背景保持 ACTIVE，新对象保持可回收 TEMPORARY。
- 并发替换通过一致锁序和条件更新保证单赢家；账号删除、管理员删除媒体会先撤销当前名片绑定并进入同一回收流程，调度失败时绑定、媒体状态和审计记录共同回滚。
- 访问签发在同一事务中按稳定顺序锁 viewer/owner、名片和 ACTIVE 媒体行；只允许 owner，或 ACTIVE viewer 访问 ACTIVE、目录可见、未删除 owner 的当前绑定。替换、关闭目录、禁用或删除后不再签发新 URL。
- MinIO 本地/验收初始化、验收检查、联合备份恢复均纳入第五个私有桶；恢复报告按实际桶清单校验，不再使用硬编码数量。
- canonical API/受保护接口分母同步为 37/34；OpenAPI、manifest、授权矩阵和权威文档同步新增接口及错误契约。HTTP 测试确认响应和异常不泄露 bucket、object key 或预签名内部信息。

## 文件及作用

- `backend/src/main/java/com/youthmemory/modules/media/**`：purpose、图片安全处理、媒体 stage/activate、访问授权与事务锁。
- `backend/src/main/java/com/youthmemory/modules/user/**`：名片背景原子替换、当前绑定可见性、账号删除解绑和 multipart API。
- `backend/src/main/java/com/youthmemory/modules/admin/service/AdminMediaGovernanceService.java`：管理员删除的审计、解绑、媒体调度一致锁序与原子回滚。
- `.env.example`、`backend/src/main/resources/application.yml`：专用桶及字节/像素上限配置。
- `backend/src/test/java/com/youthmemory/modules/{media,user,admin}/**` 与 `backend/src/test/resources/db/testdata/admin-media-api.sql`：图片、服务、HTTP、并发、撤销和真实 PostgreSQL 原子性覆盖。
- `backend/src/main/java/com/youthmemory/config/OpenApiConfig.java`、`config/p0-api-contracts.json`、两个 P0 contract 测试：OpenAPI、manifest 与授权分母同步。
- `deploy/minio/**`、`deploy/scripts/**`：第五个私有桶的初始化、验收、备份恢复与脚本测试。
- `docs/requirements.md`、`docs/database-design.md`、`docs/项目质量保证与验收标准.md`、`docs/隔离验收环境.md`、`docs/P0联合备份恢复与回滚.md`：接口、媒体目的、API 分母与五桶恢复口径同步。

## TDD 证据

### RED

按 brief 首次运行：

```bash
mvn -f backend/pom.xml -Dtest=MediaImageProcessorTest,MediaAccessPolicyTest,MediaServiceTest,UserCardBackgroundLifecyclePostgresIntegrationTest test
```

结果为预期 `BUILD FAILURE`：测试编译产生 39 个缺失功能错误，明确指向 `PROFILE_CARD_BACKGROUND`、stage/activate、可见性谓词和原子替换尚不存在。随后修正两处测试自身编译问题（缺少 Mockito `any()` 静态导入、图片测试未声明受检异常），避免以假 RED 代替功能缺口。另在预解码像素测试中，旧实现返回“图片内容无法安全处理”而非像素上限错误，证明完整解码前缺少尺寸防线。

### GREEN

最终 brief 定向（含真实 Docker/Testcontainers PostgreSQL）：

```bash
env -u DISPLAY mvn -f backend/pom.xml -Dtest=MediaImageProcessorTest,MediaAccessPolicyTest,MediaServiceTest,UserCardBackgroundLifecyclePostgresIntegrationTest test
```

结果：`BUILD SUCCESS`，103/103 PASS（58 + 6 + 27 + 12）。真实 PostgreSQL 12 项覆盖成功替换、失败回滚、并发赢家、签发/替换互斥、撤销，以及 Task 2 延后的内置切换成功提交和媒体调度失败回滚。

受影响后端范围：

```bash
env -u DISPLAY mvn -q -f backend/pom.xml -Dtest=Media*Test,UserCardStyleServiceTest,UserCardStylePostgresIntegrationTest,UserCardBackgroundLifecyclePostgresIntegrationTest,UserLifecycleServiceTest,UserLifecycleControllerTest,AdminMediaGovernanceServiceTest,AdminMediaGovernanceIntegrationTest,DatabaseMigrationContractTest test
```

结果：194/194 PASS。

OpenAPI、授权和 HTTP/管理员集成：

```bash
env -u DISPLAY mvn -f backend/pom.xml -Dtest=P0AuthorizationMatrixIntegrationTest,P0OpenApiContractIntegrationTest,UserLifecycleControllerTest,AdminMediaGovernanceIntegrationTest test
```

结果：228/228 PASS。

部署/恢复脚本：

```bash
node --test deploy/scripts/acceptance.spec.mjs deploy/scripts/recovery-lib.spec.mjs
```

结果：2/2 PASS。

编译与差异门禁：

```bash
env -u DISPLAY mvn -f backend/pom.xml -DskipTests package
git diff --check
```

结果：均通过。当前宿主 `DISPLAY=:0` 不可用，图片测试命令显式移除该环境变量以使用 headless ImageIO；这不改变生产行为。

## 审查

独立复核曾提出四项 Important：预解码像素上限、ACTIVE/当前绑定签发竞态、账号/管理员删除原子解绑、专用桶 provision/recovery；以及配置和文档 Minor。全部已关闭。最终锁序为：访问 `user(sorted) → card → asset`，替换/账号删除 `user → card → asset`，管理员删除 `actor FK → card → asset`，未再发现死锁环或生产阻断项。

## 运行与复验

使用上面的 brief 定向命令复验核心能力；需要 Docker 可用以运行 Testcontainers PostgreSQL。完整后端启动、MinIO 初始化和验收入口仍按 `README.md` 与 `docs/隔离验收环境.md` 执行。

## 遗留与下一步

本任务无已知功能或事务遗留。真实 MinIO 全链路上传/下载属于候选 SHA 的联合验收证据，本次未启动完整 acceptance 环境；部署脚本及恢复逻辑已由 Node 测试验证，不以此替代正式候选验收。
