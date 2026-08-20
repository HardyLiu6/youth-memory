# Task 4 实施报告：公开成员蹭饭资料投影

## 结论

状态：`DONE`

基线提交：`1d1f63760bb23ef88d0a8d4032ad69c7d11eb89f`

实现提交：本报告所在提交（最终交付记录完整 SHA）。

新增受保护接口 `GET /api/v1/food-map/members/{userId}`。它只在查看者为 `ACTIVE` 时读取当前可公开的蹭饭资料；目标不存在与目标资料不满足公开谓词都统一返回 `404`，不暴露成员或资料存在性。

## 实现内容

- 新增 `PublicFoodMapProfileResponse` 最小白名单：不含真实姓名、联系方式、邮箱、登录标识、密文、对象键或短时链接。
- `FoodMapRepository.findPublicMember` 复用成员分页同一 `VISIBLE` 谓词，统一校验目标账号 `ACTIVE`、资料 `visible`、治理 `NORMAL`、当前隐私版本、资料未删除及 V6 非 `CITY` 启用同城受控区县；不检查 `directory_visible`。
- 位置投影保持分页语义：`CITY` 不返回区县、文本或坐标；`DISTRICT` 仅返回服务端受控区县文本；`PRECISE` 才返回文本和成对坐标。
- 服务层先要求查看者 `ACTIVE`，再把所有目标缺失/不可见情形映射为同一 `404`。
- OpenAPI、P0 manifest、授权矩阵和权威文档同步增加端点；canonical/受保护分母更新为 `38/35`。

## 文件及作用

- `backend/src/main/java/com/youthmemory/modules/foodmap/{dto,repository,service,controller}/**`：白名单 DTO、统一公开查询、授权编排与 HTTP 路由。
- `backend/src/main/java/com/youthmemory/config/OpenApiConfig.java`、`config/p0-api-contracts.json`：404 与 canonical OpenAPI 契约。
- `backend/src/test/java/com/youthmemory/modules/foodmap/FoodMapApiIntegrationTest.java`：真实 PostgreSQL/HTTP 可见性矩阵、三档投影、404 同构和 ACTIVE 查看者覆盖。
- `backend/src/test/java/com/youthmemory/contract/{P0OpenApiContractIntegrationTest,P0AuthorizationMatrixIntegrationTest}.java`：DTO/OpenAPI 白名单、枚举与 38/35 授权清单覆盖。
- `docs/requirements.md`、`docs/项目质量保证与验收标准.md`：接口语义与 API/授权分母同步。

## TDD 证据

### RED

先新增真实 API 可见性矩阵、OpenAPI DTO 和授权清单断言，再运行：

```bash
mvn -f backend/pom.xml -Dtest=FoodMapApiIntegrationTest,P0OpenApiContractIntegrationTest test
```

结果：预期 `BUILD FAILURE`。新 API 路由尚不存在，公开资料 DTO/OpenAPI schema 不存在；其中 OpenAPI 测试明确报告缺少 `PublicFoodMapProfileResponse`。该运行使用 Testcontainers PostgreSQL 和随机端口 HTTP 服务。

### GREEN

```bash
mvn -f backend/pom.xml -Dtest=FoodMapApiIntegrationTest,P0OpenApiContractIntegrationTest test
```

结果：`29/29 PASS`，覆盖真实 PostgreSQL、HTTP 路由、同学录关闭后仍可读取、三档位置、目标所有不可公开分支统一 404 与 OpenAPI 字段白名单。禁用区县分支在本轮复核前仅由聚合/分页覆盖。

```bash
mvn -f backend/pom.xml -Dtest=FoodMap*,P0AuthorizationMatrixIntegrationTest test
```

结果：`271/271 PASS`，其中授权矩阵 `216/216 PASS`；新端点纳入匿名拒绝与所有非 `ACTIVE` 成员拒绝的受保护 canonical 覆盖。

```bash
git diff --check
```

结果：通过。

## 运行与复验

需要 Docker 可用以启动 Testcontainers PostgreSQL。以本报告的两条 Maven 命令复验 API、FoodMap 回归、OpenAPI 与授权矩阵；完整服务启动方式见仓库 `README.md`。

## 审查

独立只读审阅结论为可合入，无 Critical 或 Important。审阅确认公开谓词确实复用、目录可见性未参与查询、DTO 无真实姓名/联系方式/邮箱字段、404 语义一致且契约分母同步。

## Fix round 1/5：禁用区县详情 404 补证

状态：`DONE`

审阅后发现的 Important 是证据缺口，不是生产实现缺陷：`disabledDistrictHidesStoredDistrictAndPreciseProfilesFromAllPublicReads` 已验证禁用区县后的城市聚合和成员列表，却没有调用新详情端点。

本轮在同一个真实 PostgreSQL/Testcontainers HTTP 场景中新增两次详情读取：常规 `HIDDEN` 目标与因区县禁用而不可公开的同一 `MAP_OWNER_ID`。两者均与不存在 UUID 对照，断言 HTTP `404`、业务码、消息和空 `data` 完全一致；时间戳不参与同构比较。未修改生产代码。

该补证属于现有实现直接 GREEN 的测试增强，不能也不会伪造 RED。复验：

```bash
mvn -f backend/pom.xml -Dtest=FoodMapApiIntegrationTest,P0OpenApiContractIntegrationTest,P0AuthorizationMatrixIntegrationTest test
```

结果见本轮最终提交验证记录。

## 遗留与下一步

本任务没有已知功能遗留。上述 Testcontainers 验证证明后端与真实 HTTP 链路，不替代最终候选 SHA 的完整 Compose、浏览器端到端和发布证据验收。
